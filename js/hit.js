// Trefferabfrage: Kopf ist eine Kugel, der Körper eine Box. Ohne DOM und three.
import { M } from './move.js';

export const HIT = { headR: 0.24, bodyR: 0.37, headY: 1.62, headLow: 0.84, bodyH: 1.44, bodyLow: 0.72 };

// Kopfmitte eines Kämpfers (für Bots zum Zielen)
export function headOf(f) {
  const s = f.s;
  return { x: s.x, y: s.y + (s.h < M.tall ? HIT.headLow : HIT.headY), z: s.z };
}

// Strahl gegen einen Kämpfer. d ist normiert, grow macht die Zonen etwas großzügiger (Meter).
export function hitFighter(f, ox, oy, oz, dx, dy, dz, max, grow = 0) {
  const s = f.s, low = s.h < M.tall;
  let best = max, head = false, ok = false;
  const cx = ox - s.x, cy = oy - (s.y + (low ? HIT.headLow : HIT.headY)), cz = oz - s.z;
  const b = cx * dx + cy * dy + cz * dz, r = HIT.headR + grow, q = b * b - (cx * cx + cy * cy + cz * cz - r * r);
  if (q >= 0) { const t = -b - Math.sqrt(q); if (t >= 0 && t < best) { best = t; head = ok = true; } }
  const w = HIT.bodyR + grow, h = low ? HIT.bodyLow : HIT.bodyH;
  let lo = 0, hi = best;
  for (const [o, d, a, c] of [[ox, dx, s.x - w, s.x + w], [oy, dy, s.y, s.y + h], [oz, dz, s.z - w, s.z + w]]) {
    if (Math.abs(d) < 1e-9) { if (o < a || o > c) return ok ? { t: best, head } : null; continue; }
    const t0 = (a - o) / d, t1 = (c - o) / d;
    lo = Math.max(lo, Math.min(t0, t1)); hi = Math.min(hi, Math.max(t0, t1));
  }
  if (lo <= hi && lo < best) { best = lo; head = false; ok = true; }
  return ok ? { t: best, head } : null;
}

// Erster Treffer eines Schusses: Welt oder Kämpfer. Wer tot ist oder Spawnschutz hat, zählt nicht.
export function trace(world, fighters, shooterId, ox, oy, oz, dx, dy, dz, max = 300, grow = 0) {
  const H = world.ray(ox, oy, oz, dx, dy, dz, max);
  const out = { t: Math.min(H.t, max), fighter: null, head: false, brush: H.brush, nx: H.nx, ny: H.ny, nz: H.nz, foot: H.brush?.foot ?? null };
  for (const f of fighters) {
    if (!f.alive || f.id === shooterId) continue;
    const r = hitFighter(f, ox, oy, oz, dx, dy, dz, out.t, grow);
    if (r) { out.t = r.t; out.fighter = f; out.head = r.head; out.brush = null; out.foot = 'body'; out.nx = -dx; out.ny = -dy; out.nz = -dz; }
  }
  out.x = ox + dx * out.t; out.y = oy + dy * out.t; out.z = oz + dz * out.t;
  return out;
}
