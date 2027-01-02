// Kollision: konvexe Körper gegen die achsenparallele Spielerbox und gegen Strahlen.
// Die Box wird über die Minkowski-Summe auf den Körper gerechnet. Danach reicht ein Strahl
// gegen Ebenen, und es gibt keine inneren Kanten, an denen man hängen bleibt.

import { len3 } from './math.js';

export const SKIN = 0.004;

// Eine Karte hat bis zu 2200 Körper mit je rund 150 Kandidaten für hull, fast alle doppelt. Deshalb hier flache, wiederverwendete Zahlenreihen.
const V = [], C = []; // Ecken des Körpers, an dem gerade gebaut wird, und seine Kandidaten. Immer x, y, z hintereinander
// Hängt eine Richtung hinter die ersten n Zahlen von C, wenn sie noch fehlt. Zurück kommt, wie viele es jetzt sind
function cand(n, x, y, z) {
  const l = len3(x, y, z);
  if (l < 1e-6) return n;
  x /= l; y /= l; z /= l;
  for (let i = 0; i < n; i += 3) if (C[i] * x + C[i + 1] * y + C[i + 2] * z > 1 - 1e-6) return n;
  C[n] = x; C[n + 1] = y; C[n + 2] = z;
  return n + 3;
}
const both = (n, x, y, z) => cand(cand(n, x, y, z), -x, -y, -z);
// Schreibt nach P ab q: Normale und wie weit der Körper (nv Zahlen in V) in diese Richtung reicht
function plane(nv, P, q, x, y, z) {
  let d = -Infinity;
  for (let i = 0; i < nv; i += 3) d = Math.max(d, x * V[i] + y * V[i + 1] + z * V[i + 2]);
  P[q] = x; P[q + 1] = y; P[q + 2] = z; P[q + 3] = d;
}

// verts: [[x,y,z],...]  faces: Eckenlisten, von außen gegen den Uhrzeigersinn
export function makeBrush(verts, faces, props = {}) {
  const n = verts.length, normals = [], min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  let nv = 0, nc = 0, cx = 0, cy = 0, cz = 0;
  for (const v of verts) {
    V[nv] = v[0]; V[nv + 1] = v[1]; V[nv + 2] = v[2]; nv += 3;
    cx += v[0] / n; cy += v[1] / n; cz += v[2] / n;
    for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], v[k]); max[k] = Math.max(max[k], v[k]); }
  }
  faces = faces.map((f) => {
    let x = 0, y = 0, z = 0;
    for (let i = 0; i < f.length; i++) {
      const a = f[i] * 3, b = f[(i + 1) % f.length] * 3;
      x += (V[a + 1] - V[b + 1]) * (V[a + 2] + V[b + 2]);
      y += (V[a + 2] - V[b + 2]) * (V[a] + V[b]);
      z += (V[a] - V[b]) * (V[a + 1] + V[b + 1]);
    }
    const l = len3(x, y, z) || 1, p = f[0] * 3;
    x /= l; y /= l; z /= l;
    if ((V[p] - cx) * x + (V[p + 1] - cy) * y + (V[p + 2] - cz) * z < 0) {
      x = -x; y = -y; z = -z;
      f = f.slice().reverse();
    }
    normals.push([x, y, z]);
    return f;
  });

  // hull: alle Richtungen, in denen Körper und Spielerbox aneinanderstoßen können. Flächen, Achsen, dann jede Kante mal jede Achse
  for (const m of normals) nc = cand(nc, m[0], m[1], m[2]);
  nc = both(nc, 1, 0, 0); nc = both(nc, 0, 1, 0); nc = both(nc, 0, 0, 1);
  for (const f of faces) for (let i = 0; i < f.length; i++) {
    const a = f[i] * 3, b = f[(i + 1) % f.length] * 3, x = V[b] - V[a], y = V[b + 1] - V[a + 1], z = V[b + 2] - V[a + 2];
    nc = both(nc, y * 0 - z * 0, z - x * 0, x * 0 - y); // Kreuzprodukt mit x-, y- und z-Achse. Die Nullen bleiben stehen, damit auch ihr Vorzeichen stimmt
    nc = both(nc, y * 0 - z, z * 0 - x * 0, x - y * 0);
    nc = both(nc, y - z * 0, z * 0 - x, x * 0 - y * 0);
  }
  const planes = new Float64Array(normals.length * 4), hull = new Float64Array(nc / 3 * 4);
  normals.forEach((m, i) => plane(nv, planes, i * 4, m[0], m[1], m[2]));
  for (let i = 0, q = 0; i < nc; i += 3, q += 4) plane(nv, hull, q, C[i], C[i + 1], C[i + 2]);
  return { ...props, verts, faces, normals, min, max, planes, hull };
}

/* ------------------------------------------------------------------ Suche */
// Drei Wege zu den Körpern einer Karte, alle in flachen Zahlenreihen und ohne neue Objekte pro Abfrage:
//   fine    Raster für Spielerboxen und kurze Strahlen: Jede Zelle kennt alle Körper, die eine Abfrage berühren kann,
//           deren kleinste Ecke in der Zelle liegt (so viel Platz ringsum: ROOM).
//   coarse  Raster für freie Sicht: Der Strahl läuft von Zelle zu Zelle und hört beim ersten Hindernis auf.
//   Baum    für lange Strahlen und große Bereiche. Er bestimmt auch die Reihenfolge: Sind zwei Körper genau gleich nah,
//           gewinnt der, den der Baum zuerst besucht. Darum stehen in jeder Liste die Körper in dieser Reihenfolge.
// Streift ein Strahl einen Körper nur haarscharf, entscheidet immer der Baum. So kommt auf jedem Weg exakt dasselbe heraus.
const ROOM = [1.3, 2.9, 1.3], FINE = [2, 3, 2], COARSE = [4, 3, 4], MAXCELLS = 64;

// Hülle mit etwas Luft gegen Rundungsfehler. Ein geschlossener Körper mit ebenen Flächen reicht genau von min bis max. Sonst ragt er darüber hinaus:
// Dann zählen die Schnittpunkte aus je drei Ebenen. Aufgemalte Bilder haben nur eine Fläche und enden nirgends, da gilt wie beim Baum der Knoten N[m], in dem sie liegen.
function fatBox(b, F, q, N, m) {
  const P = b.planes, V = b.verts, L = b.faces, n = P.length;
  let whole = L.length * 4 === n, edges = 0; // Karten lassen auch mal Flächen weg, die man nie sieht
  for (let i = 0; i < n && whole; i += 4) {
    const f = L[i >> 2], x = P[i], y = P[i + 1], z = P[i + 2], d = P[i + 3] - 1e-7, a = V[f[0]], b = V[f[1]], c = V[f[2]];
    for (let k = 0; k < f.length; k++) { const v = V[f[k]]; if (x * v[0] + y * v[1] + z * v[2] < d) whole = false; } // uneben
    for (let k = 0; k < i; k += 4) if (P[k] === x && P[k + 1] === y && P[k + 2] === z) whole = false; // zweimal dieselbe Seite, dafür fehlt eine andere
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], wx = c[0] - a[0], wy = c[1] - a[1], wz = c[2] - a[2];
    if (Math.abs(uy * wz - uz * wy) + Math.abs(uz * wx - ux * wz) + Math.abs(ux * wy - uy * wx) < 1e-6) whole = false; // hauchdünn, die Normale ist Zufall
    edges += f.length;
  }
  if (whole && V.length + L.length - edges / 2 !== 2) whole = false; // Euler: Bei einem geschlossenen Körper treffen sich an jeder Kante zwei Flächen
  const lo = b.min.slice(), hi = b.max.slice(), shut = whole || corners(P, n, lo, hi);
  for (let k = 0; k < 3; k++) { F[q + k] = (shut ? lo[k] : N[m + k]) - 1e-4; F[q + 3 + k] = (shut ? hi[k] : N[m + 3 + k]) + 1e-4; }
}
// Dehnt lo und hi bis zu diesen Schnittpunkten aus. false: Der Körper ist offen, eine Schnittkante läuft endlos weiter
function corners(P, n, lo, hi) {
  let shut = false;
  for (let i = 0; i < n; i += 4) for (let j = i + 4; j < n; j += 4) {
    const ax = P[i], ay = P[i + 1], az = P[i + 2], ad = P[i + 3], bx = P[j], by = P[j + 1], bz = P[j + 2], bd = P[j + 3];
    const wx = ay * bz - az * by, wy = az * bx - ax * bz, wz = ax * by - ay * bx;
    if (wx * wx + wy * wy + wz * wz < 1e-12) continue; // gleiche Richtung, keine Kante
    let up = false, down = false;
    for (let k = 0; k < n; k += 4) { const v = P[k] * wx + P[k + 1] * wy + P[k + 2] * wz; if (v > 1e-9) up = true; else if (v < -1e-9) down = true; }
    if (!up || !down) return false;
    shut = true;
    for (let k = j + 4; k < n; k += 4) {
      const cx = P[k], cy = P[k + 1], cz = P[k + 2], cd = P[k + 3], det = wx * cx + wy * cy + wz * cz;
      if (Math.abs(det) < 1e-9) continue;
      const x = (ad * (by * cz - bz * cy) + bd * (cy * az - cz * ay) + cd * wx) / det;
      const y = (ad * (bz * cx - bx * cz) + bd * (cz * ax - cx * az) + cd * wy) / det;
      const z = (ad * (bx * cy - by * cx) + bd * (cx * ay - cy * ax) + cd * wz) / det;
      let q = 0;
      while (q < n && P[q] * x + P[q + 1] * y + P[q + 2] * z - P[q + 3] <= 1e-6) q += 4;
      if (q < n) continue; // liegt außerhalb
      lo[0] = Math.min(lo[0], x); lo[1] = Math.min(lo[1], y); lo[2] = Math.min(lo[2], z);
      hi[0] = Math.max(hi[0], x); hi[1] = Math.max(hi[1], y); hi[2] = Math.max(hi[2], z);
    }
  }
  return shut;
}

export class World {
  // water: Höhe der Wasserfläche, falls die Karte eine hat (dort flitscht man, siehe skim() in move.js)
  // walk: Laufen hier Spieler herum? Ohne sie lohnt das feine Raster nicht, die Ergebnisse sind dieselben
  constructor(brushes, water, walk = true) {
    this.brushes = brushes;
    this.water = water;
    this.hit = { t: 1, nx: 0, ny: 0, nz: 0, brush: null, solid: false };
    // Eingaben der laufenden Abfrage. Kommazahlen als Parameter würde der Browser jedes Mal als eigenes Objekt anlegen.
    this.q = new Float64Array(11); // Ursprung (3), Richtung (3), Entfernung oder Breite, Höhe oder Treffer, 1 / Richtung (3)
    this.area = new Float64Array(6);
    this.walk = walk;
    this.pace = this.pull = this.leap = 1; // so viel schneller läuft, fällt und springt man hier ab, siehe js/admin.js
    this._build();
  }

  // Wer this.brushes austauscht, ruft danach _build() auf
  _build() {
    const B = this.brushes, N = B.length, order = B.map((_, i) => i), node = [], skip = [], leaf = [], list = [];
    const lo3 = new Float64Array(N * 3), hi3 = new Float64Array(N * 3);
    B.forEach((b, i) => { for (let k = 0; k < 3; k++) { lo3[i * 3 + k] = b.min[k]; hi3[i * 3 + k] = b.max[k]; } });
    // Knoten in Besuchsreihenfolge: Trifft man einen, geht es mit dem nächsten weiter, sonst mit skip. Seine Körper: leaf[i] bis leaf[i + 1] - 1
    const build = (lo, hi) => {
      const at = skip.length, q = at * 6;
      let ax = 0, wide = -Infinity;
      for (let k = 0; k < 3; k++) {
        let a = 1e9, b = -1e9;
        for (let i = lo; i < hi; i++) { const j = order[i] * 3 + k; a = Math.min(a, lo3[j]); b = Math.max(b, hi3[j]); }
        node[q + k] = a; node[q + 3 + k] = b;
        if (b - a > wide) { wide = b - a; ax = k; }
      }
      skip.push(0); leaf.push(list.length);
      if (hi - lo <= 2) for (let i = lo; i < hi; i++) list.push(B[order[i]]);
      else {
        const part = order.slice(lo, hi).sort((p, q) => { p = p * 3 + ax; q = q * 3 + ax; return lo3[p] + hi3[p] - lo3[q] - hi3[q]; });
        for (let i = lo; i < hi; i++) order[i] = part[i - lo];
        const mid = (lo + hi) >> 1;
        build(mid, hi);
        build(lo, mid);
      }
      skip[at] = skip.length;
    };
    if (N) build(0, N);
    leaf.push(list.length);
    this.list = list; this.nodes = skip.length; // 0 = leere Welt
    this.sky = Uint8Array.from(list, (b) => +!!b.sky);
    this.node = new Float64Array(node); this.skip = new Int32Array(skip); this.leaf = new Int32Array(leaf);
    // Hüllen. body ist dasselbe für Spielerboxen: Was nur für Strahlen da ist (air: ein Ziel für den Haken, durch das man hindurchfliegt), liegt hier unendlich weit weg
    this.size = new Float64Array(N * 6); this.body = new Float64Array(N * 6); this.fat = new Float64Array(N * 6);
    list.forEach((b, i) => {
      for (let k = 0; k < 3; k++) { this.size[i * 6 + k] = b.min[k]; this.size[i * 6 + 3 + k] = b.max[k]; }
      if (b.air) this.body.fill(Infinity, i * 6, i * 6 + 6); else for (let k = i * 6; k < i * 6 + 6; k++) this.body[k] = this.size[k];
    });
    for (let i = 0; i < skip.length; i++) if (skip[i] === i + 1) for (let j = leaf[i]; j < leaf[i + 1]; j++) fatBox(list[j], this.fat, j * 6, this.node, i * 6);
    const flat = (key) => {
      const at = new Int32Array(N + 1);
      list.forEach((b, i) => { at[i + 1] = at[i] + b[key].length; });
      const all = new Float64Array(at[N]);
      list.forEach((b, i) => all.set(b[key], at[i]));
      return [all, at];
    };
    [this.planes, this.planeAt] = flat('planes');
    [this.hulls, this.hullAt] = flat('hull');
    this.fine = this.walk ? this._grid(FINE, ROOM) : null;
    this.coarse = this._grid(COARSE, [0, 0, 0]);
    this.wide = new Int32Array(N);
    this.cand = this.wide; this.from = this.to = 0;
  }

  // Raster ab (x, y, z) mit Zellen sx * sy * sz. In Zelle c liegen die Körper cells[start[c]] bis cells[start[c + 1] - 1].
  _grid(size, room) {
    const F = this.fat, N = this.list.length, at = [0, 0, 0], n = [0, 0, 0];
    size = size.slice();
    for (let k = 0; k < 3 && N; k++) {
      let lo = Infinity, hi = -Infinity;
      for (let j = k; j < N * 6; j += 6) { lo = Math.min(lo, F[j] - room[k]); hi = Math.max(hi, F[j + 3]); }
      size[k] = Math.max(size[k], (hi - lo) / (MAXCELLS - 1));
      at[k] = Math.floor((lo - 0.02) / size[k]) * size[k] + 0.02; // Grenze knapp über y = 0, dann liegt der Boden nicht mit in den Zellen auf Augenhöhe
      n[k] = Math.floor((hi - at[k]) / size[k]) + 1;
    }
    // Von welcher bis zu welcher Zelle reicht jeder Körper? Dann zählen, wie viele in jeder Zelle liegen, und beim zweiten Mal eintragen.
    const [nx, ny, nz] = n, R = new Int32Array(N * 6), start = new Int32Array(nx * ny * nz + 1);
    for (let j = 0; j < N * 6; j++) {
      const k = j % 6, a = k % 3;
      R[j] = Math.min(n[a] - 1, Math.max(0, Math.floor((F[j] - (k < 3 ? room[a] : 0) - at[a]) / size[a])));
    }
    const run = (next, cells) => {
      for (let j = 0, q = 0; j < N; j++, q += 6) for (let y = R[q + 1]; y <= R[q + 4]; y++) for (let z = R[q + 2]; z <= R[q + 5]; z++) {
        const row = (y * nz + z) * nx;
        for (let c = row + R[q], end = row + R[q + 3]; c <= end; c++) { const i = next[c]++; if (cells) cells[i] = j; }
      }
    };
    run(start.subarray(1), null);
    for (let c = 1; c < start.length; c++) start[c] += start[c - 1];
    const cells = new Int32Array(start[start.length - 1]);
    run(start.slice(), cells);
    return { x: at[0], y: at[1], z: at[2], sx: size[0], sy: size[1], sz: size[2], nx, ny, nz, start, cells };
  }

  // Sucht Körper, die der Bereich this.area berühren könnte. Danach stehen sie in this.cand von this.from bis this.to.
  _find() {
    const A = this.area, x = A[0], y = A[1], z = A[2], x1 = A[3], y1 = A[4], z1 = A[5];
    const g = this.fine;
    if (g !== null && x1 - x <= ROOM[0] && y1 - y <= ROOM[1] && z1 - z <= ROOM[2]) {
      const i = Math.floor((x - g.x) / g.sx), j = Math.floor((y - g.y) / g.sy), k = Math.floor((z - g.z) / g.sz);
      if (i < 0 || j < 0 || k < 0 || i >= g.nx || j >= g.ny || k >= g.nz) { this.from = this.to = 0; return; }
      const c = (j * g.nz + k) * g.nx + i;
      this.cand = g.cells; this.from = g.start[c]; this.to = g.start[c + 1];
      return;
    }
    const Q = this.node, S = this.skip, E = this.leaf, L = this.wide;
    let n = 0;
    for (let i = 0; i < S.length;) {
      const q = i * 6;
      if (Q[q] > x1 || Q[q + 3] < x || Q[q + 1] > y1 || Q[q + 4] < y || Q[q + 2] > z1 || Q[q + 5] < z) { i = S[i]; continue; }
      if (S[i] === i + 1) for (let j = E[i]; j < E[i + 1]; j++) L[n++] = j;
      i++;
    }
    this.cand = L; this.from = 0; this.to = n;
  }

  // Alle Körper, deren Hülle diese Box berührt
  _each(x0, y0, z0, x1, y1, z1, fn) {
    this.area.set([x0, y0, z0, x1, y1, z1]);
    this._find();
    const Q = this.size, hits = [];
    for (let a = this.from; a < this.to; a++) {
      const j = this.cand[a], q = j * 6;
      if (Q[q] > x1 || Q[q + 3] < x0 || Q[q + 1] > y1 || Q[q + 4] < y0 || Q[q + 2] > z1 || Q[q + 5] < z0) continue;
      hits.push(this.list[j]);
    }
    for (const b of hits) fn(b);
  }

  /* ---------------------------------------------------------------- Abfragen */
  // Spielerbox (Fußpunkt p, halbe Breite r, Höhe h) entlang d schieben. hit.t liegt in 0..1.
  box(px, py, pz, dx, dy, dz, r, h) {
    const I = this.q;
    I[0] = px; I[1] = py; I[2] = pz; I[3] = dx; I[4] = dy; I[5] = dz; I[6] = r; I[7] = h;
    return this._box();
  }
  _box() {
    const H = this.hit, I = this.q, A = this.area, px = I[0], py = I[1], pz = I[2], dx = I[3], dy = I[4], dz = I[5], r = I[6], h = I[7], hy = h / 2, cy = py + hy, e = SKIN * 2;
    const x0 = A[0] = (dx < 0 ? px + dx : px) - r - e, y0 = A[1] = (dy < 0 ? py + dy : py) - e, z0 = A[2] = (dz < 0 ? pz + dz : pz) - r - e;
    const x1 = A[3] = (dx > 0 ? px + dx : px) + r + e, y1 = A[4] = (dy > 0 ? py + dy : py) + h + e, z1 = A[5] = (dz > 0 ? pz + dz : pz) + r + e;
    this._find();
    const L = this.cand, Q = this.body, P = this.hulls, at = this.hullAt;
    let t = 1, hit = -1, plane = 0, solid = false;
    search: for (let a = this.from, end = this.to; a < end; a++) {
      const j = L[a], q = j * 6;
      if (Q[q] > x1 || Q[q + 3] < x0 || Q[q + 1] > y1 || Q[q + 4] < y0 || Q[q + 2] > z1 || Q[q + 5] < z0) continue;
      let enter = -1, leave = 1, n = -1, out = false;
      for (let i = at[j], to = at[j + 1]; i < to; i += 4) {
        const nx = P[i], ny = P[i + 1], nz = P[i + 2];
        const d = P[i + 3] + Math.abs(nx) * r + Math.abs(ny) * hy + Math.abs(nz) * r;
        const d1 = nx * px + ny * cy + nz * pz - d, d2 = d1 + nx * dx + ny * dy + nz * dz;
        if (d1 > 0) {
          out = true;
          if (d2 >= SKIN || d2 >= d1 - 1e-9) continue search; // Rundung: Wer genau an einer schrägen Fläche entlang will, klebt sonst fest
        } else if (d2 <= 0) continue;
        if (d1 > d2) {
          const f = d1 > SKIN ? (d1 - SKIN) / (d1 - d2) : 0;
          if (f > enter) { enter = f; n = i; }
        } else {
          const f = (d1 + SKIN) / (d1 - d2);
          if (f < leave) leave = f;
        }
      }
      if (!out) solid = true; // steckt drin: unstick() kümmert sich darum
      else if (enter < leave && enter > -1 && enter < t) { t = enter; hit = j; plane = n; }
    }
    H.t = t; H.solid = solid;
    this._hit(P, plane, hit);
    return H;
  }
  _hit(P, plane, j) {
    const H = this.hit;
    if (j < 0) { H.brush = null; H.nx = H.ny = H.nz = 0; } else { H.brush = this.list[j]; H.nx = P[plane]; H.ny = P[plane + 1]; H.nz = P[plane + 2]; }
  }

  // Steht die Box an dieser Stelle in einem Körper?
  solid(px, py, pz, r, h) {
    const I = this.q;
    I[0] = px; I[1] = py; I[2] = pz; I[6] = r; I[7] = h;
    return this._solid();
  }
  _solid() {
    const I = this.q, A = this.area, px = I[0], py = I[1], pz = I[2], r = I[6], h = I[7], hy = h / 2, cy = py + hy;
    const x0 = A[0] = px - r, z0 = A[2] = pz - r, x1 = A[3] = px + r, y1 = A[4] = py + h, z1 = A[5] = pz + r;
    A[1] = py;
    this._find();
    const L = this.cand, Q = this.body, P = this.hulls, at = this.hullAt;
    search: for (let a = this.from, end = this.to; a < end; a++) {
      const j = L[a], q = j * 6;
      if (Q[q] > x1 || Q[q + 3] < x0 || Q[q + 1] > y1 || Q[q + 4] < py || Q[q + 2] > z1 || Q[q + 5] < z0) continue;
      for (let i = at[j], to = at[j + 1]; i < to; i += 4) {
        const d = P[i + 3] + Math.abs(P[i]) * r + Math.abs(P[i + 1]) * hy + Math.abs(P[i + 2]) * r;
        if (P[i] * px + P[i + 1] * cy + P[i + 2] * pz - d >= 0) continue search;
      }
      return true;
    }
    return false;
  }

  // Könnte irgendwo im Abstand reach um diesen Punkt ein Körper stehen? Schaut nur auf die Hüllen, sagt also im Zweifel ja.
  near(px, py, pz, reach, h) {
    const A = this.area, e = SKIN * 3;
    A[0] = px - reach - e; A[1] = py - e; A[2] = pz - reach - e; A[3] = px + reach + e; A[4] = py + h + e; A[5] = pz + reach + e;
    return this._near();
  }
  _near() {
    const A = this.area, Q = this.body, x0 = A[0], y0 = A[1], z0 = A[2], x1 = A[3], y1 = A[4], z1 = A[5];
    this._find();
    for (let a = this.from; a < this.to; a++) {
      const q = this.cand[a] * 6;
      if (Q[q] <= x1 && Q[q + 3] >= x0 && Q[q + 1] <= y1 && Q[q + 4] >= y0 && Q[q + 2] <= z1 && Q[q + 5] >= z0) return true;
    }
    return false;
  }

  // Schiebt eine steckende Box auf dem kürzesten Weg heraus. p hat x, y, z.
  unstick(p, r, h) {
    for (let k = 0; k < 6; k++) {
      const hy = h / 2, cy = p.y + hy;
      let best = 0, bx = 0, by = 0, bz = 0;
      this._each(p.x - r, p.y, p.z - r, p.x + r, p.y + h, p.z + r, (b) => {
        if (b.air) return;
        const P = b.hull;
        let m = -Infinity, n = 0;
        for (let i = 0; i < P.length; i += 4) {
          const d = P[i] * p.x + P[i + 1] * cy + P[i + 2] * p.z
            - (P[i + 3] + Math.abs(P[i]) * r + Math.abs(P[i + 1]) * hy + Math.abs(P[i + 2]) * r);
          if (d >= 0) return;
          if (d > m) { m = d; n = i; }
        }
        if (-m > best) { best = -m; bx = P[n]; by = P[n + 1]; bz = P[n + 2]; }
      });
      if (!best) return k > 0;
      p.x += bx * (best + SKIN); p.y += by * (best + SKIN); p.z += bz * (best + SKIN);
    }
    return true;
  }

  // Strahl mit normierter Richtung. hit.t ist die Entfernung in Metern (Infinity = nichts getroffen).
  // Randwände (sky) halten nur Spieler auf. Mit walls = true zählen sie auch für den Strahl.
  ray(ox, oy, oz, dx, dy, dz, max = 1e4, walls = false) {
    const I = this.q;
    I[0] = ox; I[1] = oy; I[2] = oz; I[3] = dx; I[4] = dy; I[5] = dz; I[6] = max;
    if (max > 1 || !this._short(walls)) { I[6] = max; this._long(walls); }
    return this.hit;
  }
  // Schneidet der Strahl die Hülle i aus Q, und zwar vor der Entfernung I[6]?
  _slab(Q, i) {
    const I = this.q, q = i * 6, ix = I[8], iy = I[9], iz = I[10];
    let a = (Q[q] - I[0]) * ix, b = (Q[q + 3] - I[0]) * ix, lo = a < b ? a : b, hi = a < b ? b : a;
    a = (Q[q + 1] - I[1]) * iy; b = (Q[q + 4] - I[1]) * iy;
    if (a < b) { if (a > lo) lo = a; if (b < hi) hi = b; } else { if (b > lo) lo = b; if (a < hi) hi = a; }
    a = (Q[q + 2] - I[2]) * iz; b = (Q[q + 5] - I[2]) * iz;
    if (a < b) { if (a > lo) lo = a; if (b < hi) hi = b; } else { if (b > lo) lo = b; if (a < hi) hi = a; }
    return hi >= 0 && lo <= hi && lo <= I[6];
  }
  // Trifft der Strahl Körper j vor der Entfernung I[6]? Gibt die getroffene Ebene zurück oder -1, die Entfernung steht dann in I[7].
  _plane(j) {
    const I = this.q, P = this.planes, ox = I[0], oy = I[1], oz = I[2], dx = I[3], dy = I[4], dz = I[5];
    let enter = -1, leave = 1e9, n = -1;
    for (let p = this.planeAt[j], to = this.planeAt[j + 1]; p < to; p += 4) {
      const d1 = P[p] * ox + P[p + 1] * oy + P[p + 2] * oz - P[p + 3];
      const v = P[p] * dx + P[p + 1] * dy + P[p + 2] * dz;
      if (d1 > 0) {
        if (v >= 0) return -1;
        const f = -d1 / v;
        if (f > enter) { enter = f; n = p; }
      } else if (v > 0) { const f = -d1 / v; if (f < leave) leave = f; }
    }
    if (enter > leave || enter >= I[6]) return -1;
    I[7] = enter;
    return n;
  }
  _invert() { const I = this.q; I[8] = 1 / (I[3] || 1e-12); I[9] = 1 / (I[4] || 1e-12); I[10] = 1 / (I[5] || 1e-12); }

  // Durch den Baum
  _long(walls) {
    const I = this.q, S = this.skip, E = this.leaf, Q = this.node, sky = this.sky;
    let hit = -1, plane = 0;
    this._invert();
    for (let i = 0; i < S.length;) {
      if (!this._slab(Q, i)) { i = S[i]; continue; }
      if (S[i] === i + 1) for (let j = E[i]; j < E[i + 1]; j++) {
        if (sky[j] && !walls) continue;
        const n = this._plane(j);
        if (n >= 0) { I[6] = I[7]; hit = j; plane = n; }
      }
      i++;
    }
    this.hit.t = hit < 0 ? Infinity : I[6]; this.hit.solid = false;
    this._hit(this.planes, plane, hit);
    return hit >= 0;
  }
  // Kurzer Strahl: Die Körper der Zelle reichen. Gibt false zurück, wenn es zu knapp ist und der Baum entscheiden muss.
  _short(walls) {
    const I = this.q, A = this.area, sky = this.sky;
    for (let k = 0; k < 3; k++) { const a = I[k], b = a + I[k + 3] * I[6]; A[k] = a < b ? a : b; A[k + 3] = a < b ? b : a; }
    this._find(); this._invert();
    let hit = -1, plane = 0;
    for (let a = this.from; a < this.to; a++) {
      const j = this.cand[a], n = sky[j] && !walls ? -1 : this._plane(j);
      if (n < 0) continue;
      if (!this._slab(this.size, j)) return false;
      I[6] = I[7]; hit = j; plane = n;
    }
    this.hit.t = hit < 0 ? Infinity : I[6]; this.hit.solid = false;
    this._hit(this.planes, plane, hit);
    return true;
  }

  // Freie Sicht zwischen zwei Punkten? Wenn nicht, steht in hit.brush, was im Weg ist (nicht unbedingt das Nächste).
  sees(ax, ay, az, bx, by, bz, walls = false) {
    const I = this.q;
    I[0] = ax; I[1] = ay; I[2] = az; I[3] = bx - ax; I[4] = by - ay; I[5] = bz - az;
    return this._sees(walls);
  }
  _sees(walls) {
    const I = this.q, l = len3(I[3], I[4], I[5]);
    if (l < 1e-6) return true;
    const dx = I[3] /= l, dy = I[4] /= l, dz = I[5] /= l, max = I[6] = l - 0.02, x = I[0], y = I[1], z = I[2];
    this._invert();
    const g = this.coarse, { nx, ny, nz, start, cells } = g, F = this.fat, sky = this.sky;
    let i = Math.floor((x - g.x) / g.sx), j = Math.floor((y - g.y) / g.sy), k = Math.floor((z - g.z) / g.sz);
    if (i < 0 || j < 0 || k < 0 || i >= nx || j >= ny || k >= nz) return !this._long(walls); // draußen über dem Wasser
    // tx, ty, tz: Entfernung bis zur nächsten Zellwand je Achse, rx, ry, rz: so viele Zellen kommen noch
    const ix = I[8], iy = I[9], iz = I[10], ux = g.sx * Math.abs(ix), uy = g.sy * Math.abs(iy), uz = g.sz * Math.abs(iz);
    let tx = (g.x + (ix > 0 ? i + 1 : i) * g.sx - x) * ix, ty = (g.y + (iy > 0 ? j + 1 : j) * g.sy - y) * iy, tz = (g.z + (iz > 0 ? k + 1 : k) * g.sz - z) * iz;
    let c = (j * nz + k) * nx + i, last = -1, rx = ix > 0 ? nx - 1 - i : i, ry = iy > 0 ? ny - 1 - j : j, rz = iz > 0 ? nz - 1 - k : k;
    const cx = ix > 0 ? 1 : -1, cy = iy > 0 ? nx * nz : -nx * nz, cz = iz > 0 ? nx : -nx;
    for (;;) {
      for (let a = start[c], end = start[c + 1]; a < end; a++) {
        const b = cells[a];
        if (b === last || (sky[b] && !walls)) continue; // eben schon geprüft
        last = b;
        if (!this._slab(F, b) || this._plane(b) < 0) continue;
        if (!this._slab(this.size, b)) return !this._long(walls);
        this.hit.brush = this.list[b];
        return false;
      }
      if (tx < ty && tx < tz) { if (tx > max || !rx--) return true; c += cx; tx += ux; }
      else if (ty < tz) { if (ty > max || !ry--) return true; c += cy; ty += uy; }
      else { if (tz > max || !rz--) return true; c += cz; tz += uz; }
    }
  }
}
