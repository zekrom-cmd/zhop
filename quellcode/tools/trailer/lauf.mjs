// Ein Browser-Lauf für den Trailer, gestartet von tools/trailer.mjs. Aufruf: node lauf.mjs auftrag.json
//   art 'suche'  spielt Kämpfe mit festen Startwerten ohne Bild durch und schreibt die besten Bänder
//   art 'ton'    nimmt die Klänge einiger Szenen auf (WAV) und schreibt dazu, wann es geknallt hat
//   art 'musik'  nimmt die Musik über die ganze Länge auf
//   art 'bild'   rechnet die offenen Bilder einer Liste von Stücken, bis die Zeit um ist
import { readFileSync, writeFileSync, existsSync, renameSync } from 'node:fs';
import { serve } from '../serve.mjs';
import { open } from '../chrome.mjs';

const A = JSON.parse(readFileSync(process.argv[2], 'utf8')), t0 = Date.now(), sek = () => (Date.now() - t0) / 1000;

// Vor dem ersten Skript der Seite: Zufall und Uhr gehören uns, im Tonlauf auch der Klangkontext
function vorspiel({ ton, laenge }) {
  let a = 7; Math.random = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const D = Date; let jetzt = new D(2026, 5, 20, 15, 0, 0).getTime();
  globalThis.Date = class extends D { constructor(...x) { if (x.length) super(...x); else super(jetzt); } static now() { return jetzt; } };
  globalThis.TRAILER_ZEIT = { stelle: (z) => { jetzt = new D(...z).getTime(); }, weiter: (ms) => { jetzt += ms; }, jetzt: () => jetzt };
  globalThis.TRAILER_STILL = true;
  Object.defineProperty(document, 'hidden', { get: () => !!globalThis.TRAILER_STILL });
  Object.defineProperty(document, 'visibilityState', { get: () => 'visible' });
  if (ton) {
    const O = OfflineAudioContext, F = function () { const c = new O(2, Math.round(laenge * 44100), 44100); Object.defineProperty(c, 'state', { get: () => 'running' }); c.weiter = O.prototype.resume.bind(c); c.halt = O.prototype.suspend.bind(c); c.resume = c.suspend = c.close = async () => {}; globalThis.TRAILER_CTX = c; return c; };
    globalThis.AudioContext = globalThis.webkitAudioContext = F;
  } else globalThis.AudioContext = globalThis.webkitAudioContext = undefined;
}

const srv = await serve(9000 + Math.floor(Math.random() * 900)), port = srv.address().port;
const { browser, page, errors } = await open('about:blank', { width: 1280, height: 720, quiet: true, scale: A.scale ?? 0.375 });
await page.addInitScript(vorspiel, { ton: A.art === 'ton' || A.art === 'musik', laenge: A.laenge });
await page.goto(`http://localhost:${port}/index.html?hand&map=${A.szenen ? (A.szenen[0].spiel ?? A.szenen[0]).map : 'bahnhof'}`);
await page.waitForFunction(() => globalThis.HOPS || document.querySelector('#boot p')?.textContent.includes('nicht laden'), null, { timeout: 90000 });
await page.waitForTimeout(900); // Silhouetten der Waffen fürs HUD
await page.evaluate(async ({ q, art }) => { globalThis.T = await import('/tools/trailer/seite.js'); HOPS.settings.quality = q; HOPS.ui.onSettings(HOPS.settings, 'quality'); T.auf({ art }); }, { q: A.qualitaet ?? 'niedrig', art: A.art });
const melde = (...x) => console.log(`[${sek().toFixed(0)} s]`, ...x);
melde('Seite steht');
const ende = async (code = 0) => { const e = [...new Set(errors.filter((m) => !/404|ReadPixels|GL Driver|GPU stall/.test(m)))]; if (e.length) console.log('Fehler in der Seite:', e.slice(0, 6).map((m) => m.slice(0, 500)).join('\n  ')); await browser.close(); srv.close(); process.exit(code); };

if (A.art === 'bild') {
  const cdp = await page.context().newCDPSession(page), datei = (i, S) => `${S.ordner ?? A.ordner}/b${String(i).padStart(5, '0')}.jpg`;
  let n = 0;
  for (const S of A.szenen) {
    const schritt = 60 / A.fps, offen = []; for (let i = S.erstes; i < S.letztes; i++) if (!existsSync(datei(i, S))) offen.push(i);
    if (!offen.length || sek() > A.zeit) continue;
    const s0 = sek(); await page.evaluate((s) => T.szene(s), S.spiel);
    // Bilder zählen in Ausgabebildern, das Spiel rechnet immer 60 je Sekunde
    let k = 0; const start = S.k0, warm = sek() - s0, s1 = sek(); let m = 0;
    for (const i of offen) {
      if (sek() > A.zeit) break;
      const soll = (i * schritt) - start + 1; // erstes Bild der Szene = ein Schritt nach dem Vorlauf
      await page.evaluate((n) => { for (let i = 0; i < n - 1; i++) T.bild(false); T.bild(true); }, soll - k); k = soll;
      const b = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: A.jpeg ?? 90, optimizeForSpeed: true });
      writeFileSync(`${datei(i, S)}.neu`, Buffer.from(b.data, 'base64')); renameSync(`${datei(i, S)}.neu`, datei(i, S)); n++; m++;
    }
    const st = await page.evaluate(() => T.stand());
    melde(`${S.id}: ${m} Bilder, Vorlauf ${warm.toFixed(1)} s, ${((sek() - s1) / Math.max(1, m)).toFixed(2)} s je Bild, Tempo ${st.tempo.toFixed(0)}, Summe ${st.summe.toFixed(3)}${st.patzer.length ? `, PATZER ${JSON.stringify(st.patzer.slice(0, 3))} (${st.patzer.length})` : ''}`);
  }
  melde('fertig', n);
}
if (A.art === 'suche') {
  for (const S of A.szenen) { const r = await page.evaluate((s) => T.suche(s), S); if (r.beste) writeFileSync(S.ausgabe, JSON.stringify(r.beste)); melde(S.id, JSON.stringify(r.info)); }
}
if (A.art === 'ton' || A.art === 'musik') {
  const { ereignisse, ...r } = await page.evaluate((a) => (a.art === 'ton' ? T.klangspur(a) : T.musikspur(a)), A);
  melde(A.art, JSON.stringify(r).slice(0, 1500));
  const teile = []; for (let i = 0; ; i++) { const b = await page.evaluate((i) => T.tonTeil(i), i); if (!b) break; teile.push(Buffer.from(b, 'base64')); }
  if (teile.length) { if (ereignisse) writeFileSync(`${A.ausgabe}.json`, JSON.stringify(ereignisse)); writeFileSync(A.ausgabe, Buffer.concat(teile)); }
}
await ende();
