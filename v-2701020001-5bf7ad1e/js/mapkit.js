// Baukasten für Karten: Aus diesen Helfern besteht jede Karte. Eine Karte ist reine Daten,
// ohne three.js und ohne DOM, damit Kollision, Bots, Licht-Bake und Server dieselbe Quelle nutzen.
import { makeBrush } from './world.js';

// Muster, die der Karten-Shader zeichnet
export const MAT = {
  plain: 0, concrete: 1, ribs: 2, doors: 3, top: 4, wood: 5, hazard: 6, brick: 7, sheet: 8,
  asphalt: 9, steel: 10, sand: 11, glass: 12, grate: 13, dark: 14, paint: 15, lamp: 16,
};

export const COL = {
  red: 0xe04a2f, yellow: 0xf4a81d, blue: 0x2467a8, teal: 0x23a19a, white: 0xeef0ea, plum: 0x7b3b5f,
  concrete: 0xb4b1a8, asphalt: 0x7d858c, crane: 0x2b5fa5, steel: 0x8b98a1, dark: 0x2c343b, wood: 0xb9854f,
  brick: 0xb4573f, roof: 0x5d7f8c, sand: 0xe0bd7c, signal: 0xf4a81d, glass: 0x9fd4e0,
};

const FOOT = { ribs: 'metal', doors: 'metal', top: 'metal', steel: 'metal', sheet: 'metal', grate: 'metal', hazard: 'metal', wood: 'wood', sand: 'sand' };

const BOX = [[0, 1, 2, 3], [7, 6, 5, 4], [0, 4, 5, 1], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 4, 0]]; // unten, oben, Nord, Ost, Süd, West

export function createKit() {
  const solids = [], decor = [], labels = [], pads = [], spawns = [];

  const put = (verts, faces, o = {}) => {
    const mat = o.mat ?? 'plain';
    const b = makeBrush(verts, faces, {
      col: o.col ?? COL.concrete, mats: o.mats ?? null, mat, dir: o.dir ?? 0, cell: o.cell ?? 0.9,
      foot: o.foot ?? FOOT[mat] ?? 'stone', thin: !!o.thin, shade: o.shade ?? 1, ...(o.air ? { air: true } : {}),
    });
    (o.decor ? decor : solids).push(b);
    return b;
  };
  // Quader über Ecken
  const B = (x0, y0, z0, x1, y1, z1, o) => put(
    [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], BOX, o);
  // Gedrehter Quader: Mitte unten, Maße, Drehung in Grad
  const R = (cx, y, cz, sx, sy, sz, deg, o) => {
    const a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
    const p = [[-sx / 2, -sz / 2], [sx / 2, -sz / 2], [sx / 2, sz / 2], [-sx / 2, sz / 2]].map(([u, v]) => [cx + u * c + v * s, cz - u * s + v * c]);
    return put([...p.map(([x, z]) => [x, y, z]), ...p.map(([x, z]) => [x, y + sy, z])], BOX, { dir: deg, ...o });
  };
  // Vieleck (a, y) entlang einer Achse ausziehen: axis 'x' -> a ist z, axis 'z' -> a ist x
  const X = (axis, from, to, poly, o) => {
    const n = poly.length;
    const at = (q, [a, y]) => (axis === 'x' ? [q, y, a] : [a, y, q]);
    const v = [...poly.map((p) => at(from, p)), ...poly.map((p) => at(to, p))];
    const f = [poly.map((_, i) => i), poly.map((_, i) => n + i)];
    for (let i = 0; i < n; i++) f.push([i, (i + 1) % n, n + (i + 1) % n, n + i]);
    return put(v, f, o);
  };
  // Runder Körper, oben anders breit als unten
  const O = (cx, y, cz, r0, r1, h, n, o) => {
    const v = [], f = [[], []];
    for (let i = 0; i < n; i++) { const a = (i + 0.5) / n * Math.PI * 2; v.push([cx + Math.cos(a) * r0, y, cz + Math.sin(a) * r0]); f[0].push(i); }
    for (let i = 0; i < n; i++) { const a = (i + 0.5) / n * Math.PI * 2; v.push([cx + Math.cos(a) * r1, y + h, cz + Math.sin(a) * r1]); f[1].push(n + i); }
    for (let i = 0; i < n; i++) f.push([i, (i + 1) % n, n + (i + 1) % n, n + i]);
    return put(v, f, o);
  };
  // Balken zwischen zwei Punkten, rechteckiger Querschnitt
  const beam = (a, b, w, h, o) => {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d);
    let s = [-d[2], 0, d[0]], sl = Math.hypot(...s);
    if (sl < 1e-3) { s = [1, 0, 0]; sl = 1; }
    s = s.map((x) => x / sl * w / 2);
    const u0 = [d[1] * s[2] - d[2] * s[1], d[2] * s[0] - d[0] * s[2], d[0] * s[1] - d[1] * s[0]], ul = Math.hypot(...u0);
    const u = u0.map((x) => x / ul * h / 2);
    const P = (p, i, j) => [p[0] + s[0] * i + u[0] * j, p[1] + s[1] * i + u[1] * j, p[2] + s[2] * i + u[2] * j];
    return put([P(a, -1, -1), P(a, 1, -1), P(b, 1, -1), P(b, -1, -1), P(a, -1, 1), P(a, 1, 1), P(b, 1, 1), P(b, -1, 1)], BOX, { cell: Math.max(0.9, l / 14), ...o });
  };

  // Container: Mitte, Unterkante, Achse (0 = x, 1 = z), Länge
  const W = 2.5, H = 2.6;
  const C = (x, z, y, axis, col, { len = 12, open = false, text, side = 1, ink } = {}) => {
    const c = COL[col], hx = axis ? W / 2 : len / 2, hz = axis ? len / 2 : W / 2;
    const long = 'ribs', end = 'doors', dir = axis ? 90 : 0;
    if (!open) {
      B(x - hx, y, z - hz, x + hx, y + H, z + hz, {
        col: c, dir, foot: 'metal', cell: 0.87,
        mats: ['dark', 'top', axis ? end : long, axis ? long : end, axis ? end : long, axis ? long : end],
      });
    } else {
      const t = 0.12, o = { col: c, dir, foot: 'metal', cell: 0.87, mat: 'ribs' };
      B(x - hx, y, z - hz, x + hx, y + 0.14, z + hz, { ...o, mat: 'wood', col: COL.wood });
      B(x - hx, y + H - 0.12, z - hz, x + hx, y + H, z + hz, { ...o, mat: 'top' });
      if (axis) { B(x - hx, y + 0.14, z - hz, x - hx + t, y + H - 0.12, z + hz, o); B(x + hx - t, y + 0.14, z - hz, x + hx, y + H - 0.12, z + hz, o); }
      else { B(x - hx, y + 0.14, z - hz, x + hx, y + H - 0.12, z - hz + t, o); B(x - hx, y + 0.14, z + hz - t, x + hx, y + H - 0.12, z + hz, o); }
    }
    if (text) {
      for (const s of side === 2 ? [1, -1] : [side]) {
        labels.push({
          text, x: axis ? x + hx * s : x, y: y + H / 2, z: axis ? z : z + hz * s, yaw: axis ? (s > 0 ? 90 : -90) : (s > 0 ? 0 : 180),
          w: len * 0.86, h: 1.7, ink: ink ?? (col === 'white' ? '#1d4f86' : '#f6f4ec'),
        });
      }
    }
  };

  // Dünne Bohle in Richtung z, y0 ist die Oberkante
  const plank = (x0, y0, z0, x1, z1) => B(x0, y0 - 0.14, z0, x1, y0, z1, { mat: 'wood', col: COL.wood, dir: 90 });
  const crate = (x, z, y, s, deg = 0, col = COL.wood) => R(x, y, z, s, s, s, deg, { mat: 'wood', col, cell: 1.2 });
  // Hängelampe: leuchtet nur im vorberechneten Licht, y ist die Unterkante
  const lamps = [];
  const lamp = (x, y, z, { power = 5, col = 0xffd49a, reach = 13, cable = 0.6 } = {}) => {
    O(x, y + 0.06, z, 0.42, 0.12, 0.26, 8, { decor: true, thin: true, col: COL.dark, cell: 2 });
    O(x, y, z, 0.24, 0.3, 0.07, 8, { decor: true, thin: true, mat: 'lamp', col: 0xfff0d0, cell: 2 });
    if (cable) B(x - 0.02, y + 0.3, z - 0.02, x + 0.02, y + 0.3 + cable, z + 0.02, { decor: true, thin: true, col: COL.dark, cell: 4 });
    lamps.push({ x, y: y - 0.05, z, col, power, reach });
  };
  // Runde Scheibe, senkrecht, Blick nach yaw (Grad, 0 = Süden). d0, d1 = Dicke nach hinten und vorn
  const disc = (x, y, z, yaw, r, d0, d1, o) => {
    const a = yaw * Math.PI / 180, nx = Math.sin(a), nz = Math.cos(a), n = 18, v = [];
    for (const d of [d0, d1]) for (let i = 0; i < n; i++) { const w = i / n * Math.PI * 2; v.push([x + nz * Math.cos(w) * r + nx * d, y + Math.sin(w) * r, z - nx * Math.cos(w) * r + nz * d]); }
    return put(v, [v.slice(0, n).map((_, i) => i), v.slice(0, n).map((_, i) => n + i), ...v.slice(0, n).map((_, i) => [i, (i + 1) % n, n + (i + 1) % n, n + i])], { decor: true, thin: true, mat: 'paint', cell: 3, ...o });
  };
  // Blitzer: Kasten auf einem Pfosten, guckt nach yaw. box = [x0, z0, x1, z1] ist das Messfeld, limit steht in km/h (js/radar.js)
  const radars = [];
  const radar = (x, y, z, yaw, box, limit, { h = 1.6 } = {}) => {
    const a = yaw * Math.PI / 180, nx = Math.sin(a), nz = Math.cos(a), at = (d) => [x + nx * d, z + nz * d];
    B(x - 0.09, y, z - 0.09, x + 0.09, y + h, z + 0.09, { mat: 'steel', col: COL.steel, cell: 2 });
    R(x, y + h, z, 0.66, 1.2, 0.5, yaw, { mat: 'steel', col: 0xa9b1a6, foot: 'metal', cell: 2 });
    R(x, y + h + 1.2, z, 0.76, 0.07, 0.6, yaw, { decor: true, mat: 'steel', col: COL.dark, cell: 2 });
    const [fx, fz] = at(0.25);
    for (const [dy, r, c, m] of [[0.86, 0.21, COL.dark, 'dark'], [0.36, 0.21, COL.dark, 'dark']]) disc(fx, y + h + dy, fz, yaw, r, -0.02, 0.02, { mat: m, col: c });
    disc(fx, y + h + 0.86, fz, yaw, 0.11, 0.02, 0.035, { mat: 'glass', col: 0x7fb4cc }); disc(fx, y + h + 0.36, fz, yaw, 0.15, 0.02, 0.035, { mat: 'lamp', col: 0xd8432a });
    const [lx, lz] = at(0.42);
    radars.push({ x: lx, y: y + h + 0.86, z: lz, box, y0: y - 0.6, y1: y + 6, limit: limit / 3.6 });
  };
  // Startpunkt, Blick zum Punkt (tx, tz)
  const spawn = (x, y, z, tx = 0, tz = 0) => spawns.push({ x, y: y + 0.05, z, yaw: Math.atan2(x - tx, z - tz) });
  return { solids, decor, labels, pads, spawns, lamps, radars, radar, disc, lamp, put, B, R, X, O, beam, C, plank, crate, spawn, CONTAINER_H: H };
}
