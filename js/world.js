// Kollision: konvexe Körper gegen die achsenparallele Spielerbox und gegen Strahlen.
// Die Box wird über die Minkowski-Summe auf den Körper gerechnet. Danach reicht ein Strahl
// gegen Ebenen, und es gibt keine inneren Kanten, an denen man hängen bleibt.

export const SKIN = 0.004;

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

// verts: [[x,y,z],...]  faces: Eckenlisten, von außen gegen den Uhrzeigersinn
export function makeBrush(verts, faces, props = {}) {
  const c = [0, 0, 0];
  for (const v of verts) for (let k = 0; k < 3; k++) c[k] += v[k] / verts.length;
  const normals = [];
  faces = faces.map((f) => {
    let n = [0, 0, 0];
    for (let i = 0; i < f.length; i++) {
      const a = verts[f[i]], b = verts[f[(i + 1) % f.length]];
      n[0] += (a[1] - b[1]) * (a[2] + b[2]);
      n[1] += (a[2] - b[2]) * (a[0] + b[0]);
      n[2] += (a[0] - b[0]) * (a[1] + b[1]);
    }
    const l = Math.hypot(n[0], n[1], n[2]) || 1;
    n = n.map((x) => x / l);
    const p = verts[f[0]];
    if ((p[0] - c[0]) * n[0] + (p[1] - c[1]) * n[1] + (p[2] - c[2]) * n[2] < 0) {
      n = n.map((x) => -x);
      f = f.slice().reverse();
    }
    normals.push(n);
    return f;
  });

  const cand = [];
  const add = (n) => {
    const l = Math.hypot(n[0], n[1], n[2]);
    if (l < 1e-6) return;
    n = [n[0] / l, n[1] / l, n[2] / l];
    if (!cand.some((m) => m[0] * n[0] + m[1] * n[1] + m[2] * n[2] > 1 - 1e-6)) cand.push(n);
  };
  normals.forEach(add);
  for (const a of [[1, 0, 0], [0, 1, 0], [0, 0, 1]]) { add(a); add(a.map((x) => -x)); }
  for (const f of faces) {
    for (let i = 0; i < f.length; i++) {
      const a = verts[f[i]], b = verts[f[(i + 1) % f.length]];
      const e = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      for (const ax of [[1, 0, 0], [0, 1, 0], [0, 0, 1]]) {
        const x = cross(e, ax);
        add(x); add(x.map((q) => -q));
      }
    }
  }
  const support = (n) => {
    let d = -Infinity;
    for (const v of verts) d = Math.max(d, n[0] * v[0] + n[1] * v[1] + n[2] * v[2]);
    return d;
  };
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const v of verts) for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], v[k]); max[k] = Math.max(max[k], v[k]); }
  return {
    ...props, verts, faces, normals, min, max,
    planes: new Float64Array(normals.flatMap((n) => [n[0], n[1], n[2], support(n)])),
    hull: new Float64Array(cand.flatMap((n) => [n[0], n[1], n[2], support(n)])),
  };
}

export class World {
  // water: Höhe der Wasserfläche, falls die Karte eine hat (dort flitscht man, siehe skim() in move.js)
  constructor(brushes, water) {
    this.brushes = brushes;
    this.water = water;
    this.hit = { t: 1, nx: 0, ny: 0, nz: 0, brush: null, solid: false };
    this.stack = new Int32Array(128);
    this._build();
  }

  _build() {
    const B = this.brushes, order = B.map((_, i) => i), nodes = [];
    const build = (lo, hi) => {
      const id = nodes.length, n = { min: [1e9, 1e9, 1e9], max: [-1e9, -1e9, -1e9], a: 0, b: 0 };
      nodes.push(n);
      for (let i = lo; i < hi; i++) for (let k = 0; k < 3; k++) {
        n.min[k] = Math.min(n.min[k], B[order[i]].min[k]);
        n.max[k] = Math.max(n.max[k], B[order[i]].max[k]);
      }
      if (hi - lo <= 2) { n.a = lo; n.b = -(hi - lo); return id; }
      let ax = 0;
      for (let k = 1; k < 3; k++) if (n.max[k] - n.min[k] > n.max[ax] - n.min[ax]) ax = k;
      const part = order.slice(lo, hi).sort((p, q) => B[p].min[ax] + B[p].max[ax] - B[q].min[ax] - B[q].max[ax]);
      for (let i = lo; i < hi; i++) order[i] = part[i - lo];
      const mid = (lo + hi) >> 1;
      n.a = build(lo, mid);
      n.b = build(mid, hi);
      return id;
    };
    if (B.length) build(0, B.length);
    this.order = order;
    this.nodes = nodes.length;
    this.box6 = new Float64Array(nodes.length * 6);
    this.kids = new Int32Array(nodes.length * 2);
    nodes.forEach((n, i) => {
      this.box6.set([...n.min, ...n.max], i * 6);
      this.kids[i * 2] = n.a;
      this.kids[i * 2 + 1] = n.b;
    });
  }

  // Alle Körper, deren Hülle diese Box berührt
  _each(x0, y0, z0, x1, y1, z1, fn) {
    if (!this.nodes) return;
    const S = this.stack, Q = this.box6, K = this.kids, O = this.order, B = this.brushes;
    let sp = 0;
    S[sp++] = 0;
    while (sp) {
      const i = S[--sp], q = i * 6;
      if (Q[q] > x1 || Q[q + 3] < x0 || Q[q + 1] > y1 || Q[q + 4] < y0 || Q[q + 2] > z1 || Q[q + 5] < z0) continue;
      const a = K[i * 2], b = K[i * 2 + 1];
      if (b < 0) {
        for (let j = a; j < a - b; j++) {
          const r = B[O[j]], m = r.min, M = r.max;
          if (m[0] > x1 || M[0] < x0 || m[1] > y1 || M[1] < y0 || m[2] > z1 || M[2] < z0) continue;
          fn(r);
        }
      } else { S[sp++] = a; S[sp++] = b; }
    }
  }

  // Spielerbox (Fußpunkt p, halbe Breite r, Höhe h) entlang d schieben. hit.t liegt in 0..1.
  box(px, py, pz, dx, dy, dz, r, h) {
    const H = this.hit, hy = h / 2, cy = py + hy;
    H.t = 1; H.brush = null; H.solid = false; H.nx = H.ny = H.nz = 0;
    const e = SKIN * 2;
    this._each(
      Math.min(px, px + dx) - r - e, Math.min(py, py + dy) - e, Math.min(pz, pz + dz) - r - e,
      Math.max(px, px + dx) + r + e, Math.max(py, py + dy) + h + e, Math.max(pz, pz + dz) + r + e,
      (b) => {
        const P = b.hull;
        let enter = -1, leave = 1, n = -1, out = false;
        for (let i = 0; i < P.length; i += 4) {
          const nx = P[i], ny = P[i + 1], nz = P[i + 2];
          const d = P[i + 3] + Math.abs(nx) * r + Math.abs(ny) * hy + Math.abs(nz) * r;
          const d1 = nx * px + ny * cy + nz * pz - d, d2 = d1 + nx * dx + ny * dy + nz * dz;
          if (d1 > 0) {
            out = true;
            if (d2 >= SKIN || d2 >= d1) return;
          } else if (d2 <= 0) continue;
          if (d1 > d2) {
            const f = Math.max(0, (d1 - SKIN) / (d1 - d2));
            if (f > enter) { enter = f; n = i; }
          } else {
            const f = Math.min(1, (d1 + SKIN) / (d1 - d2));
            if (f < leave) leave = f;
          }
        }
        if (!out) { H.solid = true; return; } // steckt drin: unstick() kümmert sich darum
        if (enter < leave && enter > -1 && enter < H.t) {
          H.t = enter; H.nx = P[n]; H.ny = P[n + 1]; H.nz = P[n + 2]; H.brush = b;
        }
      });
    return H;
  }

  // Steht die Box an dieser Stelle in einem Körper?
  solid(px, py, pz, r, h) {
    const hy = h / 2, cy = py + hy;
    let inside = false;
    this._each(px - r, py, pz - r, px + r, py + h, pz + r, (b) => {
      if (inside) return;
      const P = b.hull;
      for (let i = 0; i < P.length; i += 4) {
        const d = P[i + 3] + Math.abs(P[i]) * r + Math.abs(P[i + 1]) * hy + Math.abs(P[i + 2]) * r;
        if (P[i] * px + P[i + 1] * cy + P[i + 2] * pz - d >= 0) return;
      }
      inside = true;
    });
    return inside;
  }

  // Schiebt eine steckende Box auf dem kürzesten Weg heraus. p hat x, y, z.
  unstick(p, r, h) {
    for (let k = 0; k < 6; k++) {
      const hy = h / 2, cy = p.y + hy;
      let best = 0, bx = 0, by = 0, bz = 0;
      this._each(p.x - r, p.y, p.z - r, p.x + r, p.y + h, p.z + r, (b) => {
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
  ray(ox, oy, oz, dx, dy, dz, max = 1e4) {
    const H = this.hit, S = this.stack, Q = this.box6, K = this.kids, O = this.order, B = this.brushes;
    H.t = max; H.brush = null; H.solid = false; H.nx = H.ny = H.nz = 0;
    if (!this.nodes) { H.t = Infinity; return H; }
    const ix = 1 / (dx || 1e-12), iy = 1 / (dy || 1e-12), iz = 1 / (dz || 1e-12);
    let sp = 0;
    S[sp++] = 0;
    while (sp) {
      const i = S[--sp], q = i * 6;
      let t0 = (Q[q] - ox) * ix, t1 = (Q[q + 3] - ox) * ix;
      let lo = Math.min(t0, t1), hi = Math.max(t0, t1);
      t0 = (Q[q + 1] - oy) * iy; t1 = (Q[q + 4] - oy) * iy;
      lo = Math.max(lo, Math.min(t0, t1)); hi = Math.min(hi, Math.max(t0, t1));
      t0 = (Q[q + 2] - oz) * iz; t1 = (Q[q + 5] - oz) * iz;
      lo = Math.max(lo, Math.min(t0, t1)); hi = Math.min(hi, Math.max(t0, t1));
      if (hi < 0 || lo > hi || lo > H.t) continue;
      const a = K[i * 2], b = K[i * 2 + 1];
      if (b >= 0) { S[sp++] = a; S[sp++] = b; continue; }
      for (let j = a; j < a - b; j++) {
        const br = B[O[j]], P = br.planes;
        let enter = -1, leave = 1e9, n = -1, miss = false;
        for (let p = 0; p < P.length; p += 4) {
          const d1 = P[p] * ox + P[p + 1] * oy + P[p + 2] * oz - P[p + 3];
          const v = P[p] * dx + P[p + 1] * dy + P[p + 2] * dz;
          if (d1 > 0 && v >= 0) { miss = true; break; }
          if (v < 0) { const f = -d1 / v; if (d1 > 0 && f > enter) { enter = f; n = p; } }
          else if (v > 0) { const f = -d1 / v; if (f < leave) leave = f; }
        }
        if (miss || n < 0 || enter > leave || enter >= H.t) continue;
        H.t = enter; H.nx = P[n]; H.ny = P[n + 1]; H.nz = P[n + 2]; H.brush = br;
      }
    }
    if (!H.brush) H.t = Infinity;
    return H;
  }

  // Freie Sicht zwischen zwei Punkten?
  sees(ax, ay, az, bx, by, bz) {
    const dx = bx - ax, dy = by - ay, dz = bz - az, l = Math.hypot(dx, dy, dz);
    if (l < 1e-6) return true;
    return this.ray(ax, ay, az, dx / l, dy / l, dz / l, l - 0.02).brush === null;
  }
}
