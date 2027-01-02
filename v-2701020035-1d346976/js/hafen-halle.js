// Einrichtung vom Kranplatz: Lagerhalle, Kran und Platz. Reine Daten wie js/map.js, aufgerufen von dort.
// Fest ist, was so groß ist, dass man dagegen läuft oder dahinter steht. Farbe, Schilder und Kleinkram sind Deko ohne Kollision.
import { COL } from './mapkit.js';

const PAP = 0xc79a62, PAP2 = 0xa87a45, TAPE = 0xe6d3a6, PAPER = 0xf1ede0, DADO = 0x2a8580, DADO2 = 0x1c5a58, SACK = 0xd6c69e, RUBBER = 0x1f262b, TRACK = 0x8f8c84, OIL = 0x4b4a55, GREEN = 0x3f8f5a, INK = '#20262c', WHITE = '#f6f4ec';

export function halle({ B, R, X, O, beam, put, labels, lamp, roofY }) {
  /* --------------------------------------------------------------- Helfer */
  const thin = { decor: true, thin: true };
  const deco = (col, o) => ({ ...thin, mat: 'plain', col, cell: 4, ...o }), box = (col, o) => ({ mat: 'plain', col, cell: 3, ...o }), iron = (col, o) => ({ mat: 'steel', col, cell: 3, ...o }), wood = (o) => ({ mat: 'wood', col: COL.wood, cell: 3, ...o });
  const text = (t, x, y, z, yaw, w, h, ink = WHITE, o) => labels.push({ text: t, x, y, z, yaw, w, h, ink, ...o });
  // Farbe, Aufkleber, Blech: nur vorn und hinten, ohne Kanten. n zeigt zum Betrachter. Die Rückseite steckt 8 cm tief in dem, worauf
  // die Farbe liegt, js/meshgen.js lässt sie weg: vier Ecken statt zwanzig, und der Körper bleibt trotzdem geschlossen (prüft modules/ui)
  const face = (v, n, col, o) => put([...v, ...v.map((p) => p.map((a, k) => a - n[k] * 0.08))], [v.map((_, i) => i), v.map((_, i) => v.length + i)], { ...thin, mat: 'paint', col, cell: 4, ...o });
  const floor = (pts, col, y = 0.014, o) => face(pts.map(([x, z]) => [x, y, z]), [0, 1, 0], col, o);
  const DIR = { n: [0, 0, -1], s: [0, 0, 1], e: [1, 0, 0], w: [-1, 0, 0] };
  const pane = (to, at, pts, col, o) => face(pts.map(([a, y]) => (to === 'n' || to === 's' ? [a, y, at] : [at, y, a])), DIR[to], col, o); // an einer Wand, die nach `to` schaut
  const rect = (a0, b0, a1, b1) => [[a0, b0], [a1, b0], [a1, b1], [a0, b1]];
  const ngon = (n, r, a = 0, b = 0, turn = 0, r2 = r) => Array.from({ length: n }, (_, i) => { const w = turn + i / n * 6.28319; return [a + Math.cos(w) * r, b + Math.sin(w) * r2]; });
  const strip = (x0, z0, x1, z1, w, col, y, o) => { const l = Math.hypot(x1 - x0, z1 - z0), a = -(z1 - z0) / l * w / 2, b = (x1 - x0) / l * w / 2; return floor([[x0 + a, z0 + b], [x1 + a, z1 + b], [x1 - a, z1 - b], [x0 - a, z0 - b]], col, y, o); };
  const rod = (a, b, r, col, o) => { // Stange oder Kabel: drei Seiten, keine Enden
    const d = a.map((v, k) => b[k] - v), l = Math.hypot(...d), f = Math.hypot(d[0], d[2]), s = f < 1e-3 * l ? [1, 0, 0] : [-d[2] / f, 0, d[0] / f];
    const u = [d[1] * s[2] - d[2] * s[1], d[2] * s[0] - d[0] * s[2], d[0] * s[1] - d[1] * s[0]].map((v) => v / l);
    const at = (p) => [0.52, 2.62, 4.71].map((w) => p.map((v, k) => v + (s[k] * Math.cos(w) + u[k] * Math.sin(w)) * r));
    return put([...at(a), ...at(b)], [[0, 1, 4, 3], [1, 2, 5, 4], [2, 0, 3, 5]], deco(col, { cell: 14, ...o }));
  };
  const wire = (pts, r, col, o) => pts.slice(1).forEach((p, i) => rod(pts[i], p, r, col, o));
  const drum = (axis, from, to, a, y, r, n, o) => X(axis, from, to, ngon(n, r, a, y, Math.PI / n), o); // liegende Walze
  const thing = (x, y, z, deg = 0) => { const a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), pt = (u, h, v) => [x + u * c + v * s, y + h, z - u * s + v * c], p = (u, h, v, su, sh, sv, o) => R(...pt(u, h, v), su, sh, sv, deg, o); p.pt = pt; return p; };
  // Vier Seiten ohne Deckel und Boden: Farbring um einen Pfeiler
  const wrap = (x0, y0, z0, x1, y1, z1, col, o) => put([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], [[0, 4, 5, 1], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 4, 0]], { ...thin, mat: 'paint', col, cell: 4, ...o });
  // Karton mit Klebeband auf der Seite, die nach Süden zeigt
  const parcel = (x0, y, z0, x1, h, z1, col = PAP) => { B(x0, y, z0, x1, y + h, z1, box(col)); const m = (x0 + x1) / 2; pane('s', z1 + 0.012, rect(m - 0.05, y, m + 0.05, y + h), TAPE); };
  // Verbotsschild ohne Worte: Hier wird nicht gestanden
  const noStanding = (to, at, a, y, d) => {
    pane(to, at, ngon(14, 0.42, a, y), 0xd8321f); pane(to, at + d, ngon(14, 0.33, a, y), PAPER);
    pane(to, at + d * 2, [[a - 0.1, y - 0.04], [a + 0.1, y - 0.04], [a + 0.13, y + 0.13], [a - 0.13, y + 0.13]], COL.dark); pane(to, at + d * 2, ngon(6, 0.075, a, y + 0.21), COL.dark);
    for (const q of [-0.1, 0.03]) pane(to, at + d * 2, rect(a + q, y - 0.27, a + q + 0.07, y - 0.04), COL.dark);
    pane(to, at + d * 3, [[a - 0.27, y + 0.2], [a - 0.2, y + 0.27], [a + 0.27, y - 0.2], [a + 0.2, y - 0.27]], 0xd8321f);
  };

  /* --------------------------------------------- Halle: Farbe und Dachstuhl */
  // Ölsockel rundum, darüber hinten der Spruch auf blauem Band. Beides sieht man von draußen durch Tore und Fenster
  for (const [to, at, a, b] of [['s', -33.5, -19.5, 19.5], ['e', -19.5, -33.5, -30.5], ['e', -19.5, -26.5, -20.5], ['w', 19.5, -33.5, -30.5], ['w', 19.5, -26.5, -20.5], ['n', -20.5, -19.5, -14], ['n', -20.5, -7, 7], ['n', -20.5, 14, 19.5]]) {
    const d = to === 's' || to === 'e' ? 0.014 : -0.014;
    pane(to, at + d, rect(a, 0, b, 1.1), DADO, { cell: 2.6 }); pane(to, at + d * 1.4, rect(a, 1.1, b, 1.18), DADO2, { cell: 7 });
  }
  pane('s', -33.486, rect(-19.5, 5.75, 19.5, 7.15), COL.crane, { cell: 3.4 });
  for (const y of [5.6, 7.2]) pane('s', -33.486, rect(-19.5, y, 19.5, y + 0.1), COL.white, { cell: 9 });
  text('WER STEHT, WIRD EINGELAGERT', 0, 6.42, -33.48, 0, 17, 1.05);
  for (const x of [-13, -6, 6, 13]) beam([x, roofY(-33.4) - 0.46, -33.4], [x, roofY(-20.6) - 0.46, -20.6], 0.2, 0.3, deco(COL.crane, { cell: 5 }));
  B(-19.4, 8.3, -33.5, 19.4, 8.9, -32.95, deco(0xaab5bb, { thin: false, mat: 'steel', cell: 5 }));
  for (const x of [-16, -8, 0, 8, 16]) pane('s', -32.93, rect(x - 0.6, 8.42, x + 0.6, 8.78), COL.dark, { mat: 'grate' });
  // Rohre unter dem Zwischenboden, rot ist der Sprinkler
  wire([[-19.4, 3.04, -33.42], [19.4, 3.04, -33.42]], 0.05, 0xd8321f); wire([[-19.4, 2.88, -33.44], [4.4, 2.88, -33.44], [4.4, 1.5, -33.44]], 0.035, COL.steel);

  for (const z of [-32.1, -29.2]) strip(-19.4, z, 19.4, z, 0.1, COL.signal, 0.014, { cell: 13 });
  for (const [x0, z0, x1, z1] of [[-13.2, -25, -9.4, -22.4], [15.2, -24.3, 18.8, -21.2]]) for (const [a, b, c, d] of [[x0, z0, x1, z0], [x0, z1, x1, z1], [x0, z0, x0, z1], [x1, z0, x1, z1]]) strip(a, b, c, d, 0.1, COL.signal);

  /* ----------------------------------------------- Mitte hinten: Kaffeeecke */
  B(-2.0, 1.62, -33.5, 2.0, 2.8, -33.46, deco(DADO2)); pane('s', -33.445, rect(-1.9, 1.72, 1.9, 2.7), PAPER);
  text('TAGE OHNE UNFALL', -0.45, 2.21, -33.44, 0, 2.6, 0.5, INK); pane('s', -33.43, rect(1.0, 1.8, 1.75, 2.62), COL.dark); text('0', 1.375, 2.2, -33.42, 0, 0.7, 0.72, '#ff5a3c');
  B(-1.7, 0, -33.5, 1.4, 0.9, -32.85, box(COL.blue)); B(-1.76, 0.9, -33.5, 1.46, 0.97, -32.79, wood());
  for (const x of [-1.62, -0.6, 0.42]) { pane('s', -32.835, rect(x, 0.12, x + 0.92, 0.82), 0x2f78bd); pane('s', -32.82, rect(x + 0.3, 0.68, x + 0.62, 0.73), COL.white); }
  B(-1.45, 0.97, -33.35, -0.95, 1.5, -32.98, deco(COL.dark)); pane('s', -32.965, rect(-1.38, 1.3, -1.02, 1.42), 0xd8321f); O(-1.2, 0.99, -32.88, 0.1, 0.08, 0.2, 6, deco(0x4a2c1c));
  for (const [x, c] of [[-0.55, COL.red], [-0.3, COL.yellow], [-0.02, COL.teal], [0.7, COL.white]]) B(x, 0.97, -33.12, x + 0.12, 1.1, -33, deco(c));
  B(-2.75, 0, -33.5, -2.05, 1.7, -32.8, box(0xe9ecea)); pane('s', -32.785, rect(-2.75, 1.14, -2.05, 1.17), COL.steel); pane('s', -32.785, rect(-2.16, 0.7, -2.11, 1.08), COL.steel); // Kühlschrank mit Zetteln
  for (const [x, y, c] of [[-2.65, 1.3, COL.yellow], [-2.42, 1.36, PAPER], [-2.6, 0.84, COL.teal]]) pane('s', -32.78, rect(x, y, x + 0.17, y + 0.2), c);
  // Getränkeautomat: Die Scheibe leuchtet nachts von selbst
  B(2.2, 0, -33.5, 3.4, 2.05, -32.7, box(COL.red)); pane('s', -32.685, rect(2.3, 0.72, 3.0, 1.92), COL.glass, { mat: 'glass' });
  for (let i = 0; i < 9; i++) { const x = 2.4 + i % 3 * 0.2, y = 0.84 + Math.floor(i / 3) * 0.36; pane('s', -32.67, rect(x, y, x + 0.11, y + 0.2), [COL.teal, COL.red, COL.blue, COL.white][i * 7 % 4]); }
  pane('s', -32.685, rect(2.35, 0.22, 2.95, 0.48), COL.dark); pane('s', -32.685, rect(3.1, 1.2, 3.3, 1.6), COL.dark); text('HOPS', 2.8, 0.6, -32.685, 0, 0.9, 0.2, '#fbfaf4', { big: true });

  /* ---------------------------------------------------- Regale mit Kartons */
  // load: [Fach, Abstand vom linken Pfosten, Breite, Höhe, Farbe]
  const rack = (x0, x1, y, load) => {
    const at = [0.12, 1.02, 1.92];
    for (const h of at) B(x0, y + h - 0.07, -33.45, x1, y + h, -32.62, iron(COL.red, { cell: 6 }));
    for (let i = 0; i < 4; i++) { const x = x0 + (x1 - x0) * i / 3; wrap(x - 0.05, y, -32.68, x + 0.05, y + 2.5, -32.58, COL.crane, { mat: 'steel' }); }
    load.forEach(([f, a, w, h, col], i) => parcel(x0 + a, y + at[f], -33.38, x0 + a + w, h, -32.76 + i % 3 * 0.05, col));
  };
  rack(-14.6, -8.6, 0, [[0, 0.15, 1.5, 0.76, PAP], [0, 2.2, 0.8, 0.6, COL.blue], [0, 3.1, 0.8, 0.6, COL.teal], [0, 4.3, 1.5, 0.74, PAP2], [1, 0.2, 0.9, 0.5, PAP2], [1, 1.25, 0.6, 0.72, PAP], [1, 2.3, 1.5, 0.66, PAP], [1, 4.2, 0.7, 0.44, COL.white], [1, 5, 0.8, 0.7, PAP], [2, 0.4, 1.4, 0.8, PAP], [2, 2.25, 0.7, 0.5, COL.yellow], [2, 3.1, 0.7, 0.72, PAP2], [2, 4.4, 1.2, 0.6, PAP]]);
  rack(8.4, 14.4, 0, [[0, 0.2, 0.9, 0.7, COL.teal], [0, 1.2, 0.7, 0.5, PAP], [0, 2.3, 1.5, 0.76, PAP2], [0, 4.2, 1.6, 0.7, PAP], [1, 0.15, 1.6, 0.6, PAP], [1, 2.2, 0.7, 0.72, PAP2], [1, 3, 0.8, 0.5, COL.red], [1, 4.3, 1.4, 0.7, PAP], [2, 0.3, 0.8, 0.6, PAP2], [2, 2.3, 1.5, 0.86, PAP], [2, 4.25, 0.7, 0.5, COL.white], [2, 5.05, 0.75, 0.7, PAP2]]);
  text('SCHNELL & WEG', -11.55, 1.32, -32.66, 0, 1.3, 0.26); text('NORDWIND', 12.3, 1.36, -32.66, 0, 1.2, 0.26);

  /* ---------------------------------- Westwand: Werkbank, Lochwand, Stechuhr */
  B(-19.5, 0.86, -26.1, -18.7, 0.96, -22.3, wood()); for (const z of [-26, -23.3]) { B(-19.5, 0, z, -18.8, 0.86, z + 0.9, box(COL.blue)); for (const y of [0.1, 0.36, 0.62]) pane('e', -18.785, rect(z + 0.06, y, z + 0.84, y + 0.19), 0x2f78bd); }
  B(-19.5, 1.3, -25.9, -19.46, 2.7, -22.5, deco(0xe3d9bd));
  const peg = (pts, col) => pane('e', -19.445, pts, col), [HANDLE, HEAD] = [0xc0392b, 0x55616a];
  peg(rect(-25.62, 1.55, -25.54, 2.15), COL.wood); peg(rect(-25.76, 2.15, -25.4, 2.32), HEAD); // Hammer
  peg(rect(-25.16, 1.72, -25.07, 2.3), HEAD); peg([[-25.26, 2.3], [-24.97, 2.3], [-24.95, 2.5], [-25.04, 2.4], [-25.19, 2.4], [-25.28, 2.5]], HEAD); peg(rect(-25.18, 1.5, -25.05, 1.72), HANDLE); // Schlüssel
  for (let i = 0; i < 3; i++) { const z = -24.74 + i * 0.2; peg(rect(z, 2.06, z + 0.09, 2.36), [COL.yellow, HANDLE, COL.teal][i]); peg(rect(z + 0.03, 1.72 + i * 0.07, z + 0.06, 2.06), HEAD); } // Schraubendreher
  peg([[-25.75, 1.36], [-24.8, 1.36], [-24.8, 1.42], [-25.75, 1.47]], HEAD); peg(rect(-24.8, 1.33, -24.55, 1.5), COL.wood); // Säge
  peg([[-23.95, 1.95], [-23.72, 1.8], [-23.55, 1.95], [-23.5, 1.68], [-23.36, 1.68], [-23.34, 1.95], [-22.78, 1.98], [-22.78, 2.08], [-23.1, 2.24], [-23.72, 2.24], [-23.95, 2.18]], COL.dark); // nur der Umriss: Der Niethammer ist ausgeliehen
  text('VERLIEHEN', -19.44, 2.46, -23.35, 90, 1.1, 0.2, INK);
  B(-19.2, 0.96, -25.6, -18.85, 1.2, -25.2, deco(COL.teal)); B(-19.12, 1.2, -25.62, -18.93, 1.3, -25.18, deco(HEAD)); // Schraubstock
  B(-19.3, 0.96, -23.1, -18.95, 1.24, -22.45, deco(COL.red)); rod([-19.12, 1.34, -23], [-19.12, 1.34, -22.55], 0.025, COL.dark); // Werkzeugkasten
  rod([-19.5, 3.05, -24.2], [-18.4, 3.05, -24.2], 0.04, COL.dark); lamp(-18.4, 2.6, -24.2, { power: 3, reach: 8, cable: 0.14 });
  // Fünf vor zwölf und trotzdem zu spät
  pane('e', -19.48, ngon(12, 0.4, -31.7, 2.2), COL.dark); pane('e', -19.468, ngon(12, 0.34, -31.7, 2.2), PAPER); pane('e', -19.456, [[-31.73, 2.2], [-31.67, 2.2], [-31.69, 2.42], [-31.71, 2.42]], COL.dark); pane('e', -19.456, [[-31.68, 2.18], [-31.68, 2.24], [-31.55, 2.48], [-31.52, 2.46]], 0xd8321f);
  B(-19.5, 1.25, -31.9, -19.44, 1.72, -31.5, deco(COL.steel)); pane('e', -19.43, rect(-31.85, 1.52, -31.55, 1.66), 0x8fd3a0); text('DU BIST ZU SPÄT', -19.46, 2.8, -31.95, 90, 2.4, 0.34);
  B(-19.5, 1.2, -33.1, -19.46, 1.9, -32.3, deco(COL.dark)); for (let i = 0; i < 6; i++) { const z = -33.03 + i % 3 * 0.24, y = 1.28 + (i > 2 ? 0.32 : 0); pane('e', -19.445, rect(z, y, z + 0.18, y + 0.22), i === 4 ? 0xd8321f : PAPER); }

  /* ------------------------------------ Ostwand: Spinde und Sicherungskasten */
  B(18.95, 0, -26.35, 19.5, 1.95, -24.15, box(0x9aa5ab));
  [COL.blue, null, COL.yellow, COL.teal].forEach((c, i) => {
    const z = -26.35 + i * 0.55, x = 18.935;
    if (c) { pane('w', x, rect(z + 0.03, 0.06, z + 0.52, 1.9), c); for (const y of [1.55, 1.65, 1.75]) pane('w', x - 0.012, rect(z + 0.14, y, z + 0.41, y + 0.04), COL.dark); pane('w', x - 0.012, rect(z + 0.42, 0.95, z + 0.47, 1.1), COL.white); return; }
    pane('w', x, rect(z + 0.03, 0.06, z + 0.52, 1.9), COL.dark); pane('w', x - 0.012, [[z + 0.12, 0.85], [z + 0.44, 0.85], [z + 0.4, 1.5], [z + 0.28, 1.6], [z + 0.16, 1.5]], COL.crane); // offen: Jacke, Stiefel, Tür
    for (const q of [0.12, 0.31]) B(18.8, 0, z + q, 18.94, 0.3, z + q + 0.12, deco(0x6b4a2a)); B(18.46, 0.06, z, 18.93, 1.9, z + 0.03, deco(COL.red));
  });
  O(19.2, 1.95, -25.8, 0.17, 0.09, 0.15, 7, deco(COL.white)); O(19.2, 1.95, -24.6, 0.17, 0.09, 0.15, 7, deco(COL.yellow));
  B(19.45, 1.1, -32.6, 19.5, 2, -31.8, deco(0x8d989e)); pane('w', 19.435, [[-32.38, 1.4], [-32.02, 1.4], [-32.2, 1.72]], COL.yellow); for (const z of [-32.5, -32.2, -31.9]) rod([19.46, 2, z], [19.46, 3.2, z], 0.025, COL.dark);
  rod([19.5, 3.05, -25.2], [18.4, 3.05, -25.2], 0.04, COL.dark); lamp(18.4, 2.6, -25.2, { power: 3, reach: 8, cable: 0.14 });

  /* ---------------------------------------------- Vorderwand: Tore, Fenster */
  for (const s of [-1, 1]) {
    const a = s < 0 ? -14 : 7, b = a + 7, w = s < 0 ? -18.7 : 16.3; // Tor von a bis b, Fenster ab w
    for (const [x0, x1] of [[a - 0.24, a], [b, b + 0.24]]) { pane('s', -19.98, rect(x0, 0, x1, 4.2), COL.signal, { mat: 'hazard', cell: 5 }); pane('n', -20.52, rect(x0, 0, x1, 4.2), COL.steel, { cell: 5 }); }
    B(a, 3.96, -20.3, b, 4.2, -20.2, deco(0x9fb0b6, { mat: 'sheet', cell: 8 })); pane('s', -20.185, rect(a, 3.96, b, 4.03), COL.dark, { cell: 8 }); // Rolltor, fast ganz oben
    B(a - 0.3, 4.22, -21, b + 0.3, 4.8, -20.5, deco(COL.steel, { thin: false, mat: 'steel', cell: 8 }));
    for (const [to, z, d] of [['s', -20, 0.014], ['n', -20.5, -0.014]]) { pane(to, z + d, rect(w - 0.12, 1.58, w + 2.52, 3.32), COL.white); pane(to, z + d * 2, rect(w, 1.7, w + 2.4, 3.2), COL.glass, { mat: 'glass' }); }
    noStanding('s', -19.985, s * 5.6, 2.7, 0.012);
    // Fallrohr und Rinne
    B(s * 19.75 - 0.05, 0.1, -20, s * 19.75 + 0.05, 4.95, -19.95, deco(COL.steel, { cell: 5 })); rod([s * 19.75, 4.9, -19.97], [s * 19.75, 5.05, -18.8], 0.05, COL.steel);
  }
  B(-20.7, 5, -18.8, 20.7, 5.14, -18.68, deco(0x4c6a75, { cell: 14 }));
  for (const [a, b] of [[-20, -14.24], [-6.76, 6.76], [14.24, 20]]) pane('s', -19.986, rect(a, 0, b, 0.42), 0x6f6a64, { cell: 3.4 }); // Betonsockel außen

  /* ---------------------------------------------------------- Zwischenboden */
  B(-19.4, 3.45, -33.4, -17.7, 3.6, -31.2, wood()); // Palette mit Säcken
  for (const [x, z, y, d] of [[-19, -32.9, 0, 3], [-18.15, -32.95, 0, -4], [-19, -32.1, 0, -3], [-18.15, -32.1, 0, 5], [-18.6, -32.6, 0.34, 86], [-18.5, -31.65, 0, 2]]) R(x, 3.6 + y, z, 0.82, 0.34, 0.72, d, box(SACK));
  rack(12.6, 18.6, 3.45, [[0, 0.2, 1.4, 0.7, PAP2], [0, 2.3, 0.7, 0.72, COL.red], [0, 4.2, 1.6, 0.76, PAP], [1, 0.3, 0.7, 0.5, COL.white], [1, 1.1, 0.7, 0.72, PAP], [1, 2.3, 1.5, 0.6, PAP2], [1, 4.3, 1.3, 0.7, PAP], [2, 0.25, 1.5, 0.7, PAP], [2, 2.5, 1, 0.5, COL.blue], [2, 4.4, 1.2, 0.8, PAP2]]);
  // Bretter für die Schute, der Fundort bleibt geheim
  for (const [x, c, c2, l] of [[-14.6, COL.teal, COL.white, 0.2], [-13.7, COL.yellow, COL.red, -0.12]]) {
    const p = ngon(10, 0.32, 0, 1.15, 0, 1.15).map(([a, y]) => [x + a + y * l * 0.3, 3.46 + y, -33.05 - y * 0.18]); face(p, [0, 0.18, 0.98], c, { mat: 'plain' });
    face([[x - 0.05, 3.5], [x + 0.05, 3.5], [x + 0.05 + 0.65 * l, 5.7], [x - 0.05 + 0.65 * l, 5.7]].map(([a, y]) => [a, y, -33.03 - (y - 3.46) * 0.18]), [0, 0.18, 0.98], c2);
  }

  text('MITARBEITER DES MONATS', 6.3, 5.32, -33.48, 0, 3.6, 0.3);
  for (const x of [5.1, 6.3, 7.5]) {
    pane('s', -33.486, rect(x - 0.45, 4.2, x + 0.45, 5.1), COL.wood); pane('s', -33.472, rect(x - 0.37, 4.28, x + 0.37, 5.02), 0x4f9fcf);
    pane('s', -33.458, [[x - 0.26, 4.28], [x + 0.2, 4.28], [x + 0.13, 4.62], [x + 0.13, 4.86], [x - 0.02, 4.92], [x - 0.12, 4.8], [x - 0.12, 4.6]], PAPER); pane('s', -33.446, [[x + 0.12, 4.74], [x + 0.32, 4.7], [x + 0.12, 4.83]], COL.yellow); pane('s', -33.446, rect(x + 0.02, 4.81, x + 0.07, 4.86), COL.dark);
  }

  /* -------------------------------------------------------------------- Dach */
  const slope = (x0, z0, x1, z1, col, up = 0.03, o) => face([[x0, z0], [x1, z0], [x1, z1], [x0, z1]].map(([x, z]) => [x, roofY(z) + up, z]), [0, 0.957, 0.291], col, o);
  for (const [x0, z0, x1, z1] of [[-3.95, -30.35, 3.95, -30], [-3.95, -25, 3.95, -24.65], [-3.95, -30, -3.6, -25], [3.6, -30, 3.95, -25]]) slope(x0, z0, x1, z1, COL.signal, 0.03, { mat: 'hazard', cell: 9 }); // Rand der Luke
  for (let i = 0; i < 6; i++) { const x = 6.2 + i % 3 * 4.2, z = i < 3 ? -31.6 : -28.2; slope(x, z, x + 3.8, z + 3, COL.white, 0.03); slope(x + 0.1, z + 0.1, x + 3.7, z + 2.9, 0x1c3c6e, 0.045, { mat: 'top' }); } // Solar, liegt flach auf
  text('HOPS', -12, roofY(-26.6) + 0.02, -26.6, 0, 12, 4.4, '#fbfaf4', { big: true, tilt: 73.1 });
  for (const x of [-18.6, 18.6]) { const y = roofY(-33) - 0.2; O(x, y, -33.2, 0.42, 0.42, 0.8, 8, iron(0x9fb0b6)); O(x, y + 0.86, -33.2, 0.62, 0.3, 0.26, 8, deco(COL.steel)); } // Lüfter hinten auf dem First
  { const y = roofY(-34) - 0.1, m = [-15.4, y + 3.4, -34]; rod([-15.4, y, -34], m, 0.05, COL.steel); for (const h of [2.2, 2.7, 3.2]) rod([-16.2 + h * 0.1, y + h, -34], [-14.6 - h * 0.1, y + h, -34], 0.025, COL.steel); for (const x of [-18, -13]) rod([x, y, -34], [-15.4, y + 2, -34], 0.015, COL.dark); }

  /* ---------------------------------------------------------- Seitenwände außen */
  // Westen: Korb und Freiwurflinie. Osten: Fenster
  pane('w', -20.014, rect(-24.4, 2.85, -22.6, 4.05), COL.white); pane('w', -20.026, rect(-23.85, 3.05, -23.15, 3.6), 0xd8321f); pane('w', -20.038, rect(-23.77, 3.13, -23.23, 3.52), COL.white);
  { const p = ngon(6, 0.25, -20.36, -23.5).map(([x, z]) => [x, 3.07, z]); p.forEach((a, i) => rod(a, p[(i + 1) % 6], 0.025, 0xd8321f)); for (const i of [0, 2, 4]) rod(p[i], [-20.36 + (p[i][0] + 20.36) * 0.6, 2.7, -23.5 + (p[i][2] + 23.5) * 0.6], 0.012, COL.white); }
  for (let i = 0; i < 9; i++) { const a = Math.PI / 2 + i / 9 * Math.PI, b = a + Math.PI / 9, at = (w) => [-20.9 + Math.cos(w) * 3.1, -23.5 + Math.sin(w) * 2.5]; strip(...at(a), ...at(b), 0.09, COL.white); }
  O(-20.35, 0, -22.1, 0.08, 0.13, 0.13, 6, deco(0xb5562a)); O(-20.35, 0.13, -22.1, 0.13, 0.07, 0.12, 6, deco(0xb5562a));
  for (const pts of [ngon(12, 0.82, -23.3, 4.5, 0, 0.55), ngon(9, 0.4, -24.35, 5.1), [[-24.45, 5.4], [-24.25, 5.45], [-23.85, 6.2], [-24.1, 6.25]], [[-24.2, 5.4], [-24.02, 5.3], [-23.45, 5.9], [-23.62, 6.05]], ngon(6, 0.2, -22.42, 4.72), [[-22.95, 4.35], [-22.6, 4.5], [-21.75, 3.85], [-21.85, 3.68], [-22.2, 3.75]], [[-24.05, 4.45], [-23.75, 4.2], [-24.5, 3.72], [-24.65, 3.85]]]) pane('e', 20.014, pts, COL.white);
  pane('e', 20.028, ngon(6, 0.06, -24.48, 5.18), COL.dark);
  pane('e', 20.014, rect(-25.32, 1.58, -22.68, 3.32), COL.white); pane('e', 20.028, rect(-25.2, 1.7, -22.8, 3.2), COL.glass, { mat: 'glass' });

  /* -------------------------------------------------------------------- Kran */
  text('KRANPLÄTZE MÜSSEN VERDICHTET SEIN', 0, 13.2, 6.1, 0, 24, 0.95); text('KRANPLÄTZE MÜSSEN VERDICHTET SEIN', 0, 13.2, -14.1, 180, 24, 0.95);
  for (const x of [-20.7, 20.7]) for (const z of [-13.5, 5.5]) O(x, 13.8, z, 0.16, 0.12, 0.26, 6, deco(0xff9a2a, { mat: 'lamp' })); // Warnleuchten
  for (const x of [-13, 13]) for (const z of [-13.5, 5.5]) { B(x - 0.7, 0.9, z - 0.7, x + 0.7, 0.98, z + 0.7, deco(COL.dark, { thin: false })); for (const [y, c] of [[2, COL.white], [2.5, 0xd8321f], [3, COL.white]]) wrap(x - 0.565, y, z - 0.565, x + 0.565, y + 0.5, z + 0.565, c); }
  // Leiter mit Korb am Südwestbein, bis auf den Träger
  for (const x of [-13.26, -12.74]) B(x - 0.03, 0.98, 6.2, x + 0.03, 14.7, 6.26, deco(COL.signal, { cell: 14 }));
  for (let y = 1.3; y < 13.8; y += 0.62) rod([-13.26, y, 6.23], [-12.74, y, 6.23], 0.028, COL.signal);
  for (let y = 3.6; y < 14; y += 2.05) wire([[-13.3, y, 6.23], [-13.42, y, 6.75], [-12.58, y, 6.75], [-12.7, y, 6.23]], 0.03, COL.signal);
  for (const x of [-13.42, -13, -12.58]) rod([x, 3.6, 6.76], [x, 13.85, 6.76], 0.025, COL.signal);
  // Führerstand: Rahmen, Dach, Schild. Der Kranführer ist in der Pause
  for (const x of [-16.6, -14.2]) for (const z of [2.4, 5]) B(x - 0.07, 9.95, z - 0.07, x + 0.07, 12.45, z + 0.07, deco(COL.signal));
  B(-16.8, 12.4, 2.2, -14, 12.46, 4.86, deco(COL.signal)); B(-16.75, 9.8, 2.25, -14.05, 10, 5.15, deco(COL.dark, { thin: false }));
  B(-16.9, 8.75, 3.67, -13.9, 9.4, 3.73, deco(PAPER)); for (const x of [-16.5, -14.3]) rod([x, 9.4, 3.7], [x, 9.8, 3.7], 0.02, COL.dark);
  for (const s of [1, -1]) text('GLEICH WIEDER DA', -15.4, 9.07, 3.7 + s * 0.03, s > 0 ? 0 : 180, 2.8, 0.5, INK);
  // Winde auf der Katze, Schleppkabel am Westträger, Führungsseile am Container
  drum('x', -1.3, 1.3, -5, 14.95, 0.42, 8, iron(COL.steel)); for (const x of [-1.4, 1.3]) drum('x', x, x + 0.1, -5, 14.95, 0.55, 8, deco(COL.red, { thin: false })); B(1.5, 14.5, -5.45, 2.3, 15.2, -4.55, box(COL.yellow));
  for (let i = 0; i < 6; i++) { const z = -11.6 + i * 2.6; wire([[-12.6, 11, z], [-12.6, 10.35, z + 0.55], [-12.6, 10.35, z + 2.05], [-12.6, 11, z + 2.6]], 0.035, RUBBER); }
  for (const [x, z, q] of [[-5.9, -2.85, 0.5], [5.9, -5.15, -0.4]]) wire([[x, 5.3, z], [x + q * 0.5, 3.6, z + q], [x + q * 1.5, 2.4, z + q * 0.6]], 0.025, SACK);
  // Not-Aus am Südostbein
  B(12.4, 1.35, 5.28, 12.45, 1.8, 5.72, deco(COL.yellow)); pane('w', 12.385, ngon(8, 0.13, 5.5, 1.58), 0xd8321f);

  /* ------------------------------------------------------------------- Platz */
  // Unter dem Haken: Kreis und Ansage
  floor(ngon(24, 4.98, 0, -4), 0x85878a, 0.013, { mat: 'concrete', cell: 3.4 });
  for (let i = 0; i < 24; i++) { const a = i / 24 * 6.28319, b = a + 0.2, at = (w, r) => [Math.cos(w) * r, -4 + Math.sin(w) * r]; floor([at(a, 5.3), at(b, 5.3), at(b, 4.95), at(a, 4.95)], i % 2 ? COL.white : 0xd8321f, 0.026); }
  text('HIER NICHT STEHEN', 0, 0.02, -0.7, 0, 6.2, 0.8, WHITE, { tilt: 90 });
  // Wohin die Platten werfen
  for (const s of [-1, 1]) for (const x of [9.1, 8.1, 7.1]) for (const q of [-1, 1]) floor([[s * x, -4 + q * 0.75], [s * (x - 0.3), -4 + q * 0.75], [s * (x - 0.9), -4], [s * (x - 0.6), -4]], COL.white);
  // Die Straße vor der Halle: Asphalt, Hüpferüberweg, Tempo 60 vor dem Blitzer
  floor(rect(-26, -18, 26, -15), 0x6b7279, 0.026, { mat: 'sand', cell: 3 }); strip(-26, -15, 26, -15, 0.16, COL.white, 0.04, { cell: 9 });
  for (const x of [-24, -20, -16, -12, -8, 6, 16, 20]) strip(x, -16.5, x + 2, -16.5, 0.18, COL.white, 0.04);
  for (let i = 0; i < 7; i++) floor(rect(-3.5 + i * 1.05, -17.75, -2.9 + i * 1.05, -15.3), COL.white, 0.04);
  floor(ngon(14, 1.2, 12.2, -16.5), 0xd8321f, 0.04); floor(ngon(14, 0.94, 12.2, -16.5), COL.white, 0.054); text('60', 12.2, 0.05, -16.5, 90, 1.5, 1.1, INK, { tilt: 90 });
  // Stellplätze für Lkw und Stapler
  for (const [x0, z0, x1, z1] of [[-24.5, -17, -24.5, 2.2], [-20.3, -17, -20.3, 2.2], [-24.5, 2.2, -20.3, 2.2], [19.7, -4, 19.7, 1.7], [23.1, -4, 23.1, 1.7], [19.7, 1.7, 23.1, 1.7]]) strip(x0, z0, x1, z1, 0.12, COL.white, 0.014, { cell: 5 });
  for (let i = 0; i < 4; i++) strip(19.8 + i * 0.85, 3, 20.6 + i * 0.85, 1.9, 0.14, COL.signal);
  // Reifenspuren vom Tor zum Stapler, Ölfleck, Gullys, geflickter Beton
  const track = [[9.9, -14.8], [10.3, -11.8], [11.9, -9.1], [15, -7.6], [18.6, -7], [20.7, -5.6], [21.3, -3.4]];
  for (const w of [-0.55, 0.55]) { strip(8.8 + w, -21.4, 9.2 + w, -18.3, 0.2, TRACK, 0.013); track.slice(1).forEach(([x1, z1], i) => { const [x0, z0] = track[i], off = (k) => { const [a, b] = [track[Math.max(0, k - 1)], track[Math.min(6, k + 1)]], l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [-(b[1] - a[1]) / l * w, (b[0] - a[0]) / l * w]; }, p = off(i), q = off(i + 1); strip(x0 + p[0], z0 + p[1], x1 + q[0], z1 + q[1], 0.2, TRACK, 0.013); }); }
  floor([[-9.2, 6.4], [-8.3, 6], [-7.4, 6.5], [-7, 7.3], [-7.6, 8], [-8.5, 7.8], [-9.3, 8.2], [-9.9, 7.4]], OIL); floor([[-8.9, 6.8], [-8.2, 6.5], [-7.6, 7], [-7.9, 7.5], [-8.7, 7.4], [-9.3, 7.5]], 0x5c5478, 0.026);
  for (const [x, z, y] of [[-9, -9.4, 0.014], [8.6, 7.6, 0.014], [-9.4, -15.5, 0.04], [18.6, -12.4, 0.014]]) { floor(rect(x - 0.55, z - 0.4, x + 0.55, z + 0.4), COL.steel, y); floor(rect(x - 0.47, z - 0.32, x + 0.47, z + 0.32), COL.dark, y + 0.014, { mat: 'grate' }); }
  for (const [x, z, w, d, c] of [[-16.5, -7.6, 3.6, 2.2, 0xa29f97], [3.4, 6.2, 2.6, 3.4, 0xa8a59c], [15, -1.6, 2.2, 3, 0xa29f97], [-3.4, 9.2, 3.2, 1.4, 0x9c9a93]]) floor(rect(x - w / 2, z - d / 2, x + w / 2, z + d / 2), c, 0.012, { cell: 2 });
  // Rote Felder auf den Betonblöcken, sonst sieht man sie vor dem hellen Boden kaum: vorn, hinten, oben
  for (const [x, z, d, l] of [[-4.8, -9.6, 18, 3.2], [4.8, -9.6, -18, 3.2], [-4.8, 1.8, -18, 3.2], [4.8, 1.8, 18, 3.2], [-18.5, 3.6, 90, 4.2], [18.5, 3.6, 90, 4.2]]) {
    const w = d * Math.PI / 180, at = (u, y, v) => [x + u * Math.cos(w) + v * Math.sin(w), y, z - u * Math.sin(w) + v * Math.cos(w)];
    for (const q of [-0.3, 0.1]) { const a = q * l, b = (q + 0.2) * l; put([at(a, 0, 0.266), at(b, 0, 0.266), at(b, 1.064, 0.266), at(a, 1.064, 0.266), at(a, 0, -0.266), at(b, 0, -0.266), at(b, 1.064, -0.266), at(a, 1.064, -0.266)], [[0, 1, 2, 3], [4, 5, 6, 7], [3, 2, 6, 7], [0, 1, 5, 4]], { ...thin, mat: 'paint', col: 0xd8321f, cell: 4 }); }
  }
  // Kabeltrommel und Paletten hinter den Kransockeln, Kegel am Ölfleck
  drum('x', 12.25, 13.75, -10.75, 0.72, 0.42, 8, box(COL.dark)); for (const x of [12.1, 13.65]) drum('x', x, x + 0.16, -10.75, 0.86, 0.86, 12, wood());
  B(-13.8, 0, -11.75, -12.2, 0.72, -10.6, wood()); for (let i = 0; i < 4; i++) for (const [to, z] of [['s', -10.588]]) pane(to, z, rect(-13.72, 0.04 + i * 0.18, -12.28, 0.13 + i * 0.18), 0x4a3520);
  const cone = (x, z) => {
    const lo = ngon(6, 0.16, x, z).map(([a, b]) => [a, -0.02, b]), at = (y) => ngon(6, 0.105, x, z).map(([a, b]) => [a, y, b]), side = (i) => [i, (i + 1) % 6, 6 + (i + 1) % 6, 6 + i];
    floor(rect(x - 0.2, z - 0.2, x + 0.2, z + 0.2), COL.dark, 0.03); put([...lo, [x, 0.62, z]], [lo.map((_, i) => i), ...lo.map((_, i) => [i, (i + 1) % 6, 6])], deco(COL.red)); put([...at(0.24), ...at(0.36)], lo.map((_, i) => side(i)), deco(COL.white));
  };
  cone(-10.1, 6.2); cone(-6.7, 6.4); cone(-8.1, 8.7);
  // Er stand hier
  { const p = thing(-1, 0, -3.6, 14); for (const u of [-0.34, 0.04]) { p(u, 0.02, 0.88, 0.17, 0.17, 0.4, deco(0x2f4f7a)); p(u + (u < 0 ? -0.04 : 0.04), 0.02, 1.14, 0.17, 0.36, 0.15, deco(0x6b4526)); } }
  // Neben der Kiste im Südwesten macht der Kranführer Pause: Liegestuhl, Kühlbox, Schirm
  { const p = thing(-19.3, 0, 9.3, 62), q = p.pt; for (const [a, b, c] of [[q(-0.3, 0.32, 0.55), q(-0.3, 0.28, -0.25), q(-0.3, 1.0, -0.8)]]) { const r = q(0.3, 0.32, 0.55), t = q(0.3, 0.28, -0.25), w = q(0.3, 1.0, -0.8); for (const n of [[0, 1, 0], [0, -1, 0]]) { face([a, r, t, b], n, COL.red, { mat: 'plain' }); face([b, t, w, c], n, COL.white, { mat: 'plain' }); } }
    for (const u of [-0.32, 0.32]) { rod(q(u, 0, -0.6), q(u, 0.33, 0.6), 0.03, COL.wood); rod(q(u, 0, 0.4), q(u, 1.02, -0.82), 0.03, COL.wood); }
    p(0.85, 0, -0.1, 0.5, 0.34, 0.36, deco(COL.blue)); p(0.85, 0.34, -0.1, 0.54, 0.09, 0.4, deco(COL.white));
    const m = q(0.75, 0, -0.95), top = [m[0], 2.75, m[2]], rim = ngon(8, 1.25, m[0], m[2]).map(([x, z]) => [x, 2.3, z]); rod(m, top, 0.035, COL.white);
    for (const k of [0, 1]) put([...rim, top], [0, 2, 4, 6].map((i) => [i + k, (i + k + 1) % 8, 8]), deco(k ? COL.white : COL.teal)); put([...rim, top], [rim.map((_, i) => i)], deco(0x1a6f6a)); }

  /* --------------------------------------------------------------------- Lkw */
  for (const [to, s] of [['e', 1], ['w', -1]]) {
    const x = -22.4 + s * 1.2;
    pane(to, x + s * 0.015, rect(-15.75, 1.75, -14.6, 2.8), COL.glass, { mat: 'glass' }); pane(to, x + s * 0.03, rect(-15.68, 1.95, -15.05, 2.73), 0xc9473a); // Vorhang zu: Er schläft
    for (const z of [-15.92, -14.42]) pane(to, x + s * 0.014, rect(z, 1.1, z + 0.04, 3.05), 0xa8690c); pane(to, x + s * 0.015, rect(-14.85, 1.5, -14.55, 1.58), COL.dark);
    pane(to, x + s * 0.015, rect(-15.8, 1.16, -14.5, 1.46), PAPER); text('BITTE LEISE HÜPFEN', x + s * 0.02, 1.31, -15.15, s * 90, 1.24, 0.24, INK);
    pane(to, x + s * 0.014, rect(-16.38, 0.62, -13.62, 0.86), COL.white);
    rod([x, 2.7, -16.1], [x + s * 0.34, 2.72, -16.3], 0.03, COL.dark); B(x + s * 0.3 - 0.13, 2.02, -16.38, x + s * 0.3 + 0.13, 2.72, -16.28, deco(COL.dark));
    O(-22.4 + s * 0.95, 1.15, -13.35, 0.055, 0.055, 2.75, 6, deco(0xc3ccd1, { mat: 'steel', cell: 5 })); // Auspuff
    for (const z of [-15.1, -11.4, -1.2]) pane(to, -22.4 + s * 1.365, ngon(8, 0.26, z, 0.52), 0xb8c2c8); // Radkappen
    for (const z of [-9, -6, -3.2]) pane(to, x + s * 0.015, rect(z, 0.9, z + 0.3, 1.02), 0xff9a2a); for (const y of [0.45, 0.72]) rod([x + s * -0.04, y, -10.4], [x + s * -0.04, y, -2.2], 0.035, COL.steel);
    pane('n', -16.42, rect(-22.4 + s * 0.98 - 0.2, 1, -22.4 + s * 0.98 + 0.2, 1.28), PAPER); pane('s', 1.215, rect(-22.4 + s * 0.95 - 0.2, 0.54, -22.4 + s * 0.95 + 0.2, 0.7), 0xd8321f);
  }
  pane('n', -16.415, rect(-23.15, 0.92, -21.65, 1.56), COL.dark, { mat: 'grate' }); for (const y of [1.08, 1.24, 1.4]) pane('n', -16.43, rect(-23.15, y, -21.65, y + 0.05), 0xc3ccd1);
  B(-23.68, 0.36, -16.62, -21.12, 0.82, -16.38, deco(0xc3ccd1, { thin: false, mat: 'steel' })); for (const [z, s] of [[-16.64, -1], [1.216, 1]]) { pane(s < 0 ? 'n' : 's', z, rect(-22.95, 0.46, -21.85, 0.74), PAPER); text('HH OPS 1', -22.4, 0.6, z + s * 0.01, s < 0 ? 180 : 0, 1, 0.24, INK); }
  text('BREMST NUR FÜR MÖWEN', -22.4, 0.94, 1.21, 0, 2.3, 0.34);
  for (const [x, c] of [[-22.7, 0xd8321f], [-22.4, COL.blue], [-22.1, COL.yellow]]) wire([[x, 1.7, -13.6], [x + 0.05, 1.3, -12.9], [x - 0.05, 1.35, -11.9], [x, 1.8, -11]], 0.03, c); // Schläuche
  floor(rect(-21.0, -15.95, -20.45, -14.55), 0x9c2f2a, 0.03); floor(rect(-20.93, -15.8, -20.52, -14.7), 0xe8cf9a, 0.044); // Bettvorleger mit Hausschuhen
  for (const z of [-15.38, -15.18]) B(-20.9, 0.04, z, -20.6, 0.11, z + 0.13, deco(COL.blue));

  /* ----------------------------------------------------------------- Stapler */
  B(21.05, 1.3, -0.6, 21.75, 1.44, 0, deco(COL.dark)); B(21.05, 1.44, -0.08, 21.75, 2, 0.1, deco(0x39434b)); rod([21.4, 1.3, -1.35], [21.4, 1.82, -0.95], 0.035, COL.dark); face(ngon(8, 0.2).map(([a, b]) => [21.4 + a, 1.82 + b * 0.6, -0.95 + b * 0.8]), [0, 0.8, 0.6], COL.dark);
  drum('x', 20.95, 21.85, 0.6, 2.08, 0.19, 8, deco(0xb9c3c8)); pane('s', 0.915, rect(20.62, 0.34, 22.18, 0.62), COL.signal, { mat: 'hazard' }); for (const x of [20.72, 21.9]) pane('s', 0.915, rect(x, 1.0, x + 0.18, 1.2), 0xd8321f);
  O(21.4, 2.42, 0.3, 0.1, 0.08, 0.17, 6, deco(0xff9a2a, { mat: 'lamp' }));
  B(20.62, 0.18, -3.2, 22.18, 0.32, -1.86, wood()); // Bierkästen auf der Gabel
  for (let i = 0; i < 5; i++) { const x = 20.68 + (i % 3) * 0.5 + (i > 2 ? 0.25 : 0), y = 0.32 + (i > 2 ? 0.4 : 0); B(x, y, -3.1, x + 0.46, y + 0.38, -1.95, box([COL.blue, COL.teal, COL.blue, COL.red, COL.teal][i])); pane('n', -3.112, rect(x + 0.12, y + 0.22, x + 0.34, y + 0.3), COL.dark); }

  /* ---------------------------------------- Neue Linie: Rutsche aus dem Lager */
  // Vom Podest über der Osttreppe durch Tor 2 auf den Platz, mit Anlauf auch wieder hoch. Sie zieht leicht nach Westen:
  // Geradeaus stünde der Kransockel im Weg, so sind danach über 30 m frei. Flach genug, dass die Kiste darunter nicht herausschaut
  const Z0 = -26.2, Z1 = -20.25, left = (z) => 11.65 - 1.25 * (z - Z0) / (Z1 - Z0), high = (z) => 3.45 * (Z1 - z) / (Z1 - Z0), down = [0, 0.865, 0.502];
  { const side = (d) => [[Z0, 3.45], [Z1, 0], [Z1 - 0.5, 0], [Z0, 3.12]].map(([z, y]) => [left(z) + d, y, z]);
    put([...side(0), ...side(2.1)], [[0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]], { mat: 'steel', col: COL.blue, foot: 'metal', cell: 1.6 }); }
  const on = (a, z0, b, z1, col) => face([[a, z0], [b, z0], [b, z1], [a, z1]].map(([d, z]) => [left(z) + d, high(z) + 0.02, z]), down, col, { cell: 7 });
  for (let i = 0; i < 10; i++) on(0.2, -25.7 + i * 0.52, 1.9, -25.61 + i * 0.52, 0xc3ccd1);
  for (const d of [0, 1.96]) on(d, Z0, d + 0.14, Z1 - 0.05, 0xd8321f);
}
