// Raketenwerfer "Silvester": selbstgebaute Feuerwerksbatterie. Vier Papprohre im Stahlrahmen, in jedem steckt eine Silvesterrakete,
// gezündet wird mit einem Sprengkasten samt T-Griff, den jemand mit Gewebeband an die Seite geklebt hat.
import { THREE } from '../../../js/lib.js';
import { Part, PAL, SURF, node } from '../kit.js';
import { ROCKET_COLORS } from '../timing.js';

const { lack: LACK, satin: SATIN, matt: MATT, holz: HOLZ, metall: METALL, stahl: STAHL } = SURF;
const W = PAL.white, D = PAL.dark, FIRE = 0xffc21a, PAPPE = 0x9a7650, TAPE = 0xaab3b8, SCHNUR = 0xe2d5ac, WOOD = PAL.wood;
const V = (x, y, f) => new THREE.Vector3(x, y, -f), TAU = Math.PI * 2;
const arc = (r, a, f, x = 0, y = 0) => V(x + Math.cos(a) * r, y + Math.sin(a) * r, f);
const ease = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// Maße in m: Rohre von B (hinten) bis F (vorn), außen R, innen RI, Achsen bei (±S, Y ± S). H = Scharnier unter dem Bündel
const S = 0.0368, R = 0.0345, RI = 0.029, Y = 0.103, B = 0.09, F = 0.50, H = { f: 0.15, y: 0.016 };
// Rohr i hat Farbe i, Schuss n leert Rohr n % 4: links oben (n = 1) geht es los, dann von hinten gesehen im Uhrzeigersinn
const TUBES = [[-S, -S], [-S, S], [S, S], [S, -S]];
const RR = 0.0262, SINK = 0.012; // Radius der Raketen, so tief sitzt ihr Boden im Rohr

/* ------------------------------------------------------------ Helfer */
// Zylinder mit schrägen Streifen wie eine Zuckerstange: jede Seitenfläche wird entlang der Schraubenlinie geteilt.
// step = Länge eines Streifenpaars, turns = Streifenpaare pro Umlauf, share = Anteil der zweiten Farbe
function candy(p, f0, f1, r, c0, c1, { n = 8, step = 0.1, turns = 2, share = 0.4, at = 0, turn = 0.5, x = 0, y = 0 } = {}) {
  const lim = (f) => Math.min(f1, Math.max(f0, f)), rise = step * turns / n;
  for (let i = 0; i < n; i++) {
    const a = (i + turn) / n * TAU, b = (i + 1 + turn) / n * TAU, out = { n: arc(1, (a + b) / 2, 0) };
    for (let k = -Math.abs(turns) - 1; k < (f1 - f0) / step + Math.abs(turns) + 1; k++) for (const [from, to, col] of [[0, 1 - share, c0], [1 - share, 1, c1]]) {
      const lo = f0 + (k + from + at) * step + rise * i, hi = lo + (to - from) * step, q = [lim(lo), lim(lo + rise), lim(hi + rise), lim(hi)];
      if (q[2] - q[1] + q[3] - q[0] < 1e-6) continue;
      const pts = [arc(r, a, q[0], x, y), arc(r, b, q[1], x, y), arc(r, b, q[2], x, y), arc(r, a, q[3], x, y)];
      p.face(q[2] - q[1] < 1e-6 ? [pts[0], pts[1], pts[3]] : q[3] - q[0] < 1e-6 ? pts.slice(0, 3) : pts, out, col, LACK);
    }
  }
}

// Kantiger Schlauch durch die Punkte [f, y, x]: Kabel, Zündschnur, Holzstab. soft = Zahl der Stücke, wenn er rund laufen soll
function wire(p, pts, r, col, surf = SATIN, { n = 4, k: bright = 1, soft = 0 } = {}) {
  let P = pts.map(([f, y, x]) => V(x, y, f));
  if (soft) P = new THREE.CatmullRomCurve3(P).getPoints(soft);
  const up = new THREE.Vector3(0.31, 0.9, 0.3);
  const rings = P.map((c, i) => {
    const t = (P[i + 1] ?? c).clone().sub(P[i - 1] ?? c).normalize(), u = up.clone().cross(t).normalize(), v = t.cross(u);
    return Array.from({ length: n }, (_, k) => { const a = (k + 0.5) / n * TAU; return c.clone().addScaledVector(u, Math.cos(a) * r).addScaledVector(v, Math.sin(a) * r); });
  });
  for (let i = 0; i + 1 < P.length; i++) {
    const mid = P[i].clone().add(P[i + 1]).multiplyScalar(0.5);
    for (let k = 0; k < n; k++) { const j = (k + 1) % n; p.face([rings[i][k], rings[i][j], rings[i + 1][j], rings[i + 1][k]], mid, col, surf, bright); }
  }
  p.face(rings[0], P[1], col, surf, bright); p.face(rings.at(-1), P.at(-2), col, surf, bright);
}

// Umriss um vier Rohre mit Radius r: abgerundetes Quadrat
const hull = (r, y) => [[1, 1], [-1, 1], [-1, -1], [1, -1]].flatMap(([sx, sy], q) => [0, 1, 2].map((j) => { const a = (q + j / 2) * Math.PI / 2; return [sx * S + Math.cos(a) * r, y + sy * S + Math.sin(a) * r]; }));
// Band um das Bündel, dick g
const band = (p, f, len, g, col, surf, r = R, y = Y) => p.loft([[f, 0], [f + 0.0025, g], [f + len - 0.0025, g], [f + len, 0]].map(([a, b]) => ({ f: a, pts: hull(r + b, y) })), { col, surf, caps: false });

// Stahlplatte quer zum Lauf mit vier Löchern für die Rohre. h = halbe Breite, c = Eckfase
function plate(p, f, t, h, c, col, surf) {
  const out = (d) => { const a = h - d, b = h - c - d * 0.41; return [[a, -b], [a, b], [b, a], [-b, a], [-a, b], [-a, -b], [-b, -a], [b, -a]].map(([x, y]) => [x, Y + y]); };
  const e = 0.0025, holes = TUBES.map(([x, y]) => Array.from({ length: 8 }, (_, i) => { const a = (i + 0.5) / 8 * TAU; return [x + Math.cos(a) * (R - 0.001), Y + y + Math.sin(a) * (R - 0.001)]; }));
  const v2 = [out(e), ...holes].map((l) => l.map(([x, y]) => new THREE.Vector2(x, y))), all = v2.flat();
  for (const tri of THREE.ShapeUtils.triangulateShape(v2[0], v2.slice(1))) for (const [q, s] of [[f, 1], [f + t, -1]]) p.face(tri.map((i) => V(all[i].x, all[i].y, q)), { n: new THREE.Vector3(0, 0, s) }, col, surf);
  p.loft([[f, e], [f + e, 0], [f + t - e, 0], [f + t, e]].map(([q, d]) => ({ f: q, pts: out(d) })), { col, surf, caps: false });
}

// Fünfzackiger Stern mit erhabener Mitte. sides: 1 zeigt nach hinten, -1 nach vorn
function star(p, f, y, x, r, dome, col, surf, sides) {
  const at = (i) => arc(i % 2 ? r * 0.46 : r, Math.PI / 2 + i / 5 * Math.PI, f, x, y);
  for (let i = 0; i < 10; i++) for (const s of sides) p.face([at(i), at(i + 1), V(x, y, f - s * dome)], { n: new THREE.Vector3(0, 0, s) }, col, surf);
}

// Schrift aus Vierecken im Raster 4 × 6, von hinten lesbar
const GLYPH = {
  0: [[0, 0, 1.1, 0, 1.1, 6, 0, 6], [2.9, 0, 4, 0, 4, 6, 2.9, 6], [1.1, 0, 2.9, 0, 2.9, 1.1, 1.1, 1.1], [1.1, 4.9, 2.9, 4.9, 2.9, 6, 1.1, 6]],
  2: [[0, 0, 4, 0, 4, 1.1, 0, 1.1], [0, 1.1, 1.5, 1.1, 4, 3.5, 2.7, 3.9], [2.7, 3.7, 4, 3.5, 4, 6, 2.9, 6], [0, 4.9, 2.9, 4.9, 2.9, 6, 0, 6]],
  7: [[0, 4.9, 4, 4.9, 4, 6, 0, 6], [0.9, 0, 2.2, 0, 4, 4.9, 2.7, 4.9]],
  T: [[0, 4.7, 4, 4.7, 4, 6, 0, 6], [1.35, 0, 2.65, 0, 2.65, 4.7, 1.35, 4.7]],
  N: [[0, 0, 1.2, 0, 1.2, 6, 0, 6], [2.8, 0, 4, 0, 4, 6, 2.8, 6], [1.2, 4.2, 2.8, 0, 2.8, 1.8, 1.2, 6]],
};
function text(p, s, f, y, x, h, col) { // matt, damit sie in der Sonne nicht ausbleicht
  const u = h / 6;
  [...s].forEach((c, k) => GLYPH[c].forEach((q) => p.face([0, 2, 4, 6].map((i) => V(x + (k * 5.1 + q[i]) * u, y + q[i + 1] * u, f)), { n: new THREE.Vector3(0, 0, 1) }, col, MATT)));
}

// Kontaktschatten: Wie viel Himmel nehmen die Rohre einer Fläche weg? (r / Abstand mal Winkel, gilt für lange Zylinder)
// Innen laufen die Rohre ins Dunkle, um ihre Durchgänge in den Platten liegt ein weicher Rand.
function shade(p, dy = 0, df = 0, { r = R, y0 = Y, a = B, b = F } = {}) {
  for (let i = 0; i < p.pos.length; i += 3) {
    const x = p.pos[i], y = p.pos[i + 1] + dy, f = df - p.pos[i + 2], nx = p.nor[i], ny = p.nor[i + 1], flat = Math.abs(p.nor[i + 2]) > 0.9, on = ease(a - 0.05, a - 0.005, f) * ease(b + 0.05, b + 0.005, f);
    let k = 1;
    for (const [tx, ty] of TUBES) {
      const ax = tx - x, ay = y0 + ty - y, d = Math.hypot(ax, ay) || 1, c = (ax * nx + ay * ny) / d;
      if (r === R && d < RI + 0.0004 && c > 0.9) k *= f > a + 0.001 && f < b - 0.001 ? 0.05 : 0.8;
      else if (c > 0) k *= 1 - on * c * Math.min(0.78, r / d);
      else if (flat && f > a + 0.004 && f < b - 0.004) k *= 0.5 + 0.5 * ease(r - 0.002, r + 0.016, d);
    }
    for (let j = 0; j < 3; j++) p.col[i + j] *= k;
  }
  return p;
}

/* ------------------------------------------------------------ Rakete */
// Eine Silvesterrakete auf der Achse, Boden des Körpers bei f = 0, Spitze vorn. Im Bündel und im Flug.
function rocket(p, i, { r, len, cap, over = 1.18, step = 5, fly = false, n = 7 }) {
  const c = ROCKET_COLORS[i];
  p.lathe([[-0.32 * r, 0.44 * r, fly ? FIRE : D, fly ? SURF.glut : MATT], [0, 0.56 * r, c, MATT], [0, r]], { n });
  candy(p, 0, len, r, c, W, { n, step: r * step, at: 0.1 });
  p.lathe([[len, r, c, LACK], [len, over * r, c, LACK], [len + cap, 0]], { n, caps: false });
}

// Fliegende Rakete für fx/boom.js: 0,75 m samt Stab, Ursprung in der Mitte, Spitze nach -z
export function rocketPart(i) {
  const r = 0.046, p = new Part('rakete');
  return p.at({ f: -0.02 }, () => {
    rocket(p, i, { r, len: 0.245, cap: 0.15, step: 3.1, fly: true });
    p.box(0.455, r * 0.2, r * 0.26, { f: -0.1275, y: -0.62 * r, col: WOOD, surf: HOLZ, b: 0 });
    // Finnen: vier Flächen mit Vorder- und Rückseite, der Stab läuft zwischen den unteren beiden
    for (let k = 0; k < 4; k++) {
      const a = (k + 0.5) / 4 * TAU, out = arc(1, a + Math.PI / 2, 0);
      const q = [arc(0.9 * r, a, 2.4 * r), arc(1.95 * r, a, 0.3 * r), arc(1.95 * r, a, -0.7 * r), arc(0.9 * r, a, 0.2 * r)];
      for (const s of [1, -1]) p.face(q, { n: out.clone().multiplyScalar(s) }, W, LACK);
    }
  });
}

// Rakete im Rohr: Man sieht nur Boden und Kappe, dafür ist der Boden fein geteilt (gefaltetes Papier).
// Der Stab sitzt rechts unten, so verdeckt er von links oben gesehen nichts, die Zündschnur läuft zur Kabelklemme
function seated(p, i) {
  const c = ROCKET_COLORS[i], r = RR, len = 0.40, n = 12, [sx, sy] = TUBES[i].map(Math.sign), back = { n: new THREE.Vector3(0, 0, 1) };
  p.face(Array.from({ length: 6 }, (_, k) => arc(r * 0.3, k / 6 * TAU, 0)), back, PAL.black, MATT);
  for (let k = 0; k < n; k++) { const a = k / n * TAU, b = (k + 1) / n * TAU; p.face([arc(r * 0.29, a, 0), arc(r, a, 0), arc(r, b, 0), arc(r * 0.29, b, 0)], back, c, MATT, k % 2 ? 0.74 : 1); }
  p.lathe([[0, r, c, LACK], [len, r * 1.09, c, LACK], [len + 0.075, 0]], { n: 8, caps: false });
  p.box(0.07, 0.0055, 0.0065, { f: -0.035, x: r * 0.5, y: -r * 0.5, col: WOOD, surf: HOLZ, b: 0 });
  wire(p, [[0.001, 0, 0], [-0.008, 0.003, -0.004], [-0.012, 0.003, -0.016], [-0.011, 0, -RI + 0.001]].map(([f, a, b]) => (sx < 0 ? [f, a, b] : [f, sy * b * 0.45, b * 0.9])), 0.0019, SCHNUR, MATT, { n: 3 });
  for (let i = 0; i < p.pos.length; i += 3) if (p.nor[i + 2] > 0.9 && Math.hypot(p.pos[i], p.pos[i + 1]) > r * 0.9) for (let j = 0; j < 3; j++) p.col[i + j] *= 0.66;
}

/* ------------------------------------------------------------ Ego-Modell */
// Sechskantkopf. dir: 0 zeigt nach hinten, -90 nach links, 90 nach rechts
const bolt = (p, f, y, x, dir = 0, r = 0.0068, h = 0.005, col = PAL.steel) => p.at({ f, y, x, yaw: dir }, () => p.lathe([[-h, r, col], [0, r, col]], { n: 6 }));
// Klebeband: Streifen der Breite w über die Punkte [x, y], läuft je Stück um skew nach vorn
const tape = (p, f, w, pts, skew = 0.002) => { for (let i = 0; i + 1 < pts.length; i++) { const [a, b] = [pts[i], pts[i + 1]], g = f + i * skew, m = [b[1] - a[1], a[0] - b[0]]; p.face([V(...a, g), V(...b, g + skew), V(...b, g + skew + w), V(...a, g + w)], { n: new THREE.Vector3(m[0], m[1], 0) }, TAPE, SATIN); } };

function chassis() {
  const p = new Part('body'), steel = { col: PAL.iron, surf: STAHL };
  // Ein Stück Dachlatte trägt alles, zwei angeschraubte Flacheisen halten das Scharnier
  p.box(0.345, 0.042, 0.042, { f: -0.0905, y: 0.030, col: WOOD, surf: HOLZ, b: 0.003, edge: 1.2 });
  for (const [f0, f1, f2, u] of [[-0.24, -0.05, -0.16, 0.012], [-0.20, 0.02, -0.12, -0.004], [-0.255, -0.09, -0.21, -0.013]]) for (const s of [-1, 0, 1]) {
    const at = (f, d) => (s ? V(s * 0.0213, 0.030 + u * s + d, f) : V(u + d, 0.0513, f));
    p.face([at(f0, 0), at(f2, -0.0016), at(f1, 0.001), at(f2, 0.0014)], { n: new THREE.Vector3(s, s ? 0 : 1, 0) }, WOOD, HOLZ, 0.62);
  }
  p.mirror(() => {
    p.prof([[-0.012, 0.044], [-0.012, 0.018], [0.09, 0.000], [0.15, 0.000], [0.165, 0.008], [0.165, 0.022], [0.155, 0.030], [0.088, 0.030], [0.074, 0.044]], 0.004, { x: 0.0232, ...steel, b: 0.0012 });
    for (const f of [0.004, 0.058]) bolt(p, f, 0.032, 0.025, 90, 0.0062, 0.004);
    bolt(p, H.f, H.y - 0.001, 0.025, 90, 0.0095, 0.006, PAL.brass);
  });
  // Griff, Bügel
  p.prof([[0.026, 0.014], [0.022, -0.02], [0.006, -0.082], [-0.002, -0.09], [-0.038, -0.09], [-0.040, -0.08], [-0.026, -0.02], [-0.036, 0.006], [-0.034, 0.014]], 0.035, { col: PAL.black, surf: MATT, b: 0.006, edge: 1.6 });
  p.prof([[0.014, 0.012], [0.012, -0.022], [0.022, -0.033], [0.066, -0.033], [0.080, -0.02], [0.084, 0.012]], 0.012, { col: D, surf: SATIN, b: 0.002, holes: [[[0.021, 0.008], [0.019, -0.02], [0.025, -0.026], [0.064, -0.026], [0.073, -0.017], [0.077, 0.008]]] });
  // Schulterauflage: Sofakissen mit Keder und Messingknopf auf einer Blechplatte
  p.box(0.006, 0.125, 0.05, { f: -0.2655, y: 0.012, ...steel, b: 0.0015 });
  const pad = (f, w, h, c, col) => ({ f, col, pts: [[w, c - h], [w, h - c], [w - c, h], [c - w, h], [-w, h - c], [-w, c - h], [c - w, -h], [w - c, -h]].map(([x, y]) => [x, y + 0.012]) });
  p.loft([pad(-0.309, 0.019, 0.053, 0.012), pad(-0.301, 0.029, 0.066, 0.015), pad(-0.291, 0.032, 0.070, 0.015, PAL.brass), pad(-0.288, 0.032, 0.070, 0.015), pad(-0.278, 0.029, 0.066, 0.014), pad(-0.268, 0.020, 0.054, 0.012)], { col: PAL.plum, surf: MATT, caps: false });
  const rear = pad(-0.309, 0.019, 0.053, 0.012).pts;
  rear.forEach((q, i) => p.face([V(...q, -0.309), V(...rear[(i + 1) % 8], -0.309), V(0, 0.012, -0.301)], { n: new THREE.Vector3(0, 0, 1) }, PAL.plum, MATT));
  bolt(p, -0.302, 0.012, 0, 0, 0.007, 0.004, PAL.brass);
  // Feuerzeug, mit Klebeband auf der Latte
  p.box(0.056, 0.012, 0.022, { f: 0.006, y: 0.057, col: PAL.blue, b: 0.003 });
  p.box(0.017, 0.012, 0.0215, { f: 0.0425, y: 0.057, col: PAL.steel, surf: METALL, b: 0.002 });
  p.tubeX(0.009, 0.006, { f: 0.050, y: 0.0605, n: 8, col: PAL.black, surf: STAHL, b: 0 });
  p.box(0.010, 0.006, 0.018, { f: 0.0505, y: 0.0525, col: PAL.red, b: 0.0015 });
  tape(p, -0.008, 0.02, [[0.0215, 0.028], [0.0215, 0.0515], [0.0115, 0.0635], [-0.0115, 0.0635], [-0.0215, 0.0515], [-0.0215, 0.024]], 0.0015);
  return p;
}

const SIGHT = { x: -0.108, y: 0.222, f: B + 0.02 }, BOX = { x: -0.1, y: 0.052, f: B + 0.052 };
function bundle() {
  const p = new Part('frame');
  p.at({ f: -H.f, y: -H.y }, () => {
    TUBES.forEach(([x, y], i) => {
      const c = ROCKET_COLORS[i], o = { n: 12, turn: 0, x, y: Y + y, caps: false };
      p.lathe([[B + 0.08, RI, PAPPE, MATT], [B, RI, W, LACK], [B, R - 0.002, W, LACK], [B + 0.002, R, W, LACK], [B + 0.02, R]], o);
      p.lathe([[F - 0.026, R, W, LACK], [F, R, W, LACK], [F, RI, PAPPE, MATT], [B + 0.08, RI]], o);
      if (i % 2) candy(p, B + 0.02, F - 0.026, R, c, W, { ...o, step: 0.17, share: 0.3, at: 0.2 });
      else p.lathe([[B + 0.02, R, c, LACK], [0.225, R, W, LACK], [0.24, R, c, LACK], [0.40, R, W, LACK], [0.415, R, c, LACK], [F - 0.026, R]], o);
    });
    plate(p, B + 0.014, 0.008, 0.079, 0.018, PAL.iron, STAHL);
    plate(p, F - 0.03, 0.007, 0.079, 0.018, PAL.iron, STAHL);
    // Schellen mit Spannschraube
    for (const f of [0.165, 0.33]) {
      band(p, f, 0.022, 0.004, PAL.steel, METALL);
      p.box(0.014, 0.011, 0.018, { f: f + 0.011, y: Y + S + R + 0.008, x: -S + 0.006, col: PAL.steel, surf: METALL, b: 0.002 });
      bolt(p, f + 0.011, Y + S + R + 0.0095, -S - 0.002, -90, 0.0055, 0.008, PAL.brass);
    }
    // Gewindestangen mit Muttern halten die beiden Platten
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
      p.lathe([[B + 0.004, 0.004], [F - 0.018, 0.004]], { n: 4, x: sx * 0.0685, y: Y + sy * 0.0685, col: D, surf: MATT });
      bolt(p, B + 0.014, Y + sy * 0.0685, sx * 0.0685);
    }

    // Trageschiene mit gedrechseltem Holzgriff
    p.box(0.33, 0.012, 0.036, { f: 0.29, y: 0.022, col: D, surf: SATIN, b: 0 });
    p.at({ f: 0.33, y: 0.016, pitch: 98 }, () => p.lathe([[-0.118, 0.011], [-0.110, 0.0175], [-0.07, 0.018], [-0.03, 0.0148], [-0.014, 0.0165, PAL.brass, METALL], [0, 0.0165]], { n: 8, col: WOOD, surf: HOLZ }));

    // Zündkasten mit Deckel, vier Klemmen, vier Kabel zu den Rohren
    const z = B + 0.013;
    p.box(0.078, 0.052, 0.034, { f: BOX.f, y: 0.047, x: BOX.x, col: WOOD, surf: HOLZ, b: 0.002, edge: 1.2 });
    p.box(0.082, 0.009, 0.038, { f: BOX.f, y: 0.0765, x: BOX.x, col: PAL.red, b: 0.002 });
    text(p, 'TNT', z - 0.0006, 0.028, BOX.x - 0.0135, 0.0115, D);
    const X = [-0.1125, -0.1042, -0.0958, -0.0875], K = 0.063;
    for (const x of X) p.box(0.008, 0.006, 0.006, { f: z, y: K, x, col: PAL.brass, surf: METALL, b: 0 });
    [
      [[z - 0.018, 0.070, -0.114], [z - 0.028, 0.098, -0.112], [z - 0.026, 0.126, -0.099], [B - 0.008, Y + S + 0.002, -0.080], [B + 0.003, Y + S, -S - RI + 0.002]],
      [[z - 0.016, 0.064, -0.103], [z - 0.029, 0.082, -0.096], [z - 0.024, 0.104, -0.074], [B - 0.006, Y + 0.0025, -0.045], [B - 0.006, 0.108, -0.012], [B + 0.003, Y + S - 0.013, S - 0.026]],
      [[z - 0.014, 0.060, -0.095], [z - 0.026, 0.072, -0.090], [z - 0.022, 0.096, -0.070], [B - 0.006, Y - 0.0025, -0.045], [B - 0.006, 0.098, -0.012], [B + 0.003, Y - S + 0.013, S - 0.026]],
      [[z - 0.018, 0.057, -0.087], [z - 0.022, 0.058, -0.079], [B + 0.003, Y - S, -S - RI + 0.002]],
    ].forEach((pts, k) => wire(p, [[z, K, X[k]], ...pts], 0.0024, ROCKET_COLORS[(k + 1) % 4], SATIN, { n: 4, k: 0.72, soft: 9 }));
    tape(p, BOX.f + 0.006, 0.024, [[-0.0665, 0.094], [-0.083, 0.0818], [-0.1197, 0.0818], [-0.1197, 0.072], [-0.1180, 0.0195], [-0.085, 0.0195], [-0.060, 0.036]]);

    // Kimme und Korn links oben, frei neben dem Bündel
    p.lathe([[SIGHT.f, 0.0135], [SIGHT.f, 0.0168], [SIGHT.f + 0.006, 0.0168], [SIGHT.f + 0.006, 0.0135], [SIGHT.f, 0.0135]], { n: 12, x: SIGHT.x, y: SIGHT.y, col: D, surf: SATIN, caps: false });
    for (const f of [B + 0.018, F - 0.026]) p.at({ f, x: -0.0885, y: 0.185, roll: 36 }, () => p.box(0.004, 0.056, 0.012, { ...{ col: PAL.iron, surf: STAHL }, b: 0 }));
    star(p, F - 0.026, SIGHT.y - 0.0135, SIGHT.x, 0.014, 0.005, FIRE, METALL, [1, -1]);

    // Jahresschild
    p.at({ f: B + 0.012, y: Y + 0.094, roll: -3 }, () => { p.box(0.004, 0.034, 0.088, { col: W, surf: MATT, b: 0.0015 }); text(p, '2027', -0.0026, -0.0115, -0.0372, 0.023, PAL.navy); star(p, 0.0024, 0, 0, 0.013, 0.002, PAL.red, LACK, [-1]); });
  });
  return p;
}

// Neues Bündel mit Gummiband, Ursprung hinten in der Mitte. Die linke Hand hält es von unten wie einen Viererpack, so bleiben alle
// Böden zu sehen. Kürzer als im Rohr, sonst stecken die Spitzen schon beim Ansetzen in der Wand.
const PUSH = 0.045; // so weit vor dem Ziel stößt die Hand an die Rohre, den Rest rutschen die Raketen beim Schlag von allein
function bouquet() {
  const p = new Part('pack');
  TUBES.forEach(([x, y], i) => p.at({ x, y }, () => {
    rocket(p, i, { r: RR, len: 0.10, cap: 0.07, over: 1.09, step: 3.4 });
    p.box(0.08, 0.0055, 0.0065, { f: -0.04, x: RR * 0.5, y: -RR * 0.5, col: WOOD, surf: HOLZ, b: 0 });
  }));
  band(p, 0.062, 0.012, 0.0025, PAL.blue, MATT, RR, 0);
  return p;
}

export function build() {
  const root = new THREE.Group();
  root.add(shade(chassis()).mesh());
  const trigger = new Part('trigger');
  trigger.prof([[0.005, 0.004], [0.004, -0.012], [0.012, -0.026], [0.006, -0.026], [-0.004, -0.012], [-0.004, 0.004]], 0.009, { col: PAL.red, b: 0.0015 });
  const trig = trigger.mesh(); trig.position.set(0, 0.008, -0.045); root.add(trig);

  // Rohrbündel: Ursprung am Scharnier, klappt auf wie eine Doppelflinte (hinten hoch, deshalb ist travel.hinge negativ)
  const frame = new THREE.Group(); frame.name = 'frame'; frame.position.set(0, H.y, -H.f);
  frame.add(shade(bundle(), H.y, H.f).mesh()); root.add(frame);

  // T-Griff des Zündkastens. hand.js bewegt nur den Abzug, der Griff fährt im selben Moment 24 mm nach unten
  const pl = new Part('plunger');
  pl.at({ pitch: 90 }, () => pl.lathe([[-0.02, 0.0035], [0.036, 0.0035]], { n: 6, caps: false })).tubeX(0.05, 0.0068, { y: 0.036, n: 8, col: D, surf: SATIN, b: 0.002 });
  const plunger = pl.mesh(); plunger.position.set(BOX.x, 0.081 - H.y, H.f - BOX.f + 0.018); frame.add(plunger);
  const down = new THREE.Matrix4();
  plunger.onBeforeRender = () => plunger.matrixWorld.multiply(down.makeTranslation(0, -0.024 * Math.min(1, Math.abs(trig.quaternion.x) * 8.2), 0));

  // Die vier Raketen. Ursprung jeder Gruppe auf der Rohrachse an der hinteren Öffnung
  const rounds = TUBES.map(([x, y], i) => {
    const g = new THREE.Group(), p = new Part('rakete');
    p.at({ f: SINK }, () => seated(p, i));
    g.add(p.mesh()); g.position.set(x, Y + y - H.y, H.f - B);
    frame.add(g);
    return g;
  });
  const pack = shade(bouquet(), 0, 0, { r: RR, y0: 0, a: 0, b: 0.16 }).mesh(); pack.visible = false; root.add(pack);

  const points = {
    gripR: node(0, -0.032, 0, -12), gripL: node(0.3385 - H.f, -0.045 - H.y, 0, 8), muzzle: node(F + 0.07, Y), eject: node(B - 0.02, Y, 0, 0, -90), sight: node(SIGHT.f, SIGHT.y, SIGHT.x),
    packIn: node(B + SINK - PUSH - H.f, Y - H.y), packHand: node(-0.005, 0, 0, 24, -90, 90),
  };
  points.gripL.userData.grip = { r: 0.0175 }; points.packHand.userData.grip = { r: 0.066, along: false };
  for (const k of ['gripR', 'muzzle', 'eject', 'sight']) root.add(points[k]);
  frame.add(points.gripL, points.packIn);
  return { root, parts: { frame, rounds, pack, trigger: trig }, points, travel: { hinge: -38 }, hold: { x: 0.33, y: -0.23, z: -0.375, yaw: -1.5, ads: 0.34 } };
}

// Für Gegner: gleiche Umrisse und Farben mit wenigen Flächen. Der vordere Griff sitzt 10 cm weiter hinten als in der eigenen Hand:
// Die Arme der Figuren sind kurz, sonst schieben sie sich den Schaft in den Bauch
export function buildWorld() {
  const GRIP = 0.24;
  const p = new Part('world'), box = (l, h, w, f, y, x, col) => p.box(l, h, w, { f, y, x, col, b: 0 });
  TUBES.forEach(([x, y], i) => {
    const c = ROCKET_COLORS[i];
    p.lathe([[B, R, c], [B, R, W], [B + 0.03, R, c], [F - 0.035, R, W], [F, R, W], [F, RR, c], [F + 0.07, 0]], { n: 6, x, y: Y + y, turn: 0 });
    box(0.06, 0.006, 0.006, B - 0.03, Y + y - 0.012, x + 0.012, WOOD);
  });
  for (const f of [B + 0.018, F - 0.026]) box(0.01, 0.158, 0.158, f, Y, 0, PAL.iron);
  for (const f of [0.176, 0.341]) p.loft([{ f: f - 0.011, pts: hull(R + 0.004, Y) }, { f: f + 0.011, pts: hull(R + 0.004, Y) }], { col: PAL.steel, caps: false });
  // Schaft kürzer als in der eigenen Hand: länger als 16,5 cm hinter dem Griff schaut er den Figuren im Slide aus dem Rücken
  box(0.252, 0.042, 0.042, -0.019, 0.030, 0, WOOD);
  box(0.02, 0.13, 0.056, -0.155, 0.012, 0, PAL.plum);
  p.at({ y: -0.035, pitch: -12 }, () => box(0.04, 0.11, 0.035, 0, 0, 0, PAL.black));
  p.at({ f: GRIP, y: -0.045, pitch: 8 }, () => box(0.032, 0.15, 0.032, 0, 0.012, 0, WOOD));
  box(0.078, 0.052, 0.034, BOX.f, 0.047, BOX.x, WOOD); box(0.082, 0.009, 0.038, BOX.f, 0.0765, BOX.x, PAL.red);
  box(0.008, 0.036, 0.008, BOX.f - 0.018, 0.098, BOX.x, PAL.steel); box(0.012, 0.012, 0.05, BOX.f - 0.018, 0.117, BOX.x, D);
  box(0.004, 0.034, 0.088, B + 0.012, Y + 0.094, 0, W); text(p, '2027', B + 0.0094, Y + 0.0825, -0.0372, 0.023, PAL.navy);
  return { part: shade(p), gripRight: [0, -0.032, 0], gripLeft: [0, -0.045, -GRIP], muzzle: [0, Y, -(F + 0.07)], back: 0.06, rise: 0.12, melee: false };
}
