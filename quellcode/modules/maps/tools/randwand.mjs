// Kartenrand: Fliegen Schüsse und Haken durch Sichtbares, das hinter einer Himmelswand steht?   node modules/maps/tools/randwand.mjs <map.js>
// Die Himmelswand (skywall) hält nur Spieler auf. Häuser und Felsen dahinter brauchen also eigene feste Körper.
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { World } from '../../../js/world.js';
import { newState, step, M } from '../../../js/move.js';
const map = (await import(pathToFileURL(resolve(process.argv[2])).href)).buildMap(), W = new World(map.solids), f1 = (v) => v.map((x) => x.toFixed(1)).join('/');
const polys = [];
for (const b of [...map.solids, ...map.decor]) if (!b.clip && !b.air) b.faces.forEach((f, i) => { const n = b.normals[i], q = f.map((k) => b.verts[k]); polys.push({ b, n, d: n[0] * q[0][0] + n[1] * q[0][1] + n[2] * q[0][2], q }); });
// Erste sichtbare Fläche ab Entfernung lo
const see = (o, d, lo, hi) => { let t = hi, hit = null; for (const P of polys) { const [a, b, c] = P.n, v = a * d[0] + b * d[1] + c * d[2]; if (v >= -1e-6) continue; const k = (P.d - a * o[0] - b * o[1] - c * o[2]) / v; if (k < lo || k >= t) continue; const x = o[0] + d[0] * k, y = o[1] + d[1] * k, z = o[2] + d[2] * k; let ok = true; for (let i = 0; i < P.q.length && ok; i++) { const A = P.q[i], B = P.q[(i + 1) % P.q.length], ex = B[0] - A[0], ey = B[1] - A[1], ez = B[2] - A[2], px = x - A[0], py = y - A[1], pz = z - A[2]; if (a * (ey * pz - ez * py) + b * (ez * px - ex * pz) + c * (ex * py - ey * px) < -1e-6) ok = false; } if (ok) { t = k; hit = P.b; } } return { t, b: hit }; };
let seed = 5; const rnd = (n = 1) => { seed = seed * 16807 % 2147483647; return seed / 2147483647 * n; };
const spots = [], inp = { f: 1, r: 0, yaw: 0, pitch: 0, jump: false, jumpTap: false, slide: false, hook: false, hookTap: false };
for (const p of map.spawns) { const s = newState(p.x, p.y + 0.02, p.z); let yaw = rnd(6.28); for (let i = 0; i < 14 / M.tick; i++) { if (i % 80 === 0) yaw += rnd(2.4) - 1.2; if (i % 20 === 0 && Math.hypot(s.vx, s.vz) < 1.5) yaw = rnd(6.28); step(s, { ...inp, yaw, jump: i % 900 < 300 }, M.tick, W); if (s.y < map.killY) break; if (s.ground && i % 160 === 0) spots.push([s.x, s.y + 1.62, s.z]); } }
let rim = 0, bad = 0; const where = new Map(), N = +(process.argv[3] ?? 9000);
for (let i = 0; i < N; i++) {
  const o = spots[Math.floor(rnd(spots.length))], a = rnd(6.2832), e = -0.05 + rnd(0.75), d = [Math.cos(e) * Math.sin(a), Math.sin(e), Math.cos(e) * Math.cos(a)], S = { ...W.ray(...o, ...d, 120, true) }; // ray() gibt immer dasselbe Objekt zurück, deshalb kopieren
  if (!S.brush?.sky) continue; rim++;
  const H = W.ray(...o, ...d, 120), v = see(o, d, S.t - 1, S.t + 14); // Sichtbares von 1 m vor bis 14 m hinter der Wand
  if (v.b && H.brush && H.t < v.t + 0.7) continue; // gleich dahinter ist etwas Festes, gut
  if (v.b) { bad++; const m = where.get(v.b) ?? { n: 0, far: 0, from: o, at: d.map((x, k) => o[k] + x * v.t) }; m.n++; m.far += v.t - S.t; where.set(v.b, m); }
}
console.log(`${map.name}: ${rim} von ${N} Strahlen treffen die Himmelswand, ${bad} (${(bad / Math.max(1, rim) * 100).toFixed(1)} %) fliegen danach durch etwas Sichtbares`);
for (const [b, m] of [...where].sort((x, y) => y[1].n - x[1].n).slice(0, 14)) console.log(`   ${String(m.n).padStart(4)}×  ${b.decor || map.decor.includes(b) ? 'Deko' : 'fest'} ${f1(b.min)} bis ${f1(b.max)}, ${b.mat}, im Schnitt ${(m.far / m.n).toFixed(1)} m hinter der Wand, z. B. bei ${f1(m.at)}`);
