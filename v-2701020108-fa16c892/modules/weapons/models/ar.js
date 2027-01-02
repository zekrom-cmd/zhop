// Niethammer: Druckluft-Niethammer aus dem Schiffbau, umgebaut zum Sturmgewehr.
import { THREE, clamp, lerp } from '../../../js/lib.js';
import { Part, PAL, SURF, node } from '../kit.js';

const V3 = (x, y, z) => new THREE.Vector3(x, y, z), RAD = Math.PI / 180;
const BORE = 0.08;       // Laufachse über der Handfläche
// PAL.yellow als reiner Lack kippt in der Sonne ins Pfirsichfarbene und im Schatten ins Oliv. Metallanteil und ein Hauch Leuchten halten den Ton.
const GELB = 0xf2b21a, LACK = [0.62, 0.55, 0.2];
const DARK = 0x343e47, { black: BLACK, steel: STEEL, iron: IRON, brass: BRASS } = PAL, { satin: SATIN, matt: MATT, metall: METAL } = SURF;

/* ------------------------------------------------------------ Bauhelfer */
// Der Lack läuft nach unten ins Orange, das gibt den großen Flächen Tiefe
class Paint extends Part {
  face(pts, ref, col, surf, k) {
    const n = this.col.length;
    super.face(pts, ref, col, surf, k);
    if (col === GELB) for (let i = n; i < this.col.length; i += 3) {
      const t = clamp((this.pos[i + 1] - 0.02) / 0.085, 0, 1);
      this.col[i] *= lerp(0.94, 1.02, t); this.col[i + 1] *= lerp(0.76, 1.06, t);
    }
  }
}

// Querschnitte sind [[x, y], ...] gegen den Uhrzeigersinn, von hinten gesehen.
// Vieleck um d nach innen schieben (d < 0: nach außen)
const inset = (p, d) => p.map((c, i) => {
  const a = p[(i + p.length - 1) % p.length], e = p[(i + 1) % p.length];
  const n = (u, v) => { const l = Math.hypot(v[0] - u[0], v[1] - u[1]); return [(v[1] - u[1]) / l, (u[0] - v[0]) / l]; };
  const m = n(a, c), o = n(c, e), k = d / (1 + m[0] * o[0] + m[1] * o[1]);
  return [c[0] - (m[0] + o[0]) * k, c[1] - (m[1] + o[1]) * k];
});
// Ecken kappen: aus n Ecken werden 2n Punkte, Kante 2i ist die Fase an Ecke i, Kante 2i+1 die Seite danach
const soft = (p, b) => (b ? p.flatMap((c, i) => [p[(i + p.length - 1) % p.length], p[(i + 1) % p.length]].map((o) => {
  const l = Math.hypot(o[0] - c[0], o[1] - c[1]), t = Math.min(b, l * 0.4) / l;
  return [c[0] + (o[0] - c[0]) * t, c[1] + (o[1] - c[1]) * t];
})) : p);
const tris = (outer, holes = []) => THREE.ShapeUtils.triangulateShape(outer.map((p) => new THREE.Vector2(...p)), holes.map((h) => h.map((p) => new THREE.Vector2(...p))));

// Rumpf durch Querschnitte { f, p, open?, paint?, col? } von hinten nach vorn. b = Fase der Längskanten, ends = Fase der Stirnseiten.
// open = Seiten, die im Abschnitt danach fehlen (dort sitzt ein Blech oder nichts ist zu sehen). paint = Breite der Warnstreifen.
function hull(P, secs, { b = 0.003, ends = [0.003, 0.003], col = GELB, surf = LACK, edge = 1.25, caps = [1, 1], open = [] } = {}) {
  const S = secs.map((s) => ({ ...s, q: soft(s.p, b) })), a = S[0], z = S[S.length - 1];
  if (ends[0]) { S.unshift({ f: a.f, q: inset(a.q, ends[0]), col: a.col, hot: 1 }); a.f += ends[0]; }
  if (ends[1]) { S.push({ f: z.f, q: inset(z.q, ends[1]), col: z.col }); z.f -= ends[1]; z.hot = 1; }
  for (let k = 0; k + 1 < S.length; k++) {
    const A = S[k], B = S[k + 1], m = A.q.length;
    if (A.paint) { stripes(P, A, B, A.paint, A.col ?? col); continue; }
    for (let i = 0; i < m; i++) {
      const cut = b && !(i & 1);
      if (!cut && (A.open ?? open).includes(b ? i >> 1 : i)) continue;
      const j = (i + 1) % m, Q = [V3(...B.q[i], -B.f), V3(...B.q[j], -B.f), V3(...A.q[j], -A.f), V3(...A.q[i], -A.f)];
      P.face(Q, { n: Q[2].clone().sub(Q[0]).cross(Q[3].clone().sub(Q[1])) }, A.col ?? col, surf, A.hot || cut ? edge : 1);
    }
  }
  [S[0], S[S.length - 1]].forEach((s, e) => {
    if (caps[e]) for (const t of tris(s.q)) P.face(t.map((i) => V3(...s.q[i], -s.f)), { n: V3(0, 0, e ? -1 : 1) }, s.col ?? col, surf);
  });
}

// Warnstreifen zwischen zwei gleichen Querschnitten: schräge Bahnen, oben zum Pfeil nach vorn gespiegelt
function stripes(P, A, B, w, col) {
  const lean = 0.9, q = A.q, m = q.length, len = q.map((p, i) => Math.hypot(q[(i + 1) % m][0] - p[0], q[(i + 1) % m][1] - p[1]));
  const cut = (poly, g, c, s) => poly.flatMap((p, i) => { // Vieleck an der Linie g = c abschneiden
    const o = poly[(i + 1) % poly.length], a = (g(p) - c) * s, b = (g(o) - c) * s, t = a / (a - b);
    return [...(a <= 0 ? [p] : []), ...(a < 0 !== b < 0 ? [[p[0] + (o[0] - p[0]) * t, p[1] + (o[1] - p[1]) * t]] : [])];
  });
  const half = (i0, dir) => { // von der Mitte oben an einer Seite hinunter
    let u = 0;
    for (let n = 0; n < m / 2; n++) {
      const i = (i0 + dir * n + m) % m, j = (i + 1) % m, [a, b] = dir > 0 ? [q[i], q[j]] : [q[j], q[i]];
      const from = n ? a : [(a[0] + b[0]) / 2, a[1]], l = n ? len[i] : len[i] / 2, g = (p) => p[1] + lean * (u + p[0] * l) - A.f;
      for (let k = 0; k * w < B.f - A.f + lean * (u + l); k++) {
        const c = cut(cut([[0, A.f], [1, A.f], [1, B.f], [0, B.f]], g, k * w, -1), g, (k + 1) * w, 1);
        if (c.length > 2) P.face(c.map(([t, f]) => V3(from[0] + (b[0] - from[0]) * t, from[1] + (b[1] - from[1]) * t, -f)), V3(0, BORE, -(A.f + B.f) / 2), k & 1 ? col : BLACK, k & 1 ? LACK : MATT);
      }
      u += l;
    }
  };
  const top = q.findIndex((p, i) => p[0] > 0 && q[(i + 1) % m][0] < 0 && p[1] > BORE);
  half(top, 1); half(top, -1);
}

// Blech zwischen zwei Querschnitt-Punkten a, b mit echten Löchern [[f, u], ...]: helle Fase am Rand, dunkle Lochwand
function panel(P, a, b, f0, f1, holes, { t = 0.003, hb = 0.0012, wall = GELB, k = 0.5 } = {}) {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]), d = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], n = V3(d[1], -d[0], 0);
  const at = ([f, u], deep = 0) => V3(a[0] + d[0] * u - n.x * deep, a[1] + d[1] * u - n.y * deep, -f);
  const outer = [[f0, 0], [f1, 0], [f1, l], [f0, l]], big = holes.map((h) => inset(h, -hb)), all = [...outer, ...big.flat()];
  for (const q of tris(outer, big)) P.face(q.map((i) => at(all[i])), { n }, GELB, LACK);
  holes.forEach((h, e) => {
    const c = at(h.reduce((s, p) => [s[0] + p[0] / h.length, s[1] + p[1] / h.length], [0, 0]));
    h.forEach((p, i) => {
      const j = (i + 1) % h.length, q = h[j], into = c.clone().sub(at([(p[0] + q[0]) / 2, (p[1] + q[1]) / 2])).normalize();
      P.face([at(big[e][i]), at(big[e][j]), at(q, hb), at(p, hb)], { n: into.clone().add(n) }, GELB, LACK, 1.3);
      if (t) P.face([at(p, hb), at(q, hb), at(q, t), at(p, t)], { n: into }, wall, LACK, k);
    });
  });
}

// Langloch als Sechseck
const slot = (f, u, l, h) => [[f - l / 2, u], [f - l / 2 + h * 0.4, u - h / 2], [f + l / 2 - h * 0.4, u - h / 2], [f + l / 2, u], [f + l / 2 - h * 0.4, u + h / 2], [f - l / 2 + h * 0.4, u + h / 2]];

// Schlauch entlang einer Kurve durch [f, y, x]
function hose(P, pts, r, { n = 6, m = 9 } = {}) {
  const c = new THREE.CatmullRomCurve3(pts.map(([f, y, x]) => V3(x, y, -f))), F = c.computeFrenetFrames(m);
  const at = Array.from({ length: m + 1 }, (_, k) => c.getPointAt(k / m));
  const R = at.map((o, k) => Array.from({ length: n }, (_, i) => o.clone().addScaledVector(F.normals[k], Math.cos(i / n * 6.2832) * r).addScaledVector(F.binormals[k], Math.sin(i / n * 6.2832) * r)));
  for (let k = 0; k < m; k++) for (let i = 0; i < n; i++) { const j = (i + 1) % n; P.face([R[k][i], R[k][j], R[k + 1][j], R[k + 1][i]], at[k].clone().lerp(at[k + 1], 0.5), BLACK, SATIN); }
}
// Drehteil ohne Deckel hinten, vorn geschlossen: Schraube, Nietkopf, Verschraubung
function knob(P, rows, o) {
  const n = o.n ?? 6, [f, r] = rows[rows.length - 1];
  P.lathe(rows, { n, caps: false, ...o });
  P.face(Array.from({ length: n }, (_, i) => V3(Math.cos((i + 0.5) / n * 6.2832) * r + (o.x ?? 0), Math.sin((i + 0.5) / n * 6.2832) * r + (o.y ?? 0), -f)), { n: V3(0, 0, -1) }, o.col, o.surf ?? METAL);
}
// Schablonenschrift: Striche [x0, y0, x1, y1] im Feld 0..5 mal 0..7, schräge als vier Ecken
const GLYPH = {
  8: [[0, 0, 1.3, 7], [3.7, 0, 5, 7], [1.3, 0, 3.7, 1.3], [1.3, 2.9, 3.7, 4.2], [1.3, 5.7, 3.7, 7]],
  B: [[0, 0, 1.3, 7], [1.3, 0, 4.2, 1.3], [1.3, 2.9, 4, 4.2], [1.3, 5.7, 3.8, 7], [3.7, 1.0, 5, 3.2], [3.3, 3.9, 4.6, 6]],
  A: [[0, 0, 1.3, 7], [3.7, 0, 5, 7], [1.3, 5.7, 3.7, 7], [1.3, 2.2, 3.7, 3.5]],
  R: [[0, 0, 1.3, 7], [1.3, 5.7, 5, 7], [3.7, 2.9, 5, 5.7], [1.3, 2.9, 3.7, 4.2], [[2, 2.9], [3.5, 2.9], [5, 0], [3.5, 0]]],
};
function stencil(P, text, s) {
  [...text].forEach((c, i) => { for (const g of GLYPH[c] ?? []) P.face((g[0].length ? g : [[g[0], g[1]], [g[2], g[1]], [g[2], g[3]], [g[0], g[3]]]).map(([x, y]) => V3((x + i * 6.4) * s, (y - 3.5) * s, 0)), { n: V3(0, 0, 1) }, BLACK, MATT); });
}

/* ------------------------------------------------------------ Querschnitte */
// halbe Breite w, Höhe y0..y1, große Schräge c oben, kleine d unten. Seiten: 0 unten, 2 rechts, 3 Schräge, 4 oben, 5 Schräge, 6 links
const sec = (w, y0, y1, c, d = 0.006) => [[d - w, y0], [w - d, y0], [w, y0 + d], [w, y1 - c], [w - c, y1], [c - w, y1], [-w, y1 - c], [-w, y0 + d]];
const UP = sec(0.032, 0.055, 0.107, 0.014), SH = sec(0.028, 0.061, 0.102, 0.014, 0.004);

/* ------------------------------------------------------------ Ego-Ansicht */
export function build() {
  const root = new THREE.Group(), p = new Paint('body');

  // Oberteil: Zylinderkopf hinten, Warnband, offene Bahn für den Verschluss, Schulter zum Hitzeschild
  const HEAD = inset(UP, -0.0025), BAND = inset(UP, -0.001);
  hull(p, [{ f: -0.104, p: HEAD }, { f: -0.086, p: HEAD }], { b: 0, ends: [0.003, 0], col: DARK, surf: SATIN, caps: [1, 0] });
  hull(p, [{ f: -0.087, p: BAND, paint: 0.0135 }, { f: -0.042, p: BAND, col: BLACK }, { f: -0.0405, p: UP }], { b: 0, ends: [0, 0], caps: [0, 0], open: [0] });
  hull(p, [{ f: -0.043, p: UP, open: [0, 4] }, { f: 0.160, p: UP }, { f: 0.178, p: SH }], { ends: [0, 0], caps: [0, 0], open: [0] });
  panel(p, [0.015, 0.107], [-0.015, 0.107], -0.043, 0.160, [[[-0.033, 0.003], [0.105, 0.003], [0.105, 0.027], [-0.033, 0.027]]], { t: 0.015, wall: DARK, k: 0.8 });
  p.face([V3(-0.012, 0.0925, 0.034), V3(0.012, 0.0925, 0.034), V3(0.012, 0.0925, -0.106), V3(-0.012, 0.0925, -0.106)], { n: V3(0, 1, 0) }, BLACK, SATIN);
  for (const [x, y] of [[-0.019, 0.066], [0.019, 0.066], [-0.019, 0.095], [0.019, 0.095]]) p.at({ f: -0.103, y, x, yaw: 180 }, () => knob(p, [[0, 0.0055], [0.0045, 0.0042]], { n: 5, col: STEEL }));
  for (const f of [0.048, 0.098, 0.148]) p.mirror(() => p.at({ f, y: 0.1, x: 0.025, yaw: -90, pitch: 45 }, () => knob(p, [[0, 0.0042], [0.0022, 0.0024]], { n: 5, col: STEEL })));
  p.at({ f: 0.027, y: 0.1007, x: -0.0257, yaw: -90, pitch: -45 }, () => stencil(p, '8 BAR', 0.0017));
  const label = (x, f0, f1, y0, y1, col) => p.face([[f0, y0], [f1, y0], [f1, y1], [f0, y1]].map(([f, y]) => V3(x, y, -f)), { n: V3(-1, 0, 0) }, col, MATT); // Typenschild
  label(-0.0330, 0.070, 0.118, 0.0715, 0.0875, 0xe6e2d4);
  for (const [f0, f1, y0, y1] of [[0.0740, 0.0850, 0.0750, 0.0840], [0.0890, 0.1140, 0.0815, 0.0840], [0.0890, 0.1040, 0.0755, 0.0778]]) label(-0.0340, f0, f1, y0, y1, BLACK);

  // Hitzeschild: Bleche mit Langlöchern auf Lücke, innen dunkel und an den Enden dicht, darin der Lauf
  const F0 = 0.178, F1 = 0.334, q = soft(SH, 0.0015), liner = inset(SH, 0.003);
  hull(p, [{ f: F0, p: SH, open: [0, 2, 3, 5, 6] }, { f: F1, p: SH }], { b: 0.0015, ends: [0, 0], caps: [0, 0] });
  for (const [e, n, h] of [[2, 4, 0.0135], [3, 3, 0.0110], [5, 3, 0.0110], [6, 4, 0.0135]]) {
    const a = q[2 * e + 1], b = q[(2 * e + 2) % q.length], u = Math.hypot(b[0] - a[0], b[1] - a[1]) / 2;
    panel(p, a, b, F0, F1, Array.from({ length: n }, (_, i) => slot((F0 + F1) / 2 + (i - (n - 1) / 2) * 0.037, u, 0.029, h)), e > 4 ? {} : { hb: 0, t: 0 }); // rechts sieht der Spieler nie hin
  }
  liner.forEach((a, i) => { const b = liner[(i + 1) % liner.length]; p.face([V3(...a, -F0), V3(...b, -F0), V3(...b, -F1), V3(...a, -F1)], { n: V3(a[1] - b[1], b[0] - a[0], 0) }, BLACK, MATT); });
  for (const [f, z] of [[F0 + 0.002, -1], [F1 - 0.002, 1]]) p.face(inset(SH, 0.001).map(([x, y]) => V3(x, y, -f)), { n: V3(0, 0, z) }, BLACK, MATT);
  p.lathe([[F0, 0.0125], [F1, 0.0125]], { n: 8, y: BORE, col: IRON, surf: SURF.stahl, caps: false });

  // Schiene auf dem Schild
  p.box(0.152, 0.004, 0.018, { f: 0.256, y: 0.1035, col: DARK, surf: SATIN, b: 0 });
  for (let i = 0; i < 6; i++) { const f = 0.184 + i * 0.025; p.prof([[f, 0.105], [f + 0.002, 0.1105], [f + 0.015, 0.1105], [f + 0.017, 0.105]], 0.021, { col: DARK, surf: SATIN, b: 0 }); }

  // Vorderschaft mit Handstopp, Kragen vorn
  const low = (w, y0) => [[-0.014, y0], [0.014, y0], [w, y0 + 0.012], [w, 0.064], [-w, 0.064], [-w, y0 + 0.012]];
  hull(p, [{ f: 0.150, p: low(0.026, 0.038) }, { f: 0.176, p: low(0.026, 0.034) }, { f: 0.298, p: low(0.026, 0.038) }, { f: 0.318, p: low(0.026, 0.026) }, { f: 0.338, p: low(0.026, 0.034) }], { b: 0, ends: [0, 0], caps: [0, 1], col: DARK, surf: SATIN, open: [3] });
  hull(p, [{ f: 0.330, p: sec(0.0305, 0.050, 0.1045, 0.015) }, { f: 0.350, p: sec(0.027, 0.054, 0.1005, 0.014) }], { b: 0, ends: [0.003, 0], caps: [0, 1], col: DARK, surf: SATIN });

  // Rückholfeder und dicker Mündungsfeuerdämpfer mit Schlitzen
  p.lathe([[0.348, 0.0145], [0.355, 0.0200], [0.362, 0.0150], [0.369, 0.0200], [0.376, 0.0150], [0.383, 0.0200], [0.390, 0.0150]], { n: 6, y: BORE, col: IRON, caps: false });
  p.lathe([[0.388, 0.0175], [0.394, 0.0245], [0.444, 0.0275], [0.452, 0.0235], [0.452, 0.0135, BLACK, MATT], [0.425, 0.012, BLACK, MATT]], { n: 8, y: BORE, col: STEEL });
  for (let i = -1; i < 6; i++) p.at({ y: BORE, roll: i * 45 }, () => p.face([[0.402, -1], [0.402, 1], [0.436, 1], [0.436, -1]].map(([f, s]) => V3((0.0245 + (f - 0.394) * 0.06) * 0.9239 + 0.0010, s * 0.0044, -f)), { n: V3(1, 0, 0) }, BLACK, MATT));

  // Unterteil: schmal über dem Griff, breit am Magazinschacht, durch eine dunkle Fuge vom Oberteil getrennt
  p.mirror(() => p.face([[-0.085, 0.049], [0.165, 0.049], [0.165, 0.056], [-0.085, 0.056]].map(([f, y]) => V3(0.019, y, -f)), { n: V3(1, 0, 0) }, BLACK, MATT));
  p.face([[-1, -0.086], [1, -0.086], [1, 0.178], [-1, 0.178]].map(([x, f]) => V3(x * 0.0265, 0.0555, -f)), { n: V3(0, -1, 0) }, BLACK, MATT);
  p.prof([[-0.086, 0.051], [-0.076, 0.039], [-0.030, 0.031], [0.080, 0.031], [0.080, 0.051]], 0.042, { col: GELB, surf: LACK });
  p.prof([[0.066, 0.051], [0.072, 0.040], [0.074, 0.003], [0.157, -0.001], [0.166, 0.026], [0.174, 0.051]], 0.052, { col: GELB, surf: LACK });
  p.prof([[0.070, -0.007], [0.069, 0.009], [0.164, 0.005], [0.160, -0.011]], 0.058, { col: DARK, surf: SATIN });

  // Griff mit Kerben, Abzugsbügel
  p.prof([[-0.046, 0.036], [-0.052, 0.026], [-0.034, 0.012], [-0.048, -0.060], [-0.010, -0.068], [-0.006, -0.048], [0.001, -0.043], [0.002, -0.026], [0.008, -0.021], [0.014, 0.000], [0.020, 0.036]], 0.036, { col: DARK, surf: SATIN, b: 0.007 });
  p.prof([[0.010, 0.032], [0.010, 0.002], [0.020, -0.005], [0.066, -0.005], [0.076, 0.003], [0.076, 0.010], [0.071, 0.010], [0.064, 0.000], [0.022, 0.000], [0.018, 0.004], [0.018, 0.032]], 0.013, { col: DARK, surf: SATIN, b: 0 });

  // Schulterstütze: Luftflasche, darunter eine Strebe mit Loch, dicke Gummiplatte
  p.lathe([[-0.243, 0.0205], [-0.172, 0.0205, GELB, LACK], [-0.152, 0.0205], [-0.136, 0.0205], [-0.124, 0.012]], { n: 8, y: BORE, col: IRON, surf: SATIN, caps: false });
  p.lathe([[-0.128, 0.0135], [-0.125, 0.0165], [-0.111, 0.0165], [-0.101, 0.0120]], { n: 6, y: BORE, col: BRASS, caps: false });
  p.prof([[-0.080, 0.052], [-0.080, 0.036], [-0.160, 0.012], [-0.205, -0.020], [-0.246, -0.022], [-0.246, 0.064], [-0.212, 0.064], [-0.205, 0.042]], 0.026, { col: DARK, surf: SATIN, b: 0, holes: [[[-0.140, 0.032], [-0.220, 0.026], [-0.224, -0.006], [-0.204, -0.004]]] });
  p.prof([[-0.242, 0.106], [-0.258, 0.103], [-0.268, 0.066], [-0.266, 0.002], [-0.256, -0.026], [-0.242, -0.026]], 0.040, { col: BLACK, surf: MATT, b: 0 });

  // Leuchtpunktvisier: steht wie ein Portalkran auf zwei dünnen Beinen über dem Gehäuse, innen frei, in der Mitte der Punkt
  const SF = 0.134, SY = 0.142, half = [[0.0215, 0.098], [0.0215, 0.1222]], legs = [[0.0255, 0.097], [0.0255, 0.1535], [0.0175, 0.1617]];
  const both = (l) => [...l, ...l.slice().reverse().map(([x, y]) => [-x, y])], pane = both([[0.0150, 0.1255], [0.0215, 0.1320], [0.0215, 0.1520], [0.0150, 0.1585]]);
  p.at({ f: SF, yaw: 90 }, () => p.prof([...both(legs), ...both(half).reverse()], 0.013, { col: DARK, surf: SATIN, b: 0.0012, holes: [pane] }));
  p.mirror(() => p.at({ f: SF, y: 0.1035, x: 0.0245, roll: -45 }, () => p.box(0.030, 0.006, 0.009, { col: DARK, surf: SATIN, b: 0 })));
  p.mirror(() => p.at({ f: SF, y: 0.1130, x: 0.0250, yaw: -90 }, () => knob(p, [[0, 0.0052], [0.0035, 0.0040]], { col: BRASS })));
  const dot = (r, z, col, k, surf = SURF.glut) => p.face(Array.from({ length: 8 }, (_, i) => V3(Math.cos(i * 0.7854) * r, SY + Math.sin(i * 0.7854) * r, z - SF)), { n: V3(0, 0, 1) }, col, surf, k);
  dot(0.0011, 0, 0x100808, 1, MATT); dot(0.0008, 0.0002, 0xff2a12, 0.4); dot(0.0004, 0.0004, 0xffe0c0, 0.8);

  // Druckminderer am Flaschenhals: Manometer zum Spieler, von dort geht der Schlauch zum Zylinder
  p.at({ f: -0.118, y: BORE, yaw: 90 }, () => p.lathe([[0.012, 0.0062], [0.034, 0.0062], [0.036, 0.0072], [0.044, 0.0072]], { n: 6, col: BRASS, caps: false }));
  const dial = new THREE.Group(), mark = (P, a, r0, r1, w, col, z) => P.face([[r0, -w], [r1, -w], [r1, w], [r0, w]].map(([r, t]) => V3(Math.cos(a * RAD) * r - Math.sin(a * RAD) * t, Math.sin(a * RAD) * r + Math.cos(a * RAD) * t, z)), { n: V3(0, 0, 1) }, col, MATT);
  p.at({ f: -0.130, y: 0.100, x: -0.033, yaw: -20, pitch: -18 }, () => {
    p.lathe([[0.0030, 0.0106, 0xe6e2d4, MATT], [0.0000, 0.0115], [0.0016, 0.0134], [0.0095, 0.0134], [0.0125, 0]], { n: 10, col: BRASS });
    for (let i = 0; i < 7; i++) mark(p, 225 - i * 45, 0.0068, 0.0097, i < 2 ? 0.0026 : 0.0007, i < 2 ? PAL.red : BLACK, -0.0020);
  });
  dial.position.set(-0.033, 0.100, 0.130); dial.rotation.set(-18 * RAD, -20 * RAD, 0, 'YXZ');
  const needle = new Part('needle');
  mark(needle, 0, -0.003, 0.0085, 0.0009, BLACK, -0.0010);
  needle.face(Array.from({ length: 6 }, (_, i) => V3(Math.cos(i * 1.0472) * 0.0019, Math.sin(i * 1.0472) * 0.0019, 0)), { n: V3(0, 0, 1) }, BRASS, METAL);

  hose(p, [[-0.118, BORE, -0.040], [-0.110, 0.072, -0.053], [-0.070, 0.057, -0.057], [0.000, 0.050, -0.057], [0.075, 0.053, -0.056], [0.128, 0.066, -0.046], [0.158, 0.075, -0.031]], 0.0052, { n: 5, m: 8 });
  p.at({ f: 0.137, y: 0.0685, x: -0.0420, yaw: -27, pitch: 15 }, () => p.lathe([[0, 0.0070], [0.003, 0.0080], [0.022, 0.0080]], { n: 6, col: BRASS, caps: false }));
  root.add(p.mesh(), dial);

  // Magazin mit Fenster auf gestapelte Nieten
  const mag = new Paint('mag');
  mag.prof([[0.083, 0.022], [0.149, 0.022], [0.151, -0.040], [0.170, -0.114], [0.107, -0.130], [0.086, -0.046]], 0.038, { col: DARK, surf: SATIN, holes: [[[0.094, -0.016], [0.140, -0.016], [0.142, -0.041], [0.157, -0.100], [0.115, -0.111], [0.097, -0.047]]] });
  for (let i = 0; i < 5; i++) mag.at({ f: 0.0935 + Math.max(0, i - 1) * 0.0046, y: -0.0255 - i * 0.0185, pitch: i > 1 ? 14 : i * 6 }, () => mag.lathe([[0, 0.0088], [0.0070, 0.0088], [0.0095, 0.0062], [0.050, 0.0062]], { n: 5, col: BRASS, caps: false })); // Enden stecken in der Fensterwand
  mag.at({ f: 0.1385, y: -0.123, pitch: 14 }, () => mag.box(0.074, 0.013, 0.044, { col: GELB, surf: LACK }));

  // Verschluss: Schlagkolben, der oben offen zurückläuft, Ladehebel links, im Schlitz liegt die nächste Niete
  const bolt = new Part('bolt');
  bolt.prof([[0.020, 0.0935], [0.020, 0.1065], [0.025, 0.1115], [0.032, 0.1115], [0.034, 0.109], [0.038, 0.109], [0.040, 0.1115], [0.044, 0.1115], [0.046, 0.109], [0.050, 0.109], [0.052, 0.1115], [0.092, 0.1115], [0.103, 0.103], [0.103, 0.0935]], 0.022, { col: STEEL, surf: METAL, b: 0.002 });
  bolt.face([[-1, 0.0545], [1, 0.0545], [1, 0.0755], [-1, 0.0755]].map(([x, f]) => V3(x * 0.0055, 0.1125, -f)), { n: V3(0, 1, 0) }, BLACK, MATT);
  const rivet = (f0, f1, w, h) => { const q = [[-w, 0.1135], [-w * 0.55, 0.1135 + h], [w * 0.55, 0.1135 + h], [w, 0.1135]]; for (let i = 0; i < 3; i++) bolt.face([V3(...q[i], -f0), V3(...q[i + 1], -f0), V3(...q[i + 1], -f1), V3(...q[i], -f1)], { n: V3(i - 1, 1, 0) }, BRASS); return q; };
  rivet(0.0590, 0.0710, 0.0021, 0.0014); bolt.face(rivet(0.0565, 0.0592, 0.0041, 0.0024).map(([x, y]) => V3(x, y, -0.0565)), { n: V3(0, 0, 1) }, BRASS);
  bolt.box(0.013, 0.007, 0.014, { f: 0.084, y: 0.1135, x: -0.003, col: STEEL, surf: METAL, b: 0.0015 });
  bolt.at({ f: 0.084, y: 0.112, yaw: 90 }, () => { bolt.lathe([[0.004, 0.0034], [0.034, 0.0034]], { n: 6, caps: false }); knob(bolt, [[0.031, 0.0040], [0.0335, 0.0062], [0.0430, 0.0062], [0.0465, 0.0036]], { n: 6, col: BRASS }); });

  // Abzug, dreht um seinen Stift
  const trig = new Part('trigger');
  trig.prof([[-0.005, 0.004], [0.006, 0.004], [0.0035, -0.010], [0.0085, -0.024], [0.004, -0.0255], [-0.004, -0.012]], 0.009, { col: STEEL, surf: METAL, b: 0 });

  const parts = { mag: mag.mesh(), bolt: bolt.mesh(), trigger: trig.mesh(), needle: needle.mesh() };
  parts.trigger.position.set(0, 0.031, -0.055);
  dial.add(parts.needle);
  root.add(parts.mag, parts.bolt, parts.trigger);
  const points = { // eject sitzt so weit hinten, dass die Hülse beim Zielen nicht durchs Bild fliegt
    gripR: node(-0.010, 0.001, 0, -15), gripL: node(0.246, 0.068, 0, 10, -90, 90), muzzle: node(0.454, BORE),
    eject: node(0.040, 0.106, 0.016, 0, -25, 15), sight: node(SF, SY), magHand: node(0.128, -0.080, 0, 14), boltHand: node(0.084, 0.112, -0.040, 25, 0, -90),
  };
  points.gripL.userData.grip = { r: 0.036 }; points.magHand.userData.grip = { r: 0.028, along: false }; points.boltHand.userData.grip = { r: 0.012, along: false };
  for (const k of ['gripR', 'gripL', 'muzzle', 'eject', 'sight']) root.add(points[k]);
  parts.mag.add(points.magHand); parts.bolt.add(points.boltHand);
  return { root, parts, points, travel: { bolt: 0.050, trigger: 14, needle: 225 }, hold: { x: 0.188, y: -0.191, z: -0.435, pitch: 2.2, yaw: 5.2, roll: -3.5, ads: 0.14 } };
}

/* ------------------------------------------------------------ für Gegner */
export function buildWorld() {
  const p = new Part('world'), Y = 0xf0b41c, D = PAL.dark, o = { b: 0 }; // ohne Oberfläche, darum ein kühleres Gelb als PAL.yellow
  // Rumpf mit sechs Ecken: Zylinderkopf, Warnband, Gehäuse, Schulter, Schild, Kragen
  const six = (w, y0, y1, c) => [[-w, y0], [w, y0], [w, y1 - c], [w - c, y1], [c - w, y1], [-w, y1 - c]], A = six(0.032, 0.054, 0.107, 0.014), B = six(0.028, 0.060, 0.102, 0.014);
  hull(p, [{ f: -0.104, p: A, col: D }, { f: -0.087, p: A, paint: 0.022 }, { f: -0.030, p: A, open: [] }, { f: 0.160, p: A }, { f: 0.178, p: B }, { f: 0.332, p: B, col: D }, { f: 0.334, p: A, col: D }, { f: 0.350, p: B, col: D }], { b: 0, ends: [0, 0], col: Y, open: [0] });
  p.face([V3(-0.032, 0.054, 0.104), V3(0.032, 0.054, 0.104), V3(0.032, 0.054, 0.030), V3(-0.032, 0.054, 0.030)], { n: V3(0, -1, 0) }, D); // Boden unter dem Warnband
  const quad = (f, l, x, y, u, v, col) => p.face([[-l, -1], [l, -1], [l, 1], [-l, 1]].map(([g, s]) => V3(x + u * s, y + v * s, -f - g)), { n: V3(v, Math.abs(u) + 1e-3, 0) }, col); // Fleck 2 mm über der Hülle, sonst flackert er in der Ferne
  for (let i = 0; i < 3; i++) p.mirror(() => { quad(0.208 + i * 0.047, 0.015, 0.0302, 0.074, 0, 0.006, BLACK); quad(0.208 + i * 0.047, 0.015, 0.0225, 0.0965, -0.0036, 0.0036, BLACK); });
  quad(0.062, 0.042, 0, 0.1092, 0.011, 0, STEEL);
  p.lathe([[0.348, 0.013], [0.366, 0.020], [0.386, 0.015], [0.394, 0.0245, STEEL], [0.452, 0.0265, STEEL]], { n: 6, y: BORE, col: IRON, caps: false });
  p.face(Array.from({ length: 6 }, (_, i) => V3(Math.cos((i + 0.5) * 1.0472) * 0.0265, BORE + Math.sin((i + 0.5) * 1.0472) * 0.0265, -0.452)), { n: V3(0, 0, -1) }, BLACK);
  // Vorderschaft, Unterteil, Griff
  p.prof([[0.150, 0.062], [0.150, 0.036], [0.298, 0.038], [0.318, 0.027], [0.340, 0.034], [0.340, 0.062]], 0.050, { ...o, col: D });
  p.prof([[-0.086, 0.056], [-0.076, 0.039], [0.068, 0.031], [0.073, -0.002], [0.160, -0.006], [0.174, 0.056]], 0.048, { ...o, col: Y });
  p.prof([[-0.046, 0.036], [-0.034, 0.010], [-0.048, -0.060], [-0.010, -0.068], [0.020, 0.036]], 0.034, { ...o, col: D });
  // Magazin: Nieten als helle Balken im Fenster
  p.prof([[0.083, 0.000], [0.149, 0.000], [0.151, -0.040], [0.170, -0.114], [0.107, -0.130], [0.086, -0.046]], 0.038, { ...o, col: D });
  for (let i = 0; i < 4; i++) p.mirror(() => { const f = 0.099 + i * 0.006, y = -0.026 - i * 0.023; p.face([[f, y - 0.007], [f + 0.042, y - 0.001], [f + 0.040, y + 0.011], [f - 0.002, y + 0.005]].map(([g, h]) => V3(0.0212, h, -g)), { n: V3(1, 0, 0) }, BRASS); });
  p.box(0.074, 0.014, 0.044, { ...o, f: 0.1385, y: -0.123, pitch: 14, col: Y });
  // Luftflasche, Strebe, Gummiplatte
  p.lathe([[-0.244, 0.0205], [-0.172, 0.0205, Y], [-0.150, 0.0205], [-0.130, 0.0150, BRASS], [-0.103, 0.0150]], { n: 6, y: BORE, col: IRON, caps: false });
  p.prof([[-0.080, 0.052], [-0.080, 0.036], [-0.205, -0.020], [-0.250, -0.022], [-0.250, 0.030]], 0.026, { ...o, col: D });
  p.prof([[-0.242, 0.106], [-0.264, 0.103], [-0.266, -0.026], [-0.242, -0.026]], 0.040, { ...o, col: BLACK });
  // Visier-Portal, Schiene, Ladehebel, Manometer, Schlauch
  p.at({ f: 0.134, yaw: 90 }, () => p.prof([[0.0255, 0.098], [0.0255, 0.1535], [0.0175, 0.1617], [-0.0175, 0.1617], [-0.0255, 0.1535], [-0.0255, 0.098]], 0.014, { ...o, col: D, holes: [[[-0.0200, 0.112], [0.0200, 0.112], [0.0200, 0.156], [-0.0200, 0.156]]] }));
  p.box(0.150, 0.010, 0.020, { ...o, f: 0.256, y: 0.105, col: D }).box(0.012, 0.012, 0.030, { ...o, f: 0.084, y: 0.112, x: -0.030, col: BRASS });
  p.at({ f: -0.130, y: 0.098, x: -0.033, yaw: -20, pitch: -18 }, () => p.lathe([[0, 0.0145, 0xe6e2d4], [0.012, 0.0145]], { n: 6, col: BRASS }));
  hose(p, [[-0.118, 0.074, -0.030], [-0.090, 0.058, -0.056], [0.060, 0.050, -0.056], [0.155, 0.074, -0.030]], 0.006, { n: 3, m: 4 });
  return { part: p, gripRight: [0, 0, 0.010], gripLeft: [0, 0.048, -0.246], muzzle: [0, BORE, -0.454], back: 0.04, rise: 0.06, melee: false };
}
