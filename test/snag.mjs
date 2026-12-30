// Wo bleibt man hängen? Viele "sorglose Spieler" rennen und hüpfen durch die Karte und schauen dabei nur grob nach vorn.
// Jeder harte Tempoverlust wird mit Ort und getroffenem Körper gezählt. Aufruf: node test/snag.mjs [spieler] [sekunden]
import { World } from '../js/world.js';
import { M, newState, step, speedOf } from '../js/move.js';
const [N = 60, SEC = 60] = process.argv.slice(2).map(Number);
const { buildMap } = await import(process.env.MAP ? process.env.MAP : '../js/map.js');
const map = buildMap(), W = new World(map.solids, map.water?.y);
let seed = 12345;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const spots = new Map(), falls = new Map(); let lost = 0, dist = 0, time = 0, swim = 0, hits = 0, sumV = 0;
for (let k = 0; k < N; k++) {
  const sp = map.spawns[k % map.spawns.length];
  let gx = 0, gz = 0, s = newState(sp.x, sp.y, sp.z), yaw = rnd() * 7, want = yaw, look = 0, strafe = 0, hist = [];
  for (let i = 0; i < SEC * 128; i++) {
    if (--look <= 0) {
      look = 26 + rnd() * 30;
      // grob die freieste Richtung in Blicknähe
      let best = -1;
      for (let j = -4; j <= 4; j++) {
        const a = yaw + j * 0.32 + (rnd() - 0.5) * 0.25, dx = -Math.sin(a), dz = -Math.cos(a);
        const H = W.ray(s.x, s.y + 1.2, s.z, dx, 0, dz, 22);
        const x = s.x + dx * 6, z = s.z + dz * 6, G = W.ray(x, s.y + 1.2, z, 0, -1, 0, 9);
        const free = (H.brush ? H.t : 22) * (G.brush ? 1 : 0.05) * (1 - Math.abs(j) * 0.07) + rnd() * 5;
        if (free > best) { best = free; want = a; }
      }
      strafe = rnd() < 0.4 ? (rnd() < 0.5 ? -1 : 1) : 0;
    }
    yaw += Math.max(-0.05, Math.min(0.05, (want - yaw) * 0.09));
    const v0 = speedOf(s), x0 = s.x, z0 = s.z;
    step(s, { f: 1, r: strafe, yaw, pitch: 0, jump: true, jumpTap: false, slide: false, hook: false, hookTap: false }, M.tick, W);
    if (s.landT > s.time - 0.02) { gx = s.x; gz = s.z; }
    const v1 = speedOf(s); time += M.tick; dist += Math.hypot(s.x - x0, s.z - z0); sumV += v1;
    hist.push(v1); if (hist.length > 10) hist.shift();
    if (hist.length === 10 && hist[0] > 6 && v1 < hist[0] * 0.6) {
      hits++; lost += hist[0] - v1;
      // wer war das? Körper direkt vor uns suchen
      let who = '?', near = 9;
      for (const b of map.solids) {
        const lo = b.min ?? b.lo, hi = b.max ?? b.hi; if (!lo) continue;
        const dx = Math.max(lo[0] - s.x, 0, s.x - hi[0]), dz = Math.max(lo[2] - s.z, 0, s.z - hi[2]), dy = Math.max(lo[1] - s.y - s.h, 0, s.y + 0.05 - hi[1]);
        const d = Math.hypot(dx, dy, dz); if (d < near) { near = d; who = `${b.tag ?? b.name ?? b.mat ?? ''} y ${lo[1].toFixed(1)}..${hi[1].toFixed(1)} Größe ${(hi[0] - lo[0]).toFixed(1)}x${(hi[2] - lo[2]).toFixed(1)}`; }
      }
      const key = `${Math.round(s.x / 2) * 2},${Math.round(s.z / 2) * 2}`;
      const e = spots.get(key) ?? { n: 0, y: 0, who: {} }; e.n++; e.y += s.y; e.who[who] = (e.who[who] ?? 0) + 1; spots.set(key, e); hist = [];
    }
    if (s.y < (map.killY ?? -6)) { swim++; const f = `${Math.round(gx / 6) * 6},${Math.round(gz / 6) * 6}`; falls.set(f, (falls.get(f) ?? 0) + 1); s = newState(sp.x, sp.y, sp.z); hist = []; }
  }
}
console.log(`${N} Spieler, ${(time / 60).toFixed(0)} min: Schnitt ${(sumV / time * M.tick).toFixed(1)} m/s, harte Stopps ${(hits / time * 60).toFixed(1)} pro Minute, im Wasser ${(swim / time * 60).toFixed(2)} pro Minute`);
for (const [k, e] of [...spots].sort((a, b) => b[1].n - a[1].n).slice(0, 25)) console.log(String(e.n).padStart(4), k.padEnd(10), `y ${(e.y / e.n).toFixed(1)}`.padEnd(8), Object.entries(e.who).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([w, n]) => `${n}x ${w}`).join('   '));
console.log('Ins Wasser abgesprungen bei (Raster 6 m):', [...falls].sort((a, b) => b[1] - a[1]).slice(0, 24).map(([k, n]) => `${n}x ${k}`).join('  '));
