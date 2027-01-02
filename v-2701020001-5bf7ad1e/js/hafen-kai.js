// Einrichtung vom Kranplatz: Wasserkante, Schiff, Schute und Pontons. Reine Daten wie js/map.js, aufgerufen von dort.
// Kleinkram ist dünne Deko ohne Kollision. Fest ist nur, was jemanden decken könnte, und das steht am Rand oder dort, wo schon etwas steht.
import { COL } from './mapkit.js';

const INK = '#f6f4ec', TAU = Math.PI * 2;
const P = {
  rope: 0xe6d5a8, weed: 0x35523c, rust: 0x6e5444, bottom: 0xa63a2c, navy: 0x173a5e, sky: 0x7fc0e4, leaf: 0x67a63c, hop: 0x5f8a3c, boot: 0x3f7a35, bun: 0xd9953d, fish: 0x7fa3b8, ice: 0xdff0f5,
  keg: 0xb3bdc2, sack: 0xcfb57f, teak: 0x9b6a3f, wicker: 0xc79f63, foam: 0xfbf8ee, beer: 0xe08f1a, rubber: 0x23292f, pile: 0x6f4c33, seal: 0x66747f,
};

export function kai({ B, X, R, put, labels, dk, m0 }) {
  const thin = (col, o) => ({ decor: true, thin: true, mat: 'paint', cell: 9, col, ...o });
  const back = (col, o) => ({ decor: true, mat: 'plain', cell: 9, col, ...o }); // Deko, auf der etwas aufgemalt ist: verdeckt dessen Rückseite, das spart Ecken
  const hard = (col, o) => ({ mat: 'plain', foot: 'metal', cell: 3, col, ...o });
  const wood = (col = COL.wood, o) => ({ mat: 'wood', foot: 'wood', cell: 3, col, ...o });
  const text = (t, x, y, z, yaw, w, h, ink = INK, o) => labels.push({ text: t, x, y, z, yaw, w, h, ink, ...o });
  const rect = (w, h, u = 0, v = 0) => [[u - w / 2, v], [u + w / 2, v], [u + w / 2, v + h], [u - w / 2, v + h]];
  const gon = (n, r, u = 0, v = 0, a = 0.5) => Array.from({ length: n }, (_, i) => [u + Math.cos((i + a) / n * TAU) * r, v + Math.sin((i + a) / n * TAU) * r]);
  // Eigenes Koordinatensystem für ein Ding: p(u, h, v, Breite, Höhe, Tiefe, Optik), h ist die Unterkante, v zeigt nach vorn (yaw 0 = Süden)
  const thing = (x, y, z, deg = 0) => {
    const a = deg / 360 * TAU, c = Math.cos(a), s = Math.sin(a), pt = (u, h, v) => [x + u * c + v * s, y + h, z - u * s + v * c];
    const p = (u, h, v, su, sh, sv, o) => { const q = pt(u, h, v); return R(q[0], q[1], q[2], su, sh, sv, deg, o); };
    p.pt = pt; return p;
  };
  // Aufgemaltes: ein Vieleck [rechts, hoch] an der Wand, d davor. Kostet nur seine Ecken, die Rückseite steckt in der Wand (deep = wie tief). both = auch von hinten zu sehen
  const flat = (x, y, z, yaw, pts, col, { d = 0.015, both = false, deep = both ? 0.02 : Math.max(0.02, d + 0.01), ...o } = {}) => {
    const pt = thing(x, y, z, yaw).pt, f = pts.map((_, i) => i);
    return put([...pts.map(([u, v]) => pt(u, v, d)), ...pts.map(([u, v]) => pt(u, v, d - deep))], [f, f.map((i) => f.length + i)], thin(col, o));
  };
  // Dasselbe auf dem Boden oder einem Deckel: Punkte [x, z]
  const floor = (y, pts, col, { deep = 0.03, ...o } = {}) => put([...pts.map(([x, z]) => [x, y, z]), ...pts.map(([x, z]) => [x, y - deep, z])], [pts.map((_, i) => i), pts.map((_, i) => pts.length + i)], thin(col, o));
  const strip = (x0, z0, x1, z1, y, col, o) => floor(y, [[x0, z0], [x1, z0], [x1, z1], [x0, z1]], col, o);
  // Stange, Tau, Rohr, Kegel von a nach b mit n Seiten. caps: 1 = Deckel bei b, 2 = beide (feste Körper brauchen beide)
  const rod = (a, b, r, o, n = 3, r1 = r, caps = 0) => {
    const d = a.map((v, k) => b[k] - v), l = Math.hypot(...d), w = d.map((v) => v / l), t = Math.abs(w[1]) > 0.99 ? [1, 0, 0] : [-w[2], 0, w[0]], q = Math.hypot(...t), s = t.map((v) => v / q);
    const u = [w[1] * s[2] - w[2] * s[1], w[2] * s[0] - w[0] * s[2], w[0] * s[1] - w[1] * s[0]], ring = (p, e) => gon(n, e).map(([i, j]) => p.map((v, k) => v + s[k] * i + u[k] * j)), f = [];
    for (let i = 0; i < n; i++) f.push([i, (i + 1) % n, n + (i + 1) % n, n + i]);
    if (caps) f.push(gon(n, 1).map((_, i) => n + i)); if (caps > 1) f.push(gon(n, 1).map((_, i) => i));
    return put([...ring(a, r), ...ring(b, r1)], f, o);
  };
  // Tau mit Durchhang, gibt die Kurve zurück
  const line = (a, b, sag, n = Math.max(2, Math.round(Math.hypot(...a.map((v, k) => b[k] - v)) / 2.7)), r = 0.05, col = P.rope) => {
    const at = (t) => a.map((v, k) => v + (b[k] - v) * t - (k === 1 ? sag * 4 * t * (1 - t) : 0));
    for (let i = 0; i < n; i++) rod(at(i / n), at((i + 1) / n), r, thin(col)); return at;
  };
  // Boot aus einem Stück, Bug nach vorn. k = Boden so viel schmaler als der Rand, pitch hebt den Bug, roll kippt es
  const HULL = [[-0.34, -0.5], [0.34, -0.5], [0.5, -0.02], [0.05, 0.5], [-0.05, 0.5], [-0.5, -0.02]];
  const boat = (x, y, z, { yaw = 0, pitch = 0, roll = 0, l = 3.4, w = 1.4, h = 0.6, k = 0.62, shape = HULL }) => {
    const [cy, sy, cp, sp, cr, sr] = [yaw, pitch, roll].flatMap((d) => [Math.cos(d / 360 * TAU), Math.sin(d / 360 * TAU)]);
    const at = (u, e, v) => { const a = u * cr - e * sr, b = u * sr + e * cr, f = v * cp - b * sp, g = v * sp + b * cp; return [x + a * cy + f * sy, y + g, z - a * sy + f * cy]; };
    const ring = (e, s) => shape.map(([u, v]) => at(u * w * s, e, v * l * s)), n = shape.length, I = shape.map((_, i) => i);
    return { at, layer: (e0, s0, e1, s1, o) => put([...ring(e0, s0), ...ring(e1, s1)], [...I.map((i) => [i, (i + 1) % n, n + (i + 1) % n, n + i]), I.map((i) => n + i), I], o), lid: (e, s, o) => put([...ring(e, s), ...ring(e - 0.02, s)], [I, I.map((i) => n + i)], o), h, k };
  };
  // Rettungsring, plate = Farbe der Scheibe dahinter
  const buoy = (x, y, z, yaw, { r = 0.4, d = 0.05, plate } = {}) => {
    if (plate) flat(x, y, z, yaw, gon(8, r * 1.12), plate, { d: d - 0.015 });
    for (let i = 0; i < 8; i++) { const at = (q, e) => [Math.cos(q / 8 * TAU) * e, Math.sin(q / 8 * TAU) * e]; flat(x, y, z, yaw, [at(i - 0.5, r * 0.56), at(i - 0.5, r), at(i + 0.5, r), at(i + 0.5, r * 0.56)], i % 2 ? COL.red : COL.white, { d }); }
  };
  const coil = (x, y, z, r = 0.55) => [1, 0.78, 0.66, 0.42].forEach((k, i) => floor(y + 0.026 + 0.014 * i, gon(8, r * k, x, z, i * 0.3), i % 2 ? P.teak : P.rope, { deep: 0.014 * i + 0.045 })); // sauber aufgeschossen
  const keg = (x, y, z, col = P.keg, r = 0.34, h = 0.92) => { rod([x, y, z], [x, y + h, z], r, hard(col, { cell: 2 }), 6, r, 2); floor(y + h + 0.014, gon(6, r * 0.7, x, z), COL.dark); };
  const hole = (x, y, z, yaw, r = 0.3, col = COL.steel, d = 0.015) => { flat(x, y, z, yaw, gon(8, r * 1.3), col, { d }); flat(x, y, z, yaw, gon(8, r), COL.glass, { d: d + 0.015, mat: 'glass' }); };

  /* ============================================================ Kaikante */
  for (const [x, z, yaw, w] of [[1, 34, 0, 90], [46, 0, 90, 68], [-44, 0, -90, 68]]) flat(x, -2.7, z, yaw, rect(w, 1.15), P.weed, { cell: 12 });
  for (const [x, z, yaw] of [[46, -11, 90], [46, 25.6, 90]]) { // Leitern
    const p = thing(x, 0, z, yaw); for (const u of [-0.26, 0.26]) { rod(p.pt(u, 0.02, 0.12), p.pt(u, -3, 0.12), 0.05, thin(COL.signal)); rod(p.pt(u, 0.05, 0.14), p.pt(u, 0.05, -0.45), 0.05, thin(COL.signal)); }
    for (let i = 0; i < 6; i++) flat(x, -0.35 - i * 0.4, z, yaw, rect(0.52, 0.07), COL.signal, { d: 0.12 });
  }
  const tyre = (x, y, z, yaw, r = 0.56) => { const p = thing(x, y, z, yaw); rod(p.pt(0, 0, -0.02), p.pt(0, 0, 0.26), r, back(P.rubber, { mat: 'paint' }), 7, r, 2); flat(x, y, z, yaw, gon(7, r * 0.5), 0x454e56, { d: 0.275 }); rod(p.pt(0, r, 0.1), p.pt(0, -y - 0.06, 0.02), 0.03, thin(COL.steel)); };
  for (const z of [-29, -20.5, 5, 18.5]) tyre(46, -1.05, z, 90);
  text('KEIN BADESTRAND', 46, -0.95, -14.6, 90, 6, 1.1); text('KEIN BADESTRAND', -8, 0.013, 32.4, 180, 8, 0.9, INK, { tilt: 90 });

  // Rettungsring am Pfosten
  const rescue = (x, z, yaw, y = 0) => {
    const p = thing(x, y, z, yaw);
    rod(p.pt(0, 0, -0.03), p.pt(0, 1.98, -0.03), 0.06, thin(COL.white)); p(0, 0.93, 0.03, 0.96, 0.96, 0.06, back(COL.blue)); buoy(...p.pt(0, 1.41, 0.06), yaw);
  };
  rescue(-43.55, -22.8, 90); rescue(45.6, -23.4, -90); rescue(-25.4, 33.65, 180);
  // Warnschild: Auto fällt ins Wasser
  const warn = (x, z, yaw) => {
    const p = thing(x, 0, z, yaw), tri = (r) => [[-0.866 * r, -0.5 * r], [0.866 * r, -0.5 * r], [0, r]], turn = (pts, u, v) => pts.map(([a, b]) => [u + a * 0.88 + b * 0.47, v - a * 0.47 + b * 0.88]);
    rod(p.pt(0, 0, -0.045), p.pt(0, 2.75, -0.045), 0.05, thin(COL.steel));
    const at = (d, pts, col, o) => flat(...p.pt(0, 2.25, 0), yaw, pts, col, { d, deep: d + 0.008, ...o });
    at(0.02, tri(0.62), COL.red, { both: true, deep: 0.04 }); at(0.035, tri(0.43), COL.white, { deep: 0.03 });
    at(0.05, turn([[-0.2, -0.05], [0.2, -0.05], [0.2, 0.04], [-0.2, 0.04]], -0.02, 0.02), COL.dark); at(0.05, turn([[-0.13, 0.04], [0.11, 0.04], [0.05, 0.13], [-0.09, 0.13]], -0.02, 0.02), COL.dark);
    at(0.05, [[-0.27, -0.19], [0.27, -0.19], [0.24, -0.13], [-0.24, -0.13]], COL.blue);
    at(0.02, rect(1.16, 0.26, 0, -0.62), COL.white, { both: true, deep: 0.02 }); text('WASSER IST NASS', ...p.pt(0, 1.76, 0.03), yaw, 1.08, 0.2, '#20262c');
  };
  warn(-43.4, -2.3, 90); warn(45.5, 11.5, -90); warn(17.4, 33.6, 180);

  // Festmacherleinen: von den Pollern zum Schiff und zu den Pontons
  for (const [z0, x1, y1, z1, sag] of [[-26, -49.1, 2.55, -31.6, 0.7], [-26, -47.7, 2.5, -19, 0.7], [-9, -47.7, 2.5, -13.2, 0.45], [13, -47.7, 2.5, 8.4, 0.5], [13, -47.7, 2.5, 20.4, 0.7], [29, -47.7, 2.5, 25.8, 0.4], [29, -47.8, 3.5, 30.8, 0.5]]) line([-43.35, 0.42, z0], [x1, y1, z1], sag);
  for (const [z0, z1] of [[-30, -27.9], [-19, -24.2], [-19, -15.6], [7, 0.1], [7, 8.2], [20, 20.4]]) line([45.35, 0.4, z0], [50.3, -0.87, z1], 0.35, 2);
  coil(-42.7, 0, -24.9); coil(-42.9, 0, -10.2); coil(-42.8, 0, 27.7); coil(44.9, 0, -28.5); coil(-18.8, 0, 32.9);

  // Westkai: Säcke und Fässer warten aufs Verladen, daneben der Landstrom
  { const p = thing(-42.8, 0, -12, 5); p(0, 0, 0, 1.6, 0.15, 1.5, wood()); p(0, 0.15, 0, 1.4, 1.05, 1.3, hard(P.hop, { mat: 'sand', foot: 'sand' })); for (const v of [-0.36, 0.36]) p(0, 0.15, v, 1.43, 1.065, 0.09, thin(COL.white)); text('MS HOPFEN', ...p.pt(0.7, 0.68, 0), 95, 1.2, 0.24); } // ein Ballen Hopfen
  keg(-42.9, 0, 9.1); keg(-43.5, 0, 9.5, COL.teal); keg(-42.8, 0, 9.85, COL.red);
  { const p = thing(-43.4, 0, 19.4, 90); p(0, 0, 0, 0.7, 1.25, 0.45, hard(COL.blue)); p(0, 1.25, 0, 0.8, 0.07, 0.55, thin(COL.white, { mat: 'plain' })); flat(...p.pt(0, 0.72, 0.225), 90, [[0.08, 0.3], [-0.14, 0.02], [0.02, 0.02]], COL.signal); flat(...p.pt(0, 0.72, 0.225), 90, [[-0.08, -0.26], [0.14, 0.04], [-0.02, 0.04]], COL.signal); line(p.pt(0.1, 0.3, -0.2), [-47.6, 1.6, 18.6], 1.1, 3, 0.06, COL.dark); }
  flat(-47.6, dk + 0.5, 2.3, 90, rect(1.75, 0.66, 0, -0.33), COL.blue, { mat: 'plain' }); text('BETRETEN NUR', -47.573, dk + 0.65, 2.3, 90, 1.55, 0.26); text('MIT SCHWUNG', -47.573, dk + 0.35, 2.3, 90, 1.55, 0.26); // an der Bordwand, damit es niemanden verdeckt

  // Angelplatz in der Südwestecke. Gefangen: ein Stiefel
  {
    const p = thing(-37.2, 0, 33.1, 0);
    p(-1.5, 0, 0.45, 0.08, 1.75, 0.08, thin(COL.steel)); p(-1.5, 1.1, 0.4, 1.5, 0.62, 0.05, thin(COL.white, { mat: 'plain' })); text('ANGELN', ...p.pt(-1.5, 1.56, 0.37), 180, 1.3, 0.26, '#d0392b'); text('VERBOTEN', ...p.pt(-1.5, 1.27, 0.37), 180, 1.3, 0.26, '#d0392b');
    p(0, 0.4, 0, 0.55, 0.05, 0.48, thin(COL.blue, { mat: 'plain' })); p(0, 0.45, -0.24, 0.55, 0.45, 0.04, thin(COL.blue, { mat: 'plain' })); for (const u of [-0.24, 0.24]) for (const v of [-1, 1]) flat(...p.pt(u, 0, 0), 90, [[v * 0.2, 0], [v * 0.26, 0], [-v * 0.16, 0.4], [-v * 0.22, 0.4]], COL.steel, { both: true });
    rod(p.pt(0.75, -0.02, -0.1), p.pt(0.75, 0.34, -0.1), 0.17, back(COL.white), 6, 0.22, 2); floor(0.355, gon(6, 0.18, ...[p.pt(0.75, 0, 0)[0], p.pt(0, 0, -0.1)[2]]), P.sky); flat(...p.pt(0.78, 0.3, -0.1), 180, [[-0.03, 0], [0.05, 0], [0.16, 0.34], [-0.1, 0.3]], P.fish, { both: true });
    p(-0.7, 0, 0.2, 0.5, 0.26, 0.28, thin(COL.red, { mat: 'plain' }));
    rod(p.pt(0.35, 0, 0.7), p.pt(0.35, 0.75, 0.75), 0.03, thin(COL.steel)); rod(p.pt(0.35, 0.35, 0.1), p.pt(0.45, 2.5, 3.1), 0.022, thin(COL.dark)); rod(p.pt(0.45, 2.5, 3.1), p.pt(0.45, 0.62, 3.1), 0.018, thin(COL.white));
    p(0.45, 0.2, 3.1, 0.18, 0.42, 0.2, thin(P.boot, { mat: 'plain' })); p(0.45, 0.1, 3.2, 0.18, 0.16, 0.42, thin(P.boot, { mat: 'plain' }));
  }
  // Fischkisten: ein Stapel, obenauf Eis und Fisch
  const catches = (x, y, z, deg, n, cols = [COL.blue, COL.white, COL.teal]) => {
    const p = thing(x, y, z, deg);
    for (let i = 0; i < n; i++) p(0, i * 0.27, 0, 0.95, 0.262, 0.62, hard(cols[i % cols.length], { foot: 'wood' }));
    floor(y + n * 0.27 + 0.012, [[-0.4, -0.25], [0.4, -0.25], [0.4, 0.25], [-0.4, 0.25]].map(([u, v]) => { const q = p.pt(u, 0, v); return [q[0], q[2]]; }), P.ice);
    for (const [u, v, a] of [[-0.24, -0.08, 0.1], [0.06, 0.1, -0.06], [0.28, -0.05, 0.05]]) flat(...p.pt(u, n * 0.27, v), deg + 8, [[-0.05, 0], [0.05, 0], [0.16 + a, 0.32], [-0.16 + a, 0.32]], u ? P.fish : 0x55788e, { both: true });
  };
  catches(45.1, 0, 32.6, 80, 3); catches(-43.1, 0, -32.9, 8, 4);

  /* ================================================ Steg mit Fischbude */
  B(28.6, -0.24, 34, 36.6, 0, 38.8, wood(0xb07f4e, { dir: 90, cell: 1.6 }));
  for (const x of [29, 36.2]) for (const z of [35, 38.4]) rod([x, -3.6, z], [x, -0.2, z], 0.17, thin(P.pile, { mat: 'wood' }), 5);
  {
    const wall = { mat: 'wood', foot: 'wood', cell: 2.2, col: COL.white }, x0 = 30.2, x1 = 34, z0 = 36.2, z1 = 38.3;
    B(x0, 0, z0, x1, 1, z0 + 0.12, { ...wall, col: COL.blue, dir: 90 }); B(x0 - 0.1, 1, z0 - 0.3, x1 + 0.1, 1.07, z0 + 0.3, wood());
    B(x0, 0, z1 - 0.12, x1, 2.5, z1, wall); B(x0, 0, z0 + 0.12, x0 + 0.12, 2.5, z1 - 0.12, wall); B(x1 - 0.12, 0, z0 + 0.12, x1, 2.5, z0 + 0.95, wall); // hinten rechts ist die Tür
    B(x0 - 0.3, 2.5, z0 - 0.3, x1 + 0.3, 2.64, z1 + 0.2, hard(COL.blue));
    // Markise, Schild und das größte Fischbrötchen der Stadt
    X('x', x0 - 0.2, x1 + 0.2, [[35.9, 2.6], [35.9, 2.55], [34.5, 2.1], [34.5, 2.15]], hard(COL.red));
    for (let i = 0; i < 8; i++) {
      const a = x0 - 0.2 + i * 0.525, b = a + 0.525, col = i % 2 ? COL.white : COL.red; flat((a + b) / 2, 1.9, 34.5, 180, [[-0.26, 0.24], [0.26, 0.24], [0.18, 0], [-0.18, 0]], col, { both: true });
      if (i % 2) for (const [y, e] of [[0.014, 1], [-0.064, -1]]) { const q = (d) => [[a, 2.6 + y - d, 35.9], [b, 2.6 + y - d, 35.9], [b, 2.15 + y - d, 34.5], [a, 2.15 + y - d, 34.5]]; put([...q(0), ...q(e * 0.03)], [[0, 1, 2, 3], [4, 5, 6, 7]], thin(COL.white)); }
    }
    B(x0, 2.64, z0 - 0.28, x1, 3.3, z0 - 0.18, hard(P.navy)); text('FISCHBRÖTCHEN', (x0 + x1) / 2, 2.97, z0 - 0.28, 180, 3.6, 0.56);
    const mid = 32.1, I = gon(8, 1).map((_, i) => i), bun = (y, s0, h, s1, o) => { const ring = (e, s) => gon(8, s, 0, 0).map(([a, b]) => [mid + a, e, 37.35 + b * 0.5]); put([...ring(y, s0), ...ring(y + h, s1)], [...I.map((i) => [i, (i + 1) % 8, 8 + (i + 1) % 8, 8 + i]), I.map((i) => 8 + i), I], o); };
    B(mid - 0.8, 2.64, 37.05, mid + 0.8, 3.25, 37.65, hard(COL.blue)); bun(3.25, 1.2, 0.3, 1.4, hard(P.bun)); bun(3.55, 1.6, 0.08, 1.52, hard(P.leaf)); bun(3.88, 1.42, 0.48, 0.85, hard(P.bun));
    X('z', 36.95, 37.75, [[29.8, 3.76], [30.6, 3.63], [33.3, 3.66], [33.3, 3.86], [30.6, 3.95]], hard(P.fish)); for (const s of [-1, 1]) flat(33.2, 3.76, 37.35, 180, [[0, 0], [-0.85, 0], [-1.2, s * 0.48]], P.fish, { both: true });
    flat(30.5, 3.81, 36.95, 180, gon(6, 0.1), P.foam); flat(30.5, 3.81, 36.95, 180, gon(5, 0.05), COL.dark, { d: 0.03 });
    // Innen: Tafel, Regal, Senf und Ketchup auf dem Tresen
    flat(mid, 1.45, z1 - 0.12, 180, rect(2.7, 0.62), COL.dark); text('FRISCH VON GESTERN', mid, 1.76, z1 - 0.135, 180, 2.5, 0.36, '#f4e9c8');
    B(x0 + 0.12, 0, z1 - 0.6, x1 - 1.1, 0.95, z1 - 0.12, hard(P.keg)); for (const [x, c] of [[30.7, COL.red], [30.95, COL.signal], [33.4, COL.leaf]]) rod([x, 1.05, 36.2], [x, 1.36, 36.2], 0.07, back(c), 5, 0.045, 2);
    // Stehtisch mit Bier
    for (const [x, z] of [[29.3, 35.2], [36, 35.4]]) { rod([x, 0, z], [x, 1.06, z], 0.09, hard(COL.steel), 4, 0.06, 2); rod([x, 1.06, z], [x, 1.12, z], 0.42, wood(COL.wood), 7, 0.42, 2); rod([x + 0.12, 1.12, z], [x + 0.12, 1.34, z], 0.088, back(P.beer), 5); rod([x + 0.12, 1.34, z], [x + 0.12, 1.42, z], 0.1, back(P.foam), 5, 0.08, 2); }
  }

  /* ================================================================ Schiff */
  const E = -47.6; // Bordwand zum Kai
  flat(E, -2.8, 2.5, 90, rect(57, 1.35), P.bottom, { cell: 7 }); flat(E, 1.98, 2.5, 90, rect(57, 0.13), COL.white, { cell: 7 });
  { const p = thing(E, 0, -26, 105.18); flat(...p.pt(6.3, -2.8, 0), 105.18, rect(12.6, 1.35), P.bottom, { cell: 7 }); flat(...p.pt(7.1, 1.98, 0), 105.18, rect(14.2, 0.13), COL.white, { cell: 7 }); }
  for (const z of [-11.8, -8.6, -5.4, -2.2, 1, 10.6, 13.8, 17, 27.8]) hole(E, 1.1, z, 90, 0.25, COL.white);
  for (const [i, z] of [-24.8, -10.2, -7, -0.6, 2.7, 9, 12.3, 19.4, 29.3].entries()) flat(E, 1.96, z, 90, [[-0.07, 0], [0.07, 0], [0.02, -0.8 - (i * 5 % 4) * 0.4]], P.rust, { d: 0.022 }); // Rostnasen
  // Anker am Bug
  {
    const p = thing(-49.55, 0, -33.2, 105.18), steel = thin(P.keg, { mat: 'plain' }); flat(...p.pt(0, 1.55, 0), 105.18, gon(8, 0.42), COL.dark, { d: 0.02 }); p(0, -0.5, 0.12, 0.2, 2, 0.16, steel); p(0, 0.95, 0.14, 0.9, 0.14, 0.14, steel); p(0, -0.62, 0.12, 1.5, 0.28, 0.24, steel);
    for (const s of [-1, 1]) flat(...p.pt(s * 0.66, -0.4, 0.14), 105.18, [[-0.16, 0], [0.16, 0], [s * 0.26, 0.8]], P.keg, { d: 0.1, both: true });
  }
  // Gangways mit Handlauf
  for (const z of [-15.8, 5.6, 23.2]) for (const s of [-1.46, 1.46]) {
    const at = (x, h) => [x, (-41.6 - x) * 0.4 + h, z + s];
    for (const x of [-42.3, -47.5]) rod(at(x, 0), at(x, 0.98), 0.035, thin(COL.white)); rod(at(-42.1, 0.98), at(-47.6, 0.98), 0.05, thin(COL.white));
  }
  // Teakholz auf dem Schanzkleid
  const teak = (x0, z0, x1, z1, y) => strip(x0, z0, x1, z1, y + 0.013, P.teak, { cell: 8 });
  teak(-61, -26, -60.7, 31, dk + 1.1); teak(-60.7, 30.7, -47.6, 31, dk + 1.1); for (const [a, b] of [[-26, -18], [-13.6, 3.4], [7.8, 21], [25.4, 30.7]]) teak(-47.9, a, E, b, dk + 1);
  // Vorschiff: Ankerwinde, Poller, Lüfter, Reling, Flaggenstock
  {
    const p = thing(-54.3, dk, -36, 0), g = hard(COL.teal);
    p(0, 0, 0, 1.5, 0.85, 0.9, g); for (const s of [-1, 1]) { rod(p.pt(s * 0.75, 0.5, 0), p.pt(s * 1.25, 0.5, 0), 0.42, hard(COL.dark), 6, 0.42, 2); flat(...p.pt(s * 1.25, 0.5, 0), s * 90, gon(6, 0.2), COL.signal); rod(p.pt(s * 1, 0.85, -0.1), p.pt(s * 2.1, 0.05, -1.9), 0.06, thin(COL.steel)); }
    for (const [x, z] of [[-57.6, -30.6], [-51, -30.6]]) for (const d of [-0.4, 0.4]) rod([x, dk, z + d], [x, dk + 0.55, z + d], 0.2, hard(COL.dark), 5, 0.25, 2);
    for (const s of [-1, 1]) { const at = (t, h) => [-54.3 + s * (6.5 - 3.8 * t), dk + h, -26.2 - 13.6 * t]; for (let i = 0; i <= 4; i++) rod(at(i / 4, 0), at(i / 4, 1), 0.035, thin(COL.white)); rod(at(0, 1), at(1, 1), 0.045, thin(COL.white)); }
    for (const [x, c] of [[-57.4, 0x3fae52], [-51.2, COL.red]]) thing(x, dk, -39.6)(0, 0.4, 0, 0.3, 0.36, 0.3, thin(c, { mat: 'plain' }));
    rod([-54.3, dk, -39.6], [-54.3, dk + 1.7, -39.6], 0.05, thin(COL.white), 4);
  }
  for (const x of [-59.6, -49]) { // Lüfter
    const p = thing(x, dk, -26.9, 180), o = thin(COL.white, { mat: 'plain' }), mouth = gon(6, 0.29).map(([u, v]) => p.pt(u, 1.18 + v * 0.98, 0.32 - v * 0.33)); rod(p.pt(0, 0, 0), p.pt(0, 1, 0), 0.17, o, 4); rod(p.pt(0, 1, -0.2), p.pt(0, 1.17, 0.3), 0.22, o, 6, 0.38, 2);
    put([...mouth, ...mouth.map(([a, b, c]) => [a, b - 0.01, c - 0.03])], [[0, 1, 2, 3, 4, 5], [6, 7, 8, 9, 10, 11]], thin(0x5e2a24));
  }
  // Luken: Riegel, Fugen, Vaterschaft
  for (const [a, b] of [[-21, -8], [-4, 9]]) {
    for (let z = a + 1.3; z < b; z += 2.6) { flat(-51, dk + 0.72, z, 90, rect(0.16, 0.34), COL.steel, { d: 0.03 }); if (z + 1.3 < b - 0.1) strip(-57.6, z + 1.27, -51, z + 1.33, dk + 1.113, 0x4a2038); }
  }
  text('LUKE, ICH BIN DEIN DECKEL', -51, dk + 0.36, 2.5, 90, 8, 0.56);
  // Bordkran: Winde am Mast, am Haken schwebt eine Palette Fässer über der Kaikante
  thing(-55.4, dk, -6)(0, 0, 0, 1.2, 0.9, 0.9, hard(COL.dark)); rod([-55.4, dk + 0.62, -5.48], [-55.4, dk + 0.62, -6.52], 0.4, hard(COL.signal), 7, 0.4, 2);
  {
    const x = -45.4, z = 0.4, y = 5.9; rod([-54.3, 15.2, -6], [x, 16.7, z], 0.035, thin(COL.dark)); rod([x, 16.2, z], [x, y + 2.7, z], 0.04, thin(COL.dark)); rod([x, y + 2.2, z], [x, y + 2.75, z], 0.22, hard(COL.signal), 6, 0.3, 2);
    B(x - 0.95, y - 0.16, z - 0.95, x + 0.95, y, z + 0.95, wood()); for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) rod([x + u * 0.92, y - 0.1, z + v * 0.92], [x, y + 2.25, z], 0.03, thin(COL.dark));
    for (const [u, v, c] of [[-0.42, -0.42, P.keg], [0.42, -0.42, COL.teal], [0.42, 0.42, P.keg], [-0.42, 0.42, COL.red]]) keg(x + u, y, z + v, c, 0.4, 0.95);
  }
  // Rettungsboot: Vom Containerstapel übers Boot auf die Brücke
  {
    const b = boat(-48.55, 5.2, 18.5, { l: 5.2, w: 1.7, h: 0.95, shape: [[-0.5, -0.28], [-0.12, -0.5], [0.12, -0.5], [0.5, -0.28], [0.5, 0.28], [0.12, 0.5], [-0.12, 0.5], [-0.5, 0.28]] });
    b.layer(0, 0.55, 0.95, 1, hard(COL.red)); b.layer(0.95, 1.06, 1.15, 0.86, hard(COL.white, { foot: 'stone' })); text('FAST DICHT', -47.87, 5.7, 18.5, 90, 2.5, 0.42, INK, { tilt: -21 });
    for (const z of [16.7, 20.3]) { rod([-49.75, dk + 2.6, z], [-49.75, 7, z], 0.07, thin(COL.white), 4); rod([-49.75, 7, z], [-48.5, 7.5, z], 0.07, thin(COL.white), 4); rod([-48.55, 7.45, z], [-48.55, 6.3, z], 0.03, thin(COL.dark)); }
  }
  // Deckshaus: Türen, Bullaugen, Namensbrett
  const door = (x, z, yaw, col) => { flat(x, dk + 0.12, z, yaw, rect(1.06, 2.06), COL.steel); flat(x, dk + 0.18, z, yaw, rect(0.9, 1.92), col, { d: 0.03, mat: 'plain' }); hole(x, dk + 1.62, z, yaw, 0.19, COL.steel, 0.045); flat(x, dk + 0.98, z, yaw, rect(0.2, 0.06, 0.28), COL.white, { d: 0.05 }); };
  door(-54.4, 14, 180, COL.teal); door(-49.6, 26, 90, COL.blue);
  flat(-54.4, dk + 2.2, 14, 180, rect(2.3, 0.34), P.navy); text('KAPITÄN SCHLÄFT', -54.4, dk + 2.37, 13.985, 180, 2.1, 0.27);
  for (const x of [-57.1, -52.1]) hole(x, dk + 1.6, 14, 180, 0.32); for (const z of [15.4, 17.4, 19.4, 21.4]) hole(-49.6, dk + 1.6, z, 90, 0.28);
  flat(-54.6, dk + 2.72, 16.4, 180, rect(4.6, 0.72), P.navy); text('MS HOPFEN', -54.6, dk + 3.08, 16.385, 180, 4.2, 0.6);
  buoy(-50.4, dk + 1.6, 14, 180, { plate: P.navy }); buoy(-47.9, dk + 0.52, -10.6, -90, { plate: P.navy }); buoy(E, dk + 0.52, 10.4, 90, { plate: P.navy }); buoy(-60.7, dk + 0.55, -1.5, 90, { plate: P.navy });
  // Fässer vor der Kombüse
  keg(-56.2, dk, 13.5, COL.teal); keg(-55.5, dk, 13.55); keg(-55.85, dk + 0.92, 13.52, COL.red);
  // Schornstein mit Hauswappen, davor der Radarmast
  for (const [x, z, yaw] of [[-52.8, 23.5, 90], [-54.6, 22, 180]]) {
    flat(x, 7.86, z, yaw, rect(0.36, 0.62, 0.55, 0.14), COL.white); flat(x, 7.86, z, yaw, rect(0.18, 0.38, 0.53, 0.26), COL.red, { d: 0.03 });
    flat(x, 7.86, z, yaw, rect(0.86, 0.98), P.beer, { d: 0.045 }); for (const u of [-0.42, 0, 0.42]) flat(x, 7.86, z, yaw, gon(7, 0.27, u, 1.02), P.foam, { d: 0.06 + (u ? 0 : 0.012) }); for (const u of [-0.2, 0.16]) flat(x, 7.86, z, yaw, rect(0.1, 0.6, u, 0.14), 0xf3bd5e, { d: 0.06 });
  }
  { const p = thing(-57.7, dk + 5.2, 20.6, 25); rod(p.pt(0, 0, 0), p.pt(0, 2.9, 0), 0.085, thin(COL.white), 5); p(0, 1.6, -0.3, 0.34, 0.24, 0.6, thin(COL.dark)); p(0, 1.86, -0.4, 1.9, 0.18, 0.16, thin(COL.white, { mat: 'plain' })); for (const u of [-0.6, 0.6]) rod(p.pt(u * 0.1, 2.3, 0), p.pt(u, 3.4, 0), 0.025, thin(COL.dark)); }
  // Über die Toppen geflaggt, nachts hängt hier die Lichterkette
  for (const [a, b, sag, n, m] of [[[-54.18, 4, -39.6], [-54.18, 15, -6], 2.2, 4, 20], [[-54.18, 15, -6], [-54.48, 11.2, 22], 2.4, 4, 16]]) {
    const at = line(a, b, sag, n, 0.022, COL.white), c = [COL.red, COL.white, COL.blue, COL.signal, COL.teal];
    for (let i = 1; i < m; i++) { const [p, q] = [at((i - 0.27) / m), at((i + 0.27) / m)], y = Math.min(p[1], q[1]) - 0.52; put([p, q, [p[0], y, (p[2] + q[2]) / 2], ...[p, q].map(([x, v, z]) => [x - 0.02, v, z]), [p[0] - 0.02, y, (p[2] + q[2]) / 2]], [[0, 1, 2], [3, 4, 5]], thin(c[i % 5])); }
  }
  // Achterdeck: Wäsche und ein Liegestuhl
  {
    const z0 = 27.6, z1 = 30.8, x = -49.3; rod([x, dk, z1], [x, 5.3, z1], 0.05, thin(COL.white), 4); line([x, 5.25, z1], [x, 5, z0], 0.1, 1, 0.018, COL.white);
    const cloth = (z, pts, col) => flat(x, 5.1, z, 90, pts, col, { d: 0.01, both: true });
    cloth(30.1, [[-0.3, 0], [-0.26, -0.75], [0.26, -0.75], [0.3, 0]], COL.red); for (const s of [-1, 1]) cloth(30.1, [[s * 0.28, 0], [s * 0.52, -0.22], [s * 0.42, -0.36], [s * 0.27, -0.2]], COL.red);
    cloth(29.1, [[-0.28, 0], [0.28, 0], [0.29, -0.3], [-0.29, -0.3]], COL.white); for (const s of [-1, 1]) cloth(29.1, [[0, -0.3], [s * 0.29, -0.3], [s * 0.26, -0.85], [s * 0.05, -0.85]], COL.white);
    for (const [u, c] of [[28.5, COL.blue], [28.15, COL.blue]]) cloth(u, [[-0.07, 0], [0.07, 0], [0.09, -0.42], [-0.16, -0.42]], c);
    const p = thing(-52.4, dk, 29.3, 20); for (const s of [-0.3, 0.3]) { rod(p.pt(s, 0.02, 0.75), p.pt(s, 0.95, -0.55), 0.03, thin(COL.wood)); rod(p.pt(s, 0, -0.5), p.pt(s, 0.55, 0.3), 0.03, thin(COL.wood)); } put([p.pt(-0.28, 0.3, 0.4), p.pt(0.28, 0.3, 0.4), p.pt(0.28, 0.93, -0.5), p.pt(-0.28, 0.93, -0.5), p.pt(-0.28, 0.28, 0.4), p.pt(0.28, 0.28, 0.4), p.pt(0.28, 0.91, -0.5), p.pt(-0.28, 0.91, -0.5)], [[0, 1, 2, 3], [4, 5, 6, 7]], thin(COL.teal));
    thing(-51.3, dk, 29.7, -12)(0, 0, 0, 0.5, 0.36, 0.36, thin(COL.red, { mat: 'plain' }));
  }

  /* =============================================================== Pontons */
  for (const z of [-26, -14, -2, 22]) { rod([49.55, -3.2, z + 2.2], [49.55, 0.8, z + 2.2], 0.15, thin(P.pile, { mat: 'wood' }), 5); rod([49.55, 0.8, z + 2.2], [49.55, 1.05, z + 2.2], 0.17, thin(COL.white), 5, 4e-5, 2); }
  coil(50.8, -0.9, -24.4); catches(50.8, -0.9, -12.3, 92, 4); catches(50.9, -0.9, -13.5, 84, 2, [COL.white, COL.blue]);
  { // Strandkorb
    const p = thing(51.1, -0.9, -0.3, -150), w = hard(P.wicker, { foot: 'wood', mat: 'wood', cell: 2 });
    p(0, 0, 0, 1.3, 0.42, 0.8, w); p(0, 0.42, -0.38, 1.3, 1.2, 0.14, w); p(0, 0.42, 0.06, 1.1, 0.12, 0.66, thin(COL.blue, { mat: 'plain' })); p(0, 1.6, -0.02, 1.36, 0.1, 0.88, thin(P.wicker, { mat: 'wood' })); p(0, 1.34, 0.4, 1.36, 0.26, 0.05, thin(COL.white, { mat: 'plain' }));
    for (const s of [-0.62, 0.62]) p(s, 0.42, -0.1, 0.08, 1.18, 0.58, back(P.wicker, { mat: 'wood' })); for (const u of [-0.36, 0, 0.36]) flat(...p.pt(u, 0.55, -0.31), -150, rect(0.2, 1), COL.blue); flat(...p.pt(0, 1.34, 0.425), -150, rect(1.36, 0.08), COL.blue);
  }
  { // Eine Robbe hat Pause
    const p = thing(53.6, -0.9, -15.6, -40), S = [[0.09, -0.95, 0.06], [0.2, -0.45, 0.19], [0.27, 0.05, 0.27], [0.36, 0.45, 0.21], [0.56, 0.68, 0.17], [0.56, 0.92, 0.09]], o = back(P.seal);
    for (let i = 0; i < 5; i++) rod(p.pt(0, S[i][0], S[i][1]), p.pt(0, S[i + 1][0], S[i + 1][1]), S[i][2], o, 5, S[i + 1][2], 2); for (const s of [-1, 1]) { for (const q of [[[0.18, 0.42], [0.18, 0.2], [0.52, 0.12], [0.5, 0.26]], [[0.02, -0.9], [0.1, -0.86], [0.3, -1.16], [0.1, -1.24]]]) floor(-0.84, q.map(([u, v]) => { const w = p.pt(u * s, 0, v); return [w[0], w[2]]; }), P.seal, { deep: 0.1 }); flat(...p.pt(s * 0.09, 0.6, 0.8), -40 + s * 50, gon(4, 0.035), COL.dark, { d: 0.06 }); }
  }

  /* =========================================================== Schute „Malz“ */
  for (const s of [-1, 1]) flat(m0 + s * 8.2, -0.42, 0.5, s * 90, rect(95, 0.14), COL.white, { cell: 14 });
  { // Der Schiffer hat sein Auto dabei
    const p = thing(m0 - 0.4, -0.1, 42.6, -90), box = (a, b, o) => put([...a, ...b].map((q) => p.pt(...q)), [[0, 1, 2, 3], [7, 6, 5, 4], [0, 4, 5, 1], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 4, 0]], o), ring = (h, u, v0, v1, h1 = h) => [[-u, h, v0], [u, h, v0], [u, h1, v1], [-u, h1, v1]];
    box(ring(0.25, 0.78, -1.7, 1.7), ring(0.86, 0.78, -1.7, 1.7, 0.74), hard(COL.teal)); box(ring(0.78, 0.72, -1.6, 0.72), ring(1.4, 0.6, -1.35, 0.15), hard(0x1d3346)); p(0, 1.4, -0.6, 1.24, 0.05, 1.54, thin(COL.teal, { mat: 'plain' }));
    for (const v of [-1.05, 1.05]) { rod(p.pt(-0.7, 0.3, v), p.pt(-0.82, 0.3, v), 0.32, back(P.rubber, { mat: 'paint' }), 8, 0.32, 2); flat(...p.pt(-0.82, 0.3, v), 180, gon(6, 0.17), COL.white); }
    for (const u of [-0.5, 0.5]) { flat(...p.pt(u, 0.6, 1.7), -90, gon(6, 0.13), P.foam); flat(...p.pt(u, 0.62, -1.7), 90, rect(0.22, 0.12), COL.red); }
  }
  for (const [x, c] of [[4.72, COL.blue], [-4.72, COL.signal]]) { // Surfbretter lehnen am Steuerhaus
    const q = [[-0.2, 0], [0.2, 0], [0.27, 1.5], [0, 2.4], [-0.27, 1.5]], at = (d) => q.map(([u, t]) => [m0 + x + u, -0.1 + t * 0.985, 43.12 + t * 0.17 + d]); put([...at(0), ...at(0.06)], [[0, 1, 6, 5], [1, 2, 7, 6], [2, 3, 8, 7], [3, 4, 9, 8], [4, 0, 5, 9], [4, 3, 2, 1, 0], [5, 6, 7, 8, 9]], thin(c, { mat: 'plain' }));
  }
  { // Landeplatz für alle, die über das Ende der Rampe hinausschießen
    const z = 35, y = -0.085; for (let i = 0; i < 10; i++) { const at = (q, e) => [m0 + Math.cos(q / 10 * TAU) * e, z + Math.sin(q / 10 * TAU) * e]; floor(y, [at(i, 2.5), at(i + 1, 2.5), at(i + 1, 2.1), at(i, 2.1)], COL.white); }
    for (const s of [-1, 1]) strip(m0 + s * 0.8 - 0.22, z - 1.2, m0 + s * 0.8 + 0.22, z + 1.2, y, COL.white); strip(m0 - 0.58, z - 0.22, m0 + 0.58, z + 0.22, y, COL.white);
  }
  { // Steuerhaus: Blumenkasten und Schüssel, vorn die Ankerwinde
    for (const s of [-1, 1]) { const x = m0 + s * 3.4; B(x - 0.9, 0.75, 43.36, x + 0.9, 0.98, 43.6, thin(COL.wood, { mat: 'wood' })); B(x - 0.82, 0.98, 43.4, x + 0.82, 1.14, 43.56, back(P.leaf)); for (const u of [-0.55, 0, 0.55]) flat(x + u, 1.12, 43.4, 180, gon(5, 0.13), COL.red); }
    rod([m0 - 3.4, 2.95, 46.6], [m0 - 3.4, 3.7, 46.6], 0.05, thin(COL.steel), 4); rod([m0 - 3.42, 3.75, 46.65], [m0 - 3.3, 3.85, 46.35], 0.2, thin(COL.white, { mat: 'plain' }), 8, 0.52, 2);
    const p = thing(m0, 0.5, -49.4); p(0, 0, 0, 1, 0.75, 0.8, hard(COL.blue)); rod(p.pt(-1.2, 0.42, 0), p.pt(1.2, 0.42, 0), 0.36, hard(COL.dark), 6, 0.36, 2); for (const s of [-1, 1]) rod([m0 + s * 7.6, -0.1, 31.6], [m0 + s * 7.6, 0.45, 31.6], 0.2, hard(COL.dark), 6, 0.26, 2);
  }

  /* ============================================================== Im Wasser */
  { // Bootsverleih. Das einzige Boot ist gerade unterwegs, nach unten
    const b = boat(-31.4, -2.75, 38, { yaw: 38, pitch: 31, roll: -14, l: 5.2, w: 2 }); b.layer(0, 0.62, 0.62, 1, back(COL.white)); b.layer(0.62, 1.05, 0.72, 1.05, back(COL.blue)); b.lid(0.735, 0.86, thin(P.teak, { mat: 'wood' }));
    for (const v of [0.4, 1.35]) put([0.75, 0.73].flatMap((e) => [[-0.8, v], [0.8, v], [0.7, v + 0.3], [-0.7, v + 0.3]].map(([u, w]) => b.at(u * (1.25 - v * 0.42), e, w))), [[0, 1, 2, 3], [4, 5, 6, 7]], thin(COL.white));
    const p = thing(-31.6, 0, 33.6, 180); for (const u of [-0.75, 0.75]) rod(p.pt(u, 0, -0.03), p.pt(u, 1.75, -0.03), 0.045, thin(COL.steel)); p(0, 1.15, 0.02, 1.9, 0.5, 0.05, thin(COL.blue, { mat: 'plain' })); text('BOOTSVERLEIH', ...p.pt(0, 1.4, 0.05), 180, 1.7, 0.34); line(p.pt(0.75, 0.5, 0), b.at(0, 0.8, 2.5), 0.3, 2, 0.03);
  }
  flat(-9, -2.6, 42, 62, [[-0.75, 0], [0.7, 0], [0.75, 0.6], [0.5, 1.25], [0.15, 1.05]], 0x4b5862, { both: true }); // Badegast
  const mark = (x, z, col, top, tilt) => { const a = [x, -2.5, z], at = (h) => [x + tilt * h, -2.5 + h, z + tilt * 0.6 * h]; rod(a, at(0.8), 0.8, thin(col, { mat: 'plain' }), 6, 0.72, 2); rod(at(0.8), at(2.4), 0.42, thin(col, { mat: 'plain' }), 4, 0.14); rod(at(1.5), at(1.8), 0.35, thin(COL.white), 4, 0.29); top ? rod(at(2.4), at(3), 0.32, thin(col, { mat: 'plain' }), 4, 0.02) : rod(at(2.4), at(2.9), 0.24, thin(col, { mat: 'plain' }), 4, 0.24, 1); };
  mark(21, 49, COL.red, false, 0.09); mark(-24, 54, 0x3fae52, true, -0.07);
  for (const [x, z] of [[12.5, 40]]) { for (const [u, v] of [[-0.3, 0.2], [0.34, 0.16], [0, -0.34]]) rod([x + u * 2.2, -3.2, z + v * 2.2], [x + u, 1.5, z + v], 0.2, thin(P.pile, { mat: 'wood' }), 5, 0.17, 2); rod([x, 0.75, z], [x, 1.05, z], 0.58, thin(COL.dark), 6); } // Dalben
  { // Der Kutter holt Nachschub für die Bude
    const b = boat(16, -3, 72, { yaw: 68, roll: -3, l: 12.5, w: 4.2 }), plain = (c) => thin(c, { mat: 'plain' });
    const box = (u, e0, e1, v0, v1, o) => put([e0, e1].flatMap((e) => [[-u, v0], [u, v0], [u, v1], [-u, v1]].map(([a, v]) => b.at(a, e, v))), [[7, 6, 5, 4], [0, 4, 5, 1], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 4, 0]], o);
    b.layer(0, 0.7, 2, 1, plain(COL.blue)); b.layer(2, 1.03, 2.35, 1.03, plain(COL.white)); b.lid(2.37, 0.88, thin(P.teak, { mat: 'wood' }));
    box(1.15, 2.3, 4.7, -3.7, -1.2, plain(COL.white)); box(1.18, 3.55, 4.35, -3.73, -1.17, thin(COL.glass, { mat: 'glass', cell: 2 })); box(1.35, 4.7, 4.9, -3.9, -0.8, plain(COL.red));
    rod(b.at(0, 2.3, 0.2), b.at(0, 9, 0.2), 0.1, thin(COL.wood)); for (const u of [-1, 1]) rod(b.at(0, 3.2, 0.3), b.at(u * 3.6, 7.6, 0.8), 0.08, thin(COL.wood));
    for (const u of [-1, 1]) put([0, 0.03].flatMap((d) => [b.at(u * 3.5, 7.5, 0.8 + d), b.at(u * 3.9, 3, 1.6 + d), b.at(u * 2.4, 3.2, -0.3 + d)]), [[0, 1, 2], [3, 4, 5]], thin(P.rust));
  }
  for (const [x, z, yaw, c] of [[-86, 118, 70, COL.red], [-14, 170, -80, COL.blue]]) { // Segler
    const b = boat(x, -2.5, z, { yaw, l: 9, w: 2.8 }); b.layer(0, 0.7, 1.3, 1, thin(COL.white, { mat: 'plain' })); rod(b.at(0, 1.3, 0.4), b.at(0, 12.5, 0.4), 0.09, thin(COL.wood), 3);
    for (const [q, k] of [[[[0, 2, 0.1], [0, 2, -4], [0, 12, 0.2]], COL.white], [[[0, 1.8, 0.8], [0, 1.8, 4.2], [0, 10.5, 0.7]], c]]) put([...q.map((e) => b.at(0.02, e[1], e[2])), ...q.map((e) => b.at(-0.02, e[1], e[2]))], [[0, 1, 2], [3, 4, 5]], thin(k));
  }
}
