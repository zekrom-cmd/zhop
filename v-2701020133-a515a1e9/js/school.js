// Karte „Fahrschule“: ein Rundkurs im Hafenbecken mit neun Stationen. Jede braucht genau einen Trick, wer ihn weglässt, liegt im Wasser.
// Texte und Regeln der Stationen stehen in course.lessons, die Vorführung des Fahrlehrers erzeugt tools/school.mjs.
import { createKit, COL } from './mapkit.js';

const E = -Math.PI / 2, WE = Math.PI / 2, N = 0; // Blickrichtungen
const WATER = -2.2, SIGN = 0x1c56a6;

// {..} im Text wird zur Taste des Spielers. allow = erlaubte Waffen (sonst nur die Rohrzange), hook = Haken frei
// soon = Zone wie bei den Checkpoints: Wer hier ankommt, hat es geschafft und darf schon die nächste Tafel lesen
export const LESSONS = [
  { id: 'hop', soon: { x: 32.2, y: 0, z: 0, r: 2.6 }, title: 'Hüpfen', text: '{jump} gedrückt halten, dann springst du nach jeder Landung sofort weiter und wirst nicht gebremst.', help: 'Spring erst ganz vorn am gelben Streifen ab.', tip: 'hop' },
  { id: 'strafe', title: 'Strafen', text: '{jump} genau bei jeder Landung antippen. In der Luft {forward} loslassen. Rechtskurve: {right} halten und die Maus nach rechts ziehen. Linkskurve: {left} und Maus nach links. Der Blitzer will 46 km/h.', help: 'Einfacher Weg: {forward}, {jump} und {slide} die ganze Zeit halten und nur mit der Maus durch die Kurven lenken. Oder richtig: {jump} bei jeder Landung neu antippen und die Maus so ziehen, dass die Marke im Balken im gelben Feld bleibt. Auf Weiß zieh schneller, auf Rot langsamer.', strafe: true, tip: 'strafe' },
  { id: 'slide', soon: { x: 119, y: 0, z: 34, r: 3.4 }, title: 'Slide', text: 'Vor der Schranke {slide} halten, unten durchrutschen und an der Kante abspringen.', help: 'Drück {slide} schon in der Luft, kurz vor der Landung. Dann nimmst du mehr Tempo mit.', tip: 'slide' },
  { id: 'walljump', soon: { x: 128.5, y: 5.2, z: 19, r: 6 }, title: 'Walljump', text: 'Halt zwischen den Wänden an der weißen Linie an. Geh mit {left} an die linke Wand, spring hoch und drück in der Luft noch mal {jump} und {right}. An der rechten Wand {jump} und {left}. Oben wieder {forward}.', help: 'Spring erst, wenn du die Wand berührst, und halt sofort die Taste zur anderen Seite. Guck dabei nach vorn.', tip: 'walljump' },
  { id: 'wallrun', soon: { x: 129, y: 5.2, z: -11.5, r: 3, h: 5 }, title: 'Wallrun', text: 'Schräg an die Wand springen, {forward} halten und an ihr entlang gucken. Am Ende mit {jump} abspringen.', help: 'Nimm Anlauf und spring flach an die Wand, nicht quer dagegen.', tip: 'wallrun' },
  { id: 'hook', soon: { x: 97, y: 7.8, z: -18, r: 7, h: 14 }, title: 'Greifhaken', text: 'Erst auf die rote Boje zielen, dann anlaufen, abspringen und sofort {hook} halten. Loslassen, sobald du drunter durch bist, dann trägt dich der Schwung rüber.', help: 'Behalt die Boje auch beim Anlaufen im Fadenkreuz. Lässt du vor der Boje los, fällst du zu kurz.', hook: { x: 106, y: 14.2, z: -18 }, tip: 'hook' },
  { id: 'surf', soon: { x: 40, y: 0, z: -18, r: 7, h: 12 }, title: 'Surfen', text: 'Spring links vom Dachfirst auf die Schräge und lass {forward} los. Jetzt nur noch {right} halten, das drückt dich ans Dach. Mit der Maus geradeaus am Dach entlang gucken.', help: 'Rutschst du runter, guck ein bisschen mehr nach rechts zum Dach. Auf der anderen Dachseite hältst du {left}.', tip: 'surf' },
  { id: 'skim', soon: { x: 5, y: -2.2, z: -18, r: 6, h: 5 }, title: 'Flitschen', text: 'Mit Anlauf aufs Wasser springen und {jump} halten. Wer schnell genug ist, hüpft wie ein flacher Stein.', help: 'Nimm vorher auf der Plattform noch einen Hop mit. Unter 30 km/h gehst du unter.' },
  { id: 'rocket', title: 'Raketensprung', text: 'Kurz vor den Containern auf den Boden zielen, {jump} drücken und im selben Moment schießen.', help: 'Guck schon beim Anlaufen steil nach unten. Wer zu früh schießt, fliegt nicht hoch genug.', allow: [3] },
];

export function buildMap() {
  const { solids, decor, labels, pads, spawns, lamps, radars, radar, disc, put, B, R, X, O, beam, C, CONTAINER_H: H } = createKit();
  const QUAD = [[0, 1, 2, 3], [7, 6, 5, 4], [0, 4, 5, 1], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 4, 0]];
  const flat = (x0, z0, x1, z1, y, mat = 'paint', col = COL.white, dir = 0) => B(x0, y, z0, x1, y + 0.012, z1, { decor: true, thin: true, mat, col, dir, cell: 1.6 });
  const label = (text, x, y, z, yaw, w, h, ink = '#fbfaf4', big = false) => labels.push({ text, x, y, z, yaw, w, h, ink, big });
  // Aufgemalte Fläche mit beliebigen Ecken [x, z], für Pfeile auf der Straße
  const mark = (p, y = 0) => { const n = p.length, id = p.map((_, i) => i); put([...p.map(([x, z]) => [x, y, z]), ...p.map(([x, z]) => [x, y + 0.012, z])], [id, id.map((i) => n + i), ...id.map((i) => [i, (i + 1) % n, n + (i + 1) % n, n + i])], { decor: true, thin: true, mat: 'paint', col: COL.white, cell: 1.6 }); };

  /* ------------------------------------------------------------- Bauteile */
  // Schwimmende Straße: Asphalt, weiße Ränder, gelber Streifen an jeder Kante, an der man springt
  function deck(x0, z0, x1, z1, y = 0, { jump = '', hull = 0x7d3426, line = 'x' } = {}) {
    B(x0, y - 0.6, z0, x1, y, z1, { mat: 'asphalt', col: COL.asphalt, cell: 1.1 });
    B(x0 - 0.1, y - 0.5, z0 - 0.1, x1 + 0.1, y - 0.18, z1 + 0.1, { decor: true, mat: 'steel', col: COL.white, cell: 2.4 });
    B(x0 + 0.35, WATER - 1, z0 + 0.35, x1 - 0.35, y - 0.6, z1 - 0.35, { mat: 'steel', col: hull, foot: 'metal', cell: 2.2 });
    if (jump.includes('o')) flat(x1 - 0.45, z0, x1, z1, y, 'hazard', COL.signal, 90);
    if (jump.includes('w')) flat(x0, z0, x0 + 0.45, z1, y, 'hazard', COL.signal, 90);
    if (jump.includes('n')) flat(x0, z0, x1, z0 + 0.45, y, 'hazard', COL.signal);
    if (jump.includes('s')) flat(x0, z1 - 0.45, x1, z1, y, 'hazard', COL.signal);
    const w = jump.includes('w') ? 0.45 : 0, o = jump.includes('o') ? 0.45 : 0; // die Linien enden am Streifen, zwei Flächen auf einer Höhe flimmern
    if (line === 'x') { flat(x0 + w, z0 + 0.2, x1 - o, z0 + 0.38, y); flat(x0 + w, z1 - 0.38, x1 - o, z1 - 0.2, y); const m = (z0 + z1) / 2; for (let x = x0 + 0.9; x < x1 - 1.6 - o; x += 3) flat(x, m - 0.08, x + 1.5, m + 0.08, y); }
    if (line === 'z') { flat(x0 + 0.2, z0, x0 + 0.38, z1, y); flat(x1 - 0.38, z0, x1 - 0.2, z1, y); const m = (x0 + x1) / 2; for (let z = z0 + 0.9; z < z1 - 1.6; z += 3) flat(m - 0.08, z, m + 0.08, z + 1.5, y); }
  }
  // Kurve um (cx, cz), Winkel im Uhrzeigersinn von Osten
  function curve(cx, cz, r, w, a0, a1, n) {
    const P = (q, a) => [cx + Math.cos(a) * q, cz + Math.sin(a) * q];
    const sector = (q0, q1, a, b, y0, y1, o) => { const p = [P(q0, a), P(q1, a), P(q1, b), P(q0, b)]; put([...p.map(([x, z]) => [x, y0, z]), ...p.map(([x, z]) => [x, y1, z])], QUAD, o); };
    for (let i = 0; i < n; i++) {
      const a = a0 + (a1 - a0) * i / n, b = a0 + (a1 - a0) * (i + 1) / n, h = w / 2, t = { decor: true, thin: true, mat: 'paint', col: COL.white, cell: 1.6 };
      sector(r - h, r + h, a, b, -0.6, 0, { mat: 'asphalt', col: COL.asphalt, cell: 1.1 });
      sector(r - h - 0.1, r + h + 0.1, a, b, -0.5, -0.18, { decor: true, mat: 'steel', col: COL.white, cell: 2.4 });
      sector(r - h + 0.35, r + h - 0.35, a, b, WATER - 1, -0.6, { mat: 'steel', col: 0x7d3426, foot: 'metal', cell: 2.2 });
      sector(r - h + 0.2, r - h + 0.38, a, b, 0, 0.012, t); sector(r + h - 0.38, r + h - 0.2, a, b, 0, 0.012, t);
      sector(r - 0.08, r + 0.08, a + (b - a) * 0.25, a + (b - a) * 0.75, 0, 0.012, t);
    }
  }
  // Rundes Schild am Pfosten, dreht sich nach yaw (0 = Blick nach Süden, wie bei labels)
  function sign(x, z, y, yaw, text, { r = 0.95, up = 2.3, col = SIGN, ink = '#fbfaf4' } = {}) {
    const a = yaw * Math.PI / 180, nx = Math.sin(a), nz = Math.cos(a), cy = y + up + r;
    B(x - 0.07 - nx * 0.12, y, z - 0.07 - nz * 0.12, x + 0.07 - nx * 0.12, cy + r * 0.5, z + 0.07 - nz * 0.12, { decor: true, mat: 'steel', col: COL.steel, cell: 2 });
    disc(x, cy, z, yaw, r, -0.04, 0.02, { col: COL.white }); disc(x, cy, z, yaw, r * 0.91, 0.02, 0.035, { col });
    if (text) label(text, x + nx * 0.06, cy, z + nz * 0.06, yaw, r * 1.5, r * 1.12, ink);
  }
  // Tafel mit Nummer und Name der Station, über der Straße oder (across = 0) an einer Containerwand
  function board(n, x, y, z, yaw, across = 9) {
    const L = LESSONS[n], a = yaw * Math.PI / 180, nx = Math.round(Math.sin(a)), nz = Math.round(Math.cos(a)), w = 7.2, hx = nx ? 0.1 : w / 2, hz = nz ? 0.1 : w / 2;
    if (across) for (const s of [-1, 1]) { const px = x + (nz ? s * across / 2 : 0), pz = z + (nx ? s * across / 2 : 0); B(px - 0.14, y, pz - 0.14, px + 0.14, y + 5.9, pz + 0.14, { mat: 'steel', col: COL.steel, cell: 2 }); }
    if (across) B(x - (nz ? across / 2 : 0.09), y + 5.7, z - (nx ? across / 2 : 0.09), x + (nz ? across / 2 : 0.09), y + 5.92, z + (nx ? across / 2 : 0.09), { decor: true, mat: 'steel', col: COL.steel, cell: 2 });
    B(x - hx, y + 4, z - hz, x + hx, y + 5.7, z + hz, { decor: true, mat: 'paint', col: COL.white, cell: 1.6 });
    B(x - hx + (nx ? -0.02 : 0.09), y + 4.09, z - hz + (nz ? -0.02 : 0.09), x + hx - (nx ? -0.02 : 0.09), y + 5.61, z + hz - (nz ? -0.02 : 0.09), { decor: true, mat: 'paint', col: SIGN, cell: 1.6 });
    label(`${n + 1}  ${L.title.toUpperCase()}`, x + nx * 0.14, y + 4.85, z + nz * 0.14, yaw, 6.5, 1.15);
  }
  const cone = (x, z, y = 0) => { for (const [a, b, r0, r1, c] of [[0.05, 0.3, 0.2, 0.14, 0xf26a1b], [0.3, 0.46, 0.14, 0.1, COL.white], [0.46, 0.74, 0.1, 0.03, 0xf26a1b]]) O(x, y + a, z, r0, r1, b - a, 8, { decor: true, thin: true, mat: 'paint', col: c, cell: 3 }); R(x, y, z, 0.5, 0.05, 0.5, 0, { decor: true, thin: true, col: COL.dark, cell: 3 }); };
  const buoy = (x, z, col = COL.red) => { O(x, WATER - 0.3, z, 0.7, 0.8, 0.6, 10, { decor: true, mat: 'steel', col, cell: 2 }); O(x, WATER + 0.3, z, 0.55, 0.16, 1.2, 8, { decor: true, mat: 'steel', col, cell: 2 }); O(x, WATER + 1.5, z, 0.12, 0.12, 0.26, 6, { decor: true, mat: 'lamp', col: 0xfff0d0, cell: 3 }); };

  /* ------------------------------------------------- Start, 1 Hüpfen, 2 Strafen */
  deck(-12, -5, 2, 5, 0, { jump: 'o' });
  for (const s of [-1, 1]) B(-0.2, 0, s * 4.6 - 0.2, 0.2, 7.4, s * 4.6 + 0.2, { mat: 'steel', col: COL.steel, cell: 2 });
  B(-0.3, 6, -6.6, 0.3, 8, 6.6, { mat: 'plain', col: COL.yellow, foot: 'metal', cell: 1.2 });
  label('FAHRSCHULE', -0.3, 7, 0, -90, 12, 1.6, '#20262c', true); label('FAHRSCHULE', 0.3, 7, 0, 90, 12, 1.6, '#20262c', true);
  // Ampel
  B(-1.2, 0, -4.7, -1.06, 2.6, -4.56, { decor: true, mat: 'steel', col: COL.dark, cell: 2 }); B(-1.4, 2.6, -4.95, -0.9, 4.3, -4.35, { decor: true, mat: 'dark', col: COL.dark, cell: 2 });
  for (const [y, c] of [[3.98, 0x5a1a12], [3.45, 0x5a4310], [2.92, 0x35e07a]]) X('x', -1.44, -1.4, Array.from({ length: 12 }, (_, i) => [-4.65 + Math.cos(i / 12 * 6.2832) * 0.2, y + Math.sin(i / 12 * 6.2832) * 0.2]), { decor: true, thin: true, mat: c === 0x35e07a ? 'lamp' : 'paint', col: c, cell: 3 });
  for (const z of [-4.2, 4.2]) for (const x of [-10.5, -8, -5.5]) cone(x, z);
  board(0, 1.7, 0, 0, -90, 9.2);
  for (const x of [6.5, 14.5, 22.5, 30.5]) deck(x, -2, x + 3.5, 2, 0, { jump: 'wo' });
  deck(38.5, -5, 48, 5, 0, { jump: 'w' });
  board(1, 47.8, 0, 0, -90, 9);
  curve(48, 17, 17, 6, -Math.PI / 2, 0, 7); curve(82, 17, 17, 6, Math.PI, Math.PI / 2, 7);
  deck(82, 31, 86, 37, 0, { jump: 'o' });
  // Mindestgeschwindigkeit und Blitzer
  B(69.6, WATER - 0.6, 32.4, 70.8, 0, 33.6, { mat: 'steel', col: COL.yellow, cell: 2 }); sign(70.2, 33, 0, -155, '46', { up: 1.9 });
  B(82.6, WATER - 0.6, 37.6, 84, 0, 39, { mat: 'steel', col: COL.yellow, cell: 2 });
  radar(83.3, 0, 38.3, -140, [79, 29.5, 86.4, 38], 46);

  /* --------------------------------------------------------------- 3 Slide */
  deck(92.5, 28, 116.6, 40, 0, { jump: 'wo' });
  board(2, 110.05, 0.2, 34, -90, 0);
  for (const z of [28.2, 38.8]) B(110.1, 0, z, 115.3, 1.15, z + 1, { mat: 'hazard', col: COL.signal });
  C(111.45, 34, 1.15, 1, 'red', { text: 'UNTEN DURCH', side: -1 }); C(113.95, 34, 1.15, 1, 'yellow');
  C(111.45, 34, 1.15 + H, 1, 'white'); C(113.95, 34, 1.15 + H, 1, 'teal');
  // Rot-weiße Schranke zeigt die Höhe
  for (let i = 0; i < 8; i++) B(110.04, 1.15, 29.2 + i * 1.2, 110.2, 1.45, 30.4 + i * 1.2, { decor: true, thin: true, mat: 'paint', col: i % 2 ? COL.white : COL.red, cell: 2 });

  /* ------------------------------------------------------------ 4 Walljump */
  deck(123, 4, 134, 40, 0, { jump: 'w', line: '' });
  board(3, 128.5, 0, 28.7, 0, 9.6);
  // Wer aus dem Slide kommt, guckt aufs leere Meer, die Wände stehen links: Schild voraus, Abbiegepfeil am Boden, Haltelinie dazwischen
  sign(133.4, 34, 0, -90, '', { up: 1.1 });
  for (const p of [[[33.35, 2.05], [33.95, 1.6], [33.95, 2.5]], [[33.95, 1.88], [34.6, 1.88], [34.6, 2.22], [33.95, 2.22]]]) X('x', 133.345, 133.365, p, { decor: true, thin: true, mat: 'paint', col: COL.white, cell: 3 });
  flat(124.8, 33.75, 127.3, 34.25, 0); flat(128.45, 31.4, 128.95, 32.6, 0);
  for (let i = 0; i < 4; i++) mark([[1.15, i], [1.65, i], [1.65, i + 1], [1.15, i + 1]].map(([r, k]) => [127.3 + Math.sin(k * Math.PI / 8) * r, 32.6 + Math.cos(k * Math.PI / 8) * r]));
  mark([[127.6, 31.4], [129.8, 31.4], [128.7, 29.6]]);
  flat(126.6, 25, 130.4, 25.6, 0);
  for (const [k, a, b] of [[0, 'blue', 'teal'], [1, 'white', 'red'], [2, 'teal', 'yellow'], [3, 'red', 'blue']]) {
    C(125.15, 22, k * H, 1, a, k === 1 ? { text: 'LINKS', side: 1 } : k === 2 ? { text: 'HOCH DAMIT', side: 1 } : {});
    C(131.85, 22, k * H, 1, b, k === 1 ? { text: 'RECHTS', side: -1 } : k === 2 ? { text: 'NOCH EINMAL', side: -1, ink: '#20262c' } : {});
  }
  for (const [i, c] of ['yellow', 'red', 'blue', 'white'].entries()) { C(124.75 + i * 2.5, 10, 0, 1, c); C(124.75 + i * 2.5, 10, H, 1, ['teal', 'white', 'yellow', 'red'][i]); }

  /* ------------------------------------------------------------- 5 Wallrun */
  flat(123.5, 4, 133.5, 4.45, H * 2, 'hazard', COL.signal);
  B(131.6, 4, -12.4, 132, 10.4, 4.4, { mat: 'plain', col: COL.white, foot: 'metal', cell: 1 });
  for (const z of [-10.6, -4, 2.6]) B(132, WATER - 1, z - 0.2, 132.4, 9.4, z + 0.2, { mat: 'steel', col: COL.dark, cell: 2 });
  label('WALLRUN', 131.6, 7.2, -4, -90, 14.6, 3.6, '#e04a2f', true); label('NICHT RUNTERGUCKEN', 132, 7.2, -4, 90, 15, 2, '#e04a2f', true);
  sign(127, 5.2, H * 2, 0, '5', { up: 1.5, r: 0.8 });
  deck(123, -25, 134, -11, 0, { line: '' });
  for (const [i, c] of ['red', 'white', 'teal', 'yellow'].entries()) { C(124.75 + i * 2.5, -18, 0, 1, c); C(124.75 + i * 2.5, -18, H, 1, ['blue', 'yellow', 'red', 'teal'][i]); }

  /* ---------------------------------------------------------- 6 Greifhaken */
  flat(123.5, -24, 123.95, -12, H * 2, 'hazard', COL.signal, 90);
  sign(124, -19.2, H * 2, 90, '6', { up: 0.4, r: 0.65 }); // niedrig: Die Boje muss von überall auf der Plattform frei zu sehen sein, vor allem vom Rückkehrpunkt aus
  const crane = { mat: 'steel', col: COL.crane, cell: 1.6 };
  for (const z of [-30, -6]) { B(103.2, WATER - 1, z - 2, 108.8, 0.4, z + 2, { mat: 'steel', col: 0x7d3426, cell: 2 }); B(105.4, 0.4, z - 0.6, 106.6, 20, z + 0.6, crane); beam([106, 15, z], [106, 20, z + (z < -18 ? 5 : -5)], 0.5, 0.5, { ...crane, decor: true }); }
  B(105.2, 20, -32, 106.8, 21.4, -4, crane); B(104.4, 21.4, -20, 107.6, 22.2, -16, { mat: 'steel', col: COL.dark });
  label('FESTHALTEN', 106.8, 20.7, -18, 90, 9, 1.1); label('FESTHALTEN', 105.2, 20.7, -18, -90, 9, 1.1);
  for (const [y0, y1, r0, r1, c] of [[13, 13.9, 0.5, 1.5, COL.red], [13.9, 14.6, 1.5, 1.5, COL.white], [14.6, 15.5, 1.5, 0.5, COL.red]]) O(106, y0, -18, r0, r1, y1 - y0, 12, { mat: 'steel', col: c, foot: 'metal', cell: 1.2, air: true });
  B(105.95, 15.5, -18.05, 106.05, 20, -17.95, { decor: true, thin: true, col: COL.dark, cell: 3 });
  const Y6 = H * 3;
  deck(73.5, -25, 92.5, -11, 0, { line: '' });
  for (const x of [75, 83, 91]) for (const z of [-23.4, -12.6]) B(x - 0.35, 0, z - 0.35, x + 0.35, Y6 - H, z + 0.35, { mat: 'steel', col: COL.crane, cell: 2 });
  for (const [i, c] of ['yellow', 'white', 'blue', 'red', 'teal', 'yellow', 'white'].entries()) C(75.25 + i * 2.5, -18, Y6 - H, 1, c);

  /* -------------------------------------------------- 7 Surfen, 8 Flitschen */
  flat(74, -24, 74.45, -12, Y6, 'hazard', COL.signal, 90);
  sign(75.2, -13.1, Y6, 90, '7', { up: 1.5, r: 0.8 });
  const barge = { mat: 'steel', col: 0x7d3426, foot: 'metal', cell: 1.8 }, foot = -0.6, z0 = -18, wide = 7.9, ridge = foot + wide * 1.28;
  B(33, WATER - 1.4, z0 - wide, 70, foot, z0 + wide, { ...barge, mats: ['dark', 'grate', 'steel', 'steel', 'steel', 'steel'] }); // nirgends breiter als das Dach, sonst läuft man unten daran vorbei
  const gable = (a, b, d, o) => X('x', a, b, [[z0 - wide - d * 1.27, foot], [z0 + wide + d * 1.27, foot], [z0, ridge + d * 1.62]], { mat: 'sheet', foot: 'metal', cell: 1.6, ...o });
  // Ziegelfarben, weil der türkise Fahrlehrer auf Türkis und Weiß nicht zu sehen war
  gable(34, 70, 0, { col: 0x7d3426, mats: ['hazard', 'hazard', 'dark', 'sheet', 'sheet'] });
  for (let x = 38; x < 66; x += 8) gable(x, x + 4, 0.03, { decor: true, col: COL.brick });
  // Steiler Aufsatz auf dem First, höher als man springen kann: Sonst läuft man oben entlang, statt zu surfen
  const cap = (10.9 - ridge) / 2.72, crest = (a, b, d, o) => X('x', a, b, [[z0 - cap - d, ridge - cap * 1.28], [z0 + cap + d, ridge - cap * 1.28], [z0, 10.9 + d * 3]], { mat: 'sheet', foot: 'metal', cell: 1.6, ...o });
  crest(34, 70, 0, { col: COL.red, mats: ['hazard', 'hazard', 'dark', 'sheet', 'sheet'] });
  for (let x = 38; x < 66; x += 8) crest(x, x + 4, 0.03, { decor: true, col: COL.white });
  deck(18, -25, 30, -11, -1, { jump: 'wo' });
  sign(19, -15, -1, 90, '8', { up: 1.6, r: 0.8 });
  for (const z of [-24, -12]) for (const x of [15, 11, 7]) buoy(x, z, x === 11 ? COL.white : COL.red);

  /* ------------------------------------------------- 9 Raketensprung, Ziel */
  deck(-29, -25, 3.5, -11, -1, { jump: 'o' });
  board(8, -15.94, -0.75, -18, 90, 0);
  B(-26.4, -1, -24.4, -15.6, 0.3, -11.6, { mat: 'hazard', col: COL.signal });
  for (const [i, c] of ['white', 'red', 'blue', 'yellow'].entries()) { C(-24.75 + i * 2.5, -18, 0.3, 1, c, i === 3 ? { text: 'WUMMS', side: 1, ink: '#20262c' } : {}); C(-24.75 + i * 2.5, -18, 0.3 + H, 1, ['yellow', 'teal', 'white', 'red'][i], i === 3 ? {} : {}); }
  O(-11.4, -0.985, -18, 1.3, 1.3, 0.012, 18, { decor: true, thin: true, mat: 'paint', col: COL.signal, cell: 3 }); O(-11.4, -0.975, -18, 0.95, 0.95, 0.012, 18, { decor: true, thin: true, mat: 'paint', col: COL.asphalt, cell: 3 });
  const Y9 = 0.3 + H * 2;
  for (const z of [-22.6, -13.4]) B(-23.2, Y9, z - 0.16, -22.88, Y9 + 5, z + 0.16, { mat: 'steel', col: COL.steel, cell: 2 });
  for (let i = 0; i < 18; i++) for (let k = 0; k < 3; k++) B(-23.14, Y9 + 3.2 + k * 0.52, -22.68 + i * 0.52, -22.94, Y9 + 3.72 + k * 0.52, -22.16 + i * 0.52, { decor: true, thin: true, mat: 'paint', col: (i + k) % 2 ? COL.white : COL.dark, cell: 2 });
  B(-23.1, Y9 + 4.8, -21, -22.98, Y9 + 6.3, -15, { decor: true, mat: 'plain', col: COL.yellow, cell: 1.6 }); label('FÜHRERSCHEIN', -22.98, Y9 + 5.55, -18, 90, 5.6, 1, '#20262c');

  /* ----------------------------------------------------------------- Drumherum */
  for (const [x, z, c] of [[60, 0, COL.red], [70, 14, COL.yellow], [44, 20, COL.white], [96, 14, COL.red], [116, 2, COL.yellow], [14, 12, COL.white], [30, -8, COL.red], [100, 48, COL.white], [60, 40, COL.yellow]]) buoy(x, z, c);

  const Z = (x, y, z, r, yaw, more) => ({ x, y, z, r, yaw, ...more });
  const course = {
    lessons: LESSONS, start: Z(-6.5, 0, 0, 3.2, E),
    checkpoints: [Z(43.5, 0, 0, 5.2, E, { back: Z(40.4, 0, 0, 3.4, E) }), Z(83, 0, 34, 3.8, E, { h: 6, min: 46 / 3.6, back: Z(97, 0, 34, 4, E) }), Z(129, 0, 32, 4.9, N, { back: Z(128.5, 0, 36.5, 4, N) }), Z(128.5, H * 2, 11, 4.2, N, { back: Z(128.5, H * 2, 11, 4.2, -0.18, { low: 1.5 }) }), Z(127, H * 2, -18, 6.8, WE, { back: Z(129, H * 2, -21, 4.4, 1.7, { low: 1.5 }) }), Z(84, Y6, -18, 5.6, WE, { h: 9, back: Z(79, Y6, -14.8, 4, WE) }), Z(25, -1, -18, 7.3, WE, { h: 8, surf: 0.4 }), Z(-5, -1, -18, 7.2, WE, { h: 5, back: Z(-3, -1, -18, 5, WE) })],
    finish: Z(-21.5, Y9, -18, 4.2, WE),
  };
  for (const c of [course.start, ...course.checkpoints]) spawns.push({ x: c.x, y: c.y + 0.05, z: c.z, yaw: c.yaw });
  return {
    id: 'fahrschule', name: 'Fahrschule', solids, decor, labels, pads, spawns, lamps, radars, killY: -2.6, mode: 'parkour', course,
    min: [-29, -5, -32], max: [134, 22, 40], sun: [-0.52, 0.6, 0.6], far: 'harbour', life: { birds: { n: 14 } },
    menu: { at: [6, 5, -6], r: 27, up: 4 },
    water: { y: WATER, shore: [[-12, -5, 2, 5], [38.5, -5, 48, 5], [92.5, 28, 116.6, 40], [123, 4, 134, 40], [123, -25, 134, -11], [73.5, -25, 92.5, -11], [33, -25.9, 70, -10.1], [18, -25, 30, -11], [-29, -25, 3.5, -11]] },
  };
}
