// Bilderbogen: node modules/characters/tools/sheet.mjs <bild.png> <art> [optionen]   (im Ordner browser-shooter starten)
//   turn  <skin,...>              Skins rundum (vorn, schräg, Seite, hinten) plus Kopf groß
//   film  <ablauf,...> [skin] [bilder] [blickwinkel]   Bewegung als Bilderfolge, z. B. film run,slide worker 8 90
//   line  [ablauf] [blickwinkel]  alle Skins nebeneinander
//   cells <json>                  frei: Liste von Zellen, siehe demo/studio.js. Dazu COLS, CW, CH als Umgebungsvariable
import { serve } from '../../../tools/serve.mjs';
import { open } from '../../../tools/chrome.mjs';
import { SCENES } from '../demo/scenes.js';

const [file, kind = 'turn', a = 'worker', b, c, d] = process.argv.slice(2);
const port = 8200 + Math.floor(Math.random() * 1500), server = await serve(port);
const { browser, page, errors } = await open(`http://localhost:${port}/modules/characters/demo/studio.html`, { width: 1600, height: 1200, quiet: true });
await page.waitForFunction('window.ready', null, { timeout: 60000 }).catch(() => console.log('Seite startet nicht:', errors.join('\n').slice(0, 2000)));
let cells = [], cols = Number(process.env.COLS ?? 0), cw = Number(process.env.CW ?? 0), ch = Number(process.env.CH ?? 0);
if (kind === 'turn') {
  cols ||= 6; cw ||= 260; ch ||= 330;
  for (const skin of a.split(',')) for (const [view, el, more] of [[0, 4], [35, 10], [90, 4], [180, 6], [215, 14], [25, 6, { dist: 1.75, look: [0, 1.6, 0] }]]) cells.push({ skin, view, el, scene: 'idle', label: `${skin} ${view}°`, ...more });
} else if (kind === 'film') {
  const n = Number(c ?? 8), view = Number(d ?? 60);
  cols ||= n; cw ||= 200; ch ||= 250;
  for (const s of a.split(',')) for (let i = 0; i < n; i++) cells.push({ scene: s, skin: b ?? 'worker', t: SCENES[s].len * i / (SCENES[s].len < 0.5 ? n : n - 1), view, dist: 5.4 });
} else if (kind === 'line') {
  const skins = await page.evaluate('window.skins'); cols ||= Math.min(8, skins.length); cw ||= 220; ch ||= 290;
  cells = skins.map((skin) => ({ skin, scene: a === 'worker' ? 'idle' : a, t: 0.1, view: Number(b ?? 28), label: skin }));
} else cells = JSON.parse(a);
cols ||= 4; cw ||= 300; ch ||= 380;
await page.evaluate((ids) => window.load(ids), [...new Set(cells.map((x) => x.skin).filter((x) => typeof x === 'string'))]).catch((e) => { console.log('SKIN-FEHLER', String(e).slice(0, 1500)); });
await page.setViewportSize({ width: cols * cw, height: Math.ceil(cells.length / cols) * ch });
const info = await page.evaluate(([x, k, w, h]) => window.sheet(x, k, w, h), [cells, cols, cw, ch]);
await page.screenshot({ path: file });
const bad = errors.filter((e) => !/GPU stall/.test(e)); if (bad.length) console.log('FEHLER', bad.slice(0, 5).join('\n').slice(0, 3000));
console.log(file, JSON.stringify(info));
await browser.close(); server.close();
