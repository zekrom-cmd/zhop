// Beim Tod fliegt die Figur in ihre Teile auseinander. Jedes Teil ist ein kleiner Körper mit Drehung,
// prallt vom Boden und von Wänden ab, bleibt liegen und schrumpft weg. Ohne three und ohne DOM.
import { NB, BONE as B, hypot } from './rig.js';

const { min, max, random, exp } = Math;
const rnd = (a, b) => a + random() * (b - a);
const GRAV = 23;
export const LIFE = 2.6; // so lange liegt eine Figur herum

export class Burst {
  // m: Matrizen (3x4 je Knochen) im Moment des Todes, mass: Schwerpunkt je Knochen aus compile()
  // o: { vx,vy,vz Tempo der Figur, dx,dy,dz Richtung des Treffers, head, world, floor, power }
  start(m, off, mass, gunMass, o) {
    this.t = 0; this.world = o.world ?? null; this.floor = o.floor ?? -1e9; this.parts = [];
    const l = hypot(o.dx ?? 0, o.dy ?? 0, o.dz ?? 0) || 1, dx = (o.dx ?? 0) / l, dy = (o.dy ?? 0) / l, dz = (o.dz ?? 0) / l, pw = o.power ?? 1;
    const c0 = [m[off + B.chest * 12 + 3], m[off + B.chest * 12 + 7] + 0.1, m[off + B.chest * 12 + 11]];
    for (let b = 0; b < NB; b++) {
      const q = b === B.weapon ? gunMass : mass[b];
      if (!q || !q.n) continue;
      const i = off + b * 12, c = q.c;
      const x = m[i] * c[0] + m[i + 1] * c[1] + m[i + 2] * c[2] + m[i + 3], y = m[i + 4] * c[0] + m[i + 5] * c[1] + m[i + 6] * c[2] + m[i + 7], z = m[i + 8] * c[0] + m[i + 9] * c[1] + m[i + 10] * c[2] + m[i + 11];
      let ox = x - c0[0], oy = y - c0[1], oz = z - c0[2]; const ol = hypot(ox, oy, oz) || 1; ox /= ol; oy /= ol; oz /= ol;
      const top = b === B.head || b === B.hat, s = rnd(0.7, 1.3) * pw, out = rnd(1.6, 3.4) * pw, k = hypot(m[i], m[i + 4], m[i + 8]); // k: Zwerge und große Köpfe (resize in rig.js)
      const p = {
        b, c, r: min(0.13, q.r * 0.5) * k, x, y, z,
        vx: (o.vx ?? 0) * 0.72 + dx * 4.4 * s + ox * out, vy: (o.vy ?? 0) * 0.45 + dy * 2 * s + oy * out * 0.7 + rnd(2.4, 4.6) * pw, vz: (o.vz ?? 0) * 0.72 + dz * 4.4 * s + oz * out,
        wx: rnd(-13, 13), wy: rnd(-9, 9), wz: rnd(-13, 13), m: [], end: LIFE - rnd(0.05, 0.75), rest: 0,
      };
      if (top) { p.vy += b === B.hat ? 2.6 : 1.2; if (o.head) { p.vy += b === B.hat ? 4.2 : 3.2; p.vx += dx * 3.5; p.vz += dz * 3.5; } p.wx *= 1.3; }
      if (b === B.weapon) { p.vy += 1; p.wy *= 0.5; }
      if (b === B.hips || b === B.chest) { p.vy -= 1.2; p.wx *= 0.5; p.wz *= 0.5; }
      for (let k = 0; k < 12; k++) if (k % 4 !== 3) p.m.push(m[i + k]);
      this.parts.push(p);
    }
    return this;
  }

  // Schreibt die Matrizen zurück. Gibt false zurück, sobald alles weg ist. eye = Kamera: Teile dicht vor ihr schrumpfen weg (1 m = ganz da, 0,5 m = weg)
  update(dt, m, off, eye) {
    this.t += dt; dt = min(dt, 0.05);
    const W = this.world;
    for (const p of this.parts) {
      const i = off + p.b * 12, left = p.end - this.t;
      if (left <= 0) { for (let k = 0; k < 12; k++) m[i + k] = k % 4 === 3 ? m[i + k] : 0; continue; }
      if (p.rest < 0.25) {
        p.vy -= GRAV * dt;
        const v = hypot(p.vx, p.vy, p.vz), step = v * dt;
        let hit = false, nx = 0, ny = 1, nz = 0, t = 1;
        if (W && v > 1e-4) {
          const H = W.ray(p.x, p.y, p.z, p.vx / v, p.vy / v, p.vz / v, step + p.r);
          if (H.brush && H.t < step + p.r) { hit = true; nx = H.nx; ny = H.ny; nz = H.nz; t = max(0, H.t - p.r) / (step || 1); }
        } else if (!W && p.y + p.vy * dt < this.floor + p.r && p.vy < 0) { hit = true; t = max(0, (p.y - this.floor - p.r) / (-p.vy * dt)); }
        t = min(1, max(0, t));
        p.x += p.vx * dt * t; p.y += p.vy * dt * t; p.z += p.vz * dt * t;
        if (hit) {
          const vn = p.vx * nx + p.vy * ny + p.vz * nz;
          if (vn < 0) {
            const e = vn < -2.2 ? 0.42 : 0, fr = 0.72;
            const tx = p.vx - vn * nx, ty = p.vy - vn * ny, tz = p.vz - vn * nz;
            p.vx = tx * fr - vn * e * nx; p.vy = ty * fr - vn * e * ny; p.vz = tz * fr - vn * e * nz;
            // Rollen: Drehung passt sich der Bewegung über den Boden an
            const R = max(p.r, 0.05), k = 0.6;
            p.wx += ((ny * tz - nz * ty) / R - p.wx) * k; p.wy += ((nz * tx - nx * tz) / R - p.wy) * k; p.wz += ((nx * ty - ny * tx) / R - p.wz) * k;
            p.wx = min(22, max(-22, p.wx)); p.wy = min(22, max(-22, p.wy)); p.wz = min(22, max(-22, p.wz));
          }
          if (ny > 0.6 && hypot(p.vx, p.vy, p.vz) < 0.9) p.rest += dt * 4; 
        }
        const a = hypot(p.wx, p.wy, p.wz) * dt;
        if (a > 1e-5) spin(p.m, p.wx * dt / a, p.wy * dt / a, p.wz * dt / a, a);
        const d = exp(-0.5 * dt); p.wx *= d; p.wy *= d; p.wz *= d;
      }
      // zum Schluss kurz aufplustern und dann weg
      const u = left < 0.28 ? left / 0.28 : 1, near = eye ? min(1, max(0, hypot(p.x - eye.x, p.y - eye.y, p.z - eye.z) * 2 - 1)) : 1, s = near * (u >= 1 ? 1 : u * (1 + 0.9 * (1 - u) * u * 2)), M = p.m, c = p.c;
      for (let r = 0; r < 3; r++) {
        const a = M[r * 3] * s, b = M[r * 3 + 1] * s, e = M[r * 3 + 2] * s;
        m[i + r * 4] = a; m[i + r * 4 + 1] = b; m[i + r * 4 + 2] = e;
        m[i + r * 4 + 3] = (r === 0 ? p.x : r === 1 ? p.y : p.z) - a * c[0] - b * c[1] - e * c[2];
      }
    }
    return this.t < LIFE;
  }
}

// 3x3-Drehmatrix um eine Achse weiterdrehen
function spin(M, x, y, z, a) {
  const c = Math.cos(a), s = Math.sin(a), k = 1 - c;
  const xx = c + x * x * k, xy = x * y * k - z * s, xz = x * z * k + y * s, yx = y * x * k + z * s, yy = c + y * y * k, yz = y * z * k - x * s, zx = z * x * k - y * s, zy = z * y * k + x * s, zz = c + z * z * k;
  for (let i = 0; i < 3; i++) {
    const A = M[i], B2 = M[3 + i], C = M[6 + i];
    M[i] = xx * A + xy * B2 + xz * C; M[3 + i] = yx * A + yy * B2 + yz * C; M[6 + i] = zx * A + zy * B2 + zz * C;
  }
}
