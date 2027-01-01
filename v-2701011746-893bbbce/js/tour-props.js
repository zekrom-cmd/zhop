// Der Hafen rund um die Tagestour: Schiffe, Kräne, Kaimauern, Bojen. Alles nur Kulisse (keine Kollision) mit großen Flächen, damit Netz und Licht klein bleiben.
import { COL } from './mapkit.js';
import { WATER, H, frame } from './tour-parts.js';

const wet = WATER - 1, steel = (col, cell = 3) => ({ decor: true, mat: 'steel', col, cell });

// Kulissenteile in eigenen Koordinaten: a = längs, b = quer, Mitte (0, 0)
function tools(kit, F) {
  const T = {
    B: (a0, y0, b0, a1, y1, b1, o) => { const q = F.box(a0, b0, a1, b1); return kit.B(q[0], y0, q[1], q[2], y1, q[3], { decor: true, cell: 3, ...o, dir: (o.dir ?? 0) + (F.even ? 0 : 90) }); },
    O: (a, y, b, r0, r1, h, n, o) => { const [x, z] = F.at(a, b); return kit.O(x, y, z, r0, r1, h, n, { decor: true, cell: 3, ...o }); },
    beam: (p, q, w, h, o) => { const [x0, z0] = F.at(p[0], p[2]), [x1, z1] = F.at(q[0], q[2]); return kit.beam([x0, p[1], z0], [x1, q[1], z1], w, h, { decor: true, cell: 4, ...o }); },
    label: (text, a, y, b, face, w, h, ink = '#fbfaf4') => { const [x, z] = F.at(a, b); kit.labels.push({ text, x, y, z, yaw: F.deg(...face), w, h, ink, big: true }); },
    // Container als ein einziger Kasten
    box: (a, y, b, col, len = 12) => { const e = F.even; T.B(a - len / 2, y, b - 1.22, a + len / 2, y + H, b + 1.22, { col: COL[col], mats: ['dark', 'top', e ? 'ribs' : 'doors', e ? 'doors' : 'ribs', e ? 'ribs' : 'doors', e ? 'doors' : 'ribs'], cell: 3 }); },
  };
  return T;
}
const colour = (r, look) => r.pick(look.boxes);

const THINGS = {
  // Feederschiff mit Decksladung
  ship: { half: [35, 8], make(T, r, look, name) {
    const col = r.pick([look.hull, 0x1d3f5c, 0x24505c, 0x7d3426]), deck = 2.6;
    T.B(-32, wet, -6.5, 24, deck, 6.5, steel(col)); T.B(-32.05, wet, -6.55, 24, WATER + 0.7, 6.55, steel(0x8e2f22));
    for (const [a, b, w] of [[24, 27, 5.6], [27, 30, 4.2], [30, 32.5, 2.4], [32.5, 34, 0.9]]) T.B(a, wet, -w, b, deck + 0.9, w, steel(col));
    T.B(-32, deck, -6.5, 24, deck + 0.9, -6.35, steel(COL.white)); T.B(-32, deck, 6.35, 24, deck + 0.9, 6.5, steel(COL.white));
    for (let i = 0; i < 3; i++) for (let j = 0; j < 4; j++) for (let k = 0, n = r.int(1, 3); k < n; k++) T.box(-12 + i * 12.8, deck + 0.2 + k * H, -4 + j * 2.6, colour(r, look));
    T.B(-29, deck, -5.6, -21.5, deck + 9, 5.6, { mat: 'plain', col: COL.white }); T.B(-28.4, deck + 9, -6.4, -21.2, deck + 11.6, 6.4, { mat: 'plain', col: COL.white }); T.B(-21.3, deck + 9.9, -6, -21.1, deck + 11, 6, { mat: 'glass', col: COL.glass });
    for (let k = 0; k < 3; k++) T.B(-21.55, deck + 1.2 + k * 2.7, -4.6, -21.4, deck + 2.1 + k * 2.7, 4.6, { mat: 'glass', col: 0x5a7c88 });
    T.B(-31.5, deck, -1.6, -29, deck + 12.5, 1.6, steel(COL[look.boxes[0]])); T.B(-31.6, deck + 10.6, -1.7, -28.9, deck + 11.4, 1.7, steel(COL.white));
    T.O(-24.8, deck + 11.6, 0, 0.16, 0.08, 5, 6, steel(COL.white));
    for (const s of [-1, 1]) T.label(name, 14, 1, s * 6.6, [0, s], 15, 2.1);
  } },
  // Portalkran am Kai, Ausleger über dem Wasser
  crane: { half: [9, 26], foot: [-9, -6, 9, 8], make(T, r, look) {
    const c = steel(r.pick([COL.crane, COL.red, COL.yellow]), 4), top = 21;
    T.B(-9, wet, -6, 9, -0.2, 8, { mat: 'concrete', col: COL.concrete }); T.B(-9.1, -0.2, -6.1, 9.1, 0.15, 8.1, { mat: 'hazard', col: COL.signal });
    for (const a of [-7, 7]) { for (const b of [-4.6, 6]) { T.B(a - 0.55, 0.9, b - 0.55, a + 0.55, top, b + 0.55, c); T.B(a - 1.4, 0.15, b - 0.7, a + 1.4, 0.9, b + 0.7, steel(COL.dark)); } T.B(a - 0.45, 9, -4.6, a + 0.45, 10, 6, c); T.beam([a, 10, -4.4], [a, top, 5.8], 0.5, 0.5, c); }
    for (const b of [-4.6, 6]) T.B(-7, top - 1.3, b - 0.5, 7, top, b + 0.5, c);
    for (const a of [-2.2, 2.2]) T.B(a - 0.4, top, -25, a + 0.4, top + 1.3, 15, c);
    for (let b = -24; b < 15; b += 6) T.B(-2.2, top + 0.2, b - 0.2, 2.2, top + 0.7, b + 0.2, c);
    T.B(-3, top + 1.3, 5, 3, top + 4.6, 13, { mat: 'sheet', col: COL.white });
    for (const a of [-1.8, 1.8]) { T.B(a - 0.3, top + 1.3, -4.9, a + 0.3, top + 9, -4.3, c); T.beam([a, top + 8.8, -4.6], [a, top + 1.3, -22], 0.22, 0.22, c); T.beam([a, top + 8.8, -4.6], [a, top + 4.4, 9], 0.22, 0.22, c); }
    T.B(-1.5, top - 3.2, -15, 1.5, top - 0.6, -12.4, { mat: 'glass', col: COL.glass }); T.B(-1.7, top - 0.6, -15.2, 1.7, top, -12.2, c);
    for (const a of [-2.6, 2.6]) T.B(a - 0.05, 8.4, -14.6, a + 0.05, top, -14.5, steel(COL.dark, 6));
    T.B(-6, 7.9, -15.8, 6, 8.4, -13.4, steel(COL.yellow)); T.box(0, 5.3, -14.6, colour(r, look));
  } },
  // Kaimauer mit Lagerhalle, Containern und Laternen
  quay: { half: [22, 10], make(T, r, look) {
    T.B(-21, wet, -9, 21, 0, 9, { mat: 'concrete', col: COL.concrete }); T.B(-21.1, -0.35, -9.1, 21.1, 0.02, -8.6, { mat: 'hazard', col: COL.signal });
    for (let a = -18; a <= 18; a += 6) { T.O(a, 0, -7.9, 0.28, 0.22, 0.5, 8, steel(COL.dark)); T.O(a, 0.5, -7.9, 0.4, 0.34, 0.16, 8, steel(COL.dark)); T.B(a - 0.5, WATER, -9.35, a + 0.5, -0.5, -9, { mat: 'dark', col: COL.dark }); }
    const w = 14; T.B(-20, 0, 0, -20 + w, 6, 8.4, { mat: 'brick', col: COL.brick }); T.B(-20.4, 6, -0.4, -20 + w + 0.4, 6.6, 8.8, { mat: 'sheet', col: COL[look.roof] }); for (const a of [-16.5, -9.5]) T.B(a - 1.7, 0, -0.08, a + 1.7, 4, 0.02, { mat: 'ribs', col: COL[look.roof] });
    for (let i = 0; i < 2; i++) for (let j = 0; j < 3; j++) for (let k = 0, n = r.int(1, 4); k < n; k++) T.box(1.5 + i * 12.6, k * H, 1.4 + j * 2.6, colour(r, look));
    for (const a of [-3.5, 17]) { T.B(a - 0.1, 0, -5.1, a + 0.1, 8, -4.9, steel(COL.steel)); T.B(a - 0.12, 7.9, -7, a + 0.12, 8.05, -4.9, steel(COL.steel)); T.B(a - 0.25, 7.8, -7.2, a + 0.25, 7.95, -6.4, { mat: 'lamp', col: 0xfff0d0 }); }
  } },
  // Schute mit Sand
  barge: { half: [16, 5], make(T, r, look) {
    T.B(-14, wet, -4, 14, WATER + 1.2, 4, steel(look.hull)); T.B(-14.4, WATER + 1.2, -4.3, 14.4, WATER + 1.5, 4.3, steel(COL.dark));
    for (let i = 0; i < 4; i++) T.O(-8.4 + i * 4.8, WATER + 1.4, 0, 3.4, 0.4, r.grid(1.6, 2.6, 0.2), 9, { mat: 'sand', col: COL.sand });
    T.B(11, WATER + 1.5, -2, 13.6, WATER + 4, 2, { mat: 'plain', col: COL.white }); T.B(10.9, WATER + 2.8, -1.8, 11, WATER + 3.6, 1.8, { mat: 'glass', col: COL.glass });
  } },
  // Schlepper
  tug: { half: [9, 4], make(T, r, look) {
    T.B(-7, wet, -2.9, 4.4, WATER + 1.6, 2.9, steel(look.hull)); T.B(4.4, wet, -2.1, 6.4, WATER + 1.9, 2.1, steel(look.hull)); T.B(6.4, wet, -1.1, 7.6, WATER + 2.1, 1.1, steel(look.hull)); T.B(-7.2, WATER + 1.1, -3.1, 4.6, WATER + 1.45, 3.1, { mat: 'dark', col: COL.dark });
    T.B(-2.6, WATER + 1.6, -1.8, 2.6, WATER + 3.9, 1.8, { mat: 'plain', col: COL.white }); T.B(-0.8, WATER + 3.9, -1.5, 2.2, WATER + 6, 1.5, { mat: 'plain', col: COL.white }); T.B(-0.9, WATER + 4.6, -1.6, 2.3, WATER + 5.5, 1.6, { mat: 'glass', col: 0x5a7c88 });
    T.O(-3.8, WATER + 1.6, 0, 0.6, 0.5, 3.6, 9, steel(COL[look.boxes[0]])); T.O(0.6, WATER + 6, 0, 0.08, 0.05, 2.6, 6, steel(COL.white));
    for (const s of [-1, 1]) for (const a of [-5, -2, 1]) T.O(a, WATER + 0.2, s * 3.1, 0.5, 0.5, 0.7, 8, { mat: 'dark', col: COL.dark });
  } },
  // Dalben: Pfahlbündel mit Lampe
  dolphin: { half: [1.6, 1.6], make(T) {
    for (const [a, b] of [[-0.6, -0.4], [0.6, -0.4], [0, 0.6]]) T.O(a, wet, b, 0.34, 0.28, 5.4, 7, { mat: 'wood', col: 0x5f452c });
    T.O(0, WATER + 3.6, 0, 1.15, 1.15, 0.4, 9, steel(COL.white)); T.O(0, WATER + 4.4, 0, 0.16, 0.12, 0.5, 6, { mat: 'lamp', col: 0xfff0d0 });
  } },
};
const NAMES = ['MS WUMMS', 'MS ELBGOLD', 'KATTEGAT', 'MS FRIDA', 'NORDLICHT', 'MS KAROLA', 'BALTIC HOPS', 'TANTE ERNA'];

// free(kasten, abstand) sagt, ob dort die Strecke nicht verläuft. bounds = Grenzen der Strecke
export function scenery(kit, r, look, free, bounds, shore) {
  const taken = [], names = r.mix(NAMES), hits = (q, m) => taken.some((t) => q[0] - m < t[2] && q[2] + m > t[0] && q[1] - m < t[3] && q[3] + m > t[1]);
  // Der Reihe nach das Größte zuerst, jedes möglichst dicht an die Strecke
  const place = (id, near, far, tries = 60) => {
    const { half, foot, make } = THINGS[id];
    let best = null;
    for (let i = 0; i < tries; i++) {
      const F = frame(r.grid(bounds[0] - far, bounds[2] + far, 1), r.grid(bounds[1] - far, bounds[3] + far, 1), r.int(0, 3)), q = F.box(-half[0], -half[1], half[0], half[1]);
      if (!free(q, near) || hits(q, 5)) continue;
      let d = near; while (d < 60 && free(q, d + 3)) d += 3;
      if (!best || d < best.d) best = { d, F, q };
    }
    if (!best) return;
    taken.push(best.q); make(tools(kit, best.F), r, look, names[taken.length % names.length]);
    if (id !== 'dolphin') shore.push(foot ? best.F.box(...foot) : best.q); // Gischt nur dort, wo etwas im Wasser steht
  };
  for (const [id, near, far] of [['ship', 5, 30], ['crane', 5, 24], ['quay', 5, 24], ['ship', 6, 34], ['quay', 6, 30], ['crane', 6, 30], ['barge', 4, 16], ['tug', 4, 12], ['tug', 5, 20]]) place(id, near, far);
  for (let i = 0; i < 9; i++) place('dolphin', 2.5, 4, 12);
}
