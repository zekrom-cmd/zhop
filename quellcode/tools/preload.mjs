// Schreibt in index.html, welche Skripte der Browser sofort holen soll. Ohne das entdeckt er sie erst Stufe für Stufe, und jede Stufe kostet eine Runde zum Server.
// Aufruf nach neuen oder gelöschten Dateien: node tools/preload.mjs [--messen]
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { serve } from './serve.mjs';
import { open } from './chrome.mjs';

const FILE = fileURLToPath(new URL('../index.html', import.meta.url)), port = 8450 + Math.floor(Math.random() * 90);
const srv = await serve(port), html = readFileSync(FILE, 'utf8');
const strip = (h) => h.replace(/\n?<!-- vorab -->[\s\S]*?<!-- \/vorab -->/, '');

async function visit(slow) {
  const { browser, page } = await open('about:blank', { quiet: true });
  const got = [], net = await page.context().newCDPSession(page);
  page.on('response', (r) => { if (r.ok() && /\.js(\?|$)/.test(r.url())) got.push(r.url()); });
  if (slow) { await net.send('Network.enable'); await net.send('Network.emulateNetworkConditions', { offline: false, latency: 70, downloadThroughput: 6e6, uploadThroughput: 2e6 }); }
  const t = Date.now();
  await page.goto(`http://localhost:${port}/index.html?jetzt=2027-01-15T12:00:00`); // ein gewöhnlicher Tag: Zu Silvester fängt ein neuer Spieler im Nachthafen an, sonst auf dem Kranplatz
  await page.waitForFunction(() => globalThis.HOPS && !document.querySelector('#boot'), null, { timeout: 60000 });
  const ms = Date.now() - t;
  if (!slow) await page.waitForTimeout(1500);
  const menu = await page.evaluate(() => { const t = performance.getEntriesByName('menue')[0]?.startTime; return performance.getEntriesByType('resource').filter((e) => !(e.startTime > t)).map((e) => e.name); });
  await browser.close();
  return { got: [...new Set(got)], menu: new Set(menu), ms };
}

const before = process.argv.includes('--messen') ? (await visit(true)).ms : 0;
writeFileSync(FILE, strip(html));
try {
  const base = `http://localhost:${port}/`, { got, menu } = await visit(false), short = (u) => u.replace(base, '');
  // Zuerst, was das Menü braucht. Waffen, Karte und Licht kommen hinten an und mit wenig Vorrang, sonst nehmen sie ihm auf langsamen Leitungen den Platz weg.
  // Rezepte und Aufnahmen (3 MB) lädt nur der Klang-Worker. Vorab geholt, bremsen sie das Menü: bei 16 Mbit/s 6,8 statt 5,6 s. skins/worker.js ist dagegen eine Figur.
  // Die Kartenbilder (map-pictures.js, 220 KB) holt das Menü mit Absicht erst nach 5 s. Feste Reihenfolge, damit sich nur ändert, was neu ist
  const later = new Set(got.filter((u) => !menu.has(u)).map(short)), rank = (u) => (/^https/.test(u) ? 0 : later.has(u) && !/world-models/.test(u) ? 2 : 1); // world-models: für die Waffenbilder im Menü, kommt mal knapp vor und mal knapp nach der Marke
  const list = got.map(short).filter((u) => u !== 'js/main.js' && !/music\/worker|map-pictures|vendor|weapons\/sound\/(?!index|dsp|places|raum)/.test(u)).sort((a, b) => rank(a) - rank(b) || (a < b ? -1 : 1));
  const block = `\n<!-- vorab -->\n${['js/main.js', ...list].map((u) => `<link rel="modulepreload" href="${u}"${rank(u) > 1 ? ' fetchpriority="low"' : ''}>`).join('\n')}\n<!-- /vorab -->`;
  writeFileSync(FILE, strip(html).replace(/(<meta name="viewport"[^>]*>)/, `$1${block}`));
  console.log(`${list.length + 1} Skripte werden vorab geholt`);
} catch (e) { writeFileSync(FILE, html); throw e; }
if (before) console.log(`Laden bei 70 ms Entfernung: vorher ${before} ms, jetzt ${(await visit(true)).ms} ms`);
srv.close();
process.exit(0);
