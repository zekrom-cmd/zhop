// Die Karte „Kranplatz“ als reine Daten: Körper für Kollision und Bild, Schilder, Sprungplatten, Startpunkte.
// x geht nach Osten, z nach Süden, der Kaiboden liegt auf y = 0.
import { createKit, COL } from './mapkit.js';
import { NIGHT } from './light.js';
import { kai } from './hafen-kai.js';
import { halle } from './hafen-halle.js';
import { lager } from './hafen-lager.js';

// night: derselbe Hafen mit Mond, Lampen und Lichterketten (js/night.js). Dazu kommt nur Deko ohne Kollision, Körper und Wege bleiben gleich.
export function buildMap({ night = false } = {}) {
  const kit = createKit(), { solids, decor, labels, pads, spawns, lamps, radars, radar, disc, lamp, put, B, R, X, O, beam, C, plank, crate, spawn, CONTAINER_H: H } = kit;
  const BOX = [[0, 1, 2, 3], [7, 6, 5, 4], [0, 4, 5, 1], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 4, 0]];

  /* ------------------------------------------------------------------ Kai */
  B(-44, -5, -34, 46, 0, 34, { mat: 'concrete', col: COL.concrete, cell: 0.62 });
  const line = (x0, z0, x1, z1, col = COL.signal) => B(x0, 0, z0, x1, 0.012, z1, { decor: true, thin: true, mat: 'paint', col, cell: 1.2 });
  line(-43.4, -33.4, 45.4, -33.1); line(-43.4, 33.1, 45.4, 33.4); line(45.1, -33.1, 45.4, 33.1);
  line(-43.4, -33.1, -43.1, 33.1);
  line(-26, -18.2, 26, -18, COL.white); line(-26, 11.4, 26, 11.6, COL.white);
  for (let x = -24; x <= 22; x += 4) line(x, -16.6, x + 2, -16.4, COL.white);
  // Poller an der Kante
  for (const [x, z] of [[-43.2, -26], [-43.2, -9], [-43.2, 13], [-43.2, 29], [45.2, -30], [45.2, -19], [45.2, 7], [45.2, 20], [-20, 33.3], [0, 33.3], [28, 33.3]]) {
    O(x, 0, z, 0.24, 0.2, 0.5, 8, { mat: 'steel', col: COL.dark, cell: 2 });
    O(x, 0.5, z, 0.36, 0.33, 0.16, 8, { mat: 'steel', col: COL.dark, cell: 2 });
  }

  /* ---------------------------------------------------------- Lagerhalle */
  const brick = { mat: 'brick', col: COL.brick }, roofY = (z) => 5.4 + (-18.8 - z) / 15.8 * 4.8;
  for (const [a, b] of [[-20, -14], [-7, -4.2], [4.2, 7], [14, 20]]) B(a, 0, -20.5, b, 5.55, -20, brick);
  B(-14, 4.2, -20.5, -7, 5.55, -20, brick); B(7, 4.2, -20.5, 14, 5.55, -20, brick);
  B(-4.2, 0, -20.5, 4.2, 1.2, -20, brick); B(-4.2, 3.9, -20.5, 4.2, 5.55, -20, brick);
  B(-20, 0, -34, 20, 9.7, -33.5, brick);
  for (const x of [-20, 19.5]) {
    X('x', x, x + 0.5, [[-33.5, 0], [-33.5, roofY(-33.5) - 0.3], [-30.5, roofY(-30.5) - 0.3], [-30.5, 0]], brick);
    X('x', x, x + 0.5, [[-30.5, 3.1], [-30.5, roofY(-30.5) - 0.3], [-26.5, roofY(-26.5) - 0.3], [-26.5, 3.1]], brick);
    X('x', x, x + 0.5, [[-26.5, 0], [-26.5, roofY(-26.5) - 0.3], [-20.5, roofY(-20.5) - 0.3], [-20.5, 0]], brick);
  }
  const roof = (x0, x1, z0, z1) => X('x', x0, x1, [[z0, roofY(z0) - 0.3], [z0, roofY(z0)], [z1, roofY(z1)], [z1, roofY(z1) - 0.3]], { mat: 'sheet', col: COL.roof });
  roof(-20.7, -3.6, -34.6, -18.8); roof(3.6, 20.7, -34.6, -18.8);
  roof(-3.6, 3.6, -34.6, -30); roof(-3.6, 3.6, -25, -18.8);
  // Zwischenboden mit Rampen
  B(-19.5, 3.2, -33.5, 19.5, 3.45, -28.5, { mat: 'wood', col: COL.wood });
  for (const x of [-13, -6, 6, 13]) B(x - 0.2, 0, -28.9, x + 0.2, 3.2, -28.5, { mat: 'steel', col: COL.crane, cell: 1.6 });
  for (const s of [-1, 1]) {
    X('z', -28.5, -26.2, [[s * 4, 0], [s * 11.6, 3.45], [s * 11.6, 3.15], [s * 4.8, 0]], { mat: 'wood', col: COL.wood });
    B(Math.min(s * 11.6, s * 14), 3.15, -28.5, Math.max(s * 11.6, s * 14), 3.45, -26.2, { mat: 'wood', col: COL.wood });
  }
  crate(-10.5, -23.6, 0, 1.3, 12); crate(-12, -24, 0, 1.3, -6); crate(-11.2, -23.8, 1.3, 1.1, 24);
  crate(10.8, -23.4, 0, 1.3, -14); crate(16.4, -22.4, 0, 1.6, 8); crate(17.9, -23.2, 0, 1.2, 30);
  crate(-16.8, -31.6, 3.45, 1.2, 8); crate(8.6, -31.8, 3.45, 1.2, -18); crate(9.9, -31.4, 3.45, 0.9, 10);
  crate(-1.9, -23, 0, 1.3, 20); crate(2.2, -23.6, 0, 1.0, 45);
  pads.push({ x: 0, y: 0, z: -26.9, r: 1.05, vx: 0, vy: 21.5, vz: 0, max: 4.5 }); // durch die Luke aufs Dach, max = so schnell (m/s) darf man dabei quer fliegen
  for (const x of [-11, 11]) lamp(x, 4.4, -24, { power: 9, reach: 16, cable: 2 });
  for (const x of [-15.5, 0, 15.5]) lamp(x, 2.72, -31, { power: 4.5, cable: 0.2 });
  for (const x of [-9.5, 9.5]) lamp(x, 6.6, -31, { power: 6, cable: 1.6 });
  lamp(-20, 2.12, 22.3, { power: 1.8, reach: 8, cable: 0.05 }); lamp(28, 2.12, 22.3, { power: 1.8, reach: 8, cable: 0.05 });
  labels.push({ text: 'KRANPLATZ', x: 0, y: 4.75, z: -20, yaw: 0, w: 8, h: 1.1, ink: '#f6f4ec' });
  labels.push({ text: 'TOR 1', x: -10.5, y: 4.88, z: -20, yaw: 0, w: 3.4, h: 0.85, ink: '#f4a81d' });
  labels.push({ text: 'TOR 2', x: 10.5, y: 4.88, z: -20, yaw: 0, w: 3.4, h: 0.85, ink: '#f4a81d' });

  /* ---------------------------------------------------------------- Kran */
  const crane = { mat: 'steel', col: COL.crane, cell: 1.5 };
  for (const x of [-13, 13]) for (const z of [-13.5, 5.5]) {
    B(x - 1.1, 0, z - 1.7, x + 1.1, 0.9, z + 1.7, { mat: 'hazard', col: COL.signal });
    B(x - 0.55, 0.9, z - 0.55, x + 0.55, 12.6, z + 0.55, crane);
  }
  for (const z of [-13.5, 5.5]) B(-21, 12.6, z - 0.6, 21, 13.8, z + 0.6, crane);
  for (const x of [-13, 13]) B(x - 0.35, 11, -12.95, x + 0.35, 11.8, 4.95, crane);
  for (const x of [-2.4, 2.4]) B(x - 0.35, 12.9, -12.9, x + 0.35, 13.8, 4.9, crane);
  for (const x of [-13, 13]) for (const s of [-1, 1]) beam([x, 9, -4 + s * 8.95], [x, 11.1, -4 + s * 5.4], 0.35, 0.35, crane);
  B(-3.4, 13.8, -5.6, 3.4, 14.5, -2.4, { mat: 'steel', col: COL.dark });
  B(-16.6, 10, 2.4, -14.2, 12.4, 5, { mat: 'glass', col: COL.white, cell: 1.2 });
  // Der Container am Haken trägt das Logo
  const cy = 5.3;
  B(-6, cy, -5.25, 6, cy + H, -2.75, { col: COL.red, dir: 0, foot: 'metal', cell: 0.6, mats: ['top', 'top', 'ribs', 'doors', 'ribs', 'doors'] });
  labels.push({ text: 'HOPS', x: 0, y: cy + H / 2, z: -2.75, yaw: 0, w: 9.4, h: 2.3, ink: '#fbfaf4', big: true });
  labels.push({ text: 'HOPS', x: 0, y: cy + H / 2, z: -5.25, yaw: 180, w: 9.4, h: 2.3, ink: '#fbfaf4', big: true });
  B(-3.4, cy + H + 1.1, -4.7, 3.4, cy + H + 1.45, -3.3, { mat: 'hazard', col: COL.signal, cell: 1.2 });
  for (const x of [-3, 3]) for (const z of [-4.5, -3.5]) {
    beam([x, cy + H + 1.45, z], [x * 0.9, 13.8, z], 0.07, 0.07, { decor: true, thin: true, col: COL.dark, cell: 3 });
    beam([x * 1.9, cy + H, z * 1.0 + (z < -4 ? -0.6 : 0.6)], [x, cy + H + 1.1, z], 0.05, 0.05, { decor: true, thin: true, col: COL.dark, cell: 3 });
  }
  pads.push({ x: -11, y: 0, z: -4, r: 1.15, vx: 7.6, vy: 22, vz: 0, t: 1.05 }, { x: 11, y: 0, z: -4, r: 1.15, vx: -7.6, vy: 22, vz: 0, t: 1.05 });

  /* --------------------------------------------------------------- Platz */
  const wallLow = (x, z, deg, len = 3.2) => R(x, 0, z, len, 1.05, 0.5, deg, { mat: 'concrete', col: 0xd9d5c9, cell: 1 });
  wallLow(-4.8, -9.6, 18); wallLow(4.8, -9.6, -18); wallLow(-4.8, 1.8, -18); wallLow(4.8, 1.8, 18);
  wallLow(-18.5, 3.6, 90, 4.2); wallLow(18.5, 3.6, 90, 4.2);
  crate(-1, -3.6, 0, 1.4, 14); crate(0.6, -4.8, 0, 1.4, -8); crate(-0.3, -4.2, 1.4, 1.1, 33);
  crate(17.6, -9.4, 0, 1.4, 20); crate(16.4, 9.2, 0, 1.4, -10); crate(17.8, 8.6, 0, 1.0, 18); crate(-17.4, 9.4, 0, 1.4, 6);
  // Lkw mit Auflieger, Richtung Nord
  B(-23.6, 0.5, -13, -21.2, 1.15, 1.2, { mat: 'steel', col: COL.dark });
  C(-22.4, -5, 1.15, 1, 'teal', { text: 'DIGGA CARGO', side: 2 });
  B(-23.6, 0.5, -16.4, -21.2, 3.2, -13.6, { mat: 'plain', col: COL.yellow, foot: 'metal' });
  B(-23.4, 1.7, -16.45, -21.4, 2.8, -16.38, { decor: true, mat: 'glass', col: COL.glass });
  for (const z of [-15.2, -10.6, -0.9, 0.3]) for (const x of [-23.5, -21.3]) O(x, 0, z, 0.02, 0.02, 0.02, 6, { decor: true, col: COL.dark, thin: true });
  for (const z of [-15.1, -11.4, -1.2]) for (const x of [-23.75, -21.45]) X('x', x, x + 0.4, Array.from({ length: 10 }, (_, i) => [z + Math.cos(i / 10 * 6.2832) * 0.52, 0.52 + Math.sin(i / 10 * 6.2832) * 0.52]), { mat: 'dark', col: COL.dark, cell: 3 });
  // Stapler
  B(20.6, 0.3, -1.6, 22.2, 1.3, 0.9, { mat: 'plain', col: COL.red, foot: 'metal' }); B(20.7, 1.3, 0.1, 22.1, 1.9, 0.9, { mat: 'plain', col: COL.dark, foot: 'metal' });
  B(20.7, 2.3, -1.3, 22.1, 2.42, 0.7, { mat: 'plain', col: COL.dark, foot: 'metal' });
  for (const [x, z] of [[20.75, -1.25], [22.05, -1.25], [20.75, 0.6], [22.05, 0.6]]) B(x - 0.05, 1.3, z - 0.05, x + 0.05, 2.3, z + 0.05, { decor: true, col: COL.dark, cell: 2 });
  for (const x of [20.95, 21.85]) { B(x - 0.09, 0.1, -3.1, x + 0.09, 0.18, -1.6, { decor: true, mat: 'steel', col: COL.steel }); B(x - 0.07, 0.1, -1.8, x + 0.07, 3.1, -1.62, { mat: 'steel', col: COL.dark }); }
  for (const [x, z] of [[20.62, -1], [22.18, -1], [20.62, 0.5], [22.18, 0.5]]) X('x', x - 0.12, x + 0.12, Array.from({ length: 8 }, (_, i) => [z + Math.cos(i / 8 * 6.2832) * 0.36, 0.36 + Math.sin(i / 8 * 6.2832) * 0.36]), { decor: true, mat: 'dark', col: COL.dark, cell: 3 });

  /* ------------------------------------------------------ Containerlager */
  const z1 = 15.5, z2 = 22.3, z3 = 29;
  X('z', z1 - 1.25, z1 + 1.25, [[-43, 0], [-38, H], [-38, 0]], { mat: 'grate', col: COL.steel });
  C(-32, z1, 0, 0, 'red', { text: 'BRUDER & SÖHNE', side: 2 });
  C(-16, z1, 0, 0, 'teal'); C(-2, z1, 0, 0, 'yellow', { text: 'SCHNELL & WEG', side: -1 });
  C(1, z1, H, 0, 'white', { len: 6, text: 'NORDWIND', side: 2 });
  C(14, z1, 0, 0, 'blue', { text: 'WALLJUMP LOGISTIK', side: 2 });
  C(30, z1, 0, 0, 'red'); C(30, z1, H, 0, 'yellow', { text: 'HALT DICH FEST', side: 2 });

  C(-36, z2, 0, 0, 'white'); C(-36, z2, H, 0, 'blue', { text: 'NORDWIND', side: 2 });
  C(-20, z2, 0, 0, 'yellow', { open: true }); C(-17, z2, H, 0, 'red', { len: 6, text: 'DIGGA CARGO', side: 2 });
  C(-4, z2, 0, 0, 'red');
  C(12, z2, 0, 0, 'teal'); C(12, z2, H, 0, 'white', { text: 'SCHNELL & WEG', side: 2 }); C(12, z2, H * 2, 0, 'red', { text: 'BRUDER & SÖHNE', side: 2 });
  C(28, z2, 0, 0, 'blue', { open: true });

  C(-30, z3, 0, 0, 'teal'); C(-30, z3, H, 0, 'yellow', { text: 'WALLJUMP LOGISTIK', side: -1 });
  C(-12, z3, 0, 0, 'blue'); C(-12, z3, H, 0, 'red', { text: 'NORDWIND', side: -1 }); C(-9, z3, H * 2, 0, 'white', { len: 6 });
  C(4, z3, 0, 0, 'red');
  C(20, z3, 0, 0, 'white'); C(20, z3, H, 0, 'teal', { text: 'DIGGA CARGO', side: -1 });
  C(38, 26.5, 0, 1, 'yellow'); C(38, 26.5, H, 1, 'plum', { text: 'SCHNELL & WEG', side: 2 });
  // Bohlen zwischen den Reihen
  plank(-17, H, z1 + 1.25, -15.4, z2 - 1.25); plank(-33, H * 2, z2 + 1.25, -31.4, z3 - 1.25);
  plank(-1, H, z2 + 1.25, 0.6, z3 - 1.25); plank(27, H, z1 + 1.25, 28.6, z2 - 1.25);
  X('x', 15.2, 16.8, [[z2 + 1.25, H * 3], [z3 - 1.25, H * 2], [z3 - 1.25, H * 2 - 0.16], [z2 + 1.25, H * 3 - 0.16]], { mat: 'wood', col: COL.wood });
  // Rampe rauf auf die zweite Reihe
  X('z', z2 - 1.25, z2 + 1.25, [[-29.9, 0], [-26.2, 0], [-26.2, 0.14], [-29.9, 0.02]], { mat: 'grate', col: COL.steel });

  /* ------------------------------------------------------ Werbetafeln für Wallruns */
  const board = (x0, z0, x1, z1b, y0, y1, text, yaw) => {
    B(x0, y0, z0, x1, y1, z1b, { mat: 'plain', col: COL.white, foot: 'metal', cell: 1 });
    const alongX = x1 - x0 > z1b - z0, cx = (x0 + x1) / 2, cz = (z0 + z1b) / 2, len = Math.max(x1 - x0, z1b - z0);
    for (const t of [0.14, 0.86]) {
      const px = alongX ? x0 + (x1 - x0) * t : cx, pz = alongX ? cz : z0 + (z1b - z0) * t;
      B(px - 0.14, 0, pz - 0.14, px + 0.14, y0, pz + 0.14, { mat: 'steel', col: COL.dark, cell: 2 });
    }
    for (const s of [1, -1]) labels.push({ text, x: alongX ? cx : cx + s * (x1 - x0) / 2, y: (y0 + y1) / 2, z: alongX ? cz + s * (z1b - z0) / 2 : cz, yaw: yaw + (s > 0 ? 0 : 180), w: len * 0.92, h: (y1 - y0) * 0.72, ink: '#e04a2f', big: true });
  };
  board(25.6, -15, 25.95, -3, 2.4, 6.2, 'WAND = WEG', 90);
  board(-37, 7.6, -26, 7.95, 2.6, 6.4, 'NICHT BREMSEN', 0);
  board(-36.6, -20, -36.25, -8, 2.4, 6.2, 'IMMER SPRINGEN', 90);

  /* ------------------------------------------------- Nordwesten: Baubüro */
  C(-34.5, -30.4, 0, 0, 'white', { text: 'BAULEITUNG', side: 1 }); C(-34.5, -30.4, H, 0, 'white');
  C(-26.2, -26, 0, 1, 'blue'); C(-26.2, -28.4, H, 1, 'red', { len: 6 }); C(-26.2, -28.4, H * 2, 1, 'yellow', { len: 6 });
  for (const x of [-38.4, -35.2, -32]) { B(x, 3.5, -29.16, x + 1.9, 4.6, -29.1, { decor: true, mat: 'glass', col: COL.glass, cell: 2 }); }
  X('x', -41.8, -40.5, [[-29.1, H], [-24.6, 0], [-29.1, 0]], { mat: 'grate', col: COL.steel });
  crate(-31, -23, 0, 1.4, 20); crate(-29.7, -22.2, 0, 1.0, 5);

  /* -------------------------------------------------------- Osten: Sand, Silo */
  O(36, 0, -9, 8.6, 1.3, 5.2, 9, { mat: 'sand', col: COL.sand, cell: 1 });
  beam([36, 4.95, -9.6], [38.6, 10.85, -23.4], 1.5, 0.3, { mat: 'grate', col: COL.steel });
  for (const t of [0.35, 0.7]) B(36 + 2.6 * t - 0.15, 0, -9.6 - 13.8 * t - 0.15, 36 + 2.6 * t + 0.15, 4.75 + 5.9 * t, -9.6 - 13.8 * t + 0.15, { mat: 'steel', col: COL.dark, cell: 2 });
  O(39, 0, -27, 3.8, 3.8, 11, 12, { mat: 'steel', col: 0xd8dde0, cell: 1.3 });
  O(39, 11, -27, 1.4, 1.2, 0.9, 8, { mat: 'steel', col: COL.red, cell: 1.5 });
  labels.push({ text: 'SAND', x: 39 - 3.67, y: 7.6, z: -27, yaw: -90, w: 3.2, h: 1.3, ink: '#e04a2f' });
  C(28.2, -27, 0, 1, 'teal'); C(28.2, -27, H, 1, 'white', { text: 'NORDWIND', side: 2 });
  C(30, 3.4, 0, 0, 'white', { len: 6 }); crate(26.2, 2.8, 0, 1.4, 12);
  C(44.2, 2, 0, 1, 'teal', { text: 'BRUDER & SÖHNE', side: -1 }); C(44.2, 15.6, 0, 1, 'red', { len: 6 });

  /* -------------------------------------------------------------- Pontons */
  for (const [i, z] of [-26, -14, -2, 10, 22].entries()) {
    B(50, -3.4, z - 2.6, 55.4, -0.9, z + 2.6, { mat: 'wood', col: 0xa9794a, foot: 'wood', dir: i % 2 ? 90 : 0 });
    B(49.8, -1.8, z - 2.8, 55.6, -1.2, z + 2.8, { decor: true, mat: 'dark', col: COL.dark });
  }
  C(52.7, 10, -0.9, 0, 'yellow', { len: 6 });

  /* ------------------------- Schute „Malz“ mit der Surf-Rampe, 52 Grad steil */
  const m0 = 66.6, a0 = -34, a1 = 30, foot = -0.6, ridge = 8.36, barge = { mat: 'steel', col: 0x7d3426, foot: 'metal', cell: 1.7 };
  const deckMats = ['dark', 'grate', 'steel', 'steel', 'steel', 'steel'];
  B(m0 - 8.2, -5, a0, m0 + 8.2, foot, a1, { ...barge, mats: deckMats });
  B(m0 - 8.2, -5, a1, m0 + 8.2, -0.1, 48, { ...barge, mats: deckMats });
  for (const s of [-1, 1]) B(m0 + s * 8.1 - 0.1, foot, a0, m0 + s * 8.1 + 0.1, foot + 0.6, a1, barge);
  B(m0 - 8.2, -5, -47, m0 + 8.2, -0.1, a0, { ...barge, mats: deckMats });
  put([[m0 - 8.2, -5, -47], [m0 + 8.2, -5, -47], [m0 + 4.3333, -5, -51], [m0 - 4.3333, -5, -51], [m0 - 8.2, 0.5, -47], [m0 + 8.2, 0.5, -47], [m0 + 2.4, 0.5, -53], [m0 - 2.4, 0.5, -53]], BOX, { ...barge, mats: deckMats });
  // Die Rampe ist ein einziger Körper ohne Nähte, die weißen Streifen liegen 3 cm darüber
  const gable = (z0, z1, d, o) => X('z', z0, z1, [[m0 - 7 - d * 1.27, foot], [m0 + 7 + d * 1.27, foot], [m0, ridge + d * 1.62]], { mat: 'sheet', foot: 'metal', cell: 1.6, ...o });
  gable(a0, a1, 0, { col: COL.red, mats: ['hazard', 'hazard', 'dark', 'sheet', 'sheet'] });
  for (const z of [-34, -26, -18, 10, 18, 26]) gable(Math.max(z, a0 + 0.03), Math.min(z + 4, a1 - 0.03), 0.03, { decor: true, col: 0xf0ede2 });
  labels.push({ text: 'SURFEN ERLAUBT', x: m0 - 3.6, y: 3.752, z: -2, yaw: -90, tilt: 38, w: 22.5, h: 5, ink: '#fbfaf4', big: true });
  labels.push({ text: 'OBEN BLEIBEN', x: m0 + 3.6, y: 3.752, z: -2, yaw: 90, tilt: 38, w: 22.5, h: 5, ink: '#fbfaf4', big: true });
  for (const s of [-1, 1]) labels.push({ text: 'MALZ', x: m0 + s * 8.2, y: -1.05, z: 42, yaw: s * 90, w: 5, h: 1.3, ink: '#f6f4ec' });
  // Steuerhaus am Heck fängt dich auf, wenn du zu weit fliegst
  B(m0 - 5, -0.1, 43.6, m0 + 5, 2.7, 47.4, { mat: 'steel', col: COL.white, cell: 1.6 });
  B(m0 - 5.4, 2.7, 43.2, m0 + 5.4, 2.95, 47.8, { mat: 'steel', col: 0x7d3426, cell: 1.6 });
  B(m0 - 4.4, 1.1, 43.54, m0 + 4.4, 2.2, 43.62, { decor: true, mat: 'glass', col: COL.glass, cell: 2 });
  O(m0 + 2.8, 2.95, 46, 0.5, 0.42, 1.7, 8, { mat: 'steel', col: COL.yellow, cell: 1.5 });
  // Reifen als Fender
  for (let z = -42; z <= 46; z += 8) X('x', m0 - 8.42, m0 - 8.2, Array.from({ length: 8 }, (_, i) => [z + Math.cos(i / 8 * 6.2832) * 0.62, -1.25 + Math.sin(i / 8 * 6.2832) * 0.62]), { decor: true, mat: 'dark', col: COL.dark, cell: 3 });
  // Von den Pontons rauf, an den Enden wieder zurück auf die Rampe
  pads.push({ x: 54.1, y: -0.9, z: -27.3, r: 1.05, vx: 8, vy: 17, vz: 12.5, t: 1.03 }, { x: 54.1, y: -0.9, z: 23.3, r: 1.05, vx: 8, vy: 17, vz: -12.5, t: 1.03 });
  for (const s of [-1, 1]) pads.push({ x: m0 + s * 4.4, y: -0.1, z: 38, r: 1.15, vx: -s * 1.3, vy: 16.4, vz: -13, t: 0.88 }, { x: m0 + s * 4.4, y: -0.1, z: -42, r: 1.15, vx: -s * 1.3, vy: 16.4, vz: 13, t: 0.88 });

  /* -------------------------------------------------------------- Schiff */
  const hull = { mat: 'steel', col: 0x1f4d63, foot: 'metal', cell: 1.2 }, dk = 2.4;
  B(-61, -5, -26, -47.6, dk, 31, { ...hull, mats: ['dark', 'steel', 'steel', 'steel', 'steel', 'steel'] });
  B(-60.7, dk, -26, -47.9, dk + 0.02, 30.7, { mat: 'grate', col: 0xa8573f, foot: 'metal', cell: 1.1 });
  put([[-61, -5, -26], [-47.6, -5, -26], [-50.5857, -5, -37], [-58.0143, -5, -37], [-61, dk, -26], [-47.6, dk, -26], [-51.4, dk, -40], [-57.2, dk, -40]],
    [[0, 1, 2, 3], [7, 6, 5, 4], [0, 4, 5, 1], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 4, 0]], hull);
  B(-61, dk, -26, -60.7, dk + 1.1, 31, { ...hull, col: 0xeef0ea }); B(-61, dk, 30.7, -47.6, dk + 1.1, 31, { ...hull, col: 0xeef0ea });
  for (const [a, b] of [[-26, -18], [-13.6, 3.4], [7.8, 21], [25.4, 31]]) B(-47.9, dk, a, -47.6, dk + 1.0, b, { ...hull, col: 0xeef0ea });
  for (const z of [-15.8, 5.6, 23.2]) X('z', z - 1.5, z + 1.5, [[-41.6, 0], [-47.6, dk], [-47.6, dk - 0.3], [-42.4, 0]], { mat: 'grate', col: COL.steel });
  B(-57.6, dk, -21, -51, dk + 1.1, -8, { mat: 'steel', col: COL.plum }); B(-57.6, dk, -4, -51, dk + 1.1, 9, { mat: 'steel', col: COL.plum });
  C(-56, -14.5, dk + 1.1, 1, 'yellow', { text: 'NORDWIND', side: 1 }); C(-52.6, 2.5, dk + 1.1, 1, 'red', { text: 'DIGGA CARGO', side: 2 }); C(-56, 5.5, dk + 1.1, 1, 'white', { len: 6 });
  O(-54.3, dk, -6, 0.5, 0.35, 13, 8, { mat: 'steel', col: COL.yellow, cell: 1.5 });
  beam([-54.3, 13.6, -6], [-45.4, 16.4, 0.4], 0.5, 0.5, { mat: 'steel', col: COL.yellow });
  B(-59.6, dk, 14, -49.6, dk + 2.6, 27.5, { mat: 'steel', col: COL.white }); B(-58.6, dk + 2.6, 16.4, -50.6, dk + 5.2, 26, { mat: 'steel', col: COL.white });
  B(-58.65, dk + 3.7, 16.32, -50.55, dk + 4.7, 16.42, { decor: true, mat: 'glass', col: COL.glass }); B(-50.62, dk + 3.7, 16.42, -50.52, dk + 4.7, 25, { decor: true, mat: 'glass', col: COL.glass });
  B(-56.4, dk + 5.2, 22, -52.8, dk + 9, 25, { mat: 'steel', col: COL.red }); B(-56.45, dk + 7, 21.95, -52.75, dk + 7.9, 25.05, { decor: true, col: COL.white });
  crate(-50, 12.2, dk, 1.3, 10); crate(-58.8, 11.8, dk, 1.3, -8); crate(-49.6, -23, dk, 1.3, 14);
  labels.push({ text: 'MS HOPFEN', x: -47.6, y: 0.9, z: -20.5, yaw: 90, w: 8, h: 1.2, ink: '#f6f4ec' });

  /* --------------------------------------------------------- Lichtmasten */
  for (const [x, z] of [[-24.6, 12.4], [24.6, 12.4], [-41.6, -6], [42.4, -14.5]]) {
    B(x - 0.13, 0, z - 0.13, x + 0.13, 11, z + 0.13, { mat: 'steel', col: COL.steel, cell: 2 });
    B(x - 0.9, 11, z - 0.35, x + 0.9, 11.5, z + 0.35, { mat: 'steel', col: COL.dark, cell: 2 });
  }

  /* ------------------------------------------------------------- Blitzer */
  // An der langen Geraden vor der Halle: Wer hier mit über 60 vorbeihüpft, kommt aufs Foto
  radar(16.6, 0, -19.1, -52, [8.5, -19.9, 15.4, -12.4], 60);
  B(-15.07, 0, -19.27, -14.93, 3, -19.13, { mat: 'steel', col: COL.steel, cell: 2 });
  for (const [yaw, s] of [[-90, -1], [90, 1]]) { disc(-15 + s * 0.09, 3, -19.2, yaw, 0.62, -0.03, 0.02, { col: 0xd8321f }); disc(-15 + s * 0.09, 3, -19.2, yaw, 0.46, 0.02, 0.03, { col: COL.white }); labels.push({ text: '60', x: -15 + s * 0.13, y: 3, z: -19.2, yaw, w: 0.72, h: 0.56, ink: '#20262c' }); }

  /* ------------------------------------ Einrichtung, je Gebiet eine Datei */
  for (const fit of [kai, halle, lager]) fit({ ...kit, H, dk, m0, foot, roofY, night });

  /* --------------------------------------------------------------- Nacht */
  // glows = Lichter, die man sieht: { x, y, z, size (m), col, cone (Höhe des Lichtkegels), wet (spiegelt sich im Wasser) }, gezeichnet von js/scenery.js.
  // Was sie auf der Karte beleuchten, steht wie immer in lamps und steckt im gebackenen Licht.
  const glows = [];
  if (night) {
    const WARM = 0xffc78a, BULB = 0xffb25a, SPOT = [0.92, 0.56], thin = { decor: true, thin: true };
    const light = (x, y, z, power, reach, { spot, ...o } = {}) => { const l = { x, y, z, col: WARM, size: 1, ...o }; glows.push(l); if (power) lamps.push({ x, y, z, col: l.col, power, reach, spot }); };
    for (const l of lamps) { glows.push({ x: l.x, y: l.y, z: l.z, col: WARM, size: 0.7 }); l.power *= 1.5; } // die Lampen vom Tag
    const hang = (x, y, z, power, o) => { lamp(x, y, z, { power, reach: 9 + power / 3, col: WARM, cable: 0.24 }); light(x, y - 0.05, z, 0, 0, { size: 0.7, ...o }); };
    const post = (x, y, z, power, o) => { O(x, y, z, 0.1, 0.08, 0.3, 6, { ...thin, col: COL.dark, cell: 2 }); O(x, y + 0.3, z, 0.11, 0.09, 0.14, 6, { ...thin, mat: 'lamp', col: 0xffe2b4, cell: 2 }); light(x, y + 0.42, z, power, 11, { size: 0.55, ...o }); };
    // Lichterkette: durchhängendes Kabel, alle 1,6 m eine Birne, in der Mitte auf Wunsch eine Lampe (big = Stärke)
    const chain = (a, b, sag, big = 0) => {
      const at = (t) => [0, 1, 2].map((k) => a[k] + (b[k] - a[k]) * t - (k === 1 ? sag * 4 * t * (1 - t) : 0)), n = Math.round(Math.hypot(...a.map((v, k) => b[k] - v)) / 1.6), m = Math.max(3, Math.ceil(n / 2));
      for (let i = 0; i < m; i++) beam(at(i / m), at((i + 1) / m), 0.03, 0.03, { ...thin, col: COL.dark, cell: 9 });
      for (let i = 1; i < n; i++) { const [x, y, z] = at(i / n); light(x, y - 0.08, z, 1.5, 7.5, { col: BULB, size: 0.4 }); }
      if (big) { const [x, y, z] = at(0.5); hang(x, y - 0.56, z, big); }
    };
    const flood = (x, y, z, power, o) => { O(x, y, z, 0.36, 0.24, 0.16, 8, { ...thin, mat: 'lamp', col: 0xffe9c4, cell: 2 }); light(x, y - 0.06, z, power, 30, { size: 2, cone: y, spot: SPOT, ...o }); };

    for (const [x, z] of [[-24.6, 12.4], [24.6, 12.4], [-41.6, -6], [42.4, -14.5]]) { // Lichtmasten
      B(x - 0.84, 10.96, z - 0.29, x + 0.84, 11, z + 0.29, { ...thin, mat: 'lamp', col: 0xffe9c4, cell: 2 });
      for (const s of [-1, 1]) light(x + s * 0.5, 10.9, z, 68, 30, { size: 2.3, cone: s > 0 ? 10.9 : 0, spot: SPOT });
    }
    // Kranbrücke: Strahler unter den Trägern, Birnen an ihren Seiten
    for (const z of [-13.5, 5.5]) {
      for (const x of [-18, -6.5, 6.5, 18]) flood(x, 12.42, z, 165);
      for (const s of [-1, 1]) for (let x = -20; x <= 20; x += 2) light(x, 13.2, z + s * 0.68, 0.34, 3, { col: BULB, size: 0.36 });
    }
    for (const x of [-1.2, 1.2]) light(x, 13.6, -4, 26, 12, { size: 0.8 });
    // Halle: Lampen unter der Traufe
    for (const x of [-17, -6.4, 6.4, 17]) hang(x, 4.6, -19.1, 9);
    // Girlanden vom Kran zu den Containern und über den Gassen
    chain([-17.5, 12.6, 6.14], [-19.8, 5.25, 21.1], 1.6); chain([-5, 12.6, 6.14], [-1.8, 5.25, 14.3], 1); chain([5, 12.6, 6.14], [6.2, 7.85, 21.1], 1.5); chain([17.5, 12.6, 6.14], [24.2, 5.25, 14.3], 1.1);
    chain([-14, 5.24, 21.1], [-2, 5.24, 16.7], 0.7, 15); chain([4, 5.24, 16.7], [6, 5.24, 21.1], 0.35, 12); chain([18, 7.84, 21.1], [24, 5.24, 16.7], 0.5, 18); chain([-30, 5.24, 21.1], [-26.2, 2.64, 16.7], 0.3, 9);
    chain([-24.1, 5.24, 27.8], [-20, 5.24, 23.5], 0.4, 14); chain([-14, 5.24, 23.5], [-17.9, 5.24, 27.8], 0.4); chain([-6.1, 7.84, 27.8], [6.1, 7.84, 23.5], 0.9, 24); chain([18, 7.84, 23.5], [14.1, 5.24, 27.8], 0.4, 18); chain([25.9, 5.24, 28], [36.8, 5.24, 27], 0.7, 16);
    chain([42.4, 11.3, -14.1], [38, 5.25, 20.6], 1.4, 48); chain([-41.6, 11.3, -5.6], [-36, 5.25, 21.1], 1.2, 34); // die beiden Kaiseiten
    // Schiff: Lichterkette über die Toppen, Lampen am Deckshaus, rot und grün am Bug
    chain([-54.3, 3.6, -39.4], [-54.3, 15.2, -6], 2.2); chain([-54.3, 15.2, -6], [-54.6, 11.4, 22.4], 2.4); chain([-54.6, 11.4, 24.6], [-54.3, 3.6, 30.7], 0.6);
    for (const x of [-58, -51]) hang(x, 4.5, 13.7, 11);
    for (const z of [-22, -10, 2, 14, 26]) { post(-60.85, 3.5, z, 8, { wet: z % 24 === 2 }); if (z < 14) post(-47.75, 3.4, z, 7); }
    for (const [x, col] of [[-57.6, 0x40ff70], [-51, 0xff3c28]]) light(x, 3.1, -39.7, 0, 0, { col, size: 0.7 });
    // Nordwesten, Silo und Förderband
    hang(-34.5, 5.36, -28.8, 9); hang(-26.2, 7.9, -24.9, 7); chain([-38, 5.24, -29.1], [-41.6, 11.3, -6.4], 1.7);
    hang(34.7, 8.5, -27, 9); light(39, 12.15, -27, 0, 0, { col: 0xff3c28, size: 1.4 }); chain([37.2, 10.9, -23.6], [42.4, 11.3, -14.9], 0.8);
    for (let t = 0.06; t < 1; t += 0.11) for (const s of [-0.82, 0.82]) light(36 + 2.6 * t + s, 4.86 + 5.9 * t, -9.6 - 13.8 * t, 0.9, 5, { col: BULB, size: 0.36 });
    // Kaikante, Pontons und Schute: kleine Lampen dicht über dem Wasser
    for (const [x, z] of [[-43.6, -31], [-43.6, 12], [-32, 33.7], [-10, 33.7], [14, 33.7], [36, 33.7], [45.7, -25], [45.7, 13], [45.7, 27]]) post(x, 0, z, 4.5, { wet: z > 33 });
    for (const z of [-26, -14, -2, 10, 22]) post(50.25, -0.9, z - 2.3, 4, { wet: true });
    for (const s of [-1, 1]) post(m0 + s * 2.6, 0.5, -50.8, 7);
    for (let z = -40; z <= 44; z += 7) for (const s of [-1, 1]) light(m0 + s * 7.95, z < a0 || z > a1 ? 0.12 : foot + 0.12, z, 4.6, 11, { size: 0.5, wet: s < 0 && z % 14 === 2 });
    for (const x of [-4.6, 4.6]) hang(m0 + x, 2.38, 43, 15);
    // Sprungplatten schimmern auf den Boden
    for (const p of pads) lamps.push({ x: p.x, y: p.y + 0.5, z: p.z, col: 0x3fe0d2, power: 1.3, reach: 4.5 });
    // Licht hinter den Scheiben, nur der Lkw schläft
    for (const b of [...solids, ...decor]) if (b.mat === 'glass') b.col = b.min[0] < -21 && b.max[0] > -24 ? 0x1a2836 : 0xffbe6e;
  }

  /* --------------------------------------------------------- Startpunkte */
  const S = (x, y, z) => spawn(x, y, z, -1, -4);
  S(-40, 0, -20); S(-41, 0, 28.5); S(-30, 0, 11.4); S(-55, dk, -24); S(-50, dk, 10.8); S(42, 0, 30); S(44, 0, -30.5);
  S(29, 0, 9); S(-17, 0, -31); S(17, 0, -31); S(0, 0, 32.2); S(-6, 0, 19); S(23, 0, -17); S(-28, 0, -3); S(20, 0, 19.2);
  S(33.5, 0, -18.5); S(42, 0, 2.5); S(-24, 0, -30.5);

  const map = {
    id: 'kranplatz', name: 'Kranplatz', solids, decor, labels, pads, spawns, lamps, radars, killY: -2.6, mode: 'ffa',
    // Zielorte fürs Eilpaket (js/modes.js), einer davon auf dem Schiff. from = nächster Startpunkt, dort fällt das Paket für diesen Ring nie herunter
    rings: [[0, 0, 4], [63, -0.1, 34], [-56, 2.42, -26], [39, 0, 3], [-37, 0, 4], [0, 0, -29], [32, 0, 32], [24, 0, -18], [-31, 0, -18], [-17, 0, -5], [22, 0, 9], [8, 0, -13]]
      .map(([x, y, z]) => ({ x, y, z, from: spawns.reduce((a, p) => (Math.hypot(p.x - x, p.z - z) < Math.hypot(a.x - x, a.z - z) ? p : a)) })),
    min: [-61, -5, -53], max: [75, 17, 48], sun: [-0.52, 0.6, 0.6], far: 'harbour', life: { birds: { n: 20 } },
    podium: { yaw: Math.PI, at: [[-0.3, 2.5, -4.2], [-1.35, 1.4, -3.2], [1.05, 1.4, -5.2]], far: 7, low: -0.5, look: 1.25 },
    water: { y: -2.2, shore: [[-44, -34, 46, 34], [28.6, 34, 36.6, 38.8], [-61, -27, -47.6, 31], ...[-26, -14, -2, 10, 22].map((z) => [49.8, z - 2.8, 55.6, z + 2.8]), [58.4, -47, 74.8, 48], [63.4, -52, 69.8, -47]] },
  };
  // Der Mond steht tief über dem offenen Wasser im Südwesten, die Menükamera schaut etwas höher, damit er im Bild ist
  return night ? { ...map, id: 'nacht', nav: 'kranplatz', name: 'Kranplatz bei Nacht', light: NIGHT, glows, sun: [-0.66, 0.36, 0.66], menu: { at: [0, 7.2, -4], r: 26, up: 1.7 }, life: { birds: { n: 12 } } } : map;
}
