// Zielorte fürs Eilpaket (map.rings): Liegt jeder Ring ganz auf ebenem, freiem Boden, und gibt es gleich daneben einen besseren Platz?   node modules/maps/tools/ringe.mjs <map.js> [Umkreis=2] [Schritt=0.25]
// steckt: Der Rand verschwindet in einer Wand. leer: Er hängt in der Luft. schräg, höhe: Der Boden darunter ist anders. Ziel: nichts davon.
// eng: Eine Figur passt dort nicht hin, zu sehen ist der Rand aber. Das ist in Ordnung. innen: So viel Prozent der Fläche im Ring sind gestört.
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { World } from '../../../js/world.js';
import { M } from '../../../js/move.js';
import { PARCEL } from '../../../js/modes.js';

const [file, far = 2, grid = 0.25] = process.argv.slice(2);
if (!file) { console.log('node modules/maps/tools/ringe.mjs <map.js> [Umkreis=2] [Schritt=0.25]'); process.exit(1); }
const map = (await import(pathToFileURL(resolve(file)).href)).buildMap(), W = new World(map.solids, map.water?.y), r = PARCEL.ring;
if (!map.rings) { console.log(`${map.name}: keine eigenen Ringe, das Spiel sucht sich selbst welche`); process.exit(0); }

const spot = (x, y, z) => {
  const h = W.ray(x, y + 1, z, 0, -1, 0, 1.2);
  if (!h.brush) return 'leer';
  if (h.ny < 0.99) return 'schräg';
  if (Math.abs(h.t - 1) > 0.06) return 'höhe';
  return W.solid(x, y + 0.08, z, 0.05, 0.5) ? 'steckt' : W.solid(x, y + 0.08, z, 0.32, M.tall) ? 'eng' : '';
};
const look = (x, y, z) => {
  const c = { leer: 0, schräg: 0, höhe: 0, steckt: 0, eng: 0, innen: 0 };
  for (let i = 0; i < 64; i++) { const a = i * Math.PI / 32, w = spot(x + Math.cos(a) * r, y, z + Math.sin(a) * r); if (w) c[w]++; }
  for (const k of [0, 0.25, 0.5, 0.75]) for (let i = 0; i < 24; i++) { const a = i * Math.PI / 12; if (spot(x + Math.cos(a) * r * k, y, z + Math.sin(a) * r * k)) c.innen++; }
  c.innen = Math.round(c.innen / 0.96);
  return c;
};
const bad = (c) => c.leer * 1.5 + c.steckt * 1.5 + c.schräg + c.höhe * 0.5 + c.eng * 0.2 + c.innen;
const say = (c) => Object.entries(c).filter((e) => e[1]).map(([k, v]) => `${k} ${v}${k === 'innen' ? ' %' : ' von 64'}`).join(', ') || 'ganz frei';
const clean = (c) => !(c.leer || c.steckt || c.schräg || c.höhe || c.innen);

let dirty = 0;
for (const [n, q] of map.rings.entries()) {
  const now = look(q.x, q.y, q.z); let best = null;
  if (!clean(now)) { dirty++;
    for (let dx = -far; dx <= +far + 1e-9; dx += +grid) for (let dz = -far; dz <= +far + 1e-9; dz += +grid) {
      const d = Math.hypot(dx, dz), x = q.x + dx, z = q.z + dz; if (d > +far || !d) continue;
      const h = W.ray(x, q.y + 1.2, z, 0, -1, 0, 1.6); if (!h.brush || h.ny < 0.99) continue;
      const y = q.y + 1.2 - h.t, c = look(x, y, z), v = bad(c) + d * 0.3; if (!best || v < best.v) best = { x, y, z, c, v };
    } }
  console.log(`${String(n).padStart(2)}  [${q.x}, ${q.y}, ${q.z}]  ${say(now)}${best && best.v < bad(now) - 1 ? `   besser: [${+best.x.toFixed(2)}, ${+best.y.toFixed(2)}, ${+best.z.toFixed(2)}]  ${say(best.c)}` : ''}`);
}
console.log(`${map.name}: ${map.rings.length} Ringe, davon ${map.rings.length - dirty} sauber`);
