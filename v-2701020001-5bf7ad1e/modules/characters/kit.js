// Baukasten für Figuren: starre, geschlossene Teile mit gefasten Kanten, wie lackiertes Spielzeug.
// Reine Zahlen, ohne three und ohne DOM. Jedes Teil hängt an genau einem Knochen (siehe rig.js) und wird
// in dessen Koordinaten gebaut: Ursprung = Gelenk, y oben, vorn ist -z, rechts ist +x, 1 = 1 Meter.
//
//   const k = createKit(palette);
//   k.on('head');                                       // ab jetzt am Kopf bauen (y 0 = Hals, 0.24 = Mitte)
//   k.box(0.3, 0.3, 0.3, { at: [0, 0.24, 0], b: 0.04, col: 'skin' });
//   k.both((s, S) => { k.on('hand' + S); ... });        // links (s = -1, S = 'L') und rechts (s = 1, S = 'R')
//
// Gemeinsame Optionen (o): col Farbe (0xRRGGBB, Palettenname oder Funktion), at [x,y,z], rot [x,y,z] in Grad,
//   glow 0..1 leuchtet selbst, gloss 0..1 Lackglanz (Vorgabe 0.5), ink 0..1 Stärke der Umrisslinie (Vorgabe 1).
// col als Funktion: (winkel, band, dreiecksliste) => Farbe. winkel 0 = rechts, 90 = vorn, 180 = links, 270 = hinten,
//   band = Nummer des Rings von unten, -1 = Boden, -2 = Deckel.
import { BONE, BONES } from './rig.js';
import { shading } from './shade.js';

const R = Math.PI / 180;

function rotFn(rot) {
  if (!rot) return (p) => p;
  const [a, b, c] = rot.map((v) => v * R), sa = Math.sin(a), ca = Math.cos(a), sb = Math.sin(b), cb = Math.cos(b), sc = Math.sin(c), cc = Math.cos(c);
  return ([x, y, z]) => { // erst z, dann x, dann y
    let X = x * cc - y * sc, Y = x * sc + y * cc, Z = z;
    [Y, Z] = [Y * ca - Z * sa, Y * sa + Z * ca];
    return [X * cb + Z * sb, Y, -X * sb + Z * cb];
  };
}

export function createKit(pal = {}) {
  const faces = []; // { bone, p: Ecken, n: Flächennormale, m: weiche Normalen je Ecke, col, glow, gloss, ink }
  const dyn = [];
  let bone = 0;
  const stack = [];
  const color = (c) => {
    let i = 0;
    while (typeof c === 'string' && i++ < 8) { if (!(c in pal)) throw new Error(`Farbe "${c}" fehlt in der Palette`); c = pal[c]; }
    return c ?? 0xff00ff;
  };

  const k = {
    faces, dyn, pal,
    on(name) { if (!(name in BONE)) throw new Error('Knochen fehlt: ' + name); bone = BONE[name]; return k; },
    both(fn) { fn(-1, 'L'); fn(1, 'R'); return k; },
    // Alles, was in fn gebaut wird, zusätzlich verschieben und drehen
    group(o, fn) { stack.push(o); fn(); stack.pop(); return k; },

    // Netz aus Ecken und Vielecken (von außen gegen den Uhrzeigersinn). polys: [ecken, farbe?, extras?]
    raw(verts, polys, o = {}) {
      const turn = rotFn(o.rot), [ax, ay, az] = o.at ?? [0, 0, 0], sc = o.scale ?? 1;
      let P = verts.map((v) => { const q = turn([v[0] * sc, v[1] * sc, v[2] * sc]); return [q[0] + ax, q[1] + ay, q[2] + az]; });
      for (let i = stack.length - 1; i >= 0; i--) {
        const g = stack[i], t = rotFn(g.rot), [bx, by, bz] = g.at ?? [0, 0, 0], s = g.scale ?? 1;
        P = P.map((v) => { const q = t([v[0] * s, v[1] * s, v[2] * s]); return [q[0] + bx, q[1] + by, q[2] + bz]; });
      }
      // Gleiche Punkte zusammenlegen, damit die Umrisslinie an Kanten nicht aufreißt
      const ids = new Map(), id = P.map((p) => { const key = ((Math.round(p[0] * 5000) + 5e4) * 1e5 + Math.round(p[1] * 5000) + 5e4) * 1e5 + Math.round(p[2] * 5000) + 5e4; let i = ids.get(key); if (i === undefined) ids.set(key, i = ids.size); return i; });
      const soft = Array.from({ length: ids.size }, () => [0, 0, 0]);
      const out = [];
      for (const [poly, col, ex] of polys) {
        const f = poly.filter((v, i) => id[v] !== id[poly[(i + 1) % poly.length]]);
        if (f.length < 3) continue;
        const n = [0, 0, 0];
        for (let i = 0; i < f.length; i++) {
          const a = P[f[i]], b = P[f[(i + 1) % f.length]];
          n[0] += (a[1] - b[1]) * (a[2] + b[2]); n[1] += (a[2] - b[2]) * (a[0] + b[0]); n[2] += (a[0] - b[0]) * (a[1] + b[1]);
        }
        const l = Math.hypot(...n);
        if (l < 1e-9) continue;
        n[0] /= l; n[1] /= l; n[2] /= l;
        for (let i = 0; i < f.length; i++) { // nach Winkel gewichtet
          const a = P[f[(i + f.length - 1) % f.length]], b = P[f[i]], c = P[f[(i + 1) % f.length]];
          const u = [a[0] - b[0], a[1] - b[1], a[2] - b[2]], v = [c[0] - b[0], c[1] - b[1], c[2] - b[2]];
          const w = Math.acos(Math.max(-1, Math.min(1, (u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / (Math.hypot(...u) * Math.hypot(...v) || 1))));
          const s = soft[id[f[i]]]; s[0] += n[0] * w; s[1] += n[1] * w; s[2] += n[2] * w;
        }
        out.push({ f, n, col: color(col ?? o.col), glow: ex?.glow ?? o.glow ?? 0, gloss: ex?.gloss ?? o.gloss ?? 0.5, ink: ex?.ink ?? o.ink ?? 1 });
      }
      for (const s of soft) { const l = Math.hypot(...s) || 1; s[0] /= l; s[1] /= l; s[2] /= l; }
      for (const q of out) faces.push({ bone, p: q.f.map((i) => P[i]), n: q.n, m: q.f.map((i) => soft[id[i]]), col: q.col, glow: q.glow, gloss: q.gloss, ink: q.ink });
      return k;
    },

    // Der Alleskönner: Querschnitte übereinander, dazwischen Flächen.
    // Ring: { y, w, d, c } = Rechteck mit abgeschnittenen Ecken c, oder { y, r } bzw. { y, rx, rz } = Vieleck mit o.n Seiten.
    // Dazu x, z = Mitte, sz/sx = Schräge (Höhe pro Meter nach hinten bzw. rechts), col/glow/gloss = nur für das Band darüber.
    loft(rings, o = {}) {
      // Reihenfolge ist egal. Die Farbe eines Rings gilt für das Band zum nächsten Ring in der Liste.
      let bands = rings.slice(0, -1);
      if (rings[0].y > rings.at(-1).y) { rings = [...rings].reverse(); bands = [...bands].reverse(); }
      const V = [], polys = [], n = o.n ?? 8, turn = (o.turn ?? 180 / n) * R;
      const round = rings.some((r) => r.r !== undefined || r.rx !== undefined);
      const m = round ? n : 8;
      for (const r of rings) {
        const X = r.x ?? 0, Z = r.z ?? 0;
        let pts;
        if (round) {
          const rx = r.rx ?? r.r, rz = r.rz ?? r.r;
          pts = Array.from({ length: n }, (_, i) => { const a = turn - Math.PI / n * 2 + i / n * Math.PI * 2; return [Math.cos(a) * rx, -Math.sin(a) * rz]; });
        } else {
          const a = r.w / 2, b = r.d / 2, c = Math.min(r.c ?? 0, a, b);
          pts = [[a, b - c], [a, c - b], [a - c, -b], [c - a, -b], [-a, c - b], [-a, b - c], [c - a, b], [a - c, b]];
        }
        for (const [x, z] of pts) V.push([x + X, r.y + (r.sz ?? 0) * z + (r.sx ?? 0) * x, z + Z]);
      }
      const angle = (j) => (round ? ((turn / R - 180 / n + j * 360 / n) % 360 + 360) % 360 : j * 45);
      const paint = (j, i, r) => { const c = r?.col ?? o.col; return typeof c === 'function' ? c(j < 0 ? j : angle(j), i) : c; };
      for (let i = 0; i + 1 < rings.length; i++) for (let j = 0; j < m; j++) {
        const q = (j + 1) % m, a = i * m, b = a + m;
        polys.push([[a + j, a + q, b + q, b + j], paint(j, i, bands[i]), bands[i]]);
      }
      if (o.open !== true && o.open !== 'bottom') polys.push([Array.from({ length: m }, (_, j) => m - 1 - j), paint(-1, -1, { col: o.bottom ?? bands[0].col }), bands[0]]);
      if (o.open !== true && o.open !== 'top') polys.push([Array.from({ length: m }, (_, j) => (rings.length - 1) * m + j), paint(-2, -2, { col: o.top ?? bands.at(-1).col }), bands.at(-1)]);
      return k.raw(V, polys, o);
    },

    // Quader mit gefasten Kanten. b = Fase, tx/tz = Verjüngung oben (1 = gerade), Mitte liegt auf at
    box(w, h, d, o = {}) {
      const b = Math.min(o.b ?? 0.015, w / 2.01, h / 2.01, d / 2.01), tx = o.tx ?? 1, tz = o.tz ?? 1, y = h / 2;
      return k.loft([
        { y: -y, w: w - 2 * b, d: d - 2 * b, c: b * 0.6 }, { y: b - y, w, d, c: b },
        { y: y - b, w: w * tx, d: d * tz, c: b }, { y, w: w * tx - 2 * b, d: d * tz - 2 * b, c: b * 0.6 },
      ], o);
    },

    // Kugel oder Ellipsoid aus n Seiten und m Bändern
    ball(rx, ry, rz, o = {}) {
      const n = o.n ?? 8, m = o.m ?? 5, rings = [];
      for (let i = 0; i <= m; i++) { const a = Math.PI * (i + 0.42) / (m + 0.84), s = Math.sin(a); rings.push({ y: -Math.cos(a) * ry, rx: rx * s, rz: rz * s }); }
      return k.loft(rings, { ...o, n });
    },

    // Zylinder oder Kegel: unterer und oberer Radius, Höhe, Mitte auf at
    cyl(r0, r1, h, o = {}) {
      const b = Math.min(o.b ?? 0, h / 2.01), y = h / 2;
      return k.loft(b ? [{ y: -y, r: Math.max(r0 - b, 0.001) }, { y: b - y, r: r0 }, { y: y - b, r: r1 }, { y, r: Math.max(r1 - b, 0.001) }]
        : [{ y: -y, r: Math.max(r0, 0.0005) }, { y, r: Math.max(r1, 0.0005) }], { n: 8, ...o });
    },

    // Schlauch entlang einer Linie: path = [[x,y,z],...], r = Radius oder Liste
    tube(path, r, o = {}) {
      const n = o.n ?? 6, V = [], polys = [], P = path, L = P.length;
      let u = null;
      const nrm = (v) => { const l = Math.hypot(...v) || 1; return v.map((q) => q / l); };
      const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
      for (let i = 0; i < L; i++) {
        const a = P[Math.max(0, i - 1)], b = P[Math.min(L - 1, i + 1)], t = nrm([b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
        if (!u) u = Math.abs(t[1]) < 0.9 ? [0, 1, 0] : [0, 0, 1];
        const d = u[0] * t[0] + u[1] * t[1] + u[2] * t[2];
        u = nrm([u[0] - t[0] * d, u[1] - t[1] * d, u[2] - t[2] * d]);
        const v = cross(t, u), q = Array.isArray(r) ? r[Math.min(i, r.length - 1)] : r, sq = o.flat ?? 1;
        for (let j = 0; j < n; j++) { const w = j / n * Math.PI * 2 + (o.turn ?? 0) * R, c = Math.cos(w) * q, s = Math.sin(w) * q * sq; V.push([P[i][0] + u[0] * c + v[0] * s, P[i][1] + u[1] * c + v[1] * s, P[i][2] + u[2] * c + v[2] * s]); }
      }
      for (let i = 0; i + 1 < L; i++) for (let j = 0; j < n; j++) {
        const q = (j + 1) % n, c = typeof o.col === 'function' ? o.col(j / n * 360, i) : o.col;
        polys.push([[i * n + j, i * n + q, (i + 1) * n + q, (i + 1) * n + j], c]);
      }
      const end = typeof o.col === 'function' ? o.col(-1, 0) : o.col;
      polys.push([Array.from({ length: n }, (_, j) => n - 1 - j), end], [Array.from({ length: n }, (_, j) => (L - 1) * n + j), typeof o.col === 'function' ? o.col(-2, L - 2) : o.col]);
      return k.raw(V, polys, o);
    },

    // Flaches Vieleck mit Dicke t (Umriss in x/y, gegen den Uhrzeigersinn von +z gesehen), Mitte der Dicke auf at.
    // Auch eingebuchtete Formen (Stern, Flosse, Ohr). side = Farbe der schmalen Seite, bev = Fase nach innen.
    plate(shape, t, o = {}) {
      let area = 0;
      const S = shape.map((p) => [p[0], p[1]]), n = S.length;
      for (let i = 0; i < n; i++) { const a = S[i], b = S[(i + 1) % n]; area += a[0] * b[1] - b[0] * a[1]; }
      if (area < 0) S.reverse();
      const tris = earcut(S), b = o.bev ?? 0, h = t / 2;
      let cx = 0, cy = 0;
      for (const p of S) { cx += p[0] / n; cy += p[1] / n; }
      const inset = b ? S.map(([x, y]) => { const l = Math.hypot(x - cx, y - cy) || 1, q = Math.max(0, 1 - b / l); return [cx + (x - cx) * q, cy + (y - cy) * q]; }) : S;
      const V = [...S.map(([x, y]) => [x, y, b ? h - b : h]), ...S.map(([x, y]) => [x, y, b ? b - h : -h])];
      const polys = [], side = o.side ?? o.col;
      if (b) V.push(...inset.map(([x, y]) => [x, y, h]), ...inset.map(([x, y]) => [x, y, -h]));
      const F = b ? 2 * n : 0, B = b ? 3 * n : n;
      for (const [i, j, l] of tris) { polys.push([[F + i, F + j, F + l], o.col]); polys.push([[B + l, B + j, B + i], o.back ?? o.col]); }
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        polys.push([[n + i, n + j, j, i], side]);
        if (b) { polys.push([[i, j, F + j, F + i], o.col]); polys.push([[n + j, n + i, B + i, B + j], o.back ?? o.col]); }
      }
      return k.raw(V, polys, o);
    },

    // Schwingendes Teil (Schal, Ohr, Schwanz, Antenne). Gibt den Knochennamen zurück, dann k.on(name) und in seinen
    // Koordinaten bauen: Ursprung = Aufhängung, das Teil zeigt in Richtung dir.
    // o: at = Aufhängung in Koordinaten von parent, dir, len, stiff 0..1 (federt zurück), damp 0..1, grav (1 = normal, negativ = Auftrieb), max = größter Winkel in Grad
    swing(parent, o) {
      const i = dyn.length;
      if (i >= 6) throw new Error('Höchstens 6 schwingende Teile');
      dyn.push({ parent: BONE[parent], at: o.at, dir: o.dir ?? [0, -1, 0], len: o.len ?? 0.2, stiff: o.stiff ?? 0.15, damp: o.damp ?? 0.12, grav: o.grav ?? 1, max: (o.max ?? 80) * R });
      return 'dyn' + i;
    },
  };
  return k;
}

// Dreiecke für ein einfaches Vieleck (gegen den Uhrzeigersinn)
function earcut(S) {
  const idx = S.map((_, i) => i), out = [];
  const area = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  let guard = 0;
  while (idx.length > 3 && guard++ < 999) {
    let done = false;
    for (let i = 0; i < idx.length; i++) {
      const a = idx[(i + idx.length - 1) % idx.length], b = idx[i], c = idx[(i + 1) % idx.length];
      if (area(S[a], S[b], S[c]) <= 1e-10) continue;
      let ok = true;
      for (const q of idx) {
        if (q === a || q === b || q === c) continue;
        const p = S[q];
        if (area(S[a], S[b], p) >= 0 && area(S[b], S[c], p) >= 0 && area(S[c], S[a], p) >= 0) { ok = false; break; }
      }
      if (!ok) continue;
      out.push([a, b, c]); idx.splice(i, 1); done = true;
      break;
    }
    if (!done) break;
  }
  if (idx.length === 3) out.push([idx[0], idx[1], idx[2]]);
  return out;
}

/* ------------------------------------------------------------ Fertige Ecken für die Grafikkarte */

// Ergebnis: Ecken ohne Index, je 3 ein Dreieck. pos in Knochen-Koordinaten.
//   nor = Flächennormale, ink = weiche Normale für die Umrisslinie (Länge = Strichstärke), col = RGB + Leuchten, meta = Knochen, Glanz, Schatten in Ecken, Warnstoff
// Warnstoff: Weste und Reflexstreifen leuchten auf dunklen Karten (crowd.js). Erkannt werden sie an ihren festen Farben.
const NEON = 0xd9f20b, STRIP = 0xeef2ec;
export const compile = (k, o) => finish(compiling(k, o));
export function finish(g) { let r; do r = g.next(); while (!r.done); return r.value; }
// Dasselbe in Stücken: Von einem yield zum nächsten vergehen nur ein, zwei Millisekunden
export function* compiling(k, o = {}) {
  const tris = []; // Fläche, Ecke, Ecke, Ecke
  k.faces.forEach((f, i) => {
    const m = f.p.length;
    if (m === 4 && dist(f.p[0], f.p[2]) > dist(f.p[1], f.p[3])) tris.push(i, 1, 2, 3, i, 1, 3, 0); // über die kürzere Diagonale teilen
    else for (let c = 1; c + 1 < m; c++) tris.push(i, 0, c, c + 1);
  });
  const n = tris.length / 4 * 3;
  const pos = new Float32Array(n * 3), nor = new Int8Array(n * 4), ink = new Int8Array(n * 4), col = new Uint8Array(n * 4), meta = new Uint8Array(n * 4);
  const dark = o.shade === false ? null : yield* shading(k.faces, tris), first = new Int32Array(k.faces.length);
  for (let i = 1; i < first.length; i++) first[i] = first[i - 1] + k.faces[i - 1].p.length;
  const s8 = (v) => Math.max(-127, Math.min(127, Math.round(v * 127)));
  for (let v = 0; v < n; v++) {
    const t = Math.floor(v / 3) * 4, fi = tris[t], c = tris[t + 1 + v % 3], f = k.faces[fi], p = f.p[c], m = f.m[c], q = v * 4;
    for (let a = 0; a < 3; a++) { pos[v * 3 + a] = p[a]; nor[q + a] = s8(f.n[a]); ink[q + a] = s8(m[a] * f.ink); }
    col[q] = (f.col >> 16) & 255; col[q + 1] = (f.col >> 8) & 255; col[q + 2] = f.col & 255; col[q + 3] = Math.round(f.glow * 255);
    meta[q] = f.bone; meta[q + 1] = Math.round(f.gloss * 255); meta[q + 2] = dark ? dark[first[fi] + c] : 255;
    meta[q + 3] = f.col === NEON ? 128 : f.col === STRIP ? 255 : 0;
  }
  yield;
  // Schwerpunkt und Größe je Knochen, damit die Teile beim Sterben glaubwürdig fliegen
  const mass = Array.from({ length: BONES.length }, () => ({ n: 0, c: [0, 0, 0], r: 0 }));
  for (let v = 0; v < n; v++) { const m = mass[meta[v * 4]]; m.n++; for (let a = 0; a < 3; a++) m.c[a] += pos[v * 3 + a]; }
  for (const m of mass) if (m.n) m.c = m.c.map((x) => x / m.n);
  for (let v = 0; v < n; v++) { const m = mass[meta[v * 4]]; m.r = Math.max(m.r, Math.hypot(pos[v * 3] - m.c[0], pos[v * 3 + 1] - m.c[1], pos[v * 3 + 2] - m.c[2])); }
  // So weit reicht ein schwingendes Teil wirklich, damit es sich auf den Boden legen kann statt hindurch
  const dyn = k.dyn.map((d, i) => {
    const l = Math.hypot(...d.dir); let reach = d.len;
    for (let v = 0; v < n; v++) if (meta[v * 4] === BONE.dyn0 + i) reach = Math.max(reach, (pos[v * 3] * d.dir[0] + pos[v * 3 + 1] * d.dir[1] + pos[v * 3 + 2] * d.dir[2]) / l);
    return { ...d, reach };
  });
  return { count: n, pos, nor, ink, col, meta, mass, dyn };
}
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
