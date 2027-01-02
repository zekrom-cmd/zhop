// „Gipfelstation“: ein kleines, durchgeknalltes Skigebiet kurz vor Sonnenuntergang, hoch über den Wolken.
// x nach Osten, z nach Süden. Norden ist oben (Plateau y = 14), Süden unten (Talstation und See, y = 0), dazwischen die Terrasse mit der Hütte (y = 7).
//
// Runde (Speed-Linie): Skischanze -> Flug über die Piste -> See -> Schneekanone -> Gletscherwand (Surfen) -> Eisspalte (Walljumps) -> Wandlauf durch die
// Bergstation -> Siegerpodeste (Hops) -> Schneekanone -> Schanze. Westrunde: Halfpipe -> Schneewehe -> Hüttendach -> Talstation -> Gondeln (Haken) -> Bergstation.
import { createMapKit, MOVE, ringsAt } from './kit.js';

const P = (z) => 7 - z * 7 / 24;           // Hauptpiste: 14 m bei z = -24, 0 m bei z = 24, rund 16 Grad
const G = (z) => 14 - (z + 24) * 6 / 38;   // Oberseite des Gletschers: 14 m bei z = -24, 8 m bei z = 14
const LOW = -26, TILT = Math.atan(7 / 24) * 180 / Math.PI; // Unterkante des Geländes (unter den Wolken), Neigung der Piste in Grad

// Skisprungschanze: eigenes Koordinatensystem. s = Meter in Flugrichtung ab Tischkante, u = Meter nach rechts
const TURN = 40 * Math.PI / 180, TX = -18, TZ = -12, DX = Math.sin(TURN), DZ = Math.cos(TURN);
const J = (u, y, s) => [TX + DX * s - DZ * u, y, TZ + DZ * s + DX * u];
const INRUN = (() => { // Profil des Anlaufs: Steilstück 36 Grad, Rundung, Tisch 21 Grad nach oben
  const q = [[0, 15.8]], t = (g) => Math.tan(g * Math.PI / 180), top = 25; let s = -3.4, y = 15.8 - t(21) * 3.4; q.unshift([s, y]);
  for (let i = 0; i < 6; i++) { s -= 1.5; y += t(-21 + 57 * (i + 0.5) / 6) * 1.5; q.unshift([s, y]); }
  s -= (top - y) / t(36); q.unshift([s, top]); return q;
})(), SOFF = INRUN[0][0]; // hier beginnt die Schräge, dahinter liegt die Plattform

export function buildMap() {
  const k = createMapKit(11), { B, R, X, O, put, beam, hull, blob, chute, text, clip, skywall, spawn, rnd } = k;
  const C = {
    snow: 0xdfe6ee, piste: 0xc6d3e4, ice: 0xa9d0e6, cave: 0x86b8dc, stone: 0x77708a, wood: 0xa9764a, plank: 0xbb8c56, log: 0x9a5f34, red: 0xc8352e, navy: 0x24406e, blue: 0x2f6fb5,
    teal: 0x1f7f86, green: 0x2f7d5b, pink: 0xe0569b, gold: 0xe9ae2c, cream: 0xe2d5ba, white: 0xe4e4e0, dark: 0x2c343b, black: 0x1d2226, steel: 0x8b98a1, orange: 0xe8701e, lime: 0x86b83c, violet: 0x7a4fc4, warm: 0xffb45a,
  };

  /* ================================================================ Helfer */
  const paint = (col, o) => ({ mat: 'plain', col, cell: 1.8, ...o }), deco = (col, o) => ({ decor: true, mat: 'plain', col, cell: 4.2, ...o }), dim = (c, f) => [16, 8, 0].reduce((s, b) => s + (Math.round(((c >> b) & 255) * f) << b), 0), glow = (col, o) => ({ decor: true, mat: 'neon', col: dim(col, 0.8), cell: 3, ...o }); // Leuchtfarben etwas dunkler, sonst brennen sie weiß aus
  const SNOW = { mat: 'snow', col: C.snow, foot: 'sand', cell: 2.45 }, ICE = { mat: 'ice', col: C.ice, foot: 'stone', cell: 2.1 }, WOOD = { mat: 'wood', col: C.wood, foot: 'wood', cell: 1.8 }, LOG = { mat: 'logs', col: C.log, foot: 'wood', cell: 1.8 };
  const snow = (o) => ({ decor: true, mat: 'snow', col: 0xe8eef5, cell: 3, ...o });
  // Seitenflächen mit anderer Oberfläche (und oben, wenn gewünscht)
  const sides = (b, side, top = null) => { b.mats = b.normals.map((n) => (Math.abs(n[1]) < 0.5 ? side : n[1] > 0 ? top : null)); return b; };
  // Eigenes Koordinatensystem für ein Ding: p(u, h, v, Breite, Höhe, Tiefe, Optik), h ist die Unterkante. slope: das Ding liegt schräg auf der Piste
  const thing = (x, y, z, deg = 0, slope = 0) => {
    const a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), e = slope * Math.PI / 180, ce = Math.cos(e), se = Math.sin(e);
    const U = [c, s * se, -s * ce], N = [0, ce, se], V = [s, -c * se, c * ce], pt = (u, h, v) => [x + U[0] * u + N[0] * h + V[0] * v, y + U[1] * u + N[1] * h + V[1] * v, z + U[2] * u + N[2] * h + V[2] * v];
    const p = (u, h, v, su, sh, sv, o) => put([h, h + sh].flatMap((q) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => pt(u + i * su / 2, q, v + j * sv / 2))), k.BOX, { dir: deg, ...o });
    p.pt = pt; p.text = (t, u, h, v, turn, w, l, ink) => { const [X1, Y1, Z1] = pt(u, h, v); text(t, X1, Y1, Z1, deg + turn, w, l, ink); };
    p.hull = (pts, o) => hull(pts.map((q) => pt(...q)), o);
    return p;
  };
  // Runder Körper zwischen zwei Punkten, z. B. Rohre und Kanonen
  const cyl = (a, b, ra, rb, n, o) => {
    const d = [0, 1, 2].map((i) => b[i] - a[i]), l = Math.hypot(...d), t = d.map((v) => v / l), h = Math.abs(t[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    const cr = (p, q) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]]; let s = cr(t, h); const m = Math.hypot(...s); s = s.map((v) => v / m); const w = cr(s, t);
    const v = [[a, ra], [b, rb]].flatMap(([p, r]) => Array.from({ length: n }, (_, i) => { const g = (i + 0.5) / n * 6.28319; return [0, 1, 2].map((j) => p[j] + (s[j] * Math.cos(g) + w[j] * Math.sin(g)) * r); }));
    return put(v, [Array.from({ length: n }, (_, i) => i), Array.from({ length: n }, (_, i) => n + i), ...Array.from({ length: n }, (_, i) => [i, (i + 1) % n, n + (i + 1) % n, n + i])], o);
  };
  const ball = (x, y, z, r, o, { n = 10, sy = 1 } = {}) => hull([[-1, 0], [-0.64, 0.77], [-0.12, 0.99], [0.42, 0.91], [0.82, 0.57], [1, 0]].flatMap(([h, w]) => (w ? Array.from({ length: n }, (_, i) => { const a = (i + 0.5) / n * 6.28319; return [x + Math.cos(a) * w * r, y + h * r * sy, z + Math.sin(a) * w * r]; }) : [[x, y + h * r * sy, z]])), { cell: 2.4, ...o });
  // Dünner Aufleger, auch auf schrägem Boden. pts = [[x, z], ...], y = Zahl oder Funktion von z
  const tape = (pts, y, { h = 0.018, ...o } = {}) => { const at = (z) => (typeof y === 'function' ? y(z) : y); return put([...pts.map(([x, z]) => [x, at(z) + h, z]), ...pts.map(([x, z]) => [x, at(z) - 0.05, z])], [pts.map((_, i) => i)], { decor: true, thin: true, mat: 'paint', col: C.red, cell: 3, ...o }); }; // nur die Oberseite, die Ränder sieht niemand
  const stripe = (x0, z0, x1, z1, w, y, o) => { const l = Math.hypot(x1 - x0, z1 - z0), a = (z1 - z0) / l * w / 2, b = (x1 - x0) / l * w / 2; return tape([[x0 + a, z0 - b], [x0 - a, z0 + b], [x1 - a, z1 + b], [x1 + a, z1 - b]], y, o); };
  // Gewalzter Weg mit Gehrungen an den Knicken
  const path = (p, w, y, o) => { const n = p.map((q, i) => { const a = p[Math.max(0, i - 1)], b = p[Math.min(p.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(b[1] - a[1]) / l * w / 2, -(b[0] - a[0]) / l * w / 2]; }); for (let i = 0; i + 1 < p.length; i++) { const [a, b, c, d] = [p[i], p[i + 1], n[i], n[i + 1]]; tape([[a[0] + c[0], a[1] + c[1]], [a[0] - c[0], a[1] - c[1]], [b[0] - d[0], b[1] - d[1]], [b[0] + d[0], b[1] + d[1]]], y, { mat: 'snow', col: C.piste, cell: 5, ...o }); } };
  // Winkel auf dem Boden, Spitze nach Süden (d > 0) oder Norden (d < 0)
  const chevron = (x, z, w, d, t, y, o) => { for (const s of [-1, 1]) tape([[x + s * w, z], [x, z + d], [x, z + d + t], [x + s * w, z + t]], y, o); };
  // Wand mit Öffnungen. axis 'x': läuft entlang x, steht auf z = p..p+t. holes: [[von, bis, unten, oben], ...]
  const wall = (axis, p, t, a, b, y0, y1, holes, o) => {
    const box = (u0, u1, v0, v1) => u1 - u0 > 0.01 && v1 - v0 > 0.01 && (axis === 'x' ? B(u0, v0, p, u1, v1, p + t, o) : B(p, v0, u0, p + t, v1, u1, o)); let at = a;
    for (const [h0, h1, lo, hi] of [...holes].sort((m, n) => m[0] - n[0])) { box(at, h0, y0, y1); box(h0, h1, y0, lo); box(h0, h1, hi, y1); at = h1; }
    box(at, b, y0, y1);
  };
  const holed = (x0, z0, x1, z1, y0, y1, [a, c, b, d], o) => { B(x0, y0, z0, x1, y1, c, o); B(x0, y0, d, x1, y1, z1, o); B(x0, y0, c, a, y1, d, o); B(b, y0, c, x1, y1, d, o); };
  // Schild: yaw 0 = lesbar von Süden, 90 = von Osten. Mit Pfosten steht es frei und ist beidseitig beschriftet
  const sign = (x, y, z, yaw, w, h, lines, { up = 1.1, col = C.navy, ink = '#f6f4ec', post = true, both = post, o } = {}) => {
    const p = thing(x, y, z, yaw), n = lines.length; p(0, up, 0, w, h, 0.09, post ? paint(col, { cell: 4.2, foot: 'wood', ...o }) : deco(col, o)); // frei stehende Tafeln halten Schüsse auf
    if (post) for (const u of [-w * 0.36, w * 0.36]) p(u, 0.01, 0, 0.08, up + 0.04, 0.06, deco(C.plank)); // unten nie im Boden, sonst backt das Licht dort schwarz
    lines.forEach((t, i) => { for (const s of both ? [1, -1] : [1]) p.text(t, 0, up + h - (i + 0.5) * h / n, 0.05 * s, s > 0 ? 0 : 180, w * 0.92, h / n * 0.8, ink); });
    return p;
  };
  // Draht: dreieckig und ohne Enden, spart Ecken
  const wire = (a, b, r, o) => { const d = [0, 1, 2].map((i) => b[i] - a[i]), l = Math.hypot(d[0], d[2]) || 1, s = [-d[2] / l * r, d[0] / l * r], q = (p) => [[p[0] + s[0], p[1] - r * 0.6, p[2] + s[1]], [p[0] - s[0], p[1] - r * 0.6, p[2] - s[1]], [p[0], p[1] + r, p[2]]]; return put([...q(a), ...q(b)], [[0, 1, 4, 3], [1, 2, 5, 4], [2, 0, 3, 5]], deco(C.black, { thin: true, cell: 60, ...o })); };
  // Lichterkette mit Durchhang
  const BULBS = [0xffb03a, 0xff5a4a, 0x4fd08a, 0x4aa8ff, 0xff6fb4];
  const lights = (a, b, sag, n, cols = BULBS) => {
    const at = (t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t], m = Math.max(3, Math.round(n / 3));
    for (let i = 0; i < m; i++) wire(at(i / m), at((i + 1) / m), 0.024);
    for (let i = 0; i < n; i++) { const [x, y, z] = at((i + 0.5) / n); put([[x - 0.1, y - 0.02, z - 0.06], [x + 0.1, y - 0.02, z - 0.06], [x, y - 0.02, z + 0.12], [x, y - 0.24, z]], [[0, 1, 2], [0, 1, 3], [1, 2, 3], [2, 0, 3]], glow(cols[i % cols.length], { thin: true })); }
  };
  const lampAt = (x, y, z, col = 0xffc27a, power = 5, reach = 12) => k.lamps.push({ x, y, z, col, power, reach });
  // Tanne: Stamm und Kronen fest (Spitzen zu steil zum Stehen), nur die Schneekappen sind Optik
  const fir = (x, y, z, h = 7, o = {}) => {
    const cone = (yy, r, ch, a0, q) => put([[x, yy + ch, z], ...Array.from({ length: 6 }, (_, i) => [x + Math.cos(a0 + i * 1.0472) * r, yy, z + Math.sin(a0 + i * 1.0472) * r])], [[1, 2, 3, 4, 5, 6], ...[1, 2, 3, 4, 5, 6].map((i) => [0, i, i % 6 + 1])], q);
    const spitz = (b) => { if (!b.decor) b.hull = b.hull.filter((_, i, H) => H[i - i % 4 + 1] < 0.9); return b; }; // ohne waagerechte Deckebene: Auf der Spitze rutscht man ab, statt auf einem Punkt zu stehen
    O(x, y + 0.01 - (o.sink ?? 0), z, h * 0.04 + 0.08, h * 0.03 + 0.06, h * 0.3 + (o.sink ?? 0), 6, { mat: 'bark', col: 0x6b4d36, foot: 'wood', cell: 4, decor: !!o.deco });
    const g = o.col ?? [0x2c6a55, 0x33785a, 0x245c4e][Math.floor(rnd(2.99))];
    for (const [a, r, c] of [[0.13, 0.27, 0.44], [0.40, 0.205, 0.36], [0.66, 0.14, 0.34]]) { const t = rnd(6.28); spitz(cone(y + a * h, r * h, c * h, t, o.deco ? deco(g, { cell: 9 }) : paint(g, { cell: 9, foot: 'wood' }))); cone(y + (a + c * 0.5) * h, r * h * 0.56, c * h * 0.515, t, snow({ cell: 9 })); }
  };
  // Holzzaun, nur Optik
  const strut = (a, b, w, h, o, t = 0.24) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), q = (f) => [0, 1, 2].map((i) => a[i] + (b[i] - a[i]) * f); return beam(q(t / l), q(1 - t / l), w, h, o); }; // endet kurz vor den Pfosten, sonst backt das Licht die Enden schwarz
  const fence = (a, b, n, col = C.plank, side = -0.105) => { const at = (t, h) => [0, 1, 2].map((i) => a[i] + (b[i] - a[i]) * t + (i === 1 ? h : 0)); for (let i = 0; i <= n; i++) { const [x, y, z] = at(i / n, 0); B(x - 0.07, y + (a[1] === b[1] ? 0.01 : -0.06), z - 0.07, x + 0.07, y + 1.12, z + 0.07, deco(col)); } const l = Math.hypot(b[0] - a[0], b[2] - a[2]), out = (p) => [p[0] - (b[2] - a[2]) / l * side, p[1], p[2] + (b[0] - a[0]) / l * side]; for (const h of [0.45, 0.88]) beam(out(at(0, h)), out(at(1, h)), 0.07, 0.14, deco(col, { cell: 6 })); };
  // Erleuchtetes Fenster auf einer Wand, y = Unterkante
  const pane = (x, y, z, yaw, w, h, { col = C.red, lit = C.warm, shutter = true, ledge = true } = {}) => {
    const p = thing(x, y, z, yaw); p(0, 0, 0.03, w, h, 0.06, glow(lit)); p(0, 0, 0.055, 0.07, h, 0.07, deco(C.white)); p(0, h * 0.52, 0.055, w, 0.07, 0.07, deco(C.white));
    if (ledge) { p(0, -0.1, 0.12, w + 0.3, 0.1, 0.24, deco(C.white)); p(0, 0, 0.13, w + 0.2, 0.07, 0.2, snow()); p(0, h, 0.08, w + 0.24, 0.1, 0.16, deco(C.white)); }
    if (shutter) for (const s of [-1, 1]) p(s * (w / 2 + 0.27), -0.02, 0.04, 0.46, h + 0.06, 0.07, deco(col));
  };
  // Ein Paar Ski, steckt im Schnee
  const skis = (x, y, z, deg, col, lean = 0.12) => { const p = thing(x, y, z, deg); for (const s of [-1, 1]) { p.hull([[-0.06, -0.3, 0], [0.06, -0.3, 0], [-0.06, 1.62, lean], [0.06, 1.62, lean], [-0.06, -0.3, 0.035], [0.06, -0.3, 0.035], [-0.03, 1.86, lean + 0.12], [0.03, 1.86, lean + 0.12]].map(([a, b, c]) => [a + s * 0.09, b, c]), deco(col)); wire(p.pt(s * 0.4, -0.2, 0.1), p.pt(s * 0.3, 1.2, 0.02), 0.022); } };
  // Eiszapfen an einer Dachkante
  const icicles = (a, b, n, len = 0.7) => { for (let i = 0; i < n; i++) { const t = (i + 0.2 + rnd(0.6)) / n, l = len * rnd(0.4, 1.1), [x, y, z] = [0, 1, 2].map((j) => a[j] + (b[j] - a[j]) * t); put([[x - 0.09, y, z - 0.06], [x + 0.09, y, z - 0.06], [x, y, z + 0.09], [x, y - l, z]], [[0, 1, 2], [0, 1, 3], [1, 2, 3], [2, 0, 3]], { decor: true, thin: true, mat: 'plain', col: 0xcfeaf6, cell: 9 }); } };
  // Kristalle, leuchten von innen
  const crystal = (x, y, z, s, col = 0x49b8ff, n = 4) => { for (let i = 0; i < n; i++) { const a = rnd(6.28), l = s * rnd(0.65, 1.2), t = i ? rnd(0.3, 0.75) : 0.1, dx = Math.cos(a) * t, dz = Math.sin(a) * t, r = s * rnd(0.13, 0.21), g = rnd(1.5), q = (h, w) => Array.from({ length: 4 }, (_, j) => [x + dx * (h + s * 0.12) + Math.cos(g + j * 1.571) * w, y - 0.15 + h, z + dz * (h + s * 0.12) + Math.sin(g + j * 1.571) * w]); hull([...q(0, r * 0.8), ...q(l * 0.72, r), [x + dx * (l + s * 0.12), y - 0.15 + l, z + dz * (l + s * 0.12)]], glow(col, { cell: 9 })); } };
  // Schneekanone mit Sprungplatte. (dx, dz) = Blickrichtung des Rohrs
  const cannon = (x, y, z, h, to, col = C.gold) => {
    k.pad(x, y, z, h, to); const l = to ? Math.hypot(to[0] - x, to[2] - z) : 0, [dx, dz] = to && l > 1 ? [(to[0] - x) / l, (to[2] - z) / l] : [0, -1], q = (d, u, s = 0) => [x + dx * d - dz * s, y + u, z + dz * d + dx * s];
    cyl(q(-2.7, 1.1), q(-1.25, 1.85), 0.62, 0.8, 9, paint(col, { foot: 'metal' })); cyl(q(-1.46, 1.743), q(-1.21, 1.87), 0.88, 0.88, 9, deco(C.navy)); cyl(q(-1.22, 1.865), q(-1.17, 1.89), 0.7, 0.7, 9, glow(0x9fe4ff)); cyl(q(-2.95, 0.97), q(-2.7, 1.1), 0.4, 0.62, 9, deco(C.navy));
    for (const s of [-1, 1]) { beam(q(-2, 1.2, s * 0.75), q(-2, -0.2, s * 0.95), 0.16, 0.16, deco(C.dark)); beam(q(-2.8, 0.05, s * 0.95), q(-1.4, 0.05, s * 0.95), 0.22, 0.16, deco(C.dark)); } beam(q(-2, 0.15, -0.95), q(-2, 0.15, 0.95), 0.14, 0.14, deco(C.dark));
  };
  // Pfeile in Laufrichtung (dx, dz), auch auf schrägen Wänden
  const pointed = (b, dx, dz, glowing = false) => { const f = glowing ? 'glowArrow' : 'arrow'; b.dir = Math.atan2(-dz, dx) * 180 / Math.PI; b.mats = b.normals.map((n) => { if (n[1] > 0.95) return glowing ? f : null; if (Math.abs(n[1]) > 0.5) return null; const s = n[2] * dx - n[0] * dz; return s > 0.5 ? f : s < -0.5 ? f + 'Back' : null; }); return b; };
  // Schubfeld, das auf dem Hang liegt (höchstens 3,8 m lang, sonst löst es am Hang nicht überall aus)
  const push = (x0, z0, x1, z1, add) => { const m = (z0 + z1) / 2; k.boosts.push({ x0, z0, x1, z1, y: P(m), vx: 0, vy: 0, vz: -add }); pointed(tape([[x0, z0], [x1, z0], [x1, z1], [x0, z1]], P, { h: 0.04, mat: 'plain', col: MOVE.goal, cell: 1.6 }), 0, -1, true); };
  const RUN = { mat: 'plain', col: MOVE.wallrun, foot: 'metal', cell: 1.6 }, HOOK = { mat: 'plain', col: MOVE.hook, foot: 'metal', cell: 3 };

  /* ================================================================ Gelände */
  // Vieleck von oben, Punkte [x, z, y], reicht bis zur Unterkante. Senkrechte Seiten sehen wie Fels unter Schnee aus
  const land = (pts, o = {}) => { const { base = LOW, side = 'rock', ...q } = o; return sides(hull([...pts.map(([x, z, y]) => [x, y, z]), ...pts.map(([x, z]) => [x, base, z])], { ...SNOW, ...q }), side); };
  const field = (x0, z0, x1, z1, y, o) => { const h = typeof y === 'function' ? y : () => y; return land([[x0, z0, h(z0)], [x1, z0, h(z0)], [x1, z1, h(z1)], [x0, z1, h(z1)]], o); };

  field(-50, -40, 50, -24, 14);                                   // Plateau
  field(-39.6, -24, 17, 0, P);                                    // obere Piste
  land([[-20, 0, 7], [17, 0, 7], [17, 24, 0], [-10, 24, 0]]);     // untere Piste
  land([[-20, 0, 7], [-20, 10.5, 7], [-15.625, 10.5, P(10.5)]]);  // Böschung der Terrasse nach Osten, dazwischen der Tunnelausgang
  land([[-20, 13.5, 7], [-20, 16, 7], [-10, 28, 0], [-10, 24, 0], [-14.375, 13.5, P(13.5)]]);
  land([[-20, 10.5, 3], [-20, 13.5, 3], [-14.375, 13.5, P(13.5)]]); land([[-20, 10.5, 3], [-14.375, 13.5, P(13.5)], [-15.625, 10.5, P(10.5)]]);
  land([[-28, 16, 7], [-20, 16, 7], [-10, 28, 0], [-28, 28, 0]]); // Rodelhang
  land([[-46, 20, 3], [-28, 20, 3], [-28, 28, 0], [-46, 28, 0]]); // vor dem Skikeller
  field(-50, 28, -10, 40, 0);                                     // Tal im Westen
  B(-50.5, -27, -42, 50.5, 13.85, -39.95, { decor: true, ...SNOW, cell: 50 }); // verdeckt die Nordkante unter dem Plateau
  // Terrasse mit Keller und Tunnel
  field(-50, 0, -20, 8, 7); field(-50, 8, -46, 20, 7); field(-30, 8, -20, 10.5, 7); field(-32, 8, -30, 10.5, 6.6); field(-30, 13.5, -28, 19, 7); field(-32, 13.5, -30, 19, 6.6); field(-32, 19, -28, 20, 6.7); field(-28, 13.5, -20, 16, 7);
  B(-30, 6.4, 10.5, -20, 7, 13.5, SNOW); B(-32, 6.4, 10.5, -30, 6.6, 13.5, SNOW); B(-32, LOW, 10.5, -20, 3, 13.5, { ...SNOW, mat: 'concrete', col: 0x8f8a92 });
  B(-46, LOW, 8, -32, 3, 20, { mat: 'concrete', col: 0xb4adb6, cell: 1.9 });

  // See: Eis liegt 0,3 m tiefer, rundum ein flaches Ufer
  const lake = [[5, 25.6], [35.5, 25.6], [39, 29], [39, 34], [35.6, 37.4], [5.4, 37.4], [2, 34], [2, 29]], shift = (p, d) => p.map((_, i) => { // Vieleck parallel nach außen schieben
    const a = p[(i + p.length - 1) % p.length], b = p[i], c = p[(i + 1) % p.length], n = (u, v) => { const l = Math.hypot(v[0] - u[0], v[1] - u[1]); return [(v[1] - u[1]) / l, -(v[0] - u[0]) / l]; }, m = n(a, b), q = n(b, c), e = d / (1 + m[0] * q[0] + m[1] * q[1]);
    return [b[0] + (m[0] + q[0]) * e, b[1] + (m[1] + q[1]) * e];
  }), shore = shift(lake, 1.6);
  land(lake.map(([x, z]) => [x, z, -0.3]), { ...ICE, col: 0x9ccbe6, side: 'ice' });
  lake.forEach((p, i) => { const j = (i + 1) % lake.length; land([[...p, -0.3], [...lake[j], -0.3], [...shore[j], 0], [...shore[i], 0]]); });
  { const [x0, x1, z1] = [shore[7][0], shore[2][0], shore[4][1]], tri = (a, b, c) => land([a, b, c].map(([x, z]) => [x, z, 0]));
    field(-10, 24, x0, 40, 0); field(x1, 24, 50, 40, 0); field(x0, z1, x1, 40, 0);
    tri([x0, 24], shore[0], shore[7]); tri([x1, 24], shore[1], shore[2]); tri([x1, z1], shore[3], shore[4]); tri([x0, z1], shore[5], shore[6]); }

  // Osten: Ufer, Schlucht, Gletscher
  land([[17, 14, P(14)], [21, 14, 0], [17, 24, 0]]); land([[21, 14, 0], [50, 14, 0], [50, 24, 0], [17, 24, 0]]);
  land([[34, -12, 5.2], [50, -12, 5.2], [50, 14, 0], [34, 14, 0]]);
  const ice = (x0, z0, x1, z1, y0 = LOW, o) => sides(hull([[x0, z0], [x1, z0], [x1, z1], [x0, z1]].flatMap(([x, z]) => [[x, G(z), z], [x, typeof y0 === 'function' ? y0(z) : y0, z]]), { ...ICE, ...o }), 'ice', 'snow');
  ice(17, -24, 21, -14); ice(17, -10.5, 21, 14); sides(hull([[17, P(-14), -14], [17, P(-10.5), -10.5], [21, P(-14), -14], [21, P(-10.5), -10.5], [17, LOW, -14], [17, LOW, -10.5], [21, LOW, -14], [21, LOW, -10.5]], ICE), 'ice', 'snow');
  ice(25.2, -24, 34, -4); ice(21, -10, 25.2, -4, (z) => 9.6 - (z + 10) * 0.62); // Block und Tunneldach
  const HALL = 5.8; ice(21, -4, 28.6, 14, HALL); ice(28.6, -4, 32.4, -3, HALL); ice(28.6, 3, 32.4, 14, HALL);
  ice(32.4, -4, 34, 4.8); ice(32.4, 8.4, 34, 14); ice(32.4, 4.8, 34, 8.4, 3.8);
  B(27.8, 0, -3, 28.6, HALL, 3, ICE); // Schachtwand in der Halle
  B(21, 0, 12.6, 22.45, HALL, 14, ICE); B(30.65, 0, 12.6, 32.4, HALL, 14, ICE);
  B(21, LOW, -4, 34, 0, 14, { ...ICE, col: C.cave }); hull([[32.4, 0, 4.8], [32.4, 0, 8.4], [34, 1.84, 4.8], [34, 1.12, 8.4], [32.4, LOW, 4.8], [32.4, LOW, 8.4], [34, LOW, 4.8], [34, LOW, 8.4]], { ...ICE, col: C.cave });
  // Eisrutsche vom Plateau in die Halle
  { const q = [[-24, 14], [-5, 2.45], [-2.4, 1.15], [0.4, 0.35], [3, 0.02]]; for (let i = 0; i + 1 < q.length; i++) { const [a, y0] = q[i], [b, y1] = q[i + 1]; hull([21, 25.2].flatMap((x) => [[x, y0, a], [x, y1, b], [x, LOW, a], [x, LOW, b]]), { ...ICE, col: 0xb4def2, cell: 1.6 }); }
    const S = (z) => 14 - (z + 24) * 11.55 / 19; hull([[20.9, 14, -24], [22.4, S(-21.6), -21.6], [20.9, G(-18.4), -18.4], [20.9, S(-18.4) - 0.3, -18.4]], { ...ICE, col: 0xb4def2, cell: 9 }); } // Schräge neben dem Einstieg, da kommt man seitlich wieder raus
  // Spalte am Ende der Schlucht
  ice(34, -24, 42, -12); sides(B(46, LOW, -24, 50, 14, -12, ICE), 'ice', 'snow'); B(42, LOW, -24, 46, 5.2, -12, { ...ICE, col: C.cave });
  // Gletscherwand zum Surfen
  k.surf([48.8, 14.6, 22], [48.8, 14.6, -12], { side: -1, deg: 52, h: 14.6, mat: 'ice', col: 0x9a80f6, foot: 'stone', cell: 2 });
  { // Schneewechte über der Wand: zu steil zum Stehen, wer drüber hinausschießt, rutscht zurück auf die Wand
    const b = hull([-11.97, 21.97].flatMap((z) => [[48.8, 14.6, z], [50, 17.4, z], [48.8, LOW, z], [50, LOW, z]]), { ...SNOW, cell: 9 }); b.mats = b.normals.map((n) => (n[1] > 0.3 ? null : 'rock')); }

  /* ================================================================ Skisprungschanze */
  { const Y = { mat: 'plain', col: MOVE.slide, foot: 'metal', cell: 1.6 }, w = 2, side = { mat: 'plain', col: C.red, foot: 'wood', cell: 1.8 }, S0 = SOFF;
    for (let i = 0; i + 1 < INRUN.length; i++) { const [s0, y0] = INRUN[i], [s1, y1] = INRUN[i + 1];
      hull([-w, w].flatMap((u) => [J(u, y0, s0), J(u, y1, s1), J(u, y0 - 0.5, s0), J(u, y1 - 0.5, s1)]), Y);
      for (const q of [-1, 1]) hull([w, w + 0.25].flatMap((u) => [J(q * u, y0 + 0.75, s0), J(q * u, y1 + 0.75, s1), J(q * u, y0 - 0.5, s0), J(q * u, y1 - 0.5, s1)]), side); }
    hull([-2.6, 2.6].flatMap((u) => [S0 - 4.4, S0].flatMap((s) => [J(u, 25, s), J(u, 24.6, s)])), { ...WOOD, cell: 1.6 }); // Plattform
    // Walljump-Schacht dahinter
    for (const q of [-1, 1]) hull([1.8, 2.3].flatMap((u) => [S0 - 8.4, S0 - 4.4].flatMap((s) => [J(q * u, 13.8, s), J(q * u, 26, s)])), { mat: 'plain', col: MOVE.shaft, cell: 1.6 });
    // Tischblock, innen hohl gedacht: ein Betonklotz mit Schneehaube
    hull([-2.6, 2.6].flatMap((u) => [[-3.4, 14], [-0.4, 15]].flatMap(([s, y]) => [J(u, y, s), J(u, 8, s)])), { mat: 'concrete', col: 0xb9b4bd, cell: 1.8 });
    // Fachwerk: vier Beine, Streben, Querträger
    const D = deco(C.red, { cell: 6 }), floor = (s) => Math.min(14, P(-12 + DZ * s)), leg = (u, s, y, o = D) => { const a = J(u, 0, s); return beam([a[0], Math.min(14, P(a[2])) - 0.6, a[2]], J(u, y, s), 0.34, 0.34, o); };
    for (const u of [-2.3, 2.3]) { leg(u, S0 - 0.4, 24.7, paint(C.red, { cell: 3 })); leg(u, S0 - 4.1, 24.7, paint(C.red, { cell: 3 })); leg(u, -19, 20.2, paint(C.red, { cell: 6 })); leg(u, -14, 16.6, paint(C.red, { cell: 6 }));
      for (const [s0, y0, s1, y1] of [[S0 - 0.4, 14.2, S0 - 4.1, 19.2], [S0 - 4.1, 14.2, S0 - 0.4, 19.2], [S0 - 0.4, 19.6, S0 - 4.1, 24.4], [S0 - 4.1, 19.6, S0 - 0.4, 24.4], [-19, 14.2, S0 - 0.4, 22.6], [-14, 13.4, -19, 19.4]]) strut(J(u, y0, s0), J(u, y1, s1), 0.09, 0.09, deco(C.white, { cell: 6 }), 0.34); }
    for (const [s, y] of [[S0 - 0.4, 19.4], [-19, 17.4], [-14, 15.9], [S0 - 4.1, 19.4]]) strut(J(-2.3, y, s), J(2.3, y, s), 0.2, 0.2, D, 0.18);
    // Plattform: Geländer, Startbalken, Tor, Ampel, Hakenmast mit Fahne
    for (const q of [-1, 1]) { beam(J(q * 2.5, 26.05, S0 - 4.3), J(q * 2.5, 26.05, S0), 0.1, 0.1, D); beam(J(q * 2.5, 25.55, S0 - 4.3), J(q * 2.5, 25.55, S0), 0.08, 0.08, deco(C.white, { cell: 6 })); for (const s of [-4.2, -2.1, -0.1]) beam(J(q * 2.5, 25, S0 + s), J(q * 2.5, 26.1, S0 + s), 0.1, 0.1, deco(C.white)); beam(J(q * 2.45, 25, S0 + 0.1), J(q * 2.45, 28.6, S0 + 0.1), 0.26, 0.26, deco(C.navy)); }
    hull([-2.7, 2.7].flatMap((u) => [0, 0.2].flatMap((s) => [28.2, 29.4].map((y) => J(u, y, S0 + s)))), deco(C.navy)); { const e = 40; for (const [s, turn] of [[0.23, 0], [-0.03, 180]]) { const c = J(0, 28.8, S0 + s); text('ABFLUG', ...c, e + turn, 4.6, 1.05, '#ffd23e'); } }
    for (const [i, c] of [0xff3b30, 0xffc52e, 0x4fe06a].entries()) { const a = J(2.42, 27.6 - i * 0.42, S0 + 0.3); blob(...a, 0.14, 0.14, 0.14, glow(c)); } { const a = J(2.42, 27.18, S0 + 0.22); R(a[0], 26.5, a[2], 0.42, 1.36, 0.1, 40, deco(C.black)); }
    { const a = J(0, 25, S0 - 3.6); beam(J(-1.1, 25.42, S0 - 0.5), J(1.1, 25.42, S0 - 0.5), 0.16, 0.12, deco(C.gold)); void a; const m = J(2.05, 26, S0 - 6.4); O(m[0], 26, m[2], 0.13, 0.08, 4.4, 6, paint(C.white, { cell: 3 })); blob(m[0], 30.7, m[2], 0.44, 0.44, 0.44, HOOK); beam([m[0] - 0.15, 29.6, m[2] + 0.02], [m[0] - 1.95, 29.35, m[2] + 0.5], 0.04, 1.1, deco(C.red)); }
    // Aufschriften: am Schachtfuß, am Tischblock und auf dem Anlauf
    { const p = thing(...J(0, 14, S0 + 0.05), 40); p(0, 3.0, 0, 4.3, 1.25, 0.1, deco(C.navy)); for (const s of [1, -1]) { p.text('Tische hochklappen!', 0, 3.86, 0.06 * s, s > 0 ? 0 : 180, 4, 0.5, '#f6f4ec'); p.text('Nächster Halt: See', 0, 3.34, 0.06 * s, s > 0 ? 0 : 180, 3.4, 0.46, '#ffd23e'); } }
    { const p = thing(...J(0, 14, -0.36), 40); p.text('LANDEBAHN', 0, -0.7, 0, 0, 4.4, 1.05, '#c8352e'); }
    for (const s of [-15.4, -19.4, -23.2]) for (const q of [-1, 1]) { const at = (u, t) => J(u * q, 15.79 + (-12.4 - t) * Math.tan(36 * Math.PI / 180) + 0.02, t); hull([[0.95, s], [0.95, s - 0.36], [0, s + 0.75], [0, s + 0.39]].flatMap(([u, t]) => { const p = at(u, t); return [p, [p[0], p[1] - 0.05, p[2]]]; }), deco(0xff8a1f, { thin: true, mat: 'paint' })); }
    // Weiten auf dem Aufsprunghang
    for (const [s, t, c, ink] of [[30, '30', C.blue, '#2f6fb5'], [35, '35', C.green, '#1f7a45'], [40, '40', C.gold, '#b87400'], [45, '45', C.red, '#c8352e']]) { const a = J(-6.2, 0, s), b = J(6.2, 0, s); if (s < 45) stripe(a[0], a[2], b[0], b[2], 0.3, P, { col: c, h: 0.034 }); for (const q of s < 45 ? [a, b] : [b]) { const y = Math.max(0, P(q[2])); O(q[0], y - 0.3, q[2], 0.05, 0.05, 3.2, 5, deco(C.white, { cell: 9 })); const p = thing(q[0], y + 2.35, q[2], 40); p(0, 0, 0, 0.95, 0.72, 0.06, paint(c, { cell: 4.2 })); for (const v of [1, -1]) p.text(t, 0, 0.36, 0.035 * v, v > 0 ? 0 : 180, 0.8, 0.62, '#ffffff'); } void ink; }
    // Turm der Sprungrichter: Dach ist ein Aussichtspunkt
    { const p = thing(...J(-6.4, 0, -5.2), 40), y0 = P(J(-6.4, 0, -5.2)[2]); const q = (u, h, v, a, b, c, o) => p(u, y0 + h, v, a, b, c, o);
      q(0, -1.4, 0, 2.9, 5.2, 2.9, paint(C.cream, { cell: 1.8 })); q(0, 3.8, 0, 3.5, 0.3, 3.5, paint(C.red)); q(0, 4.1, 0, 3.1, 0.12, 3.1, snow());
      for (const [u, v, r] of [[1.46, 0, 90], [0, 1.46, 0], [-1.46, 0, -90]]) { const e = p.pt(u, y0 + 2.2, v); pane(...e, 40 + r, 1.9, 0.95, { shutter: false }); }
      for (const [i, t] of ['20,0', '19,5', '3,0'].entries()) { q(-0.92 + i * 0.92, 1.05, 1.49, 0.8, 0.8, 0.06, deco(C.navy)); p.text(t, -0.92 + i * 0.92, y0 + 1.45, 1.53, 0, 0.7, 0.6, i > 1 ? '#ff7a5c' : '#ffd23e'); }
      p.text('JURY', 0, y0 + 0.45, 1.46, 0, 2.2, 0.6, '#c8352e'); const f = p.pt(1.4, y0 + 4.1, 1.4); O(...f, 0.06, 0.05, 2.6, 5, deco(C.white, { cell: 9 })); beam([f[0], f[1] + 2.2, f[2]], [f[0] + 1.3, f[1] + 2.05, f[2] - 0.3], 0.04, 0.75, deco(C.gold)); }
  }

  /* ================================================================ Halfpipe */
  { const cx = -44.4, f = 0.9, r = 3, z0 = -24, z1 = 0, by = (z) => 10.5 - (z + 20) * 3.5 / 20, ext = 1.9;
    const prof = [[0, 0], [f, 0]]; for (let i = 1; i <= 4; i++) { const a = i * Math.PI / 8; prof.push([f + r * Math.sin(a), r * (1 - Math.cos(a))]); }
    const out = [[0, -0.4], [f, -0.4]]; for (let i = 1; i <= 4; i++) { const a = i * Math.PI / 8; out.push([f + (r + 0.4) * Math.sin(a), r - (r + 0.4) * Math.cos(a)]); }
    const o = { ...ICE, mat: 'snow', col: 0xc3dcec, cell: 1.7 };
    hull([-f, f].flatMap((x) => [z0, z1].flatMap((z) => [[cx + x, by(z), z], [cx + x, by(z) - 0.4, z]])), o);
    for (const q of [-1, 1]) for (let i = 1; i < 5; i++) hull([prof[i], prof[i + 1], out[i], out[i + 1]].flatMap(([x, y]) => [z0, z1].map((z) => [cx + q * x, by(z) + y, z])), o);
    for (const q of [-1, 1]) pointed(hull([f + r, f + r + 0.4].flatMap((x) => [z0, z1].flatMap((z) => [[cx + q * x, by(z) + r, z], [cx + q * x, by(z) + r + ext, z]])), { ...RUN, cell: 1.8 }), 0, 1);
    hull([cx - f - r, cx + f + r].flatMap((x) => [[x, 14, -24], [x, 10.5, -20], [x, 8, -24], [x, 8, -20]]), SNOW); // Einfahrt
    land([[-50, -24, 10.6], [-39.6, -24, 10.6], [-39.6, 0, 6.4], [-50, 0, 6.4]]);
    // Schneewall auf der Ostseite, Rand im Westen
    const e = cx + f + r + 0.4, w = cx - f - r - 0.4, top = (z) => by(z) + r + ext;
    hull([-24, 0].flatMap((z) => [[e, top(z), z], [e + 1, top(z), z], [e + 3.4, P(z) - 0.3, z], [e, P(z) - 0.3, z]]), SNOW);
    hull([-24, 0].flatMap((z) => [[w, top(z), z], [-50, top(z) + 0.6, z], [-50, 5, z], [w, 5, z]]), SNOW);
    // Leuchtkanten, Mittellinie, Wimpel, Einfahrtstor
    for (const q of [-1, 1]) beam([cx + q * (f + r + 0.2), top(z0) + 0.04, z0], [cx + q * (f + r + 0.2), top(z1) + 0.04, z1], 0.14, 0.1, glow(0x3fe0ea, { thin: true, cell: 4 }));
    for (let i = 0; i < 4; i++) chevron(cx, -17.6 + i * 4.6, 0.62, 0.6, 0.45, by, { col: C.pink });
    for (let i = 0; i < 6; i++) { const z = -22 + i * 4.2, c = [C.red, C.gold, C.blue][i % 3]; for (const x of [e + 0.7, w - 0.75]) { O(x, top(z) - 0.3, z, 0.04, 0.03, 1.9, 5, deco(C.white, { cell: 9 })); beam([x, top(z) + 1.3, z], [x + 0.75, top(z) + 1.2, z - 0.12], 0.03, 0.45, deco(c)); } }
    for (const [q, y] of [[-1, 16.71], [1, 16.11]]) O(cx + q * 4.6, y, -23.7, 0.2, 0.16, 18.8 - y, 6, deco(C.navy, { cell: 3 })); /* das Tor steht oben auf den Wänden, unten lief sonst jeder gegen den Pfosten */ B(cx - 5, 17.7, -23.85, cx + 5, 19.1, -23.55, deco(C.navy)); text('HALFPIPE', cx, 18.55, -23.85, 180, 6.4, 0.95, '#3fe0ea'); text('ganze Pipe, halber Preis', cx, 17.98, -23.85, 180, 6, 0.42, '#f6f4ec'); text('HALFPIPE', cx, 18.4, -23.55, 0, 7, 1.05, '#3fe0ea'); lights([cx - 4.6, 18.9, -23.7], [w - 0.75, top(-9.4) + 1.6, -9.4], 0.4, 12); /* längs über der Wand, quer hing sie genau auf Augenhöhe */
  }

  /* ================================================================ Hütte „Zur schiefen Gams“ */
  const roofY = (z) => 13.8 - Math.abs(z - 13.5) * 0.55;
  { // Boden mit Treppenloch, Blockwände, Giebel
    holed(-46, 8, -30, 19, 6.6, 7, [-45.7, 8.3, -43.7, 13.5], { ...WOOD, col: 0xa87848 });
    wall('x', 8, 0.3, -46, -30, 7, 10.5, [[-38, -34.5, 7, 10]], LOG); wall('x', 18.7, 0.3, -46, -30, 7, 10.5, [[-43, -40, 7, 10], [-36, -33, 7, 10]], LOG);
    wall('z', -46, 0.3, 8.3, 18.7, 7, 10.5, [], LOG); wall('z', -30.3, 0.3, 8.3, 18.7, 7, 10.5, [[11, 14.5, 7, 10.1]], LOG);
    X('x', -46, -45.7, [[8.2, 10.5], [18.8, 10.5], [13.5, 13.38]], LOG); // Westgiebel
    X('x', -30.3, -30, [[8.2, 10.5], [12.3, 10.5], [12.3, 12.73]], LOG); X('x', -30.3, -30, [[14.7, 10.5], [18.8, 10.5], [14.7, 12.73]], LOG); // Ostgiebel mit Luke
    // Dach: Südseite aus einem Stück, Nordseite mit Luke über dem Balken
    const slab = (x0, x1, z0, z1) => { sides(hull([x0, x1].flatMap((x) => [z0, z1].flatMap((z) => [[x, roofY(z), z], [x, roofY(z) - 0.28, z]])), { ...SNOW, col: 0xe3eaf1 }), 'snow'); hull([x0 + 0.05, x1 - 0.05].flatMap((x) => [Math.max(z0, 7.15), Math.min(z1, 19.85)].flatMap((z) => [[x, roofY(z) - 0.27, z], [x, roofY(z) - 0.4, z]])), deco(0x8a5a34, { mat: 'wood', cell: 3 })); };
    slab(-46.8, -29.2, 13.5, 19.9); slab(-46.8, -37.2, 7.1, 13.5); slab(-34.8, -29.2, 7.1, 13.5); slab(-37.2, -34.8, 7.1, 9.6); slab(-37.2, -34.8, 12.2, 13.5);
    for (const [x0, x1, z0, z1] of [[-37.33, -37.15, 9.62, 12.18], [-34.85, -34.67, 9.62, 12.18]]) hull([x0, x1].flatMap((x) => [z0, z1].flatMap((z) => [[x, roofY(z) + 0.16, z], [x, roofY(z) - 0.44, z]])), deco(C.gold));
    // Giebelbretter mit Herz, Balkenköpfe, Eiszapfen, Lichterketten
    for (const x of [-46.89, -29.11]) for (const s of [-1, 1]) beam([x, roofY(7.0) - 0.31, 13.5 + s * 6.45], [x, 13.53, 13.5 + s * 0.02], 0.12, 0.46, deco(C.red)); // knapp unter der Schneekante, sonst färbt das Rot aufs Dach ab
    for (const z of [8.15, 18.85]) for (const x of [-46.35, -29.65]) for (let i = 0; i < 4; i++) B(x - 0.25, 7.25 + i * 0.84, z - 0.15, x + 0.25, 7.6 + i * 0.84, z + 0.15, deco(C.log));
    icicles([-46.6, roofY(7.1) - 0.36, 7.12], [-38.6, roofY(7.1) - 0.36, 7.12], 9, 0.8); icicles([-34, roofY(7.1) - 0.36, 7.12], [-29.4, roofY(7.1) - 0.36, 7.12], 6, 0.8); icicles([-46.6, roofY(19.9) - 0.36, 19.88], [-29.4, roofY(19.9) - 0.36, 19.88], 17, 0.8);
    lights([-46.7, 9.95, 20.05], [-38, 9.95, 20.05], 0.35, 12); lights([-38, 9.95, 20.05], [-29.3, 9.95, 20.05], 0.35, 12); lights([-29.05, 10.3, 7.2], [-29.05, 10.3, 19.8], 0.7, 15);
    // Balken: Hüpfweg vom Lautsprecher zur Dachluke und zur Giebelluke
    for (const x of [-41.6, -36, -32]) B(x - 0.22, 10.1, 8.3, x + 0.22, 10.5, 18.7, { ...WOOD, col: 0x7c4a26 }); B(-36, 10.12, 13.28, -30.2, 10.46, 13.72, { ...WOOD, col: 0x7c4a26 });
    // Kamin mit Feuer und Schornstein
    B(-45.7, 7, 14.7, -44.4, 9.3, 17.7, { mat: 'rock', col: 0x8d8790, cell: 1.6 }); B(-45.6, 9.3, 15.5, -44.6, 15, 16.9, { mat: 'brick', col: 0xa14f3a, cell: 1.6 }); B(-45.75, 15, 15.35, -44.45, 15.25, 17.05, snow()); B(-44.6, 13.4, 15.1, -44.52, 14.1, 17.3, deco(C.navy)); text('Dachlawine: du', -44.52, 13.75, 16.2, 90, 2, 0.42, '#ffd23e'); B(-44.39, 7.15, 15.3, -44.33, 8.55, 17.1, deco(C.black)); B(-44.4, 9.3, 14.6, -44.1, 9.42, 17.8, deco(C.wood, { mat: 'wood' }));
    for (const [z, h, c] of [[15.75, 0.8, 0xff7a1e], [16.2, 1.1, 0xffa62e], [16.65, 0.7, 0xff5a1a]]) put([[-44.32, 7.2, z - 0.24], [-44.32, 7.2, z + 0.24], [-44.1, 7.2, z], [-44.28, 7.2 + h, z]], [[0, 1, 2], [0, 1, 3], [1, 2, 3], [0, 2, 3]], glow(c)); lampAt(-43.8, 8, 16.2, 0xff8a3a, 7, 10);
    { const x = -44.38, z = 16.2, W1 = deco(0x6d4a2f); B(x, 9.75, z - 0.32, x + 0.5, 10.5, z + 0.32, W1); B(x + 0.5, 9.7, z - 0.24, x + 0.95, 10.1, z + 0.24, deco(0x8a6242)); for (const s of [-1, 1]) { beam([x + 0.2, 10.45, z + s * 0.25], [x + 0.2, 11.0, z + s * 0.95], 0.12, 0.12, deco(0xd9c29a)); beam([x + 0.2, 10.9, z + s * 0.85], [x + 0.2, 11.5, z + s * 0.8], 0.1, 0.1, deco(0xd9c29a)); beam([x + 0.2, 10.75, z + s * 0.6], [x + 0.2, 11.3, z + s * 0.5], 0.1, 0.1, deco(0xd9c29a)); B(x + 0.5, 10.12, z + s * 0.2 - 0.14, x + 0.56, 10.34, z + s * 0.2 + 0.14, deco(C.black)); } } // Elch mit Sonnenbrille
    // Theke
    B(-43.1, 7, 10.3, -38.8, 8.05, 11.0, { ...WOOD, col: 0x8a5a34 }); B(-43.25, 8.05, 10.15, -38.65, 8.16, 11.2, deco(0xd9a766, { mat: 'wood' })); B(-43.1, 7, 8.3, -38.8, 8, 8.75, { ...WOOD, col: 0x8a5a34 });
    for (const y of [8.55, 9.25]) { B(-43, y, 8.3, -38.9, y + 0.06, 8.62, deco(C.plank)); for (let i = 0; i < 9; i++) { const x = -42.75 + i * 0.45, c = [C.green, C.red, C.gold, C.blue, C.pink, C.teal][(i + (y > 9 ? 2 : 0)) % 6]; B(x - 0.08, y + 0.06, 8.38, x + 0.08, y + 0.42 + (i % 3) * 0.06, 8.54, deco(c)); } }
    for (const [i, x] of [-42.2, -41, -39.8].entries()) { O(x, 7, 11.75, 0.2, 0.1, 0.7, 6, deco(C.dark)); O(x, 7.7, 11.75, 0.24, 0.24, 0.1, 8, deco([C.red, C.gold, C.red][i])); O(x + 0.35, 8.16, 10.7, 0.1, 0.11, 0.24, 7, deco([C.white, C.pink, C.gold][i])); B(x - 0.02, 9.65, 10.6, x + 0.02, 10.6, 10.64, deco(C.black, { thin: true })); O(x, 9.35, 10.62, 0.26, 0.1, 0.3, 7, deco(C.red)); O(x, 9.28, 10.62, 0.13, 0.16, 0.07, 7, glow(C.warm)); }
    lampAt(-41, 9.2, 10.9, 0xffc27a, 7, 11); lampAt(-33.8, 9.9, 15.6, 0xffcf9a, 6, 12); lampAt(-39.4, 9.9, 16.4, 0xffcf9a, 5, 11);
    B(-42.9, 9.85, 8.3, -39, 10.45, 8.38, deco(C.black)); text('KAKAO-FLATRATE', -40.95, 10.15, 8.38, 0, 3.6, 0.5, '#ffd23e'); B(-43.05, 7.25, 11.0, -38.85, 7.95, 11.05, deco(C.red)); for (let i = 0; i < 4; i++) hull([[0, -0.26], [0.27, 0.06], [0.14, 0.25], [0, 0.12], [-0.14, 0.25], [-0.27, 0.06]].flatMap(([a, b]) => [[-42.5 + i * 1.03 + a, 7.6 + b, 11.05], [-42.5 + i * 1.03 + a, 7.6 + b, 11.08]]), deco(C.cream));
    // Tanzfläche, Discokugel, DJ-Pult, Lautsprecher
    { const N = [0x9836ae, 0x279fda, 0xdc3c85, 0xd28020, 0x35af70]; for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) B(-39.4 + i * 1.5, 7, 12 + j * 1.5, -37.98 + i * 1.5, 7.03, 13.42 + j * 1.5, glow(N[(i * 2 + j * 3) % 5], { thin: true })); }
    ball(-36.5, 9.35, 14.2, 0.42, deco(0xcfe0ee, { mat: 'steel', cell: 0.35 }), { n: 8 }); B(-36.52, 9.7, 14.18, -36.48, 10.7, 14.22, deco(C.black, { thin: true })); for (const [x, z, c] of [[-38.8, 12.4, 0xff4fa0], [-34.2, 12.6, 0x3fb4ff], [-36.4, 16, 0xa45cff]]) { lampAt(x, 9.7, z, c, 6, 9); O(x, 9.75, z, 0.2, 0.13, 0.35, 7, deco(C.black)); O(x, 9.7, z, 0.13, 0.17, 0.06, 7, glow(c)); }
    B(-32.6, 7, 15.4, -31.7, 8.1, 18.2, paint(C.violet)); B(-32.7, 8.1, 15.3, -31.6, 8.2, 18.3, deco(C.black)); for (const z of [16, 17.6]) { O(-32.15, 8.2, z, 0.36, 0.36, 0.05, 10, deco(C.dark)); O(-32.15, 8.25, z, 0.12, 0.12, 0.02, 7, deco(C.gold)); } B(-32.4, 8.2, 16.55, -31.9, 8.3, 17.05, glow(0x4fe06a)); text('DJ SCHNEEPFLUG', -32.6, 7.55, 16.8, -90, 2.7, 0.55, '#ffd23e'); B(-32.64, 7.1, 15.45, -32.6, 7.2, 18.15, glow(0xff4fa0));
    for (const [x, z, s] of [[-33.65, 8.95, 1], [-39.1, 18.05, -1]]) { B(x - 0.62, 7, z - 0.62, x + 0.62, 8.9, z + 0.62, paint(C.black, { mat: 'plain' })); for (const [y, r] of [[7.6, 0.42], [8.45, 0.24]]) cyl([x, y, z + s * 0.6], [x, y, z + s * 0.66], r, r * 0.8, 9, deco(C.gold)); }
    // Aufschriften und Fenster außen
    for (const [x, y] of [[-42.4, 8.1], [-32.2, 8.1]]) pane(x, y, 8, 180, 1.5, 1.3, { col: C.green }); for (const x of [-44.7, -38, -31.4]) pane(x, 8.1, 19, 0, 1.3, 1.3, { col: C.green }); for (const z of [9.6, 16.8]) pane(-30, 8.1, z, 90, 1.3, 1.3, { col: C.green });
    B(-30.3, 10.5, 12.3, -30, 10.8, 14.7, LOG); { const p = thing(-29.9, 10.0, 13, 90); p(0, 0, 0.12, 7.4, 0.8, 0.14, deco(0x5c3417, { mat: 'wood' })); p.text('ZUR SCHIEFEN GAMS', 0, 0.4, 0.2, 0, 7, 0.7, '#ffd23e'); p(0, 0.8, 0.12, 7.5, 0.08, 0.22, snow()); }
    { const p = thing(-36.25, 10.62, 7.05, 180); p(0, -0.35, 0, 4.4, 0.8, 0.1, deco(C.navy)); p.text('Zimmer frei, Schnee auch', 0, 0.05, 0.06, 0, 4.2, 0.6, '#f6f4ec'); }
  }

  /* ================================================================ Balkon, Dachrampe, Terrasse */
  B(-46, 6.7, 19, -28, 7, 22.6, WOOD); for (const x of [-45.6, -41, -34.6, -28.6]) B(x - 0.14, 1.6, 22.1, x + 0.14, 6.7, 22.38, { ...WOOD, col: 0x7c4a26 });
  for (const [a, b] of [[-46, -38.2], [-35.4, -28]]) { B(a, 7, 22.42, b, 8.05, 22.56, { ...WOOD, col: C.red, mat: 'plain' }); B(a - 0.02, 8.05, 22.38, b + 0.02, 8.13, 22.6, snow()); for (let x = a + 0.7; x < b; x += 1.1) B(x - 0.09, 7.3, 22.57, x + 0.09, 7.85, 22.59, deco(C.white)); }
  hull([[-47.4, 7, 2.6], [-41.4, 7, 2.6], [-47.4, 10.3, 7.4], [-41.4, 10.3, 7.4], [-47.4, 6.5, 2.6], [-41.4, 6.5, 2.6], [-47.4, 6.5, 8], [-41.4, 6.5, 8], [-47.4, 10.3, 8], [-41.4, 10.3, 8]], { ...SNOW, col: 0xd3deea }); // Schneewehe aufs Dach
  for (const z of [3.2, 4.8, 6.4]) chevron(-44.4, z, 0.9, 0.6, 0.4, (q) => 7 + (q - 2.6) * 3.3 / 4.8, { col: MOVE.slide });
  { // Absprung vom Balkon, Liegestühle, Heizpilze
    hull([[-38.1, 7, 20.4], [-35.5, 7, 20.4], [-38.1, 7, 22.6], [-35.5, 7, 22.6], [-38.1, 7.5, 22.6], [-35.5, 7.5, 22.6]], { mat: 'plain', col: MOVE.slide, foot: 'wood', cell: 2 }); chevron(-36.8, 20.9, 0.7, 0.55, 0.35, (q) => 7 + (q - 20.4) * 0.5 / 2.2, { col: C.red });
    const chair = (x, y, z, deg, col) => { const p = thing(x, y, z, deg); p(0, 0.28, 0.3, 0.66, 0.06, 1.1, deco(col, { mat: 'stripes' })); beam(p.pt(0, 0.31, -0.22), p.pt(0, 0.95, -0.72), 0.66, 0.06, deco(col, { mat: 'stripes' })); for (const u of [-0.32, 0.32]) { beam(p.pt(u, 0, 0.8), p.pt(u, 0.5, -0.4), 0.05, 0.05, deco(C.plank)); beam(p.pt(u, 0, -0.5), p.pt(u, 0.36, 0.7), 0.05, 0.05, deco(C.plank)); } };
    chair(-44.3, 7, 21.2, 0, C.pink); chair(-42.6, 7, 21.1, 8, C.teal); chair(-31.8, 7, 21.2, -6, C.gold);
    for (const x of [-39.4, -30]) { O(x, 7, 20.2, 0.28, 0.2, 0.5, 7, deco(C.steel, { cell: 2 })); O(x, 7.5, 20.2, 0.07, 0.07, 1.6, 5, deco(C.steel)); O(x, 9.1, 20.2, 0.2, 0.26, 0.22, 7, glow(0xff7a2e)); O(x, 9.32, 20.2, 0.62, 0.08, 0.24, 8, deco(C.dark)); }
    chair(13.4, 14, -26, 12, C.gold); chair(15, 14, -26.1, -4, C.red);
  }
  // Terrasse: Biertische als Hüpfstrecke, Schirmbar, Skiständer
  const table = (x, y, z, deg, col = C.orange) => { const p = thing(x, y, z, deg); p(0, 0.68, 0, 2.9, 0.1, 1.15, { mat: 'plain', col, foot: 'wood', cell: 2 }); for (const u of [-1.05, 1.05]) p(u, 0, 0, 0.1, 0.68, 0.85, deco(C.dark)); for (const s of [-1, 1]) { p(0, 0.38, s * 1.05, 2.9, 0.07, 0.32, deco(C.plank)); for (const u of [-1.05, 1.05]) p(u, 0, s * 1.05, 0.08, 0.38, 0.24, deco(C.dark)); } };
  table(-37.4, 7, 4.2, 4); table(-30.6, 7, 3.7, -5); table(-24, 7, 3.3, 3);
  for (const [x, z, c] of [[-37.9, 4.1, C.pink], [-37, 4.4, C.white], [-30.2, 3.6, C.red], [-23.6, 3.4, C.gold], [-24.7, 3.2, C.white]]) { O(x, 7.78, z, 0.09, 0.1, 0.2, 7, deco(c)); }
  { const x = -25.4, z = 8.6; O(x, 7, z, 1.75, 1.65, 1.08, 8, paint(C.red, { cell: 1.8 })); O(x, 8.08, z, 1.95, 1.95, 0.1, 8, { ...WOOD, col: 0xd9a766 }); O(x, 8.18, z, 0.09, 0.08, 2.5, 6, deco(C.white)); O(x, 9.75, z, 3.3, 0.12, 1.15, 8, { mat: 'stripes', col: C.red, foot: 'sand', cell: 2 }); O(x, 10.12, z, 2.35, 0.1, 0.86, 8, snow({ cell: 2 })); // Schirmbar
    for (let i = 0; i < 8; i++) { const a = i * 0.7854 + 0.39, c = [C.gold, C.pink, C.white, C.lime][i % 4]; O(x + Math.cos(a) * 1.5, 8.18, z + Math.sin(a) * 1.5, 0.09, 0.1, 0.24, 6, deco(c)); } lampAt(x, 9.5, z, 0xffb45a, 5, 9); { const c = Math.cos(0.3927); for (const [a, t] of [[0, 'SCHIRMBAR'], [180, 'SCHIRMBAR'], [90, 'SCHIRMBAR'], [-90, 'SCHIRMBAR']]) { const p = thing(x, 7, z, a); p(0, 0.3, 1.72 * c + 0.02, 1.3, 0.5, 0.05, deco(C.navy)); p.text(t, 0, 0.55, 1.72 * c + 0.05, 0, 1.24, 0.42, '#ffd23e'); } } }
  { const p = thing(-21.3, 7, 7.2, 90); p(0, 0.75, 0, 3.4, 0.1, 0.1, deco(C.plank)); p(0, 0.2, 0.25, 3.4, 0.1, 0.1, deco(C.plank)); for (const u of [-1.7, 1.7]) p(u, 0, 0, 0.12, 0.95, 0.5, deco(C.plank)); for (let i = 0; i < 6; i++) { const e = p.pt(-1.4 + i * 0.56, 0, 0.1); skis(e[0], 7, e[2], 90, [C.red, C.lime, C.pink, C.blue, C.gold, C.violet][i], -0.18); } }
  for (const [a, b] of [[4.7, 7.2], [7.7, 10.2]]) { B(-20.42, 6.8, a, -20.24, 9, b, { mat: 'wood', col: C.teal, foot: 'wood', cell: 1.8 }); B(-20.48, 9, a - 0.06, -20.18, 9.1, b + 0.06, snow()); for (const x of [-20.46, -20.2]) B(x, 7.8, a + 0.3, x + 0.02, 8.7, b - 0.3, glow(0xffc98a)); } // Windschutz
  sign(-21.6, 7, 14.8, 90, 2.3, 1.0, ['BALKON', 'bitte springen'], { col: C.red, up: 2 });
  lights([-29.1, 10.2, 7.3], [-25.4, 10.9, 8.6], 0.3, 6); lights([-25.4, 10.9, 8.6], [-20.6, 10.4, 1.2], 0.6, 10); O(-20.6, 6.6, 1.2, 0.09, 0.07, 4, 6, paint(C.white, { cell: 4 }));

  /* ================================================================ Skikeller */
  { const BR = { mat: 'brick', col: 0x9a8f98, cell: 1.8 };
    wall('z', -46, 0.2, 8.2, 19, 3, 6.6, [], BR); wall('x', 8, 0.2, -46, -32, 3, 6.6, [], BR); wall('z', -32.2, 0.2, 8.2, 19, 3, 6.6, [[10.5, 13.5, 3, 6.4]], BR);
    wall('x', 19, 0.4, -46, -32, 3, 6.6, [[-39, -36, 3, 6.2]], { mat: 'rock', col: 0x8f8896, cell: 1.8 }); B(-46, 6.6, 19, -32, 6.7, 19.4, deco(C.log));
    // Treppe zur Hütte: unsichtbare Schräge, Stufen nur Optik
    hull([-45.68, -43.72].flatMap((x) => [[x, 7, 13.46], [x, 3, 9.3], [x, 2.6, 9.3], [x, 2.6, 13.46]]), { col: 0 }).clip = true;
    for (let i = 0; i < 12; i++) { const z = 13.5 - (i + 1) * 0.35, y = 7 - (i + 0.5) / 12 * 4; B(-45.7, Math.max(3, y - 0.5), z, -43.7, y, z + 0.35, deco(i % 2 ? C.plank : 0xa9794a, { mat: 'wood', dir: 0 })); }
    B(-43.7, 7, 8.3, -43.58, 8, 13.5, { ...WOOD, col: 0x7c4a26 }); B(-43.75, 8, 8.3, -43.53, 8.08, 13.5, deco(C.plank)); B(-43.7, 3, 10.4, -43.55, 6.6, 13.5, { ...WOOD, col: C.plank });
    // Skiregale als Deckung
    for (const [x0, x1, z] of [[-41.6, -36.4, 12.4], [-40.6, -35.1, 16.1]]) { B(x0, 3, z, x1, 4.15, z + 0.6, { ...WOOD, col: C.plank }); for (let i = 0; i * 0.42 + 0.3 < x1 - x0; i++) { const x = x0 + 0.3 + i * 0.42, c = [C.red, C.gold, C.blue, C.lime, C.pink, C.violet, C.white][(i * 3 + (z > 14 ? 1 : 0)) % 7]; hull([[x - 0.055, 4.1, z + 0.22], [x + 0.055, 4.1, z + 0.22], [x - 0.055, 4.1, z + 0.31], [x + 0.055, 4.1, z + 0.31], [x - 0.055, 4.95, z + 0.24], [x + 0.055, 4.95, z + 0.24], [x, 5.15, z + 0.33]], deco(c)); } }
    // Spinde, Werkbank, Sockenleine, Neonröhren
    for (let i = 0; i < 5; i++) { B(-32.75, 3, 14 + i * 0.95, -32.2, 5.1, 14.9 + i * 0.95, paint([C.red, C.blue, C.gold, C.teal, C.pink][i], { cell: 3 })); B(-32.79, 4.5, 14.15 + i * 0.95, -32.75, 4.62, 14.75 + i * 0.95, deco(C.dark)); }
    B(-45.8, 3, 14.4, -44.9, 3.95, 18.2, { ...WOOD, col: 0x8a5a34 }); B(-45.75, 3.95, 15, -45.2, 4.2, 15.5, deco(C.red)); B(-45.7, 3.95, 16.4, -45.1, 4.05, 17.6, deco(C.steel)); beam([-45.4, 4.05, 16.6], [-45.4, 4.35, 17.4], 0.1, 0.1, deco(C.lime));
    { const a = [-43.4, 5.9, 8.9], b = [-34.6, 5.9, 10.2]; beam(a, b, 0.03, 0.03, deco(C.black, { thin: true, cell: 20 })); for (let i = 0; i < 9; i++) { const t = (i + 0.6) / 9.4, x = a[0] + (b[0] - a[0]) * t, z = a[2] + (b[2] - a[2]) * t, c = [C.red, C.white, C.lime, C.pink, C.gold, C.blue][i % 6]; B(x - 0.11, 5.35, z - 0.04, x + 0.11, 5.88, z + 0.04, deco(c)); B(x - 0.11, 5.25, z - 0.04, x + 0.3, 5.42, z + 0.04, deco(c)); } }
    for (const [x, z] of [[-39.5, 10.6], [-38, 14.6], [-37, 17.8]]) { B(x - 1.1, 6.5, z - 0.08, x + 1.1, 6.58, z + 0.08, glow(0xd8ecff)); lampAt(x, 6.3, z, 0xe6ecff, 9, 12); }
    B(-38.9, 4.7, 8.2, -34.5, 5.8, 8.27, deco(C.navy)); text('Linke Skischuhe', -36.7, 5.5, 8.27, 0, 4.1, 0.5, '#f6f4ec'); text('Rechte: vermisst', -36.7, 5.0, 8.27, 0, 4.1, 0.45, '#ffd23e'); for (let i = 0; i < 6; i++) { const x = -38.4 + i * 0.7; B(x - 0.13, 3.9, 8.22, x + 0.13, 4.35, 8.5, deco([C.black, C.red, C.white][i % 3])); B(x - 0.13, 3.9, 8.5, x + 0.13, 4.06, 8.72, deco([C.black, C.red, C.white][i % 3])); } B(-38.8, 3.8, 8.2, -34.6, 3.9, 8.75, deco(C.plank));
    B(-45.8, 4.7, 14.8, -45.74, 5.9, 17.9, deco(C.plank, { mat: 'wood' })); for (const [z, h, c] of [[15.2, 0.7, C.red], [15.7, 0.55, C.steel], [16.2, 0.75, C.gold], [16.7, 0.5, C.dark], [17.2, 0.65, C.blue]]) { B(-45.74, 5.65 - h, z - 0.05, -45.68, 5.65, z + 0.05, deco(C.dark)); B(-45.74, 5.65 - h, z - 0.12, -45.66, 5.85 - h, z + 0.12, deco(c)); }
    // Tunnel: Leuchtpfeile
    for (const z of [10.62, 13.38]) B(-31.8, 5.9, z - 0.06, -20.2, 6.02, z + 0.06, glow(0x4aa8ff, { cell: 4 })); lampAt(-26, 5.9, 12, 0x9fd0ff, 5, 9); B(-25.7, 4.35, 10.5, -21.3, 5.25, 10.56, deco(C.pink)); text('WER BREMST, VERLIERT', -23.5, 4.8, 10.56, 0, 4.1, 0.62, '#ffffff'); B(-30.5, 4.35, 13.44, -26.1, 5.25, 13.5, deco(C.teal)); text('Kakao gibt es oben', -28.3, 4.8, 13.44, 180, 4, 0.62, '#f6f4ec');
    for (const x of [-29.5, -26.5, -23.5]) for (const s of [-1, 1]) tape([[x, 12], [x + 0.5, 12], [x - 0.1, 12 + s * 0.6], [x - 0.6, 12 + s * 0.6]], 3, { col: C.gold });
    // Fassade unter dem Balkon: Tür, Holzstapel, Schlitten
    B(-39.3, 6.2, 19.4, -35.7, 6.6, 19.5, deco(C.red)); text('SKIKELLER', -37.5, 6.4, 19.5, 0, 3, 0.4, '#f6f4ec'); for (const x of [-42.4, -33.6]) pane(x, 4.2, 19.4, 0, 1.3, 1.1);
    B(-46, 2.6, 19.4, -43.9, 4.5, 20.3, { ...LOG, col: 0x8a5a34 }); for (let i = 0; i < 12; i++) { const x = -45.75 + (i % 6) * 0.33, y = 3.15 + Math.floor(i / 6) * 0.62; cyl([x, y, 20.3], [x, y, 20.36], 0.15, 0.15, 6, deco(0xd9b27c)); }
    const sled = (x, y, z, deg, col, sl = 0) => { const p = thing(x, y, z, deg, sl); p(0, 0.3, 0, 0.62, 0.07, 1.35, deco(col)); for (const s of [-1, 1]) { p(s * 0.27, 0.02, 0, 0.06, 0.07, 1.6, deco(C.plank)); for (const v of [-0.45, 0.45]) p(s * 0.27, 0.05, v, 0.05, 0.27, 0.06, deco(C.plank)); } };
    sled(-40.6, 2.9, 20.5, 20, C.red); sled(-24.6, 7 - (19.4 - 16) * 7 / 12, 19.4, 10, C.blue, 30.2); sled(-19.8, 7 - (24.6 - 16) * 7 / 12, 24.6, 200, C.gold, 30.2);
  }

  /* ================================================================ Gondeln */
  // Stehende Gondel: Boden bei y, offen nach vorn und hinten (±v), innen begehbar, Dach begehbar, oben ein Hakenpunkt
  const gondola = (x, y, z, deg, col, nr, arm = 2.6) => {
    const p = thing(x, y, z, deg), w = 2.5, l = 3.2, h = 2.75, D = deco(C.white);
    p(0, -0.24, 0, w, 0.24, l, paint(C.dark, { foot: 'metal' })); p(0, h, 0, w + 0.1, 0.26, l + 0.1, paint(col, { foot: 'metal' })); p(0, h + 0.26, 0, w - 0.3, 0.1, l - 0.5, snow());
    for (const s of [-1, 1]) { p(s * (w / 2 - 0.06), 0, 0, 0.12, 1.06, l, paint(col, { foot: 'metal' })); p(s * (w / 2 - 0.06), h - 0.28, 0, 0.12, 0.28, l, deco(col)); p(s * (w / 2 - 0.05), 1.06, 0, 0.16, 0.07, l, D); for (const v of [-l / 2 + 0.07, -0.02, l / 2 - 0.07]) p(s * (w / 2 - 0.06), 1.06, v, 0.11, h - 1.3, 0.11, D); p(s * (w / 2 - 0.36), 0, 0, 0.42, 0.45, l - 0.7, deco(C.plank)); p.text(nr, s * (w / 2 + 0.01), 0.55, 0.8, s > 0 ? 90 : -90, 0.9, 0.7, '#ffffff'); }
    const t = p.pt(0, h + 0.2, 0); beam(t, [t[0], t[1] + arm - 0.3, t[2]], 0.2, 0.2, deco(C.dark)); p(0, h + arm - 0.4, 0, 0.72, 0.72, 0.72, HOOK); B(t[0] - 0.09, y + h - 0.12, t[2] - 0.09, t[0] + 0.09, y + h - 0.02, t[2] + 0.09, glow(C.warm)); lampAt(x, y + h - 0.3, z, 0xffc27a, 3, 6);
    return [x, y + h + arm, z];
  };
  const rope = (pts) => { for (let i = 0; i + 1 < pts.length; i++) { const [a, b] = [pts[i], pts[i + 1]], l = Math.hypot(b[0] - a[0], b[2] - a[2]), n = Math.max(1, Math.round(l / 7)), at = (t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - l * 0.09 * t * (1 - t), a[2] + (b[2] - a[2]) * t]; for (let j = 0; j < n; j++) wire(at(j / n), at((j + 1) / n), 0.055); } };
  // Hauptseil: Talstation -> Terrasse -> Piste -> Bergstation
  const g1 = gondola(-13.6, 7.4, 18.4, -24, C.red, '7'), g2 = gondola(-2.8, 13.3, -4.8, -24, C.gold, '12'), g3 = gondola(3.1, 16, -17.6, -24, C.pink, '4');
  rope([[-17.2, 5.6, 28.4], g1, [-9.2, 16.2, 8.4], g2, g3, [5.6, 22.9, -27.2]]);
  { const [x, z] = [-9.2, 8.4], y = P(z); O(x, y - 0.6, z, 0.42, 0.3, 16.2 - y, 8, paint(C.steel, { foot: 'metal', cell: 3 })); B(x - 1.5, 15.7, z - 0.2, x + 1.5, 16.05, z + 0.2, paint(C.red)); for (const s of [-1, 1]) cyl([x + s * 1.2, 16.2, z - 0.12], [x + s * 1.2, 16.2, z + 0.12], 0.34, 0.34, 8, deco(C.dark)); blob(x, 16.55, z, 0.44, 0.44, 0.44, HOOK); O(x, y - 0.3, z, 0.75, 0.6, 1.3, 8, paint(C.gold, { mat: 'hazard' })); }
  // Zweites Seil über den See: tiefer hängende Gondeln als Trittsteine
  const g4 = gondola(12.5, 6.4, 29.8, 70, C.blue, '21'), g5 = gondola(28.5, 9.2, 25.2, 70, C.lime, '3');
  rope([[-11.6, 7.6, 34.4], g4, g5, [44, 16.4, 19.5]]);

  /* ================================================================ Talstation */
  { const W = paint(C.cream), T = deco(C.red);
    wall('x', 28.6, 0.35, -30, -11, 0, 5, [[-20, -12.5, 0, 4.5]], W); wall('x', 39.05, 0.35, -30, -11, 0, 5, [], W);
    wall('z', -30, 0.35, 28.95, 39.05, 0, 5, [[32, 36, 0, 4.2]], W); wall('z', -11.35, 0.35, 28.95, 39.05, 0, 5, [[31, 35, 0, 4.2]], W);
    holed(-30.5, 28.1, -10.5, 39.8, 5, 5.35, [-27.4, 34.8, -24.4, 37.8], { ...SNOW, col: 0xe3eaf1 });
    for (const [a, b, c, d] of [[-30.62, 27.98, -10.38, 28.1], [-30.62, 28.1, -30.5, 39.8], [-10.5, 28.1, -10.38, 39.8]]) B(a, 4.78, b, c, 5.4, d, T);
    for (const [a, b, c, d] of [[-27.55, 34.65, -24.25, 34.86], [-27.55, 37.74, -24.25, 37.95], [-27.55, 34.86, -27.34, 37.74], [-24.46, 34.86, -24.25, 37.74]]) B(a, 4.95, b, c, 5.55, d, deco(C.gold));
    for (const [a, b] of [[-30, -20], [-12.5, -11]]) { B(a, 0, 28.56, b, 1.1, 28.6, deco(C.navy)); B(a, 1.1, 28.52, b, 1.2, 28.6, T); } B(-30.04, 0, 28.6, -30, 1.1, 32, deco(C.navy)); B(-30.04, 0, 36, -30, 1.1, 39.4, deco(C.navy)); B(-11, 0, 28.6, -10.96, 1.1, 31, deco(C.navy)); B(-11, 0, 35, -10.96, 1.1, 39.4, deco(C.navy));
    { const p = thing(-21.5, 5.35, 28.35, 180); p(0, 0, 0, 12.6, 1.5, 0.16, paint(C.navy, { cell: 4.2 })); p.text('TALSTATION', 0, 0.75, 0.09, 0, 9.5, 1.2, '#ffd23e'); p.text('TALSTATION', 0, 0.75, -0.09, 180, 9.5, 1.2, '#ffd23e'); p(0, 1.5, 0, 12.8, 0.1, 0.3, snow()); for (const u of [-6, 6]) p(u, -0.1, -0.3, 0.14, 1.4, 0.14, deco(C.dark)); }
    for (const x of [-27.6, -23.2]) pane(x, 1.6, 28.6, 180, 1.9, 1.5, { col: C.red }); pane(-11, 1.6, 37, 90, 1.7, 1.5, { col: C.red }); pane(-30, 1.6, 30.4, -90, 1.5, 1.5, { col: C.red });
    icicles([-30.4, 4.8, 28.04], [-10.6, 4.8, 28.04], 20, 0.75); lights([-30.4, 4.7, 27.95], [-20, 4.7, 27.95], 0.35, 12); lights([-14, 4.7, 27.95], [-10.5, 4.7, 27.95], 0.2, 4);
    tape([[-30, 28.6], [-11, 28.6], [-11, 39.1], [-30, 39.1]], 0, { mat: 'wood', col: 0xb58658, cell: 2.6 });
    // Seilscheibe, Gondel in der Halle
    O(-17.2, 4.15, 31.8, 2.3, 2.3, 0.3, 14, deco(C.gold, { cell: 2 })); O(-17.2, 4.0, 31.8, 0.42, 0.42, 0.95, 8, deco(C.dark)); for (let i = 0; i < 3; i++) R(-17.2, 4.1, 31.8, 4.3, 0.08, 0.28, i * 60, deco(C.red)); for (const s of [-1, 1]) beam([-17.2 + s * 2.2, 4.3, 31.8], [-17.2 + s * 0.5, 5.6, 28.4], 0.07, 0.07, deco(C.black, { cell: 30 }));
    { const p = thing(-14.6, 0.05, 34.6, 0), w = 2.4, l = 3, h = 2.5; p(0, 0, 0, w, 0.2, l, paint(C.dark)); p(0, h, 0, w, 0.24, l, paint(C.teal)); for (const v of [-1, 1]) { p(0, 0.2, v * (l / 2 - 0.06), w, 1, 0.12, paint(C.teal)); for (const u of [-w / 2 + 0.07, w / 2 - 0.07]) p(u, 1.2, v * (l / 2 - 0.07), 0.11, h - 1.2, 0.11, deco(C.white)); } p(0, 0.2, -1.05, 1.7, 0.42, 0.55, deco(C.plank)); p(0, 0.2, 1.05, 1.7, 0.42, 0.55, deco(C.plank)); }
    // Kasse, Drehkreuze, Bänke, Fundbüro
    B(-28.4, 0, 30.3, -23.6, 1.1, 32, paint(C.red)); B(-28.55, 1.1, 30.2, -23.45, 1.2, 32.15, deco(C.plank, { mat: 'wood' })); for (const x of [-28.3, -23.7]) B(x - 0.055, 1.2, 31.82, x + 0.055, 3.3, 31.93, deco(C.white)); B(-28.6, 3.05, 31.75, -23.4, 3.75, 32, deco(C.navy)); text('KASSE', -26, 3.4, 32, 0, 2.4, 0.6, '#ffd23e'); text('KASSE', -26, 3.4, 31.75, 180, 2.4, 0.6, '#ffd23e'); text('Preis: 1 Schneeball', -26, 0.62, 32, 0, 4.3, 0.55, '#f6f4ec'); B(-27.2, 1.2, 30.7, -26.5, 1.62, 31.2, paint(C.dark, { cell: 4.2 })); B(-25, 1.2, 31.2, -24.6, 1.4, 31.5, deco(C.white));
    for (const x of [-19.2, -17.4, -15.6]) { B(x - 0.13, 0, 29.4, x + 0.13, 1.05, 30.2, deco(C.steel)); B(x - 0.15, 1.05, 29.35, x + 0.15, 1.12, 30.25, deco(C.lime)); for (const a of [0.3, -0.3]) beam([x + 0.13, 0.75, 29.8], [x + 0.75, 0.75 + a, 29.8], 0.06, 0.06, deco(C.steel)); }
    B(-23.2, 0, 38.3, -12.4, 2.3, 39.05, { ...WOOD, col: C.plank }); for (let i = 0; i < 18; i++) { const x = -22.8 + i * 0.58, y = i % 2 ? 0.5 : 1.3; B(x - 0.12, y, 38.2, x + 0.12, y + 0.34, 38.32, deco([C.red, C.blue, C.gold, C.pink, C.lime, C.violet, C.teal][i % 7])); B(x + 0.12, y + 0.04, 38.2, x + 0.2, y + 0.2, 38.32, deco([C.red, C.blue, C.gold, C.pink, C.lime, C.violet, C.teal][i % 7])); } B(-21.6, 2.55, 38.95, -14, 3.25, 39.05, deco(C.navy)); text('312 linke Handschuhe', -17.8, 2.9, 38.95, 180, 7.3, 0.6, '#f6f4ec');
    for (const [x, z, d] of [[-21.4, 34.2, 90], [-28.9, 37.4, 90]]) { const p = thing(x, 0, z, d); p(0, 0.42, 0, 2.6, 0.1, 0.5, { ...WOOD, cell: 3 }); for (const u of [-1, 1]) p(u, 0, 0, 0.1, 0.42, 0.45, deco(C.dark)); }
    k.pads.push({ x: -25.9, y: 0, z: 36.3, r: 1.15, vx: 0, vy: 20, vz: 0, max: 4.5 }); O(-25.9, 0, 36.3, 1.4, 1.35, 0.05, 12, deco(C.navy, { thin: true })); text('AUFS DACH', -25.9, 3.1, 39.05, 180, 4, 0.8, '#24406e'); // Dachluke
    for (const [x, z] of [[-26, 31.4], [-20, 35.6], [-14, 32]]) { B(x - 0.9, 4.84, z - 0.09, x + 0.9, 4.93, z + 0.09, glow(0xffe2b0)); lampAt(x, 4.7, z, 0xffdca8, 6, 12); }
    // Dach: Lüfter, Schneemänner-Trio, Kisten
    B(-21.5, 5.35, 33.4, -19.3, 6.6, 35.6, paint(C.steel, { mat: 'sheet' })); O(-20.4, 6.6, 34.5, 0.75, 0.75, 0.22, 9, deco(C.dark)); B(-16.6, 5.35, 36.4, -13.4, 6.5, 37.4, { ...SNOW, col: 0xd3deea });
    for (const [i, x] of [-16, -15, -14].entries()) { blob(x, 6.72, 36.9, 0.3, 0.27, 0.3, snow()); blob(x, 7.12, 36.9, 0.21, 0.2, 0.21, snow()); cyl([x, 7.13, 36.72], [x, 7.1, 36.4], 0.05, 0.01, 5, deco(C.orange)); O(x, 7.26, 36.9, 0.17, 0.14, 0.18, 7, deco([C.red, C.black, C.blue][i])); }
  }

  /* ================================================================ Bergstation */
  { const W = paint(C.red), T = deco(C.cream), y = 14;
    pointed(B(-5, y, -38.4, 17, 19.4, -38, RUN), -1, 0); B(-5, 19.4, -38.4, 17, 19.8, -27, { ...SNOW, col: 0xe3eaf1 });
    wall('x', -27.4, 0.4, -5, 17, y, 19.4, [[2, 10, y, 18.4]], W); B(-5, y, -31, -4.6, 19.4, -27.4, W); B(16.6, y, -31, 17, 19.4, -27.4, W);
    for (const [a, b, c, d] of [[-5.12, -27, 17.12, -26.88], [-5.12, -38.4, -5, -27], [17, -38.4, 17.12, -27]]) B(a, 19.15, b, c, 19.86, d, T);
    for (const x of [-5.05, 17.05]) B(x - 0.22, y, -38.42, x + 0.22, 19.4, -37.98, deco(C.navy)); for (const [a, b] of [[1.84, 2.03], [9.97, 10.16]]) B(a, y, -27, b, 18.4, -26.86, T); B(1.84, 18.4, -27, 10.16, 18.62, -26.84, T);
    { B(2.4, 18.66, -26.95, 9.6, 19.12, -26.9, deco(C.navy)); text('BERGSTATION', 6, 18.89, -26.9, 0, 4.4, 0.44, '#ffd23e'); }
    for (const x of [-2.9, 0.1]) pane(x + 0.2, 15.5, -27, 0, 1.5, 1.7, { col: C.cream }); for (const x of [11.8, 15]) pane(x, 15.5, -27, 0, 1.5, 1.7, { col: C.cream });
    icicles([-5, 19.17, -26.86], [17, 19.17, -26.86], 22, 0.7); lights([-5, 19.05, -26.7], [2, 19.05, -26.7], 0.35, 9); lights([10, 19.05, -26.7], [17, 19.05, -26.7], 0.35, 9);
    // Buchstaben auf dem Dach
    { const bar = (a, b, c, d) => [[a, b], [c, b], [c, d], [a, d]], stem = bar(0, 0, 1.2, 6), up = bar(1.2, 4.8, 2.8, 6), mid = bar(1.2, 2.4, 2.8, 3.6), GL = { G: [4, [[0, 0.8], [0.8, 0], [1.2, 0], [1.2, 6], [0.8, 6], [0, 5.2]], bar(1.2, 4.8, 3.9, 6), bar(1.2, 0, 2.8, 1.2), [[2.8, 0], [3.2, 0], [4, 0.8], [4, 3.2], [2.8, 3.2]], bar(2.1, 2.1, 2.8, 3.2)], I: [1.2, stem], P: [4, stem, up, mid, [[2.8, 2.4], [3.3, 2.4], [4, 3.1], [4, 5.3], [3.3, 6], [2.8, 6]]], F: [3.9, stem, bar(1.2, 4.8, 3.9, 6), bar(1.2, 2.5, 3.4, 3.7)], E: [3.8, stem, bar(1.2, 4.8, 3.8, 6), bar(1.2, 2.4, 3.4, 3.6), bar(1.2, 0, 3.8, 1.2)], L: [3.6, stem, bar(1.2, 0, 3.6, 1.2)] };
      const g = [...'GIPFEL'].map((c) => GL[c]), w = g.reduce((t, q) => t + q[0] + 1, -1), e = 14.4 / w; let u = -w / 2; for (const [a, ...parts] of g) { for (const q of parts) X('z', -27.5, -27.05, q.map(([m, h]) => [6 + (u + m) * e, 20.35 + h * e]), deco(C.gold, { cell: 9 })); u += a + 1; }
      B(-1.4, 19.8, -27.75, 13.4, 20.9, -27.55, paint(C.navy)); B(-1.5, 20.2, -27.6, 13.5, 20.36, -27.0, deco(C.dark)); for (const x of [-1, 3.7, 8.3, 13]) beam([x, 19.8, -28.7], [x, 22.4, -27.62], 0.1, 0.1, deco(C.dark)); }
    // Dach: Seilscheibe, Gondel am Anschlag, Satellitenschüssel, Schneehaufen
    O(5.6, 22.5, -29.9, 2.1, 2.1, 0.3, 14, deco(C.gold, { cell: 2 })); O(5.6, 19.8, -29.9, 0.5, 0.42, 3.4, 8, paint(C.dark, { foot: 'metal' })); for (let i = 0; i < 3; i++) R(5.6, 22.45, -29.9, 4, 0.08, 0.26, i * 60 + 20, deco(C.red)); blob(5.6, 23.7, -29.9, 0.44, 0.44, 0.44, HOOK);
    B(-4.2, 19.8, -36.8, -1.4, 21, -34.6, paint(C.steel, { mat: 'sheet' })); O(-2.8, 21, -35.7, 0.8, 0.8, 0.2, 9, deco(C.dark)); hull([[11, 19.8, -37], [16.4, 19.8, -37], [11, 19.8, -33.6], [16.4, 19.8, -33.6], [12, 21.1, -36.4], [15.4, 21.2, -36.2], [12.2, 21, -34.6], [15.2, 21.1, -34.8]], { ...SNOW, col: 0xd3deea }); cyl([15.6, 21.6, -30], [15.2, 21.75, -29.6], 0.9, 0.35, 9, deco(C.white)); O(15.7, 19.8, -30.1, 0.08, 0.08, 1.9, 5, deco(C.dark));
    tape([[-5, -38], [17, -38], [17, -26.9], [-5, -26.9]], y, { mat: 'checker', col: 0x7f93ad, cell: 2.6 });
    // Innen: Seilhalle, Leitstand, Bank, Automat, Uhr
    B(11.6, y, -31.2, 16.6, 15.1, -30.95, W); B(11.6, y, -30.95, 11.85, 15.1, -29.2, W); B(11.5, 15.1, -31.3, 16.6, 15.2, -30.85, deco(C.plank)); B(13, 15.2, -31.15, 15.4, 15.55, -30.9, paint(C.dark, { cell: 4.2 })); for (let i = 0; i < 6; i++) B(13.15 + i * 0.38, 15.55, -31.1, 13.35 + i * 0.38, 15.62, -30.95, glow([0x4fe06a, 0xff3b30, 0xffc52e][i % 3])); B(12, 14.3, -31.24, 16.2, 14.9, -31.2, deco(C.gold, { mat: 'hazard' }));
    B(-4.5, y, -29.6, -3.4, 16.2, -28, paint(C.blue)); B(-3.4, 14.9, -29.45, -3.36, 15.95, -28.5, glow(0xbfe4ff)); { const p = thing(-0.4, y, -28.2, 0); p(0, 0.42, 0, 2.6, 0.1, 0.5, { ...WOOD, cell: 3 }); for (const u of [-1, 1]) p(u, 0, 0, 0.1, 0.42, 0.45, deco(C.dark)); }
    cyl([6, 18.75, -27.42], [6, 18.75, -27.5], 0.52, 0.52, 12, deco(C.white)); beam([6, 18.75, -27.52], [6, 19.1, -27.52], 0.05, 0.03, deco(C.black)); beam([6, 18.75, -27.52], [5.75, 18.6, -27.52], 0.06, 0.03, deco(C.red));
    B(-4, 18.25, -31.2, 0.6, 18.95, -31.1, deco(C.navy)); for (const x of [-3.6, 0.2]) B(x - 0.03, 18.95, -31.17, x + 0.03, 19.4, -31.13, deco(C.dark)); text('Nächste Gondel: gleich', -1.7, 18.6, -31.2, 180, 4.4, 0.46, '#ffd23e'); text('Nächste Gondel: gleich', -1.7, 18.6, -31.1, 0, 4.4, 0.46, '#ffd23e');
    for (let i = 0; i < 8; i++) tape([[-4.6 + i * 2.7, -31.32], [-3.25 + i * 2.7, -31.32], [-3.25 + i * 2.7, -31], [-4.6 + i * 2.7, -31]], y, { col: C.gold, h: 0.036 });
    for (const x of [-1, 6, 13]) { B(x - 1, 19.24, -34.1, x + 1, 19.34, -33.9, glow(0xffe2b0)); lampAt(x, 19.1, -34, 0xffdca8, 7, 13); }
    // Schneerampe aufs Dach (Westseite)
    hull([[-15.5, 14, -31], [-15.5, 14, -27], [-5.1, 19.8, -31], [-5.1, 19.8, -27], [-15.5, 13.5, -31], [-15.5, 13.5, -27], [-5.1, 13.5, -31], [-5.1, 13.5, -27]], { ...SNOW, col: 0xd3deea }); for (const x of [-13.4, -11, -8.6]) for (const s of [-1, 1]) hull([[x, -29], [x + 0.6, -29], [x - 0.05, -29 + s * 0.9], [x - 0.65, -29 + s * 0.9]].flatMap(([a, z]) => { const yy = 14 + (a + 15.5) * 5.8 / 10.4; return [[a, yy + 0.02, z], [a, yy - 0.04, z]]; }), deco(MOVE.slide, { thin: true, mat: 'paint' }));
    fence([-15.3, 14.1, -31.05], [-5.2, 19.75, -31.05], 5, C.red);
  }

  /* ================================================================ Hauptpiste */
  for (const x of [-10.6, -5.6, -0.6, 4.4, 9.4]) tape([[x - 1.25, -24], [x + 1.25, -24], [x + 1.25, 24], [x - 1.25, 24]], P, { mat: 'snow', col: C.piste }); // Walzspuren
  const berm = (x, z, w, deg, h = 1.6, y = P(z)) => { // Schneewall
    const p = thing(x, y, z, deg); p.hull([[-w / 2, -0.9, -0.95], [w / 2, -0.9, -0.95], [w / 2, -0.9, 0.95], [-w / 2, -0.9, 0.95], [-w / 2 + 0.25, h * 0.86, -0.3], [w / 2 - 0.4, h, -0.34], [w / 2 - 0.4, h, 0.34], [-w / 2 + 0.25, h * 0.86, 0.3]], { ...SNOW, col: 0xc9d6e6, cell: 1.6 });
    for (const [u, c] of [[-w / 2 + 0.5, C.red], [w / 2 - 0.65, C.red]]) { p(u, h * 0.7, 0, 0.08, 1.15, 0.08, deco(c)); p(u, h * 0.7 + 1.15, 0, 0.14, 0.14, 0.14, deco(C.white)); }
  };
  const banner = (x, z, w, deg, t, col, ink = '#ffffff', y = P(z)) => { // Werbebande als Deckung
    const p = thing(x, y, z, deg); p(0, -0.7, 0, w, 1.95, 0.26, paint(col)); p(0, 1.25, 0, w + 0.1, 0.1, 0.36, snow()); for (const v of [1, -1]) { p.text(t, 0, 0.68, 0.135 * v, v > 0 ? 0 : 180, w * 0.92, 0.82, ink); p(0, 0.02, v * 0.14, w, 0.1, 0.03, deco(C.white)); }
  };
  const net = (x, z0, z1, h = 1.25) => { hull([x - 0.07, x + 0.07].flatMap((a) => [z0, z1].flatMap((z) => [[a, P(z) + h, z], [a, P(z) - 0.4, z]])), { mat: 'stripes', col: 0xf0662a, foot: 'sand', cell: 2 }); for (let i = 0; i <= 3; i++) { const z = z0 + (z1 - z0) * i / 3; O(x, P(z) - 0.4, z, 0.06, 0.05, h + 0.75, 5, deco(C.dark, { cell: 9 })); } }; // Fangnetz
  const kicker = (x0, x1, z0, z1, lift) => { hull([x0, x1].flatMap((x) => [[x, P(z0), z0], [x, P(z0) + lift, z1], [x, P(z0) - 0.8, z0], [x, P(z1) - 0.8, z1]]), { mat: 'plain', col: MOVE.slide, foot: 'metal', cell: 1.7 }); for (const x of [x0, x1]) hull([x - 0.09, x + 0.09].flatMap((a) => [[a, P(z0) + 0.02, z0 + 0.3], [a, P(z0) + lift + 0.12, z1 + 0.04], [a, P(z0) - 0.6, z0 + 0.3], [a, P(z1) - 0.6, z1 + 0.04]]), deco(C.red)); const m = (x0 + x1) / 2, y = (z) => P(z0) + lift * (z - z0) / (z1 - z0); for (const z of [z0 + 1.2, z0 + 2.6]) chevron(m, z, 0.9, 0.6, 0.4, y, { col: 0xff8a1f }); }; // Schanze mit flachem Tisch
  const rail = (x, z0, z1, h = 0.42, w = 0.8) => { hull([x - w / 2, x + w / 2].flatMap((a) => [z0, z1].flatMap((z) => [[a, P(z) + h, z], [a, P(z) + h - 0.24, z]])), { mat: 'plain', col: MOVE.slide, foot: 'metal', cell: 2 }); for (let i = 0; i < 4; i++) { const z = z0 + 0.6 + (z1 - z0 - 1.2) * i / 3; for (const s of [-1, 1]) beam([x + s * w * 0.3, P(z) + h - 0.2, z], [x + s * w * 0.5, P(z) - 0.3, z], 0.09, 0.09, deco(C.dark)); } };
  // Skispuren: zeigen, wie der Hang läuft
  const track = (x, z0, z1, amp, n, ph, y) => { const at = (i) => [x + Math.sin(ph + i * 0.95) * amp, z0 + (z1 - z0) * i / n]; for (let i = 0; i < n; i++) { const [a, b] = at(i), [c, d] = at(i + 1), l = Math.hypot(c - a, d - b), u = (d - b) / l * 0.17, v = (a - c) / l * 0.17; for (const s of [-1, 1]) stripe(a + u * s, b + v * s, c + u * s, d + v * s, 0.1, y, { mat: 'snow', col: 0xa4b8d4, h: 0.052 }); } };
  track(4.5, -23.4, 23, 1.5, 17, 0, P); track(-13.4, -22.6, -4.4, 0.8, 7, 1, P); track(-19.6, 16.6, 27.6, 1.1, 5, 2, (z) => 7 - (z - 16) * 7 / 12); track(-24.4, 16.6, 27.2, 0.7, 4, 0.4, (z) => 7 - (z - 16) * 7 / 12);
  // Deckung und Spielzeug, die Spur um x = 4 bleibt von oben bis unten frei
  berm(-7.6, -18.6, 5, 8, 1.8); banner(9.6, -20.4, 5.4, -6, 'SCHWUNG HOLEN!', C.blue); berm(9.4, -3.6, 4.6, 5, 1.9); banner(-1.4, 0.6, 5, 7, 'WER BREMST, VERLIERT', C.pink); berm(-5, 15.6, 5, -8, 1.6); banner(8.8, 6.6, 4.8, -5, 'BREMSEN: 5 €', C.teal); berm(-14.8, -1, 5, 84, 2.1); berm(10.6, 11.4, 3.6, -12, 2.2);
  kicker(7.8, 11.4, -15.4, -10.4, 0.5); kicker(-4.4, -0.8, 5.2, 10.2, 0.45); kicker(-9.7, -7.5, -15.4, -12.4, 0.55); rail(7.3, -6.2, 2.2); net(12.4, -20, -14); net(12.4, -5, 1); net(12.4, 10, 16);
  { // Felskanzel: von oben fährt man flach drauf, talseitig fällt sie 3 m ab
    hull([[-4.0, P(-12) - 0.9, -12], [1.6, P(-12) - 0.9, -12], [-4.9, P(-4.4) - 1, -4.6], [2.3, P(-4.4) - 1, -4.9], [-4.8, P(-8) + 0.9, -8.2], [2.2, P(-8) + 1.1, -7.8], [-3.7, 11.6, -9], [1.2, 11.6, -9.2], [-4.0, 11.5, -5.5], [1.5, 11.5, -5.3]], { mat: 'rock', col: C.stone, foot: 'stone', cell: 1.6 });
    hull([[-3.6, P(-13.4) - 0.12, -13.4], [1.1, P(-13.4) - 0.12, -13.4], [-3.6, P(-13.4) - 0.9, -13.4], [1.1, P(-13.4) - 0.9, -13.4], [-3.55, 12.3, -8.9], [1.05, 12.3, -8.9], [-3.75, 11.95, -5.35], [1.3, 11.95, -5.2], [-3.75, 11.5, -5.35], [1.3, 11.5, -5.2]], { ...SNOW, col: 0xd9e2ed, cell: 1.8 });
    chevron(-1.25, -11.6, 0.9, 0.6, 0.4, (z) => P(-13.4) - 0.12 + (z + 13.4) * (12.3 - P(-13.4) + 0.12) / 4.5, { col: MOVE.slide }); fir(-3, 12, -7.4, 3.2); icicles([-3.6, 11.52, -5.32], [1.2, 11.52, -5.17], 9, 0.8); }
  { // Schneetunnel mit Rail auf dem Dach
    const cx = -8.6, z0 = -8, z1 = 0, T = { ...SNOW, col: 0xc9d6e6, cell: 1.8 }, ext = (pts, o = T) => hull(pts.flatMap(([u, h]) => [z0, z1].map((z) => [cx + u, P(z) + h, z])), o);
    for (const s of [-1, 1]) { ext([[s * 2.75, -0.7], [s * 2.5, 2.5], [s * 1.75, 2.5], [s * 1.75, -0.7]]); ext([[s * 2.5, 2.5], [s * 1.75, 2.5], [s * 0.95, 3.35], [s * 1.15, 4]]); beam([cx + s * 1.7, P(z0) + 2.42, z0 + 0.3], [cx + s * 1.7, P(z1) + 2.42, z1 - 0.3], 0.1, 0.1, glow(s < 0 ? 0xff5aa8 : 0x3fb4ff, { cell: 4 })); lampAt(cx + s * 1.2, P(-4 + s * 2) + 2.3, -4 + s * 2, s < 0 ? 0xff7ab8 : 0x6fc0ff, 5, 7); }
    ext([[-1.15, 4], [1.15, 4], [-0.95, 3.35], [0.95, 3.35]]); ext([[-0.42, 4.26], [0.42, 4.26], [-0.42, 3.98], [0.42, 3.98]], { mat: 'plain', col: MOVE.slide, foot: 'metal', cell: 2 });
    for (const [z, c] of [[z0 - 0.06, C.pink], [z1 + 0.06, C.gold]]) { const q = [[-2.85, -0.5], [-2.6, 2.6], [-1.2, 4.12], [1.2, 4.12], [2.6, 2.6], [2.85, -0.5]]; for (let i = 0; i < 5; i++) beam([cx + q[i][0], P(z) + q[i][1], z], [cx + q[i + 1][0], P(z) + q[i + 1][1], z], 0.24, 0.3, i % 4 ? deco(c) : paint(c, { cell: 4.2, foot: 'wood' })); const s = z < -4 ? -1 : 1; B(cx - 1.35, P(z) + 3.45, z + (s < 0 ? -0.2 : 0.1), cx + 1.35, P(z) + 4.15, z + (s < 0 ? -0.1 : 0.2), deco(C.navy)); text('TUNNEL', cx, P(z) + 3.8, z + s * 0.2, s < 0 ? 180 : 0, 2.3, 0.6, '#ffd23e'); } }
  // Slalomtore
  for (const [i, z] of [-19.4, -14.4, -9.4, -4.4, 0.6, 5.6, 10.6].entries()) { const x = i % 2 ? 6.15 : 2, c = i % 2 ? C.blue : C.red, y = P(z); for (const u of [-0.4, 0.4]) O(x + u, y + 0.01, z, 0.035, 0.035, 1.74, 5, deco(c, { cell: 9 })); B(x - 0.4, y + 0.75, z - 0.02, x + 0.4, y + 1.45, z + 0.02, deco(c)); }
  // Starthaus und Ziel
  { const z = -24.7; for (const x of [0.4, 8]) B(x - 0.16, 13.7, z - 0.16, x + 0.16, 18.4, z + 0.16, { ...WOOD, col: 0x7c4a26 }); hull([[-0.3, 18.2, z - 1], [8.7, 18.2, z - 1], [-0.3, 18.2, z + 1], [8.7, 18.2, z + 1], [-0.3, 19.1, z], [8.7, 19.1, z]], { decor: true, ...SNOW, cell: 3 }); B(0.6, 17.2, z - 0.08, 7.8, 18.2, z + 0.08, deco(C.red)); text('START', 4.2, 17.7, z - 0.08, 180, 4.6, 0.86, '#ffffff'); text('START', 4.2, 17.7, z + 0.08, 0, 4.6, 0.86, '#ffffff'); tape([[0.8, -24.35], [7.6, -24.35], [7.6, -24.05], [0.8, -24.05]], 14, { col: C.red, h: 0.03 }); }
  { const z = 24.6, ph = (i) => { const a = Math.PI * i / 8; return [2.6 - Math.cos(a) * 6.2, 1.95 + Math.sin(a) * 4.4, z]; }; for (const x of [-3.6, 8.8]) O(x, 0.01, z, 0.6, 0.55, 1.93, 8, paint(C.red)); // Zielbogen
    for (let i = 0; i < 8; i++) cyl(ph(i), ph(i + 1), 0.55, 0.55, 8, paint(i % 2 ? C.white : C.red, { cell: 1.2 })); B(-0.9, 4.15, z - 0.1, 6.1, 5.55, z + 0.1, paint(C.navy, { cell: 4.2 })); text('ZIEL', 2.6, 4.92, z - 0.1, 180, 4, 1.05, '#ffd23e'); text('ZIEL', 2.6, 4.92, z + 0.1, 0, 4, 1.05, '#ffd23e'); text('Kakao gibt es oben', 2.6, 4.38, z - 0.1, 180, 4.8, 0.34, '#f6f4ec'); text('Kakao gibt es oben', 2.6, 4.38, z + 0.1, 0, 4.8, 0.34, '#f6f4ec');
    for (let i = 0; i < 14; i++) for (let j = 0; j < 2; j++) if ((i + j) % 2) tape([[-2.9 + i * 0.8, 24.1 + j * 0.5], [-2.1 + i * 0.8, 24.1 + j * 0.5], [-2.1 + i * 0.8, 24.6 + j * 0.5], [-2.9 + i * 0.8, 24.6 + j * 0.5]], 0, { col: C.black, h: 0.03 });
    { const p = thing(-6.6, 0, 22.9, 12); p(0, P(22.9) - 0.6, 0, 3, 3.3, 0.24, paint(C.black)); p.text('BESTZEIT', 0, 2.6, 0.125, 0, 2.6, 0.55, '#ffd23e'); p.text('0:42,0 Oma Erna', 0, 1.95, 0.125, 0, 2.7, 0.44, '#f6f4ec'); p.text('3:58,1 du', 0, 1.4, 0.125, 0, 2.2, 0.44, '#ff7a5c'); p(0, P(22.9) + 2.7, 0, 3.2, 0.1, 0.4, snow()); } }
  { // Starthaus mit Uhr
    const p = thing(11.2, 14, -25.4, 0); p(0, -0.6, 0, 2.6, 3.5, 2.6, LOG); p.hull([[-1.7, 2.9, -1.7], [1.7, 2.9, -1.7], [-1.7, 2.9, 1.7], [1.7, 2.9, 1.7], [-1.7, 3.75, 0], [1.7, 3.75, 0]], { ...SNOW, col: 0xe3eaf1 }); pane(11.2, 15.1, -24.1, 0, 1.2, 1.1, { col: C.blue }); pane(9.9, 15.1, -25.4, -90, 1.2, 1.1, { col: C.blue }); cyl([11.2, 17.1, -24.02], [11.2, 17.1, -23.92], 0.42, 0.42, 10, deco(C.white)); beam([11.2, 17.1, -23.9], [11.2, 17.4, -23.9], 0.06, 0.03, deco(C.red)); }
  // Pistenraupe
  { const p = thing(-10.4, P(8.8) - 0.03, 8.8, 194, TILT), K = paint(C.black, { cell: 2 }), side = [[-2.2, 0.4], [-1.75, 0], [1.75, 0], [2.2, 0.4], [2.2, 0.8], [1.75, 1.05], [-1.75, 1.05], [-2.2, 0.8]];
    for (const s of [-1, 1]) { p.hull([0.72, 1.5].flatMap((u) => side.map(([v, h]) => [s * u, h, v])), K); for (const v of [-1.4, -0.5, 0.4, 1.3]) cyl(p.pt(s * 1.5, 0.52, v), p.pt(s * 1.56, 0.52, v), 0.33, 0.33, 7, deco(C.gold)); }
    p(0, 0.5, 0, 1.5, 0.75, 4.4, paint(C.red)); p(0, 1.05, 0.9, 2.7, 0.55, 2.4, paint(C.red)); p.hull([[-1.15, 1.05, -1.9], [1.15, 1.05, -1.9], [-1.15, 1.05, -0.3], [1.15, 1.05, -0.3], [-1.1, 2.55, -1.3], [1.1, 2.55, -1.3], [-1.1, 2.55, -0.35], [1.1, 2.55, -0.35]], paint(0x274a78)); p(0, 2.55, -0.8, 2.4, 0.14, 1.25, deco(C.red)); p(0, 2.69, -0.8, 0.26, 0.24, 0.26, glow(0xff9a1e));
    for (const s of [-1, 1]) { p(s * 0.8, 1.25, -1.95, 0.3, 0.22, 0.08, glow(0xfff0c0)); p(s * 1.13, 1.05, -1.1, 0.1, 1.5, 0.1, deco(C.red)); } p.hull([[-1.9, -0.05, -2.75], [1.9, -0.05, -2.75], [-1.9, 0.95, -2.95], [1.9, 0.95, -2.95], [-1.9, -0.05, -2.6], [1.9, -0.05, -2.6], [-1.9, 0.95, -2.8], [1.9, 0.95, -2.8]], paint(C.gold)); for (const s of [-1, 1]) p(s * 0.6, 0.35, -2.35, 0.14, 0.14, 0.8, deco(C.dark)); p(0, 0.05, 2.65, 2.9, 0.32, 0.6, deco(C.gold)); for (const s of [-1, 1]) p(s * 0.5, 0.3, 2.3, 0.12, 0.3, 0.6, deco(C.dark)); }
  // Jemand hat die Kurve nicht gekriegt: Beine und Ski ragen aus dem Schnee
  const stuck = (x, y, z, deg, col) => { const p = thing(x, y, z, deg); p.hull([[-0.8, -0.2, -0.7], [0.8, -0.2, -0.7], [0.8, -0.2, 0.7], [-0.8, -0.2, 0.7], [-0.4, 0.3, -0.35], [0.4, 0.3, -0.35], [0.4, 0.3, 0.35], [-0.4, 0.3, 0.35]], snow()); for (const s of [-1, 1]) { beam(p.pt(s * 0.15, 0.1, 0), p.pt(s * 0.32, 1.0, s * 0.18), 0.22, 0.22, deco(col)); const f = [s * 0.33, 1.02, s * 0.2]; p(f[0], f[1], f[2], 0.18, 0.16, 0.36, deco(C.black)); beam(p.pt(f[0] - s * 0.1, f[1] + 0.2, f[2] - 0.85), p.pt(f[0] + s * 0.12, f[1] + 0.26, f[2] + 0.85), 0.13, 0.04, deco(C.lime)); } };
  stuck(-16.6, P(-6.6), -6.6, 25, C.pink); stuck(15.6, 0, 26.2, 70, C.blue);

  /* ================================================================ Schlepplift (schiebt bergauf) und Zauberteppich */
  { const x0 = 13.3, x1 = 16.3, D = deco(C.steel);
    for (let i = 0; i < 7; i++) { const z = 20.6 - i * 6.6; push(x0, z - 1.85, x1, z + 1.85, 6.5); }
    for (const z of [18.6, 6, -7, -19.6]) { const y = P(z); O(12.4, y - 0.08, z, 0.2, 0.15, 5.7, 6, paint(C.steel, { foot: 'metal', cell: 3 })); beam([12.2, y + 5.4, z], [16.2, y + 5.4, z], 0.2, 0.2, deco(C.red)); for (const x of [13.6, 15.9]) cyl([x, y + 5.42, z - 0.4], [x, y + 5.42, z + 0.4], 0.12, 0.12, 6, deco(C.dark)); O(12.4, y - 0.12, z, 0.36, 0.33, 1.1, 7, deco(C.gold, { mat: 'hazard' })); }
    for (const x of [13.6, 15.9]) wire([x, P(24.6) + 5.3, 24.6], [x, P(-25) + 5.3, -25], 0.04);
    for (let i = 0; i < 8; i++) { const z = 22 - i * 6, y = P(z); B(15.88, y + 1.9, z - 0.02, 15.92, y + 5.25, z + 0.02, deco(C.dark, { cell: 9 })); B(15.45, y + 1.78, z - 0.05, 16.35, y + 1.9, z + 0.05, deco(C.orange)); }
    for (const [z, y] of [[25, P(24.6)], [-25.4, 14]]) { O(14.75, y - 0.06, z, 0.26, 0.22, 5.3, 7, paint(C.steel, { foot: 'metal', cell: 3 })); O(14.75, y + 5.2, z, 1.25, 1.25, 0.2, 11, deco(C.gold)); }
    const p = thing(18.2, 0, 22.4, 0); p(0, -0.4, 0, 2, 3, 2, paint(C.teal)); p(0, 2.6, 0, 2.5, 0.24, 2.5, paint(C.red)); p(0, 2.84, 0, 2.2, 0.12, 2.2, snow()); pane(17.2, 1.2, 22.4, -90, 1.1, 0.95, { shutter: false }); pane(18.2, 1.2, 23.4, 0, 1.1, 0.95, { shutter: false }); p.text('LIFT', 0, 2.4, 1.0, 0, 1.6, 0.4, '#f6f4ec');
    sign(12.2, P(22.9), 22.9, 0, 1.9, 1.15, ['SCHLEPPLIFT', 'Nicht hinsetzen!'], { col: C.red, up: 2 }); }
  { // Zauberteppich neben der Halfpipe
    const x0 = -36.3, x1 = -33.9; tape([[x0, -23.6], [x1, -23.6], [x1, -0.4], [x0, -0.4]], P, { col: C.dark, mat: 'dark', h: 0.02 }); for (const x of [x0 - 0.08, x1 + 0.08]) beam([x, P(-0.4) + 0.12, -0.4], [x, P(-23.6) + 0.12, -23.6], 0.16, 0.3, deco(C.gold, { cell: 5 }));
    for (let i = 0; i < 4; i++) { const z = -3 - i * 6; push(x0 + 0.15, z - 1.85, x1 - 0.15, z + 1.85, 9); }
    for (let i = 0; i < 6; i++) { const z = -2 - i * 4.2, y = P(z), c = [C.pink, C.gold, C.teal][i % 3], q = [[x0 - 0.3, y - 0.2], [x0 - 0.2, y + 2.1], [x0 + 0.5, y + 3], [x1 - 0.5, y + 3], [x1 + 0.2, y + 2.1], [x1 + 0.3, y - 0.2]]; for (let j = 0; j < 5; j++) beam([...q[j], z], [...q[j + 1], z], 0.12, 0.12, deco(c)); }
    sign(-32.4, 7, 1, 20, 2.7, 1.15, ['ZAUBERTEPPICH', 'fliegt nicht'], { col: C.violet, up: 2 }); }
  // Übungshang: Hütchen, Tannen, Fahnen
  for (const [x, z, c] of [[-29.6, -7, C.orange], [-27.4, -10.4, C.lime], [-29.8, -13.6, C.orange], [-27.2, -16.6, C.lime]]) { O(x, P(z) - 0.1, z, 0.3, 0.05, 0.75, 7, deco(c)); O(x, P(z) - 0.06, z, 0.42, 0.42, 0.1, 7, deco(c)); }
  berm(-26.6, -4.4, 4, -12, 1.4); { const z = -11.4, p = thing(-31, P(z), z, 0); p(0, -0.8, 0, 2.4, 2.4, 0.3, paint(C.lime)); p.text('SKISCHULE', 0, 1.15, 0.16, 0, 2.2, 0.5, '#24406e'); p.text('Heute: Aufstehen', 0, 0.6, 0.16, 0, 2.2, 0.36, '#ffffff'); p(0, 1.6, 0, 2.6, 0.1, 0.44, snow()); }

  /* ================================================================ Gletscher, Eishöhle, Spalte */
  const serac = (x, z, w, d, h, deg) => { const p = thing(x, G(z), z, deg), t = rnd(-0.3, 0.3); sides(p.hull([[-w / 2, -0.8, -d / 2], [w / 2, -0.8, -d / 2], [w / 2, -0.8, d / 2], [-w / 2, -0.8, d / 2], [-w * 0.4 + t, h * 0.8, -d * 0.36], [w * 0.36 + t, h, -d * 0.4], [w * 0.4 + t, h * 0.9, d * 0.36], [-w * 0.34 + t, h * 0.72, d * 0.4]], { ...ICE, col: 0x8cc4ea, cell: 1.8 }), 'ice', 'snow'); };
  serac(29.4, -9.6, 3.4, 1.5, 2.3, 12); serac(24.2, 5.6, 3.6, 1.4, 1.9, -14); serac(31.6, 8.4, 1.6, 2.6, 2.2, 20); serac(38.6, -21, 1.5, 3, 2.1, 10); serac(28.6, -26.2, 3.4, 1.5, 2.6, -6);
  for (const [z, d, h, a] of [[-19, 4, 2.2, -4], [-7.2, 4.4, 2.4, 3], [-0.4, 4.8, 2.3, -3], [6.6, 4.4, 2.5, 4]]) serac(18.1, z, 1.7, d, h, a); // Eiskante zur Piste
  { // Eisdiele: ein Stand für Eis auf dem Eis
    const p = thing(29.6, G(-18.6), -18.6, -12); p(0, -0.6, 0, 3.6, 1.65, 1.7, paint(C.pink)); p(0, 1.05, 0.05, 3.9, 0.1, 2, deco(C.white)); p(0, -0.6, -1.0, 3.6, 3.4, 0.25, paint(C.pink)); for (const u of [-1.7, 1.7]) p(u, 1.1, 0.75, 0.1, 1.6, 0.1, deco(C.white)); p.hull([[-2, 2.95, -1.15], [2, 2.95, -1.15], [-2, 2.55, 1.3], [2, 2.55, 1.3], [-2, 2.8, -1.15], [2, 2.8, -1.15], [-2, 2.4, 1.3], [2, 2.4, 1.3]], { mat: 'stripes', col: C.pink, foot: 'sand', cell: 2 });
    p(0, 1.19, -0.84, 3.34, 1.3, 0.04, deco(C.cream)); p(0, 0.05, 0.86, 3.2, 0.85, 0.05, deco(C.white)); p.text('EISDIELE', 0, 0.68, 0.89, 0, 2.6, 0.46, '#c8307c'); p.text('eine Sorte: kalt', 0, 0.28, 0.89, 0, 2.2, 0.3, '#24406e'); p(0, 1.45, -1.14, 3.2, 0.9, 0.05, deco(C.white)); p.text('EISDIELE', 0, 1.9, -1.17, 180, 2.9, 0.7, '#c8307c'); const c = p.pt(0, 2.75, -0.2); O(...c, 0.1, 0.52, 1.25, 8, deco(0xd99a4e, { mat: 'checker' })); blob(c[0], c[1] + 1.6, c[2], 0.62, 0.55, 0.62, deco(C.pink)); blob(c[0], c[1] + 2.25, c[2], 0.46, 0.42, 0.46, deco(C.cream)); blob(c[0], c[1] + 2.72, c[2], 0.14, 0.14, 0.14, deco(C.red)); }
  for (const z of [-27, -25.7]) chevron(23.1, z, 1.3, 0.7, 0.5, 14, { col: MOVE.slide }); for (const z of [-21.4, -17, -12.6]) chevron(23.1, z, 1.2, 0.8, 0.5, (q) => 14 - (q + 24) * 11.55 / 19, { col: MOVE.slide, h: 0.024 });
  // Warnschild an der Rutsche, Lichtschacht mit Geländer
  sign(20.2, 14, -25.4, 180, 2.6, 1.1, ['EISRUTSCHE', 'Hose danach nass'], { col: C.blue, up: 2 }); for (const x of [21.3, 24.9]) for (const z of [-20, -15]) { const y = 14 - (z + 24) * 11.55 / 19; crystal(x + (x > 23 ? 0.05 : -0.05), y, z, 0.9, x > 23 ? 0x49b8ff : 0x8a6cff, 3); }
  for (const [a, b] of [[[28.5, -3.1], [32.5, -3.1]], [[28.5, 3.1], [32.5, 3.1]]]) for (const h of [0.5, 0.95]) beam([a[0], G(a[1]) + h, a[1]], [b[0], G(b[1]) + h, b[1]], 0.07, 0.07, deco(C.orange)); for (const x of [28.5, 30.5, 32.5]) for (const z of [-3.1, 3.1]) O(x, G(z) - 0.2, z, 0.05, 0.05, 1.25, 5, deco(C.orange, { cell: 9 }));
  for (const c of [[[25.6, -13.4], [27.2, -12.2], [27.8, -10.8], [30.6, -8]], [[33.6, -7.4], [31.8, -6.4], [31, -5], [28.4, -4.6]], [[21.6, -2.4], [23.6, -1.4], [24.4, 0.6], [26.8, 1.4]], [[26, 13.6], [26.6, 11.4], [28.6, 10.4], [29.2, 8.4]], [[36, -23.6], [36.8, -20.4], [35.4, -18.6], [36.4, -15.6]]]) for (let i = 0; i < 3; i++) stripe(...c[i], ...c[i + 1], 0.2 - i * 0.05, G, { mat: 'plain', col: 0x4f9ad0, h: 0.02 }); // Risse im Gletscher
  // Halle: Kristalle, Säulen, Leuchtstreifen im Schacht, Yetis Wohnzimmer
  for (const [x, z, s, c] of [[21.4, 7, 1.7, 0x49b8ff], [21.5, 10.6, 1.2, 0x8a6cff], [27.3, -3.2, 1.3, 0x49b8ff], [32, 3.6, 1.2, 0x3fe0d0], [27.5, 3.9, 1.1, 0x8a6cff], [30.2, 12.2, 0.9, 0x49b8ff]]) crystal(x, 0, z, s, c); for (const [x, y, z, c] of [[22.6, 2, 8, 0x5fc0ff], [26, 3.6, 3, 0x6fb4ff], [30.4, 3.4, 5.5, 0x8f9cff], [30.5, 5, 0, 0x4fd8e0], [23.2, 4.2, -2, 0x5fc0ff]]) lampAt(x, y, z, c, 7, 11);
  O(27, 0, 8.6, 0.85, 0.6, 5.8, 7, { ...ICE, col: 0x9fd4f0 }); for (const [x, z, h] of [[24, 9.8, 1.5], [26.2, 11.4, 1.1], [29.8, 7.2, 1.3], [22.4, 4.4, 1.2], [25.4, 6.4, 0.9]]) O(x, HALL - h, z, 0.02, 0.24, h, 5, deco(0xbfe6f8, { cell: 9 }));
  for (const x of [28.72, 32.28]) for (const z of [-2.2, 2.2]) B(x - 0.1, 0.1, z - 0.08, x + 0.1, 9.2, z + 0.08, glow(0x23d4a8, { cell: 3 })); for (let i = 0; i < 4; i++) for (const s of [-1, 1]) { const y = 1.2 + i * 2; hull([[28.6, y, 0], [28.6, y - 0.6, s * 0.8], [28.6, y - 0.2, s * 0.8], [28.6, y + 0.4, 0]].flatMap(([a, b, c]) => [[a, b, c], [a + 0.03, b, c]]), glow(0x23d4a8, { thin: true })); }
  { const p = thing(30.6, 0, 11.5, 0); p(0, 0, 0, 2.6, 0.02, 2, { decor: true, thin: true, mat: 'carpet', col: C.red, cell: 3 }); const s = thing(31.2, 0, 11.6, 60), F = snow({ col: 0xeef3fa }); s(0, 0, 0, 1.3, 0.5, 1.1, paint(C.violet)); s(0, 0.5, 0.46, 1.3, 0.8, 0.24, paint(C.violet)); for (const q of [-1, 1]) s(q * 0.62, 0.3, 0, 0.24, 0.5, 1.14, deco(C.violet));
    const b = s.pt(0, 1.05, 0.05), h = s.pt(0, 1.85, -0.05), e = s.pt(0, 1.85, -0.36); blob(...b, 0.52, 0.6, 0.48, F); blob(...h, 0.4, 0.4, 0.38, F); R(e[0], e[1] - 0.2, e[2], 0.42, 0.34, 0.12, 60, deco(0x7fb0dc)); for (const q of [-1, 1]) { const g = s.pt(q * 0.1, 1.86, -0.44); B(g[0] - 0.05, g[1], g[2] - 0.05, g[0] + 0.05, g[1] + 0.1, g[2] + 0.05, deco(C.black)); beam(s.pt(q * 0.3, 2.1, 0), s.pt(q * 0.5, 2.45, -0.05), 0.12, 0.12, deco(0xd9c29a)); beam(s.pt(q * 0.42, 1.35, 0), s.pt(q * 0.62, 0.85, -0.5), 0.24, 0.24, F); beam(s.pt(q * 0.2, 0.62, -0.2), s.pt(q * 0.25, 0.1, -0.75), 0.26, 0.26, F); }
    B(29, 0, 9.4, 29.9, 0.6, 10, { ...WOOD, col: C.plank, decor: true }); B(29.05, 0.6, 9.45, 29.85, 1.3, 9.95, deco(C.dark)); B(29.13, 0.7, 9.95, 29.77, 1.22, 9.99, glow(0x9fd8ff)); B(31.5, 0, 9, 32.3, 1.75, 9.7, paint(C.white)); B(31.47, 0.7, 9.05, 31.5, 1.1, 9.11, deco(C.steel)); B(31.46, 1.12, 9, 31.5, 1.15, 9.7, deco(C.steel)); B(31.46, 1.3, 9.35, 31.5, 1.5, 9.55, deco(C.pink)); O(29.3, 0, 12.2, 0.05, 0.05, 1.7, 5, deco(C.dark)); O(29.3, 1.6, 12.2, 0.32, 0.18, 0.34, 7, glow(0xffb45a)); lampAt(29.8, 1.9, 11.6, 0xffb060, 6, 7); text('YETIS BUDE', 31.5, 3.3, 12.6, 180, 1.6, 0.4, '#24406e'); }
  { const p = thing(26.6, HALL + 0.55, 14, 0); p(0, 0, 0.06, 6.4, 1.05, 0.12, deco(C.navy)); p.text('EISHÖHLE', 0, 0.66, 0.13, 0, 3.8, 0.66, '#7fd8ff'); p.text('Yeti nicht füttern', 0, 0.2, 0.13, 0, 5, 0.32, '#f6f4ec'); p(0, 1.05, 0.06, 6.6, 0.1, 0.26, snow()); icicles([22.7, HALL, 14.02], [30.5, HALL, 14.02], 11, 0.9); }
  // Bobbahn vom Gletscher auf den See
  chute([[21, 8.32, 12.4], [21, 8.12, 14], [21, 6.9, 16.2], [21, 4.7, 18.8], [21, 2.6, 21.4], [21, 0.95, 23.8], [21, 0.02, 26.2], [21, -0.26, 28.4]], 1.75, { n: 3, arc: 52, cell: 1.7 }); for (const z of [16.6, 20.4]) for (const s of [-1, 1]) beam([21 + s * 1.2, z > 18 ? 3.4 : 6.6, z], [21 + s * 1.5, -0.3, z], 0.16, 0.16, paint(C.red, { cell: 4.2, foot: 'metal' })); { const z = 13.7; for (const s of [-1, 1]) O(21 + s * 1.85, 8, z, 0.09, 0.08, 3.2, 6, deco(C.red)); B(19.1, 10.3, z - 0.06, 22.9, 11.2, z + 0.06, deco(C.red)); text('BOBBAHN', 21, 10.86, z - 0.06, 180, 2.9, 0.56, '#ffffff'); text('ohne Bob', 21, 10.46, z - 0.06, 180, 1.7, 0.28, '#ffd23e'); text('BOBBAHN', 21, 10.75, z + 0.06, 0, 3.2, 0.66, '#ffffff'); }
  { // Skiverleih zwischen Höhle und Schlucht
    const p = thing(32.2, 0, 19.4, -8); p(0, -0.4, 0, 4.4, 3.3, 3.4, { mat: 'wood', col: 0x3f8f5a, foot: 'wood', cell: 1.8 }); p(0, 2.9, 0, 5.2, 0.3, 4.3, { ...SNOW, col: 0xe3eaf1 }); p(0, 2.82, 0, 5.3, 0.16, 4.4, deco(C.red)); for (const v of [1, -1]) { p(0, 1.95, v * 1.76, 3.7, 0.72, 0.08, deco(C.navy)); p.text('SKIVERLEIH', 0, 2.31, v * 1.81, v > 0 ? 0 : 180, 3.4, 0.6, '#ffd23e'); }
    { const e = p.pt(-0.9, 0.75, 1.7); pane(...e, -8, 1.5, 1.05, { shutter: false }); } p(1.2, -0.1, 1.74, 1, 1.95, 0.08, deco(0x5c3417, { mat: 'wood' })); p(1.52, 0.85, 1.8, 0.1, 0.1, 0.08, deco(C.gold)); for (let i = 0; i < 7; i++) { const e = p.pt(-1.5 + i * 0.5, 0, -1.95); skis(e[0], 0, e[2], -8, [C.pink, C.gold, C.red, C.lime, C.blue, C.orange, C.violet][i], 0.16); } p.hull([[-1.9, 3.2, -0.4], [-0.9, 3.2, -0.4], [-1.9, 3.2, 0.5], [-0.9, 3.2, 0.5], [-1.8, 4.5, -0.3], [-1, 4.5, -0.3], [-1.8, 4.5, 0.4], [-1, 4.5, 0.4]], paint(C.red, { mat: 'brick' })); }
  // Spalte und Schlucht
  k.pad(44, 5.2, -20.4, 14.6, [44, 14, -29.5]); O(44, 5.2, -20.4, 1.45, 1.4, 0.05, 12, deco(C.navy, { thin: true })); for (const [x, y, z, s, c] of [[42.4, 5.2, -14, 1.2, 0x49b8ff], [45.7, 5.2, -13, 1.1, 0x8a6cff], [42.4, 5.2, -22.8, 1.3, 0x3fe0d0], [34.4, 4.6, -10.6, 1.3, 0x49b8ff], [34.4, 2.4, 1, 1.1, 0x8a6cff], [34.4, 0.4, 11.6, 1.2, 0x49b8ff]]) crystal(x, y, z, s, c); lampAt(44, 7.2, -17, 0x6fc4ff, 7, 11); for (const x of [42, 46]) for (const y of [6.8, 8.8, 10.8]) for (const s of [-1, 1]) hull([[y, -15.5], [y - 0.7, -15.5 + s], [y - 0.25, -15.5 + s], [y + 0.45, -15.5]].flatMap(([h, z]) => [[x - 0.03, h, z], [x + 0.03, h, z]]), glow(0x23d4a8, { thin: true }));
  { const p = thing(38, 8.1, -11.96, 0); p(0, 0, 0, 5.6, 2, 0.12, deco(C.violet)); p(0, 2, 0.05, 5.8, 0.14, 0.4, snow()); p.text('SPALTE', -0.3, 1.36, 0.08, 0, 4.2, 0.9, '#f6f4ec'); p.text('bitte einzeln reinfallen', -0.3, 0.5, 0.08, 0, 4.4, 0.5, '#ffd23e'); p.hull([[2.3, 0.75, 0.06], [2.3, 1.75, 0.06], [3.5, 1.25, 0.06], [2.3, 0.75, 0.14], [2.3, 1.75, 0.14], [3.5, 1.25, 0.14]], glow(0x23d4a8)); } beam([48.72, 14.6, 21.98], [48.72, 14.6, -11.98], 0.14, 0.14, glow(0x9a6cff, { thin: true, cell: 12 })); icicles([42.05, 13.8, -23.8], [42.05, 12.05, -12.2], 9, 0.8); icicles([45.95, 13.9, -24], [45.95, 13.9, -12.2], 9, 0.8);
  // Der Yeti war einkaufen: Spuren von der Höhle zur Spalte
  for (let i = 0; i < 10; i++) { const x = 34.9 + i * 0.4 + (i % 2 ? 0.32 : -0.32), z = 5.6 - i * 1.62, a = -0.23, q = (u, v) => [x + Math.cos(a) * u + Math.sin(a) * v, z - Math.sin(a) * u + Math.cos(a) * v], y = (t) => 5.2 * (14 - t) / 26, F = { mat: 'snow', col: 0x7f9cc8, h: 0.02 }; tape([q(-0.17, 0.4), q(0.17, 0.4), q(0.27, -0.12), q(-0.27, -0.12)], y, F); for (const u of [-0.2, 0, 0.2]) tape([q(u - 0.08, -0.17), q(u + 0.08, -0.17), q(u, -0.42)], y, F); }
  { // Aussichtspunkt über der Surfwand
    const p = thing(48.9, 14, -17, 90); O(48.9, 14.01, -17, 0.12, 0.07, 1.14, 5, deco(C.steel)); cyl(p.pt(0, 1.45, -0.5), p.pt(0, 1.15, 0.45), 0.2, 0.13, 7, deco(C.blue)); sign(48.8, 14, -20.4, 90, 2.2, 1.0, ['Aussicht: 2 €', 'Nebel gratis'], { col: C.teal, up: 1.1 }); const b = thing(48.9, 14, -14, 90); b(0, 0.42, 0, 1.8, 0.09, 0.45, deco(C.plank)); for (const s of [-1, 1]) b(s * 0.7, -0.1, 0, 0.1, 0.52, 0.4, deco(C.dark)); }
  text('SURFWAND', 45.2, 5.6, 22.02, 0, 6.4, 1.3, '#ffffff'); text('Surfen ohne Meer', 45.2, 4.4, 22.02, 0, 6.2, 0.75, '#ffd23e'); // groß auf der Stirnseite
  for (let i = 0; i < 6; i++) { const q = (j) => [42.4 + j * 0.95, 2.5 + (j % 2 ? 0.55 : 0)], [a, b] = q(i), [c, d] = q(i + 1); hull([[a, b, 22], [c, d, 22], [a, b + 0.34, 22], [c, d + 0.34, 22], [a, b, 22.05], [c, d, 22.05], [a, b + 0.34, 22.05], [c, d + 0.34, 22.05]], deco(0x6fd8ff)); }

  /* ================================================================ Plateau: Podeste, Hubschrauber, Wegweiser, Wetterstation */
  for (const [i, [x, z, d]] of [[-13.6, -34, 8], [-22, -31.6, 14], [-30.2, -27.4, 10], [-39, -28.4, -8]].entries()) { const p = thing(x, 14, z, d); p(0, 0, 0, 2.9, 0.82, 2.9, { mat: 'plain', col: MOVE.hop, foot: 'wood', cell: 1.8 }); p.text(['1', '2', '3', 'auch gut'][i], 0, 0.42, 1.46, 0, 1.8, 0.62, '#ffffff'); p.text(['1', '2', '3', 'auch gut'][i], 1.46, 0.42, 0, 90, 1.8, 0.62, '#ffffff'); p(0, 0.82, 0, 2.2, 0.02, 2.2, deco(0xffc46a, { thin: true })); }
  cannon(-46.6, 14, -35.5, 15, J(0, 24, SOFF + 1.6), C.gold);
  { const x = 29.4, z = -34.4; O(x, 14, z, 4.3, 4.3, 0.03, 20, deco(C.navy, { thin: true, cell: 4 })); O(x, 14.03, z, 3.9, 3.9, 0.012, 20, deco(C.gold, { thin: true, cell: 4 })); O(x, 14.042, z, 3.6, 3.6, 0.012, 20, deco(C.navy, { thin: true, cell: 4 })); for (const [a, b, c, d] of [[-1.3, -1.6, -0.75, 1.6], [0.75, -1.6, 1.3, 1.6], [-0.75, -0.27, 0.75, 0.27]]) B(x + a, 14.054, z + b, x + c, 14.07, z + d, deco(C.white, { thin: true, mat: 'paint' }));
    const p = thing(x + 0.3, 14.05, z - 0.9, 68), H = paint(C.red, { foot: 'metal', cell: 2 }); p.hull([[-0.75, 0.55, -1.4], [0.75, 0.55, -1.4], [-0.75, 0.5, 1.3], [0.75, 0.5, 1.3], [-0.9, 1.3, -1.5], [0.9, 1.3, -1.5], [-0.9, 1.3, 1.5], [0.9, 1.3, 1.5], [-0.6, 2.25, -0.7], [0.6, 2.25, -0.7], [-0.6, 2.3, 1.2], [0.6, 2.3, 1.2], [-0.45, 0.9, -2.1], [0.45, 0.9, -2.1]], H); p.hull([[-0.72, 1.3, -1.72], [0.72, 1.3, -1.72], [-0.5, 2.1, -0.98], [0.5, 2.1, -0.98], [-0.72, 1.3, -1.4], [0.72, 1.3, -1.4], [-0.5, 2.1, -0.7], [0.5, 2.1, -0.7]].map(([a, b, c]) => [a, b, c - 0.06]), deco(0x274a78)); for (const s of [-1, 1]) { p(s * 0.86, 1.35, 0.1, 0.12, 0.62, 1.1, deco(0x274a78)); beam(p.pt(s * 0.95, 0.12, -1.6), p.pt(s * 0.95, 0.12, 1.5), 0.12, 0.12, deco(C.dark)); for (const v of [-0.9, 0.9]) beam(p.pt(s * 0.95, 0.12, v), p.pt(s * 0.55, 0.7, v), 0.09, 0.09, deco(C.dark)); }
    p.hull([[-0.32, 1.35, 1.3], [0.32, 1.35, 1.3], [-0.32, 1.95, 1.2], [0.32, 1.95, 1.2], [-0.12, 1.65, 5], [0.12, 1.65, 5], [-0.12, 1.95, 5], [0.12, 1.95, 5]], H); p(0, 1.5, 4.8, 0.1, 1.4, 0.6, deco(C.white)); p(0, 1.75, 4.2, 1.6, 0.07, 0.45, deco(C.white)); p(0.18, 1.4, 4.95, 0.05, 1.3, 0.12, deco(C.dark)); p(0, 2.3, 0.2, 0.24, 0.42, 0.24, deco(C.dark)); for (const a of [20, 110]) { const c = p.pt(0, a > 50 ? 2.66 : 2.72, 0.2); R(c[0], c[1], c[2], 7.4, 0.05, 0.3, a, deco(C.dark, { cell: 9 })); } p.text('BERGRETTUNG', 0.92, 0.95, 0.1, 90, 2, 0.34, '#ffffff'); p.text('BERGRETTUNG', -0.92, 0.95, 0.1, -90, 2, 0.34, '#ffffff'); }
  { // Lawinenhund mit Fässchen
    const p = thing(33.4, 14, -37.6, -32), W = deco(0xd9d2c4), K = deco(0x9a5a2c), D = deco(C.black); p.hull([[-0.36, 0.55, -0.95], [0.36, 0.55, -0.95], [-0.42, 0.5, 0.6], [0.42, 0.5, 0.6], [-0.3, 1.16, -0.95], [0.3, 1.16, -0.95], [-0.34, 1.28, 0.55], [0.34, 1.28, 0.55]], K); for (const [u, v] of [[-0.27, 0.42], [0.27, 0.42], [-0.25, -0.78], [0.25, -0.78]]) p(u, 0, v, 0.22, 0.6, 0.26, W);
    p(0, 1.12, 0.86, 0.62, 0.58, 0.56, W); p(0, 1.14, 1.26, 0.38, 0.3, 0.3, W); p(0, 1.36, 1.42, 0.18, 0.12, 0.06, D); for (const s of [-1, 1]) { p(s * 0.38, 1.12, 0.84, 0.12, 0.5, 0.34, K); p(s * 0.17, 1.46, 1.13, 0.1, 0.11, 0.05, D); } beam(p.pt(0, 1.08, -0.9), p.pt(0.12, 1.6, -1.35), 0.17, 0.17, W); cyl(p.pt(-0.3, 0.9, 0.86), p.pt(0.3, 0.9, 0.86), 0.21, 0.21, 7, deco(C.red)); }
  { const S1 = (x, z, c) => { B(x - 0.55, 14, z - 0.55, x + 0.55, 15.1, z + 0.55, { ...WOOD, col: c }); }; S1(23.4, -37.6, C.plank); S1(24.6, -37.9, C.orange); S1(23.9, -36.4, C.plank); B(23.3, 15.1, -38.1, 24.4, 16.1, -37.1, { ...WOOD, col: C.teal }); for (const [x, z, c] of [[36.6, -36.6, C.red], [37.4, -37.4, C.navy], [36.2, -37.8, C.gold]]) O(x, 14, z, 0.42, 0.42, 1.2, 8, paint(c, { cell: 3 })); }
  { const x = 46.6, z = -36.4; O(x, 14, z, 0.16, 0.08, 7.6, 6, paint(C.white, { cell: 4 })); blob(x, 21.8, z, 0.4, 0.4, 0.4, HOOK); for (let i = 0; i < 3; i++) { const a = i * 2.09; beam([x, 20.4, z], [x + Math.cos(a) * 0.8, 20.4, z + Math.sin(a) * 0.8], 0.05, 0.05, deco(C.dark)); blob(x + Math.cos(a) * 0.85, 20.4, z + Math.sin(a) * 0.85, 0.17, 0.14, 0.17, deco(C.red)); } cyl([x + 0.1, 19.2, z], [x + 1.9, 18.9, z + 0.5], 0.34, 0.18, 8, deco(C.orange)); B(x - 1.9, 14, z - 0.6, x - 0.7, 15.7, z + 0.6, { ...WOOD, col: C.white }); B(x - 2, 15.7, z - 0.7, x - 0.6, 15.85, z + 0.7, snow()); B(x - 1.7, 14.6, z + 0.6, x - 0.9, 15.3, z + 0.64, glow(0x9fe4ff)); }
  { const x = 19.4, z = -29.2; O(x, 13.8, z, 0.11, 0.09, 4.4, 6, { ...WOOD, cell: 4 }); for (const [i, [t, d, c]] of [['Kühlschrank 20 m', 20, C.red], ['Sonne 150 Mio. km', -35, C.gold], ['Mama anrufen', 60, C.pink], ['Runter: überall', 0, C.green]].entries()) { const p = thing(x, 17.7 - i * 0.52, z, d); p.hull([-0.13, 0.13].flatMap((v) => [[-1.4, 0, v], [1.2, 0, v], [1.55, 0.21, v], [1.2, 0.42, v], [-1.4, 0.42, v]]), deco(c)); for (const v of [1, -1]) p.text(t, 0, 0.21, 0.13 * v, v > 0 ? 0 : 180, 2.4, 0.32, '#ffffff'); } O(x, 18.2, z, 0.3, 0.02, 0.4, 7, snow()); }

  /* ================================================================ See: Eishockey, Eisangler, versunkene Gondel, Pinguine */
  { const Y = -0.3, L = (x0, z0, x1, z1, w, c, h = 0.018) => stripe(x0, z0, x1, z1, w, Y, { col: c, h }); L(20.5, 25.9, 20.5, 37.1, 0.3, C.red); L(12.6, 25.9, 12.6, 37.1, 0.3, C.blue); L(28.4, 25.9, 28.4, 37.1, 0.3, C.blue);
    for (let i = 0; i < 16; i++) { const p = (j) => [20.5 + Math.cos(j * 0.3927) * 2.5, 31.5 + Math.sin(j * 0.3927) * 2.5]; stripe(...p(i), ...p(i + 1), 0.16, Y, { col: C.blue, h: 0.03 }); } O(20.5, Y, 31.5, 0.35, 0.35, 0.04, 10, deco(C.blue, { thin: true }));
    const goal = (x, z, deg) => { const p = thing(x, Y, z, deg), N = { mat: 'grate', col: 0xd8dde2, foot: 'metal', cell: 3 }; for (const s of [-1, 1]) { beam(p.pt(s * 1.3, 0, 0), p.pt(s * 1.3, 1.5, 0), 0.13, 0.13, deco(C.red)); p.hull([[s * 1.3, 0, 0], [s * 1.3, 1.45, 0], [s * 1.3, 0, 1.2], [s * 1.3, 1.45, 0.6], [s * 1.22, 0, 0], [s * 1.22, 1.45, 0], [s * 1.22, 0, 1.2], [s * 1.22, 1.45, 0.6]], N); } beam(p.pt(-1.36, 1.5, 0), p.pt(1.36, 1.5, 0), 0.13, 0.13, deco(C.red)); p.hull([[-1.3, 0, 1.2], [1.3, 0, 1.2], [-1.3, 1.45, 0.6], [1.3, 1.45, 0.6], [-1.3, 0, 1.28], [1.3, 0, 1.28], [-1.3, 1.45, 0.68], [1.3, 1.45, 0.68]], N); p.hull([[-1.3, 1.42, 0], [1.3, 1.42, 0], [-1.3, 1.42, 0.68], [1.3, 1.42, 0.68], [-1.3, 1.48, 0], [1.3, 1.48, 0], [-1.3, 1.48, 0.68], [1.3, 1.48, 0.68]], N); };
    goal(6.2, 30.4, -90); goal(35, 30.4, 90); O(18.2, Y, 30.2, 0.14, 0.14, 0.07, 8, deco(C.black)); for (const [x, z, d] of [[17.4, 30.4, 30], [22.3, 33.2, 110]]) { const p = thing(x, Y, z, d); p(0, 0.03, 0, 0.07, 0.05, 1.5, deco(C.plank)); p(0.16, 0.03, 0.76, 0.4, 0.05, 0.1, deco(C.black)); }
    // Eisangler-Zelt mit Loch: an beiden Enden offen, man rutscht durch. Der First läuft bis über die Öffnungen, so kommt von oben jeder wieder runter
    { const p = thing(26.4, Y, 35.5, 97), T = (c) => ({ mat: 'plain', col: c, foot: 'sand', cell: 2 }); for (const [s, c] of [[-1, C.orange], [1, C.teal]]) {
        p.hull([-1.9, 1.9].flatMap((v) => [[s * 2.1, 0, v], [0, 3.3, v], [0, 3.06, v], [s * 1.95, 0, v]]), T(c));
        // Streifen und Schnee am First, je nur eine Fläche. t = 0 unten, 1 am First
        const bahn = (pts, d, o) => put([d, d - 0.05].flatMap((e) => pts.map(([t, v]) => p.pt(s * (2.1 * (1 - t) + 0.844 * e), 3.3 * t + 0.537 * e, v))), [pts.map((_, i) => i)], deco(C.cream, { thin: true, cell: 9, ...o })), W = { mat: 'snow', col: 0xe8eef5 };
        for (const v of [-0.76, 0.76]) bahn([[0.01, v - 0.38], [0.01, v + 0.38], [0.995, v + 0.38], [0.995, v - 0.38]], 0.02);
        bahn([[0.9, -1.9], [0.9, 1.9], [1, 1.9], [1, -1.9]], 0.035, W); for (const [a, b, t, e] of [[-1.7, -0.7, 0.79, -1.3], [-0.2, 1.1, 0.82, 0.3], [1.1, 1.9, 0.85, 1.6]]) bahn([[t, e], [0.9, b], [0.9, a]], 0.035, W);
      } O(...p.pt(0, 0, 0), 0.5, 0.5, 0.03, 10, glow(0x2a78c8, { thin: true })); O(...p.pt(0, 3.24, 1.75), 0.05, 0.04, 0.9, 5, deco(C.white)); const f = p.pt(0, 3.85, 1.75); B(f[0], f[1] - 0.18, f[2] - 0.02, f[0] + 0.7, f[1] + 0.2, f[2] + 0.02, deco(C.red));
      const s = p.pt(0.9, 0, 2.7); O(...s, 0.24, 0.24, 0.42, 7, deco(C.plank)); beam([s[0] - 0.2, s[1] + 0.5, s[2] - 0.2], p.pt(0.1, 1.2, 0.8), 0.05, 0.05, deco(C.dark)); wire(p.pt(0.1, 1.2, 0.8), p.pt(0.06, 0.02, 0.3), 0.014, { cell: 60 }); O(...p.pt(-0.8, 0, 2.6), 0.22, 0.28, 0.36, 8, deco(C.gold)); lampAt(...p.pt(0, 1.6, 0.3), 0x7fc0ff, 4, 5); }
    { const p = thing(23.2, -0.05, 38, 180); p(0, -0.3, 0, 2.7, 1.7, 0.2, paint(C.navy)); p.text('Ruhe!', 0, 1.05, 0.11, 0, 2.2, 0.5, '#ffd23e'); p.text('Der Fisch schläft', 0, 0.55, 0.11, 0, 2.5, 0.4, '#f6f4ec'); p(0, 1.4, 0, 2.8, 0.1, 0.32, snow()); }
    // Kabine 13 ist mal runtergefallen und festgefroren
    { const a = 24 * Math.PI / 180, b = 35 * Math.PI / 180, o = [14.6, -0.75, 34.2], q = (u, h, v) => { const x = u, y = h * Math.cos(a) - v * Math.sin(a), z = h * Math.sin(a) + v * Math.cos(a); return [o[0] + x * Math.cos(b) + z * Math.sin(b), o[1] + y, o[2] - x * Math.sin(b) + z * Math.cos(b)]; }, bx = (u0, h0, v0, u1, h1, v1, c) => hull([u0, u1].flatMap((u) => [h0, h1].flatMap((h) => [v0, v1].map((v) => q(u, h, v)))), c);
      bx(-1.25, 0, -1.6, 1.25, 1.35, 1.6, paint(C.red)); bx(-1.15, 1.35, -1.5, 1.15, 2.2, 1.5, paint(0x274a78)); bx(-1.3, 2.2, -1.65, 1.3, 2.45, 1.65, paint(C.red)); for (const [u, v] of [[-1.2, -1.55], [1.2, -1.55], [-1.2, 1.55], [1.2, 1.55], [-1.2, 0], [1.2, 0]]) bx(u - 0.07, 1.3, v - 0.07, u + 0.07, 2.25, v + 0.07, deco(C.white)); bx(-0.09, 2.4, -0.09, 0.09, 4.1, 0.09, deco(C.dark)); bx(-0.8, 2.44, -1.2, 0.8, 2.56, 1.2, snow());
      for (let i = 0; i < 7; i++) { const g = i * 0.9 + 0.3, r = 2.1 + rnd(0.5); R(14.6 + Math.cos(g) * r, Y - 0.1, 34.2 + Math.sin(g) * r, rnd(0.6, 1.1), 0.32, rnd(0.5, 0.8), rnd(90), deco(0xc6e6f6, { mat: 'ice' })); } sign(11, Y, 36.2, 200, 1.9, 0.85, ['KABINE 13', 'tiefergelegt'], { col: C.red, up: 0.95 }); }
    { // Eisstatue: der größte Pinguin am See
      const x = 24.4, z = 27.9, I = { ...ICE, col: 0x8fcdf0, cell: 1.5 }; O(x, Y - 0.1, z, 1.2, 1.2, 0.55, 8, { ...ICE, col: 0xc6e6f6 }); O(x, Y + 0.45, z, 0.75, 1.0, 0.9, 8, I); O(x, Y + 1.35, z, 1.0, 0.52, 1.0, 8, I); ball(x, Y + 2.75, z, 0.62, I, { n: 8 }); const p = thing(x, Y, z, 200); p.hull([[-0.16, 2.72, 0.5], [0.16, 2.72, 0.5], [-0.16, 2.55, 0.5], [0.16, 2.55, 0.5], [0, 2.55, 1.05]], deco(C.gold)); for (const s of [-1, 1]) { beam(p.pt(s * 0.75, 2.15, 0), p.pt(s * 1.5, 1.35, 0.15), 0.18, 0.5, { ...I, cell: 4.2 }); p(s * 0.24, 2.88, 0.5, 0.14, 0.16, 0.12, deco(C.navy)); } }
    { // Strafbank
      const W = paint(C.white); B(8.2, Y - 0.1, 32.9, 8.4, 2.1, 36.1, paint(C.blue)); B(8.4, Y - 0.1, 32.9, 9.9, 2.1, 33.08, W); B(8.4, Y - 0.1, 35.92, 9.9, 2.1, 36.1, W); B(8, 2.1, 32.7, 10.3, 2.3, 36.3, paint(C.red)); B(8.1, 2.3, 32.8, 10.2, 2.42, 36.2, snow()); B(8.5, 0.12, 33.2, 8.95, 0.24, 35.8, { ...WOOD, cell: 3 }); for (const z of [33.5, 35.5]) B(8.55, Y, z - 0.05, 8.9, 0.12, z + 0.05, deco(C.dark)); B(10.3, 2.02, 33, 10.36, 2.42, 36, deco(C.navy)); text('STRAFBANK', 10.36, 2.22, 34.5, 90, 2.7, 0.36, '#ffd23e'); }
    // Pinguine: wohnen hier eigentlich nicht
    for (const [x, z, d, s] of [[32.6, 34.6, 200, 1], [33.6, 35.2, 170, 0.85], [31.8, 35.6, 230, 0.7]]) { const p = thing(x, Y, z, d); O(x, Y, z, 0.24 * s, 0.3 * s, 0.35 * s, 7, deco(C.black)); O(x, Y + 0.35 * s, z, 0.3 * s, 0.17 * s, 0.4 * s, 7, deco(C.black)); blob(x, Y + 0.85 * s, z, 0.19 * s, 0.17 * s, 0.19 * s, deco(C.black)); p(0, 0.1 * s, 0.2 * s, 0.32 * s, 0.55 * s, 0.14 * s, deco(C.white)); p(0, 0.8 * s, 0.22 * s, 0.1 * s, 0.07 * s, 0.16 * s, deco(C.orange)); }
    // Bande mit Werbung am Südrand
    for (const [i, [t, c, ink]] of [['BETRETEN VERPFLICHTEND', C.white, '#24406e'], ['SCHWUNG HOLEN!', C.red, '#ffffff'], ['WER BREMST, VERLIERT', C.navy, '#ffffff'], ['BETRETEN VERPFLICHTEND', C.white, '#24406e']].entries()) { const x = 4.4 + i * 8.3; B(x, 0, 39.1, x + 8, 1.15, 39.35, paint(c)); B(x, 1.15, 39.05, x + 8, 1.25, 39.4, snow()); B(x, 0.02, 39.06, x + 8, 0.14, 39.1, deco(C.gold)); text(t, x + 4, 0.66, 39.1, 180, 7.4, 0.66, ink); }
    fence([39, 0, 39.4], [49.4, 0, 39.4], 6); }

  /* ================================================================ Riesenschneemann */
  { const x = -3, z = 34.4, W = { ...SNOW, col: 0xe4ebf2, cell: 1.7 }, B1 = deco(C.black, { cell: 9 });
    ball(x, 2.5, z, 3.5, W, { n: 11 }); ball(x, 7, z, 2.55, W, { n: 11 }); ball(x, 10.75, z, 1.95, W, { n: 11 });
    O(x, 12.15, z, 2.15, 2.15, 0.22, 11, paint(C.black)); O(x, 12.37, z, 1.35, 1.45, 1.95, 11, paint(C.black)); O(x, 12.42, z, 1.42, 1.44, 0.5, 11, deco(C.red)); O(x, 14.32, z, 1.3, 1.1, 0.14, 11, snow());
    cyl([x, 10.7, z - 1.7], [x + 0.15, 10.45, z - 4.9], 0.5, 0.13, 7, paint(C.orange, { cell: 2 })); for (const t of [0.25, 0.5, 0.72]) cyl([x + 0.15 * t, 10.7 - 0.25 * t, z - 1.7 - 3.2 * t], [x + 0.15 * t, 10.69 - 0.25 * t, z - 1.76 - 3.2 * t], 0.52 - 0.37 * t, 0.52 - 0.37 * t, 7, deco(0xb8500f));
    for (const s of [-1, 1]) { blob(x + s * 0.72, 11.3, z - 1.72, 0.28, 0.32, 0.18, B1); beam([x + s * 0.4, 11.92, z - 1.72], [x + s * 1.05, 11.75 + (s > 0 ? 0.25 : 0), z - 1.6], 0.12, 0.13, B1); } for (let i = 0; i < 6; i++) { const a = (i - 2.5) * 0.3; blob(x + Math.sin(a) * 1.15, 9.95 + Math.abs(i - 2.5) * 0.09, z - Math.cos(a) * 1.72, 0.14, 0.14, 0.12, B1); } for (const y of [6, 7.1, 8.1]) blob(x, y, z - Math.sqrt(2.55 ** 2 - (y - 7) ** 2) - 0.02, 0.26, 0.26, 0.16, B1);
    for (let i = 0; i < 11; i++) { const p = (j) => [x + Math.cos(j * 0.5712) * 1.86, 9.15, z + Math.sin(j * 0.5712) * 1.86]; beam(p(i), p(i + 1), 0.5, 0.62, deco(i % 2 ? C.red : C.gold)); } hull([[x + 0.9, 9.2, z - 1.75], [x + 1.7, 9.2, z - 1.35], [x + 1.1, 6.6, z - 2.85], [x + 1.95, 6.6, z - 2.4], [x + 0.9, 9.2, z - 1.95], [x + 1.7, 9.2, z - 1.55], [x + 1.1, 6.6, z - 3], [x + 1.95, 6.6, z - 2.55]], deco(C.red));
    const A = deco(0x5d4632, { cell: 9 }); beam([x + 2.2, 7.6, z - 0.4], [x + 4.9, 9.4, z - 1], 0.3, 0.3, A); for (const [a, b, c] of [[5.6, 10.4, -1.1], [5.9, 9.6, -1.3], [5.2, 10.6, -0.6]]) beam([x + 4.8, 9.3, z - 1], [x + a, b, z + c], 0.17, 0.17, A); beam([x - 2.2, 7.6, z - 0.4], [x - 4.6, 8.6, z - 1.4], 0.3, 0.3, A); beam([x - 4.5, 6.2, z - 1.4], [x - 4.5, 11.6, z - 1.4], 0.16, 0.16, deco(C.plank)); { const p = thing(x - 4.5, 10.2, z - 1.55, 180); p(0, 0, 0, 3.1, 1.6, 0.14, deco(C.navy)); p.text('HEUTE:', 0, 1.16, 0.08, 0, 2, 0.5, '#f6f4ec'); p.text('SCHNEE', 0, 0.5, 0.08, 0, 2.7, 0.78, '#ffd23e'); p.text('MORGEN:', 0, 1.16, -0.08, 180, 2, 0.5, '#f6f4ec'); p.text('AUCH', 0, 0.5, -0.08, 180, 2.7, 0.78, '#ffd23e'); }
    sign(1.2, 0, 31.6, 150, 2.2, 0.8, ['Möhre gehört mir'], { col: C.orange, up: 0.95 }); }

  /* ================================================================ Siegerpodest im Zielraum */
  { const S1 = (x, h, t, c) => { B(x - 0.75, -0.3, 25.6, x + 0.75, h, 27, paint(c, { foot: 'wood' })); B(x - 0.7, h, 25.65, x + 0.7, h + 0.02, 26.95, deco(C.white, { thin: true, mat: 'snow' })); text(t, x, h * 0.5, 27, 0, 1.1, Math.min(0.85, h * 0.85), '#ffffff'); }; S1(-7.6, 1.1, '1', C.gold); S1(-9.12, 0.75, '2', C.blue); S1(-6.08, 0.5, '3', C.red);
    for (const x of [-10.3, -4.9]) { O(x, 0, 25.8, 0.05, 0.05, 4.6, 5, deco(C.white)); beam([x, 4.2, 25.8], [x + (x < -8 ? -1 : 1), 4.05, 25.7], 0.04, 0.7, paint(x < -8 ? C.pink : C.teal, { cell: 4.2 })); } }

  /* ================================================================ Südwesten: Rodelbahn, Iglu, Lagerfeuer, Schneeburg */
  land([[-50, 20, 7], [-46, 20, 7], [-46, 33, 0], [-50, 33, 0]], { col: 0xd3deea }); { const y = (z) => 7 - (z - 20) * 7 / 13; for (let i = 0; i < 4; i++) chevron(-48, 21.4 + i * 3, 0.95, 0.7, 0.45, y, { col: MOVE.slide }); hull([[-46.25, 7, 20], [-45.9, 7, 20], [-46.25, 7.8, 20], [-45.9, 7.8, 20], [-46.25, 0, 33], [-45.9, 0, 33], [-46.25, 0.6, 33], [-45.9, 0.6, 33]], { mat: 'plain', col: MOVE.slide, foot: 'wood', cell: 2.4 }); sign(-48, 7, 19.2, 180, 2.5, 1.0, ['RODELBAHN', 'Bremse abgebaut'], { col: C.red, up: 2.4 }); }
  { const x = -41.4, z = 35.4, I = { mat: 'ruin', col: 0xd9e4ee, foot: 'sand', cell: 1.8 }, ringAt = (a, r, y) => [x + Math.cos(a) * r, y, z + Math.sin(a) * r], n = 8, da = 6.28319 / n; // Iglu
    for (let i = 0; i < n; i++) { const a = i * da - da / 2, b = a + da; if (i !== 6 && i !== 0 && i !== 3) hull([[a, 3.3, 0], [b, 3.3, 0], [a, 3.05, 2], [b, 3.05, 2], [a, 2.95, 0], [b, 2.95, 0], [a, 2.7, 2], [b, 2.7, 2]].map((q) => ringAt(...q)), I); hull([[a, 3.08, 2], [b, 3.08, 2], [a, 1.6, 3.35], [b, 1.6, 3.35], [a, 2.72, 2], [b, 2.72, 2], [a, 1.35, 3.1], [b, 1.35, 3.1]].map((q) => ringAt(...q)), I); }
    O(x, 3.12, z, 1.62, 1.1, 0.5, 8, I); lampAt(x, 2.6, z, 0xffb45a, 6, 7); O(x, 0, z, 1.5, 1.5, 0.02, 10, { decor: true, thin: true, mat: 'carpet', col: C.violet }); O(x - 1.6, 0, z + 1.3, 0.35, 0.3, 0.4, 7, deco(C.plank)); O(x - 1.6, 0.4, z + 1.3, 0.1, 0.02, 0.3, 5, glow(0xffa030));
    { const p = thing(x + 1.35, 0, z - 4.2, 170); p(0, 1.05, 0, 2.6, 1.05, 0.1, paint(C.navy, { cell: 4.2, foot: 'wood' })); for (const u of [-1, 1]) p(u, 0.01, -0.02, 0.09, 1.1, 0.07, deco(C.plank)); p.text('IGLU-HOTEL', 0, 1.8, 0.06, 0, 2.4, 0.46, '#ffd23e'); p.text('5 Sterne, 0 Grad', 0, 1.34, 0.06, 0, 2.3, 0.38, '#f6f4ec'); } }
  { const x = -34.4, z = 31.2; for (let i = 0; i < 8; i++) { const a = i * 0.785; blob(x + Math.cos(a) * 0.85, 0.08, z + Math.sin(a) * 0.85, 0.24, 0.2, 0.24, deco(C.stone)); } for (const a of [0, 60, 120]) R(x, 0.05 + a / 1500, z, 1.3, 0.18, 0.18, a, deco(0x5d4632)); for (const [u, v, h, c] of [[0, 0, 1.25, 0xffa62e], [0.28, 0.1, 0.8, 0xff6a1e], [-0.24, 0.16, 0.85, 0xff7a1e], [0.05, -0.28, 0.7, 0xffc04a]]) O(x + u, 0.15, z + v, 0.24, 0.02, h, 5, glow(c)); lampAt(x, 1.2, z, 0xff8a3a, 9, 13); // Lagerfeuer
    for (const [u, v, d] of [[-2.2, 0.4, 80], [1.4, -1.9, 38], [0.6, 2.3, -14]]) { const p = thing(x + u, 0, z + v, d); cyl(p.pt(-1.1, 0.26, 0), p.pt(1.1, 0.26, 0), 0.28, 0.28, 8, { mat: 'bark', col: 0x7a5a3c, foot: 'wood', cell: 2.3 }); } /* acht Ecken: oben flach, sonst steigt keiner drüber */ beam([x + 1.9, 0.4, z + 1.4], [x + 0.4, 1.0, z + 0.2], 0.04, 0.04, deco(C.plank)); blob(x + 0.45, 1.0, z + 0.25, 0.11, 0.09, 0.11, deco(C.white)); }
  { const S1 = { ...SNOW, col: 0xc9d6e6 }; hull([[-44.6, -0.2, 28.2], [-39.6, -0.2, 28.2], [-44.6, -0.2, 29.5], [-39.6, -0.2, 29.5], [-44.4, 1.25, 28.4], [-39.8, 1.25, 28.4], [-44.4, 1.25, 29.2], [-39.8, 1.25, 29.2]].map(([a, b, c]) => [a, b + (c < 28.3 ? 0 : 0), c]), S1); for (const x of [-44, -42.1, -40.2]) B(x - 0.42, 1.2, 28.45, x + 0.42, 1.85, 29.15, S1); O(-44.9, -0.2, 28.8, 0.95, 0.8, 2.6, 8, S1); O(-44.9, 2.3, 28.8, 0.05, 0.04, 2, 5, deco(C.white)); beam([-44.9, 4.0, 28.8], [-43.8, 3.85, 28.7], 0.04, 0.6, deco(C.lime)); for (const [a, b, c] of [[-41.6, 0, 30.1], [-41.2, 0, 30.2], [-41.4, 0, 29.8], [-41.4, 0.3, 30.02]]) blob(a, b + 0.18, c, 0.2, 0.19, 0.2, snow()); }
  cannon(-46.4, 0, 36.2, 14, [-38, 11.3, 17.4], C.gold); // so weit vom Rand weg, dass man hinter ihr nicht festklemmt
  cannon(42.5, 0, 34, 12.5, [44.9, 10.5, 12], C.gold);

  /* ================================================================ Tannen, Lichterketten, Sprungplatten bergauf */
  for (const [x, z, h] of [[-28.6, -2, 7], [-31.8, -6.4, 5.6], [-32, -14.6, 6.2], [-14.2, -22, 6.6], [-17.8, -3.2, 5.8], [-24.8, 23.4, 6.4], [-14.6, 24.8, 5.4], [-26.6, 27, 5], [-31.4, 25.4, 6.6], [-42.4, 24.6, 5.8]]) fir(x, x < -20 && z > 16 ? (z > 20 && x < -28 ? 3 - (z - 20) * 3 / 8 : 7 - (z - 16) * 7 / 12) : x === -14.6 ? 7 - (z - 16) * 7 / 12 : Math.min(14, P(z)), z, h, { sink: 0.2 });
  for (const [x, z, h] of [[-49.5, -30, 7], [-28.6, -39.5, 7.7], [-23.6, -36.9, 6.6], [-9.4, -39.8, 7.4], [20.6, -39.8, 7.6], [38.6, -39.8, 8], [49.8, -31.6, 6.6], [43.4, -37.5, 5.6]]) fir(x, 14, z, h); // am Rand steht der Stamm auf der Grenze, sonst klemmt man zwischen Krone und Randwand
  for (const [x, z, h] of [[-49.8, 34.4, 6.4], [-33.6, 39.8, 7], [-9.4, 39.8, 6.2], [1.2, 39.8, 5.6], [49.6, 39.6, 7.6], [49.8, 30.4, 6], [43.6, 39.8, 5.6], [37.2, 25.2, 5.6], [38.4, 39.8, 5.2]]) fir(x, 0, z, h);
  lights([-20.6, 10.4, 1.2], [-9.2, 13.4, 8.4], 1.1, 16); lights([-9.2, 13, 8.4], [-13.6, 9.9, 17.4], 0.4, 7); lights([-14, 5.2, 28.2], [-3, 12.2, 32.4], 1, 14); lights([-1, 12.2, 34], [12.5, 9.2, 29.8], 1.4, 16); lights([-30.4, 5.4, 33], [-34.6, 6.6, 37.8], 0.5, 6);
  for (const [z, y] of [[-3, G(-3) + 1.3], [9.4, G(9.4) + 1.4]]) { B(33.6, y - 1.6, z - 0.06, 33.72, y + 0.05, z + 0.06, deco(C.red)); B(48.86, 14.4, z - 1.56, 48.98, 15.95, z - 1.44, deco(C.red)); lights([33.66, y, z], [48.92, 15.9, z - 1.5], 0.8, 11); } // über der Schlucht
  cannon(-38, 0, 29, 11, [-36, 7, 15], C.gold);

  // Gewalzte Wege: von der Bergstation zu Rutsche und Spalte, übers Plateau, über die Terrasse, im Tal
  path([[18.4, -32.8], [21.6, -30.2], [28, -28.8], [36, -29.4], [43, -28.4], [47.4, -26.8]], 2.2, 14); path([[-1.4, -25.5], [-15.6, -25.5], [-22, -26.6], [-28, -31.6]], 2, 14); path([[-20.6, 1.3], [-31.6, 1.3], [-43.4, 1.5]], 1.7, 7);
  path([[-9.7, 35.4], [-8.4, 30.6], [-3, 29], [1.2, 30.2]], 2, 0); path([[40.4, 32.6], [42.6, 28], [39.6, 22], [36, 14.6]], 2.2, 0); path([[-38, 32.8], [-44.6, 32], [-46.4, 34.4]], 1.8, 0);

  /* ================================================================ Rand der Map und Berge */
  skywall(-51, -4, -41, -49.9, 45, 41); skywall(49.9, -4, -41, 51, 45, 41); skywall(-49.9, -4, 39.9, 49.9, 45, 41); skywall(-49.9, -4, -41, 49.9, 45, -39.9);
  const far = (pts, o = {}) => { const { col = 0xd3dcea, mat = 'snow', ...q } = o; return hull([...pts.map(([x, z, y]) => [x, y, z]), ...pts.map(([x, z]) => [x, -27, z])], { decor: true, mat, col, cell: 6.5, ...q }); };
  // Schneewälle mit Fangnetz: die sichtbare Grenze, wo der Schnee sonst einfach weiterginge. Sie stehen direkt hinter der unsichtbaren Wand,
  // draußen liegt in Laufrichtung rechts. Netz und Stangen sind Instanzen (kosten keine Ecken)
  const aussen = { box: [], cyl: [] }, bank = (x0, z0, x1, z1, y, h, mesh = true) => {
    const l = Math.hypot(x1 - x0, z1 - z0), [ux, uz] = [(x1 - x0) / l, (z1 - z0) / l], at = (t, d, v) => [x0 + ux * t - uz * d, y + v, z0 + uz * t + ux * d];
    hull([0, l].flatMap((t) => [at(t, 0.03, -0.5), at(t, 0.36, h), at(t, 1.06, h - 0.07), at(t, 2.4, -1.2)]), snow({ cell: 14 })); if (!mesh) return;
    const n = Math.round(l / 2.2), w = l / n, ry = Math.atan2(-uz, ux), bit = (t, v, s, c) => aussen.box.push({ p: at(t, 0.64, h + v), s, ry, c, haze: 0 });
    for (let i = 0; i < n; i++) { bit(i * w + w / 2, 0.68, [0.08, 1.5, 0.08], [0.55, 0.32, 0.02]); for (const v of [0.12, 0.46, 0.8, 1.14]) bit(i * w + w / 2, v, [w, v > 1 ? 0.13 : 0.05, 0.04], [0.75, 0.1, 0.02]); for (let j = 0; j < 4; j++) bit((i + (j + 0.5) / 4) * w, 0.63, [0.05, 1.04, 0.035], [0.75, 0.1, 0.02]); }
  };
  bank(-49.9, 40, -40.4, 40, 0, 1.1); bank(-40.4, 40, -30.6, 40.04, 0, 1.28); bank(-10.4, 40, -3.4, 40.03, 0, 1.22); bank(-3.4, 40, 4.3, 40, 0, 1.06);
  bank(50, -11.9, 50.02, -18.4, 14, 0.95, false); bank(50, -18.4, 50, -24.4, 14, 1.1, false); bank(50.02, -24.4, 50, -32, 14, 1.3); bank(50, -32, 50, -39.8, 14, 1.1);
  // Schattenbleche: stecken unsichtbar in Wänden, an deren Fuß die tiefe Sonne sonst ein paar Zentimeter durchscheint (heller Strich auf dem Boden, vom Versatz der
  // Schattenkamera). Sie reichen bis unter das Gelände, weil das Netz alles weglässt, was ganz in anderen Körpern steckt. Je Blech vier Ecken: [x, z, Oberkante] an beiden Enden
  for (const [[x0, z0, a], [x1, z1, b]] of [
    [[20.85, -22.5, 13.6], [20.85, -5, 2.95]], [[20.85, -5, 2.95], [20.85, 3, 0.6]], [[20.85, 3, 0.6], [20.85, 12.5, 0.6]], [[21.1, 12.8, 0.6], [22.5, 12.8, 0.6]], [[30.7, 12.8, 0.6], [32.3, 12.8, 0.6]], [[28.42, -2.95, 0.6], [28.42, 2.95, 0.6]], // Eisrutsche, Höhle
    [[33.85, -11.9, 5.7], [33.85, 4.7, 2.4]], [[33.85, 8.5, 1.6], [33.85, 13.9, 0.5]], [[41.85, -23.9, 5.8], [41.85, -12.1, 5.8]], // Schlucht und Spalte
    [[-10.55, -7.95, P(-7.95) + 0.6], [-10.55, -0.05, P(0) + 0.6]], [[-6.25, -7.95, P(-7.95) + 0.6], [-6.25, -0.05, P(0) + 0.6]], [[-29.9, 39.2, 0.6], [-11.1, 39.2, 0.6]], [[-4.9, -27.2, 14.6], [1.9, -27.2, 14.6]], [[-13.2, -30.8, 14.5], [-5.3, -30.8, 14.5]], // Schneetunnel, Stationen
    ...[0, 1, 2, 3].map((i) => [[4.5 + i * 8.3, 39.23, 0.7], [12.3 + i * 8.3, 39.23, 0.7]]), ...[[-19.9, -14.1], [-4.9, 0.9], [10.1, 15.9]].map(([c, d]) => [[12.4, c, P(c) + 0.5], [12.4, d, P(d) + 0.5]]), // Banden, Netze an der Piste
    [[-50.2, -36.5, 14.45], [-50.2, -24.1, 14.45]], [[-50.2, 0.2, 7.4], [-50.2, 17.5, 7.4]], [[-50.2, 21, 6.6], [-50.2, 33, 0.5]], [[-50.2, 33, 0.5], [-50.2, 37, 0.5]], // Hang im Westen
  ]) { const l = Math.hypot(x1 - x0, z1 - z0) * 25, s = (z1 - z0) * -0.64 - (x1 - x0) * 0.62 > 0 ? 1 : -1, d = [(z1 - z0) / l * s, -(x1 - x0) / l * s], q = (u, v) => [[x0 + u, -40, z0 + v], [x1 + u, -40, z1 + v], [x1 + u, b, z1 + v], [x0 + u, a, z0 + v]]; put([...q(0, 0), ...q(...d)], [[0, 1, 2, 3]], deco(C.dark, { thin: true, cell: 99 })); }
  // Hänge nach außen
  far([[-50, -40, 14], [-50, -24, 16.6], [-66, -24, 12], [-66, -46, 11]]); far([[-50, -24, 16.6], [-50, 0, 12.4], [-66, 0, 6.5], [-66, -24, 12]]); far([[-50, 0, 12.2], [-50, 20, 7], [-66, 22, 1.5], [-66, 0, 6.5]]); far([[-50, 20, 7], [-50, 40, 0], [-64, 46, -5], [-66, 22, 1.5]]);
  far([[-66, -46, 11], [-66, -24, 12], [-92, -24, -24], [-92, -60, -24]], { cell: 17 }); far([[-66, -24, 12], [-66, 0, 6.5], [-92, 0, -24], [-92, -24, -24]], { cell: 17 }); far([[-66, 0, 6.5], [-66, 22, 1.5], [-90, 28, -24], [-92, 0, -24]], { cell: 17 }); far([[-66, 22, 1.5], [-64, 46, -5], [-80, 66, -24], [-90, 28, -24]], { cell: 17 });
  far([[-50, 40, 0], [0, 40, 0], [0, 52, -3], [-64, 46, -5]]); far([[0, 40, 0], [50, 40, 0], [66, 47, -5], [0, 52, -3]]); far([[-64, 46, -5], [0, 52, -3], [0, 80, -24], [-80, 66, -24]], { cell: 17 }); far([[0, 52, -3], [66, 47, -5], [84, 66, -24], [0, 80, -24]], { cell: 17 });
  far([[50, 22, 3], [50, 40, 0], [66, 47, -5], [66, 22, 2]]); far([[49.95, -12, 17], [49.95, 22, 17], [61, 22, 9], [61, -12, 12]], { mat: 'rock', col: C.stone }); far([[50, -40, 14], [50, -12, 14], [60, -12, 12], [60, -46, 12]]); far([[60, -46, 12], [60, 22, 7], [90, 30, -24], [90, -60, -24]], { cell: 17 }); far([[60, 22, 2], [66, 47, -5], [84, 66, -24], [90, 30, -24]], { cell: 17 });
  // Felsen mit Schneekappen
  const crag = (x, y, z, r, h, { n = 7, sx = 1, sz = 1, top = 0.16, cap = 0.52, col = C.stone } = {}) => {
    const a0 = rnd(6.28), J2 = Array.from({ length: n }, () => [rnd(-0.2, 0.2), 1 - rnd(0.3), rnd(-0.07, 0.07)]), W = (t) => (t < 0.5 ? 1 - 0.38 * t / 0.5 : 0.62 + (top - 0.62) * (t - 0.5) / 0.5), at = (t, g, up, j = 0) => J2.map(([da, e, dy], i) => { const a = a0 + i / n * 6.2832 + da, w = W(t) * r * e * g; return [x + Math.cos(a) * w * sx, y + h * (t + dy * (t > 0 && t < 1 ? 1 : 0) + (j ? ((i * 37) % 5 - 2) * 0.045 : 0)) + up, z < -40 ? Math.min(-39.93, z + Math.sin(a) * w * sz) : z + Math.sin(a) * w * sz]; }); // nie in die Map hinein
    hull([...at(0, 1, 0), ...at(0.5, 1, 0), ...at(1, 1, 0)], { decor: true, mat: 'rock', col, cell: 19 }); hull([...at(cap, 1.05, 0, 1), ...at(0.78, 1.07, 0), ...at(1, 1.15, h * 0.02 + 0.3)], { decor: true, mat: 'snow', col: 0xe8eef5, cell: 19 });
  };
  // Nordwand mit Gipfelkreuz
  crag(-38, 7.6, -62, 26, 30, { sx: 1.25 }); crag(-8, 7, -66, 28, 39, { sx: 1.1 }); crag(24, 8, -74, 36, 54, { sx: 1.15, cap: 0.42 }); crag(58, 4, -64, 26, 30); crag(78, -14, -30, 24, 40); crag(68, -10, 6, 15, 27, { sz: 1.5 }); crag(-78, -14, -52, 22, 38); crag(-60, 4, -50, 11, 14);
  crag(-27, 12.4, -44.5, 7, 9, { sx: 1.7 }); crag(-46, 12.5, -45, 7, 10, { sx: 1.5 }); crag(20, 12.3, -45.5, 8, 11, { sx: 1.7 }); crag(41, 12.5, -45, 7.5, 9, { sx: 1.6 }); crag(-6, 12.2, -47, 9, 10, { sx: 1.8 }); crag(56, 10, -20, 6, 9, { sz: 1.8 }); crag(56, 9, 8, 6, 9.5, { sz: 1.6 }); crag(56, 8, 19, 5, 9);
  { const [x, y, z] = [24, 61.5, -74]; B(x - 0.55, y, z - 0.4, x + 0.55, y + 10, z + 0.4, deco(0x5a3a22, { cell: 9 })); B(x - 3, y + 6, z - 0.42, x + 3, y + 7.1, z + 0.42, deco(0x5a3a22, { cell: 9 })); }
  // Sessellift draußen im Westen: Stützen und Seil, die Sessel fahren als mover
  for (const [z, y] of [[34, -2.4], [8, 7.4], [-18, 13]]) { aussen.cyl.push({ p: [-59, y + 4, z], s: [0.66, 11, 0.66], c: [0.27, 0.32, 0.37], haze: 0.02 }); aussen.box.push({ p: [-59, y + 9.45, z], s: [4.8, 0.4, 0.42], c: [0.8, 0.42, 0.04], haze: 0.02 }); for (const x of [-61.2, -56.8]) for (const d of [-0.55, 0.55]) aussen.cyl.push({ p: [x, y + 9.2, z + d], s: [0.42, 0.2, 0.42], rz: Math.PI / 2, c: [0.03, 0.04, 0.06], haze: 0.02 }); }
  for (const x of [-61.2, -56.8]) rope([[x, 1.2, 60], [x, 7.2, 34], [x, 17, 8], [x, 22.6, -18], [x, 40, -60]]);

  /* ================================================================ Startpunkte: Tannen am Turm, Halfpipe, Bergstation, Hubschrauber, Nordostecke, Gletscher, Eishöhle, Schlucht, Schneekanone, Seeufer, Schneemann, Talstation, Lagerfeuer, Skikeller, Hütte, Terrasse, Übungshang */
  // true: Blick bleibt, wie er hier steht. Sonst sucht das Spiel die weiteste freie Richtung, und die endet hier an einer Theke, Mauer oder Tanne
  for (const [x, y, z, a, b, fest] of [[-29.4, 14, -35.4, -19.8, -32.6, true], [-48.6, 14, -27.6, -40.9, -29.7], [0.6, 14, -29.7, 10.3, -32.1, true], [37.4, 14, -33.6, 34, -26], [48.2, 14, -26.2, 40, -28], [32.9, G(-14.4) + 0.08, -14.4, 29.6, 10], [31.2, 0, 1.6, 31, 8.4], [36, 5.05, -10.6, 35.6, 4],
    [48, 0, 34.4, 40, 29], [32, 0, 38.4, 32, 28.4, true], [-6.9, 0, 37.9, -8.4, 28], [-18.6, 0, 37, -28.4, 34.9, true], [-36.4, 0, 37.8, -27.8, 32.6, true], [-34.2, 3, 17.7, -36.1, 7.9, true], [-31.3, 7, 9.4, -33.2, 19.2, true], [-21.4, 7, 1.2, -34, 1.4], [-31.4, P(-20.6) + 0.12, -20.6, -30, -4]]) { spawn(x, y, z, a, b); if (fest) k.spawns.at(-1).fixed = true; }

  /* ================================================================ Bewegte Deko: Sessellift, Gondeln zum Gipfel und übers Tal, Ballons (Farben linear) */
  const red = [0.55, 0.05, 0.04], gold = [0.80, 0.42, 0.04], blue = [0.04, 0.16, 0.45], pink = [0.70, 0.10, 0.32], dark = [0.03, 0.04, 0.06], white = [0.8, 0.8, 0.82], glass = [0.05, 0.09, 0.2];
  const cabin = (c) => ({ box: [{ p: [0, -1.4, 0], s: [0.14, 2.8, 0.14], c: dark, haze: 0.05 }, { p: [0, -4.6, 0], s: [2.3, 1.1, 2.9], c, haze: 0.05 }, { p: [0, -3.6, 0], s: [2.15, 1, 2.75], c: glass, haze: 0.05 }, { p: [0, -2.95, 0], s: [2.4, 0.32, 3], c, haze: 0.05 }, { p: [0, -3.6, 0], s: [2.32, 1, 0.14], c: white, haze: 0.05 }] });
  const chair = (c) => ({ box: [{ p: [0, -1.3, 0], s: [0.1, 2.6, 0.1], c: dark }, { p: [0, -2.7, 0.05], s: [1.9, 0.12, 0.6], c, haze: 0.05 }, { p: [0, -2.3, 0.34], s: [1.9, 0.75, 0.1], c, haze: 0.05 }, { p: [0, -3.2, -0.45], s: [1.7, 0.06, 0.2], c: dark }, { p: [-0.9, -2.9, -0.2], s: [0.06, 0.6, 0.06], c: dark }, { p: [0.9, -2.9, -0.2], s: [0.06, 0.6, 0.06], c: dark }] });
  // Fahrgäste im Sessellift
  const [ink, belly, beak, fur, face] = [[0.02, 0.025, 0.04], [0.85, 0.87, 0.92], [0.9, 0.3, 0.03], [0.78, 0.86, 0.98], [0.14, 0.36, 0.7]], ride = chair(red);
  ride.ico = [-0.42, 0.36].flatMap((x, i) => { const s = i ? 0.82 : 1, y = -2.62; return [{ p: [x, y + 0.36 * s, 0.02], s: [0.5 * s, 0.8 * s, 0.46 * s], c: ink, haze: 0.05 }, { p: [x, y + 0.34 * s, -0.09], s: [0.36 * s, 0.62 * s, 0.36 * s], c: belly, haze: 0.05 }, { p: [x, y + 0.86 * s, 0], s: [0.36 * s, 0.34 * s, 0.36 * s], c: ink, haze: 0.05 }]; }); ride.box.push(...[-0.42, 0.36].map((x, i) => ({ p: [x, i ? -1.92 : -1.77, -0.2], s: [0.09, 0.07, 0.2], c: beak })));
  const yeti = { ico: [{ p: [0.1, -2.14, 0.02], s: [0.95, 1.15, 0.8], c: fur, haze: 0.05 }, { p: [0.1, -1.42, -0.04], s: [0.66, 0.64, 0.6], c: fur, haze: 0.05 }], box: [{ p: [0.1, -1.42, -0.32], s: [0.38, 0.28, 0.1], c: face }, { p: [0.72, -1.5, -0.02], s: [0.2, 0.86, 0.2], rz: -0.5, c: fur, haze: 0.05 }, { p: [-0.42, -2.3, -0.24], s: [0.2, 0.2, 0.7], c: fur, haze: 0.05 }, { p: [-0.1, -2.9, -0.42], s: [0.24, 0.6, 0.24], c: fur, haze: 0.05 }, { p: [0.32, -2.9, -0.42], s: [0.24, 0.6, 0.24], c: fur, haze: 0.05 }] };
  // Rauch: Bälle in drei Größen, verschieden schnell. Die großen kommen später dazu und hören früher auf, so quillt er erst und wird dann dünn
  const smoke = (path, c, m) => [[0.72, 1.0, 5, 0, 0, 1], [1.05, 0.78, 4, 0.09, 1, 1], [0.5, 1.3, 6, 0.05, 0, 0]].map(([s, v, count, phase, a, b]) => ({ parts: { ico: [{ p: [0, 0, 0], s: [s * m, s * m * 0.86, s * m], ry: s * 7, c, haze: 0.2 }, { p: [s * m * 0.4, s * m * 0.22, s * m * 0.2], s: [s * m * 0.7, s * m * 0.62, s * m * 0.7], c, haze: 0.2 }] }, path: path.slice(a, path.length - b), speed: v * 0.8, count, phase, face: false, bob: 0.12 }));
  const loop = [[-61.2, 1, 60], [-61.2, 7, 34], [-61.2, 16.8, 8], [-61.2, 22.4, -18], [-61.2, 40, -60], [-56.8, 40, -61], [-56.8, 22.4, -18], [-56.8, 16.8, 8], [-56.8, 7, 34], [-56.8, 1, 61]], up = [[4.2, 24.6, -40], [1.5, 42, -66], [-9, 68, -108], [-5, 68, -110], [5.8, 42, -68], [7, 24.6, -40.6]], across = [[-190, 26, 60], [-60, 18, 104], [70, 30, 112], [210, 62, 70]];
  const balloon = (a, b) => ({ ico: [{ p: [0, 9, 0], s: [15, 17, 15], c: a, haze: 0.18 }, { p: [0, 9, 0], s: [15.3, 5, 15.3], c: b, haze: 0.18 }], cone: [{ p: [0, 0.4, 0], s: [9, 7, 9], rx: Math.PI, c: a, haze: 0.18 }], box: [{ p: [0, -5.4, 0], s: [2.4, 1.9, 2.4], c: [0.30, 0.16, 0.07], haze: 0.18 }] });
  const movers = [{ parts: ride, path: loop, closed: true, speed: 2.6, count: 9, sound: 'amb.gondola' }, { parts: yeti, path: loop, closed: true, speed: 2.6, count: 3, phase: 1 / 18 }, ...smoke([[-45.1, 14.5, 16.2], [-44.9, 16.2, 16.1], [-44, 18, 15.7], [-42.3, 19.9, 15.3], [-39.8, 21.6, 14.9], [-36.6, 23, 14.8]], [0.80, 0.72, 0.82], 1.25), ...smoke([[-34.4, 1.2, 31.2], [-34.2, 2.8, 31.1], [-33.4, 4.8, 30.9], [-31.9, 6.8, 31], [-29.6, 8.4, 31.3]], [0.62, 0.54, 0.62], 0.7), { parts: chair(gold), path: loop, closed: true, speed: 2.6, count: 9, phase: 1 / 18 }, { parts: cabin(red), path: up, closed: true, speed: 4, count: 3, sound: 'amb.gondola' }, { parts: cabin(blue), path: up, closed: true, speed: 4, count: 3, phase: 1 / 6, sound: 'amb.gondola' },
    { parts: cabin(gold), path: across, speed: 6, count: 5, sound: 'amb.gondola' }, { parts: cabin(pink), path: across, speed: 6, count: 5, phase: 0.1, sound: 'amb.gondola' }, { parts: balloon(red, gold), path: [[-118, 44, 74], [-96, 50, 112], [-140, 46, 122]], closed: true, speed: 0.9, bob: 1.6, face: false, sound: 'amb.burner' }, { parts: balloon(blue, white), path: [[128, 58, 64], [150, 62, 20], [118, 54, 12]], closed: true, speed: 0.8, bob: 1.4, face: false, sound: 'amb.burner' }];
  // Gleitschirme kreisen über dem Tal, Bergdohlen ums Gipfelkreuz
  const glider = (a, b) => ({ box: [...[-3, -2, -1, 0, 1, 2, 3].map((i) => ({ p: [i * 1.32, 6.2 - i * i * 0.2, 0], s: [1.42, 0.2, 2.1], rz: -i * 0.3, c: i % 2 ? a : b, haze: 0.08 })), ...[-2.6, -1, 1, 2.6].map((i) => ({ p: [i * 0.72, 3.1, 0], s: [0.05, 6 - Math.abs(i) * 0.24, 0.05], rz: -i * 0.232, c: dark, haze: 0.08 })), { p: [0, 0, 0.1], s: [0.62, 0.9, 0.7], c: a, haze: 0.08 }, { p: [0, -0.3, -0.6], s: [0.5, 0.3, 1.1], c: dark, haze: 0.08 }, { p: [0, 0.72, 0], s: [0.42, 0.42, 0.42], c: b, haze: 0.08 }] });
  movers.push({ parts: glider(red, white), path: [[-30, 44, 66], [44, 40, 74], [84, 47, 10], [36, 54, -14], [-52, 50, 4]], closed: true, speed: 7.5, bob: 0.9 }, { parts: glider(gold, blue), path: [[70, 34, 52], [18, 37, 84], [-58, 41, 58], [-74, 38, 2], [-20, 46, 34]], closed: true, speed: 6.5, bob: 0.9 });
  movers.push({ parts: { box: [[0, 0, 0], [2.6, 0.7, 1.9], [-2.3, -0.5, 2.4], [0.9, 1.2, 4.4], [-3.4, 0.6, 5.2]].flatMap(([x, y, z], i) => [-1, 1].map((s) => ({ p: [x + s * 0.42, y + 0.1, z], s: [0.95, 0.06, 0.4], rz: s * (0.22 + i * 0.09), c: ink, haze: 0.06 })).concat({ p: [x, y, z], s: [0.2, 0.2, 0.8], c: ink, haze: 0.06 })) }, path: [[-34, 33, -48], [-4, 38, -34], [22, 34, -30], [8, 40, -58]], closed: true, speed: 8, bob: 0.7 });

  // Wald draußen: billige Instanzen, damit er dicht sein darf. [x, z, Boden, Höhe]
  const woods = { cone: [], cyl: [] }, edge = (x, z) => (x < -50 ? (z < -24 ? 14.5 : z < 0 ? 12.6 - (z + 24) * 0.18 : z < 20 ? 9.5 - z * 0.3 : 3.6 - (z - 20) * 0.18) - (Math.abs(x) - 50) * 0.34 : x > 50 ? (z < 22 ? 11.5 : 1.2) - (Math.abs(x) - 50) * 0.3 : 0) - Math.max(0, z - 40) * 0.24;
  const plant = (x, z, y, h) => { const a = rnd(6.28), g = 0.8 + rnd(0.4); woods.cyl.push({ p: [x, y + h * 0.05, z], s: [h * 0.07, h * 0.3, h * 0.07], c: [0.14, 0.08, 0.05], haze: 0.04 }); for (const [u, r, c] of [[0.13, 0.27, 0.44], [0.40, 0.205, 0.36], [0.66, 0.14, 0.34]]) { woods.cone.push({ p: [x, y + (u + c / 2) * h, z], s: [r * h * 2, c * h, r * h * 2], ry: a, c: [0.03 * g, 0.16 * g, 0.12 * g], haze: 0.05 }); woods.cone.push({ p: [x, y + (u + c * 0.77) * h, z], s: [r * h * 1.14, c * h * 0.55, r * h * 1.14], ry: a, c: [0.78, 0.84, 0.95], haze: 0.05 }); } };
  for (let i = 0; i < 46; i++) { const z = -38 + i * 1.75 + rnd(-0.6, 0.6), x = -53 - rnd(0.5, 11) - (i % 3 === 0 ? 7 : 0); if (x < -55 || x > -53.6) plant(x, z, edge(x, z) - 0.5, rnd(7, 12)); }
  for (let i = 0; i < 44; i++) { const x = -56 + i * 2.6 + rnd(-0.8, 0.8), z0 = 43 + rnd(0, 10), z = x > 2 && x < 40 && z0 < 48.5 ? z0 + 5.5 : z0; plant(x, z, edge(Math.max(-50, Math.min(50, x)), z) - 0.7, rnd(6, 10.5)); }
  for (let i = 0; i < 12; i++) { const z = 24 + i * 1.7, x = 53.5 + rnd(0, 9); plant(x, z, edge(x, z) - 0.4, rnd(7, 11)); }

  // Steine, die aus dem Schnee gucken, und kleine Schneehaufen
  const bits = { ico: [], box: [] }, pebbles = (x, z, r, n, y) => { for (let i = 0; i < n; i++) { const a = rnd(6.28), d = Math.sqrt(rnd(1)) * r, u = x + Math.cos(a) * d, v = z + Math.sin(a) * d, s = rnd(0.28, 0.75), h = typeof y === 'function' ? y(v) : y; if (i % 3 === 2) bits.ico.push({ p: [u, h, v], s: [s * 1.7, s * 0.6, s * 1.5], ry: a, c: [0.74, 0.79, 0.88], haze: 0 }); else bits.ico.push({ p: [u, h + s * 0.1, v], s: [s * 1.1, s * 0.95, s * 0.9], ry: a, c: [0.19, 0.17, 0.27], haze: 0 }, { p: [u + s * 0.05, h + s * 0.46, v], s: [s * 0.78, s * 0.36, s * 0.66], ry: a + 1, c: [0.78, 0.83, 0.92], haze: 0 }); } };
  for (const [x, z, r, n] of [[-26, -39, 1, 5], [-18, -39, 1.2, 6], [-35.5, -38.8, 1.1, 5], [-48.8, -38.4, 1, 5], [20.8, -36.6, 1, 4], [43.4, -39, 1.2, 6], [48.6, -34.4, 1, 5], [35, -25.6, 1, 4], [-20.6, -26.2, 0.8, 3], [-47.6, -25.2, 0.9, 4]]) pebbles(x, z, r, n, 14);
  for (const [x, z, r, n] of [[-9.2, 8.4, 1.1, 5], [-19, -19.6, 1.1, 5], [-22.6, -8.8, 1, 4], [-31, -3.6, 1.1, 5], [-5.6, -8, 0.7, 4], [3, -7, 0.7, 4], [16.7, -10, 0.4, 3], [16.7, 3, 0.4, 3], [-12.4, 16, 1.1, 4], [-17.6, -13.6, 0.8, 4]]) pebbles(x, z, r, n, P);
  for (const [x, z, r, n] of [[35, 12.8, 0.6, 4], [36.4, 16, 0.8, 4], [48.6, 25, 0.9, 5], [44.6, 38, 1, 5], [-0.4, 27.2, 0.7, 4], [-10.2, 34.6, 0.5, 3], [-48.8, 38.6, 0.8, 4], [-31, 38.8, 0.6, 4], [-45.8, 33.4, 0.5, 3], [28.6, 23.6, 0.8, 4], [18.6, 25.2, 0.5, 3]]) pebbles(x, z, r, n, 0);
  for (const [x, z, r, n] of [[27.4, -13.6, 1, 4], [31.6, -20.6, 0.8, 3], [25.8, 9.6, 1, 4], [33, 11.6, 0.6, 3]]) pebbles(x, z, r, n, G);

  // Schlange vor der Eisdiele: Pinguine mit Schal. Der erste hat schon, der letzte fragt sich, wie lange das noch dauert
  bits.cone = []; bits.cyl = [];
  const pingu = (x, y, z, deg, s, c, ice) => {
    const p = thing(x, y, z, deg), a = deg * Math.PI / 180, add = (kind, u, h, v, size, col, q) => bits[kind].push({ p: p.pt(u * s, h * s, v * s), s: size.map((n) => n * s), ry: a, c: col, haze: 0, ...q });
    add('ico', 0, 0.44, 0, [0.62, 0.92, 0.56], ink); add('ico', 0, 0.42, 0.09, [0.48, 0.74, 0.44], belly); add('ico', 0, 1.04, 0, [0.44, 0.42, 0.42], ink); add('ico', 0, 1.0, 0.07, [0.34, 0.28, 0.32], belly); add('box', 0, 0.98, 0.28, [0.11, 0.08, 0.2], beak); add('cyl', 0, 0.84, 0, [0.46, 0.11, 0.42], c); add('box', 0.1, 0.68, 0.24, [0.11, 0.3, 0.05], c);
    for (const t of [-1, 1]) { add('box', t * 0.13, 0.04, 0.12, [0.17, 0.07, 0.3], beak); add('box', t * 0.08, 1.07, 0.21, [0.045, 0.06, 0.03], ink); add('box', t * 0.34, ice && t > 0 ? 0.62 : 0.5, ice && t > 0 ? 0.12 : 0, [0.07, 0.5, 0.24], ink, { rz: t * (ice && t > 0 ? 1.1 : 0.28) }); }
    if (ice) { add('cone', 0.5, 0.78, 0.16, [0.2, 0.34, 0.2], [0.62, 0.3, 0.08], { rx: Math.PI }); add('ico', 0.5, 1.0, 0.16, [0.25, 0.23, 0.25], pink); }
  };
  { const q = thing(29.6, 0, -18.6, -12), at = (u, v) => { const [x, , z] = q.pt(u, 0, v); return [x, G(z), z]; }; for (const [u, v, d, s, c, ice] of [[-2.7, 1.9, 118, 1.05, red, 1], [1.05, 1.75, 172, 1, gold], [1.45, 2.8, 168, 1.12, blue], [1.3, 3.85, 160, 0.9, pink], [1.95, 4.75, 175, 1.04, [0.02, 0.22, 0.24]], [2.0, 5.7, 60, 0.7, red]]) pingu(...at(u, v), d - 12, s, c, ice);
    const y = G(-18.6) + 1.15; pingu(...q.pt(0.35, y - 0.45, -0.45), -12, 1.05, white); for (const [i, c] of [pink, [0.85, 0.78, 0.6], [0.16, 0.42, 0.2], [0.3, 0.13, 0.05], [0.2, 0.32, 0.8]].entries()) { const u = -1.45 + i * 0.34; bits.box.push({ p: q.pt(u, y + 0.08, 0.55), s: [0.3, 0.16, 0.42], ry: -0.21, c: white, haze: 0 }); bits.ico.push({ p: q.pt(u, y + 0.17, 0.55), s: [0.27, 0.22, 0.38], ry: -0.21, c, haze: 0 }); } }

  // Strohhut für den Eispinguin am See: sichtbar als Instanz, darunter ein unsichtbarer Körper. Die Krempe reicht über den Bauch hinaus, sonst sitzen Bots auf dem Kopf fest
  // Getränkeautomat in der Bergstation: Dosen, ein Fach ist schon leer
  for (let i = 0; i < 12; i++) { const y = 15.1 + Math.floor(i / 4) * 0.33; if (i !== 6) bits.cyl.push({ p: [-3.3, y, -29.32 + (i % 4) * 0.23], s: [0.1, 0.2, 0.14], c: [red, gold, [0.04, 0.26, 0.5], pink][(i + Math.floor(i / 4) * 2) % 4], haze: 0 }); if (i % 4 === 0) bits.box.push({ p: [-3.3, y - 0.12, -28.975], s: [0.13, 0.035, 0.95], c: dark, haze: 0 }); }
  bits.box.push({ p: [-3.39, 14.52, -28.975], s: [0.06, 0.2, 0.62], c: dark, haze: 0 });
  { const [x, z] = [24.4, 27.9]; O(x, 2.9, z, 1.12, 0.46, 0.47, 8, paint(C.gold, { foot: 'wood', cell: 4.2 })); for (const [r, y, h, c] of [[0.5, 3.42, 0.36, gold], [0.53, 3.36, 0.12, red]]) bits.cyl.push({ p: [x, y, z], s: [r * 2, h, r * 2], ry: 0.39, c, haze: 0 }); }

  // Tribüne hinter der Bande: das Publikum hat sich selbst gebaut
  for (let r = 0; r < 3; r++) { const z = 41.3 + r * 1.3, top = 0.75 + r * 0.9; bits.box.push({ p: [20.5, top / 2 - 2.5, z], s: [28.4, top + 5, 1.3], c: [0.74, 0.79, 0.9], haze: 0 }); for (let i = 0; i < 14; i++) bits.box.push({ p: [7.5 + i * 2, top - 0.26, z - 0.68], s: [2, 0.5, 0.08], c: (i + r) % 2 ? white : red, haze: 0 }); }
  bits.box.push({ p: [20.5, 5.45, 45.2], s: [17, 1.7, 0.16], c: [0.02, 0.055, 0.155], haze: 0 }, { p: [20.5, 6.36, 45.2], s: [17.3, 0.16, 0.5], c: [0.8, 0.85, 0.94], haze: 0 }); for (const x of [12.4, 28.6]) bits.box.push({ p: [x, 1.6, 45.3], s: [0.2, 7, 0.2], c: dark, haze: 0 }); text('WER BREMST, VERLIERT', 20.5, 5.45, 45.1, 180, 15.6, 1.4, '#ffffff');
  const hats = [red, gold, blue, pink, [0.02, 0.22, 0.24], [0.24, 0.5, 0.05], [0.2, 0.07, 0.55]], crowd = (rows) => {
    const o = { ico: [], cone: [], cyl: [], box: [] }, put1 = (k2, p, s, c, q) => o[k2].push({ p, s, c, haze: 0.02, ...q });
    for (const r of rows) for (let i = 0; i < 4; i++) {
      const v = r * 4 + i, x = -2.7 + i * 1.75 + rnd(-0.25, 0.25) + (r === 1 ? 0.54 : 0), y = 0.7 + r * 0.9, z = 41.25 + r * 1.3, g = rnd(0.86, 1.12), c = hats[v % 7], c2 = hats[(v * 3 + 2) % 7], W1 = [0.8, 0.85, 0.94];
      put1('ico', [x, y + 0.42 * g, z], [0.98 * g, 0.94 * g, 0.9 * g], W1); put1('ico', [x, y + 1.05 * g, z], [0.62 * g, 0.6 * g, 0.6 * g], W1); put1('cone', [x, y + 1.05 * g, z - 0.42 * g], [0.13, 0.4, 0.13], [0.85, 0.22, 0.02], { rx: -Math.PI / 2 }); put1('cyl', [x, y + 0.8 * g, z], [0.6 * g, 0.15, 0.58 * g], c2);
      for (const s of [-1, 1]) { put1('box', [x + s * 0.12 * g, y + 1.15 * g, z - 0.27 * g], [0.075, 0.09, 0.06], dark); const up = (v + (s > 0 ? 1 : 0)) % 3 ? 1.05 : 0.35; put1('box', [x + s * 0.62 * g, y + (0.62 + up * 0.22) * g, z], [0.55, 0.06, 0.06], [0.12, 0.07, 0.04], { rz: s * up }); }
      if (v % 3 === 0) { put1('cyl', [x, y + 1.32 * g, z], [0.66 * g, 0.06, 0.66 * g], ink); put1('cyl', [x, y + 1.52 * g, z], [0.42 * g, 0.4, 0.42 * g], ink); } else if (v % 3 === 1) { put1('cone', [x, y + 1.46 * g, z], [0.6 * g, 0.46, 0.6 * g], c); put1('ico', [x, y + 1.7 * g, z], [0.2, 0.2, 0.2], white); } else put1('cyl', [x, y + 1.42 * g, z], [0.44 * g, 0.36, 0.44 * g], c);
      if (v % 4 === 1) { put1('box', [x + 0.92, y + 1.35, z], [0.05, 1.5, 0.05], [0.3, 0.17, 0.08]); put1('box', [x + 1.3, y + 1.85, z], [0.75, 0.46, 0.04], c); }
    }
    return o;
  };
  movers.push({ parts: crowd([0, 2, 1]), path: [[10.4, 0, 0], [37.6, 0, 0]], speed: 0, count: 4, face: false, bob: 0.13 });

  // Alles, was draußen steht, in einen Topf: je Form nur ein Zeichenaufruf
  const weite = {}; for (const o of [woods, bits, aussen]) for (const [form, l] of Object.entries(o)) (weite[form] ??= []).push(...l);

  // Berge gleich hinter dem Rand halten Schüsse und Haken: unsichtbare feste Kopien. Die Himmelswand davor hält nur Spieler auf
  for (const b of k.decor) if ((b.mat === 'rock' || b.mat === 'snow') && b.max[1] - b.min[1] > 4 && b.max[1] > 2 && (b.max[0] < -49 || b.min[0] > 49 || b.max[2] < -39 || b.min[2] > 39) && b.min[0] < 64 && b.max[0] > -64 && b.min[2] < 54 && b.max[2] > -54) k.solids.push({ ...b, clip: true });
  return {
    id: 'gipfel', name: 'Gipfelstation', mode: 'ffa', solids: k.solids, decor: k.decor, labels: k.labels, pads: k.pads, boosts: k.boosts, lamps: k.lamps, spawns: k.spawns, rings: ringsAt(k.spawns, [[6, 14, -28], [44, 0, 31], [-36, 7, 14], [-44, 14, -33], [46, 14, -28], [10, -0.3, 29], [26, 0, 14], [26, 14, -31], [29, -0.3, 29], [-28, 14, -33]]),
    sounds: [{ name: 'amb.party', at: [-25.4, 7.4, 8.6] }, { name: 'amb.snore', at: [23.2, 0.3, 36.6] }, { name: 'amb.snore', at: [-40, 0.8, 32.6] }, { name: 'amb.seal', at: [14.6, 0.8, 34.2], every: [30, 80] }, { name: 'amb.fire', at: [-44.3, 7.5, 16.2] }, { name: 'amb.fire', at: [-34.4, 0.5, 31.2] }, { name: 'amb.box', at: [-32.1, 8.4, 16.8] }, { name: 'amb.drip', at: [27, 1.5, 3] }, { name: 'amb.flag', at: [J(2.05, 0, SOFF - 6.4)[0] - 1, 29.5, J(2.05, 0, SOFF - 6.4)[2] + 0.3] },
      { name: 'amb.motor', at: [-17.2, 4.3, 31.8] }, { name: 'amb.motor', at: [14.75, 5.2, 25] }, { name: 'amb.fridge', at: [-3.9, 15, -28.8] }], // Kamin, Lagerfeuer, DJ-Pult, Eishöhle, Fahne am Schanzenturm, Seilscheiben, Getränkeautomat
    life: { birds: { n: 12, size: 0.7, body: 0x262934, wing: 0x1a1c26, tip: 0x0e0f15, beak: 0xf4b41d } }, // Bergdohlen
    echo: [{ min: [20.5, -1, -4], max: [33, 6, 14.5], t60: 3, wet: 0.55 }, { min: [-46, 2.5, 8], max: [-32, 6.7, 19.4], t60: 1, wet: 0.35 }, { min: [-5, 13.5, -38.4], max: [17, 19.4, -27], t60: 1.6, wet: 0.35 }, { min: [-30, -0.5, 28.6], max: [-11, 5, 39.4], t60: 1.4, wet: 0.35 }], // Eishöhle, Skikeller, Bergstation, Talstation
    killY: -12, min: [-51, -4, -41], max: [51, 30, 41], low: -24, sun: [-0.64, 0.42, 0.62],
    light: { sun: [1.75, 1.12, 0.50], zenith: [0.17, 0.29, 0.66], horizon: [0.78, 0.48, 0.50], sea: [0.42, 0.40, 0.55] },
    water: null, far: 'none', menu: { at: [-4, 13, 0], r: 38, up: 17 },
    podium: { yaw: Math.PI, at: [[-7.6, 1.12, 26.3], [-9.12, 0.77, 26.3], [-6.08, 0.52, 26.3]], far: 5.6, low: 0.5, look: 1.2 },
    env: { far: [alps, weite], haze: [0.80, 0.50, 0.56], sky: { top: [0.06, 0.12, 0.42], horizon: [0.98, 0.52, 0.40], ground: [0.6, 0.4, 0.5], glow: [1.3, 0.62, 0.25], glowAmount: 0.6, curve: 0.5 },
      cloudSea: { y: -20, count: 420, radius: 560, color: [1.15, 1.32, 1.42], base: [0.80, 0.66, 0.78] }, fog: { near: 110, far: 900 }, movers,
      particles: { count: 1100, size: 0.075, color: [1, 0.96, 0.98], fall: 1.1, wind: [0.7, 0.25], sway: 0.5, box: 38, alpha: 0.85, dry: [[-46, 7, 8, -30, 13.3, 19], [-46, 3, 8, -32, 6.6, 19.4], [-32, 3, 10.5, -17, 6.4, 13.5], [-30, 0, 28.6, -11, 5, 39.4], [-5, 14, -38.4, 17, 19.4, -27], [21, 0, -4, 34, 5.8, 14], [21, 0, -10, 25.2, 9.6, -4], [-44.6, 0, 32.2, -38.2, 3.4, 38.6], [-10.4, 6.9, -8, -6.8, 10.3, 0], [-46, 1.4, 19, -30, 6.5, 22.4]] } },
  };
}

// Gipfel rundum: Kulisse 'alps' mit Alpenglühen, ohne deren Bäume (die stünden hier im Wolkenmeer)
const alps = (r, c, FAR) => {
  const o = FAR.alps(r, c); o.cone.length = 92;
  o.cone.forEach((e, i) => { const cap = i % 2, south = Math.max(0, (e.p[2] - c[1]) / Math.hypot(e.p[0] - c[0], e.p[2] - c[1])), h = e.s[1] / (cap ? 0.45 : 1) * (1 - 0.5 * south); // im Süden niedriger, dort soll der Abendhimmel leuchten
    e.p[1] = (cap ? h * 0.79 : h / 2) - 40; e.s[1] = h * (cap ? 0.45 : 1); e.c = cap ? [1.25, 0.86, 0.80] : [0.27, 0.27, 0.46]; e.haze *= cap ? 0.55 : 0.72; });
  return o;
};

const T = 0.78; // Oberkante der Biertische über dem Boden
export const routes = [
  // Speed-Linie, eine geschlossene Runde
  { name: 'Speed 1: Schanze', skill: 'easy', speed: 13, slide: true, from: J(0, 25.01, SOFF - 2.6), via: [[...J(0, INRUN[2][1], INRUN[2][0]), 3], [...J(0, 16, -0.5), 3]], to: [9, P(19.5), 19.5], r: 6, tmax: 7 },
  { name: 'Speed 2: See und Schneekanone', skill: 'normal', speed: 13, from: [9, P(19.5), 19.5], via: [[16, -0.3, 29, 4], [30, -0.3, 33, 4], [42.5, 0, 34, 1.4], [44.4, 10, 14, 5]], to: [44.4, 9.5, 2], r: 4, dy: 4, land: false, tmax: 9 },
  { name: 'Speed 3: Gletscherwand', skill: 'normal', speed: 13, from: [44.2, 11, 16], yaw: 0, via: [[44, 9.6, 4, 4], [44, 9.6, -8, 4]], to: [44, 9.5, -14], r: 3, dy: 4, land: false, tmax: 6 },
  { name: 'Speed 4: Eisspalte', skill: 'normal', speed: 13, from: [44, 9, -11], yaw: 0, via: [[44, 12, -20, 4]], to: [38, 14, -28], r: 5, tmax: 8 },
  { name: 'Speed 5: Gratlauf zur Schanze', skill: 'normal', speed: 13, from: [40, 14, -28], via: [[18, 14, -33, 3], [6, 15, -36.5, 3], [-7, 14, -34, 3], [-30, 14, -26, 4], [-46.6, 14, -35.5, 1.4], [...J(0, 24, SOFF + 1), 4]], to: J(0, INRUN[1][1] + 1, INRUN[1][0]), r: 3.5, dy: 3, tmax: 12 },
  // Hänge
  { name: 'Hauptpiste', skill: 'easy', speed: 10, slide: true, from: [4, 14, -27], via: [[4, 7, 0, 4]], to: [4, 0, 25], r: 3, tmax: 8 },
  { name: 'Halfpipe', skill: 'easy', speed: 10, slide: true, from: [-44.4, 14, -28], via: [[-44.4, 9, -12, 5]], to: [-44.4, 7, 1.5], r: 3, tmax: 8 },
  { name: 'Eisrutsche', skill: 'easy', speed: 10, slide: true, from: [23, 14, -28], via: [[23, 7, -12, 3], [23.4, 0.4, 2, 3]], to: [25, 0, 15], r: 3, tmax: 8 },
  { name: 'Kicker auf der Piste', skill: 'easy', speed: 10, slide: true, from: [9.6, 14, -26.5], via: [[9.6, 12.2, -14.8, 2], [9.6, 11.9, -10.6, 2]], to: [5.5, P(6), 6], r: 4, tmax: 7 },
  { name: 'Bobbahn auf den See', skill: 'easy', speed: 9, slide: true, from: [21, G(7), 7], via: [[21, 6.9, 16.2, 2], [21, 0.95, 23.8, 2]], to: [21, -0.3, 33], r: 3.5, tmax: 7 },
  { name: 'Rodelbahn', skill: 'easy', speed: 9, slide: true, from: [-48, 7, 14], via: [[-48, 3.2, 27, 2]], to: [-46, 0, 36], r: 3, tmax: 7 },
  // Hops
  { name: 'Hops: Siegerpodeste', skill: 'normal', speed: 12, from: [-5.5, 14, -34.6], via: [[-13.6, 14.84, -34, 1.7], [-22, 14.84, -31.6, 1.7], [-30.2, 14.84, -27.4, 1.7], [-39, 14.84, -28.4, 1.9]], to: [-46, 14, -30], r: 3, tmax: 7 },
  { name: 'Hops: Biertische', skill: 'normal', speed: 11, from: [-44, 7, 2], via: [[-37.4, 7 + T, 4.2, 1.6], [-30.6, 7 + T, 3.7, 1.6], [-24, 7 + T, 3.3, 1.6]], to: [-15, P(3), 3], r: 3, tmax: 6 },
  // Wandläufe
  { name: 'Wandlauf: Bergstation', skill: 'easy', speed: 11, from: [20, 14, -35.8], via: [[11, 15, -37.2, 2.5], [-1, 15, -37.2, 2.5]], to: [-9, 14, -35], r: 3, tmax: 6 },
  { name: 'Wandlauf: Halfpipe', skill: 'easy', speed: 11, from: [-44, 14, -27.5], via: [[-41.2, 13.4, -14, 2.5], [-41.2, 11, -5, 3]], to: [-43, 7, 3], r: 4, tmax: 6 },
  // Walljumps
  { name: 'Walljumps im Schanzenturm', skill: 'easy', from: J(0, 14, SOFF - 10.4), via: [J(0, 14, SOFF - 6.4), J(0, 22, SOFF - 6.4)], to: J(0, 25, SOFF - 2.4), r: 2.2, tmax: 10 },
  { name: 'Walljumps im Lichtschacht', skill: 'easy', from: [30.5, 0, 7], via: [[30.5, 0, 0.6], [30.5, 7, 0.6]], to: [30.5, G(5), 5], r: 2.4, tmax: 10 },
  // Haken
  { name: 'Haken: Piste zur Gondel 12', skill: 'easy', from: [-4, P(9), 9], via: [[-3, 11, 0, 4]], hooks: [[-2.8, 18.4, -4.8]], to: [-2.8, 16.3, -4.8], r: 2.6, tmax: 6 },
  { name: 'Haken: von Gondel 12 zur Bergstation', skill: 'normal', from: [-2.8, 16.3, -4.8], via: [[3, 19, -20, 5]], hooks: [[5.6, 23.7, -29.5]], to: [4, 19.9, -30], r: 3.4, tmax: 6 },
  { name: 'Haken: See zum Schneemann', skill: 'normal', from: [10, -0.3, 28.6], via: [[2, 9, 32, 5]], hooks: [[-1.6, 13.6, 34]], to: [-3, 14.4, 34.4], r: 2.4, tmax: 6 },
  // Bergauf ohne Mühe
  { name: 'Schlepplift bergauf', skill: 'easy', speed: 8, from: [14.8, 0, 24.4], via: [[14.8, 7, 0, 3]], to: [14.8, 14, -24], r: 3, tmax: 9 },
  { name: 'Zauberteppich bergauf', skill: 'easy', speed: 8, from: [-35.1, 7, 2.4], via: [[-35.1, 10.5, -12, 3]], to: [-35.1, 14, -25], r: 3, tmax: 7 },
  // Westrunde
  { name: 'Halfpipe aufs Hüttendach', skill: 'easy', speed: 16, slide: true, from: [-44.4, 8.6, -9], via: [[-44.4, 7, 1.6, 3], [-44.4, 10.3, 7.4, 3]], to: [-42, 12.6, 11.5], r: 3.5, tmax: 5 },
  { name: 'Hüttendach zur Talstation', skill: 'easy', speed: 9, slide: true, from: [-33, 13.4, 14], via: [[-30, 10.4, 19.8, 3]], to: [-23, 5.4, 31.5], r: 3.5, tmax: 5 },
  { name: 'Haken: Talstation über Gondel 7 zur Seilbahnstütze', skill: 'easy', speed: 8, from: [-22, 5.4, 31.5], via: [[-15, 12, 22, 5]], hooks: [[-13.6, 12.5, 18.4], [-9.2, 16.5, 8.4]], to: [-8.6, 9.2, 2], r: 4, dy: 5, tmax: 7 },
  { name: 'Terrasse zur Gondel 7', skill: 'normal', speed: 9, from: [-25, 7, 14.8], via: [[-20.4, 7, 15.4, 2]], to: [-13.6, 7.4, 18.4], r: 2.2, tmax: 4 },
];
