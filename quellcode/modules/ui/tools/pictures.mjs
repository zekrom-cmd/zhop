// Malt die Vorschaubilder der Kartenwahl vor, damit das Menü sie nicht rechnen muss. Nach jeder Kartenänderung einmal:
//   node modules/ui/tools/pictures.mjs             schreibt modules/ui/map-pictures.js
//   node modules/ui/tools/pictures.mjs --pruefen   sagt nur, was fehlt oder veraltet ist (Rückgabewert 1)
// Startet dafür das echte Spiel und geht HOPS.MAPS durch. Karten mit dem Feld day (Tagestour) sehen jeden Tag anders aus, die rechnet das Menü selbst.
import { readFileSync, writeFileSync } from 'node:fs';
import { start } from '../../../tools/play.mjs';

const FILE = new URL('../map-pictures.js', import.meta.url), ONLY = process.argv.includes('--pruefen');
const WIDTH = 480, HEIGHT = 300, QUALITY = 0.6; // auf den größten Kärtchen noch scharf, rund 20 KB je Karte
const old = await import(FILE.href).then((m) => m.PICTURES, () => ({}));

const g = await start({ width: 640, height: 360 });
// key = Kennung des Kartenstands: Quersumme aus Himmel und Bildpunkten. Was man auf dem Bild nicht sieht, macht es auch nicht alt
const look = (id, was) => g.ev(async ([id, was, W, H, Q]) => {
  const { mapModel, skyFor } = await import('/modules/ui/model.js');
  const late = new Promise((_, no) => setTimeout(() => no(new Error('lädt länger als 30 s')), 30000));
  const map = (await Promise.race([HOPS.MAPS.find((m) => m.id === id).load(), late])).buildMap();
  if (map.day) return { day: true };
  await document.fonts.load('40px "Saira Stencil One"', 'AÄ0');
  const cv = mapModel(map, { width: W, height: H, font: 'Saira Stencil One' }), sky = skyFor(map);
  let k = 2166136261; const mix = (v) => { k = Math.imul(k ^ v, 16777619); };
  new TextEncoder().encode(sky.join()).forEach(mix); cv.getContext('2d').getImageData(0, 0, W, H).data.forEach(mix);
  const key = (k >>> 0).toString(36);
  return key === was ? { key } : { key, sky, src: cv.toDataURL('image/webp', Q) };
}, [id, was, WIDTH, HEIGHT, QUALITY]);

const all = {}, kb = (p) => `${(p.src.length * 0.75 / 1e3).toFixed(1)} KB`;
let stale = 0, bad = 0;
for (const id of await g.ev(() => HOPS.MAPS.map((m) => m.id))) {
  let r;
  try { r = await look(id, old[id]?.key); } catch (e) { r = { error: String(e.message ?? e).split('\n')[0] }; }
  if (r.day) { console.log(`-       ${id}  jeden Tag neu, rechnet das Menü`); continue; }
  if (r.error) { bad++; console.log(`FEHLER  ${id}  ${r.error}${old[id] ? ', das alte Bild bleibt' : ''}`); if (old[id]) all[id] = old[id]; continue; }
  if (!r.src) { console.log(`gleich  ${id}`); all[id] = old[id]; continue; }
  stale++; all[id] = r; console.log(`${old[id] ? (ONLY ? 'alt   ' : 'anders') : (ONLY ? 'fehlt ' : 'neu   ')}  ${id}  ${kb(r)}`);
}
await g.end();
for (const id of Object.keys(old)) if (!all[id]) { stale++; console.log(`weg     ${id}  gibt es nicht mehr`); }
if (!ONLY && stale) {
  writeFileSync(FILE, `// Von tools/pictures.mjs gemalt, nicht von Hand ändern. key = Kennung des Kartenstands, sky = Himmel oben und unten\nexport const PICTURES = {\n${Object.entries(all).map(([id, p]) => `  ${/^\w+$/.test(id) ? id : `'${id}'`}: { key: '${p.key}', sky: ${JSON.stringify(p.sky).replaceAll('"', "'")}, src: '${p.src}' },\n`).join('')}};\n`);
  console.log(`geschrieben: map-pictures.js, ${Math.round(readFileSync(FILE).length / 1e3)} KB`);
} else console.log(stale ? 'nicht aktuell, einmal ohne --pruefen starten' : bad ? 'der Rest ist aktuell' : 'alles aktuell');
process.exit(ONLY && (stale || bad) ? 1 : 0);
