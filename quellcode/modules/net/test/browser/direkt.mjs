// Echte Chrome-Fenster spielen online ohne Server: Dateien von einem Server, der sonst nichts kann, Leitungen direkt von Browser zu Browser.
// Nur zum Kennenlernen brauchen sie einen Broker, der läuft hier auf demselben Rechner. Echte Broker und STUN fragt der Test nie.
//   node modules/net/test/browser/direkt.mjs [--bilder ordner] [--nur wort] [--paket ordner]     mit --paket spielt es nicht die Dateien von hier, sondern was tools/pages.sh gebaut hat
// Eine Zeile pro Prüfung, Rückgabewert = Zahl der Fehler. Dauert rund sechs Minuten und braucht Chrome und Playwright.
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { serve } from '../../../../tools/serve.mjs';
import { broker } from '../lab/broker.mjs';
import { peerserver } from '../lab/peerserver.mjs';
import { before, driver, gamepad, lay } from './seite.mjs';

const require = createRequire(import.meta.url), { chromium } = require(existsSync('/opt/node-tools/node_modules/playwright') ? '/opt/node-tools/node_modules/playwright' : 'playwright');
const CHROME = '/usr/bin/google-chrome', ROOT = fileURLToPath(new URL('../../../../', import.meta.url));
const arg = (name) => (process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : null), PICS = arg('--bilder'), ONLY = arg('--nur'), PACK = arg('--paket');
const WEST = Math.PI / 2, EAST = -WEST;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 8000, every = 40) { for (const t = Date.now(); ;) { const v = await fn(); if (v) return v; if (Date.now() - t > ms) return null; await sleep(every); } }
const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

let bad = 0;
const ok = (good, text, more = '') => { if (!good) bad++; console.log(`  ${good ? 'ok    ' : 'FEHLER'} ${text}${more === '' ? '' : `: ${typeof more === 'string' ? more : JSON.stringify(more)}`}`); return !!good; };
async function part(name, fn) {
  if (ONLY && !name.toLowerCase().includes(ONLY.toLowerCase())) return;
  console.log(name);
  try { await fn(); } catch (e) { ok(false, 'abgebrochen', String(e.stack ?? e).split('\n').slice(0, 3).join(' ')); }
  await Promise.all(windows.splice(0).map((w) => w.close()));
}

/* ------------------------------------------------------- Spiel und Broker */
// Die Kopie liegt in einem Unterordner, wie auf GitHub Pages
const TOP = mkdtempSync(join(tmpdir(), 'hops-direkt-')), DIR = join(TOP, 'zhop');
const { x, y, d: KEY } = await crypto.subtle.exportKey('jwk', (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])).privateKey); // Schlüssel nur für diesen Lauf
const CODE = lay(PACK ?? ROOT, DIR, { x, y });
const site = await serve(0, TOP), SITE = `http://localhost:${site.address().port}/`, HOME = SITE + 'zhop/';
let main = await broker();
const direct = { brokers: [main.url], ice: [] };

/* -------------------------------------------------------------- Fenster */
const FLAGS = ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--disable-features=WebRtcHideLocalIpsWithMdns'];
const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: [...FLAGS, '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] });
const windows = [], log = [];
const setup = (name, conf, more, deaf = false) => [JSON.stringify({ name, quality: 'niedrig', bots: 0, ...more }), conf, deaf];

async function open(name, { at = HOME, hash = '', conf = direct, deaf, pad = false, ...settings } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 640, height: 360 } }), page = await ctx.newPage(), asked = new Set(), files = new Set();
  await ctx.addInitScript(before, setup(name, conf, settings, deaf));
  if (pad) await ctx.addInitScript(gamepad);
  // Dass /rooms fehlt, ein Broker weg ist, eine Leitung nicht zustande kommt und jemand die alte Version hat, gehört hier dazu
  const note = (kind, text) => { if (!/ReadPixels|GPU stall|favicon|\/rooms|WebSocket connection to|WebSocket is closed before|Start fehlgeschlagen: Error: (Der Admin hat dich|Die Vermittlung|Eure Router|Abgebrochen|Das Spiel hat ein Update|Der Gastgeber hat noch die alte)/.test(text)) log.push(`${name}, ${kind}: ${text.slice(0, 300)}`); };
  page.on('pageerror', (e) => note('Ausnahme', String(e.stack ?? e)));
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') note(m.type(), `${m.text()} ${m.location()?.url ?? ''}`); });
  page.on('request', (r) => (r.url().startsWith(SITE) ? files : asked).add(r.url()));
  page.on('websocket', (s) => asked.add(s.url()));
  const W = {
    name, page, asked, files, ev: (fn, a) => page.evaluate(fn, a), info: () => page.evaluate(() => T.info()),
    box: (text) => page.locator('.hu-box').filter({ visible: true, hasText: text }).first(), text: (t) => page.getByText(t, { exact: true }).filter({ visible: true }).first(),
    shot: async (file) => { if (PICS) await page.screenshot({ path: `${PICS}/${file}.png` }); },
    async started() { await page.waitForFunction(() => globalThis.HOPS, null, { timeout: 60000 }); await page.evaluate(driver); },
    async reload() { await page.reload(); await W.started(); },
    inside: (ms = 20000) => until(async () => { const i = await W.info(); return i.mode === 'game' && i.online && i; }, ms),
    // Eigener Raum über den Knopf im Menü, Beitreten über den, zu dem der Einladungslink führt
    async create() { await W.box('Mit Freunden').click(); return (await W.inside())?.hash.slice(1) ?? ''; },
    async enter() { await W.box('Raum ').click(); return W.inside(); },
    async enterBy(room) { await W.ev((room) => { T.clicked = performance.now(); T.there = 0; HOPS.play({ mode: 'online', room }); }, room); return W.inside(); },
    // Der Raum im Worker, falls er bei uns läuft
    room: () => page.workers().find((w) => /server\/tab\.js/.test(w.url())),
    sees: async (who) => (await W.info()).all.find((f) => f.name === who),
    close: () => ctx.close(),
  };
  windows.push(W);
  await page.goto(`${at}?hand${hash}`); await W.started();
  return W;
}
// Alle sehen genau einander und niemanden doppelt
async function together(list, ms = 15000) {
  const want = list.map((w) => w.name).sort().join();
  return until(async () => { for (const w of list) { const i = await w.info(); if (i.mode !== 'game' || i.all.filter((f) => !f.bot).map((f) => f.name).sort().join() !== want) return false; } return true; }, ms);
}
const hosts = (list) => list.filter((w) => w.room());
// Hinstellen und warten, bis der Schutz nach dem Start vorbei ist und alle es sehen
async function place(host, ...list) {
  for (const [w] of list) await until(async () => (await w.info()).me.alive);
  await Promise.all(list.map(([w, ...at]) => w.ev((a) => T.put(...a), at)));
  await until(() => host.room().evaluate((list) => list.every(([name, x, z]) => { const { match } = room, f = [...match.who.values()].find((W) => W.f.name === name)?.f; return f && match.G.time > f.protect && Math.hypot(f.s.x - x, f.s.z - z) < 0.5; }), list.map(([w, x, , z]) => [w.name, x, z])));
  await sleep(400);
}
// A trifft B n mal, jeder Treffer kostet 21. -> so viel Leben sehen die anderen danach bei B
async function shoot(A, B, n, all) {
  await A.ev(([id, n]) => T.fire(id, n), [(await A.sees(B.name)).id, n]);
  let hp; await until(async () => { hp = await Promise.all(all.map(async (w) => (w === B ? (await B.info()).me : await w.sees(B.name)).hp)); return hp.every((x) => x === 100 - 21 * n); }, 2500);
  return hp;
}
if (PICS) mkdirSync(PICS, { recursive: true });

// Playwright hält jede Seite künstlich sichtbar. Für einen Tab, der wirklich verdeckt ist, braucht es ein eigenes Chrome und CDP von Hand.
// Ist ein Tab eine Minute verdeckt, 30 s still und ohne offene Leitung, lässt Chrome Timer nur noch einmal pro Minute laufen. Mit --mute-audio zählt Musik nicht als Ton, also ohne.
async function chrome() {
  const dir = mkdtempSync(join(tmpdir(), 'hops-chrome-')), file = join(dir, 'DevToolsActivePort'), wait = new Map(), workers = [];
  const proc = spawn(CHROME, ['--headless=new', ...FLAGS, '--remote-debugging-port=0', `--user-data-dir=${dir}`, '--no-first-run', '--disable-component-update', '--disable-background-networking', '--disable-sync', 'about:blank'], { stdio: 'ignore' });
  await until(() => existsSync(file) && readFileSync(file, 'utf8').includes('\n'), 20000);
  const [port, path] = readFileSync(file, 'utf8').split('\n'), ws = new WebSocket(`ws://127.0.0.1:${port}${path}`); let n = 0;
  await new Promise((r) => { ws.onopen = r; });
  ws.onmessage = (e) => { const m = JSON.parse(e.data); wait.get(m.id)?.(m); wait.delete(m.id); if (m.method === 'Target.attachedToTarget' && /server\/tab\.js/.test(m.params.targetInfo.url)) workers.push(m.params.sessionId); };
  const send = (method, params = {}, sessionId) => new Promise((yes, no) => { wait.set(++n, (m) => (m.error ? no(new Error(`${method}: ${m.error.message}`)) : yes(m.result))); ws.send(JSON.stringify({ id: n, method, params, sessionId })); });
  const run = async (id, fn, a) => { const r = await send('Runtime.evaluate', { expression: `(${fn})(${JSON.stringify(a)})`, awaitPromise: true, returnByValue: true }, id); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text); return r.result.value; };
  return {
    async tab(url, init) {
      const { targetId } = await send('Target.createTarget', { url: 'about:blank' }), { sessionId: id } = await send('Target.attachToTarget', { targetId, flatten: true });
      await send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: false, flatten: true }, id); await send('Page.enable', {}, id);
      await send('Page.addScriptToEvaluateOnNewDocument', { source: `(${before})(${JSON.stringify(init)})` }, id);
      await send('Page.navigate', { url }, id);
      return { ev: (fn, a) => run(id, fn, a), room: (fn, a) => run(workers.at(-1), fn, a), front: () => send('Target.activateTarget', { targetId }) };
    },
    // Ordentlich beenden, sonst schreibt es noch in den Ordner, während wir ihn löschen
    async close() { const gone = new Promise((r) => { proc.once('exit', r); }); send('Browser.close').catch(() => {}); await gone; rmSync(dir, { recursive: true, force: true, maxRetries: 9 }); },
  };
}
// Zählt im Worker mit, wie oft der Raum wirklich rechnet
const count = () => { const { match } = room, { tick } = match; globalThis.ticks = 0; match.tick = (t) => { ticks++; return tick.call(match, t); }; };
const rate = async (ask, ms = 5000) => { const now = () => ask(() => [ticks, performance.now()]), a = await now(); await sleep(ms); const b = await now(); return (b[0] - a[0]) / (b[1] - a[1]) * 1000; };

/* ---------------------------------------------------------------- Prüfungen */
// Das Paket, so wie es auf der Seite liegt, ohne alles, was die anderen Teile hier einsetzen. Niemand klickt, also darf auch nichts nach außen gehen
if (PACK) await part('Paket', async () => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } }), page = await ctx.newPage(), asked = [], lost = []; windows.push(ctx);
  page.on('request', (r) => { if (!r.url().startsWith(SITE)) asked.push(r.url()); }); page.on('websocket', (s) => asked.push(s.url()));
  page.on('response', (r) => { if (r.status() >= 400) lost.push(r.url().slice(SITE.length - 1)); }); page.on('pageerror', (e) => log.push('Paket, Ausnahme: ' + String(e.stack ?? e).slice(0, 300)));
  await page.addInitScript(() => { const R = globalThis.RTCPeerConnection; globalThis.LINES = 0; globalThis.RTCPeerConnection = class extends R { constructor(...a) { super(...a); LINES++; } }; });
  await page.goto(`${HOME}#ABCDE`); await page.waitForFunction(() => globalThis.HOPS && !document.querySelector('#boot'), null, { timeout: 60000 });
  ok(await page.evaluate(() => globalThis.HOPS_DIRECT === true), 'Die Zeile in index.html schaltet Online ein');
  ok(await until(() => page.locator('.hu-box').filter({ visible: true, hasText: 'Raum ABCDE' }).count(), 8000), 'Wer einen Einladungslink öffnet, sieht den Raum im Menü'); await sleep(4000);
  ok(!asked.length && !await page.evaluate(() => LINES), 'Vor dem Klick geht nichts nach außen', asked);
  ok(lost.every((p) => p === '/favicon.ico'), 'Keine Datei fehlt, und niemand fragt nach einem Server', lost);
});

// Beide spielen nur mit dem Controller. Gewartet wird auf Bilder und auf das, was passieren soll, nicht auf die Uhr: Unter Last schafft ein Fenster in 150 ms kein einziges Bild
await part('Controller', async () => {
  const LB = 4, RT = 7, MENU = 9;
  const hold = (W, i, on) => W.ev(([i, on]) => { GP.buttons[i] = { pressed: on, value: +on }; const end = T.n + 3; return new Promise((r) => { const t = setInterval(() => { if (T.n >= end) { clearInterval(t); r(); } }, 5); }); }, [i, on]);
  const tap = async (W, i) => { await hold(W, i, true); await hold(W, i, false); };
  const press = async (W, text) => { await W.ev((text) => [...document.querySelectorAll('.hu-box')].find((b) => b.textContent.includes(text) && b.getClientRects().length).focus(), text); await tap(W, 0); };
  const mode = (W, want) => until(async () => (await W.info()).mode === want, 3000);
  const A = await open('Anna', { pad: true });
  await tap(A, 2); await press(A, 'Mit Freunden'); // der erste Druck weckt ihn nur
  const code = (await A.inside())?.hash.slice(1) ?? '';
  ok(/^[A-Z0-9]{5}$/.test(code), 'Anna macht mit A einen Raum auf', code);
  const B = await open('Bodo', { pad: true, hash: `#${code}` });
  await tap(B, 2); await press(B, 'Raum ');
  ok(await B.inside() && await together([A, B]), 'Bodo kommt über den Link dazu, auch mit A');
  ok(await B.ev(() => HOPS.input.free && !document.pointerLockElement), 'Den Mausfang braucht er dafür nicht');

  await place(A, [A, -10, 0.02, 0, EAST], [B, 0, 0.02, 0, WEST]);
  const from = (await B.info()).me.at; let at, seen;
  await B.ev(() => { GP.axes[0] = 1; }); await hold(B, LB, true);
  await until(async () => far(from, (await B.info()).me.at) > 3);
  await B.ev(() => { GP.axes[0] = 0; }); await hold(B, LB, false);
  await until(async () => { at = (await B.info()).me.at; await sleep(200); seen = (await A.sees('Bodo')).at; return far(at, (await B.info()).me.at) < 0.01 && far(at, seen) < 0.1; });
  ok(far(from, at) > 3 && far(at, seen) < 0.1, 'Er läuft mit Stick und LB, Anna sieht ihn am selben Ort', `${far(from, at).toFixed(1)} m gelaufen, ${(far(at, seen) * 100).toFixed(1)} cm daneben`);

  await place(A, [A, -10, 0.02, 0, EAST], [B, 0, 0.02, 0, WEST]);
  await B.ev((id) => { T.look(id); GP.buzz = 0; }, (await B.sees('Anna')).id);
  await hold(B, RT, true); await until(async () => (await A.info()).me.hp < 100); await hold(B, RT, false);
  let hp = []; await until(async () => { hp = [(await A.info()).me.hp, (await B.sees('Anna')).hp]; return hp[0] < 100 && hp[0] === hp[1]; }, 2500);
  ok(hp[0] < 100 && hp[0] === hp[1], 'Er trifft sie mit RT, beide sehen gleich viel Leben', hp);
  const buzz = await B.ev(() => GP.buzz); ok(buzz > 0, 'Dabei rüttelt sein Controller', buzz);
  await tap(B, MENU); ok(await mode(B, 'pause'), 'Die Menütaste macht Pause'); await tap(B, MENU); ok(await mode(B, 'game'), 'und wieder weiter');
});

await part('Zu zweit', async () => {
  const A = await open('Anna'), code = await A.create();
  ok(/^[A-Z0-9]{5}$/.test(code), 'Anna macht einen Raum auf, der Code steht in der Adresse', `${code}, vom Klick bis zum Spiel ${(await A.info()).took} ms`);
  const B = await open('Bodo', { hash: `#${code}` });
  ok(await B.enter(), 'Bodo kommt über den Link dazu', `vom Klick bis zum Spiel ${(await B.info()).took} ms`);
  ok(await together([A, B]), 'Beide sehen sich');
  await place(A, [A, -10, 0.02, 0, EAST], [B, 0, 0.02, 0, WEST]);
  const [a, b] = [await B.sees('Anna'), await A.sees('Bodo')], [ma, mb] = [(await A.info()).me, (await B.info()).me];
  ok(far(a.at, ma.at) < 0.05 && far(b.at, mb.at) < 0.05, 'und zwar am richtigen Ort', `${(far(a.at, ma.at) * 100).toFixed(1)} und ${(far(b.at, mb.at) * 100).toFixed(1)} cm daneben, Ping bei Bodo ${mb.ping} ms`);
  await Promise.all([A.shot('1-anna-sieht-bodo'), B.shot('1-bodo-sieht-anna')]);
  const h1 = await shoot(B, A, 2, [A, B]), h2 = await shoot(A, B, 1, [A, B]);
  ok(h1.join() === '58,58' && h2.join() === '79,79', 'Treffer zählen in beide Richtungen, überall gleich viel Leben', { anna: h1, bodo: h2 });
  await B.ev((id) => T.fire(id, 5), a.id);
  ok(await until(async () => { const [i, k] = [await A.info(), await B.info()]; return i.me.s[2] === 1 && k.me.s[1] === 1 && k.all.find((f) => f.name === 'Anna').s[2] === 1; }, 4000), 'Kill des Gastes gegen den Gastgeber: Punkte bei beiden', { bodo: (await B.info()).me.s, anna: (await A.info()).me.s });
  ok(await until(async () => (await A.info()).me.alive, 6000), 'Anna steht wieder auf');
  ok(main.lines.size === 1 && [...A.asked, ...B.asked].every((u) => u === main.url), 'Nur der Gastgeber ist noch beim Broker, und niemand fragt sonst irgendwen', [...new Set([...A.asked, ...B.asked])]);
  await A.page.keyboard.press('Escape'); await sleep(200); await A.box('Runde verlassen').click(); const t = Date.now();
  ok(await until(() => !A.room() && B.room(), 9000), 'Anna verlässt die Runde: Ihr Worker ist weg, Bodo macht wieder auf'); await together([B]);
  ok((await B.info()).hash === `#${code}` && !(await B.info()).error, 'unter demselben Code', `nach ${Date.now() - t} ms, ${(await B.info()).net}`);
  ok(await A.enterBy(code) && await together([A, B]) && hosts([A, B])[0] === B, 'Anna kommt als Gast zurück', `vom Klick bis zum Spiel ${(await A.info()).took} ms`);
});

// Anna hält ohne Zielfernrohr auf Bodo, der vor ihr hin und her läuft. Jeder Schuss muss sitzen, und beide Fenster müssen dasselbe glauben
await part('Nur Sniper', async () => {
  const A = await open('Anna', { rules: 'lotse' }), code = await A.create(), B = await open('Bodo', { hash: `#${code}` });
  ok(await B.enter() && await together([A, B]) && (await Promise.all([A, B].map((w) => w.ev(() => `${HOPS.G.mode.name} ${HOPS.G.fighters.every((f) => f.exact && f.slot === 2)}`)))).join() === 'Nur Sniper true,Nur Sniper true', 'Beide spielen „Nur Sniper“, jeder hat das Scharfschützengewehr in der Hand');
  for (const [S, Z] of [[A, B], [B, A]]) {
    await place(A, [S, -18, 0.02, 0, EAST], [Z, 10, 0.02, 0, WEST]); // 28 m freie Gasse
    await Z.ev(() => { const z0 = HOPS.me.s.z; let way = 1; T.pilot = (i) => { const { z } = HOPS.me.s; if (z > z0 + 3) way = -1; else if (z < z0 - 1) way = 1; return { ...i, yaw: HOPS.input.yaw = way > 0 ? Math.PI : 0, f: 1 }; }; });
    const was = { k: (await S.info()).me.s[1], d: (await Z.info()).me.s[2] }, id = (await S.sees(Z.name)).id;
    const r = await S.ev((id) => new Promise((done) => {
      const R = { shots: 0, hits: 0, ads: 0, spread: 1 }, t0 = performance.now(), f = HOPS.G.byId.get(id), a = HOPS.bus.on('shot', (d) => { if (d.id === 'me') R.shots++; }), b = HOPS.bus.on('hit', (d) => { if (d.from === 'me') { R.hits++; R.tags = d.tags.join(); R.far = Math.round(d.dist); } }); let n = 0;
      T.pilot = (i) => {
        T.look(id); R.ads = Math.max(R.ads, HOPS.me.ads); R.spread = HOPS.logic.hudInfo(HOPS.me, HOPS.G.time).spread;
        if (R.shots || performance.now() - t0 > 8000) { if (++n > 20) { T.pilot = null; a?.(); b?.(); done(R); } return { ...i, fire: false }; }
        const fire = f.alive && performance.now() - t0 > 700;
        return { ...i, yaw: HOPS.input.yaw, pitch: HOPS.input.pitch, exact: fire, fire, fireTap: fire, ads: false };
      };
    }), id);
    const both = await until(async () => { const i = (await S.info()).me.s[1] - was.k, k = (await Z.info()).me.s[2] - was.d; return i === 1 && k === 1; }, 4000);
    ok(r.shots === 1 && r.hits === 1 && r.ads === 0 && r.spread === 0 && both, `${S.name} schießt aus der Hüfte auf ${Z.name}: Ein Schuss, ein Kill, bei beiden`, r);
    if (S === A) await A.shot('1b-nur-sniper');
    await Z.ev(() => { T.pilot = null; }); await until(async () => (await Z.info()).me.alive, 6000);
  }
});

await part('Zu dritt', async () => {
  const A = await open('Anna'), code = await A.create(), [B, C] = await Promise.all(['Bodo', 'Cleo'].map((n) => open(n, { hash: `#${code}` })));
  await Promise.all([B.enter(), C.enter()]);
  ok(await together([A, B, C]), 'Drei Fenster, alle sehen alle');
  await place(A, [B, -10, 0.02, 0, EAST], [C, 0, 0.02, 0, WEST], [A, -5, 0.02, 8, 0]);
  const hp = await shoot(B, C, 2, [A, B, C]); ok(hp.join() === '58,58,58', 'Gast trifft Gast', hp);

  let t = Date.now(); const again = B.reload();
  ok(await until(async () => !await A.sees('Bodo'), 3000, 20), 'Gast lädt neu: Bei den anderen ist er gleich weg', `nach ${Date.now() - t} ms`); await again;
  ok(await B.enter() && await together([A, B, C]) && hosts([A, B, C])[0] === A, 'und kommt über den Link wieder, einmal und nicht doppelt', `vom Klick bis zum Spiel ${(await B.info()).took} ms`);

  t = Date.now(); const back = A.reload();
  ok(await until(async () => (await B.info()).net.endsWith('lost') && (await C.info()).net.endsWith('lost'), 3000, 20), 'Gastgeber lädt neu: Die Gäste wissen es sofort', `nach ${Date.now() - t} ms`);
  ok(await together([B, C]) && hosts([B, C]).length === 1, 'Einer übernimmt, beide sind wieder drin', `nach ${Date.now() - t} ms, ${hosts([B, C])[0]?.name} hat den Raum`); await back;
  ok(await A.enter() && await together([A, B, C]) && hosts([A, B, C]).length === 1, 'Anna kommt als Gast dazu', `vom Klick bis zum Spiel ${(await A.info()).took} ms`);

  const [H] = hosts([A, B, C]), rest = [A, B, C].filter((w) => w !== H);
  t = Date.now(); await H.page.close();
  ok(await until(async () => hosts(rest).length === 1, 9000) && await together(rest), `${H.name} schließt den Tab: Ein anderer übernimmt`, `nach ${Date.now() - t} ms, ${hosts(rest)[0]?.name} hat den Raum`);
  ok(rest.length === 2 && (await Promise.all(rest.map((w) => w.info()))).every((i) => i.hash === `#${code}` && !i.error), 'Der Code bleibt, kein Fehler im Bild');
});

// Abpfiff in einer Zehntelsekunde. sec: So lange dauert die Abstimmung danach höchstens
const whistle = async (host, list, sec = 60) => {
  for (const w of list) await w.ev(() => { T.ev.length = T.modes.length = 0; });
  await host.room().evaluate(() => { room.match.G.match.left = 0.1; });
  await until(() => host.room().evaluate((sec) => { const { match } = room; if (match.poll) match.poll.until = match.G.time + sec; return !!match.poll; }, sec));
};
const mode = (list, want, ms = 8000) => until(async () => (await Promise.all(list.map((w) => w.ev(() => HOPS.mode)))).every((m) => m === want), ms);
const votes = (w) => w.ev(() => T.ev.filter(([type]) => type === 'votes').at(-1)?.[1]);
// Der Stimmzettel auf der Endtafel, mit echten Klicks. hold und tap: Knöpfe am nachgemachten Controller (open mit pad: true)
const hold = (W, i, on) => W.ev(([i, on]) => { GP.buttons[i] = { pressed: on, value: +on }; const end = T.n + 3; return new Promise((r) => { const t = setInterval(() => { if (T.n >= end) { clearInterval(t); r(); } }, 5); }); }, [i, on]);
const tap = async (W, i) => { await hold(W, i, true); await hold(W, i, false); };
const tile = (W, n) => W.page.locator('.hu-stimmen [role=radio]').filter({ has: W.page.getByText(n, { exact: true }) });
const sheet = (W) => W.ev(() => [...document.querySelectorAll('.hu-stimmen [role=radio]')].filter((e) => e.querySelector('.hu-stapel i') || e.getAttribute('aria-checked') === 'true' || e.querySelector('.hu-stempel')).map((e) => `${e.querySelector('b').textContent}${e.getAttribute('aria-checked') === 'true' ? ' ich' : ''} ${e.querySelector('u').textContent}${e.querySelector('.hu-stempel')?.textContent ?? ''}`).join(', '));
const clock = (W) => W.ev(() => document.querySelector('.hu-stimmen header span').innerText);
const focus = (W) => W.ev(() => document.activeElement.getAttribute('aria-label') || document.activeElement.textContent || document.activeElement.tagName);
const TILE = { ffa: 'Frei für alle', leiter: 'Waffenleiter', freibad: 'Freibad', bahnhof: 'Bahnhof', gipfel: 'Gipfelstation', kranplatz: 'Kranplatz', nacht: 'Kranplatz bei Nacht' };
const vote = async (w, { map, rules }) => { for (const id of [rules, map]) if (id) await tile(w, TILE[id]).click(); };
const place2 = (w) => w.ev(() => `${HOPS.map.id} ${HOPS.G.mode.id}`);
// Alle spielen dort, sehen genau einander, und bei keinem war die Leitung weg
const moved = (list, want, ms = 15000) => until(async () => {
  const at = await Promise.all(list.map(place2));
  return at.every((x) => want.includes(x) && x === at[0]) && await together(list, 1) && (await Promise.all(list.map((w) => w.info()))).every((i) => !/lost|gone/.test(i.net)) && at[0];
}, ms);
await part('Abstimmung', async () => {
  const A = await open('Anna'), code = await A.create(), [B, C] = await Promise.all(['Bodo', 'Cleo'].map((n) => open(n, { hash: `#${code}` }))); await B.enter(); await together([A, B]);
  await whistle(A, [A, B]);
  ok(await mode([A, B], 'end'), 'Abpfiff: Beide stehen vor der Endtafel');
  const list = await Promise.all([A, B].map(votes));
  ok(list.every((v) => v?.voters === 2 && v.maps.length > 6 && v.modes.length > 4 && !v.next), 'und können über Map und Spielart abstimmen', list[0] && `${list[0].maps.join(' ')}, ${list[0].modes.join(' ')}`);
  const name = B.page.locator('.hu-namen input').filter({ visible: true }).first(); await name.fill('Berta'); await name.press('Enter'); B.name = 'Berta';
  ok(await until(async () => (await A.sees('Berta')) && (await B.info()).me.name === 'Berta', 3000), 'Bodo heißt ab jetzt Berta, auch bei Anna', (await A.info()).all.map((f) => f.name));

  let t = Date.now(); await vote(A, { map: 'freibad', rules: 'leiter' });
  ok(await until(async () => { const [a, b] = await Promise.all([A, B].map(votes)); return a.map.freibad?.join() === 'me' && b.rules.leiter?.length === 1 && b.rules.leiter[0] !== 'me'; }, 3000), 'Annas Stimme sehen beide');
  await vote(B, { map: 'freibad', rules: 'leiter' });
  ok(await moved([A, B], ['freibad leiter']), 'Beide wollen ins Freibad, mit der Waffenleiter: Da sind sie', `nach ${((Date.now() - t) / 1000).toFixed(1)} s`);
  ok((await Promise.all([A, B].map((w) => w.ev(() => T.modes.join())))).every((m) => /^(game,)?(replay,)?end,game$/.test(m)), 'ohne dass zwischendurch das Menü kam', await B.ev(() => T.modes.join()));
  ok(hosts([A, B])[0] === A && (await B.info()).hash === `#${code}`, 'Der Raum läuft weiter bei Anna, unter demselben Code');
  await B.ev(() => T.run(true)); await sleep(1500); await B.ev(() => T.run(false)); let gap;
  ok(await until(async () => (gap = far((await A.sees('Berta')).at, (await B.info()).me.at)) < 0.1, 4000), 'Berta läuft dort herum, Anna sieht sie am richtigen Ort', `${(gap * 100).toFixed(1)} cm daneben`);

  // Jetzt zu dritt: Cleo kommt erst in der Pause dazu, Berta geht, und die beiden übrigen sind sich nicht einig
  await whistle(A, [A, B]); await mode([A, B], 'end'); await C.box('Raum ').click();
  ok(await mode([C], 'end', 20000) && await until(async () => (await votes(C))?.voters === 3, 3000), 'Cleo kommt in der Pause dazu, landet gleich auf der Endtafel und darf mit abstimmen', await C.ev(() => T.modes.join()));
  await vote(A, { map: 'bahnhof', rules: 'ffa' }); await vote(C, { map: 'gipfel', rules: 'ffa' }); await sleep(300); await B.ev(() => HOPS.leave());
  ok(await until(async () => (await votes(A)).voters === 2, 3000) && await mode([B], 'menu', 1000), 'Berta geht mitten in der Abstimmung, sie zählt nicht mehr mit');
  t = Date.now(); const to = await moved([A, C], ['bahnhof ffa', 'gipfel ffa']); ok(to, 'Gleichstand: Das Los entscheidet, und beide landen auf derselben Map', `${to}, nach ${((Date.now() - t) / 1000).toFixed(1)} s`);

  // Niemand stimmt ab: Es geht genauso weiter, ohne neu zu laden
  await whistle(A, [A, C], 1); ok(await mode([A, C], 'end') && await mode([A, C], 'game') && await place2(A) === to && await place2(C) === to, 'Keiner stimmt ab: Es bleibt bei Map und Spielart');
});

// Der Raum zieht mitten in der Runde um, ohne Abstimmung
const shift = (host, map, rules = 'ffa') => host.room().evaluate(async ([map, rules]) => {
  const { match } = room, next = { map, rules };
  match.poll = { until: 0, next }; match.onmove(next);
  while (match.poll.set === undefined) await new Promise((r) => setTimeout(r, 20));
  match.change();
}, [map, rules]);
// Diese Karte kommt bei w erst nach ms an
const slow = (w, map, ms) => w.page.route(new RegExp(`/maps/${map}\\.js`), async (r) => { await sleep(ms); await r.continue().catch(() => {}); });
// Die Admin-Tafel in einem Fenster bedienen
const P = (w) => w.page.keyboard.press('KeyP');
function desk(w) {
  w.page.setDefaultTimeout(8000);
  const board = w.page.locator('.hu-admin'), rule = (g, v) => board.getByRole('radiogroup', { name: g, exact: true }).getByRole('radio', { name: v, exact: true }).click();
  return { board, rule, click: (t) => board.getByText(t, { exact: true }).filter({ visible: true }).first().click(), tab: (name) => board.getByRole('tab', { name }).click() };
}
await part('Admin gegen Bots', async () => {
  const Z = await open('Zoe', { bots: 3 }); await Z.ev(() => { HOPS.play({ mode: 'solo', map: 'kranplatz', rules: 'ffa' }); }); await mode([Z], 'game', 20000); await P(Z); await sleep(300);
  ok((await Z.info()).mode === 'game' && await Z.page.locator('.hu-admin').count() === 0, 'Ohne Schlüssel macht P auch gegen Bots nichts'); await Z.close();
  const A = await open('Anna', { bots: 3, hash: `#admin=${KEY}` }), { board, rule, click, tab } = desk(A);
  await A.ev(() => { HOPS.play({ mode: 'solo', map: 'kranplatz', rules: 'ffa' }); }); await mode([A], 'game', 20000); await P(A);
  ok(await until(() => board.isVisible(), 3000) && (await A.info()).mode === 'pause', 'Gegen Bots: P macht Pause und die Tafel auf');
  await rule('Tempo', 'Irre'); await rule('Leben', '200'); ok(await until(() => A.ev(() => HOPS.world.pace === 2 && HOPS.me.hp === 200), 2000), 'Regeln gelten sofort'); await A.shot('admin-1-bots');
  await tab('Mitspieler'); await board.getByLabel('Wie viele Bots').fill('6'); ok(await until(() => A.ev(() => HOPS.G.fighters.length === 7), 3000), 'Sechs statt drei Bots'); await P(A); ok(await mode([A], 'game', 3000), 'P geht zurück ins Spiel');
  await P(A); await tab('Karte'); await rule('Karte', 'Bahnhof'); await click('Los'); ok(await until(() => A.ev(() => HOPS.map.id === 'bahnhof' && HOPS.mode === 'game' && HOPS.world.pace === 2), 15000), 'Andere Karte, die Regeln bleiben');
  await P(A); await tab('Runde'); await click('Beenden'); ok(await mode([A], 'end', 15000), 'Beenden führt zur Endtafel'); await A.ev(() => HOPS.leave()); await mode([A], 'menu');
  ok(await A.ev(() => HOPS.world.pace === 1), 'Im Menü ist alles wieder normal');
});
await part('Admin online', async () => {
  const A = await open('Anna', { hash: `#admin=${KEY}` }), { board, rule, click, tab } = desk(A);
  ok(await A.ev(() => location.hash === ''), 'Der Schlüssel ist sofort aus der Adresse weg'); await A.reload(); // er bleibt im Browser
  const code = await A.create(), B = await open('Bodo', { hash: `#${code}` }), C = await open('Cleo', { hash: `#${code}` }), list = [A, B, C]; await B.enter(); await C.enter(); await together(list);
  ok(await until(() => A.ev(() => HOPS.world.pace === 1 && HOPS.G.admin?.boss === 'me'), 3000), 'Online fängt es normal an, Anna ist Admin');
  await P(B); await sleep(300); ok((await B.info()).mode === 'game' && await B.page.locator('.hu-admin').count() === 0, 'Bei Bodo macht P nichts'); await B.page.keyboard.press('Escape'); await mode([B], 'pause'); ok(await B.page.locator('.hu-box').filter({ visible: true, hasText: /^Admin$/ }).count() === 0, 'und in seiner Pause steht kein Admin'); await B.ev(() => HOPS.resume());
  await B.ev(() => { T.ev.length = 0; }); await P(A); await until(() => board.isVisible()); const t = Date.now(); await rule('Schwerkraft', 'Mond'); const all = (fn) => until(async () => (await Promise.all(list.map((w) => w.ev(fn)))).every(Boolean), 3000);
  ok(await all(() => HOPS.world.pull === 0.3), 'Schwerkraft: Mond gilt bei allen dreien', `nach ${Date.now() - t} ms`); await rule('Tempo', 'Schnell'); await rule('Leben', '200'); ok(await all(() => HOPS.world.pace === 1.4 && HOPS.me.hp === 200), 'Tempo und Leben auch');
  ok(await B.ev(() => T.ev.some(([type, d]) => type === 'call' && /Mond/.test(d.big))), 'und Bodo liest, was Anna verstellt hat'); await A.shot('admin-2-online'); await B.shot('admin-3-bodo');
  // Ein Stück laufen und springen: Bei allen dieselben Gesetze, also glaubt das Match die Bewegung und die Bilder passen
  await B.ev(() => T.run(true)); await sleep(3000); await B.ev(() => T.run(false)); let gap; ok(await until(async () => (gap = far((await A.sees('Bodo')).at, (await B.info()).me.at)) < 0.1, 4000), 'Nach Mondsprüngen sieht Anna Bodo am richtigen Ort', `${(gap * 100).toFixed(1)} cm`);
  await tab('Mitspieler'); await A.shot('admin-4-leute'); await board.getByRole('button', { name: 'Bodo herholen' }).click(); ok(await until(async () => { const [a, b] = [(await A.info()).me, (await B.info()).me]; return far(a.at, b.at) < 6; }, 3000), 'Bodo steht neben Anna');
  await board.getByLabel('Wie viele Bots').fill('2'); ok(await until(async () => (await C.info()).all.length === 5, 4000), 'Zwei Bots dazu, Cleo sieht sie');
  await tab('Runde'); await board.locator('.hu-feld').fill('Hallo pp P'); await board.locator('.hu-feld').press('Enter'); ok(await until(() => C.ev(() => T.ev.some(([type, d]) => type === 'call' && d.big === 'Hallo pp P')), 2000) && (await A.info()).mode === 'pause', 'Ansage kommt an, und P im Textfeld schließt nichts');
  await tab('Mitspieler'); await board.getByLabel('Wie viele Bots').fill('0'); await until(async () => (await C.info()).all.length === 3, 4000);
  await tab('Karte'); await rule('Karte', 'Freibad'); await rule('Spielart', 'Waffenleiter'); await click('Los'); ok(await until(async () => (await Promise.all(list.map(place2))).every((x) => x === 'freibad leiter') && await mode([B, C], 'game', 1), 30000), 'Alle ziehen mitten in der Runde um, Bodo und Cleo spielen gleich weiter');
  ok(await until(() => A.ev(() => HOPS.map.id === 'freibad' && HOPS.G.admin?.boss === 'me'), 9000) && await board.isVisible() && (await A.info()).mode === 'pause', 'Annas Tafel bleibt dabei offen'); ok(await all(() => HOPS.world.pull === 0.3 && HOPS.G.rules.hp === 200), 'Die Regeln ziehen mit');
  await tab('Mitspieler'); const kick = board.getByRole('button', { name: /^Cleo .*rauswerfen/ }); await kick.click(); await sleep(400); await kick.click(); ok(await mode([C], 'menu', 4000), 'Cleo fliegt raus', (await C.info()).error);
  await sleep(300); await C.ev((room) => { HOPS.play({ mode: 'online', room }); }, code); await sleep(2500); ok((await A.info()).all.every((f) => f.name !== 'Cleo'), 'und kommt nicht wieder rein', (await C.info()).error);
  // Als Gast im Raum von jemand anderem geht es auch, und wer den Raum hat, kommt trotzdem nicht ran
  await A.ev(() => HOPS.leave()); ok(await until(() => B.room() && B.ev(() => HOPS.G.online && HOPS.world.pull === 1), 12000) && await B.ev(() => !HOPS.G.admin?.boss), 'Anna geht: Bodo hat den Raum, aber kein Admin, und alles ist normal');
  ok(await A.enterBy(code) && await until(() => A.ev(() => HOPS.G.admin?.boss === 'me'), 4000), 'Anna kommt als Gast zurück und ist wieder Admin'); await P(A); await tab('Regeln'); await rule('Schwerkraft', 'Mond'); ok(await until(() => B.ev(() => HOPS.world.pull === 0.3), 3000), 'und stellt bei Bodo um');
});
await part('Umzug', async () => {
  const A = await open('Anna'), code = await A.create(), B = await open('Bodo', { hash: `#${code}` }), list = [A, B]; await B.enter(); await together(list);
  const modes = (w) => w.ev(() => T.modes.join()), fresh = () => Promise.all(list.map((w) => w.ev(() => { T.ev.length = T.modes.length = 0; })));
  await fresh(); await B.ev(() => T.run(true)); await shift(A, 'freibad', 'leiter');
  ok(await moved(list, ['freibad leiter']) && (await Promise.all(list.map(modes))).join() === 'game,game', 'Mitten in der Runde: Beide spielen einfach auf der neuen Map weiter', await modes(B));
  await B.ev(() => T.run(false)); let gap; ok(await until(async () => (gap = far((await A.sees('Bodo')).at, (await B.info()).me.at)) < 0.1, 4000), 'Anna sieht Bodo dort am richtigen Ort', `${(gap * 100).toFixed(1)} cm daneben`);

  await fresh(); await B.page.keyboard.press('Escape'); ok(await mode([B], 'pause'), 'Bodo macht Pause'); await shift(A, 'bahnhof');
  ok(await until(async () => await place2(B) === 'bahnhof ffa' && await B.ev(() => HOPS.G.known), 9000) && (await modes(B)).endsWith('pause'), 'und bleibt beim Umzug in der Pause', await modes(B));
  await B.ev(() => HOPS.resume()); ok(await moved(list, ['bahnhof ffa']), '„Weiter“ führt auf die neue Map');

  await slow(B, 'gipfel', 2500); await shift(A, 'gipfel'); await mode([A], 'game'); await shift(A, 'nachtschicht');
  ok(await moved(list, ['nachtschicht ffa']), 'Bodo lädt noch, da zieht der Raum schon wieder um: Er kommt gleich hinterher');

  await slow(B, 'tempel', 3000); await fresh(); await shift(A, 'tempel'); await until(async () => (await B.ev(() => T.ev.some(([type]) => type === 'next')))); await sleep(200); const t = Date.now(); await B.ev(() => HOPS.leave());
  ok(await mode([B], 'menu', 1000), 'Bodo geht, während die Karte noch lädt: sofort im Menü', `nach ${Date.now() - t} ms`);
  await B.ev(() => { HOPS.play({ mode: 'solo', map: 'kranplatz' }); }); const alone = await mode([B], 'game', 6000); await sleep(3500 - Math.min(3500, Date.now() - t));
  ok(alone && await place2(B) === 'kranplatz ffa' && (await modes(B)).endsWith('menu,game') && !(await B.info()).online, 'und kann gleich allein spielen, die Karte von vorhin funkt nicht dazwischen', await modes(B));
  ok(await until(async () => (await A.info()).all.length === 1, 3000) && await place2(A) === 'tempel ffa', 'Anna spielt dort weiter');

  // Beitreten genau im Umzug: Cleo lädt noch die alte Karte
  const C = await open('Cleo', { hash: `#${code}` }); await slow(C, 'tempel', 2000); await C.box('Raum ').click(); await until(() => A.room().evaluate(() => room.match.humans === 2)); await shift(A, 'kinderzimmer', 'paket');
  ok(await moved([A, C], ['kinderzimmer paket']), 'Cleo tritt bei, während der Raum umzieht, und landet gleich richtig', await modes(C));
  await C.ev(() => HOPS.leave()); await mode([C], 'menu');

  // Der Gastgeber geht, während abgestimmt wird
  ok(await B.enterBy(code) && await moved([A, B], ['kinderzimmer paket']), 'Bodo kommt wieder dazu'); await whistle(A, [A, B]); await mode([A, B], 'end'); await vote(B, { map: 'nacht' }); await sleep(200); await A.ev(() => HOPS.leave());
  ok(await until(() => B.room(), 9000) && await together([B]) && await place2(B) === 'kinderzimmer paket', 'Anna geht mitten in der Abstimmung: Bodo hat den Raum und spielt weiter', (await B.info()).net);
});

/* ------------------------------------------------- Endtafel: echte Klicks auf den Stimmzettel, Bodo nur mit Controller (vom Menü-Thread) */
await part('Endtafel', async () => {
  const A = await open('Anna'), code = await A.create(), B = await open('Bodo', { hash: `#${code}`, pad: true }); await B.enter(); await together([A, B]);
  await A.page.setViewportSize({ width: 1280, height: 720 }); await B.page.setViewportSize({ width: 900, height: 500 });
  await whistle(A, [A, B], 30); ok(await mode([A, B], 'end'), 'Abpfiff: Beide stehen vor der Endtafel');
  await sleep(1500); ok(await A.page.locator('.hu-stimmen').isVisible() && await B.page.locator('.hu-stimmen').isVisible(), 'Der Stimmzettel steht bei beiden', await clock(A)); await A.shot('e1-anna-leer'); await B.shot('e1-bodo-leer');
  ok(await A.page.locator('.hu-stimmen canvas').count() === 8 && !await A.page.locator('.hu-gleich').isVisible(), 'Acht Karten mit Bild, „Nächste Runde in …“ ist weg', await A.page.locator('.hu-stimmen canvas').count());
  await tile(A, 'Freibad').click(); await tile(A, 'Waffenleiter').click();
  ok(await until(async () => /Waffenleiter 1, Freibad 1/.test(await sheet(B)) && /Waffenleiter ich 1, Freibad ich 1/.test(await sheet(A)), 3000), 'Anna klickt, beide sehen ihre Stimmen', `${await sheet(A)} | ${await sheet(B)} | ${await clock(A)} | ${await clock(B)}`);
  await A.page.locator('.hu-stimmen button', { hasText: 'Nochmal dasselbe' }).click(); ok(await until(async () => /Frei für alle 1, Kranplatz 1/.test(await sheet(B)), 3000), '„Nochmal dasselbe“ stimmt für beides', await sheet(B));
  await tile(A, 'Freibad').click(); await tile(A, 'Waffenleiter').click(); await until(async () => /Waffenleiter 1, Freibad 1/.test(await sheet(B)), 3000);
  // Bodo hat nur den Controller in der Hand
  await tap(B, 2); await sleep(900); await tap(B, 0); ok(/^Frei für alle/.test(await focus(B)), 'Bodo drückt A und steht auf dem Stimmzettel', await focus(B)); ok(!/ich/.test(await sheet(B)), 'abgestimmt hat er damit noch nicht', await sheet(B));
  await tap(B, 15); ok(/^Waffenleiter/.test(await focus(B)), 'Steuerkreuz rechts: Waffenleiter', await focus(B)); await tap(B, 0); ok(await until(async () => /Waffenleiter ich 2/.test(await sheet(B)) && /Waffenleiter ich 2/.test(await sheet(A)), 3000), 'A stimmt ab, Anna sieht es', await sheet(A));
  await A.shot('e2-anna-stimmen'); await B.shot('e2-bodo-stimmen');
  for (let i = 0; i < 6 && !/^Freibad/.test(await focus(B)); i++) await tap(B, i < 2 ? 13 : 15); ok(/^Freibad/.test(await focus(B)), 'weiter runter zu den Karten', await focus(B)); await tap(B, 0);
  ok(await until(async () => /Alle fertig/.test(await clock(A)), 3000), 'Alle fertig, es geht schneller', await clock(A));
  ok(await until(async () => /Gewählt/.test(await sheet(A)), 6000), 'Das Ergebnis steht da', `${await sheet(A)} | ${await clock(A)}`); await sleep(700); await A.shot('e3-anna-ergebnis'); await B.shot('e3-bodo-ergebnis'); ok(/lädt/.test(await clock(B)), 'und was gerade lädt', await clock(B));
  ok(await moved([A, B], ['freibad leiter']), 'Beide spielen im Freibad mit der Waffenleiter weiter', await A.ev(() => T.modes.join())); ok(!await A.page.locator('.hu-stimmen').isVisible() && await A.ev(() => document.activeElement === document.body), 'Die Tafel ist weg, nichts hat mehr den Fokus');
  // Noch eine Runde: Name und Stimme, diesmal ist sich keiner einig
  await whistle(A, [A, B], 30); await mode([A, B], 'end'); await sleep(900); const field = A.page.locator('.hu-namen input').filter({ visible: true }).first(); await field.click(); await field.fill('Annika'); await tile(A, 'Gipfelstation').click(); A.name = 'Annika';
  ok(await until(async () => (await B.sees('Annika')) && /Gipfelstation 1/.test(await sheet(B)), 3000), 'Vom Namensfeld direkt auf eine Karte: Name und Stimme kommen an', `${(await B.info()).all.map((f) => f.name)} ${await sheet(B)}`);
  await tile(A, 'Frei für alle').click(); await tile(B, 'Bahnhof').click(); await tile(B, 'Heiße Kartoffel').click(); ok(await until(async () => /Ausgelost/.test(await sheet(A)), 9000), 'Gleichstand: Es wird gelost', await sheet(A)); await sleep(500); await A.shot('e4-anna-gelost');
  const a = await sheet(A), b = await sheet(B), won = (s) => s.split(', ').filter((t) => /Ausgelost/.test(t)).map((t) => t.replace(/ ich| \d.*/g, '')).join(); ok(won(a) === won(b), 'bei beiden steht dasselbe', `${won(a)} | ${won(b)}`);
  ok(await moved([A, B], ['bahnhof ffa', 'gipfel ffa', 'bahnhof kartoffel', 'gipfel kartoffel']), 'und dort landen beide', await place2(A));
  // Anna geht mitten in der Abstimmung über den Knopf auf der Tafel
  await whistle(A, [A, B], 30); await mode([A, B], 'end'); await sleep(1200); await tile(B, 'Freibad').click(); await sleep(300); await A.page.locator('.hu-reihe button', { hasText: 'Menü' }).click(); ok(await mode([A], 'menu', 3000) && !await A.page.locator('.hu-stimmen').isVisible(), 'Anna geht über „Menü“, bei ihr ist der Stimmzettel weg');
  ok(await until(() => B.room(), 9000) && await together([B]), 'Bodo spielt weiter', (await B.info()).net); ok(!await B.page.locator('.hu-stimmen').isVisible(), 'auch bei ihm ist keiner mehr offen');
});

await part('Gleichzeitig', async () => {
  for (const [code, names] of [['ZWEI2', ['Anna', 'Bodo']], ['DREI3', ['Anna', 'Bodo', 'Cleo']]]) {
    const list = await Promise.all(names.map((n) => open(n, { hash: `#${code}` }))), t = Date.now();
    const there = await Promise.all(list.map((w) => w.enter()));
    ok(there.every(Boolean) && await together(list) && hosts(list).length === 1, `${names.length} öffnen denselben Link, niemand ist da: Am Ende sind alle in einem Raum`, `nach ${Date.now() - t} ms, vom Klick bis zum Spiel ${(await Promise.all(list.map(async (w) => (await w.info()).took))).join(', ')} ms`);
    await Promise.all(windows.splice(0).map((w) => w.close()));
  }
});

await part('Update', async () => {
  // Jemand hat die Seite noch von vorhin offen, inzwischen liegt dort eine neue Fassung. Der alte Ordner bleibt beim Hochladen liegen, siehe tools/pages.sh
  const dir = join(TOP, 'update'), at = SITE + 'update/', [OLD, NEW] = ['v-2612010000-aaaaaaaa', 'v-2612020000-bbbbbbbb'], page = readFileSync(join(DIR, 'index.html'), 'utf8');
  for (const v of [OLD, NEW]) for (const f of ['js', 'modules']) cpSync(join(DIR, CODE, f), join(dir, v, f), { recursive: true });
  const upload = (v) => writeFileSync(join(dir, 'index.html'), page.replace(/(href|src)="(?:v-[^/"]+\/)?(js|modules)\//g, `$1="${v}/$2/`));
  const refused = async (w) => { await w.box('Raum ').click(); return until(async () => (await w.info()).error, 12000); }, only = (w, v) => [...w.files].every((f) => !/\/v-/.test(f) || f.includes(`/${v}/`));
  upload(OLD); const A = await open('Anna', { at }), code = await A.create(), before = only(A, OLD); A.files.clear();
  upload(NEW); const B = await open('Bodo', { at, hash: `#${code}` }), e = await refused(B);
  ok(before && only(B, NEW) && /Der Gastgeber hat noch die alte Version offen und muss die Seite neu laden\.$/.test(e ?? ''), 'Anna hat noch die alte Version offen, Bodo schon die neue: Er liest, woran es liegt', e); await B.shot('4-gastgeber-alt');
  const told = await until(() => A.page.getByText('Bodo kommt nicht rein, weil du noch die alte Version offen hast').filter({ visible: true }).count(), 4000); await A.shot('4-anna-soll-neu-laden');
  ok(told && (await A.info()).mode === 'game' && (await A.info()).all.length === 1, 'Anna bekommt es mitten im Spiel gesagt und spielt ungestört weiter');
  await A.reload(); ok(await A.enter() && only(A, NEW), 'Anna lädt neu und macht denselben Raum wieder auf', (await A.info()).hash);
  ok(await B.enter() && await together([A, B]) && hosts([A, B])[0] === A, 'Bodo drückt noch einmal und ist drin');
  upload(OLD); const C = await open('Cleo', { at, hash: `#${code}` }), no = await refused(C); await C.shot('4-gast-alt');
  ok(only(C, OLD) && /Das Spiel hat ein Update bekommen, lade die Seite neu\.$/.test(no ?? ''), 'Andersherum, Cleo hat die alte: Cleo soll neu laden', no);
  upload(NEW); await C.reload(); ok(await C.enter() && await together([A, B, C]), 'Neu geladen, und Cleo ist über denselben Link drin');
});

await part('Broker', async () => {
  const A = await open('Anna'), code = await A.create(), B = await open('Bodo', { hash: `#${code}` }), { port } = main; await B.enter(); await together([A, B]);
  await main.close(); await B.ev(() => T.run(true));
  const p = (await A.sees('Bodo')).at; await sleep(3000);
  ok(far(p, (await A.sees('Bodo')).at) > 2 && [await A.info(), await B.info()].every((i) => !/lost|gone/.test(i.net)), 'Broker fällt aus: Das Spiel läuft weiter');
  const C = await open('Cleo', { hash: `#${code}` }); await C.box('Raum ').click();
  const e = await until(async () => (await C.info()).error, 12000); ok(/Vermittlung antwortet nicht/.test(e ?? ''), 'Wer jetzt dazu will, liest, woran es liegt', e); await C.shot('2-broker-weg');
  main = await broker({ port }); const t = Date.now(); // er fragt in immer längeren Abständen nach, höchstens alle 30 s (LAST in client/mqtt.js)
  ok(await until(() => main.lines.size === 1, 35000), 'Broker wieder da: Der Gastgeber meldet sich von selbst zurück', `nach ${Date.now() - t} ms`);
  ok(await C.enter() && await together([A, B, C]) && hosts([A, B, C])[0] === A, 'und Cleo kommt dazu');
  await Promise.all(windows.splice(0).map((w) => w.close()));

  const mute = createServer(() => {}); await new Promise((r) => mute.listen(0, '127.0.0.1', r)); // nimmt an und sagt nie etwas
  const dead = ['ws://127.0.0.1:1/mqtt', `ws://127.0.0.1:${mute.address().port}/mqtt`], list = [[dead[0], main.url, dead[1]], [dead[1], dead[0], main.url]].map((brokers) => ({ brokers, ice: [] }));
  const D = await open('Anna', { conf: list[0] }), own = await D.create(), E = await open('Bodo', { conf: list[1], hash: `#${own}` });
  ok(await E.enter() && await together([D, E]), 'Nur einer von drei Brokern geht: Das reicht', `vom Klick bis zum Spiel ${(await D.info()).took} und ${(await E.info()).took} ms`);
  await Promise.all(windows.splice(0).map((w) => w.close()));

  const P = await peerserver(), conf = { brokers: [P.url, ...dead], ice: [] }, F = await open('Anna', { conf }), room = await F.create(), G = await open('Bodo', { conf, hash: `#${room}` });
  ok(await G.enter() && await together([F, G]) && hosts([F, G])[0] === F, 'Kein MQTT, nur PeerJS: Bodo kommt über den Link zu Anna', `vom Klick bis zum Spiel ${(await F.info()).took} und ${(await G.info()).took} ms`);
  await F.page.keyboard.press('Escape'); await sleep(200); await F.box('Runde verlassen').click(); const t1 = Date.now();
  ok(await until(() => !F.room() && G.room(), 9000) && await together([G]) && (await G.info()).hash === `#${room}`, 'Anna geht, Bodo übernimmt unter demselben Code', `nach ${Date.now() - t1} ms`);
  ok(await F.enterBy(room) && await together([F, G]) && hosts([F, G])[0] === G, 'und Anna kommt als Gast zurück', `vom Klick bis zum Spiel ${(await F.info()).took} ms`);
  await sleep(500); const n = P.log.length; await sleep(5000); const more = P.log.slice(n).filter((m) => m.type !== 'HEARTBEAT' && m.src !== m.dst);
  ok(P.ids.size === 1 && !more.length && !P.wrong.length, 'Sind alle verbunden, geht dort nur noch das Lebenszeichen des Gastgebers durch', `bis dahin ${n} Nachrichten`); await P.close(); mute.close();
});

await part('Was schiefgehen kann', async () => {
  const A = await open('Anna'), code = await A.create(), B = await open('Bodo', { hash: `#${code}`, deaf: true }), t = Date.now(); await B.box('Raum ').click();
  const e = await until(async () => (await B.info()).error, 25000); ok(/Router lassen keine direkte Verbindung zu/.test(e ?? ''), 'Keine Leitung: Der Gast liest, dass es an den Routern liegt', `${e} (nach ${Date.now() - t} ms)`); await B.shot('3-router');
  ok((await A.info()).mode === 'game' && (await A.room().evaluate(() => room.match.humans)) === 1, 'Anna spielt ungestört weiter');
  if (PACK) return; // im Paket ist es fest eingeschaltet
  const O = await open('Otto', { conf: null }); await sleep(500);
  ok(!O.asked.size && ![...O.files].some((f) => /direct\.js|meet\.js|tab\.js/.test(f)) && (await O.info()).net === '', 'Ausgeschaltet: nichts geladen, niemand gefragt, kein Online', [...O.files].filter((f) => /net\//.test(f)).length + ' Dateien aus modules/net');
});

await part('Abbrechen', async () => {
  const out = (w) => until(async () => { const i = await w.info(); return i.mode === 'menu' && !i.online && i.net.endsWith('ready') && !w.room() && !i.error; }, 5000);
  const esc = async (w, knob, ms) => { await w.box(knob).click(); await sleep(ms); const { mode } = await w.info(), t = Date.now(); await w.page.keyboard.press('Escape'); const good = mode === 'menu' && await out(w); return [good, `${mode}, nach ${Date.now() - t} ms`]; };
  const A = await open('Anna');
  for (const ms of [0, 120, 300]) { const [good, more] = await esc(A, 'Mit Freunden', ms); ok(good, `Esc ${ms} ms nach „Mit Freunden“: wieder im Menü, kein Raum bleibt offen`, more); }
  const code = await A.create(); ok(code, 'Danach geht der Raum ganz normal auf', `vom Klick bis zum Spiel ${(await A.info()).took} ms`);
  const B = await open('Bodo', { hash: `#${code}` }), alone = () => until(() => A.room().evaluate(() => room.match.humans === 1), 5000);
  for (const ms of [0, 150, 400]) { const [good, more] = await esc(B, 'Raum ', ms); ok(good && await alone(), `Esc ${ms} ms nach „Raum beitreten“: wieder im Menü, bei Anna ist niemand`, more); }
  ok(await B.enter() && await together([A, B]), 'Danach kommt Bodo über denselben Link dazu', `vom Klick bis zum Spiel ${(await B.info()).took} ms`);
  const mute = createServer(() => {}); await new Promise((r) => mute.listen(0, '127.0.0.1', r)); // ein Broker, der nie antwortet
  const C = await open('Cleo', { hash: `#${code}`, conf: { brokers: [`ws://127.0.0.1:${mute.address().port}/mqtt`], ice: [] } }), [good, more] = await esc(C, 'Raum ', 1000); await sleep(9000);
  ok(good && await out(C), 'Der Broker schweigt, also abgebrochen: Auch später kommt keine Meldung mehr', more); mute.close();
});

await part('Gastgeber im Hintergrund', async () => {
  const X = await chrome(); windows.push(X); // damit part() es auch nach einem Fehler schließt
  const A = await X.tab(`${HOME}?hand`, setup('Anna', direct, { bots: 3 })); await until(() => A.ev(() => !!globalThis.HOPS), 60000); await A.ev(driver);
  await A.ev(() => { HOPS.play({ mode: 'online', room: 'NEU' }); }); await until(() => A.ev(() => HOPS.mode === 'game' && !!HOPS.G.online), 20000);
  const code = await A.ev(() => location.hash.slice(1)), other = await X.tab('about:blank', setup('', null)), pace = async (ms) => { const n = await A.ev(() => T.n); await sleep(ms); return ((await A.ev(() => T.n)) - n) / ms * 1000; };
  await A.front(); await A.room(count); const front = await rate(A.room), seen = await A.ev(() => document.visibilityState), song = await until(() => A.ev(() => HOPS.sound.context.state === 'running' && HOPS.music.title), 40e3, 500);
  await other.front(); const t = Date.now(), loud = await pace(5000), sound = await A.ev(() => HOPS.sound.context.state); await sleep(35e3 - (Date.now() - t)); const later = await pace(5000);
  ok(song && sound === 'suspended' && loud > 30 && later < 3, 'Annas Tab ist verdeckt. Eben lief noch Musik, deshalb bremst Chrome ihre Seite erst nach 30 s', `„${song}“, erst ${loud.toFixed(1)}, dann ${later.toFixed(1)} Bilder pro Sekunde`);
  let slow; await until(async () => (slow = await pace(5000)) < 0.1, 60e3);
  ok(seen === 'visible' && await A.ev(() => document.visibilityState) === 'hidden' && slow < 0.1, 'Nach einer Minute steht sie still', `${slow.toFixed(1)} Bilder pro Sekunde`);
  const alone = await rate(A.room); ok(alone > 55 && alone < 65, 'Der Raum läuft weiter mit 60 Takten pro Sekunde', `vorher ${front.toFixed(1)}, jetzt ${alone.toFixed(1)}`);
  const B = await open('Bodo', { hash: `#${code}` }); ok(await B.enter(), 'Auch jetzt kommt Bodo noch dazu', `vom Klick bis zum Spiel ${(await B.info()).took} ms`); await B.ev(() => T.run(true)); await sleep(1000);
  const spots = async () => (await B.info()).all.filter((f) => f.bot).map((f) => f.at), [p, a] = [await spots(), await B.ev(() => T.traffic())], busy = await rate(A.room), [q, b] = [await spots(), await B.ev(() => T.traffic())], fps = (b.states - a.states) / (b.t - a.t) * 1000;
  ok(busy > 55 && busy < 65 && fps > 25 && p.some((x, i) => q[i] && far(x, q[i]) > 1), 'und spielt flüssig gegen die Bots', `${busy.toFixed(1)} Takte und ${fps.toFixed(1)} Bilder pro Sekunde vom Gastgeber`);
  await A.front(); ok(await until(async () => (await B.sees('Anna'))?.alive && A.ev(() => HOPS.me.alive), 9000), 'Anna kommt zurück und steht wieder auf dem Feld');
});

// CPU-Zeit (ms) je Worker in unseren Chrome-Prozessen, nur unter Linux
function workers() {
  const up = new Map(), all = new Map(), stat = (p) => readFileSync(`/proc/${p}/stat`, 'utf8').split(') ')[1].split(' '), ours = (p) => { while (p > 1 && p !== process.pid) p = up.get(p); return p === process.pid; };
  for (const p of readdirSync('/proc')) if (+p) try { up.set(+p, +stat(p)[1]); } catch { /* gerade beendet */ }
  for (const p of up.keys()) if (ours(p)) for (const t of readdirSync(`/proc/${p}/task`)) try { if (readFileSync(`/proc/${p}/task/${t}/comm`, 'utf8').startsWith('DedicatedWorker')) { const s = stat(`${p}/task/${t}`); all.set(t, (+s[11] + +s[12]) * 10); } } catch { /* gerade beendet */ }
  return all;
}
// Welcher davon ist der Raum von W? Der, der rechnet, sobald wir ihn darum bitten. Klänge baut das Spiel auch in einem Worker, der bleibt danach und schläft.
const thread = (W) => until(async () => {
  const a = workers(); await W.room().evaluate(() => { for (const t = performance.now(); performance.now() - t < 500;); });
  const [x, y] = [...workers()].map(([id, ms]) => [ms - (a.get(id) ?? 0), id]).sort((p, q) => q[0] - p[0]);
  return x[0] > 5 * (y?.[0] ?? 0) && x[1];
}, 40e3, 500);
await part('Messen', async () => {
  const A = await open('Anna', { bots: 7 }), code = await A.create(), B = await open('Bodo', { hash: `#${code}` }); await B.enter(); await together([A, B]);
  for (const w of [A, B]) await w.ev(() => T.run(true));
  const linux = existsSync('/proc/self/task'), id = linux && await thread(A); await A.room().evaluate(count); await sleep(2000);
  const { all } = await A.info(), take = () => B.ev(() => T.traffic()), [a, c0] = [await take(), linux && workers()], pace = await rate((fn) => A.room().evaluate(fn), 10e3), [b, c1] = [await take(), linux && workers()];
  const s = (b.t - a.t) / 1000, kb = (k) => +((b[k] - a[k]) / s / 1000).toFixed(1), use = { runter: kb('in'), hoch: kb('out'), 'runter mit allem': kb('wireIn'), 'hoch mit allem': kb('wireOut'), zustände: Math.round((b.states - a.states) / s) };
  ok(all.length === 8 && all.filter((f) => f.bot).length === 6, 'Acht Kämpfer, davon sechs Bots');
  ok(use.runter > 3 && use['runter mit allem'] < 30 && use['hoch mit allem'] < 12, 'So viel braucht ein Gast (kB/s)', use);
  if (linux) { const cpu = (c1.get(id) - c0.get(id)) / 10; ok(cpu > 1 && cpu < 500, 'So viel rechnet der Raum im Worker', `${cpu.toFixed(0)} ms pro Sekunde bei ${pace.toFixed(1)} Takten, also ${(cpu / pace).toFixed(2)} ms je Takt`); }
});

console.log('Konsole');
ok(!log.length, 'Kein Fehler, keine Ausnahme', [...new Set(log)].slice(0, 5).join('\n         '));
console.log(bad ? `${bad} Fehler` : 'alles ok');
await browser.close(); await main.close(); site.close(); rmSync(TOP, { recursive: true, force: true });
process.exit(Math.min(bad, 99));
