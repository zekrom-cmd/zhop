// Verstecke in der Deko: Wo steht man so, dass einen kaum jemand sieht, Schüsse aber durchgehen?   node modules/maps/tools/versteck.mjs <map.js> [Anteil=0.3]
// Standplätze: alles, was man von den Startpunkten aus zu Fuß, mit Sprung, Platte oder Haken erreicht. Gesehen wird von zufälligen anderen Standplätzen aus, 3 bis 25 m weit weg.
// Fund: Deko zu einem festen Körper machen (paint statt deco) oder so schmal, dass eine Figur (0,8 m breit) übersteht. Ziel: keine Stelle ab 0,3.
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { World } from '../../../js/world.js';
import { M } from '../../../js/move.js';

const map = (await import(pathToFileURL(resolve(process.argv[2])).href)).buildMap(), G = +(process.argv[3] ?? 0.3), S = 0.5, UP = 3.4;
const deko = map.decor.filter((b) => !b.clip && b.mat !== 'glass'), W = new World(map.solids);
// Deko besteht oft nur aus einzelnen Flächen, deshalb zählt hier jede Fläche für sich, und nur von vorn
const flats = deko.flatMap((b) => b.faces.map((f, i) => { const v = f.map((k) => (Array.isArray(k) ? k : b.verts[k])), n = b.normals[i], lo = [0, 1, 2].map((k) => Math.min(...v.map((p) => p[k]))), hi = [0, 1, 2].map((k) => Math.max(...v.map((p) => p[k]))); return { b, v, n, lo, hi, d: n[0] * v[0][0] + n[1] * v[0][1] + n[2] * v[0][2] }; }));
const hits = (fl, ex, ey, ez, ux, uy, uz, L) => { for (const q of fl) { const { n, v } = q, c = n[0] * ux + n[1] * uy + n[2] * uz; if (c > -1e-6) continue; const t = (q.d - n[0] * ex - n[1] * ey - n[2] * ez) / c; if (t < 0.3 || t > L - 0.01) continue;
  const p = [ex + ux * t, ey + uy * t, ez + uz * t]; let a = 0; for (let i = 0; i < v.length; i++) { const A = v[i], C = v[(i + 1) % v.length], e = [C[0] - A[0], C[1] - A[1], C[2] - A[2]], w = [p[0] - A[0], p[1] - A[1], p[2] - A[2]], s = (e[1] * w[2] - e[2] * w[1]) * n[0] + (e[2] * w[0] - e[0] * w[2]) * n[1] + (e[0] * w[1] - e[1] * w[0]) * n[2]; if (s > 1e-7) a |= 1; else if (s < -1e-7) a |= 2; if (a === 3) break; } if (a !== 3) return q.b; } return null; };
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
// Böden unter (x, z) von oben nach unten, einmal je Säule
const cols = new Map(), floors = (ix, iz) => { const k = ix + ',' + iz; let f = cols.get(k); if (f) return f; f = []; const x = ix * S, z = iz * S; let y = map.max[1] + 3;
  for (let n = 0; n < 14 && y > (map.killY ?? -30); n++) { const H = W.ray(x, y, z, 0, -1, 0, y - map.min[1] + 6); if (!H.brush) break; y -= H.t; if (H.ny > 0.62 && !W.solid(x, y + 0.04, z, M.r - 0.02, M.tall)) f.push(y); let g = 0; y -= 0.06; while (g++ < 80 && W.solid(x, y - 0.02, z, 0.01, 0.01)) y -= 0.3; }
  cols.set(k, f); return f; };
const at = new Map(), list = [], add = (ix, iz, y) => { const k = `${ix},${iz},${Math.round(y * 2)}`; if (at.has(k)) return; at.set(k, list.length); list.push([ix * S, y, iz * S, ix, iz]); };
const seedAt = (x, y, z) => { const ix = Math.round(x / S), iz = Math.round(z / S); for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (const f of floors(ix + a, iz + b)) if (Math.abs(f - y) < 1.2) add(ix + a, iz + b, f); };
for (const p of map.spawns) seedAt(p.x, p.y, p.z); for (const p of map.pads ?? []) if (p.to) seedAt(...(Array.isArray(p.to) ? p.to : [p.to.x, p.to.y, p.to.z]));
for (let i = 0; i < list.length && i < 90000; i++) { const [x, y, z, ix, iz] = list[i]; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) for (const f of floors(ix + a, iz + b)) { if (f - y > UP) continue; const h = Math.max(f, y) + 0.05; if (f > y + 0.45 && W.solid(x, h, z, M.r - 0.02, 1.2)) continue; if (f < y - 0.45 && W.solid(x + a * S, h, z + b * S, M.r - 0.02, 1.2)) continue; add(ix + a, iz + b, f); } }
const near = new Map(); for (const [i, c] of list.entries()) { const k = `${Math.floor(c[0] / 6)},${Math.floor(c[2] / 6)}`; (near.get(k) ?? near.set(k, []).get(k)).push(i); }
const pts = [[0, 1.66], [0, 1.25], [0.3, 1.2], [-0.3, 1.2], [0, 0.8], [0.14, 0.35], [-0.14, 0.35]], found = []; let tested = 0;
for (const [x, y, z] of list) {
  if (!deko.some((b) => b.min[0] < x + 0.7 && b.max[0] > x - 0.7 && b.min[2] < z + 0.7 && b.max[2] > z - 0.7 && b.max[1] > y + 0.7 && b.min[1] < y + 1.5 && b.max[1] - b.min[1] > 0.4)) continue;
  tested++; const fl = flats.filter((q) => q.lo[0] < x + 2.6 && q.hi[0] > x - 2.6 && q.lo[2] < z + 2.6 && q.hi[2] > z - 2.6 && q.hi[1] > y - 0.5 && q.lo[1] < y + 3.4); let shoot = 0, hid = 0; const wer = new Map();
  for (let n = 0; n < 260 && shoot < 40; n++) { const q = near.get(`${Math.floor(x / 6) + Math.floor(rnd() * 9) - 4},${Math.floor(z / 6) + Math.floor(rnd() * 9) - 4}`); if (!q) continue; const [ex, fy, ez] = list[q[Math.floor(rnd() * q.length)]], far = Math.hypot(ex - x, ez - z), ey = fy + 1.62; if (far < 3 || far > 25) continue;
    let free = 0, vis = 0, blo = null; const rx = (ez - z) / far, rz = -(ex - x) / far;
    for (const [s, t] of pts) { const px = x + rx * s, py = y + t, pz = z + rz * s, L = Math.hypot(px - ex, py - ey, pz - ez), ux = (px - ex) / L, uy = (py - ey) / L, uz = (pz - ez) / L, H = W.ray(ex, ey, ez, ux, uy, uz, L); if (H.brush && H.t < L - 0.01) continue; free++; const K = hits(fl, ex, ey, ez, ux, uy, uz, L); if (!K) vis++; else blo = K; }
    if (free >= 2) { shoot++; if (!vis) { hid++; if (blo) wer.set(blo, (wer.get(blo) ?? 0) + 1); } } }
  if (shoot >= 12 && hid / shoot >= G) found.push({ x, y, z, q: hid / shoot, shoot, wer });
}
// Und wer mit dem Auge in einem luftigen Körper (air) steht, schießt hinaus, ohne dass ihn jemand trifft
const luft = map.solids.filter((b) => b.air), drin = (b, x, y, z) => { for (let i = 0; i < b.planes.length; i += 4) if (b.planes[i] * x + b.planes[i + 1] * y + b.planes[i + 2] * z > b.planes[i + 3] - 0.02) return false; return true; };
for (const [x, y, z] of list) { const b = luft.find((q) => drin(q, x, y + 1.62, z)); if (b) found.push({ x, y, z, q: 1, shoot: 0, wer: new Map([[b, 1]]) }); }
found.sort((a, b) => b.q - a.q); const groups = [];
for (const f of found) { const g = groups.find((q) => Math.hypot(q.x - f.x, q.y - f.y, q.z - f.z) < 2.5); if (g) { g.n++; for (const [b, n] of f.wer) g.wer.set(b, (g.wer.get(b) ?? 0) + n); } else groups.push({ ...f, n: 1 }); }
console.log(`${map.name}: ${list.length} erreichbare Plätze, ${tested} neben Deko, Verstecke (aus mindestens ${(G * 100).toFixed(0)} % der Blicke unsichtbar, aber zu treffen): ${found.length} an ${groups.length} Stellen`);
for (const g of groups.slice(0, 16)) { console.log(`  (${g.x.toFixed(1)}, ${g.y.toFixed(1)}, ${g.z.toFixed(1)})  ${(g.q * 100).toFixed(0)} % von ${g.shoot}, ${g.n} Plätze`); for (const [w, n] of [...g.wer].sort((a, b) => b[1] - a[1]).slice(0, 2)) console.log(`       ${n}x ${w.mat} #${typeof w.col === 'number' ? w.col.toString(16).padStart(6, '0') : JSON.stringify(w.col)} ${w.min.map((v) => v.toFixed(1))} bis ${w.max.map((v) => v.toFixed(1))}`); }
