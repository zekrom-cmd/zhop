// Zwei echte Chrome-Fenster spielen online gegeneinander, über den lokalen Server und von Hand gesteuert. Läuft auch ohne Grafikkarte.
//   node modules/net/test/browser/online.mjs [--bilder ordner] [--sichtbar]
// Eine Zeile pro Prüfung, Rückgabewert = Zahl der Fehler. Dauert rund zwei Minuten und braucht Chrome und Playwright.
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { start } from '../../server/node.mjs';

const require = createRequire(import.meta.url), { chromium } = require(existsSync('/opt/node-tools/node_modules/playwright') ? '/opt/node-tools/node_modules/playwright' : 'playwright');
const THREE = readFileSync(new URL('../../../../js/vendor/three.module.min.js', import.meta.url));
const PICS = process.argv.includes('--bilder') ? process.argv[process.argv.indexOf('--bilder') + 1] : null;
const WEST = Math.PI / 2, EAST = -WEST, NORTH = 0;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 8000, every = 40) { for (const t = Date.now(); ;) { const v = await fn(); if (v) return v; if (Date.now() - t > ms) return null; await sleep(every); } }

let bad = 0, away = false; // away: Der Server ist gerade absichtlich weg
const ok = (good, text, more = '') => { if (!good) bad++; console.log(`  ${good ? 'ok    ' : 'FEHLER'} ${text}${more === '' ? '' : `: ${typeof more === 'string' ? more : JSON.stringify(more)}`}`); return !!good; };
async function part(name, fn) { console.log(name); try { await fn(); } catch (e) { ok(false, 'abgebrochen', String(e.message ?? e).split('\n')[0]); } }

/* ------------------------------------------------------------ In der Seite */
// Eigene Bildschleife: rechnet 60 mal pro Sekunde, zeichnet nur jedes sechste Bild (every). Schreibt mit, was passiert.
function driver() {
  const T = globalThis.T = { on: true, n: 0, every: 6, ev: [], modes: [], frames: null, pilot: null, cost: { n: 0, ms: 0, most: 0 } }, layer = (s) => !!document.querySelector(s)?.closest('.hu-layer')?.classList.contains('an');
  T.loop = () => {
    let last = performance.now();
    const step = () => {
      if (!T.on) return;
      const now = performance.now(), dt = Math.min(0.1, (now - last) / 1000), G = HOPS.G;
      last = now;
      if (G.online && !G.timed) { const old = G.smooth; G.timed = true; G.smooth = (a) => { const t = performance.now(); old(a); const ms = performance.now() - t; T.cost.n++; T.cost.ms += ms; T.cost.most = Math.max(T.cost.most, ms); }; }
      HOPS.blind = T.n++ % T.every !== 0;
      HOPS.advance(dt);
      if (T.modes.at(-1) !== HOPS.mode) T.modes.push(HOPS.mode);
      const m = HOPS.me, c = HOPS.camera.position;
      if (T.frames?.length < 2000) T.frames.push([HOPS.mode, !!m?.alive, layer('.hu-tot'), m ? Math.hypot(c.x - m.view.x, c.y - m.view.y, c.z - m.view.z) : -1]);
      setTimeout(step, Math.max(0, 16.6 - (performance.now() - now)));
    };
    step();
  };
  HOPS.bus.on('*', (d, type) => { if (T.ev.length < 9000) T.ev.push([type, { ...d }]); });
  const take = HOPS.input.take;
  HOPS.input.take = (slot) => { const i = take(slot); return T.pilot?.(i) ?? i; };
  T.put = (x, y, z, yaw) => { const m = HOPS.me; Object.assign(m.s, { x, y, z, vx: 0, vy: 0, vz: 0, ground: false, sliding: false, run: null, hook: null, mantle: null, stepOff: 0 }); Object.assign(m.prev, { x, y, z }); Object.assign(HOPS.input, { yaw, pitch: 0 }); };
  T.look = (id) => { const f = HOPS.G.byId.get(id), m = HOPS.me, dx = f.view.x - m.s.x, dz = f.view.z - m.s.z; Object.assign(HOPS.input, { yaw: Math.atan2(-dx, -dz), pitch: Math.atan2(f.view.y + 1 - m.s.y - 1.62, Math.hypot(dx, dz)) }); };
  // Schießt auf id, bis n Schüsse raus sind
  T.fire = (id, n, slot) => new Promise((done) => {
    let shots = 0, was = false;
    const t0 = performance.now(), off = HOPS.bus.on('shot', (d) => { if (d.id === 'me') shots++; });
    T.pilot = (i) => {
      T.look(id);
      const on = HOPS.me.slot === slot, fire = on && shots < n, tap = fire && !was;
      was ||= fire;
      if (shots >= n || performance.now() - t0 > 6000) { T.pilot = null; off?.(); done(shots); }
      return { ...i, yaw: HOPS.input.yaw, pitch: HOPS.input.pitch, exact: tap, slot: on ? -1 : slot, fire, fireTap: tap };
    };
  });
  // Tab im Hintergrund: Es wird nichts mehr gezeichnet, nur Timer laufen noch
  T.hide = (on) => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => on }); T.on = !on; document.dispatchEvent(new Event('visibilitychange')); if (!on) T.loop(); };
  T.info = () => {
    const f = (f) => ({ id: f.id, name: f.name, skin: f.skin, kind: f.kind, alive: f.alive, hp: Math.round(f.hp), slot: f.slot, yaw: f.yaw, top: f.top, ping: f.ping, s: [f.score, f.kills, f.deaths], at: [f.view.x, f.view.y, f.view.z], nt: f.nt }), p = HOPS.weaponView.hand.muzzle(HOPS.camera.position.clone()).project(HOPS.camera);
    return {
      mode: HOPS.mode, online: !!HOPS.G.online, phase: HOPS.G.match.phase, left: HOPS.G.match.left, me: HOPS.me && f(HOPS.me), all: HOPS.G.fighters.map(f), hash: location.hash, gun: p.y > -1 && p.z < 1,
      figures: HOPS.chars.crowd.use.filter((u) => u.on).length, feed: [...document.querySelectorAll('.hu-kill')].map((e) => [...e.querySelectorAll('span')].map((s) => s.textContent).join(' > ')), locked: HOPS.input.locked,
      dead: layer('.hu-tot') ? document.querySelector('.hu-tot').innerText.replace(/\s*\n\s*/g, ' | ') : '', end: layer('.hu-ende') ? document.querySelector('.hu-ende').innerText.replace(/\s*\n\s*/g, ' | ') : '',
      error: document.querySelector('.hu-fehler').hidden ? '' : document.querySelector('.hu-fehler').textContent, room: document.querySelector('.hu-raum').hidden ? '' : document.querySelector('.hu-raum b').textContent,
    };
  };
  T.loop();
}

/* -------------------------------------------------------------- Fenster */
let srv = await start(), port = srv.port, code = '';
const HOME = `http://localhost:${port}/`, match = () => srv.rooms.get(code)?.match, who = (name) => [...match()?.who.values() ?? []].find((W) => W.f.name === name);
const browser = await chromium.launch({
  executablePath: '/usr/bin/google-chrome', headless: !process.argv.includes('--sichtbar'),
  args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'],
});
async function open(name, settings = {}, hash = '') {
  const ctx = await browser.newContext({ viewport: { width: 640, height: 360 } }), page = await ctx.newPage(), log = [];
  await ctx.addInitScript((s) => { localStorage.setItem('hops.settings', s); localStorage.setItem('hops-tips', '["hop","strafe","slide","walljump","wallrun","hook","perfect","surf"]'); }, JSON.stringify({ name, quality: 'niedrig', ...settings }));
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: HOME });
  await page.route(/(jsdelivr\.net|unpkg\.com)\/.*three@/, (r) => r.fulfill({ contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' }, body: THREE }));
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.fulfill({ contentType: 'text/css', headers: { 'access-control-allow-origin': '*' }, body: '' }));
  const note = (kind, text) => { if (!/ReadPixels|GPU stall|maps\/index\.js|favicon/.test(text) && !(away && /WebSocket connection/.test(text))) log.push(`${name}, ${kind}: ${text.slice(0, 300)}`); };
  page.on('pageerror', (e) => note('Ausnahme', String(e.stack ?? e)));
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') note(m.type(), `${m.text()} ${m.location()?.url ?? ''}`); });
  await page.goto(`${HOME}?hand${hash}`);
  await page.waitForFunction(() => globalThis.HOPS, null, { timeout: 60000 });
  await page.evaluate(driver);
  const cdp = await ctx.newCDPSession(page), W = {
    name, page, log, ev: (fn, a) => page.evaluate(fn, a), info: () => page.evaluate(() => T.info()),
    box: (text) => page.locator('.hu-box').filter({ visible: true, hasText: text }).first(), text: (t) => page.getByText(t, { exact: true }).filter({ visible: true }).first(),
    shot: async (file) => { if (PICS) await page.screenshot({ path: `${PICS}/${file}.png` }); }, inside: () => until(async () => { const i = await W.info(); return i.mode === 'game' && i.online && i; }, 15000),
    heap: async () => { await cdp.send('HeapProfiler.collectGarbage'); return (await cdp.send('Runtime.getHeapUsage')).usedSize / 1048576; },
  };
  return W;
}
if (PICS) mkdirSync(PICS, { recursive: true });

// Warten, bis jedes Fenster noch n Bilder gerechnet hat. Beim ersten Mal hängen sie, weil Shader gebaut werden.
const flow = (n) => Promise.all([A, B].map(async (w) => { const to = w && await w.ev((n) => T.n + n, n); return w && until(() => w.ev((to) => T.n >= to, to)); }));
// Hinstellen und warten, bis der Schutz nach dem Start vorbei ist
async function place(list) {
  for (const [w] of list) await until(async () => who(w.name)?.f.alive && (await w.info()).me.alive);
  await Promise.all(list.map(([w, ...at]) => w.ev((a) => T.put(...a), at)));
  await until(() => list.every(([w, x, , z]) => { const f = who(w.name)?.f; return f && match().G.time > f.protect && Math.hypot(f.s.x - x, f.s.z - z) < 0.5; }));
  await flow(20);
}
const sees = async (w, name) => (await w.info()).all.find((f) => f.name === name);
const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
// A erschießt B. Das Gewehr braucht auf 10 m fünf Treffer.
async function duel(A, B) { await place([[A, -10, 0.02, 0, EAST], [B, 0, 0.02, 0, WEST]]); await A.ev((id) => T.fire(id, 6, 0), who(B.name).id); return until(() => !who(B.name).f.alive, 3000); }

/* ---------------------------------------------------------------- Prüfungen */
const A = await open('Anna', { skin: 2, slot: 2, bots: 0, mode: 'online' });
let B, heap0;

await part('Menü und Einstieg', async () => {
  await A.box('Gegner').click();
  ok(await until(() => A.text('Online').isVisible()), 'Online steht zur Wahl');
  await A.shot('1-menue');
  await A.ev(() => { T.frames = []; HOPS.G.fighters[0].s.y = -50; }); await sleep(300); // im Hintergrund stirbt ein Bot, das geht uns gleich nichts mehr an
  await A.text('Eigenen Raum aufmachen').click();
  const i = await A.inside();
  code = i?.hash.slice(1) ?? '';
  ok(/^[A-Z0-9]{5}$/.test(code), 'Eigener Raum, Code steht in der Adresse', code);
  await flow(30);
  const f = (await A.ev(() => T.frames.splice(0))).filter((x) => x[0] === 'game');
  ok(f.length > 9 && f.every((x) => x[1] && !x[2]), 'Kein Todesbild beim Einstieg', `${f.length} Bilder`);
  ok(f.every((x) => x[3] < 2.5), 'Kamera ist vom ersten Bild an beim Spieler', `höchstens ${Math.max(...f.map((x) => x[3])).toFixed(1)} m weg`);
  const now = await A.info();
  ok(now.me.slot === 2 && who('Anna').f.slot === 2, 'Startwaffe aus dem Menü', `Fach ${now.me.slot}`);
  ok(!now.feed.length, 'Killfeed ist leer', now.feed.join(', '));
  ok(now.gun, 'Waffe ist im Bild');
  await A.page.keyboard.press('Escape'); await sleep(300);
  const t = await A.info(); await sleep(1000); const u = await A.info();
  ok(u.mode === 'pause' && u.left < t.left - 0.5, 'In der Pause läuft die Runde weiter');
  await A.text('Link kopieren').click(); await sleep(200);
  ok(u.room === code && await A.ev(() => navigator.clipboard.readText()) === `${HOME}#${code}`, 'Pause zeigt den Raum, Link ist kopiert', await A.ev(() => navigator.clipboard.readText()));
  const pad = await A.ev(() => parseFloat(getComputedStyle(document.querySelector('.hu-raum .hu-knopf')).paddingLeft));
  ok(pad > 3, 'Knopf hat Rand', `${pad} px`);
  await A.shot('2-pause');
  await A.box('Weiter').click(); await sleep(200);
  ok((await A.info()).mode === 'game', 'Weiter geht es');
});

await part('Zwei Fenster', async () => {
  B = await open('Bodo', { skin: 5, slot: 1, bots: 0 }, `#${code}`);
  ok(await until(() => B.box(`Raum ${code}`).isVisible()), 'Link führt zum Knopf für den Raum');
  await B.box(`Raum ${code}`).click();
  ok(await B.inside(), 'Bodo ist drin');
  await until(async () => (await sees(A, 'Bodo')) && (await sees(B, 'Anna')));
  heap0 = await A.heap();
  await place([[A, -10, 0.02, 0, EAST], [B, 0, 0.02, 0, WEST]]);
  const [a, b] = [await sees(B, 'Anna'), await sees(A, 'Bodo')], [ma, mb] = [(await A.info()).me, (await B.info()).me];
  ok(a && b && far(a.at, ma.at) < 0.05 && far(b.at, mb.at) < 0.05, 'Beide sehen sich am richtigen Ort', a && b && `${(far(a.at, ma.at) * 100).toFixed(1)} und ${(far(b.at, mb.at) * 100).toFixed(1)} cm daneben`);
  ok(a.skin === 2 && b.skin === 5 && a.slot === ma.slot && b.slot === mb.slot && Math.abs(a.yaw - ma.yaw) < 0.02, 'Figur, Waffe und Blick stimmen');
  await Promise.all([A.shot('3-anna-sieht-bodo'), B.shot('3-bodo-sieht-anna')]);
  // Bodo rennt im Kreis und springt. Was Anna zeigt, muss auf der Bahn liegen, die er wirklich gelaufen ist. Dabei wird nichts gezeichnet, sonst stockt sein Senden.
  for (const w of [A, B]) await w.ev(() => { T.every = 1e9; });
  await B.ev(() => { let n = 0; T.pilot = (i) => { HOPS.input.yaw += 0.011; const k = n++ % 70; return { ...i, yaw: HOPS.input.yaw, f: 1, jump: k < 3, jumpTap: k === 0, slide: k > 45 }; }; });
  const off = [], way = []; let slid = false;
  for (let k = 0; k < 40; k++) { const f = await A.ev((id) => { const f = HOPS.G.byId.get(id); return [f.nt, [f.view.x, f.view.y, f.view.z], f.s.sliding]; }, who('Bodo').id), p = who('Bodo').track.at(f[0], {}, match().world); if (k > 5 && p) off.push(far([p.x, p.y, p.z], f[1])); way.push(f[1]); slid ||= f[2]; await sleep(50); }
  for (const w of [A, B]) await w.ev(() => { T.pilot = null; T.every = 6; });
  const mean = off.reduce((x, y) => x + y, 0) / off.length;
  const ran = way.reduce((x, p, i) => x + (i ? far(p, way[i - 1]) : 0), 0);
  ok(mean < 0.12 && slid && ran > 8, 'Laufen, Springen und Sliden kommen an', `${ran.toFixed(0)} m, im Mittel ${(mean * 100).toFixed(1)} cm neben der Bahn, höchstens ${(Math.max(...off) * 100).toFixed(0)} cm`);
  ok((await sees(A, 'Bodo')).top > 5, 'Spitzentempo der anderen in der Rangliste');
  await place([[A, -3.5, 0.02, -3, WEST], [B, -10, 0.02, 2, NORTH]]);
  await B.ev(() => { let n = 0; T.ev.length = 0; HOPS.input.pitch = 0.63; T.pilot = (i) => { n++; return { ...i, yaw: 0, pitch: 0.63, hook: n > 30, hookTap: n === 31 }; }; }); // erst hinschauen, dann ziehen
  const rope = await until(() => A.ev((id) => { const h = HOPS.G.byId.get(id).s.hook; return h && [h.x, h.y, h.z]; }, who('Bodo').id), 2500, 20);
  const own = await B.ev(() => { const v = T.ev.find((e) => e[0] === 'move' && e[1].what === 'hook')?.[1].v; return v && [v.x, v.y, v.z]; });
  await A.ev((id) => { T.pilot = (i) => { T.look(id); return { ...i, yaw: HOPS.input.yaw, pitch: HOPS.input.pitch }; }; }, who('Bodo').id); await sleep(150); await A.shot('4-haken');
  for (const w of [A, B]) await w.ev(() => { T.pilot = null; });
  ok(rope && own && far(rope, own) < 0.1, 'Haken sitzt bei beiden am selben Punkt');
});

await part('Tastatur und Maus', async () => {
  await place([[A, -10, 0.02, 0, EAST], [B, 0, 0.02, 0, WEST]]); await B.ev(() => { T.ev.length = 0; });
  const x = who('Anna').f.s.x, K = A.page.keyboard, mouse = A.page.mouse;
  await K.down('KeyW'); await sleep(500); await K.up('KeyW'); await K.press('Digit2'); await sleep(900); await mouse.move(320, 180); await mouse.down(); await sleep(80); await mouse.up();
  ok(await until(async () => who('Anna').f.s.x > x + 2 && who('Anna').f.slot === 1 && B.ev(() => T.ev.some((e) => e[0] === 'shot' && e[1].id !== 'me' && e[1].slot === 1)), 2500), 'Laufen, Waffe wechseln, schießen kommt an', `${(who('Anna').f.s.x - x).toFixed(1)} m, Fach ${who('Anna').f.slot}`);
});

await part('Schießen und Sterben', async () => {
  await place([[A, -10, 0.02, 0, EAST], [B, 0, 0.02, 0, WEST]]);
  who('Bodo').f.hp = 100; // die Schrotflinte eben hat vielleicht getroffen
  for (const w of [A, B]) await w.ev(() => { T.ev.length = 0; });
  await A.ev((id) => T.fire(id, 2, 0), who('Bodo').id);
  let hp; await until(async () => { hp = [(await B.info()).me.hp, (await sees(A, 'Bodo')).hp, Math.round(who('Bodo').f.hp)]; return hp.every((x) => x === 58); }, 2000);
  ok(hp.every((x) => x === 58), 'Zwei Treffer, überall gleich viel Leben', hp);
  const heard = await B.ev(() => T.ev.filter((e) => e[0] === 'shot' && e[1].id !== 'me').length);
  ok(heard === 2, 'Bodo sieht beide Schüsse', heard);
  await A.ev((id) => T.fire(id, 1, 3), who('Bodo').id);
  let boom; await until(async () => { boom = await Promise.all([A, B].map((w) => w.ev(() => T.ev.find((e) => e[0] === 'boom')?.[1]))); return boom[0] && boom[1]; }, 4000);
  ok(boom[0] && boom[1] && far([boom[0].x, boom[0].y, boom[0].z], [boom[1].x, boom[1].y, boom[1].z]) < 0.05, 'Rakete schlägt bei beiden am selben Punkt ein');
  if (who('Bodo').f.alive) await A.ev((id) => T.fire(id, 6, 0), who('Bodo').id);
  await until(() => !who('Bodo').f.alive, 3000); await sleep(250);
  const [a, b] = [await A.info(), await B.info()], s = who('Anna').f;
  ok(b.dead.includes('Anna'), 'Todesbild nennt den Schützen', b.dead);
  ok(a.feed[0]?.includes('Bodo') && b.feed[0]?.includes('Anna'), 'Killfeed bei beiden', a.feed[0]);
  ok(s.kills === 1 && [a.me.s, b.all.find((f) => f.name === 'Anna').s].every((x) => x.join() === [s.score, s.kills, s.deaths].join()), 'Punkte überall gleich', `${s.score} Punkte, ${s.kills} Kill`);
  await B.shot('5-tod');
  ok(await until(async () => { const i = await B.info(); return i.me.alive && i.gun && !i.dead; }, 5000), 'Bodo steht von selbst wieder auf, Waffe im Bild');
  await A.page.keyboard.down('Tab'); await sleep(400);
  const list = await A.ev(() => [...document.querySelectorAll('.hu-tab')].find((e) => e.checkVisibility())?.innerText.replace(/\s*\n\s*/g, ' ') ?? '');
  ok(/Anna.*Bodo/.test(list) && /\d+ ms/.test(list), 'Rangliste mit Ping');
  await A.shot('6-rangliste'); await A.page.keyboard.up('Tab');
});

await part('Ertrinken', async () => {
  await sleep(5200); // sonst bekommt Anna den Punkt noch gutgeschrieben
  await place([[B, 42, 0.02, 30, EAST]]);
  await B.ev(() => { T.pilot = (i) => ({ ...i, f: 1 }); });
  const wet = await until(async () => { const i = await B.info(); return i.dead && i; }, 5000);
  await B.ev(() => { T.pilot = null; });
  ok(wet?.dead.toLowerCase().includes('baden'), 'Todesbild sagt es', wet?.dead);
  ok(await until(async () => (await B.info()).me.alive, 5000), 'und steht wieder auf');
});

await part('Rundenende', async () => {
  match().o.end = 9;
  await duel(A, B); await sleep(2200); await A.ev(() => { T.modes.length = 0; }); match().G.match.left = 0.2;
  ok(await until(async () => (await A.info()).mode === 'replay', 2000), 'Erste Runde: Kill der Runde läuft');
  await sleep(2500); await A.shot('7-kill-der-runde'); // vorher lässt er sich nicht überspringen, siehe SKIP in js/main.js
  await A.page.keyboard.press('Space');
  const e = await until(async () => { const i = await A.info(); return i.end && i; }, 6000); await sleep(1200); await A.shot('8-siegerehrung');
  ok(e?.end.includes('Anna') && e.end.includes('Bodo'), 'Endtafel mit beiden');
  ok(e && !/Nochmal/i.test(e.end), 'Kein „Nochmal“, es geht ja von selbst weiter');
  ok(await until(() => match().G.match.phase === 'play', 12000), 'Nächste Runde fängt an'); await sleep(500);
  const i = await A.info();
  ok(i.mode === 'game' && i.me.alive && i.all.every((f) => f.s.join() === '0,0,0'), 'Anna spielt weiter, Punkte sind null', { mode: i.mode, punkte: i.all.map((f) => f.s.join()) });
  // Zweite Runde: Bodo sitzt im Pausenmenü. Vor dem Wechsel lassen wir die Seiten 6 s in Ruhe, denn jeder Aufruf von hier zählt für Chrome wie ein Klick.
  match().o.end = 8; await duel(A, B); await until(async () => (await B.info()).me.alive, 6000); await B.page.keyboard.press('Escape'); await sleep(800); match().G.match.left = 0.2;
  await until(() => match().G.match.phase === 'end', 3000); await sleep(1000); await until(() => match().G.match.phase === 'play', 12000); await sleep(1500);
  const [a, b] = [await A.info(), await B.info()];
  ok(a.mode === 'game' && a.locked, 'Zweite Runde: weiter, und die Maus ist gefangen', { mode: a.mode, maus: a.locked });
  ok(b.mode === 'pause', 'Wer in der Pause war, bleibt in der Pause', b.mode);
  if (b.mode === 'pause') await B.box('Weiter').click();
});

await part('Raus und wieder rein', async () => {
  await duel(A, B); await sleep(300); // Bodo geht, während er tot ist
  await B.page.keyboard.press('Escape'); await sleep(200); await B.box('Runde verlassen').click(); await sleep(600);
  const m = await B.info();
  ok(m.mode === 'menu' && !m.online && !m.hash && !m.room && m.all.every((f) => f.kind === 'bot'), 'Menü ohne Reste vom Online-Spiel', { mode: m.mode, kämpfer: m.all.length });
  ok(!who('Bodo') && !await sees(A, 'Bodo'), 'Bei Anna ist Bodo weg');
  const join = async () => { await B.ev((room) => { HOPS.play({ mode: 'online', room }); }, code); const i = await B.inside(); await flow(30); return i; };
  ok(await join() && await sees(A, 'Bodo') && await sees(B, 'Anna'), 'Wieder drin, beide sehen sich'); await B.shot('9-wieder-drin');
  ok((await B.info()).gun, 'Waffe ist im Bild, auch wenn man tot gegangen war');
  const out = async () => { await B.ev(() => { HOPS.pause(); HOPS.leave(); }); await sleep(400); };
  await out(); await B.ev(() => { HOPS.play({ mode: 'solo', bots: 3 }); }); await until(async () => (await B.info()).mode === 'game'); await flow(30);
  const o = await B.info();
  ok(o.mode === 'game' && !o.online && o.all.length === 4 && o.gun, 'Offline geht danach', { mode: o.mode, online: o.online, kämpfer: o.all.length, waffe: o.gun });
  await out(); ok(await join() && await sees(A, 'Bodo'), 'und noch einmal online');
});

await part('Tab im Hintergrund', async () => {
  await place([[A, -10, 0.02, 0, EAST], [B, 0, 0.02, 0, WEST]]);
  await B.ev(() => T.hide(true));
  ok(await until(() => !who('Bodo').f.alive, 6000), 'Nach drei Sekunden vom Feld genommen'); await sleep(250);
  ok((await A.info()).figures === 1, 'Bei Anna verschwindet Bodo ohne Knall', `${(await A.info()).figures} Figuren`);
  await sleep(2000);
  await B.ev(() => { T.frames = []; T.hide(false); });
  ok(await until(async () => who('Bodo').f.alive && (await B.info()).me.alive, 3000), 'Zurück im Spiel'); await sleep(500);
  const f = await B.ev(() => T.frames.splice(0));
  ok(f.every((x) => !x[2]), 'Kein Todesbild bei der Rückkehr', `${f.filter((x) => x[2]).length} von ${f.length} Bildern`);
});

await part('Server fällt aus', async () => {
  const names = async (w) => (await w.info()).all.map((f) => f.name).sort().join();
  const old = match().o.fill;
  away = true; await srv.close(); await sleep(3000); srv = await start({ port });
  const t = Date.now(), back = await until(() => match()?.humans === 2, 10000); away = false; await sleep(1200);
  ok(back && [await names(A), await names(B)].every((n) => n.includes('Anna') && n.includes('Bodo')), '3 s weg: beide kommen von selbst wieder', back && `nach ${Date.now() - t - 1200} ms`);
  ok(match()?.o.fill === old, 'Der Raum ist wieder derselbe', `aufgefüllt auf ${match()?.o.fill}, vorher ${old}`);
  const at = [who('Anna'), who('Bodo')].map((W) => [W.start.x, W.start.y, W.start.z]);
  ok(far(...at) > 3, 'und starten nicht auf demselben Fleck', `${far(...at).toFixed(0)} m auseinander`);
  match().G.match.left = 0.2; await until(async () => ['end', 'replay'].includes((await A.info()).mode), 4000); await sleep(1000);
  away = true; await srv.close(); await sleep(700); srv = await start({ port }); await until(() => match()?.humans === 2, 10000); away = false; await sleep(1500);
  const i = await A.info();
  ok(i.mode === 'game' && i.phase === 'play', 'Neustart während der Endtafel: Die neue Runde geht los', `${i.mode}, ${i.phase}`);
  if (i.mode !== 'game') await A.ev((room) => { HOPS.leave(); HOPS.play({ mode: 'online', room }); }, code).then(() => A.inside());
  const heap = await A.heap(), n = await until(async () => { const i = await A.info(); return i.figures <= i.all.length && i; }, 4000);
  ok(heap < heap0 * 1.5 + 5, 'Speicher wächst nicht', `${heap0.toFixed(0)} auf ${heap.toFixed(0)} MB`); ok(n, 'Keine Figur zu viel', n && `${n.figures} Figuren, ${n.all.length} Kämpfer`);
  away = true; await srv.close();
  const gone = await until(async () => { const [a, b] = [await A.info(), await B.info()]; return a.mode === 'menu' && b.mode === 'menu' && a.error && a; }, 20000, 200);
  ok(gone, 'Bleibt er weg, geht es ins Menü, mit Grund', gone ? gone.error : (await A.info()).mode); await A.shot('10-server-weg');
  if (!gone) await A.ev(() => { HOPS.pause(); HOPS.leave(); });
  await A.box('Gegner').click(); await A.text('Gegen Bots').click(); await A.page.locator('.hu-box').filter({ visible: true }).nth(1).click(); await sleep(1500);
  const o = await A.info();
  ok(o.mode === 'game' && !o.online, 'Gegen Bots geht auch dann noch', o.error || o.mode);
});

console.log('Konsole');
const log = [A, B].flatMap((w) => w?.log ?? []);
ok(!log.length, 'Kein Fehler, keine Ausnahme', [...new Set(log)].slice(0, 5).join('\n         '));
const cost = await A.ev(() => T.cost);
console.log(`Netz pro Bild: ${(cost.ms / cost.n).toFixed(2)} ms im Mittel, höchstens ${cost.most.toFixed(1)} ms (${cost.n} Bilder)`);
console.log(bad ? `${bad} Fehler` : 'alles ok');
await browser.close(); await srv.close(); process.exit(Math.min(bad, 99));
