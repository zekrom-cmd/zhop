// Macht aus den Kartenkörpern ein fein unterteiltes Netz. tools/bake.mjs rechnet dafür das Licht vor,
// deshalb muss die Reihenfolge der Ecken hier immer gleich bleiben.
import { World } from './world.js';
import { MAT } from './mapkit.js';

const EPS = 1e-6;

export function pointIn(world, x, y, z, skip) {
  let hit = false;
  world._each(x, y, z, x, y, z, (b) => {
    if (hit || b === skip) return;
    const P = b.planes;
    for (let i = 0; i < P.length; i += 4) if (P[i] * x + P[i + 1] * y + P[i + 2] * z - P[i + 3] > -0.0015) return;
    hit = true;
  });
  return hit;
}

// Vieleck A (n Zahlen: u, v, u, v, ...) an einer Geraden abschneiden: out behält alles mit s * p[k] >= s * c. Gibt die neue Länge zurück.
function cut(A, n, k, c, s, out) {
  let m = 0;
  for (let i = 0; i < n; i += 2) {
    const j = i + 2 < n ? i + 2 : 0, da = s * (A[i + k] - c), db = s * (A[j + k] - c);
    if (da >= -1e-7) { out[m++] = A[i]; out[m++] = A[i + 1]; }
    if ((da > 1e-7 && db < -1e-7) || (da < -1e-7 && db > 1e-7)) {
      const t = da / (da - db);
      out[m++] = A[i] + (A[j] - A[i]) * t; out[m++] = A[i + 1] + (A[j + 1] - A[i + 1]) * t;
    }
  }
  return m;
}

// Dasselbe für eine beliebige Gerade und Listen von [u, v]: behält alles mit a * u + b * v <= c
function clip(poly, a, b, c) {
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i + 1) % poly.length], dp = a * p[0] + b * p[1] - c, dq = a * q[0] + b * q[1] - c;
    if (dp <= 0) out.push(p);
    if ((dp < 0 && dq > 0) || (dp > 0 && dq < 0)) { const t = dp / (dp - dq); out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); }
  }
  return out;
}
const area = (p) => Math.abs(p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0)) / 2;

export function frame(n, dirDeg = 0) {
  let U, V;
  if (Math.abs(n[1]) > 0.95) {
    const a = dirDeg * Math.PI / 180;
    U = [Math.cos(a), 0, -Math.sin(a)];
    const k = U[0] * n[0] + U[2] * n[2], l = Math.hypot(U[0] - n[0] * k, n[1] * k, U[2] - n[2] * k);
    U = [(U[0] - n[0] * k) / l, -n[1] * k / l, (U[2] - n[2] * k) / l]; // senkrecht zu n, sonst verrutschen flache Schrägen
    V = [n[1] * U[2] - n[2] * U[1], n[2] * U[0] - n[0] * U[2], n[0] * U[1] - n[1] * U[0]];
  } else {
    V = [-n[0] * n[1], 1 - n[1] * n[1], -n[2] * n[1]];
    const l = Math.hypot(...V);
    V = V.map((x) => x / l);
    U = [V[1] * n[2] - V[2] * n[1], V[2] * n[0] - V[0] * n[2], V[0] * n[1] - V[1] * n[0]];
  }
  return [U, V];
}

// Läuft beim Laden einmal über rund 2000 Flächen und 44000 Kästchen. Deshalb flache Zahlenfelder und kleine Funktionen:
// Die übersetzt der Browser schon nach wenigen Aufrufen, eine einzige große erst, wenn sie fast fertig ist.
const F = new Float64Array(16); // Fläche: U (0-2), V (3-5), n (6-8), n * d0 (9-11), n * 1,2 cm (12-14)

class Mesher {
  constructor(hide, most, low) {
    this.low = low; this.hide = hide; this.box = new Float64Array(hide.flatMap((b) => [...b.min, ...b.max])); this.planes = hide.map((b) => b.planes);
    this.near = new Int32Array(hide.length); this.nears = 0;
    this.C = new Float64Array(most); this.Q = new Float64Array(most * 2); this.ids = new Int32Array(most);
    this.S = new Float64Array(7); // u0, v0, du, dv, Material, Farbe, d0
    this.self = this.search = null;
    this.face = 0; this.count = 0; this.tris = 0; this.room = 0;
    this.grow(1 << 16);
    this.table(4096);
  }
  grow(n) {
    const more = (a, Type, k) => { const b = new Type(n * k); if (a) b.set(a); return b; };
    this.room = n;
    this.pos = more(this.pos, Float32Array, 3); this.nor = more(this.nor, Float32Array, 3); this.uv = more(this.uv, Float32Array, 2); this.dim = more(this.dim, Float32Array, 2);
    this.mat = more(this.mat, Float32Array, 1); this.col = more(this.col, Uint8Array, 3); this.of = more(this.of, Uint32Array, 1);
    this.idx = more(this.idx, Uint32Array, 8);
  }
  // Ecken, die sich mehrere Kästchen einer Fläche teilen, gibt es nur einmal: Streutabelle Stelle (auf 2,5 mm) -> Nummer, je Fläche neu
  table(n) { this.mask = n - 1; this.T = new Int32Array(n * 4); }

  get world() { return this.search ??= new World(this.hide); }

  // Welche Körper könnten Teile dieser Fläche (Vieleck P mit n Zahlen) verdecken? Meist keiner. Gibt true zurück, wenn sie ganz in einem steckt.
  around(P, n, self) {
    const { Q, box, near, planes, hide } = this;
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity, m = 0;
    for (let i = 0, q = 0; i < n; i += 2, q += 3) {
      const u = P[i], v = P[i + 1], x = Q[q] = F[0] * u + F[3] * v + F[9] + F[12], y = Q[q + 1] = F[1] * u + F[4] * v + F[10] + F[13], z = Q[q + 2] = F[2] * u + F[5] * v + F[11] + F[14];
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z;
    }
    x0 -= EPS; y0 -= EPS; z0 -= EPS; x1 += EPS; y1 += EPS; z1 += EPS;
    this.nears = 0; this.self = self;
    // Berührt der Körper (box ab k) auch jede Zelle der Fläche selbst, nicht nur 1,2 cm davor? (peeks fragt danach)
    const touches = (k, a, lo, hi) => (F[a] === 0 && F[3 + a] === 0 ? box[k + a] <= F[9 + a] && box[k + 3 + a] >= F[9 + a] : box[k + a] < lo - 0.012 && box[k + 3 + a] > hi + 0.012);
    for (let h = 0, k = 0; k < box.length; h++, k += 6) {
      if (box[k] > x1 || box[k + 3] < x0 || box[k + 1] > y1 || box[k + 4] < y0 || box[k + 2] > z1 || box[k + 5] < z0 || hide[h] === self) continue;
      const s = this.side(planes[h], n / 2 * 3);
      if (s === 2 && box[k] < x0 && box[k + 3] > x1 && box[k + 1] < y0 && box[k + 4] > y1 && box[k + 2] < z0 && box[k + 5] > z1 && touches(k, 0, x0, x1) && touches(k, 1, y0, y1) && touches(k, 2, z0, z1)) return true;
      if (s) near[m++] = h;
    }
    this.nears = m;
    return false;
  }
  // Liegt die Fläche ganz vor einer Ebene des Körpers (0), hinter allen (2) oder teils teils (1)?
  side(E, n) {
    const Q = this.Q;
    let whole = 2;
    for (let e = 0; e < E.length; e += 4) {
      let lo = Infinity, hi = -Infinity;
      for (let q = 0; q < n; q += 3) { const d = E[e] * Q[q] + E[e + 1] * Q[q + 1] + E[e + 2] * Q[q + 2] - E[e + 3]; if (d < lo) lo = d; if (d > hi) hi = d; }
      if (lo > -0.0015 + EPS) return 0;
      if (hi > -0.0015 - EPS) whole = 1;
    }
    return whole;
  }
  inside(u, v) {
    const { box, near, planes, nears } = this, x = F[0] * u + F[3] * v + F[9] + F[12], y = F[1] * u + F[4] * v + F[10] + F[13], z = F[2] * u + F[5] * v + F[11] + F[14];
    next: for (let i = 0; i < nears; i++) {
      const k = near[i] * 6;
      if (box[k] > x || box[k + 3] < x || box[k + 1] > y || box[k + 4] < y || box[k + 2] > z || box[k + 5] < z) continue;
      const E = planes[near[i]];
      for (let e = 0; e < E.length; e += 4) if (E[e] * x + E[e + 1] * y + E[e + 2] * z - E[e + 3] > -0.0015) continue next;
      return true;
    }
    return false;
  }
  // Alle Stichproben der Zelle stecken in anderen Körpern. Bleibt trotzdem etwas übrig, wenn man die von ihr abzieht? Stellen unter 4 cm² zählen nicht
  peeks(n) {
    const { C, Q, box, near, planes, self, S } = this, m = n / 2 * 3;
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
    for (let i = 0, q = 0; i < n; i += 2, q += 3) {
      const u = C[i], v = C[i + 1], x = F[0] * u + F[3] * v + F[9], y = F[1] * u + F[4] * v + F[10], z = F[2] * u + F[5] * v + F[11];
      Q[q] = x + F[12]; Q[q + 1] = y + F[13]; Q[q + 2] = z + F[14];
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z;
    }
    // Fast immer deckt ein einziger alles ab, dann muss niemand schneiden
    for (let i = 0; i < this.nears; i++) {
      const k = near[i] * 6;
      if (box[k] <= x1 && box[k + 3] >= x0 && box[k + 1] <= y1 && box[k + 4] >= y0 && box[k + 2] <= z1 && box[k + 5] >= z0 && this.covers(planes[near[i]], m)) return false;
    }
    let rest = [Array.from({ length: n / 2 }, (_, i) => [C[i * 2], C[i * 2 + 1]])];
    this.world._each(x0, y0, z0, x1, y1, z1, (o) => {
      if (o === self || !rest.length) return;
      const P = o.planes, next = [];
      for (let poly of rest) {
        for (let i = 0; i < P.length && poly.length > 2; i += 4) {
          const a = P[i] * F[0] + P[i + 1] * F[1] + P[i + 2] * F[2], c = P[i] * F[3] + P[i + 1] * F[4] + P[i + 2] * F[5];
          const e = P[i + 3] + 0.002 - (P[i] * F[6] + P[i + 1] * F[7] + P[i + 2] * F[8]) * (S[6] + 0.012), out = clip(poly, -a, -c, -e);
          if (out.length > 2 && area(out) > 4e-4) next.push(out);
          poly = clip(poly, a, c, e);
        }
      }
      rest = next;
    });
    return rest.length > 0;
  }
  covers(E, m) {
    const Q = this.Q;
    for (let e = 0; e < E.length; e += 4) for (let q = 0; q < m; q += 3) if (E[e] * Q[q] + E[e + 1] * Q[q + 1] + E[e + 2] * Q[q + 2] - E[e + 3] > 0.002 - EPS) return false;
    return true;
  }
  vertex(u, v) {
    const S = this.S, T = this.T, face = this.face, a = Math.round((u - S[0]) * 400), b = Math.round((v - S[1]) * 400);
    let h = (Math.imul(a, 73856093) ^ Math.imul(b, 19349663)) & this.mask;
    for (; T[h * 4] === face; h = (h + 1) & this.mask) if (T[h * 4 + 1] === a && T[h * 4 + 2] === b) return T[h * 4 + 3];
    if (this.count === this.room) this.grow(this.room * 2);
    const i = this.count++, o = i * 3, w = i * 2, { pos, nor, uv, dim, col } = this;
    T[h * 4] = face; T[h * 4 + 1] = a; T[h * 4 + 2] = b; T[h * 4 + 3] = i;
    pos[o] = F[0] * u + F[3] * v + F[9]; pos[o + 1] = F[1] * u + F[4] * v + F[10]; pos[o + 2] = F[2] * u + F[5] * v + F[11];
    nor[o] = F[6]; nor[o + 1] = F[7]; nor[o + 2] = F[8];
    uv[w] = u - S[0]; uv[w + 1] = v - S[1]; dim[w] = S[2]; dim[w + 1] = S[3]; this.mat[i] = S[4]; this.of[i] = face - 1;
    col[o] = (S[5] >> 16) & 255; col[o + 1] = (S[5] >> 8) & 255; col[o + 2] = S[5] & 255;
    return i;
  }
  // Ein Kästchen: C mit n Zahlen
  cell(n) {
    const { C, ids } = this, k = n / 2;
    let cu = 0, cv = 0;
    for (let q = 0; q < n; q += 2) { cu += C[q] / k; cv += C[q + 1] / k; }
    if (F[1] * cu + F[4] * cv + F[10] < this.low) return;
    // Zellen, die komplett in anderen Körpern liegen, sieht nie jemand.
    if (this.nears && this.inside(cu, cv)) {
      let q = 0;
      while (q < n && this.inside(cu + (C[q] - cu) * 0.94, cv + (C[q + 1] - cv) * 0.94)) q += 2;
      if (q >= n && !this.peeks(n)) return;
    }
    for (let q = 0; q < k; q++) ids[q] = this.vertex(C[q * 2], C[q * 2 + 1]);
    if (this.tris + k * 3 > this.idx.length) this.grow(this.room * 2);
    const idx = this.idx;
    for (let q = 1; q + 1 < k; q++) {
      if (ids[0] === ids[q] || ids[q] === ids[q + 1] || ids[0] === ids[q + 1]) continue;
      idx[this.tris++] = ids[0]; idx[this.tris++] = ids[q]; idx[this.tris++] = ids[q + 1];
    }
  }
}

export function buildMesh(map) {
  const all = [...map.solids, ...map.decor].filter((b) => !b.clip); // clip = unsichtbare Begrenzung
  const hide = all.filter((b) => !b.thin), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const most = 2 * Math.max(0, ...all.flatMap((b) => b.faces.map((f) => f.length))) + 16; // jeder Schnitt bringt höchstens eine Ecke dazu
  const M = new Mesher(hide, most, Math.min(-3.2, map.low ?? 0)), P = new Float64Array(most), A = new Float64Array(most), B = new Float64Array(most), R = new Float64Array(most), { S, C } = M;
  for (const b of all) for (let fi = 0; fi < b.faces.length; fi++) {
    const f = b.faces[fi], n = b.normals[fi], len = f.length * 2;
    if (n[1] < -0.9 && b.min[1] < (map.low ?? -1)) continue; // map.low: so tief ist die Karte von unten sichtbar
    const [U, V] = frame(n, b.dir);
    let u0 = Infinity, v0 = Infinity, u1 = -Infinity, v1 = -Infinity;
    for (let i = 0; i < f.length; i++) {
      const u = P[i * 2] = dot(b.verts[f[i]], U), v = P[i * 2 + 1] = dot(b.verts[f[i]], V);
      u0 = Math.min(u0, u); v0 = Math.min(v0, v); u1 = Math.max(u1, u); v1 = Math.max(v1, v);
    }
    const du = u1 - u0, dv = v1 - v0;
    if (du < 1e-4 || dv < 1e-4) continue;
    const d0 = dot(b.verts[f[0]], n);
    for (let k = 0; k < 3; k++) { F[k] = U[k]; F[3 + k] = V[k]; F[6 + k] = n[k]; F[9 + k] = n[k] * d0; F[12 + k] = n[k] * 0.012; }
    S[0] = u0; S[1] = v0; S[2] = du; S[3] = dv; S[4] = MAT[(b.mats && b.mats[fi]) || b.mat]; S[5] = b.col; S[6] = d0;
    const nu = Math.max(1, Math.round(du / b.cell)), nv = Math.max(1, Math.round(dv / b.cell));
    M.face++;
    if (M.around(P, len, b)) continue; // steckt komplett in einem anderen Körper
    while (M.mask < 4 * (nu + 1) * (nv + 1) + 2 * len * (nu + nv + 3)) M.table(M.mask * 2 + 2);
    for (let i = 0; i < nu; i++) {
      const s = cut(A, cut(P, len, 0, u0 + du * i / nu, 1, A), 0, u0 + du * (i + 1) / nu, -1, R);
      if (s < 6) continue;
      for (let j = 0; j < nv; j++) {
        const c = cut(B, cut(R, s, 1, v0 + dv * j / nv, 1, B), 1, v0 + dv * (j + 1) / nv, -1, C);
        if (c >= 6) M.cell(c);
      }
    }
  }
  const { count, tris } = M;
  return {
    count, get hide() { return M.world; }, // Körper zum Strahlenschießen, braucht nur tools/bake.mjs
    pos: M.pos.slice(0, count * 3), nor: M.nor.slice(0, count * 3), uv: M.uv.slice(0, count * 2), dim: M.dim.slice(0, count * 2),
    mat: M.mat.slice(0, count), col: M.col.slice(0, count * 3), idx: M.idx.slice(0, tris), face: M.of.slice(0, count),
  };
}
