// „Nachtschicht“: die Dächer einer verspielten Großstadt, halb vier Uhr nachts. Oben Neon und Wassertanks, unten der Nachtmarkt,
// dazwischen eine Hochbahn und in der Mitte eine goldene Winkekatze.
//
// x nach Osten, z nach Süden, Straße auf y = 0. Runde (Speed-Linie, gut 200 m): Ausfahrt vom Parkhaus -> Schanze -> LED-Kurve auf dem
// Bahnhof -> Zugdach -> LED-Kurve Süd -> Surfen auf dem Dach der Passage -> Landung auf dem Markt -> Auffahrt hoch zum Parkhaus.
import { createMapKit, MOVE, ringsAt } from './kit.js';

export function buildMap() {
  const k = createMapKit(5);
  const { B, R, X, O, beam, hull, ramp, blob, text, clip, skywall, spawn, pad, rnd } = k;

  const P = {
    street: 0x565a72, walk: 0x7c7a92, plaza: 0x85728a, park: 0x8f8a99, steel: 0x7c86a0, dark: 0x2a2c40, black: 0x181a28, cream: 0xe6d9bd,
    violet: 0x7a4796, pink: 0xf0418f, blue: 0x3f63a4, teal: 0x2f8a90, red: 0xb03f3c, gold: 0xe0a52e, navy: 0x46508c, wine: 0x94304f, green: 0x3f8a62, plum: 0x7d5470, peach: 0xc07a52,
    roof: 0x6b6f8c, yellow: MOVE.slide, orange: MOVE.hop, warm: 0xffa24a, cyan: 0x39d5ff, wood: 0xa07048,
  };
  const paint = (col, o) => ({ mat: 'plain', col, cell: 1.6, ...o }), deco = (col, o) => ({ decor: true, mat: 'plain', col, cell: 3, ...o });

  /* ================================================================ Helfer */
  // Zerlegt ein Raster in Rechtecke, erst lang in Richtung i, dann in Richtung j. streng: nur stapeln, was genau gleich breit ist
  const tile = (n, m, get, streng = false) => {
    const g = Array.from({ length: n * m }, (_, q) => get(q % n, Math.floor(q / n))), out = [];
    for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) {
      if (!g[j * n + i]) continue;
      let a = i + 1, b = j + 1; while (a < n && g[j * n + a]) a++;
      while (b < m && g.slice(b * n + i, b * n + a).every((v) => v) && !(streng && (i > 0 && g[b * n + i - 1] || a < n && g[b * n + a]))) b++;
      for (let y = j; y < b; y++) g.fill(false, y * n + i, y * n + a);
      out.push([i, j, a, b]);
    }
    return out;
  };
  const flip = (L) => L.map(([j, i, b, a]) => [i, j, a, b]);
  // Boden: Rechtecke zusammenfassen, 'loch' lässt frei
  const pour = (floors, base, o) => {
    const cut = (a, b) => [...new Set(floors.flatMap((f) => [f[a], f[b]]))].sort((p, q) => p - q), xs = cut(0, 2), zs = cut(1, 3), W = xs.length - 1, H = zs.length - 1;
    const at = (i, j) => { const x = (xs[i] + xs[i + 1]) / 2, z = (zs[j] + zs[j + 1]) / 2; let m = false; for (const f of floors) if (x > f[0] && x < f[2] && z > f[1] && z < f[3]) m = f[4] !== 'loch'; return m; };
    const one = tile(W, H, at), two = flip(tile(H, W, (j, i) => at(i, j)));
    for (const [i, j, a, b] of one.length < two.length ? one : two) B(xs[i], base, zs[j], xs[a], 0, zs[b], o);
  };
  // Belag: 2 cm dick, ohne Kollision, verdeckt den Boden darunter
  const lay = (x0, z0, x1, z1, mat, col, o) => B(x0, 0, z0, x1, 0.02, z1, { decor: true, mat, mats: [mat, mat, 'plain', 'plain', 'plain', 'plain'], col, cell: 1.4, ...o });
  // Wand mit Öffnungen, auch übereinander. axis 'x': läuft entlang x, steht auf z = p..p+t. holes: [[von, bis, unten, oben], ...]
  const wall = (axis, p, t, a, b, y0, y1, holes, o) => {
    const cut = (L) => [...new Set(L)].sort((q, r) => q - r), us = cut([a, b, ...holes.flatMap((h) => [h[0], h[1]])]), vs = cut([y0, y1, ...holes.flatMap((h) => [h[2], h[3]])]), W = us.length - 1, H = vs.length - 1;
    const at = (i, j) => { const u = (us[i] + us[i + 1]) / 2, v = (vs[j] + vs[j + 1]) / 2; return !holes.some((h) => u > h[0] && u < h[1] && v > h[2] && v < h[3]); };
    const best = [tile(W, H, at), tile(W, H, at, true), flip(tile(H, W, (j, i) => at(i, j))), flip(tile(H, W, (j, i) => at(i, j), true))].sort((q, r) => q.length - r.length)[0];
    for (const [i, j, c, d] of best) if (axis === 'x') B(us[i], vs[j], p, us[c], vs[d], p + t, o); else B(p, vs[j], us[i], p + t, vs[d], us[c], o);
  };
  // Vier Außenwände eines Raums (n, s, e, w = Öffnungen je Seite)
  const shell = (x0, z0, x1, z1, y0, y1, { n = [], s = [], e = [], w = [], t = 0.4, skip = '' }, o) => {
    if (!skip.includes('n')) wall('x', z0, t, x0, x1, y0, y1, n, o); if (!skip.includes('s')) wall('x', z1 - t, t, x0, x1, y0, y1, s, o);
    const a = skip.includes('n') ? z0 : z0 + t, b = skip.includes('s') ? z1 : z1 - t; // fehlt die Querwand, läuft die Seitenwand bis zum Rand
    if (!skip.includes('w')) wall('z', x0, t, a, b, y0, y1, w, o); if (!skip.includes('e')) wall('z', x1 - t, t, a, b, y0, y1, e, o);
  };
  // Block mit rechteckigem Schacht [x0, z0, x1, z1], innen glatt. Der Schacht darf bis an den Rand gehen
  const holed = (x0, z0, x1, z1, y0, y1, [a, c, b, d], o) => {
    const m = o.mats, w = (i) => m && { ...o, mats: m.map((v, j) => (j === i ? 'plain' : v)) };
    if (c > z0) B(x0, y0, z0, x1, y1, c, w(4) || o); if (d < z1) B(x0, y0, d, x1, y1, z1, w(2) || o); if (a > x0) B(x0, y0, c, a, y1, d, w(3) || o); if (b < x1) B(b, y0, c, x1, y1, d, w(5) || o);
  };
  // Obergeschosse: massiv mit Fenstern, auf Wunsch mit Schacht
  const upper = (x0, z0, x1, z1, y0, y1, col, hole, o) => { const m = { mat: 'windows', mats: ['plain', 'concrete', 'windows', 'windows', 'windows', 'windows'], col, cell: 1.7, ...o }; if (hole) holed(x0, z0, x1, z1, y0, y1, hole, m); else B(x0, y0, z0, x1, y1, z1, m); };
  // Pfeile in Laufrichtung (dx, dz), auch auf schrägen Wänden
  const pointed = (b, dx, dz, glow = false) => {
    const A = glow ? 'glowArrow' : 'arrow', Z = A + 'Back'; b.dir = Math.atan2(-dz, dx) * 180 / Math.PI;
    b.mats = b.normals.map((n) => { if (n[1] > 0.95) return glow ? A : null; if (Math.abs(n[1]) > 0.5) return null; const s = n[2] * dx - n[0] * dz; return s > 0.5 ? A : s < -0.5 ? Z : null; });
    return b;
  };
  const DIR = { n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0] };
  const RUN = { mat: 'plain', col: MOVE.wallrun, foot: 'metal', cell: 1.2 };
  // Treppe: laufen tust du auf einer unsichtbaren Schräge, die Stufen sind nur Optik. full = Stufen bis zum Boden
  const flight = (x0, z0, x1, z1, y0, y1, to, { col = P.steel, n = Math.round((y1 - y0) / 0.32), full = false, base = y0, mat = 'plain' } = {}) => {
    const g = 0.03, ns = to === 'n' || to === 's';
    ramp(ns ? x0 + g : to === 'w' ? x0 + g : x0, ns ? (to === 'n' ? z0 + g : z0) : z0 + g, ns ? x1 - g : to === 'e' ? x1 - g : x1, ns ? (to === 's' ? z1 - g : z1) : z1 - g, y0, y1, to, full ? { base: base - 0.2 } : { thick: 0.1 }).clip = true;
    for (let i = 0; i < n; i++) {
      const a = i / n, b = (i + 1) / n, y = y0 + (y1 - y0) * (i + 0.5) / n, lo = full ? base - 0.05 : y - (y1 - y0) / n - 0.01;
      const [ax, az, bx, bz] = to === 'n' ? [x0, z1 - (z1 - z0) * b, x1, z1 - (z1 - z0) * a] : to === 's' ? [x0, z0 + (z1 - z0) * a, x1, z0 + (z1 - z0) * b] : to === 'e' ? [x0 + (x1 - x0) * a, z0, x0 + (x1 - x0) * b, z1] : [x1 - (x1 - x0) * b, z0, x1 - (x1 - x0) * a, z1];
      B(ax, lo, az, bx, y, bz, deco(col, { mat }));
    }
  };
  // Viertelkreis aus LED-Wänden: Mitte (cx, cz), Radius r, Winkel a0 -> a0 + 90 Grad im Uhrzeigersinn (0 = Norden)
  const ledCurve = (cx, cz, r, a0, y0, y1, n = 4) => {
    for (let i = 0; i < n; i++) {
      const f = (a, q) => [cx + Math.sin(a) * q, cz - Math.cos(a) * q], a = a0 + i * Math.PI / 8, b = a + Math.PI / 8, q = [f(a, r), f(b, r), f(b, r + 0.35), f(a, r + 0.35)];
      pointed(hull([...q.map(([x, z]) => [x, y0, z]), ...q.map(([x, z]) => [x, y1, z])], RUN), Math.cos((a + b) / 2), Math.sin((a + b) / 2), true);
    }
  };

  /* --- Leuchten, Schilder, Kleinkram */
  const INK = '#1b1230', HELL = '#fdf3df', NE = { gelb: 0xffa51c, rot: 0xff3a26, pink: 0xff2f86, blau: 0x2f6bff, cyan: 0x18c4ff, gruen: 0x2fdc7c, lila: 0x9a4dff, warm: 0xff8f3a };
  const props = { box: [], ico: [], cyl: [], cone: [] }, movers = [];
  const lin = (c, g = 1) => [16, 8, 0].map((q) => +((((c >> q) & 255) / 255) ** 2.2 * g).toFixed(3));
  // Kleinteil aus env.props: keine Kollision, kein Schatten, kein gebackenes Licht. g > 3 leuchtet
  const mini = (kind, p, size, col, g = 1.6, ry = 0, rx = 0, rz = 0) => props[kind].push({ p, s: size, ry, rx, rz, c: lin(col, g), haze: 0 });
  const glow = (x, y, z, col, power = 5, reach = 11) => k.lamps.push({ x, y, z, col, power, reach }); // Licht ohne sichtbare Lampe
  // Leuchtleiste. f = Seiten, die leuchten (o oben, u unten, n, e, s, w)
  const tube = (x0, y0, z0, x1, y1, z1, col, f = 'nesw', power = 1, o = {}) => { const b = B(x0, y0, z0, x1, y1, z1, { decor: true, thin: true, mat: 'plain', mats: [...'uonesw'].map((c) => (f.includes(c) ? 'neon' : 'plain')), col, cell: 9, ...o }); b.power = power; return b; };
  // Druckschrift aus Stäbchen (env.props), denn die Schilder-Textur fasst nur gut 900 Zeichen. Raster 4 × 6: [x0, y0, x1, y1, ...] je Strich
  const F = {
    A: '0006 0646 4640 0343', B: '0006 0636 3633 0343 4340 4000', C: '4606 0600 0040', D: '0006 0636 3645 4541 4130 3000', E: '0006 0646 0333 0040', F: '0006 0646 0333', G: '4606 0600 0040 4043 4323', H: '0006 4046 0343', I: '0006',
    J: '4640 4000 0002', K: '0006 0346 0340', L: '0006 0040', M: '0006 0623 2346 4640', N: '0006 0640 4046', O: '0006 0646 4640 4000', P: '0006 0646 4643 4303', Q: '0006 0646 4640 4000 3151', R: '0006 0646 4643 4303 1340', S: '4606 0603 0343 4340 4000', T: '0646 2620',
    U: '0600 0040 4046', V: '0620 2046', W: '0610 1024 2430 3046', X: '0046 0640', Y: '0623 4623 2320', Z: '0646 4600 0040', Ä: '0005 0545 4540 0343 1617 3637', Ö: '0005 0545 4540 4000 1617 3637', Ü: '0500 0040 4045 1617 3637',
    0: '0006 0646 4640 4000', 1: '0526 2620', 2: '0646 4643 4303 0300 0040', 3: '0646 4640 4000 1343', 4: '0603 0343 4640', 5: '4606 0603 0343 4340 4000', 6: '4606 0600 0040 4043 4303', 7: '0646 4610', 8: '0006 0646 4640 4000 0343', 9: '4640 0646 0603 0343 4000',
    '.': '0001', ',': '0100', ':': '0102 0405', '!': '0001 0206', '?': '0646 4643 4323 2322 2021', '-': '0333', '·': '0304', '+': '0343 2125', '€': '4616 1610 1040 0232 0434', '=': '0242 0444', '&': '0006 0636 3633 0343 0040 4002', '’': '0506', '(': '1605 0501 0110', ')': '0615 1511 1100', '>': '0543 4301', ' ': '',
  };
  const FW = { I: 0, '.': 0, ',': 0, ':': 0, '!': 0, '·': 0, '’': 0, ' ': 1.4, '-': 3, '(': 1, ')': 1 }, FS = Object.fromEntries(Object.entries(F).map(([c, q]) => [c, q ? q.split(' ').map((t) => [...t].map(Number)) : []]));
  const schrift = (t, x, y, z, yaw, w, h, col = 0x1b1230, g = 1.2, fett = 0.95) => {
    const L = [...t], wide = (c) => FW[c] ?? 4, len = L.reduce((q, c) => q + wide(c) + 1.75, -1.75), u = Math.min(h / 7, w / (len + 0.6)), a0 = yaw * Math.PI / 180, ca = Math.cos(a0), sa = Math.sin(a0); let at = -len / 2;
    for (const c of L) {
      for (const [a, b, d, e] of FS[c] ?? []) { const m = (at + (a + d) / 2) * u, v = ((b + e) / 2 - 3) * u, l = Math.hypot(d - a, e - b) * u; mini('box', [x + ca * m + sa * 0.02, y + v, z - sa * m + ca * 0.02], [l + u * fett, u * fett, 0.02], col, g, a0, 0, Math.atan2(e - b, d - a)); }
      at += wide(c) + 1.75;
    }
  };
  // Graffiti: dicke Striche mit dunklem Rand direkt auf der Wand
  const graffiti = (t, x, y, z, yaw, w, h, col, rand = 0x120d22) => { const a = yaw * Math.PI / 180; schrift(t, x, y, z, yaw, w, h, rand, 1, 2.7); schrift(t, x + Math.sin(a) * 0.022, y, z + Math.cos(a) * 0.022, yaw, w, h, col, 2.6, 1.5); };
  // Schrift flach auf Straße oder Dach, richtig herum für jemanden mit Blick yaw (0 = nach Norden)
  const boden = (t, x, y, z, yaw, w, h, col, g = 1.7, fett = 1.15) => {
    const L = [...t], wide = (c) => FW[c] ?? 4, len = L.reduce((q, c) => q + wide(c) + 1.75, -1.75), u = Math.min(h / 6, w / (len + 0.6)), a0 = yaw * Math.PI / 180, ca = Math.cos(a0), sa = Math.sin(a0); let at = -len / 2;
    for (const c of L) { for (const [a, b, d, e] of FS[c] ?? []) { const m = (at + (a + d) / 2) * u, v = ((b + e) / 2 - 3) * u; mini('box', [x + ca * m - sa * v, y + 0.03, z - sa * m - ca * v], [Math.hypot(d - a, e - b) * u + u * fett, 0.012, u * fett], col, g, a0 + Math.atan2(e - b, d - a)); } at += wide(c) + 1.75; }
  };
  // Leuchtkasten mit dunkler Schrift. yaw wie bei text(): 0 = lesbar von Süden. y = Unterkante, both = zweite Seite
  const box = (x, y, z, yaw, w, h, col, lines, { t = 0.18, both = false, power = 0.8, fill = 0.78, solid = false } = {}) => {
    const b = R(x, y, z, w, h, t, yaw, { mat: 'plain', mats: ['plain', 'plain', both ? 'neon' : 'plain', 'plain', 'neon', 'plain'], col, cell: 4, decor: !solid }); b.power = power;
    const a0 = yaw * Math.PI / 180, L = [lines].flat(), q = h / L.length;
    L.forEach((t0, i) => { for (const e of both ? [1, -1] : [1]) schrift(t0, x + Math.sin(a0) * t / 2 * e, y + h - (i + 0.5) * q, z + Math.cos(a0) * t / 2 * e, e > 0 ? yaw : yaw + 180, w * 0.92, q * fill); });
    return b;
  };
  // Zettel oder Blechschild: heller Grund, dunkle Schrift (nur Vorderseite)
  const note = (x, y, z, yaw, w, h, lines, col = P.cream, ink = INK) => {
    const a0 = yaw * Math.PI / 180, L = [lines].flat(), q = h / L.length;
    R(x, y, z, w, h, 0.04, yaw, deco(col, { cell: 4 })); L.forEach((t0, i) => text(t0, x + Math.sin(a0) * 0.02, y + h - (i + 0.5) * q, z + Math.cos(a0) * 0.02, yaw, w * 0.9, q * 0.78, ink));
  };
  // Dasselbe mit Stäbchenschrift, wenn die Textur voll ist
  const zettel = (x, y, z, yaw, w, h, lines, col = P.cream, ink = INK) => { const a0 = yaw * Math.PI / 180, L = [lines].flat(), q = h / L.length; R(x, y, z, w, h, 0.04, yaw, deco(col, { cell: 9 })); L.forEach((t0, i) => schrift(t0, x + Math.sin(a0) * 0.02, y + h - (i + 0.5) * q, z + Math.cos(a0) * 0.02, yaw, w * 0.9, q * 0.8, ink, 1)); };
  // Neonschrift aus Röhren, Raster 4 × 6 je Buchstabe
  const S = {
    A: [[0, 0, 1.7, 6], [1.7, 6, 2.3, 6], [2.3, 6, 4, 0], [0.7, 2.1, 3.3, 2.1]], B: [[0, 0, 0, 6], [0, 6, 3, 6], [3, 6, 3.6, 4.6], [3.6, 4.6, 2.8, 3.2], [0, 3.2, 2.8, 3.2], [2.8, 3.2, 4, 1.7], [4, 1.7, 3, 0], [3, 0, 0, 0]],
    C: [[4, 6, 1, 6], [1, 6, 0, 5], [0, 5, 0, 1], [0, 1, 1, 0], [1, 0, 4, 0]], D: [[0, 0, 0, 6], [0, 6, 2.7, 6], [2.7, 6, 4, 4.6], [4, 4.6, 4, 1.4], [4, 1.4, 2.7, 0], [2.7, 0, 0, 0]],
    E: [[0, 0, 0, 6], [0, 6, 3.7, 6], [0, 3, 3, 3], [0, 0, 3.7, 0]], F: [[0, 0, 0, 6], [0, 6, 3.7, 6], [0, 3, 3, 3]], G: [[4, 6, 1, 6], [1, 6, 0, 5], [0, 5, 0, 1], [0, 1, 1, 0], [1, 0, 4, 0], [4, 0, 4, 2.7], [4, 2.7, 2.4, 2.7]], H: [[0, 0, 0, 6], [4, 0, 4, 6], [0, 3, 4, 3]],
    I: [[0, 0, 0, 6]], K: [[0, 0, 0, 6], [0, 2.4, 4, 6], [1.3, 3.4, 4, 0]], L: [[0, 0, 0, 6], [0, 0, 3.6, 0]], M: [[0, 0, 0, 6], [0, 6, 2.2, 2.4], [2.2, 2.4, 4.4, 6], [4.4, 6, 4.4, 0]], N: [[0, 0, 0, 6], [0, 6, 4, 0], [4, 0, 4, 6]],
    O: [[1, 0, 0, 1], [0, 1, 0, 5], [0, 5, 1, 6], [1, 6, 3, 6], [3, 6, 4, 5], [4, 5, 4, 1], [4, 1, 3, 0], [3, 0, 1, 0]], P: [[0, 0, 0, 6], [0, 6, 3, 6], [3, 6, 4, 4.5], [4, 4.5, 3, 3], [3, 3, 0, 3]],
    R: [[0, 0, 0, 6], [0, 6, 3, 6], [3, 6, 4, 4.5], [4, 4.5, 3, 3], [3, 3, 0, 3], [2, 3, 4, 0]], S: [[4, 6, 1, 6], [1, 6, 0, 4.6], [0, 4.6, 4, 1.6], [4, 1.6, 3, 0], [3, 0, 0, 0]], T: [[0, 6, 4, 6], [2, 6, 2, 0]],
    U: [[0, 6, 0, 1], [0, 1, 1, 0], [1, 0, 3, 0], [3, 0, 4, 1], [4, 1, 4, 6]], Z: [[0, 6, 4, 6], [4, 6, 0, 0], [0, 0, 4, 0]], ' ': [],
  };
  S['Ü'] = [...S.U.map(([a, b, c, d]) => [a, b * 0.85, c, d * 0.85]), [1, 6, 1, 6.5], [3, 6, 3, 6.5]]; S['Ä'] = [...S.A.map(([a, b, c, d]) => [a, b * 0.85, c, d * 0.85]), [1, 6, 1, 6.5], [3, 6, 3, 6.5]];
  // (x, y, z) = Mitte unten, h = Buchstabenhöhe. face: 's' lesbar von Süden, 'n', 'e', 'w'. cols: Farben im Wechsel
  const neon = (word, x, y, z, h, cols, { face = 's', w = 0.09 + h * 0.055, light = 1 } = {}) => {
    const u = h / 6, L = [...word], wide = (c) => (c === 'I' ? 0 : c === 'M' ? 4.4 : c === ' ' ? 2 : 4), len = L.reduce((q, c) => q + (wide(c) + 1.7) * u, -1.7 * u), [ax, az, nx, nz] = { s: [1, 0, 0, 1], n: [-1, 0, 0, -1], e: [0, -1, 1, 0], w: [0, 1, -1, 0] }[face];
    let at = -len / 2;
    L.forEach((c, i) => {
      const col = [cols].flat()[i % [cols].flat().length];
      for (const [a, b, d, e] of S[c]) { // flache Röhre: vorn, hinten, zwei Kanten
        const p = [at + a * u, b * u], q = [at + d * u, e * u], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, m = [(q[0] - p[0]) / l, (q[1] - p[1]) / l], g = w / 2, P4 = [[p, -1, -1], [q, 1, -1], [q, 1, 1], [p, -1, 1]].map(([v, s1, s2]) => [v[0] + m[0] * g * s1 - m[1] * g * s2, v[1] + m[1] * g * s1 + m[0] * g * s2]);
        const v = [-1, 1].flatMap((s1) => P4.map(([t, r]) => [x + ax * t + nx * g * s1, y + r, z + az * t + nz * g * s1])), body = k.put(v, [[0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 5, 4], [2, 3, 7, 6]], { decor: true, thin: true, mat: 'neon', col, cell: 9 }); body.power = 0;
      }
      if (light && c !== ' ') glow(x + ax * (at + wide(c) * u / 2) + nx * 0.7, y + h * 0.5, z + az * (at + wide(c) * u / 2) + nz * 0.7, col, light * h * 1.1, 6 + h * 2.4);
      at += (wide(c) + 1.7) * u;
    });
    return len;
  };
  // Seil mit Durchhang (n Stücke), each(p, i) hängt etwas daran
  const rope = (a, b, sag, n, each, col = 0x15131f) => {
    const at = (t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t];
    for (let i = 0; i < n; i++) { const p = at(i / n), q = at((i + 1) / n), d = [0, 1, 2].map((j) => q[j] - p[j]), l = Math.hypot(...d); mini('box', [0, 1, 2].map((j) => (p[j] + q[j]) / 2), [0.045, 0.045, l], col, 1, Math.atan2(d[0], d[2]), -Math.asin(d[1] / l)); if (each && i) each(p, i); }
  };
  // Lampion: Leuchtkugel mit dunklen Kappen
  const lampion = (x, y, z, r, col, g = 5) => { mini('ico', [x, y - r * 1.1, z], [r * 2, r * 1.9, r * 2], col, g); mini('cyl', [x, y - r * 0.12, z], [r * 0.9, r * 0.22, r * 0.9], 0x2a1a20, 1.5); mini('cyl', [x, y - r * 2.08, z], [r * 0.9, r * 0.2, r * 0.9], 0x2a1a20, 1.5); };
  const LAMP = [0xff5a2a, 0xffa030, 0xff4f8a, 0xffc94a];
  const lampions = (a, b, sag, n, { r = 0.34, cols = LAMP, light = 0, power = 4, reach = 10 } = {}) => rope(a, b, sag, n, (p, i) => { lampion(p[0], p[1], p[2], r * (i % 3 ? 1 : 1.25), cols[i % cols.length]); if (light && i % light === 0) glow(p[0], p[1] - 0.6, p[2], cols[i % cols.length], power, reach); });
  // Rundes Schild, Bullauge, Zifferblatt: Scheibe mit Achse n ('x' oder 'z')
  const disc = (x, y, z, r, axis, t, o, n = 10, ry = r) => { const c = Array.from({ length: n }, (_, i) => [Math.cos((i + 0.5) / n * 6.2832) * r, Math.sin((i + 0.5) / n * 6.2832) * ry]); return X(axis, axis === 'z' ? z - t / 2 : x - t / 2, axis === 'z' ? z + t / 2 : x + t / 2, c.map(([a, b]) => [(axis === 'z' ? x : z) + a, y + b]), { decor: true, mat: 'plain', cell: 9, ...o }); };
  // Ring aus einem Kegelstumpf mit eigener Breite in x und z (für runde Figuren)
  const band = (x, z, [y0, a0, b0], [y1, a1, b1], n, o, z1 = z) => {
    const v = [], f = [[], []]; for (const [y, a, b, q, w] of [[y0, a0, b0, 0, z], [y1, a1, b1, 1, z1]]) for (let i = 0; i < n; i++) { const t = (i + 0.5) / n * 6.2832; v.push([x + Math.cos(t) * a, y, w + Math.sin(t) * b]); f[q].push(q * n + i); }
    for (let i = 0; i < n; i++) f.push([i, (i + 1) % n, n + (i + 1) % n, n + i]); return k.put(v, f, o);
  };
  // Dasselbe aus mehreren Ringen [y, rx, rz], nach außen gewölbt: zählt als ein Körper
  const fass = (x, z, rows, n, o) => {
    const v = rows.flatMap(([y, a, b]) => Array.from({ length: n }, (_, i) => { const t = (i + 0.5) / n * 6.2832; return [x + Math.cos(t) * a, y, z + Math.sin(t) * b]; })), m = rows.length - 1, f = [Array.from({ length: n }, (_, i) => i), Array.from({ length: n }, (_, i) => m * n + i)];
    for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) f.push([j * n + i, j * n + (i + 1) % n, (j + 1) * n + (i + 1) % n, (j + 1) * n + i]); return k.put(v, f, o);
  };
  // Fangkörper: unsichtbar, steht für mehrere Teile, die selbst nur Optik sind
  const fang = (b) => { b.clip = true; return b; };
  // Einzelne Fläche ohne Rückseite (4 Ecken): Bodenmarkierung bzw. Leuchtfläche an einem Ding
  const mark = (x0, z0, x1, z1, col, y = 0, o = {}) => k.put([[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1], [x0, y + 0.024, z0], [x1, y + 0.024, z0], [x1, y + 0.024, z1], [x0, y + 0.024, z1]], [[7, 6, 5, 4]], { decor: true, thin: true, mat: 'paint', col, cell: 4, ...o });
  const face = (p, u, h, v, w, hh, col, power = 0.6, o = {}) => { const c = [[-1, 0], [1, 0], [1, 1], [-1, 1]], b = k.put([...c.map(([a, e]) => p.pt(u + a * w / 2, h + e * hh, v)), ...c.map(([a, e]) => p.pt(u + a * w / 2, h + e * hh, v - 0.05))], [[0, 1, 2, 3]], { decor: true, thin: true, mat: 'neon', col, cell: 9, ...o }); b.power = power; return b; };
  // Pfütze: dunkler Spiegel, darin verschwommen das Neon von nebenan
  const puddle = (x, z, rx, rz, col, y = 0) => {
    const ring = (n, f, a0) => Array.from({ length: n }, (_, i) => { const a = a0 + i / n * 6.2832, r = rnd(0.74, 1) * f; return [x + Math.cos(a) * rx * r, z + Math.sin(a) * rz * r]; });
    const rund = (q) => { for (let i = 0; i < q.length;) { const a = q.at(i - 1), b = q[i], c = q[(i + 1) % q.length]; if ((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]) < 1e-3) { q.splice(i, 1); i = 0; } else i++; } return q; }; // Ecken, die nach innen zeigen, fallen weg
    for (const [n, f, h, c, m] of [[10, 1, 0.04, 0x1c2140, 'paint'], [7, 0.62, 0.053, col, 'neon']]) { const q = rund(ring(n, f, rnd(6.28))); k.put([...q.map(([a, b]) => [a, y, b]), ...q.map(([a, b]) => [a, y + h, b])], [q.map((_, i) => i + q.length)], { decor: true, thin: true, mat: m, col: c, cell: 9 }).power = 0; }
    for (let i = 0; i < 5; i++) mini('box', [x + rnd(-0.45, 0.45) * rx, y + 0.064, z + rnd(-0.6, 0.6) * rz], [rx * rnd(0.25, 0.6), 0.006, 0.05], [0xffa030, NE.pink, NE.cyan, 0xffe0a0][i % 4], 5);
  };
  // Eigenes Koordinatensystem für ein Ding: p(u, h, v, Breite, Höhe, Tiefe, Optik), h ist die Unterkante, v > 0 zeigt nach vorn
  const thing = (x, y, z, deg = 0) => {
    const a = deg * Math.PI / 180, c = Math.cos(a), q = Math.sin(a), at = (u, v) => [x + u * c + v * q, z - u * q + v * c];
    const p = (u, h, v, su, sh, sv, o) => { const [X1, Z1] = at(u, v); return R(X1, y + h, Z1, su, sh, sv, deg, o); };
    p.pt = (u, h, v) => { const [X1, Z1] = at(u, v); return [X1, y + h, Z1]; }; p.yaw = deg; return p;
  };
  const only = (c, m = 'neon') => [...'uonesw'].map((q) => (c.includes(q) ? m : 'plain')); // Leuchtseiten für thing-Teile (s = vorn)
  const dampf = (x, y, z, n = 3, h = 3, size = 0.7) => movers.push({ parts: { ico: [{ p: [0, 0, 0], s: [size, size * 0.8, size], c: [2.3, 2.8, 1.75], haze: 0 }, { p: [size * 0.35, size * 0.4, size * 0.1], s: [size * 0.6, size * 0.5, size * 0.6], c: [2.6, 3.1, 1.95], haze: 0 }] }, path: [[x, y, z], [x + 0.25, y + h * 0.5, z + 0.1], [x + 0.1, y + h, z - 0.15]], speed: 0.8, count: n, pause: 0.2, face: false, phase: rnd(1) });
  const taube = (x, y, z, ry = rnd(6.28), col = 0x9aa2c0) => { mini('ico', [x, y + 0.17, z], [0.2, 0.22, 0.36], col, 1.8, ry); mini('ico', [x + Math.sin(ry) * 0.15, y + 0.34, z + Math.cos(ry) * 0.15], [0.14, 0.15, 0.15], 0x6a78a8, 1.8, ry); mini('box', [x + Math.sin(ry) * 0.25, y + 0.33, z + Math.cos(ry) * 0.25], [0.04, 0.04, 0.09], 0xffa030, 2, ry); };

  // Eine der wenigen, die wirklich schlafen: zusammengerollte Katze
  const siesta = (x, y, z, ry, col) => { const c = Math.cos(ry), q = Math.sin(ry), at = (u, h, v) => [x + u * c + v * q, y + h, z - u * q + v * c]; mini('ico', at(0, 0.16, 0), [0.62, 0.34, 0.5], col, 1.8, ry); mini('ico', at(0.24, 0.2, 0.16), [0.3, 0.26, 0.28], col, 2, ry); for (const v of [-0.07, 0.07]) mini('cone', at(0.24 + v, 0.35, 0.14), [0.1, 0.13, 0.08], col, 2, ry); for (const [u, v, r] of [[-0.24, 0.2, 0.5], [-0.05, 0.3, 0.1], [0.12, 0.31, -0.2]]) mini('box', at(u, 0.07, v), [0.22, 0.1, 0.1], col, 1.5, ry + r); schrift('Z', ...at(0.42, 0.62, 0.1), ry * 57.3, 0.2, 0.2, 0xfdf3df, 4); schrift('Z', ...at(0.6, 0.86, 0.1), ry * 57.3, 0.3, 0.28, 0xfdf3df, 4); };

  // Leuchtkante von a nach b
  const kante = (a, b, col, power = 0.35, w = 0.1) => { const q = beam(a, b, w, w, { decor: true, thin: true, mat: 'neon', col, cell: 9 }); q.power = power; };
  // Pfeilwinkel flach auf einer Schräge: (x, z) = Spitze, h(x, z) = Höhe der Fläche, (dx, dz) = Laufrichtung, w = halbe Breite
  const winkel = (x, z, h, dx, dz, w, col, d = 0.75, len = w * 0.8) => { for (const q of [-1, 1]) { const P2 = [[0, 0], [-len, q * w], [-len - d, q * w], [-d, 0]].map(([f, r]) => [x + dx * f - dz * r, z + dz * f + dx * r]); k.put([...P2.map(([a, b]) => [a, h(a, b) + 0.006, b]), ...P2.map(([a, b]) => [a, h(a, b) + 0.026, b])], [[4, 5, 6, 7]], { decor: true, thin: true, mat: 'neon', col, cell: 9 }).power = 0; } };
  // Leuchtpfeile nach oben: hier geht es per Walljump aufs Dach
  const hoch = (x, y, z, yaw, w = 0.8, n = 3, col = MOVE.shaft) => { const p = thing(x, y, z, yaw); for (let i = 0; i < n; i++) for (const q of [-1, 1]) { const h = i * w * 1.15, P4 = [[0, h + w], [q * w, h], [q * w, h - w * 0.5], [0, h + w * 0.5]]; k.put([...P4.map(([u, e]) => p.pt(u, e, 0.03)), ...P4.map(([u, e]) => p.pt(u, e, 0))], [[0, 1, 2, 3]], { decor: true, thin: true, mat: 'neon', col, cell: 9 }).power = 0.45; } };
  // Pixelbild aus Leuchtflächen: Zeilen von oben, Ziffer = Farbe
  const pixel = (x, y, z, yaw, u, rows, cols, power = 0.3) => { const p = thing(x, y, z, yaw); rows.forEach((r, j) => { for (let i = 0; i < r.length;) { let n = i + 1; while (n < r.length && r[n] === r[i]) n++; if (r[i] !== '.') face(p, ((i + n) / 2 - r.length / 2) * u, (rows.length - 1 - j) * u, 0.03, (n - i) * u - 0.03, u - 0.03, cols[r[i]], power); i = n; } }); };
  // Fensterbank auf einer Brüstung (Oberkante y), läuft wie bei wall() entlang der Achse
  const sims = (axis, p, t, a, b, y, col, mat = 'wood') => (axis === 'x' ? B(a - 0.03, y - 0.08, p - 0.07, b + 0.03, y + 0.02, p + t + 0.07, deco(col, { mat })) : B(p - 0.07, y - 0.08, a - 0.03, p + t + 0.07, y + 0.02, b + 0.03, deco(col, { mat })));
  // Rolltor, Tür, Satellitenschüssel, Schornstein, Dachausstieg
  const rolltor = (x, y, z, yaw, w, h, col) => { const p = thing(x, y, z, yaw); face(p, 0, 0, 0.03, w + 0.3, h + 0.16, P.dark, 0, { mat: 'paint' }); face(p, 0, 0, 0.05, w, h, col, 0, { mat: 'ribs' }); };
  const tuer = (x, y, z, yaw, col, licht = 0xffc890) => { const p = thing(x, y, z, yaw); face(p, 0, 0, 0.03, 1.35, 2.3, P.dark, 0, { mat: 'paint' }); face(p, 0, 0, 0.05, 1.1, 2.15, col, 0, { mat: 'plain' }); mini('ico', p.pt(0.4, 1.05, 0.1), [0.1, 0.1, 0.1], P.gold, 3); mini('box', p.pt(0, 2.5, 0.16), [0.5, 0.12, 0.3], licht, 6, yaw * Math.PI / 180); const [a, b, c] = p.pt(0, 2.2, 0.7); glow(a, b, c, licht, 5, 8); };
  const schuessel = (x, y, z, deg, r = 0.75) => { const a = deg * Math.PI / 180, dx = Math.sin(a), dz = Math.cos(a); B(x - 0.06, y, z - 0.06, x + 0.06, y + 0.95, z + 0.06, deco(P.dark, { cell: 9 })); mini('ico', [x + dx * 0.16, y + 1.2, z + dz * 0.16], [r * 2, r * 2, 0.34], 0xc8d0e4, 1.7, a, -0.5); mini('ico', [x + dx * 0.24, y + 1.25, z + dz * 0.24], [r * 1.7, r * 1.7, 0.3], 0x8f98b8, 1.4, a, -0.5); mini('box', [x + dx * 0.55, y + 1.4, z + dz * 0.55], [0.06, 0.06, 0.8], P.black, 1, a, -0.5); mini('ico', [x + dx * 0.9, y + 1.62, z + dz * 0.9], [0.2, 0.2, 0.2], NE.rot, 6); };
  const schlot = (x, y, z, h = 1.3, col = 0x8f98b0) => { mini('cyl', [x, y + h / 2, z], [0.44, h, 0.44], col, 1.5); mini('cyl', [x, y + h, z], [0.62, 0.16, 0.62], 0x2a2f44, 1.4); mini('cone', [x, y + h + 0.36, z], [0.8, 0.34, 0.8], col, 1.5); };
  const ausstieg = (x, y, z, deg, col, t, schild = NE.gelb) => { const p = thing(x, y, z, deg); p(0, 0, 0, 2.3, 2.3, 1.9, { mat: 'plain', mats: ['plain', 'concrete', 'plain', 'plain', 'plain', 'plain'], col, foot: 'stone', cell: 2 }); const [a, b, c] = p.pt(0, 0, 0.95); tuer(a, b, c, deg, 0x3a2a48); const [d, e, f] = p.pt(0, 2.36, 0.9); box(d, e, f, deg, 2.2, 0.5, schild, t, { t: 0.12, both: true }); };
  // Auto: parkt, fährt nie. deg = Fahrtrichtung wie yaw (0 = Norden)
  const auto = (x, y, z, deg, col, { dach, taxi } = {}) => {
    const p = thing(x, y, z, deg), o = deco(col, { cell: 2 }), q = (L, m) => hull(L.map(([u, h, v]) => p.pt(u, h, v)), m);
    q([-0.9, 0.9].flatMap((u) => [[u, 0.28, -2], [u, 0.28, 2], [u * 0.98, 0.72, -2.05], [u, 0.95, -1], [u, 0.92, 1.2], [u * 0.98, 0.8, 2.05]]), o); q([-0.8, 0.8].flatMap((u) => [[u, 0.8, -1.12], [u * 0.88, 1.42, -0.25], [u * 0.88, 1.42, 1.0], [u, 0.78, 1.92]]), { ...o, mat: 'glass', col: 0x30405c });
    fang(q([-0.88, 0.88].flatMap((u) => [[u, 0.3, -1.98], [u, 0.3, 1.98], [u * 0.97, 0.7, -2.03], [u * 0.86, 1.465, -0.24], [u * 0.86, 1.465, 0.98], [u * 0.97, 0.78, 2.03]]), { col: 0, foot: 'metal' })); // ein Körper für alles, über die Haube geht es aufs Dach
    q([-0.72, 0.72].flatMap((u) => [[u, 1.42, -0.28], [u, 1.42, 1.02], [u, 1.48, -0.2], [u, 1.48, 0.94]]), deco(dach ?? col, { cell: 9 }));
    for (const u of [-0.8, 0.8]) for (const v of [-1.25, 1.3]) p(u, 0, v, 0.24, 0.62, 0.62, deco(0x14141c, { cell: 9 }));
    for (const u of [-0.62, 0.62]) { p(u, 0.5, -2.02, 0.36, 0.18, 0.1, { decor: true, thin: true, mat: 'neon', col: 0xfff0c8, cell: 9 }).power = 0.8; p(u, 0.56, 2.02, 0.4, 0.14, 0.1, { decor: true, thin: true, mat: 'neon', col: NE.rot, cell: 9 }).power = 0.8; }
    if (taxi) { p(0, 1.48, 0.35, 0.9, 0.28, 0.26, { decor: true, mat: 'neon', col: NE.gelb, cell: 9 }).power = 0.8; for (const e of [1, -1]) { const [a, b, c] = p.pt(0, 1.62, 0.35 - 0.14 * e); schrift('TAXI', a, b, c, deg + (e > 0 ? 180 : 0), 0.8, 0.24); } }
  };
  // Marktstand: Tresen vorn (v > 0), hinten Stoff, gestreifte Markise zum Draufhüpfen, Leuchtschild, Ware
  const stand = (x, z, deg, name, col, schild, ware, licht = 0xffa860) => {
    const p = thing(x, 0, z, deg); p(0, 0, 0.8, 3.2, 0.98, 0.6, { mat: 'wood', col: 0x9c6a42, foot: 'wood', cell: 1.6 }); p(0, 0.1, -1.05, 3.3, 1.12, 0.05, deco(col, { mat: 'stripes', cell: 1.8 })); for (let i = 0; i < 8; i++) mini('box', p.pt(-1.44 + i * 0.41, 2.45, -1.08), [0.38, 0.42 - (i % 2) * 0.1, 0.03], i % 2 ? 0xf4efe2 : col, 2, deg * Math.PI / 180); // hinten nur eine Stoffbahn zum Durchlaufen, darüber Wimpel
    hull([-1.85, 1.85].flatMap((u) => [[-1.2, 2.62], [-1.2, 2.8], [1.6, 2.36], [1.6, 2.52]].map(([v, h]) => p.pt(u, h, v))), { mat: 'stripes', col: MOVE.hop, foot: 'wood', cell: 1.8 });
    for (const u of [-1.6, 1.6]) for (const [v, h] of [[1.25, 2.42], [-1.02, 2.7]]) p(u, 0, v, 0.09, h, 0.09, deco(P.dark, { cell: 9 }));
    const [a, b, c] = p.pt(0, 0.16, 1.14); box(a, b, c, deg, 2.9, 0.62, schild, name, { t: 0.1, power: 0.7 });
    for (const u of [-1.35, 1.35]) { const q = p.pt(u, 2.25, 1.5); lampion(q[0], q[1], q[2], 0.24, licht); } const q = p.pt(0, 1.9, 1.7); glow(q[0], q[1], q[2], licht, 6, 8);
    ware(p);
  };
  const auslage = (p, form, cols, size, n = 7, h = 1.02) => { for (let i = 0; i < n; i++) mini(form, p.pt(-1.35 + i * 2.7 / (n - 1), h + size[1] / 2, 0.75 + (i % 2) * 0.12), size, cols[i % cols.length], 2.4, i); };
  const W = { // Waren
    knoedel: (p) => { for (const u of [-1, 0, 1]) for (const h of [0, 0.26]) mini('cyl', p.pt(u, 1.1 + h, 0.8), [0.62, 0.24, 0.62], h ? 0xe0b878 : 0xc99a5a, 1.8); for (const u of [-1, 0, 1]) for (const q of [-0.12, 0.12]) mini('ico', p.pt(u + q, 1.38, 0.8 + q), [0.22, 0.18, 0.22], 0xfff6e0, 3); const a = p.pt(0, 1.6, 0.8); dampf(...a, 3, 1.6, 0.42); },
    spiess: (p) => { for (let i = 0; i < 8; i++) { const u = -1.3 + i * 0.37; for (const [v, c] of [[0.66, 0xb0502a], [0.8, 0x7ddc5a], [0.94, 0xd86a3a]]) mini('ico', p.pt(u, 1.08, v), [0.17, 0.17, 0.17], c, 2.2); } const a = p.pt(0.4, 1.3, 0.8); dampf(...a, 2, 1.4, 0.34); },
    obst: (p) => { for (let i = 0; i < 15; i++) mini('ico', p.pt(-1.3 + (i % 8) * 0.37 + (i > 7 ? 0.18 : 0), 1.1 + (i > 7 ? 0.17 : 0), 0.8), [0.27, 0.26, 0.27], [0xff5a3a, 0xffc52e, 0x8edc4a][Math.floor((i % 8) / 3)], 2.2, i); },
    socken: (p) => { for (let i = 0; i < 9; i++) { const c = [0xff5a8a, 0x39c5ff, 0xffd23e, 0x7ddc5a][(i * 3) % 4]; mini('box', p.pt(-1.3 + i * 0.32, 1.95, 1.2), [0.13, 0.42, 0.05], c, 2.2, deg2(p)); } rope(p.pt(-1.55, 2.2, 1.2), p.pt(1.55, 2.2, 1.2), 0.05, 2); auslage(p, 'box', [0xff5a8a, 0x39c5ff, 0xffd23e], [0.3, 0.12, 0.3]); },
    lose: (p) => { mini('cyl', p.pt(-0.8, 1.3, 0.8), [0.6, 0.6, 0.6], 0x39c5ff, 2.4); mini('box', p.pt(0.7, 1.35, 0.75), [0.9, 0.7, 0.3], 0xff5a8a, 2.4, deg2(p)); mini('ico', p.pt(0.7, 1.85, 0.75), [0.36, 0.36, 0.36], 0xffd23e, 3); },
    eis: (p) => { for (let i = 0; i < 6; i++) { mini('cone', p.pt(-1.2 + i * 0.48, 1.16, 0.8), [0.2, 0.34, 0.2], 0xe0a860, 2, 0, Math.PI); mini('ico', p.pt(-1.2 + i * 0.48, 1.4, 0.8), [0.27, 0.25, 0.27], [0xff9ac0, 0xfff0d0, 0x9ae8c8][i % 3], 2.6); } },
    lampion: (p) => { for (let i = 0; i < 5; i++) { const q = p.pt(-1.2 + i * 0.6, 2.15, 0.2); lampion(q[0], q[1], q[2], 0.17 + (i % 2) * 0.05, LAMP[i % 4]); } auslage(p, 'ico', [0xff5a2a, 0xffc94a, 0xff4f8a], [0.3, 0.3, 0.3], 6); },
    krams: (p) => { auslage(p, 'box', [0x39c5ff, 0xffd23e, 0xff5a5a, 0x9a6aff, 0x7ddc5a], [0.24, 0.3, 0.2], 9); auslage(p, 'cyl', [0xfff0d0, 0xff8fd0], [0.2, 0.36, 0.2], 5, 1.05); },
  };
  const deg2 = (p) => p.yaw * Math.PI / 180;
  // Hakenpunkt: orangeroter Ring um einen Körper
  const hakenring = (x, y, z, r) => { for (let i = 0; i < 10; i++) { const a = i / 10 * 6.2832; mini('box', [x + Math.cos(a) * r, y, z + Math.sin(a) * r], [r * 0.66, 0.14, 0.14], MOVE.hook, 6, -a + 1.571); } };
  // Bullauge an einem Ding: dunkler Ring, Leuchtscheibe
  const bull = (p, u, h, v, r, col, power = 0.5) => { for (const [f, d, c, m, w] of [[1.25, 0, 0x2a2f44, 'paint', 0], [1, 0.03, col, 'neon', power]]) { const q = Array.from({ length: 8 }, (_, i) => [Math.cos((i + 0.5) / 8 * 6.2832) * r * f, Math.sin((i + 0.5) / 8 * 6.2832) * r * f]); k.put([...q.map(([a, b]) => p.pt(u + a, h + b, v + d)), ...q.map(([a, b]) => p.pt(u + a, h + b, v + d - 0.05))], [q.map((_, i) => i)], { decor: true, thin: true, mat: m, col: c, cell: 9 }).power = w; } };
  // Straßenlaterne mit Schirm nach (dx, dz)
  const laterne = (x, z, dx, dz, col = 0xffc890, h = 4.6) => { O(x, 0, z, 0.11, 0.07, h, 6, { mat: 'plain', col: P.dark, foot: 'metal', cell: 9 }); beam([x, h - 0.1, z], [x + dx * 1.1, h + 0.15, z + dz * 1.1], 0.1, 0.1, deco(P.dark, { cell: 9 })); const q = O(x + dx * 1.2, h - 0.12, z + dz * 1.2, 0.26, 0.4, 0.24, 8, { decor: true, thin: true, mat: 'neon', col, cell: 9 }); q.power = 0; glow(x + dx * 1.2, h - 0.5, z + dz * 1.2, col, 9, 12); };
  // Wäscheleine zwischen zwei Punkten
  const waesche = (a, b, n = 7) => { const yaw = Math.atan2(b[0] - a[0], b[2] - a[2]); rope(a, b, 0.35, n + 1, (p, i) => { const c = [0xff5a6a, 0xf4efe2, 0x39b5ff, 0xffd23e, 0x7ddc8a, 0xff8fd0, 0xb08aff][i * 3 % 7], h = [0.75, 0.5, 0.95, 0.42][i % 4]; mini('box', [p[0], p[1] - h / 2 - 0.02, p[2]], [0.05, h, i % 4 === 3 ? 0.2 : 0.62], c, 2, yaw); if (i % 4 === 0) mini('box', [p[0], p[1] - 0.2, p[2]], [0.05, 0.26, 0.98], c, 2, yaw); }); };
  // Pflanzkübel: Hop-Podest mit Grün
  const kuebel = (x, y, z, w = 1.8, h = 1.05, deg = 0) => { R(x, y, z, w, h, w, deg, { mat: 'wood', mats: ['plain', 'grass', 'wood', 'wood', 'wood', 'wood'], col: MOVE.hop, foot: 'wood', cell: 2 }); for (let i = 0; i < 7; i++) mini('ico', [x + rnd(-0.42, 0.42) * w, y + h + 0.1, z + rnd(-0.42, 0.42) * w], [0.42, 0.34, 0.42], [0x5fc25a, 0x3f9a4e, 0x7ddc6a][i % 3], 1.7, i); for (let i = 0; i < 3; i++) mini('ico', [x + rnd(-0.4, 0.4) * w, y + h + 0.3, z + rnd(-0.4, 0.4) * w], [0.16, 0.16, 0.16], [0xff7ab0, 0xffd23e, 0xffffff][i], 2.6); };
  // Klimakasten: Deckung und Hop-Podest auf den Dächern
  const klima = (x, y, z, deg = 0, h = 1.15, w = 1.9) => { const p = thing(x, y, z, deg); p(0, 0, 0, w, h, 1.5, { mat: 'plain', mats: ['plain', 'grate', 'plain', 'plain', 'plain', 'plain'], col: 0xaab4c8, foot: 'metal', cell: 2 }); const [a, b, c] = p.pt(0, h * 0.5, 0.76); disc(a, b, c, h * 0.36, Math.abs(Math.sin(deg * Math.PI / 180)) > 0.7 ? 'x' : 'z', 0.06, deco(0x2a2f44, { cell: 9 }), 8); mini('box', p.pt(0, h + 0.03, 0), [w * 0.96, 0.05, 0.12], MOVE.hop, 5, deg * Math.PI / 180); };
  // Müllcontainer, Kisten, Roller
  const tonne = (x, z, deg, col = 0x3f7f5a, y = 0) => { const p = thing(x, y, z, deg); hull([-0.95, 0.95].flatMap((u) => [[-0.5, 0.16], [0.5, 0.16], [-0.62, 1.12], [0.6, 1.0]].map(([v, h]) => p.pt(u * (h > 0.5 ? 1 : 0.9), h, v))), { mat: 'plain', col, foot: 'metal', cell: 2 }); hull([-1, 1].flatMap((u) => [[-0.68, 1.12], [0.66, 1.0], [-0.6, 1.26], [0.6, 1.1]].map(([v, h]) => p.pt(u, h, v))), deco(0x2a3f3a, { cell: 9 })); };
  const kiste = (x, y, z, w, deg = 0, col = 0xb87a48, h = w) => R(x, y, z, w, h, w, deg, { mat: 'wood', col, foot: 'wood', cell: 1.6 });
  const roller = (x, z, deg, col) => { const p = thing(x, 0, z, deg); p(0, 0.3, 0.28, 0.34, 0.42, 0.95, deco(col, { cell: 9 })); p(0, 0.72, 0.3, 0.32, 0.1, 0.75, deco(P.black, { cell: 9 })); beam(p.pt(0, 0.32, -0.35), p.pt(0, 1.02, -0.55), 0.3, 0.12, deco(col, { cell: 9 })); p(0, 1.0, -0.56, 0.7, 0.07, 0.07, deco(P.black, { cell: 9 })); for (const v of [-0.62, 0.66]) { const [a, b, c] = p.pt(0, 0.26, v); mini('cyl', [a, b, c], [0.52, 0.14, 0.52], 0x14141c, 1.6, deg2(p), 0, Math.PI / 2); } const [a, b, c] = p.pt(0, 0.86, -0.68); mini('ico', [a, b, c], [0.18, 0.18, 0.1], 0xfff0c8, 5); };
  // Baut fn() und streckt alles, was dabei entsteht, um den Punkt (x, y, z)
  const scaled = (x, y, z, f, fn) => {
    const n = k.solids.length, d = k.decor.length, l = k.labels.length, at = (v) => [x + (v[0] - x) * f, y + (v[1] - y) * f, z + (v[2] - z) * f]; fn();
    for (const [list, from, decor] of [[k.solids, n, false], [k.decor, d, true]]) for (const b of list.splice(from)) { const c = k.put(b.verts.map(at), b.faces, { col: b.col, mat: b.mat, mats: b.mats, dir: b.dir, cell: b.cell * f, foot: b.foot, thin: b.thin, decor }); if (b.clip) c.clip = true; if (b.power !== undefined) c.power = b.power; }
    for (const t of k.labels.slice(l)) { [t.x, t.y, t.z] = at([t.x, t.y, t.z]); t.w *= f; t.h *= f; }
  };
  // Die Winkekatze: schaut nach Süden, Kaffeebecher statt Goldmünze (es ist halb vier Uhr nachts). Fuß bei (x, y, z)
  const katzenfigur = (x, y, z) => {
    const G0 = { mat: 'paint', col: 0xf2b430, foot: 'metal', cell: 0.9 }, G1 = { ...G0, decor: true }, G2 = { ...G0, col: 0xffd069 }, RD = { ...G1, col: 0xd23b34 }, BK = deco(0x1c1420, { cell: 9, mat: 'paint' }), n = 16;
    O(x, y, z, 3.5, 3.3, 0.28, 20, deco(0x8a5a2c, { cell: 1.6 })); O(x, y + 0.28, z, 3.1, 2.85, 0.42, 20, deco(0xd8413c, { mat: 'carpet', cell: 1.6 })); fang(fass(x, z, [[y, 3.47, 3.47], [y + 0.27, 3.27, 3.27], [y + 0.685, 2.84, 2.84]], 16, { foot: 'wood' })); // Sockel und Kissen
    const b = y + 0.7, stack = (rows, o, zz = z) => { for (let i = 0; i + 1 < rows.length; i++) band(x, zz, rows[i], rows[i + 1], n, o); };
    stack([[b, 2.0, 1.75], [b + 0.45, 2.35, 2.05], [b + 1.35, 2.38, 2.05], [b + 2.3, 2.02, 1.75], [b + 3.05, 1.5, 1.35]], G1);
    band(x, z, [b + 3.05, 1.62, 1.46], [b + 3.4, 1.62, 1.46], n, RD); // Halsband
    stack([[b + 3.4, 1.55, 1.35], [b + 3.95, 2.12, 1.75], [b + 4.7, 2.36, 1.9], [b + 5.4, 2.2, 1.78], [b + 6.0, 1.6, 1.3], [b + 6.3, 0.85, 0.7]], G1, z + 0.15);
    const zf = z + 0.15; // Kopfmitte
    fang(fass(x, z, [[b, 2.1, 1.85], [b + 1.35, 2.36, 2.03], [b + 3.4, 1.55, 1.38]], 10, G0)); fang(fass(x, zf, [[b + 3.4, 1.55, 1.35], [b + 4.7, 2.34, 1.88], [b + 6.28, 0.9, 0.75]], 10, G0));
    for (const q of [-1, 1]) { // Ohren, Augen mit schweren Lidern, Bäckchen, Schnurrhaare, Füße
      hull([[x + q * 0.55, b + 6.0, zf - 0.35], [x + q * 1.95, b + 5.45, zf - 0.35], [x + q * 0.7, b + 5.95, zf + 0.5], [x + q * 1.75, b + 5.5, zf + 0.5], [x + q * 1.72, b + 7.05, zf]], { ...G1, decor: true });
      hull([[x + q * 0.85, b + 6.02, zf + 0.42], [x + q * 1.62, b + 5.75, zf + 0.5], [x + q * 1.62, b + 6.72, zf + 0.14], [x + q * 0.85, b + 5.9, zf + 0.3], [x + q * 1.62, b + 5.7, zf + 0.3]], deco(0xff8fa0, { cell: 9 }));
      disc(x + q * 0.88, b + 4.82, zf + 1.72, 0.43, 'z', 0.24, BK, 12, 0.5); disc(x + q * 0.98, b + 4.98, zf + 1.86, 0.12, 'z', 0.06, deco(0xffffff, { mat: 'neon', cell: 9 }), 8).power = 0;
      hull([[0.36, 5.0, 1.5], [1.42, 4.8, 1.3], [0.36, 5.5, 1.4], [1.42, 5.5, 1.1], [0.36, 5.0, 1.96], [1.42, 4.8, 1.9], [0.4, 5.42, 1.88], [1.36, 5.42, 1.7]].map(([u, h, v]) => [x + q * u, b + h, zf + v]), { ...G2, decor: true, cell: 9 });
      disc(x + q * 1.5, b + 4.2, zf + 1.36, 0.27, 'z', 0.3, deco(0xff7f7a, { cell: 9 }), 10, 0.2);
      for (const [y0, y1] of [[4.42, 4.62], [4.24, 4.22], [4.06, 3.84]]) beam([x + q * 1.15, b + y0, zf + 1.66], [x + q * 2.75, b + y1, zf + 1.35], 0.05, 0.05, BK);
      beam([x, b + 4.18, zf + 1.86], [x + q * 0.24, b + 4.0, zf + 1.86], 0.08, 0.08, BK); beam([x + q * 0.24, b + 4.0, zf + 1.86], [x + q * 0.5, b + 4.14, zf + 1.8], 0.08, 0.08, BK);
      hull([[-0.62, 0, -0.3], [0.62, 0, -0.3], [-0.62, 0, 0.75], [0.62, 0, 0.75], [-0.45, 0.66, -0.3], [0.45, 0.66, -0.3], [-0.45, 0.5, 0.6], [0.45, 0.5, 0.6], [0, 0, 1], [0, 0.42, 0.85]].map(([u, h, v]) => [x + q * 1.2 + u, b + h, z + 1.5 + v]), G2);
      for (const u of [-0.2, 0.2]) beam([x + q * 1.2 + u, b + 0.12, z + 2.44], [x + q * 1.2 + u, b + 0.46, z + 2.3], 0.05, 0.08, BK);
    }
    hull([[x - 0.17, b + 4.44, zf + 1.8], [x + 0.17, b + 4.44, zf + 1.8], [x, b + 4.2, zf + 1.8], [x - 0.12, b + 4.42, zf + 1.98], [x + 0.12, b + 4.42, zf + 1.98], [x, b + 4.26, zf + 1.98]], deco(0xff6f7f, { cell: 9 }));
    for (const u of [-0.42, 0, 0.42]) beam([x + u, b + 6.2 - Math.abs(u) * 0.35, zf + 0.62], [x + u * 0.9, b + 5.72, zf + 1.44], 0.16, 0.08, deco(0xa8621c, { cell: 9 })); // Stirnstreifen
    for (const [q0, q1] of [[[b + 0.35, 1.25, 1.6], [b + 1.3, 1.5, 1.72]], [[b + 1.3, 1.5, 1.72], [b + 2.5, 1.05, 1.3]]]) band(x, z + 0.5, q0, q1, n, deco(0xffe6b0, { mat: 'paint', cell: 1.2 })); // heller Bauch
    blob(x, b + 3.02, z + 1.62, 0.36, 0.36, 0.36, deco(0xffd94a, { cell: 9 })); B(x - 0.24, b + 2.86, z + 1.9, x + 0.24, b + 2.94, z + 2.0, BK); // Glöckchen
    // linker Arm mit Becher
    hull([[1.45, 2.75, 0.4], [2.0, 2.35, 0.2], [2.1, 1.5, 0.5], [1.5, 1.4, 0.9], [1.3, 1.25, 1.9], [0.75, 1.3, 1.95], [0.8, 1.95, 1.95], [1.35, 2.0, 1.85], [1.1, 2.7, 0.9]].map(([u, h, v]) => [x + u, b + h, z + v]), { ...G2, decor: true });
    hull([[-0.52, -0.46], [0.52, -0.46], [0.72, 0], [0.52, 0.46], [-0.52, 0.46], [-0.72, 0]].flatMap(([u, v]) => [[x + 1.0 + u * 0.92, b + 1.35, z + 2.35 + v * 0.92], [x + 1.0 + u, b + 2.5, z + 2.35 + v]]), { decor: true, mat: 'plain', col: 0xf4efe2, cell: 1 }); fang(hull([[0.42, 1.36, 2.72], [1.58, 1.36, 2.72], [0.36, 2.48, 2.76], [1.64, 2.48, 2.76], [0.4, 1.3, 1.9], [1.96, 1.42, 0.55], [1.96, 2.3, 0.3], [1.4, 2.72, 0.42], [0.5, 2.48, 1.95], [1.5, 1.32, 1.9]].map(([u, h, v]) => [x + u, b + h, z + v]), G0));
    B(x + 0.55, b + 2.5, z + 1.98, x + 1.45, b + 2.52, z + 2.72, deco(0x4a2716, { thin: true })); for (const [a0, b0, c0, d0] of [[1.68, 2.3, 2.02, 2.3], [2.02, 2.3, 2.02, 1.65], [2.02, 1.65, 1.62, 1.6]]) beam([x + a0, b + b0, z + 2.35], [x + c0, b + d0, z + 2.35], 0.14, 0.14, deco(0xf4efe2, { cell: 9 }));
    text('NUR NOCH', x + 1.0, b + 2.12, z + 2.8, 0, 0.92, 0.34, '#c22f2a'); text('5 MINUTEN', x + 1.0, b + 1.78, z + 2.79, 0, 0.92, 0.34, '#c22f2a');
    // rechter Arm winkt: Oberarm fest, Unterarm mit Pfote als bewegte Deko, dazu ein unsichtbarer Fangkörper für den Haken
    hull([[-1.2, 2.95, 0.6], [-1.5, 2.2, 0.3], [-2.1, 1.7, 0.2], [-2.75, 2.9, 0.35], [-2.8, 3.5, 0.9], [-2.1, 3.5, 1.1], [-1.6, 2.4, 1.0], [-2.2, 3.4, 0.3]].map(([u, h, v]) => [x + u, b + h, z + v]), { ...G2, decor: true });
    beam([x + 0.6, b + 0.5, z - 1.7], [x + 1.9, b + 0.6, z - 2.6], 0.6, 0.6, { ...G2, decor: true }); beam([x + 1.9, b + 0.6, z - 2.6], [x + 2.6, b + 1.9, z - 2.5], 0.55, 0.55, { ...G2, decor: true }); // Schwanz
    clip(x - 3.1, b + 1.9, z + 0.2, x - 1.8, b + 6.3, z + 1.4); // hier fasst der Haken
  };

  // Figur in Größe f, dazu der winkende Unterarm (bewegte Deko), Kaffeedampf und Licht
  const katze = (x, y, z, f) => {
    scaled(x, y, z, f, () => katzenfigur(x, y, z));
    const b = y + 0.7 * f, gold = lin(0xffc95a, 3.2), rosa = lin(0xff7f8f, 3.4), at = (u, h, v) => [x + u * f, b + h * f, z + v * f], ball = (q, m, c, rx = 0) => ({ p: q.map((v) => v * f), s: m.map((v) => v * f), rx, c, haze: 0 });
    movers.push({ parts: { ico: [ball([0, 0, 0], [1.05, 2.6, 1.05], gold, 0.12), ball([0, 1.35, 0.22], [1.5, 1.35, 1.4], gold), ball([0, 1.28, 0.8], [0.6, 0.5, 0.36], rosa), ...[-0.42, 0, 0.42].map((u) => ball([u, 1.72 - Math.abs(u) * 0.35, 0.74], [0.28, 0.3, 0.26], rosa))] },
      path: [at(-2.45, 4.35, 0.75), at(-2.4, 4.0, 1.0), at(-2.45, 4.35, 0.78), at(-2.5, 4.55, 0.55)], speed: 1.7, closed: true, face: false });
    movers.push({ parts: { ico: [{ p: [0, 0, 0], s: [0.45, 0.4, 0.45], c: [2.6, 3.2, 2], haze: 0 }] }, path: [at(1.1, 2.7, 2.35), at(1.5, 3.4, 2.7), at(1.7, 4.4, 2.6)], speed: 0.7, count: 4, face: false });
    for (const [u, h, v, w] of [[-3.6, 3.2, 5.4, 10], [3.6, 3.2, 5.4, 10], [0, 6.6, 6, 9], [-4.5, 4.5, -3.5, 7], [4.5, 4.5, -3.5, 7]]) glow(x + u * f, y + h * f, z + v * f, 0xffc890, w * f, 13 * f);
  };

  // Badeente am Kranhaken: Hakenpunkt
  const ente = (x, y, z, deg) => {
    const G3 = { mat: 'paint', col: 0xffcf2e, foot: 'metal', cell: 2 }, p = thing(x, y, z, deg); fass(x, z, [[y, 0.75, 0.75], [y + 0.5, 1.35, 1.35], [y + 1.15, 1.0, 1.0]], 12, G3);
    const [a, , c] = p.pt(0, 0, 0.5); fass(a, c, [[y + 1.1, 0.5, 0.5], [y + 1.5, 0.74, 0.74], [y + 2.1, 0.58, 0.58]], 10, G3);
    hull([[-0.34, 1.44, 1.1], [0.34, 1.44, 1.1], [-0.3, 1.62, 1.1], [0.3, 1.62, 1.1], [-0.3, 1.5, 1.62], [0.3, 1.5, 1.62], [0, 1.58, 1.7]].map(([u, h, v]) => p.pt(u, h, v)), deco(0xff6a2a, { mat: 'paint', cell: 9 })); for (const u of [-0.3, 0.3]) mini('ico', p.pt(u, 1.76, 1.12), [0.16, 0.2, 0.12], 0x14141c, 1); hull([[-0.3, 0.9, -1.0], [0.3, 0.9, -1.0], [0, 1.6, -1.6], [-0.2, 0.6, -1.2], [0.2, 0.6, -1.2]].map(([u, h, v]) => p.pt(u, h, v)), deco(0xffcf2e, { mat: 'paint', cell: 9 }));
    hakenring(x, y + 0.55, z, 1.62); glow(x + 1.5, y + 2.6, z + 2, 0xffe0a0, 7, 8); glow(x - 1.5, y - 1, z - 1.5, 0xffe0a0, 6, 8);
  };

  /* ================================================================ Boden und Rand */
  const T0 = -13.5, T1 = 10.7, TN = -9, TS = 0; // Tunnel der U-Bahn
  const strasse = { mat: 'asphalt', mats: ['plain', 'asphalt', 'plain', 'plain', 'plain', 'plain'], col: P.street, cell: 1.3 };
  pour([[-45, -39, 45, 39, 'street'], [-19.5, -6, -12.9, -2.6, 'loch'], [10.1, -6, 16.7, -2.6, 'loch'], [T0, TN, T1, TS, 'loch']], -7, strasse);
  pour([[T0, TN, T1, TS, 'dach'], [T0, -6, -12.9, -2.6, 'loch'], [10.1, -6, T1, -2.6, 'loch'], [-11.8, -3, -8, -0.2, 'loch']], -0.6, strasse);
  lay(-40, -17, -21, 25, 'ruin', P.plaza); lay(-40, -39, -29.4, -17, 'concrete', P.park); lay(-24.6, -33, -0.4, -22.4, 'dots', 0x5a3b86); lay(4.4, -39, 26.6, -22.4, 'tiles', 0x9aa3b8); lay(31, -39, 45, -22.4, 'checker', 0x3f8f97);
  lay(-20.6, -12.6, -12.2, -6, 'tiles', 0x9aa3b8); lay(-20.6, -2.6, -12.2, 8.6, 'tiles', 0x9aa3b8); lay(-7.6, -12.6, 8, 8.6, 'checker', 0xa8403c); lay(24.4, -12.6, 36.6, 8.6, 'dots', 0x8a2f45); lay(24, 18.4, 36.6, 31.6, 'plain', 0x5d6a80);
  lay(-21, 18, 12, 25.4, 'tiles', 0x8a7aa0); lay(-3.6, 25.8, 11.6, 39, 'wood', 0x9a6a44); lay(-45, 25.4, -25, 39, 'checker', 0xa86a4a);

  // Nachbarhäuser rundum: sichtbar nur Vorderseite und Dach, davor unsichtbar zu bis y = 45
  const rim = (x0, z0, x1, z1, h, col, mat = 'windows') => {
    const side = x1 <= -45 ? 3 : x0 >= 45 ? 5 : z1 <= -39 ? 4 : 2, v = [[x0, -7.2, z0], [x1, -7.2, z0], [x1, -7.2, z1], [x0, -7.2, z1], [x0, h, z0], [x1, h, z0], [x1, h, z1], [x0, h, z1]], F = { 1: [7, 6, 5, 4], 2: [0, 4, 5, 1], 3: [1, 5, 6, 2], 4: [2, 6, 7, 3], 5: [3, 7, 4, 0] };
    k.put(v, [F[1], F[side]], { decor: true, thin: true, mat, mats: ['concrete', mat], col, cell: 2.2 });
    clip(side === 5 ? 44.995 : x0, -7.2, side === 2 ? 38.995 : z0, side === 3 ? -44.995 : x1, h, side === 4 ? -38.995 : z1); // hält Schüsse und Haken, die Himmelswand davor lässt sie durch
  };
  for (const [x0, z0, x1, z1] of [[-49, -43, -44.99, 43], [44.99, -43, 49, 43], [-44.99, -43, 44.99, -38.99], [-44.99, 38.99, 44.99, 43]]) skywall(x0, -7.2, z0, x1, 45, z1);
  for (const [x0, z0, x1, z1] of [[-48.9, -42.9, -45, 42.9], [45, -42.9, 48.9, 42.9], [-45, -42.9, 45, -39], [-45, 39, 45, 42.9]]) B(x0, -7.1, z0, x1, -0.02, z1, deco(P.black, { cell: 99 })); // verdeckt die Seiten des Bodens
  rim(-49, -43, -45, -8, 17, 0x5b5480); rim(-49, -8, -45, 18, 12, 0x6a4a6e); rim(-49, 18, -45, 43, 14, 0x4d5a86);
  rim(-45, -43, -20, -39, 18, 0x54608c); rim(-20, -43, 2, -39, 13, 0x7a4d72); rim(2, -43, 28, -39, 15, 0x4d5a86); rim(28, -43, 49, -39, 17, 0x5b5480);
  rim(-45, 39, -23, 43, 13, 0x7a4d72); rim(-23, 39, 14, 43, 15, 0x54608c); rim(14, 39, 49, 43, 12, 0x5b5480);
  rim(45, -39, 49, -20, 9, 0x4d5a86); rim(45, -20, 49, 39, 3.4, 0x6a4a6e, 'plain');

  /* ================================================================ Parkhaus (Nordwest) */
  const beton = { mat: 'concrete', col: P.park, cell: 1.6 }, belag = { mat: 'concrete', col: 0x77758a, cell: 1.6 };
  for (const y of [4.7, 9.4]) { B(-45, y - 0.4, -39, -29.4, y, -31.7, belag); B(-40, y - 0.4, -31.7, -33.4, y, -27.3, belag); B(-40, y - 0.4, -27.3, -29, y, -17, belag); }
  B(-45, 4.3, -20, -40, 4.7, -17, belag);
  B(-45, 13.6, -39, -36, 14, -33.4, belag); B(-45, 13.6, -33.4, -29.4, 14, -31.7, belag); B(-45, 13.6, -31.7, -33.4, 14, -28, belag); B(-40, 13.6, -28, -33.4, 14, -27.3, belag); B(-40, 13.6, -27.3, -29, 14, -17, belag);
  ramp(-45, -31.7, -40, -18, 0, 4.7, 'n', belag); ramp(-45, -31.7, -40, -20, 4.7, 9.4, 'n', { thick: 0.4, ...belag });
  // Aufzugschacht (kaputt, zum Hochspringen): Türen nach Westen
  B(-33.4, 0, -31.7, -33, 13.6, -31, beton); B(-33.4, 0, -28, -33, 13.6, -27.3, beton); for (const [lo, hi] of [[3.4, 4.3], [8.1, 9], [12.8, 13.6]]) B(-33.4, lo, -31, -33, hi, -28, beton);
  B(-33, 0, -31.7, -29.4, 13.6, -31.3, beton); B(-33, 0, -27.7, -29.4, 13.6, -27.3, beton);
  // Ostwand: an der Walljump-Gasse zu, vorn offen mit Brüstung, hinten zwei Tore in die Nordgasse
  for (const [lo, hi] of [[3.4, 4.7], [8, 9.4]]) B(-29.4, lo, -39, -29, hi, -33.4, beton); B(-29.4, 0, -33.4, -29, 14, -27.3, beton);
  X('z', -39, -33.4, [[-36, 9.4], [-29, 9.4], [-29, 11.22], [-36, 13.5]], beton);
  for (const y of [4.7, 9.4]) { wall('z', -29.4, 0.4, -27.3, -17, y, y + 1, [[-26.4, -23.4, y, y + 1]], beton); wall('x', -17.4, 0.4, -40, -29.4, y, y + 1, y < 5 ? [[-38.9, -35.6, y, y + 1]] : [], beton); }
  for (const [x, z] of [[-39.8, -17.2], [-34.4, -17.2], [-29.2, -17.2], [-29.2, -22.2]]) B(x - 0.215, 0, z - 0.215, x + 0.215, 13.61, z + 0.215, beton);

  { // Parkhaus-Kram: Röhren, Autos, Schilder, Aufzug
    const roehre = (x0, x1, z, y, c = 0xd8ecff) => { tube(x0, y - 0.1, z - 0.09, x1, y, z + 0.09, c, 'u', 2.2); glow((x0 + x1) / 2, y - 0.8, z, c, 8, 12); };
    for (const y of [4.3, 9, 13.6]) for (const z of [-20.5, -25.6, -35.4]) roehre(-37.6, -32.6, z, y, y > 9 ? 0xffd9a0 : 0xcfe6ff);
    auto(-31.6, 0, -20.2, 90, 0xd8463c); auto(-31.8, 0, -23.6, 90, 0x3f7fc4); auto(-35.6, 0, -36.4, 0, 0xe8c23a); auto(-37.7, 4.7, -24.6, -90, 0x4fae86); auto(-31.5, 9.4, -20, 90, 0xe8e2d4); auto(-33, 14, -24.8, 90, 0xc84f8a); auto(-33, 14, -21.4, 90, 0x5a6fc0);
    for (const [y, t] of [[0, 'EBENE 0: VOLL'], [4.7, 'EBENE 1: AUCH VOLL'], [9.4, 'EBENE 2: NÖ']]) { box(-34.4, y + 3.35, -16.95, 0, 4.6, 0.62, y ? NE.gelb : NE.rot, t, { t: 0.12 }); for (const x of [-39.8, -34.4, -29.2]) B(x - 0.235, y + (y ? 1.5 : 0.7), -17.435, x + 0.235, y + (y ? 1.9 : 1.1), -16.965, deco(P.yellow, { cell: 9, thin: true })); }
    for (const y of [4.7, 9.4]) { B(-39.99, y + 1, -17.44, -29.01, y + 1.08, -16.95, deco(P.yellow, { cell: 6 })); B(-29.44, y + 1, -27.3, -28.95, y + 1.08, -26.4, deco(P.yellow, { cell: 6 })); B(-29.44, y + 1, -23.4, -28.95, y + 1.08, -17.44, deco(P.yellow, { cell: 6 })); }
    // kaputter Aufzug: Walljump-Schacht mit Leuchtstreifen
    for (const [y, t] of [[3.42, 'AUFZUG KAPUTT. SPRING HALT.'], [8.12, 'IMMER NOCH KAPUTT.'], [12.82, 'FAST GESCHAFFT.']]) box(-33.46, y, -29.5, -90, 3.9, 0.6, NE.gruen, t, { t: 0.1 });
    for (const z of [-31.3, -27.7]) for (const x of [-32.2, -30.2]) tube(x - 0.07, 0.4, z < -29 ? z : z - 0.07, x + 0.07, 13.3, z < -29 ? z + 0.07 : z, MOVE.shaft, z < -29 ? 's' : 'n', 0.8);
    note(-29.44, 1.2, -29.5, -90, 2.2, 1.5, ['LETZTE WARTUNG:', '1987', '(SCHÖN WAR’S)'], 0xf3ead2); glow(-31.2, 7, -29.5, MOVE.shaft, 4, 8);
    // Kasse und Schranke an der Ausfahrt, P-Würfel
    B(-36.9, 14, -32.9, -35.3, 16.4, -31.9, { mat: 'plain', col: 0xd8463c, foot: 'metal', cell: 1.6 }); box(-36.96, 15.3, -32.4, -90, 0.9, 0.8, 0xffe9b8, 'KASSE', { t: 0.08 }); box(-36.1, 16.45, -32.4, -90, 2.3, 0.62, NE.gelb, 'AUSFAHRT', { both: true }); note(-36.96, 14.35, -32.4, -90, 0.95, 0.85, ['BREMSEN', 'IST', 'FREIWILLIG'], 0xffe27a);
    beam([-35.7, 15, -33.6], [-35.3, 18.6, -33.9], 0.16, 0.16, deco(0xf4efe2, { mat: 'hazard', cell: 9 })); B(-30.4, 14, -18.4, -30.0, 16.2, -18.0, deco(P.dark)); B(-31.4, 16.2, -19.4, -29, 18.6, -17, { mat: 'plain', mats: only('nesw'), col: NE.blau, foot: 'metal', cell: 9 }); for (const [q, m, yaw] of [[0, 1, 0], [1, 0, 90], [0, -1, 180], [-1, 0, -90]]) schrift('P', -30.2 + q * 1.2, 17.4, -18.2 + m * 1.2, yaw, 2, 1.9);
    box(-34.5, 11.2, -16.94, 0, 8.6, 1.2, NE.blau, 'PARKHAUS AM ENDE', { t: 0.14 }); note(-38, 2.95, -16.96, 0, 1.6, 1.7, ['1. STUNDE: 8 €', '2. STUNDE: AUCH', 'SCHEIN WEG: TJA'], 0xf3ead2);
  }

  /* ================================================================ Auffahrt West: hoch zum Parkhaus oder 38 m Slide hinunter zur Schanze */
  const gelb = { mat: 'plain', col: P.yellow, foot: 'metal', cell: 1.3 };
  X('x', -45, -40, [[8, 0], [-28, 14], [-28, 13.5], [6.7, 0]], gelb);
  // Ausfahrt Nord: Slide-Hang mit Schanze aufs Bahnhofsdach
  const exit = [[-36, 14], [-14.5, 7], [-12, 6.6], [-9.5, 6.6], [-7.5, 6.92], [-3.2, 8.5]];
  for (let i = 0; i + 1 < exit.length; i++) { const [a, b] = [exit[i], exit[i + 1]]; X('z', -39, -33.4, [a, b, [b[0], b[1] - 0.5], [a[0], a[1] - 0.5]], gelb); }

  { // Leuchtkanten, Pfeile, Stützen, Raum unter der Auffahrt
    const hN = (x) => { for (let i = 0; i + 1 < exit.length; i++) if (x <= exit[i + 1][0]) { const [a, b] = [exit[i], exit[i + 1]]; return a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]); } return 8.5; };
    for (let i = 0; i + 1 < exit.length; i++) for (const z of [-38.94, -33.46]) kante([exit[i][0], exit[i][1] + 0.05, z], [exit[i + 1][0], exit[i + 1][1] + 0.05, z], NE.warm, 0.5);
    for (let x = -32.5; x < -4; x += 3.6) winkel(x, -36.2, hN, 1, 0, 1.7, 0xfff0c0); for (const x of [-22, -9]) B(x - 0.3, 0, -38.9, x + 0.3, hN(x) - 0.5, -38.2, { mat: 'concrete', col: P.park, cell: 2 });
    const hW = (x, z) => (8 - z) * 14 / 36; for (const x of [-44.94, -40.06]) kante([x, 0.1, 7.7], [x, 14.05, -28], NE.warm, 0.5); for (let z = 5; z > -27; z -= 4) winkel(-42.5, z, hW, 0, -1, 1.5, 0xfff0c0);
    for (const x of [-44.94, -40.06]) kante([x, 0.65, 13.5], [x, 3.45, 18], NE.warm, 0.5); winkel(-42.5, 16.8, (x, z) => (z > 15.5 ? 1.6 + (z - 15.5) * 0.72 : z > 13.5 ? 0.6 + (z - 13.5) * 0.5 : (z - 11) * 0.24), 0, 1, 1.5, 0xfff0c0); note(-39.96, 0.9, 16.6, 90, 1.5, 1.1, ['BITTE NICHT', 'BREMSEN'], 0xffe27a);
    X('x', -45, -40, [[-1, 0], [6.7, 0], [-1, 2.98]], { mat: 'brick', col: 0x8a5a6a, cell: 1.6 }); kiste(-44.28, 0, -1.72, 1.4, 0); siesta(-44.28, 1.4, -1.72, 0.6, 0xd88a4a); tube(-44.96, 3.2, -14, -44.88, 3.3, -6, NE.pink, 'e', 1.2); glow(-42.5, 3, -10, 0xff8fb0, 5, 9);
    R(-44, 0, -11.4, 1.1, 0.28, 2.1, 6, deco(0x5a6fc0, { mat: 'stripes', cell: 9 })); note(-44.96, 1.2, -11.4, 90, 1.7, 0.9, ['SCHLAFPLATZ.', 'IST GRAD WEG.'], 0xf3ead2); tonne(-41, -15.2, 90);
  }

  /* ================================================================ Daddeldom (Spielhalle) */
  const lila = { mat: 'plain', col: P.violet, cell: 1.5 };
  shell(-25, -33.4, 0, -22, 0, 7.5, { s: [[-22.5, -18.5, 0, 3.4], [-16.2, -10.8, 1.1, 3.4], [-8.5, -4.5, 0, 3.4]], n: [[-14, -10.6, 0, 3.4]], w: [[-26.5, -23.5, 4, 7.5]], e: [[-31.5, -28.5, 4, 7.5], [-27, -24, 0, 3.4]] }, lila);
  holed(-25, -33.4, 0, -22, 7.5, 8, [-13.4, -28.9, -10.6, -24.8], { mat: 'concrete', col: P.violet, cell: 1.6 });
  const galerie = { mat: 'plain', col: 0x8d63c4, foot: 'metal', cell: 1.6 };
  B(-24.6, 3.6, -33, -21.6, 4, -22.4, galerie); B(-21.6, 3.6, -33, -3.4, 4, -30, galerie); B(-3.4, 3.6, -33, -0.4, 4, -22.4, galerie);
  flight(-21.6, -27.6, -14.6, -25.2, 0, 4, 'w', { col: P.pink });
  {
    const automat = (x, z, deg, col, name, bild, y = 0) => {
      const p = thing(x, y, z, deg); hull([-0.42, 0.42].flatMap((u) => [[-0.45, 0], [0.4, 0], [0.45, 0.95], [0.12, 1.12], [0.02, 1.62], [0.34, 1.7], [0.34, 2.02], [-0.45, 2.02]].map(([v, h]) => p.pt(u, h, v))), { mat: 'plain', col, foot: 'metal', cell: 3, decor: !y });
      face(p, 0, 1.1, 0.16, 0.68, 0.52, bild, 0.9); face(p, 0, 1.7, 0.36, 0.8, 0.3, NE.gelb, 0.7); const [a, c, d] = p.pt(0, 1.85, 0.36); schrift(name, a, c, d, deg, 0.76, 0.2); mini('ico', p.pt(-0.2, 1.04, 0.32), [0.09, 0.09, 0.09], 0xff3a3a, 5); mini('ico', p.pt(0.1, 1.04, 0.32), [0.09, 0.09, 0.09], 0x39ff8a, 5);
    };
    const A = [['SOCKEN-SLALOM', 0xc23a5a, 0x3fd0ff], ['MÜCKE GEGEN MENSCH', 0x3a6fc0, 0x7dff5a], ['PARKPLATZ-DUELL', 0xe08a2c, 0xff5ac0], ['EINKAUFSWAGEN-GP', 0x2f8f7a, 0xffd23e], ['STAPEL-STRESS', 0x6a4ac0, 0x5affd0], ['TURBO-TOAST', 0xc24a3a, 0xffa03a], ['MIAU-MIAU 3000', 0x3f7f9a, 0xff7ab0]];
    [[-19.8, -32.4, 0], [-18.6, -32.4, 0], [-17.4, -32.4, 0], [-16.2, -32.4, 0], [-9, -32.4, 0], [-7.8, -32.4, 0], [-6.6, -32.4, 0], [-1, -30.8, -90], [-1, -29.6, -90], [-1, -28.4, -90], [-8.2, -27.6, 0], [-7, -27.6, 0], [-8.2, -28.6, 180], [-7, -28.6, 180]].forEach(([x, z, d], i) => automat(x, z, d, A[i % 7][1], A[i % 7][0], A[i % 7][2]));
    for (const [x0, z0, x1, z1] of [[-20.22, -32.85, -15.78, -32.06], [-9.42, -32.85, -6.18, -32.06], [-1.45, -31.22, -0.55, -27.98], [-8.62, -29.05, -6.58, -27.15]]) clip(x0 - 0.015, 0, z0 - 0.015, x1 + 0.015, 2.035, z1 + 0.015); // je Reihe ein Fangkörper
    automat(-24.1, -30.4, 90, 0xc23a5a, 'OMAS ERSTER', 0x7dff5a, 4);
    { const p = thing(-17.05, 0, -23.03, 180); p(0, 0, 0, 1.5, 0.9, 1.3, deco(0xe8408a)); p(0, 0.9, 0, 1.4, 1.2, 1.2, { mat: 'glass', col: 0xffffff, foot: 'metal', cell: 3 }); p(0, 2.1, 0, 1.5, 0.4, 1.3, deco(0xe8408a)); fang(p(0, 0, 0, 1.47, 2.485, 1.27, { foot: 'metal' })); face(p, 0, 2.14, 0.66, 1.4, 0.32, NE.gelb, 0.8); const [a, c, d] = p.pt(0, 2.3, 0.66); schrift('GREIFT NIE. VERSPROCHEN.', a, c, d, 180, 1.3, 0.26); }
    B(-5.4, 0, -26.4, -3.8, 0.82, -23.6, { mat: 'plain', col: 0x3a4a9a, foot: 'metal', cell: 3 }); { const m = mark(-5.25, -26.25, -3.95, -23.75, 0x1fb4e8, 0.82, { mat: 'neon' }); m.power = 0.6; mark(-5.25, -25.05, -3.95, -24.95, 0xff4f7a, 0.83); }
    B(-24.6, 0, -29.6, -23.4, 1.05, -26.4, { mat: 'plain', col: 0x3a6fc0, foot: 'wood', cell: 2 }); box(-24.52, 2.0, -28, 90, 3.4, 1.0, NE.pink, ['PREISE: 10.000 PUNKTE', '= 1 RADIERGUMMI'], { t: 0.1 }); for (let i = 0; i < 10; i++) mini('ico', [-24.42, 1.4 + (i % 2) * 0.4, -29.4 + i * 0.32], [0.3, 0.32, 0.3], [0xff8fb0, 0x9ad8ff, 0xffe27a, 0xb0f08a][i % 4], 2.6, i);
    // Tanzmatte: wirft dich durchs Dachfenster
    for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) mark(-12 + i * 1.02 - 0.48, -25.6 + j * 1.02 - 0.48, -12 + i * 1.02 + 0.48, -25.6 + j * 1.02 + 0.48, (i + j) % 2 ? 0xff2f86 : 0x18c4ff, 0.02, { mat: i || j ? 'neon' : 'dark' }).power = 0.5; box(-12, 4.5, -29.9, 0, 5.4, 0.8, NE.cyan, 'TANZ, BIS DU FLIEGST', { t: 0.12 });
    for (const [x0, z0, x1, z1] of [[-13.4, -28.96, -10.6, -28.9], [-13.4, -24.8, -10.6, -24.74]]) tube(x0, 8, z0, x1, 8.1, z1, NE.pink, 'ons', 0.8);
    for (const z of [-32.92, -22.48]) tube(-24.5, 7.2, z - 0.05, -0.5, 7.3, z + 0.05, NE.pink, z < -30 ? 's' : 'n', 1.4); tube(-21.6, 3.62, -29.98, -3.4, 3.7, -29.92, NE.cyan, 's', 1.2); tube(-21.58, 3.62, -30, -21.52, 3.7, -27.6, NE.cyan, 'e', 1.2);
    for (const [x, y, z, c] of [[-18, 3, -31, 0xff6ab0], [-7.8, 3, -31, 0x7ad0ff], [-2, 3, -27, 0xff8a5a], [-7, 6, -25, 0xc48aff], [-18.5, 6.4, -24, 0xff7ab0], [-23, 3, -25, 0x7ad0ff], [-23, 6.4, -30, 0xc48aff], [-12, 5.4, -31.4, 0x7ad0ff]]) glow(x, y, z, c, 6, 9);
    box(-6.6, 5.6, -32.9, 0, 5.6, 0.7, NE.pink, 'NUR NOCH EIN SPIEL (SEIT 2009)', { t: 0.1, power: 0.6 });
    // Fassade und Dach: Leuchtschrift, Pixelkatze, Klimakästen
    neon('DADDELDOM', -13.5, 4.4, -21.86, 2.1, [NE.pink, NE.cyan], { light: 1.1 }); for (const x of [-20.5, -6.5]) { B(x - 2.4, 3.55, -22, x + 2.4, 3.7, -20.9, { mat: 'plain', col: 0xe8408a, foot: 'metal', cell: 3 }); tube(x - 2.4, 3.5, -20.98, x + 2.4, 3.55, -20.9, NE.gelb, 'us', 1); glow(x, 2.8, -20.8, 0xffb0d0, 4, 8); }
    B(-9.4, 8, -23.6, -3.6, 12.6, -23.3, { mat: 'plain', col: 0x241a44, foot: 'metal', cell: 3 }); for (const e of [0, 180]) { const p = thing(-6.5, 8.35, -23.45, e); ['.1.....1.', '.11...11.', '.1111111.', '.1211121.', '.1111111.', '.1123211.', '..11111..'].forEach((r, j) => { for (let i = 0; i < 9;) { let n = i + 1; while (n < 9 && r[n] === r[i]) n++; if (r[i] !== '.') face(p, (i + n) / 2 * 0.56 - 2.52, (6 - j) * 0.56, 0.17, (n - i) * 0.56 - 0.05, 0.51, [0, NE.pink, 0x18c4ff, NE.gelb][r[i]], 0.35); i = n; } }); }
  }

  /* ================================================================ Bahnhof */
  const blau = { mat: 'brick', col: P.blue, cell: 1.6 };
  wall('x', -22.4, 0.4, 4, 12, 0, 10.5, [[5.5, 10.5, 0, 3.8], [5.5, 10.5, 6.2, 9.4]], blau); wall('x', -22.4, 0.4, 12, 27, 0, 5.2, [[12.5, 19.5, 0, 4.6], [21.5, 25.5, 0, 3.4]], blau);
  wall('z', 4, 0.4, -39, -22.4, 0, 10.5, [[-29, -26, 0, 3.4], [-31.5, -28.5, 6.2, 9.2]], blau); wall('z', 26.6, 0.4, -39, -22.4, 0, 5.2, [[-31, -28, 0, 3.4]], blau);
  const saal = { ...blau, col: 0x7f92c4, mats: ['plain', 'tiles', 'brick', 'brick', 'brick', 'brick'] }; B(4.4, 5.2, -29, 12, 6.2, -22.4, saal); B(7.8, 5.2, -36, 12, 6.2, -29, saal); B(4.4, 5.2, -39, 12, 6.2, -36, saal); // Wartesaal oben, Loch für die Treppe
  flight(4.4, -36, 7.8, -25.2, 0, 6.2, 'n', { col: P.cream, full: true, base: 0 });
  B(20, 5.2, -39, 27, 10.5, -22, { ...blau, mats: ['plain', 'plain', 'brick', 'brick', 'brick', 'brick'] }); B(4, 10.5, -39, 27, 11, -22, { mat: 'concrete', col: P.blue, cell: 1.6 });
  B(4.4, 0, -39, 26.6, 5.2, -38.96, deco(0xc9b98a, { mat: 'tiles', cell: 1.6 })); B(4.4, 6.2, -39, 20, 10.5, -38.96, deco(0xc9b98a, { mat: 'tiles', cell: 1.8 }));
  ledCurve(6.5, -28.5, 8.9, 0, 11, 16.2, 3);
  X('z', -29, -23, [[22.8, 11], [27, 12.6], [27, 11]], gelb); // kleine Schanze zum Waschsalon
  for (const x of [23.6, 25]) winkel(x + 1.2, -26, (a) => 11 + (a - 22.8) * 0.381, 1, 0, 1.6, 0xfff0c0);
  {
    const holz = { mat: 'wood', col: 0xa87048, foot: 'wood', cell: 1.6 };
    box(8, 4.05, -21.9, 0, 7.6, 0.95, NE.blau, 'BAHNHOF MÜDINGEN'); box(23.5, 3.6, -21.9, 0, 4.6, 0.7, NE.gelb, 'GEPÄCK & GEDULD');
    disc(23.5, 8.2, -21.85, 1.5, 'z', 0.2, deco(P.dark, { cell: 9 }), 16); { const b = disc(23.5, 8.2, -21.78, 1.32, 'z', 0.12, { mats: [], cell: 9, col: 0xfff0d0, mat: 'neon' }, 16); b.power = 0.5; } for (const [dx, dy, w] of [[0.62, 0.12, 0.13], [0.35, 0.95, 0.09]]) beam([23.5, 8.2, -21.68], [23.5 + dx, 8.2 + dy, -21.68], w, 0.05, deco(P.black, { cell: 9 })); // 3:12 Uhr
    box(14, 3.05, -30.4, 0, 6.6, 1.75, NE.gelb, ['03:12  BETT · FÄLLT AUS', '03:17  KAFFEE · GLEIS 1', '03:30  FEIERABEND · +5 STD'], { both: true, power: 0.6 }); for (const x of [11.4, 16.6]) mini('box', [x, 5, -30.4], [0.05, 0.5, 0.05], P.black, 1);
    B(14, 0, -35.2, 18, 1.1, -34.2, holz); B(14, 1.1, -35.2, 18, 2.6, -35.1, deco(0x9ad0e0, { mat: 'glass' })); box(16, 2.6, -34.7, 0, 3.8, 0.55, NE.cyan, 'AUSKUNFT: KEINE AHNUNG', { t: 0.7 });
    B(20.4, 0, -38.96, 26.6, 2.1, -38.2, { mat: 'plain', col: 0x3f8f9a, foot: 'metal', cell: 1.6 }); for (let i = 0; i < 12; i++) mini('box', [20.8 + (i % 6) * 1, i < 6 ? 1.55 : 0.55, -38.18], [0.82, 0.86, 0.04], i === 8 ? 0xffd23e : 0x56b0ba, 1.7); note(23.4, 2.3, -38.9, 0, 3.6, 0.8, ['FACH 13 NICHT ÖFFNEN.', 'ES SCHLÄFT.'], 0xffe27a);
    for (const [x, z] of [[17.6, -26.2], [10.6, -33.4]]) { B(x - 1.3, 0, z - 0.4, x + 1.3, 0.46, z + 0.4, holz); for (const u of [-1.2, 0, 1.2]) { mini('box', [x + u, 0.6, z], [0.06, 0.28, 0.06], P.dark, 2); mini('box', [x + u, 0.75, z], [0.08, 0.05, 0.6], P.dark, 2); } }
    B(24.9, 0, -26.9, 26.5, 2.2, -24.9, { mat: 'plain', col: 0xd8463c, foot: 'metal', cell: 2 }); box(24.84, 1.5, -25.9, -90, 1.7, 0.6, 0xfff0d0, ['FOTOS.', 'AUGEN ZU? GUT.'], { t: 0.1 });
    for (const [x, z] of [[9.8, -26], [9.8, -36], [16, -26], [16, -37], [23.4, -29], [23.4, -35.4]]) { tube(x - 1.4, 5.08, z - 0.1, x + 1.4, 5.18, z + 0.1, 0xffe4b8, 'u', 1.4); glow(x, 4.2, z, 0xffdcae, 5, 10); }
    // Wartesaal oben
    for (const z of [-26.4, -37.4]) { B(9, 6.2, z - 0.4, 11.4, 6.66, z + 0.4, holz); } B(4.5, 6.2, -38.9, 5.7, 8.2, -38, { mat: 'plain', col: 0xe8408a, foot: 'metal', cell: 2 }); { const p = thing(5.1, 6.2, -38, 0); face(p, 0, 0.75, 0.01, 0.95, 1.1, 0x9adfff, 0.8); const [a, c, d] = p.pt(0, 0.45, 0.02); schrift('WARM? KALT? JA.', a, c, d, 0, 0.95, 0.24, 0xfdf3df, 3); }
    box(8.2, 9.3, -38.9, 0, 5, 0.7, NE.gelb, 'WARTESAAL (WARTET MIT)', { t: 0.1 }); for (const z of [-26, -35.4]) { tube(6.8, 10.38, z - 0.1, 9.8, 10.48, z + 0.1, 0xffe4b8, 'u', 1.5); glow(8.3, 9.4, z, 0xffdcae, 5, 10); }
    for (const [x, y, z, w, h, c] of [[11.4, 6.5, -30.3, 0.8, 0.6, 0x2f8f7a], [11.3, 6.95, -30.2, 0.62, 0.3, 0xffb52e], [11.5, 6.62, -29.5, 0.5, 0.84, 0xe8408a]]) mini('box', [x, y, z], [w, h, 0.34], c, 2, 1.3 + w); boden('WARTEN KANN JEDER', 9.9, 6.2, -32.4, 0, 3.4, 0.5, 0x39d5ff, 2); taube(9.4, 6.66, -26.4); taube(6.4, 6.2, -24.4); taube(6.9, 6.2, -24.1);
    // Tunnelende
    box(16, 8.6, -38.88, 0, 6, 1.1, NE.rot, ['TUNNEL ZU.', 'HIER WOHNT EINE RATTE.'], { t: 0.1 }); B(15.6, 5.7, -38.94, 18.9, 6.9, -38.82, deco(P.yellow, { mat: 'hazard' })); for (const z of [-26, -34]) glow(16, 9.4, z, 0xff9a8a, 5, 10); for (const z of [-24, -30, -36]) tube(19.9, 8.6, z - 0.9, 20, 8.7, z + 0.9, NE.warm, 'w', 1.4);
    // Dach
    neon('MÜDINGEN', 9.2, 11.3, -22.2, 1.5, [NE.cyan], { light: 1 }); klima(20.5, 11, -24.6, 0); klima(6.2, 11, -24.2, 90); B(9.5, 11, -28, 13.5, 11.5, -25, { mat: 'glass', col: 0xffffff, foot: 'metal', cell: 2 }); glow(11.5, 12.4, -26.4, 0xa0e0ff, 4, 8);
  }
  // Gassen am Bahnhof: Walljump-Schächte
  for (const z of [-32.4, -23.2]) { tube(-0.02, 0.6, z - 0.07, 0.05, 7.7, z + 0.07, MOVE.shaft, 'e', 0.9); tube(3.95, 0.6, z - 0.07, 4.02, 10.7, z + 0.07, MOVE.shaft, 'w', 0.9); }
  for (const z of [-36.8, -31.8, -27, -23.2]) { tube(27, 0.6, z - 0.07, 27.07, 10.7, z + 0.07, MOVE.shaft, 'e', 0.9); tube(30.53, 0.6, z - 0.07, 30.6, 13.7, z + 0.07, MOVE.shaft, 'w', 0.9); }
  tonne(0.63, -35.4, 90, 0xb04a5a); B(-2.6, 8, -28, -0.9, 9.3, -25.6, { mat: 'plain', col: MOVE.hop, foot: 'metal', cell: 2 }); // Tritt hoch zum Bahnhofsdach

  /* ================================================================ Hochbahn */
  const gleis = { mat: 'concrete', col: 0x7a7c96, cell: 1.6 }, steig = { mat: 'tiles', col: 0x9aa0bc, cell: 1.4 };
  B(12, 5.2, -39, 20, 5.7, 39, gleis); B(12, 5.7, -39, 15.2, 6.2, 12, steig);
  for (const z of [-17.5, -11, 1.5, 13, 30]) for (const x of [z > 20 ? 12.4 : 12.7, 19.3]) B(x - 0.4, 0, z - 0.4, x + 0.4, 5.2, z + 0.4, { mat: 'steel', col: P.teal, foot: 'metal', cell: 2 });
  flight(9.2, -1.5, 11.8, 8, 0, 6.2, 'n', { col: P.cream }); B(9.2, 5.8, -4.2, 12, 6.2, -1.5, steig); B(9.2, 6.2, -4.2, 12, 7.35, -4.08, { mat: 'grate', col: P.steel, foot: 'metal', cell: 2 }); // Geländer: Wer mit Schwung hochkommt, bleibt oben
  B(11.4, 9.8, -12.5, 15.1, 10.05, 6, { mat: 'plain', col: P.teal, foot: 'metal', cell: 1.6 }); // Bahnsteigdach
  // Zug: drei Wagen, Türen beidseitig offen, Fenster ohne Glas
  const wagen = { mat: 'plain', col: 0xd8dbe6, foot: 'metal', cell: 1.6 };
  B(15.5, 5.85, -19.5, 18.5, 6.2, 12.5, { ...wagen, col: 0x5a5f7a }); B(15.5, 9.35, -19.5, 18.5, 9.7, 12.5, wagen);
  for (const x of [15.5, 18.35]) {
    B(x, 8.9, -19.35, x + 0.15, 9.35, 12.35, { ...wagen, decor: true });
    for (const [a, b] of [[-19.35, -17.5], [-15.3, -13.2], [-11, -6.75], [-4.55, -2.45], [-0.25, 4], [6.2, 8.3], [10.5, 12.35]]) B(x, 6.2, a, x + 0.15, 7.2, b, { ...wagen, col: 0xe8408a });
  }
  for (const [z, e] of [[-19.5, -1], [12.35, 1]]) for (const x of [15.5, 17.6]) { B(x, 6.2, z, x + 0.9, 9.35, z + 0.15, { ...wagen, col: 0xe8408a }); const p = thing(x + 0.45, 6.2, z + 0.075 + e * 0.09, e > 0 ? 0 : 180); face(p, 0, 0.35, 0, 0.5, 0.3, e > 0 ? 0xfff0c8 : NE.rot, 1.2); face(p, 0, 1.4, 0, 0.7, 1.1, 0x243a6a, 0); }
  ledCurve(8.9, 13.5, 8.9, Math.PI / 2, 9.4, 14.6);
  {
    for (const z of [-8.9, 1.85]) { B(15.44, 6.2, z - 0.2, 15.7, 9.72, z + 0.2, deco(P.dark, { cell: 6 })); B(18.3, 6.2, z - 0.2, 18.56, 9.72, z + 0.2, deco(P.dark, { cell: 6 })); mark(15.5, z - 0.2, 18.5, z + 0.2, P.dark, 9.714); }
    { const b = B(16.4, 9.7, -19.3, 17.6, 9.725, 12.3, { decor: true, thin: true, mat: 'plain', col: MOVE.hop, cell: 4 }); pointed(b, 0, 1, true); b.power = 0.7; }
    for (const z of [-19.3, -8.55, 2.2]) { tube(16.8, 9.25, z + 0.6, 17.2, 9.35, z + 9.6, 0xffe4b8, 'u', 1.2); for (const v of [2.6, 7.4]) glow(17, 8.6, z + v, 0xffdcae, 3.5, 8); for (const [a, b] of [[0, 1.9], [4.1, 6.2], [8.4, 10.2]]) for (const x of [15.65, 17.85]) B(x, 6.2, z + a, x + 0.5, 6.62, z + b, deco(0x2f8f9a, { cell: 9 })); for (const v of [1.9, 4.1, 6.3, 8.4]) mini('cyl', [17, 7.8, z + v], [0.05, 3.1, 0.05], 0xffd23e, 2); }
    for (const [x, yaw] of [[15.42, -90], [18.58, 90]]) for (const z of [-12.6, 4]) box(x, 8.93, z, yaw, 4.6, 0.4, NE.gelb, 'N8 · ENDSTATION BETT', { t: 0.1, power: 0.6 }); box(17, 9.72, 12.44, 0, 2.6, 0.5, NE.gelb, 'BETT', { t: 0.12 });
    // Gleise, Prellbock, Bahnsteig
    for (const x of [16, 17.9]) { B(x - 0.05, 5.7, 12.6, x + 0.05, 5.82, 38.9, deco(0x9aa6bc, { mat: 'steel', cell: 9, thin: true })); B(x - 0.05, 5.7, -38.4, x + 0.05, 5.82, -19.6, deco(0x9aa6bc, { mat: 'steel', cell: 9, thin: true })); } for (let z = 14; z < 38; z += 1.6) mark(15.5, z, 18.4, z + 0.35, 0x4a3a44, 5.7); for (let z = -37.5; z < -20; z += 1.6) mark(15.5, z, 18.4, z + 0.35, 0x4a3a44, 5.7);
    mark(14.8, -38.9, 15.05, 12, P.yellow, 6.2); for (const z of [-10.4, -3.4, 4]) { B(11.6, 6.2, z - 0.1, 11.8, 9.8, z + 0.1, deco(P.teal, { cell: 9 })); tube(12.2, 9.7, z - 1.6, 12.4, 9.8, z + 1.6, 0xd8f0ff, 'u', 1.6); glow(12.6, 9, z, 0xcfe8ff, 4, 9); }
    fang(B(12.115, 6.2, 8.715, 12.935, 8.135, 10.885, { foot: 'metal' })); for (const [z, c, t] of [[9.2, 0xd8463c, 'HEISS'], [10.4, 0x2f6fc0, 'KALT']]) { B(12.1, 6.2, z - 0.5, 12.95, 8.15, z + 0.5, deco(c, { cell: 2 })); const p = thing(12.95, 6.2, z, 90); face(p, 0, 0.7, 0.01, 0.8, 1.05, 0x9adfff, 0.8); const [a, b, d] = p.pt(0, 0.42, 0.02); schrift(t, a, b, d, 90, 0.7, 0.3, 0xfdf3df, 3); }
    for (const z of [-9, -6]) { B(12.4, 6.6, z - 0.9, 12.95, 6.7, z + 0.9, { mat: 'wood', col: P.wood, foot: 'wood', cell: 2 }); B(12.5, 6.2, z - 0.7, 12.8, 6.6, z + 0.7, deco(P.dark, { cell: 9 })); } box(13.2, 9.0, -12.44, 180, 3, 0.62, NE.blau, 'GLEIS 1 VON 1', { both: true }); box(12.1, 8.6, 2, 90, 4, 0.7, 0xffe9b8, 'ZUG FÄHRT 1987 AB', { t: 0.12, both: true });
    B(11.96, 5.22, 12, 12.04, 5.68, 18, deco(P.teal, { cell: 9 })); kante([12, 5.45, -21.9], [12, 5.45, 17.9], NE.cyan, 0.4, 0.09); kante([20, 5.45, -21.9], [20, 5.45, 38.9], NE.cyan, 0.4, 0.09); // Leuchtkante der Trasse
    for (const [x, z, c] of [[16, -18, 0xffb070], [16, -8, 0x8ad0ff], [16, 4, 0xffb070], [16, 16, 0xff8ac0], [16, 28, 0x8ad0ff]]) { lampion(x, 4.9, z, 0.36, c); glow(x, 3.9, z, c, 6, 11); }
  }

  /* ================================================================ Waschsalon und Baustelle (Nordost) */
  shell(30.6, -39, 45, -22, 0, 4.6, { skip: 'ne', s: [[30.6, 34.6, 0, 3.4], [40, 43, 0, 3.4]], w: [[-36, -33, 0, 3.4]] }, { mat: 'tiles', col: 0xcfe0e6, cell: 1.6 });
  upper(30.6, -39, 45, -22, 4.6, 14, P.teal, [38.6, -39, 41.4, -33.9]);
  B(31, 0, -39, 45, 4.6, -38.96, deco(0x4fa8ac, { mat: 'tiles', cell: 1.6 })); B(44.96, 0, -38.96, 45, 4.6, -22.4, deco(0x4fa8ac, { mat: 'tiles', cell: 1.6 }));
  ledCurve(36.1, -22, 8.9, Math.PI / 4, 14, 18.6, 2);
  // Schuttrutsche: Slide-Hang nach Süden mit Schanze
  const rutsche = [[-22, 14], [-5, 7.9], [-3, 7.5], [-1, 7.5], [1, 7.85], [4, 8.95]], hR = (x, z) => { for (let i = 0; i + 1 < rutsche.length; i++) if (z <= rutsche[i + 1][0]) { const [a, b] = [rutsche[i], rutsche[i + 1]]; return a[1] + (b[1] - a[1]) * (z - a[0]) / (b[0] - a[0]); } return 8.95; };
  for (let i = 0; i + 1 < rutsche.length; i++) { const [a, b] = [rutsche[i], rutsche[i + 1]]; X('x', 41.4, 45, [a, b, [b[0], b[1] - 0.4], [a[0], a[1] - 0.4]], gelb); for (const x of [41.46, 44.94]) kante([x, a[1] + 0.05, a[0]], [x, b[1] + 0.05, b[0]], NE.warm, 0.5); }
  for (let z = -18.5; z < 3.6; z += 3.6) winkel(43.2, z, hR, 0, 1, 1.15, 0xfff0c0);
  // Feuertreppe an der Südseite
  const rost = { mat: 'grate', col: P.steel, foot: 'metal', cell: 2 };
  const FL = -19.9, FZ = -18.25, FA = -17.25; // 45 cm Luft zwischen den Läufen: Da fällt keiner durch
  flight(32.6, FL, 39, FZ, 0, 4.7, 'w', {}); B(30.6, 4.4, -22, 32.6, 4.7, FA, rost); flight(32.6, -22, 39, -20.35, 4.7, 9.4, 'e', {}); B(39, 9.1, -22, 41, 9.4, FZ, rost); flight(32.6, FL, 39, FZ, 9.4, 14, 'w', {}); B(30.6, 13.7, -22, 32.6, 14, FA, rost);
  { // Geländer: Wer W hält, bleibt auf dem Absatz. Im Westen schräg, damit man an der Ecke entlangrutscht
    const gel = (y, q, h = [0, 1.15], o = rost) => hull(h.flatMap((v) => q.map(([x, z]) => [x, y + v, z])), o), lauf = deco(P.yellow, { cell: 9 }), oben = [1.15, 1.22];
    // Am zweiten Lauf innen, unten ausgestellt: hält einen weg vom dritten, sonst klemmt der Kopf darunter
    const am2 = (q, u, v, o) => hull(q.flatMap(([x, z]) => [u, v].map((h) => [x, 4.7 + (x - 32.6) * 4.7 / 6.4 + h, z])), o);
    for (const q of [[[35.4, -19.5], [35.4, -19.35], [36.6, -20.23], [36.6, -20.35]], [[36.6, -20.35], [36.6, -20.23], [38.4, -20.23], [38.4, -20.35]]]) { am2(q, -0.3, 1.15, rost); am2(q, 1.15, 1.22, lauf); }
    for (const y of [4.7, 14]) for (const q of [[[30.6, -22], [30.72, -22], [30.72, FA - 2.05], [30.6, FA - 2]], [[30.72, FA - 2.05], [32.6, FA - 0.17], [32.6, FA], [30.6, FA - 2]]]) { gel(y, q); gel(y, q, oben, lauf); }
    for (const q of [[[40.88, -22], [41, -22], [41, FZ], [40.88, FZ - 0.12]], [[39, FZ - 0.12], [40.88, FZ - 0.12], [41, FZ], [39, FZ]]]) { gel(9.4, q); gel(9.4, q, oben, lauf); }
    // Wer vom Dach runterrennt, fliegt 1,3 m über den Stufen und landete sonst oben auf dem Geländer unter der Schuttrutsche: unsichtbare Schräge, die ihn auf den Absatz schiebt
    hull([[40.86, 10.6, -22], [40.86, 10.6, FZ], [41.42, 10.6, -22], [41.42, 10.6, FZ], [41.42, 11.9, -22], [41.42, 11.9, FZ]], { col: 0, foot: 'metal' }).clip = true; hull([[40.3, 10.6, FZ - 0.14], [41.4, 10.6, FZ - 0.14], [40.3, 10.6, FZ + 0.42], [41.4, 10.6, FZ + 0.42], [40.3, 11.9, FZ + 0.42], [41.4, 11.9, FZ + 0.42]], { col: 0, foot: 'metal' }).clip = true;
  }
  zettel(31.68, 4.95, -18.38, 135, 1.7, 0.74, ['HIER IST SCHLUSS.', 'OBEN IST RECHTS >'], 0xffe27a); zettel(40.86, 9.65, -21.15, -90, 1.6, 0.74, ['SCHON WIEDER', 'RECHTS RUM >'], 0xffe27a);
  {
    box(37, 3.45, -21.9, 0, 4.4, 0.8, NE.cyan, 'WASCHSALON', { t: 0.14 }); box(41.5, 3.4, -21.9, 0, 3.4, 0.7, NE.pink, 'SCHLEUDERGANG', { t: 0.14 });
    note(39.2, 1.3, -21.96, 0, 1.4, 1.7, ['SOCKE VERMISST.', 'LINKS. GRAU.', 'BELOHNUNG:', 'RECHTE SOCKE.'], 0xf3ead2);
    // Maschinen
    B(43.95, 0, -33.4, 44.96, 1.5, -23.4, { mat: 'plain', col: 0xe6eef2, foot: 'metal', cell: 1.6 }); for (let i = 0; i < 8; i++) { const p = thing(43.95, 0, -32.7 + i * 1.24, -90); bull(p, 0, 0.7, 0.02, 0.36, i % 3 ? NE.cyan : NE.pink, 0.45); face(p, 0.2, 1.24, 0.015, 0.5, 0.14, i % 3 ? 0x2a3a5a : NE.gruen, 0); }
    B(31.02, 0, -38.9, 37.6, 2.4, -37.9, { mat: 'plain', col: 0xf0c8d8, foot: 'metal', cell: 1.6 }); for (let i = 0; i < 10; i++) { const p = thing(32.1 + (i % 5) * 1.22, 0, -37.9, 0); bull(p, 0, i < 5 ? 0.62 : 1.76, 0.02, 0.38, i % 4 ? NE.cyan : NE.gelb, 0.4); } note(34.5, 2.6, -38.9, 0, 4.4, 0.7, 'EINZELSOCKEN BITTE HIER ABGEBEN', 0xffe27a);
    B(35.4, 0, -29.6, 38.6, 0.85, -28.4, { mat: 'plain', col: 0xe8408a, foot: 'metal', cell: 2 }); for (let i = 0; i < 8; i++) mini('box', [35.8 + (i % 4) * 0.75, 0.95 + Math.floor(i / 4) * 0.16, -29], [0.55, 0.15, 0.6], [0x39b5ff, 0xffd23e, 0xff7ab0, 0xf4efe2][(i * 3) % 4], 2.2); for (const [x, z, c] of [[41.6, -27, 0x3f8fd0]]) { O(x, 0, z, 0.5, 0.66, 0.8, 8, { mat: 'plain', col: c, cell: 3 }); mini('ico', [x, 0.86, z], [1.1, 0.5, 1.1], 0xf4efe2, 2); }
    // Mega-Trommel: Sprungplatte aufs Dach
    O(40, 0, -37.4, 1.4, 1.4, 0.04, 16, deco(0x2a2f44, { cell: 4 })); for (let i = 0; i < 12; i++) mini('box', [40 + Math.cos(i / 12 * 6.283) * 1.2, 0.07, -37.4 + Math.sin(i / 12 * 6.283) * 1.2], [0.36, 0.08, 0.1], i % 2 ? NE.pink : NE.cyan, 7, -i / 12 * 6.283 + 1.0); box(40, 2.6, -38.88, 0, 4.2, 1.4, NE.pink, ['MEGA-TROMMEL', '14 METER SCHLEUDERN'], { t: 0.1 });
    for (let i = 0; i < 16; i++) mini('ico', [rnd(32, 43), rnd(1.6, 4), rnd(-36, -24)], [0.16 + rnd(0.2), 0.16 + rnd(0.2), 0.16 + rnd(0.2)], 0xd8f4ff, 3, i);
    for (const [x, z] of [[34, -26], [40.6, -26], [34, -34], [41, -31]]) { tube(x - 1.4, 4.48, z - 0.1, x + 1.4, 4.58, z + 0.1, 0xd0f4ff, 'u', 1.5); glow(x, 3.6, z, 0xc0f0ff, 5, 10); } glow(40, 9, -36, NE.pink, 5, 8);
    // Baustelle auf dem Dach
    for (const x of [41.3, 44.88]) B(x - 0.12, 14, -22.5, x + 0.12, 18.55, -22.24, deco(0xffb52e, { cell: 9 })); box(43.15, 17.5, -22.38, 180, 3.9, 1.1, NE.gelb, ['SCHUTTRUTSCHE', 'NUR SCHUTT. UND DU.'], { t: 0.16 }); for (const x of [34.2, 36.6, 39]) { B(x - 1, 14.55, -22.4, x + 1, 14.95, -22.3, deco(0xf4efe2, { mat: 'hazard', cell: 9 })); for (const u of [-0.8, 0.8]) B(x + u - 0.05, 14, -22.42, x + u + 0.05, 14.6, -22.28, deco(P.dark, { cell: 9 })); mini('ico', [x, 15.06, -22.35], [0.22, 0.26, 0.22], 0xffa030, 7); }
    B(31.6, 14, -38.98, 33, 16.3, -37.58, { mat: 'plain', col: 0x3f7fd0, foot: 'metal', cell: 2 }); box(32.3, 15.4, -37.5, 0, 1.2, 0.5, 0xfff0d0, 'BESETZT', { t: 0.08 }); kiste(34.6, 14, -36.4, 1.3, 0); kiste(35.76, 14, -36.5, 1, 0, 0xc98a52); siesta(34.6, 15.3, -36.4, 2.2, 0x4a4660); hull([[42.64, -28.54], [45, -28.54], [45, -23.77], [44.65, -25.54]].flatMap(([x, z]) => [[x, 14, z], [x, 18.5, z]]), { mat: 'ribs', col: 0x4a5080, foot: 'metal', cell: 2 }); zettel(43.85, 15.1, -28.57, 180, 1.9, 1.2, ['HINTER DER', 'WERBUNG:', 'NIX.'], 0xffe27a); note(37, 14.6, -38.92, 0, 3.4, 1.4, ['HIER ENTSTEHT:', 'NICHTS. SEIT 2016.'], 0xffe27a); glow(36, 17, -34, 0xffb060, 8, 13); glow(40, 17, -26, 0xffb060, 6, 11);
    // Turmdrehkran, am Haken hängt die Badeente
    B(37.3, 14, -34.6, 38.3, 27.4, -33.6, { mat: 'grate', col: MOVE.slide, foot: 'metal', cell: 6 }); B(36.7, 14, -35.2, 38.9, 14.7, -33, { mat: 'concrete', col: 0x9a94a8, cell: 3 }); { const A2 = [37.8, 28, -34.1], E = [18, 28, -10.4], at = (t, h = 0, q = 0) => [A2[0] + (E[0] - A2[0]) * t + q * 0.77, A2[1] + h, A2[2] + (E[2] - A2[2]) * t + q * 0.64], stab = (a, b, w = 0.14) => { const d = [0, 1, 2].map((j) => b[j] - a[j]), l = Math.hypot(...d); mini('box', [0, 1, 2].map((j) => (a[j] + b[j]) / 2), [w, w, l], MOVE.slide, 2, Math.atan2(d[0], d[2]), -Math.asin(d[1] / l)); }; for (const q of [-0.45, 0.45]) stab(at(-0.25, 0, q), at(1, 0, q)); stab(at(0, 1.1), at(1, 0.9)); for (let i = 0; i < 14; i++) { stab(at(i / 14, 0, -0.45), at((i + 0.5) / 14, 1.05), 0.08); stab(at((i + 0.5) / 14, 1.05), at((i + 1) / 14, 0, 0.45), 0.08); } stab([37.8, 32, -34.1], at(0.62, 1.05), 0.07); stab([37.8, 32, -34.1], at(-0.24, 0.2), 0.07); mini('box', [37.8, 30, -34.1], [0.5, 4.4, 0.5], MOVE.slide, 2); const g = at(-0.22, -0.5); mini('box', g, [2.2, 1.6, 1.4], 0x9a94a8, 1.8, 0.7); for (const t of [0, 0.5, 1]) mini('ico', at(t, 1.3), [0.34, 0.34, 0.34], 0xff3a26, 8); const e = at(0.66); mini('box', [e[0], 22.4, e[2]], [0.06, 11.2, 0.06], P.black, 1); ente(e[0], 14.2, e[2], 205); }
    // Taxistand unter der Rutsche
    auto(44.08, 0, -9.4, 180, 0xffc52e, { taxi: true }); auto(44.08, 0, -3.57, 180, 0xffc52e, { taxi: true }); box(44.86, 2.2, -6.6, -90, 4.4, 0.8, NE.gelb, 'TAXI. FAHRER SCHLÄFT.', { t: 0.12 }); for (const z of [-14, -1.2]) B(44.5, 0, z - 0.3, 45, hR(0, z) - 0.4, z + 0.3, { mat: 'steel', col: P.teal, cell: 3 });
  }

  /* ================================================================ U-Bahn-Haus mit Unterführung „Schlaflos“ */
  const kachel = { mat: 'tiles', col: 0xd8c466, cell: 1.4 };
  shell(-21, -13, -11.8, 9, 0, 4.2, { n: [[-21, -14, 0, 3.4]], s: [[-19.5, -15, 0, 3.4]], w: [[-10, -1.5, 0, 3.4], [2, 6, 0, 3.4], [6, 8.6, 1, 3.4]], e: [[-10, -1.9, 0, 3.4], [3, 6, 0, 3.4]] }, { ...kachel, cell: 1.6 }); sims('z', -21, 0.4, 6, 8.6, 1, 0x4f8bff, 'plain');
  upper(-21, -13, -11.8, 9, 4.2, 8, P.navy);
  flight(-19.5, -6, -12.3, -2.6, -4.4, 0, 'w', { col: P.cream, full: true, base: -4.8 }); flight(9.5, -6, 16.7, -2.6, -4.4, 0, 'e', { col: P.cream, full: true, base: -4.8 });
  B(T0, -4.9, TN, T1, -4.4, TS, { mat: 'tiles', col: 0xb2a77e, cell: 1.4 });
  { const f = { ...kachel, decor: true }, d = 0.02; wall('x', TN, d, T0, T1, -4.4, -0.6, [], f); wall('x', TS - d, d, T0, T1, -4.4, -0.6, [], f); for (const x of [T0, T1 - d]) wall('z', x, d, TN + d, TS - d, -4.4, -0.6, [[-6, -2.6, -4.4, -0.6]], f); } // Fliesen auf der Erdwand
  for (const [a, b] of [[T0 + 0.02, T0 + 2.4], [T1 - 0.02, T1 - 2.4]]) hull([[a, -6.85], [a, -6.02], [b, -6.85]].flatMap(([x, z]) => [[x, -4.4, z], [x, -0.61, z]]), kachel); // schräge Ecke zur Treppe
  { // Bahnsteig: Zug, der nie abfährt, Bänke, Stationsschilder
    const zug = { mat: 'plain', col: 0xf08a2c, foot: 'metal', cell: 1.6 }; hull([[-13.47, -4.4], [10.67, -4.4]].flatMap(([x, y]) => [[x, y, -9], [x, y, -6.9], [x, -2.4, -6.75], [x, -1.5, -7], [x, -1.15, -7.6], [x, -1.15, -9]]), zug);
    for (let i = 0; i < 6; i++) { const x = -11 + i * 3.4; B(x, -3.35, -6.86, x + 2.1, -2.35, -6.72, { decor: true, thin: true, mat: 'plain', mats: only('s'), col: 0xffd9a0, cell: 9 }).power = 0.55; if (i < 5) B(x + 2.35, -4.3, -6.88, x + 3.15, -2.3, -6.7, deco(0x9a4f14, { cell: 9 })); }
    B(-13.46, -3.75, -6.86, 10.66, -3.6, -6.72, deco(P.cream, { cell: 9 })); schrift('U0 · RINGBAHN · KOMMT NIE AN', -1.5, -2.0, -6.79, 0, 9, 0.42);
    for (const [x, t] of [[-6.5, 'SCHLAFLOS'], [3.5, 'SCHLAFLOS']]) box(x, -2.3, -0.11, 180, 3.6, 0.7, 0xffd23e, t, { t: 0.12, power: 0.6 });
    for (const x of [-4.4, 5.8]) { B(x - 1.1, -3.98, -0.75, x + 1.1, -3.86, -0.1, { mat: 'wood', col: P.wood, foot: 'wood', cell: 2 }); for (const u of [-0.8, 0.8]) B(x + u - 0.05, -4.4, -0.6, x + u + 0.05, -3.98, -0.2, deco(P.dark)); }
    note(-1.6, -3.4, -0.06, 180, 1.5, 1.7, ['VERMISST:', 'MEIN SCHLAF.', 'ZULETZT GESEHEN', '2019'], 0xf3ead2); note(1.2, -3.2, -0.06, 180, 1.7, 1.2, ['RATTEN', 'BITTE NICHT', 'DUZEN'], 0xffc7d8);
    for (const x of [-10, -3.4, 3.2, 8.8]) tube(x - 1.1, -0.72, -4.4, x + 1.1, -0.62, -4.2, 0xffe2b0, 'u', 1.6);
    for (const z of [-6.62]) B(-13.5, -4.4, z, 10.7, -4.385, z + 0.3, deco(P.yellow, { thin: true, mat: 'paint', cell: 9 })); // Bahnsteigkante
    glow(-6, -2, -3.4, 0xffd9a0, 4, 9); glow(4, -2, -3.4, 0xffd9a0, 4, 9); glow(12.5, -1.2, -4.3, 0x7ad8ff, 3, 8); glow(-15.8, -0.8, -4.3, 0x7ad8ff, 3, 8);
    // Lüftung: bläst durch die Gasse hoch aufs Dach
    O(-9.5, -4.4, -1.6, 1.25, 1.2, 0.05, 12, deco(P.dark, { mat: 'grate', cell: 3 })); for (let i = 0; i < 8; i++) { const c = i / 8 * 6.283; mini('box', [-9.5 + Math.cos(c) * 1.3, -4.33, -1.6 + Math.sin(c) * 1.3], [0.4, 0.06, 0.1], MOVE.goal, 6, -c + 1.571); }
    glow(-9.5, -3.6, -1.6, MOVE.goal, 5, 8); schrift('ZUGLUFT NACH OBEN', -9.6, -1.45, -0.03, 180, 3.4, 0.5, 0x7a1f2a);
    for (const [x0, z0, x1, z1] of [[-11.8, -3.3, -8, -3], [-11.8, -0.2, -8, 0.1]]) B(x0, 0, z0, x1, 0.02, z1, { decor: true, thin: true, mat: 'hazard', col: P.yellow, cell: 9 });
  }
  { // Bahnhofshalle der U-Bahn mit Späti
    for (const [x0, z0, x1, z1] of [[-19.5, -6.13, -12.9, -6.01], [-19.5, -2.59, -12.9, -2.47], [-12.89, -6.13, -12.77, -2.47]]) tube(x0, 0, z0, x1, 0.1, z1, 0x4f8bff, 'onsew', 0.8);
    for (const [x, z] of [[-16.4, -9.6], [-18.2, 1.4], [-18.2, 6.2]]) { tube(x - 1.6, 4.08, z - 0.1, x + 1.6, 4.18, z + 0.1, 0xcfe6ff, 'u', 1.6); glow(x, 3.4, z, 0xcfe2ff, 4, 9); }
    const s0 = { mat: 'plain', col: 0x2f7f6a, cell: 1.6 }; B(-15.8, 0, -1.9, -12.2, 1.1, 1.6, s0); B(-15.8, 3.42, -1.9, -12.2, 4.0, 1.6, s0); B(-15.8, 1.1, -1.9, -12.2, 3.42, -0.4, s0); // Kiosk
    B(-15.5, 1.15, -0.4, -12.4, 3.3, -0.3, { decor: true, thin: true, mat: 'plain', mats: only('s'), col: 0xffe9b8, cell: 9 }).power = 0.8;
    for (let i = 0; i < 27; i++) mini('box', [-15.2 + (i % 9) * 0.33, 1.32 + Math.floor(i / 9) * 0.72, -0.2], [0.22, 0.34 + (i % 3) * 0.08, 0.16], [0xff5a5a, 0x39d5ff, 0xffd23e, 0x7ddc5a, 0xff8fd0][i % 5], 3); for (const y of [1.76, 2.48]) B(-15.5, y, -0.3, -12.4, y + 0.05, 0, deco(P.cream, { cell: 9 }));
    box(-14, 3.41, 1.64, 0, 3.4, 0.6, 0xffd23e, 'SPÄTI ZU SPÄT'); note(-14, 0.35, 1.62, 0, 2.6, 0.55, ['NUR BAR. ODER PFAND.'], 0xf3ead2); glow(-14, 2.4, 2.6, 0xffd9a0, 5, 8);
    note(-12.24, 1.3, -11.2, -90, 2.4, 1.5, ['LINIENNETZ', 'EIN STRICH. REICHT.'], 0xdfe9ff); note(-20.56, 1.5, -11.4, 90, 1.7, 1.3, ['TICKET?', 'WELCHES', 'TICKET?'], 0xffe27a);
    for (const z of [-7.4, -1.2]) { B(-20.4, 0, z - 0.14, -19.5, 1.05, z + 0.14, { mat: 'plain', col: 0x5a6fc0, foot: 'metal', cell: 3 }); mini('box', [-19.95, 1.09, z], [0.5, 0.05, 0.12], 0x59ff8a, 5); }
    // außen: U-Würfel, Stationsschild, Balkone
    B(-22.4, 0, 9.3, -22.2, 3.2, 9.5, { mat: 'plain', col: P.dark, foot: 'metal', cell: 3 }); for (const [q, m, yaw] of [[0, 1, 0], [1, 0, 90], [0, -1, 180], [-1, 0, -90]]) schrift('U', -22.3 + q * 0.7, 3.95, 9.4 + m * 0.7, yaw, 1.3, 1.2); B(-23, 3.2, 8.7, -21.6, 4.7, 10.1, { decor: true, mat: 'plain', mats: only('nesw'), col: 0x4f8bff, cell: 9 });
    box(-21.1, 3.45, -5.7, -90, 6.4, 0.7, 0x4f8bff, 'U · SCHLAFLOS'); box(-16.5, 3.45, -13.1, 180, 4.4, 0.7, 0x4f8bff, 'U · SCHLAFLOS');
  }

  /* ================================================================ Katzenhaus mit Nudelküche */
  const TOPF = [4.7, 1.9, 7.5, 6];
  shell(-8, -13, 8.4, 9, 0, 4.6, { n: [[-7.6, -2, 1, 3.4], [-2, 1.6, 0, 3.4]], s: [[-6.6, -2.8, 0, 3.4], [-1.2, 7.2, 1.1, 3.4]], w: [[3, 6, 0, 3.4]], e: [[-9.5, -6.5, 0, 3.4], [-6.5, 1.4, 1, 3.4]] }, { mat: 'tiles', col: 0xe2d6bc, cell: 1.6 });
  upper(-8, -13, 8.4, 9, 4.6, 11, P.red, TOPF);
  pointed(B(-7.6, 4.9, 9, 8, 9.6, 9.3, RUN), -1, 0, true); pointed(B(-7.6, 4.9, -13.3, 8, 9.6, -13, RUN), 1, 0, true); // Reklame zum Wandlaufen
  katze(0, 11, -2, 1.28);
  { // Küche: Herdinsel, Regale, Tische, Tresen
    const stahl = { mat: 'steel', col: 0x9aa4b8, foot: 'metal', cell: 1.6 }, holz = { mat: 'wood', col: 0xb87a48, foot: 'wood', cell: 1.6 };
    B(-2.8, 0, -4.4, 2.8, 0.95, -2.6, stahl); hull([[-2.6, 3.0, -4.3], [2.6, 3.0, -4.3], [2.6, 3.0, -2.7], [-2.6, 3.0, -2.7], [-1.6, 3.8, -4], [1.6, 3.8, -4], [1.6, 3.8, -3], [-1.6, 3.8, -3]], deco(0xc4683a, { cell: 2 })); B(-0.6, 3.8, -3.9, 0.6, 4.6, -3.1, deco(0xc4683a));
    for (const x of [-1.8, 0, 1.8]) { O(x, 0.95, -3.5, 0.55, 0.55, 0.62, 10, deco(0xb8c0cc, { mat: 'steel', cell: 2 })); O(x, 1.57, -3.5, 0.5, 0.5, 0.02, 10, { decor: true, thin: true, mat: 'neon', col: 0xffa24a, cell: 9 }).power = 0.7; mini('ico', [x + 0.2, 1.62, -3.4], [0.28, 0.12, 0.28], 0xfff0c0, 4); dampf(x, 1.8, -3.5, 2, 1.4, 0.42); } tube(-2.4, 2.92, -3.6, 2.4, 3.0, -3.4, 0xffd9a0, 'u', 2);
    hull([[-7.6, -11.6], [-6.9, -11.6], [-6.9, -7.4], [-7.6, -6]].flatMap(([x, z]) => [[x, 0, z], [x, 2.3, z]]), holz); for (let i = 0; i < 14; i++) mini('box', [-6.86, 0.45 + (i % 2) * 0.9, -11.2 + Math.floor(i / 2) * 0.6], [0.14, 0.5, 0.42], [0xffd23e, 0xff6a4a, 0x7ddc5a, 0x39c5ff][i % 4], 2.4); note(-6.86, 1.9, -9.4, 90, 2.4, 0.4, 'NUDELN, LANG. NUDELN, LÄNGER.', 0xf3ead2);
    for (const [x, z, r] of [[-6.6, -5.6, 0.5], [-6.9, -4.7, 0.42], [-5.8, -5.2, 0.4]]) O(x, 0, z, r, r * 0.7, r * 1.7, 8, { decor: true, mat: 'sand', col: 0xd9c39a, cell: 3 }); note(-6.2, 0.35, -4.72, 0, 0.7, 0.3, 'MEHL?', 0xf3ead2);
    B(4.6, 0, -12.6, 8, 0.95, -11.7, stahl); B(6.6, 0, -11.7, 8, 2.1, -10.4, { mat: 'plain', col: 0xdfe6ee, foot: 'metal', cell: 2 }); schrift('KÜHLSCHRANK. LEER.', 6.59, 1.4, -11.05, -90, 1.2, 0.3, 0x2b3f6a);
    for (const [x, z] of [[-5.2, 1.2], [-1.2, 4.6]]) { B(x - 0.8, 0.68, z - 0.8, x + 0.8, 0.78, z + 0.8, holz); B(x - 0.12, 0, z - 0.12, x + 0.12, 0.68, z + 0.12, deco(P.dark)); for (const [u, v] of [[-1.15, 0], [1.15, 0]]) { O(x + u, 0, z + v, 0.3, 0.3, 0.46, 8, deco(0xe0443c, { cell: 3 })); } O(x + 0.1, 0.78, z, 0.16, 0.3, 0.18, 8, deco(0xf4efe2, { cell: 3 })); mini('ico', [x + 0.1, 0.96, z], [0.42, 0.1, 0.42], 0xffc85a, 3); }
    // Riesentopf: die Suppe wirft dich durch den Schlot aufs Katzendach
    O(6.1, 0, 4.6, 1.42, 1.42, 0.85, 14, { mat: 'steel', col: 0xc06a3a, foot: 'metal', cell: 1.6 }); O(6.1, 0.85, 4.6, 1.28, 1.28, 0.03, 14, { decor: true, thin: true, mat: 'neon', col: 0xff9a3c, cell: 1.4 }); for (let i = 0; i < 9; i++) mini('ico', [6.1 + Math.cos(i * 2.4) * (0.3 + i * 0.09), 0.9, 4.6 + Math.sin(i * 2.4) * (0.3 + i * 0.09)], [0.26, 0.12, 0.26], [0xfff0c0, 0x7ddc5a, 0xff8a5a][i % 3], 4);
    dampf(6.1, 1.2, 4.6, 4, 8, 0.8); box(7.9, 2.6, 4.6, -90, 3.4, 0.95, 0xffc94a, ['SUPPE DES TAGES:', 'DU'], { t: 0.12 }); glow(6.1, 7.5, 4, 0xff8a3c, 5, 7); glow(5, 2.6, 4.2, 0xffa24a, 5, 8);
    for (const [x, z, c] of [[-5.2, 1.2, 0xff5a2a], [-1.2, 4.6, 0xffa030], [3.6, 0, 0xff4f5a], [-4.6, -8.6, 0xffa030], [4.6, -8.4, 0xffc94a]]) { lampion(x, 3.7, z, 0.42, c); mini('box', [x, 4.15, z], [0.04, 0.9, 0.04], 0x15131f, 1); glow(x, 2.6, z, 0xffcf9c, 6, 9); }
    // Fenster nach Norden und Osten: Fensterbank und kurze Vorhänge
    sims('x', -13, 0.4, -7.6, -2, 1, 0xb87a48); sims('z', 8, 0.4, -6.5, 1.4, 1, 0xb87a48); for (let i = 0; i < 8; i++) B(8.17, 2.7, -6.44 + i * 0.985, 8.23, 3.4, -5.52 + i * 0.985, deco([0xd8413c, 0x2b3f8a, 0xe6d9bd][i % 3], { thin: true, cell: 9 })); for (let i = 0; i < 6; i++) B(-7.52 + i * 0.93, 2.7, -12.83, -6.65 + i * 0.93, 3.4, -12.77, deco([0x2b3f8a, 0xe6d9bd, 0xd8413c][i % 3], { thin: true, cell: 9 }));
    // Tresen und Front zum Markt
    B(-1.2, 1.1, 8.3, 7.2, 1.2, 9.6, holz); for (let i = 0; i < 5; i++) { const x = -0.4 + i * 1.7; O(x, 0, 10.15, 0.26, 0.26, 0.72, 8, deco(0xe0443c, { cell: 3 })); O(x + 0.5, 1.2, 9.1, 0.15, 0.29, 0.18, 8, deco(0xf4efe2, { cell: 3 })); mini('ico', [x + 0.5, 1.38, 9.1], [0.42, 0.1, 0.42], 0xffb84a, 3); }
    X('x', -1.6, 7.6, [[9, 3.8], [9, 3.95], [10.7, 3.6], [10.7, 3.46]], { mat: 'stripes', col: 0xe0483c, foot: 'wood', cell: 1.6 }); box(3, 4.02, 9.12, 0, 8.6, 0.8, 0xffb52e, 'NUDELKÜCHE SCHLÜRF', { t: 0.2 });
    for (let i = 0; i < 4; i++) B(-6.5 + i * 0.94, 2.55, 8.8, -5.7 + i * 0.94, 3.4, 8.86, deco(i % 2 ? 0xd8413c : 0x2b3f8a, { thin: true, cell: 9 })); box(-4.7, 3.55, 9.1, 0, 3.6, 0.62, 0xff5a4a, 'REIN, ABER ZACK');
    note(-2, 1.2, 9.03, 0, 1.3, 1.9, ['HEUTE: SUPPE', 'MORGEN: SUPPE', 'GESTERN: AUS'], 0xf3ead2); note(2.6, 1.4, -13.04, 180, 1.5, 1.2, ['HINTEREINGANG.', 'KLOPFEN.', 'ODER SPRINGEN.'], 0xf3ead2);
    tube(-1.2, 3.42, 8.7, 7.2, 3.5, 8.8, 0xffd9a0, 'u', 1.4); glow(0, 2.6, 11, 0xffa860, 6, 10); glow(5.5, 2.6, 11, 0xffa860, 6, 10); glow(-4.7, 2.8, 10.6, 0xff7a5a, 4, 8);
  }
  // Gasse zwischen U-Bahn-Haus und Katzenhaus: Walljump-Schacht
  for (const z of [-11.6, -5.4, 2, 7.6]) { tube(-8.07, 0.6, z - 0.07, -8, 10.7, z + 0.07, MOVE.shaft, 'w', 0.9); tube(-11.8, z === -5.4 ? 3.5 : 0.6, z - 0.07, -11.73, 7.7, z + 0.07, MOVE.shaft, 'e', 0.9); }
  note(-8.03, 1.5, -6.9, -90, 1.7, 1.1, ['LÜFTUNG.', 'ZIEHT EIN BISSCHEN.'], 0xffe27a);

  /* ================================================================ Kino Flimmerkiste (Ost) */
  const wein = { mat: 'plain', col: P.wine, cell: 1.6 }, POP = [33.6, 2.6, 36.6, 7];
  wall('x', -13, 0.4, 24.4, 36.6, 0, 7.6, [[24.4, 28.4, 0, 3.4]], wein); wall('x', 8.6, 0.4, 24, 36.6, 0, 7.6, [[27.5, 32, 0, 3.4], [27.5, 32, 3.9, 6.4]], wein); wall('z', 24, 0.4, -13, 8.6, 0, 7.6, [[4.4, 7.6, 0, 3.4], [4.4, 7.6, 3.9, 6.6]], wein);
  wall('z', 36.6, 0.4, -13, 9, 0, 8, [[-12.6, -8, 0, 3.4]], { ...wein, mats: ['plain', 'concrete', 'plain', 'plain', 'plain', 'plain'] });
  holed(24, -13, 36.6, 9, 7.6, 8, POP, { mat: 'concrete', col: P.wine, cell: 1.6 }); holed(24.4, 1.5, 36.6, 8.6, 3.5, 3.9, POP, { mat: 'carpet', mats: ['plain', 'carpet', 'plain', 'plain', 'plain', 'plain'], col: 0x7a2c44, foot: 'wood', cell: 1.6 });
  wall('x', 1.5, 0.3, 24.4, 36.6, 0, 3.5, [[33.2, 36.6, 0, 3.5]], wein); ramp(24.4, -7.1, 33, 1.5, 0, 3.9, 's', { mat: 'carpet', col: 0x6a2438, foot: 'wood', cell: 1.6 });
  pointed(B(37, 1, -6.4, 37.3, 6, 8.6, RUN), 0, 1, true); // Reklame zum Wandlaufen nach Süden
  {
    // Saal: Leinwand, Sitzreihen
    const p = thing(32.4, 0, -12.6, 0); B(28.4, 0.9, -12.6, 36.4, 6.8, -12.54, deco(0x1c1826, { cell: 9 })); face(p, 0, 1.2, 0.09, 7.4, 5.2, 0x9ab8ff, 1.3, { cell: 9 });
    for (const [u, h, w, hh, c] of [[-1.6, 1.2, 2.6, 1.9, 0x241a3a], [-1.9, 3.0, 1.9, 1.2, 0x241a3a], [-2.6, 4.1, 0.5, 0.6, 0x241a3a], [-1.2, 4.1, 0.5, 0.6, 0x241a3a], [2.2, 4.4, 1.1, 1.1, 0xfff0b0], [0, 1.2, 7.4, 0.35, 0x3a2a5a]]) face(p, u, h, c === 0x3a2a5a ? 0.125 : 0.11, w, hh, c, 0); for (const u of [-2.3, -1.5]) face(p, u, 3.6, 0.13, 0.26, 0.26, NE.gelb, 0); schrift('ENDE? NÖ.', 34.2, 2.6, -12.42, 0, 2.8, 0.7);
    for (let i = 0; i < 4; i++) { const z = -5.2 + i * 1.85, y = (z + 7.1) * 3.9 / 8.6; const row = [[z - 0.6, y - 0.272], [z, y + 0.3], [z + 0.45, y + 0.43], [z + 0.45, y - 0.4], [z - 0.6, y - 0.6]]; X('x', 25.4, 32.2, row, deco(0xc23a5a, { cell: 2 })); fang(X('x', 25.42, 32.18, row.map(([a, b]) => [a, b - 0.015]), { foot: 'wood' })); B(25.45, y + 0.38, z + 0.3, 32.15, y + 0.76, z + 0.42, deco(0xa02c48, { cell: 2 })); } for (const z of [-9.4]) { B(29.4, 0, z, 35.6, 0.5, z + 0.45, { mat: 'plain', col: 0xc23a5a, foot: 'wood', cell: 2 }); B(29.45, 0.5, z + 0.3, 35.55, 0.86, z + 0.42, deco(0xa02c48, { cell: 2 })); }
    for (const x of [24.44, 36.5]) tube(x, 5.6, -11.8, x + 0.06, 5.7, 1, NE.lila, x < 30 ? 'e' : 'w', 1.2); glow(29, 4.6, -4, 0xb0a0ff, 6, 12); glow(34.8, 2.6, -3, 0xffb0a0, 4, 8); box(26.7, 3.3, -12.55, 0, 3, 0.6, NE.gruen, 'RAUS HIER', { t: 0.08 }); box(35, 2.88, 1.44, 180, 3, 0.6, NE.gelb, 'POPCORN >', { t: 0.08 });
    // Foyer: Popcornmaschine schießt dich aufs Dach
    B(24.4, 0, 1.8, 33.2, 3.5, 1.82, deco(0xc23a44, { mat: 'stripes', cell: 1.8 }));
    B(33.8, 0, 4.35, 36.2, 0.8, 6.75, { mat: 'stripes', col: 0xd8413c, foot: 'metal', cell: 2 }); mark(33.9, 4.45, 36.1, 6.65, 0xffd23e, 0.8, { mat: 'neon' }).power = 0.8; for (let i = 0; i < 20; i++) mini('ico', [rnd(34, 36), 0.86, rnd(4.55, 6.55)], [0.24, 0.2, 0.24], i % 3 ? 0xfff0c0 : 0xffd87a, 3, i); movers.push({ parts: { ico: [[0, 0, 0], [0.5, 0.7, 0.3], [-0.4, 1.5, 0.2], [0.2, 2.3, -0.4]].map((q) => ({ p: q, s: [0.2, 0.18, 0.2], c: lin(0xfff0c0, 4), haze: 0 })) }, path: [[35, 1, 5.55], [34.8, 5.4, 5.35], [35.2, 9.8, 5.15]], speed: 5, count: 3, face: false });
    box(34.9, 2.4, 8.5, 180, 3, 0.95, NE.gelb, ['POPCORN', 'MIT RÜCKSTOSS'], { t: 0.1 }); B(24.4, 0, 1.82, 30.4, 1.1, 2.9, { mat: 'wood', col: 0x8a5436, foot: 'wood', cell: 2 }); note(27.7, 1.5, 1.84, 0, 4.4, 1.2, ['TICKETS: 9 €', 'KNUTSCHEN: LETZTE REIHE'], 0xffe27a); for (let i = 0; i < 6; i++) { mini('cone', [25.6 + i * 0.8, 1.3, 2.5], [0.3, 0.4, 0.3], 0xd8413c, 2, 0, Math.PI); mini('ico', [25.6 + i * 0.8, 1.55, 2.5], [0.34, 0.22, 0.34], 0xfff0c0, 3); }
    for (const [x, z] of [[27, 5.6], [31.4, 5.6]]) { lampion(x, 3.3, z, 0.34, 0xffb84a); glow(x, 2.4, z, 0xffc080, 6, 9); } glow(29, 6.6, 5, 0xffa0b0, 6, 10); tube(27, 7.48, 4.6, 31, 7.58, 4.8, 0xffd9c0, 'u', 1.4); B(25.4, 6.05, 2.4, 27.8, 6.95, 3.2, { mat: 'plain', col: 0x5a3f7a, foot: 'metal', cell: 2 }); mini('box', [26.6, 7.3, 2.8], [0.14, 0.7, 0.14], P.black, 1); mini('cyl', [26.6, 6.5, 2.3], [0.4, 0.9, 0.4], 0x2a2f44, 2, 0, Math.PI / 2); note(26.6, 5.6, 1.84 + 6.7, 180, 2.6, 0.8, 'VORFÜHRER RAUCHT GRAD', 0xf3ead2);
    // Fassaden: Vordach, Leuchtschrift, Plakate, Automatengasse
    B(26.6, 3.4, 9, 33, 4, 10.8, { mat: 'plain', col: 0xd8413c, foot: 'metal', cell: 2 }); box(29.8, 3.44, 10.86, 0, 6, 0.52, 0xfff0d0, 'HEUTE: KATZENFILM 3', { t: 0.1, power: 0.7 }); for (const x of [26.54, 33]) tube(x, 3.4, 9.1, x + 0.06, 4, 10.8, NE.gelb, 'ew', 0.8); for (let i = 0; i < 12; i++) mini('ico', [26.9 + i * 0.53, 4.06, 10.72], [0.13, 0.13, 0.13], 0xffd87a, 7); neon('KINO', 25.6, 4.6, 9.14, 1.5, [NE.gelb], { light: 0.9 }); glow(29.8, 2.6, 11.4, 0xffd0a0, 6, 10);
    for (const [x, L, c] of [[25.8, ['DER', 'LETZTE', 'KEKS'], 0xffb52e], [34.4, ['SCHLAFLOS', 'IN', 'MÜDINGEN'], 0x8ad0ff]]) box(x, 0.8, 9.06, 0, 1.6, 2.2, c, L, { t: 0.12, power: 0.6, fill: 0.62 }); box(26.7, 3.3, -13.06, 180, 4.2, 0.62, NE.pink, 'AUSGANG. DER BUTLER WAR’S.', { t: 0.12 });
    B(23.1, 0, -6.4, 24, 2.15, -0.9, { mat: 'plain', col: 0x2a2f55, foot: 'metal', cell: 2 }); for (const [i, [t, c]] of [['REGENSCHIRM', 0x39b5ff], ['AUSREDEN 2 €', 0xffd23e], ['SOCKE (RECHTS)', 0xff7ab0], ['SUPPE, KALT', 0x7ddc8a], ['MEHR AUSREDEN', 0xffa03a]].entries()) { const q = thing(23.1, 0, -5.85 + i * 1.1, -90); face(q, 0, 0.62, 0.02, 0.94, 1.1, c, 0.8); box(23.06, 1.78, -5.85 + i * 1.1, -90, 1.0, 0.28, 0xfff0d0, t, { t: 0.06, power: 0.3 }); for (let j = 0; j < 6; j++) mini('box', q.pt(-0.3 + (j % 3) * 0.3, j < 3 ? 0.86 : 1.34, 0.05), [0.16, 0.26, 0.05], [0xffffff, 0x2a2f55, 0xff5a5a][j % 3], 2.4, Math.PI / 2); }
    for (const [x, y, z, a, b, L, c] of [[23.94, 4.6, -9, 3.6, 2.4, ['MIAU HART', 'JETZT NOCH', 'FLAUSCHIGER'], 0xff7ab0], [23.94, 4.6, -2.6, 4.6, 2.2, ['BITTE LACHEN', 'AB REIHE 3'], 0xffd23e]]) box(x, y, z, -90, a, b, c, L, { t: 0.12, power: 0.6, fill: 0.7 });
    // Dach: Popcorneimer, Klima
    O(28.4, 8, -7.4, 1.35, 1.95, 2.7, 14, { mat: 'stripes', col: 0xd8413c, foot: 'metal', cell: 2 }); band(28.4, -7.4, [10.7, 1.8, 1.8], [11.3, 1.1, 1.1], 12, deco(0xffeab0, { mat: 'paint', cell: 2 })); for (let i = 0; i < 26; i++) { const a = i * 2.4, r = 0.35 + (i % 7) * 0.24; mini('ico', [28.4 + Math.cos(a) * r, 11.45 - r * 0.36 + (i % 3) * 0.06, -7.4 + Math.sin(a) * r], [0.62, 0.5, 0.62], i % 3 ? 0xfff0c0 : 0xffd87a, 2.2, i); } glow(30.6, 12.4, -4.8, 0xffd9a0, 7, 9); klima(33.4, 8, -9.4, 0); klima(26.2, 8, 3.4, 90); waesche([24.6, 10.2, 1.2], [36.4, 10.2, 0.2], 8); for (const [x, z] of [[24.6, 1.2], [36.4, 0.2]]) B(x - 0.05, 8, z - 0.05, x + 0.05, 10.3, z + 0.05, deco(P.dark, { cell: 9 }));
  }

  /* ================================================================ Muckibude (Südost) */
  shell(23.6, 18, 37, 32, 0, 4.6, { n: [[27, 31, 0, 3.4]], w: [[18.4, 22, 1, 3.4], [22, 25, 0, 3.4]], e: [[22, 25, 0, 3.4]], s: [[26, 29.5, 0, 3.4]] }, { mat: 'brick', col: 0xb4bccb, cell: 1.6 });
  upper(23.6, 18, 37, 32, 4.6, 8, P.green, [32.6, 26, 35.4, 30.6]);
  ledCurve(36.1, 13.5, 8.9, Math.PI / 2, 8, 13);
  {
    neon('MUCKIBUDE', 29, 4.9, 17.86, 1.7, [NE.gruen, NE.gelb], { face: 'n', light: 1 }); box(29, 3.5, 17.9, 180, 4.6, 0.62, NE.gelb, 'OFFEN, SOLANGE DU KANNST'); note(33.6, 1.2, 17.96, 180, 1.9, 1.7, ['PROBETRAINING:', 'TÜR IST SCHWER.', 'DU BIST DRIN.'], 0xf3ead2); box(37.06, 3.4, 23.5, 90, 3.4, 0.6, NE.gruen, 'NOTAUSGANG VOM SPORT', { t: 0.12 });
    // Laufbänder schieben an
    k.boost(28, 22.05, 32, 23.4, 0.03, 'w', 7); k.boost(28, 23.6, 32, 24.95, 0.03, 'e', 7); for (const z of [21.98, 23.5, 25.02]) B(28, 0, z - 0.05, 32, 0.1, z + 0.05, deco(0x2a2f44, { cell: 9 })); note(30, 2.7, 25.2, 180, 3.4, 0.7, 'LAUFBAND: STUFE 40', 0xffe27a); for (const x of [28.2, 31.8]) B(x - 0.05, 0, 25.16, x + 0.05, 3.4, 25.24, deco(P.dark, { cell: 9 }));
    O(34, 0, 29.4, 1.45, 1.45, 0.05, 16, deco(0x1c2140, { cell: 4 })); for (let i = 0; i < 14; i++) mini('box', [34 + Math.cos(i / 14 * 6.283) * 1.34, 0.08, 29.4 + Math.sin(i / 14 * 6.283) * 1.34], [0.5, 0.12, 0.16], 0x39b5ff, 4, -i / 14 * 6.283 + 1.571); box(34, 2.4, 31.54, 180, 4, 1.1, NE.gelb, ['TRAMPOLIN', 'MAX. 1 ELEFANT'], { t: 0.1 });
    B(24.1, 0, 28.4, 25, 1.3, 31.4, { mat: 'steel', col: 0x5a6480, foot: 'metal', cell: 2 }); for (let i = 0; i < 8; i++) for (const q of [-0.16, 0.16]) mini('cyl', [24.6 + q, 1.42, 28.7 + i * 0.36], [0.26 + (i % 4) * 0.04, 0.14, 0.26 + (i % 4) * 0.04], [0xff5a5a, 0xffd23e, 0x39b5ff, 0x7ddc8a][i % 4], 2, 0, 0, Math.PI / 2);
    B(26.6, 0.4, 19.4, 27.4, 0.55, 21.2, deco(0xd8413c, { cell: 9 })); B(33, 0, 19.2, 35.6, 0.5, 20.4, { mat: 'plain', col: 0xd8413c, foot: 'wood', cell: 2 }); O(25.6, 1.0, 20, 0.34, 0.34, 1.5, 8, { mat: 'plain', col: 0xd8413c, cell: 3 }); mini('box', [25.6, 3.5, 20], [0.05, 2.1, 0.05], P.black, 1); note(24.05, 1.4, 27, 90, 2.6, 1.2, ['HEUTE: BEINE.', 'MORGEN: AUA.'], 0xffe27a); B(36.52, 0.4, 26.4, 36.6, 3, 31.2, deco(0xffffff, { mat: 'glass', cell: 9 }));
    for (const [x, z] of [[27, 20], [33.4, 20.6], [27, 28.6], [33.6, 25]]) { tube(x - 1.4, 4.48, z - 0.1, x + 1.4, 4.58, z + 0.1, 0xe0ffe8, 'u', 1.5); glow(x, 3.6, z, 0xd8ffe4, 5, 10); }
    // Dach: Riesenhantel zum Balancieren
    beam([24.8, 9.15, 29.8], [31.6, 9.15, 29.8], 0.34, 0.34, { mat: 'steel', col: 0xc8d0dc, foot: 'metal', cell: 3 }); for (const [x, r, c] of [[24.9, 0.85, 0x39b5ff], [25.4, 1.15, 0xd8413c], [31, 1.15, 0xd8413c], [31.5, 0.85, 0x39b5ff]]) disc(x, 9.15, 29.8, r, 'x', 0.4, { col: c, cell: 3 }, 12); for (const x of [25.15, 31.25]) fang(disc(x, 9.15, 29.8, 1.13, 'x', 0.87, { decor: false, foot: 'metal' }, 12)); note(28.2, 8.3, 31.9, 180, 3.4, 0.7, 'NUR FÜR AUFWÄRMER', 0xffe27a); glow(28.2, 11.5, 28, 0xffe0b0, 6, 9); klima(26, 8, 25.4, 0); klima(35.4, 8, 24.4, 90, 1);
  }

  /* ================================================================ Passage mit Surf-Dach, dahinter das Südhaus */
  k.surf([12, 12.4, 25], [-21, 12.4, 25], { deg: 52, h: 9, side: 1, mat: 'tron', col: MOVE.surf });
  for (let x = 6; x > -20; x -= 5.4) winkel(x, 21.6, (q, z) => 12.4 - (25 - z) * Math.tan(52 * Math.PI / 180), -1, 0, 1.15, 0xd0a8ff, 1.1, 1.3); // Pfeile zeigen die Surf-Richtung
  for (let x = -20.4; x < 12; x += 6.3) { B(x - 0.3, 0, 18.1, x + 0.3, 3.4, 18.7, { mat: 'plain', col: P.violet, cell: 2 }); tube(x - 0.34, 2.5, 18.06, x + 0.34, 2.64, 18.74, NE.pink, 'nesw', 0.6); }
  const pflaume = { mat: 'brick', col: P.plum, cell: 1.6 }, pflaumeDach = { ...pflaume, mats: ['plain', 'concrete', 'brick', 'brick', 'brick', 'brick'] };
  B(-21, 0, 25.4, -4, 11, 39, pflaumeDach); shell(-4, 25.4, 12, 39, 0, 5.2, { skip: 'sw', n: [[-4, 4, 0, 3.4]], e: [[33, 36.4, 0, 3.4]] }, pflaume); holed(-4, 25.4, 12, 39, 5.2, 11, [0.1, 32, 2.9, 36.4], pflaumeDach);
  {
    // Läden: Schaufenster, Leuchtschild, ein bisschen Ware
    const laden = (x, name, glas, schild, deko) => { const p = thing(x, 0, 25.4, 180); B(x - 2.35, 0, 25.3, x + 2.35, 2.6, 25.4, deco(0x3a2a48, { cell: 9 })); face(p, 0.5, 0.45, 0.12, 3.2, 1.85, glas, 0.7); p(-1.75, 0, 0.12, 0.95, 2.2, 0.08, deco(0x8a5436, { mat: 'wood', cell: 9 })); box(x, 2.72, 25.32, 180, 4.6, 0.6, schild, name, { t: 0.14, power: 0.6 }); if (deko) deko((u, h) => p.pt(0.5 + u, 0.45 + h, 0.2)); };
    laden(-18, 'HAARSTRÄUBEND', 0xffd9ec, NE.pink, (q) => { for (const u of [-1, 0, 1]) { mini('ico', q(u, 1.0), [0.4, 0.5, 0.2], 0xf0c8a0, 2); mini('ico', q(u, 1.3), [0.62, 0.42, 0.3], [0xff5a8a, 0x39c5ff, 0x7ddc5a][u + 1], 2.4); } });
    laden(-12.7, 'KLEMMTS? SCHLÜSSEL', 0xffe0a0, NE.gelb, (q) => { for (let i = 0; i < 6; i++) { mini('box', q(-1.2 + i * 0.48, 0.9 + (i % 2) * 0.3), [0.08, 0.6, 0.06], 0x8a6a2a, 2); mini('ico', q(-1.2 + i * 0.48, 1.25 + (i % 2) * 0.3), [0.26, 0.26, 0.08], 0x8a6a2a, 2); } });
    laden(-7.4, 'AKKU LEER: HANDYS', 0xb8e8ff, NE.cyan, (q) => { for (let i = 0; i < 5; i++) mini('box', q(-1.2 + i * 0.6, 0.8), [0.34, 0.66, 0.06], [0x1c2140, 0xd8413c][i % 2], 1.4, 0, 0, i * 0.1 - 0.2); });
    laden(8.3, 'HATTE SCHON JEMAND AN', 0xd8ffc8, NE.gruen, (q) => { for (let i = 0; i < 4; i++) mini('box', q(-1.1 + i * 0.75, 1.0), [0.5, 0.8, 0.08], [0xff7ab0, 0x3a6fc0, 0xffb52e, 0x6a4ac0][i], 1.8); });
    for (let i = 0; i < 6; i++) { const x = -17.8 + i * 5.3; tube(x - 1.5, 3.3, 21.9, x + 1.5, 3.4, 22.1, i % 2 ? 0xffd9b0 : 0xe0c8ff, 'u', 1.6); glow(x, 2.6, 22, i % 2 ? 0xffc890 : 0xc8a0ff, 5, 9); } tube(-21, 3.3, 17.9, 12, 3.4, 17.97, NE.lila, 'nu', 0.9);
    box(-21.1, 4.0, 22.4, -90, 5.4, 1.5, NE.lila, ['PASSAGE', 'ZUR LANGEN NACHT'], { t: 0.16 }); box(12.1, 4.0 + 2.2, 22.8, 90, 4.4, 1.2, NE.lila, ['DACH BITTE', 'NICHT SURFEN'], { t: 0.12 });
    for (const x of [-15.4, -4.8, 5.8]) B(x - 1.1, 0, 21.2, x + 1.1, 0.5, 22, { mat: 'wood', col: 0xa87048, foot: 'wood', cell: 2 }); kuebel(-10.1, 0, 21.6, 1.3, 0.8); kuebel(0.8, 0, 21.4, 1.3, 0.8);
    { const z = 19.6; B(9.2, 0, z, 11.4, 1, z + 0.9, { mat: 'wood', col: 0x4f9a5a, foot: 'wood', cell: 2 }); for (let i = 0; i < 12; i++) { mini('box', [9.4 + (i % 6) * 0.36, 1.15, z + 0.25 + Math.floor(i / 6) * 0.4], [0.05, 0.36, 0.05], 0x3f9a4e, 2); mini('ico', [9.4 + (i % 6) * 0.36, 1.4, z + 0.25 + Math.floor(i / 6) * 0.4], [0.26, 0.24, 0.26], [0xff5a7a, 0xffd23e, 0xc48aff, 0xffffff][i % 4], 2.4, i); } zettel(10.3, 0.25, z - 0.03, 180, 2, 0.6, ['BLUMEN GEGEN', 'SCHLECHTES GEWISSEN'], 0xf3ead2); }
  }
  { // Karaokebar „Schief & Laut“
    const buehne = { mat: 'wood', col: 0xb87a48, foot: 'wood', cell: 1.6 }; B(-4, 0, 38.96, 11.7, 5.2, 39, deco(0x5a2f5a, { cell: 1.8 })); B(-4, 0, 25.8, -3.96, 5.2, 38.96, deco(0x5a2f5a, { cell: 1.8 }));
    B(-3.96, 0, 32.4, 4.8, 0.5, 38.96, buehne); tube(-3.96, 0.4, 32.34, 4.8, 0.5, 32.4, NE.pink, 'n', 1); neon('SCHIEF', 8.4, 2.7, 38.8, 1.2, [NE.pink], { face: 'n', light: 0.8 }); neon('LAUT', 0.5, 2.9, 38.8, 1.6, [NE.cyan], { face: 'n', light: 0.8 });
    for (const x of [-3.4, 4.1]) { B(x - 0.55, 0.5, 37.86, x + 0.55, 2.5, 38.96, { mat: 'plain', col: 0x241a34, foot: 'metal', cell: 2 }); const p = thing(x, 0.5, 37.86, 180); bull(p, 0, 0.6, 0.02, 0.36, 0x3a2f5a, 0); bull(p, 0, 1.45, 0.02, 0.26, 0x3a2f5a, 0); }
    B(-3.4, 1.2, 33.9, -3.3, 2.6, 36.3, { mat: 'plain', col: 0x14141c, foot: 'metal', cell: 9 }); { const p = thing(-3.3, 1.2, 35.1, 90); face(p, 0, 0.08, 0.02, 2.2, 1.24, 0x2f5fd0, 0.6); const [a, c, d] = p.pt(0, 0.9, 0.03), [e, f, g] = p.pt(0, 0.45, 0.03); schrift('LA LA LAAA', a, c, d, 90, 2, 0.4, 0xffffff, 4); schrift('(TEXT FEHLT)', e, f, g, 90, 2, 0.36, 0xffd23e, 4); }
    O(1.5, 0.5, 35.5, 1.15, 1.15, 0.05, 14, deco(0x241a34, { cell: 3 })); for (let i = 0; i < 10; i++) mini('box', [1.5 + Math.cos(i / 10 * 6.283) * 1.05, 0.58, 35.5 + Math.sin(i / 10 * 6.283) * 1.05], [0.4, 0.1, 0.1], NE.gelb, 7, -i / 10 * 6.283 + 1.571); box(1.5, 2.6, 32.6, 180, 4.2, 0.62, NE.gelb, 'STAGEDIVE NACH OBEN', { t: 0.1, both: true });
    B(10.1, 0, 25.8, 11.6, 1.1, 31, { mat: 'wood', col: 0x7a3f5a, foot: 'wood', cell: 2 }); B(11.5, 0.9, 26.6, 11.6, 3, 31, deco(0x3a2a48, { cell: 9 })); for (let i = 0; i < 16; i++) mini('cyl', [11.42, 1.3 + (i % 2) * 0.8, 26.9 + Math.floor(i / 2) * 0.54], [0.14, 0.42, 0.14], [0x39c5ff, 0xffd23e, 0xff5a8a, 0x7ddc5a][i % 4], 4); zettel(10.06, 0.3, 28.8, -90, 3.2, 0.6, 'OHRSTÖPSEL 1 €. MUT GRATIS.', 0xffe27a);
    for (const [x, z] of [[-1.6, 28.6], [6.4, 29.2]]) { O(x, 0, z, 0.1, 0.1, 0.72, 6, deco(P.dark)); O(x, 0.72, z, 0.62, 0.62, 0.07, 10, { mat: 'plain', col: 0xe8408a, foot: 'wood', cell: 3 }); for (const [u, v] of [[-1, 0.2], [0.9, -0.3]]) O(x + u, 0, z + v, 0.28, 0.28, 0.46, 8, deco(0x5a3b86, { cell: 9 })); }
    mini('ico', [2, 4.3, 29.4], [0.9, 0.9, 0.9], 0xe8ecff, 3.6); mini('box', [2, 4.95, 29.4], [0.04, 0.5, 0.04], P.black, 1); for (let i = 0; i < 12; i++) mark(2 + Math.cos(i * 2.4) * (1.5 + i * 0.42), 29 + Math.sin(i * 2.4) * (0.7 + i * 0.16), 2.35 + Math.cos(i * 2.4) * (1.5 + i * 0.42), 29.35 + Math.sin(i * 2.4) * (0.7 + i * 0.16), [NE.pink, NE.cyan, NE.gelb][i % 3], 0.022, { mat: 'neon' }).power = 0;
    for (const [x, y, z, c] of [[-1.5, 3.6, 29, 0xff6ab0], [5, 3.6, 28.6, 0x6ac0ff], [9, 3, 34, 0xffb070], [1.5, 3.8, 35, 0xffb0d8], [1.5, 8, 34.4, 0xffc060]]) glow(x, y, z, c, 6, 10);
    zettel(4.9, 1.2, 25.36, 180, 1.4, 1.5, ['HEUTE:', 'KARAOKE.', 'SORRY.'], 0xff9ac0); box(12.06, 3.35, 34.7, 90, 4, 0.62, NE.pink, 'SCHIEF & LAUT', { t: 0.12 });
  }
  { // Dachgarten auf dem Südhaus: Hop-Strecke über Hochbeete, Wasserturm
    for (const [x, z] of [[-17.6, 29.8], [-13, 30.6], [-8.4, 29.6], [-3.8, 30.4], [5, 29.6], [9.4, 30.8]]) kuebel(x, 11, z, 1.8, 1.05, 0);
    for (const [u, v] of [[-1.3, -1.3], [1.3, -1.3], [1.3, 1.3], [-1.3, 1.3]]) beam([-15.6 + u * 1.15, 11, 35.4 + v * 1.15], [-15.6 + u, 13.1, 35.4 + v], 0.2, 0.2, deco(0x8a5a44, { mat: 'steel' })); for (const x of [-17.05, -14.15]) B(x - 0.06, 11, 34.05, x + 0.06, 13.1, 36.75, { mat: 'wood', col: 0x8a5a44, foot: 'wood', cell: 1.6 }); O(-15.6, 13.1, 35.4, 1.9, 1.9, 2.7, 14, deco(0xb87048, { mat: 'wood', cell: 1.6 })); O(-15.6, 15.8, 35.4, 2.05, 0.1, 1.1, 14, deco(0x4a5a8a)); fang(fass(-15.6, 35.4, [[13.115, 1.88, 1.88], [15.8, 2.02, 2.02], [16.88, 0.1, 0.1]], 14, { foot: 'wood' })); for (const y of [13.5, 14.6]) O(-15.6, y, 35.4, 1.94, 1.94, 0.12, 14, deco(0x3a3048, { cell: 9 })); hakenring(-15.6, 15.75, 35.4, 2.1); zettel(-15.6, 14.0, 33.47, 180, 1.6, 0.7, 'WASSER (NASS)', 0xf3ead2); glow(-13, 15, 32.6, 0xffd0a0, 7, 9);
    { const g = { mat: 'glass', col: 0xffffff, foot: 'metal', cell: 3 }; hull([-10.4, -5].flatMap((x) => [[34.8, 11], [38, 11], [34.8, 13], [38, 13], [36.4, 14.2]].map(([z, y]) => [x, y, z])), g); box(-7.7, 11.3, 34.76, 180, 3, 0.6, NE.gruen, 'TOMATEN. PSST.', { t: 0.08 }); glow(-7.7, 12.6, 33.6, 0xb0ffb8, 5, 8); }
    lampions([-20.6, 15.2, 26], [-3, 15.8, 38.6], 1.2, 9, { light: 4, r: 0.28 }); lampions([-3, 15.8, 38.6], [11.6, 15.2, 26.4], 1.2, 9, { light: 4, r: 0.28 }); for (const [x, z, h] of [[-20.6, 26, 4.2], [-3, 38.6, 4.8], [11.6, 26.4, 4.2]]) B(x - 0.06, 11, z - 0.06, x + 0.06, 11 + h, z + 0.06, deco(P.dark, { cell: 9 }));
    waesche([-19.6, 13, 33.4], [-19.6, 13, 38.6], 6); for (const z of [33.4, 38.6]) B(-19.65, 11, z - 0.05, -19.55, 13.1, z + 0.05, deco(P.dark, { cell: 9 }));
    for (const [x, z, c] of [[6, 36.8, 0xff7ab0], [8.2, 37, 0x39b5ff]]) { const p = thing(x, 11, z, 170); p(0, 0.3, 0.3, 0.7, 0.07, 1.3, deco(c, { mat: 'stripes', cell: 9 })); beam(p.pt(0, 0.33, -0.3), p.pt(0, 0.95, -0.85), 0.7, 0.07, deco(c, { mat: 'stripes', cell: 9 })); } for (const x of [10.2, 11.2]) { B(x - 0.35, 11.3, 35, x + 0.35, 12.2, 35.7, deco(0xffd23e, { cell: 9 })); B(x - 0.42, 12.2, 34.93, x + 0.42, 12.3, 35.77, deco(0xf4efe2, { cell: 9 })); } zettel(10.7, 12.5, 35.3, 180, 2, 0.6, ['BIENEN SCHLAFEN.', 'DU SO?'], 0xffe27a); klima(-1, 11, 27.2, 0, 1); klima(9.8, 11, 27, 0, 1.4);
    for (const x of [-20.96, 11.9]) kante([x, 12.45, 25.2], [x < 0 ? -21 : 12, 3.5, 18.1], NE.lila, 0.5, 0.12); kante([-21, 12.44, 25.2], [12, 12.44, 25.2], NE.lila, 0.5, 0.12);
  }

  /* ================================================================ Gassen, Straßen, Dächer */
  { // Marktstraße: drei Stände, Lampions, Zebrastreifen
    stand(-15.4, 15.2, 180, 'HANDYHÜLLEN VON GESTERN', 0x3f7f9a, NE.cyan, W.krams, 0x8ad8ff); stand(-7.4, 15.2, 180, 'LAMPIONS 2. WAHL', 0xb03f3c, NE.rot, W.lampion, 0xff8a5a); stand(4.4, 15.4, 180, 'TEIGTASCHEN-TONI', 0x7a4796, NE.gelb, W.knoedel);
    lampions([11.9, 6.6, 15.4], [-20.9, 7.3, 10.6], 1.5, 17, { light: 4 }); lampions([11.9, 6.6, 10.4], [-8.2, 5.4, 17.8], 0.9, 11, { light: 0 });
    for (const [x, z, a, b, c] of [[-2.6, 12.6, 1.9, 1.2, 0x6a3410], [8.8, 13.2, 1.3, 0.9, 0x34206a], [-12.4, 11.6, 1.5, 1, 0x103a5a], [-18.6, 16.6, 1, 0.8, 0x5a1040]]) puddle(x, z, a, b, c); tonne(-13.4, 9.64, 0); roller(-19.2, 10.6, 60, 0xff5a5a); roller(9.6, 16.6, -20, 0x39b5ff); roller(10.6, 16.4, -12, 0xffd23e);
    for (let i = 0; i < 6; i++) mark(21.2 + i * 0.01, 9.6 + i * 1.4, 23.4 + i * 0.01, 10.3 + i * 1.4, 0xd8d4e0);
  }
  { // Nordstraße: Nachtbus, Zebrastreifen, Laternen
    const bus = { mat: 'plain', col: 0xe0483c, foot: 'metal', cell: 2 }; hull([-3.6, 5.4].flatMap((x) => [[x, 0.4, -19], [x, 0.4, -16.5], [x, 2.7, -19], [x, 2.7, -16.5], [x + (x > 0 ? -0.15 : 0.15), 3, -18.8], [x + (x > 0 ? -0.15 : 0.15), 3, -16.7]]), bus); for (const [z, y] of [[-16.5, 0], [-19, 180]]) { const p = thing(0.9, 0, z, y); for (let i = 0; i < 5; i++) face(p, -3.4 + i * 1.7, 1.3, 0.02, 1.45, 0.95, i === 2 ? 0xffb060 : 0xffd9a0, 0.6); B(-3.6, 0.95, y ? -19.04 : -16.5, 5.4, 1.12, y ? -19 : -16.46, deco(P.cream, { cell: 9 })); const [a, c, d] = p.pt(0, 2.5, 0.02); schrift(y ? 'NACHTBUS N8: MACHT PAUSE' : 'EINSTEIGEN VORN. FAHREN NIE.', a, c, d, y, 7.4, 0.36, 0xfdf3df, 3); }
    for (const x of [-2, 3.8]) for (const z of [-18.96, -16.54]) disc(x, 0.5, z, 0.5, 'z', 0.12, deco(0x14141c, { cell: 9 }), 10); for (const z of [-18.5, -17]) { tube(5.38, 0.8, z - 0.25, 5.44, 1.05, z + 0.25, 0xfff0c8, 'e', 1.2); tube(-3.64, 0.8, z - 0.25, -3.58, 1.05, z + 0.25, NE.rot, 'w', 1); } box(5.42, 2.4, -17.75, 90, 2, 0.45, NE.gelb, 'PAUSE', { t: 0.08 });
    for (let i = 0; i < 6; i++) mark(8.8, -21.4 + i * 1.4, 11.2, -20.7 + i * 1.4, 0xd8d4e0); for (let x = -26; x < 44; x += 5) if (x < -5 || x > 7) mark(x, -17.55, x + 2.2, -17.4, 0xd8c48a);
    laterne(-26.4, -13.6, 0, -1); laterne(-10, -13.7, 0, -1, 0xffb0d0); laterne(8.8, -13.8, 0, -1); laterne(24.6, -20.8, 0, 1, 0xa0e0ff); laterne(35, -13.8, 0, -1); lampions([-16, 7.4, -21.8], [-3, 10.4, -13.3], 1.5, 7, { light: 3 }); lampions([-3, 10.4, -13.3], [6, 10.2, -21.8], 1.1, 6, { light: 3 });
    for (const [x, z, a, b, c] of [[-13, -19.6, 1.9, 1, 0x5a1040], [-7, -15.4, 1.3, 0.9, 0x103a5a], [22, -17, 1.6, 1, 0x4a3010]]) puddle(x, z, a, b, c);
  }
  { // Unter den Gleisen: Wohnzimmer für Nachteulen, Fahrräder, U-Bahn-Schild
    for (const [x0, z0, x1, z1] of [[10.1, -6.13, 16.7, -6.01], [10.1, -2.59, 16.7, -2.47], [9.97, -6.13, 10.09, -2.47]]) tube(x0, 0, z0, x1, 0.1, z1, 0x4f8bff, 'onsew', 0.8); B(16.9, 0, -6.5, 17.1, 2.8, -6.3, { mat: 'plain', col: P.dark, foot: 'metal', cell: 9 }); box(17, 2.8, -6.4, 0, 1.3, 1.3, NE.blau, 'U', { both: true, t: 0.2 });
    B(14, 0, 24.4, 17.6, 0.02, 28, { decor: true, thin: true, mat: 'carpet', col: 0xc23a5a, cell: 3 }); const sofa = { mat: 'plain', col: 0x3f8f7a, foot: 'wood', cell: 2 }; B(14.4, 0, 27.4, 17.2, 0.5, 28.4, sofa); B(14.4, 0.5, 28.1, 17.2, 1.15, 28.4, sofa); B(15, 0, 24.5, 16.6, 0.7, 24.9, { mat: 'wood', col: 0x8a5436, foot: 'wood', cell: 3 }); { const p = thing(15.8, 0.7, 24.7, 0); p(0, 0, 0, 1.2, 0.85, 0.3, deco(0x241a34, { cell: 9 })); face(p, 0, 0.1, 0.17, 1.0, 0.62, 0x8ad0ff, 1.4); const [a, c, d] = p.pt(0, 0.42, 0.18); schrift('SENDEPAUSE', a, c, d, 0, 0.9, 0.2); }
    tonne(21.6, 14.4, 90, 0x3f6fa0); kiste(21.4, 0, 27.6, 1.2, 10); siesta(21.4, 1.2, 27.6, -1.2, 0xe6d9c0); for (let i = 0; i < 4; i++) { const z = 31 + i * 1.1; for (const v of [-0.55, 0.55]) { mini('cyl', [14.6 + v, 0.36, z], [0.7, 0.05, 0.7], 0x1c1f30, 1.6, 0, Math.PI / 2); mini('cyl', [14.6 + v, 0.36, z], [0.56, 0.06, 0.56], 0x8f98b8, 1.5, 0, Math.PI / 2); mini('cyl', [14.6 + v, 0.36, z], [0.14, 0.12, 0.14], 0xffb52e, 2, 0, Math.PI / 2); } mini('box', [14.6, 0.66, z], [0.9, 0.06, 0.06], [0xff5a5a, 0x39b5ff, 0xffd23e, 0x7ddc8a][i], 2.4, 0, 0, 0.3); mini('box', [14.3, 0.9, z], [0.24, 0.06, 0.12], P.black, 1.4); }
    B(12, 0, 36.6, 12.5, 2.2, 38.98, { mat: 'plain', col: 0x5a6fc0, foot: 'metal', cell: 2 }); laterne(22, 34.4, -1, 0, 0xffc890); glow(16, 3.4, 26, 0xffc090, 5, 9); box(16, 3.9, 13.45, 0, 4.4, 0.7, NE.gelb, 'KOPF EINZIEHEN. ODER NICHT.', { t: 0.1, both: true });
    // Prellbock am Gleisende
    B(15.4, 5.7, 38.82, 18.6, 6.9, 38.94, deco(P.yellow, { mat: 'hazard' })); for (const x of [15.9, 18.1]) { mini('ico', [x, 7.05, 38.86], [0.34, 0.34, 0.34], NE.rot, 8); } glow(17, 7.6, 36, 0xff8a7a, 5, 9); box(16, 7.3, 38.9, 180, 5, 1.4, NE.rot, ['HIER IST SCHLUSS.', 'ECHT JETZT.'], { t: 0.12 }); B(12, 5.7, 26.6, 13.6, 6.8, 28, { mat: 'plain', col: MOVE.hop, foot: 'metal', cell: 2 }); B(12, 5.7, 28, 14.6, 7.9, 30.4, { mat: 'plain', col: MOVE.hop, foot: 'metal', cell: 2 }); // Tritte hoch zum Dachgarten
  }
  { // Oststraße und Südgasse: Bolzplatz, Haltestelle, Plakatwand
    pointed(B(44.6, 1.2, 14.6, 45, 6.4, 30, RUN), 0, 1, true); laterne(37.6, 11.6, 1, 0, 0xffc890); laterne(44.6, 11.4, -1, 0, 0xa0e0ff); laterne(44.6, 33, -1, 0, 0xffb0d0); laterne(24.4, 38.4, 0, -1, 0xffc890);
    O(40.8, 0, 20.4, 0.95, 0.95, 2.9, 12, { mat: 'plain', col: 0xe6d9bd, cell: 1.6 }); O(40.8, 2.9, 20.4, 1.15, 0.3, 0.6, 12, deco(0x8a2f45)); zettel(40.8, 0.9, 19.42, 180, 1.1, 1.5, ['TANZKURS:', 'ZWEI LINKE', 'FÜSSE'], 0x9ad8ff); zettel(40.8, 0.9, 21.38, 0, 1.1, 1.4, ['WG-ZIMMER', '3 QM, MIT', 'AUSSICHT AUF', 'BESSERUNG'], 0xffe27a); kuebel(39.7, 0, 27.6, 1.6, 0.9); kuebel(38.6, 0, 15.4, 1.6, 0.9);
    // Bolzplatz
    mark(27, 33.4, 41, 38.8, 0x3a6a8a, 0.0, { cell: 1.6 }); for (const [x0, z0, x1, z1] of [[27.2, 33.6, 40.8, 33.72], [27.2, 38.5, 40.8, 38.62], [33.94, 33.6, 34.06, 38.6]]) mark(x0, z0, x1, z1, 0xf0ece0, 0.012); B(33, 2.9, 38.7, 35, 4.3, 38.8, deco(0xf4efe2, { cell: 9 })); for (let i = 0; i < 10; i++) mini('box', [34 + Math.cos(i / 10 * 6.283) * 0.36, 3.15, 38.3 + Math.sin(i / 10 * 6.283) * 0.36], [0.24, 0.05, 0.05], NE.warm, 6, -i / 10 * 6.283 + 1.571); mini('ico', [30.2, 0.2, 35], [0.38, 0.38, 0.38], 0xff8a3a, 2.4); zettel(37.4, 2.2, 38.92, 180, 2.6, 1, ['KEIN NETZ.', 'KEINE AUSREDE.'], 0xf3ead2);
    tonne(42.8, 38.36, 180, 0xb04a5a); kiste(44.25, 0, 26.8, 1.3, 6); auto(44.08, 0, 7.4, 0, 0x5a6fc0); for (const [x, z, a, b, c] of [[40.4, 5.6, 1.3, 1.9, 0x103a5a], [41, -14.6, 1.6, 1, 0x4a3010], [24.6, 35.2, 1.4, 1, 0x4a2a10], [39.4, 33.6, 1.2, 0.9, 0x4a1040]]) puddle(x, z, a, b, c);
    for (let z = -12; z < 32; z += 5) mark(40.9, z, 41.05, z + 2.2, 0xd8c48a); lampions([37.1, 7.4, 10.4], [44.8, 6, 10], 0.7, 5, { light: 2 });
  }
  { // Dächer: Klimakästen als Hop-Strecken, Schüsseln, Tauben, Wäsche
    for (const [i, z] of [-8.6, -4, 0.6, 5.4].entries()) klima(-17.4 + (i % 2) * 0.7, 8, z, 0, 1.05 + (i % 2) * 0.25, 1.9); waesche([-20.6, 10, -11.6], [-20.6, 10, -5.4], 6); for (const z of [-11.6, -5.4]) B(-20.65, 8, z - 0.05, -20.55, 10.1, z + 0.05, deco(P.dark, { cell: 9 }));
    for (const [x, y, z, r] of [[-12.6, 8, 6.8, 40], [-12.4, 8, 4.6, 70], [22.6, 11, -34, 200], [-23.6, 8, -31.6, 130], [25, 8, -12, 20], [44, 14, -24.4, -60]]) schuessel(x, y, z, r);
    klima(-20.6, 8, -30.6, 0); klima(-14.9, 8, -23.4, 0); klima(-8.6, 8, -29.8, 0); klima(-5.4, 11, -10.6, 0); klima(5.6, 11, -10.4, 0, 1.4); klima(-6.4, 11, 6.4, 90, 1.1);
    for (const [x, z] of [[-7.4, -12.4], [7.8, -12.4], [-7.4, 8.4], [7.8, 8.4]]) { B(x - 0.07, 11, z - 0.07, x + 0.07, 13.5, z + 0.07, deco(P.dark, { cell: 9 })); lampion(x, 14.3, z, 0.42, 0xff5a2a); glow(x, 13.2, z, 0xffa070, 4, 8); } lampions([-7.4, 13.5, 8.4], [-7.4, 13.5, -12.4], 0.9, 10, { r: 0.24 }); lampions([7.8, 13.5, 8.4], [7.8, 13.5, -12.4], 0.9, 10, { r: 0.24 }); lampions([-7.4, 13.5, -12.4], [7.8, 13.5, -12.4], 0.9, 8, { r: 0.24 });
    B(-5.9, 11, 5.2, -3.9, 11.8, 6.1, { mat: 'wood', col: 0xb03f3c, foot: 'wood', cell: 2 }); zettel(-4.9, 11.12, 6.13, 0, 1.8, 0.56, ['WÜNSCH DIR WAS.', 'ABER LEISE.'], 0xffe27a);
    for (const [x, h, n, c] of [[0, 1.1, '1', 0xffc52e], [-1.45, 0.7, '2', 0xc8d0dc], [1.45, 0.45, '3', 0xc07a48]]) { B(x - 0.72, 11, 3.1, x + 0.72, 11 + h, 4.5, { mat: 'paint', col: c, foot: 'wood', cell: 2 }); schrift(n, x, 11 + h / 2, 4.5, 0, 0.8, h * 0.8, 0x3a1626, 1.2, 1.2); } O(-5.4, 11, 2.6, 0.9, 1.2, 0.55, 12, { mat: 'plain', col: 0x3f7fd0, cell: 2 }); mini('ico', [-5.4, 11.52, 2.6], [1.9, 0.4, 1.9], 0xff9a6a, 2); schrift('KATER', -5.4, 11.3, 3.72, 0, 1.1, 0.34, 0xffffff, 3);
    for (const [x, y, z] of [[-3, 8, -22.3], [-2.4, 8, -22.3], [-15.2, 8, 8.8], [-14.8, 8, 8.7], [-12, 8, 2.2], [8.2, 11, -4], [8.2, 11, -3.4], [20.4, 11, -22.2], [21, 11, -22.3], [21.8, 11, -22.2], [26.6, 8, 8.8], [27.2, 8, 8.7], [13, 10.05, -12.2], [13.6, 10.05, -12.1], [3, 11, 38], [3.6, 11, 37.8], [-30, 8, 25.8], [36.6, 8, 31.6], [36.1, 8, 31.7], [-40.2, 14, -30.4], [-39.6, 14, -30.2], [-18.6, 0, 13], [-18, 0, 13.4], [-17.8, 0, 12.8], [2, 3.02, -17.4], [2.6, 3.02, -17.9]]) taube(x, y, z);
    for (const z of [-19.6, -23, -26.4]) mark(-35.4, z, -30.4, z + 0.14, 0xf0ece0, 14); winkel(-37, -36.2, () => 14, 1, 0, 1.7, 0xfff0c0); winkel(-39.4, -36.2, () => 14, 1, 0, 1.7, 0xfff0c0); for (const [x, z] of [[-40.6, -22], [-34, -28.6]]) glow(x, 16.4, z, 0xffd0a0, 6, 10); glow(-32, 16.6, -21, 0x8ab0ff, 7, 11);
  }
  { // Reklame hoch oben an den Nachbarhäusern
    const hoch = (x, y, z, yaw, w, h, c, L) => box(x, y, z, yaw, w, h, c, L, { t: 0.2, power: 0.5 });
    hoch(-44.86, 9.4, -3, 90, 8, 2.2, NE.cyan, ['ZAHNARZT 24 H', 'AUTSCH']); hoch(-44.86, 8.6, 12.6, 90, 6.4, 1.8, NE.pink, ['TANZSCHULE', 'STOLPERSTEP']); hoch(-24, 13, -38.86, 0, 9, 2.2, NE.gelb, ['VERSICHERUNG', 'GEGEN MONTAGE']); hoch(-8, 10.4, -38.86, 0, 7, 1.6, NE.gruen, 'SCHLAFLABOR: ZU');
    hoch(26, 8.4, 38.86, 180, 7.6, 1.8, NE.cyan, ['UMZÜGE', 'MIT FASSUNG']); hoch(36, 7.8, 38.86, 180, 8, 1.8, NE.pink, ['MATRATZEN', 'LIEGT DIR WAS DRAN?']); hoch(-14, 12.8, 38.86, 180, 9, 1.6, NE.gelb, 'WECKER-REPARATUR'); hoch(44.9, 5, -30, -90, 6, 1.4, NE.gelb, 'KAFFEE BIS 3:59');
  }

  /* ================================================================ Hotel Gähn (Südwest) */
  const mint = { mat: 'plain', col: 0x6fb09c, cell: 1.6 }; // Erdgeschoss mint, darüber Pfirsich
  shell(-45, 25, -24.6, 39, 0, 4.4, { skip: 'sw', n: [[-45, -40, 0, 3.4], [-40, -31.6, 1, 3.4], [-31.6, -24.6, 0, 3.4]], e: [[30, 33.4, 0, 3.4]] }, mint);
  upper(-45, 25, -24.6, 39, 4.4, 8, P.peach, [-36.9, 31.2, -34.1, 36]);
  for (const q of [[[11, 0], [13.5, 0.6], [13.5, 0]], [[13.5, 0], [13.5, 0.6], [15.5, 1.6], [15.5, 0]], [[15.5, 0], [15.5, 1.6], [18, 3.4], [18, 0]]]) X('x', -45, -40, q, gelb); // Schanze: Körper müssen konvex sein
  {
    neon('HOTEL GÄHN', -32.3, 8.9, 25.3, 1.55, [NE.gelb, NE.warm], { face: 'n', light: 1.2 }); for (const x of [-39, -34.6, -30, -25.6]) B(x - 0.06, 8, 25.36, x + 0.06, 10.6, 25.48, deco(P.dark, { cell: 9 })); B(-39.6, 8.7, 25.38, -25, 8.8, 25.46, deco(P.dark, { cell: 9 }));
    box(-29.8, 3.4, 24.9, 180, 3.8, 0.7, NE.gelb, 'EINTRITT NUR MÜDE'); note(-41.7, 3.35, 24.94, 180, 3, 0.7, 'ZIMMER FREI AB GLEICH', 0xffe27a); note(-24.56, 1.2, 26.35, 90, 1.5, 1.5, ['PAGE GESUCHT.', 'ALLERGIE GEGEN', 'KOFFER OK.'], 0xf3ead2); sims('x', 25, 0.4, -40, -31.6, 1, 0x8a5436); for (const x of [-40, -32.5]) B(x, 1, 25.42, x + 0.9, 3.4, 25.5, { mat: 'ribs', col: 0xb03f5a, foot: 'wood', cell: 3 }); mini('cyl', [-35.8, 3.36, 25.46], [0.07, 8.4, 0.07], P.gold, 2.4, 0, 0, Math.PI / 2);
    // Lobby
    const holz = { mat: 'wood', col: 0x8a5436, foot: 'wood', cell: 1.6 }, stoff = { mat: 'plain', col: 0x3f7f86, foot: 'wood', cell: 1.6 };
    B(-43.6, 0, 33.2, -38.8, 1.1, 34, holz); B(-43.8, 1.1, 33.05, -38.6, 1.18, 34.1, deco(P.gold, { cell: 3 })); B(-44.6, 1.2, 38.5, -38.4, 3.6, 38.96, { mat: 'wood', col: 0x6a3f2a, foot: 'wood', cell: 3 }); for (let i = 0; i < 18; i++) mini('box', [-44 + (i % 9) * 0.65, 1.7 + Math.floor(i / 9) * 0.9, 38.44], [0.12, 0.3, 0.05], P.gold, i % 5 ? 2 : 5);
    box(-41.5, 3.62, 38.9, 180, 4.2, 0.6, NE.gelb, 'REZEPTION SCHLÄFT', { t: 0.1 }); note(-41.2, 0.25, 33.18, 180, 3.4, 0.6, 'BITTE LEISE KLINGELN. SEHR LEISE.', 0xf3ead2);
    for (const [x, z, w, d] of [[-44.4, 29, 1.1, 2.6]]) { B(x - w / 2, 0, z - d / 2, x + w / 2, 0.46, z + d / 2, stoff); for (const [i, c] of [0xffb52e, 0xf4efe2, 0xe8408a].entries()) mini('box', w > d ? [x - 1.2 + i * 1.1, 0.62, z + 0.2] : [x - 0.2, 0.62, z - 0.9 + i * 0.8], [0.5, 0.34, 0.24], c, 1.8, (w > d ? 0 : 1.57) + (i - 1) * 0.3, -0.5); }
    // Riesenbett: Weckdienst mit Durchschlag
    B(-37, 0, 32.7, -34, 0.34, 37, { ...holz, decor: true }); B(-36.9, 0.34, 32.8, -34.1, 0.62, 36.6, deco(0x5a8fd0, { mat: 'quilt', cell: 1.4 })); fang(B(-36.98, 0, 32.72, -34.02, 0.6, 36.98, { foot: 'wood' })); B(-37.1, 0, 37, -33.9, 1.9, 37.25, holz); for (const x of [-36.2, -34.8]) R(x, 0.62, 36.2, 1.1, 0.22, 0.7, 4, deco(0xf4f1ea, { cell: 9 }));
    box(-35.5, 2.5, 38.9, 180, 3.8, 1.3, NE.pink, ['WECKDIENST.', 'BITTE HINLEGEN.'], { t: 0.1 }); hull([[-24.99, 35.6], [-24.99, 38.98], [-28.37, 38.98]].flatMap(([x, z]) => [[x, 0, z], [x, 3.3, z]]), { mat: 'wood', col: 0x7a4a30, foot: 'wood', cell: 1.6 }); note(-26.71, 1.5, 37.26, -135, 1.6, 1.4, ['FRÜHSTÜCK', 'BIS 4 UHR.', 'ALSO JETZT.'], 0xffe27a);
    for (const [x, z, c] of [[-41, 30.5, 0xffd2a0], [-35.5, 28.4, 0xffd2a0], [-29.5, 32, 0xffbfa0]]) { lampion(x, 3.6, z, 0.44, 0xffb84a); mini('box', [x, 4, z], [0.04, 0.8, 0.04], 0x15131f, 1); glow(x, 2.6, z, c, 6, 10); } glow(-35.5, 6.4, 33.4, 0xff8fb0, 4, 7);
    // Dach: Schäfchenzählen
    for (const [i, [x, z, deg]] of [[-40.6, 36.6, 90], [-36.6, 37.4, 90], [-32.5, 37.2, 95], [-29, 35, 130], [-27.4, 31.4, 170]].entries()) {
      const p = thing(x, 8, z, deg), W2 = (L, o) => hull(L.map(([u, h, v]) => p.pt(u, h, v)), o); W2([-1, 1].flatMap((q) => [[q * 0.42, 0.42, -0.8], [q * 0.42, 0.42, 0.8], [q * 0.62, 0.8, -0.92], [q * 0.62, 0.8, 0.92], [q * 0.45, 1.22, -0.72], [q * 0.45, 1.22, 0.72]]), { mat: 'paint', col: 0xf6f0e2, foot: 'sand', cell: 1.4 });
      W2([-1, 1].flatMap((q) => [[q * 0.24, 0.72, -1.3], [q * 0.2, 0.7, -0.9], [q * 0.22, 1.2, -1.2], [q * 0.26, 1.3, -0.8]]), deco(0x2c2636, { cell: 9 })); for (const q of [-1, 1]) { p(q * 0.34, 1.02, -0.94, 0.3, 0.1, 0.16, deco(0x2c2636, { cell: 9 })); for (const v of [-0.55, 0.55]) p(q * 0.3, 0, v, 0.14, 0.44, 0.14, deco(0x2c2636, { cell: 9 })); const e = p.pt(q * 0.12, 1.06, -1.28); mini('ico', e, [0.1, 0.05, 0.06], 0xffffff, 3, deg * Math.PI / 180); }
      for (const e of [90, -90]) { const [a, b, c] = p.pt(e > 0 ? 0.6 : -0.6, 0.82, 0.1); schrift(String(i + 1), a, b, c, deg + e, 0.6, 0.6, 0xd23b34, 1.6); }
    }
    R(-26.4, 8, 27.8, 2.6, 1.3, 3, 0, { mat: 'quilt', col: 0xff9a3c, foot: 'wood', cell: 1.4 }); note(-38.4, 8.7, 38.94, 180, 4.6, 1, ['SCHÄFCHENZÄHLEN:', 'EINS, ZWEI, DREI, ZZZ'], 0xffe27a); for (const x of [-38.4]) glow(x, 10, 36, 0xffc890, 6, 12); glow(-29, 10.5, 33, 0xffc890, 6, 12);
  }
  // Gasse zwischen Hotel und Südhaus
  for (const z of [27.4, 31.8, 36.8]) { tube(-24.6, 0.6, z - 0.07, -24.53, 7.7, z + 0.07, MOVE.shaft, 'e', 0.9); tube(-21.07, 0.6, z - 0.07, -21, 10.7, z + 0.07, MOVE.shaft, 'w', 0.9); }
  box(-22.8, 1.6, 38.93, 180, 3, 1.3, NE.gruen, ['SACKGASSE?', 'SPRUNGGASSE!'], { t: 0.1 }); tonne(-21.63, 35.4, -90, 0x8a5a9a);

  /* ================================================================ Nachtmarkt auf dem Westplatz */
  {
    stand(-36.6, -13.4, 90, 'DAMPF & KNÖDEL', 0xb03f3c, NE.gelb, W.knoedel); stand(-36.6, -6.7, 90, 'ALLES AM SPIESS', 0x2f7f6a, NE.rot, W.spiess, 0xff8a5a); stand(-36.6, 0, 90, 'SOCKEN: 3 PAAR, 2 GLEICH', 0x46508c, NE.pink, W.socken, 0xff7ab0);
    stand(-25.6, -13.4, -90, 'EIS (KALT)', 0x2f8a90, NE.cyan, W.eis, 0x7ae0ff); stand(-25.6, 0.4, -90, 'LOSE: JEDES 2. AUCH NIX', 0x7a4796, NE.gelb, W.lose);
    stand(-34.4, 21.2, 0, 'OBST, NACHTREIF', 0x3f8a62, NE.gruen, W.obst, 0xb8ff8a);
    // Riesen-Dampfkorb: Sprungplatte aufs U-Bahn-Dach
    for (const [y, r] of [[0, 1.75], [0.46, 1.7]]) O(-30.8, y, -6.4, r, r, 0.46, 14, deco(0xd0a060, { mat: 'wood', cell: 1.6 })); fang(O(-30.8, 0, -6.4, 1.73, 1.68, 0.905, 14, { foot: 'wood' })); O(-30.8, 0.92, -6.4, 1.5, 1.5, 0.03, 14, { decor: true, thin: true, mat: 'neon', col: 0xffd9a0, cell: 2 }).power = 0.8; for (let i = 0; i < 14; i++) mini('box', [-30.8 + Math.cos(i / 14 * 6.283) * 1.72, 0.46, -6.4 + Math.sin(i / 14 * 6.283) * 1.72], [0.1, 0.9, 0.05], 0x8a5a2c, 1.6, -i / 14 * 6.283 + 1.571);
    dampf(-30.8, 1.2, -6.4, 4, 5, 0.9); note(-30.8, 0.14, -4.6, 0, 1.6, 0.66, ['VORSICHT, HEISS.', 'UND SCHNELL.'], 0xffe27a);
    for (const [x, z, deg] of [[-31.2, -12.6, 0], [-30.6, 0.6, 20], [-31.6, 5.6, -15]]) { const p = thing(x, 0, z, deg); p(0, 0.7, 0, 2.3, 0.09, 0.95, { mat: 'wood', col: 0xc4663c, foot: 'wood', cell: 2 }); for (const u of [-0.8, 0.8]) p(u, 0, 0, 0.08, 0.7, 0.6, deco(P.dark, { cell: 9 })); for (const v of [-0.85, 0.85]) p(0, 0.38, v, 2.2, 0.07, 0.3, deco(0xc4663c, { mat: 'wood', cell: 9 })); for (const u of [-0.6, 0.3]) { mini('cyl', p.pt(u, 0.88, 0.1), [0.3, 0.16, 0.3], 0xf4efe2, 2); mini('ico', p.pt(u, 0.98, 0.1), [0.26, 0.08, 0.26], 0xffb84a, 3); } }
    // Tore, Masten, Lampionketten, Riesenlampion als Hakenpunkt
    const tor = (x0, x1, z, t, col) => { for (const x of [x0, x1]) B(x - 0.2, 0, z - 0.2, x + 0.2, 6.6, z + 0.2, { mat: 'plain', col: 0xc23a3a, foot: 'wood', cell: 3 }); B(x0 - 0.9, 6.3, z - 0.24, x1 + 0.9, 6.7, z + 0.24, { mat: 'plain', col: 0xc23a3a, foot: 'wood', cell: 3 }); box((x0 + x1) / 2, 5.0, z, 180, x1 - x0 - 0.6, 1.2, col, t, { both: true, t: 0.24 }); for (const x of [x0 - 0.6, x1 + 0.6]) { lampion(x, 6.2, z, 0.4, 0xff5a2a); } };
    tor(-28.79, -21.6, -16.4, ['NACHTMARKT', 'OFFEN, BIS EINER WEINT'], NE.rot);
    for (const [z, h] of [[-15.4, 6.4], [-4, 6.4], [6.4, 6.4]]) B(-39.3, 0, z - 0.09, -39.1, h, z + 0.09, { mat: 'plain', col: P.dark, foot: 'metal', cell: 9 });
    lampions([-21, 7.7, -11.4], [-39.2, 6.3, -15.4], 1.1, 9, { light: 3 }); lampions([-21, 7.7, -3.4], [-39.2, 6.3, -4], 1.2, 10, { light: 3 }); lampions([-21, 7.7, 4.6], [-39.2, 6.3, 6.4], 1.1, 10, { light: 3 }); lampions([-29.2, 13.6, -17.2], [-21, 7.8, 8.6], 2.2, 12); rope([-29.2, 13.8, -17.2], [-24.8, 8.3, 25.2], 0.8, 8);
    fass(-27.5, 1.6, [[8.5, 0.62, 0.62], [8.95, 1.04, 1.04], [9.8, 1.04, 1.04]], 10, { mat: 'neon', col: 0xff5a26, cell: 9 }); mini('cyl', [-27.5, 9.8, 1.6], [2.24, 0.16, 2.24], P.black, 1.6); mini('cyl', [-27.5, 8.46, 1.6], [1.3, 0.18, 1.3], P.black, 1.6); hakenring(-27.5, 9.2, 1.6, 1.25); mini('box', [-27.5, 10.35, 1.6], [0.06, 0.9, 0.06], P.black, 1);
    for (const [x, z, a, b, c] of [[-33.4, -9.8, 1.5, 1, 0x5a1c22], [-28.6, -3.2, 1.2, 1.7, 0x5a3418], [-32.6, 9.6, 1.8, 1.1, 0x1c2a5a], [-24.4, 13.6, 1.6, 1.2, 0x34206a]]) puddle(x, z, a, b, c);
    // Litfaßsäule
    O(-38.7, 0, 21.4, 0.95, 0.95, 2.9, 12, { mat: 'plain', col: 0xe6d9bd, cell: 1.6 }); O(-38.7, 2.9, 21.4, 1.15, 0.3, 0.6, 12, deco(0x3f8a62)); note(-38.7, 0.9, 20.42, 180, 1.1, 1.5, ['HEUTE:', 'NICHTS.', 'EINTRITT 5 €'], 0xff9ac0); note(-37.72, 0.9, 21.4, 90, 1.1, 1.4, ['BAND SUCHT', 'PUBLIKUM'], 0x9ad8ff);
  }
  pad(-30.8, 0.96, -6.4, 9.4, [-18.6, 8, -7.4], 1.1);

  /* ================================================================ Feinschliff: Rückseiten, Gassen, Dächer */
  { // Hintergasse im Norden unter der Ausfahrt
    graffiti('WER SCHLÄFT, VERLIERT', -19.6, 2.5, -33.42, 180, 8.8, 1.5, 0xff5ac0); graffiti('MIAU', -5.4, 2.6, -33.42, 180, 4.6, 1.8, 0x39d5ff); tube(-24.6, 4.3, -33.47, -0.4, 4.4, -33.41, NE.pink, 'n', 0.9); box(-12.3, 3.35, -33.5, 180, 3.6, 0.62, NE.cyan, 'HINTERAUSGANG. PSST.', { t: 0.12 });
    rolltor(-24.4, 0, -38.99, 0, 4.2, 2.8, 0x8a6fc0); box(-24.4, 3.05, -38.9, 0, 4.4, 0.7, NE.gelb, 'GARAGE: BAND PROBT. SORRY.', { t: 0.12 }); tuer(-19.4, 0, -38.99, 0, 0x3f8a62); rolltor(-15.4, 0, -38.99, 0, 3.4, 2.7, 0x3f8f97);
    { const p = thing(-7, 0, -38.99, 0); face(p, 0.6, 0.7, 0.04, 4.2, 1.9, 0xffd9a0, 0.9); box(-7, 2.9, -38.9, 0, 6, 0.8, 0xffb52e, 'BÄCKEREI: AB 4 UHR DUFT', { t: 0.14 }); for (let i = 0; i < 9; i++) mini('ico', p.pt(-1.1 + (i % 5) * 0.8, i < 5 ? 1.0 : 1.75, 0.12), [0.5, 0.26, 0.2], [0xc8843a, 0xe0a850][i % 2], 2.2); tuer(-10.2, 0, -38.99, 0, 0xb0502a); }
    kiste(-21.6, 0, -34.03, 1.1, 8); siesta(-21.6, 1.1, -34.03, 1.5, 0x5a5470); tonne(-16.9, -38.36, 0, 0x7a4796); kiste(-2.6, 0, -34.01, 1.2, 0, 0xc98a52); for (const [x, z] of [[-18, -34], [-17.6, -34.4], [-3.8, -38.4], [-3.3, -38]]) mini('ico', [x, 0.24, z], [0.62, 0.52, 0.6], 0x2a2440, 1.8, x);
    for (const [x, z, c] of [[-22, -36.4, 0xff70b8], [-6, -37, 0xffb070], [1.6, -36, 0x70d0ff], [-14.5, -36.4, 0xc090ff]]) glow(x, 3, z, c, 8, 12); for (const [x, z, c] of [[-24, 1.2, 0x5a1040], [-9, 1.4, 0x4a3010]]) puddle(x, -36.6, z, 0.9, c); lampions([-28.4, 5.9, -38.7], [3.6, 5.3, -33.9], 0.9, 15, { r: 0.26, light: 5 });
  }
  pointed(hull([[1.4, -38.98], [3.99, -38.98], [3.99, -36.4]].flatMap(([x, z]) => [[x, 0, z], [x, 3.2, z]]), RUN), Math.SQRT1_2, Math.SQRT1_2, true); // Nordgasse: Leuchttafel über Eck, hier geht es um die Kurve
  { // Gasse zwischen Parkhaus und Spielhalle
    for (const z of [-32, -28.2]) { tube(-29, 0.6, z - 0.07, -28.93, 13.2, z + 0.07, MOVE.shaft, 'e', 0.9); tube(-25.07, 0.6, z - 0.07, -25, 7.4, z + 0.07, MOVE.shaft, 'w', 0.9); } hoch(-28.98, 1.3, -30.1, 90); hoch(-25.02, 1.3, -31, -90);
    graffiti('TREPPEN SIND FÜR TAGSÜBER', -28.98, 5.6, -30.2, 90, 5.6, 0.9, 0xffd23e); graffiti('ZZZ', -25.02, 2.6, -24.6, -90, 3, 1.6, 0x7dffb0); for (const [z, c] of [[-31, MOVE.shaft], [-24.6, 0xffb070], [-19.6, 0xff8ac0]]) glow(-27, 3.2, z, c, 7, 11); puddle(-27.2, -26, 0.9, 1.4, 0x103a5a); mini('cyl', [-27, 0.03, -22.4], [1, 0.03, 1], 0x3a3f5a, 1.6); dampf(-27, 0.2, -22.4, 3, 3, 0.6); kiste(-28.3, 0, -20.2, 1, 6, 0xc98a52);
  }
  { // Gasse am Hotel, Gassen am Bahnhof und am Katzenhaus
    hoch(-24.58, 1.2, 28.3, 90); hoch(-21.02, 1.2, 34.6, -90); graffiti('AUGEN ZU UND HOCH', -21.02, 5.4, 32, -90, 9, 1.2, 0xffd23e); waesche([-24.5, 7, 35], [-21.1, 7.6, 35.4], 4); for (const [z, c] of [[28.6, 0xffb070], [35.6, MOVE.shaft]]) glow(-22.8, 3, z, c, 6, 10);
    hoch(0.02, 1.2, -29.6, 90); hoch(3.98, 1.2, -24, -90); hoch(30.58, 1.2, -24.6, -90); hoch(27.02, 1.2, -25, 90); graffiti('GUTEN MORGEN? NIEMALS.', 30.58, 3.4, -29.4, -90, 6.6, 1, 0xffa03a); hoch(-8.02, 1.2, -9.4, -90); hoch(-11.78, 1.2, 1, 90, 0.62); hoch(-33.02, 1.2, -29.5, 90, 0.8);
    for (const [x, z, c] of [[2, -26, 0x70e0ff], [2, -33, 0xff9ac0], [28.8, -25, MOVE.shaft], [28.8, -34, 0xffb070], [-9.9, 5, 0xffa070], [-9.9, -10, 0x70e0ff]]) glow(x, 3, z, c, 6, 10); tonne(28, -38.36, 0, 0x5a6fc0); puddle(28.8, -27.4, 0.9, 1.5, 0x103a5a); puddle(-9.7, 6.6, 0.9, 1.1, 0x5a1c22);
  }
  { // Große Wände: Katzenhaus Nord, Muckibude Süd und Ost, Rand Süd und Ost
    box(-5, 3.5, -13.07, 180, 4.4, 0.95, NE.rot, 'CHEF SITZT AUF DEM DACH', { t: 0.12, fill: 0.6 }); box(5.1, 1.0, -13.07, 180, 4.4, 2.2, 0xffb84a, ['SUPPE', 'SUPPE MIT NUDEL', 'NUDEL OHNE SUPPE'], { t: 0.12, fill: 0.66 }); for (const x of [-2.7, 2.3]) { lampion(x, 3.9, -13.7, 0.36, 0xff6a3a); mini('box', [x, 4.0, -13.35], [0.06, 0.06, 0.7], P.black, 1); glow(x, 3, -14.4, 0xff9a60, 7, 11); }
    graffiti('BEINTAG IST MORGEN', 33.3, 2.5, 32.02, 0, 6.8, 1.3, 0xffd23e); graffiti('UFF', 24.9, 2.4, 32.02, 0, 2.2, 1.2, 0xff7ab0); { const p = thing(37, 0, 28.4, 90); for (const [u, h, w, hh, c] of [[0, 2.2, 4.2, 0.26, 0xf4efe2], [-1.7, 1.5, 0.42, 1.66, 0xff5a5a], [1.7, 1.5, 0.42, 1.66, 0xff5a5a], [-2.2, 1.8, 0.34, 1.06, 0xffb52e], [2.2, 1.8, 0.34, 1.06, 0xffb52e]]) face(p, u, h, 0.03 + (hh > 1 ? 0.016 : 0), w, hh, c, 0, { mat: 'paint' }); } graffiti('STARK. ODER MÜDE.', 37.02, 1.0, 28.4, 90, 4.8, 0.7, 0xf4efe2); graffiti('HANTEL WEG? HANTEL WEG.', 23.58, 2.8, 28.6, -90, 6, 0.9, 0xff5a7a);
    rolltor(21.6, 0, 38.99, 180, 4, 2.8, 0xb0506a); box(21.6, 3.0, 38.9, 180, 4.6, 0.7, NE.gruen, 'SCHNARCHSCHULE: ZU LAUT', { t: 0.12 }); tuer(25.4, 0, 38.99, 180, 0x3a6fc0); tuer(42.6, 0, 38.99, 180, 0xc0503a); box(44.9, 1.3, 35.4, -90, 5.4, 1.4, NE.cyan, ['HIER KÖNNTE IHRE', 'WERBUNG SCHLAFEN'], { t: 0.14 }); box(44.9, 1.5, 11.6, -90, 3.4, 1.1, NE.gelb, ['BUS KOMMT.', 'IRGENDWANN.'], { t: 0.14 });
    // Fotokasten und Kleidercontainer am Gleisende
    B(16.4, 0, 37.4, 18.4, 2.2, 38.98, { mat: 'plain', col: 0xe8408a, foot: 'metal', cell: 2 }); box(17.4, 1.62, 37.34, 180, 1.9, 0.5, 0xfff0d0, '4 X MÜDE GUCKEN', { t: 0.08 }); { const p = thing(17.4, 0, 37.4, 180); face(p, -0.45, 0.1, 0.02, 0.9, 1.45, 0x3a2a6a, 0, { mat: 'stripes' }); for (let i = 0; i < 4; i++) face(p, 0.6, 0.3 + i * 0.32, 0.02, 0.36, 0.28, [0xffd9a0, 0x9adfff, 0xffb0d0, 0xc8ffb0][i], 0.2); } zettel(12.52, 0.4, 37.6, 90, 1.7, 1.3, ['ALTKLEIDER.', 'BITTE VORHER', 'AUSZIEHEN.'], 0xffe27a); glow(16, 3, 35.6, 0xffb0d0, 7, 11); glow(23.6, 3, 37, 0xa0ffc0, 5, 9); glow(41.6, 3, 37, 0xffb070, 6, 10);
    // Straße unter der Bahn: Laternen, Bodenschrift
    laterne(20.7, -9.6, 1, 0, 0xffc890); laterne(20.7, 10.4, 1, 0, 0xffb0d0); laterne(10.4, 16.6, -1, 0, 0xffc890); for (const [x, y, z, c] of [[22, 3, 0, 0xc0a0ff], [22, 3, -14, 0xffb070], [22, 3, 16, 0x90d0ff], [10.4, 3, 1, 0xffa080], [22, 3, 24, 0xffc080], [40, 3, 4, 0xffb070], [40, 3, -17, 0x90d0ff], [38, 3, 33, 0xff90c0]]) glow(x, y, z, c, 7, 12);
    boden('LANGSAM? NÖ.', 41, 0, 2.6, 180, 6, 1.5, 0xe8e2f4); boden('TAXI', 40.4, 0, -6.4, 0, 3, 1.3, 0xffd23e); boden('RENN', 22.1, 0, 21, 0, 3.2, 1.5, 0xe8e2f4); boden('BUS', -5.4, 0, -18.4, 90, 2.4, 1.2, 0xe8e2f4); boden('HÜPF', 15.6, 0, -19.6, -90, 4, 1.5, 0xe8e2f4); boden('MARKT', -23.2, 0.02, 13, 90, 5.4, 1.3, 0xffd9a0); boden('LANDEZONE', -33.6, 0.02, 13.6, 90, 5, 0.9, 0xd8b8ff); for (let i = 0; i < 20; i++) { const a = i / 20 * 6.2832; mini('box', [-34.4 + Math.cos(a) * 3.4, 0.05, 13.6 + Math.sin(a) * 3.4], [0.7, 0.012, 0.18], 0xd8b8ff, 1.7, -a + 1.571); }
    for (const [x, z, a, b] of [[-38.6, 11.6, -0.8, -0.6], [-40.4, 10.2, -0.8, -0.6]]) winkel(x, z, () => 0.02, a, b, 1.2, 0xffc52e);
  }
  { // Dächer: große Schrift, Ausstiege, Schlote, Oberlichter
    boden('H', 37.4, 14, -28.8, 0, 3, 2.6, 0xffd23e, 2.2); for (let i = 0; i < 16; i++) { const a = i / 16 * 6.2832; mini('box', [37.4 + Math.cos(a) * 2.4, 14.03, -28.8 + Math.sin(a) * 2.4], [0.8, 0.012, 0.2], 0xffd23e, 2.2, -a + 1.571); } boden('WIE HÜPF', 37.4, 14, -25.4, 0, 4, 0.8, 0xffd23e, 2);
    boden('WACH?', 13.4, 11, -34.6, -90, 6, 1.7, 0x9adfff, 1.7); boden('SPRING', 21.4, 11, -26, -90, 1, 0.9, 0xffd23e); for (const x of [18.4, 19.8]) winkel(x, -26, () => 11, 1, 0, 1.1, 0xffc52e);
    boden('UFF', 29.4, 8, 27.6, 0, 5, 2.2, 0xc8ffb0, 1.6); boden('ZZZ', -14.8, 8, -0.2, 90, 5, 2, 0x9ab8ff, 1.6); boden('PSCHT', -31.6, 8, 30.6, 0, 5.6, 1.7, 0xffe0c0, 1.5); boden('GAME OVER? NÖ', -17.4, 8, -26.6, 0, 7.4, 1.1, 0xff9ad8, 1.8);
    for (const [x, z, a] of [[-3.4, 7.4, 0.5], [-4.6, -7.4, -0.4], [4.2, -8.4, 0.9], [4.6, 7.6, 0.2]]) for (const [u, v, r] of [[0, 0, 0.62], [-0.52, -0.62, 0.3], [-0.18, -0.86, 0.3], [0.2, -0.86, 0.3], [0.54, -0.6, 0.3]]) mini('cyl', [x + Math.cos(a) * u + Math.sin(a) * v, 11.02, z - Math.sin(a) * u + Math.cos(a) * v], [r * 1.6, 0.02, r * 1.5], 0xffb84a, 1.6, a); // Katzenpfoten
    ausstieg(-22.4, 8, -26.6, 90, 0x5a3b86, 'NUR 1 SPIEL'); ausstieg(24.4 + 0.9, 11, -36.6, -90, 0x3f63a4, 'ZU DEN ZÜGEN'); ausstieg(35.6, 8, 7.6, 180, 0x7a2c44, 'NOTAUSGANG', NE.gruen); ausstieg(-44.04, 8, 32.4, 90, 0xb06a48, 'BETTRUHE');
    for (const [x, y, z, h] of [[-19.8, 8, 7.4, 1.4], [-19.2, 8, 7.9, 1], [-13, 8, -11.8, 1.3], [-24, 8, -33, 1.2], [26.2, 11, -23, 1.3], [24.6, 8, 30.8, 1.2], [25.4, 8, 31.2, 0.9], [-19.8, 11, 37.4, 1.4], [-19, 11, 38, 1], [36.2, 8, -12.2, 1.2], [-6.9, 11, -7.4, 1.1], [-25.4, 8, 38, 1.2], [44.2, 14, -38, 1.4]]) schlot(x, y, z, h);
    for (const [x, y, z] of [[-19.5, 9.8, 7.6], [-19.5, 12.8, 37.6]]) dampf(x, y, z, 3, 3, 0.55); for (const [x0, z0, x1, z1, y] of [[27.2, -1.4, 30.4, 1.2, 8], [-19, -31.6, -15.6, -29.4, 8], [-12.4, 34, -11.4, 38, 11]]) { B(x0, y, z0, x1, y + 0.34, z1, deco(P.dark, { cell: 9 })); mark(x0 + 0.12, z0 + 0.12, x1 - 0.12, z1 - 0.12, 0xffd9a0, y + 0.34, { mat: 'neon' }).power = 0.7; for (let i = 1; i < 3; i++) mini('box', [x0 + (x1 - x0) * i / 3, y + 0.39, (z0 + z1) / 2], [0.08, 0.05, z1 - z0], P.dark, 1); } // Oberlichter
  }
  { // Hotelhalle und Wartesaal
    B(-45, 0, 38.96, -24.9, 4.4, 39, deco(0x6fb09c, { mat: 'stripes', cell: 2 })); B(-45, 0, 25.4, -44.96, 4.4, 38.96, deco(0x6fb09c, { mat: 'stripes', cell: 2 })); for (const z of [31, 35.6]) { const p = thing(-44.96, 0, z, 90); face(p, 0, 1.5, 0.05, 2.2, 1.5, P.gold, 0, { mat: 'paint' }); face(p, 0, 1.62, 0.07, 1.96, 1.26, z > 33 ? 0x3f6fa0 : 0x7a4796, 0, { mat: 'paint' }); const [a, b, c] = p.pt(0, 2.25, 0.08); schrift(z > 33 ? 'MEER, NACHTS' : 'SCHAF NR. 6', a, b, c, 90, 1.7, 0.34, 0xffe9b8, 1.8); }
    B(-31.6, 0, 25.5, -28, 0.036, 38.4, { decor: true, thin: true, mat: 'carpet', col: 0x9a2f4a, cell: 2 }); { const p = thing(-28.4, 0, 38.9, 180); face(p, 0, 0, 0.07, 2.2, 2.7, P.dark, 0, { mat: 'paint' }); for (const u of [-0.5, 0.5]) face(p, u, 0, 0.09, 0.94, 2.5, 0xc8a050, 0, { mat: 'steel' }); box(-28.4, 2.85, 38.84, 180, 2.6, 0.56, NE.rot, 'LIFT SCHLÄFT AUCH', { t: 0.1 }); }
    for (const [x, z, w, h, c] of [[-38, 26.2, 0.9, 0.6, 0x8a4a2c], [-37.2, 26.3, 0.6, 0.9, 0x3f6fa0], [-38.1, 26.2, 0.7, 0.4, 0xc23a5a]]) mini('box', [x, (c === 0xc23a5a ? 0.8 : h / 2), z], [w, h, 0.36], c, 2, w); O(-25.6, 0, 26.6, 0.4, 0.5, 0.6, 8, deco(0xf4efe2, { cell: 9 })); for (let i = 0; i < 8; i++) mini('ico', [-25.6 + Math.cos(i * 2.4) * 0.4, 1 + i * 0.14, 26.6 + Math.sin(i * 2.4) * 0.4], [0.5, 0.34, 0.5], [0x3f9a4e, 0x5fc25a][i % 2], 1.8, i); mini('cyl', [-26.4, 3.55, 25.45], [1.1, 0.1, 1.1], 0xf4efe2, 2.4, 0, Math.PI / 2); mini('box', [-26.4, 3.67, 25.52], [0.07, 0.4, 0.04], P.black, 1); mini('box', [-26.25, 3.55, 25.52], [0.34, 0.07, 0.04], P.black, 1);
    for (const [x, z] of [[9.8, -30], [9.8, -36]]) glow(x, 9.6, z, 0xffd9b0, 6, 11); graffiti('ZUG WEG', 4.42, 8, -26.8, 90, 2.4, 0.8, 0xff7ab0); schrift('NÄCHSTER ZUG: MORGEN', 8.6, 7.7, -38.94, 0, 5, 0.44, 0x2a1a4a);
  }
  { // Netzplan in der U-Bahn-Halle, Schild in der Küche
    const p = thing(-20.6, 0, 0.3, 90); face(p, 0, 0.8, 0.03, 3.1, 2.3, 0xf4efe2, 0, { mat: 'paint' }); const at = (u, h) => p.pt(u, 0.8 + h, 0.05), linie = (L, c) => { for (let i = 0; i + 1 < L.length; i++) { const [a, b] = [L[i], L[i + 1]], q = at((a[0] + b[0]) / 2, (a[1] + b[1]) / 2); mini('box', q, [Math.hypot(b[0] - a[0], b[1] - a[1]) + 0.07, 0.08, 0.03], c, 1.8, Math.PI / 2, 0, Math.atan2(b[1] - a[1], b[0] - a[0])); } };
    linie([[-1.35, 1.75], [-0.5, 1.75], [0.35, 0.95], [1.35, 0.95]], 0xe0483c); linie([[-1.35, 0.55], [-0.4, 0.55], [0.4, 1.35], [1.35, 1.35]], 0x2f6bff); linie([[-0.05, 0.3], [-0.05, 1.75]], 0x2fa85c); linie([[-1.1, 1.2], [1.1, 1.2]], 0xffa51c);
    for (const [u, h] of [[-1.35, 1.75], [-0.5, 1.75], [1.35, 0.95], [-1.35, 0.55], [1.35, 1.35], [-0.05, 0.3], [-0.05, 1.2], [-1.1, 1.2], [1.1, 1.2], [0.72, 0.95]]) mini('ico', at(u, h), [0.05, 0.16, 0.16], 0x14101f, 1); for (const [t, u, h, w] of [['MÜDINGEN', 0.45, 1.86, 0.8], ['BETT SÜD', -0.9, 0.42, 0.7], ['KISSENALLEE', 0.9, 0.78, 0.8], ['GÄHNSTADT', -0.95, 1.92, 0.8], ['WACH (ZU)', 0.85, 1.5, 0.7]]) { const [a, b, c] = at(u, h); schrift(t, a, b, c, 90, w, 0.14, 0x14101f, 1, 1.2); } { const [a, b, c] = at(0, 2.14); schrift('NACHTNETZ, OHNE GEWÄHR', a, b, c, 90, 2.6, 0.2, 0x14101f, 1, 1.2); }
    box(-7.55, 2.5, -0.8, 90, 3.6, 0.9, NE.rot, ['SCHLÜRFEN ERLAUBT.', 'LEISE ESSEN NICHT.'], { t: 0.1, power: 0.5 });
  }
  { // Galerie der Spielhalle, obere Etage im Kino
    pixel(-17.6, 4.9, -33, 0, 0.26, ['...111..', '..11211.', '3311111.', '..1111..', '11111114', '11111144', '.111114.', '..3..3..'], [0, 0xffd23e, 0x14101f, 0xff7a2a, 0xffa51c]); pixel(-12.2, 5.0, -33, 0, 0.26, ['.1.1.1..', '1.1.1...', '22222.3.', '222222.3', '222222.3', '222223..', '.2222...'], [0, 0xffffff, 0x18c4ff, 0x9ae8ff]);
    pixel(-2, 4.9, -33, 0, 0.26, ['.11.11.', '1111111', '1121111', '.11111.', '..111..', '...1...'], [0, 0xff2f86, 0xffffff]); schrift('LEBEN: 1 VON 3', -2, 6.75, -32.97, 0, 2.8, 0.36, 0xffd23e, 5); schrift('ENTE GEGEN ENDGEGNER', -17.6, 7.15, -32.97, 0, 3.4, 0.3, 0xff9ad8, 5); schrift('KAFFEE LÄDT ...', -12.2, 6.98, -32.97, 0, 2.8, 0.32, 0x9ae8ff, 5);
    for (const [x, z, c] of [[-20.4, -31.9, 0xe0443c], [-14.8, -32.3, 0x3f7f9a], [-9.6, -32.2, 0xffb52e], [-1.2, -23.4, 0x7a4796], [-22.6, -23.3, 0x2f8f7a]]) { mini('ico', [x, 4.28, z], [1.15, 0.62, 1.05], c, 1.9, x); mini('ico', [x + 0.1, 4.62, z - 0.16], [0.8, 0.5, 0.6], c, 2.1, x); } // Sitzsäcke
    for (const [z, c, L] of [[3.4, NE.gelb, ['MÜDE 2:', 'NOCH', 'MÜDER']], [6.9, NE.cyan, ['KISSEN.', 'DER', 'FILM.']]]) box(36.56, 4.6, z, -90, 1.7, 2.3, c, L, { t: 0.08, power: 0.5, fill: 0.62 }); box(24.46, 4.7, 3, 90, 2, 2.2, NE.pink, ['HANDY', 'AUS.', 'AUGEN AN.'], { t: 0.08, power: 0.5, fill: 0.62 }); for (const x of [28.4, 30.2, 32]) { mini('cyl', [x, 4.4, 1.9], [0.08, 1, 0.08], P.gold, 2.2); mini('ico', [x, 4.95, 1.9], [0.16, 0.16, 0.16], P.gold, 2.4); } for (const x of [28.4, 30.2]) rope([x, 4.8, 1.9], [x + 1.8, 4.8, 1.9], 0.22, 6, null, 0xd23b4a);
  }
  { // Kino Nordwand: Filmstreifen als Wandbild
    const q = thing(32.7, 4.35, -13, 180); face(q, 0, 0, 0.02, 7.8, 2.8, 0x14101f, 0, { mat: 'paint' }); for (let i = 0; i < 15; i++) for (const h of [0.2, 2.6]) mini('box', q.pt(-3.57 + i * 0.51, h, 0.04), [0.27, 0.2, 0.03], 0xf4efe2, 2.6, Math.PI);
    for (const [u, c] of [[-2.55, 0x18c4ff], [0, NE.pink], [2.55, 0xffb52e]]) face(q, u, 0.44, 0.04, 2.36, 1.92, c, 0.5);
    pixel(35.25, 4.98, -13.03, 180, 0.2, ['.1.....1.', '.11...11.', '.1111111.', '.1221221.', '.1111111.', '.1113111.', '..11111..'], [0, 0xffd23e, 0x14101f, 0xff5a8a], 0.2); pixel(32.7, 5.08, -13.03, 180, 0.2, ['..111...1', '.11111.11', '112111111', '111111111', '.11111.11', '..111...1'], [0, 0x9ae8ff, 0x14101f], 0.2); schrift('ENDE.', 30.15, 6.05, -13.06, 180, 2, 0.7, 0x14101f, 1, 1.3); schrift('(GÄHN)', 30.15, 5.3, -13.06, 180, 1.8, 0.4, 0x14101f, 1, 1.2); glow(32.7, 5.2, -15.6, 0xffb8d8, 7, 11);
  }
  { // Parkhaus: Ebenen-Nummern, Parkbuchten, Pfeile zur nächsten Rampe, Sprüche an der Wand
    for (const [i, y] of [0, 4.7, 9.4].entries()) { schrift(String(i), -31.2, y + 2.3, -27.27, 0, 2, 2.6, P.yellow, 2.2, 1.7); schrift(['HIER WAR MEIN AUTO', 'HIER AUCH NICHT', 'VIELLEICHT GEKLAUT?'][i], -31.2, y + 0.62, -27.27, 0, 3.9, 0.42, 0xf4efe2, 2); for (const z of [-18.6, -22, -25.4]) mark(-34.2, z, -29.5, z + 0.13, 0xf0ece0, y || 0.012); if (i) { winkel(-36.9, -23, () => y, 0, 1, 1.1, 0xfff0c0); if (i < 2) winkel(-38.4, -18.8, () => y, -1, 0, 1.1, 0xfff0c0); } }
    graffiti('PARKEN VERBOTEN? NÖ.', -31.2, 2.1, -31.72, 180, 3.3, 0.66, 0x7dffb0); graffiti('MÜDE SEIT 1987', -31.2, 6.6, -31.72, 180, 3.3, 0.8, 0xff7ab0);
  }
  { // Bahnhofshalle: vergessener Koffer zum Draufhüpfen, Weg zu den Gleisen
    const p = thing(20.4, 0, -30.6, 24); p(0, 0.12, 0, 2.2, 1.05, 0.95, { mat: 'plain', col: 0xe8408a, foot: 'wood', cell: 2 }); for (const u of [-0.7, 0.7]) p(u, 0.1, 0, 0.16, 1.09, 0.99, deco(0x5a2f4a, { cell: 9 })); for (const u of [-0.8, 0.8]) for (const v of [-0.3, 0.3]) mini('ico', p.pt(u, 0.07, v), [0.16, 0.16, 0.16], 0x14141c, 1.4); for (const u of [-0.22, 0.22]) mini('box', p.pt(u, 1.24, 0), [0.07, 0.16, 0.1], 0x2a2440, 1.8, deg2(p)); mini('box', p.pt(0, 1.32, 0), [0.52, 0.06, 0.1], 0x2a2440, 1.8, deg2(p));
    for (const [e, v] of [[0, 0.476], [180, -0.476]]) { const [a, b, c] = p.pt(0, 0.86, v), [d, f, g] = p.pt(0, 0.5, v); schrift('VERGESSEN.', a, b, c, 24 + e, 1.16, 0.3, 0xfdf3df, 3); schrift('BRUMMT.', d, f, g, 24 + e, 1.1, 0.34, 0xffd23e, 3.4); }
    boden('NICHT RENNEN.', 13.4, 0.02, -27.6, 0, 5.4, 0.8, 0xffd23e, 1.8); boden('HÜPFEN IST OK.', 13.4, 0.02, -26.3, 0, 5.4, 0.8, 0xffd23e, 1.8);
    boden('ZU DEN GLEISEN', 6.2, 0.02, -23.2, 0, 3.4, 0.5, 0x39d5ff, 2.4); winkel(6.1, -24.9, () => 0.02, 0, -1, 0.7, 0x39d5ff, 0.4);
  }
  { // Muckibude und Waschsalon innen: Matten, Sprüche, Einzelsocke
    for (const [i, c] of [0x39b5ff, 0xffd23e, 0xff7ab0].entries()) mark(24.7 + i * 1.3, 25.9, 25.7 + i * 1.3, 27.9, c, 0.02); graffiti('SITZEN IST AUCH SPORT', 34, 2.5, 18.42, 0, 4.6, 0.8, 0xffd23e); schrift('SCHNELLER ALS DU', 30, 3.05, 25.225, 0, 3.1, 0.46);
    graffiti('WO IST DIE ZWEITE?', 31.02, 2.7, -27, 90, 6.6, 1, 0xffd23e); pixel(31, 1.5, -31.6, 90, 0.24, ['.1111..', '.2222..', '.1111..', '.2222..', '.11111.', '.222222', '..11111'], [0, 0xf4efe2, 0xff5a8a], 0.25);
  }
  { // Letzte kahle Wände
    sims('z', 23.6, 0.4, 18.4, 22, 1, MOVE.hop, 'plain'); zettel(36.57, 1.2, 20.2, -90, 2.3, 1.7, ['VORHER: MÜDE', 'NACHHER:', 'SEHR MÜDE'], 0xffe27a); zettel(-13.5, 1.9, 9.03, 0, 2.3, 1.7, ['UMSTEIGEN IN:', 'BETT, SOFA,', 'BADEWANNE'], 0x9ad8ff); graffiti('HOCH ZUR KATZE', 8.42, 4.0, -3.4, 90, 4.6, 0.72, 0xffd23e); for (const z of [-6.6, -0.2]) hoch(8.42, 3.75, z, 90, 0.36, 1);
    graffiti('GUTEN FLUG', -42.5, 1.9, 18.02, 0, 4.3, 1.1, 0x39d5ff);
    zettel(-21.03, 1.2, -11.5, -90, 1.6, 1.5, ['NICHT', 'EINSCHLAFEN.', 'DANKE.'], 0xffc7d8);
  }
  // Dunkle Ecken aufhellen
  for (const [x, y, z, c, w = 6, r = 9] of [[-2, 6.2, -31, 0xff8ac0, 7], [-2.2, 6.2, -25, 0x8ad0ff, 7], [-7, 6, -31.6, 0xc49aff], [-20, 6, -31.6, 0xff9ad0], [-23.2, 6.2, -25.4, 0x8ad0ff], [34, 6.2, 3, 0xffc080, 8], [27, 6.2, 3.4, 0xffb0a0], [36, 6.2, 7, 0xffc080], [35, 2.8, 5.4, 0xffc890, 7], [-42, 3.2, 37, 0xffd0a0, 8], [-26.8, 3, 36.4, 0xffd0a0, 7], [-33.6, 3.4, 37.6, 0xffc0b0, 7], [-26.6, 2.8, 27, 0xffd0a0], [-6, 3, -9, 0xffb070, 7], [6.4, 3, -11, 0xffc890, 6], [-38.6, 12.4, -34.6, 0xffe0b0, 9, 12], [-42.4, 7.6, -32, 0xb0c8ff, 7], [10, 3.4, 27.4, 0xffa0c0, 7], [41.6, 3, -37, 0x90e0ff, 6], [36.6, 4, -38, 0x90e0ff, 6], [-13, 3, -26, 0xd0a0ff, 6], [17, 9.4, -37, 0xffb0a0, 7, 11], [-16.8, 2.6, -4.4, 0x90c0ff, 6], [26.4, 2.6, -10.6, 0xb0a0ff, 6], [12.6, -2, -4.4, 0xa0d0ff, 6], [-9.9, 2.4, -1.6, 0xffc070, 5], [-21.6, 2.6, -31, 0xc49aff, 6], [-42, 3.2, -35.4, 0xcfe6ff, 7, 10], [6.6, 2.8, -1.4, 0xffb070, 6], [-1.6, 2.8, 27.2, 0xff8ac0, 6], [10.6, 4.4, 4.2, 0xd8e8ff, 5], [17, 8, -30, 0xffb0a0, 6], [-2.4, 2.8, -30.6, 0xa0c0ff, 5], [18.6, 3.6, -33, 0xffdcae, 6, 10], [25, 3.4, -36.6, 0xffdcae, 5], [-22.4, 3, -14.4, 0xffb070, 5], [10.4, 2.6, -8.6, 0x90c0ff, 5], [6, 5.8, -30, 0xffdcae, 5], [-42.5, 4.4, 1, 0xffc070, 6]]) glow(x, y, z, c, w, r);
  // Stützen der LED-Kurven
  for (const [cx, cz, y1, L] of [[8.9, 13.5, 14.6, [[1.68, 5.7], [2.16, 5.7], [2.75, 5.7]]], [36.1, 13.5, 13, [[2.16, 0], [2.75, 0]]]]) for (const [a, y0] of L) { const q = [cx + Math.sin(a) * 9.42, cz - Math.cos(a) * 9.42]; B(q[0] - 0.14, y0, q[1] - 0.14, q[0] + 0.14, y1 + 0.12, q[1] + 0.14, { mat: 'steel', col: 0x8a90a8, foot: 'metal', cell: 3, decor: y0 > 1 }); }

  /* ================================================================ Stege und Platten */
  B(-18.2, 7.7, -22, -16.2, 8, -13, rost); B(29.5, 7.7, 9, 31.5, 8, 18, rost);
  pad(-12, 0.05, -25.6, 9.8, [-12, 8, -29.6], 0.75);
  pad(-9.5, -4.35, -1.6, 16, [-12.9, 8, -1.6], 0.75);
  pad(6.1, 0.9, 4.6, 12.1, [6.1, 11, 1], 0.75);
  pad(40, 0.05, -37.4, 16.2, [40, 14, -33], 0.75);
  pad(35, 0.86, 5.55, 9, [35, 8, 1.8], 0.7);
  pad(34, 0.05, 29.4, 10, [34, 8, 25.2], 0.75);
  pad(1.5, 0.56, 35.5, 12.5, [1.5, 11, 31.2], 0.75);
  pad(-35.5, 0.66, 34.6, 9.6, [-35.5, 8, 30.4], 0.75);

  /* ================================================================ Startpunkte */
  spawn(-37.2, 0.05, -29.4, -36.4, -20); spawn(-32, 4.75, -22, -40, -35); spawn(-20, 0.05, -36.4, 0, -36.4); spawn(-3, 0.05, -28, -12, -24); spawn(24, 0.05, -35, 22, -22); spawn(33.5, 0.05, -37, 33, -24); spawn(42.4, 0.05, -13.8, 30, -15); spawn(42.5, 0.05, 13, 43, 36);
  spawn(41, 0.05, 36, 20, 35.5); spawn(8.4, 0.05, 31.4, 5.5, 37); spawn(-10, 0.05, 23.8, 12, 21.4); spawn(-27, 0.05, 34.2, -40, 29); spawn(-41.2, 0.05, 27.6, -28, 30); spawn(-42.5, 0.05, -9, -30, 0); spawn(-3, -4.35, -3, 8, -4); spawn(9.6, 6.25, -34, 13, -20);

  // Zweites Gleis hinter dem Ostrand: alle paar Sekunden rauscht ein erleuchteter Zug vorbei
  {
    const wg = { box: [] }; for (let i = 0; i < 4; i++) { const z = i * 11.2; wg.box.push({ p: [0, 1.9, z], s: [3, 3.2, 10.8], c: lin(i % 2 ? 0x2f8f9a : 0xe0483c, 2), haze: 0 }, { p: [0, 3.65, z], s: [2.7, 0.35, 10.6], c: lin(0xd8dbe6, 1.6), haze: 0 }, { p: [0, 0.95, z], s: [3.06, 0.2, 10.82], c: lin(0xfff0d0, 2.4), haze: 0 }); for (let j = 0; j < 5; j++) wg.box.push({ p: [0, 2.35, z - 4.2 + j * 2.1], s: [3.08, 1.15, 1.6], c: [6, 4.4, 2.6], haze: 0 }); }
    wg.box.push({ p: [0, 2.4, -5.45], s: [2.4, 1.1, 0.1], c: [0.1, 0.16, 0.4], haze: 0 }, ...[-0.9, 0.9].map((u) => ({ p: [u, 1.1, -5.46], s: [0.5, 0.35, 0.1], c: [14, 13, 10], haze: 0 })));
    movers.push({ parts: wg, path: [[56, 7.4, 190], [56, 7.4, -230]], speed: 34, count: 1, pause: 3.5, sound: 'amb.train' }); movers.push({ parts: wg, path: [[61, 7.4, -230], [61, 7.4, 190]], speed: 30, count: 1, pause: 5, phase: 0.45, sound: 'amb.train' });
    // Luftschiff dreht Runden über der Stadt
    movers.push({ parts: { ico: [{ p: [0, 0, 0], s: [9, 8.4, 26], c: lin(0xff8fc0, 1.7), haze: 0.08 }], box: [{ p: [0, -4.8, -1], s: [2.2, 1.6, 6], c: lin(0x3a3f6a, 1.6), haze: 0 }, { p: [0, -4.7, -1], s: [2.3, 0.6, 4.6], c: [6, 4.4, 2.2], haze: 0 }, { p: [0, 0, 11.6], s: [0.5, 9, 4], c: lin(0x39c5ff, 1.6), haze: 0 }, { p: [0, 0, 11.6], s: [9, 0.5, 4], c: lin(0x39c5ff, 1.6), haze: 0 }, ...[-6, 0, 6].flatMap((z) => [-1, 1].map((q) => ({ p: [q * (z ? 3.9 : 4.4), -0.4, z], s: [0.3, 0.8, 0.8], c: [8, 6, 1.4], haze: 0 })))] }, path: [[95, 44, -30], [20, 48, -105], [-85, 44, -60], [-90, 40, 50], [10, 46, 100], [85, 42, 55]], speed: 5, closed: true, bob: 0.8 });
  }
  // Häuser zwischen Map und Skyline, Trasse des zweiten Gleises
  function stadt(r, c, FAR) {
    const box = []; for (let i = 0; i < 74; i++) { const a = i / 74 * 6.283 + r(-0.03, 0.03), d = r(1) < 0.5 ? r(74, 92) : r(96, 124), w = r(11, 19), x = Math.cos(a) * d * 1.08, z = Math.sin(a) * d, h = r(12, 30) * (d < 94 ? 0.75 : 1.15); if (x > 40 && x < 72) continue; box.push({ p: [x, h / 2 - 1, z], s: [w, h, w * r(0.7, 1.1)], ry: Math.round(r(4)) * 1.571 + r(-0.08, 0.08), c: [[0.13, 0.12, 0.26], [0.18, 0.11, 0.24], [0.10, 0.15, 0.27]][i % 3], haze: 0.06 + (d - 74) * 0.002 }); }
    void FAR; void c; return { box };
  }
  props.box.push({ p: [58.5, 6.9, -20], s: [11, 0.9, 420], ry: 0, rx: 0, rz: 0, c: lin(0x7a7c96, 1.4), haze: 0.05 }); for (let z = -200; z <= 160; z += 20) props.box.push({ p: [58.5, 3, z], s: [2.2, 7.4, 2.2], ry: 0, rx: 0, rz: 0, c: lin(0x5a5f7a, 1.4), haze: 0.05 }); for (const x of [53.2, 63.8]) props.box.push({ p: [x, 7.6, -20], s: [0.2, 0.12, 420], ry: 0, rx: 0, rz: 0, c: lin(NE.cyan, 4), haze: 0 });

  return {
    id: 'nachtschicht', name: 'Nachtschicht', mode: 'ffa', solids: k.solids, decor: k.decor, labels: k.labels, pads: k.pads, boosts: k.boosts, lamps: k.lamps, spawns: k.spawns, rings: ringsAt(k.spawns, [[2, 0, 1], [-41, 14, -35], [40, 0, -34], [41, 0, 34], [-38, 0, 29], [-41, 0, -8], [41, 0, 2], [11, 6.2, -31], [-16, 0, -18], [18, 0, 21], [26, 0, -16], [-26, 0, 9]]),
    life: { birds: { n: 12, size: 0.62, body: 0x8f97bd, wing: 0x6c739b, tip: 0x2d3150, beak: 0xe59a9a } }, // Tauben, die auch nicht schlafen können
    echo: [{ min: [-19.5, -5, -9], max: [16.7, -0.5, 0], t60: 2.2, wet: 0.5 }, { min: [-45, 0, -39], max: [-29, 13.6, -17], t60: 1.9, wet: 0.4 }], // Unterführung, Parkhaus
    sounds: [{ name: 'amb.snore', at: [23.4, 1.2, -39.1] }, { name: 'amb.cat', at: [-5.4, 2.6, -32.8], every: [20, 60] }, { name: 'amb.neon', at: [-13.5, 5.4, -21.8] }, { name: 'amb.neon', at: [-32.3, 9.6, 25.2] }, { name: 'amb.fan', at: [-9.5, -4.2, -1.6] }, { name: 'amb.sizzle', at: [0, 1.5, -3.5] }, { name: 'amb.fridge', at: [23.55, 1.2, -3.6] },
      { name: 'amb.clock', at: [23.5, 8.2, -21.6] }, { name: 'amb.box', at: [-3.4, 1.5, 37.7] }], // Leuchtschriften, Lüfter der Unterführung, Nudelküche, Automaten, Bahnhofsuhr, Karaokebox
    killY: -12, low: -6, min: [-45, -4.4, -39], max: [45, 18, 39], sun: [-0.5, 0.62, 0.6], light: { sun: [0.6, 0.7, 1.05], zenith: [0.17, 0.195, 0.43], horizon: [0.44, 0.28, 0.56] },
    water: null, far: 'none', menu: { at: [0, 10, -1], r: 46, up: 15 }, podium: { yaw: Math.PI, at: [[0, 12.1, 3.9], [-1.45, 11.7, 3.9], [1.45, 11.45, 3.9]], far: 5.6, low: 0.5, look: 1.2 },
    env: { far: ['skyline', stadt], haze: [0.20, 0.12, 0.32], sky: { top: [0.02, 0.03, 0.12], horizon: [0.30, 0.14, 0.42], ground: [0.05, 0.04, 0.10], stars: 1, moon: [1, 0.97, 0.85] }, clouds: { count: 0 }, ground: { y: -0.3, color: [0.05, 0.05, 0.09], hole: [-48, -42, 48, 42] }, exposure: 1.32, bounce: [0.23, 0.22, 0.24], props, movers },
  };
}

export const routes = [
  { name: 'Speed 1: Ausfahrt mit Schanze aufs Bahnhofsdach', skill: 'normal', speed: 13, slide: true, from: [-41, 14, -36], via: [[-30, 12, -36], [-14, 7, -36], [-6, 7.8, -36]], to: [8.5, 11, -36], r: 3, tmax: 6 },
  { name: 'Speed 2: LED-Kurve runter aufs Zugdach', skill: 'normal', speed: 13, from: [5, 11, -36.4], via: [[11, 12, -35], [15, 12, -29]], to: [17, 9.7, -16], r: 2.5, tmax: 6 },
  { name: 'Speed 3: Zugdach, LED-Kurve Süd, Surframpe', skill: 'normal', speed: 13, from: [17, 9.7, -17], via: [[17, 9.7, 0], [17, 10.5, 12], [15, 11.5, 18]], to: [6, 8.5, 22], r: 3, tmax: 7, land: false, dy: 3 },
  { name: 'Speed 4: Surfen auf der Passage, Landung am Markt', skill: 'normal', speed: 13, from: [9, 11, 22], via: [[0, 7.5, 21.6, 4], [-12, 6.8, 21.2, 4], [-20, 6, 21, 4]], to: [-38, 0, 12], r: 4, tmax: 8 },
  { name: 'Speed 5: Auffahrt hoch zum Parkhaus', skill: 'normal', speed: 13, from: [-33, 0, 13], via: [[-42.5, 0.5, 7], [-42.5, 7, -10], [-42.5, 14, -29]], to: [-37, 14, -36], r: 3, tmax: 8 },
  { name: 'Große Runde 1: Bahnhofsdach, Schanze, Waschsalon', skill: 'normal', speed: 13, from: [5, 11, -34.4], via: [[15, 11, -30], [25, 12, -26]], to: [35, 14, -25], r: 3, tmax: 6 },
  { name: 'Große Runde 2: Rutsche und LED-Kurve aufs Muckidach', skill: 'normal', speed: 13, slide: true, from: [36, 14, -26], via: [[43, 14, -21], [43.2, 8, -3], [43, 10, 14], [40, 10.5, 20]], to: [32, 8, 21.5], r: 3, tmax: 9 },
  { name: 'Große Runde 3: Muckidach, Gleis, Surframpe', skill: 'normal', speed: 13, from: [34, 8, 21.4], via: [[24, 8, 20], [16, 6, 19.6]], to: [4, 5.4, 19.8], r: 3, tmax: 6, land: false, dy: 3 },
  { name: 'Slide-Hang West mit Schanze aufs Hoteldach', skill: 'normal', slide: true, from: [-42.5, 14, -33], via: [[-42.5, 7, -10], [-42.5, 0.5, 9], [-42.5, 3.4, 17]], to: [-42.5, 8, 28], r: 3, tmax: 9 },
  { name: 'Hops über das U-Bahn-Dach', skill: 'easy', from: [-16.4, 8, -12], via: [], to: [-16.4, 8, 7], tmax: 6 },
  { name: 'Wallrun Reklame Süd', skill: 'normal', from: [13.6, 6.2, 2], via: [[11.5, 6.6, 10.6], [0, 7, 9.8]], to: [-14, 0, 12], r: 4, tmax: 7 },
  { name: 'Wallrun Reklame Nord', skill: 'normal', from: [-17, 8, -6], via: [[-11, 8, -13.8], [2, 7, -13.8]], to: [13.5, 6.2, -14], r: 2.5, tmax: 7 },
  { name: 'Walljump-Schacht: kaputter Aufzug', skill: 'normal', from: [-36, 0, -29.5], via: [[-31.2, 5, -29.5, 2.5]], to: [-31, 14, -25], r: 4, tmax: 14 },
  { name: 'Walljump-Schacht: Neongasse am Bahnhof', skill: 'easy', from: [2, 0, -21], via: [[2, 4, -24.5, 2.5], [2, 9, -25, 2.5]], to: [6, 11, -25.5], r: 3.5, tmax: 14 },
  { name: 'Walljump-Gasse Katzenhaus', skill: 'easy', from: [-9.8, 0, 8], via: [[-9.8, 4, 5, 2.5]], to: [-5, 11, 4], r: 3.5, tmax: 14 },
  { name: 'Walljump-Gasse Baustelle', skill: 'easy', from: [28.8, 0, -21], via: [[28.8, 5, -25, 2.5]], to: [32.5, 14, -26], r: 3.5, tmax: 14 },
  { name: 'Hops im Dachgarten: von Kübel zu Kübel', skill: 'easy', from: [-20.2, 11, 29.6], via: [[-17.6, 12.05, 29.8, 1.5], [-13, 12.05, 30.6, 1.8], [-8.4, 12.05, 29.6, 1.8], [-3.8, 12.05, 30.4, 1.8], [5, 12.05, 29.6, 2.2]], to: [10.4, 11, 30.6], r: 2.2, tmax: 7 },
  { name: 'Hops übers Hoteldach: Schäfchen zählen', skill: 'easy', from: [-43.6, 8, 36.4], via: [[-40.6, 9.2, 36.6, 1.6], [-36.6, 9.2, 37.4, 1.8], [-32.5, 9.2, 37.2, 1.8], [-29, 9.2, 35, 1.9]], to: [-27, 9.2, 30.4], r: 2.2, tmax: 7 },
  { name: 'Durch die Nudelküche: Fenster rein, Tresen raus', skill: 'easy', speed: 12, from: [-5, 0, -20.5], via: [[-4.8, 1, -12.8, 1.8], [-3.6, 0, -4, 2.5], [0.6, 1.2, 8.9, 2]], to: [2, 0, 13.2], r: 2.5, tmax: 7 },
  { name: 'Haken: Riesenlampion vom Markt aufs U-Bahn-Dach', skill: 'easy', from: [-34, 0, 6], via: [[-27.5, 7, 2, 5]], hooks: [[-28.4, 9.1, 2.0], [-28.5, 9.3, 1.6]], to: [-17.5, 8, 3], r: 3.4, tmax: 7 },
  { name: 'Haken: Badeente, vom Bahnhof aufs Kino', skill: 'easy', from: [19, 11, -27], via: [[24, 13, -19.6, 5]], hooks: [[24, 15, -19.4], [23.8, 14.8, -19]], to: [29.4, 8, -9], r: 4, tmax: 7 },
  { name: 'Haken: Katzenpfote, quer über die Marktstraße', skill: 'easy', from: [-2, 11, 29], via: [[-2.6, 13, 14, 6]], hooks: [[-3.1, 17.5, -0.08], [-3.1, 18.4, -0.08]], to: [-2, 11, 6], r: 4, tmax: 7 },
  { name: 'Haken: Wasserturm, vom Hotel in den Dachgarten', skill: 'easy', from: [-32, 8, 31], via: [[-21, 12, 33, 5]], hooks: [[-17.4, 14.2, 35.0], [-17.45, 14.6, 35.4]], to: [-16, 11, 32], r: 3.4, tmax: 7 },
];
