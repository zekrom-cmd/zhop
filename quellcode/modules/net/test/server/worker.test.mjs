// worker.js im echten workerd, alles auf diesem Rechner, ohne Konto und ohne Anfrage an Cloudflare: node --test modules/net/test/server/worker.test.mjs
// Braucht miniflare und esbuild im Ordner cf neben dem Spiel: mkdir ../cf && cd ../cf && npm i miniflare esbuild (anderer Ort: CF_DIR=...)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { connect } from 'node:net';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { common, guest, pace, raw, sleep, until } from './rooms.test.mjs';

const ROOT = fileURLToPath(new URL('../../../../', import.meta.url)), SERVER = join(ROOT, 'modules/net/server');
const CF_DIR = process.env.CF_DIR ?? join(ROOT, '../cf');
let mini = null, esbuild = null, skip = false;
try { const need = createRequire(join(CF_DIR, 'x.js')); mini = need('miniflare'); esbuild = need('esbuild'); } catch { skip = `miniflare und esbuild fehlen in ${CF_DIR}`; }

const CONF = JSON.parse(readFileSync(join(SERVER, 'wrangler.jsonc'), 'utf8').replace(/^\s*\/\/.*$/gm, ''));

// Gebündelt wie von wrangler: esm, Bedingungen von workerd, cloudflare:* bleibt draußen. Dazu das Licht der Karten, das der Server nie lädt: Es wäre über die Hälfte.
async function bundle(entry) {
  const r = await esbuild.build({ ...entry, bundle: true, write: false, metafile: true, format: 'esm', target: 'es2024', keepNames: true, conditions: ['workerd', 'worker', 'browser'], external: ['cloudflare:*', '*.bake.js'], logLevel: 'error' });
  return { code: r.outputFiles[0].text, inputs: Object.keys(r.metafile.inputs) };
}
// Vor dem echten Worker sitzen hier Schalter für Dinge, die man lokal sonst nicht oder erst nach Minuten zu sehen bekommt
const TRICKS = `
  import worker, { Room as Real } from './worker.js';
  export { Lobby } from './worker.js';
  const now = Date.now, wait = setTimeout; let plus = 0;
  Date.now = () => now() + plus; globalThis.setTimeout = (fn, ms) => wait(fn, ms > 3e4 ? 100 : ms);
  export class Room extends Real { born = Math.random(); look() { return [this.born, this.lines.size, !!this.core?.busy]; } }
  const stop = async () => { throw new Error('Exceeded allowed duration in Durable Objects free tier.'); };
  const closed = { idFromName: (x) => x, get: () => ({ fetch: stop, list: stop }) };
  export default { async fetch(request, env, ctx) {
    const url = new URL(request.url), lobby = env.LOBBY.get(env.LOBBY.idFromName('lobby'));
    if (url.pathname === '/test/ghost') { await lobby.tell({ code: 'OPEN99', map: 'kranplatz', players: 3, max: 12, bots: 5, phase: 'play', left: 200 }); return new Response('ok'); }
    if (url.pathname === '/test/later') { plus += +url.searchParams.get('ms'); return new Response('ok'); }
    if (url.pathname === '/test/look') return Response.json(await env.ROOMS.get(env.ROOMS.idFromName('HALB')).look());
    if (!url.pathname.startsWith('/test/limit/')) return worker.fetch(request, env, ctx);
    url.pathname = url.pathname.slice(11);
    return worker.fetch(new Request(url, request), { ...env, ROOMS: closed, LOBBY: closed }, ctx);
  } };`;

// Unsere workerd-Prozesse: pid -> CPU-Zeit in ms (nur Linux, sonst leer)
function procs() {
  try {
    const all = readdirSync('/proc').filter((d) => +d).flatMap((d) => {
      try { const s = readFileSync(`/proc/${d}/stat`, 'utf8'), f = s.slice(s.lastIndexOf(')') + 2).split(' '); return [{ pid: +d, up: +f[1], ms: (+f[11] + +f[12]) * 10, name: s.slice(s.indexOf('(') + 1, s.lastIndexOf(')')) }]; } catch { return []; }
    });
    const mine = new Set([process.pid]);
    for (let n = 0; n !== mine.size;) { n = mine.size; for (const p of all) if (mine.has(p.up)) mine.add(p.pid); }
    return new Map(all.filter((p) => mine.has(p.pid) && p.name.startsWith('workerd')).map((p) => [p.pid, p.ms]));
  } catch { return new Map(); }
}

// Startet workerd mit genau den Angaben aus wrangler.jsonc. cf: false, sonst holt Miniflare Beispieldaten von Cloudflare.
// cpu(): was dieser workerd bisher gebraucht hat, null ohne /proc. Dafür dürfen nicht zwei gleichzeitig starten.
async function boot(code) {
  const sqlite = CONF.migrations.flatMap((m) => m.new_sqlite_classes ?? []);
  const old = {
    modules: true, script: code, compatibilityDate: CONF.compatibility_date, cf: false, port: 0, log: new mini.Log(mini.LogLevel.WARN),
    durableObjects: Object.fromEntries(CONF.durable_objects.bindings.map((b) => [b.name, { className: b.class_name, useSQLite: sqlite.includes(b.class_name) }])),
    assets: { directory: ROOT, binding: CONF.assets.binding, routerConfig: { has_user_worker: true } },
  };
  const before = procs(), mf = new mini.Miniflare(mini.convertV4MiniflareOptions?.(old) ?? old), url = await mf.ready;
  const own = [...procs().keys()].find((pid) => !before.has(pid));
  return { mf, server: url.origin, cpu: () => procs().get(own) ?? null };
}

test('Konfiguration passt zum Code', () => {
  const text = readFileSync(join(SERVER, CONF.main), 'utf8');
  for (const { name, class_name: c } of CONF.durable_objects.bindings) {
    assert.match(text, new RegExp(`export class ${c} extends DurableObject`)); assert.ok(text.includes(`env.${name}.`));
    assert.ok(CONF.migrations[0].new_sqlite_classes.includes(c), 'ohne SQLite geht es im kostenlosen Tarif nicht');
  }
  assert.ok(text.includes(`env.${CONF.assets.binding}.`)); assert.equal(CONF.name, 'hops');
  assert.ok(!('account_id' in CONF), 'keine Kontodaten im Projekt');
});

test('Worker in workerd', { skip, concurrency: true }, async (t) => {
  const real = await bundle({ entryPoints: [join(SERVER, 'worker.js')] });
  const kb = (n) => (n / 1024).toFixed(0) + ' KB', packed = gzipSync(real.code).length;
  t.diagnostic(`Bündel: ${kb(real.code.length)}, gepackt ${kb(packed)} (kostenlos erlaubt sind 3 MB gepackt)`);
  assert.ok(packed < 2.5e6);
  assert.deepEqual(real.inputs.filter((f) => /three|js\/lib\.js|node:/.test(f)), [], 'weder Grafik noch Node');

  // Drei nebeneinander: Im ersten läuft alles, was sich Räume und Raumliste teilt. Die anderen messen je eine Raumgröße und dürfen danach die Uhr verstellen.
  const { code } = await bundle({ stdin: { contents: TRICKS, resolveDir: SERVER } });
  const one = boot(code), two = one.then(() => boot(code)), three = two.then(() => boot(code));
  t.after(() => Promise.all([one, two, three].map(async (w) => (await w).mf.dispose())));

  const played = one.then((w) => common(t, w.server)).then(() => t.test('Ohne Spieler ruht das Durable Object', async () => {
    const { cpu } = await one;
    await sleep(300);
    const before = cpu();
    if (before === null) return;
    await sleep(2000);
    const ms = cpu() - before;
    t.diagnostic(`leer: ${ms} ms CPU in 2 s`);
    assert.ok(ms <= 60, `${ms} ms CPU, obwohl niemand da ist`);
  }));

  await t.test('CPU-Zeit pro Takt', async (t) => {
    await Promise.all([[8, two], [12, three]].map(async ([fill, w]) => {
      const { server, cpu } = await w, list = [];
      for (let i = 0; i < 4; i++) list.push(await guest(server, 'G' + i, { t, room: 'CPU' + fill, settings: { bots: fill - 1 } }));
      await sleep(1500);
      const before = cpu(), [fps] = await pace([list[0]], (x) => x > 57 && x < 63, 2500), ms = cpu() - before, ticks = list[0].times.length;
      for (const g of list) g.stop();
      if (before !== null) t.diagnostic(`${fill} Kämpfer, davon 4 Menschen: ${(ms / ticks).toFixed(2)} ms pro Takt mit allem Drum und Dran, ${fps.toFixed(1)} Takte pro Sekunde`);
      assert.ok(fps > 57 && fps < 63, `${fps} Takte pro Sekunde`);
      assert.ok(ms / ticks < 10, 'viel zu langsam');
    }));
  });

  const { server } = await two;
  const limit = t.test('Tageslimit erreicht: Das Menü bietet online an, beim Beitreten kommt der Grund', async () => {
    const full = server + '/test/limit';
    assert.deepEqual(await (await fetch(full + '/rooms')).json(), []);
    await assert.rejects(guest(full, 'Zuspät'), (e) => e.why === 'limit' && /morgen/.test(e.message));
    const c = await raw(server + '/test/limit', 'ABC', { hello: false });
    assert.deepEqual(await c.event('no'), { why: 'limit' });
    assert.deepEqual(await c.closed, { code: 4000, reason: 'limit' });
  });

  const ghosts = t.test('Geister verschwinden, Restzeit läuft in der Liste weiter', async () => {
    const list = async () => (await fetch(server + '/rooms')).json(), go = (path) => fetch(server + path);
    await go('/test/ghost');
    assert.deepEqual((await list()).map((r) => [r.code, r.players, 'at' in r]), [['OPEN99', 3, false]]);
    await go('/test/later?ms=100000');
    assert.ok(Math.abs((await list())[0].left - 100) <= 2, 'hundert Sekunden später');
    await go('/test/later?ms=201000');
    assert.deepEqual(await list(), [], 'hat sich fünf Minuten nicht gemeldet');
    // Ein echter Raum meldet sich danach ganz normal
    const c = await raw(server, 'OPEN1');
    await until('OPEN1 steht drin', async () => (await list())[0]?.code === 'OPEN1');
    c.ws.close();
    await until('und ist wieder weg', async () => !(await list()).length);
  });

  const half = t.test('Halbe Leitungen halten das Objekt nicht für immer fest', async (t) => {
    const { server } = await three;
    const look = async () => (await fetch(server + '/test/look')).json(), later = (ms) => fetch(server + '/test/later?ms=' + ms);
    // Weg, bevor die Antwort auf den Handschlag da ist. Das klappt nicht jedes Mal, deshalb viele Versuche.
    for (let i = 0; i < 60; i++) { const s = connect(+new URL(server).port, '127.0.0.1'); s.on('error', () => {}); s.write(`GET /ws/HALB HTTP/1.1\r\nhost: x\r\nupgrade: websocket\r\nconnection: Upgrade\r\nsec-websocket-version: 13\r\nsec-websocket-key: dGhlIHNhbXBsZSBub25jZQ==\r\n\r\n`); await sleep(i % 3); s.resetAndDestroy(); }
    await sleep(300);
    const [born, open] = await look();
    if (!open) return t.skip('es blieb keine halbe Leitung übrig');
    await until('fliegen, weil sie sich nicht vorstellen', async () => { await later(900); return !(await look())[2]; });
    assert.deepEqual(await look(), [born, open, false], 'zu, aber noch da');
    await later(80e3); await sleep(300);
    assert.equal((await look())[0], born, 'noch wartet es auf Leute, die zurückkommen');
    await later(20e3);
    await until('neues Objekt', async () => (await look().catch(() => [born]))[0] !== born);
  });
  await Promise.all([played, limit, ghosts, half]);
});
