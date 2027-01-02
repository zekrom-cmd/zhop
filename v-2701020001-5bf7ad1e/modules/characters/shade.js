// Weicher Schatten in Ecken und unter Teilen, einmal pro Skin gerechnet (rund 10 ms). Ohne three und ohne DOM.
// Die Figur wird in Grundstellung in kleine Würfel zerlegt. Jeder Würfel merkt sich, welche Knochen in ihm liegen.
// Von jeder Ecke laufen dann 14 kurze Strahlen durch die Würfel und schauen, wie bald etwas im Weg ist.
import { BIND, BONES, NB } from './rig.js';

const REACH = 0.2, CELL = 0.016, F = 1 / CELL, N = 14, STEPS = Math.round(REACH / CELL), WEAK = 0.4;
const RAYS = Array.from({ length: N }, (_, i) => { const u = (i + 0.5) / N, a = i * 2.39996, r = Math.sqrt(u); return [Math.cos(a) * r, Math.sin(a) * r, Math.sqrt(1 - u)]; });

// Welche Knochen verdunkeln Knochen a, und wie stark? Alles, was sich gegeneinander bewegt, nur wenig oder gar nicht:
// sonst tauchen beim Beugen von Knie und Ellbogen dunkle Flecken auf, die in der Grundstellung versteckt waren.
const FULL = new Int32Array(NB), SOME = new Int32Array(NB);
{
  const kind = BONES.map((n) => (/^(hips|chest|head|hat|back)$/.test(n) ? 'body' : /^(thigh|shin|foot)/.test(n) ? 'leg' + n.at(-1) : /^(arm|fore|hand)/.test(n) ? 'arm' + n.at(-1) : n));
  for (let a = 0; a < NB; a++) for (let b = 0; b < NB; b++) {
    const A = kind[a], C = kind[b];
    if (a === b || (A === 'body' && C === 'body')) FULL[a] |= 1 << b;
    else if (A === C || (A === 'body' && C.startsWith('leg')) || (C === 'body' && A.startsWith('leg'))) SOME[a] |= 1 << b;
  }
}

let grid = null, NX = 0, NY = 0, NZ = 0;
const spare = []; // Würfel zum Wiederverwenden
const D = new Float64Array(N * 3);

// Dreieck in die Würfel eintragen. a = Ecke, e und h = Kanten, alles in Würfeln gemessen
function mark(ax, ay, az, ex, ey, ez, hx, hy, hz, bit) {
  const l = Math.max(ex * ex + ey * ey + ez * ez, hx * hx + hy * hy + hz * hz, (hx - ex) ** 2 + (hy - ey) ** 2 + (hz - ez) ** 2);
  const n = Math.ceil(Math.sqrt(l) * 1.4) || 1, q = 1 / n;
  for (let i = 0; i <= n; i++) for (let j = 0; i + j <= n; j++) {
    const u = i * q, v = j * q;
    grid[(((ay + ey * u + hy * v) | 0) * NZ + ((az + ez * u + hz * v) | 0)) * NX + ((ax + ex * u + hx * v) | 0)] |= bit;
  }
}

// Wie dunkel ist es an einer Ecke? 0 = frei, 1 = ganz zu
function probe(x, y, z, nx, ny, nz, full, any) {
  let dark = 0;
  for (let k = 0; k < N * 3; k += 3) {
    const dx = D[k], dy = D[k + 1], dz = D[k + 2];
    let best = 0;
    for (let s = 0.5; s < STEPS; s++) {
      const w = 1 - s / STEPS;
      if (w <= best) break;
      const i = (x + dx * s) | 0, j = (y + dy * s) | 0, l = (z + dz * s) | 0;
      if (i < 0 || j < 0 || l < 0 || i >= NX || j >= NY || l >= NZ) break;
      const m = grid[(j * NZ + l) * NX + i] & any;
      // Würfel, durch die die eigene Fläche geht, zählen nicht
      if (m === 0 || (i + 0.5 - x) * nx + (j + 0.5 - y) * ny + (l + 0.5 - z) * nz < 0.95) continue;
      if (m & full) { best = w; break; }
      if (w * WEAK > best) best = w * WEAK;
    }
    dark += best;
  }
  return dark / N;
}

// faces: { bone, p: Ecken, n: Normale }, tris: [Fläche, a, b, c, ...] -> Helligkeit 64..255 je Ecke, Flächen hintereinander.
// Ein Generator: Bei jedem yield darf der Browser etwas anderes tun, auch einen anderen Skin rechnen. Jeder hat deshalb eigene Würfel.
export function* shading(faces, tris) {
  let x0 = 1e9, y0 = 1e9, z0 = 1e9, x1 = -1e9, y1 = -1e9, z1 = -1e9, n = 0;
  for (const f of faces) {
    const o = BIND[BONES[f.bone]];
    n += f.p.length;
    for (const p of f.p) { const x = p[0] + o[0], y = p[1] + o[1], z = p[2] + o[2]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z; }
  }
  x0 -= CELL; y0 -= CELL; z0 -= CELL;
  const w = Math.ceil((x1 - x0) * F) + 2, h = Math.ceil((y1 - y0) * F) + 2, d = Math.ceil((z1 - z0) * F) + 2;
  let own = spare.pop();
  if (own?.length >= w * h * d) own.fill(0); else own = new Int32Array(w * h * d);
  const mine = () => { grid = own; NX = w; NY = h; NZ = d; };
  mine();
  for (let t = 0; t < tris.length; t += 4) {
    const f = faces[tris[t]], o = BIND[BONES[f.bone]], A = f.p[tris[t + 1]], B = f.p[tris[t + 2]], C = f.p[tris[t + 3]];
    mark((A[0] + o[0] - x0) * F, (A[1] + o[1] - y0) * F, (A[2] + o[2] - z0) * F, (B[0] - A[0]) * F, (B[1] - A[1]) * F, (B[2] - A[2]) * F, (C[0] - A[0]) * F, (C[1] - A[1]) * F, (C[2] - A[2]) * F, 1 << f.bone);
  }
  const out = new Uint8Array(n);
  let q = 0, stop = 0;
  for (const f of faces) {
    if (q >= stop) { stop = q + 500; yield; mine(); }
    const [nx, ny, nz] = f.n, o = BIND[BONES[f.bone]], full = FULL[f.bone], any = full | SOME[f.bone], up = Math.abs(ny) < 0.9, m = f.p.length;
    let ux = up ? nz : 0, uy = up ? 0 : -nz, uz = up ? -nx : ny; // quer zur Normalen
    const ul = Math.hypot(ux, uy, uz); ux /= ul; uy /= ul; uz /= ul;
    const vx = ny * uz - nz * uy, vy = nz * ux - nx * uz, vz = nx * uy - ny * ux;
    for (let k = 0; k < N; k++) { const [a, b, c] = RAYS[k]; D[k * 3] = ux * a + vx * b + nx * c; D[k * 3 + 1] = uy * a + vy * b + ny * c; D[k * 3 + 2] = uz * a + vz * b + nz * c; }
    let cx = 0, cy = 0, cz = 0;
    for (const p of f.p) { cx += p[0] / m; cy += p[1] / m; cz += p[2] / m; }
    for (const p of f.p) { // leicht zur Mitte der Fläche gerückt
      const d = probe((o[0] + p[0] + (cx - p[0]) * 0.12 - x0) * F, (o[1] + p[1] + (cy - p[1]) * 0.12 - y0) * F, (o[2] + p[2] + (cz - p[2]) * 0.12 - z0) * F, nx, ny, nz, full, any);
      out[q++] = Math.round(255 * Math.max(0.25, 1 - 1.05 * d));
    }
  }
  spare.push(own);
  return out;
}
