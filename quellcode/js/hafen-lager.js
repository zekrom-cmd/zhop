// Einrichtung vom Kranplatz: Containerlager, Baubüro, Sand und Silo. Reine Daten wie js/map.js, aufgerufen von dort.
import { COL } from './mapkit.js';

const RAD = Math.PI / 180, T = { decor: true, thin: true };
const INK = 0x20262c, CHALK = 0xf0ede2, RUST = 0x7d4527, DIRT = 0x98958c, SAND = COL.sand, SAND2 = 0xc79f5c, SAND3 = 0xecd09a;
const shade = (col, k) => [16, 8, 0].reduce((s, b) => s | Math.min(255, Math.round(((col >> b) & 255) * k)) << b, 0);

export function lager({ put, B, R, O, labels, lamps, H, night }) {
  let seed = 4711;
  const rnd = (a = 1, b) => { seed = (seed * 16807) % 2147483647; const u = seed / 2147483647; return b === undefined ? u * a : a + u * (b - a); };
  const deco = (col, o) => ({ decor: true, mat: 'plain', col, cell: 3, ...o }), hard = (col, o) => ({ mat: 'plain', col, cell: 1.6, ...o });

  /* ================================================================ Helfer */
  // Nur diese Seiten zeichnen. Was bleibt, muss sich gegenüberliegen: Das Kartenmodell im Menü will geschlossene Körper, Rückseiten an der Wand wirft js/meshgen.js selbst weg
  const only = (b, keep) => { for (const k of ['faces', 'normals']) b[k] = b[k].filter((_, i) => keep.includes(i)); return b; };
  // Prisma aus einem Vieleck und demselben Vieleck dahinter. Seite 0 ist vorn, 1 hinten
  const prism = (front, back, o) => { const n = front.length, ix = front.map((_, i) => i); return put([...front, ...back], [ix, ix.map((i) => n + i), ...ix.map((i) => [i, (i + 1) % n, n + (i + 1) % n, n + i])], o); };
  const sides = (n) => Array.from({ length: n }, (_, i) => i + 2);
  // Runder Stab zwischen zwei Punkten, dünne ohne Enden
  const rod = (a, b, r, n, o) => {
    const w = a.map((v, k) => b[k] - v), l = Math.hypot(...w), [p, q, t] = w.map((v) => v / l), up = Math.abs(q) > 0.9;
    let s = up ? [0, t, -q] : [-t, 0, p]; const sl = Math.hypot(...s); s = s.map((v) => v / sl);
    const u = [q * s[2] - t * s[1], t * s[0] - p * s[2], p * s[1] - q * s[0]], ring = (c, R0) => Array.from({ length: n }, (_, i) => { const e = (i + 0.5) / n * 2 * Math.PI; return c.map((v, k) => v + (s[k] * Math.cos(e) + u[k] * Math.sin(e)) * R0); });
    const b0 = prism(ring(b, r), ring(a, r), deco(INK, o)); return r < 0.12 ? only(b0, sides(n)) : b0;
  };
  // Eine Fläche mit eigenen Koordinaten: u nach rechts, v nach oben, d auf den Betrachter zu. yaw und tilt wie bei Schildern, tilt 90 = auf dem Boden
  const face = (x, y, z, yaw = 0, tilt = 0) => {
    const [sa, ca, se, ce] = [Math.sin(yaw * RAD), Math.cos(yaw * RAD), Math.sin(tilt * RAD), Math.cos(tilt * RAD)].map((q) => Math.abs(q) < 1e-9 ? 0 : q); // glatte Nullen, sonst schwebt Bodenfarbe 1e-17 m hoch und behält ihre Rückseite
    const at = (u, v, d = 0) => [x + ca * u - sa * se * v + sa * ce * d, y + ce * v + se * d, z - sa * u - ca * se * v + ca * ce * d], f = { at };
    f.poly = (p, col, d = 0.014, o) => only(prism(p.map(([u, v]) => at(u, v, d)), p.map(([u, v]) => at(u, v)), { ...T, mat: 'paint', col, cell: 3, ...o }), [0, 1]); // aufgemalt
    f.rect = (u0, v0, u1, v1, col, d, o) => f.poly([[u0, v0], [u1, v0], [u1, v1], [u0, v1]], col, d, o);
    f.line = (u0, v0, u1, v1, w, col, d, o) => { const l = Math.hypot(u1 - u0, v1 - v0), p = (v1 - v0) / l * w / 2, q = (u0 - u1) / l * w / 2; return f.poly([[u0 + p, v0 + q], [u1 + p, v1 + q], [u1 - p, v1 - q], [u0 - p, v0 - q]], col, d, o); };
    f.spot = (u, v, ru, rv, n, col, d, { turn = 0, rough = 0, from = 0, to = 360, ...o } = {}) => {
      const c = Math.cos(turn * RAD), s = Math.sin(turn * RAD), m = to - from < 360 ? n - 1 : n;
      return f.poly(Array.from({ length: n }, (_, i) => { const w = (from + (to - from) * i / m) * RAD, k = 1 - rnd(rough), p = Math.cos(w) * ru * k, q = Math.sin(w) * rv * k; return [u + p * c - q * s, v + p * s + q * c]; }), col, d, o);
    };
    f.box = (u0, v0, u1, v1, d, o, keep = [0, 1, 2, 3, 4, 5]) => { const p = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]]; return only(prism(p.map(([u, v]) => at(u, v, d)), p.map(([u, v]) => at(u, v)), { ...T, mat: 'plain', col: COL.steel, cell: 3, ...o }), keep); };
    f.text = (text, u, v, w, h, ink, { d = 0, flip = false, ...o } = {}) => { const [X, Y, Z] = at(u, v, d); labels.push({ text, x: X, y: Y, z: Z, yaw: flip ? yaw + 180 : yaw, ...(flip || tilt ? { tilt: flip ? 180 - tilt : tilt } : {}), w, h, ink, ...o }); };
    return f;
  };
  // Eigenes Koordinatensystem für ein freistehendes Ding: p(u, h, v, Breite, Höhe, Tiefe, Optik), h ist die Unterkante
  const thing = (x, y, z, deg = 0) => {
    const c = Math.cos(deg * RAD), s = Math.sin(deg * RAD), pt = (u, h, v) => [x + u * c + v * s, y + h, z - u * s + v * c];
    const p = (u, h, v, su, sh, sv, o) => { const [X, , Z] = pt(u, 0, v); return R(X, y + h, Z, su, sh, sv, deg, o); };
    p.pt = pt; p.face = (u, h, v, yaw = 0, tilt = 0) => face(...pt(u, h, v), deg + yaw, tilt); return p;
  };
  // Seiten eines Containers: Mitte (x, z), Unterkante y. n, s = Längsseiten, w, e = Türen (Achse 1: um 90 Grad gedreht)
  const box = (x, z, y = 0, axis = 0, len = 12) => axis
    ? { w: face(x - 1.25, y, z, -90), e: face(x + 1.25, y, z, 90), n: face(x, y, z - len / 2, 180), s: face(x, y, z + len / 2) }
    : { n: face(x, y, z - 1.25, 180), s: face(x, y, z + 1.25), w: face(x - len / 2, y, z, -90), e: face(x + len / 2, y, z, 90) };

  /* =============================================================== Stempel */
  const mix = (a, b, k) => [16, 8, 0].reduce((s, q) => s | Math.round(((a >> q) & 255) * (1 - k) + ((b >> q) & 255) * k) << q, 0);
  // Rost läuft von der Oberkante herunter, v = Höhe der Kante, col = Farbe darunter
  const rust = (f, u, v, w, h, col) => { const c = mix(col, RUST, 0.72); f.poly([[u - w * 0.42, v - 0.1], [u + w * 0.36, v - 0.07], [u + w / 2, v], [u - w / 2, v]], c); for (const [k, l] of [[-0.3, 0.6], [-0.08, 1], [0.14, 0.45], [0.33, 0.8]]) { const a = u + k * w, t = 0.035 + w * 0.02; f.poly([[a - 0.01, v - h * l], [a + 0.015, v - h * l], [a + t, v], [a - t, v]], c, 0.027); } };
  const patch = (f, u, v, w, h, col) => { f.rect(u - w / 2, v - h / 2, u + w / 2, v + h / 2, shade(col, 0.6), 0.013); f.rect(u - w / 2 + 0.03, v - h / 2 + 0.03, u + w / 2 - 0.03, v + h / 2 - 0.03, col, 0.026); };
  // Gefahrgutraute: 0 Flamme, 1 Balken, 2 Ausrufezeichen
  const hazard = (f, u, v, s, col, kind = 0, ink = INK) => {
    const q = (k) => [[u, v - k], [u + k, v], [u, v + k], [u - k, v]];
    f.poly(q(s), CHALK); f.poly(q(s * 0.86), col, 0.027);
    if (kind === 0) f.poly([[u - s * 0.2, v - s * 0.3], [u + s * 0.2, v - s * 0.3], [u + s * 0.28, v], [u + s * 0.05, v + s * 0.52], [u - s * 0.26, v + s * 0.05]], ink, 0.04);
    else if (kind === 1) for (const k of [-0.2, 0.06]) f.rect(u - s * 0.45, v + s * k, u + s * 0.45, v + s * (k + 0.14), ink, 0.04);
    else { f.poly([[u - s * 0.07, v - s * 0.12], [u + s * 0.07, v - s * 0.12], [u + s * 0.12, v + s * 0.5], [u - s * 0.12, v + s * 0.5]], ink, 0.04); f.rect(u - s * 0.08, v - s * 0.4, u + s * 0.08, v - s * 0.22, ink, 0.04); }
  };
  // Beschläge auf den Türstangen, die der Shader schon zeichnet
  const latch = (f, code = true) => {
    for (const s of [-1, 1]) for (const [a, b, v] of [[0.38, 0.7, 1.02], [0.52, 0.84, 1.26]]) f.rect(Math.min(s * a, s * b), v - 0.035, Math.max(s * a, s * b), v + 0.035, 0xb9c2c6, 0.035);
    f.box(0.3, 1.1, 0.5, 1.34, 0.055, { col: COL.dark }, code ? [0, 1, 3, 5] : [0, 1]);
    if (code) f.text('HPSU 4711', 0.62, 2.13, 0.98, 0.19, '#f6f4ec');
  };
  const corners = (f, w, h = H) => { for (const s of [-1, 1]) for (const v of [h - 0.16]) { f.rect(s * (w / 2 - 0.11) - 0.1, v, s * (w / 2 - 0.11) + 0.1, v + 0.14, 0x8d969a); f.rect(s * (w / 2 - 0.11) - 0.05, v + 0.04, s * (w / 2 - 0.11) + 0.05, v + 0.1, INK, 0.027); } };
  // Plane über dem Dach, hängt an beiden Längsseiten herunter. a, b von der Mitte aus
  const tarp = (x, z, y, a, b, col, drop) => {
    face(x, y, z, 0, 90).rect(a, -1.266, b, 1.266, col, 0.014, { cell: 2 });
    for (const f of [face(x, y, z + 1.25), face(x, y, z - 1.25, 180)]) {
      const m = f.at(1, 0)[0] > x ? 1 : -1, n = 4, u = (i) => m * (a + (b - a) * i / n), e = Array.from({ length: n + 1 }, (_, i) => -drop * rnd(0.72, 1.1) * (i % 2 ? 0.8 : 1));
      for (let i = 0; i < n; i++) { const p = [[u(i), e[i]], [u(i + 1), e[i + 1]], [u(i + 1), 0], [u(i), 0]]; f.poly(m > 0 ? p : p.reverse(), shade(col, i % 2 ? 0.86 : 1.04), 0.016); }
      for (let i = 0; i <= n; i += 2) f.line(u(i) + (i ? -0.08 : 0.08) * m, e[i] + 0.05, u(i) + (i ? -0.2 : 0.2) * m, 0.06 - H, 0.03, CHALK, 0.03);
    }
  };
  // Hase im Sprung, gesprüht: erst die dunkle Kontur, dann hell darüber
  const bunny = (f, u, v, k, col = CHALK, flip = 1) => {
    const parts = [[0, 0, 0.62, 0.36, 18, 8], [0.72, 0.36, 0.3, 0.27, 0, 8], [0.4, 0.93, 0.13, 0.42, 32, 7], [0.68, 0.98, 0.12, 0.4, 10, 7], [-0.66, 0.06, 0.17, 0.16, 0, 6], [-0.6, -0.42, 0.44, 0.14, 38, 7], [0.55, -0.38, 0.32, 0.1, -38, 7]];
    for (const [c, g, d] of [[INK, 0.07, 0.014], [col, 0, 0.028]]) for (const [a, b, ru, rv, t, n] of parts) f.spot(u + a * k * flip, v + b * k, ru * k + g, rv * k + g, n, c, d, { turn: t * flip });
    f.spot(u + 0.8 * k * flip, v + 0.42 * k, 0.05 * k, 0.06 * k, 5, INK, 0.042); f.spot(u + 1.0 * k * flip, v + 0.33 * k, 0.045 * k, 0.04 * k, 5, COL.red, 0.042);
  };
  const barrel = (x, z, col, y = 0) => { O(x, y, z, 0.3, 0.3, 0.9, 7, hard(col, { foot: 'metal', cell: 2 })); only(O(x, y + 0.4, z, 0.32, 0.32, 0.1, 7, deco(shade(col, 0.6))), sides(7)); };
  const tyres = (x, z, n) => { only(O(x, 0, z, 0.48, 0.48, n * 0.26, 7, { mat: 'dark', col: COL.dark, cell: 3 }), [0, 1]); for (let i = 0; i < n; i++) { const a = x + rnd(-0.05, 0.05), b = z + rnd(-0.05, 0.05), y = i * 0.26 + 0.01; only(O(a, y, b, 0.46, 0.55, 0.12, 7, deco(COL.dark)), sides(7)); only(O(a, y + 0.12, b, 0.55, 0.46, 0.13, 7, deco(COL.dark)), sides(7)); } };
  // Fähnchen
  const flag = (x, y, z, h, yaw, col, s = 0.34) => { rod([x, y, z], [x, y + h, z], 0.018, 4, { col: COL.wood }); face(x, y, z, yaw).poly([[0, h - s * 0.62], [s, h - s * 0.31], [0, h]], col, 0.006); };

  /* ========================================================= Containerlager */
  const z1 = 15.5, z2 = 22.3, z3 = 29;
  const A1 = box(-32, z1), A2 = box(-16, z1), A3 = box(-2, z1), A4 = box(14, z1), A5 = box(30, z1), B1 = box(-36, z2), B2 = box(-20, z2), B3 = box(-4, z2), B4 = box(12, z2), B5 = box(28, z2);
  const C1 = box(-30, z3), C2 = box(-12, z3), C3 = box(4, z3), C4 = box(20, z3), D1 = box(38, 26.5, 0, 1);
  for (const f of [A1.e, A2.w, A2.e, A4.e, A5.w, B3.w, B4.w, B4.e, C1.e, C3.e]) latch(f);
  latch(C4.w, false);
  for (const f of [A3.w, A3.e, A4.w, B3.e, C2.e]) latch(f, false);
  for (const f of [A2.n, A3.s, B1.n, B3.n, B3.s, B4.n, C3.n, C3.s, A5.n]) corners(f, 12);

  // Der Hase und seine Regel: gesprüht auf die Seite zum Kran
  bunny(A2.n, 3.5, 1.28, 0.92, CHALK, -1); A2.n.text('BODEN IST LAVA', -1.7, 1.55, 6.6, 1.15, '#f6f4ec');
  for (const [c, h, d, k] of [[COL.red, 0.62, 0.014, 0], [0xf07a24, 0.36, 0.028, 0.35]]) for (let i = 0; i < 13; i++) { const u = -5.7 + i * 0.9 + k, t = h * rnd(0.55, 1.15); A2.n.poly([[u - 0.5, 0.01], [u + 0.5, 0.01], [u + rnd(-0.2, 0.2), t]], c, d); }
  for (const [u, v, l] of [[-4.3, 1.02, 0.42], [-2.2, 1.0, 0.3], [0.3, 1.02, 0.5]]) A2.n.line(u, v, u, v - l, 0.05, 0xf6f4ec, 0.014);

  /* ------------------------------------------- Gebrauchsspuren und Planen */
  const floor = face(0, 0, 0, 0, 90);
  tarp(-4, z2, H, -5.7, -1.6, COL.blue, 0.8); tarp(4, z3, H, 1.4, 5.8, COL.teal, 0.95);
  rust(B1.n, 3.6, H, 1.5, 1.1, COL.white); rust(B1.n, -1.2, H, 0.9, 0.7, COL.white); rust(B1.s, 2.2, H, 1.2, 0.9, COL.white); rust(C4.s, -3, H, 1.6, 1.2, COL.white); rust(C4.n, 2.5, H, 1.1, 0.8, COL.white); rust(A3.s, 4.3, H, 1.0, 0.9, COL.yellow); rust(B4.n, -4.2, H, 1.2, 0.8, COL.teal); rust(D1.w, 3.4, H, 1.3, 1.0, COL.yellow); rust(C1.s, 1, H, 1.2, 0.9, COL.teal);
  patch(A5.n, -1.2, 1.3, 1.3, 0.9, 0xc4472f); patch(C2.n, -2.4, 1.5, 1.4, 0.8, 0x2f74b6);
  hazard(A5.n, 4.6, 1.5, 0.42, COL.red); hazard(B4.n, 4.4, 1.45, 0.42, 0xf07a24, 1); hazard(B1.n, -4.6, 1.45, 0.42, COL.blue, 2, CHALK); hazard(C4.s, 4.4, 1.5, 0.42, COL.red); hazard(D1.w, 0.4, 1.4, 0.42, COL.teal, 2);
  for (const [f, u] of [[B4.n, 0.6], [A5.n, 1.6], [C3.s, -3.4], [C1.s, -2.2]]) f.text('HPSU 4711', u, 2.02, 2.9, 0.42, '#f6f4ec');
  // Zum Wasser hin: Firmennamen und ein Wal
  C1.s.text('NORDWIND', -0.6, 1.1, 8, 1.3, '#f6f4ec'); C4.s.text('SCHNELL & WEG', 0.4, 1.05, 8.4, 1.3, '#1d4f86'); D1.w.text('NORDWIND', -2.6, 1.15, 5, 1.2, '#f6f4ec'); B4.s.text('DIGGA CARGO', 0, 1.25, 9, 1.4, '#f6f4ec');
  const body = [[-2.7, 0.55], [-2.0, 0.33], [-0.9, 0.36], [0.4, 0.73], [1.5, 1.35], [1.6, 1.62], [0.6, 1.78], [-0.8, 1.98], [-2.0, 1.92], [-2.7, 1.5], [-2.9, 0.95]];
  for (const [c, g, d] of [[INK, 0.07, 0.014], [CHALK, 0, 0.028]]) { C2.s.poly(body.map(([u, v]) => { const l = Math.hypot(u + 0.7, v - 1.15); return [u + (u + 0.7) / l * g, v + (v - 1.15) / l * g]; }), c, d); for (const [u, v, t] of [[1.68, 2.02, 68], [2.02, 1.6, 8]]) C2.s.spot(u, v, 0.46 + g, 0.16 + g, 7, c, d, { turn: t }); }
  C2.s.spot(-0.85, 0.55, 0.52, 0.21, 7, INK, 0.042, { turn: -42 }); C2.s.spot(-0.85, 0.55, 0.45, 0.14, 7, CHALK, 0.056, { turn: -42 });
  C2.s.spot(-2.15, 1.32, 0.07, 0.08, 6, INK, 0.042); C2.s.line(-2.78, 0.95, -1.85, 0.8, 0.05, INK, 0.042); for (const u of [-1.85, -1.5, -1.15]) C2.s.line(-1.5, 2.04, u, 2.46, 0.07, CHALK);
  // Bolzplatz: Tor aus Kreide auf dem gelben Container, der Ball liegt noch da
  { const f = D1.e, w = 0.07; f.rect(-1.9, 0.02, -1.9 + w, 2.0, CHALK); f.rect(1.9 - w, 0.02, 1.9, 2.0, CHALK); f.rect(-1.9, 2.0 - w, 1.9, 2.0, CHALK, 0.027); for (let i = 1; i < 6; i++) f.rect(-1.9 + i * 0.633, 0.05, -1.88 + i * 0.633, 1.94, CHALK, 0.014); for (const v of [0.65, 1.3]) f.rect(-1.86, v, 1.86, v + 0.02, CHALK, 0.027); for (const [u, v] of [[0.9, 1.5], [-2.4, 1.2], [2.3, 2.2]]) f.spot(u, v, 0.13, 0.13, 7, 0x8a6a2c, 0.04);
    floor.spot(45, -26.5, 0.11, 0.11, 6, CHALK); O(43.4, 0.0, 27.3, 0.08, 0.15, 0.1, 6, deco(CHALK)); O(43.4, 0.1, 27.3, 0.15, 0.15, 0.06, 6, deco(INK)); O(43.4, 0.16, 27.3, 0.15, 0.08, 0.1, 6, deco(CHALK)); }
  // Oben wird Pause gemacht: Handtuch, Badelatschen, Möwenkleckse
  { const t = face(9.4, H * 3, 22.4, 12, 90); t.rect(-0.95, -0.45, 0.95, 0.45, COL.teal); for (const u of [-0.7, -0.1, 0.5]) t.rect(u, -0.45, u + 0.25, 0.45, CHALK, 0.027); for (const v of [-0.28, -0.12]) t.spot(1.25, v, 0.15, 0.06, 5, COL.red); }
  for (const [x, y, z, r] of [[-36.6, H * 2, 21.7, 0.2], [-34.8, H * 2, 22.8, 0.13], [16.9, H, 15.2, 0.18], [31.8, H * 2, 15.9, 0.2], [38.4, H * 2, 25, 0.16]]) face(x, y, z, 0, 90).spot(0, 0, r, r * 0.75, 6, 0xf4f4ee, 0.014, { rough: 0.3 });
  for (let i = 0; i < 4; i++) { const t = i / 3, u = -4.5 + t * 6.4, v = 0.62 + 1.15 * Math.sin(Math.PI * (0.12 + t * 0.72)), a = 34 - t * 74, c = Math.cos(a * RAD), q = Math.sin(a * RAD); for (const [x, y, l, w] of [[0.2, 0.13, 0.26, 0.09], [0.2, -0.13, 0.26, 0.09], [-0.24, 0.07, 0.11, 0.08], [-0.46, -0.07, 0.11, 0.08]]) A3.s.spot(u + x * c - y * q, v + x * q + y * c, l, w, 6, 0x5a3f16, 0.014, { turn: a }); } // Wer hier wohl langlief?
  C3.s.text('DIGGA CARGO', -0.6, 0.95, 6, 1.1, '#f6f4ec');
  // Kreide: Strichliste
  for (let g = 0; g < 3; g++) { for (let i = 0; i < 4; i++) B3.n.line(1.2 + g * 0.72 + i * 0.12, 0.95, 1.22 + g * 0.72 + i * 0.12, 1.45, 0.035, CHALK); B3.n.line(1.1 + g * 0.72, 1.0, 1.7 + g * 0.72, 1.4, 0.035, CHALK, 0.027); }
  // Hüpfkästchen im Durchgang, am Ziel steht HOPS
  const hop = face(6, 0, 12.4, 180, 90), sq = (u, v, s = 0.78, w = 0.055) => { for (const [a, b, c, d] of [[0, 0, s, w], [0, s - w, s, s], [0, w, w, s - w], [s - w, w, s, s - w]]) hop.rect(u + a, v + b, u + c, v + d, CHALK); };
  [[0], [1], [-1, 1], [2], [-1, 1], [2], [-1, 1]].forEach((r, i) => { for (const k of r) sq(r.length > 1 ? (k < 0 ? -0.8 : 0.02) : -0.39, 0.3 + i * 0.79); });
  hop.spot(0.1, 0.72, 0.09, 0.07, 6, 0x6d7378, 0.03); labels.push({ text: 'HOPS', x: 6, y: 0, z: 18.75, yaw: 180, tilt: 90, w: 2.2, h: 0.8, ink: '#fbfaf4', big: true });
  // Reifenspuren, Pfützen, Gullys
  const track = (P) => { for (const s of [-0.75, 0.75]) for (let i = 0; i + 1 < P.length; i++) { const [a, b] = [P[i], P[i + 1]], l = Math.hypot(b[0] - a[0], b[1] - a[1]), p = (b[1] - a[1]) / l * s, q = (a[0] - b[0]) / l * s; floor.line(a[0] + p, a[1] + q, b[0] + p, b[1] + q, 0.24, DIRT, 0.012, { cell: 5 }); } };
  track([[21.6, -12.8], [21.9, -17.2], [20.4, -19], [6, -19]]); track([[-24, -12.6], [-24.4, -17], [-27, -19], [-40, -19.2]]); track([[12, -31.8], [12.2, -26], [10.6, -25.5], [3, -25.4]]);
  for (const [x, z, r, t] of [[-7, 26, 1.1, 20], [22.4, 25, 0.9, -30], [-22.6, 18.2, 0.8, 10], [33, 19.2, 1.0, 0], [8.6, 32, 1.2, 5]]) { floor.spot(x, -z, r, r * 0.55, 9, 0x75909b, 0.013, { turn: t, rough: 0.2 }); floor.spot(x - r * 0.2, -z + r * 0.12, r * 0.5, r * 0.18, 6, 0xb7cfd6, 0.026, { turn: t }); }
  for (const [x, z] of [[-9, 19.5], [19.5, 26.4]]) { floor.rect(x - 0.36, -z - 0.26, x + 0.36, -z + 0.26, INK, 0.013); for (const i of [-1.5, 0, 1.5]) floor.rect(x + i * 0.13 - 0.045, -z - 0.2, x + i * 0.13 + 0.045, -z + 0.2, 0x8b98a1, 0.026); }
  tyres(36.2, 30.8, 3); tyres(33.6, 3.5, 3); barrel(42.6, 18.1, COL.blue); barrel(42.6, 17.4, COL.red); barrel(42.55, 17.75, COL.teal, 0.9);

  /* ------------------------------------ Wohnzimmer im gelben Container */
  const F0 = 0.14, inN = face(-20, F0, 21.17), inS = face(-20, F0, 23.43, 180), room = face(-20, F0, 22.3, 0, 90);
  for (const [f, m] of [[inN, 1], [inS, -1]]) { f.rect(-5.4, 0.02, 0.4, 2.3, 0xe9d8b0, 0.014, { cell: 1.6 }); for (let i = 0; i < 8; i++) f.rect(-5.2 + i * 0.7, 0.3, -5.02 + i * 0.7, 2.3, i % 2 ? 0xd8b98a : 0xc98f6b, 0.027, { cell: 2.4 }); f.rect(-5.4, 0.02, 0.4, 0.16, 0x8a5b36, 0.03, { cell: 3 }); }
  B(-23.9, F0, 21.17, -21.7, F0 + 0.42, 21.9, hard(COL.plum, { foot: 'wood' })); B(-23.9, F0 + 0.42, 21.17, -21.7, F0 + 0.92, 21.4, hard(COL.plum)); for (const x of [-24.12, -21.7]) B(x, F0, 21.17, x + 0.22, F0 + 0.54, 21.9, hard(shade(COL.plum, 0.8))); // Sofa, niedrig genug zum Drüberlaufen
  for (const [x, c, d] of [[-23.5, COL.teal, 14], [-22.2, COL.yellow, -12]]) { const k = thing(x, F0 + 0.44, 21.47, d); k(0, 0, 0, 0.42, 0.4, 0.12, deco(c)); }
  B(-21.4, F0, 21.17, -20.9, F0 + 0.5, 21.7, { mat: 'wood', col: COL.wood, cell: 1.2 }); O(-21.15, F0 + 0.5, 21.44, 0.13, 0.13, 0.03, 6, deco(COL.dark)); rod([-21.15, F0 + 0.5, 21.44], [-21.15, F0 + 1.12, 21.44], 0.02, 4, { col: COL.dark }); O(-21.15, F0 + 1.08, 21.44, 0.24, 0.15, 0.28, 7, { ...T, mat: 'lamp', col: 0xffd9a0, cell: 2 }); // Lampe auf der Kiste
  room.rect(-4.4, -0.75, -1.2, 0.5, 0x9c3127, 0.013); room.rect(-4.25, -0.62, -1.35, 0.37, 0xe9d8b0, 0.026); room.rect(-4.12, -0.5, -1.48, 0.25, 0x9c3127, 0.039); room.poly([[-3.4, -0.12], [-2.8, -0.42], [-2.2, -0.12], [-2.8, 0.18]], 0xe9d8b0, 0.052); // Teppich
  // Fernseher gegenüber: nur Testbild
  inS.rect(2.05, 1.0, 3.55, 1.85, INK, 0.03); [0xeef0ea, 0xf4a81d, 0x35b8c0, 0x3f9d4f, 0x7b3b5f, 0xe04a2f, 0x2467a8].forEach((c, i) => inS.rect(2.12 + i * 0.194, 1.22, 2.12 + (i + 1) * 0.194, 1.78, c, 0.043)); inS.rect(2.12, 1.07, 3.48, 1.22, 0x3a444b, 0.043);
  inS.rect(4.0, 1.1, 4.7, 1.75, 0x8a5b36, 0.03); inS.rect(4.06, 1.16, 4.64, 1.69, 0x8fd0e0, 0.043); inS.poly([[4.14, 1.32], [4.56, 1.32], [4.48, 1.22], [4.2, 1.22]], COL.red, 0.056); inS.poly([[4.34, 1.34], [4.5, 1.34], [4.34, 1.64]], CHALK, 0.056); // Schiffsbild
  inN.rect(-1.9 - 0.42, 1.12, -1.9 + 0.42, 1.8, 0x8a5b36, 0.03); inN.rect(-1.9 - 0.35, 1.19, -1.9 + 0.35, 1.73, 0xd9e6d0, 0.043); inN.spot(-1.9, 1.36, 0.17, 0.15, 7, 0xb98a5c, 0.056); for (const u of [-1.98, -1.82]) inN.spot(u, 1.56, 0.04, 0.12, 5, 0xb98a5c, 0.056); // Ahnenbild
  B(-19.9, F0, 21.17, -18.9, F0 + 1.75, 21.44, { mat: 'wood', col: 0x9a6a3c, cell: 1.8 }); { const g = face(-19.4, F0, 21.44); for (const v of [0.14, 0.67, 1.2]) { g.rect(-0.44, v, 0.44, v + 0.44, 0x3b2a1c, 0.013); let u = -0.42; while (u < 0.34) { const w = rnd(0.07, 0.14); g.rect(u, v + 0.01, u + w - 0.015, v + rnd(0.24, 0.4), [COL.red, COL.blue, COL.teal, COL.white, COL.yellow, COL.plum][Math.floor(rnd(6))], 0.026); u += w; } } }
  for (const [r, c, d] of [[0.3, INK, 0.014], [0.25, CHALK, 0.027], [0.17, COL.red, 0.04], [0.06, 0x3f9d4f, 0.053]]) inN.spot(3.4, 1.5, r, r, 9, c, d);
  O(-18.45, F0, 21.5, 0.17, 0.22, 0.34, 7, hard(0xb45c3c)); for (let i = 0; i < 5; i++) { const a = i * 1.257, g = face(-18.45, F0 + 0.34, 21.5, a / RAD); g.poly([[0, 0], [0.16, 0.42], [0.1, 0.74], [-0.02, 0.5]], i % 2 ? 0x3f8f45 : 0x2f7a3d, 0.006); }
  { const m = face(-25.35, F0, 22.3, -90, 90); m.rect(-0.62, -0.36, 0.62, 0.36, 0x4b3a2c, 0.013); m.text('SCHUHE AUS', 0, 0, 1.1, 0.4, '#f6f4ec', { d: 0.013 }); for (const [u, c] of [[-0.86, COL.red]]) for (const k of [-0.075, 0.075]) { const [X, , Z] = m.at(u + k, 0.05); B(X - 0.16, F0, Z - 0.055, X + 0.16, F0 + 0.09, Z + 0.055, deco(c)); B(X - 0.16, F0 + 0.09, Z - 0.055, X - 0.02, F0 + 0.3, Z + 0.055, deco(c)); } }
  // Fenster mit Gardinen und Blumenkasten, nachts brennt Licht
  const windowAt = (f, u, v, w, h, curtain = COL.red) => {
    f.rect(u - w / 2 - 0.08, v - 0.08, u + w / 2 + 0.08, v + h + 0.08, CHALK); f.poly([[u - w / 2, v], [u + w / 2, v], [u + w / 2, v + h], [u - w / 2, v + h]], COL.glass, 0.027, { mat: 'glass' });
    for (const s of [-1, 1]) { const p = [[u + s * w / 2, v], [u + s * w * 0.34, v], [u + s * w * 0.16, v + h], [u + s * w / 2, v + h]]; f.poly(s < 0 ? p : p.reverse(), curtain, 0.041); }
    f.box(u - w / 2 - 0.05, v - 0.3, u + w / 2 + 0.05, v - 0.1, 0.058, { mat: 'wood', col: COL.wood }, [0, 1, 2, 4]); for (let i = 0; i < 7; i++) { const x = u - w / 2 + 0.05 + (w - 0.1) * i / 6, y = v - 0.06 + rnd(0.07); f.spot(x, y, 0.1, 0.1, 4, 0x3f8f45, 0.05); f.spot(x, y + 0.05, 0.065, 0.065, 4, [COL.red, CHALK, COL.plum][i % 3], 0.056); }
  };
  windowAt(B2.n, 4.7, 1.05, 1.1, 0.85); windowAt(B2.s, -4.7, 1.05, 1.1, 0.85); windowAt(B2.s, 0, 1.05, 1.1, 0.85);
  for (const [f, u] of [[B2.n, -5.36], [B2.s, 5.36], [B5.n, 5.36], [B5.s, -5.36], [B5.n, -5.36], [B5.s, 5.36]]) { const c = f === B2.n || f === B2.s ? COL.yellow : COL.blue; f.box(u - 0.6, 0.06, u + 0.6, 2.54, 0.045, { col: shade(c, 0.86), cell: 2.7 }, [0, 1, 3, 5]); for (const k of [-0.36, 0.3]) f.rect(u + k, 0.12, u + k + 0.045, 2.48, 0xb9c2c6, 0.058); } // aufgeklappte Türen

  /* -------------------------------------- Partykeller im blauen Container */
  const baN = face(28, F0, 21.17), baS = face(28, F0, 23.43, 180), dance = face(28, F0, 22.3, 0, 90);
  for (let i = 0; i < 5; i++) for (let j = 0; j < 3; j++) dance.rect(-5.75 + i * 0.7, -1.05 + j * 0.7, -5.07 + i * 0.7, -0.37 + j * 0.7, [COL.red, COL.blue, CHALK, COL.teal, COL.yellow][(i * 2 + j * 3) % 5], 0.013);
  B(26.9, F0, 22.95, 29.7, F0 + 1.02, 23.43, { mat: 'wood', col: 0x8a5b36, cell: 1.5 }); B(26.84, F0 + 1.02, 22.88, 29.76, F0 + 1.08, 23.43, deco(0x5b3a22)); // Theke
  baS.rect(-1.75, 1.22, 1.15, 2.2, 0x5b2a24, 0.014); for (const v of [1.3, 1.72]) { baS.box(-1.65, v - 0.03, 1.05, v, 0.055, { mat: 'wood', col: COL.wood }, [0, 1, 2, 4]); for (let i = 0; i < 11; i++) { const u = -1.55 + i * 0.245, c = [0x2f7d4a, 0x7d4527, 0xb8d9de, 0xe04a2f, 0x2f7d4a, 0xd89a2c][(i * 5 + (v > 1.5 ? 2 : 0)) % 6], h = rnd(0.2, 0.27); baS.rect(u - 0.045, v, u + 0.045, v + h * 0.62, c, 0.04); baS.rect(u - 0.018, v + h * 0.62, u + 0.018, v + h, c, 0.04); } }
  { const t = thing(28.9, F0 + 1.08, 23.15, 180); t(0, 0, 0, 0.12, 0.34, 0.12, deco(0xc8ced1)); t(0, 0.26, 0.1, 0.05, 0.05, 0.16, deco(0xc8ced1)); for (const u of [0.55, 1.2]) { const [X, Y, Z] = t.pt(u, 0, 0.1); O(X, Y, Z, 0.05, 0.06, 0.15, 5, deco(0xe2a53a)); O(X, Y + 0.15, Z, 0.065, 0.055, 0.04, 5, deco(CHALK)); } } // Zapfhahn und Halbe
  for (const x of [26.5, 30.1]) { rod([x, F0, 23.1], [x, F0 + 0.63, 23.1], 0.06, 5, { col: COL.dark }); O(x, F0 + 0.62, 23.1, 0.19, 0.19, 0.09, 7, hard(COL.red)); }
  B(30.6, F0, 22.9, 31.3, F0 + 1.5, 23.43, hard(INK)); { const g = face(30.95, F0, 22.9, 180); for (const [v, r] of [[0.42, 0.27], [1.05, 0.21]]) { g.spot(0, v, r, r, 9, 0x59646b, 0.013); g.spot(0, v, r * 0.72, r * 0.72, 8, 0x14181b, 0.026); g.spot(0, v, r * 0.26, r * 0.26, 6, 0x8b98a1, 0.039); } }
  for (const [x, y, c] of [[31.75, 0, COL.red], [31.75, 0.32, COL.red], [32.25, 0, COL.red]]) { B(x - 0.23, F0 + y, 23.02, x + 0.23, F0 + y + 0.31, 23.43, hard(c)); face(x, F0 + y, 23.02, 180).text('MALZ', 0, 0.16, 0.36, 0.2, '#f6f4ec'); }
  O(24.6, 2.1, 22.3, 0.09, 0.2, 0.11, 7, { ...T, mat: 'steel', col: 0xf2f6f7, cell: 2 }); O(24.6, 2.21, 22.3, 0.2, 0.09, 0.11, 7, { ...T, mat: 'steel', col: 0xf2f6f7, cell: 2 }); // Discokugel und ihre Lichtflecken
  for (let i = 0; i < 15; i++) { const f = i % 2 ? baN : baS, u = -5.4 + rnd(4.6), v = rnd(0.3, 2.1); f.spot(i % 2 ? u : -u, v, 0.12, 0.08, 5, [0x7fd6e0, 0xf6e3a8, 0xf08a72, 0xcfe0f0][i % 4], 0.014, { turn: rnd(90) }); }
  for (let i = 0; i < 12; i++) { const x = 25.6 + i * 0.52, c = [COL.red, CHALK, COL.teal, COL.yellow][i % 4]; face(x, 2.44, 21.75).poly([[-0.13, 0], [0, -0.26], [0.13, 0]], c, 0.006); }
  if (night) lamps.push({ x: 24.6, y: 1.98, z: 22.3, col: 0xffc4a0, power: 2.6, reach: 7 }, { x: 30.4, y: 2.1, z: 22.3, col: 0xffd49a, power: 1.8, reach: 6 });
  baN.text('ZUM LETZTEN HOPS', 0.6, 1.5, 3.6, 0.5, '#f4a81d'); B5.n.rect(1.75, 1.2, 4.55, 1.95, INK, 0.014); B5.n.rect(1.82, 1.27, 4.48, 1.88, 0x3b2a1c, 0.027); B5.n.text('ZUM LETZTEN HOPS', 2.95, 1.58, 2.1, 0.44, '#f4a81d', { d: 0.027 }); B5.n.poly([[4.05, 1.42], [4.38, 1.58], [4.05, 1.74]], COL.signal, 0.041);

  /* =============================================================== Baubüro */
  const BO = box(-34.5, -30.4), BB = box(-26.2, -26, 0, 1);
  { const f = BO.s, u = 5.1; f.rect(u - 0.5, 0.04, u + 0.5, 2.18, 0x55616a); f.box(u - 0.43, 0.06, u + 0.43, 2.11, 0.045, { col: COL.blue }); f.poly([[u - 0.27, 1.3], [u + 0.27, 1.3], [u + 0.27, 1.9], [u - 0.27, 1.9]], COL.glass, 0.058, { mat: 'glass' }); f.rect(u + 0.28, 0.98, u + 0.38, 1.05, 0xd5dadc, 0.058); f.rect(u - 0.33, 0.75, u + 0.33, 1.17, CHALK, 0.058); f.text('BIN HÜPFEN', u, 0.96, 0.6, 0.3, '#e04a2f', { d: 0.058 }); }
  B(-29.95, 0, -29.14, -28.85, 0.16, -28.5, { mat: 'grate', col: COL.steel, cell: 1.2 });
  for (const x of [-37.45, -34.25, -31.05]) { const f = face(x, H, -29.15); f.box(-1.0, 0.68, 1.0, 0.86, 0.058, { mat: 'wood', col: COL.wood }, [0, 1, 2, 4]); for (let i = 0; i < 7; i++) { const u = -0.87 + i * 0.29, v = 0.9 + rnd(0.06); f.spot(u, v, 0.12, 0.12, 4, 0x3f8f45, 0.064); f.spot(u, v + 0.06, 0.07, 0.07, 4, [COL.red, CHALK, COL.yellow][(i + Math.round(x) + 60) % 3], 0.077); } for (const s of [-1, 1]) f.rect(s * 0.98 - 0.045, 0.9, s * 0.98 + 0.045, 2.0, CHALK, 0.064); f.rect(-1.02, 1.96, 1.02, 2.06, CHALK, 0.066); }
  { const f = face(-34.5, H, -29.15), d = 0.064; f.spot(0.55, 1.1, 0.17, 0.2, 7, INK, d); f.spot(0.45, 1.36, 0.11, 0.1, 7, INK, d); for (const s of [-1, 1]) f.poly([[0.45 + s * 0.06 - 0.05, 1.42], [0.45 + s * 0.06 + 0.05, 1.42], [0.45 + s * 0.09, 1.55]], INK, d); f.line(0.7, 0.98, 0.95, 1.2, 0.05, INK, d); } // die Bürokatze
  // Klohäuschen in der toten Ecke neben der Rampe
  { const k = thing(-39.88, 0, -28.56); k(0, 0, 0, 1.12, 2.3, 1.12, hard(COL.teal, { cell: 1.2 })); for (const w of [0, 90, 180, 270]) k.face(Math.sin(w * RAD) * 0.56, 0, Math.cos(w * RAD) * 0.56, w).box(-0.6, 2.16, 0.6, 2.32, 0.04, { col: 0xdfe6e4 }, [0, 1, 2, 4]); k.face(0, 2.3, 0, 0, 90).rect(-0.6, -0.6, 0.6, 0.6, 0xdfe6e4, 0.02); rod(k.pt(0.4, 2.3, -0.38), k.pt(0.4, 2.75, -0.38), 0.06, 6, { col: 0xdfe6e4 });
    const f = k.face(0, 0, 0.56); f.rect(-0.46, 0.08, 0.46, 2.1, 0xdfe6e4); f.rect(-0.41, 0.12, 0.41, 2.05, shade(COL.teal, 1.12), 0.027); f.rect(-0.3, 1.42, 0.3, 1.66, COL.red, 0.041); f.text('BESETZT', 0, 1.54, 0.54, 0.2, '#f6f4ec', { d: 0.041 }); f.rect(0.28, 1.0, 0.36, 1.12, INK, 0.041); for (let i = 0; i < 4; i++) f.rect(-0.2, 1.8 + i * 0.05, 0.2, 1.825 + i * 0.05, INK, 0.041); f.spot(-0.02, 0.72, 0.11, 0.17, 7, 0xdfe6e4, 0.041); const g = k.face(0.56, 0, 0, 90); g.rect(-0.3, 1.8, 0.3, 1.95, INK); }
  // Pausenecke an den Kisten
  O(-32.55, 0, -23.35, 0.26, 0.2, 0.06, 7, deco(COL.dark)); rod([-32.55, 0.05, -23.35], [-32.55, 1.05, -23.35], 0.05, 5, { col: COL.steel }); O(-32.55, 1.05, -23.35, 0.42, 0.42, 0.06, 9, hard(CHALK, { cell: 1 }));
  { const t = thing(-32.55, 1.11, -23.35, 20); for (const [u, v, c] of [[0.2, 0.16, COL.blue]]) { const [X, Y, Z] = t.pt(u, 0, v); O(X, Y, Z, 0.045, 0.055, 0.1, 5, deco(c)); } const [X, Y, Z] = t.pt(-0.08, 0, -0.08); O(X, Y, Z, 0.07, 0.06, 0.3, 6, deco(0xc8ced1)); O(X, Y + 0.3, Z, 0.055, 0.04, 0.07, 6, deco(COL.red)); }
  barrel(-28.75, -23.05, COL.red);
  // Schwarzes Brett und das Schild für die Eltern
  { const f = BB.w; f.rect(-1.5, 0.95, 0.5, 2.15, 0x8a5b36); f.rect(-1.42, 1.03, 0.42, 2.07, 0xc9a06a, 0.026); for (const [u, v, w, h, c] of [[-1.12, 1.62, 0.42, 0.56, CHALK], [-0.62, 1.7, 0.36, 0.46, 0xbfe0e6], [-0.12, 1.55, 0.5, 0.7, 0x2f74b6], [-1.05, 1.18, 0.3, 0.22, 0xf0c9a0], [-0.55, 1.25, 0.44, 0.3, CHALK]]) f.rect(u - w / 2, v - h / 2, u + w / 2, v + h / 2, c, 0.039); for (const [a, b, c, d] of [[-0.3, 1.3, -0.16, 1.62], [-0.16, 1.62, 0.02, 1.42], [0.02, 1.42, 0.06, 1.82]]) f.line(a, b, c, d, 0.025, CHALK, 0.052); for (let i = 0; i < 4; i++) f.rect(-1.26, 1.45 + i * 0.09, -1.02 + rnd(0.06), 1.475 + i * 0.09, 0x59646b, 0.052); rust(f, 3.4, H, 1.2, 0.9, COL.blue); }
  { const f = BB.s; f.box(-0.95, 1.05, 0.95, 2.15, 0.04, { col: COL.signal }); f.rect(-0.88, 1.12, 0.88, 2.08, CHALK, 0.053); f.text('ELTERN HAFTEN', 0, 1.8, 1.62, 0.4, '#20262c', { d: 0.053 }); f.text('FÜR IHRE HASEN', 0, 1.4, 1.62, 0.4, '#20262c', { d: 0.053 }); latch(f, false); }
  { const f = BB.e; for (const [c, g, d] of [[INK, 0.09, 0.014], [COL.teal, 0, 0.028]]) for (const [u, v, a, b] of [[-0.9, 1.2, 1.15, 0.72], [0.55, 1.42, 1.2, 0.78], [1.75, 1.1, 0.95, 0.62]]) f.spot(u, v, a + g, b + g, 8, c, d); f.text('HOPS', 0.36, 1.24, 3.4, 1.2, '#fbfaf4', { d: 0.028, big: true }); for (const [u, l] of [[-0.5, 0.35], [1.2, 0.42]]) f.line(u, 0.62, u, 0.62 - l, 0.06, COL.teal, 0.021); }
  B(-24.93, 0, -23.7, -24.05, 0.9, -22.5, { mat: 'wood', col: COL.wood, cell: 1.3 }); for (const [f, w] of [[face(-24.05, 0, -23.1, 90), 0.55], [face(-24.49, 0, -22.5), 0.4]]) for (const v of [0.2, 0.5]) f.rect(-w, v, w, v + 0.1, 0x4a3522); // Palettenstapel
  // Antenne auf der Dachecke
  rod([-40.2, H * 2, -31.35], [-40.2, H * 2 + 2.6, -31.35], 0.04, 5, { col: COL.steel, cell: 4 }); for (const [h, l] of [[2.5, 0.45], [2.25, 0.6], [2.0, 0.75]]) B(-40.2 - l, H * 2 + h, -31.37, -40.2 + l, H * 2 + h + 0.03, -31.33, { ...T, mat: 'plain', col: COL.steel, cell: 4 });

  /* ========================================================== Sand und Silo */
  // Neun Seiten hat der Sandberg: Fläche k mit u nach rechts, v den Hang hinauf
  const dune = (k) => { const a = k * 40 * RAD; return face(36 + Math.cos(a) * 8.082, 0, -9 + Math.sin(a) * 8.082, 90 - k * 40, 90 - Math.atan(5.2 / 6.86) / RAD); };
  for (let k = 0; k < 9; k++) { const a = k * 40 * RAD, f = face(36 + Math.cos(a) * 8.082, 0, -9 + Math.sin(a) * 8.082, 90 - k * 40, 90), w = 2.94; f.poly([[-w, 0], [-w * 0.8, -rnd(0.4, 0.9)], [rnd(-0.6, 0.6), -rnd(0.5, 1.1)], [w * 0.8, -rnd(0.3, 0.9)], [w, 0]], SAND, 0.013, { cell: 5 }); }
  for (const [k, u0] of [[3, 0.6], [4, -0.9]]) { const f = dune(k); for (let i = 0; i < 3; i++) { const v = 0.7 + i * 1.7, u = u0 + Math.sin(i * 2.1) * 0.35; for (const s of [-1, 1]) f.spot(u + s * 0.16, v + 0.3, 0.09, 0.24, 5, SAND2, 0.014, { turn: -s * 8 }); f.spot(u + 0.1, v - 0.12, 0.08, 0.11, 5, SAND2); f.spot(u - 0.06, v - 0.36, 0.08, 0.11, 5, SAND2); } } // Hasenspuren
  // Sandburg am Pfosten vom Förderband, mit Wassergraben
  { const k = thing(37.82, 0, -19.26, 12), g = k.face(0, 0, 0, 0, 90), sand = (col = SAND) => ({ mat: 'sand', col, cell: 1.1 }); g.rect(-1.75, -1.75, 1.75, 1.75, SAND, 0.013); g.rect(-1.5, -1.5, 1.5, 1.5, 0x4fa3b8, 0.026); g.rect(-1.62, -0.28, -1.0, 0.28, COL.wood, 0.04);
    k(0, 0, 0, 2.2, 0.36, 2.2, sand()); const tower = (u, v, r, h, y = 0) => { const [X, Y, Z] = k.pt(u, y, v); O(X, Y, Z, r * 1.12, r, h, 6, sand(SAND3)); O(X, Y + h, Z, r * 1.2, r * 1.2, 0.1, 6, { ...sand(SAND2), decor: true }); return [X, Y + h + 0.1, Z]; };
    for (const [u, v, c] of [[-0.95, -0.95, COL.red], [0.95, -0.95, 0], [0.95, 0.95, COL.blue], [-0.95, 0.95, CHALK]]) { const q = tower(u, v, 0.27, 0.72); if (c) flag(...q, 0.5, 60, c); } tower(0, 0, 0.62, 0.64, 0.36);
    const w = k.face(-1.1, 0, 0, -90); w.poly([[-0.2, 0.02], [0.2, 0.02], [0.2, 0.2], [0, 0.31], [-0.2, 0.2]], 0x5b4326); for (const s of [-0.7, -0.45, 0.45, 0.7]) w.rect(s - 0.05, 0.14, s + 0.05, 0.27, 0x8a6a3a); }
  { const k = thing(35.55, 0, -18.55, -62); k(0, 0, 0, 0.07, 1.0, 0.05, deco(COL.wood)); k(0, 0.72, 0.04, 1.2, 0.44, 0.04, deco(COL.wood)); k.face(0, 0.94, 0.06).text('BAUSTOPP', 0, 0, 1.08, 0.36, '#20262c'); }
  O(36.15, 0, -20.6, 0.14, 0.19, 0.3, 7, deco(COL.red)); // Eimer
  // Schaufel und Schubkarre
  rod([33.6, 1.15, -15.3], [33.15, 2.65, -15.9], 0.03, 5, { col: COL.wood }); { const k = thing(33.05, 2.6, -16.03, 20); k(0, 0, 0, 0.3, 0.05, 0.06, deco(COL.dark)); }
  { const k = thing(31.35, 0, -0.95, 30), P = (u, h, v) => k.pt(u, h, v); prism([[-0.3, 0.8, -0.55], [0.3, 0.8, -0.55], [0.3, 0.8, 0.5], [-0.3, 0.8, 0.5]].map((q) => P(...q)), [[-0.18, 0.4, -0.25], [0.18, 0.4, -0.25], [0.18, 0.4, 0.3], [-0.18, 0.4, 0.3]].map((q) => P(...q)), hard(COL.teal, { foot: 'metal' }));
    k(0, 0.8, -0.02, 0.5, 0.07, 0.85, { ...deco(SAND), mat: 'sand' }); rod(P(-0.05, 0.22, -0.72), P(0.05, 0.22, -0.72), 0.22, 8, { col: COL.dark }); for (const s of [-1, 1]) { rod(P(s * 0.06, 0.22, -0.72), P(s * 0.27, 0.66, 1.0), 0.025, 4, { col: COL.dark }); rod(P(s * 0.2, 0, 0.42), P(s * 0.2, 0.45, 0.3), 0.025, 4, { col: COL.dark }); } }
  // Förderband: Gurt mit Sand, Wangen, Rollen, Streben
  { const a = [36, 4.95, -9.6], b = [38.6, 10.85, -23.4], d = b.map((v, i) => v - a[i]), L = Math.hypot(...d), w = d.map((v) => v / L), sl = Math.hypot(w[0], w[2]), s = [-w[2] / sl, 0, w[0] / sl], n = [s[1] * w[2] - s[2] * w[1], s[2] * w[0] - s[0] * w[2], s[0] * w[1] - s[1] * w[0]];
    const yaw = Math.atan2(n[0], n[2]) / RAD, tilt = Math.asin(n[1]) / RAD, f = face(a[0] + n[0] * 0.15, a[1] + n[1] * 0.15, a[2] + n[2] * 0.15, yaw, tilt), up = f.at(0, 1)[1] > f.at(0, 0)[1] ? 1 : -1, at = (t, u, h) => a.map((v, i) => v + w[i] * t + s[i] * u + n[i] * h);
    const strip = (u0, u1, t0, t1, col, h, o) => f.rect(u0, Math.min(t0 * up, t1 * up), u1, Math.max(t0 * up, t1 * up), col, h, { cell: 4, ...o });
    strip(-0.6, 0.6, 0.6, L - 0.1, 0x3b444b, 0.013); strip(-0.2, 0.24, 0.6, 9.4, SAND, 0.026); strip(-0.12, 0.1, 9.4, 12.6, SAND, 0.026);
    for (let t = 2; t < L - 0.5; t += 2.1) for (const m of [-1, 1]) f.line(m * 0.58, t * up, m * 0.26, (t + 0.3) * up, 0.07, 0x6d7a82, 0.04);
    for (const m of [-1, 1]) rod(at(0.7, m * 0.79, -0.05), at(L - 0.15, m * 0.79, -0.05), 0.12, 4, { col: COL.signal, cell: 5 });
    for (let t = 1.8; t < L; t += 2.9) rod(at(t, -0.7, -0.27), at(t, 0.7, -0.27), 0.11, 5, { col: COL.steel });
    for (const t of [0.35, 0.7]) { const x = 36 + 2.6 * t, z = -9.6 - 13.8 * t, h = 4.75 + 5.9 * t; for (const m of [-1, 1]) rod([x, h - 1.5, z], at(t * L + m * 1.5, 0, -0.15), 0.07, 4, { col: COL.dark }); }
    { const k = thing(36.72, 2.75, -14.52, -115); k(0, 0, 0, 1.5, 0.6, 0.05, deco(COL.signal)); k.face(0, 0.3, 0.027).text('KEIN LIFT', 0, 0, 1.35, 0.48, '#20262c'); } }

  // Silo: Leiter, Füllstand, Auslauf, Schaltschrank
  { const wall = (deg) => face(39 + Math.cos(deg * RAD) * 3.67, 0, -27 + Math.sin(deg * RAD) * 3.67, 90 - deg), band = (y, h, col) => { const v = (r) => Array.from({ length: 12 }, (_, i) => { const q = (i + 0.5) / 12 * 2 * Math.PI; return [39 + Math.cos(q) * r, 0, -27 + Math.sin(q) * r]; }); const lo = v(3.85).map((p) => [p[0], y, p[2]]), hi = lo.map((p) => [p[0], y + h, p[2]]); only(prism(hi, lo, { ...T, mat: 'plain', col, cell: 3 }), sides(12)); };
    band(9.6, 0.5, COL.red);
    const l = wall(150); for (const s of [-1, 1]) l.box(s * 0.24 - 0.03, 0.3, s * 0.24 + 0.03, 10.98, 0.055, { col: COL.dark, cell: 6 }, [0, 1, 3, 5]); for (let v = 0.55; v < 10.9; v += 0.55) l.rect(-0.23, v, 0.23, v + 0.05, COL.dark, 0.04);
    const g = wall(120); g.rect(-0.36, 1.3, 0.36, 8.7, CHALK); g.rect(-0.28, 1.38, 0.28, 8.62, 0x39444c, 0.027); g.rect(-0.28, 1.38, 0.28, 5.6, SAND, 0.04); g.poly([[-0.28, 5.6], [0.28, 5.6], [0.02, 5.85]], SAND, 0.04); for (let i = 1; i < 6; i++) g.rect(0.06, 1.38 + i * 1.2, 0.28, 1.44 + i * 1.2, INK, 0.053);
    const p = wall(180); p.text('KEIN ZUCKER', 0, 6.5, 1.8, 0.46, '#20262c'); for (const deg of [0, 60, 270]) wall(deg).text('SAND', 0, 7.6, 1.9, 0.9, '#e04a2f');
    const m = wall(330); m.spot(0, 1.5, 0.55, 0.55, 10, 0x59646b); m.spot(0, 1.5, 0.46, 0.46, 10, 0xb9c2c6, 0.027); for (const t of [35, 125]) m.line(-0.3 * Math.cos(t * RAD), 1.5 - 0.3 * Math.sin(t * RAD), 0.3 * Math.cos(t * RAD), 1.5 + 0.3 * Math.sin(t * RAD), 0.07, COL.red, 0.04 + t / 8000); p.box(-0.25, 1.15, 0.25, 1.7, 0.055, { col: COL.dark }); }
  B(34.98, 1.2, -27.22, 35.34, 1.64, -26.78, hard(COL.dark)); O(34.75, 0, -27, 0.95, 0.12, 0.5, 7, { mat: 'sand', col: SAND, cell: 1.5 });
  { const f = face(39, 0, -27 + 3.67); f.box(-0.45, 0.35, 0.45, 1.75, 0.045, { col: 0x9fb0ab }); f.rect(-0.01, 0.42, 0.01, 1.68, INK, 0.058); f.poly([[-0.33, 1.0], [-0.09, 1.0], [-0.21, 1.22]], COL.signal, 0.058); for (const [u, c] of [[0.14, COL.red], [0.3, 0x3f9d4f]]) f.spot(u, 1.45, 0.055, 0.055, 6, c, 0.058); f.rect(0.1, 0.6, 0.34, 1.1, 0x55616a, 0.058); }
  barrel(36.1, -24.1, COL.blue);
  // Die Container drumherum
  const E1 = box(28.2, -27, 0, 1), E2 = box(30, 3.4, 0, 0, 6), E3 = box(44.2, 2, 0, 1), E4 = box(44.2, 15.6, 0, 1, 6);
  for (const f of [E1.s, E3.s, E4.n]) latch(f); corners(E1.w, 12); hazard(E1.w, -3.6, 1.45, 0.42, COL.red); rust(E1.w, 1.2, H, 1.5, 1.1, COL.teal); hazard(E4.w, 1.6, 1.5, 0.4, 0xf07a24, 1); rust(E4.w, -1.2, H, 1.1, 0.9, COL.red); rust(E1.e, -2, H, 1.4, 1.0, COL.teal);
  E2.s.text('OBEN', 0, 1.45, 2.6, 1.0, '#e04a2f', { flip: true }); for (const u of [-1.9, 1.9]) { E2.s.rect(u - 0.09, 1.3, u + 0.09, 1.95, COL.red); E2.s.poly([[u - 0.32, 1.3], [u, 0.86], [u + 0.32, 1.3]], COL.red); } rust(E2.n, 0.8, H, 1.2, 1.0, COL.white); hazard(E2.n, -1.7, 1.4, 0.4, COL.blue, 2, CHALK);

  /* =================================================== Werbetafeln und Masten */
  for (const [x, z, ax, y0, y1] of [[25.775, -9, 1, 2.4, 6.2], [-31.5, 7.775, 0, 2.6, 6.4], [-36.425, -14, 1, 2.4, 6.2]]) {
    const L = ax ? 12 : 11, h = y1 - y0;
    for (const s of [1, -1]) { const f = face(x + (ax ? s * 0.1749 : 0), y0, z + (ax ? 0 : s * 0.1749), (ax ? 90 : 0) + (s > 0 ? 0 : 180)), w = L / 2; for (const [a, b, c, d] of [[-w, 0, w, 0.12], [-w, h - 0.12, w, h], [-w, 0.12, -w + 0.12, h - 0.12], [w - 0.12, 0.12, w, h - 0.12]]) f.rect(a, b, c, d, COL.blue, 0.014, { cell: 6 }); for (let i = 0; i < 6; i++) f.spot(-w + 0.4 + i * (L - 0.8) / 5, h - 0.11, 0.1, 0.1, 4, 0xffe2b4, 0.03, { mat: 'lamp' }); }
    for (const t of [-0.36, 0.36]) { const px = ax ? x : x + L * t, pz = ax ? z + L * t : z; B(px - 0.34, 0, pz - 0.34, px + 0.34, 0.3, pz + 0.34, { mat: 'concrete', col: 0xd9d5c9, cell: 1.4 }); }
  }
  for (const [x, z] of [[-24.6, 12.4], [24.6, 12.4], [-41.6, -6], [42.4, -14.5]]) {
    B(x - 0.42, 0, z - 0.42, x + 0.42, 0.34, z + 0.42, { mat: 'concrete', col: 0xd9d5c9, cell: 1.4 });
    for (const yaw of [0, 90, 180, 270]) face(x + Math.sin(yaw * RAD) * 0.13, 0, z + Math.cos(yaw * RAD) * 0.13, yaw).rect(-0.13, 1.0, 0.13, 2.05, COL.signal, 0.014, { mat: 'hazard' });
  }
}
