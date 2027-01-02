// Kutter: die Schrotflinte eines alten Fischkutters. Roter Rumpf mit weißer Scheuerleiste, Anker am Heck, warmes Holz.
import { THREE } from '../../../js/lib.js';
import { Part, PAL, SURF, node } from '../kit.js';
import { LEFT_UNDER } from './arms.js';

const RED = 0x982106, GLOSS = 0xac2809;                       // PAL.red, tiefer: Die Sonne hellt große Flächen stark auf
const PAINT = [0.82, 0, 0], BRASS = [0.36, 0.42, 0];          // große Flächen seidig, nur Kanten glänzen
const GOLD = 0xefab36, BLUED = 0x44525f, STEEL = 0x8d9aa3, LEATHER = 0x1c2024;
const CASE = 0xc42c1a, HOLE = 0x05070a, DARKNESS = [1, 1, 0]; // Patronenhülse, Löcher ohne jeden Glanz
const BORE = 0.066, TUBE = 0.030, LINE = 0.1070;              // Höhe von Laufachse, Röhrenmagazin und Visierlinie
const WOOD = [0xaf7a45, 0xa3703d, 0xb8824d, 0x9b6838], DEEP = [0x74481f, 0x6b4019, 0x7c4f26, 0x643b17]; // Maserung, Rillen

const V = (x, y, f) => new THREE.Vector3(x, y, -f);
const X = V(1, 0, 0), Y = V(0, 1, 0), FORE = V(0, 0, 1), AFT = V(0, 0, -1);
const both = (half) => [...half, ...half.map(([x, ...r]) => [-x, ...r]).reverse()]; // rechte Hälfte von oben nach unten, links gespiegelt

// Haut über Ringe aus [x, y, f] mit gleich vielen Ecken. paint(k, i) färbt Fläche i im Abschnitt k (Deckel: i = -1):
// Farbe, [Farbe, Oberfläche, Helligkeit] oder null für ein Loch.
function skin(p, rings, paint, surf = SURF.lack, caps = true) {
  const R = rings.map((r) => r.map((q) => V(...q))), n = R[0].length, e = R.length - 1;
  const mid = R.map((r) => r.reduce((a, q) => a.addScaledVector(q, 1 / n), new THREE.Vector3()));
  const tone = typeof paint === 'function' ? paint : () => paint;
  const face = (pts, ref, c) => {
    if (c === null) return;
    const [col, s = surf, k = 1] = typeof c === 'number' ? [c] : c;
    p.face(pts, ref, col, s, k);
  };
  for (let k = 0; k < e; k++) for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    face([R[k][i], R[k][j], R[k + 1][j], R[k + 1][i]], mid[k].clone().add(mid[k + 1]).multiplyScalar(0.5), tone(k, i));
  }
  if (caps) for (const [a, b] of [[0, 1], [e, e - 1]]) face(R[a], { n: mid[a].clone().sub(mid[b]) }, tone(Math.min(a, e - 1), -1));
}

// Erhabenes Relief mit schrägen Kanten: Umriss [[u, v], ...] in mm gegen den Uhrzeiger, Ebene durch o mit den Achsen U und W
function relief(p, o, U, W, h, outline, col, surf, holes = []) {
  const N = U.clone().cross(W), at = ([u, v], n) => o.clone().addScaledVector(U, u / 1000).addScaledVector(W, v / 1000).addScaledVector(N, n);
  const inset = (L) => L.map((q, i) => {
    const a = L[(i + L.length - 1) % L.length], c = L[(i + 1) % L.length], d1 = Math.hypot(q[0] - a[0], q[1] - a[1]), d2 = Math.hypot(c[0] - q[0], c[1] - q[1]);
    const nx = (q[1] - a[1]) / d1 + (c[1] - q[1]) / d2, ny = -(q[0] - a[0]) / d1 - (c[0] - q[0]) / d2, l = Math.max(0.8, Math.hypot(nx, ny));
    return [q[0] - nx / l * 0.55, q[1] - ny / l * 0.55];
  });
  const loops = [outline, ...holes], top = loops.map(inset), all = top.flat(), flat = top.map((l) => l.map((q) => new THREE.Vector2(...q)));
  for (const t of THREE.ShapeUtils.triangulateShape(flat[0], flat.slice(1))) p.face(t.map((i) => at(all[i], h)), { n: N }, col, surf);
  loops.forEach((L, k) => L.forEach((q, i) => {
    const j = (i + 1) % L.length, r = L[j];
    p.face([at(q, 0), at(r, 0), at(top[k][j], h), at(top[k][i], h)], { n: U.clone().multiplyScalar(r[1] - q[1]).addScaledVector(W, q[0] - r[0]) }, col, surf, 1.1);
  }));
}
// Flache Schrift: Vielecke in mm auf derselben Ebene, knapp über dem Lack
function paintOn(p, o, U, W, shapes, col, surf) {
  const N = U.clone().cross(W);
  for (const L of shapes) for (const t of THREE.ShapeUtils.triangulateShape(L.map((q) => new THREE.Vector2(...q)), []))
    p.face(t.map((i) => o.clone().addScaledVector(U, L[i][0] / 1000).addScaledVector(W, L[i][1] / 1000).addScaledVector(N, 0.0006)), { n: N }, col, surf);
}
const ngon = (n, r, turn = 0.5) => Array.from({ length: n }, (_, i) => [Math.cos((i + turn) / n * Math.PI * 2) * r, Math.sin((i + turn) / n * Math.PI * 2) * r]);

// Schlitzschraube aus Messing
function screw(p, o, U, W, r = 3.2, turn = 0.8) {
  const N = U.clone().cross(W), c = Math.cos(turn), s = Math.sin(turn);
  relief(p, o, U, W, 0.0013, ngon(8, r), GOLD, BRASS);
  p.face([[-r * 0.8, -0.5], [r * 0.8, -0.5], [r * 0.8, 0.5], [-r * 0.8, 0.5]].map(([a, b]) => o.clone().addScaledVector(U, (a * c - b * s) / 1000).addScaledVector(W, (a * s + b * c) / 1000).addScaledVector(N, 0.0018)), { n: N }, HOLE, DARKNESS);
}

/* ---------------------------------------------------------------- Gehäuse */
// Halber Querschnitt von oben nach unten: Deck, Fase, Leiste, Bordwand, Kimm, Boden
const HULL = [[0.0145, 0.0880], [0.0245, 0.0838], [0.0285, 0.0748], [0.0305, 0.050], [0.029, 0.024], [0.0215, 0.0085], [0.0145, 0.0080]];
// Die Kante zwischen Fase und Bordwand wird zur erhabenen Leiste
function strake(h) {
  const [ax, ay, af] = h[1], [bx, by, bf] = h[2], l = Math.hypot(bx - ax, by - ay), u = (bx - ax) / l, v = (by - ay) / l, e = 0.0013, g = 0.0016;
  return [h[0], h[1], [ax + u * e - v * g, ay + v * e + u * g, af], [bx - u * e - v * g, by - v * e + u * g, bf], ...h.slice(2)];
}
const ANCHOR = [[1.8, 14.2], [4.1, 11.9], [4.1, 8.9], [2.5, 7.3], [7.8, 7.3], [7.8, 4.2], [2.4, 4.2], [2.4, -6.9], [5.2, -5.4], [6.6, -2.7], [4.6, -3.0], [9.4, 2.3], [11.9, -4.4], [10.1, -3.8], [8.4, -7.9], [4.8, -11.4], [1, -13.2]];

// Fischereikennzeichen am Heck: Kutter, Kaliber 12
const GLYPH = {
  K: [5.0, [0, 0], [0, 7], [1.6, 7], [1.6, 4.5], [3.3, 7], [5.2, 7], [2.8, 3.7], [5.3, 0], [3.4, 0], [1.6, 2.7], [1.6, 0]],
  U: [5.2, [0, 7], [0, 1.6], [1.4, 0], [3.8, 0], [5.2, 1.6], [5.2, 7], [3.6, 7], [3.6, 2.1], [3.1, 1.5], [2.1, 1.5], [1.6, 2.1], [1.6, 7]],
  1: [2.5, [0.9, 0], [0.9, 4.9], [0, 4.4], [0, 5.9], [1.4, 7], [2.5, 7], [2.5, 0]],
  2: [4.6, [0, 0], [0, 1.4], [2.8, 4.2], [3, 4.9], [2.7, 5.5], [1.9, 5.5], [1.6, 4.8], [0, 4.8], [0.4, 6.2], [1.5, 7], [3.2, 7], [4.4, 6.1], [4.7, 4.7], [4.1, 3.4], [2.2, 1.5], [4.7, 1.5], [4.7, 0]],
};
function label(text, gap = 1.1) {
  const out = []; let x = 0;
  for (const c of text) { if (c === ' ') { x += 2.2; continue; } const [w, ...L] = GLYPH[c]; out.push(L.map(([u, v]) => [u + x, v])); x += w + gap; }
  return out.map((L) => L.map(([u, v]) => [u - (x - gap) / 2, v]));
}

function receiver(p) {
  const at = (f, rake = 0, k = 1) => both(strake(HULL.map(([x, y]) => [x * k, 0.05 + (y - 0.05) * k, f + (y - 0.008) * rake])));
  // Heck: der Spiegel läuft schräg zum Kolbenhals herunter
  const tail = both(strake([[0.0105, 0.0365, -0.0145], [0.0145, 0.0335, -0.012], [0.0170, 0.0265, -0.006], [0.0172, 0.0190, 0.001], [0.0168, 0.0100, 0.009], [0.0135, 0.0020, 0.016], [0.0090, 0.0010, 0.017]]));
  const stern = both(strake([[0.0160, 0.0835, 0.030], [0.0235, 0.0795, 0.029], [0.0275, 0.0710, 0.027], [0.0290, 0.0480, 0.026], [0.0275, 0.0230, 0.027], [0.0205, 0.0085, 0.028], [0.0145, 0.0080, 0.028]]));
  const f0 = 0.094, f1 = 0.150;
  skin(p, [tail, stern, at(0.040), at(f0), at(f1), at(0.156, 0.16), at(0.162, 0.16, 0.90)], (k, i) => {
    if (k === 3 && (i === 4 || i === 8)) return null;                    // Auswurf rechts, Ladeöffnung unten
    if (i > 0 && i < 4 || i > 12 && i < 16) return PAL.white;
    return i === 0 || i === 16 || k === 5 || k === 1 && i === 17 ? [GLOSS] : [RED, PAINT];
  });
  // Auswurf: dunkle Kammer, darin der Verschluss
  const wall = (pts, n) => p.face(pts.map((q) => V(...q)), { n }, HOLE, DARKNESS);
  wall([[0.0285, 0.0748, f0], [0.0285, 0.0748, f1], [0.010, 0.0748, f1], [0.010, 0.0748, f0]], V(0, -1, 0));
  wall([[0.0305, 0.050, f0], [0.0305, 0.050, f1], [0.010, 0.050, f1], [0.010, 0.050, f0]], Y);
  wall([[0.010, 0.050, f0], [0.010, 0.0748, f0], [0.010, 0.0748, f1], [0.010, 0.050, f1]], X);
  for (const [f, n] of [[f0, FORE], [f1, AFT]]) wall([[0.0285, 0.0748, f], [0.0305, 0.050, f], [0.010, 0.050, f], [0.010, 0.0748, f]], n);
  p.box(0.050, 0.0215, 0.012, { f: 0.1195, y: 0.0622, x: 0.0205, col: STEEL, surf: SURF.metall, b: 0.002 });
  // Ladeöffnung: dunkler Schacht mit Zubringer
  wall([[-0.0145, 0.022, f0], [0.0145, 0.022, f0], [0.0145, 0.022, f1], [-0.0145, 0.022, f1]], V(0, -1, 0));
  for (const s of [-1, 1]) wall([[s * 0.0145, 0.008, f0], [s * 0.0145, 0.008, f1], [s * 0.0145, 0.022, f1], [s * 0.0145, 0.022, f0]], V(-s, 0, 0));
  for (const [f, n] of [[f0, FORE], [f1, AFT]]) wall([[-0.0145, 0.008, f], [0.0145, 0.008, f], [0.0145, 0.022, f], [-0.0145, 0.022, f]], n);
  p.box(0.046, 0.002, 0.021, { f: 0.121, y: 0.0165, col: STEEL, surf: SURF.stahl, b: 0, pitch: 6 });
  // Anker auf dem Spiegel
  const a = V(0, 0.0365, -0.0145), b = V(0, 0.0835, 0.030);
  const up = b.clone().sub(a).normalize();
  relief(p, a.clone().lerp(b, 0.545), X, up, 0.0017, both(ANCHOR).reverse(), GOLD, BRASS, [[[0, 12.4], [2, 11.3], [2, 9.5], [0, 8.4], [-2, 9.5], [-2, 11.3]]]);
  paintOn(p, a.clone().lerp(b, 0.835), X, up, label('KU 12'), PAL.white, SURF.satin);
  for (const f of [0.062, 0.146]) screw(p, V(0.0296, 0.034, f), FORE, Y, 3.2, f * 9);
}

/* ------------------------------------------------------------------ Holz */
// Ring zwischen Oberkante [f, y] und Unterkante [f, y], halbe Breite w
const OVAL = [[0.34, 0], [0.76, 0.09], [1, 0.34], [0.97, 0.68], [0.70, 0.91], [0.30, 1]];
const oval = ([ft, yt], [fb, yb], w) => both(OVAL.map(([x, t]) => [x * w, yt + (yb - yt) * t, ft + (fb - ft) * t]));
const grain = (k, i) => WOOD[(i * 7 + (i > 5 ? 2 : 0) + 28) % 4];

function stock(p) {
  const end = (f, k, c = 0) => oval([f, 0.035 * k + c], [f, -0.083 * k + c], 0.024 * k);
  // Holz, weiße Zwischenlage, Gummikappe
  skin(p, [
    oval([-0.0135, 0.0370], [0.018, 0.001], 0.0180), oval([-0.024, 0.021], [0.014, -0.019], 0.0174), oval([-0.047, 0.012], [0.000, -0.046], 0.0178),
    oval([-0.068, 0.014], [-0.014, -0.066], 0.0190), oval([-0.087, 0.025], [-0.046, -0.071], 0.0198), oval([-0.105, 0.037], [-0.072, -0.049], 0.0208),
    oval([-0.130, 0.040], [-0.116, -0.044], 0.0220), end(-0.258, 1), end(-0.263, 1), end(-0.279, 1.03), end(-0.284, 0.90, -0.002),
  ], (k, i) => (k < 7 ? grain(k, i) : k < 8 ? [PAL.white, SURF.satin] : [PAL.dark, SURF.matt]), SURF.holz);
}

/* ------------------------------------------------------------------ Lauf */
function barrel(p) {
  p.lathe([[0.153, 0.0168], [0.448, 0.0168], [0.494, 0.0215], [0.508, 0.0225], [0.515, 0.0212], [0.515, 0.0155, HOLE, DARKNESS], [0.470, 0.0140, HOLE, DARKNESS]], { n: 12, y: BORE, col: BLUED });
  p.lathe([[0.153, 0.0125], [0.452, 0.0125], [0.454, 0.0165], [0.468, 0.0165], [0.474, 0.0140]], { n: 10, y: TUBE, col: BLUED });
  p.lathe([[0.2115, 0.0168], [0.2130, 0.0193], [0.2210, 0.0193], [0.2225, 0.0168]], { n: 12, y: BORE, col: GOLD, surf: BRASS, caps: false });
  // Laufschelle
  const band = (f, d) => both([[0.008, BORE + 0.0168 + d], [0.0155 + d, BORE + 0.008], [0.0165 + d, BORE - 0.004], [0.0135 + d, TUBE + 0.002], [0.010 + d * 0.7, TUBE - 0.0095 - d * 0.4], [0.004, TUBE - 0.0125 - d]].map(([x, y]) => [x, y, f]));
  skin(p, [band(0.420, 0.0005), band(0.422, 0.003), band(0.437, 0.003), band(0.439, 0.0005)], STEEL, SURF.stahl);
  // Schiene auf Stegen, hinten angeschrägt, vorn das Korn auf seiner Rampe
  const S = { col: PAL.dark, surf: SURF.satin };
  p.prof([[0.040, 0.0870], [0.047, 0.0918], [0.505, 0.0918], [0.505, 0.0880], [0.160, 0.0880], [0.158, 0.0870]], 0.0095, { b: 0.0012, ...S });
  const post = (f) => [[0.0025, 0.0890, f], [0.0025, 0.0815, f], [-0.0025, 0.0815, f], [-0.0025, 0.0890, f]];
  for (let i = 0; i < 5; i++) skin(p, [post(0.199 + i * 0.070), post(0.209 + i * 0.070)], (k, j) => (j === 1 || j === 3 ? null : PAL.dark), SURF.satin);
  p.prof([[0.464, 0.0912], [0.4995, 0.0912], [0.4995, 0.1025], [0.488, 0.1025]], 0.0070, { b: 0.001, ...S });
  p.lathe([[0.4872, 0], [0.4888, 0.0047], [0.4938, 0.0066], [0.4988, 0.0047], [0.5004, 0]], { n: 8, y: LINE, col: GOLD, surf: BRASS, caps: false });
}

/* -------------------------------------------------------------- Patronen */
const R = 0.0115;
// Achse nach vorn, Ursprung in der Mitte, Messingboden hinten. shade(i) dunkelt einzelne Seiten ab.
function round(p, shade = () => 1) {
  const rows = [[-0.0325, R + 0.0012], [-0.0300, R + 0.0012], [-0.0296, R - 0.0001], [-0.0120, R - 0.0001], [0.0285, R - 0.0005], [0.0325, R - 0.004]];
  skin(p, rows.map(([f, r]) => ngon(8, r * 1000).map(([x, y]) => [x / 1000, y / 1000, f])), (k, i) => [k < 3 ? GOLD : CASE, k < 3 ? BRASS : PAINT, shade(i)]);
  const o = V(0, 0, -0.0325);
  p.face(ngon(6, 4.4).map(([a, b]) => o.clone().add(V(a / 1000, b / 1000, -0.0003))), { n: AFT }, 0x6a4312, BRASS);
  p.face(ngon(6, 3.2).map(([a, b]) => o.clone().add(V(a / 1000, b / 1000, -0.0006))), { n: AFT }, 0xc9cfd2, SURF.metall);
}

// Halter an der linken Seite, dem Spieler zugewandt. Die Patronen lehnen nach hinten, damit er auf die Messingböden schaut.
function holder(p) {
  const LEAN = Math.tan(18 * Math.PI / 180), STEP = 0.0250, F0 = 0.0400, XP = -0.0315, XC = XP - 0.0025 - R, YC = 0.037;
  const s = (f, y) => f - (y - YC) * LEAN;
  p.prof([[s(0.0185, 0.016), 0.016], [s(0.156, 0.016), 0.016], [s(0.156, 0.060), 0.060], [s(0.0185, 0.060), 0.060]], 0.005, { x: XP, col: PAL.dark, surf: SURF.satin, b: 0.0014 });
  // Seiten zur Nachbarpatrone sind dunkler, so bleibt jede einzeln lesbar
  for (let i = 0; i < 5; i++) p.at({ f: F0 + i * STEP, y: YC, x: XC, pitch: -72 }, () => round(p, (j) => (j < 0 ? 1 : [0.8, 0.65, 0.85, 1, 0.9, i ? 0.7 : 1, i ? 0.75 : 1, 0.6][j])));
  // Lederschlaufen: ein Band in Wellen um alle fünf, an beiden Enden bis auf die Platte gezogen
  const A = 0.0054, B = 0.0131, FE = F0 + 4 * STEP, back = -0.0135, wave = [[F0 - 0.0112, back], [F0 - B, -A], [F0 - B, A]];
  for (let i = 0; i < 5; i++) { const c = F0 + i * STEP; if (i) wave.push([c - STEP / 2, A - 0.0005]); wave.push([c - A, B], [c + A, B]); }
  wave.push([FE + B, A], [FE + B, -A], [FE + 0.0112, back]);
  const y0 = 0.026, y1 = 0.041, at = ([f, d], y) => V(XC - d, y, s(f, y));
  for (let i = 0; i + 1 < wave.length; i++) p.face([at(wave[i], y0), at(wave[i + 1], y0), at(wave[i + 1], y1), at(wave[i], y1)], { n: V(wave[i][0] - wave[i + 1][0], 0, wave[i][1] - wave[i + 1][1]) }, LEATHER, SURF.satin);
  for (const t of THREE.ShapeUtils.triangulateShape(wave.map((q) => new THREE.Vector2(...q)), [])) p.face(t.map((i) => at(wave[i], y1)), { n: Y }, LEATHER, SURF.satin, 1.5);
  screw(p, V(XP - 0.0025, 0.0535, s(0.0228, 0.0535)), AFT, Y, 2.6, 2.1);
}

/* --------------------------------------------- Abzug und Vorderschaft */
function guard(p) {
  p.prof([[0.010, 0.018], [0.015, -0.012], [0.026, -0.024], [0.064, -0.024], [0.080, -0.010], [0.091, 0.018]], 0.013, {
    col: PAL.dark, surf: SURF.satin, b: 0.0015, holes: [[[0.0185, 0.0100], [0.0205, -0.0105], [0.028, -0.0195], [0.062, -0.0195], [0.075, -0.0075], [0.080, 0.0100]]],
  });
}

function pump(p) {
  const U = [[0.0105, 0.0530], [0.0232, 0.0500], [0.0282, 0.0350], [0.0240, 0.0105], [0.0105, 0.0015]];
  const at = (f, k) => both(U.map(([x, y]) => [x * k, 0.030 + (y - 0.030) * k, f]));
  const S = [at(0.262, 0.84), at(0.268, 0.97)];
  for (let i = 0; i < 5; i++) { const f = 0.271 + i * 0.0234; S.push(at(f, 1), at(f + 0.0150, 1), at(f + 0.0192, 0.86)); }
  S.push(at(0.388, 1), at(0.395, 0.97), at(0.401, 0.84));
  skin(p, S, (k, i) => (i === 9 && k < S.length - 2 ? null : k > 2 && k < 17 && k % 3 !== 2 ? DEEP[(i * 7) % 4] : grain(k, i)), SURF.holz);
  for (const s of [-1, 1]) p.box(0.16, 0.009, 0.004, { f: 0.19, y: 0.040, x: s * 0.0185, col: STEEL, surf: SURF.stahl, b: 0 });
}

function trigger() {
  const p = new Part('trigger'), g = new THREE.Group();
  p.prof([[-0.004, 0.004], [-0.006, -0.010], [-0.001, -0.022], [0.004, -0.021], [0.000, -0.010], [0.004, 0.004]], 0.007, { col: STEEL, surf: SURF.stahl, b: 0.001 });
  g.add(p.mesh()); g.position.set(0, 0.008, -0.050);
  return g;
}

export function build() {
  const root = new THREE.Group(), body = new Part('body'), slide = new Part('pump'), sp = new Part('shell');
  receiver(body); stock(body); barrel(body); holder(body); guard(body); pump(slide); round(sp);
  const pumpM = slide.mesh(), trig = trigger();
  const shell = sp.mesh(); shell.visible = false;
  root.add(body.mesh(), pumpM, trig, shell);
  const points = {
    gripR: node(-0.006, -0.008, 0, -26), gripL: node(0.328, 0.026, 0, LEFT_UNDER.pitch, LEFT_UNDER.yaw, LEFT_UNDER.roll), muzzle: node(0.517, BORE), eject: node(0.119, 0.064, 0.030),
    sight: node(0.040, LINE), shellIn: node(0.1205, 0.002, 0, 36), shellHand: node(-0.045, 0, 0, 90, -90, 90),
  };
  for (const k of ['gripR', 'muzzle', 'eject', 'sight', 'shellIn']) root.add(points[k]);
  points.gripL.userData.grip = { r: 0.031 };
  points.shellHand.userData.grip = { r: 0.0125, along: true, curl: 0.42 }; // offene Hand von unten: Die Patrone liegt sichtbar zwischen Daumen und Fingern
  pumpM.add(points.gripL);
  return { root, parts: { pump: pumpM, trigger: trig, shell }, points, travel: { pump: 0.09, trigger: 18 }, hold: { x: 0.155, y: -0.142, z: -0.255, yaw: 8, roll: -7, ads: 0.22 } };
}

// Für Gegner: gleiche Silhouette und Farben, alles Kleine ist weg
export function buildWorld() {
  const p = new Part('world'), IRON = 0x34404b;
  const half = [[0.0145, 0.0880], [0.0245, 0.0838], [0.0290, 0.0740], [0.0305, 0.045], [0.0215, 0.0080]];
  const at = (f, k = 1) => both(half.map(([x, y]) => [x * k, 0.05 + (y - 0.05) * k, f]));
  const tail = both([[0.0105, 0.0365, -0.0145], [0.0145, 0.0335, -0.012], [0.0170, 0.0265, -0.006], [0.0172, 0.0140, 0.006], [0.0110, 0.0010, 0.017]]);
  const stern = both([[0.0160, 0.0850, 0.032], [0.0240, 0.0810, 0.031], [0.0285, 0.0715, 0.030], [0.0290, 0.0450, 0.030], [0.0205, 0.0085, 0.030]]);
  skin(p, [tail, stern, at(0.040), at(0.162)], (k, i) => (i === 1 || i === 7 ? PAL.white : PAL.red));
  const O = [[0.55, 0], [1, 0.3], [0.9, 0.8]], ring = ([ft, yt], [fb, yb], w) => both(O.map(([x, t]) => [x * w, yt + (yb - yt) * t, ft + (fb - ft) * t]));
  skin(p, [ring([-0.013, 0.037], [0.018, 0], 0.018), ring([-0.047, 0.012], [0, -0.050], 0.0178), ring([-0.075, 0.018], [-0.030, -0.070], 0.0195), ring([-0.110, 0.038], [-0.082, -0.048], 0.021),
    ring([-0.258, 0.035], [-0.258, -0.086], 0.024), ring([-0.264, 0.035], [-0.264, -0.086], 0.024), ring([-0.284, 0.034], [-0.284, -0.085], 0.0235)], (k) => [PAL.wood, PAL.wood, PAL.wood, PAL.wood, PAL.white, PAL.dark][k]);
  p.lathe([[0.155, 0.0185], [0.448, 0.0168], [0.498, 0.0222], [0.515, 0.0212], [0.515, 0.0150, HOLE], [0.490, 0.0140, HOLE]], { n: 8, y: BORE, col: IRON, caps: false });
  p.lathe([[0.155, 0.0130], [0.474, 0.0145]], { n: 6, y: TUBE, col: IRON });
  p.box(0.018, 0.074, 0.038, { f: 0.429, y: 0.050, col: PAL.steel, b: 0 }).box(0.460, 0.006, 0.0095, { f: 0.275, y: 0.0895, col: PAL.dark, b: 0 }).box(0.010, 0.014, 0.009, { f: 0.494, y: 0.0990, col: PAL.brass, b: 0 });
  const U = [[0.012, 0.053], [0.0282, 0.040], [0.0190, 0.003]], slide = (f, k = 1) => both(U.map(([x, y]) => [x * k, 0.030 + (y - 0.030) * k, f]));
  skin(p, [slide(0.262, 0.9), slide(0.283), slide(0.290), slide(0.327), slide(0.334), slide(0.371), slide(0.378), slide(0.401, 0.9)], (k) => (k % 2 ? 0x8a5c30 : PAL.wood));
  // Patronen: je drei Seiten und der Messingboden
  const q = ([f, d], y) => V(-d, y, f - (y - 0.037) * 0.32);
  for (let i = 0; i < 5; i++) {
    const c = 0.040 + i * 0.025, L = [[c - 0.0112, 0.029], [c - 0.0068, 0.056], [c + 0.0068, 0.056], [c + 0.0112, 0.029]];
    for (let j = 0; j < 3; j++) for (const [y0, y1, col] of [[0.006, 0.047, 0xd83a22], [0.047, 0.069, PAL.brass]])
      p.face([q(L[j], y0), q(L[j + 1], y0), q(L[j + 1], y1), q(L[j], y1)], q([c, 0.029], (y0 + y1) / 2), col);
    p.face(L.map((l) => q(l, 0.069)), { n: Y }, PAL.brass);
  }
  p.prof([[0.012, 0.012], [0.024, -0.024], [0.068, -0.024], [0.091, 0.012]], 0.012, { col: PAL.dark, b: 0, holes: [[[0.020, 0.008], [0.029, -0.019], [0.064, -0.019], [0.081, 0.008]]] });
  return { part: p, gripRight: [0, -0.008, 0.006], gripLeft: [0, 0.027, -0.306], muzzle: [0, BORE, -0.517], back: 0.09, rise: 0.16, melee: false };
}
