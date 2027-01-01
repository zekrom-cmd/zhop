// Was passiert, wenn die Umgebung den Mausfang verbietet (ältere Claude-App)? Danach der Ablauf: Abpfiff, R im Parcours, Karte lädt nicht. Aufruf: node test/lock.mjs
// Die Regeln für Maus und Tasten selbst prüft test/input.test.mjs ohne Browser.
import { serve } from '../tools/serve.mjs';
import { open } from '../tools/chrome.mjs';
const port = 8700 + Math.floor(Math.random() * 200), srv = await serve(port);
const { browser, page, errors } = await open('about:blank', { width: 1280, height: 720 });
let bad = 0;
const ok = (n, c, t = '') => { console.log(c ? 'ok  ' : 'FAIL', n, t); if (!c) bad++; };
await page.addInitScript(() => { if (!location.search.includes('hand')) Element.prototype.requestPointerLock = () => Promise.reject(new DOMException("Blocked pointer lock on an element because the element's frame is sandboxed", 'SecurityError')); });
await page.goto(`http://localhost:${port}/index.html`);
await page.waitForFunction(() => globalThis.HOPS && !document.querySelector('#boot'), null, { timeout: 40000 });
await page.getByRole('button', { name: /spielen/i }).first().click();
await page.waitForTimeout(1500);
const st = () => page.evaluate(() => ({ mode: HOPS.mode, soft: HOPS.input.soft, denied: HOPS.input.denied, yaw: HOPS.input.yaw, t: HOPS.G.time, hinweis: getComputedStyle(document.querySelector('#nomouse')).display !== 'none' }));
const a = await st();
ok('Hinweis erscheint, Spiel wartet', a.hinweis && a.mode === 'pause' && a.denied, JSON.stringify(a));
await page.screenshot({ path: '/tmp/lock-0.png' });
await page.locator('#nomouse .kopie').click(); await page.waitForTimeout(200);
await page.locator('#nomouse .hier').click(); await page.waitForTimeout(1500);
const b = await st();
ok('Trotzdem spielen geht', !b.hinweis && b.mode === 'game' && b.soft, JSON.stringify(b));
ok('Vollbild ist an', await page.evaluate(() => !!document.fullscreenElement));
await page.mouse.move(640, 360); await page.waitForTimeout(100);
const c = await st(); await page.waitForTimeout(500); const d = await st();
ok('In der Mitte dreht nichts von selbst', Math.abs(c.yaw - d.yaw) < 0.01, `${(c.yaw - d.yaw).toFixed(3)}`);
await page.mouse.move(1279, 360, { steps: 5 }); await page.waitForTimeout(100);
const e = await st(); await page.waitForTimeout(700); const f = await st();
ok('Am rechten Rand dreht es weiter nach rechts', e.yaw - f.yaw > 1, `${(e.yaw - f.yaw).toFixed(2)} rad in 0,7 s`);
await page.screenshot({ path: '/tmp/lock-1.png' });
const slip = await page.evaluate(() => { const E = (t, b) => dispatchEvent(new MouseEvent(t, { buttons: b })); dispatchEvent(new MouseEvent('mousedown', { button: 0 })); E('mousemove', 1); const a = HOPS.input.held('fire'); E('mousemove', 0); return a && !HOPS.input.held('fire'); });
ok('Maustaste daneben losgelassen: kein Dauerfeuer', slip);
await page.evaluate(() => dispatchEvent(new Event('blur'))); ok('Fenster verlassen: Pause', (await st()).mode === 'pause');

/* ---------------------------------------------------------------------- Ablauf, Zeit von Hand */
const key = (code, type = 'keydown') => page.evaluate(([c, t]) => dispatchEvent(new KeyboardEvent(t, { code: c })), [code, type]);
const run = (sec) => page.evaluate((sec) => { HOPS.blind = true; for (let i = 0; i < sec * 60; i++) HOPS.advance(1 / 60); HOPS.blind = false; }, sec), mode = () => page.evaluate(() => HOPS.mode);
await page.goto(`http://localhost:${port}/index.html?hand`); await page.waitForFunction(() => globalThis.HOPS, null, { timeout: 40000 });
await page.route(/js\/school\.js/, (r) => r.abort()); await page.evaluate(() => HOPS.play({ map: 'fahrschule', bots: 7 }));
ok('Karte lädt nicht: Menü mit Meldung, Maus frei', await page.evaluate(() => HOPS.mode === 'menu' && !HOPS.input.active && !document.pointerLockElement && !document.querySelector('.hu-fehler').hidden));
await page.evaluate(() => HOPS.play({ map: 'kranplatz' })); await run(5); ok('Die alte Karte geht noch', await mode() === 'game');
await page.evaluate(() => { const [k, f] = HOPS.G.fighters.filter((f) => f.kind === 'bot' && f.alive); f.protect = 0; HOPS.G.damage({ from: k.id, to: f.id, dmg: 500, slot: 0, head: true, x: 0, y: 0, z: 0 }); }); await run(1.7);
await page.evaluate(() => { HOPS.G.match.left = 0.1; }); await run(2.7);
for (let i = 0; i < 4; i++) { await key('Space'); await run(0.4); await key('Space', 'keyup'); } const kept = await mode(); await run(0.4); await key('Space');
ok('Wer beim Abpfiff hüpft, sieht den Kill der Runde. Nach 2 s überspringt die Leertaste', kept === 'replay' && await mode() === 'end', `${kept}, ${await mode()}`);
await page.unroute(/js\/school\.js/); await page.evaluate(() => HOPS.play({ map: 'fahrschule' })); await run(0.3);
const press = async (sec) => { // mitten im Lauf, fünf Checkpoints geschafft
  await page.evaluate(() => { const C = HOPS.map.course, c = HOPS.me.course; c.n = 5; c.home = false; c.t0 = HOPS.G.time - 50; c.at = C.checkpoints[4].back; HOPS.G.spawn(HOPS.me, { x: 126, y: 12, z: -18, yaw: 0, fixed: true }); });
  await key('KeyR'); await run(sec); await key('KeyR', 'keyup'); await run(0.3);
  return page.evaluate(() => { const s = HOPS.me.s, C = HOPS.map.course, c = HOPS.me.course, near = (p) => Math.hypot(s.x - p.x, s.z - p.z) < 1; return `${near(C.start) ? 'Start' : near(C.checkpoints[4].back) ? 'Checkpoint' : 'woanders'}, Uhr ${c.t0 === null ? 'steht' : 'läuft'}`; });
};
const short = await press(0.1), long = await press(0.8); ok('R kurz: Checkpoint. R halten: Start', short === 'Checkpoint, Uhr läuft' && long === 'Start, Uhr steht', `${short} / ${long}`);
ok('Keine Fehler', !errors.filter((x) => !/404|nicht geladen|GL Driver|ERR_|Vollbild|Start fehlgeschlagen/.test(x)).length, errors.filter((x) => !/404|nicht geladen|GL Driver|ERR_|Start fehlgeschlagen/.test(x)).join(' | ').slice(0, 300));
await browser.close(); srv.close();
process.exit(bad ? 1 : 0);
