// „Kinderzimmer“: Du bist so groß wie eine Spielfigur, 1 echter Meter sind 20 Einheiten. Das Bett ist ein Hochhaus.
//
// Runde (Speed-Linie): Schreibtisch -> Rennbahn -> Schanze -> Bett -> Trampolin -> Surfen auf dem Bilderbuch -> Dach vom Karton-Fort ->
// Balkon im Regal -> Wandlauf am Lexikon -> Walljumps zwischen Regal, Stuhl und Schreibtisch -> Schreibtisch.
// Zweite Runde: Schreibtisch -> Feuerwehrleiter runter -> Straßenteppich -> Bettdecke hoch -> Bett.
// x nach Osten, z nach Süden, Dielen auf y = 0. Westen: Fenster und Bett, Norden: Tür, Teddy, Schreibtisch, Osten: Regal, Süden: Bilderbuch und Fort.
// Die Kinderschrift besteht aus einzelnen Strichen (GLYPH, scrawl), gedruckte Schrift aus labels.
import { createMapKit, MOVE, ringsAt } from './kit.js';

const RAD = Math.PI / 180, TAU = Math.PI * 2;
const DESK = 15, DECK = 14, BED = 9.2, FORT = 6.5, BALC = 7, SILL = 13, TOP = 28.5, RAIL = 24.9;

// Krakelschrift: Linienzüge auf einem Raster von 4 × 6, je zwei Ziffern sind ein Punkt
const GLYPH = {
  A: '00 26 40|12 32', B: '00 06 26 35 34 23 03|23 42 41 30 00', C: '45 26 05 01 20 41', D: '00 06 26 44 42 20 00', E: '46 06 00 40|03 33', F: '46 06 00|03 33', G: '45 26 05 01 20 41 43 23',
  H: '00 06|40 46|03 43', I: '06 00', J: '36 31 20 10 01', K: '00 06|46 03 40', L: '06 00 40', M: '00 06 23 46 40', N: '00 06 40 46', O: '26 05 01 20 41 45 26', P: '00 06 36 45 44 33 03',
  Q: '26 05 01 20 41 45 26|22 40', R: '00 06 36 45 44 33 03|23 40', S: '45 26 05 04 42 41 20 01', T: '06 46|26 20', U: '06 01 20 41 46', V: '06 20 46', W: '06 10 24 30 46', X: '00 46|06 40', Y: '06 23 46|23 20', Z: '06 46 00 40',
  Ä: '00 26 40|12 32|07 07|47 47', Ö: '26 05 01 20 41 45 26|07 07|47 47', Ü: '06 01 20 41 46|17 17|37 37',
  0: '26 05 01 20 41 45 26', 1: '04 26 20', 2: '05 26 45 44 00 40', 3: '05 26 45 23 41 20 01', 4: '36 02 42|34 30', 5: '46 06 03 23 42 41 20 01', 6: '36 02 01 20 41 42 23 02', 7: '06 46 10', 8: '23 05 26 45 23 01 20 41 23', 9: '10 44 45 26 05 04 23 44',
  '!': '06 02|00 00', '?': '05 26 45 44 22|20 20', '.': '00 00', ',': '11 00', ':': '04 04|01 01', '-': '03 33', '+': '03 43|25 21', '(': '16 04 02 10', ')': '06 14 12 00', '=': '04 34|02 32', '/': '00 36', '♥': '20 04 05 16 25 36 45 44 20', '→': '03 43|25 43 21', '↑': '20 26|04 26 44', '↓': '26 20|02 20 42',
};

export function buildMap() {
  const k = createMapKit(5);
  const { put, B, R, X, O, beam, hull, ramp, text, clip, skywall, spawn, rnd, BOX } = k;

  const P = {
    white: 0xe9e3d3, cream: 0xe0d3b4, paper: 0xefe9d9, wood: 0xb98250, birch: 0xcfa974, oak: 0x9a6a3e, dark: 0x2c343b, black: 0x1d2226, steel: 0x8b98a1,
    red: 0xc8392b, coral: 0xd9532f, orange: 0xe8761c, yellow: 0xeeb12a, green: 0x3f9150, lime: 0x79a83a, teal: 0x2a9d96, blue: 0x2f6db3, navy: 0x1f3a66, sky: 0x6fb0cf, pink: 0xd9638f, plum: 0x7b3b5f, violet: 0x6d3fd0,
    card: 0xb58754, cardIn: 0x9c7145, tape: 0xd8bd8c, fur: 0x9a5f30, furLight: 0xd3a56b, track: 0xec6a15, trackEdge: 0xf6a623, dino: 0x5d9a48,
  };
  const paint = (col, o) => ({ mat: 'plain', col, cell: 1.8, ...o }), deco = (col, o) => ({ decor: true, mat: 'plain', col, cell: 3.4, ...o });
  const ink = (col, o) => ({ decor: true, thin: true, mat: 'paint', col, cell: 5, ...o }); // flache Aufleger
  const fest = (col, o) => paint(col, { cell: 3.4, air: true, ...o }); // hält Schüsse, Haken und Blicke auf, Füße bleiben nicht daran hängen
  const wood = (col, o) => paint(col, { foot: 'wood', ...o }), plush = (col, o) => ({ mat: 'grass', col, foot: 'sand', cell: 2.4, ...o });

  /* ================================================================ Helfer */
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); }, pick = (list) => list[Math.floor(rnd(list.length))];
  // Eigenes Koordinatensystem: T(u, h, v) -> Weltpunkt. u = rechts, h = hoch, v = nach vorn. yaw 0 schaut nach Süden, 90 nach Osten. pitch kippt nach hinten, roll hebt die rechte Seite
  const at = (x, y, z, yaw = 0, pitch = 0, roll = 0) => {
    const [ca, sa, cb, sb, cc, sc] = [yaw, pitch, roll].flatMap((d) => [Math.cos(d * RAD), Math.sin(d * RAD)]);
    return (u, h, v) => { const u1 = u * cc - h * sc, h1 = u * sc + h * cc, h2 = h1 * cb + v * sb, v2 = v * cb - h1 * sb; return [x + u1 * ca + v2 * sa, y + h2, z - u1 * sa + v2 * ca]; };
  };
  // Quader im eigenen System, Flächen wie bei B: unten, oben, hinten, rechts, vorn, links
  const box = (T, u0, h0, v0, u1, h1, v1, o) => put([T(u0, h0, v0), T(u1, h0, v0), T(u1, h0, v1), T(u0, h0, v1), T(u0, h1, v0), T(u1, h1, v0), T(u1, h1, v1), T(u0, h1, v1)], BOX, o);
  // Vieleck (u, h) von v0 bis v1 ausziehen
  const slab = (T, poly, v0, v1, o) => { const n = poly.length, f = [poly.map((_, i) => i), poly.map((_, i) => n + i)]; for (let i = 0; i < n; i++) f.push([i, (i + 1) % n, n + (i + 1) % n, n + i]); return put([...poly.map(([u, h]) => T(u, h, v0)), ...poly.map(([u, h]) => T(u, h, v1))], f, o); };
  const disc = (r, n = 12, u = 0, h = 0) => Array.from({ length: n }, (_, i) => [u + Math.cos((i + 0.5) / n * TAU) * r, h + Math.sin((i + 0.5) / n * TAU) * r]);
  // Eiform im eigenen System
  const egg = (T, u, h, v, ru, rh, rv, o, n = 8) => {
    const q = [T(u, h - rh, v), T(u, h + rh, v)], rows = n > 9 ? [[-0.78, 0], [-0.32, 0.5], [0.2, 0], [0.68, 0.5]] : n < 7 ? [[-0.45, 0], [0.45, 0.5]] : [[-0.62, 0], [0.12, 0.5], [0.72, 0]];
    for (const [e, t] of rows) { const m = Math.sqrt(1 - e * e); for (let i = 0; i < n; i++) { const a = (i + t) / n * TAU; q.push(T(u + Math.cos(a) * m * ru, h + e * rh, v + Math.sin(a) * m * rv)); } }
    return hull(q, o);
  };
  // Runder Stab zwischen zwei Punkten
  const rod = (a, b, r0, r1, n, o) => {
    const d = unit(sub(b, a)), s = unit(cross(d, Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), t = cross(d, s), v = [], f = [[], []];
    for (const [c, r, m] of [[a, r0, 0], [b, r1, 1]]) for (let i = 0; i < n; i++) { const w = (i + 0.5) / n * TAU, x = Math.cos(w) * r, y = Math.sin(w) * r; f[m].push(v.length); v.push([0, 1, 2].map((q) => c[q] + s[q] * x + t[q] * y)); }
    for (let i = 0; i < n; i++) f.push([i, (i + 1) % n, n + (i + 1) % n, n + i]);
    return put(v, f, o);
  };
  // Ebene zum Bemalen: F(a, b, Abstand). Danach flat() für Vielecke, star(), scrawl() und note()
  const plane = (o, r, u) => { r = unit(r); u = unit(u); const n = cross(r, u), F = (a, b, d = 0) => [0, 1, 2].map((i) => o[i] + r[i] * a + u[i] * b + n[i] * d); F.turn = (a, b, deg) => { const c = Math.cos(deg * RAD), s = Math.sin(deg * RAD); return plane(F(a, b), r.map((v, i) => v * c + u[i] * s), u.map((v, i) => v * c - r[i] * s)); }; return F; };
  const wallAt = (x, y, z, yaw = 0) => plane([x, y, z], [Math.cos(yaw * RAD), 0, -Math.sin(yaw * RAD)], [0, 1, 0]);
  const floorAt = (x, y, z, deg = 0) => plane([x, y, z], [Math.cos(deg * RAD), 0, -Math.sin(deg * RAD)], [-Math.sin(deg * RAD), 0, -Math.cos(deg * RAD)]); // deg 0: lesbar mit Blick nach Norden
  const flat = (F, pts, o, d = 0.02) => put([...pts.map(([a, b]) => F(a, b, d)), F(pts.reduce((s, p) => s + p[0], 0) / pts.length, pts.reduce((s, p) => s + p[1], 0) / pts.length, d - 0.01)], [pts.map((_, i) => i)], o);
  const rect = (F, a0, b0, a1, b1, o, d) => flat(F, [[a0, b0], [a1, b0], [a1, b1], [a0, b1]], o, d);
  const stroke = (F, a, b, w, o, d) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]), x = l > 1e-6 ? (b[0] - a[0]) / l : 1, y = l > 1e-6 ? (b[1] - a[1]) / l : 0, e = l > 1e-6 ? w * 0.35 : w * 0.5, h = w / 2; return flat(F, [[a[0] - x * e + y * h, a[1] - y * e - x * h], [b[0] + x * e + y * h, b[1] + y * e - x * h], [b[0] + x * e - y * h, b[1] + y * e + x * h], [a[0] - x * e - y * h, a[1] - y * e + x * h]], o, d); };
  const lines = (F, pts, w, o, d = 0.02) => { for (let i = 0; i + 1 < pts.length; i++) stroke(F, pts[i], pts[i + 1], w, o, d + (i % 3) * 0.005); };
  const star = (F, a, b, r, o, d, rot = 0) => { for (let i = 0; i < 5; i++) { const q = (deg, s) => [a + Math.cos((deg + rot) * RAD) * s, b + Math.sin((deg + rot) * RAD) * s], t = 90 + i * 72; flat(F, [[a, b], q(t - 36, r * 0.46), q(t, r), q(t + 36, r * 0.46)], o, d); } };
  // Tapetenstern aus vier Dreiecken (spart Ecken)
  const spark = (F, a, b, r, o, d, rot = 0) => { const q = (deg, s) => [a + Math.cos((deg + rot) * RAD) * s, b + Math.sin((deg + rot) * RAD) * s], A = (i) => q(90 + i * 72, r), I = (i) => q(126 + i * 72, r * 0.382); flat(F, [A(4), A(1), I(2)], o, d); for (const i of [0, 2, 3]) flat(F, [A(i), I(i), I((i + 4) % 5)], o, d); };
  // Kinderschrift: size = Buchstabenhöhe in m, Mitte des Textes liegt auf dem Ursprung der Ebene. neat: ordentlich geschrieben
  const scrawl = (str, F, size, { col = P.navy, w = 0.8, jit = 0.17, d = 0.03, rows = 8.6, neat } = {}) => {
    const g = size / 6, all = str.split('\n'), o = ink(col, { cell: 9 });
    all.forEach((line, li) => {
      const list = [...line].map((c) => (c === ' ' ? { w: 1.6, p: [] } : { p: GLYPH[c].split('|').map((s) => s.split(' ').map((q) => [+q[0], +q[1]])) })); for (const q of list) q.w ??= Math.max(...q.p.flat().map((e) => e[0]));
      let x = -(list.reduce((s, q) => s + q.w + 1.55, -1.55)) / 2; const y0 = ((all.length - 1) / 2 - li) * rows - 3;
      for (const q of list) {
        const a = neat ? 0 : rnd(-5, 5) * RAD, s = neat ? 1 : rnd(0.93, 1.08), dy = neat ? 0 : rnd(-0.3, 0.3), c = Math.cos(a) * s, n = Math.sin(a) * s, hw = q.w / 2;
        q.p.forEach((pts, pi) => { const m = pts.map(([px, py]) => { const e = pts.length > 1 ? jit : 0, u = px - hw + (neat ? 0 : rnd(-e, e)), v = py - 3 + (neat ? 0 : rnd(-e, e)); return [(x + hw + u * c - v * n) * g, (y0 + 3 + dy + u * n + v * c) * g]; }); if (m.length === 2 && pts[0][0] === pts[1][0] && pts[0][1] === pts[1][1]) stroke(F, m[0], m[0], w * 1.25 * g, o, d); else lines(F, m, w * g, o, d + pi * 0.004); });
        x += q.w + 1.55;
      }
    });
  };
  // Zettel mit Klebestreifen
  const note = (F, w, h, str, size, { col = P.paper, ink: c = P.navy, rot = rnd(-4, 4), tape = true, d = 0.03 } = {}) => { const N = F.turn(0, 0, rot); rect(N, -w / 2, -h / 2, w / 2, h / 2, ink(col), d); if (tape) rect(N.turn(0, h / 2, rnd(-8, 8)), -w * 0.14, -h * 0.06, w * 0.14, h * 0.07, ink(P.tape), d + 0.02); scrawl(str, N, size, { col: c, d: d + 0.02 }); };
  // Schild am Eisstiel. Die Tafel ist fest, sonst sieht man den Gegner dahinter nicht und trifft ihn trotzdem. both: hinten dasselbe noch mal, back: hinten ein anderer Text
  const stick = (x, y, z, yaw, w, h, str, size, { col = P.paper, ink: c = P.navy, up = 1.2, both = true, back } = {}) => {
    const T = at(x, y, z, yaw); box(T, -0.13, 0, -0.04, 0.13, up + 0.3, 0.04, deco(P.birch)); box(T, -w / 2, up, -0.07, w / 2, up + h, 0.07, wood(col, { cell: 3.4 }));
    for (const s of both && !back ? [1, -1] : [1]) scrawl(str, wallAt(...T(0, up + h / 2, 0.07 * s), yaw + (s > 0 ? 0 : 180)), size, { col: c, d: 0.015 });
    if (back) back.split('\n').forEach((l, i, all) => text(l, ...T(0, up + h / 2 + ((all.length - 1) / 2 - i) * size * 1.25, -0.09), yaw + 180, w * 0.86, size * 0.95, '#1f3a66'));
  };
  // Weiche Kurve durch Punkte, gleichmäßig in n Stücke geteilt
  const spline = (pts, n) => {
    const q = (j) => pts[Math.max(0, Math.min(pts.length - 1, j))], fine = [], D = pts[0].length, dim = Array.from({ length: D }, (_, i) => i);
    for (let i = 0; i + 1 < pts.length; i++) for (let s = 0; s < 40; s++) { const t = s / 40, [a, b, c, d] = [q(i - 1), q(i), q(i + 1), q(i + 2)]; fine.push(dim.map((m) => 0.5 * (2 * b[m] + (c[m] - a[m]) * t + (2 * a[m] - 5 * b[m] + 4 * c[m] - d[m]) * t * t + (3 * b[m] - a[m] - 3 * c[m] + d[m]) * t * t * t))); }
    fine.push(pts.at(-1));
    const len = [0]; for (let i = 1; i < fine.length; i++) len.push(len[i - 1] + Math.hypot(...fine[i].map((v, m) => v - fine[i - 1][m])));
    return Array.from({ length: n + 1 }, (_, i) => { const want = len.at(-1) * i / n; let j = len.findIndex((l) => l >= want - 1e-9); if (j < 1) j = 1; const t = (want - len[j - 1]) / (len[j] - len[j - 1] || 1); return dim.map((m) => fine[j - 1][m] + (fine[j][m] - fine[j - 1][m]) * t); });
  };
  // Andere Oberfläche für alle Flächen, auf denen man stehen kann (oder die test(n) erfüllen)
  const face = (b, mat, test = (n) => n[1] > 0.7, dir) => { b.mats = b.normals.map((n) => (test(n) ? mat : null)); if (dir !== undefined) b.dir = dir; return b; };
  // Nur diese Flächen zeichnen. Kollision und Licht rechnen weiter mit dem ganzen Körper, das spart Tausende Ecken
  const only = (b, test) => { const keep = b.normals.map(test); for (const q of ['faces', 'mats', 'normals']) if (b[q]) b[q] = b[q].filter((_, i) => keep[i]); return b; };
  // Pfeile in Laufrichtung (dx, dz) auf Wänden
  const pointed = (b, dx, dz) => { b.dir = Math.atan2(-dz, dx) / RAD; b.mats = b.normals.map((n) => { if (Math.abs(n[1]) > 0.5) return null; const s = n[2] * dx - n[0] * dz; return s > 0.5 ? 'arrow' : s < -0.5 ? 'arrowBack' : null; }); return b; };
  const RUN = { mat: 'plain', col: MOVE.wallrun, foot: 'metal', cell: 1.5 }, SHAFT = { mat: 'plain', col: MOVE.shaft, foot: 'wood', cell: 1.7 };
  const DIR = { n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0] };
  // Schubfläche auf einer Bahn von a nach b: halb = halbe Breite des Pfeils, von/bis = Strecke ab a, add = m/s
  const schub = (a, b, h, halb, von, bis, add) => {
    const d = unit(sub(b.slice(0, 3), a.slice(0, 3))), F = plane([a[0], a[1] + h, a[2]], cross(d, [0, 1, 0]), d), l = Math.hypot(d[0], d[2]), q = [F(-halb, von), F(halb, von), F(halb, bis), F(-halb, bis)], xs = q.map((p) => p[0]), zs = q.map((p) => p[2]);
    flat(F, [[-halb * 0.52, von], [halb * 0.52, von], [halb * 0.52, bis], [-halb * 0.52, bis]], { decor: true, thin: true, mat: 'glowArrow', col: MOVE.goal, cell: 1.5, dir: Math.atan2(-d[2], d[0]) / RAD }, 0.04);
    k.boosts.push({ x0: Math.min(...xs), z0: Math.min(...zs), x1: Math.max(...xs), z1: Math.max(...zs), y: F(0, (von + bis) / 2)[1], vx: d[0] / l * add, vy: 0, vz: d[2] / l * add });
  };
  // Wand mit Öffnungen. axis 'x': läuft entlang x, steht auf z = p..p+t. holes: [[von, bis, unten, oben], ...]
  const wall = (axis, p, t, a, b, y0, y1, holes, o) => {
    const bx = (u0, u1, v0, v1) => u1 - u0 > 0.01 && v1 - v0 > 0.01 && (axis === 'x' ? B(u0, v0, p, u1, v1, p + t, o) : B(p, v0, u0, p + t, v1, u1, o)); let q = a;
    for (const [h0, h1, lo, hi] of [...holes].sort((m, n) => m[0] - n[0])) { bx(q, h0, y0, y1); bx(h0, h1, y0, lo); bx(h0, h1, hi, y1); q = h1; } bx(q, b, y0, y1);
  };
  // Nur Kollision bzw. nur Optik
  const ghost = (b) => { b.clip = true; return b; };
  // Bauklotz mit Buchstabe oder Bild auf den Seiten
  const ball = (x, y, z, r, col, o) => egg(at(x, y + r, z, rnd(90)), 0, 0, 0, r, r, r, deco(col, o), 6);
  // Lämpchen einer Lichterkette
  const bulb = (x, y, z, r, i) => hull([[x, y + r * 1.3, z], [x, y - r * 1.3, z], [x + r, y, z], [x - r, y, z], [x, y, z + r], [x, y, z - r]], { decor: true, thin: true, mat: 'neon', col: [0xffd24a, 0x5ad6ff, 0xff6a4a, 0x7be06a][i % 4], cell: 3 });
  // Leuchtet nur im vorberechneten Licht
  const glow = (x, y, z, col, power, reach) => k.lamps.push({ x, y, z, col, power, reach });

  /* ================================================================== Zimmer */
  const BLUE = 0x5b9db4, LOW = 0xe3dcc9;
  {
    ghost(B(-46.6, -4, -37.6, 46.6, 0, 37.6, { col: P.wood, foot: 'wood' }));
    const tones = [0xa98a68, 0xb3956f, 0xa38260, 0xbb9d77, 0xad8f6e], W = 74 / 24;
    for (let r = 0; r < 24; r++) { const z = -37 + r * W; let x = -46 - rnd(0, 16), last = -1; while (x < 46) { const l = rnd(15, 25), a = Math.max(-46, x), b = Math.min(46, x + l); let t = Math.floor(rnd(5)); if (t === last) t = (t + 2) % 5; last = t; if (b - a > 0.3) only(B(a, -0.3, z, b, -0.006, z + W, { decor: true, mat: 'paint', col: tones[t], cell: 3 }), (n) => n[1] > 0.5); if (a > -46) rect(floorAt(a, 0, z + W / 2), -0.04, -W / 2, 0.04, W / 2, ink(0x6f5237), 0.01); x += l; } if (r) rect(floorAt(0, 0, z), -46, -0.045, 46, 0.045, ink(0x6f5237, { cell: 14 }), 0.01); }
    // Wände: unten Holzverkleidung, oben Tapete. Im Westen das große Fenster
    const low = { mat: 'sheet', col: LOW, foot: 'wood', cell: 3.4 }, up = { mat: 'paint', col: BLUE, foot: 'wood', cell: 3.4 };
    for (const [x0, z0, x1, z1, nx, nz] of [[-47, -38, 47, -37, 0, 1], [-47, 37, 47, 38, 0, -1], [46, -37, 47, 37, -1, 0]]) { const innen = (n) => n[0] * nx + n[2] * nz > 0.5; only(B(x0, -0.5, z0, x1, 8, z1, low), innen); only(B(x0, 8, z0, x1, TOP, z1, up), innen); }
    for (const [y0, z0, y1, z1, o] of [[-0.5, -37, 8, 37, low], [8, -37, SILL, 37, up], [SILL, -37, 23.5, -8, up], [SILL, 28, 23.5, 37, up], [23.5, -37, TOP, 37, up]]) only(B(-47, y0, z0, -46, y1, z1, o), (n) => n[0] > -0.5);
    clip(-47, SILL, -8, -46.7, 23.5, 28);
    const trim = deco(P.white, { cell: 11 });
    for (const [y0, y1, d] of [[0, 1.5, 0.14], [7.75, 8.2, 0.24]]) { B(-46, y0, -37, -34.6, y1, -37 + d, trim); B(-19.4, y0, -37, 46, y1, -37 + d, trim); B(-46, y0, 37 - d, 46, y1, 37, trim); B(-46, y0, -37 + d, -46 + d, y1, 37 - d, trim); B(46 - d, y0, -37 + d, 46, y1, 37 - d, trim); }
    // Sterne auf der Tapete, dazwischen bleibt Platz für Bilder (skip in Wandkoordinaten)
    const starry = (F, a0, a1, skip = []) => { for (let r = 0; r < 4; r++) for (let a = a0 + 2 + (r % 2) * 3.4; a < a1 - 1; a += 6.8) { const b = 10.6 + r * 4.1, x = a + rnd(-0.6, 0.6), y = b + rnd(-0.5, 0.5); if (!skip.some(([p, q, s, t]) => x > p - 1 && x < q + 1 && y > s - 1 && y < t + 1)) spark(F, x, y, rnd(0.65, 1.1), ink(pick([0xf2e3b0, 0xf2e3b0, 0xe9edf0, 0xf0cf74])), 0.02, rnd(72)); } };
    starry(wallAt(0, 0, -37), -46, 46, [[-34.6, -19.4, 0, 30], [-12, 0.5, 0, 22.5], [2.6, 7.4, 0, 30], [14, 35.5, 0, 15.5]]);
    starry(wallAt(46, 0, 0, -90), -37, 37, [[-37, 13.4, 0, 14.5], [-12.5, 3.5, 15.5, 24], [18.6, 31.4, 12, 21.4]]);
    starry(wallAt(0, 0, 37, 180), -46, 46, [[27, 46, 0, 18], [-14, 14, 12.5, 24.4]]);
    starry(wallAt(-46, 0, 0, 90), -37, 37, [[-33.5, 15, 0, 30], [17, 27, 15.5, 24]]);
    // Bahnbrett rundum, darüber ist zu. Der Zug fährt als env.movers
    for (const [x0, z0, x1, z1] of [[-46, -37, 46, -34.8], [-46, 34.8, 46, 37], [43.8, -34.8, 46, 34.8], [-46, -34.8, -43.8, 34.8]]) { B(x0, RAIL - 0.35, z0, x1, RAIL, z1, wood(P.birch, { cell: 2.6 })); skywall(x0, RAIL, z0, x1, TOP, z1); }
    for (let i = 0; i < 9; i++) for (const s of [-1, 1]) { const u = -40 + i * 10; X('x', u - 0.2, u + 0.2, [[s * 37, 22.4], [s * 37, 24.55], [s * 35.1, 24.55]], deco(P.oak)); if (i < 7 && s > 0) X('z', u + 9.8, u + 10.2, [[46, 22.4], [46, 24.55], [44.1, 24.55]], deco(P.oak)); }
    // Balken unter dem Dach. Oben drauf kommt niemand
    for (const x of [-24, 4, 31]) { only(B(x - 0.7, TOP, -37.6, x + 0.7, 30.1, 37.6, wood(P.oak, { cell: 3 })), (n) => n[1] < 0.5 && Math.abs(n[2]) < 0.5); skywall(x - 0.78, 30.1, -34.6, x + 0.78, 44.8, 34.6); }
    skywall(-47, TOP, -38, -43.8, 45, 38); skywall(43.8, TOP, -38, 47, 45, 38); skywall(-43.8, TOP, -38, 43.8, 45, -34.8); skywall(-43.8, TOP, 34.8, 43.8, 45, 38);
  }

  /* ================================================ Fenster, Vorhänge, Fensterbank */
  {
    const fr = deco(P.white, { cell: 3 });
    B(-46.95, 12.9, -8.9, -45.7, 24, -7.9, fr); B(-46.95, 12.9, 27.9, -45.7, 24, 28.9, fr); B(-46.95, 23.4, -8, -45.7, 24.1, 28, fr);
    for (const z of [3.7, 15.7]) B(-46.8, SILL, z, -46.35, 23.4, z + 0.6, fr); B(-46.75, 18.3, -7.95, -46.4, 18.8, 27.95, fr);
    B(-46, SILL - 0.6, -9.5, -42.4, SILL, 29.5, wood(P.white, { cell: 2 }));
    for (const z of [-7.5, 3, 27.5]) X('z', z - 0.25, z + 0.25, [[-46, 10], [-46, 12.4], [-43, 12.4]], deco(P.white));
    rod([-45.1, 24.15, -16], [-45.1, 24.15, 36], 0.17, 0.17, 6, deco(P.oak, { thin: true, cell: 12 }));
    for (const [z0, n] of [[-15.6, 6], [29.6, 6]]) for (let i = 0; i < n; i++) { const z = z0 + i, q = [[-46, z], [-44.75 + (i % 2) * 0.35, z + 0.5], [-46, z + 1]]; hull([...q.map(([x, w]) => [x, 6.4 + (i % 3) * 0.25, w]), ...q.map(([x, w]) => [x, 24, w])], deco(i % 2 ? 0xd9764f : 0xe8b04a, { cell: 6, thin: true })); }
    // Kaktus Günter und Freunde
    const pot = (z, col) => { O(-45.05, SILL, z, 0.72, 0.98, 1.5, 9, paint(col, { cell: 3 })); O(-45.05, SILL + 1.5, z, 0.8, 0.8, 0.06, 9, deco(0x4b3626)); };
    pot(-5.6, P.coral); egg(at(-45.05, SILL + 1.4, -5.6), 0, 1.7, 0, 0.62, 1.8, 0.62, paint(P.green, { cell: 3 })); clip(-45.6, SILL + 1.5, -6.15, -44.5, SILL + 4.92, -5.05); egg(at(-45.05, SILL + 1.4, -5.6), 0, 2.2, 0.85, 0.3, 0.8, 0.3, deco(P.green), 6);
    for (const s of [-1, 1]) flat(wallAt(-44.45, SILL + 3.6, -5.6 + s * 0.26, 90), disc(0.13, 6), ink(P.black), 0.03);
    stick(-43.3, SILL, -4, 75, 2.9, 1.5, 'GÜNTER\nSTICHT', 0.42, { up: 0.5, both: false });
    pot(23.5, P.teal); for (let i = 0; i < 7; i++) { const a = i / 7 * TAU; beam([-45.05, SILL + 1.5, 23.5], [-45.05 + Math.cos(a) * 1.1, SILL + 3 + (i % 3) * 0.5, 23.5 + Math.sin(a) * 1.1], 0.4, 0.08, deco(i % 2 ? P.lime : P.green)); }
    // Schneekugel
    O(-45, SILL, 10, 1, 0.85, 0.6, 9, paint(P.plum, { cell: 3 })); egg(at(-45, SILL + 0.5, 10), 0, 1, 0, 1, 1.1, 1, { mat: 'ice', col: 0xbfe0ea, cell: 3, foot: 'stone' }, 9);
  }

  /* ==================================================== Tür, Messlatte, Mauseloch */
  {
    const fr = deco(0xf0ead9, { cell: 4 });
    B(-34.6, 0, -37, -33.5, 24.5, -36.4, fr); B(-20.5, 0, -37, -19.4, 24.5, -36.4, fr);
    rect(wallAt(0, 0, -37), -23, 0.05, -20.5, 24.5, { decor: true, thin: true, mat: 'neon', col: 0xffc46a, cell: 6 }, 0.03); glow(-20.8, 6, -35.4, 0xffc070, 7, 12); glow(-20.8, 16, -35.4, 0xffc070, 7, 12);
    const T = at(-33.5, 0, -36.75, -5.2), D = 0.3; // Türblatt, einen Spalt offen
    box(T, 0, 0.15, -0.3, 12.1, 24.5, D, wood(0xe9dfc6, { cell: 2.4 })); clip(-33.45, 0, -36.95, -20.2, 24.44, -35.75);
    for (const [a, b] of [[1.6, 10.6], [12.4, 22.8]]) { for (const [u0, h0, u1, h1] of [[1.6, a, 10.5, a + 0.35], [1.6, b - 0.35, 10.5, b], [1.6, a + 0.35, 1.95, b - 0.35], [10.15, a + 0.35, 10.5, b - 0.35]]) box(T, u0, h0, D, u1, h1, D + 0.12, deco(0xcfc2a2)); }
    const F = plane(T(0, 0, D), sub(T(1, 0, 0), T(0, 0, 0)), [0, 1, 0]);
    note(F.turn(5.9, 6.2, 0), 8.4, 5.4, 'BITTE NICHT\nAUFRÄUMEN!', 0.98, { rot: 3, ink: P.red });
    // Klinke mit Anhänger: guter Hakenpunkt
    box(T, 11, 14.6, D, 11.8, 17.4, D + 0.12, deco(0xc9a03e)); box(T, 9.2, 16.1, D + 0.12, 11.6, 16.6, D + 0.9, paint(MOVE.hook, { cell: 2 }));
    box(T, 9.3, 12.6, D + 0.5, 11.2, 16.1, D + 0.6, deco(P.yellow)); scrawl('PSST!', F.turn(10.25, 14.1, 90), 0.62, { d: 0.63, col: P.dark });
    // Messlatte: 1 Meter sind 20 Einheiten
    const M = wallAt(5, 0, -37); rect(M, -1.7, 1.9, 1.7, 24, ink(0xeebd4c, { cell: 6 }), 0.03);
    for (let i = 0; i < 13; i++) flat(M, disc(rnd(0.3, 0.55), 6, rnd(-1.2, 0.5), 3 + i * 1.6), ink(0xb9702c), 0.045);
    for (let i = 1; i <= 23; i++) rect(M, 1.7 - (i % 5 ? 0.5 : 1.1), i - 0.05, 1.7, i + 0.05, ink(P.dark), 0.05);
    scrawl('1 METER', wallAt(4.55, 19.95, -36.95), 0.4, { col: P.dark, neat: true }); scrawl('80 CM', wallAt(5, 16.6, -36.95), 0.42, { col: P.dark, neat: true });
    stroke(M, [-1.6, 17.8], [1.6, 17.9], 0.14, ink(P.red), 0.06); note(wallAt(9.3, 18, -37), 3.2, 2, 'ICH!', 0.9, { ink: P.red });
    // Mauseloch in der Fußleiste
    const H = wallAt(-16.2, 0, -36.86); flat(H, [[-0.95, 0.02], [0.95, 0.02], [0.95, 1], [0.6, 1.65], [0, 1.9], [-0.6, 1.65], [-0.95, 1]], ink(0x17130f), 0.03); lines(H, [[-1.05, 0], [-1.05, 1.05], [-0.68, 1.75], [0, 2.02], [0.68, 1.75], [1.05, 1.05], [1.05, 0]], 0.16, ink(P.coral), 0.04);
    for (const s of [-1, 1]) flat(H, disc(0.12, 6, s * 0.28, 0.7), { decor: true, thin: true, mat: 'neon', col: 0xf5ff9a, cell: 3 }, 0.05);
  }

  /* ===================================================================== Bett */
  const BEDBLUE = 0x2f63a0, QUILT = 0xb0604c;
  {
    const blue = wood(BEDBLUE, { cell: 2.2 });
    B(-45.4, 5, 6, -27.6, 7, 35.5, blue); B(-45.25, 7, 6.3, -27.6, 9, 35.5, { mat: 'stripes', col: 0x6f9cc4, foot: 'sand', cell: 2.2 });
    B(-45.4, 9, 6.0, -27.6, BED, 26.4, { mat: 'quilt', col: QUILT, foot: 'sand', cell: 1.9 }); B(-45.3, 9, 26.4, -27.6, BED, 35.5, paint(0xe6e2d8, { foot: 'sand', cell: 2 }));
    pointed(B(-27.6, 3.2, 6.4, -27.2, BED, 28, RUN), 0, 1); B(-27.6, 3.65, 28, -27.24, BED - 0.02, 35.5, blue); // Wandlauf an der Bettkante, darunter geht es ins Dunkle
    for (const [x, z, h] of [[-44.65, 6.62, 12.4], [-28.15, 6.62, 12.4], [-44.5, 34.7, 5], [-28.3, 34.7, 5]]) { B(x - 0.7, 0, z - 0.7, x + 0.7, h, z + 0.7, blue); if (h > 6) { O(x, h, z, 0.95, 0.95, 0.3, 8, paint(P.white, { cell: 3 })); egg(at(x, h + 0.3, z), 0, 0.95, 0, 1, 1, 1, paint(MOVE.hook, { cell: 3 })); } }
    // Kopfteil mit Mond und Namen
    slab(at(0, 0, 35.5), [[-45.6, 0], [-27, 0], [-27, 14.6], [-30.2, 17], [-36.3, 18], [-42.4, 17], [-45.6, 14.6]], 0, 1.3, blue);
    const H = wallAt(-36.3, 0, 35.5, 180), moon = []; for (let i = 0; i <= 8; i++) { const a = (70 + i * 27.5) * RAD; moon.push([5.7 + Math.cos(a) * 1.5, 14.4 + Math.sin(a) * 1.5]); } for (let i = 1; i < 8; i++) { const a = (290 - i * 27.5) * RAD; moon.push([6.35 + Math.cos(a) * 1.15, 14.4 + Math.sin(a) * 1.05]); }
    for (let i = 0; i < 8; i++) { const j = (m) => moon[(m + 16) % 16]; flat(H, [j(i), j(i + 1), i === 7 ? j(9) : j(15 - i), j(16 - i)].filter((p, n, l) => l.findIndex((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < 0.02) === n), ink(0xf3cf62), 0.03); }
    for (const [a, b, r] of [[-6.6, 13.4, 0.75], [-5.2, 15.4, 0.45], [2.6, 16.3, 0.45]]) star(H, a, b, r, ink(0xf3cf62), 0.03, 12);
    scrawl('MEINS!', H.turn(-0.6, 14.5, 3), 1.7, { col: P.paper, d: 0.04 });
    // Kissen, Kuscheltier, Comics
    const pillow = (T, w, d, h, col) => { const q = []; for (const [y, e] of [[0, 0.93], [0.45, 1], [1, 0.72]]) for (const [a, b] of [[-1, -0.7], [-0.7, -1], [0.7, -1], [1, -0.7], [1, 0.7], [0.7, 1], [-0.7, 1], [-1, 0.7]]) q.push(T(a * w / 2 * e, y * h, b * d / 2 * e)); return hull(q, paint(col, { foot: 'sand', cell: 2.2 })); };
    pillow(at(-40, BED, 31.7, 4), 9, 6, 2.5, 0xf0ece0); pillow(at(-31.7, BED + 0.2, 34.2, 180, -62), 6.6, 5, 1.7, 0x86b3cf);
    {
      const T = at(-42.4, BED, 19, 100), f = plush(0xbfa9b5, { cell: 3 }), l = { ...f, decor: true }; egg(T, 0, 1.9, 0, 1.7, 2.1, 1.5, f); egg(T, 0, 4.7, 0.1, 1.5, 1.35, 1.35, f); egg(T, 0, 4.3, 1.2, 0.7, 0.55, 0.5, { ...l, col: 0xe9dfe2 }, 6);
      for (const s of [-1, 1]) { hull([[0.2, 5.6, 0.2], [1, 5.7, 0.2], [0.6, 5.6, -0.3], [0.5, 8.6, -0.2], [1.15, 8.5, -0.2], [1.5, 7.3, 0.1], [0.4, 7.4, 0.1]].map(([u, h, v]) => T(s * u, h, v)), l); egg(T, s * 1.2, 0.65, 1.7, 0.7, 0.65, 1.4, l, 6); egg(T, s * 1.7, 2.5, 0.6, 0.45, 1.1, 0.5, l, 6); flat(plane(T(s * 0.55, 4.95, 1.42), sub(T(1, 0, 0), T(0, 0, 0)), [0, 1, 0]), disc(0.19, 6), ink(P.black), 0.03); }
      flat(plane(T(0, 4.5, 1.72), sub(T(1, 0, 0), T(0, 0, 0)), [0, 1, 0]), disc(0.18, 3), ink(P.pink), 0.03);
    }
    R(-30.2, BED, 29.4, 3, 0.45, 2.1, 12, paint(P.yellow, { cell: 3 })); R(-30.1, BED + 0.45, 29.5, 2.9, 0.45, 2.1, -9, paint(P.coral, { cell: 3 })); R(-30.3, BED + 0.9, 29.4, 3, 0.3, 2.1, 4, paint(P.teal, { cell: 3 })); text('COMIC', -29.93, BED + 0.68, 28.44, 171, 2.2, 0.34, '#fff4d8');
    // Kuschelschlange an der Bettkante: Deckung mit Zunge
    { const g = (col, o) => plush(col, { cell: 3, ...o }), pts = [[-28.7, 7.6], [-29.1, 9.3], [-28.5, 11], [-28.9, 12.6], [-28.6, 13.9]]; for (let i = 0; i < 4; i++) rod([pts[i][0], BED + 0.8, pts[i][1]], [pts[i + 1][0], BED + 0.8, pts[i + 1][1]], i ? 0.95 - (i % 2) * 0.07 : 0.35, 0.95 - (i % 2) * 0.07, 8, g(i % 2 ? P.yellow : P.lime)); const T = at(-28.6, BED + 1.55, 14.3, 78); egg(T, 0, 0.2, 0, 1.1, 0.8, 1.35, g(P.lime), 8); for (const s of [-1, 1]) { egg(T, s * 0.62, 0.85, 0.5, 0.34, 0.36, 0.34, deco(P.white), 6); flat(plane(T(s * 0.62, 0.9, 0.82), sub(T(1, 0, 0), T(0, 0, 0)), [0, 1, 0]), disc(0.15, 6), ink(P.black), 0.03); } const F = plane(T(0, 0.02, 1.3), sub(T(1, 0, 0), T(0, 0, 0)), sub(T(0, 0, 1), T(0, 0, 0))); rect(F, -0.1, 0, 0.1, 0.8, ink(P.red), 0.02); for (const s of [-1, 1]) stroke(F, [0, 0.8], [s * 0.25, 1.15], 0.14, ink(P.red), 0.02 + s * 0.003); }
    // Bettdecke hängt als Rampe bis auf die Dielen
    face(hull([[-27.45, BED, 15], [-27.45, BED, 23], [-10.5, 0, 23.5], [-10.5, 0, 14.5], [-27.45, BED - 0.45, 15], [-27.45, BED - 0.45, 23], [-11.3, 0, 23.5], [-11.3, 0, 14.5]], { mat: 'plain', col: QUILT, foot: 'sand', cell: 1.8 }), 'quilt');
    hull([[-18.6, 3.75, 15.3], [-18.6, 3.75, 22.8], [-11.6, 0, 15], [-11.6, 0, 23.1], [-18.2, 0, 15.6], [-18.2, 0, 22.5], [-11.6, -0.2, 15], [-11.6, -0.2, 23.1]], paint(0x8f3d2e, { foot: 'sand', cell: 2.6 }));
    for (let i = 0; i < 4; i++) for (const s of [0, 1]) { const x = -26.9 + i * 2.2, y = BED - (x + 27.45) * 0.543 - 0.2, z = s ? 23.05 : 14.95; hull([[x, y, z], [x + 2.1, y - 1.1, z], [x + 0.4, y - 1.4, z], [x + 1.7, y - 2.2, z], [x, y, z + (s ? 0.16 : -0.16)], [x + 2.1, y - 1.1, z + (s ? 0.16 : -0.16)], [x + 0.4, y - 1.4, z + (s ? 0.3 : -0.3)], [x + 1.7, y - 2.2, z + (s ? 0.3 : -0.3)]], { ...deco(i % 2 ? QUILT : 0x5a7fa8), mat: 'plain' }); }
    // Streichholzschachtel als Absprung zum Wandlauf an der Bettkante
    B(-27.1, 0, 1.6, -24.3, 1.6, 4.4, paint(0x3e6fb0, { cell: 2 })); rect(floorAt(-25.7, 1.6, 3), -1.2, -1.2, 1.2, 1.2, ink(MOVE.hop), 0.02); for (const [x, yw] of [[-24.3, 90], [-27.1, -90]]) rect(wallAt(x, 0.8, 3, yw), -1.25, -0.3, 1.25, 0.3, ink(0x5a3226), 0.02); text('STREICHHÖLZER', -25.7, 1.05, 4.42, 0, 2.5, 0.34, '#fff4d8'); text('NIX FÜR DICH', -25.7, 0.5, 4.42, 0, 2.2, 0.3, '#ffd24a'); text('STREICHHÖLZER', -25.7, 1.05, 1.58, 180, 2.5, 0.34, '#fff4d8'); text('NIX FÜR DICH', -25.7, 0.5, 1.58, 180, 2.2, 0.3, '#ffd24a');
    // Aufgenähte Filzpfeile von der Schanze zu den Trampolinen
    for (const z of [12.6, 18]) { const F = floorAt(-33.4, BED, z, 180); rect(F, -0.4, -1.5, 0.4, 0.3, ink(0xf6e08a), 0.025); flat(F, [[-1.15, 0.3], [1.15, 0.3], [0, 1.7]], ink(0xf6e08a), 0.025); }
    // Trampoline: die Reihe am Kissen wirft zum Bilderbuch, vorn geht es auf die Fensterbank
    for (const x of [-37, -33.4, -29.8]) k.pad(x, BED, 24.5, 6.5, [-8, 9.6, 33.2], 1.5);
    k.pad(-38.8, BED, 10.4, 6, [-44.2, SILL, 4.5], 1.2);
  }

  /* ============================================================= Unter dem Bett */
  {
    // Taschenlampe liegt noch an
    const a = [-32.6, 0.95, 11], b = [-35.9, 0.95, 14.4], c = [-37.2, 1.05, 15.75], d = [-37.9, 1.1, 16.5]; rod(a, b, 0.72, 0.72, 9, paint(P.red, { foot: 'metal', cell: 2.4 })); rod(b, c, 0.75, 1.15, 9, paint(P.dark, { foot: 'metal', cell: 2.4 })); rod(c, d, 1.18, 1.2, 9, paint(P.steel, { foot: 'metal', cell: 3 }));
    rod(d, [-37.96, 1.105, 16.56], 1, 1, 9, { decor: true, thin: true, mat: 'neon', col: 0xfff0c0, cell: 3 }); glow(-39, 1.6, 17.7, 0xffe3a0, 17, 22); glow(-41, 2.2, 21, 0xffe3a0, 10, 16); rod([-34, 1.62, 12.45], [-34.5, 1.62, 12.95], 0.16, 0.16, 6, deco(P.yellow));
    // Lattenrost: von unten sieht man Matratze, Leuchtsterne und die Post vom Oberdeck. Der Kopf stößt an eine glatte Decke, nicht an Latten
    {
      const U = plane([-36.4, 5, 20.75], [1, 0, 0], [0, 0, 1]), L = plane([-36.4, 4.7, 20.75], [1, 0, 0], [0, 0, 1]), n = { decor: true, thin: true, mat: 'neon', col: 0xd3f7a4, cell: 4 }, zl = (i) => 7.7 + i * 2.82;
      rect(U, -8.9, -14.6, 8.78, 14.6, { decor: true, thin: true, mat: 'stripes', col: 0xd2c6b2, cell: 3 }, 0.02); clip(-45.3, 4.665, 6.12, -27.74, 4.99, 35.3);
      for (const x of [-44.95, -28.1]) only(B(x - 0.4, 4.5, 6.2, x + 0.4, 4.98, 35.4, deco(BEDBLUE, { cell: 5 })), (m) => m[1] < -0.5 || m[0] * (x + 36) < -0.5);
      for (let i = 0; i < 10; i++) only(B(-44.6, 4.7, zl(i) - 0.55, -28.45, 4.96, zl(i) + 0.55, deco(i % 3 === 1 ? 0xc79c66 : P.birch, { cell: 5 })), (m) => m[1] < -0.5 || Math.abs(m[2]) > 0.5);
      for (const [x, i, r] of [[-6.4, 0, 0.5], [2.6, 1, 0.4], [-2.4, 1, 0.52], [6.3, 3, 0.5], [-5.2, 4, 0.52], [5.6, 5, 0.42], [-7.2, 6, 0.5], [6.4, 7, 0.52], [-1.6, 9, 0.5], [4.6, 9, 0.42]]) spark(L, x, zl(i) - 20.75, r, n, 0.02, x * 41);
      for (const [t, x, i, w, h, c] of [['WER DAS LIEST,', -36.4, 3, 6, 0.8, '#4a2f1c'], ['LIEGT UNTER DEM BETT', -36.4, 2, 9, 0.8, '#4a2f1c'], ['KAUGUMMI. NOCH GUT.', -30.9, 5, 4.4, 0.42, '#7b3b5f'], ['SCHNARCHEN VERBOTEN!', -36.4, 8, 9, 0.8, '#4a2f1c'], ['GEZ. DAS MONSTER', -36.4, 7, 7, 0.72, '#4a2f1c']]) k.labels.push({ text: t, x, y: 4.7, z: zl(i) + (i === 5 ? 0.22 : 0), yaw: 0, tilt: -90, w, h, ink: c });
      egg(at(-32.6, 4.68, zl(5) - 0.15), 0, 0, 0, 0.42, 0.16, 0.32, deco(P.pink), 6); text('AB HIER KEIN WLAN', -32.4, 2.6, 35.48, 180, 5.4, 0.62, '#9fc0e0');
    }
    // Kiste in der Mitte, damit man im Kreis laufen kann
    B(-38.6, 0, 20.6, -33, 3.5, 27, paint(0x9a86b8, { cell: 2.2 })); B(-38.9, 3.5, 20.3, -32.7, 4, 27.3, paint(0x7f6a9e, { cell: 2.6 })); text('KRAM', -35.8, 1.9, 20.57, 180, 4, 1.1, '#2c343b'); text('KRAM', -32.97, 1.9, 23.8, 90, 4, 1.1, '#2c343b');
    // Staubmaus
    const T = at(-42.8, 0, 24.8, 130), g = { decor: true, mat: 'grass', col: 0x8f8a86, cell: 3.4 }; egg(T, 0, 1.35, 0, 1.7, 1.35, 1.9, plush(0x8f8a86, { cell: 3.4 }), 9);
    for (let i = 0; i < 9; i++) { const w = i / 9 * TAU, h = 0.5 + (i % 3) * 0.7; hull([T(Math.cos(w) * 1.3, h - 0.25, Math.sin(w) * 1.5), T(Math.cos(w) * 1.3, h + 0.3, Math.sin(w) * 1.5), T(Math.cos(w + 0.3) * 1.3, h, Math.sin(w + 0.3) * 1.5), T(Math.cos(w + 0.1) * 2.5, h + 0.3, Math.sin(w + 0.1) * 2.7)], g); }
    for (const s of [-1, 1]) { egg(T, s * 0.55, 1.7, 1.75, 0.36, 0.42, 0.2, deco(P.white), 6); flat(plane(T(s * 0.55, 1.7, 1.98), sub(T(1, 0, 0), T(0, 0, 0)), [0, 1, 0]), disc(0.17, 6), ink(P.black), 0.02); }
    stick(-43.4, 0, 21.4, 60, 3, 1.35, 'STAUBMAUS\n(ZAHM)', 0.34, { up: 1.4, both: false });
    stick(-28.3, 0, 10.4, 90, 4.1, 1.35, 'MONSTER WOHNT\nUNTEN LINKS', 0.31, { up: 0.9, col: 0xf6e08a, ink: P.plum, back: 'VORSICHT,\nTAGESLICHT!' });
    // Verlorene Socke, Murmeln, Krümel
    for (const [p, col] of [[[[-31.6, 28.4], [-29.9, 28.4], [-29.9, 30], [-31.6, 30]], P.red], [[[-31.6, 30], [-29.9, 30], [-29.9, 31.6], [-31.6, 31.6]], P.paper], [[[-31.6, 31.6], [-29.9, 31.6], [-30.1, 33.5], [-31.4, 33.8]], P.red], [[[-31.4, 33.8], [-30.1, 33.5], [-33.6, 34.6], [-34.6, 33.6], [-34.2, 32.6], [-31.6, 32.4]], P.paper]]) { const e = col === P.red ? 0 : 0.03; hull(p.flatMap(([x, z]) => [[x, 0.02 - e, z], [x * 0.985 - 0.45, 0.42 + e, z * 0.985 + 0.48]]), { ...deco(col, { cell: 3 }), mat: 'grass' }); }
    ball(-29.4, 0, 17.6, 0.42, P.sky); ball(-30.6, 0, 19, 0.36, P.lime); ball(-43.9, 0, 11, 0.42, P.pink);
    // Das Monster wohnt unten links
    const E = at(-43.2, 0, 33.4, 135), F = plane(E(0, 0, 0.9), sub(E(1, 0, 0), E(0, 0, 0)), [0, 1, 0]); egg(E, 0, 1.9, -0.6, 2.6, 2.7, 1.5, { mat: 'grass', col: 0x2b2440, foot: 'sand', cell: 2.6 }, 9);
    for (const s of [-1, 1]) { flat(F, disc(0.62, 8, s * 0.85, 2.7), { decor: true, thin: true, mat: 'neon', col: 0xd6ff3a, cell: 3 }, 0.02); flat(F, [[s * 0.85 - 0.1, 2.25], [s * 0.85 + 0.1, 2.25], [s * 0.85 + 0.1, 3.15], [s * 0.85 - 0.1, 3.15]], ink(P.black), 0.05); hull([E(s * 1.2, 3.9, -0.4), E(s * 1.9, 3.6, -0.4), E(s * 1.5, 3.7, 0.2), E(s * 2.1, 5, -0.3)], deco(0xe9dcb8)); }
    for (let i = 0; i < 6; i++) flat(F, [[-1.2 + i * 0.4, 1.5], [-1 + i * 0.4, 1.02], [-0.8 + i * 0.4, 1.5]], ink(0xf3eedd), 0.05 + (i % 2) * 0.004); glow(-41.8, 2.6, 32, 0xb8ff4a, 3.4, 9);
  }

  /* =============================================================== Nachttisch */
  const NIGHT = 7.4;
  {
    const w = wood(P.birch, { cell: 2.2 }); B(-26.95, 3.6, 28, -19.5, 6.9, 36.85, w); B(-26.98, 6.9, 27.8, -19.3, NIGHT, 37, wood(P.oak, { cell: 2.2 })); for (const [x, z] of [[-26.6, 28.6], [-20.1, 28.6], [-26.6, 36.2], [-20.1, 36.2]]) B(x - 0.5, 0, z - 0.5, x + 0.5, 3.6, z + 0.5, w);
    B(-24.4, 3.8, 26.1, -20.3, 5.05, 28, wood(0xe2c79a, { cell: 2.2 })); egg(at(-22.35, 4.45, 26), 0, 0, 0, 0.3, 0.3, 0.3, deco(P.red), 6); rect(wallAt(-23.3, 5.6, 27.97, 180), -2.9, -0.35, 2.9, 1, ink(0xe2c79a), 0.02);
    B(-27.1, 0, 25.5, -24.7, 2.5, 28, paint(P.yellow, { cell: 2 })); scrawl('A', wallAt(-25.9, 1.25, 25.5, 180), 1.6, { col: P.red }); scrawl('B', wallAt(-24.7, 1.25, 26.75, 90), 1.6, { col: P.blue });
    // Nachtlicht und Wecker
    O(-21.4, NIGHT, 34.7, 0.95, 0.75, 2.2, 8, paint(0xf0e6cf, { cell: 3 })); { const T = at(-21.4, NIGHT + 2, 34.7), q = [T(0, 2.4, 0)]; for (const [r, h] of [[2.1, 0], [2.2, 0.5], [1.4, 1.9]]) for (let i = 0; i < 9; i++) q.push(T(Math.cos(i / 9 * TAU) * r, h, Math.sin(i / 9 * TAU) * r)); hull(q, { mat: 'neon', col: 0xe8552e, foot: 'wood', cell: 2.4 }); for (const [a, e] of [[0.4, 1.2], [2.2, 1.3], [4, 1.1], [5.4, 1.4]]) egg(T, Math.cos(a) * 1.8, e, Math.sin(a) * 1.8, 0.42, 0.42, 0.42, { decor: true, mat: 'neon', col: 0xfff0d2, cell: 3 }, 6); } glow(-21.4, NIGHT + 1.6, 32, 0xffa060, 5, 12);
    const C = at(-25, NIGHT, 34.2, 160), CF = plane(C(0, 1.9, 0.62), sub(C(1, 0, 0), C(0, 0, 0)), [0, 1, 0]); rod(C(0, 1.9, -0.55), C(0, 1.9, 0.6), 1.55, 1.55, 12, paint(P.teal, { cell: 2.4 })); flat(CF, disc(1.3, 12), ink(P.paper), 0.03); stroke(CF, [0, 0], [-0.5, 0.55], 0.17, ink(P.dark), 0.05); stroke(CF, [0, 0], [0, 1], 0.13, ink(P.dark), 0.056); for (let i = 0; i < 12; i++) stroke(CF, [Math.sin(i / 12 * TAU) * 1.08, Math.cos(i / 12 * TAU) * 1.08], [Math.sin(i / 12 * TAU) * 1.18, Math.cos(i / 12 * TAU) * 1.18], 0.1, ink(P.dark), 0.05);
    for (const s of [-1, 1]) { egg(C, s * 0.95, 3.6, 0, 0.62, 0.45, 0.62, deco(P.yellow), 7); rod(C(s * 0.7, 0.6, 0), C(s * 1.2, 0, 0), 0.16, 0.12, 5, deco(P.dark)); } rod(C(0, 3.3, 0), C(0, 4.1, 0), 0.1, 0.24, 6, deco(P.dark));
  }

  /* =============================================================== Rennbahn */
  const TRACK = [];
  {
    // Vom Schreibtisch 38 m bergab, Steilkurve, dann sanft bergauf bis auf die Matratze. [Strecke, Höhe]
    // Bergauf nie steiler als 11 Grad: wer steiler landet, bleibt im Sprung hängen
    const S0 = [15.5, -26.2], D = [-0.985, 0.174], prof = [[-4, 15.35], [0, 15.35], [1.8, 15.29], [3.6, 15.07], [5.4, 14.68], [7.2, 14.14], [30, 5.15], [32, 4.5], [34, 4.1], [36, 3.93], [38, 3.9]], auf = [4.07, 4.39, 4.83, 5.35, 5.89, 6.43];
    for (const [s, y] of prof) TRACK.push([S0[0] + D[0] * s, y, S0[1] + D[1] * s, 0]);
    const e = TRACK.at(-1), Q = 12, C = [e[0] + D[1] * Q, e[2] - D[0] * Q], a0 = Math.atan2(e[2] - C[1], e[0] - C[0]), a1 = -Math.PI;
    for (let i = 1; i <= 6; i++) { const a = a0 + (a1 - a0) * i / 6; TRACK.push([C[0] + Math.cos(a) * Q, auf[i - 1], C[1] + Math.sin(a) * Q, [14, 26, 30, 26, 14, 0][i - 1]]); }
    const f = TRACK.at(-1); for (const [s, y] of [[3.4, 7.05], [6.9, 7.69], [10.4, 8.36], [14.1, BED - 0.1], [15.3, BED - 0.3]]) TRACK.push([f[0], y, f[2] + s, 0]); // das Ende taucht in die Matratze ein: keine Kante
    k.chute(TRACK.map((p) => p.slice(0, 3)), 3, { n: 3, arc: 60, thick: 0.24, bank: (i) => TRACK[i][3], col: P.track, cell: 2 });
    // Gelbe Kanten (fest für Schüsse und Blicke, der Fuß läuft glatt darüber) und weiße Mittelstreifen
    const P3 = TRACK.map((p) => p.slice(0, 3)), edge = (i, f1, R2) => {
      const p = P3[i], t = unit(sub(P3[Math.min(P3.length - 1, i + 1)], P3[Math.max(0, i - 1)])); let s = unit(cross(t, [0, 1, 0])), u = cross(s, t); const w = TRACK[i][3] * RAD, c = Math.cos(w), n = Math.sin(w), s2 = s.map((v, q) => v * c + u[q] * n); u = u.map((v, q) => v * c - s[q] * n); s = s2;
      return [0, 1, 2].map((q) => p[q] + u[q] * (3 - R2 * Math.cos(f1)) + s[q] * R2 * Math.sin(f1));
    };
    for (let i = 0; i + 1 < P3.length; i++) { for (const s of [-1, 1]) beam(edge(i, s * 1.09, 3.08), edge(i + 1, s * 1.09, 3.08), 0.42, 0.3, fest(P.trackEdge, { cell: 6 })); if (i % 2 === 0 && i > 1 && i < 10) { const a = edge(i, 0, 2.8), b = edge(i + 1, 0, 2.8), F = plane(a, cross(sub(b, a), [0, 1, 0]), sub(b, a)); rect(F, -0.16, 0, 0.16, Math.hypot(...sub(b, a)) * 0.6, ink(P.paper, { cell: 6 }), 0.03); } }
    // Steckverbindungen: dunkle Schellen außen herum, damit die Bahn auch von unten nach Spielzeug aussieht
    for (let i = 1; i + 1 < P3.length; i += i < 9 ? 1 : 2) { const len = Math.hypot(...sub(P3[i + 1], P3[i])), t = Math.min(0.45, 0.5 / len), mix = (f, R2, q) => { const a = edge(i, f, R2), b = edge(i + 1, f, R2); return a.map((v, m) => v + (b[m] - v) * q); }; for (let j = 0; j < 3; j++) { const f0 = (-60 + j * 40) * RAD, f1 = f0 + 40 * RAD, q = [mix(f0, 3.265, 0), mix(f1, 3.265, 0), mix(f1, 3.265, t), mix(f0, 3.265, t)], c = mix(f0 + 20 * RAD, 2.9, t / 2); put([...q, c], [[0, 1, 2, 3]], ink(0xb9470c, { cell: 6 })); } }
    // Schub am Start und vor der Schanze
    schub(TRACK[0], TRACK[1], 0.18, 1.9, 0.2, 2.7, 4); schub(TRACK.at(-6), TRACK.at(-5), 0.18, 1.9, 0.1, 1.9, 3);
    // Starttor aus zwei Buntstiften. Der grüne klebt auf der Bahnkante, damit die oberste Schublade darunter frei bleibt
    for (const [z, y, col] of [[-30.1, DESK, P.blue], [-23.24, 16.85, P.green]]) { rod([14.9, y, z], [14.9, 21.6, z], 0.38, 0.38, 6, paint(col, { foot: 'wood', cell: 3 })); rod([14.9, 21.6, z], [14.9, 22.9, z], 0.38, 0.08, 6, deco(P.birch)); }
    B(14.68, 19.4, -30, 15.12, 21.2, -23.3, fest(P.paper)); O(14.9, 16.75, -23.24, 0.52, 0.52, 0.55, 6, deco(P.tape)); text('START', 15.14, 20.4, -26.55, 90, 5, 1.1, '#c8392b'); text('ZIEL: BETT', 14.66, 20.4, -26.55, -90, 5.6, 1, '#1f3a66');
    for (const [x, yw] of [[15.12, 90], [14.68, -90]]) { const G = wallAt(x, 19.4, -26.55, yw); for (let i = 0; i < 24; i++) rect(G, -3.45 + (i >> 1) * 0.575, (i % 2) * 0.22, -3.45 + ((i >> 1) + 0.5) * 0.575, 0.22 + (i % 2) * 0.22, ink(P.black), 0.02); }
    // Stützen: Bauklötze, Bücher, eine Dose, ein Klotzturm unter der Schanze
    [[0, 2.6, P.red, 'K'], [2.6, 5.2, P.yellow, 'I'], [5.2, 7.8, P.blue, 'N'], [7.8, 10.4, P.green, 'D'], [10.4, 11.9, P.coral, '']].forEach(([a, b, col, c], i) => { R(5.1, a, -24.6, 2.9, b - a, 2.9, [3, -4, 2, -3, 9][i], paint(col, { cell: 2.4 })); if (c) scrawl(c, wallAt(5.1, (a + b) / 2, -23.13, [3, -4, 2, -3][i]), 1.7, { col: P.paper, d: 0.08 }); });
    [[0, 1.1, P.teal, 5], [1.1, 2.1, P.plum, -7], [2.1, 3.1, P.yellow, 3], [3.1, 3.72, P.red, -4]].forEach(([a, b, col, r]) => { R(-15.6, a, -20.8, 3.6, b - a, 2.6, r, paint(col, { cell: 2.6 })); R(-15.6, a + 0.14, -20.76, 3.4, b - a - 0.28, 2.66, r, deco(P.paper)); });
    O(-27.4, 0, -15.6, 1.45, 1.45, 3.8, 12, { mat: 'ribs', col: P.steel, foot: 'metal', cell: 2.4 }); O(-27.4, 0.5, -15.6, 1.465, 1.465, 2.8, 12, deco(P.red, { cell: 3 })); text('ERBSEN', -27.4, 1.9, -14.1, 0, 2.2, 0.8, '#fff4d8');
    B(-33.1, 0, -1.6, -30.5, 2.6, 0.2, paint(P.green, { cell: 2.2 })); B(-32.9, 2.6, -1.5, -30.7, 5.2, 0.1, paint(P.coral, { cell: 2.2 })); B(-33, 5.2, -1.6, -30.8, 7.42, 0, paint(P.yellow, { cell: 2.2 })); scrawl('HOPP', wallAt(-31.8, 1.3, 0.2), 0.68, { col: P.paper });
    // Schild am Start
    for (const [t, x, w] of [['BREMSEN IST', 21.35, 3.5], ['FÜR ELTERN', 22.35, 3.2]]) k.labels.push({ text: t, x, y: DESK + (23.4 - x) / 6 + 0.03, z: -27.1, yaw: 90, tilt: 80.5, w, h: 0.8, ink: '#c8392b' });
  }

  /* ============================================================ Schreibtisch */
  {
    const top = wood(P.birch, { cell: 2 }), leg = wood(P.white, { cell: 2.2 });
    B(14, DESK - 0.8, -37, 35.5, DESK, -24.5, top);
    B(34.6, 0, -33, 35.5, DESK - 0.8, -24.5, SHAFT); B(34.6, 3.6, -37, 35.5, DESK - 0.8, -33, SHAFT); // Schachtwand, unten hinten geht man durch
    B(14, 3.6, -37, 21, DESK - 0.8, -24.5, leg); B(14, 0, -33, 21, 3.6, -24.5, leg);
    // Schubladen als Treppe
    [[0.4, 2.7, 9, P.teal, 'SOCKEN'], [2.8, 5.2, 7.2, P.yellow, 'KRAM'], [5.3, 7.7, 5.4, P.coral, 'GEHEIM'], [7.8, 10.2, 3.6, P.blue, 'NOCH GEHEIMER'], [10.3, 12.7, 1.8, P.lime, 'LEER (ECHT)']].forEach(([a, b, d, col, name], i) => {
      B(14.3, a, -24.5, 20.7, b, -24.5 + d, paint(col, { foot: 'wood', cell: 2 })); const z = -24.5 + d; text(name, 17.5, b - 0.62, z + 0.02, 0, 4.6, 0.6, i === 1 ? '#2c343b' : '#fdf6e4'); rod([17.5, a + 0.95, z], [17.5, a + 0.95, z + 0.4], 0.3, 0.42, 8, deco(P.birch));
      if (d > 2) rect(floorAt(17.5, b, z - 0.9), -2.7, -0.55, 2.7, 0.55, ink([0x23766f, 0xb98420, 0x9c3b22, 0x204c80][i]), 0.02);
    });
    // Radiergummi neben der obersten Schublade: Geradeaus hängt die Rennbahn über dem Kopf, rechts daneben ist die Tischkante frei
    B(20.7, 11.9, -24.5, 22.2, 12.95, -22.7, paint(P.pink, { foot: 'sand', cell: 2 })); { const F = floorAt(19.3, 12.7, -23.6), o = ink(0x4f7a1c, { cell: 9 }); rect(F, -0.9, -0.16, 0.2, 0.16, o, 0.02); flat(F, [[0.2, -0.45], [0.95, 0], [0.2, 0.45]], o, 0.02); }
    B(14.3, 0, -24.5, 20.7, 0.4, -16, deco(P.dark)); for (const [x, z, r, c] of [[15.6, -16.3, 0.35, P.red], [16.7, -16.4, 0.42, P.paper], [18.9, -16.35, 0.36, P.yellow], [15.2, -18.1, 0.4, P.sky], [19.6, -18.2, 0.42, P.pink], [16.2, -20, 0.36, P.green]]) egg(at(x, 0, z), 0, z > -17 ? 2.75 : z > -19 ? 5.25 : 7.75, 0, r * 1.5, r * 0.6, r, deco(c), 6);
    // Sticker am Schrank, Krümel dahinter
    { const F = wallAt(21, 0, -28.7, 90), o = (c) => ink(c, { cell: 9 }); star(F, -2.7, 3.3, 0.62, o(P.yellow), 0.03, 11); star(F, 2.6, 1.5, 0.5, o(P.pink), 0.03, -14); flat(F, disc(0.62, 10, 1.9, 3.6), o(P.sky), 0.03); for (const s of [-1, 1]) flat(F, disc(0.09, 5, 1.9 + s * 0.22, 3.78), o(P.dark), 0.045); stroke(F, [1.6, 3.4], [2.2, 3.4], 0.1, o(P.dark), 0.045); flat(F, [[-2.9, 1.1], [-2.2, 0.75], [-1.5, 1.1], [-1.75, 1.75], [-2.65, 1.75]], o(P.lime), 0.03); text('KLEBEN VERBOTEN', 21.02, 2.45, -28.7, 90, 5.6, 0.66, '#a02c1e'); }
    text('HIER LAG MAL EIN KEKS', 17.5, 2.1, -33.02, 180, 4.6, 0.46, '#7a5a3a'); for (const [x, z, r] of [[16.4, -34.6, 0.2], [17.1, -34.1, 0.13], [18.3, -34.9, 0.16], [17.6, -35.3, 0.1]]) hull([[x - r, 0.02, z], [x + r, 0.02, z + r], [x, 0.02, z - r], [x, r * 1.3, z]], deco(0xb9783c));
    // Start der Rennbahn: ein dickes Buch, davor ein Radiergummi als Keil
    B(14.2, DESK, -29.6, 20.4, DESK + 0.5, -24.4, paint(P.red, { foot: 'sand', cell: 2 })); B(14.4, DESK + 0.1, -29.64, 20.38, DESK + 0.4, -24.36, deco(P.paper));
    ramp(20.4, -29.2, 23.4, -25, DESK, DESK + 0.5, 'w', { col: 0xe7e4da, foot: 'sand', cell: 2 }); 
    // Schreibtischlampe: Fuß, Arm, Kopf mit Hakenring
    O(16.6, DESK, -34.6, 1.7, 1.5, 0.5, 12, paint(P.teal, { foot: 'metal', cell: 3 })); rod([16.6, DESK + 0.4, -34.6], [15.4, DESK + 6.2, -35.4], 0.24, 0.24, 6, paint(P.steel, { foot: 'metal', cell: 3 })); rod([15.4, DESK + 6.2, -35.4], [20.6, DESK + 9.3, -31.6], 0.22, 0.22, 6, paint(P.steel, { foot: 'metal', cell: 3 })); egg(at(15.4, DESK + 6.2, -35.4), 0, 0, 0, 0.5, 0.5, 0.5, deco(P.teal), 6);
    rod([20.4, DESK + 9.7, -31.8], [21.6, DESK + 7.9, -30.9], 0.7, 2.1, 10, paint(P.teal, { foot: 'metal', cell: 2.4 })); rod([21.56, DESK + 7.96, -30.94], [21.66, DESK + 7.8, -30.86], 1.8, 1.8, 10, { decor: true, thin: true, mat: 'neon', col: 0xffe9b8, cell: 3 }); rod([20.1, DESK + 10.1, -32], [20.42, DESK + 9.68, -31.78], 1, 1, 8, paint(MOVE.hook, { cell: 3 })); glow(22.4, DESK + 6.6, -30.3, 0xffdf9e, 9, 14);
    // Schub für alle, die aus dem Schacht kommen
    schub([34.4, DESK, -30.4], [24, DESK, -29.2], 0, 1.7, 0.3, 3.1, 6);
    // Heft mit Hausaufgaben
    { const H = floorAt(27.6, DESK, -29.3, 7); rect(H, -4.4, -2.9, 0, 2.9, ink(P.paper, { cell: 3 }), 0.03); rect(H, 0.06, -2.9, 4.4, 2.9, ink(P.paper, { cell: 3 }), 0.03); for (const s of [-1, 1]) for (let i = 0; i < 6; i++) rect(H, s > 0 ? 0.4 : -4.1, 1.9 - i * 0.8, s > 0 ? 4.1 : -0.4, 1.95 - i * 0.8, ink(0x9fc0d6, { cell: 9 }), 0.045);
      scrawl('5+3= BETT', H.turn(-2.2, 1.45, 2), 0.45, { d: 0.06 }); scrawl('7-7= PAUSE', H.turn(-2.2, 0.1, -1), 0.41, { d: 0.06 }); star(H, -3, -1.6, 0.6, ink(P.red), 0.06, 9); scrawl('MACH ICH\nMORGEN', H.turn(2.2, 0.7, -5), 0.52, { d: 0.06, col: P.red }); scrawl('♥', H.turn(3.3, -1.7, 0), 1.2, { d: 0.06, col: P.pink }); }
    // Stiftebecher: der rote Radierer ganz oben hält jeden Haken
    O(32.2, DESK, -26.4, 1.35, 1.6, 3.6, 10, { ...paint(P.navy, { cell: 2.4 }), mat: 'dots' }); for (const [dx, dz, h, col, i] of [[0.5, 0.3, 9.6, P.yellow, 0], [-0.6, 0.4, 7.8, P.green, 1], [0.1, -0.7, 8.4, P.coral, 2], [-0.3, -0.2, 6.8, P.sky, 3]]) { const a = [32.2 + dx * 0.6, DESK + 0.4, -26.4 + dz * 0.6], b = [32.2 + dx * 2.2, DESK + h, -26.4 + dz * 2.2], u = unit(sub(b, a)), q = (t) => b.map((v, m) => v + u[m] * t); if (i) { rod(a, b, 0.3, 0.3, 6, fest(col)); rod(b, q(1), 0.3, 0.06, 6, deco(P.birch)); } else { rod(a, b, 0.34, 0.34, 6, paint(col, { foot: 'wood', cell: 3 })); rod(b, q(0.5), 0.4, 0.4, 8, deco(P.steel)); rod(q(0.5), q(1.9), 0.62, 0.62, 8, paint(MOVE.hook, { cell: 3 })); } }
    // Bildschirm, Globus, Bücher, Klebestift, Anspitzer
    B(24.9, DESK + 1.8, -36.3, 33.7, DESK + 7.4, -35.5, paint(P.dark, { foot: 'metal', cell: 2.2 })); rect(wallAt(29.3, DESK + 4.6, -35.5), -4.1, -2.5, 4.1, 2.5, { decor: true, thin: true, mat: 'neon', col: 0x2c5f8c, cell: 3 }, 0.03); B(28.5, DESK, -36.4, 30.1, DESK + 1.8, -35.8, paint(P.dark, { cell: 3 })); B(27, DESK, -36.8, 31.6, DESK + 0.25, -34.8, paint(P.dark, { cell: 3 }));
    { const S = wallAt(29.3, DESK + 4.6, -35.5), px = (a, b, c, d, col) => rect(S, a, b, c, d, { decor: true, thin: true, mat: 'neon', col, cell: 6 }, 0.05); text('PAUSE', 29.3, DESK + 5.7, -35.42, 0, 3.6, 0.9, '#ffffff'); px(-4.1, -2.5, 4.1, -1.9, 0x4fae4a); px(-2.6, -1.9, -2, -0.9, 0xe8532f); px(-2.8, -1.1, -1.8, -0.6, 0xe8532f); px(0.6, -1.9, 1.4, -0.7, 0xf2b33a); px(1.4, -1.9, 2.2, 0.1, 0xf2b33a); glow(29.3, DESK + 4.4, -33.6, 0x6fb4e8, 3.4, 9); }
    { const T = at(22.6, DESK, -34.8, 0, 0, 18); O(22.6, DESK, -34.8, 1.2, 1, 0.4, 10, deco(P.oak)); egg(at(22.6, DESK + 3, -34.8), 0, 0, 0, 2.2, 2.2, 2.2, paint(0x3d86c0, { foot: 'wood', cell: 2 }), 10); for (const [a, b, r] of [[20, 25, 0.95], [60, -10, 1.15], [-35, 5, 1], [110, 30, 1.1], [-80, 40, 0.8], [160, -5, 1]]) { const c = Math.cos(b * RAD), n = [Math.sin(a * RAD) * c, Math.sin(b * RAD), Math.cos(a * RAD) * c], o = [22.6, DESK + 3, -34.8]; hull([0, 1, 2, 3, 4].flatMap((i) => { const w = i / 5 * TAU + a, s = unit(cross(n, [0, 1, 0.01])), t = cross(n, s); return [2.02, 2.16].map((e) => o.map((v, m) => v + n[m] * e + (s[m] * Math.cos(w) + t[m] * Math.sin(w)) * r * (e < 2.1 ? 1.1 : 0.8) * (0.8 + 0.3 * (i % 2)))); }), deco(P.green)); } rod(T(0, 0.2, 0), T(0, 5.8, 0), 0.12, 0.12, 5, deco(P.yellow)); }
    // Zwischen Globus, Wand und Bildschirm rutschte man fest: unsichtbare Schräge, die einen nach Westen oder nach vorn herunterschiebt
    hull([[24.95, DESK, -37.05], [24.95, DESK + 6.9, -37.05], [22, DESK, -37.05], [22, DESK + 4.4, -37.05], [24.95, DESK + 2, -34.9], [24.95, DESK + 5.07, -34.9]], { col: 0, foot: 'wood' }).clip = true;
    [[0, 0.7, P.blue, 4], [0.7, 1.35, P.coral, -8], [1.35, 1.9, P.lime, 6]].forEach(([a, b, col, r]) => R(29.35, DESK + a, -25.7, 2.8, b - a, 1.8, r, paint(col, { foot: 'sand', cell: 2.6 }))); O(33.6, DESK, -31.6, 0.8, 0.8, 2.1, 9, paint(P.yellow, { cell: 3 })); O(33.6, DESK + 2.1, -31.6, 0.7, 0.7, 0.7, 9, deco(P.red)); text('KLEBT', 33.6, DESK + 1.36, -30.81, 0, 0.7, 0.28, '#2c343b'); text('NIE', 33.6, DESK + 1.02, -30.81, 0, 0.7, 0.28, '#2c343b');
    rod([24.6, DESK + 0.24, -32.4], [28.6, DESK + 0.24, -33.5], 0.22, 0.22, 6, deco(P.red)); rod([28.6, DESK + 0.24, -33.5], [29.3, DESK + 0.24, -33.7], 0.22, 0.04, 6, deco(P.birch)); rod([20.6, DESK + 0.2, -31.6], [23.7, DESK + 0.2, -31.2], 0.2, 0.2, 6, deco(P.violet));
    // Lineal als Sprungbrett Richtung Burg
    B(25.1, DESK, -27.6, 26.5, DESK + 0.12, -20.6, paint(0xe9c46a, { foot: 'wood', cell: 2 })); for (let i = 0; i < 13; i++) rect(floorAt(25.8, DESK + 0.12, -27.2 + i * 0.5), -0.7, -0.03, i % 5 ? -0.35 : 0, 0.03, ink(P.dark, { cell: 9 }), 0.02); k.pad(25.8, DESK + 0.12, -21.6, 3.6, [-13.5, 0.5, 1.6], 0.75);
  }

  /* ================================================== Stuhl, Büchertreppe, unter dem Tisch */
  {
    const red = wood(P.red, { cell: 2.2 });
    B(26.3, 7.7, -22.4, 34.7, 8.5, -14.2, red); B(34.7, 4, -22.4, 35.5, 19, -14.2, SHAFT); B(34.62, 17.6, -22.5, 35.58, 19.3, -14.1, red);
    for (const [x, z] of [[26.9, -21.8], [26.9, -14.8], [34.9, -21.8], [34.9, -14.8]]) B(x - 0.55, 0, z - 0.55, x + 0.55, 7.7, z + 0.55, red); B(27.4, 2.6, -21.95, 34.4, 3.1, -21.65, deco(P.red)); B(27.4, 2.6, -14.95, 34.4, 3.1, -14.65, deco(P.red));
    { const q = []; for (const [y, e] of [[0, 0.94], [0.25, 1], [0.5, 0.88]]) for (const [a, b] of [[-1, -0.8], [-0.8, -1], [0.8, -1], [1, -0.8], [1, 0.8], [0.8, 1], [-0.8, 1], [-1, 0.8]]) q.push([30.3 + a * 3.5 * e, 8.5 + y, -18.3 + b * 3.6 * e]); face(hull(q, paint(P.blue, { foot: 'sand', cell: 2 })), 'dots'); }
    { const F = wallAt(34.68, 13.6, -18.3, -90); star(F, 0, 0, 1.7, ink(P.yellow), 0.03, 0); scrawl('MEIN PLATZ', F.turn(0, -3, 2), 0.8, { col: P.paper }); }
    // Furzkissen: Wer den Wandlauf am Lexikon zu früh verlässt, landet hier und fliegt trotzdem auf den Schreibtisch, direkt auf den Schubstreifen
    k.pad(30.3, 9, -18.3, 9.5, [27.2, DESK, -29], 1.6); text('FURZKISSEN', 30.3, 8.1, -14.18, 0, 5.4, 0.62, '#fdf6e4'); text('FURZKISSEN', 26.28, 8.1, -18.3, -90, 5.4, 0.62, '#fdf6e4');
    // Büchertreppe westlich vom Schreibtisch
    const book = (x0, z0, x1, z1, y0, y1, col, name, side = 's') => {
      B(x0, y0, z0, x1, y1, z1, paint(col, { foot: 'sand', cell: 2.2 })); const e = 0.16, p = deco(P.paper);
      if (side === 's') { B(x0 - 0.02, y0 + e, z0 - 0.02, x1 - 0.2, y1 - e, z1 - 0.3, p); text(name, (x0 + x1) / 2, (y0 + y1) / 2, z1 + 0.02, 0, (x1 - x0) * 0.8, (y1 - y0) * 0.5, '#fdf6e4'); } else { B(x0 + 0.3, y0 + e, z0 - 0.02, x1 + 0.02, y1 - e, z1 + 0.02, p); text(name, x0 - 0.02, (y0 + y1) / 2, (z0 + z1) / 2, -90, (z1 - z0) * 0.8, (y1 - y0) * 0.5, '#fdf6e4'); }
    };
    book(10.9, -30, 13.9, -27, 0, 1.25, P.teal, 'PIRATEN'); book(10.9, -30, 13.9, -27, 1.25, 2.4, P.coral, 'WITZE');
    book(7.8, -30, 10.8, -27, 0, 1.7, P.blue, 'KÜHE', 'w'); book(7.8, -30, 10.8, -27, 1.7, 3.2, P.yellow, 'MEHR KÜHE', 'w'); book(7.8, -30, 10.8, -27, 3.2, 4.8, P.green, 'WITZE', 'w');
    book(7.8, -33.2, 10.8, -30.1, 0, 2.4, P.plum, 'RITTER', 'w'); book(7.8, -33.2, 10.8, -30.1, 2.4, 4.8, P.red, 'PIRATEN', 'w'); book(7.8, -33.2, 10.8, -30.1, 4.8, 7.2, P.sky, 'KÄFER', 'w');
    book(10.9, -33.2, 13.9, -30.1, 0, 3.4, P.navy, 'KÜHE', 'w'); book(10.9, -33.2, 13.9, -30.1, 3.4, 6.6, P.lime, 'MEHR KÜHE', 'w'); book(10.9, -33.2, 13.9, -30.1, 6.6, 9.8, P.coral, 'WITZE', 'w');
    B(11.6, 11.8, -30, 14, 12.4, -27, wood(P.birch, { cell: 2 })); X('z', -28.7, -28.3, [[14, 9.6], [14, 11.8], [12, 11.8]], deco(P.oak));
    // Rechner mit Lüfter, Kabelsalat, Papierkorb
    B(22.7, 0.3, -36.4, 26.1, 8, -30.4, paint(0x55646f, { foot: 'metal', cell: 2.2 })); for (const x of [23.2, 25.6]) for (const z of [-35.8, -31]) B(x - 0.3, 0, z - 0.3, x + 0.3, 0.3, z + 0.3, deco(P.black));
    { const F = wallAt(24.4, 0, -30.4), n = (col) => ({ decor: true, thin: true, mat: 'neon', col, cell: 3 }), ringe = (y, r, col) => { for (let i = 0; i < 10; i++) { const a = i / 10 * TAU, b = (i + 1) / 10 * TAU, p = (w, q) => [Math.cos(w) * q, y + Math.sin(w) * q]; flat(F, [p(a, r - 0.17), p(b, r - 0.17), p(b, r), p(a, r)], n(col), 0.03); } for (let i = 0; i < 5; i++) { const a = i / 5 * TAU, p = (w, q) => [Math.cos(w) * q, y + Math.sin(w) * q]; flat(F, [p(a, 0.15), p(a + 0.5, r - 0.3), p(a + 1, r - 0.3)], ink(0x55636e), 0.03); } }; ringe(2.4, 1.2, 0x3fd0ff); ringe(5.3, 1.2, 0xff5fa8); rect(F, -1.3, 7.05, 1.3, 7.2, n(0x59d66b), 0.03); text('RECHNET. MANCHMAL.', 26.13, 5.2, -33.4, 90, 4.8, 0.55, '#a9c4d2'); text('HEIZUNG', 22.68, 3.1, -33.4, -90, 4.4, 0.8, '#a9c4d2'); }
    glow(24.4, 2.6, -28.8, 0x4fc8ff, 6, 12); glow(24.7, 5.4, -28.8, 0xff6fb0, 5, 11); glow(30, 10, -31, 0xffd9a0, 6, 14);
    const cable = (pts, col, n = 9) => { const q = spline(pts, n); for (let i = 0; i < n; i++) rod(q[i], q[i + 1], 0.2, 0.2, 5, deco(col, { cell: 6, thin: true })); };
    cable([[25.6, 1.4, -34], [27.5, 0.2, -33], [29, 0.2, -30], [31.8, 0.2, -31.4], [30.5, 0.24, -34], [28, 0.2, -34.6], [27, 4, -36.4], [27.6, 14, -36.6]], P.black, 14); cable([[25.6, 2.2, -32], [27, 0.22, -30.6], [30, 0.2, -32.6], [33, 0.2, -33.6], [33.6, 6, -36.5], [32, 14, -36.6]], P.orange, 10); cable([[26, 0.2, -35.4], [30, 0.22, -36], [32, 0.2, -32], [28.8, 0.2, -28.6], [31, 0.2, -26], [33.8, 0.2, -27.4]], P.steel, 10);
    stick(33, 0, -29.4, -48, 3.8, 2.1, 'KABELSALAT\nOHNE\nDRESSING', 0.4, { up: 1.3, col: 0xf6e08a, both: false });
    O(30.6, 0, -26.6, 1.5, 1.95, 3.7, 10, { mat: 'grate', col: 0x5b6b78, foot: 'metal', cell: 2.2 }); for (const [dx, dz, y, r, c] of [[0.4, 0.3, 3.9, 0.85, P.paper], [-0.7, 0.1, 3.8, 0.75, 0xf3e6b6], [0.1, -0.8, 3.85, 0.7, P.paper]]) egg(at(30.6 + dx, y, -26.6 + dz, rnd(90)), 0, 0, 0, r, r * 0.9, r, deco(c), 6); for (const [x, z, r] of [[33.2, -24.6, 0.55], [28, -25.2, 0.5], [32.6, -22.8, 0.45]]) ball(x, 0, z, r, P.paper);
  }

  /* =================================================================== Regal */
  {
    const w = wood(0xcfc8b6, { cell: 2.2 }), SH = DECK - 0.6;
    B(39.5, 0, -37, 46, SH, -24.5, { ...SHAFT, cell: 2.2 }); pointed(B(39.5, 0, -24.5, 46, SH, 0, { ...RUN, cell: 2.3 }), 0, -1);
    B(39.3, SH, -37, 46, DECK, 5.6, w); B(39.3, SH, 5.6, 42.6, DECK, 13.4, w); B(39.4, BALC - 0.6, 0, 46, BALC, 13.4, w); B(43.4, BALC, 12.8, 46, DECK, 13.4, w); B(45.4, 0, 0, 46, BALC - 0.6, 12.8, w); B(39.5, 0, 12.8, 46, BALC - 0.6, 13.4, w);
    // Lexikon: Buchrücken mit Goldbändern, die Pfeile zeigen nach Norden
    const L = wallAt(39.5, 0, 0, -90), gold = ink(0xf0cf74, { cell: 6 }); // a = z
    for (let i = 0; i <= 8; i++) if (i) rect(L, -24.5 + i * 3.0625 - 0.05, 0.02, -24.5 + i * 3.0625 + 0.05, SH, ink(0x16606c, { cell: 9 }), 0.02);
    for (const y of [0.9, 1.15, 12, 12.25]) rect(L, -24.5, y, 0, y + 0.13, gold, 0.03); for (let i = 0; i < 8; i++) scrawl(['A-B', 'C-E', 'F-G', 'H-K', 'L-N', 'O-R', 'S-U', 'V-Z'][7 - i], wallAt(39.5, 11.1, -24.5 + (i + 0.5) * 3.0625, -90), 0.72, { col: 0xfff4d8, w: 1.15, neat: true });
    for (let i = 0; i <= 5; i++) rect(L, -37 + i * 2.5 - 0.05, 0.02, -37 + i * 2.5 + 0.05, SH, ink(0x127a64, { cell: 9 }), 0.02); for (const y of [2, 11.8]) rect(L, -37, y, -24.5, y + 0.2, gold, 0.03);
    // Winkel im Schacht: hier geht es hoch
    for (const [F, u] of [[wallAt(35.5, 0, -28.7, 90), [2.3, 5.3, 8.3, 11.3]], [wallAt(39.5, 0, -28.25, -90), [3.8, 6.8, 9.8]], [wallAt(35.5, 0, -18.3, 90), [6, 9, 12, 15]]]) for (const y of u) for (const s of [-1, 1]) stroke(F, [s * 1.05, y], [s * 0.12, y + 0.85], 0.36, ink(0xc9f5e2, { cell: 9 }), 0.03);
    text('TREPPE? NÖ.', 35.52, 1.35, -28.7, 90, 5.2, 0.8, '#e6fff4'); text('NOTAUSGANG FÜR SOCKEN', 34.58, 4.2, -34.9, -90, 3.6, 0.4, '#e6fff4');
    // Käsekästchen unter dem Tisch
    { const F = wallAt(34.6, 5.2, -28.7, -90), o = ink(0xc9f5e2, { cell: 9 }); for (const s of [-0.95, 0.95]) { stroke(F, [s, -2.6], [s + 0.12, 2.6], 0.16, o, 0.03); stroke(F, [-2.6, s], [2.6, s - 0.1], 0.16, o, 0.036); } for (const [a, b] of [[-1.85, 1.8], [0, 0], [1.85, 1.75], [0.05, -1.85]]) for (const s of [-1, 1]) stroke(F, [a - 0.55, b - 0.55 * s], [a + 0.55, b + 0.55 * s], 0.17, ink(P.yellow, { cell: 9 }), 0.03 + s * 0.004); for (const [a, b] of [[0, 1.85], [-1.85, -1.8], [1.85, -0.05], [-1.9, 0]]) for (let i = 0; i < 6; i++) { const q = (j) => [a + Math.cos(j / 6 * TAU) * 0.6, b + Math.sin(j / 6 * TAU) * 0.6]; stroke(F, q(i), q(i + 1), 0.15, ink(P.paper, { cell: 9 }), 0.03 + (i % 2) * 0.005); } text('REMIS SEIT 3 JAHREN', 34.58, 8.35, -28.7, -90, 5.4, 0.6, '#e6fff4'); }
    // Bücher als Stufen vom Balkon aufs Regal
    B(43.4, BALC, 9.9, 45.98, BALC + 2.4, 12.8, paint(P.coral, { foot: 'sand', cell: 2 })); B(43.4, BALC, 7, 45.98, BALC + 4.6, 9.9, paint(P.yellow, { foot: 'sand', cell: 2 })); text('WITZE', 43.38, BALC + 1.2, 11.35, -90, 2.4, 0.7, '#fdf6e4'); text('WIE MAN HOCHKOMMT', 43.38, BALC + 2.3, 8.45, -90, 2.6, 0.45, '#2c343b');
    B(45.7, BALC, 0.02, 46, SH, 7, deco(0xb9cfd4)); { const F = wallAt(45.7, 10.2, 3.4, -90); note(F, 3.8, 2.4, 'TIPP:\nRENN AN\nDER WAND', 0.5, { col: 0xf6e08a }); }
    // Oben: Aquarium, Lavalampe, Sparschwein, Pokal, Bücherreihe
    B(43, DECK, -21, 45.8, DECK + 0.5, -11.6, paint(P.dark, { cell: 2.6 })); B(43.1, DECK + 0.5, -20.9, 45.7, DECK + 4.6, -11.7, { mat: 'neon', col: 0x2f9fc4, foot: 'metal', cell: 2 }); B(43, DECK + 4.6, -21, 45.8, DECK + 5, -11.6, paint(P.dark, { cell: 2.6 }));
    { const F = wallAt(43.1, DECK + 0.5, -16.3, -90), n = (col) => ({ decor: true, thin: true, mat: 'neon', col, cell: 4 }); rect(F, -4.6, 0, 4.6, 0.55, n(0xe0bd7c), 0.03); for (const [a, b, s, col] of [[-2.6, 2.6, 1, 0xff7b2e], [1.2, 1.5, -1, 0xffc52e], [2.8, 3, 1, 0xff5a7a], [-0.6, 3.1, -1, 0xff7b2e]]) { flat(F, [[a - 0.6, b], [a, b - 0.32], [a + 0.5, b], [a, b + 0.32]], n(col), 0.05); flat(F, [[a - s * 0.45, b], [a - s * 0.95, b + 0.35], [a - s * 0.95, b - 0.35]], n(col), 0.06); rect(F, a + s * 0.22 - 0.05, b + 0.05, a + s * 0.22 + 0.05, b + 0.15, ink(P.black), 0.07); } for (const [a, h] of [[-3.9, 2.4], [-3.4, 1.6], [3.7, 2], [0.4, 1.2]]) flat(F, [[a - 0.12, 0.5], [a + 0.12, 0.5], [a + 0.3, h * 0.6], [a, h], [a - 0.2, h * 0.6]], n(0x3fa84c), 0.04); for (const [a, b] of [[-1.6, 1.4], [-1.45, 2.1], [-1.7, 3], [2, 3.4]]) flat(F, disc(0.12, 6, a, b), n(0xd8f4ff), 0.05); }
    glow(41.6, DECK + 2.6, -16.3, 0x5fc8f0, 7, 14); stick(42.6, DECK, -10.9, -70, 3.2, 1.4, 'BADEN NUR\nFÜR FISCHE', 0.37, { up: 0.7, both: false });
    O(44.85, DECK, -29, 1.1, 0.7, 1.3, 9, paint(P.steel, { foot: 'metal', cell: 3 })); O(44.85, DECK + 1.3, -29, 0.7, 1, 2, 9, { mat: 'neon', col: 0x8a2be0, foot: 'metal', cell: 2.4 }); O(44.85, DECK + 3.3, -29, 1, 0.55, 2, 9, { mat: 'neon', col: 0x8a2be0, foot: 'metal', cell: 2.4 }); O(44.85, DECK + 5.3, -29, 0.6, 0.3, 0.7, 9, deco(P.steel)); clip(44.2, DECK + 5.3, -29.65, 45.5, RAIL - 0.2, -28.35); /* oben drauf kann niemand stehen */ for (const [y, r, a] of [[1.9, 0.5, 0.2], [2.8, 0.36, 2], [3.7, 0.45, 4], [4.6, 0.28, 1]]) egg(at(44.85 + Math.cos(a) * 0.55 - 0.3, DECK + y, -29 + Math.sin(a) * 0.55), 0, 0, 0, r * 1.2, r * 1.2, r * 1.2, { decor: true, mat: 'neon', col: 0xff7ad0, cell: 3 }, 6); glow(42.6, DECK + 3.2, -29, 0xb45cff, 5, 12);
    { const T = at(43.9, DECK, 3.2, -70), p = paint(P.pink, { foot: 'stone', cell: 2.4 }), d = deco(P.pink); egg(T, 0, 2, 0, 1.6, 1.5, 2, p, 9); rod(T(0, 2.1, 1.6), T(0, 2.1, 2.35), 0.62, 0.55, 8, d); for (const s of [-1, 1]) { flat(plane(T(s * 0.2, 2.1, 2.36), sub(T(1, 0, 0), T(0, 0, 0)), [0, 1, 0]), disc(0.12, 6), ink(P.plum), 0.02); hull([T(s * 0.5, 3.1, 1.2), T(s * 1.2, 2.9, 1), T(s * 0.95, 4, 1.1), T(s * 0.8, 3.1, 0.8)], d); for (const v of [-1.1, 1.1]) rod(T(s * 0.85, 0.9, v), T(s * 0.9, 0, v), 0.34, 0.3, 6, d); flat(plane(T(s * 0.62, 2.7, 1.72), unit(sub(T(1, 0, -s * 0.5), T(0, 0, 0))), [0, 1, 0]), disc(0.14, 6), ink(P.black), 0.03); } box(T, -0.08, 3.44, -0.6, 0.08, 3.52, 0.6, deco(P.black)); stick(41.9, DECK, 4.9, -62, 2.6, 0.95, 'FÜR EIS', 0.46, { up: 0.6 }); }
    { let z = -2.4; for (const [t, h, col] of [[0.8, 4.2, P.blue], [0.65, 3.8, P.yellow], [0.9, 4.4, P.green], [0.6, 3.6, P.red]]) { B(43.6, DECK, z, 45.9, DECK + h, z + t, paint(col, { foot: 'sand', cell: 2.6 })); z += t + 0.01; } }
    B(44.34, DECK, -7.45, 45.95, DECK + 0.5, -5.75, paint(P.dark, { cell: 3 })); O(45.15, DECK + 0.5, -6.6, 0.2, 0.28, 0.9, 7, deco(P.yellow)); O(45.15, DECK + 1.4, -6.6, 0.5, 1, 1.3, 9, paint(P.yellow, { foot: 'metal', cell: 3 })); text('1. PLATZ IM AUFSCHIEBEN', 44.32, DECK + 0.25, -6.6, -90, 1.6, 0.3, '#f3cf62');
    // Schatzkarte an der Wand
    { const F = wallAt(46, 19.8, -4.5, -90).turn(0, 0, 1.5); rect(F, -7, -3.6, 7, 3.6, ink(0xe6cf9b, { cell: 3 }), 0.04); flat(F, [[-6, -2.4], [-2.6, -2.9], [0.6, -2.2], [1.4, 0.2], [-0.8, 2.3], [-3.8, 2.6], [-6.2, 0.6]], ink(0x9db56a), 0.06); flat(F, [[2.7, 0.6], [5.6, 0.2], [6.2, 2], [4.4, 3], [2.9, 2.2]], ink(0x9db56a), 0.06); for (let i = 0; i < 8; i++) { const a = -4.6 + i * 1.18, b = -1 + Math.sin(i * 0.9) * 1.2 + i * 0.22; stroke(F, [a, b], [a + 0.62, b + Math.cos(i * 0.9) * 0.5], 0.16, ink(P.red), 0.08); } stroke(F, [4.3, 1.1], [5.3, 2.1], 0.28, ink(P.red), 0.08); stroke(F, [4.3, 2.1], [5.3, 1.1], 0.28, ink(P.red), 0.085); scrawl('SCHATZ: KEKSDOSE', F.turn(0.6, -3, 0), 0.6, { d: 0.08, col: P.plum }); }
    // Puppenstube im untersten Fach
    rect(wallAt(45.4, 0, 6.7, -90), -6.1, 0.02, 6.1, 6.38, ink(0xe9b7b0, { cell: 2.4 }), 0.02); for (let i = 0; i < 9; i++) rect(wallAt(45.4, 0, 6.7, -90), -5.8 + i * 1.4, 0.02, -5.5 + i * 1.4, 6.38, ink(0xd98d86, { cell: 5 }), 0.03);
    rect(floorAt(42.6, 0, 6.8), -2.4, -4.4, 2.4, 4.4, ink(0x6c8f86, { cell: 2.4 }), 0.02); rect(floorAt(42.6, 0, 6.8), -2.1, -4.1, 2.1, 4.1, ink(0xd9c9a0, { cell: 2.4 }), 0.035);
    { const so = (o) => paint(P.teal, { foot: 'sand', cell: 2.2, ...o }); B(43, 0.35, 4.2, 45.2, 1.35, 9.2, so()); B(44.4, 1.35, 4.2, 45.2, 3, 9.2, so()); for (const z of [4.2, 8.5]) B(43, 1.35, z, 44.4, 2, z + 0.7, so()); for (const [z, c] of [[5.3, P.yellow], [7.7, P.coral]]) R(44.1, 1.35, z, 0.5, 1.1, 1.3, 14, deco(c)); }
    O(41.6, 0, 11, 0.7, 0.5, 0.2, 8, deco(P.oak)); O(41.6, 0.2, 11, 0.12, 0.12, 3.1, 6, paint(P.oak, { cell: 4 })); O(41.6, 3.2, 11, 1, 0.55, 1.1, 8, { decor: true, mat: 'neon', col: 0xffcf7a, cell: 3 }); glow(41.6, 3, 10.8, 0xffc47a, 7, 13); glow(42.4, 4.6, 3.4, 0xffc47a, 5, 11);
    { const F = wallAt(45.4, 4.6, 6.7, -90); rect(F, -1.3, -0.9, 1.3, 0.9, ink(P.oak), 0.05); rect(F, -1.1, -0.7, 1.1, 0.7, ink(P.sky), 0.065); flat(F, disc(0.42, 8), ink(P.yellow), 0.08); note(wallAt(42.6, 4.9, 0), 4.2, 1.6, 'BITTE SCHUHE\nAUSZIEHEN', 0.42); }
  }

  /* =============================================================== Bilderbuch */
  {
    const c = Math.cos(52 * RAD), s = Math.sin(52 * RAD), H = 16; // H = Länge der Schräge
    const Z = (h, d = 0) => [h * s + d * c, 26.6 + h * c - d * s], q = (x, h, d) => { const [y, z] = Z(h, d); return [x, y, z]; };
    hull([q(-16, 0, 0), q(16, 0, 0), q(16, H, 0), q(-16, H, 0), q(-16, 0, -0.5), q(16, 0, -0.5), q(16, H, -0.5), q(-16, H, -0.5)], paint(MOVE.surf, { foot: 'metal', cell: 2.3 }));
    for (const [x0, x1] of [[-16.4, -0.1], [0.1, 16.4]]) hull([q(x0, 0, -0.5), q(x1, 0, -0.5), q(x1, H + 0.35, -0.5), q(x0, H + 0.35, -0.5), q(x0, 0, -0.8), q(x1, 0, -0.8), q(x1, H + 0.35, -0.8), q(x0, H + 0.35, -0.8)], paint(P.plum, { foot: 'sand', cell: 3 }));
    // Nachthimmel als Bild. Von vorn gelesen liegt Westen rechts
    const F = plane([0, 0, 26.6], [-1, 0, 0], [0, s, c]), o = (col, x) => ink(col, { cell: 3.4, ...x }), n = (col) => ({ decor: true, thin: true, mat: 'neon', col, cell: 4 });
    for (const m of [-1, 1]) { rect(F, m * 8 - 7.9, 0.15, m * 8 + 7.9, 0.75, o(P.paper), 0.03); rect(F, m * 8 - 7.9, H - 0.6, m * 8 + 7.9, H, o(P.paper), 0.03); rect(F, m * 15.9 - 0.3 * (1 + m), 0.75, m * 15.9 + 0.3 * (1 - m), H - 0.6, o(P.paper), 0.03); } rect(F, -0.12, 0.15, 0.12, H, o(0x3a1f86), 0.05); for (const m of [-1, 1]) rect(F, m * 0.45 - 0.2, 0.75, m * 0.45 + 0.2, H - 0.6, o(0x6f46cf), 0.035);
    // Hügel, Haus, Mond, Sterne
    for (const [a0, a1, h, col, e] of [[-15.2, -7, 2.7, 0x4a2aa0, 0.045], [-10, -1, 3.5, 0x55309f, 0.055], [0.7, 8, 2.8, 0x55309f, 0.045], [6, 15.2, 3.7, 0x4a2aa0, 0.055]]) { const p = [[a0, 0.75], [a1, 0.75]]; for (let i = 1; i < 6; i++) p.push([a1 + (a0 - a1) * i / 6, 0.75 + h * Math.sin(i / 6 * Math.PI)]); flat(F, p, o(col), e); }
    { const m = disc(2.1, 12, 10.6, 11.2); flat(F, m, n(0xf7e08a), 0.05); for (const [a, b, r] of [[10, 11.9, 0.35], [11.3, 10.6, 0.5], [10.2, 10.2, 0.28]]) flat(F, disc(r, 7, a, b), o(0xdcb84e), 0.075); lines(F, [[9.6, 11.6], [9.9, 11.35], [10.2, 11.6]], 0.13, o(0x6a4a20), 0.08); lines(F, [[11.3, 11.6], [11.6, 11.35], [11.9, 11.6]], 0.13, o(0x6a4a20), 0.08); }
    for (const [a, b, r] of [[5.2, 12.9, 0.6], [6.7, 9.6, 0.42], [3.2, 10.6, 0.5], [13.8, 8.4, 0.5], [2.4, 13.6, 0.4], [13.6, 13.4, 0.55], [8.2, 6.6, 0.36], [-2.6, 13.9, 0.5], [-13.9, 13.2, 0.6], [-8.4, 14.3, 0.36]]) star(F, a, b, r, n(0xfff0b8), 0.05, a * 40);
    { const g = F.turn(4.7, 3.3, 0); rect(g, -1.1, 0, 1.1, 1.7, o(P.coral), 0.07); flat(g, [[-1.5, 1.7], [1.5, 1.7], [0, 3]], o(P.plum), 0.075); rect(g, -0.7, 0.6, -0.1, 1.2, n(0xffd24a), 0.09); rect(g, 0.25, 0, 0.8, 1.15, o(0x5a2a1c), 0.09); }
    scrawl('ES WAR EINMAL\nEIN TEDDY.\nDER WOLLTE\nNICHT INS BETT', F.turn(-7.9, 8.8, 0), 1.18, { col: P.paper, d: 0.05, w: 0.72 });
    // Buchrückseite: Titel, Strichcode, Sterne
    { const o = q(0, 0, -0.8), G = plane([0, o[1], o[2]], [1, 0, 0], [0, s, c]); scrawl('GUTE NACHT\nFRÜHESTENS\nUM ELF', G.turn(-8.2, 9.6, 0), 1.1, { col: 0xe8c9d8, d: 0.03 }); rect(G, 5.6, 5.6, 10.6, 8.8, ink(P.paper), 0.03); for (let i = 0; i < 14; i++) rect(G, 6 + i * 0.31, 6.5, 6 + i * 0.31 + [0.1, 0.18, 0.07, 0.14][i % 4], 8.5, ink(P.dark), 0.045); for (const [a, b, r] of [[2.6, 11.6, 0.8], [13.4, 12.2, 0.7], [-13.8, 13.8, 0.6], [8, 13, 0.5], [-2.2, 6.6, 0.55], [13.6, 7, 0.45]]) star(G, a, b, r, ink(0xd9a53a), 0.03, a * 30); }
    // Gang hinter dem Buch: Kritzeleien und Lichterkette
    const W = wallAt(0, 0, 36.98, 180), man = (x, y, h, col) => { const g = W.turn(x, y, 0), i = ink(col); for (let j = 0; j < 7; j++) { const a = j / 7 * TAU, b = (j + 1) / 7 * TAU; stroke(g, [Math.cos(a) * h * 0.14, h * 0.84 + Math.sin(a) * h * 0.14], [Math.cos(b) * h * 0.14, h * 0.84 + Math.sin(b) * h * 0.14], 0.14, i, 0.03); } for (const [p, r] of [[[0, 0.7], [0, 0.34]], [[0, 0.34], [-0.17, 0]], [[0, 0.34], [0.18, 0.02]], [[-0.25, 0.5], [0, 0.6]], [[0, 0.6], [0.26, 0.68]]]) stroke(g, p.map((v) => v * h), r.map((v) => v * h), 0.15, i, 0.035); };
    man(9.5, 1.7, 3.6, P.red); man(6.6, 1.7, 2.7, P.blue); man(4.4, 1.7, 1.9, P.green); scrawl('GEHEIMGANG', W.turn(-3.2, 3.6, 2), 1.1, { col: P.plum }); scrawl('MALEN VERBOTEN?\nNIE GEHÖRT', W.turn(-10.8, 4.4, -3), 0.62, { col: P.blue });
    for (let i = 0; i < 12; i++) { const x = -15 + i * 2.7, y = 6.6 - Math.sin((i % 4) / 4 * Math.PI) * 0.8; if (i < 11) { const y2 = 6.6 - Math.sin(((i + 1) % 4) / 4 * Math.PI) * 0.8; rod([x, y, 36.75], [x + 2.7, y2, 36.75], 0.05, 0.05, 4, deco(P.dark, { thin: true, cell: 6 })); } bulb(x, y - 0.34, 36.7, 0.26, i); if (i % 3 === 1) glow(x, y - 0.8, 35.4, [0xffe08a, 0xff9a6a, 0x9ae6ff, 0xb0f0a0][i % 4], 4.6, 10); }
  }

  /* ============================================================= Karton-Fort */
  {
    const c = { mat: 'sand', col: 0xc08f5c, foot: 'sand', cell: 2 }, brown = { ...c, col: 0xa97748 }, t = 0.35, F0 = FORT - t;
    wall('z', 22, t, 21, 36.8, 0, F0, [[22.4, 24.6, 1.7, 3.7], [25.75, 33.75, 0, 5]], c); wall('x', 21, t, 22 + t, 35, 0, F0, [[24.75, 29.25, 0, 3.8], [30.6, 33, 1.7, 3.7]], c);
    wall('z', 35, t, 17.5, 36.8, 0, F0, [[22.75, 28.25, 0, 3.8], [31.5, 34, 1.7, 3.7]], c); wall('x', 17.5, t, 35 + t, 45.8, 0, F0, [[37.25, 42.25, 0, 3.8]], c); B(45.45, 0, 17.5 + t, 45.8, F0, 36.8, c); B(22 + t, 0, 36.45, 35, F0, 36.8, c); B(35 + t, 0, 36.45, 45.45, F0, 36.8, c);
    const roof = { ...c, col: 0xb98650 }; B(22, F0, 21, 35, FORT, 36.8, roof); // Dach B mit Loch fürs Sprungbrett
    B(35, F0, 17.5, 45.8, FORT, 29.4, roof); B(35, F0, 29.4, 40, FORT, 33.6, roof); B(44.6, F0, 29.4, 45.8, FORT, 33.6, roof); B(35, F0, 33.6, 45.8, FORT, 36.8, roof); k.pad(42.8, 0, 31.8, 9.2, [38.6, FORT, 28.6], 0.9); // Loch nach Nordwesten größer als die Platte: egal von wo man drauftritt, der Kopf stößt nicht an
    face(ramp(12.5, 21.4, 22, 25.4, 0, FORT, 'e', { thick: 0.3, mat: 'sand', col: 0xb98650, foot: 'sand', cell: 2 }), 'sand'); hull([[16.8, 0, 21.6], [16.8, 0, 25.2], [16.8, 2.55, 21.6], [16.8, 2.55, 25.2], [13.2, 0, 21.6], [13.2, 0, 25.2], [13.2, 0.1, 21.6], [13.2, 0.1, 25.2]], { ...c, col: 0x94693c });
    // Klebeband, Aufdruck, Klappen
    const tape = (o) => ink(P.tape, { cell: 5, ...o }); rect(floorAt(40.4, FORT, 27.15), -5.4, -0.45, 5.4, 0.45, tape(), 0.02);
    for (const [x, z, y, yw, w] of [[22, 24.3, 6, -90, 5.6], [28.5, 21, 6.1, 180, 12.4], [40.4, 17.5, 6.1, 180, 10.2]]) rect(wallAt(x, y, z, yw), -w / 2, -0.3, w / 2, 0.3, tape(), 0.02);
    text('ZERBRECHLICH', 31.7, 5.1, 20.97, 180, 5.6, 0.9, '#7a2a18'); text('OBEN', 23.25, 3.2, 20.97, 180, 2, 0.75, '#7a2a18'); for (const u of [22.65, 23.85]) { const G = wallAt(u, 2.2, 21, 180); rect(G, -0.13, -0.75, 0.13, 0.1, ink(0x7a2a18), 0.02); flat(G, [[-0.42, 0.1], [0.42, 0.1], [0, 0.65]], ink(0x7a2a18), 0.02); }
    text('WASCHMASCHINE', 21.97, 5.86, 30.2, -90, 6, 0.8, '#7a2a18');
    // Hochgeklappte Laschen als Brüstung, die große Klappe hängt nach vorn
    for (const [x0, x1, z] of [[22.2, 28.1, 21], [28.4, 34.8, 21], [42.6, 45.6, 17.5]]) { hull([[x0, 6.3, z], [x1, 6.3, z], [x1 - 0.3, 8.7, z - 0.55], [x0 + 0.3, 8.7, z - 0.55], [x0, 6.3, z + 0.16], [x1, 6.3, z + 0.16], [x1 - 0.3, 8.7, z - 0.39], [x0 + 0.3, 8.7, z - 0.39]], { ...c, col: 0xb07d4a }); const F = plane([(x0 + x1) / 2, 7.5, z - 0.275], [-1, 0, 0], [0, 2.4, -0.55]), w = (x1 - x0) / 2; if (w > 2) { star(F, 0.75 - w, 0.05, 0.5, ink(P.paper), 0.03, 8); star(F, w - 0.75, -0.05, 0.45, ink(P.yellow), 0.03, -12); scrawl(x0 < 25 ? 'AHOI' : '♥', F, x0 < 25 ? 1 : 1.3, { col: x0 < 25 ? P.navy : P.red }); } }
    hull([[35.4, 6.36, 17.5], [42.3, 6.36, 17.5], [41.6, 5, 15.3], [36.2, 5, 15.3]].flatMap(([x, y, z]) => [[x, y, z], [x, y + 0.13, z]]), { decor: true, mat: 'sand', col: 0xa97b4c, cell: 3 });
    // Eingang, Botschaften, Handabdrücke
    note(wallAt(22, 2.4, 35.48, -90), 2.5, 2.6, 'ELTERN\nMÜSSEN\nDRAUSSEN\nBLEIBEN', 0.34, { ink: P.red }); scrawl('HAUPT-\nQUARTIER', wallAt(44.22, 3, 17.5, 180), 0.45, { col: P.navy }); scrawl('PASSWORT:\nPUPS', wallAt(35.93, 2.7, 17.5, 180), 0.23, { col: P.red });
    const hand = (F, col, m = 1) => { const o = ink(col); flat(F, [[-0.32, -0.36], [0.32, -0.36], [0.4, 0.2], [-0.4, 0.2]], o, 0.02); for (const [a, b, l] of [[-0.3, 100, 0.52], [-0.1, 93, 0.62], [0.1, 87, 0.6], [0.3, 78, 0.5]]) stroke(F, [a, 0.2], [a + Math.cos(b * RAD) * l, 0.2 + Math.sin(b * RAD) * l], 0.16, o, 0.026); stroke(F, [0.3 * m, -0.2], [0.72 * m, 0.12], 0.18, o, 0.03); };
    [[30.15, 2.3, 21, 180, P.red, 1, 12], [33.9, 2.9, 21, 180, P.blue, -1, -20], [34.3, 1.6, 21, 180, P.yellow, 1, 8], [22, 5.5, 25.4, -90, P.teal, 1, -10], [22, 4.7, 34.9, -90, P.pink, -1, 14], [22, 4.9, 36.1, -90, P.yellow, 1, -8], [42.9, 5, 17.5, 180, P.lime, 1, 10], [36.2, 4.6, 17.5, 180, P.coral, -1, -14]].forEach(([x, y, z, yw, col, m, r]) => hand(wallAt(x, y, z, yw).turn(0, 0, r), col, m));
    for (const [x0, z0, x1, z1] of [[24.35, 20.85, 24.73, 21.5], [29.27, 20.85, 29.65, 21.5]]) B(x0, 0, z0, x1, 3.82, z1, deco(P.teal)); B(24.35, 3.82, 20.85, 29.65, 4.2, 21.5, deco(P.teal)); for (const [z0, z1] of [[25.42, 25.73], [33.77, 34.15]]) B(21.85, 0, z0, 22.5, 5.02, z1, deco(P.red)); B(21.85, 5.02, 25.42, 22.5, 5.4, 34.15, deco(P.red)); for (const x of [36.85, 42.27]) B(x, 0, 17.35, x + 0.38, 3.82, 18, deco(P.yellow)); B(36.85, 3.82, 17.35, 42.65, 4.2, 18, deco(P.yellow));
    // Drinnen: Garnrollen-Tisch mit Geheimplan, Kissen, Kisten, Lampen, Bilder
    k.lamp(28.5, 4.8, 27.4, { power: 15, reach: 21, col: 0xffe2b4, cable: 1.05 }); k.lamp(40.4, 4.8, 24.8, { power: 15, reach: 21, col: 0xffe2b4, cable: 1.05 }); glow(25, 3.6, 34.4, 0xffd8a0, 6, 12); glow(42.6, 4, 33.4, 0xff9a7a, 5, 10);
    O(28.6, 0, 30.6, 1.7, 1.7, 0.3, 10, paint(P.birch, { cell: 2.6 })); O(28.6, 0.3, 30.6, 1.15, 1.15, 0.9, 10, paint(P.coral, { cell: 2.6 })); O(28.6, 1.2, 30.6, 1.7, 1.7, 0.3, 10, paint(P.birch, { cell: 2.6 })); { const G = floorAt(28.6, 1.5, 30.6, -14); rect(G, -1.15, -0.8, 1.15, 0.8, ink(P.paper), 0.02); lines(G, [[-0.9, -0.5], [-0.3, 0.3], [0.2, -0.2], [0.8, 0.5]], 0.09, ink(P.blue), 0.03); stroke(G, [0.65, 0.4], [0.95, 0.65], 0.09, ink(P.red), 0.045); stroke(G, [0.65, 0.65], [0.95, 0.4], 0.09, ink(P.red), 0.05); }
    rect(floorAt(28.6, 0, 30.4, 8), -4.2, -3, 4.2, 3, ink(P.plum, { mat: 'carpet', cell: 2.6 }), 0.03); rect(floorAt(40, 0, 25.4, -6), -3.4, -2.8, 3.4, 2.8, ink(P.teal, { mat: 'carpet', cell: 2.6 }), 0.03);
    B(31.8, 0, 33.2, 34.8, 2.3, 36.2, brown); R(33.2, 2.3, 34.7, 2, 1.5, 2, 17, { ...c, col: 0xc89a62 }); text('KEKSE', 33.3, 1.2, 33.17, 180, 2.2, 0.7, '#7a2a18'); for (const [x, z, col, a] of [[25.2, 33.4, P.teal, 10], [31.9, 28.8, P.yellow, 40], [25.4, 28.2, P.coral, -20]]) hull([0, 1].flatMap((h) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => { const w = a * RAD, e = h ? 0.75 : 1.05; return [x + (u * Math.cos(w) + v * Math.sin(w)) * e, 0.04 + h * 0.5, z + (v * Math.cos(w) - u * Math.sin(w)) * e]; })), deco(col));
    B(37, 0, 33.4, 40, 3, 36.4, brown); scrawl('SÜSSES', wallAt(38.5, 1.6, 33.4, 180), 0.48, { col: P.paper }); B(43.4, 0, 22, 45.4, 2.2, 26, paint(P.blue, { cell: 2.2 })); rect(wallAt(43.4, 1.1, 24, -90), -1.6, -0.6, 1.6, 0.6, ink(P.paper), 0.02); text('SCHATZ', 43.36, 1.1, 24, -90, 2.8, 0.8, '#1f3a66');
    { const F = wallAt(29.4, 3.6, 36.45, 180), g = (w, h, x, y, r) => { const N = F.turn(x, y, r); rect(N, -w / 2, -h / 2, w / 2, h / 2, ink(P.paper, { cell: 4 }), 0.03); rect(N.turn(0, h / 2, 5), -0.5, -0.14, 0.5, 0.16, ink(P.tape), 0.05); return N; }; let N = g(2.5, 3.2, 4.4, 0, 4); flat(N, [[-0.45, -0.8], [0.45, -0.8], [0.45, 0.4], [-0.45, 0.4]], ink(P.sky), 0.05); flat(N, [[-0.45, 0.4], [0.45, 0.4], [0, 1.25]], ink(P.red), 0.05); flat(N, disc(0.2, 7, 0, 0), ink(P.navy), 0.065); for (const s of [-1, 1]) flat(N, [[s * 0.45, -0.8], [s * 0.85, -1.1], [s * 0.45, -0.2]], ink(P.red), 0.05); lines(N, [[-0.25, -0.95], [0, -1.35], [0.25, -0.95]], 0.14, ink(P.yellow), 0.05); N = g(3.4, 2.4, 0.4, 0.3, -3); star(N, -0.7, 0.1, 0.62, ink(P.yellow), 0.05); scrawl('♥', N.turn(0.8, 0, 8), 1.1, { d: 0.05, col: P.red }); }
    { const N = wallAt(45.45, 3.5, 30.2, -90); rect(N, -3.6, -1.7, 3.6, 1.7, ink(P.paper, { cell: 4 }), 0.03); scrawl('GEHEIMPLAN', N.turn(0, 1.15, 1), 0.52, { d: 0.05, col: P.red }); const pt = [[-2.9, -0.9, P.blue], [-1, 0.1, P.green], [1, -0.8, P.coral], [2.7, 0.2, P.violet]]; for (let i = 0; i < 4; i++) { flat(N, disc(0.4, 8, pt[i][0], pt[i][1]), ink(pt[i][2]), 0.05); scrawl(String(i + 1), N.turn(pt[i][0], pt[i][1], 0), 0.5, { d: 0.065, col: P.paper, w: 1 }); if (i < 3) stroke(N, [pt[i][0] + 0.55, pt[i][1] + (pt[i + 1][1] - pt[i][1]) * 0.27], [pt[i + 1][0] - 0.55, pt[i + 1][1] - (pt[i + 1][1] - pt[i][1]) * 0.27], 0.12, ink(P.dark), 0.05); } }
    const L = (list) => list.forEach(([x, y, z], i) => { const nx = list[i + 1]; if (nx) rod([x, y, z], nx, 0.04, 0.04, 4, deco(P.dark, { thin: true, cell: 6 })); bulb(x, y - 0.32, z, 0.26, i); });
    L([[22.8, 5.9, 36], [25.2, 5.6, 36], [27.6, 5.9, 36], [30, 5.6, 36], [32.4, 5.9, 36], [34.6, 5.6, 36]]); L([[35.7, 5.9, 18.3], [37.8, 5.5, 18.3], [40, 5.9, 18.3], [42.4, 5.5, 18.3], [45, 5.9, 18.3]]);
    // Leuchtsterne an der Decke, Plakate, Dartscheibe
    { const C = plane([0, F0, 0], [1, 0, 0], [0, 0, 1]), n = { decor: true, thin: true, mat: 'neon', col: 0xd3f7a4, cell: 4 }; for (const [x, z, r] of [[24.4, 23.6, 0.6], [26.6, 25.2, 0.42], [31.2, 23.4, 0.7], [33.4, 26.2, 0.45], [24.8, 29.4, 0.5], [30.6, 30, 0.42], [33.2, 32.4, 0.62], [27.2, 33.2, 0.7], [37.6, 20.6, 0.6], [43.4, 20.2, 0.5], [38, 28.4, 0.7], [43.8, 28, 0.45]]) spark(C, x, z, r, n, 0.02, x * 37); }
    { const F = wallAt(22 + t, 3.1, 35.3, 90); rect(F, -1.08, -1.5, 1.08, 1.5, ink(P.paper), 0.02); text('TAGE OHNE', 22.4, 4.2, 35.3, 90, 1.8, 0.34, '#2f6db3'); text('AUFRÄUMEN', 22.4, 3.75, 35.3, 90, 1.8, 0.34, '#2f6db3'); for (let i = 0; i < 13; i++) { const g = Math.floor(i / 5), a = -0.86 + (g % 2) * 0.95, b = -0.1 - (g >> 1) * 0.9; if (i % 5 < 4) stroke(F, [a + (i % 5) * 0.18, b - 0.35], [a + 0.03 + (i % 5) * 0.18, b + 0.35], 0.08, ink(P.red), 0.035); else stroke(F, [a - 0.1, b - 0.25], [a + 0.66, b + 0.25], 0.08, ink(P.red), 0.045); } }
    { const F = wallAt(35, 3, 29.8, -90); rect(F.turn(0, 0, 2), -1.45, -1.9, 1.45, 1.9, ink(0xe9d6a6), 0.02); scrawl('GESUCHT', F.turn(0, 1.38, 2), 0.4, { d: 0.035, col: P.dark, w: 1 }); rect(F, -0.42, -0.8, 0.42, 0.95, ink(P.dark), 0.035); flat(F, disc(0.13, 6, 0, 0.7), ink(P.red), 0.05); for (let i = 0; i < 6; i++) rect(F, -0.27 + (i % 3) * 0.2, -0.1 - (i >> 1) * 0.02 - Math.floor(i / 3) * 0.3, -0.13 + (i % 3) * 0.2, 0.08 - (i >> 1) * 0.02 - Math.floor(i / 3) * 0.3, ink(P.steel), 0.05); text('FERNBEDIENUNG', 34.95, 1.92, 29.8, -90, 2.4, 0.3, '#2c343b'); text('LOHN: 2 KEKSE', 34.95, 1.5, 29.8, -90, 2.4, 0.3, '#c8392b'); }
    { const F = wallAt(33.95, 3.2, 21 + t); rect(F, -0.92, -1.3, 0.92, 1.3, ink(0xf6e08a), 0.02); text('CLUBREGELN', 33.95, 4.05, 21.4, 0, 1.6, 0.34, '#c8392b'); for (const [i, l] of ['KEINE ELTERN', 'KEINE ELTERN', 'KEKSE'].entries()) { text(i + 1 + '.', 33.24, 3.4 - i * 0.55, 21.4, 0, 0.4, 0.27, '#2c343b'); text(l, 34.1, 3.4 - i * 0.55, 21.4, 0, 1.4, 0.27, '#2c343b'); } }
    { const F = wallAt(35 + t, 3.1, 29.8, 90); for (const [i, [r, c]] of [[1.35, P.dark], [1.12, P.paper], [0.82, P.red], [0.5, P.paper], [0.2, P.red]].entries()) flat(F, disc(r, 12), ink(c), 0.02 + i * 0.015); for (const [a, b, c] of [[0.15, 0.1, P.blue], [-0.7, 0.55, P.yellow]]) { rod(F(a, b, 0.05), F(a + 0.1, b + 0.12, 0.75), 0.03, 0.05, 5, deco(P.steel)); rod(F(a + 0.1, b + 0.12, 0.7), F(a + 0.14, b + 0.17, 1.05), 0.06, 0.2, 5, deco(c)); } }
    { const F = wallAt(43.95, 3.4, 17.5 + t).turn(0, 0, -3); rect(F, -1.3, -1.05, 1.3, 1.05, ink(P.paper), 0.02); rect(F, -0.95, -0.3, 0.95, 0.6, { decor: true, thin: true, mat: 'rainbow', col: 0xffffff, cell: 3 }, 0.035); for (const s of [-1, 1]) flat(F, disc(0.42, 8, s * 0.85, -0.35), ink(0xdfe9ee), 0.05); }
    // Innen auf den Laschen
    { const I = (x0, x1, z) => plane([(x0 + x1) / 2, 7.5, z - 0.115], [1, 0, 0], [0, 2.4, -0.55]); scrawl('WIR SIND\nNICHT DA', I(22.2, 28.1, 21), 0.66, { col: P.navy }); const F = I(28.4, 34.8, 21); hand(F.turn(-1.7, 0, 14), P.teal, 1); hand(F.turn(0.1, -0.1, -8), P.red, -1); hand(F.turn(1.8, 0.05, 10), P.yellow, 1); }
    // Auf dem Dach: Picknickdecke, Pfeil zum Balkon, Ausguck, Piratenflagge, Deckung
    rect(floorAt(27.6, FORT, 28.6, 12), -3.9, -2.9, 3.9, 2.9, ink(0xc8392b, { mat: 'checker', cell: 2.6 }), 0.03); { const F = floorAt(38.4, FORT, 23.4, -14), o = tape({ col: P.paper }); rect(F, -0.45, -2.6, 0.45, 0.9, o, 0.04); flat(F, [[-1.3, 0.9], [1.3, 0.9], [0, 2.7]], o, 0.04); }
    B(39.6, FORT, 33.8, 45.6, FORT + 2.5, 36.7, brown); B(24.2, FORT, 34.2, 27.4, FORT + 1.6, 36.6, brown); B(34.86, FORT, 19.4, 36.66, FORT + 1.3, 21.4, brown); B(43.4, FORT, 20.2, 45.6, FORT + 2.2, 22.6, brown); text('DAS IST EIN SCHIFF', 44.5, FORT + 1.2, 20.17, 180, 2, 0.4, '#fdf0d8');
    rod([34, FORT, 35.4], [34, FORT + 10, 35.4], 0.24, 0.16, 6, paint(P.birch, { foot: 'wood', cell: 3 })); egg(at(34, FORT + 10.4, 35.4), 0, 0, 0, 0.75, 0.75, 0.75, paint(MOVE.hook, { cell: 3 }));
    { hull([[34.1, FORT + 5.2, 35.4], [34.1, FORT + 9.4, 35.4], [40, FORT + 9, 35], [40, FORT + 5.6, 35], [34.1, FORT + 5.2, 35.5], [34.1, FORT + 9.4, 35.5], [40, FORT + 9, 35.1], [40, FORT + 5.6, 35.1]], deco(P.black, { cell: 3 })); const K = plane([37, FORT + 7.35, 35.19], [-1, 0, 0.066], [0, 1, 0]); flat(K, disc(1, 9, 0, 0.35), ink(P.paper), 0.03); rect(K, -0.5, -1.05, 0.5, -0.4, ink(P.paper), 0.035); for (const s of [-1, 1]) { flat(K, disc(0.28, 6, s * 0.4, 0.4), ink(P.black), 0.05); stroke(K, [s * -1.5, -1.3], [s * 1.5, -0.55], 0.24, ink(P.paper), 0.025 + s * 0.004); } }
  }

  /* ==================================================================== Burg */
  const flag = (x, y, z, h, col, dir = 1) => { rod([x, y, z], [x, y + h, z], 0.12, 0.1, 5, deco(P.birch)); hull([[x + dir * 0.1, y + h - 0.1, z], [x + dir * 0.1, y + h - 1.5, z], [x + dir * 2.3, y + h - 0.8, z + 0.3], [x + dir * 0.1, y + h - 0.1, z + 0.08], [x + dir * 0.1, y + h - 1.5, z + 0.08], [x + dir * 2.3, y + h - 0.8, z + 0.36]], deco(col)); };
  const stud = (x, y, z, col, r = 0.42) => O(x, y, z, r, r, 0.24, 8, deco(col));
  {
    const bl = (x0, y0, z0, x1, y1, z1, col, o) => B(x0, y0, z0, x1, y1, z1, paint(col, { foot: 'wood', cell: 2, ...o })), line = (F, a, b0, b1) => rect(F, b0, a - 0.05, b1, a + 0.05, ink(0x137a65, { cell: 9 }), 0.02);
    // Ecktürme
    bl(-21.5, 0, -7, -17.5, 3.4, -3, P.red); bl(-21.42, 3.4, -6.92, -17.58, 6.5, -3.08, P.orange); for (const [x, z] of [[-21.4, -6.9], [-18.7, -6.9], [-21.4, -4.2]]) bl(x, 6.5, z, x + 1.1, 7.6, z + 1.1, P.red); flag(-19.2, 6.5, -4.6, 5, P.yellow);
    bl(-21.5, 0, 7, -17.5, 3.4, 11, P.blue); bl(-21.42, 3.4, 7.08, -17.58, 6.5, 10.92, P.sky); hull([[-21.7, 6.5, 6.8], [-17.3, 6.5, 6.8], [-17.3, 6.5, 11.2], [-21.7, 6.5, 11.2], [-19.5, 8.65, 9]], paint(P.red, { foot: 'wood', cell: 2 })); flag(-19.5, 8.4, 9, 4.4, P.teal);
    scrawl('R', wallAt(-17.5, 1.7, -5, 90), 2, { col: P.paper }); scrawl('B', wallAt(-19.5, 1.7, 7, 180), 2, { col: P.paper }); scrawl('W', wallAt(-19.5, 1.7, 11), 2, { col: P.paper });
    // Tortürme: Walljump-Schacht, oben Noppen
    for (const [z0, z1] of [[-4.8, -1.6], [2, 5.2]]) { B(-10.8, 0, z0, -6.5, 8.4, z1, { ...SHAFT, cell: 1.8 }); for (const x of [-9.8, -7.5]) for (const z of [z0 + 0.8, z1 - 0.8]) stud(x, 8.4, z, MOVE.shaft, 0.5); for (const y of [2.8, 5.6]) { for (const [F, w] of [[wallAt(-8.65, 0, z1), 2.15], [wallAt(-8.65, 0, z0, 180), 2.15], [wallAt(-6.5, 0, (z0 + z1) / 2, 90), 1.6], [wallAt(-10.8, 0, (z0 + z1) / 2, -90), 1.6]]) line(F, y, -w, w); } }
    // Mauern mit Wehrgang und Zinnen
    bl(-17.5, 0, -7, -10.8, 4.2, -5, P.yellow); bl(-10.8, 0, -7, -8.8, 4.2, -4.8, P.green); bl(-17.5, 0, 9, -8.5, 4.2, 11, P.yellow); bl(-10.5, 0, 5.2, -8.5, 4.2, 9, P.green); bl(-21.5, 0, -3, -19.5, 4.2, 0.4, P.coral); bl(-21.5, 0, 3.6, -19.5, 4.2, 7, P.coral); bl(-21.6, 4.2, -0.9, -19.4, 5.3, 4.9, P.lime);
    for (const [x, z, c] of [[-17.4, -7, P.coral], [-10.9, -7, P.coral], [-16.6, 10.4, P.coral], [-13.8, 10.4, P.coral], [-11, 10.4, P.coral]]) bl(x, 4.2, z, x + 1.3, 5.35, z + 0.6, c); for (const z of [-2.9, 5.6]) bl(-21.5, 4.2, z, -20.9, 5.35, z + 1.2, P.yellow);
    for (const [x, z] of [[-15.1, 9.6], [-12.4, 9.6]]) stud(x, 4.2, z, P.yellow, 0.36);
    // Siegertreppchen auf der Nordmauer, der Teddy schaut zu
    for (const [x, h, col, c] of [[-14, 1.1, P.sky, '1'], [-15.56, 0.42, P.lime, '2'], [-12.44, 0.32, P.coral, '3']]) { bl(x - 0.77, 4.2, -6.95, x + 0.77, 4.2 + h, -5.5, col); if (h > 1) scrawl(c, wallAt(x, 4.2 + h / 2, -5.5), 0.8, { col: P.dark, w: 1 }); }
    // Stufen im Hof und außen
    bl(-17.4, 0, -4.9, -15.3, 1.4, -2.8, P.blue); bl(-15.3, 0, -4.9, -13.2, 2.8, -2.8, P.red); scrawl('1', wallAt(-16.35, 0.7, -2.8), 1, { col: P.paper }); scrawl('2', wallAt(-14.25, 1.4, -2.8), 1.7, { col: P.paper }); bl(-8.4, 0, 9.2, -6.2, 2.1, 11.2, P.plum); scrawl('HOCH', wallAt(-6.2, 1.05, 10.2, 90), 0.5, { col: P.paper });
    // Schießscharten, Wappen, Fugen
    const slit = (F) => { rect(F, -0.17, -0.8, 0.17, 0.8, ink(0x0f3d35), 0.02); rect(F, -0.5, -0.14, 0.5, 0.14, ink(0x0f3d35), 0.026); };
    for (const [z, y, x, yw] of [[-3.2, 6.9, -6.5, 90], [3.6, 6.9, -6.5, 90], [3.6, 4.2, -10.8, -90], [-3.2, 4.2, -10.8, -90]]) slit(wallAt(x, y, z, yw));
    for (const [z, col, c2] of [[-3.2, P.red, P.yellow], [3.6, P.blue, P.paper]]) { const F = wallAt(-6.5, 4.2, z, 90); flat(F, [[-0.95, 1.05], [-0.95, -0.2], [0, -1.35], [0.95, -0.2], [0.95, 1.05]], ink(P.paper), 0.03); flat(F, [[-0.8, 0.9], [-0.8, -0.14], [0, -1.14], [0.8, -0.14], [0.8, 0.9]], ink(col), 0.045); star(F, 0, 0.05, 0.55, ink(c2), 0.06); }
    const seam = (x0, y0, z0, x1, y1, z1, col) => { const e = 0.24, o = ink(col, { cell: 9 }); for (const [F, w] of [[wallAt((x0 + x1) / 2, 0, z1), x1 - x0], [wallAt((x0 + x1) / 2, 0, z0, 180), x1 - x0], [wallAt(x1, 0, (z0 + z1) / 2, 90), z1 - z0], [wallAt(x0, 0, (z0 + z1) / 2, -90), z1 - z0]]) { const a = w / 2 - e, b0 = Math.max(0, y0) + e, b1 = y1 - e; rect(F, -a, b1 - 0.07, a, b1, o, 0.015); rect(F, -a, b0, a, b0 + 0.07, o, 0.015); rect(F, -a, b0 + 0.07, -a + 0.07, b1 - 0.07, o, 0.015); rect(F, a - 0.07, b0 + 0.07, a, b1 - 0.07, o, 0.015); } };
    seam(-21.5, 0, -7, -17.5, 3.4, -3, 0xe8705c); seam(-21.42, 3.4, -6.92, -17.58, 6.5, -3.08, 0xf6a552); seam(-21.5, 0, 7, -17.5, 3.4, 11, 0x6c9ed6); seam(-21.42, 3.4, 7.08, -17.58, 6.5, 10.92, 0xb4dbec); seam(-21.5, 0, -3, -19.5, 4.2, 0.4, 0xee8a6c); seam(-21.5, 0, 3.6, -19.5, 4.2, 7, 0xee8a6c);
    // Thron und Landeplatz
    bl(-15.2, 0, 6.9, -12, 1.1, 8.98, P.plum); bl(-15.2, 1.1, 8.1, -12, 3.5, 8.98, P.yellow); for (const x of [-15.2, -12.5]) bl(x, 1.1, 6.9, x + 0.5, 1.9, 8.1, P.yellow); { const F = wallAt(-13.6, 2.3, 8.1, 180); flat(F, [[-0.7, -0.35], [0.7, -0.35], [0.7, 0.1], [-0.7, 0.1]], ink(P.red), 0.02); for (const a of [-0.5, 0, 0.5]) flat(F, [[a - 0.22, 0.1], [a + 0.22, 0.1], [a, 0.62]], ink(P.red), 0.02); } note(wallAt(-13.6, 0.55, 6.9, 180), 2.4, 0.85, 'KÖNIG: ICH', 0.32, { tape: false, rot: 0 });
    { const F = floorAt(-14.4, 0, 1.6, 90); for (const [r, c, d] of [[2.6, P.red, 0.02], [2, P.paper, 0.034], [1.4, P.red, 0.048], [0.75, P.paper, 0.062]]) flat(F, disc(r, 14), ink(c, { cell: 2.6 }), d); }
    text('LANDUNG', -10.82, 6.9, -3.2, -90, 3, 0.55, '#fdf6e4'); text('KUNDENEINGANG', -21.63, 4.75, 2, -90, 4.8, 0.62, '#fdf6e4'); scrawl('BURG KLOTZ', wallAt(-14.15, 2.4, -7, 180), 0.72, { col: P.red }); scrawl('BESETZT', wallAt(-13, 2.4, 11), 1.15, { col: P.red });
  }

  /* =============================================================== Dominosteine */
  for (const [i, [x, lean, a, b]] of [[-19.4, 0, 6, 4], [-16.8, 0, 3, 5], [-14.2, 0, 2, 6], [-11.6, 0, 1, 1], [-9.3, 21, 5, 2], [-6.6, 0, 4, 3]].entries()) {
    const T = at(x, 0, -10.4, 90, -lean), w = 1.05, h = 4.1; box(T, -w, 0, -0.3, w, h, 0.3, paint(i % 2 ? 0x2a3138 : 0x323a42, { foot: 'wood', cell: 2.2 }));
    const pip = { 1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]], 4: [[-1, -1], [1, 1], [-1, 1], [1, -1]], 5: [[-1, -1], [1, 1], [-1, 1], [1, -1], [0, 0]], 6: [[-1, -1], [1, 1], [-1, 1], [1, -1], [-1, 0], [1, 0]] };
    for (const s of [1, -1]) { const F = plane(T(0, 0, 0.3 * s), sub(T(s, 0, 0), T(0, 0, 0)), sub(T(0, 1, 0), T(0, 0, 0))); rect(F, -0.8, h / 2 - 0.05, 0.8, h / 2 + 0.05, ink(P.paper), 0.02); for (const [n, y] of [[a, h * 0.25], [b, h * 0.75]]) for (const [p, q] of pip[n]) flat(F, disc(0.19, 6, p * 0.55, y + q * 0.55), ink(P.paper), 0.02); }
  }

  /* =================================================================== Teddy */
  {
    const T = at(-6, 0, -31), fur = plush(P.fur, { cell: 2.7 }), lt = plush(P.furLight, { cell: 2.2 }), fd = { ...fur, air: true, cell: 2.6 }, ld = { ...lt, air: true, cell: 2.6 }, ad = { ...fur, decor: true, cell: 2.6 }, X1 = [1, 0, 0]; // air nur, wo keine Figur hineinpasst: Wer mit dem Auge drinsteckt, schießt hinaus, aber niemand hinein
    egg(T, 0, 6.9, -0.8, 6.2, 7.4, 5, fur, 10); egg(T, 0, 16.7, 0.2, 5.3, 4.9, 4.7, fur, 10);
    egg(T, 0, 15.2, 4, 2.6, 2, 2.1, ld, 9); egg(T, 0, 16.2, 5.9, 0.95, 0.65, 0.55, deco(0x2a1c14), 7); { const F = plane(T(0, 14.7, 6.02), X1, [0, 1, -0.1]); lines(F, [[0, 0.9], [0, 0.1]], 0.16, ink(0x2a1c14), 0.05); lines(F, [[-0.9, 0.15], [-0.45, -0.25], [0, 0.1], [0.45, -0.25], [0.9, 0.15]], 0.18, ink(0x2a1c14), 0.05); }
    // Augen: links ein Knopf, rechts das Original
    { const F = plane(T(-2, 18.1, 4.45), unit([1, 0, 0.42]), [0.12, 1, -0.25]), G = plane(T(2, 18.1, 4.45), unit([1, 0, -0.42]), [-0.12, 1, -0.25]); for (const E of [F, G]) { const c = E(0, 0, -0.3), b = E(0, 0, 0.25); rod(c, b, 0.95, 0.85, 10, deco(E === F ? P.blue : 0x1d1511, { thin: true })); /* thin: sonst wird das Gesicht zwischen den Augen schwarz gebacken */ } for (const [a, b] of [[-0.26, 0.26], [0.26, 0.26], [-0.26, -0.26], [0.26, -0.26]]) flat(F, disc(0.13, 6, a, b), ink(P.navy), 0.27); stroke(F, [-0.26, 0.26], [0.26, -0.26], 0.1, ink(P.paper), 0.285); stroke(F, [0.26, 0.26], [-0.26, -0.26], 0.1, ink(P.paper), 0.29); flat(G, disc(0.24, 6, -0.28, 0.32), ink(P.white), 0.27); for (const [a0, a1, E] of [[-0.9, 0.7, F], [-0.7, 0.9, G]]) stroke(E, [a0, 1.5 + (E === F ? 0 : 0.25)], [a1, 1.5 + (E === F ? 0.25 : 0)], 0.32, ink(0x5a3216), 0.1); }
    for (const s of [-1, 1]) {
      egg(T, s * 4.3, 20.5, -0.4, 2, 2, 1.05, fur, 9); egg(T, s * 4.3, 20.4, 0.35, 1.25, 1.25, 0.7, lt, 8);
      hull([0, 1, 2, 3, 4, 5, 6, 7].flatMap((i) => { const a = (i + 0.5) / 8 * TAU; return [T(s * 3.6 + Math.cos(a) * 2.2, 2.35 + Math.sin(a) * 2.35, 0.6), T(s * 6.4 + Math.cos(a) * 2, 2.1 + Math.sin(a) * 2.1, 13.4)]; }), fur);
      { const F = plane(T(s * 6.45, 2.4, 13.6), unit([1, 0, -s * 0.21]), [0, 1, 0]); egg(T, s * 6.45, 2.45, 13.3, 2.45, 2.75, 1.15, fur, 9); flat(F, disc(1.05, 9, 0, -0.35), ink(P.furLight), 0.96); for (const [a, b] of [[-1.05, 0.75], [-0.38, 1.25], [0.38, 1.25], [1.05, 0.75]]) flat(F, disc(0.32, 7, a, b), ink(P.furLight), 0.86); }
      // Arme halten die Rennbahn
      const sh = [s * 5, 11.6, 0], pw = s > 0 ? [4.1, 10.6, 5.9] : [-4.1, 7.3, 5.9]; hull([sh, pw].flatMap((c, m) => [0, 1, 2, 3, 4, 5, 6].map((i) => { const a = i / 7 * TAU, r = m ? 1.25 : 1.75; return T(c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r, c[2]); })), ad); egg(T, pw[0], pw[1], pw[2] + 0.3, 1.5, 1.4, 1.5, ad, 8);
    }
    // Schnauzhaar-Naht, Bauchfleck mit Flicken, Fliege
    { const F = plane(T(0, 6.4, 4.15), X1, [0, 1, -0.06]); flat(F, disc(2.7, 12, 0, 0.1).map(([a, b]) => [a, b * 1.15]), ink(P.furLight, { mat: 'grass', cell: 2 }), 0.5); for (let i = 0; i < 7; i++) rect(F, -0.08, -2.4 + i * 0.75, 0.08, -2 + i * 0.75, ink(0x8a5a30), 0.53); scrawl('♥', F.turn(1.15, 1.2, -8), 1.3, { col: P.red, d: 0.54, w: 1 }); }
    { const F = plane(T(-4.2, 9.6, 2.7), unit([0.72, 0, 0.62]), [0, 1, 0]); rect(F.turn(0, 0, 8), -1.2, -1.1, 1.2, 1.1, { decor: true, thin: true, mat: 'checker', col: P.teal, cell: 3 }, 0.75); for (const [a, b, c, d] of [[-1.4, 1, -1, 1.2], [1, 1.3, 1.4, 1], [-1.4, -1, -1, -1.3], [1, -1.3, 1.4, -1]]) stroke(F.turn(0, 0, 8), [a, b], [c, d], 0.12, ink(P.paper), 0.77); }
    for (const s of [-1, 1]) hull([[0.2, 11.95, 4.3], [0.2, 12.75, 4.3], [2.7, 11, 3.8], [2.7, 13.6, 3.8], [0.2, 12, 4.9], [0.2, 12.7, 4.9], [2.5, 11.3, 4.8], [2.5, 13.3, 4.8]].map(([u, h, v]) => T(s * u, h, v)), deco(P.red, { cell: 3 })); egg(T, 0, 12.35, 4.7, 0.65, 0.75, 0.55, deco(P.coral), 7);
    // Keksteller zwischen den Pfoten
    { const c = [-6, -15.6]; O(c[0], 0, c[1], 1.5, 2.5, 0.32, 14, deco(P.sky, { cell: 3 })); flat(floorAt(c[0], 0.32, c[1]), disc(1.9, 14), ink(P.paper), 0.02); for (const [x, z, r, a] of [[-6.8, -15.2, 0.95, 0.3], [-5.3, -15, 0.85, 1.4], [-6.1, -16.6, 0.9, 2.2]]) { O(x, 0.34, z, r, r * 0.9, 0.3, 9, deco(0xb9783c)); for (let i = 0; i < 4; i++) flat(floorAt(x, 0.64, z), disc(0.13, 5, Math.cos(a + i * 1.7) * r * 0.5, Math.sin(a + i * 1.7) * r * 0.5), ink(0x3d2314), 0.02); } }
    stick(-1.9, 0, -14.9, 12, 3.6, 1.45, 'KEKSE GEGEN\nSTREICHELN', 0.35, { up: 0.9, back: 'BITTE NUR EINEN\n(ODER NEUN)' });
  }

  /* ============================================================= Straßenteppich */
  {
    const F = floorAt(0, 0, 0), as = { decor: true, thin: true, mat: 'asphalt', col: 0x59636b, cell: 3 }, D = (a, b) => [a, -b]; // z nach unten auf dem Blatt
    const Q = (x0, z0, x1, z1, o, d) => rect(F, x0, -z1, x1, -z0, o, d);
    Q(-6, -11, 27, 14, ink(0xd8c9a4, { cell: 2.6 }), 0.03); Q(-5.4, -10.4, 26.4, 13.4, ink(0x6f9a55, { cell: 2.2 }), 0.045);
    for (const r of [[-4.2, -9.4, 25.2, -5.8], [-4.2, 8.8, 25.2, 12.4], [-4.2, -5.8, -0.6, 8.8], [21.6, -5.8, 25.2, 8.8], [-0.6, -0.2, 21.6, 3.4], [8.8, -5.8, 12.4, -0.2], [8.8, 3.4, 12.4, 8.8]]) Q(...r, as, 0.06);
    const w = ink(0xeae5d6, { cell: 9 }); for (let i = 0; i < 10; i++) { const x = -3.2 + i * 2.9; Q(x, -7.7, x + 1.5, -7.5, w, 0.08); Q(x, 10.5, x + 1.5, 10.7, w, 0.08); if (i > 1 && i < 9 && i !== 5) Q(x - 1.4, 1.5, x, 1.7, w, 0.08); } for (let i = 0; i < 4; i++) { Q(-2.5, -4.4 + i * 3.2, -2.3, -2.9 + i * 3.2, w, 0.08); Q(23.3, -4.4 + i * 3.2, 23.5, -2.9 + i * 3.2, w, 0.08); }
    for (let i = 0; i < 5; i++) { Q(9.1 + i * 0.68, 3.7, 9.45 + i * 0.68, 5.3, w, 0.08); Q(0.1, -0.05 + i * 0.7, 1.7, 0.3 + i * 0.7, w, 0.08); }
    // aufgedruckt: Teich, Häuser, Bäume, Parkplatz
    flat(F, [[14.4, 3.7], [16.6, 4.6], [19.4, 4.2], [20.2, 2.6], [18.4, 1.3], [15.2, 1.6]].map(([a, b]) => [a, b]), ink(0x5fb0d0), 0.063); flat(F, disc(0.4, 8, 17.4, 3), ink(P.yellow), 0.08);
    for (const [x, z, r] of [[6.4, -4.5, 0.9], [6.9, -2, 0.7], [1, 5.2, 0.8], [19.6, 6.2, 0.9], [13.8, -4.4, 0.8]]) { flat(F, disc(r, 9, x, -z), ink(0x3f7d42), 0.063); flat(F, disc(r * 0.45, 7, x - 0.15, -z + 0.15), ink(0x5b9c4c), 0.08); }
    for (let i = 0; i < 4; i++) Q(1.2 + i * 1.9, 5.8, 1.35 + i * 1.9, 8.7, w, 0.08);
  }

  /* ================================================================ Fahrzeuge */
  const wheel = (T, u, h, v, r, w = 0.55, col = P.yellow) => { // nur die Außenseite, innen sieht man nichts
    const s = Math.sign(u), n = 8, p = [], f = [[]]; for (const [i, a] of [s * w / 2, -s * w / 2].entries()) for (let j = 0; j < n; j++) { const c = (j + 0.5) / n * TAU; if (!i) f[0].push(j); p.push(T(u + a, h + Math.sin(c) * r, v + Math.cos(c) * r)); } for (let j = 0; j < n; j++) f.push([j, (j + 1) % n, n + (j + 1) % n, n + j]);
    put(p, f, deco(P.black, { thin: true })); flat(plane(T(u + s * w / 2, h, v), sub(T(0, 0, -s), T(0, 0, 0)), sub(T(0, 1, 0), T(0, 0, 0))), disc(r * 0.5, 6), ink(col), 0.02);
  };
  const side = (T, s, u, h = 0, v = 0) => plane(T(s * u, h, v), sub(T(0, 0, -s), T(0, 0, 0)), sub(T(0, 1, 0), T(0, 0, 0))), front = (T, s, v, h = 0, u = 0) => plane(T(u, h, s * v), sub(T(s, 0, 0), T(0, 0, 0)), sub(T(0, 1, 0), T(0, 0, 0)));
  const car = (x, z, yaw, col, { taxi, race } = {}) => {
    const T = at(x, 0, z, yaw), c = paint(col, { foot: 'metal', cell: 2 }), g = paint(0x2f4454, { foot: 'metal', cell: 2.4 });
    hull([[-1.35, 0.45, -2.9], [1.35, 0.45, -2.9], [1.35, 0.45, 2.9], [-1.35, 0.45, 2.9], [-1.35, 1.2, -2.95], [1.35, 1.2, -2.95], [1.35, 1.05, 2.95], [-1.35, 1.05, 2.95], [-1.2, 1.45, -2.7], [1.2, 1.45, -2.7], [1.2, 1.35, 2.4], [-1.2, 1.35, 2.4]].map((p) => T(...p)), c);
    const L = race ? 0.75 : 1; only(hull([[-1.15, 1.35, -1.9], [1.15, 1.35, -1.9], [1.15, 1.35, 1.35], [-1.15, 1.35, 1.35], [-0.92, 1.35 + L, -1.4], [0.92, 1.35 + L, -1.4], [0.92, 1.35 + L, 0.5], [-0.92, 1.35 + L, 0.5]].map((p) => T(...p)), g), (n) => n[1] < 0.95);
    box(T, -0.98, 1.35 + L, -1.45, 0.98, 1.47 + L, 0.55, deco(col, { thin: true })); for (const u of [-1.2, 1.2]) for (const v of [-1.8, 1.8]) wheel(T, u, 0.6, v, 0.62);
    for (const s of [-1, 1]) { flat(front(T, 1, 2.96, 0.82, s * 0.85), disc(0.24, 7), ink(0xfff2c4), 0.04); flat(front(T, -1, 2.96, 0.85, s * 0.85), disc(0.2, 6), ink(P.red), 0.04); box(T, s * 0.98 - 0.07, 1.35, -0.55, s * 0.98 + 0.07, 1.4 + L, -0.35, deco(col)); }
    if (taxi) { box(T, -0.6, 1.47 + L, -0.75, 0.6, 1.95 + L, -0.35, deco(P.paper)); const p = T(0, 1.71 + L, -0.33); text('TAXI', ...p, yaw, 1, 0.36, '#2c343b'); }
    if (race) { box(T, -1.3, 2.15, -2.9, 1.3, 2.3, -2.2, deco(P.dark, { thin: true })); for (const s of [-1, 1]) box(T, s * 1 - 0.08, 1.4, -2.7, s * 1 + 0.08, 2.2, -2.4, deco(P.dark)); flat(side(T, 1, 1.36, 0.85), disc(0.42, 9), ink(P.paper), 0.03); flat(side(T, -1, 1.36, 0.85), disc(0.42, 9), ink(P.paper), 0.03); for (const s of [-1, 1]) scrawl('7', side(T, s, 1.36, 0.85), 0.5, { d: 0.05, col: P.dark }); }
    return T;
  };
  car(0.4, -7.8, 95, P.red, { race: true }); car(-2.2, 3.4, 4, P.yellow, { taxi: true }); car(7.4, 12.2, 94, P.blue); car(30.2, -7.6, 38, P.lime);
  {
    // Doppeldecker: vom Dach springt man auf die Leiter
    const T = at(16.2, 0, -7.6, -90), c = paint(P.orange, { foot: 'metal', cell: 2.4 }); hull([[-1.5, 0.5], [1.5, 0.5], [1.5, 6], [1.25, 6.5], [-1.25, 6.5], [-1.5, 6]].flatMap(([u, h]) => [T(u, h, -4.7), T(u, h, 4.7)]), c);
    for (const s of [-1, 1]) { for (const h of [2.45, 5.1]) { rect(side(T, s, 1.5, h), -4.4, -0.62, 4.4, 0.62, ink(0x2f4454), 0.02); for (let i = 1; i < 6; i++) rect(side(T, s, 1.5, h), -4.4 + i * 1.47 - 0.09, -0.62, -4.4 + i * 1.47 + 0.09, 0.62, ink(P.orange), 0.035); } rect(side(T, s, 1.5, 3.72), -4.6, -0.5, 4.6, 0.5, ink(P.paper), 0.02); const p = T(s * 1.54, 3.72, 0); text('BETT – KÜCHE – BETT', ...p, s > 0 ? 0 : 180, 8, 0.7, '#1f3a66'); }
    for (const h of [2.3, 5]) { rect(front(T, 1, 4.7, h), -1.25, -0.65, 1.25, 0.75, ink(0x2f4454), 0.02); rect(front(T, -1, 4.7, h), -1.1, -0.55, 1.1, 0.7, ink(0x2f4454), 0.02); } rect(front(T, 1, 4.7, 3.72), -1.3, -0.45, 1.3, 0.45, ink(P.dark), 0.02); for (const s of [-1, 1]) { flat(front(T, 1, 4.7, 1.1, s * 1), disc(0.26, 7), ink(0xfff2c4), 0.03); for (const v of [-3, 3]) wheel(T, s * 1.3, 0.72, v, 0.75, 0.6); } const p = T(0, 3.72, 4.74); text('7 BETT', ...p, -90, 2, 0.6, '#ffc52e');
  }
  {
    // Eiswagen
    const T = at(16.6, 0, 1.6, 90), c = paint(P.paper, { foot: 'metal', cell: 2.2 }); box(T, -1.45, 0.5, -3, 1.45, 3.5, 1.3, c); hull([[-1.4, 0.5, 1.3], [1.4, 0.5, 1.3], [1.4, 0.5, 3.1], [-1.4, 0.5, 3.1], [-1.4, 1.7, 3], [1.4, 1.7, 3], [-1.3, 2.8, 1.3], [1.3, 2.8, 1.3]].map((p) => T(...p)), paint(P.pink, { foot: 'metal', cell: 2.4 }));
    for (const s of [-1, 1]) { rect(side(T, s, 1.45, 2.3, -0.9), -1.5, -0.6, 1.5, 0.7, ink(0x40566a), 0.02); hull([[-1.7, 3.2, 1.45], [1.7, 3.2, 1.45], [-1.7, 2.8, 2.5], [1.7, 2.8, 2.5], [-1.7, 3.3, 1.45], [1.7, 3.3, 1.45], [-1.7, 2.9, 2.5], [1.7, 2.9, 2.5]].map(([v, h, u]) => T(s * u, h, v - 0.9)), { ...deco(P.pink), mat: 'stripes' }); const p = T(s * 1.47, 1.52, -0.9); text('EIS FÜR ALLE', ...p, s > 0 ? 180 : 0, 3.4, 0.5, '#d9638f'); for (const v of [-1.9, 2]) wheel(T, s * 1.25, 0.65, v, 0.68, 0.55, P.pink); }
    rod(T(0, 3.5, -0.8), T(0, 5, -0.8), 0.12, 0.62, 8, deco(P.birch)); egg(T, 0, 5.5, -0.8, 0.8, 0.75, 0.8, deco(P.pink), 8); egg(T, 0, 6.3, -0.8, 0.58, 0.55, 0.58, deco(P.paper), 7);
  }
  {
    // Feuerwehr, die Leiter führt als Rutschhang vom Schreibtisch herunter
    const c = paint(P.red, { foot: 'metal', cell: 2 }), T = at(23.3, 0, 1, 0); B(21.6, 0.6, -4, 25, 3.2, 3.4, c); hull([[21.6, 0.6, 3.4], [25, 0.6, 3.4], [25, 0.6, 6.2], [21.6, 0.6, 6.2], [21.6, 1.9, 6.3], [25, 1.9, 6.3], [21.8, 3.2, 5.4], [24.8, 3.2, 5.4], [21.6, 3.2, 3.4], [25, 3.2, 3.4]], c); B(21.7, 0.4, 6.1, 24.9, 1.55, 7.4, paint(P.steel, { foot: 'metal', cell: 2.4 }));
    for (const s of [-1, 1]) { const F = side(T, s, 1.7); rect(F, s > 0 ? -5 : -2.4, 1.05, s > 0 ? 2.4 : 5, 1.45, ink(P.paper), 0.02); rect(F, s > 0 ? -4.3 : 2.6, 1.9, s > 0 ? -2.6 : 4.3, 2.95, ink(0x2f4454), 0.02); const p = T(s * 1.72, 2.2, -1.6); text('FEUERWEHR', ...p, s > 0 ? 90 : -90, 4.6, 0.85, '#fff4d8'); for (const v of [-3.4, 0.4, 3.9]) wheel(T, s * 1.5, 0.72, v, 0.78, 0.55, P.paper); } rect(plane([23.3, 2.55, 5.85], [1, 0, 0], [0, 1, -0.69]), -1.3, -0.55, 1.3, 0.55, ink(0x2f4454), 0.03);
    for (const x of [22.1, 24.5]) O(x, 3.2, 4.3, 0.34, 0.26, 0.5, 8, { decor: true, mat: 'neon', col: 0x3f8cff, cell: 3 }); O(23.3, 3.2, -2.2, 1.25, 1.1, 0.14, 10, deco(P.steel));
    const y0 = 3.32; ramp(22.2, -24.5, 24.4, -2.4, y0, DESK, 'n', { thick: 0.22, col: MOVE.slide, foot: 'metal', cell: 1.8 });
    for (const x of [22.12, 24.48]) beam([x, DESK + 0.16, -24.5], [x, y0 + 0.16, -2.4], 0.2, 0.55, deco(0xd99a1c, { cell: 5, thin: true })); const S = plane([23.3, y0, -2.4], [1, 0, 0], unit([0, DESK - y0, -22.1])), l = Math.hypot(DESK - y0, 22.1); for (let i = 1; i < 23; i++) rect(S, -1, i * l / 23 - 0.09, 1, i * l / 23 + 0.09, ink(0xc98a12, { cell: 4 }), 0.02);
  }

  /* ================================================================ Klotzstadt */
  {
    // Rathaus als Stadttor: unten rennt man durch, oben ist ein Weg zwischen Bus, Brücke und Burg. Nimmt die langen Blicke quer durchs Zimmer
    const G0 = 4.9, G1 = 7.9, bl = (x0, y0, z0, x1, y1, z1, col) => B(x0, y0, z0, x1, y1, z1, wood(col, { cell: 2 })), W = (y, z) => wallAt(G0, y, z, -90), E = (y, z) => wallAt(G1, y, z, 90);
    bl(G0, 0, 3.9, G1, 5.2, 6.1, P.birch); bl(G0, 0, -5.6, G1, 5.2, -3.4, P.birch); bl(G0, 5.2, -6.6, G1, 9, -2.8, 0x5f9fc0); bl(G0, 5.2, -2.8, G1, 9, 2.2, P.birch); bl(G0, 5.2, 2.2, G1, 9, 6.1, 0x5f9fc0);
    for (const [z, s] of [[-3.4, 1], [3.9, -1]]) for (const p of [[[z, 5.2], [z, 3.3], [z + s * 0.7, 4.5], [z + s * 0.7, 5.2]], [[z + s * 0.7, 5.2], [z + s * 0.7, 4.5], [z + s * 1.9, 5.2]]]) X('x', G0 + 0.02, G1 - 0.02, p, wood(P.birch, { cell: 2.4 }));
    // Balkon zur Brücke hin, Schornstein, Uhrturm
    bl(3.3, 5.95, 3.4, G0, 6.5, 6.1, P.coral); X('z', 4.5, 5, [[G0, 4.8], [G0, 5.95], [3.6, 5.95]], deco(P.oak)); bl(G0, 9, 4.7, 6.4, 10.4, 6.1, P.coral);
    bl(G0, 9, -3.6, 6.7, 12.3, -0.9, P.paper); hull([[4.6, 12.3, -3.9], [7, 12.3, -3.9], [7, 12.3, -0.6], [4.6, 12.3, -0.6], [5.8, 13.5, -2.25]], wood(P.red, { cell: 2.4 })); rod([5.8, 13.4, -2.25], [5.8, 15, -2.25], 0.07, 0.05, 5, deco(P.dark)); for (const l of [[[5.8, 15.05, -3.05], [5.8, 15.45, -2.5], [5.8, 14.7, -2.5], [5.8, 15.05, -1.75]], [[5.8, 15.05, -1.9], [5.8, 15.4, -1.45], [5.8, 14.7, -1.45]]]) hull(l.flatMap(([x, y, z]) => [[x - 0.06, y, z], [x + 0.06, y, z]]), deco(P.yellow));
    for (const F of [wallAt(G0, 10.75, -2.25, -90), wallAt(6.7, 10.75, -2.25, 90)]) { flat(F, disc(1.12, 14), ink(P.dark), 0.02); flat(F, disc(0.98, 14), ink(0xf7f1df), 0.035); for (let i = 0; i < 12; i += 3) stroke(F, [Math.sin(i / 12 * TAU) * 0.7, Math.cos(i / 12 * TAU) * 0.7], [Math.sin(i / 12 * TAU) * 0.86, Math.cos(i / 12 * TAU) * 0.86], 0.12, ink(P.dark), 0.05); stroke(F, [0, 0], [-0.42, 0.3], 0.16, ink(P.dark), 0.05); stroke(F, [0, 0], [-0.1, 0.72], 0.11, ink(P.dark), 0.056); }
    // Fenster, Fugen, Schilder
    for (const F of [W(7.1, -4.7), W(7.1, 4.15), E(7.1, -4.7), E(7.1, 4.15)]) for (const a of [-0.95, 0.95]) { rect(F, a - 0.62, -0.95, a + 0.62, 0.95, ink(P.paper), 0.02); rect(F, a - 0.48, -0.81, a + 0.48, 0.81, ink(0x3a5566), 0.034); rect(F, a - 0.48, -0.05, a + 0.48, 0.05, ink(P.paper), 0.048); }
    for (const [F, w] of [[W(0, 5), 1.1], [E(0, 5), 1.1], [W(0, -4.5), 1.1], [E(0, -4.5), 1.1]]) for (const y of [1.3, 2.6, 3.9]) rect(F, -w, y - 0.035, w, y + 0.035, ink(0xa57c48, { cell: 9 }), 0.018);
    text('KLOTZSTADT', G0 - 0.02, 7.75, -0.3, -90, 4.6, 0.9, '#a02c1e'); text('BÜRGERMEISTER: TEDDY', G0 - 0.02, 6.75, -0.3, -90, 4.4, 0.42, '#2c343b'); text('RATHAUS', G1 + 0.02, 7.75, -0.3, 90, 4.2, 0.9, '#a02c1e'); text('GEÖFFNET: NIE', G1 + 0.02, 6.75, -0.3, 90, 3.2, 0.46, '#2c343b');
    // Zwei Klotzhäuser an der Straße, als Deckung
    for (const [x, z, yaw, col, dach, nr] of [[1.7, -3.2, 5, P.yellow, P.blue, '7'], [18.4, 5.8, -4, P.coral, P.teal, '9']]) {
      const T = at(x, 0, z, yaw); box(T, -1.3, 0, -1.2, 1.3, 2.1, 1.2, wood(col, { cell: 2 })); slab(T, [[-1.6, 2.1], [1.6, 2.1], [0, 3.5]], -1.4, 1.4, wood(dach, { cell: 2.2 })); box(T, 0.55, 2.5, -0.9, 1.05, 3.7, -0.4, deco(P.oak));
      for (const s of [-1, 1]) { const F = front(T, s, 1.2); rect(F, -0.95, 0.02, -0.2, 1.4, ink(P.oak), 0.02); rect(F, 0.15, 0.7, 1, 1.45, ink(P.paper), 0.02); rect(F, 0.23, 0.78, 0.92, 1.37, ink(0x3a5566), 0.034); flat(front(T, s, 1.4, 2.62), disc(0.3, 8), ink(P.paper), 0.02); scrawl(nr, front(T, s, 1.4, 2.62), 0.36, { d: 0.035, col: P.dark }); }
    }
  }

  /* ============================================================= Holzeisenbahn */
  {
    const w = wood(P.birch, { cell: 2 }), groove = ink(0x7a5230, { cell: 9 }), gleis = (pts, y = 0.1) => pts.slice(0, -1).forEach((a, i) => { const b = pts[i + 1], d = unit(sub([b[0], 0, b[1]], [a[0], 0, a[1]])), F = plane([a[0], y, a[1]], cross(d, [0, 1, 0]), d), l = Math.hypot(b[0] - a[0], b[1] - a[1]); rect(F, -1, 0, 1, l + 0.04, ink(P.birch, { cell: 4 }), (i % 2) * 0.006); for (const s of [-1, 1]) rect(F, s * 0.55 - 0.1, 0, s * 0.55 + 0.1, l + 0.04, groove, 0.016 + (i % 2) * 0.006); });
    // Brücke von der Burgmauer, dann Gefälle auf den Teppich
    B(-8.5, 3.75, 6.2, 2.6, 4.2, 9, w); face(hull([[2.6, 4.2, 6.2], [2.6, 4.2, 9], [11.4, 0, 6.2], [11.4, 0, 9], [2.6, 3.75, 6.2], [2.6, 3.75, 9], [10.5, 0, 6.2], [10.5, 0, 9]], { ...w, col: P.birch }), 'plain'); hull([[7.2, 1.9, 6.4], [7.2, 1.9, 8.8], [7.2, 0, 6.4], [7.2, 0, 8.8], [10.4, 0, 6.4], [10.4, 0, 8.8], [10.4, 0.3, 6.4], [10.4, 0.3, 8.8]], wood(P.oak, { cell: 2.4 }));
    for (const x of [-3.6, 2.2]) for (const z of [6.28, 8.42]) B(x - 0.45, 0, z, x + 0.45, 3.75, z + 0.5, wood(P.oak, { cell: 2.4 })); for (const z of [6.22, 8.98]) for (const [a, b] of [[-8.4, -4.05], [-3.15, 1.75]]) for (const s of [0, 1]) { const x = s ? b : a, e = s ? -1 : 1; X('z', z - 0.02, z + 0.02, [[x, 2.3], [x, 3.75], [x + e * 1.5, 3.75]], deco(P.oak)); }
    for (const z of [6.3, 8.9]) { beam([-8.4, 4.35, z], [2.6, 4.35, z], 0.18, 0.3, deco(P.coral, { cell: 5 })); beam([2.6, 4.35, z], [11.1, 0.29, z], 0.18, 0.3, deco(P.coral, { cell: 5 })); }
    gleis([[-8.5, 7.6], [2.6, 7.6]], 4.215); { const d = unit([8.8, -4.2, 0]), F = plane([2.6, 4.215, 7.6], [0, 0, 1], d), l = Math.hypot(8.8, 4.2); for (const s of [-1, 1]) rect(F, s * 0.55 - 0.1, 0, s * 0.55 + 0.1, l, groove, 0.016); }
    gleis([[11.4, 7.6], [12.9, 7.9], [14, 8.7], [14.5, 9.8], [14.5, 14.6], [14.2, 16.2], [13.4, 17.7], [12.2, 18.8], [10.6, 19.4], [-8.4, 19.5]]);
    // Tunnel, durch den man auch laufen kann
    for (const x of [12.2, 15.9]) B(x, 0, 10.4, x + 0.9, 3.4, 14.4, wood(P.green, { cell: 2 })); B(12.2, 3.4, 10.4, 16.8, 4.4, 14.4, wood(P.green, { cell: 2 })); for (const s of [0, 1]) { const z = s ? 14.4 : 10.4, F = wallAt(14.5, 0, z, s ? 0 : 180); for (let i = 0; i < 7; i++) { const a = (i + 0.5) / 7 * Math.PI, c = Math.cos(a), n = Math.sin(a); stroke(F, [c * 1.62 - n * 0.28, 2.1 + n * 1.62 + c * 0.28], [c * 1.62 + n * 0.28, 2.1 + n * 1.62 - c * 0.28], 0.42, ink(i % 2 ? P.paper : P.steel), 0.03 + (i % 2) * 0.006); } }
    for (const [x, z, h] of [[12.9, 13.5, 1.7], [16, 11.2, 1.3]]) { rod([x, 4.4, z], [x, 4.9, z], 0.1, 0.1, 5, deco(P.oak)); O(x, 4.8, z, 0.6, 0.04, h, 7, deco(P.lime)); }
    // Laderampe: wer die Bettdecke herunterrutscht, fährt über sie auf die Waggons statt dagegen
    B(-11.9, 0, 18.3, -10.3, 0.5, 20.7, wood(P.red, { cell: 2 })); X('z', 18.3, 20.7, [[-10.3, 0], [-7.65, 0], [-7.65, 1.62], [-8.2, 1.62], [-10.3, 0.5]], wood(P.red, { cell: 2 })); for (const s of [-1, 1]) text('BITTE EINSTEIGEN', -8.75, 0.55, 19.5 + s * 1.21, s > 0 ? 0 : 180, 2, 0.3, '#fff4d8');
    { const F = plane([-10.3, 0.5, 19.5], [0, 0, 1], unit([2.1, 1.12, 0])); rect(F, -0.28, 0.3, 0.28, 1.25, ink(P.paper), 0.02); flat(F, [[-0.78, 1.25], [0.78, 1.25], [0, 2.15]], ink(P.paper), 0.02); }
    // Drei Waggons als Hüpfstrecke, die Lok steht dahinter auf dem Abstellgleis
    for (const [i, x] of [-5.2, 1.8, 8.8].entries()) { const T = at(x, 0, 19.5, 90), col = [P.blue, P.green, P.red][i]; B(x - 2, 0.35, 18.35, x + 2, 1.6, 20.65, wood(col, { cell: 1.8 })); rect(floorAt(x, 1.6, 19.5), -1.85, -1, 1.85, 1, ink(MOVE.hop), 0.02); for (const u of [-1.05, 1.05]) for (const v of [-1.2, 1.2]) wheel(T, u, 0.42, v, 0.44, 0.35, P.paper); if (i < 2) rod([x + 2, 0.7, 19.5], [x + 2.5, 0.7, 19.5], 0.14, 0.2, 6, deco(P.steel)); if (i) rod([x - 2, 0.7, 19.5], [x - 2.5, 0.7, 19.5], 0.14, 0.2, 6, deco(P.steel)); for (const s of [-1, 1]) scrawl(['BETT', 'ODER', 'NIX'][i], wallAt(x, 1, 19.5 + s * 1.15, s > 0 ? 0 : 180), 0.72, { col: P.paper }); }
  }

  /* ================================================================ Klötze H O P */
  for (const [i, [x, col]] of [[-2, P.blue], [5.6, P.red], [13.2, P.green]].entries()) { B(x - 1.25, 0, -13.75, x + 1.25, 1.9, -11.25, wood(col, { cell: 1.6 })); rect(floorAt(x, 1.9, -12.5), -1.1, -1.1, 1.1, 1.1, ink(MOVE.hop), 0.02); for (const [px, pz, yw] of [[x, -11.25, 0], [x, -13.75, 180], [x + 1.25, -12.5, 90], [x - 1.25, -12.5, -90]]) scrawl('HOP'[i], wallAt(px, 0.95, pz, yw), 1.35, { col: P.paper }); }

  /* =============================================== Spielkiste, Stapelturm, Turnschuh */
  {
    const w = wood(0xc98f56, { cell: 2.2 }), d = wood(P.oak, { cell: 2.6 });
    B(-45.6, 0, -33, -45, 7, -20, w); B(-45, 0, -33, -36.5, 6.4, -32.4, w); wall('x', -20.6, 0.6, -45, -36.5, 0, 6.4, [[-42.75, -38.75, 0, 3.6]], w); B(-45, 6.4, -33, -36.5, 7, -20, w); // liegt auf der Seite, vorn offen, Griffloch nach Süden
    for (const z of [-33.06, -20.5]) for (const x of [-44.3, -37.2]) B(x - 0.35, 0, z, x + 0.35, 7.06, z + 0.56, deco(P.oak)); B(-36.6, 6.36, -33.1, -36.2, 7.06, -19.9, d);
    text('SPIELKISTE', -36.17, 6.72, -26.5, 90, 7, 0.62, '#fff4d8'); scrawl('NUR KURZ\nAUSGEKIPPT', wallAt(-40.8, 5, -20, 0), 0.72, { col: P.paper });
    hull([[-36.3, 0, -32.6], [-36.3, 0, -20.4], [-28.6, 0, -32.2], [-28.6, 0, -20.8], [-36.3, 0.4, -32.6], [-36.3, 0.4, -20.4], [-28.9, 0.4, -32.2], [-28.9, 0.4, -20.8]], { ...w, col: 0xb87f48 }); { const F = floorAt(-32.4, 0.4, -26.5, 90); star(F, 0, 0, 2.6, ink(P.yellow, { cell: 3 }), 0.02, 0); scrawl('MEINE SACHEN', F.turn(0, 3.2, 0), 0.8, { col: P.paper }); }
    // Hüpfkästchen auf der Kiste, mit Kreide
    { const F = floorAt(-41.4, 7, -26.6), o = ink(P.paper, { cell: 6 }), q = (a, b, n) => { for (const [u0, v0, u1, v1] of [[a - 1, b - 1, a + 1, b - 1], [a - 1, b + 1, a + 1, b + 1], [a - 1, b - 1, a - 1, b + 1], [a + 1, b - 1, a + 1, b + 1]]) stroke(F, [u0, v0], [u1, v1], 0.12, o, 0.02 + (u0 === u1 ? 0.004 : 0)); scrawl(n, F.turn(a, b, 0), 1.05, { d: 0.02, col: P.paper, w: 0.9 }); }; q(0, -4.6, '1'); q(-1.05, -2.5, '2'); q(1.05, -2.5, '3'); q(0, -0.4, '4'); q(-1.05, 1.7, '5'); q(1.05, 1.7, '6'); q(0, 3.8, '♥'); }
    // Was herausgefallen ist
    { const c = [-33.6, 2.05, -30], r = 2.05, q = (a, e) => [c[0] + Math.cos(a) * Math.cos(e) * r, c[1] + Math.sin(e) * r, c[2] + Math.sin(a) * Math.cos(e) * r]; for (let i = 0; i < 6; i++) { const p = [q(0, Math.PI / 2), q(0, -Math.PI / 2)]; for (const e of [-0.9, -0.3, 0.3, 0.9]) for (const h of [0, 0.5, 1]) p.push(q((i + h) / 6 * TAU, e)); hull(p, deco([P.coral, P.paper, P.blue, P.paper, P.yellow, P.paper][i], { cell: 2.6 })); } ghost(egg(at(...c), 0, 0, 0, 1.96, 1.96, 1.96, { col: 0, foot: 'sand' }, 8)); }
    for (const [x, z, s, col, c, r] of [[-41.6, -30.94, 2.4, P.blue, 'Q', 14], [-43.76, -21.84, 1.9, P.yellow, 'X', -20]]) { R(x, 0, z, s, s, s, r, wood(col, { cell: 2 })); scrawl(c, wallAt(x + s / 2 * Math.cos(r * RAD), s / 2, z - s / 2 * Math.sin(r * RAD), 90 + r), s * 0.62, { col: P.paper }); }
    B(-39.4, 0, -36.98, -36.8, 2.4, -34.58, wood(P.lime, { cell: 2 })); B(-42.2, 0, -36.98, -39.4, 4.8, -34.58, wood(P.sky, { cell: 2 })); scrawl('Z', wallAt(-38.1, 1.2, -34.58), 1.6, { col: P.paper }); scrawl('Y', wallAt(-40.8, 3.4, -34.58), 1.6, { col: P.paper });
    // Kreisel und Jojo
    { const T = at(-25.4, 0, -29.6, 20, 12, 10); rod(T(0, 0.1, 0), T(0, 1.3, 0), 0.08, 1.5, 10, paint(P.yellow, { cell: 2.4 })); rod(T(0, 1.3, 0), T(0, 1.9, 0), 1.75, 1.75, 10, paint(P.red, { cell: 2.4 })); rod(T(0, 1.9, 0), T(0, 2.6, 0), 1.3, 0.4, 10, paint(P.teal, { cell: 2.4 })); rod(T(0, 2.6, 0), T(0, 3.8, 0), 0.16, 0.2, 6, deco(P.birch)); }
    // Stapelturm: Ringe als Stufen Richtung Fensterbank
    for (const [i, [r, col]] of [[3.1, P.red], [2.55, P.yellow], [2, P.green], [1.5, P.blue]].entries()) { O(-42.86, i * 2.35, -14.6, r, r, 1.2, 12, paint(col, { foot: 'wood', cell: 2.2 })); O(-42.86, i * 2.35 + 1.2, -14.6, r, r * 0.94, 1.15, 12, paint(col, { foot: 'wood', cell: 2.2 })); } O(-42.86, 9.4, -14.6, 0.5, 0.42, 0.9, 8, paint(P.coral, { cell: 3 }));
    // Turnschuh vor dem Bett
    const T = at(-40.6, 0, 0.2, -78), rub = paint(P.paper, { foot: 'sand', cell: 2.4 }), so = paint(P.teal, { foot: 'sand', cell: 2 }), P2 = [[-1.5, -4], [1.5, -4], [1.75, -2], [1.55, 0.4], [2, 2.6], [1.5, 4.4], [0, 5], [-1.6, 4.3], [-2, 2.4], [-1.5, 0.4], [-1.75, -2]];
    hull(P2.flatMap(([u, v]) => [T(u, 0, v), T(u, 0.75, v)]), rub); hull([[-1.4, 0.7, -3.8], [1.4, 0.7, -3.8], [1.5, 0.7, 0.6], [-1.5, 0.7, 0.6], [-1.2, 3.7, -3.7], [1.2, 3.7, -3.7], [1, 3.3, -0.4], [-1, 3.3, -0.4], [1.2, 1.9, 1.6], [-1.2, 1.9, 1.6]].map((p) => T(...p)), so); hull([[-1.5, 0.76, 0.4], [1.5, 0.76, 0.4], [1.85, 0.76, 2.5], [-1.85, 0.76, 2.5], [1.3, 0.76, 4.2], [-1.4, 0.76, 4.1], [0, 0.76, 4.7], [-1.1, 1.95, 1.5], [1.1, 1.95, 1.5], [1.1, 1.6, 3.2], [-1.1, 1.6, 3.2]].map((p) => T(...p)), rub);
    hull([[-0.85, 3.72, -3.1], [0.85, 3.72, -3.1], [0.75, 3.38, -0.8], [-0.75, 3.38, -0.8], [0, 3, -2]].map((p) => T(...p)), deco(0x1c2a2c)); for (let i = 0; i < 4; i++) { const h = 3.15 - i * 0.36, v = 0 + i * 0.5; rod(T(-1, h - 0.1, v), T(1, h + 0.16, v + 0.1), 0.1, 0.1, 5, deco(P.paper)); } for (const s of [-1, 1]) star(plane(T(s * 1.5, 2, -1.8), sub(T(0, 0, -s), T(0, 0, 0)), sub(T(-s * 0.12, 1, 0), T(0, 0, 0))), 0, 0, 0.85, ink(P.yellow), 0.03, 0);
    { const q = spline([T(-0.9, 2.5, 0.9), T(-1.6, 1.4, 1.6), T(-3, 0.15, 1.4), T(-4, 0.12, 2.8), T(-3.4, 0.12, 4.2), T(-4.8, 0.12, 5)], 8); for (let i = 0; i < 8; i++) rod(q[i], q[i + 1], 0.09, 0.09, 4, deco(P.paper, { cell: 6 })); } stick(-35.4, 0, 1.2, 35, 3.4, 1.4, 'DER ANDERE\nIST WEG', 0.36, { up: 0.9, back: 'FINDERLOHN:\n1 KEKS' });
  }

  /* ============================= Teppiche, Kartenhaus und Heizung: Farbe für den Nordwesten */
  {
    // Runder Regenbogenteppich vor der Tür
    { const F = floorAt(-19, 0, -29.6); [[5.6, P.red], [4.75, P.orange], [3.9, P.yellow], [3.05, P.green], [2.2, P.blue], [1.35, P.violet]].forEach(([r, col], i) => flat(F, disc(r, 18), ink(col, { mat: 'grass', cell: 3.8 }), 0.022 + i * 0.015)); }
    // Bettvorleger Kroki
    {
      const F = floorAt(-26.2, 0, -5.2, -6), o = (col) => ink(col, { mat: 'grass', cell: 3.4 }), g = 0x4f9250, dk = 0x2f6b3b;
      for (const [u, b, m] of [[1, 1.4, 1], [-1, 1.4, 1], [1, -1.9, -1], [-1, -1.9, -1]]) { flat(F, [[u * 1.6, b + 0.7], [u * 3.2, b + m * 1.1 + 0.45], [u * 3.5, b + m * 1.1 - 0.45], [u * 1.7, b - 0.7]], o(g), 0.022); for (const e of [-0.32, 0.02, 0.36]) flat(F, [[u * 3.3, b + m * 1.1 + e - 0.13], [u * 3.3, b + m * 1.1 + e + 0.13], [u * 3.8, b + m * 1.1 + e]], ink(P.paper), 0.036); }
      flat(F, [[-1.6, -2.6], [1.6, -2.6], [2.1, -0.8], [1.9, 1.8], [1.25, 3], [-1.25, 3], [-1.9, 1.8], [-2.1, -0.8]], o(g), 0.04); flat(F, [[-1.6, -2.6], [1.6, -2.6], [1.3, -4.9], [-0.5, -4.9]], o(g), 0.04); flat(F, [[-0.5, -4.9], [1.3, -4.9], [2.1, -7.2]], o(g), 0.04); flat(F, [[-1.25, 3], [1.25, 3], [1.45, 4.2], [1, 6.6], [-1, 6.6], [-1.45, 4.2]], o(g), 0.04);
      for (let i = 0; i < 7; i++) { const b = -6 + i * 1.18, a = b < -2.6 ? (-2.6 - b) * 0.36 : 0; flat(F, [[a - 0.42, b], [a + 0.42, b], [a, b + 0.95]], ink(dk), 0.058); }
      for (const s of [-1, 1]) { flat(F, disc(0.46, 9, s * 0.86, 4.15), ink(P.paper), 0.058); flat(F, disc(0.22, 7, s * 0.8, 4.26), ink(P.black), 0.074); flat(F, disc(0.13, 6, s * 0.36, 6.25), ink(dk), 0.058); for (let i = 0; i < 4; i++) { const b = 4.65 + i * 0.46, x = 1.45 - (b - 4.2) * 0.1875; flat(F, [[s * x, b], [s * (x - 0.08), b + 0.42], [s * (x + 0.34), b + 0.2]], ink(P.white), 0.03); } }
      stick(-23.1, 0, -11.6, -62, 3.1, 1.35, 'BEISST NUR\nELTERN', 0.36, { up: 0.8, back: 'KROKI,\nSTUBENREIN' });
    }
    // Kartenhaus unter dem Fenster
    {
      const T0 = at(-40.9, 0, -6.3, 38), C = Math.cos(20 * RAD), N = Math.sin(20 * RAD), herz = (F, a, b, r, col, s = 1) => { flat(F, disc(r * 0.56, 8, a - r * 0.44, b + s * r * 0.34), ink(col), 0.02); flat(F, disc(r * 0.56, 8, a + r * 0.44, b + s * r * 0.34), ink(col), 0.025); flat(F, [[a - r * 0.92, b + s * r * 0.1], [a + r * 0.92, b + s * r * 0.1], [a, b - s * r * 1.15]], ink(col), 0.03); if (s < 0) flat(F, [[a - r * 0.4, b - r * 1.15], [a + r * 0.4, b - r * 1.15], [a, b - r * 0.1]], ink(col), 0.035); };
      for (const [c, h0, dir, kind, l] of [[1.05, 0, 1, 1, 'A'], [1.05, 0, -1, 0, 'K'], [-1.05, 0, 1, 0, 'Q'], [-1.05, 0, -1, -1, 'A'], [0, 2.87, 1, 0, '7'], [0, 2.87, -1, 1, 'J']]) {
        const M = (u, h, e) => T0(u, h0 + h * C + e * N, c + dir * (0.99 + e * C - h * N)); box(M, -1, 0, -0.05, 1, 2.9, 0.05, paint(P.paper, { foot: 'sand', cell: 3 }));
        const F = plane(M(0, 1.45, 0.05), sub(M(dir, 0, 0), M(0, 0, 0)), sub(M(0, 1, 0), M(0, 0, 0))), G = plane(M(0, 1.45, -0.05), sub(M(-dir, 0, 0), M(0, 0, 0)), sub(M(0, 1, 0), M(0, 0, 0))), col = kind < 0 ? P.dark : P.red;
        if (kind) herz(F, 0, 0, 0.52, col, kind); else flat(F, [[-0.45, 0], [0, -0.62], [0.45, 0], [0, 0.62]], ink(col), 0.02); scrawl(l, F.turn(-0.68, 1.08, 0), 0.42, { d: 0.02, col, w: 1 }); rect(G, -0.86, -1.3, 0.86, 1.3, ink(P.blue, { mat: 'dots' }), 0.02);
      }
      box(T0, -1, 2.76, -1.95, 1, 2.86, 1.95, paint(P.paper, { foot: 'sand', cell: 3 }));
      rect(floorAt(-38.4, 0, -10.4, 24), -1, -1.45, 1, 1.45, ink(P.paper), 0.025); herz(floorAt(-38.4, 0.025, -10.4, 24), 0, 0, 0.5, P.dark, -1); stick(-37.9, 0, -4.7, 62, 2.7, 1.3, 'NICHT\nPUSTEN!', 0.42, { up: 0.8 });
    }
    // Heizung mit Handtuch
    B(-45.86, 1.2, -11, -44.55, 6.8, -1.9, { mat: 'ribs', col: 0xe6e0d0, foot: 'metal', cell: 2.8 }); rod([-45.2, 6.1, -1.9], [-45.2, 6.1, -0.9], 0.36, 0.42, 8, deco(P.paper)); rod([-45.2, 6.1, -0.9], [-45.2, 6.1, -0.75], 0.42, 0.36, 8, deco(P.red));
    B(-44.55, 3.5, -10.2, -44.4, 6.95, -7.6, deco(P.coral, { mat: 'stripes' })); B(-45.7, 6.8, -10.2, -44.55, 6.95, -7.6, deco(P.coral, { mat: 'stripes' })); for (const z of [-6.4, -4.3]) { B(-44.55, 4.6, z, -44.35, 6.95, z + 0.95, deco(P.teal)); B(-44.55, 4.6, z - 0.75, -44.35, 5.5, z, deco(P.yellow)); }
    glow(-33, 7, -27, 0xffe6c4, 8, 18); glow(-38.4, 7, -8, 0xffe6c4, 9, 18); glow(-26.4, 6.5, -9, 0xffe6c4, 4, 13);
  }

  /* ================================================================ Dino, Rakete */
  {
    // Der Schwanz ist die Rampe auf den Rücken, von dort geht es aufs Fort und auf den Balkon
    const T = at(30.4, 0, 12.9, 90), g = paint(P.dino, { foot: 'sand', cell: 1.9 }), dg = deco(P.dino, { cell: 2.6 }), hp = (l, o) => hull(l.flatMap(([u, h, v]) => (u ? [T(u, h, v), T(-u, h, v)] : [T(0, h, v)])), o);
    hp([[1.1, 5.4, -3], [1.1, 5.4, 2.6], [1.9, 4.3, -2.6], [1.9, 4.3, 2.4], [1.2, 3.2, -2.76], [1.2, 3.2, 2.66], [0.9, 4, -3.6], [0.8, 4.4, 3.6]], g); hp([[1.1, 5.4, -3], [0.7, 0.05, -11.6], [1.2, 4.2, -3.1], [0.8, 0, -10.2], [0.7, 0, -11.6]], g);
    hp([[1, 5.35, 2.2], [1, 4.3, 3.4], [0.75, 9.6, 4.6], [0.75, 9.3, 5.9]], g); hp([[0.75, 9.3, 4.4], [0.95, 10.6, 4.6], [0.7, 11.5, 4.9], [0.7, 11.2, 6.4], [0.85, 9.6, 7.3], [0.8, 10.4, 7.4], [0.8, 9.3, 6.4]], g);
    for (const s of [-1, 1]) { for (const v of [-2, 1.9]) { O(...T(s * 1.44, 0, v), 0.62, 0.68, 3.7, 8, g); for (const e of [-0.32, 0, 0.32]) egg(T, s * 1.44 + e, 0.12, v + 0.58, 0.15, 0.18, 0.16, deco(P.paper), 5); } flat(plane(T(s * 0.86, 10.85, 5.9), sub(T(0, 0, -s), T(0, 0, 0)), [0, 1, 0]), disc(0.27, 8), ink(P.paper), 0.03); flat(plane(T(s * 0.86, 10.85, 5.9), sub(T(0, 0, -s), T(0, 0, 0)), [0, 1, 0]), disc(0.14, 6, -s * 0.06, 0), ink(P.black), 0.05);
      const F = plane(T(s * 1.92, 4.3, 0), sub(T(0, 0, -s), T(0, 0, 0)), unit(sub(T(-s * 0.8, 1.1, 0), T(0, 0, 0)))); for (const [a, b, r] of [[-1.7, 0.6, 0.42], [-0.3, 0.75, 0.32], [1.2, 0.55, 0.45]]) flat(F, disc(r, 7, a, b), ink(0x3f7434), 0.04); }
    hull([T(-0.2, 9.75, 7.2), T(0.2, 9.75, 7.2), T(0, 10, 7.6), T(-1.5, 9.5, 7.9), T(-1.1, 9.9, 8.3), T(-1.3, 9.6, 8.1)], deco(P.lime)); stick(26.2, 0, 16.6, 200, 3.3, 1.1, 'VEGANER!', 0.47, { up: 1.1, col: 0xdff0c4, ink: 0x2c5a2a });
    // Rakete
    const wh = paint(P.white, { foot: 'metal', cell: 2 }), rd = paint(P.red, { foot: 'metal', cell: 2.2 }); O(31, 0.5, 4.6, 1.5, 1.1, 1, 10, paint(P.dark, { foot: 'metal', cell: 3 })); O(31, 1.5, 4.6, 1.8, 2.35, 2.2, 10, rd); O(31, 3.7, 4.6, 2.35, 2.2, 5.4, 10, wh); O(31, 9.1, 4.6, 2.2, 0.2, 4.6, 10, rd); O(31, 6.9, 4.6, 2.34, 2.31, 0.5, 10, deco(P.blue));
    for (const a of [90, 210, 330]) { const F = at(31, 0, 4.6, a), e = [[1.4, 1.4], [3.4, 0], [3.65, 0], [3.35, 2.9], [2.05, 5]]; hull([...e.flatMap(([r, h]) => [F(-0.24, h, r), F(0.24, h, r)]), F(0, 0, 4.05), F(0, 3.05, 3.7), F(0, 5.25, 2.25)], rd); } /* außen spitz, daran gleitet man vorbei */
    { const F = wallAt(28.74, 5.2, 4.6, -90), G = wallAt(31, 5.2, 6.9); for (const E of [F, G]) { flat(E, disc(0.95, 12), ink(P.steel), 0.08); flat(E, disc(0.74, 12), { decor: true, thin: true, mat: 'neon', col: 0x3fa9d8, cell: 3 }, 0.1); flat(E, disc(0.42, 9, 0, -0.16), ink(0x86c95a), 0.12); for (const s of [-1, 1]) flat(E, disc(0.11, 6, s * 0.16, -0.08), ink(P.black), 0.135); } } text('MOND', 28.66, 8.2, 4.6, -90, 1.5, 0.55, '#c8392b'); text('MOND', 31, 8.2, 6.96, 0, 1.5, 0.55, '#c8392b');
    // Papierflieger, von der Rakete aufgespießt: Trittstein in der Luft, von den Flügeln fällt man sauber runter
    {
      const T = at(31, 13.24, 4.6, -52, -5, 4), w = paint(P.paper, { foot: 'sand', cell: 2.4 });
      for (const s of [-1, 1]) hull([[0, 0, 4.1], [0, 0, -2.4], [s * 2.1, 0.3, -2.9], [0, 0.1, 4.1], [0, 0.1, -2.4], [s * 2.1, 0.4, -2.9]].map((p) => T(...p)), w);
      hull([[-0.05, 0.02, 4], [0.05, 0.02, 4], [-0.05, 0.02, -2.5], [0.05, 0.02, -2.5], [-0.05, -1.05, -2.3], [0.05, -1.05, -2.3]].map((p) => T(...p)), deco(0xd9d2c0));
      for (const s of [-1, 1]) { const o = T(s * 0.06, 0.112, 0), X = sub(T(s * 1.06, 0.112 + 0.143, 0), o), F = plane(o, X.map((v) => v * s), sub(T(0, 0, -1), T(0, 0, 0))); stroke(F, [s * 0.16, 3.3 * -1], [s * 1.5, 2.3], 0.07, ink(P.sky), 0.012); if (s > 0) scrawl('AUA', F.turn(1.05, 1.55, 0), 0.48, { col: P.red, d: 0.02 }); }
    }
    k.pad(35.1, 0, 1.6, 17, [41.4, DECK, -3.4], 1.1); { const F = floorAt(35.1, 0, 1.6, -90); flat(F, disc(1.7, 14), ink(MOVE.hop), 0.02); } note(wallAt(39.5, 2.9, -2.4, -90), 3.6, 1.5, 'AUFZUG\nNACH OBEN →', 0.36, { col: 0xf6e08a });
  }

  // Kreide auf den Dielen: Hier geht es hoch
  for (const [str, x, z, deg, size, y = 0] of [['HOCH ↑', 17.5, -13.6, 0, 0.85], ['HOCH ↑', 17.7, 12.9, -90, 0.62, 0.035], ['INS BETT ↑', -9.6, 23.75, 90, 0.6]]) scrawl(str, floorAt(x, y, z, deg), size, { col: 0xf3efe2, w: 0.95, neat: true, d: 0.035 });
  stick(28.7, 0, -4.4, -78, 3.4, 1.3, 'HALTET DEN\nKEKSDIEB!', 0.36, { up: 0.9 });

  /* ================================================ Mobile, Mondlampe, Wimpelkette */
  {
    const star3 = (x, y, z, r, yaw, col, o = {}) => { const T = at(x, y, z, yaw); for (let i = 0; i < 5; i++) { const q = (deg, s) => [Math.cos(deg * RAD) * s, Math.sin(deg * RAD) * s], t = 90 + i * 72; slab(T, [[0, 0], q(t - 36, r * 0.48), q(t, r), q(t + 36, r * 0.48)], -0.22, 0.22, { ...deco(col, { cell: 4 }), ...o }); } };
    const hang = (x, z, y0, y1) => B(x - 0.03, y0, z - 0.03, x + 0.03, y1, z + 0.03, deco(P.paper, { thin: true, cell: 9 }));
    beam([-5, 23.3, 0], [13, 23.3, 4], 0.4, 0.4, fest(P.birch)); beam([2, 23.7, 11], [6, 23.7, -7], 0.4, 0.4, fest(P.birch)); hang(4, 2, 23.8, TOP); hang(4, 2, 20.6, 23.3);
    star3(4, 19.2, 2, 1.9, 24, P.yellow, { decor: false, air: true }); egg(at(4, 16.7, 2), 0, 0, 0, 0.8, 0.8, 0.8, paint(MOVE.hook, { cell: 3, air: true })); /* hält Haken und Kugeln, man fliegt hindurch */ hang(4, 2, 17.4, 18.6); // hier halten Haken
    for (const [x, z, y, r, c, a] of [[-4.6, 0.1, 18.6, 1.3, P.coral, 60], [12.6, 3.9, 19.4, 1.3, P.sky, -30], [2.2, 10.4, 18.2, 1.2, P.pink, 10], [5.8, -6.4, 19, 1.2, P.lime, -50]]) { star3(x, y, z, r, a, c); hang(x, z, y + r - 0.1, 23.4); }
    // Mondlampe über der Westseite
    O(-24, TOP - 0.5, -2, 0.7, 0.7, 0.5, 8, deco(P.white)); hang(-24, -2, 22.7, TOP - 0.5); egg(at(-24, 20.4, -2), 0, 0, 0, 2.3, 2.3, 2.3, { mat: 'neon', col: 0xffe2a0, foot: 'stone', cell: 4 }, 10); for (const [a, b, r] of [[30, 10, 0.5], [90, -30, 0.7], [160, 20, 0.45], [230, -15, 0.6], [310, -35, 0.4]]) { const n = [Math.sin(a * RAD) * Math.cos(b * RAD), Math.sin(b * RAD), Math.cos(a * RAD) * Math.cos(b * RAD)]; egg(at(-24 + n[0] * 2, 20.4 + n[1] * 2, -2 + n[2] * 2), 0, 0, 0, r, r, r, { decor: true, mat: 'neon', col: 0xe8b860, cell: 3 }, 6); }
    O(-24, 17.5, -2, 0.75, 0.75, 0.6, 9, paint(MOVE.hook, { cell: 3 })); glow(-24, 16.4, -2, 0xffe0a0, 9, 20);
    // Luftballons, festgebunden am Südtor der Burg: nehmen die ganz langen Sichtlinien
    for (const [x, y, z, r, col] of [[-15.4, 9.7, 14.8, 2.2, P.red], [-18.2, 12.2, 12.6, 1.9, P.yellow], [-12.2, 11.2, 17.2, 2, P.sky], [-12.8, 14.4, 12.6, 1.8, P.lime], [-9.4, 13, 9.6, 1.8, P.pink]]) { const T = at(x, y, z), q = [T(0, 1.12 * r, 0), T(0, -1.28 * r, 0)]; for (const [e, m] of [[0.78, 0.62], [0.3, 0.98], [-0.25, 0.94], [-0.8, 0.52]]) for (let i = 0; i < 9; i++) { const a = (i + (e > 0.5 || (e < 0 && e > -0.5) ? 0.5 : 0)) / 9 * TAU; q.push(T(Math.cos(a) * r * m, e * r * 1.1, Math.sin(a) * r * m)); } hull(q, paint(col, { foot: 'sand', cell: 4 })); O(x, y - 1.5 * r, z, 0.32, 0.08, 0.32 * r, 6, deco(col)); const w = spline([[x, y - 1.45 * r, z], [x + (-10.2 - x) * 0.45 + 0.5, y - 1.5 * r - (y - 1.5 * r - 5) * 0.45, z + (10.4 - z) * 0.4 + 0.4], [-10.2, 4.4, 10.4]], 5); for (let i = 0; i < 5; i++) rod(w[i], w[i + 1], 0.04, 0.04, 4, deco(P.paper, { thin: true, cell: 9 })); }
    // Modellflugzeug am Balken: Trittstein in der Luft und Sichtschutz zwischen Bett und Fort
    {
      const T = at(3.6, 8.9, 15.2, 172, 0, 5), f = paint(P.blue, { foot: 'wood', cell: 2.6 }), y = paint(P.yellow, { foot: 'wood', cell: 2.4 }), d = deco(P.red);
      rod(T(0, 1.3, -6.6), T(0, 1.2, 3.6), 0.5, 1.35, 10, f); rod(T(0, 1.2, 3.6), T(0, 1.2, 4.6), 1.35, 0.9, 10, paint(P.red, { cell: 2.6 })); rod(T(0, 1.2, 4.6), T(0, 1.2, 5.3), 0.42, 0.1, 7, deco(P.paper));
      box(T, -7.2, 0.55, 0.2, 7.2, 0.9, 3, y); for (const s of [-1, 1]) { rect(plane(T(s * 4.6, 0.9, 1.6), sub(T(1, 0, 0), T(0, 0, 0)), sub(T(0, 0, 1), T(0, 0, 0))), -0.5, -1.4, 0.5, 1.4, ink(P.paper), -0.03); flat(plane(T(s * 4.6, 0.55, 1.6), sub(T(1, 0, 0), T(0, 0, 0)), sub(T(0, 0, 1), T(0, 0, 0))), disc(0.95, 10), ink(P.red), 0.03); }
      box(T, -2.7, 1.35, -6.6, 2.7, 1.55, -5.1, y); slab((u, h, v) => T(v, h, u), [[-6.8, 1.5], [-4.6, 1.5], [-5.7, 4], [-6.9, 4]], -0.1, 0.1, d);
      hull([[-0.75, 2.2, -0.6], [0.75, 2.2, -0.6], [0.75, 2.2, 1.6], [-0.75, 2.2, 1.6], [-0.5, 3.1, -0.3], [0.5, 3.1, -0.3], [0.5, 3, 0.9], [-0.5, 3, 0.9]].map((p) => T(...p)), { ...deco(0xa8d4e4), mat: 'ice' }); for (const a of [25, 145, 265]) { const c = Math.cos(a * RAD), n = Math.sin(a * RAD); hull([[0, 0, 5], [c * 2.3 - n * 0.24, n * 2.3 + c * 0.24, 4.95], [c * 2.3 + n * 0.24, n * 2.3 - c * 0.24, 4.95], [0, 0, 4.85], [c * 2.3, n * 2.3, 4.85]].map(([u, h, v]) => T(u, 1.2 + h, v)), deco(P.oak)); }
      for (const s of [-1, 1]) { const p = T(s * 1.42, 1.5, -1.2); text('LUFTIKUS', ...p, 172 + s * 90, 3.6, 0.8, '#fff4d8'); } for (const p of [T(-5.6, 0.9, 1.6), T(5.6, 0.9, 1.6), T(0, 1.9, -4.4)]) rod(p, [4, TOP, 15.2], 0.035, 0.035, 4, deco(P.paper, { thin: true, cell: 12 }));
    }
    // Drachen mit Schleifenschwanz: hängt quer in der Blickachse zwischen Bett und Fort
    {
      const T = at(-8, 0, 24.2, 82, 0, 0), q = [[0, 5.2], [3.7, 10.6], [0, 13.9], [-3.7, 10.6]], c = [0, 10.6]; slab(T, q, -0.12, 0.12, paint(P.oak, { foot: 'wood', cell: 3 }));
      for (const s of [-1, 1]) { const F = front(T, s, 0.12); for (const [i, col] of [P.coral, P.yellow, P.teal, P.paper].entries()) { const a = q[i], b = q[(i + 1) % 4], e = (p) => [p[0] * 0.965 + c[0] * 0.035, p[1] * 0.965 + c[1] * 0.035]; flat(F, [c, e(a), e(b)].map(([u, h]) => [u * s, h]), ink(col, { cell: 4 }), 0.02); }
        stroke(F, [0, 5.5], [0, 13.6], 0.13, ink(P.oak, { cell: 5 }), 0.045); stroke(F, [-3.4, 10.6], [3.4, 10.6], 0.13, ink(P.oak, { cell: 5 }), 0.05); for (const u of [-1, 1]) { flat(F, disc(0.5, 9, u * 0.95, 11.35), ink(P.paper), 0.065); flat(F, disc(0.24, 7, u * 0.95 + 0.1, 11.3), ink(P.black), 0.08); } lines(F, [[-1.2, 9.5], [-0.6, 8.9], [0, 8.7], [0.6, 8.9], [1.2, 9.5]], 0.2, ink(P.black), 0.065); flat(F, [[-0.02, 8.7], [0.55, 8.86], [0.3, 8.1]], ink(P.pink), 0.085); }
      const w = spline([[-8, 5.3, 24.2], [-9.3, 4.6, 25.2], [-7.6, 4, 26.6], [-9, 3.5, 28], [-7.8, 3.3, 29.4]], 8); for (let i = 0; i < 8; i++) { rod(w[i], w[i + 1], 0.05, 0.05, 4, deco(P.paper, { thin: true, cell: 6 })); if (i % 2) { const [x, y, z] = w[i], d = unit([w[i + 1][0] - w[i][0], 0, w[i + 1][2] - w[i][2]]); for (const s of [-1, 1]) hull([-0.05, 0.05].flatMap((e) => [[x + e, y, z], [x + e - d[2] * 0.75 * s, y + 0.36, z + d[0] * 0.75 * s], [x + e - d[2] * 0.75 * s, y - 0.36, z + d[0] * 0.75 * s]]), deco([P.red, P.yellow, P.teal, P.pink][i >> 1])); } } rod([-8, 13.9, 24.2], [3.4, TOP, 24.6], 0.035, 0.035, 4, deco(P.paper, { thin: true, cell: 12 }));
    }
    // Wimpel an der Südwand
    { const W = wallAt(0, 0, 36.98, 180), p = [[-17, 23.4], [-24, 20.8], [-31, 22.6], [-38, 20.4], [-44.5, 23]], q = spline(p.map(([a, b]) => [a, b, 0]), 18); for (let i = 0; i < 18; i++) { const a = q[i], b = q[i + 1], m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; stroke(W, a, b, 0.1, ink(P.dark, { cell: 9 }), 0.06); flat(W, [[a[0] - 0.14, a[1]], [b[0] + 0.14, b[1]], [m[0], m[1] - 1.9]], ink([P.red, P.yellow, P.teal, P.pink, P.lime, P.blue][i % 6]), 0.04); } }
    // Stundenplan über dem Fort und Planetenposter über der Spielkiste
    {
      const F = wallAt(46, 16.7, 25, -90), o = (col) => ink(col, { cell: 5 }), T = (str, z, y, w, h, col = '#2c343b') => text(str, 45.9, y, z, -90, w, h, col), cw = 2.1, fach = { MATHE: 0x9fc4dc, SPORT: 0xf0b46a, FREI: 0xb9d58c, ZOCKEN: 0xf3d56e };
      rect(F, -5.8, -3.9, 5.8, 3.9, o(P.paper), 0.03); T('STUNDENPLAN', 25, 19.75, 6.6, 0.95, '#c8392b'); for (const [i, d] of ['MO', 'DI', 'MI', 'DO', 'FR'].entries()) scrawl(d, F.turn((i - 2) * cw, 2.05, 0), 0.44, { col: P.dark, d: 0.05, neat: true });
      [['MATHE', 'MATHE', 'SPORT', 'FREI', 'FREI'], ['SPORT', 'FREI', 'MATHE', 'SPORT', 'FREI'], null, ['ZOCKEN', 'ZOCKEN', 'ZOCKEN', 'ZOCKEN', 'ZOCKEN']].forEach((row, r) => { const b = 1.05 - r * 1.2; if (!row) { rect(F, -2.5 * cw + 0.06, b - 0.42, 2.5 * cw - 0.06, b + 0.42, o(0xe8755c), 0.045); T('GANZ GROSSE PAUSE', 25, 16.7 + b, 8.4, 0.62, '#fdf6e4'); } else row.forEach((n, i) => { const a = (i - 2) * cw; rect(F, a - cw / 2 + 0.06, b - 0.54, a + cw / 2 - 0.06, b + 0.54, o(fach[n]), 0.045); T(n, 25 + a, 16.7 + b, 1.7, 0.42); }); });
      for (const [a, b] of [[-4.2, 1.05], [-2.1, 1.05], [0, -0.15]]) for (const s of [-1, 1]) stroke(F, [a - 0.85, b - 0.4 * s], [a + 0.85, b + 0.4 * s], 0.13, o(P.red), 0.12 + s * 0.004); T('GENEHMIGT: TEDDY', 25, 13.35, 4.4, 0.42, '#7b3b5f');
      const G = wallAt(-46, 19.6, -22, 90), pl = (a, b, r, col, n = 10) => flat(G, disc(r, n, a, b), o(col), 0.055), L = (str, a, b, w, col = '#e9edf0') => text(str, -45.88, 19.6 + b, -22 - a, 90, w, 0.42, col);
      rect(G, -4.8, -3.5, 4.8, 3.5, o(0x1b2a4a), 0.03); flat(G, disc(2, 14, -4.6, 0).filter(([a]) => a > -4.8).concat([[-4.8, -2], [-4.8, 2]]).sort((p, q) => Math.atan2(p[1], p[0] + 4.6) - Math.atan2(q[1], q[0] + 4.6)), { decor: true, thin: true, mat: 'neon', col: 0xf2b33a, cell: 5 }, 0.055); pl(-1.7, 0.9, 0.4, 0xb9b0a2); pl(-0.6, -1, 0.62, 0xe08a4a); pl(0.9, 0.8, 0.72, 0x4f9ad0); flat(G, disc(0.34, 6, 1.1, 0.95), o(0x6fb05a), 0.07); pl(2.6, -1.1, 0.95, 0xd9a066); pl(3.9, 1.3, 0.5, 0x9a6fd0);
      stroke(G, [1.2, -1.45], [4, -0.75], 0.16, o(0xf0dcb0), 0.075); L('ERDE (HIER BETT)', 0.95, -0.25, 2.5); L('MATHE (UNBEWOHNT)', 2.3, -2.55, 3.4); L('TEDDY', 3.9, 2.15, 1.2); L('DAS WELTALL', 0.2, 2.85, 3.6, '#f3cf62');
    }
    // Kinderbild über dem Bilderbuch
    { const W = wallAt(0, 18.4, 36.98, 180); note(W, 20, 9, '', 1, { tape: false, rot: 0.6 }); const c = (col) => ink(col, { cell: 6 }), S = W.turn(0, 0, 0.6), circle = (a, b, r, col, n = 9, w2 = 0.24) => { for (let j = 0; j < n; j++) stroke(S, [a + Math.cos(j / n * TAU) * r, b + Math.sin(j / n * TAU) * r], [a + Math.cos((j + 1) / n * TAU) * r, b + Math.sin((j + 1) / n * TAU) * r], w2, c(col), 0.06 + (j % 2) * 0.004); };
      for (const [a, b] of [[-9.4, 4.1], [9.4, 4.1], [-9.4, -4.1], [9.4, -4.1]]) rect(S.turn(a, b, a * b > 0 ? -45 : 45), -0.9, -0.3, 0.9, 0.3, ink(P.tape), 0.05);
      circle(-7, 2, 1.1, P.yellow); for (let j = 0; j < 7; j++) { const a = j / 7 * TAU; stroke(S, [-7 + Math.cos(a) * 1.5, 2 + Math.sin(a) * 1.5], [-7 + Math.cos(a) * 2.1, 2 + Math.sin(a) * 2.1], 0.22, c(P.yellow), 0.06); }
      lines(S, [[-9.3, -3.4], [-5, -3.2], [0, -3.5], [5, -3.2], [9.3, -3.5]], 0.34, c(P.green), 0.06); lines(S, [[2.6, -3.2], [2.6, 0.2], [6.8, 0.2], [6.8, -3.2]], 0.26, c(P.blue), 0.065); lines(S, [[2.1, 0.1], [4.7, 2.5], [7.3, 0.1]], 0.28, c(P.red), 0.07); lines(S, [[4.2, -3.2], [4.2, -1.5], [5.2, -1.5], [5.2, -3.2]], 0.22, c(P.oak), 0.078);
      for (const [a, h, col] of [[-3.8, 3.1, P.plum], [-1.9, 2.5, P.coral], [0, 1.7, P.teal]]) { circle(a, -3.2 + h * 0.82, h * 0.15, col, 7, 0.18); stroke(S, [a, -3.2 + h * 0.66], [a, -3.2 + h * 0.32], 0.2, c(col), 0.065); stroke(S, [a, -3.2 + h * 0.32], [a - h * 0.17, -3.2], 0.2, c(col), 0.07); stroke(S, [a, -3.2 + h * 0.32], [a + h * 0.17, -3.2], 0.2, c(col), 0.075); stroke(S, [a - h * 0.26, -3.2 + h * 0.5], [a + h * 0.26, -3.2 + h * 0.58], 0.2, c(col), 0.08); } scrawl('WIR', S.turn(-1.9, 1.7, 4), 1.1, { d: 0.06, col: P.navy }); }
  }

  /* =================================================== Kleinkram ohne Kollision */
  {
    const crayon = (x, z, a, col, l = 3.2, y = 0) => { const c = Math.cos(a * RAD), s = Math.sin(a * RAD), P0 = [x, y + 0.26, z], q = (t) => [x + c * t, y + 0.26, z - s * t]; rod(P0, q(l), 0.25, 0.25, 6, deco(col)); rod(q(l), q(l + 0.55), 0.22, 0.06, 6, deco(col)); rod(q(l * 0.2), q(l * 0.75), 0.262, 0.262, 6, deco(P.paper, { cell: 4 })); };
    for (const a of [[-13, -29.4, 20, P.red], [2.6, -31, 70, P.blue], [-26.4, 24.6, 100, P.green, 2.6], [36.6, 15.4, 75, P.violet], [6.4, 24, 8, P.orange], [-3.6, 24.8, -14, P.teal], [27.4, -9, 35, P.pink], [-20, -12.6, -20, P.yellow]]) crayon(...a);
    for (const [x, z, r, c] of [[-34, -13.6, 0.5, P.sky], [-35.4, -12.2, 0.42, P.coral], [-1.6, -21.4, 0.5, P.lime], [0.4, -22.6, 0.4, P.yellow], [37.6, -11, 0.5, P.pink], [36.8, -9.6, 0.4, P.teal], [20.2, 16.2, 0.42, P.red], [-15, 25, 0.45, P.violet], [6.2, 15.4, 0.4, P.sky]]) ball(x, 0, z, r, c);
    // Knöpfe, Puzzleteile, Büroklammern
    for (const [x, z, c] of [[-24.6, -11.6, P.blue], [21.6, -12.4, P.coral], [33.6, 9.4, P.teal], [-31, 2.8, P.yellow], [1.4, 15.6, P.pink]]) { O(x, 0, z, 0.8, 0.72, 0.16, 10, deco(c)); for (const [a, b] of [[-0.2, -0.2], [0.2, 0.2], [0.2, -0.2], [-0.2, 0.2]]) flat(floorAt(x, 0.16, z), disc(0.1, 5, a, b), ink(P.dark), 0.02); }
    for (const [x, z, a, c] of [[-24.4, 9.6, 20, P.teal], [-23, 11.6, 50, P.lime], [36.8, 12, 10, P.coral], [-2.6, 14.6, 33, P.blue]]) { const F = floorAt(x, 0, z, a), o = ink(c); rect(F, -0.8, -0.8, 0.8, 0.8, o, 0.09); flat(F, disc(0.32, 7, 1.02, 0), o, 0.095); flat(F, disc(0.32, 7, 0, 1.02), o, 0.095); flat(F, disc(0.28, 7, -0.62, 0), ink(0x8b7050), 0.105); }
    // Papierflieger
    for (const [x, y, z, a, p] of [[12, 21.5, -20, 40, 8], [-14, 24, 16, 200, -6], [26, 0.5, 18.8, 120, 0]]) { const T = at(x, y, z, a, p); hull([T(0, 0, 2), T(-1.3, 0.35, -1.5), T(0, 0.12, -1.5), T(0, 0.02, -1.5)], deco(P.paper)); hull([T(0, 0, 2), T(1.3, 0.35, -1.5), T(0, 0.12, -1.5), T(0, 0.02, -1.5)], deco(P.paper)); hull([T(0, 0, 2), T(0, 0.12, -1.5), T(0, -0.6, -1.4), T(0.07, 0.05, -1.5)], deco(0xd9d2c0)); }
  }

  /* ============================================================== Startpunkte */
  const S = (x, y, z, tx = 0, tz = 0) => spawn(x, y, z, tx, tz);
  S(-30.6, 0, 31.4, -28.4, 5); S(-40.4, 0, -26.4, -20, -24); S(-24.6, 0, -34.2, -10, -12); S(3.8, 0, -34, 2, -10); S(28.4, 0, -35, 28.4, 0); S(42, DECK, -34.4, 40, 0); S(42, 0, 2.6, 20, 6); S(25, 0, 32.4, 0, 30); S(38.6, 0, 31.4, 39.8, 5); S(-12.4, 0, 34.6, 10, 34.6);
  S(-17.6, 0, 1.8, 0, 1); S(-36, BED, 17, 0, 0); S(2, 0, 14, 21.4, 18.8); S(37.4, 0, -12.4, 20, 0); S(29.6, FORT, 34.6, 0, 0); S(26.6, DESK, -32.4, 0, 6); S(-36.4, 0, -7.6, 0, -4);

  /* =============================================================== Umgebung */
  // Garten in echter Größe: 1 Meter sind auch draußen 20 Einheiten
  const garten = (r) => {
    const o = { box: [], cone: [], ico: [], cyl: [] };
    for (let i = 0; i < 64; i++) { o.box.push({ p: [-215, 3, -320 + i * 10], s: [2, 24 + (i % 2) * 2, 8.4], c: [0.80, 0.74, 0.62], haze: 0.06 }); } o.box.push({ p: [-217, 6, 0], s: [2, 3, 640], c: [0.62, 0.55, 0.45], haze: 0.06 });
    for (let i = 0; i < 44; i++) { const a = i / 44 * TAU + r(-0.06, 0.06), d = r(290, 560), h = r(110, 190), x = Math.cos(a) * d, z = Math.sin(a) * d, hz = 0.06 + (d - 290) / 270 * 0.2, g = [0.15 + r(0.1), 0.38 + r(0.12), 0.12]; o.cyl.push({ p: [x, h * 0.2 - 9, z], s: [h * 0.07, h * 0.5, h * 0.07], c: [0.34, 0.23, 0.15], haze: hz }); for (const [u, v, w, s] of [[0, 0.62, 0, 0.62], [0.2, 0.5, 0.12, 0.44], [-0.18, 0.54, -0.14, 0.46]]) o.ico.push({ p: [x + u * h, v * h - 9, z + w * h], s: [s * h, s * h * 0.86, s * h], ry: r(6), c: g.map((q) => q * r(0.88, 1.12)), haze: hz }); }
    for (const [x, z, ry, c] of [[-560, 130, 0.2, [0.92, 0.84, 0.70]], [-600, -190, -0.15, [0.84, 0.88, 0.90]], [420, -430, 0.8, [0.93, 0.86, 0.74]], [-60, 640, 0.1, [0.90, 0.80, 0.66]]]) { o.box.push({ p: [x, 50, z], s: [150, 120, 190], ry, c, haze: 0.2 }); o.cone.push({ p: [x, 146, z], s: [290, 76, 300], ry: ry + 0.785, c: [0.66, 0.26, 0.17], haze: 0.2 }); const s = [Math.cos(ry), -Math.sin(ry)], f = [Math.sin(ry), Math.cos(ry)]; for (const [u, h] of [[-55, 25], [0, 25], [55, 25], [-55, 75], [0, 75], [55, 75]]) o.box.push({ p: [x + s[0] * 76 + f[0] * u, h, z + s[1] * 76 + f[1] * u], s: [2, 26, 24], ry, c: [0.32, 0.44, 0.55], haze: 0.16 }); }
    for (let i = 0; i < 26; i++) { const z = -230 + i * 18 + r(-5, 5); o.ico.push({ p: [-198 + r(-6, 6), -5, z], s: [22, 20 + r(10), 20], ry: r(6), c: [0.20, 0.42 + r(0.1), 0.16], haze: 0.03 }); if (i % 3 === 0) o.ico.push({ p: [-188, 6, z], s: [7, 7, 7], c: [[0.95, 0.42, 0.45], [0.98, 0.80, 0.25], [0.92, 0.92, 0.95]][(i / 3) % 3 | 0], haze: 0.02 }); }
    return o;
  };
  // Der Zug auf dem Wandbord: Lok und vier Waggons mit festem Abstand
  const runde = []; { const X0 = 44.85, Z0 = 35.85, q = 2.1; for (const [cx, cz, a0] of [[X0 - q, -Z0 + q, -90], [X0 - q, Z0 - q, 0], [-X0 + q, Z0 - q, 90], [-X0 + q, -Z0 + q, 180]]) for (const a of [0, 30, 60, 90]) runde.push([cx + Math.cos((a0 + a) * RAD) * q, RAIL, cz + Math.sin((a0 + a) * RAD) * q]); }
  const lang = []; runde.forEach((p, i) => { const n = runde[(i + 1) % runde.length], l = Math.hypot(n[0] - p[0], n[2] - p[2]), m = l > 6 ? Math.round(l / 7) : 1; for (let j = 0; j < m; j++) lang.push([p[0] + (n[0] - p[0]) * j / m, RAIL, p[2] + (n[2] - p[2]) * j / m]); });
  const rad = (z) => [-0.68, 0.68].map((x) => ({ p: [x, 0.42, z], s: [0.84, 0.22, 0.84], rz: Math.PI / 2, c: [0.10, 0.10, 0.12], haze: 0 })), teil = (p, s, c, o) => ({ p, s, c, haze: 0, ...o }), lok = { box: [teil([0, 1.15, 1.1], [1.55, 1, 1.4], [0.12, 0.30, 0.62]), teil([0, 2.1, 1.1], [1.45, 1.1, 1.2], [0.12, 0.30, 0.62]), teil([0, 2.78, 1.1], [1.9, 0.22, 1.7], [0.80, 0.14, 0.09]), teil([0, 0.62, 0], [1.3, 0.3, 3.4], [0.10, 0.10, 0.12])], cyl: [teil([0, 1.4, -0.6], [1.25, 2.2, 1.25], [0.80, 0.14, 0.09], { rx: Math.PI / 2 }), teil([0, 2.35, -1.2], [0.5, 1.1, 0.5], [0.10, 0.10, 0.12]), teil([0, 2.95, -1.2], [0.8, 0.25, 0.8], [0.95, 0.62, 0.10]), ...rad(-1), ...rad(0.1), ...rad(1.2)] };
  const wagen = (c, d) => ({ box: [teil([0, 1.2, 0], [1.6, 0.9, 2.9], c), teil([0, 0.62, 0], [0.5, 0.2, 3.6], [0.10, 0.10, 0.12])], cyl: [...rad(-0.9), ...rad(0.9)], ico: [[-0.35, -0.8], [0.35, -0.2], [-0.2, 0.6], [0.3, 0.95]].map(([x, z], i) => teil([x, 1.85, z], [0.95, 0.95, 0.95], d[i % d.length])) }), BUNT = [[0.95, 0.62, 0.10], [0.85, 0.25, 0.40], [0.20, 0.60, 0.75], [0.45, 0.68, 0.18]];
  const zug = [lok, wagen([0.95, 0.62, 0.10], BUNT.slice(1)), wagen([0.10, 0.45, 0.42], BUNT), wagen([0.80, 0.14, 0.09], BUNT.slice(0, 3)), wagen([0.36, 0.60, 0.18], BUNT)].map((parts, i) => ({ parts, path: lang, closed: true, speed: 4.5, phase: 0.97 - i * 3.85 / 319, ...(i ? {} : { sound: 'amb.train' }) }));
  // Verfolgungsjagd rund ums Rathaus: vorn der Keksdieb mit der Beute auf dem Dach, dahinter die Polizei. Kniehoch und ohne Kollision
  const jagd = [[11.4, -2.4], [11.4, 0.4], [11.9, 3.4], [13.3, 6.2], [14.9, 8.4], [17.4, 9.1], [21, 9.1], [24.6, 9.1], [26.6, 7.6], [27, 4.6], [27, 1], [26.9, -2.4], [25.8, -4.6], [23.4, -5.05], [20.4, -4.9], [17, -4.1], [13.6, -3.6]].map(([x, z]) => [x, 0.07, z]);
  const flitzer = (c, box, cyl) => ({ box: [teil([0, 0.46, 0], [1.06, 0.36, 2.1], c), teil([0, 0.8, 0.14], [0.86, 0.36, 1], [0.10, 0.17, 0.22]), teil([0, 1.01, 0.14], [0.9, 0.06, 1.04], c), ...box], cyl: [...[-0.5, 0.5].flatMap((x) => [-0.66, 0.68].map((z) => teil([x, 0.24, z], [0.48, 0.2, 0.48], [0.06, 0.06, 0.07], { rz: Math.PI / 2 }))), ...cyl] });
  const dieb = flitzer([0.80, 0.14, 0.09], [], [teil([0, 1.17, 0.14], [1.3, 0.22, 1.3], [0.60, 0.36, 0.15]), ...[[0.3, 0.2], [-0.32, 0.36], [0.02, -0.12], [-0.28, -0.18], [0.36, -0.22], [0.06, 0.52]].map(([x, z]) => teil([x, 1.29, z], [0.24, 0.05, 0.24], [0.12, 0.05, 0.03]))]);
  const wache = flitzer([0.86, 0.87, 0.90], [teil([0, 0.46, 0.1], [1.08, 0.37, 0.8], [0.08, 0.22, 0.62]), teil([-0.24, 1.1, 0.1], [0.36, 0.14, 0.24], [0.12, 0.42, 1.9]), teil([0.24, 1.1, 0.1], [0.36, 0.14, 0.24], [0.12, 0.42, 1.9])], []);
  const autos = [dieb, wache].map((parts, i) => ({ parts, path: jagd, closed: true, speed: 7.5, phase: 0.5 - i * 0.085, sound: 'amb.car' }));

  return {
    id: 'kinderzimmer', name: 'Kinderzimmer', mode: 'ffa', solids: k.solids, decor: k.decor, labels: k.labels, pads: k.pads, boosts: k.boosts, lamps: k.lamps, spawns: k.spawns, rings: ringsAt(k.spawns, [[9, 0, 0], [-41, 0, -26], [-38, 0, 31], [41, 0, 30], [-4, 0, 33], [32, 0, -18], [-26, 0, -2], [-42, 9.2, 11], [-17, 0, -33], [39, 0, 6], [10, 0, -22], [20, 0, 29]]),
    sounds: [{ name: 'amb.snore', at: [-36.4, 1.5, 28.6] }, { name: 'amb.flies', at: [33.3, 2.6, 33.8] }, { name: 'amb.box', at: [4, 20.5, 2] }, { name: 'amb.clock', at: [-25, 9.3, 34.2] }, { name: 'amb.neon', at: [-21.4, 10, 34.7] }, { name: 'amb.motor', at: [15.5, 15.4, -26.2] }, { name: 'amb.fan', at: [24.4, 3.8, -30.2] }, { name: 'amb.brook', at: [43, 16.5, -16.3] }], // Spieluhr am Mobile, Wecker, Pilzlampe, Rennbahn, Rechner, Aquarium
    life: { birds: { n: 8, size: 2.4, body: 0xc2dc48, wing: 0x3fa556, tip: 0x24406e, beak: 0xf2a33c } }, // Wellensittiche, aus Spielzeugsicht riesig
    killY: -6, min: [-47, -1, -38], max: [47, 30, 38], sun: [-0.68, 0.74, 0.17], light: { sun: [2.45, 1.98, 1.36], zenith: [0.48, 0.66, 0.92], horizon: [1.06, 0.96, 0.82], sea: [0.46, 0.42, 0.36], deep: [0.10, 0.36, 0.78] },
    water: null, far: 'none', menu: { at: [0, 11, 1], r: 20, up: 8 },
    podium: { yaw: Math.PI - 0.3, at: [[-14, 5.3, -6.1], [-15.56, 4.62, -6.1], [-12.44, 4.52, -6.1]], far: 5.6, low: 0.4, look: 1.35 },
    env: {
      far: garten, haze: [0.90, 0.84, 0.72], bounce: [0.52, 0.49, 0.45], sky: { top: [0.10, 0.38, 0.82], horizon: [0.96, 0.86, 0.70], glow: [1.05, 0.76, 0.42], glowAmount: 0.42 }, clouds: { count: 30, near: 260, far: 640, y: [90, 430], size: 1.5 },
      ground: { y: -9, color: [0.22, 0.42, 0.13], radius: 1100 }, particles: { count: 300, size: 0.05, color: [1, 0.93, 0.74], fall: 0.12, wind: [0.16, 0.05], sway: 0.55, box: 26, alpha: 0.6 }, movers: [...zug, ...autos],
    },
  };
}

export const routes = [
  // Speed-Linie: Schreibtisch -> Rennbahn -> Bett -> Trampolin -> Bilderbuch -> Fort -> Balkon -> Lexikon -> Schacht -> Schreibtisch
  { name: 'Speed 1: Rennbahn aufs Bett', skill: 'normal', speed: 13, slide: true, from: [30, 15, -30], via: [[17.5, 15.5, -26.6], [5, 12.8, -24.4], [-12, 5.8, -21.4], [-26.5, 4.8, -17.6], [-31.8, 6.6, -7.8], [-31.8, 8.2, 0.6]], to: [-32, 9.2, 14], r: 4, tmax: 12 },
  { name: 'Speed 2: Trampolin und Surfen', skill: 'normal', speed: 13, from: [-33, 9.2, 13], via: [[-33.4, 9.3, 24.5, 1.4], [-8, 9.4, 33, 4], [10, 7, 31.4, 5]], to: [27, 6.5, 29], r: 4, tmax: 8 },
  { name: 'Speed 3: Fortdach zum Balkon', skill: 'normal', speed: 13, from: [24, 6.5, 30], via: [[33, 6.5, 26], [39.5, 6.5, 18.6]], to: [41, 7, 8], r: 3, tmax: 6 },
  { name: 'Speed 4: Wandlauf am Lexikon und hoch', skill: 'normal', speed: 13, from: [40.6, 7, 9], via: [[38.9, 8.5, -2], [38.9, 9, -12], [37.5, 11, -22], [37.5, 13.5, -29], [32.6, 15, -30.2]], to: [26, 15, -29.4], r: 2.6, tmax: 9 },
  { name: 'Speed 5: Schreibtisch zur Rennbahn', skill: 'normal', speed: 13, from: [34, 15, -30], via: [[22, 15, -28]], to: [15, 15.5, -26.2], r: 2.6, tmax: 5 },
  // Hüpfen
  { name: 'Hop: H, O, P bis zur Schublade', skill: 'easy', from: [-9.5, 0, -13.6], via: [[-2, 1.9, -12.5, 1.6], [5.6, 1.9, -12.5, 1.6], [13.2, 1.9, -12.6, 1.6]], to: [17.5, 2.7, -17], r: 2, tmax: 8 },
  { name: 'Hop: Waggons bis aufs Fort', skill: 'easy', from: [-12.8, 1.3, 19.4], via: [[-5.2, 1.6, 19.5, 1.7], [1.8, 1.6, 19.5, 1.7], [8.8, 1.6, 19.7, 1.7], [15.8, 2.3, 22.8, 2]], to: [24.5, 6.5, 24], r: 2.5, tmax: 9 },
  // Wandläufe
  { name: 'Wandlauf: Bettkante zum Nachttisch', skill: 'easy', from: [-25, 0, -4], via: [[-25.7, 1.6, 3, 1.6], [-26.6, 4, 12, 2.4], [-26.4, 4, 21, 3]], to: [-23, 7.4, 30.4], r: 3, tmax: 9 },
  { name: 'Wandlauf: vom Schreibtisch zum Balkon', skill: 'easy', from: [34.6, 15, -28], via: [[37.4, 13, -22, 3], [39, 10, -12, 3], [39, 8.6, -3, 3]], to: [41.4, 7, 5], r: 3, tmax: 7 },
  // Walljumps
  { name: 'Walljump: Burgtor hoch', skill: 'easy', from: [-4, 0, 0.2], via: [[-8.6, 3, 0.2], [-8.6, 6, 0.2]], to: [-8.6, 8.4, 3.6], r: 1.8, tmax: 8 },
  { name: 'Walljump: Schacht am Regal', skill: 'easy', from: [37.5, 0, -22], via: [[37.5, 5, -28], [37.5, 10, -28]], to: [42, 14, -28], r: 2.6, tmax: 9 },
  // Rutschhänge mit Absprung
  { name: 'Slide: Feuerwehrleiter ins Fort', skill: 'easy', slide: true, from: [23.3, 15, -27.4], via: [[23.3, 9.6, -14, 1.6], [23.3, 3.4, -2.4, 1.6], [24, 3.2, 5, 2]], to: [27, 0, 24], r: 2.6, tmax: 9 },
  { name: 'Slide: Bettdecke auf den Waggon', skill: 'easy', slide: true, from: [-33, 9.2, 19.4], via: [[-26, 8.4, 19.4, 2], [-13.4, 1.8, 19.4, 2]], to: [1.8, 1.6, 19.5], r: 2, tmax: 7 },
  // Haken
  { name: 'Haken: Roter Stift zum Schreibtisch', skill: 'easy', from: [31, 0, -8], via: [[31.6, 14, -21, 5]], to: [30, 15, -28], r: 3, hooks: [[32.9, 25, -25.6]], tmax: 7 },
  { name: 'Haken: Mobile von der Burg zur Feuerwehr', skill: 'easy', from: [-8.6, 8.4, 3.6], via: [[4, 13, 2, 5]], to: [23.3, 3.2, 0], r: 3, hooks: [[4, 15.9, 2]], tmax: 7 },
  { name: 'Haken: Mondlampe von der Kiste zur Burg', skill: 'normal', from: [-38, 7, -23], via: [[-26, 13, -5, 5]], to: [-14, 0, 2], r: 4, hooks: [[-24.3, 17.6, -2.5]], tmax: 7 },
  // Mittelstockwerk: vom Schreibtisch über den Bus aufs Rathaus
  { name: 'Klotzstadt: Leiter, Bus, Rathaus', skill: 'normal', slide: true, from: [23.3, 15, -27.4], via: [[23.3, 10.4, -15.8, 1.6], [16.4, 6.5, -7.8, 3]], to: [6.4, 9, 1], r: 3, tmax: 8 },
  // Hochkommen für alle
  { name: 'Aufstieg: Schubladen', skill: 'easy', from: [17.5, 0, -11], via: [[17.5, 2.7, -16.4, 1.2], [17.5, 5.2, -18.2, 1.2], [17.5, 7.7, -20, 1.2], [17.5, 10.2, -21.8, 1.2], [17.5, 12.7, -23.6, 1.2]], to: [19.4, 15, -30.6], r: 2, tmax: 14 },
  { name: 'Aufstieg: Dino aufs Fort', skill: 'easy', from: [16.5, 0, 16.4], via: [[20, 0.5, 12.9, 1.4], [27, 5, 12.9, 1.4], [32, 5.4, 13, 1.4]], to: [36.4, 6.5, 21], r: 2.6, tmax: 9 },
  { name: 'Aufstieg: Raketenplatte aufs Regal', skill: 'easy', from: [30, 0, -1], via: [[35.1, 0.2, 1.6, 1.2]], to: [41.6, 14, -3.4], r: 3, tmax: 7 },
  { name: 'Aufstieg: Balkon aufs Regal', skill: 'easy', from: [41, 7, 4], via: [[44.6, 9.4, 11.4, 1.2], [44.6, 11.6, 8.4, 1.2]], to: [43, 14, 2.6], r: 2.6, tmax: 9 },
  { name: 'Aufstieg: Brücke aufs Rathaus', skill: 'easy', from: [-6, 4.2, 7.6], via: [[2, 4.2, 7, 1], [4.1, 6.5, 4.8, 1.2]], to: [6.6, 9, 1.4], r: 2.4, tmax: 8 },
  { name: 'Lineal: Sprung zur Burg', skill: 'easy', from: [25.8, 15, -30], via: [[25.8, 15.2, -21.6, 0.7]], to: [-12, 0, 1.6], r: 6, tmax: 7 },
];
