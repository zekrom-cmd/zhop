// Echtes Firefox und echtes Chrome spielen direkt miteinander, ohne Server. Was direkt.mjs mit Chrome allein prüft, hier kurz in jeder Mischung.
//   FIREFOX=/pfad/firefox PUPPETEER=/pfad/node_modules xvfb-run -a -s "-screen 0 1280x720x24 +extension GLX" node modules/net/test/browser/firefox.mjs [--nur wort] [--paket ordner]
// Eine Zeile pro Prüfung, Rückgabewert = Zahl der Fehler. Dauert rund anderthalb Minuten.
// Playwright bringt ein eigenes Firefox mit, das man hier nicht laden kann. Ein normales gibt es bei conda-forge (Paket firefox), gesteuert von puppeteer-core. Ohne Bildschirm hat es kein WebGL, deshalb xvfb-run und libegl1.
import { createRequire } from 'node:module';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { serve } from '../../../../tools/serve.mjs';
import { broker } from '../lab/broker.mjs';
import { before, driver, lay } from './seite.mjs';

const { FIREFOX, PUPPETEER } = process.env, ROOT = fileURLToPath(new URL('../../../../', import.meta.url)), arg = (name) => (process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : ''), ONLY = arg('--nur'), PACK = arg('--paket');
if (!FIREFOX || !existsSync(FIREFOX)) { console.log('Kein Firefox da, siehe Dateikopf. Nichts geprüft.'); process.exit(0); }
const from = (path) => createRequire(existsSync(path ?? '') ? join(path, 'x.js') : import.meta.url), puppeteer = from(PUPPETEER)('puppeteer-core'), { chromium } = from('/opt/node-tools/node_modules')('playwright');
const EAST = -Math.PI / 2, WEST = -EAST, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
async function until(fn, ms = 8000, every = 60) { for (const t = Date.now(); ;) { const v = await fn(); if (v) return v; if (Date.now() - t > ms) return null; await sleep(every); } }
let bad = 0;
const ok = (good, text, more = '') => { if (!good) bad++; console.log(`  ${good ? 'ok    ' : 'FEHLER'} ${text}${more === '' ? '' : `: ${more}`}`); return !!good; };

/* ------------------------------------------------------- Spiel und Broker */
const TOP = mkdtempSync(join(tmpdir(), 'hops-firefox-')), DIR = join(TOP, 'zhop'); // Unterordner wie auf GitHub Pages
lay(PACK || ROOT, DIR);
const site = await serve(0, TOP), HOME = `http://localhost:${site.address().port}/zhop/`, main = await broker(), direct = { brokers: [main.url], ice: [] };

/* -------------------------------------------------------------- Fenster */
const chrome = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--mute-audio', '--autoplay-policy=no-user-gesture-required', '--disable-features=WebRtcHideLocalIpsWithMdns'] });
// Jedes Fenster ein eigenes Firefox, denn ein verdeckter Tab rechnet nur einmal pro Sekunde. Die Adressen im eigenen Netz gibt es hier im Klartext, mDNS geht in der Cloud nicht.
const fox = () => puppeteer.launch({ browser: 'firefox', executablePath: FIREFOX, headless: false, env: { ...process.env, LIBGL_ALWAYS_SOFTWARE: '1' }, extraPrefsFirefox: { 'media.peerconnection.ice.obfuscate_host_addresses': false, 'media.peerconnection.ice.loopback': true, 'webgl.force-enabled': true, 'media.autoplay.default': 0, 'media.volume_scale': '0.0' } });
// Zählt mit, ob der Raum in diesem Fenster läuft
function count() { const W = globalThis.Worker; globalThis.ROOMS = 0; globalThis.Worker = class extends W { constructor(url, o) { super(url, o); this.room = /server\/tab\.js/.test(String(url)); ROOMS += this.room; } terminate() { ROOMS -= this.room; this.room = false; super.terminate(); } }; }
const windows = [], log = [];
async function open(kind, name, hash = '') {
  const init = [JSON.stringify({ name, quality: 'niedrig', bots: 0 }), direct, false]; let page, own;
  if (kind === 'Chrome') { own = await chrome.newContext({ viewport: { width: 640, height: 360 } }); page = await own.newPage(); await own.addInitScript(before, init); await own.addInitScript(count); }
  else { own = await fox(); page = await own.newPage(); await page.setViewport({ width: 640, height: 360 }); await page.evaluateOnNewDocument(before, init); await page.evaluateOnNewDocument(count); }
  windows.push(own);
  const note = (what, text) => { if (!/ReadPixels|GPU stall|favicon|status of 404|WebSocket connection to|WEBGL_multi_draw/.test(text)) log.push(`${kind}, ${what}: ${text.slice(0, 300)}`); };
  page.on('pageerror', (e) => note('Ausnahme', String(e.stack ?? e))); page.on('console', (m) => { if (['error', 'warning', 'warn'].includes(m.type())) note(m.type(), m.text()); });
  const W = {
    name, ev: (fn, a) => page.evaluate(fn, a), info: () => page.evaluate(() => T.info()), hosts: () => page.evaluate(() => ROOMS === 1), sees: async (who) => (await W.info()).all.find((f) => f.name === who),
    async click(text) {
      const at = await until(() => W.ev((text) => { const b = [...document.querySelectorAll('.hu-box')].find((b) => b.offsetParent && b.textContent.includes(text)), r = b?.getBoundingClientRect(); return r && [r.x + r.width / 2, r.y + r.height / 2]; }, text));
      if (!at) throw new Error(`${name} hat keinen Knopf „${text}“`);
      await page.mouse.click(...at); return W.inside();
    },
    async tile(text) {
      const at = await until(() => W.ev((text) => { const b = [...document.querySelectorAll('.hu-stimmen [role=radio]')].find((b) => b.offsetParent && b.querySelector('b').textContent === text); b?.scrollIntoView({ block: 'center' }); const r = b?.getBoundingClientRect(); return r && [r.x + r.width / 2, r.y + r.height / 2]; }, text), 3000);
      if (!at) throw new Error(`${name} findet „${text}“ nicht auf dem Stimmzettel`);
      await page.mouse.click(...at);
    },
    // Wie whistle in direkt.mjs: Die Runde ist gleich vorbei
    whistle: () => page.workers().find((w) => /server\/tab\.js/.test(w.url())).evaluate(() => { room.match.G.match.left = 0.05; }),
    // took steht erst fest, wenn das erste Bild gerechnet ist
    inside: () => until(async () => { const i = await W.info(); return i.mode === 'game' && i.online && i.took > 0 && i; }, 20000),
  };
  await page.goto(`${HOME}?hand${hash}`);
  if (!await until(() => W.ev(() => !!globalThis.HOPS), 60000, 200)) throw new Error(`Das Spiel startet nicht in ${kind}`);
  await W.ev(driver); return W;
}
async function together(...list) {
  const want = list.map((w) => w.name).sort().join();
  return until(async () => { for (const w of list) { const i = await w.info(); if (i.mode !== 'game' || i.all.map((f) => f.name).sort().join() !== want) return false; } return true; }, 15000);
}

/* ------------------------------------------------------------- Prüfungen */
async function duel(k1, k2) {
  const title = `${k1} macht auf, ${k2} kommt dazu`; if (!title.includes(ONLY)) return;
  console.log(title);
  try {
    const A = await open(k1, 'Anna'), a = await A.click('Mit Freunden'); ok(a, 'Anna hat einen eigenen Raum', `vom Klick bis zum Spiel ${a?.took} ms`);
    const B = await open(k2, 'Bodo', a.hash), b = await B.click('Raum '); ok(b && await together(A, B), 'Bodo kommt über den Link dazu, beide sehen sich', `vom Klick bis zum Spiel ${b?.took} ms`);
    await sleep(2500); await A.ev((at) => T.put(...at), [-10, 0.02, 0, EAST]); await B.ev((at) => T.put(...at), [0, 0.02, 0, WEST]); await sleep(1200); // bis der Schutz nach dem Start vorbei ist
    const [sa, sb, ma, mb] = [await B.sees('Anna'), await A.sees('Bodo'), (await A.info()).me, (await B.info()).me];
    ok(far(sa.at, ma.at) < 0.1 && far(sb.at, mb.at) < 0.1, 'und zwar am richtigen Ort', `Ping ${mb.ping} ms`);
    await B.ev(([id, n]) => T.fire(id, n), [sa.id, 2]); await sleep(600); await A.ev(([id, n]) => T.fire(id, n), [sb.id, 1]); await sleep(600);
    const hp = [(await A.info()).me.hp, (await B.sees('Anna')).hp, (await B.info()).me.hp, (await A.sees('Bodo')).hp]; ok(hp.join() === '58,58,79,79', 'Treffer zählen in beide Richtungen', hp.join(', '));
    // Abstimmen mit echten Klicks. Abpfeifen geht nur, wenn der Raum in Chrome läuft, an den Worker von Firefox kommt man von außen nicht heran
    if (k1 === 'Chrome') {
      await A.whistle(); const end = (w) => until(() => w.ev(() => HOPS.mode === 'end' && !!document.querySelector('.hu-stimmen [role=radio]')?.offsetParent), 9000); await end(A); ok(await end(B), 'Nach der Runde steht auch bei Bodo der Stimmzettel'); await sleep(1500); // bis die Tafel steht, vorher zählt kein Klick
      for (const w of [A, B]) for (const name of ['Waffenleiter', 'Freibad']) await w.tile(name);
      const there = (w) => until(async () => await w.ev(() => `${HOPS.mode} ${HOPS.map.id} ${HOPS.G.mode.id}`) === 'game freibad leiter', 20000, 200);
      ok(await there(A) && await there(B) && await together(A, B), 'Beide stimmen für Freibad und Waffenleiter und spielen dort zusammen weiter'); await sleep(1500);
    }
    await B.ev(() => T.run(true)); const t0 = await B.ev(() => T.traffic()); await sleep(3000); const t1 = await B.ev(() => T.traffic()), rate = (t1.states - t0.states) / (t1.t - t0.t) * 1000;
    ok(rate > 50 && await A.hosts() && !await B.hosts(), 'Der Raum läuft bei Anna und schickt flüssig', `${rate.toFixed(0)} Bilder pro Sekunde`);
    const t = Date.now(); await A.ev(() => HOPS.leave());
    ok(await until(async () => !await A.hosts() && await B.hosts(), 12000) && await together(B) && (await B.info()).hash === a.hash, 'Anna geht, Bodo macht unter demselben Code weiter', `nach ${Date.now() - t} ms`);
    await A.ev((room) => { T.clicked = performance.now(); T.there = 0; HOPS.play({ mode: 'online', room }); }, a.hash.slice(1)); ok(await A.inside() && await together(A, B), 'Anna kommt als Gast zurück', `${(await A.info()).took} ms`);
  } catch (e) { ok(false, 'abgebrochen', String(e.stack ?? e).split('\n').slice(0, 3).join(' ')); }
  await Promise.all(windows.splice(0).map((w) => w.close().catch(() => {})));
}
for (const [a, b] of [['Firefox', 'Chrome'], ['Chrome', 'Firefox'], ['Firefox', 'Firefox']]) await duel(a, b);

console.log('Konsole');
ok(!log.length, 'Kein Fehler, keine Ausnahme', [...new Set(log)].slice(0, 5).join('\n         '));
console.log(bad ? `${bad} Fehler` : 'alles ok');
await chrome.close(); await main.close(); site.close(); rmSync(TOP, { recursive: true, force: true });
process.exit(Math.min(bad, 99));
