// Sprungplatten, die in eine Richtung werfen: Kommt man auch an, wenn man W einfach weiter hält?
//   node modules/maps/tools/platten.mjs <map.js> [--t]   (--t: so tun, als wüssten alle gerichteten Platten ihre Flugzeit t)
// Anlauf aus acht Richtungen, soweit dort Boden ist. Drei Spieler: hält W und schaut stur weiter, hält W und dreht sich nach 0,35 s zum Ziel, lässt W los.
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { World } from '../../../js/world.js';
import { M, newState, step } from '../../../js/move.js';
import { applyFields } from '../rules.js';

const map = (await import(pathToFileURL(resolve(process.argv[2])).href)).buildMap(), W = new World(map.solids), DT = M.tick;
const all = process.argv.includes('--t');
const f1 = (p) => p.map((v) => v.toFixed(1)).join('/');
const DIRS = [[0, -1, 'N'], [0.7071, -0.7071, 'NO'], [1, 0, 'O'], [0.7071, 0.7071, 'SO'], [0, 1, 'S'], [-0.7071, 0.7071, 'SW'], [-1, 0, 'W'], [-0.7071, -0.7071, 'NW']];
const mk = () => ({ f: 0, r: 0, yaw: 0, pitch: 0, jump: false, jumpTap: false, slide: false, hook: false, hookTap: false });
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// Flug ab der Platte bis zum ersten Halt (Boden, Dach oder Surffläche)
function flight(s, inp, steer) {
  const t0 = s.time; let low = Infinity;
  for (let i = 0; i < 4 / DT; i++) {
    steer(s, inp, s.time - t0); step(s, inp, DT, W);
    low = Math.min(low, s.y);
    if (s.time - t0 > 0.25 && (s.ground || s.time - s.surfT < DT * 2)) return { at: [s.x, s.y, s.z], t: s.time - t0, surf: !s.ground };
    if (s.y < (map.killY ?? -30)) break;
  }
  return null;
}

let sum = [0, 0, 0], n = 0;
for (const p of map.pads) {
  if (!p.vx && !p.vz) continue;
  const go = Math.atan2(-p.vx, -p.vz), launch = (s) => { s.time = 1; applyFields(s, map); };
  const s0 = newState(p.x, p.y + 0.02, p.z); launch(s0);
  const goal = flight(s0, mk(), () => {});
  if (all && goal) p.t = +goal.t.toFixed(2);
  const row = [];
  for (const [dx, dz, name] of DIRS) {
    const free = (d) => { const G = W.box(p.x - dx * d, p.y + 0.6, p.z - dz * d, 0, -1.2, 0, 0.3, 1.7); return G.t < 1 && G.t > 0 && Math.abs(p.y + 0.6 - 1.2 * G.t - p.y) < 0.5; };
    if (!free(2) || !free(3.2)) continue;
    const res = [0, 1, 2].map((kind) => {
      let good = 0; const tries = [-0.6, 0, 0.6];
      for (const off of tries) {
        const yaw = Math.atan2(-dx, -dz), s = newState(p.x - dx * 3.2 - dz * off, p.y + 0.02, p.z - dz * 3.2 + dx * off), inp = mk(); s.vx = dx * 9; s.vz = dz * 9; s.time = 1; inp.f = 1; inp.yaw = yaw;
        let up = false;
        for (let i = 0; i < 1 / DT && !up; i++) { step(s, inp, DT, W); applyFields(s, map, () => { up = true; }); }
        if (!up) { good += NaN; continue; }
        const r = flight(s, inp, (q, k, t) => {
          if (kind === 2) k.f = t < 0.15 ? 1 : 0;
          if (kind === 1 && t > 0.35) { const d = wrap(go - k.yaw), m = 7 * DT; k.yaw += Math.max(-m, Math.min(m, d)); }
        });
        if (r && goal && r.at[1] > goal.at[1] - 1.6 && Math.hypot(r.at[0] - goal.at[0], r.at[2] - goal.at[2]) < 6) good++;
      }
      return good;
    });
    if (res.some(Number.isNaN)) continue;
    n += 3; res.forEach((v, i) => { sum[i] += v; });
    row.push(`${name} ${res.join('/')}`);
  }
  const worst = row.some((r) => +r.split(' ')[1].split('/')[0] < 2 || +r.split(' ')[1].split('/')[1] < 2);
  console.log(`${worst ? 'SCHWACH' : 'ok     '} ${f1([p.x, p.y, p.z])} wirft nach ${goal ? f1(goal.at) + (goal.surf ? ' (Surf)' : '') : 'nirgends'}${p.t ? `, t ${p.t}` : ''}   Anlauf (stur/dreht/los, von 3): ${row.join('  ') || 'keiner möglich'}`);
}
console.log(`${map.name}: ${n ? sum.map((v) => (v / n * 100).toFixed(0) + ' %').join(' / ') : 'keine gerichteten Platten'} kommen an (W stur gehalten / W gehalten und gedreht / W losgelassen)`);
