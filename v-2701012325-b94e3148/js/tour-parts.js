// Die Abschnitte der Tagestour. Jeder beginnt in der Mitte einer Plattform und endet in der Mitte der nächsten.
// Gerechnet wird in eigenen Koordinaten: u = voraus, v = nach rechts, y = Höhe. frame() dreht und spiegelt sie in die Welt.
// Ein Abschnitt hat vary (würfelt die Stellschrauben), plan (Maße und Grundfläche), build (Körper) und drive (so fährt ihn der Autopilot).
import { COL } from './mapkit.js';

export const WATER = -2.2, P = 5, H = 2.6; // P = halbe Plattform
const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]]; // Osten, Süden, Westen, Norden
const cm = (x) => Math.round(x * 100) / 100;
export const mix = (a, b, t) => a + (b - a) * t;
export const air = (drop) => (8.7 + Math.sqrt(Math.max(0, 75.69 + 50 * drop))) / 25; // Flugzeit eines Sprungs, der drop Meter tiefer endet

export const fallTime = (vy, drop) => (vy + Math.sqrt(Math.max(0, vy * vy + 50 * drop))) / 25; // so lange bis zum Boden, der drop Meter tiefer liegt

// Lage eines Abschnitts: Ursprung, Himmelsrichtung h (0 = Osten, im Uhrzeigersinn) und s = -1 für seitenverkehrt
export function frame(x, z, h, s = 1) {
  h &= 3;
  const [ux, uz] = DIRS[h], [rx, rz] = DIRS[(h + 1) & 3].map((n) => n * s);
  return {
    x, z, h, s, ux, uz, rx, rz, even: h % 2 === 0,
    at: (u, v) => [cm(x + u * ux + v * rx), cm(z + u * uz + v * rz)],
    to: (X, Z) => [(X - x) * ux + (Z - z) * uz, (X - x) * rx + (Z - z) * rz],
    vec: (u, v) => [u * ux + v * rx, u * uz + v * rz],
    box: (u0, v0, u1, v1) => { const a = [cm(x + u0 * ux + v0 * rx), cm(z + u0 * uz + v0 * rz)], b = [cm(x + u1 * ux + v1 * rx), cm(z + u1 * uz + v1 * rz)]; return [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])]; },
    yaw: (u = 1, v = 0) => Math.atan2(-(u * ux + v * rx), -(u * uz + v * rz)),
    deg: (u, v) => Math.round(Math.atan2(u * ux + v * rx, u * uz + v * rz) * 180 / Math.PI), // Blickrichtung für Schilder: 0 = Süden
  };
}

/* ---------------------------------------------------------------- Bauteile */
// Der Baukasten aus js/mapkit.js in den Koordinaten eines Abschnitts, dazu die Bauteile, aus denen der Hafen hier besteht
export function local(kit, F, look, shore) {
  const turn = (o = {}) => ({ ...o, dir: (o.dir ?? 0) + (F.even ? 0 : 90) }), xyz = ([u, y, v]) => { const [x, z] = F.at(u, v); return [x, y, z]; };
  const K = {
    F, look,
    B: (u0, y0, v0, u1, y1, v1, o) => { const q = F.box(u0, v0, u1, v1); return kit.B(q[0], y0, q[1], q[2], y1, q[3], turn(o)); },
    // along: Container liegt längs zur Laufrichtung. side = 1: Schrift rechts (längs) oder vorn (quer)
    C: (u, v, y, along, col, o = {}) => { const [x, z] = F.at(u, v), axis = along === F.even ? 0 : 1, n = along ? F.vec(0, 1) : F.vec(1, 0); kit.C(x, z, y, axis, col, { ...o, side: Math.sign((axis ? n[0] : n[1]) * (o.side ?? 1)) }); },
    // axis 'u': Vieleck aus [v, y] entlang u ausziehen, axis 'v': Vieleck aus [u, y] entlang v
    X: (axis, from, to, poly, o) => {
      const k = F.even ? 0 : 1, U = axis === 'u';
      return kit.X(U === F.even ? 'x' : 'z', F.at(...(U ? [from, 0] : [0, from]))[U ? k : 1 - k], F.at(...(U ? [to, 0] : [0, to]))[U ? k : 1 - k], poly.map(([a, y]) => [F.at(...(U ? [0, a] : [a, 0]))[U ? 1 - k : k], y]), turn(o));
    },
    O: (u, y, v, r0, r1, h, n, o) => { const [x, z] = F.at(u, v); return kit.O(x, y, z, r0, r1, h, n, o); },
    R: (u, y, v, su, sy, sv, deg, o) => { const [x, z] = F.at(u, v); return kit.R(x, y, z, F.even ? su : sv, sy, F.even ? sv : su, deg, o); },
    beam: (a, b, w, h, o) => kit.beam(xyz(a), xyz(b), w, h, o),
    put: (verts, faces, o) => kit.put(verts.map(xyz), faces, turn(o)),
    disc: (u, y, v, face, r, d0, d1, o) => { const [x, z] = F.at(u, v); return kit.disc(x, y, z, F.deg(...face), r, d0, d1, o); },
    label: (text, u, y, v, face, w, h, ink = '#fbfaf4', big = false, tilt) => { const [x, z] = F.at(u, v); kit.labels.push({ text, x, y, z, yaw: F.deg(...face), w, h, ink, big, ...(tilt ? { tilt } : {}) }); },
    pad: (u, y, v, r, vu, vy, t) => { const [x, z] = F.at(u, v), [vx, vz] = F.vec(vu, 0); kit.pads.push({ x, y, z, r, vx, vy, vz, ...(t ? { t } : {}) }); },
    flat: (u0, v0, u1, v1, y, o) => K.B(u0, y, v0, u1, y + 0.012, v1, { decor: true, thin: true, mat: 'paint', col: COL.white, cell: 1.6, ...o }),
    post: (u, v, y, h, o) => K.O(u, y, v, 0.16, 0.14, h, 8, { mat: 'wood', col: 0x6d5136, foot: 'wood', cell: 2.4, decor: true, ...o }),
  };
  // Pfeil auf dem Boden, zeigt nach vorn
  K.arrow = (u, v, y, size = 1, col = look.mark) => { const t = [[u + size, v], [u - size * 0.5, v - size], [u - size * 0.5, v + size]]; K.put([...t.map(([a, b]) => [a, y, b]), ...t.map(([a, b]) => [a, y + 0.013, b])], [[0, 1, 2], [3, 4, 5], [0, 1, 4, 3], [1, 2, 5, 4], [2, 0, 3, 5]], { decor: true, thin: true, mat: 'paint', col, cell: 3 }); };
  // Ponton im Wasser, trägt alles andere
  K.hull = (u0, v0, u1, v1, top) => { K.B(u0, WATER - 1, v0, u1, top, v1, { mat: 'steel', col: look.hull, foot: 'metal', cell: 2.4 }); shore.push(F.box(u0, v0, u1, v1)); };
  // Warnstreifen an den Kanten, an denen man springt: v = vorn, h = hinten
  K.edges = (u0, v0, u1, v1, y, edge) => {
    if (edge.includes('v')) K.flat(u1 - 0.45, v0, u1, v1, y, { mat: 'hazard', col: COL.signal, dir: 90 });
    if (edge.includes('h')) K.flat(u0, v0, u0 + 0.45, v1, y, { mat: 'hazard', col: COL.signal, dir: 90 });
  };
  K.deck = (u0, v0, u1, v1, y, { edge = '', lines = true } = {}) => {
    K.B(u0, y - 0.6, v0, u1, y, v1, { mat: 'asphalt', col: look.deck, cell: 1.2 });
    K.B(u0 - 0.1, y - 0.5, v0 - 0.1, u1 + 0.1, y - 0.18, v1 + 0.1, { decor: true, mat: 'steel', col: COL.white, cell: 2.4 });
    K.hull(u0 + 0.35, v0 + 0.35, u1 - 0.35, v1 - 0.35, y - 0.6);
    K.edges(u0, v0, u1, v1, y, edge);
    const a = u0 + (edge.includes('h') ? 0.45 : 0), b = u1 - (edge.includes('v') ? 0.45 : 0);
    if (lines) { K.flat(a, v0 + 0.2, b, v0 + 0.36, y); K.flat(a, v1 - 0.36, b, v1 - 0.2, y); }
  };
  // Holzsteg auf Pfählen
  K.pier = (u0, v0, u1, v1, y, { edge = '' } = {}) => {
    K.B(u0, y - 0.2, v0, u1, y, v1, { mat: 'wood', col: COL.wood, dir: 90, foot: 'wood', cell: 1.2 });
    for (const v of [v0 + 0.5, v1 - 0.5]) K.B(u0 + 0.1, y - 0.5, v - 0.14, u1 - 0.1, y - 0.2, v + 0.14, { decor: true, mat: 'wood', col: 0x7a5a3a, foot: 'wood', cell: 2 });
    for (const u of [u0 + 0.35, u1 - 0.35]) for (const v of [v0 + 0.1, v1 - 0.1]) K.post(u, v, WATER - 1, y + 1.0);
    shore.push(F.box(u0, v0, u1, v1)); K.edges(u0, v0, u1, v1, y, edge);
  };
  // Paletten, hoch gestapelt auf einem Ponton
  K.pallets = (u0, v0, u1, v1, y, { edge = '' } = {}) => {
    const n = 3, h = 0.32, low = y - n * h, wood = { mat: 'wood', foot: 'wood', cell: 1.3 };
    K.B(u0, y - 0.15, v0, u1, y, v1, { ...wood, col: 0xc99a5e, dir: 90 });
    K.B(u0 + 0.12, low, v0 + 0.12, u1 - 0.12, y - 0.15, v1 - 0.12, { ...wood, col: 0x5f452c });
    for (let i = 1; i < n; i++) K.B(u0, y - 0.15 - i * h, v0, u1, y - i * h, v1, { ...wood, decor: true, col: i % 2 ? 0xb98a50 : 0xc99a5e, dir: 90 });
    K.hull(u0 - 0.3, v0 - 0.3, u1 + 0.3, v1 + 0.3, low); K.edges(u0, v0, u1, v1, y, edge);
  };
  // Container bis zur Höhe y, der Ponton darunter gleicht den Rest aus. Breite in Vielfachen von 2,5 m
  let paint = 0;
  K.colour = () => look.boxes[paint++ % look.boxes.length];
  K.boxes = (u0, v0, u1, v1, y, { edge = '', text } = {}) => {
    const n = Math.max(1, Math.floor((y + 1.7) / H + 1e-6)), base = cm(y - n * H), wide = Math.round((v1 - v0) / 2.5);
    K.hull(u0 - 0.4, v0 - 0.4, u1 + 0.4, v1 + 0.4, base);
    for (let k = 0; k < n; k++) for (let j = 0; j < wide; j++) K.C((u0 + u1) / 2, v0 + 1.25 + j * 2.5, base + k * H, true, K.colour(), { len: u1 - u0, ...(text && k === n - 1 && (j === 0 || j === wide - 1) ? { text, side: j ? 1 : -1 } : {}) });
    K.edges(u0, v0, u1, v1, y, edge);
  };
  K.floor = (u0, v0, u1, v1, y, o = {}) => (y > 0.95 ? K.boxes(u0, v0, u1, v1, y, o) : K.deck(u0, v0, u1, v1, y, o));
  // Containerwand: Schriftseite zeigt zur Bahn (dv = -1: Bahn liegt links davon)
  K.wall = (u0, u1, face, y0, y1, texts = []) => {
    const k = Math.max(1, Math.round((u1 - u0) / 12)), len = (u1 - u0) / k, rows = Math.ceil((y1 - y0) / H - 1e-6), below = Math.max(0, Math.floor((y0 + 1.7) / H + 1e-6)), base = cm(y0 - below * H), c = face + 1.25 * Math.sign(face);
    K.hull(u0 + 0.3, c - 1.1, u1 - 0.3, c + 1.1, base);
    for (let r = 0; r < rows + below; r++) for (let i = 0; i < k; i++) K.C(u0 + (i + 0.5) * len, c, base + r * H, true, K.colour(), { len, ...(r === below + 1 && texts[i] ? { text: texts[i], side: -Math.sign(face) } : {}) });
  };
  K.shore = (box) => shore.push(box);
  K.buoy = (u, v, col = COL.red) => { K.O(u, WATER - 0.3, v, 0.7, 0.8, 0.6, 10, { decor: true, mat: 'steel', col, cell: 2 }); K.O(u, WATER + 0.3, v, 0.55, 0.16, 1.2, 8, { decor: true, mat: 'steel', col, cell: 2 }); K.O(u, WATER + 1.5, v, 0.12, 0.12, 0.26, 6, { decor: true, mat: 'lamp', col: 0xfff0d0, cell: 3 }); };
  K.bollard = (u, v, y) => { K.O(u, y, v, 0.24, 0.2, 0.42, 8, { decor: true, mat: 'steel', col: COL.dark, cell: 2 }); K.O(u, y + 0.42, v, 0.34, 0.3, 0.14, 8, { decor: true, mat: 'steel', col: COL.dark, cell: 2 }); };
  K.cone = (u, v, y) => { for (const [a, b, r0, r1, c] of [[0.05, 0.3, 0.2, 0.14, 0xf26a1b], [0.3, 0.46, 0.14, 0.1, COL.white], [0.46, 0.74, 0.1, 0.03, 0xf26a1b]]) K.O(u, y + a, v, r0, r1, b - a, 8, { decor: true, thin: true, mat: 'paint', col: c, cell: 3 }); };
  return K;
}

/* -------------------------------------------------------------- Abschnitte */
const STEEL = { mat: 'steel', col: COL.crane, cell: 1.8 };
const spot = (a0, a1, y, v = 0) => ({ a0, a1, y, v });
const START = (y) => spot(-P, P, y);

export const PARTS = {
  /* Hüpfen: Inseln mit Wasser dazwischen, gerade, versetzt oder als Treppe */
  luecken: {
    takes: 5, name: 'LÜCKEN', many: 2,
    fits: (y) => y < 8,
    vary(r, hard) {
      const up = r.pick(hard < 0.3 ? [0, 0.4, 0.6] : [0, 0.4, 0.6, 0.8]), n = 4 + r.int(0, hard > 0.4 ? 2 : 1), most = 9.6 * air(-up) - 0.2;
      return { n, up, gap: Math.min(r.grid(mix(3.4, 4.6, hard), mix(4.2, 5.8, hard), 0.2), cm(most)), len: r.grid(mix(4.5, 3.5, hard), mix(5.5, 4.5, hard), 0.5), zig: r.pick(hard < 0.3 ? [0, 1] : [0, 1.5, 2.5]), kind: r.pick(['deck', 'pallets', 'pier', 'boxes']) };
    },
    plan(p) { const len = P + p.n * (p.gap + p.len) + p.gap + P, side = 2.5 + p.zig; return { end: [len, 0], turn: 0, dy: cm(p.up * (p.n + 1)), foot: [[P, -side, len - P, side]] }; },
    spots(p, y) { return [START(y), ...Array.from({ length: p.n }, (_, i) => { const a = P + p.gap + i * (p.gap + p.len); return spot(a, a + p.len, cm(y + p.up * (i + 1)), p.zig * (i % 2 ? -1 : 1)); }), spot(P + p.n * (p.gap + p.len) + p.gap, P * 3 + p.n * (p.gap + p.len) + p.gap, cm(y + p.up * (p.n + 1)))]; },
    build(K, p, y) { for (const s of this.spots(p, y).slice(1, -1)) { const kind = s.y > 0.95 && p.kind !== 'pier' ? 'boxes' : p.kind === 'boxes' && s.y < 0.95 ? 'deck' : p.kind; K[kind](s.a0, s.v - 2.5, s.a1, s.v + 2.5, s.y, { edge: 'vh', lines: false }); } },
    drive(p, y) { const S = this.spots(p, y); return (A) => A.run(S); },
  },

  /* Strafen: Straße im Bogen, an harten Tagen fehlen Stücke */
  kurve: {
    takes: 4.3, name: 'KURVE',
    fits: (y) => y < 8,
    vary(r, hard) { return { R: r.grid(15, 19, 1), s: r() < 0.6, w: r.grid(mix(6.4, 4.8, hard), mix(7, 5.6, hard), 0.2), out: hard < 0.25 ? r.pick([[], [3]]) : hard < 0.7 ? r.pick([[2], [3], [4]]) : r.pick([[1, 4], [2, 5], [1, 5]]) }; },
    plan({ R, s, w }) {
      const q = cm(w / 2 + 0.2), one = [P, -q, P + R + q, R];
      return s ? { end: [P * 2 + 2 * R, 2 * R], turn: 0, dy: 0, foot: [one, [P + R - q, R, P + 2 * R, 2 * R + q]] } : { end: [P + R, R + P], turn: 1, dy: 0, foot: [one] };
    },
    pieces: 7,
    spots({ R, s, out }, y) {
      const q = R * Math.PI / 2, n = this.pieces, S = [START(y)], all = s ? 2 * n : n;
      for (let i = 0; i < all; i++) { if (out.includes(i % n)) continue; const a = P + q * i / n, b = P + q * (i + 1) / n, l = S.at(-1); if (Math.abs(l.a1 - a) < 0.01) l.a1 = b; else S.push(spot(a, b, y)); }
      S.at(-1).a1 = P + (s ? 2 : 1) * q + 2 * P;
      return S;
    },
    path({ R, s }) {
      const Q = R * Math.PI / 2, one = (a) => { const t = (a - P) / R; return a < P ? [a, 0] : a < P + Q ? [P + Math.sin(t) * R, R - Math.cos(t) * R] : [P + R, R + a - P - Q]; };
      return {
        pt(a) { if (!s || a < P + Q) return one(a); const t = (a - P - Q) / R; return a < P + 2 * Q ? [P + 2 * R - Math.cos(t) * R, R + Math.sin(t) * R] : [P + 2 * R + a - P - 2 * Q, 2 * R]; },
        a(q) {
          if (q.u < P) return q.u;
          if (q.v < R && q.u < P + R + 6) return P + Math.atan2(q.u - P, R - q.v) * R;
          if (!s) return P + Q + q.v - R;
          return q.u > P + 2 * R ? P + 2 * Q + q.u - P - 2 * R : P + Q + Math.atan2(q.v - R, P + 2 * R - q.u) * R;
        },
        bend: (a) => (a < P - 1 || a > P + (s ? 2 : 1) * Q - 1.5 ? 0 : a < P + Q ? 1 : -1), R,
      };
    },
    build(K, p, y) {
      const { R, s, w, out } = p, h = w / 2, n = this.pieces, QUAD = [[0, 1, 2, 3], [7, 6, 5, 4], [0, 4, 5, 1], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 4, 0]];
      const arc = (cu, a0, a1, lone) => {
        const at = (r, a) => [cu + Math.cos(a) * r, R + Math.sin(a) * r], part = (r0, r1, a, b, y0, y1, o) => { const q = [at(r0, a), at(r1, a), at(r1, b), at(r0, b)]; K.put([...q.map(([u, v]) => [u, y0, v]), ...q.map(([u, v]) => [u, y1, v])], QUAD, o); };
        for (let i = 0; i < n; i++) {
          if (out.includes(i)) continue;
          const a = a0 + (a1 - a0) * i / n, b = a0 + (a1 - a0) * (i + 1) / n, line = { decor: true, thin: true, mat: 'paint', col: COL.white, cell: 1.8 }, first = out.includes(i - 1), last = out.includes(i + 1), e = 0.45 / R * Math.sign(a1 - a0);
          part(R - h, R + h, a, b, y - 0.6, y, { mat: 'asphalt', col: K.look.deck, cell: 1.3 });
          part(R - h - 0.1, R + h + 0.1, a, b, y - 0.5, y - 0.18, { decor: true, mat: 'steel', col: COL.white, cell: 2.6 });
          part(R - h + 0.35, R + h - 0.35, a, b, WATER - 1, y - 0.6, { mat: 'steel', col: K.look.hull, foot: 'metal', cell: 2.6 });
          if (first) part(R - h, R + h, a, a + e, y, y + 0.012, { ...line, mat: 'hazard', col: COL.signal, dir: 90 });
          if (last) part(R - h, R + h, b - e, b, y, y + 0.012, { ...line, mat: 'hazard', col: COL.signal, dir: 90 });
          const c = first ? a + e : a, d = last ? b - e : b;
          part(R - h + 0.2, R - h + 0.36, c, d, y, y + 0.012, line); part(R + h - 0.36, R + h - 0.2, c, d, y, y + 0.012, line);
          part(R - 0.08, R + 0.08, a + (b - a) * 0.3, a + (b - a) * 0.7, y, y + 0.012, line);
        }
        void lone;
      };
      arc(P, -Math.PI / 2, 0); if (s) arc(P + 2 * R, Math.PI, Math.PI / 2);
      // Leitplanken außen im Scheitel: Dort zeigt sich, wohin es geht
      for (const [cu, a, b] of s ? [[P, -1.05, -0.45], [P + 2 * R, 2.65, 2.05]] : [[P, -1.05, -0.45]]) for (let i = 0; i < 4; i++) { const g = (k) => { const t = a + (b - a) * k / 4; return [cu + Math.cos(t) * (R + h + 0.9), R + Math.sin(t) * (R + h + 0.9)]; }, [u0, v0] = g(i), [u1, v1] = g(i + 1); K.beam([u0, y + 0.9, v0], [u1, y + 0.9, v1], 0.12, 0.6, { decor: true, mat: 'paint', col: i % 2 ? COL.white : COL.red, cell: 3 }); K.B(u0 - 0.08, WATER - 1, v0 - 0.08, u0 + 0.08, y + 0.9, v0 + 0.08, { decor: true, mat: 'steel', col: COL.steel, cell: 3 }); }
    },
    drive(p, y) { const S = this.spots(p, y), way = this.path(p); return (A) => A.run(S, way); },
  },

  /* Walljump: Schacht aus Containern, oben geht es weiter */
  schacht: {
    takes: 4.3, name: 'WALLJUMP', slow: true,
    fits: (y) => y < 3.4,
    vary(r, hard) { return { gap: r.grid(3.9, mix(4.3, 4.7, hard), 0.1), rise: r() < mix(0, 0.55, hard) ? 3 : 2 }; },
    plan({ rise }) { return { end: [23, 0], turn: 0, dy: cm(rise * H), foot: [[P, -5.4, 18, 5.4]] }; },
    build(K, { gap, rise }, y) {
      const f = gap / 2;
      K.floor(P, -P, 18, P, y, { lines: false });
      for (const s of [-1, 1]) for (let k = 0; k < rise + 2; k++) K.C(12, s * (f + 1.25), y + k * H, true, K.colour(), { len: 12, ...(k === 1 ? { text: s < 0 ? 'LINKS' : 'RECHTS', side: -s } : k === rise ? { text: 'NOCH EINMAL', side: -s } : {}) });
      for (let i = 0; i < 3; i++) K.arrow(8.2 + i * 1.5, 0, y, 0.7);
    },
    drive({ gap, rise }, y) {
      return (A) => {
        const { q, i, m } = A;
        if (!m.up) { // tief hinein, dann zwischen den Wänden hoch
          if (q.u < 5) { A.run([spot(-P, 10, y)]); return; }
          A.look(q.u + 6, 0, 10); i.f = q.u < 13.6 ? 1 : q.vu > 4 ? -1 : 0;
          if (q.u > 13 && q.ground && q.vu < 0.8) { m.up = true; m.side = -1; }
          return;
        }
        if (q.y > y + rise * H - 0.5 && q.vy > 2.5) m.top = true;
        if (m.top) { i.f = 1; A.look(26, 0); return; }
        A.face(1, 0, 8); A.side(m.side);
        if (q.ground) { if (q.vv * m.side > 3) A.hop(); } else if (q.v * m.side > gap / 2 - 0.44 && q.time - q.jumpWallT > 0.2) { A.tap(); m.side = -m.side; }
      };
    },
  },

  /* Wallrun: über das Wasser an Containerwänden entlang, meistens mit Wandwechsel in der Mitte */
  wandlauf: {
    takes: 2.6, name: 'WALLRUN',
    fits: (y) => y < 8.2,
    vary(r, hard) { return { gap: r.grid(mix(11.5, 13, hard), mix(13, 16, hard), 0.5), two: r() < mix(0.45, 0.9, hard), off: r.grid(2.8, 3.2, 0.2) }; },
    ends: ({ gap, two }) => (two ? [P + gap, P + 2 * gap - 1.5] : [P + gap]),
    plan(p) { const e = this.ends(p), o = p.off + 3; return { end: [e.at(-1) + P, 0], turn: 0, dy: 0, foot: [[P, p.two ? -o : -2.5, e.at(-1), o]] }; },
    build(K, p, y) {
      const e = this.ends(p), { off } = p;
      K.wall(P, e[0], off, cm(y - 1), y + 4.2, ['DRANBLEIBEN']);
      if (p.two) K.wall(e[0] - 1.5, e[1], -off, cm(y - 1), y + 4.2, ['RÜBER']);
      for (const [i, u] of e.entries()) for (const k of [0.3, 0.7]) K.buoy(u - p.gap * k, i ? 3.6 : -3.6, k < 0.5 ? COL.red : COL.white);
    },
    drive(p, y) {
      const e = this.ends(p), { off } = p;
      return (A) => {
        const { q, i, m } = A, w = m.w ?? 0, side = w ? -1 : 1, end = e[w]; i.f = 1;
        if (q.u < P && (q.ground || q.u < P - 3)) { // schräg auf die Wand zu, Absprung an der Kante
          A.look(q.u + 6, clampTo(off - 0.9, q.v, 2.6), 9);
          if (q.ground && (q.u > P - 0.75 || q.u + q.sp * air(0) < P - 0.6)) A.hop();
          return;
        }
        const more = w + 1 < e.length;
        if (q.u < end - 0.4 || more) {
          A.face(1, side * (q.run ? -0.02 : clampTo((off - 0.4 - q.v * side) * 0.6, 0.1, more || !w ? 0.42 : 0.9)));
          if (q.run && q.u > end - (more ? 2.6 : 1.7)) { A.tap(); if (more) m.w = 1; }
          return;
        }
        A.look(end + 8, 0, 6);
      };
    },
  },

  /* Slide: Anlauf, unter Containern durch, am Ende springen */
  slide: {
    takes: 2.9, name: 'SLIDE',
    fits: (y) => y < 8,
    vary(r, hard) { return { tunnel: r.pick(hard < 0.3 ? [1, 2] : [2, 3]) * 2.5, run: r.grid(9, 14, 1), gap: r.grid(mix(3.6, 5, hard), mix(4.8, 6.2, hard), 0.2) }; },
    plan(p) { const b = P + p.run + p.tunnel + 1.5; return { end: [b + p.gap + P, 0], turn: 0, dy: 0, foot: [[P, -5.3, b, 5.3]] }; },
    build(K, p, y) {
      const a = P + p.run, b = a + p.tunnel, n = p.tunnel / 2.5;
      K.floor(P, -P, b + 1.5, P, y, { edge: 'v', lines: false });
      for (const s of [-1, 1]) K.B(a, y, s > 0 ? 4 : -5, b, y + 1.15, s > 0 ? 5 : -4, { mat: 'hazard', col: COL.signal });
      for (let k = 0; k < n; k++) for (let j = 0; j < 2; j++) K.C(a + 1.25 + k * 2.5, 0, y + 1.15 + j * H, false, K.colour(), { len: 10, ...(k === 0 && j === 0 ? { text: 'UNTEN DURCH', side: -1 } : {}) });
      for (let i = 0; i < 8; i++) K.B(a - 0.1, y + 1.15, -4 + i, a + 0.05, y + 1.42, -3 + i, { decor: true, thin: true, mat: 'paint', col: i % 2 ? COL.white : COL.red, cell: 2 });
      K.arrow(a - 4.5, 0, y); K.arrow(a - 2.8, 0, y);
    },
    drive(p, y) {
      const a = P + p.run, b = a + p.tunnel;
      return (A) => {
        const { q, i, m } = A; i.f = 1; A.look(q.u + 9, 0);
        if (!m.slide) {
          if (q.ground) { if (q.u + q.sp * air(0) < a - 0.7) A.hop(); else if (q.u > a - 2) m.slide = true; } else if (q.vy < 0 && q.y < y + 1.3 && q.u > a - 5) m.slide = true;
        }
        i.slide = !!m.slide && q.u < b + 0.75;
        if (q.u > b + 0.6 && q.u < b + 2) A.hop();
      };
    },
  },

  /* Greifhaken: Boje am Kran, darunter durchschwingen */
  haken: {
    takes: 2.4, name: 'GREIFHAKEN', hook: true,
    fits: (y) => y < 8.4 && y > 1.8,
    vary(r, hard) { return { gap: r.grid(mix(24, 28, hard), mix(28, 33, hard), 1), up: r.pick([0, 0, 1]) * H }; },
    strip: 10, // Landebahn vor der Plattform: Wer aus dem Seil kommt, ist über 90 km/h schnell
    plan({ gap, up }) { const c = P + Math.round(gap * 0.56), e = P + gap + this.strip; return { end: [e + P, 0], turn: 0, dy: up, foot: [[P, -5.4, e, 5.4], [c - 3, -13, c + 3, 13]] }; },
    build(K, { gap, up }, y) {
      K.floor(P + gap, -P, P + gap + this.strip, P, cm(y + up), { edge: 'h', lines: false });
      const c = P + Math.round(gap * 0.56), t = cm(y + 9), top = t + 5.8;
      for (const v of [-11, 11]) { K.hull(c - 2.8, v - 2, c + 2.8, v + 2, 0.4); K.B(c - 0.6, 0.4, v - 0.6, c + 0.6, top, v + 0.6, STEEL); K.beam([c, top - 5, v], [c, top, v - Math.sign(v) * 5], 0.5, 0.5, { ...STEEL, decor: true }); }
      K.B(c - 0.8, top, -13, c + 0.8, top + 1.4, 13, STEEL); K.B(c - 1.6, top + 1.4, -2, c + 1.6, top + 2.2, 2, { mat: 'steel', col: COL.dark, cell: 2 });
      for (const s of [-1, 1]) K.label('FESTHALTEN', c + s * 0.8, top + 0.7, 0, [s, 0], 9, 1.1);
      for (const [y0, y1, r0, r1, col] of [[t - 1.2, t - 0.3, 0.5, 1.5, COL.red], [t - 0.3, t + 0.4, 1.5, 1.5, COL.white], [t + 0.4, t + 1.3, 1.5, 0.5, COL.red]]) K.O(c, y0, 0, r0, r1, y1 - y0, 12, { mat: 'steel', col, foot: 'metal', cell: 1.2, air: true });
      K.B(c - 0.05, t + 1.3, -0.05, c + 0.05, top, 0.05, { decor: true, thin: true, col: COL.dark, cell: 3 });
    },
    drive({ gap, up }, y) {
      const c = P + Math.round(gap * 0.56), t = y + 9, end = P + gap;
      return (A) => {
        const { q, i, m } = A, aim = Math.atan2(t - (q.y + 1.62), Math.hypot(c - q.u, q.v));
        if (!m.off && q.u < P + 6) {
          i.f = 1; A.look(q.u < P - 3 ? P + 6 : c, 0, 9); A.nod(aim, 9);
          if (q.ground && (q.u > P - 0.7 || q.u + q.sp * air(0) < P - 0.8)) A.hop();
          if (q.u > P + 0.3 && !q.ground && A.off(c, 0) < 0.05) { i.hookTap = i.hook = true; m.off = true; }
          return;
        }
        i.hook = !!q.hook && q.u < c - 0.4; A.nod(q.hook ? aim : -0.25, q.hook ? 6 : 4); if (!q.hook) i.f = !q.ground && q.u + q.vu * fallTime(q.vy, q.y - y - up) > end + this.strip ? -1 : 1; // zu weit? In der Luft bremsen
        A.look(end + 20, 0, 5);
      };
    },
  },

  /* Surfen: vom hohen Stapel auf ein langes Dach, unten wartet die nächste Plattform */
  surf: {
    takes: 4.3, name: 'SURFEN',
    fits: (y) => y > 5,
    vary(r, hard, y) { return { len: r.grid(32, 42, 2), drop: Math.min(r.pick([5.2, 6.4, 7.8]), cm(y + 1)) }; },
    strip: 7,
    plan({ len, drop }) { const e = P + 3.5 + len; return { end: [e + 4 + this.strip + P, 0], turn: 0, dy: -drop, foot: [[P, -8.4, e, 8.4], [e, -5.4, e + 4 + this.strip, 5.4]] }; },
    build(K, { len, drop }, y) {
      K.floor(P + 7.5 + len, -P, P + 7.5 + len + this.strip, P, cm(y - drop), { edge: 'h', lines: false });
      const a = P + 3.5, b = a + len, ridge = cm(y + 1.7), low = Math.max(WATER - 0.8, cm(ridge - 7.9 * 1.28)), w = cm((ridge - low) / 1.28), crest = cm(y + 3.1), cap = cm((crest - ridge) / 2.72);
      if (low > WATER) { K.B(a - 1, WATER - 1.4, -w, b, low, w, { mat: 'steel', col: K.look.hull, foot: 'metal', cell: 2.6 }); }
      const F = K.F, box = F.box(a - 1, -w, b, w); K.shore(box);
      const roof = (u0, u1, d, o) => K.X('u', u0, u1, [[-w - d * 1.27, low], [w + d * 1.27, low], [0, cm(low + w * 1.28) + d * 1.62]], { mat: 'sheet', foot: 'metal', cell: 1.9, ...o });
      const top = cm(low + w * 1.28), hat = (u0, u1, d, o) => K.X('u', u0, u1, [[-cap - d, top - cap * 1.28], [cap + d, top - cap * 1.28], [0, crest + d * 3]], { mat: 'sheet', foot: 'metal', cell: 1.9, ...o });
      roof(a, b, 0, { col: COL[K.look.roof], mats: ['hazard', 'hazard', 'dark', 'sheet', 'sheet'] }); hat(a, b, 0, { col: COL.red, mats: ['hazard', 'hazard', 'dark', 'sheet', 'sheet'] });
      for (let u = a + 4; u < b - 4; u += 8) { roof(u, u + 4, 0.03, { decor: true, col: 0xf0ede2 }); hat(u, u + 4, 0.03, { decor: true, col: COL.white }); }
    },
    drive({ len, drop }, y) {
      const a = P + 3.5, b = a + len, hold = Math.max(y - 2.6, y - drop + 1.2);
      return (A) => {
        const { q, i, m } = A; A.nod(-0.1, 5);
        if (q.ground && q.u < P + 0.5) { i.f = 1; A.look(q.u < -1 ? P : P + 9, 3.2, 8); if (q.u > P - 0.9) A.hop(); m.surf = false; return; }
        if (q.surf > 0 || q.time - q.surfT < 0.3) m.surf = true;
        if (!m.surf) { i.f = 1; A.look(Math.max(q.u, P) + 11, 3.2, 6); return; }
        if (q.u < b) { A.side(-1); A.face(1, 0.02 + clampTo((hold - q.y) * 0.05, 0, 0.09) * -1, 6); return; }
        i.f = 1; A.look(b + 24, 0, 6);
      };
    },
  },

  /* Flitschen: mit Tempo über das Wasser */
  flitschen: {
    takes: 3.1, name: 'FLITSCHEN',
    fits: (y) => y < 5.4,
    // Gehaltene Leertaste trägt nur dreimal. Wie weit das reicht, hängt an der Höhe des Absprungs: Wer aus dem Stand vom Checkpoint kommt, muss es damit noch schaffen
    vary(r, hard, y, neu) { return { gap: Math.min(r.grid(mix(17, 22, hard), mix(22, 32, hard), 1), neu ? Math.floor(24 + 0.7 * y) : 99) }; },
    plan({ gap }, y) { return { end: [P * 2 + gap, 0], turn: 0, dy: cm(-1 - y), foot: [[P, -5.4, P + gap, 5.4]] }; },
    build(K, { gap }) { for (let k = 0, n = Math.round(gap / 5); k < n; k++) for (const s of [-1, 1]) K.buoy(P + (k + 0.6) * gap / n, s * 4.6, k % 2 ? COL.white : COL.red); },
    drive({ gap }, y) {
      const end = P + gap;
      return (A) => {
        const { q, i } = A; i.f = 1; A.look(Math.max(q.u, 0) + 9, 0, 8); A.nod(-0.12, 5);
        if (q.ground) { if (q.u < P + 0.5 && (q.u > P - 0.8 || q.u + q.sp * air(0) < P - 0.6)) A.hop(); return; }
        if (q.u > P && q.vy < 0 && q.y < WATER + 0.12 && q.u < end - 3) A.tap(); // dicht vor der Kante würde Tippen zum Walljump rückwärts
        i.jump = q.u > P && q.u < end - 0.3;
        void y;
      };
    },
  },

  /* Sprungplatte: über einen Containerberg oder von Boje zu Boje */
  platte: {
    takes: 2.9, name: 'SPRUNGPLATTE',
    fits: (y) => y < 4,
    vary(r, hard) { return { hops: r() < mix(0.2, 0.7, hard) ? 3 : 2, far: r.grid(12, 16, 1), up: r.pick([0.5, 1]) * H }; },
    fly({ far, up }, short) { const vy = Math.sqrt(2 * 25 * (up + 3)), t = (vy + Math.sqrt(vy * vy - 50 * up)) / 25; return { vy: cm(vy), vu: cm((far - short) / t), t: cm(t) }; },
    plan(p) { return { end: [3 + p.hops * p.far, 0], turn: 0, dy: cm(p.up * p.hops), foot: [[P, -3, 3 + p.hops * p.far - P, 3]] }; },
    disc(K, u, y, g) {
      K.O(u, y + 0.012, 0, 1.5 * g, 1.5 * g, 0.02, 16, { decor: true, thin: true, mat: 'hazard', col: COL.signal, cell: 3 }); K.O(u, y + 0.03, 0, 1.15 * g, 1.15 * g, 0.05, 16, { decor: true, thin: true, mat: 'paint', col: K.look.mark, cell: 3 });
      K.O(u, y + 0.08, 0, 0.75 * g, 0.75 * g, 0.012, 16, { decor: true, thin: true, mat: 'paint', col: COL.white, cell: 3 }); K.arrow(u - 0.1, 0, y + 0.092, 0.42 * g, COL.dark);
    },
    build(K, p, y) {
      // Ab 2027 fliegt man mit Flugzeit t: W und S zählen erst nach der Landung wieder. Darum ist auf den Bojen fast die ganze Fläche Platte (g), und die letzte zielt kurz vor die Mitte (short), sonst rutscht man beim Abbiegen über den Rand
      for (let k = 0; k < p.hops; k++) {
        const u = 3 + k * p.far, h = cm(y + k * p.up), g = p.neu && k ? 1.6 : 1, short = p.neu && k === p.hops - 1 ? P / 2 : 0, { vy, vu, t } = this.fly(p, short);
        if (k) { K.O(u, WATER - 1, 0, 2.6, 2.9, 1.6, 14, { mat: 'steel', col: COL.red, foot: 'metal', cell: 2 }); K.O(u, WATER + 0.6, 0, 2.9, 2.5, cm(h - WATER - 0.6), 14, { mat: 'steel', col: COL.white, foot: 'metal', cell: 2 }); K.O(u, cm(h - 0.5), 0, 2.62, 2.55, 0.3, 14, { decor: true, mat: 'steel', col: COL.red, cell: 2 }); K.shore(K.F.box(u - 2.9, -2.9, u + 2.9, 2.9)); }
        this.disc(K, u, h, g); K.pad(u, h, 0, cm(1.3 * g), vu, vy, p.neu && t);
      }
      // Containerberg unter der ersten Flugbahn
      if (p.hops === 1 && p.far > 14.5) K.boxes(P + 1.2, -2.5, P + 3.7, 2.5, cm(Math.min(y, 0) + H), {});
    },
    drive(p, y) {
      return (A) => {
        const { q, i } = A; i.f = 1; const k = Math.max(0, Math.min(p.hops, Math.floor((q.u - 1.5) / p.far + 0.001) + (q.ground ? 0 : 1)));
        if (q.u < P && q.y < y + 0.6 && q.vy < 3) { A.look(3, 0, 10); return; }
        A.look(3 + Math.min(k, p.hops) * p.far + (k >= p.hops ? 1 : 0), 0, 6);
        if (Math.abs(3 + k * p.far - q.u) < 1.2 && k < p.hops) i.f = 0;
      };
    },
  },

  /* Hochziehen: Containertreppe, jede Stufe gerade noch in Griffweite */
  treppe: {
    takes: 2.7, name: 'HOCHZIEHEN',
    fits: (y) => y < 5.8,
    vary(r, hard) { return { n: r.pick(hard < 0.3 ? [2] : [2, 3]), deep: r.grid(6, 9, 1), gap: r.pick(hard < 0.5 ? [0, 0, 1.5] : [0, 1.5, 2.5]) }; },
    plan({ n, deep, gap }) { const len = P + gap + (n - 1) * (deep + gap) + P; return { end: [len, 0], turn: 0, dy: cm(n * H), foot: [[P, -4.2, len - P, 4.2]] }; },
    build(K, { n, deep, gap, neu }, y) { for (let k = 1; k < n; k++) { const a = P + gap + (k - 1) * (deep + gap); K.boxes(a, -3.75, a + deep, 3.75, cm(y + k * H), { edge: 'h' }); } if (!gap && !neu) { for (let i = 0; i < 2; i++) K.arrow(1.5 + i * 1.4, 0, y, 0.7); } }, // früher lagen hier Pfeile, genau über denen aus js/tour.js
    drive({ n, deep, gap }, y) {
      const wall = (k) => P + gap + k * (deep + gap);
      return (A) => {
        const { q, i } = A; i.f = 1; let k = 0; while (k < n && q.y > y + k * H + 1.9) k++;
        A.look(Math.max(q.u, 0) + 7, 0, 9);
        if (!q.ground || k >= n) { if (k >= n && q.ground) A.look(wall(n - 1) + P + 4, 0); return; }
        const d = wall(k) - 0.4 - q.u, t = d / Math.max(q.sp, 4), edge = wall(k) - gap + 0.15 - q.u;
        if ((t < 0.4 && t > 0.2) || d < 0.8 || (gap && edge < 0.35)) A.hop(); else if (d > q.sp * (air(0) + 0.45)) A.hop();
      };
    },
  },
};
function clampTo(x, a, b) { return Math.max(Math.min(a, b), Math.min(Math.max(a, b), x)); }
