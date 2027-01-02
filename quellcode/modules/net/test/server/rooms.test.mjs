// Räume, lokaler Server und WebSocket: node --test modules/net/test/server/rooms.test.mjs
// Was für alle Adapter gleich sein muss, steht in common(). worker.test.mjs lässt dieselben Prüfungen gegen workerd laufen.
import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import { connect } from 'node:net';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBus } from '../../../../js/bus.js';
import { M } from '../../../../js/move.js';
import { createBots } from '../../../bots/index.js';
import * as logic from '../../../weapons/logic.js';
import { createNet } from '../../index.js';
import { loadMap } from '../../server/maps.js';
import { start } from '../../server/node.mjs';
import { codeOf, wishes } from '../../server/options.js';
import { Room } from '../../server/room.js';
import { MAX_IN, PROTO, pack, unpack } from '../../shared/proto.js';

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export async function until(what, fn, ms = 4000) {
  for (const end = performance.now() + ms; ;) {
    const x = await fn();
    if (x) return x;
    if (performance.now() > end) assert.fail(`${what}: kam nicht in ${ms} ms`);
    await sleep(15);
  }
}
const quantile = (list, q) => list.slice().sort((a, b) => a - b)[Math.min(list.length - 1, Math.floor(list.length * q))];
const gaps = (times) => times.slice(1).map((t, i) => t - times[i]);
// Bilder pro Sekunde bei jedem Gast, gemessen in Abschnitten von ms, bis einer passt. Auf einem beschäftigten Rechner fallen zwischendurch Takte aus,
// dafür kann der Server nichts. Ein falscher oder löchriger Takt steckt dagegen in jedem der acht Abschnitte.
export async function pace(guests, ok, ms = 2000) {
  for (const g of guests) g.times.length = 0;
  for (let i = 1; ; i++) {
    const from = guests.map((g) => g.times.length);
    await sleep(ms);
    const fps = guests.map(({ times }, k) => (times.length - 1 - from[k]) / (times.at(-1) - times[from[k]]) * 1000);
    if (fps.every(ok) || i === 8) return fps;
  }
}

/* ------------------------------------------------------------------ Mitspieler */
// Echter Client: createNet, Spiel und Waffen wie im Browser, am Steuer sitzt ein Bot. times: wann ein Takt vom Match ankam.
// t: Mit diesem Test geht er spätestens, sonst liefe er nach einer roten Prüfung ewig weiter.
export async function guest(server, name, { t, room = '', settings = {} } = {}) {
  const bus = createBus(), log = [], times = [], { map, world, nav } = await loadMap('kranplatz');
  bus.on('*', (d, type) => { if (log.length < 1e5) log.push([type, d]); });
  const net = createNet({ bus, server, settings: { map: 'kranplatz', bots: 7, difficulty: 'normal', ...settings } });
  const info = await net.join({ name, skin: 1, room });
  const G = net.game({ map, world, weapons: logic }), me = G.byId.get('me');
  const pilot = createBots({ map, world, nav, rng: Math.random, weapons: logic.WEAPONS }).listen(bus);
  pilot.add({ id: 'me', name });
  // Hat ein Mensch jemanden getroffen, schickt das Match sofort ein Bild außer der Reihe. Das gehört nicht zum Takt.
  const listen = (c) => {
    const { onevent, onstate } = c; let extra = false;
    c.onevent = (type, d) => { if (type === 'hurt' && d.from?.[0] === 'p' && d.from !== d.to) extra = true; onevent(type, d); };
    c.onstate = (list, head) => { if (!extra) times.push(performance.now()); extra = false; onstate(list, head); };
  };
  listen(net.client);
  let last = performance.now(), acc = 0;
  const timer = setInterval(() => {
    const now = performance.now();
    acc = Math.min(0.1, acc + (now - last) / 1000); last = now;
    for (; acc >= M.tick; acc -= M.tick) G.tick(M.tick, pilot.update(M.tick, G.fighters, G.time));
    G.smooth(acc / M.tick);
    if (!me.alive && G.match.phase === 'play' && G.time - me.deadT > G.rules.respawn) G.spawn(me);
  }, 10);
  const see = (who) => G.fighters.find((f) => f.name === who), stop = () => { clearInterval(timer); net.dispose(); };
  t?.after(stop);
  return { net, G, me, log, info, times, see, stop };
}

// Nackte WebSocket: schickt, was man will
export async function raw(server, path, { name = 'Gast', v = PROTO, hello = true } = {}) {
  const ws = new WebSocket(`${server.replace('http', 'ws')}/ws/${path}`), c = { ws, events: [], times: [], end: null };
  ws.binaryType = 'arraybuffer';
  c.say = (events, state = null) => ws.send(pack(state, JSON.stringify(events)));
  c.event = (type) => until(`Ereignis ${type}`, () => c.events.find((e) => e[0] === type)?.[1]);
  c.closed = new Promise((ok) => { ws.onclose = (e) => ok(c.end = { code: e.code, reason: e.reason }); });
  ws.onmessage = (e) => {
    const [state, events] = unpack(e.data);
    if (state) c.times.push(performance.now());
    if (events) c.events.push(...JSON.parse(events));
  };
  await Promise.race([new Promise((ok) => { ws.onopen = ok; }), c.closed.then(() => assert.fail('Leitung kam nicht zustande'))]);
  if (hello) c.say([['hello', { v, name }]]);
  return c;
}

// Rohe TCP-Leitung, um das Protokoll selbst zu quälen
const maskOf = (data, m = [1, 2, 3, 4]) => Buffer.from(data.map((x, i) => x ^ m[i & 3]));
export function frame(op, data = Buffer.alloc(0), { fin = true, rsv = 0, mask = true, size = data.length } = {}) {
  const h = size < 126 ? [size] : size < 65536 ? [126, size >> 8, size & 255] : [127, ...Array.from({ length: 8 }, (_, i) => Math.floor(size / 2 ** (8 * (7 - i))) & 255)];
  h[0] |= mask ? 128 : 0;
  return Buffer.concat([Buffer.from([(fin ? 128 : 0) | rsv | op, ...h]), mask ? Buffer.from([1, 2, 3, 4]) : Buffer.alloc(0), mask ? maskOf(data) : data]);
}
export async function tcp(server, path = '/ws/TCP', head = {}) {
  const { hostname, port } = new URL(server), s = connect(+port, hostname), c = { s, text: '', got: Buffer.alloc(0), over: false };
  const h = { host: 'x', upgrade: 'websocket', connection: 'keep-alive, Upgrade', 'sec-websocket-version': 13, 'sec-websocket-key': 'dGhlIHNhbXBsZSBub25jZQ==', ...head };
  s.on('error', () => {}); s.on('close', () => { c.over = true; });
  s.on('data', (d) => { c.got = Buffer.concat([c.got, d]); });
  s.write(`GET ${path} HTTP/1.1\r\n${Object.entries(h).filter(([, x]) => x !== null).map(([k, x]) => `${k}: ${x}\r\n`).join('')}\r\n`);
  await until('Antwort auf den Handschlag', () => c.over || c.got.includes('\r\n\r\n'));
  const cut = c.got.indexOf('\r\n\r\n') + 4;
  c.text = c.got.subarray(0, cut).toString(); c.got = c.got.subarray(cut); c.status = +c.text.split(' ')[1];
  // Frames vom Server: [[op, bytes], ...]
  c.frames = () => {
    const out = [];
    for (let b = c.got, o; b.length > 1; b = b.subarray(o)) {
      let n = b[1] & 127; o = 2;
      if (n === 126) { n = b.readUInt16BE(2); o = 4; } else if (n === 127) { n = Number(b.readBigUInt64BE(2)); o = 10; }
      if (b.length < o + n) break;
      out.push([b[0] & 15, b.subarray(o, o += n)]);
    }
    return out;
  };
  c.closed = async () => { const [, d] = await until('Close vom Server', () => c.frames().find(([op]) => op === 8)); return d.length > 1 ? d.readUInt16BE(0) : 0; };
  return c;
}
const HELLO = Buffer.from(pack(null, JSON.stringify([['hello', { v: PROTO, name: 'Roh' }]])));
const rooms = async (server) => (await fetch(server + '/rooms')).json();

/* ----------------------------------------------- gilt für Node und für den Worker */
// Zwei Stränge gleichzeitig. In die Raumliste schaut nur der erste, die Räume im zweiten stehen dort nicht.
export async function common(t, server) {
  await t.test('Adressen', async () => {
    const get = async (path, o) => { const r = await fetch(server + path, { redirect: 'manual', ...o }); return [r.status, r.headers, await r.text()]; };
    let [status, head, body] = await get('/rooms');
    assert.deepEqual([status, body], [200, '[]']);
    assert.match(head.get('content-type'), /application\/json/);
    assert.equal(head.get('cache-control'), 'no-store'); assert.equal(head.get('access-control-allow-origin'), '*');
    assert.equal((await get('/ws/ABC'))[0], 426);
    for (const path of ['/ws/', '/ws/---', '/ws/%', '/ws/%F0']) assert.equal((await get(path))[0], 400, path);
    [status, head, body] = await get('/');
    assert.equal(status, 200); assert.match(head.get('content-type'), /text\/html/); assert.match(body, /<title>/);
    [status, head] = await get('/js/game.js');
    assert.equal(status, 200); assert.match(head.get('content-type'), /text\/javascript/);
    assert.equal((await get('/gibts/nicht.js'))[0], 404);
    assert.equal((await tcp(server, '/ws/%2d')).status, 400);
    assert.equal((await tcp(server, '/ws/')).status, 400);
  });
  await Promise.all([listed(t, server), unlisted(t, server)]);
}
async function listed(t, server) {
  await t.test('Zwei echte Clients: sehen sich, 60 Bilder pro Sekunde, Raumliste stimmt, danach ist der Raum weg', async (t) => {
    const a = await guest(server, 'Anna', { t });
    const b = await guest(server, 'Ben', { t });
    assert.equal(a.info.room, 'OPEN1'); assert.equal(b.info.room, 'OPEN1'); assert.equal(b.info.map, 'kranplatz');
    const anna = await until('Ben sieht Anna', () => b.see('Anna')), ben = await until('Anna sieht Ben', () => a.see('Ben'));
    await until('Anna bewegt sich in Bens Bild', () => { const x = anna.s.x; return sleep(200).then(() => anna.alive && Math.abs(anna.s.x - x) > 0.3); });
    assert.ok(b.G.fighters.filter((f) => f.bot).length === 6, 'zwei Menschen, sechs Bots');
    // Bens Bild von Anna liegt höchstens so weit daneben, wie sie in der Laufzeit läuft
    const off = [];
    for (let i = 0; i < 400 && (i < 40 || quantile(off, 0.5) >= 4); i++) { // stockt der Rechner, zählen die 40 Proben danach
      await sleep(20); if (off.length === 40) off.shift(); if (a.me.alive && anna.alive) off.push(Math.hypot(anna.s.x - a.me.s.x, anna.s.y - a.me.s.y, anna.s.z - a.me.s.z));
    }
    assert.ok(off.length < 5 || quantile(off, 0.5) < 4, `Anna steht ${quantile(off, 0.5)?.toFixed(1)} m daneben`);
    const [fps] = await pace([a], (x) => x > 57 && x < 63), g = gaps(a.times);
    t.diagnostic(`Bilder pro Sekunde ${fps.toFixed(1)}, Abstand Median ${quantile(g, 0.5).toFixed(1)} ms, p99 ${quantile(g, 0.99).toFixed(1)} ms`);
    assert.ok(fps > 57 && fps < 63, `${fps} Bilder pro Sekunde`);
    const [r, ...more] = await until('Raum steht in der Liste', async () => { const l = await rooms(server); return l[0]?.players === 2 && l; });
    assert.equal(more.length, 0);
    assert.deepEqual({ ...r, left: 0 }, { code: 'OPEN1', map: 'kranplatz', rules: 'ffa', players: 2, max: 12, bots: 6, phase: 'play', left: 0 });
    assert.ok(r.left > 200 && r.left <= 300 && Number.isInteger(r.left));
    a.stop(); b.stop();
    assert.ok(ben);
    await until('Liste wird leer', async () => (await rooms(server)).length === 0);
  });

  await t.test('Wünsche zählen für den Ersten, private Räume stehen nicht in der Liste', async () => {
    const a = await raw(server, 'privat?map=gibtsnicht&fill=3&level=quatsch'), w = await a.event('welcome');
    assert.equal(w.room, 'PRIVAT'); assert.equal(w.map, 'kranplatz');
    a.say([['ready', {}]]);
    assert.equal((await a.event('roster')).fighters.length, 3);
    const b = await raw(server, 'PRIVAT?fill=16');
    await b.event('welcome'); b.say([['ready', {}]]);
    assert.equal((await b.event('roster')).fighters.length, 3, 'der Zweite ändert nichts mehr');
    await sleep(1200);
    assert.deepEqual(await rooms(server), []);
    for (const x of [a, b]) { x.say([['bye', {}]]); assert.deepEqual(await x.closed, { code: 1000, reason: 'closed' }); }
    const c = await raw(server, 'PRIVAT?fill=5');
    await c.event('welcome'); c.say([['ready', {}]]);
    assert.equal((await c.event('roster')).fighters.length, 5, 'war leer, also gilt der neue Wunsch');
    c.ws.close();
  });

  await t.test('Abgerissene Leitung zählt nicht mehr mit', async () => {
    const c = await tcp(server, '/ws/OPEN7');
    assert.equal(c.status, 101); assert.match(c.text, /sec-websocket-accept: s3pPLMBiTxaQ9kYGzzhZRbK\+xOo=/i);
    c.s.write(frame(2, HELLO));
    await until('steht in der Liste', async () => (await rooms(server))[0]?.code === 'OPEN7');
    c.s.resetAndDestroy();
    await until('ist wieder weg', async () => (await rooms(server)).length === 0);
  });
}
async function unlisted(t, server) {
  await t.test('Voller Raum und alte Version: Absage mit Grund', async () => {
    const list = [];
    for (let i = 0; i < 12; i++) list.push(await raw(server, 'VOLL', { name: 'G' + i }));
    for (const c of list) await c.event('welcome');
    const late = await raw(server, 'VOLL');
    assert.deepEqual(await late.event('no'), { why: 'full' });
    assert.deepEqual(await late.closed, { code: 4000, reason: 'full' });
    const old = await raw(server, 'VOLL', { v: 0 });
    assert.deepEqual(await old.event('no'), { why: 'version' });
    assert.equal((await old.closed).reason, 'version');
    // Der echte Client nimmt bei „egal wo“ den nächsten Raum, bei einem festen Code gibt es eine Meldung
    await assert.rejects(guest(server, 'Zuspät', { room: 'VOLL' }), (e) => e.why === 'full' && /voll/.test(e.message));
    for (const c of list) c.ws.close();
  });

  await t.test('Müll, Text und Riesenframes bringen niemanden um', async () => {
    const good = await raw(server, 'MUELL'), bad = await raw(server, 'MUELL');
    await good.event('welcome'); await bad.event('welcome');
    for (const x of ['2000000000', '', '[["bye",{}]]', new Uint8Array(0), new Uint8Array(1), new Uint8Array([255, 255, 1]), new Uint8Array(MAX_IN + 1), new Uint8Array([0, 0, 255, 254]), new Uint8Array([4, 0, 9, 9, 9, 9])]) bad.ws.send(x);
    bad.say('kein Array'); bad.say([null, 1, ['hit'], ['shot', { rays: 7 }], ['constructor', {}], ['__proto__', {}]]);
    await sleep(200);
    assert.equal(bad.end, null, 'ein bisschen Müll ist erlaubt');
    const lively = (c) => until('mehr als sechs Bilder in 200 ms', async () => { const n = c.times.length; await sleep(200); return c.times.length > n + 6; });
    await lively(bad);
    for (let i = 0; i < 100; i++) bad.ws.send('x');
    assert.deepEqual(await bad.event('no'), { why: 'garbage' });
    assert.equal((await bad.closed).reason, 'garbage');
    const big = await raw(server, 'MUELL');
    await big.event('welcome');
    big.ws.send(new Uint8Array(40e6));
    await big.closed;
    await lively(good);
    assert.ok(!good.end, 'die anderen merken nichts');
    good.ws.close();
  });

  await t.test('Zehn Leute in einem Raum', async (t) => {
    const list = [];
    for (let i = 0; i < 10; i++) list.push(await guest(server, 'Zehn' + i, { t, room: 'ZEHN', settings: { bots: 11 } }));
    await until('alle sehen alle', () => list.every((g) => g.G.fighters.length === 12), 8000);
    await sleep(500);
    const fps = await pace(list, (x) => x > 55 && x < 63), p99 = Math.max(...list.map((g) => quantile(gaps(g.times), 0.99)));
    t.diagnostic(`10 Verbindungen: Bilder pro Sekunde ${Math.min(...fps).toFixed(1)} bis ${Math.max(...fps).toFixed(1)}, Abstand p99 ${p99.toFixed(1)} ms, Ping ${Math.max(...list.map((g) => g.net.ping)).toFixed(1)} ms`);
    for (const g of list) g.stop();
    assert.ok(Math.min(...fps) > 55, `nur ${Math.min(...fps)} Bilder pro Sekunde`);
    assert.ok(Math.max(...fps) < 63, `${Math.max(...fps)} Bilder pro Sekunde`);
    assert.ok(list.some((g) => g.log.some(([type]) => type === 'kill')) || list.some((g) => g.log.some(([type]) => type === 'shot')), 'es wird gekämpft');
  });
}

/* --------------------------------------------------------------------- nur Node */
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  test('Angaben in der Adresse', () => {
    const w = (code, q) => wishes(code, new URLSearchParams(q));
    assert.equal(w('ABC', ''), null); assert.equal(w('ABC', 'x=1'), null);
    assert.deepEqual(w('ABC', 'map=freibad&fill=12&level=gottlos'), { map: 'freibad', fill: 12, level: 'gottlos', rules: 'ffa' });
    assert.deepEqual(w('OPEN3', 'map=freibad&fill=12&level=gottlos'), { map: 'freibad', fill: 8, level: 'normal', rules: 'ffa' });
    for (const fill of ['', '-1', '1e3', 'NaN', '7.5', ' 5', '9999', '0x10']) assert.equal(w('ABC', new URLSearchParams({ fill })).fill, 8, fill);
    assert.equal(w('ABC', 'fill=999').fill, 16); assert.equal(w('ABC', 'fill=0').fill, 0);
    for (const level of ['', 'leicht', '__proto__', 'NORMAL']) assert.equal(w('ABC', new URLSearchParams({ level })).level, 'normal');
    assert.equal(codeOf('/ws/abc-1%20ß'), 'ABC1SS'); assert.equal(codeOf('/ws/%'), ''); assert.equal(codeOf('/ws/'), '');
  });

  test('Karten: unbekannt wird Kranplatz, gebaut wird nur einmal', async () => {
    const home = await loadMap('kranplatz');
    assert.equal(home.mapId, 'kranplatz'); assert.ok(home.nav && home.world && home.map.spawns.length);
    for (const id of ['', 'gibtsnicht', '__proto__', 'KRANPLATZ']) assert.equal(await loadMap(id), home);
    const more = await import('../../../maps/index.js').then((m) => m.MAPS, () => []);
    for (const m of more) assert.equal((await loadMap(m.id)).mapId, m.mode === 'ffa' ? m.id : 'kranplatz', m.id);
  });

  /* Raum mit künstlicher Zeit und falschen Sockets */
  async function lab(t, { code = 'LAB', query = 'map=kranplatz' } = {}) {
    let time = 1000;
    const errors = [], told = [];
    t.mock.timers.enable({ apis: ['setTimeout'] });
    t.mock.method(console, 'error', (...a) => errors.push(a));
    const room = new Room({ code, now: () => time, onchange: (i) => told.push(i) });
    const enter = async (name, q = query) => {
      await room.prepare(new URLSearchParams(q));
      const c = { events: [], states: 0, frames: 0, end: null, bufferedAmount: 0 };
      c.send = (b) => { const [s, e] = unpack(b); c.frames++; if (s) c.states++; if (e) c.events.push(...JSON.parse(e)); };
      c.close = (code, why) => { c.end ??= { code, why }; };
      c.line = room.open(c);
      if (name) c.line.message(pack(null, JSON.stringify([['hello', { v: PROTO, name }]])));
      return c;
    };
    const run = (ms) => { for (let i = 0; i < ms; i++) { time++; t.mock.timers.tick(1); } };
    return { room, enter, run, errors, told, jump: (ms) => { time += ms; }, reset: () => t.mock.timers.reset() };
  }

  test('Takt: 60 pro Sekunde ohne Drift, nach Pausen nichts nachholen, leer ist Ruhe', async (t) => {
    const { room, enter, run, jump } = await lab(t);
    const a = await enter('A');
    a.frames = 0; run(10000);
    assert.ok(Math.abs(a.frames - 600) <= 1, `${a.frames} Takte in 10 s`);
    a.frames = 0; jump(5000); run(500);
    assert.ok(a.frames <= 32, `${a.frames} Takte in 0,5 s nach einer Pause`);
    a.line.closed(); run(20);
    assert.equal(room.timer, null, 'niemand da, kein Takt');
    const b = await enter('B');
    run(1000);
    assert.ok(b.frames >= 59, 'geht wieder los');
    b.line.closed(); b.line.closed(); b.line.message('zu spät'); run(20);
    assert.equal(room.timer, null);
  });

  test('Andere Wünsche machen aus einem leeren Raum ein neues Match, nach einem Abriss wartet das alte', async (t) => {
    const { room, enter, run } = await lab(t, { query: 'map=kranplatz&fill=4' });
    const bye = (c) => { c.line.message(pack(null, '[["bye",{}]]')); assert.equal(c.end.why, 'closed'); c.line.closed(); run(20); };
    const a = await enter('A'), first = room.match;
    const b = await enter('B', 'fill=9'); assert.equal(room.match, first, 'läuft schon, Wünsche zählen nicht');
    bye(a); bye(b);
    bye(await enter('C', '')); assert.equal(room.match, first, 'ohne Angaben bleibt alles');
    bye(await enter('D', 'map=quatsch&fill=4&level=normal')); assert.equal(room.match, first, 'unbekannte Karte ist auch Kranplatz');
    const e = await enter('E', 'fill=5'), second = room.match;
    assert.notEqual(second, first); assert.equal(second.o.fill, 5);
    e.line.closed(); run(14000);                                 // abgerissen
    const f = await enter('F', 'fill=6'); assert.equal(room.match, second, 'noch freigehalten');
    f.line.closed(); run(16000);
    (await enter(null, '')).line.closed(); run(20);              // jemand ohne Namen hält nichts frei
    const g = await enter('G', 'fill=6'); assert.notEqual(room.match, second); assert.equal(room.match.o.fill, 6);
    room.close('lost'); assert.equal(g.end.why, 'lost'); assert.equal(room.match, null);
    bye(await enter('H', '')); assert.equal(room.match.o.fill, 6, 'auch nach einem Neuanfang gilt ohne Angaben der letzte Wunsch');
  });

  test('Abstimmung: In privaten Räumen über alle Karten und Spielarten, danach ist der Raum derselbe auf der neuen Karte', async (t) => {
    const { room, enter, run, errors } = await lab(t, { query: 'map=kranplatz&fill=2' }), a = await enter('A'), b = await enter('B'), { match } = room;
    const say = (c, ...list) => c.line.message(pack(null, JSON.stringify(list))), of = (c, type) => c.events.filter((e) => e[0] === type).map((e) => e[1]), votes = () => of(a, 'votes').at(-1);
    const over = () => { room.match.G.match.left = 0.01; run(50); assert.equal(room.match.G.match.phase, 'end'); };
    const loaded = async (id) => { await loadMap(id); await null; await null; };  // im Raum lädt sie in echt, nicht mit der gestellten Uhr
    for (const c of [a, b]) say(c, ['ready', {}]); over();
    const { MAPS } = await import('../../../maps/index.js');
    assert.deepEqual(votes().maps, ['kranplatz', 'nacht', ...MAPS.filter((m) => m.mode === 'ffa').map((m) => m.id)]);
    assert.deepEqual(votes().modes, ['ffa', 'leiter', 'paket', 'lotse', 'kartoffel', 'sonder']);
    for (const c of [a, b]) say(c, ['vote', { map: 'freibad', rules: 'leiter' }]);
    run(3100); assert.deepEqual(votes().next, { map: 'freibad', rules: 'leiter' }); await loaded('freibad'); run(2000);
    assert.equal(room.match, match); assert.deepEqual([room.info().map, room.info().rules, room.info().players], ['freibad', 'leiter', 2]);
    for (const c of [a, b]) { const { map, mode, id } = of(c, 'welcome')[1]; assert.deepEqual([map, mode, id], ['freibad', 'leiter', of(c, 'welcome')[0].id]); say(c, ['ready', {}]); }

    // Wer zurückkommt, nennt das, was zuletzt lief, und findet das Match vor. Wer den alten Wunsch nennt, macht neu auf.
    const bye = (c) => { say(c, ['bye', {}]); c.line.closed(); run(20); };
    bye(a); bye(b); bye(await enter('A', 'map=freibad&fill=2&rules=leiter')); assert.equal(room.match, match); bye(await enter('A', '')); assert.equal(room.match, match);
    bye(await enter('A', 'map=kranplatz&fill=2')); assert.notEqual(room.match, match);

    // Lässt sich die Karte nicht laden, geht es auf der alten weiter
    const c = await enter('C'); say(c, ['ready', {}]); over(); errors.length = 0; room.load = async () => { throw new Error('Absicht'); };
    say(c, ['vote', { map: 'bahnhof', rules: 'paket' }]); run(3100); assert.deepEqual(of(c, 'votes').at(-1).next, { map: 'bahnhof', rules: 'paket' }); await null; await null; await null; run(2100);
    assert.deepEqual([room.info().map, room.info().rules, room.info().phase, of(c, 'welcome').length, errors.length], ['kranplatz', 'ffa', 'play', 1, 1]);
    // und was nach einem Neuanfang ohne Angaben gilt, ist das, was zuletzt lief
    room.load = loadMap; over(); say(c, ['vote', { rules: 'paket' }]); run(20100); await loaded('kranplatz'); run(2100); assert.equal(room.info().rules, 'paket'); room.close('lost');
    const d = await enter('D', ''); assert.deepEqual([room.info().map, room.info().rules], ['kranplatz', 'paket']); d.line.closed();
  });

  test('Abstimmung: In offenen Räumen gibt es keine', async (t) => {
    const { room, enter, run } = await lab(t, { code: 'OPEN1', query: 'map=kranplatz' }), a = await enter('A'); a.line.message(pack(null, '[["ready",{}]]'));
    room.match.G.match.left = 0.01; run(50); assert.equal(room.match.G.match.phase, 'end'); a.line.message(pack(null, '[["vote",{"map":"freibad","rules":"leiter"}]]'));
    run(14100); assert.equal(room.match.G.match.phase, 'play'); assert.equal(room.info().map, 'kranplatz'); assert.ok(a.events.length > 5 && !a.events.some(([type]) => type === 'votes')); a.line.closed();
  });

  test('Fehler im Takt: loggen und weiter, bei Dauerfehlern neu anfangen', async (t) => {
    const { room, enter, run, errors } = await lab(t);
    const a = await enter('A'), { match } = room, tick = match.tick.bind(match);
    run(100);
    let n = 0;
    match.tick = (now) => { if (n++ % 3) throw new Error('Absicht'); tick(now); };
    a.frames = 0; run(6000);
    assert.equal(a.end, null, 'einzelne Fehler hält er aus'); assert.ok(a.frames > 100);
    assert.ok(errors.length >= 1 && errors.length <= 3, `${errors.length} Meldungen`);
    match.tick = () => { throw new Error('Absicht'); };
    run(1500); assert.equal(a.end, null); run(1000);
    assert.deepEqual(a.end, { code: 4000, why: 'lost' }, 'mit „lost“ kommen die Clients von selbst wieder');
    assert.equal(room.timer, null);
    const b = await enter('B', ''); run(100);
    assert.notEqual(room.match, match); assert.ok(b.states > 3);
    room.match.receive = () => { throw new Error('Absicht'); };
    b.line.message(pack(null, '[]')); run(50); assert.equal(b.end, null, 'auch beim Empfangen');
    b.line.closed();
  });

  test('Raumliste: meldet nur Änderungen und selten ein Lebenszeichen', async (t) => {
    const { room, enter, run, told } = await lab(t, { query: 'fill=0' }); // Bots spielen für die Liste keine Rolle, kosten hier aber viel Rechenzeit
    const quiet = await enter(null);
    run(2000); assert.deepEqual(told, [], 'offene Leitung ohne Namen ist noch niemand');
    const a = await enter('A'), b = await enter('B');
    run(3000);
    assert.deepEqual(told.map((i) => [i.players, i.phase]), [[2, 'play']], 'zwei auf einmal, eine Meldung');
    room.match.G.match.left = 0.05; run(1100);
    assert.deepEqual(told.map((i) => i.phase), ['play', 'end']);
    // Lebenszeichen alle zwei Minuten. Damit niemand wegen Untätigkeit fliegt, bewegt sich hier jemand.
    told.length = 0;
    for (let i = 0; i < 270; i++) { for (const P of room.match.peers.values()) { P.moved = P.heard = room.match.time; } run(1000); }
    assert.equal(told.filter((x, i) => i && x.phase === told[i - 1].phase).length, 2, 'zwei Lebenszeichen in 270 s');
    told.length = 0;
    a.line.closed(); b.line.closed(); quiet.line.closed(); run(20);
    assert.deepEqual(told.map((i) => i.players), [0]);
  });

  test('Verstopfte Leitung bekommt nur noch Ereignisse und fliegt nach zehn Sekunden', async (t) => {
    const { room, enter, run } = await lab(t);
    const a = await enter('A'), b = await enter('B');
    a.line.message(pack(null, '[["ready",{}]]')); run(100);
    a.bufferedAmount = 1e6; a.states = 0; a.events.length = 0; run(9000);
    assert.equal(a.states, 0); assert.ok(a.events.some(([type]) => type === 'sync')); assert.equal(a.end, null);
    a.bufferedAmount = 0; run(100); assert.ok(a.states > 4, 'geht weiter, sobald wieder Platz ist');
    a.bufferedAmount = 1e6; run(9900); assert.equal(a.end, null); run(200);
    assert.deepEqual(a.end, { code: 4000, why: 'lost' });
    assert.equal(b.end, null); assert.equal(room.match.humans, 1);
    a.line.closed(); b.line.closed();
  });

  test('Zu viele Leitungen bekommen eine Absage, wer sich nicht vorstellt, fliegt', async (t) => {
    const { room, enter, run } = await lab(t), a = await enter('A');
    for (let i = 0; i < 39; i++) await enter(null);
    const last = await enter(null);
    assert.deepEqual([last.events, last.end], [[['no', { why: 'full' }]], { code: 4000, why: 'full' }]);
    last.line.message('x'); last.line.closed();
    assert.equal(room.match.peers.size, 40);
    run(11000);
    assert.equal(room.match.peers.size, 1);
    a.line.closed();
  });

  // Ab hier echte Zeit und alles gleichzeitig, jeder Test hat seinen eigenen Server
  describe('Am echten Server', { concurrency: true }, () => {
  test('WebSocket nach RFC 6455', async (t) => {
    const srv = await start(), server = `http://127.0.0.1:${srv.port}`;
    t.after(() => srv.close());
    const welcome = (c) => until('welcome', () => c.frames().some(([op, d]) => op === 2 && d.includes('"welcome"')));
    await t.test('Byte für Byte, in Fragmenten, mit Ping dazwischen', async () => {
      const a = await tcp(server);
      for (const b of frame(2, HELLO)) { a.s.write(Buffer.from([b])); await new Promise(setImmediate); }
      await welcome(a);
      const c = await tcp(server);
      c.s.write(Buffer.concat([frame(2, HELLO.subarray(0, 10), { fin: false }), frame(9, Buffer.from('hallo')), frame(0, Buffer.alloc(0), { fin: false }), frame(0, HELLO.subarray(10, 30), { fin: false }), frame(10), frame(0, HELLO.subarray(30))]));
      await welcome(c);
      assert.equal(c.frames().find(([op]) => op === 10)?.[1].toString(), 'hallo');
      assert.ok(srv.rooms.get('TCP').match.humans === 2);
      c.s.write(frame(8, Buffer.from([3, 232]))); assert.equal(await c.closed(), 1000); await until('Leitung zu', () => c.over);
      a.s.write(frame(8)); assert.equal(await a.closed(), 0); await until('Leitung zu', () => a.over);
      await until('Raum leer', () => !srv.rooms.get('TCP').busy);
    });
    await t.test('Regelbrüche beenden die Verbindung mit dem richtigen Code', async () => {
      const text = Buffer.from('abc'), cases = {
        'ohne Maske': [frame(2, text, { mask: false }), 1002], 'reserviertes Bit': [frame(2, text, { rsv: 64 }), 1002], 'unbekannter Typ': [frame(3, text), 1002],
        'langer Ping': [frame(9, Buffer.alloc(126)), 1002], 'zerstückelter Ping': [frame(9, text, { fin: false }), 1002], 'Fortsetzung ohne Anfang': [frame(0, text), 1002],
        'neuer Anfang mittendrin': [Buffer.concat([frame(2, text, { fin: false }), frame(2, text)]), 1002],
        'riesige Länge': [frame(2, text, { size: 2 ** 40 }), 1009], 'zu groß': [frame(2, Buffer.alloc(20000)), 1009],
        'zu groß in Stücken': [Buffer.concat([frame(2, Buffer.alloc(9000), { fin: false }), frame(0, Buffer.alloc(9000))]), 1009],
        'kaputter Text': [frame(1, Buffer.from([0xc3, 0x28])), 1007], 'halber Close': [frame(8, Buffer.from([3])), 1002], 'verbotener Close': [frame(8, Buffer.from([3, 237])), 1002],
      };
      for (const [name, [bytes, code]] of Object.entries(cases)) {
        const c = await tcp(server);
        c.s.write(bytes);
        assert.equal(await c.closed(), code, name);
        await until(`${name}: aufgelegt`, () => c.over);
      }
      await until('Raum leer', () => !srv.rooms.get('TCP').busy);
    });
    await t.test('Handschlag', async () => {
      const ask = async (path, head) => { const c = await tcp(server, path, head); return [c.status, c.text]; };
      const [status, text] = await ask('/ws/A', { 'sec-websocket-version': 8 });
      assert.equal(status, 426); assert.match(text, /sec-websocket-version: 13/i);
      assert.equal((await ask('/ws/A', { 'sec-websocket-key': null }))[0], 400);
      assert.equal((await ask('/ws/A', { 'sec-websocket-key': 'kurz' }))[0], 400);
      assert.equal((await ask('/ws/A', { upgrade: 'h2c' }))[0], 426);
      assert.equal((await ask('/', {}))[0], 404);
      assert.equal(srv.rooms.size, 1, 'dafür geht kein Raum auf');
    });
  });

  test('Dateien: nichts außerhalb des Ordners, richtige Typen', async (t) => {
    const top = mkdtempSync(join(tmpdir(), 'hops-')), root = join(top, 'spiel');
    t.after(() => rmSync(top, { recursive: true }));
    for (const d of [root, join(root, 'js'), join(root, '.git'), join(top, 'spiel2')]) mkdirSync(d);
    for (const [f, x] of Object.entries({ 'geheim.txt': 'x', 'spiel2/geheim.txt': 'x', 'spiel/.git/config': 'x', 'spiel/index.html': '<b>', 'spiel/js/a b.js': '1', 'spiel/a.css': 'a', 'spiel/a.json': '{}', 'spiel/a.PNG': 'p', 'spiel/a.xyz': '?' })) writeFileSync(join(top, f), x);
    const srv = await start({ root }), server = `http://127.0.0.1:${srv.port}`;
    t.after(() => srv.close());
    for (const [p, type] of [['/', 'text/html'], ['/index.html?x=1', 'text/html'], ['/js/a%20b.js', 'text/javascript'], ['/a.css', 'text/css'], ['/a.json', 'application/json'], ['/a.PNG', 'image/png'], ['/a.xyz', 'application/octet-stream']]) {
      const r = await fetch(server + p);
      assert.equal(r.status, 200, p); assert.ok(r.headers.get('content-type').startsWith(type), p); assert.equal(r.headers.get('cache-control'), 'no-store');
    }
    for (const p of ['/../geheim.txt', '/%2e%2e/geheim.txt', '/..%2fgeheim.txt', '/js/..%2f..%2fgeheim.txt', '/../spiel2/geheim.txt', '/.git/config', '/js/../.git/config', '/js', '/%00', '/%', '//etc/passwd', '/..%5cgeheim.txt', 'http://x/geheim.txt']) {
      const c = await tcp(server, p, { upgrade: null, connection: 'close' });
      assert.equal(c.status, 404, p);
    }
    const head = await fetch(server, { method: 'HEAD' });
    assert.deepEqual([head.status, head.headers.get('content-length'), await head.text()], [200, '3', '']);
    assert.equal((await fetch(server, { method: 'POST', body: 'x' })).status, 405);
  });

  test('Lokaler Server', async (t) => {
    const srv = await start(), server = `http://localhost:${srv.port}`;
    t.after(() => srv.close());
    await common(t, server);
    await until('alle Räume leer und still', () => [...srv.rooms.values()].every((r) => !r.busy && !r.timer));
  });

  test('CPU-Zeit pro Takt', async (t) => {
    const srv = await start(), server = `http://localhost:${srv.port}`;
    t.after(() => srv.close());
    await Promise.all([8, 12].map(async (fill) => {
      const list = [], used = [];
      for (let i = 0; i < 4; i++) list.push(await guest(server, 'G' + i, { t, room: 'CPU' + fill, settings: { bots: fill - 1 } }));
      const { match } = srv.rooms.get('CPU' + fill), tick = match.tick.bind(match);
      await sleep(1500);
      // Die Uhr liefe weiter, wenn gerade ein anderes Programm dran ist
      match.tick = (now) => { const a = process.cpuUsage(); tick(now); const { user, system } = process.cpuUsage(a); used.push((user + system) / 1000); };
      await sleep(2500);
      for (const g of list) g.stop();
      const mean = used.reduce((a, b) => a + b, 0) / used.length;
      t.diagnostic(`${fill} Kämpfer, davon 4 Menschen: ${mean.toFixed(2)} ms pro Takt, p99 ${quantile(used, 0.99).toFixed(2)} ms`);
      assert.ok(mean < 8, 'viel zu langsam');
    }));
  });

  test('Server startet neu: Clients kommen von selbst zurück', async (t) => {
    let srv = await start();
    const { port } = srv, server = `http://localhost:${port}`, a = await guest(server, 'Treu', { t, room: 'NEUSTART' });
    await sleep(300);
    await srv.close();
    await until('merkt es', () => a.net.state === 'lost');
    srv = await start({ port });
    t.after(() => srv.close());
    await until('ist wieder drin', () => a.net.state === 'online', 6000);
    assert.equal(srv.rooms.get('NEUSTART').match.humans, 1);
    a.stop();
  });
  });
}
