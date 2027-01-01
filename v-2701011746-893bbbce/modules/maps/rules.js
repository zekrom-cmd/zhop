// Sprungplatten und Schubflächen, genau wie triggers() in js/game.js. Nur für Tests und Strecken-Löser ohne laufendes Spiel.
import { push } from '../../js/move.js';

export function applyFields(s, map, ev) {
  if (s.time < (s.padT ?? 0)) return;
  for (const p of map.pads ?? []) {
    if (Math.abs(s.x - p.x) > p.r + 0.2 || Math.abs(s.z - p.z) > p.r + 0.2 || s.y < p.y - 0.2 || s.y > p.y + 0.35 || s.vy > 3) continue;
    if (p.t) { s.vx = p.vx + (p.x - s.x) / p.t; s.vz = p.vz + (p.z - s.z) / p.t; }
    else if (p.vx || p.vz) { s.vx = p.vx; s.vz = p.vz; }
    else if (p.max) { const k = Math.min(1, p.max / (Math.hypot(s.vx, s.vz) || 1)); s.vx *= k; s.vz *= k; }
    s.vy = p.vy; s.ground = false; s.hopped = true; s.sliding = false; s.leftT = s.time; s.noStick = s.time + 0.1; s.hook = null; s.run = null; s.mantle = null; s.padFree = p.t ? s.time + p.t : -9;
    s.padT = s.time + 0.35;
    if (ev) ev('pad', 0);
    return;
  }
  for (const b of map.boosts ?? []) {
    if (s.x < b.x0 || s.x > b.x1 || s.z < b.z0 || s.z > b.z1 || Math.abs(s.y - b.y) > 0.6) continue;
    push(s, b.vx ?? 0, b.vy ?? 0, b.vz ?? 0);
    s.padT = s.time + 0.5;
    if (ev) ev('pad', 1);
    return;
  }
}
