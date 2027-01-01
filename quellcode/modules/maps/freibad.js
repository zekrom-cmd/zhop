// „Freibad“: Hochsommer, kurz vor der Saison. Die Becken sind noch leer und werden zum Skatepark. Jemand hat den Stöpsel gezogen.
//
// Geplant ist alles mit dem Rasen auf y = 0 (x nach Osten, z nach Süden). js/meshgen.js zeichnet nichts unter -3,2 m, das
// Sprungbecken ist aber 4,2 m tief. Deshalb hebt raise() am Ende die ganze Map und up() die Routen um LIFT an.
//
// Runde (Speed-Linie): Sportbecken nach Norden -> Dach -> Wandlauf am FREIBAD-Schild -> Dachhops -> Steilkurve und Kicker ->
// Rutschenturm -> Kamikaze -> quer durchs Sprungbecken -> Sportbecken. Außenrunde: Kurvenrutsche -> Planschbecken -> Hügel -> Sportbecken.
import { createMapKit, MOVE, ringsAt } from './kit.js';
import { EXTRA } from './patterns.js';

const LIFT = 1.5;
// Das Pfeilmuster in patterns.js zeigt im Moment gegen die Laufrichtung. Ist es dort gerichtet, dreht hier nichts mehr.
const BACKWARDS = EXTRA.includes('d - abs(v - h * .5)');

export function buildMap() {
  const k = createMapKit(5);
  const { B, R, X, O, beam, hull, ramp, tree, palm, blob, chute, quarter, text, clip, skywall, spawn, rnd } = k;

  const P = {
    grass: 0x4c8234, hill: 0x588f39, hedge: 0x35692c, deck: 0xb8ac95, white: 0xdcd9ce, stone: 0xcfcbbf, blue: 0x2467a8, navy: 0x1b3a6b,
    tile: 0x379cab, tileLight: 0x56b7bf, tileDeep: 0x2a8aa1, roof: 0x7f9096, coral: 0xd9532f, red: 0xc93a2b, wood: 0xa9794a, steel: 0x8b98a1, dark: 0x2c343b,
    sand: 0xdcb872, gravel: 0xb39d78, yellow: MOVE.slide, orange: MOVE.hop, pink: 0xe8649a, cream: 0xe6dcc0, green: 0x3f8f4f, black: 0x1d2226,
  };
  const paint = (col, o) => ({ mat: 'plain', col, cell: 1.6, ...o }), deco = (col, o) => ({ decor: true, mat: 'plain', col, cell: 3, ...o });

  /* ================================================================ Helfer */
  // Boden: Rechtecke nach Material, spätere überschreiben frühere, 'loch' lässt frei. Benachbarte gleiche Felder verschmelzen.
  const floors = [];
  const lay = (x0, z0, x1, z1, key) => floors.push([x0, z0, x1, z1, key]);
  const FLOOR = {
    grass: { mat: 'grass', col: P.grass, foot: 'sand', cell: 2 }, deck: { mat: 'concrete', col: P.deck, cell: 1.6 }, tiles: { mat: 'tiles', col: 0xc4d6d4, cell: 1.6 },
    sand: { mat: 'sand', col: P.sand, foot: 'sand', cell: 1.8 }, gravel: { mat: 'sand', col: P.gravel, foot: 'sand', cell: 1.8 }, dark: { mat: 'concrete', col: 0xa3a79f, cell: 1.6 },
  };
  const pour = () => {
    const cut = (a, b) => [...new Set(floors.flatMap((f) => [f[a], f[b]]))].sort((p, q) => p - q), xs = cut(0, 2), zs = cut(1, 3), W = xs.length - 1, H = zs.length - 1;
    const at = (i, j) => { const x = (xs[i] + xs[i + 1]) / 2, z = (zs[j] + zs[j + 1]) / 2; let m = 'loch'; for (const f of floors) if (x > f[0] && x < f[2] && z > f[1] && z < f[3]) m = f[4]; return m; };
    const tile = (n, m, get) => { // Rechtecke, erst lang in Richtung i, dann in Richtung j
      const g = Array.from({ length: n * m }, (_, q) => get(q % n, Math.floor(q / n))), out = [];
      for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) {
        const w = g[j * n + i]; if (w === 'loch') continue;
        let a = i + 1, b = j + 1; while (a < n && g[j * n + a] === w) a++;
        while (b < m && g.slice(b * n + i, b * n + a).every((v) => v === w)) b++;
        for (let y = j; y < b; y++) g.fill('loch', y * n + i, y * n + a);
        out.push([i, j, a, b, w]);
      }
      return out;
    };
    const one = tile(W, H, at), two = tile(H, W, (j, i) => at(i, j)).map(([j, i, b, a, w]) => [i, j, a, b, w]);
    for (const [i, j, a, b, w] of one.length < two.length ? one : two) B(xs[i], -6, zs[j], xs[a], 0, zs[b], FLOOR[w]);
  };
  // Dünner Aufleger auf dem Boden
  const line = (x0, z0, x1, z1, col, o) => B(x0, 0, z0, x1, 0.02, z1, { decor: true, thin: true, mat: 'paint', col, cell: 3, ...o });
  // Wand mit Öffnungen. axis 'x': läuft entlang x, steht auf z = p..p+t. holes: [[von, bis, unten, oben], ...]
  const wall = (axis, p, t, a, b, y0, y1, holes, o) => {
    const box = (u0, u1, v0, v1) => u1 - u0 > 0.01 && v1 - v0 > 0.01 && (axis === 'x' ? B(u0, v0, p, u1, v1, p + t, o) : B(p, v0, u0, p + t, v1, u1, o));
    let at = a;
    for (const [h0, h1, lo, hi] of [...holes].sort((m, n) => m[0] - n[0])) { box(at, h0, y0, y1); box(h0, h1, y0, lo); box(h0, h1, hi, y1); at = h1; }
    box(at, b, y0, y1);
  };
  // Platte mit rechteckigem Loch
  const holed = (x0, z0, x1, z1, y0, y1, [a, c, b, d], o) => { B(x0, y0, z0, x1, y1, c, o); B(x0, y0, d, x1, y1, z1, o); B(x0, y0, c, a, y1, d, o); B(b, y0, c, x1, y1, d, o); };
  // Pfeile in Laufrichtung (dx, dz), auch auf schrägen Wänden
  const pointed = (b, dx, dz, glow = false) => {
    const fw = glow ? 'glowArrow' : 'arrow', bw = fw + 'Back', [A, Z] = BACKWARDS ? [bw, fw] : [fw, bw];
    b.dir = Math.atan2(-dz, dx) * 180 / Math.PI;
    b.mats = b.normals.map((n) => { if (n[1] > 0.95) return glow ? A : null; if (Math.abs(n[1]) > 0.5) return null; const s = n[2] * dx - n[0] * dz; return s > 0.5 ? A : s < -0.5 ? Z : null; });
    return b;
  };
  const RUN = { mat: 'plain', col: MOVE.wallrun, foot: 'metal', cell: 1.2 };
  const DIR = { n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0] };
  const runWall = (x0, y0, z0, x1, y1, z1, to) => pointed(B(x0, y0, z0, x1, y1, z1, RUN), ...DIR[to]);
  const boost = (x0, z0, x1, z1, y, to, add) => { const [dx, dz] = DIR[to]; k.boosts.push({ x0, z0, x1, z1, y, vx: dx * add, vy: 0, vz: dz * add }); pointed(B(x0, y, z0, x1, y + 0.03, z1, deco(MOVE.goal, { thin: true, cell: 1.5 })), dx, dz, true); };
  // Treppe: laufen tust du auf einer unsichtbaren Schräge, die Stufen sind nur Optik. full = Stufen bis zum Boden
  const flight = (x0, z0, x1, z1, y0, y1, to, { col = P.stone, n = Math.round((y1 - y0) / 0.32), full = false, base = y0 } = {}) => {
    const g = 0.03, ns = to === 'n' || to === 's'; // ringsum g schmaler, damit die unsichtbare Schräge nie in einer Ebene mit den Stufen liegt
    ramp(ns ? x0 + g : to === 'w' ? x0 + g : x0, ns ? (to === 'n' ? z0 + g : z0) : z0 + g, ns ? x1 - g : to === 'e' ? x1 - g : x1, ns ? (to === 's' ? z1 - g : z1) : z1 - g, y0, y1, to, full ? { base: base - 0.2 } : { thick: 0.3 }).clip = true;
    for (let i = 0; i < n; i++) {
      const a = i / n, b = (i + 1) / n, y = y0 + (y1 - y0) * (i + 0.5) / n, lo = full ? base - 0.05 : y - 0.16;
      const [ax, az, bx, bz] = to === 'n' ? [x0, z1 - (z1 - z0) * b, x1, z1 - (z1 - z0) * a] : to === 's' ? [x0, z0 + (z1 - z0) * a, x1, z0 + (z1 - z0) * b] : to === 'e' ? [x0 + (x1 - x0) * a, z0, x0 + (x1 - x0) * b, z1] : [x1 - (x1 - x0) * b, z0, x1 - (x1 - x0) * a, z1];
      B(ax, lo, az, bx, y, bz, deco(col));
    }
  };
  // Weiche Kurve durch Punkte, gleichmäßig in n Stücke geteilt
  const spline = (pts, n) => {
    const q = (j) => pts[Math.max(0, Math.min(pts.length - 1, j))], fine = [];
    for (let i = 0; i + 1 < pts.length; i++) for (let s = 0; s < 40; s++) { const t = s / 40, [a, b, c, d] = [q(i - 1), q(i), q(i + 1), q(i + 2)]; fine.push([0, 1, 2].map((m) => 0.5 * (2 * b[m] + (c[m] - a[m]) * t + (2 * a[m] - 5 * b[m] + 4 * c[m] - d[m]) * t * t + (3 * b[m] - a[m] - 3 * c[m] + d[m]) * t * t * t))); }
    fine.push(pts.at(-1));
    const len = [0]; for (let i = 1; i < fine.length; i++) len.push(len[i - 1] + Math.hypot(...[0, 1, 2].map((m) => fine[i][m] - fine[i - 1][m])));
    return Array.from({ length: n + 1 }, (_, i) => { const want = len.at(-1) * i / n; let j = len.findIndex((l) => l >= want - 1e-9); if (j < 1) j = 1; const t = (want - len[j - 1]) / (len[j] - len[j - 1] || 1); return [0, 1, 2].map((m) => fine[j - 1][m] + (fine[j][m] - fine[j - 1][m]) * t); });
  };
  // Eigenes Koordinatensystem für ein Ding: p(u, h, v, Breite, Höhe, Tiefe, Optik), h ist die Unterkante
  const thing = (x, y, z, deg = 0) => {
    const a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), at = (u, v) => [x + u * c + v * s, z - u * s + v * c];
    const p = (u, h, v, su, sh, sv, o) => { const [X1, Z1] = at(u, v); return R(X1, y + h, Z1, su, sh, sv, deg, o); };
    p.pt = (u, h, v) => { const [X1, Z1] = at(u, v); return [X1, y + h, Z1]; }; return p;
  };
  // Schild auf Pfosten. yaw wie bei text(): 0 = lesbar von Süden. Die Tafel ist fest, sonst steht dahinter jemand, den man nicht sieht. solid: false nur, wo sie über Kopfhöhe hängt
  const sign = (x, z, yaw, w, h, lines, { y = 1.1, col = P.blue, ink = '#f6f4ec', post = true, both = post, solid = post } = {}) => {
    const p = thing(x, 0, z, yaw), n = lines.length; p(0, y, 0, w, h, 0.08, solid ? paint(col, { cell: 3 }) : deco(col));
    if (post) for (const u of [-w * 0.36, w * 0.36]) p(u, 0, 0, 0.07, y + 0.03, 0.05, deco(P.steel));
    lines.forEach((t, i) => { for (const s of both ? [1, -1] : [1]) { const [X1, Y1, Z1] = p.pt(0, y + h - (i + 0.5) * h / n, 0.045 * s); text(t, X1, Y1, Z1, yaw + (s > 0 ? 0 : 180), w * 0.92, h / n * 0.82, ink); } });
  };

  /* --- Kleinkram, der oft vorkommt */
  const STR = { mat: 'stripes', cell: 3 };
  const towel = (x, z, deg, col, y = 0) => R(x, y, z, 0.95, 0.025, 1.9, deg, { decor: true, thin: true, ...STR, col });
  const parasol = (x, z, col = P.red, h = 2.9, r = 1.7, y = 0) => { O(x, y, z, 0.05, 0.04, h, 6, deco(0xe8e8e0, { thin: true })); O(x, y + h - r * 0.32, z, r, 0.05, r * 0.36, 8, deco(col, { mat: 'stripes' })); };
  const lounger = (x, z, deg, col) => { const p = thing(x, 0, z, deg); p(0, 0.26, 0.3, 0.7, 0.07, 1.3, deco(col, { mat: 'stripes' })); const a = p.pt(0, 0.3, -0.33), b = p.pt(0, 0.78, -0.88); beam(a, b, 0.7, 0.07, deco(col, { mat: 'stripes' })); for (const [u, v] of [[-0.3, -0.25], [0.3, -0.25], [-0.3, 0.85], [0.3, 0.85]]) p(u, 0, v, 0.05, 0.27, 0.05, deco(P.white)); };
  const beerTable = (x, z, deg = 0) => { const p = thing(x, 0, z, deg), o = { mat: 'wood', col: P.orange, foot: 'wood', cell: 2 }; p(0, 0.72, 0, 2.7, 0.08, 1.05, o); for (const u of [-1.05, 1.05]) p(u, 0, 0, 0.07, 0.72, 0.8, deco(P.dark)); for (const s of [-1, 1]) { p(0, 0.4, s * 0.98, 2.7, 0.06, 0.3, { ...o, decor: true }); for (const u of [-1.05, 1.05]) p(u, 0, s * 0.98, 0.06, 0.4, 0.24, deco(P.dark)); } };
  const beachChair = (x, z, deg, col = P.red, y = 0) => {
    const p = thing(x, y, z, deg); p(0, 0, 0.1, 1.35, 0.5, 0.95, deco(P.cream)); p(0, 0.5, 0.18, 1.2, 0.1, 0.75, deco(col, { mat: 'stripes' }));
    hull([-0.7, 0.7].flatMap((u) => [[-0.62, 0], [-0.36, 0], [0.42, 1.2], [0.42, 1.6], [-0.6, 1.72]].map(([v, h]) => p.pt(u, h, v))), paint(P.cream, { foot: 'wood', cell: 2 }));
  };
  const leaf = { mat: 'grass', col: P.hedge, foot: 'sand', cell: 1.8 };
  const planter = (x0, z0, x1, z1, h = 0.75, grow = 1.3, o = {}) => { B(x0, 0, z0, x1, h, z1, paint(P.stone)); const a = 0.18, y = h + grow; hull([[x0 + a, h - 0.05, z0 + a], [x1 - a, h - 0.05, z0 + a], [x1 - a, h - 0.05, z1 - a], [x0 + a, h - 0.05, z1 - a], [x0 + 0.45, y, z0 + 0.45], [x1 - 0.45, y, z0 + 0.45], [x1 - 0.45, y, z1 - 0.45], [x0 + 0.45, y, z1 - 0.45]], { ...leaf, cell: 1.6, ...o }); };
  // Hecke mit spitzem Rücken (56 Grad): blickdicht, oben balanciert man nur auf dem Grat. gable: gerade Enden, dann finden auch Bots vom Grat wieder herunter
  const hedge = (x0, z0, x1, z1, h = 2.2, y = 0, gable = false) => { const x = x1 - x0 > z1 - z0, w = (x ? z1 - z0 : x1 - x0) / 2, t = y + h + w * 1.5, e = gable ? 0 : w * 0.7, q = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]]; return hull([...q.flatMap(([u, v]) => [[u, y, v], [u, y + h, v]]), ...(x ? [[x0 + e, t, z0 + w], [x1 - e, t, z0 + w]] : [[x0 + w, t, z0 + e], [x0 + w, t, z1 - e]])], leaf); };
  // Randhecke: steigt nach außen an, side = Seite der Map
  const rimHedge = (side, a, b, h = 2.3, t = 4.7) => { const p = side === 'w' ? [-49, -50.4] : side === 'e' ? [49, 50.4] : [37, 38.4]; return X(side === 's' ? 'x' : 'z', a, b, [[p[0], 0], [p[0], h], [p[1], t], [p[1], 0]], leaf); };
  const bush = (x, y, z, r, h, col = 0x3f7f33) => blob(x, y + h * 0.42, z, r, h * 0.58, r, { mat: 'grass', col, foot: 'sand', cell: 2.4 });
  // Große Buchstaben aus Klötzen (die Schilder-Textur ist knapp). Raster 4 × 6, Strichstärke 1,2
  const bar = (a, b, c, d) => [[a, b], [c, b], [c, d], [a, d]], stem = bar(0, 0, 1.2, 6), TOP = bar(1.2, 4.8, 2.8, 6), MID = bar(1.2, 2.4, 2.8, 3.6), LOW = bar(1.2, 0, 2.8, 1.2);
  const GLYPH = {
    F: [4, stem, bar(1.2, 4.8, 3.9, 6), bar(1.2, 2.5, 3.4, 3.7)], I: [1.2, stem], E: [3.8, stem, bar(1.2, 4.8, 3.8, 6), bar(1.2, 2.4, 3.4, 3.6), bar(1.2, 0, 3.8, 1.2)],
    R: [4, stem, TOP, MID, [[2.8, 2.4], [4, 3], [4, 5.3], [3.3, 6], [2.8, 6]], [[1.9, 2.4], [2.7, 0], [4, 0], [3.2, 2.4]]], P: [4, stem, TOP, MID, [[2.8, 2.4], [3.3, 2.4], [4, 3.1], [4, 5.3], [3.3, 6], [2.8, 6]]],
    B: [4, stem, TOP, MID, LOW, [[2.8, 0], [3.3, 0], [4, 0.7], [4, 2.4], [3.6, 3], [2.8, 3]], [[2.8, 3], [3.6, 3], [4, 3.6], [4, 5.3], [3.3, 6], [2.8, 6]]], D: [4, stem, TOP, LOW, [[2.8, 0], [3.2, 0], [4, 0.8], [4, 5.2], [3.2, 6], [2.8, 6]]],
    A: [4, [[0, 0], [1.2, 0], [1.2, 6], [0.7, 6], [0, 5.3]], [[2.8, 0], [4, 0], [4, 5.3], [3.3, 6], [2.8, 6]], TOP, bar(1.2, 2.1, 2.8, 3.3)], O: [4, [[0, 0.8], [0.8, 0], [1.2, 0], [1.2, 6], [0.8, 6], [0, 5.2]], [[2.8, 0], [3.2, 0], [4, 0.8], [4, 5.2], [3.2, 6], [2.8, 6]], TOP, LOW],
    M: [5.2, stem, bar(4, 0, 5.2, 6), [[1.2, 4.2], [2.6, 2.2], [2.6, 4], [1.2, 6]], [[2.6, 2.2], [4, 4.2], [4, 6], [2.6, 4]]], S: [4, [[0, 4.8], [3.8, 4.8], [3.8, 6], [0.8, 6], [0, 5.2]], bar(0, 3.6, 1.2, 4.8), [[0, 3], [0.6, 2.4], [4, 2.4], [4, 3], [3.4, 3.6], [0, 3.6]], bar(2.8, 1.2, 4, 2.4), [[0, 0], [3.2, 0], [4, 0.8], [4, 1.2], [0, 1.2]]],
  };
  // face 's': lesbar von Süden auf z = at, 'e': lesbar von Osten auf x = at. mid = Mitte, y = Unterkante, len = Breite
  const letters = (word, face, at, mid, y, len, col, deep = 0.22) => { const g = [...word].map((c) => GLYPH[c]), w = g.reduce((t, q) => t + q[0] + 0.9, -0.9), e = len / w; let u = -w / 2; for (const [a, ...parts] of g) { for (const q of parts) X(face === 's' ? 'z' : 'x', at, at + deep, q.map(([m, h]) => [mid + (face === 's' ? 1 : -1) * (u + m) * e, y + h * e]), deco(col, { cell: 9 })); u += a + 0.9; } };
  const bin = (x, z, col = P.green) => { O(x, 0, z, 0.27, 0.32, 0.85, 8, paint(col, { foot: 'metal', cell: 2 })); O(x, 0.85, z, 0.36, 0.3, 0.1, 8, deco(P.dark)); };
  const ball = (x, y, z, r, col) => blob(x, y + r, z, r, r, r, { decor: true, mat: 'plain', col });
  // Leuchtröhre: leuchtet über das Muster 'neon' und steht zusätzlich in lamps, je nachdem, welcher Licht-Bake die Map rechnet
  const tube = (x, y, z, w, axis = 'x') => { const o = deco(0xfff3d6, { thin: true, mat: 'neon' }); (axis === 'x' ? B(x - w / 2, y, z - 0.1, x + w / 2, y + 0.06, z + 0.1, o) : B(x - 0.1, y, z - w / 2, x + 0.1, y + 0.06, z + w / 2, o)).power = 13; k.lamps.push({ x, y: y - 0.1, z, col: 0xfff3d6, power: 4, reach: 12 }); };
  const wheel = (axis, at, w, a, y, r, o) => X(axis, at - w / 2, at + w / 2, Array.from({ length: 10 }, (_, i) => [a + Math.cos(i / 10 * 6.2832) * r, y + Math.sin(i / 10 * 6.2832) * r]), deco(P.black, o));
  // Eiform in örtlichen Koordinaten
  const egg = (p, u, h, v, ru, rh, rv, o) => { const q = [[u, h - rh, v], [u, h + rh, v]]; for (const [e, m, t] of [[-0.62, 0.785, 0], [0.12, 0.993, 0.5], [0.72, 0.694, 0]]) for (let i = 0; i < 7; i++) { const a = (i + t) / 7 * 6.2832; q.push([u + Math.cos(a) * m * ru, h + e * rh, v + Math.sin(a) * m * rv]); } return hull(q.map((c) => p.pt(...c)), o); };
  // Quietscheente, schaut nach +v
  const duck = (x, y, z, s, deg, solid = false) => {
    const p = thing(x, y, z, deg), Y = 0xf2b61c, o = solid ? paint(Y, { cell: 2.5 }) : deco(Y); egg(p, 0, 0.78 * s, 0, 1.08 * s, 0.8 * s, 1.4 * s, o); egg(p, 0, 2 * s, 0.72 * s, 0.68 * s, 0.66 * s, 0.68 * s, o);
    hull([[-0.42, 1, -1], [0.42, 1, -1], [-0.3, 0.6, -1.1], [0.3, 0.6, -1.1], [-0.16, 1.62, -1.72], [0.16, 1.62, -1.72]].map(([a, b, c]) => p.pt(a * s, b * s, c * s)), deco(Y));
    hull([[-0.36, 1.98, 1.25], [0.36, 1.98, 1.25], [-0.3, 1.68, 1.25], [0.3, 1.68, 1.25], [-0.24, 1.86, 1.9], [0.24, 1.86, 1.9], [-0.22, 1.74, 1.86], [0.22, 1.74, 1.86]].map(([a, b, c]) => p.pt(a * s, b * s, c * s)), deco(0xe8641c));
    for (const m of [-1, 1]) { egg(p, m * 0.36 * s, 2.2 * s, 1.24 * s, 0.11 * s, 0.14 * s, 0.1 * s, deco(P.black)); egg(p, m * 1.02 * s, 0.95 * s, -0.15 * s, 0.2 * s, 0.42 * s, 0.78 * s, deco(0xe0a312)); }
  };
  // Reihe Umkleidekabinen aus Holz, Türen vorn und hinten, flaches Dach zum Drüberhoppen. Eine Kollisionsbox für alle
  const cabins = (x, z, deg, cols, w = 1.8) => {
    const n = cols.length, row = thing(x, 0, z, deg); row(0, 0, 0, n * w - 0.06, 2.2, 1.84, { col: 0, foot: 'wood' }).clip = true; row(0, 2.2, 0, n * w + 0.16, 0.14, 2.14, paint(P.white, { cell: 2 }));
    cols.forEach((col, i) => {
      const p = thing(...row.pt((i + 0.5 - n / 2) * w, 0, 0), deg); p(0, 0, 0, w, 2.2, 1.9, deco(col, { mat: 'wood', cell: 2 }));
      for (const f of [1, -1]) { p(0, 0.12, f * 0.965, w * 0.52, 1.8, 0.05, deco(P.cream)); p(w * 0.17, 0.95, f * 1.0, 0.07, 0.12, 0.05, deco(P.dark)); const c = Array.from({ length: 8 }, (_, q) => [Math.cos(q / 8 * 6.2832) * 0.14, 1.5 + Math.sin(q / 8 * 6.2832) * 0.14]); hull([...c.map(([u, h]) => p.pt(u, h, f * 0.98)), ...c.map(([u, h]) => p.pt(u, h, f * 1.01))], deco(P.navy)); }
    });
  };
  // Stütze unter einer Rutsche: Pfosten mit zwei Armen, quer zur Fahrtrichtung
  const strut = ([x, y, z], [dx, dz]) => { const p = thing(x, 0, z, Math.atan2(-dx, -dz) * 180 / Math.PI), o = { mat: 'steel', col: P.steel, cell: 2 }; O(x, 0, z, 0.2, 0.17, y - 0.24, 8, o); for (const s of [-1, 1]) beam(p.pt(0, Math.max(0.3, y - 1.5), 0), p.pt(s * 1.8, y + 0.42, 0), 0.16, 0.16, deco(P.steel, { mat: 'steel' })); };
  const hookMark = (x, y, z, s = 0.5) => B(x - s / 2, y - s / 2, z - s / 2, x + s / 2, y + s / 2, z + s / 2, paint(MOVE.hook, { foot: 'metal', cell: 2 }));
  const mast = (x, z, h = 10.5) => { B(x - 0.13, 0, z - 0.13, x + 0.13, h, z + 0.13, { mat: 'steel', col: P.steel, cell: 2 }); B(x - 0.95, h, z - 0.3, x + 0.95, h + 0.45, z + 0.3, { mat: 'steel', col: P.dark, cell: 2 }); hookMark(x, h - 0.35, z, 0.6); };
  // Geländer ohne Kollision
  const rail = (a, b, h = 1) => { beam([a[0], a[1] + h, a[2]], [b[0], b[1] + h, b[2]], 0.07, 0.07, deco(P.blue)); beam([a[0], a[1] + h * 0.5, a[2]], [b[0], b[1] + h * 0.5, b[2]], 0.05, 0.05, deco(P.blue)); const l = Math.hypot(b[0] - a[0], b[2] - a[2]), n = Math.max(1, Math.round(l / 2)); for (let i = 0; i <= n; i++) { const t = i / n, q = [0, 1, 2].map((m) => a[m] + (b[m] - a[m]) * t); B(q[0] - 0.035, q[1], q[2] - 0.035, q[0] + 0.035, q[1] + h, q[2] + 0.035, deco(P.blue)); } };

  /* ================================================================= Boden */
  lay(-50.4, -38.4, 50.4, 38.4, 'grass');
  lay(-49.3, -37.3, -18, -26.5, 'tiles'); lay(-18, -37.3, -5, -26.5, 'deck'); lay(-5, -37.3, 17, -26.5, 'tiles'); lay(17, -37.3, 23.5, -26.5, 'deck'); lay(23.5, -37.3, 49.3, -26.5, 'dark');
  lay(-50.4, -26.5, 17, -9.3, 'deck'); lay(17, -26.5, 50.4, -24, 'deck'); lay(-50.4, -9.3, -12.3, 25.5, 'deck'); lay(-24.7, 9.3, 16, 12.6, 'deck'); lay(12.3, -9.3, 16, 12.6, 'deck');
  lay(-38.4, 25.5, -20, 37, 'gravel'); lay(17.5, 17, 36.5, 36, 'deck'); lay(38, 24.5, 50.4, 38.4, 'sand');
  lay(-39.3, -20.8, -24.7, 21.8, 'loch'); lay(-12.3, -9.3, 12.3, 9.3, 'loch'); lay(19.5, 19, 34.5, 34, 'loch');

  /* ================================================ Westen: Sportbecken */
  const SB = { x0: -39, x1: -25, z0: -20.5, z1: 21.5, foot: -11.8, r: 12.3 }, floorY = (z) => (z > SB.foot ? -1.2 - (SB.z1 - z) / (SB.z1 - SB.foot) * 2.4 : -3.6 + SB.r - Math.sqrt(SB.r ** 2 - (SB.foot - z) ** 2));
  const tile = { mat: 'tiles', col: P.tile, cell: 1.4 };
  X('x', SB.x0, SB.x1, [[SB.z1, -1.2], [SB.foot, -3.6], [SB.foot, -6], [SB.z1, -6]], { mat: 'tiles', col: P.tileLight, cell: 1.4 });
  quarter('x', SB.x0, SB.x1, SB.foot, -3.6, SB.r, -1, { n: 4, end: 45, mat: 'tiles', col: P.tileLight });
  B(-39.3, -6, -20.8, -39, 0, -15, tile); B(-39.3, -6, 5, -39, 0, 21.8, tile); runWall(-39.3, -3.7, -15, -39, 1.7, 5, 'n');
  B(-25, -6, -20.8, -24.7, 0, 21.8, tile); B(-39, -6, 21.5, -25, 0, 21.8, tile); B(-39, -6, -20.8, -25, 0, -20.5, tile);
  // aufgemalte Bahnen, auch die Rundung hoch
  const LANES = [-37.6, -34.8, -32, -29.2, -26.4], arc = [0, 1, 2, 3, 4].map((i) => { const f = i / 4 * Math.PI / 4; return [SB.foot - SB.r * Math.sin(f), -3.6 + SB.r * (1 - Math.cos(f))]; });
  for (const x of LANES) {
    X('x', x - 0.14, x + 0.14, [[SB.z1 - 0.8, floorY(SB.z1 - 0.8) + 0.018], [SB.foot, -3.582], [SB.foot, -3.65], [SB.z1 - 0.8, floorY(SB.z1 - 0.8) - 0.05]], { decor: true, thin: true, mat: 'tiles', col: P.navy, cell: 3 });
    for (let i = 0; i < 4; i++) X('x', x - 0.14, x + 0.14, [[arc[i][0], arc[i][1] + 0.018], [arc[i + 1][0], arc[i + 1][1] + 0.018], [arc[i + 1][0], arc[i + 1][1] - 0.04], [arc[i][0], arc[i][1] - 0.04]], { decor: true, thin: true, mat: i === 3 ? 'paint' : 'tiles', col: i === 3 ? P.yellow : P.navy, cell: 3 });
  }
  // Beckenrand
  const rim = (x0, z0, x1, z1, w = 0.55) => { const o = { mat: 'tiles' }; line(x0 - w, z0 - w, x1 + w, z0, P.white, o); line(x0 - w, z1, x1 + w, z1 + w, P.white, o); line(x0 - w, z0, x0, z1, P.white, o); line(x1, z0, x1 + w, z1, P.white, o); };
  line(-39.3, -21.35, -24.45, -20.5, P.yellow); line(-39.85, 21.5, -24.45, 22.05, P.white, { mat: 'tiles' }); line(-25, -20.5, -24.45, 21.5, P.white, { mat: 'tiles' }); line(-39.85, 5, -39, 21.5, P.white, { mat: 'tiles' });
  // Treppen: Osten tief, Westen flach
  flight(-27, -8.5, -25, -1.5, floorY(-1.5), 0, 'n', { full: true, base: -3.6, col: P.white }); B(-27, -3.7, -11.8, -25, 0, -8.5, paint(P.white)); // Podest: Wer mit W hochläuft, hat oben Platz zum Abbiegen flight(-39, 12.5, -37, 18, floorY(12.5), 0, 's', { full: true, base: -2.4, col: P.white });
  // Startblöcke
  LANES.forEach((x, i) => { B(x - 0.5, 0, 22.3, x + 0.5, 0.74, 23.3, paint(P.white)); B(x - 0.55, 0.62, 22.2, x + 0.55, 0.755, 23.4, deco(P.orange)); text(String(i + 1), x, 0.31, 23.3, 0, 0.6, 0.55, '#1d4f86'); });
  // Wimpelketten
  for (const z of [15.5, -14.5]) {
    for (const x of [-39.75, -24.1]) B(x - 0.05, 0, z - 0.05, x + 0.05, 2.6, z + 0.05, deco(P.white));
    for (let i = 0; i < 14; i++) { const x = -39.2 + i * 1.12, y = 2.5 - 0.28 * Math.sin((i + 0.5) / 14 * Math.PI); X('z', z - 0.02, z + 0.02, [[x, y], [x + 0.62, y], [x + 0.31, y - 0.55]], deco([P.red, P.yellow, P.white, P.blue][i % 4], { thin: true })); }
    beam([-39.75, 2.55, z], [-32, 2.24, z], 0.03, 0.03, deco(P.white, { thin: true })); beam([-32, 2.24, z], [-24.1, 2.55, z], 0.03, 0.03, deco(P.white, { thin: true }));
  }

  /* =========================================== Westgang und Tribüne */
  runWall(-45.5, 0, -14, -45, 5, 8, 'n');
  const bench = (x0, x1, y) => { const b = B(x0, 0, -13, x1, y, 7, paint(P.blue)); b.mats = [null, 'stripes', null, null, null, null]; b.dir = 90; };
  bench(-45, -43.8, 1.5); bench(-43.8, -42.6, 1); bench(-42.6, -41.4, 0.5);
  B(-44.98, 2.1, -9, -44.9, 4.7, 3, deco(P.navy)); text('BESTZEITEN', -44.9, 4.15, -3, 90, 9, 0.8, '#ffc52e'); text('BAHN 4: GEBLITZT', -44.9, 3.35, -3, 90, 10, 0.65, '#f6f4ec'); text('BAHN 5: VERMISST', -44.9, 2.6, -3, 90, 10, 0.65, '#f6f4ec');
  flight(-49, -26.5, -46.8, -15.5, 0, 3.5, 'n', { full: true });
  // Siegertreppchen
  for (const [z, h, t] of [[13.3, 0.6, '2'], [14.8, 1, '1'], [16.3, 0.4, '3']]) { B(-46.2, 0, z - 0.75, -44.7, h, z + 0.75, paint(P.white)); text(t, -44.7, h / 2, z, 90, 0.8, Math.min(0.7, h * 0.85), '#1d4f86'); }

  /* =============================================== Mitte: Sprungbecken */
  B(-12, -6, -9, 12, -4.2, 9, { mat: 'tiles', col: P.tileDeep, cell: 1.4 });
  ramp(-12, -9, -2.6, 9, -4.2, 0, 'w', { base: -6, mat: 'tiles', col: P.tileLight, cell: 1.4 });
  quarter('z', -9, 9, 2.96, -4.2, 11.8, 1, { n: 5, end: 50, mat: 'tiles', col: P.tileLight });
  X('x', -12, 12, [[4.4, -4.2], [9, 0], [9, -1], [4.4, -5.2]], { mat: 'tiles', col: P.tileLight, cell: 1.4 });
  B(-12.3, -6, -9.3, 12.3, 0, -9, tile); B(-12.3, -6, 9, 12.3, 0, 9.3, tile); B(-12.3, -6, -9, -12, 0, 9, tile); B(12, -6, -9, 12.3, 0, 9, tile);
  rim(-12, -9, 12, 9);
  B(-4.2, -3.1, -9, 4.2, -0.9, -8.94, deco(P.navy)); text('VOM BECKENRAND SPRINGEN:', 0, -1.4, -8.94, 0, 7.8, 0.75, '#f6f4ec'); text('PFLICHT', 0, -2.4, -8.94, 0, 5, 1.05, '#ffc52e');
  B(5.6, -1.3, -9, 7.8, -0.5, -8.94, deco(P.navy)); text('4,20 m', 6.7, -0.9, -8.94, 0, 2, 0.62, '#f6f4ec');
  // Abfluss, Stöpsel
  O(0.4, -4.2, 0, 0.95, 0.95, 0.02, 12, deco(P.steel, { thin: true, mat: 'steel' })); O(0.4, -4.2, 0, 0.75, 0.75, 0.035, 12, deco(P.black, { thin: true }));
  O(1.9, -4.2, -5.9, 0.95, 0.8, 0.55, 12, paint(P.black, { cell: 2 })); O(1.9, -3.65, -5.9, 0.2, 0.2, 0.16, 8, deco(P.steel)); text('STÖPSEL', 1.9, -3.9, -5.0, 0, 1.2, 0.3, '#f6f4ec');
  for (let i = 0; i < 7; i++) { const a = i / 7; beam([1.9 + a * 2.4, -4.14 + (i ? 0 : 0.5), -5.9 - a * 2.2], [1.9 + (a + 0.12) * 2.4, -4.14, -5.9 - (a + 0.12) * 2.2], 0.09, 0.06, deco(P.steel, { mat: 'steel' })); }

  /* ==================================================== Sprungturm */
  const con = { mat: 'plain', col: P.stone, cell: 1.4 };
  for (const s of [-1, 1]) {
    const f = (y0, y1, z0, z1) => { B(Math.min(s * 1.9, s * 2.4), y0, z0, Math.max(s * 1.9, s * 2.4), y1, z1, con); B(Math.min(s * 1.86, s * 1.9), y0 + 0.05, z0 + 0.05, Math.max(s * 1.86, s * 1.9), y1 - 0.05, z1 - 0.05, deco(MOVE.shaft, { cell: 1.6 })); };
    f(0, 11.2, -16.4, -14.6); f(2.8, 11.2, -14.6, -12); f(0, 11.2, -12, -10.4);
  }
  const deck = (x0, x1, z0, z1, y, col) => { B(x0, y - 0.25, z0, x1, y, z1, con); B(x0 + 0.12, y, z0 + 0.12, x1 - 0.12, y + 0.015, z1 - 0.12, { decor: true, thin: true, mat: 'paint', col, cell: 2.5 }); B(x0 - 0.02, y - 0.3, z1, x1 + 0.02, y + 0.05, z1 + 0.05, deco(col)); };
  deck(-6.8, -2.4, -19.6, -5.6, 3, P.yellow); deck(2.4, 6.8, -19.6, -5.6, 5, P.blue); deck(-6.8, -2.4, -19.6, -5.6, 7.5, P.coral);
  deck(-2.4, 2.4, -10.4, -4.6, 10, P.red); B(2.4, 9.75, -19.6, 4.6, 10, -8.4, con); B(2.52, 10, -19.5, 4.48, 10.015, -8.5, { decor: true, thin: true, mat: 'paint', col: P.red, cell: 2.5 });
  for (const [t, x, y, z] of [['3', -4.6, 2.88, -5.55], ['5', 4.6, 4.88, -5.55], ['7,5', -4.6, 7.38, -5.55]]) { B(x - 0.6, y - 1.02, z - 0.05, x + 0.6, y - 0.2, z - 0.01, paint(P.white, { cell: 3 })); text(t, x, y - 0.6, z - 0.01, 0, 1, 0.75, '#1d4f86'); }
  B(-1.3, 8.6, -4.62, 1.3, 9.68, -4.56, deco(P.white)); text('10 m', 0, 9.14, -4.56, 0, 2.3, 0.95, '#d8402f');
  flight(-2.4, -18, 2.9, -16.4, 0, 3, 'w'); flight(-2.4, -19.6, 2.4, -18, 3, 5, 'e'); flight(-2.4, -18, 2.4, -16.4, 5, 7.5, 'w'); flight(-2.4, -19.6, 2.4, -18, 7.5, 10, 'e');
  for (const [x, h] of [[-6.6, 7.25], [6.6, 4.75]]) for (const z of [-19.2, -9.6]) B(x - 0.18, 0, z - 0.18, x + 0.18, h, z + 0.18, con);
  rail([-6.75, 3, -19.5], [-6.75, 3, -8]); rail([6.75, 5, -19.5], [6.75, 5, -8]); rail([-6.75, 7.5, -19.5], [-6.75, 7.5, -8]); rail([2.45, 5, -19.55], [6.75, 5, -19.55]); rail([-6.75, 3, -19.55], [-2.45, 3, -19.55]); rail([-6.75, 7.5, -19.55], [-2.45, 7.5, -19.55]); rail([4.55, 10, -19.5], [4.55, 10, -8.5]);
  hookMark(0, 9.45, -5.4, 0.6);
  // Kletterwand unter der Fünfmeterplattform
  for (const [a, b] of [[-19.02, -15], [-12.4, -9.78]]) { B(6.55, 0, a, 6.8, 4.75, b, paint(P.cream, { cell: 1.8 })); for (let i = 0; i < 11; i++) { const z = a + 0.4 + rnd(b - a - 0.8), y = 0.4 + i * 0.39; for (const x of [6.44, 6.8]) hull([[0, -0.2, -0.17], [0, -0.15, 0.2], [0, 0.18, 0.02], [0.11, -0.08, -0.07], [0.11, -0.06, 0.1], [0.11, 0.07, 0]].map(([u, h, v]) => [x < 6.5 ? x + 0.11 - u : x + u, y + h, z + v]), deco([P.red, P.yellow, P.blue, P.pink, P.green][i % 5], { cell: 9 })); } }
  // Sprungbretter
  for (const [x, h, to] of [[-8.8, 9, [0, 3.6, 29]], [8.8, 11, [39.2, 9, -15]]]) { B(x - 1.1, 0, -13.4, x + 1.1, 0.78, -10.6, con); B(x - 1.2, 0.8, -13.5, x + 1.2, 1, -6.8, paint(P.blue)); B(x - 1.2, 0.79, -6.8, x + 1.2, 1.02, -6.7, deco(P.white)); k.pad(x, 1, -8.05, h, to); }

  /* =============================================== Norden: Gebäude */
  const wallA = paint(P.white), slab = { mat: 'concrete', col: P.roof, cell: 1.8 };
  const DOOR = 2.7, slot = (a, b) => [a, b, 1.95, 2.85];
  // A: Duschen, Umkleiden, Spinde
  wall('x', -37.3, 0.3, -49.3, -18, 0, 3.2, [], wallA); wall('z', -49.3, 0.3, -37, -26.5, 0, 3.2, [], wallA);
  wall('x', -26.8, 0.3, -49, -18, 0, 3.2, [[-46.6, -43.4, 0, DOOR], slot(-42.6, -39.6), [-34.5, -31, 0, DOOR], slot(-38.2, -35.6), [-27.4, -24.2, 0, DOOR], slot(-30, -28.4)], wallA);
  wall('z', -18.3, 0.3, -37, -26.8, 0, 3.2, [[-34, -30.6, 0, DOOR]], wallA);
  wall('z', -39.2, 0.2, -37, -26.8, 0, 3.2, [[-36.2, -33, 0, DOOR]], wallA); wall('z', -28.2, 0.2, -37, -26.8, 0, 3.2, [[-31.2, -28, 0, DOOR]], wallA);
  holed(-49.3, -37.3, -18, -26.5, 3.2, 3.5, [-21.8, -30.6, -19.4, -28.2], slab);
  // B: Eingangshalle
  wall('x', -37.3, 0.3, -5, 17, 0, 3.2, [], wallA); wall('x', -26.8, 0.3, -5, 17, 0, 3.2, [[-0.5, 3.5, 0, DOOR], slot(-4, -1.5), slot(4.5, 7), [10.5, 14, 0, DOOR]], wallA);
  wall('z', -5, 0.3, -37, -26.8, 0, 3.2, [[-34, -30.6, 0, DOOR]], wallA); wall('z', 16.7, 0.3, -37, -26.8, 0, 3.2, [[-32.5, -29.3, 0, DOOR]], wallA);
  holed(-5, -37.3, 17, -26.5, 3.2, 3.5, [6.8, -30.6, 9.2, -28.2], slab);
  // C: Technik
  wall('x', -37.3, 0.3, 23.5, 49.3, 0, 4.3, [], wallA); wall('z', 49, 0.3, -37, -26.5, 0, 4.3, [], wallA);
  wall('x', -26.8, 0.3, 23.5, 49, 0, 4.3, [[26.5, 30, 0, DOOR], [32, 37, 2.6, 3.7], [44, 47.4, 0, DOOR]], wallA); wall('z', 23.5, 0.3, -37, -26.8, 0, 4.3, [[-34.4, -31, 0, DOOR]], wallA);
  holed(23.5, -37.3, 49.3, -26.5, 4.3, 4.6, [45.6, -35.6, 48, -33.2], slab);
  // Vorplatz: Kassenhäuschen, Tor, Schild
  B(-13.2, 0, -34.8, -9.8, 2.65, -31.6, paint(P.red)); B(-13.45, 2.65, -35.05, -9.55, 2.8, -31.35, paint(P.orange));
  B(-18, 0, -37.3, -5, 3, -37, { mat: 'ribs', col: P.blue, foot: 'metal', cell: 1.6 });
  runWall(-18, 3, -37.3, -5, 5, -36.9, 'e'); B(-18, 5, -37.3, -5, 9, -36.9, paint(MOVE.wallrun, { foot: 'metal' }));
  letters('FREIBAD', 's', -36.9, -11.5, 5.75, 11.8, 0xf4f1e6, 0.3);
  // Hof: Treppe aufs Dach C, Container
  flight(18.1, -37, 23.5, -35, 0, 4.6, 'e', { full: true });
  // Dächer: Hop-Reihe (Lichtkuppeln), Steilkurve, Kicker
  const dome = (x, z, y, sx = 2, sz = 2.8) => { B(x - sx / 2, y, z - sz / 2, x + sx / 2, y + 0.75, z + sz / 2, paint(P.orange)); B(x - sx / 2 + 0.2, y + 0.75, z - sz / 2 + 0.2, x + sx / 2 - 0.2, y + 0.8, z + sz / 2 - 0.2, deco(0x9fd4e0, { mat: 'glass' })); };
  for (const x of [-1, 5.5, 12]) dome(x, -33.2, 3.5); dome(29.5, -33.4, 4.6);
  for (let i = 0; i < 4; i++) { const f = (a, r) => [35.5 + Math.sin(a) * r, -28.5 - Math.cos(a) * r], a = i * Math.PI / 8, b = (i + 1) * Math.PI / 8, q = [f(a, 8), f(b, 8), f(b, 8.35), f(a, 8.35)]; pointed(hull([...q.map(([x, z]) => [x, 4.6, z]), ...q.map(([x, z]) => [x, 9, z])], RUN), Math.cos((a + b) / 2), Math.sin((a + b) / 2)); }
  quarter('x', 36, 42.4, -31, 4.6, 6.6, 1, { n: 3, end: 42, thick: 0.25, col: P.yellow });


  // Blaue Blende unter der Dachkante mit den Raumnamen, farbige Türrahmen
  const fascia = (x0, x1, y) => B(x0, y, -26.5, x1, y + 0.44, -26.44, deco(P.blue)), frame = (x0, x1, h, col) => { for (const x of [x0 - 0.16, x1]) B(x, 0, -26.5, x + 0.16, h, -26.42, deco(col)); B(x0 - 0.16, h, -26.5, x1 + 0.16, h + 0.1, -26.42, deco(col)); };
  fascia(-49.3, -18, 2.8); fascia(-5, 17, 2.8); fascia(23.5, 49.3, 3.86);
  for (const [t, x, y, w] of [['DUSCHEN', -45, 3.02, 3], ['UMKLEIDE', -32.75, 3.02, 3.2], ['KIOSK', 1.5, 3.02, 2.4], ['TECHNIK', 28.25, 4.08, 3]]) text(t, x, y, -26.44, 0, w, 0.36, '#f6f4ec');
  for (const [a, b, c] of [[-46.6, -43.4, P.coral], [-34.5, -31, P.yellow], [-27.4, -24.2, P.coral], [-0.5, 3.5, P.yellow], [10.5, 14, P.coral], [26.5, 30, P.yellow], [44, 47.4, P.coral]]) frame(a, b, DOOR, c);

  // Helle Decken, dazu dunkle Leisten oben an den Wänden, die Sonne abbekämen: dort lässt die Schattenkarte sonst einen hellen Strich durch
  const plaster = deco(0xeae8df, { thin: true, cell: 2.4 }), edge = (x0, x1, y) => { B(x0, y - 0.16, -37, x1, y, -36.93, deco(P.blue)); B(x0, y - 0.16, -36.93, x0 + 0.07, y, -26.8, deco(P.blue)); B(x1 - 0.06, 0, -37, x1, y, -36.94, deco(P.blue)); };
  holed(-49, -37, -18.3, -26.8, 3.14, 3.2, [-21.8, -30.6, -19.4, -28.2], plaster); holed(-4.7, -37, 16.7, -26.8, 3.14, 3.2, [6.8, -30.6, 9.2, -28.2], plaster); holed(23.8, -37, 49, -26.8, 4.24, 4.3, [45.6, -35.6, 48, -33.2], plaster);
  edge(-49, -39.2, 3.14); edge(-39, -28.2, 3.14); edge(-28, -18.3, 3.14); edge(-4.7, 16.7, 3.14); edge(23.8, 49, 4.24);

  // Farbstreifen wie in den Siebzigern, je Raum eine Mischung. side zeigt ins Zimmer, doors bleiben frei
  const bands = (axis, at, side, a, b, doors, cols) => { const cuts = [a, ...doors.flatMap(([u, v]) => [u - 0.06, v + 0.06]), b], p = Math.min(at, at + side * 0.03), q = Math.max(at, at + side * 0.03);
    for (let i = 0; i < cuts.length; i += 2) if (cuts[i + 1] - cuts[i] > 0.2) cols.forEach((c, j) => { const [y0, y1] = [[0.92, 1.32], [1.39, 1.62], [1.69, 1.8]][j]; axis === 'x' ? B(cuts[i], y0, p, cuts[i + 1], y1, q, deco(c)) : B(p, y0, cuts[i], q, y1, cuts[i + 1], deco(c)); }); };
  const room = (x0, x1, west, south, east, cols) => { bands('x', -37, 1, x0, x1, [], cols); bands('z', x0, 1, -37, -26.8, west, cols); bands('x', -26.8, -1, x0, x1, south, cols); bands('z', x1, -1, -37, -26.8, east, cols); };
  room(-39, -28.2, [[-36.2, -33]], [[-34.5, -31]], [[-31.2, -28]], [P.coral, P.orange, P.yellow]); room(-28, -18.3, [[-31.2, -28]], [[-27.4, -24.2]], [[-34, -30.6]], [P.navy, P.blue, 0x7cc4e8]);
  room(-4.7, 16.7, [[-34, -30.6]], [[-0.5, 3.5], [10.5, 14]], [[-32.5, -29.3]], [P.pink, P.coral, P.orange]); room(23.8, 49, [[-34.4, -31]], [[26.5, 30], [44, 47.4]], [], [P.blue, P.yellow]);

  const OUT = [P.coral, P.yellow];
  bands('x', -26.5, 1, -49.3, -18, [[-46.6, -43.4], [-34.5, -31], [-27.4, -24.2]], OUT); bands('x', -26.5, 1, -5, 17, [[-0.5, 3.5], [10.5, 14]], OUT); bands('x', -26.5, 1, 23.5, 49.3, [[26.5, 30], [44, 47.4]], OUT);
  bands('z', -18, 1, -37, -26.5, [[-34, -30.6]], OUT); bands('z', -5, -1, -37, -26.5, [[-34, -30.6]], OUT); bands('z', 17, 1, -34.9, -26.5, [[-32.5, -29.3]], OUT); bands('z', 23.5, -1, -34.9, -26.5, [[-34.4, -31]], OUT);

  /* --- A: Duschen */
  const wet = { decor: true, mat: 'tiles', col: P.tileLight, cell: 1.6 };
  B(-49, 0, -37, -39.2, 1.9, -36.96, wet); B(-49, 0, -36.96, -48.96, 1.9, -26.8, wet);
  B(-48.96, 0, -26.84, -46.66, 1.9, -26.8, wet); B(-43.34, 0, -26.84, -39.2, 1.9, -26.8, wet); B(-39.24, 0, -32.94, -39.2, 1.9, -26.84, wet);
  for (const x of [-46.4, -43.2]) B(x - 0.08, 0, -36.96, x + 0.08, 2.1, -34.9, { mat: 'tiles', col: P.tile, cell: 1.4 });
  for (const x of [-47.7, -44.8, -41.4]) { beam([x, 2.55, -37], [x, 2.55, -36.4], 0.06, 0.06, deco(P.steel, { mat: 'steel' })); O(x, 2.38, -36.35, 0.2, 0.07, 0.16, 8, deco(P.steel, { mat: 'steel' })); B(x - 0.1, 1.1, -36.96, x + 0.1, 1.3, -36.88, deco(P.red)); }
  { const p = thing(-44.2, 0, -30.9, 24); hull([[-0.95, 0, -0.55], [0.95, 0, -0.55], [-0.95, 0, 0.55], [0.95, 0, 0.55], [-1.05, 0.5, -0.65], [1.05, 0.5, -0.65], [-1.05, 0.5, 0.65], [1.05, 0.5, 0.65], [-0.85, 1.12, -0.45], [0.85, 1.12, -0.45], [-0.85, 1.12, 0.45], [0.85, 1.12, 0.45]].map((q) => p.pt(...q)), paint(P.pink)); const c = p.pt(0, 0.62, 0.66); text('SEIFE', c[0], c[1] + 0.12, c[2] - 0.02, 24, 1.3, 0.42, '#f6f4ec'); }
  sign(-48.9, -31.6, 90, 3, 0.62, ['WARM: 1 €', 'KALT: GRATIS'], { y: 2.2, col: P.navy, post: false });
  tube(-44.4, 3.05, -32.6, 3.4); tube(-41, 3.05, -29.2, 2.4, 'z');
  /* --- A: Umkleide mit Kabinenblock */
  cabins(-33.7, -33.2, 0, [P.coral, P.yellow, P.blue, P.yellow, P.coral], 1.4);
  for (const [i, c] of [P.green, P.red, P.red, P.green, P.red].entries()) B(-36.72 + i * 1.4, 1.05, -32.23, -36.36 + i * 1.4, 1.2, -32.17, deco(c));
  B(-38.9, 0, -28.6, -35.4, 0.46, -27.8, { mat: 'wood', col: P.wood, foot: 'wood', cell: 2 }); R(-36.1, 0.46, -28.2, 0.7, 0.22, 0.5, 10, deco(P.red)); R(-37.6, 0.46, -28.2, 0.4, 0.05, 0.6, 30, deco(P.blue, { mat: 'stripes' }));
  tube(-36, 3.05, -30.4, 3); tube(-31.4, 3.05, -30.4, 3); tube(-33.7, 3.05, -36, 3);
  /* --- A: Spinde. Der Schrank unter der Dachluke ist die Leiter nach oben */
  const lockers = (x0, z0, x1, z1, h = 1.95) => {
    B(x0, 0, z0, x1, h, z1, paint(P.steel, { foot: 'metal', cell: 1.8 })); const n = Math.round((z1 - z0) / 0.66), w = (z1 - z0) / n;
    for (let i = 0; i < n; i++) for (const s of [-1, 1]) { const z = z0 + (i + 0.5) * w, x = s < 0 ? x0 : x1; B(Math.min(x, x + s * 0.03), 0.12, z - w / 2 + 0.03, Math.max(x, x + s * 0.03), h - 0.06, z + w / 2 - 0.03, deco([P.blue, P.yellow, P.white][(i + (s > 0 ? 1 : 0)) % 3])); B(Math.min(x + s * 0.03, x + s * 0.06), 0.95, z + w * 0.22, Math.max(x + s * 0.03, x + s * 0.06), 1.08, z + w * 0.3, deco(P.dark)); }
  };
  lockers(-21.2, -31.4, -20.1, -27.5); lockers(-25.4, -36.6, -24.3, -32.4); duck(-24.85, 1.95, -34.3, 0.3, 40);
  B(-23.2, 0, -34.6, -22.4, 0.46, -31.8, { mat: 'wood', col: P.wood, foot: 'wood', cell: 2 }); tube(-23, 3.05, -30, 3, 'z'); tube(-22, 3.05, -35, 2.4);
  /* --- B: Kiosk, Hausordnung, Automaten, Eistruhe unter der Luke */
  B(4.7, 0, -34, 5, 2.7, -29.6, paint(P.blue)); B(4.66, 0.75, -33.7, 4.7, 2.5, -29.9, deco(P.white)); B(4.62, 0.83, -33.62, 4.66, 2.42, -29.98, deco(P.navy)); text('RENNEN ERLAUBT', 4.62, 2, -31.8, -90, 3.4, 0.5, '#f6f4ec'); text('BREMSEN VERBOTEN', 4.62, 1.28, -31.8, -90, 3.4, 0.5, '#ffc52e');
  B(5, 0.55, -33.7, 5.04, 2.5, -29.9, deco(P.white)); B(5.04, 2.18, -33.7, 5.07, 2.5, -29.9, deco(P.pink));
  for (let i = 0; i < 8; i++) { const z = -33.15 + (i % 4) * 0.9, y = i < 4 ? 1.42 : 0.68; B(5.04, y, z - 0.035, 5.06, y + 0.2, z + 0.035, deco(P.wood)); X('x', 5.04, 5.09, [[-0.16, 0.18], [0.16, 0.18], [0.16, 0.48], [0.07, 0.6], [-0.07, 0.6], [-0.16, 0.48]].map(([a, h]) => [z + a, y + h]), deco([P.coral, P.yellow, 0x8a5a3a, P.green, P.pink, P.blue, P.orange, P.cream][i])); beam([5.11, y + 0.06, z - 0.3], [5.11, y + 0.62, z + 0.3], 0.03, 0.08, deco(P.red)); }
  B(6.9, 0, -30, 9.1, 1.1, -28.8, paint(P.white)); B(6.86, 0.55, -30.04, 9.14, 0.8, -28.76, deco(P.blue)); B(7, 1.1, -29.9, 9, 1.16, -28.9, deco(0x9fd4e0, { mat: 'glass' }));
  B(-1.2, 0, -36.9, 1.8, 2, -36, paint(P.dark, { foot: 'metal' })); [[-0.7, 0x3fa7ff], [0.3, 0xff5fa2], [1.3, 0x59d66b]].forEach(([x, c]) => { B(x - 0.42, 0.75, -36, x + 0.42, 1.85, -35.96, deco(c, { mat: 'neon' })); B(x - 0.42, 0.2, -36, x + 0.42, 0.6, -35.96, deco(P.steel)); });
  B(-1.95, 0.78, -32.6, -0.65, 1, -30.4, { mat: 'wood', col: P.wood, foot: 'wood', cell: 2 }); B(-1.85, 0.95, -32.5, -0.75, 1.012, -30.5, deco(P.green)); for (const [x, z] of [[-1.85, -32.5], [-0.75, -32.5], [-1.85, -30.5], [-0.75, -30.5]]) B(x - 0.06, 0, z - 0.06, x + 0.06, 0.78, z + 0.06, deco(P.dark)); for (let i = 0; i < 6; i++) beam([-2.3 + (i % 2) * 0.35, 1.08, -32.25 + i * 0.3], [-0.65 + (i % 2) * 0.35, 1.08, -32.25 + i * 0.3], 0.04, 0.04, deco(i % 2 ? P.red : P.blue));
  B(11, 0, -35, 16.1, 1.1, -34.2, { mat: 'wood', col: P.wood, foot: 'wood', cell: 1.8 }); B(10.9, 1.1, -35.1, 16.2, 1.18, -34.1, deco(P.white)); R(12.4, 1.18, -34.6, 0.55, 0.36, 0.45, 12, deco(P.dark)); B(14, 1.18, -34.8, 15.4, 1.6, -34.4, deco(P.cream));
  tube(1.4, 3.05, -32, 3.4, 'z'); tube(8, 3.05, -34.4, 3); tube(13.4, 3.05, -31, 3.4, 'z');
  /* --- C: Technik */
  for (const [x, c] of [[33.4, P.blue], [37, P.coral], [40.6, P.blue]]) { O(x, 0, -35.3, 1.3, 1.3, 2.6, 12, paint(c, { foot: 'metal' })); O(x, 2.6, -35.3, 1.3, 0.5, 0.55, 12, deco(c)); O(x, 3.1, -35.3, 0.16, 0.16, 1.2, 6, deco(P.steel)); O(x, 0.5, -35.3, 1.34, 1.34, 0.16, 12, deco(P.dark)); }
  for (const x of [35.2, 38.8]) { B(x - 0.7, 0, -37, x + 0.7, 2.75, -35.6, paint(P.steel, { foot: 'metal' })); B(x - 0.44, 0.3, -35.6, x + 0.44, 2.45, -35.57, deco(P.dark)); [0x59d66b, P.yellow, P.red].forEach((c, i) => B(x - 0.3 + i * 0.22, 2.05, -35.57, x - 0.14 + i * 0.22, 2.21, -35.55, deco(c, { mat: 'neon', thin: true }))); } // sonst fällt man hinter die Kessel und kommt kaum heraus
  for (const [y, c] of [[3.72, P.red], [3.35, P.steel]]) beam([24, y, -36.7], [45, y, -36.7], 0.26, 0.26, deco(c)); beam([48.7, 3.72, -37], [48.7, 3.72, -27.2], 0.26, 0.26, deco(P.red));
  B(38.6, 0, -31.1, 42, 2.15, -29.3, paint(P.green, { foot: 'metal' })); B(38.5, 0.4, -31.2, 42.1, 0.62, -29.2, deco(P.dark)); for (let i = 0; i < 5; i++) B(39 + i * 0.56, 1, -29.3, 39.36 + i * 0.56, 1.75, -29.26, deco([P.yellow, P.black][i % 2]));
  B(45.7, 0, -35.5, 47.9, 2.1, -33.3, { mat: 'wood', col: P.wood, foot: 'wood', cell: 1.8 }); B(44.4, 0, -35.2, 45.7, 1.05, -33.6, { mat: 'wood', col: P.wood, foot: 'wood', cell: 1.8 });
  for (const [x, z, c] of [[24.4, -35.4, P.yellow], [25.3, -36.1, P.blue], [24.4, -36.4, P.yellow]]) { O(x, 0, z, 0.4, 0.4, 1.05, 9, paint(c, { foot: 'metal', cell: 2 })); O(x, 1.05, z, 0.33, 0.33, 0.05, 9, deco(P.dark)); }
  B(29.2, 0, -35.8, 31, 0.9, -34.8, paint(P.dark, { foot: 'metal' })); wheel('x', 30.1, 1.1, -35.3, 1.15, 0.42, { col: P.red }); B(48.8, 0.9, -32.6, 49, 2.6, -30.2, deco(P.dark)); for (let i = 0; i < 6; i++) B(48.76, 1.2 + (i % 2) * 0.6, -32.3 + Math.floor(i / 2) * 0.75, 48.8, 1.45 + (i % 2) * 0.6, -31.95 + Math.floor(i / 2) * 0.75, deco([P.yellow, P.red, 0x59d66b][i % 3], { mat: 'neon', thin: true }));
  for (const [a, b, c, d] of [[24.2, -33.1, 43.4, -32.95], [37.6, -32.1, 43, -31.95], [37.6, -28.45, 43, -28.3], [37.6, -31.95, 37.75, -28.45], [42.85, -31.95, 43, -28.45]]) line(a, b, c, d, P.yellow);
  tube(28, 4.15, -32, 3.4, 'z'); tube(35.4, 4.15, -31.6, 3.4); tube(43.6, 4.15, -31.6, 3.4);

  /* --- Vorplatz: Kasse, Drehkreuze, Aufsteller */
  B(-12.7, 1.05, -31.6, -10.3, 2.05, -31.54, deco(P.navy)); B(-13, 0.92, -31.6, -10, 1.04, -31.2, deco(P.white)); B(-13.45, 2.2, -31.35, -9.55, 2.62, -31.3, deco(P.white)); text('KASSE ZU. SPRING HALT.', -11.5, 2.41, -31.3, 0, 3.7, 0.3, '#d8402f');
  for (const [a, b] of [[-17.4, -14.2], [-8.8, -5.6]]) { B(a, 0, -28.2, b, 1.08, -27.8, paint(P.white, { foot: 'metal' })); B(a - 0.04, 1.08, -28.24, b + 0.04, 1.16, -27.76, deco(P.blue)); }
  for (const x of [-13.4, -9.6]) { O(x, 0, -28, 0.12, 0.12, 1.05, 8, deco(P.steel)); for (let i = 0; i < 3; i++) { const a = i * 2.094 + 0.4; beam([x, 0.95, -28], [x + Math.cos(a) * 0.62, 0.8, -28 + Math.sin(a) * 0.62], 0.05, 0.05, deco(P.steel)); } }
  for (const x of [-16.6, -6.2]) planter(x - 0.75, -36.5, x + 0.75, -35, 0.6, 1.1, { decor: true });
  /* --- Hof: Container, Fahrräder */
  B(21.4, 0, -31.4, 23.3, 1.3, -28.2, paint(P.green, { foot: 'metal', mat: 'ribs' })); B(21.35, 1.3, -31.45, 23.35, 1.4, -28.15, deco(P.dark));
  for (const [z, c] of [[-33.4, P.red], [-32.3, P.blue], [-28.4, P.yellow]]) { const x = 18.3; wheel('z', z, 0.07, x - 0.52, 0.34, 0.34); wheel('z', z, 0.07, x + 0.52, 0.34, 0.34); for (const [a, b] of [[[-0.52, 0.34], [-0.1, 0.36]], [[-0.1, 0.36], [0.36, 0.86]], [[-0.24, 0.9], [0.36, 0.86]], [[-0.1, 0.36], [-0.26, 0.98]], [[0.52, 0.34], [0.34, 1.02]]]) beam([x + a[0], a[1], z], [x + b[0], b[1], z], 0.06, 0.06, deco(c)); B(x - 0.4, 0.98, z - 0.08, x - 0.14, 1.04, z + 0.08, deco(P.black)); beam([x + 0.34, 1.02, z - 0.26], [x + 0.34, 1.02, z + 0.26], 0.05, 0.05, deco(P.black)); }
  /* --- Dächer: Solarfelder als Kicker, Lüftung, Schornstein */
  for (const z of [-28.2, -31.5, -34.8]) { X('x', -45.4, -38.8, [[z, 3.5], [z - 1.9, 3.5], [z - 1.9, 4.45], [z, 3.62]], paint(P.navy, { cell: 1.7 })); for (let i = 0; i < 4; i++) X('x', -45.2 + i * 1.6, -43.8 + i * 1.6, [[z - 0.12, 3.6924], [z - 1.78, 4.4176], [z - 1.78, 4.35], [z - 0.12, 3.6]], deco(0x2f6fb5, { thin: true, mat: 'glass' })); }
  const vent = (x0, z0, x1, z1, y, h) => { B(x0, y, z0, x1, y + h, z1, paint(P.steel, { foot: 'metal' })); B(x0 - 0.1, y + h, z0 - 0.1, x1 + 0.1, y + h + 0.1, z1 + 0.1, deco(P.dark)); B(x0 + 0.2, y + 0.3, z1, x1 - 0.2, y + h - 0.25, z1 + 0.03, deco(P.dark, { mat: 'grate' })); };
  vent(-26.6, -30.2, -24.4, -28.4, 3.5, 1.5); vent(1.4, -29.4, 3.8, -27.8, 3.5, 1.5);
  // Tafeln an der Dachkante: Durchsage, Regeln, Wasserstand
  const board = (x0, x1, y, h, col) => { B(x0, y + 0.25, -26.95, x1, y + h, -26.75, paint(col, { cell: 2 })); B(x0 - 0.08, y + h - 0.06, -27, x1 + 0.08, y + h + 0.08, -26.7, deco(P.white)); for (const t of [0.12, 0.5, 0.88]) { const x = x0 + (x1 - x0) * t; beam([x, y, -28.1], [x, y + h * 0.75, -26.95], 0.1, 0.1, deco(P.steel, { mat: 'steel' })); B(x - 0.07, y, -26.92, x + 0.07, y + 0.3, -26.78, deco(P.steel)); } };
  board(-46.3, -40.2, 3.5, 2.7, P.coral); text('DURCHSAGE:', -43.25, 5.45, -26.75, 0, 5.4, 0.95, '#ffc52e'); text('WER HAT DEN STÖPSEL?', -43.25, 4.45, -26.75, 0, 5.7, 1.05, '#f6f4ec');
  board(-27.4, -18.8, 3.5, 2.6, P.navy); for (const [i, c] of [P.coral, P.orange, P.yellow, P.cream].entries()) { const r = 1.9 - i * 0.45; X('z', -26.75, -26.72 + i * 0.012, Array.from({ length: 11 }, (_, q) => [-23.1 + Math.cos(q * 0.31416) * r, 4 + Math.sin(q * 0.31416) * r]), deco(c)); }
  for (let i = 0; i < 9; i++) for (const [h, c, d] of [[0.42, P.tileLight, 0.09], [0.24, P.blue, 0.105]]) { const x = -27.3 + i * 0.94 - (h < 0.3 ? 0.2 : 0), y = 3.86 - d; X('z', -26.75, -26.75 + d, [[Math.max(-27.35, x), y], [Math.min(-18.85, x + 1.1), y], [x + 0.62, 3.8 + h]], deco(c)); }
  board(5.6, 15.4, 3.5, 2.6, P.navy); text('RENNEN ERLAUBT', 10.5, 5.4, -26.75, 0, 9, 1, '#f6f4ec'); text('BREMSEN VERBOTEN', 10.5, 4.4, -26.75, 0, 9, 1, '#ffc52e');
  board(28.2, 34.8, 4.6, 2.5, P.blue); text('WASSERSTAND:', 31.5, 6.42, -26.75, 0, 6, 0.85, '#f6f4ec'); text('0 %', 31.5, 5.45, -26.75, 0, 3, 1.05, '#ffc52e');
  O(26, 4.6, -29.2, 0.85, 0.62, 5.6, 10, { mat: 'brick', col: 0xa86a4c, cell: 1.6 }); O(26, 10.2, -29.2, 0.78, 0.78, 0.35, 10, paint(MOVE.hook)); O(26, 10.5, -29.2, 0.5, 0.5, 0.08, 10, deco(P.black));

  /* =============================================== Osten: Rutschenturm */
  const T = paint(P.coral);
  B(35, 8.7, -16, 43, 9, -12.6, con); B(40.2, 8.7, -12.6, 43, 9, -8, con); B(35, 8.7, -12.6, 35.9, 9, -8, con); B(35.9, 8.7, -8.4, 40.2, 9, -8, con);
  for (const [a, b, c] of [[35.4, 35.9, 35.92], [39.7, 40.2, 39.68]]) { B(a, 0, -12.6, b, 8.7, -8.2, T); B(Math.min(c, c > 37 ? 39.7 : 35.9), 0.05, -12.55, Math.max(c, c > 37 ? 39.7 : 35.9), 8.65, -8.25, deco(MOVE.shaft, { cell: 1.6 })); }
  for (const [x, z] of [[35.3, -15.7], [42.7, -15.7], [42.7, -8.3]]) B(x - 0.2, 0, z - 0.2, x + 0.2, 8.7, z + 0.2, T);
  flight(45.3, -14.5, 47.1, -5.5, 0, 4.5, 'n'); B(43.2, 4.25, -16.3, 47.1, 4.5, -14.5, con); flight(43.2, -14.5, 45, -8, 4.5, 9, 's'); B(43, 8.7, -8, 45.02, 9, -6, con);
  const kami = [[0, 9], [0.9, 8.85], [2.2, 8.1], [3.8, 6.7], [6, 4.7], [8, 2.95], [9.8, 1.75], [11.6, 1.05], [14, 0.75], [18.5, 0.45], [20.8, 0.5], [22.2, 0.85], [23.2, 1.3]].map(([s, y]) => [35 - 0.916 * s, y, -14.3 + 0.402 * s]);
  chute(kami, 2.4, { n: 3, arc: 60, cell: 99 });
  const curve = spline([[41.7, 9, -8], [41.9, 8, -3], [44.6, 6.8, 2.5], [46, 5.6, 8], [44.6, 4.4, 13.5], [41.5, 3.2, 18.5], [38, 1.9, 22.8], [33.8, 0.9, 25.2]], 12);
  chute(curve, 2.4, { n: 3, arc: 60, cell: 99 });

  for (const i of [2, 4, 5]) strut(kami[i + 1], [-0.916, 0.402]);
  for (const i of [2, 5, 7, 10]) strut(curve[i], [curve[i + 1][0] - curve[i - 1][0], curve[i + 1][2] - curve[i - 1][2]]);
  // Dach überm Schacht mit der Ente, Schilder, Geländer
  for (const [x, z] of [[35.3, -12.74], [40, -12.74], [35.3, -8.2], [39.4, -8.2]]) B(x - 0.11, 9, z - 0.11, x + 0.11, 12.5, z + 0.11, deco(P.coral)); // im Laufweg, darum ohne Kollision
  B(34.6, 12.5, -13, 40.7, 12.75, -7.6, paint(P.white)); B(34.5, 12.42, -13.1, 40.8, 12.6, -7.5, deco(P.coral)); duck(37.5, 12.7, -10.3, 1.5, -62, true);
  rail([35.2, 9, -15.85], [38, 9, -15.85]); rail([42.85, 9, -15.8], [42.85, 9, -8.6]); rail([45.02, 9, -7.9], [45.02, 9, -6.1]); rail([43.1, 9, -6.05], [45, 9, -6.05]);
  { const s = 0.1; B(33.6 - s, 10.6, -16.1, 33.6 + s, 11.5, -12.6, deco(P.red)); B(33.58, 9, -16.05, 33.62, 11, -15.9, deco(P.steel)); text('KAMIKAZE', 33.7, 11.05, -14.35, 90, 3.3, 0.72, '#f6f4ec'); }
  { const p = thing(41.7, 9, -7.2, 0); p(0, 2.1, 0, 3.6, 0.85, 0.12, deco(P.blue)); for (const u of [-1.9, 1.9]) p(u, -0.2, 0, 0.12, 3.15, 0.12, deco(P.steel)); text('KURVE', 41.7, 11.52, -7.27, 180, 3.3, 0.66, '#f6f4ec'); }
  sign(37.8, -5.9, 0, 3, 1.15, ['AB HIER', '45 MIN.'], { y: 2.3, col: P.coral, solid: false }); // hängt im Eingang zum Schacht

  // Eiswagen
  { const p = thing(38.6, 0, 3.2, 14), M = 0xe9dcc6, pk = P.pink; p(0, 0.42, -0.5, 2.3, 2.15, 4.4, paint(M)); p(0, 0.38, -0.5, 2.34, 0.54, 4.44, deco(pk));
    hull([[-1.12, 0.42, 1.7], [1.12, 0.42, 1.7], [-1.12, 0.42, 3.05], [1.12, 0.42, 3.05], [-1.12, 1.35, 3], [1.12, 1.35, 3], [-1.05, 2.35, 2.3], [1.05, 2.35, 2.3], [-1.05, 2.45, 1.7], [1.05, 2.45, 1.7]].map((c) => p.pt(...c)), paint(pk)); hull([[-0.95, 1.42, 3], [0.95, 1.42, 3], [-0.9, 2.2, 2.45], [0.9, 2.2, 2.45], [-0.95, 1.36, 2.9], [0.95, 1.36, 2.9], [-0.9, 2.14, 2.35], [0.9, 2.14, 2.35]].map((c) => p.pt(...c)), deco(P.navy));
    for (const s of [-1, 1]) for (const v of [-1.9, 2.1]) { const c = Array.from({ length: 10 }, (_, i) => [0.44 + Math.sin(i * 0.62832) * 0.44, v + Math.cos(i * 0.62832) * 0.44]); hull([...c.map(([h, w]) => p.pt(s * 0.95, h, w)), ...c.map(([h, w]) => p.pt(s * 1.21, h, w))], deco(P.black)); }
    p(-1.16, 1.25, -0.5, 0.06, 1, 2.8, deco(P.navy)); p(-1.32, 1.16, -0.5, 0.34, 0.09, 3, deco(P.white)); hull([[-1.15, 2.5, -2], [-1.15, 2.5, 1], [-2.1, 2.2, -2], [-2.1, 2.2, 1], [-1.15, 2.42, -2], [-1.15, 2.42, 1], [-2.1, 2.12, -2], [-2.1, 2.12, 1]].map((c) => p.pt(...c)), deco(pk, { mat: 'stripes' }));
    const q = p.pt(0, 2.57, -0.7); O(q[0], q[1], q[2], 0.18, 0.72, 1.5, 8, paint(0xc98a3e, { mat: 'wood' })); for (const [u, h, v, c] of [[-0.32, 4.3, -0.9, pk], [0.34, 4.3, -0.85, 0xf0e6cc], [0, 4.35, -0.35, 0x8a5a3a], [0, 4.9, -0.7, 0x7ec8a0]]) egg(p, u, h, v, 0.5, 0.46, 0.5, deco(c));
    p(0, 1.68, -2.74, 2.1, 0.74, 0.05, deco(P.navy)); const a = p.pt(0, 2.05, -2.77); text('EIS: ALLE', a[0], a[1], a[2], 194, 1.9, 0.56, '#ffc52e'); }

  // Violettes Sonnensegel zum Surfen, darunter Schatten
  { const a = [32.2, 8.3, -1.2], b = [18.4, 6.5, 7.8], l = Math.hypot(b[0] - a[0], b[2] - a[2]), s = [-(b[2] - a[2]) / l, (b[0] - a[0]) / l], e = (q, m, w = 2.5, h = 3.5) => [q[0] + s[0] * m * w, q[1] - h, q[2] + s[1] * m * w];
    hull([a, b, e(a, 1), e(a, -1), e(b, 1), e(b, -1)], paint(MOVE.surf, { cell: 1.4 })); { const u = [(b[0] - a[0]) / l * 0.08, (b[2] - a[2]) / l * 0.08], f = [[a, 1, 1], [a, -1, 1], [b, 1, -1], [b, -1, -1]].map(([q, m, d]) => { const [x, y, z] = e(q, m, 2.42); return [x + u[0] * d, y, z + u[1] * d]; }); hull([...f.map(([x, y, z]) => [x, y - 0.06, z]), ...f.map(([x, y, z]) => [x, y + 0.02, z])], deco(0xd6c6ff, { cell: 2 })); } for (const [c, d] of [[a, b], [e(a, 1), e(b, 1)], [e(a, -1), e(b, -1)], [a, e(a, 1)], [a, e(a, -1)], [b, e(b, 1)], [b, e(b, -1)]]) beam(c, d, 0.1, 0.1, deco(0xd6c6ff, { cell: 6 })); for (const q of [a, b]) for (const m of [-1, 1]) { const c = e(q, m, 2.3, 3.4), t = q === a ? 0.6 : -0.6, x = c[0] + (b[0] - a[0]) / l * t, z = c[2] + (b[2] - a[2]) / l * t; O(x, 0, z, 0.14, 0.12, c[1] + 0.12, 6, { mat: 'steel', col: 0xe8e8e0, cell: 2 }); } }

  // Riesenschach
  B(20, 0, -23, 28, 0.015, -15, deco(P.cream, { thin: true, cell: 1.6 })); for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) if ((i + j) % 2) B(20 + i, 0.005, -23 + j, 21 + i, 0.03, -22 + j, deco(0x4a3a30, { thin: true }));
  { const W = 0xe9e2d0, D = 0x3a322d, at = (i, j) => [20.5 + i, -22.5 + j], foot = (x, z, r, c) => O(x, 0, z, r, r * 0.94, 0.2, 10, deco(c)), stem = (x, z, r0, r1, h, c) => O(x, 0, z, r0, r1, h + 0.2, 8, paint(c)), cap = (x, y, z, r0, r1, h, c, n = 8) => O(x, y, z, r0, r1, h, n, deco(c));
    const pawn = (i, j, c) => { const [x, z] = at(i, j); foot(x, z, 0.44, c); stem(x, z, 0.36, 0.17, 0.85, c); cap(x, 0.98, z, 0.27, 0.27, 0.08, c); egg(thing(x, 0, z), 0, 1.3, 0, 0.29, 0.29, 0.29, deco(c)); };
    const rook = (i, j, c) => { const [x, z] = at(i, j); foot(x, z, 0.52, c); stem(x, z, 0.44, 0.36, 1.35, c); O(x, 1.55, z, 0.5, 0.5, 0.34, 8, deco(c)); for (let q = 0; q < 4; q++) { const a = q * 1.5708 + 0.785; R(x + Math.cos(a) * 0.36, 1.89, z + Math.sin(a) * 0.36, 0.26, 0.2, 0.2, -a * 57.3, deco(c)); } };
    const royal = (i, j, c, king) => { const [x, z] = at(i, j); foot(x, z, 0.54, c); stem(x, z, 0.45, 0.2, 1.75, c); cap(x, 1.9, z, 0.4, 0.36, 0.1, c); O(x, 1.98, z, 0.24, 0.42, 0.42, 8, deco(c)); if (king) { B(x - 0.06, 2.4, z - 0.06, x + 0.06, 2.95, z + 0.06, deco(c)); B(x - 0.2, 2.62, z - 0.06, x + 0.2, 2.75, z + 0.06, deco(c)); } else egg(thing(x, 0, z), 0, 2.52, 0, 0.16, 0.16, 0.16, deco(c)); };
    const knight = (i, j, c, deg) => { const [x, z] = at(i, j), p = thing(x, 0, z, deg); foot(x, z, 0.5, c); hull([[-0.24, 0.2, -0.36], [0.24, 0.2, -0.36], [-0.24, 0.2, 0.3], [0.24, 0.2, 0.3], [-0.2, 1.7, -0.3], [0.2, 1.7, -0.3], [-0.2, 1.75, 0.16], [0.2, 1.75, 0.16]].map((q) => p.pt(...q)), paint(c)); hull([[-0.19, 1.25, 0.05], [0.19, 1.25, 0.05], [-0.13, 1.15, 0.68], [0.13, 1.15, 0.68], [-0.13, 1.42, 0.72], [0.13, 1.42, 0.72], [-0.18, 1.86, 0.05], [0.18, 1.86, 0.05]].map((q) => p.pt(...q)), deco(c)); for (const u of [-0.12, 0.12]) hull([p.pt(u - 0.06, 1.7, -0.15), p.pt(u + 0.06, 1.7, -0.15), p.pt(u - 0.06, 1.7, 0.05), p.pt(u + 0.06, 1.7, 0.05), p.pt(u, 2.05, -0.05)], deco(c)); };
    rook(0, 7, W); royal(4, 7, W, true); knight(6, 5, W, 200); pawn(2, 5, W); pawn(5, 5, W); rook(7, 0, D); royal(1, 1, D, false); knight(4, 1, D, 20); pawn(6, 2, D); pawn(2, 2, D);
    // der umgekippte König
    const L = (t, r, n = 8) => { const d = [0.9, 0.44], o = [23.2 + d[0] * t, -18.6 + d[1] * t]; return Array.from({ length: n }, (_, q) => { const a = (q + 0.5) / n * 6.2832; return [o[0] - d[1] * Math.cos(a) * r, 0.46 + Math.sin(a) * r, o[1] + d[0] * Math.cos(a) * r]; }); };
    hull([...L(-0.02, 0.46), ...L(0.2, 0.44)], deco(D)); hull([...L(0, 0.4), ...L(1.9, 0.2)], paint(D)); hull([...L(1.9, 0.24), ...L(2.35, 0.42)], paint(D)); }
  sign(21.4, -14.4, 0, 3.4, 1.1, ['MATT IN 1.', 'SEIT 3 TAGEN.'], { y: 1.1, col: P.green });

  // Hecken und Bäume auf der Ostwiese, Kabinen unter der Kurve
  hedge(14.6, 7.2, 16, 12.4); hedge(17.6, -22.8, 19, -16.6); hedge(39.4, 12.4, 40.8, 18.4); hedge(17, 18, 18.4, 22.4);
  hedge(17.2, -1.4, 18.6, 4.8); hedge(22, 14.4, 33.4, 15.8); hedge(25.4, 7.6, 33.6, 9); hedge(32.2, 1.8, 33.6, 7.6); hedge(29.8, -23.4, 31.2, -16.2, 2.2, 0, true);
  cabins(44.2, 6, -90, [P.coral, P.yellow, P.blue, P.pink]);
  for (const [x, z, h, c] of [[21, 12.7, 5.8, 0x4f9a3a], [37.6, 12.6, 7.4, 0x5aa03c], [48, -2.4, 6.4, 0x4a8f38], [47.6, 19.5, 7, 0x62a83f], [33.4, -20.6, 6.8, 0x4f9a3a], [18.4, -13.4, 6, 0x62a83f], [46.6, -20.8, 7.2, 0x5aa03c], [36.1, 16.6, 5.6, 0x62a83f]]) tree(x, 0, z, h, { col: c, solid: true }); // feste Kronen: 1 m Abstand zu Segel, Rutschen und Heckenenden halten
  for (const [x, z, d, c] of [[24, 3.6, 25, P.red], [26, 4.4, 32, P.blue], [28.2, 5.2, 20, P.orange], [20.6, 4, 80, P.pink]]) towel(x, z, d, c);
  lounger(27, 12.2, 160, P.blue); lounger(28.6, 12, 170, P.red); parasol(24.6, 11.8, P.red, 3, 1.8); parasol(40.4, 9.2, P.yellow, 3, 1.8); lounger(39.4, 10.4, 200, P.yellow); sign(26.2, 10.4, 180, 3.4, 0.95, ['LIEGE BESETZT', 'SEIT 1987'], { y: 1, col: P.navy });

  /* =============================================== Süden: Hügel mit Tunnel */
  hull([[-16.4, -0.4, 16.1], [16.2, -0.4, 16.1], [16.2, -0.4, 32.5], [-16.4, -0.4, 32.5], [-6, 3.6, 25], [6, 3.6, 25], [6, 3.6, 32.5], [-6, 3.6, 32.5]], { mat: 'grass', col: P.hill, foot: 'sand', cell: 1.6 });
  B(-6, 3.3, 32.5, 6, 3.6, 37, paint(P.stone));
  X('z', 32.5, 32.72, [[-15.4, 0], [-6, 3.62], [6, 3.62], [15.2, 0]], { mat: 'brick', col: 0xa86a4c, cell: 1.6 }); B(-6, 0, 36.7, 6, 3.3, 37, { mat: 'brick', col: 0xa86a4c, cell: 1.6 });
  for (const x of [-3.6, 3.6]) tube(x, 3.2, 34.8, 2.4);
  for (const x of [-13.5, 13.3]) B(x - 1.1, 0, 32.72, x + 1.1, 0.5, 33.6, { mat: 'wood', col: P.wood, foot: 'wood', cell: 2 }); // Trittstufen: ohne sie ist die Ziegelkante hier zu hoch zum Hinauflaufen
  B(-6, 0, 32.72, 6, 0.015, 36.7, { ...FLOOR.deck, decor: true, thin: true });
  for (const [x, z, n, q] of [[-3.4, 33.5, 5, 0], [2.6, 33.5, 4, 2], [3.7, 33.3, 2, 1]]) { O(x, 0, z, 0.56, 0.56, n * 0.26, 10, { col: 0, foot: 'wood' }).clip = true; for (let i = 0; i < n; i++) { const c = [P.pink, P.yellow, P.blue, P.white, P.coral][(i + q) % 5], u = x + ((i * 7) % 3 - 1) * 0.05; O(u, i * 0.26, z, 0.5, 0.6, 0.13, 10, deco(c)); O(u, i * 0.26 + 0.13, z, 0.6, 0.5, 0.125, 10, deco(c)); } }
  B(-1.6, 0, 32.75, 1, 0.5, 33.4, { mat: 'wood', col: P.wood, foot: 'wood', cell: 2 }); for (const [x, c] of [[-1.2, P.green], [-0.5, P.orange], [0.3, P.blue]]) beam([x, 0.5, 33], [x + 0.1, 2.5, 32.78], 0.6, 0.12, deco(c));
  // Kuppe: Fahnenmast, Strandkorb, Kühlbox, Hecke zur Südterrasse
  hedge(-3.6, 32.1, 3.6, 33.3, 1.9, 3.5);
  O(4.6, 3.6, 35.6, 0.14, 0.09, 8.2, 8, { mat: 'steel', col: 0xe8e8e0, cell: 2 }); hookMark(4.6, 11.9, 35.6, 0.5); X('x', 4.58, 4.62, [[35.4, 11.5], [32.9, 11.2], [32.9, 9.9], [35.4, 10.1]], deco(P.blue, { cell: 1.2 }));
  beachChair(-4, 35, 200, P.blue, 3.6); B(1.2, 3.6, 34.6, 2.2, 4.2, 35.2, paint(P.blue)); B(1.18, 4.2, 34.58, 2.22, 4.32, 35.22, deco(P.white));
  parasol(-0.6, 34.8, P.red, 3, 1.9, 3.6); towel(0.6, 27.2, 12, P.red, 3.6); towel(1.9, 27.4, 8, P.blue, 3.6);
  // Riesiger Rettungsring: das westliche Sprungbrett wirft genau hindurch
  { const c = [-1, 7.05, 24.5], RR = 3.05, t = 0.6, N = 12, turn = 0.236, cs = Math.cos(turn), sn = Math.sin(turn), sec = Array.from({ length: 6 }, (_, i) => [Math.cos(i * 1.0472) * t, Math.sin(i * 1.0472) * t]);
    const at = (a, [q, w]) => { const r = RR + q, u = Math.cos(a) * r; return [c[0] + u * cs + w * sn, c[1] + Math.sin(a) * r, c[2] - u * sn + w * cs]; };
    for (let i = 0; i < N; i++) { const a = i / N * 6.28319 + 0.2618, b = a + 6.28319 / N; hull([...sec.map((q) => at(a, q)), ...sec.map((q) => at(b, q))], paint(i % 3 === 1 ? P.white : P.red, { cell: 2.4 })); }
    for (let i = 0; i < N; i++) { const a = i / N * 6.28319 + 0.2618, m = i % 3 === 1; beam(at(a, [m ? t + 0.04 : t + 0.16, 0]), at(a + 6.28319 / N, [m ? t + 0.04 : t + 0.16, 0]), 0.1, 0.1, deco(P.yellow, { cell: 9 })); } }
  for (const [x, y, z, r, h, c] of [[-7.3, 1.9, 23.2, 1.7, 3.4, 0x3f7f33], [5.4, 2.2, 22.6, 1.8, 3.4, 0x4a8f38], [8.6, 1.5, 22.2, 1.5, 2.8, 0x3f7f33], [-10.4, 0.7, 21.4, 1.5, 2.7, 0x4a8f38]]) bush(x, y, z, r, h, c);
  // Schmierseife: Plane am Westhang, unten Schub
  const slope = (x) => 3.6 - (-6 - x) * 0.3846; X('z', 27, 30, [[-15.2, slope(-15.2) + 0.03], [-6.2, slope(-6.2) + 0.03], [-6.2, slope(-6.2) - 0.05], [-15.2, slope(-15.2) - 0.05]], { decor: true, thin: true, mat: 'stripes', col: P.blue, cell: 2 });
  boost(-19.6, 27, -15.6, 30, 0.02, 'w', 5); sign(-14.6, 25.6, 60, 2.6, 0.8, ['SCHMIERSEIFE'], { y: 1.2, col: P.yellow, ink: '#1b3a6b' });

  /* =============================================== Südosten: Planschbecken */
  B(19.5, -6, 19, 34.5, -0.35, 34, { mat: 'tiles', col: P.tileLight, cell: 1.4 });
  for (const [x, z, a, b] of [[19.5, 19, 1, 1], [34.5, 19, -1, 1], [34.5, 34, -1, -1], [19.5, 34, 1, -1]]) { const c = 4.2, q = [[x, z], [x + a * c, z], [x, z + b * c]]; hull([...q.map(([u, v]) => [u, 0, v]), ...q.map(([u, v]) => [u, -1, v])], FLOOR.deck); const e = [[x + a * c, z], [x, z + b * c]]; beam([e[0][0], 0.01, e[0][1]], [e[1][0], 0.01, e[1][1]], 0.5, 0.04, { decor: true, thin: true, mat: 'tiles', col: P.white, cell: 3 }); }
  for (const [x0, z0, x1, z1] of [[23.7, 18.5, 30.3, 19], [23.7, 34, 30.3, 34.5], [19, 23.2, 19.5, 29.8], [34.5, 23.2, 35, 29.8]]) line(x0, z0, x1, z1, P.white, { mat: 'tiles' });
  // Wasserpilz mit Platte obendrauf, Elefantenrutsche als Stufe davor
  O(24.4, -0.35, 30.6, 0.42, 0.34, 2.75, 8, paint(P.cream)); O(24.4, 2.3, 30.6, 2.3, 1.3, 0.85, 10, paint(P.red)); O(24.4, 2.12, 30.6, 1.5, 2.28, 0.2, 10, deco(P.cream));
  for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283 + 0.3; O(24.4 + Math.cos(a) * 1.72, 2.72, 30.6 + Math.sin(a) * 1.72, 0.26, 0.2, 0.14, 7, deco(0xf4f1e6)); }
  k.pad(24.4, 3.15, 30.6, 11, [41.6, 9, -10.2]);
  { const g = 0x7d93a6, p = thing(29.6, -0.35, 31.2, 90); // Elefant: Treppe hinten, Rüssel als Rutsche
    hull([...[[-0.75, -0.8], [0.75, -0.8], [0.75, 0.8], [-0.75, 0.8]].flatMap(([u, v]) => [p.pt(u, 0, v), p.pt(u * 0.8, 1.55, v * 0.85)])], paint(g)); hull([p.pt(-0.42, 1.5, 0.6), p.pt(0.42, 1.5, 0.6), p.pt(-0.42, 1.2, 0.6), p.pt(0.42, 1.2, 0.6), p.pt(-0.42, 0.16, 3), p.pt(0.42, 0.16, 3), p.pt(-0.42, 0, 3), p.pt(0.42, 0, 3)], paint(P.yellow));
    for (const s of [-1, 1]) { hull([p.pt(s * 0.62, 1.5, 0.55), p.pt(s * 1.35, 1.35, 0.35), p.pt(s * 1.25, 0.55, 0.4), p.pt(s * 0.62, 0.7, 0.6), p.pt(s * 0.62, 1.4, 0.4), p.pt(s * 0.62, 0.7, 0.42)], deco(0x92a6b7)); p(s * 0.34, 1.05, 0.72, 0.13, 0.17, 0.08, deco(P.black)); }
    for (const [h, v] of [[0, -1.7], [0.5, -1.25]]) p(0, 0, v, 1, h + 0.5, 0.5, paint(P.white)); }
  sign(21, 17.6, 0, 1.7, 0.75, ['10 cm'], { y: 1.1 });
  // Strandecke, davor ein Zaun aus Surfbrettern
  B(37.05, 0, 26.2, 37.2, 2.1, 33.2, { col: 0, foot: 'wood' }).clip = true;
  for (let i = 0; i < 10; i++) { const z = 26.55 + i * 0.7, h = 2.25 + ((i * 7) % 5) * 0.09, c = [P.coral, P.cream, P.blue, P.yellow, P.pink, P.white, P.green][(i * 3) % 7], q = [[-0.2, 0], [0.2, 0], [0.33, 0.5], [0.34, 1.3], [0.22, h - 0.25], [0, h], [-0.22, h - 0.25], [-0.34, 1.3], [-0.33, 0.5]]; X('x', 37.03, 37.23, q.map(([a, y]) => [z + a, y]), deco(c)); B(37.0, 0.12, z - 0.035, 37.26, h - 0.3, z + 0.035, deco(c === P.white || c === P.cream ? P.red : P.white)); }
  for (const [x, z, d, c] of [[43.2, 35.3, 170, P.red], [46.6, 34, 215, P.blue], [47.2, 29.6, 265, P.yellow]]) beachChair(x, z, d, c);
  { const n = k.solids.length; palm(47.3, 0, 26.4, 6.5, { lean: 0.1 }); palm(39.6, 0, 35.6, 5.8, { lean: 0.14 }); // nur das untere Stammstück hält auf
    for (const b of k.solids.splice(n)) if (b.min[1] > 1) { b.decor = true; k.decor.push(b); } else k.solids.push(b); }
  O(41.6, 0, 29.4, 1.5, 0.9, 0.55, 8, { mat: 'sand', col: 0xe6c583, foot: 'sand', cell: 2 }); for (const [x, z, h] of [[41.6, 29.4, 1.25], [40.9, 28.9, 0.95], [42.3, 29.9, 0.95]]) { O(x, 0.5, z, 0.3, 0.24, h - 0.5, 7, deco(0xe6c583, { mat: 'sand' })); O(x, h, z, 0.3, 0.01, 0.35, 7, deco(P.red)); }
  O(39.9, 0, 31.2, 0.17, 0.23, 0.36, 7, deco(P.blue)); ball(44.6, 0, 31.6, 0.28, P.yellow); towel(44.8, 27.4, 70, P.pink); sign(40, 25.4, 0, 3.1, 0.75, ['SÜDSEE (MODELL)'], { y: 1.1, col: P.orange });

  /* =============================================== Südwesten: Pommesbude, Biergarten */
  const bude = paint(P.red); wall('x', 28, 0.25, -46.5, -39, 0, 3.2, [[-45.4, -43, 0, 2.5]], bude); wall('x', 33.35, 0.25, -46.5, -39, 0, 3.2, [[-42.8, -40.4, 0, 2.5]], bude);
  wall('z', -46.5, 0.25, 28.25, 33.35, 0, 3.2, [], bude); wall('z', -39.25, 0.25, 28.25, 33.35, 0, 3.2, [[29, 32.6, 1.05, 2.55]], bude); B(-46.6, 3.2, 27.9, -38.9, 3.45, 33.7, paint(P.white));
  B(-46.25, 0, 28.02, -39.02, 0.015, 33.58, { ...FLOOR.tiles, decor: true, thin: true }); { const o = deco(P.white, { mat: 'tiles', cell: 1.8 }); B(-39.29, 0, 28.25, -39.25, 1.05, 33.35, o); B(-39.29, 1.05, 32.66, -39.25, 1.6, 33.35, o); B(-39.29, 1.05, 28.25, -39.25, 1.6, 28.94, o); B(-42.94, 0, 28.25, -39.29, 1.6, 28.29, o); B(-46.25, 0, 28.25, -45.46, 1.6, 28.29, o); B(-46.25, 0, 33.31, -42.86, 1.6, 33.35, o); B(-40.34, 0, 33.31, -39.29, 1.6, 33.35, o); B(-46.25, 0, 28.29, -46.21, 1.6, 33.31, o); }
  B(-39.5, 1.05, 28.9, -38.6, 1.13, 32.7, { mat: 'wood', col: P.wood, foot: 'wood', cell: 2 }); hull([[-39, 2.95, 28.3], [-39, 2.95, 33.3], [-36.9, 2.4, 28.3], [-36.9, 2.4, 33.3], [-39, 2.87, 28.3], [-39, 2.87, 33.3], [-36.9, 2.32, 28.3], [-36.9, 2.32, 33.3]], { mat: 'stripes', col: P.red, foot: 'wood', cell: 1.5 }).dir = 90;
  B(-46.2, 0, 31, -45.4, 1, 33.2, { mat: 'steel', col: P.steel, cell: 2 }); B(-44.6, 0, 32.6, -43.4, 1, 33.3, { mat: 'steel', col: P.steel, cell: 2 }); tube(-42.6, 3.05, 30.8, 3, 'z');
  B(-46.05, 1, 31.3, -45.55, 1.03, 32.9, deco(P.yellow)); for (let i = 0; i < 7; i++) beam([-45.95 + (i % 3) * 0.16, 1.02, 31.45 + i * 0.21], [-45.8 + (i % 2) * 0.14, 1.32, 31.5 + i * 0.21], 0.07, 0.07, deco(P.yellow));
  B(-46.25, 0, 28.4, -45.55, 1.95, 29.6, paint(P.white, { foot: 'metal' })); B(-45.55, 0.25, 28.5, -45.52, 1.8, 29.5, deco(0x8fe0ff, { mat: 'neon' })); for (let i = 0; i < 6; i++) O(-45.45, 0.35 + Math.floor(i / 3) * 0.7, 28.7 + (i % 3) * 0.3, 0.09, 0.09, 0.4, 6, deco([P.red, P.yellow, P.green][i % 3]));
  B(-44.4, 1, 32.8, -43.7, 1.5, 33.25, deco(P.red)); O(-43.6, 1, 32.95, 0.07, 0.05, 0.32, 6, deco(P.red)); O(-43.4, 1, 32.95, 0.07, 0.05, 0.32, 6, deco(P.yellow));
  B(-42, 0.75, 27.96, -39.9, 2.55, 28, deco(P.white)); X('z', 27.92, 27.96, [[-41.25, 1.85], [-41.05, 0.95], [-40.45, 0.95], [-40.25, 1.85]], deco(P.coral)); for (let i = 0; i < 5; i++) { const u = -41.15 + i * 0.2, w = -41.29 + i * 0.27, t = 2.2 + (i * 3 % 5) * 0.05; X('z', 27.93, 27.96, [[u - 0.075, 1.8], [u + 0.075, 1.8], [w + 0.075, t], [w - 0.075, t]], deco(P.yellow)); }
  // Riesentüte auf dem Dach
  { const x = -44.6, z = 30.8, y = 3.45; hull([[x - 0.55, y, z - 0.35], [x + 0.55, y, z - 0.35], [x + 0.55, y, z + 0.35], [x - 0.55, y, z + 0.35], [x - 0.95, y + 1.7, z - 0.6], [x + 0.95, y + 1.7, z - 0.6], [x + 0.95, y + 1.45, z + 0.6], [x - 0.95, y + 1.45, z + 0.6]], paint(P.white, { mat: 'stripes', col: P.red }));
    for (let i = 0; i < 9; i++) { const u = (i % 5 - 2) * 0.33, v = i < 5 ? -0.25 : 0.2, h = 2.25 + rnd(0.7); beam([x + u, y + 1.2, z + v], [x + u * 1.35 + rnd(-0.12, 0.12), y + h, z + v * 1.4], 0.24, 0.24, deco(P.yellow)); } }
  B(-46.45, 3.45, 28, -46.3, 5.4, 33.6, paint(P.white)); letters('POMMES', 'e', -46.3, 30.8, 3.95, 5, P.red, 0.14);
  sign(-36.4, 25.44, 0, 3, 2.2, ['POMMES  2,50', 'SCHRANKE  3,00', 'EIS: ALLE', 'TEMPO: GRATIS'], { y: 0.22, col: P.black, ink: '#ffc52e', post: false }); // hängt an der Bretterwand
  for (const x of [-20.8, -26.2, -32.4]) { beerTable(x, 31, 0); } // die Lücke bei -28,5 gehört dem Startpunkt
  for (const [x, z] of [[-23.7, 33.8], [-29.5, 28.4], [-29.5, 34.2], [-35.4, 34.6]]) parasol(x, z, P.red, 3.2, 1.9); beerTable(-24, 35.2, 0); beerTable(-35.2, 31, 90);
  bin(-38.4, 34.2); bin(-19.4, 26.3); for (const [x, y, z] of [[-41, 0, 34.7], [-41.9, 0, 34.8], [-41.4, 0.42, 34.7]]) B(x - 0.4, y, z - 0.3, x + 0.4, y + 0.4, z + 0.3, deco([P.green, P.coral, P.blue][Math.round(-x) % 3]));

  /* ========================================= Mitteldeck: Bademeister, Duschwand, Leinenwagen */
  const hut = paint(P.white); wall('x', -18.2, 0.22, -21.6, -16.6, 0, 3, [[-21.38, -18.4, 0, 2.5]], hut); wall('x', -14.02, 0.22, -21.6, -16.6, 0, 3, [[-21.38, -18.4, 0, 2.5]], hut);
  wall('z', -21.6, 0.22, -17.98, -14.02, 0, 3, [[-17.2, -15, 1.05, 2.4]], hut); wall('z', -16.82, 0.22, -17.98, -14.02, 0, 3, [], hut); B(-21.8, 3, -18.4, -16.6, 3.2, -13.6, paint(P.red));
  flight(-16.6, -18.4, -15, -13.6, 0, 3.2, 'n', { full: true }); tube(-19, 2.88, -16, 2.4, 'z');
  { const y = 3.2; for (const [u, v] of [[-0.5, -0.45], [0.5, -0.45], [-0.5, 0.45], [0.5, 0.45]]) B(-20 + u - 0.05, y, -15.4 + v - 0.05, -20 + u + 0.05, y + 1.1, -15.4 + v + 0.05, deco(P.white)); B(-20.65, y + 0.95, -16, -19.35, y + 1.07, -14.8, paint(P.white, { foot: 'wood' })); B(-20.6, y + 1.07, -16, -19.4, y + 2, -15.88, paint(P.white, { cell: 3 })); parasol(-20, -15.4, P.red, 3.3, 1.6, y); }
  { const c = Array.from({ length: 10 }, (_, i) => [Math.cos(i * 0.62832), Math.sin(i * 0.62832)]); X('z', -13.8, -13.7, c.map(([u, h]) => [-17.6 + u * 0.55, 1.75 + h * 0.55]), deco(P.red)); X('z', -13.72, -13.68, c.map(([u, h]) => [-17.6 + u * 0.27, 1.75 + h * 0.27]), deco(P.white)); }
  B(-21.9, 0, 14.7, -17.3, 2.2, 15, { mat: 'tiles', col: P.tile, cell: 1.4 }); B(-22, 2.2, 14.6, -17.2, 2.3, 15.1, deco(P.white)); line(-21.9, 13.2, -17.3, 16.5, 0x8fa3a5, { mat: 'grate' }); // 1,7 m Platz zur Hecke
  for (const x of [-21, -19.6, -18.2]) for (const s of [-1, 1]) { const z = 14.85 + s * 0.19; B(x - 0.03, 0.9, z - 0.03, x + 0.03, 2.45, z + 0.03, deco(P.steel, { mat: 'steel' })); O(x, 2.38, z + s * 0.24, 0.14, 0.09, 0.08, 7, deco(P.steel, { mat: 'steel' })); }
  { const x = -13.4, z = -16.6; X('z', z - 1.3, z + 1.3, Array.from({ length: 10 }, (_, i) => [x + Math.cos(i / 10 * 6.2832) * 0.85, 1.05 + Math.sin(i / 10 * 6.2832) * 0.85]), paint(P.red, { mat: 'stripes', cell: 2 })); for (const s of [-1, 1]) { B(x - 0.7, 0, z + s * 1.42 - 0.06, x + 0.7, 1.15, z + s * 1.42 + 0.06, deco(P.steel, { mat: 'steel' })); } }

  cabins(-15.7, -6.4, 90, [P.green, P.orange, P.blue, P.yellow, P.red]); hedge(-21.4, 16.8, -20, 23.4);
  planter(-22.4, -10.4, -20.8, -3.2, 0.75, 1.9); planter(-13.8, -24.4, -11.6, -20.9, 0.75, 1.55); planter(9.6, -24.4, 11.8, -20.9, 0.75, 1.55);

  // Aufblasbarer Flamingo als Insel (Rundum-Deckung, 1 m hoch), daneben Hüpfekästchen in Richtung Sportbecken
  { const x = -19.2, z = 0.9, p = thing(x, 0, z, 38), pk = deco(P.pink, { cell: 4 }), dark = deco(0xcf4880, { cell: 4 });
    O(x, 0, z, 1.9, 1.75, 0.97, 12, { col: 0, foot: 'sand' }).clip = true; O(x, 0.8, z, 1.25, 1.25, 0.13, 12, deco(P.cream, { mat: 'stripes' }));
    const ring = (i) => Array.from({ length: 8 }, (_, q) => { const f = q * 0.7854 + 0.3927, a = i / 12 * 6.28319, r = 1.45 + Math.cos(f) * 0.5; return p.pt(Math.cos(a) * r, 0.5 + Math.sin(f) * 0.5, Math.sin(a) * r); });
    for (let i = 0; i < 12; i++) hull([...ring(i), ...ring(i + 1)], pk);
    const neck = [[0.6, 1.5, 0.46], [1.3, 1.92, 0.36], [2, 1.86, 0.28], [2.6, 1.5, 0.24], [3.1, 1.36, 0.23], [3.45, 1.55, 0.25]], cut = neck.map(([h, v, r], i) => { const a = neck[Math.max(0, i - 1)], b = neck[Math.min(neck.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]); return Array.from({ length: 7 }, (_, q) => { const f = q / 7 * 6.2832, m = Math.sin(f) * r; return p.pt(Math.cos(f) * r, h + (b[1] - a[1]) / l * m, v - (b[0] - a[0]) / l * m); }); });
    const firm = paint(P.pink, { foot: 'sand', cell: 4 }); for (let i = 0; i + 1 < cut.length; i++) hull([...cut[i], ...cut[i + 1]], firm);
    egg(p, 0, 3.55, 1.72, 0.3, 0.29, 0.38, firm); const bill = (q, o) => hull(q.flatMap(([w, h, v]) => [p.pt(-w, h, v), p.pt(w, h, v)]), o); bill([[0.15, 3.62, 1.98], [0.15, 3.38, 1.92], [0.11, 3.4, 2.34], [0.11, 3.2, 2.22]], deco(P.cream)); bill([[0.112, 3.4, 2.34], [0.112, 3.2, 2.22], [0.07, 2.98, 2.36], [0.07, 3.02, 2.46]], deco(P.black));
    for (const s of [-1, 1]) { egg(p, s * 0.27, 3.66, 1.84, 0.06, 0.08, 0.07, deco(P.black)); egg(p, s * 1.72, 0.92, -0.2, 0.26, 0.4, 0.95, dark); }
    bill([[0.42, 0.85, -1.4], [0.3, 0.62, -1.92], [0.26, 1.2, -2.2], [0.13, 1.46, -2.24], [0.13, 1.4, -1.9]], dark); }
  { const p = thing(-14.6, 0, 3.1, -68.7); [[0, 0.5], [0, 1.5], [0, 2.5], [-0.5, 3.5], [0.5, 3.5], [0, 4.5], [-0.5, 5.5], [0.5, 5.5], [0, 6.5]].forEach(([u, v], i) => { p(u, 0, v, 0.96, 0.02, 0.96, deco(P.white, { thin: true, mat: 'paint' })); p(u, 0.005, v, 0.8, 0.03, 0.8, deco([P.orange, P.coral, P.blue][i % 3], { thin: true, mat: 'paint' })); }); }

  // Torwand: unten rechts, oben links. Durch beide Löcher kann man wirklich schießen
  { const x = 13.8, z = -11.9, o = paint(P.white), Q = (a, h0, b, h1) => B(x, h0, z + a, x + 0.25, h1, z + b, o); Q(-2.1, 0, -1.55, 2.6); Q(1.55, 0, 2.1, 2.6); Q(-1.55, 0, 1.55, 0.3); Q(-1.55, 2.3, 1.55, 2.6); Q(-0.55, 0.3, 1.55, 1.3); Q(-1.55, 1.3, 0.55, 2.3);
    for (const [a, h] of [[-1.05, 0.8], [1.05, 1.8]]) { for (const [s, t] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) X('x', x + 0.005, x + 0.245, [[z + a + s * 0.5, h + t * 0.5], [z + a + s * 0.2, h + t * 0.5], [z + a + s * 0.5, h + t * 0.2]], deco(P.white)); const c = Array.from({ length: 9 }, (_, i) => [z + a + Math.cos(i * 0.7854 + 0.3927) * 0.59, h + Math.sin(i * 0.7854 + 0.3927) * 0.59]); for (let i = 0; i < 8; i++) beam([x + 0.125, c[i][1], c[i][0]], [x + 0.125, c[i + 1][1], c[i + 1][0]], 0.09, 0.33, deco(P.coral, { cell: 9 })); }
    for (const s of [-1, 1]) B(x - 0.05, 0, z + s * 2.15 - 0.09, x + 0.3, 2.72, z + s * 2.15 + 0.09, paint(P.blue, { cell: 3 })); B(x - 0.05, 2.6, z - 2.06, x + 0.3, 2.72, z + 2.06, paint(P.blue, { cell: 3 })); ball(16.6, 0, -10.9, 0.2, P.white); ball(12.3, 0, -13, 0.2, P.white); }
  // Mosaik unter der Dreimeterplattform
  for (const [a, b, fish] of [[-19.02, -15, [[-18, 1.75, 1.1, P.coral, 1], [-16.1, 1.05, 0.8, P.yellow, -1], [-16.3, 2.25, 0.5, P.white, 1]]], [-12.4, -9.78, [[-11.2, 1.5, 0.9, P.pink, -1], [-10.5, 2.3, 0.45, P.yellow, 1]]]]) {
    B(-6.8, 0, a, -6.55, 2.75, b, { mat: 'tiles', col: P.tileLight, cell: 1.4 }); const q = (pts, col, d = 0.03) => X('x', -6.8 - d, -6.8, pts, deco(col, { mat: 'tiles' }));
    for (const [z, y, f, col, s] of fish) { q([[-0.55, 0], [-0.25, 0.27], [0.2, 0.26], [0.5, 0.05], [0.5, -0.05], [0.2, -0.26], [-0.25, -0.27]].map(([u, h]) => [z + u * f * s, y + h * f]), col); q([[0.4, 0], [0.86, 0.32], [0.74, 0], [0.86, -0.32]].map(([u, h]) => [z + u * f * s, y + h * f]), col); q([[-0.34, 0.03], [-0.26, 0.03], [-0.26, 0.11], [-0.34, 0.11]].map(([u, h]) => [z + u * f * s, y + h * f]), P.navy, 0.045); }
    for (let i = 0; i * 0.8 < b - a - 0.1; i++) q([[a + i * 0.8, 0], [Math.min(b, a + i * 0.8 + 0.8), 0], [Math.min(b, a + i * 0.8 + 0.4), 0.5]], P.navy); }

  /* ========================================= Südstreifen: Jury und Tischtennis */
  B(-2.7, 0, 10.7, 2.7, 1.02, 11.6, paint(P.white)); B(-2.75, 1.02, 10.65, 2.75, 1.08, 11.65, paint(P.orange));
  for (const [x, t, c] of [[-1.8, '10', '#1d4f86'], [0, '10', '#1d4f86'], [1.8, '2,5', '#d8402f']]) { B(x - 0.03, 1.08, 11.17, x + 0.03, 2.4, 11.23, deco(P.dark)); B(x - 0.5, 2.25, 11.14, x + 0.5, 2.95, 11.2, deco(P.white)); text(t, x, 2.6, 11.14, 180, 0.85, 0.6, c); const p = thing(x, 0, 12.35); p(0, 0.42, 0, 0.5, 0.05, 0.5, deco(P.blue)); p(0, 0.47, 0.24, 0.5, 0.5, 0.04, deco(P.blue)); p(0, 0, 0, 0.36, 0.42, 0.36, deco(P.dark)); }
  B(-4.2, 0, 13.5, 4.2, 2.7, 13.75, paint(P.navy)); B(-4.35, 2.7, 13.42, 4.35, 2.86, 13.83, paint(P.orange, { cell: 3 })); for (const x of [-4.3, 4.3]) B(x - 0.08, 0, 13.4, x + 0.08, 2.75, 13.85, paint(P.white, { cell: 3 })); text('DIE JURY', 0, 1.6, 13.75, 0, 5.2, 0.95, '#ffc52e');
  B(-2.45, 0.14, 10.66, 2.45, 0.92, 10.7, deco(P.navy)); text('DIE JURY', 0, 0.53, 10.66, 180, 4.2, 0.68, '#ffc52e');
  for (const x of [-8.8, 8.8]) { B(x - 1.4, 0.66, 11.4, x + 1.4, 0.76, 12.95, paint(P.orange)); B(x - 1.33, 0.76, 11.47, x + 1.33, 0.775, 12.88, deco(0x2f6f5a, { thin: true })); B(x - 0.9, 0, 11.9, x + 0.9, 0.66, 12.45, paint(P.stone)); B(x - 0.02, 0.76, 11.3, x + 0.02, 0.92, 13.05, deco(P.white)); }

  /* ========================================= Westen: Regal mit Schwimmbrettern, Sichtschutz, Schwimmnudeln */
  B(-45, 0, 18, -43.9, 2.15, 22.4, { mat: 'wood', col: P.wood, foot: 'wood', cell: 1.8 }); for (let i = 0; i < 9; i++) for (const h of [0.16, 1.14]) { const z = 18.32 + i * 0.47; if ((i * 7 + (h > 1 ? 3 : 0)) % 8) B(-43.9, h, z - 0.05, -43.66, h + 0.72 + ((i * 5) % 3) * 0.06, z + 0.17, deco([P.red, P.yellow, P.blue, P.pink, P.green][(i + (h > 1 ? 2 : 0)) % 5])); }
  for (let i = 0; i < 6; i++) { const z = -11.5 + i * 0.42, c = [P.pink, P.yellow, P.green, P.orange, P.blue, P.red][i]; beam([-48.85, 0, z], [-49 + 0.02, 2.2 + (i % 3) * 0.2, z + 0.25], 0.13, 0.13, deco(c)); }
  B(-45, 0, 9.3, -42, 2.3, 9.6, paint(P.cream)); B(-45, 2.3, 9.22, -41.9, 2.42, 9.68, deco(P.blue)); for (const [i, c] of [P.blue, P.tile, P.navy].entries()) for (let j = 0; j < 6; j++) X('z', 9.6, 9.64, [[-44.8 + j * 0.45, 1.5 - i * 0.42 + (j % 2) * 0.22], [-44.35 + j * 0.45, 1.72 - i * 0.42 - (j % 2) * 0.22], [-44.35 + j * 0.45, 1.56 - i * 0.42 - (j % 2) * 0.22], [-44.8 + j * 0.45, 1.34 - i * 0.42 + (j % 2) * 0.22]], deco(c));
  hedge(-15.6, 13.4, -14.2, 18);
  // Blitzer: steckt halb in der Hecke und schaut den Beckenrand entlang. Laufen (35) und braves Hüpfen (43) gehen durch, ab 50 km/h gibt es ein Foto
  k.radar(-13.98, 0, 13.92, 120, [-14.2, 1.5, -5.4, 13.3], 50);
  sign(-13.9, 16, 90, 3, 1.34, [], { y: 1.08, col: P.red }); B(-13.86, 1.15, 14.57, -13.84, 2.35, 17.43, deco(P.white, { thin: true }));
  text('NICHT RENNEN', -13.84, 1.98, 16, 90, 2.66, 0.6, '#c93a2b'); text('BIST EH ZU LANGSAM', -13.84, 1.45, 16, 90, 2.6, 0.4, '#1b3a6b');
  B(-13.97, 2.3, 14.885, -13.93, 3.1, 14.955, deco(P.steel)); k.disc(-13.9, 2.95, 14.92, 90, 0.48, -0.03, 0.02, { col: 0xd8321f }); k.disc(-13.9, 2.95, 14.92, 90, 0.35, 0.02, 0.03, { col: 0xeef0ea }); text('50', -13.86, 2.95, 14.92, 90, 0.54, 0.42, '#20262c');
  for (const x of [-5.4, -5.9, -6.4]) line(x - 0.06, 9.7, x + 0.06, 13.3, P.white);
  B(-38.4, 0, 25.1, -30.4, 2.5, 25.4, { mat: 'wood', col: 0xb98f52, foot: 'wood', cell: 1.8 }); for (const x of [-38.4, -34.4, -30.4]) B(x - 0.1, 0, 25, x + 0.1, 2.7, 25.5, { mat: 'wood', col: P.wood, foot: 'wood', cell: 3 });

  /* ================================================================== Rand */
  rimHedge('w', -26.5, 38.4); rimHedge('e', -26.5, 38.4); rimHedge('s', -49, 49); X('z', -38.3, -26.5, [[-50.4, 0], [-50.4, 5], [-49.3, 3.2], [-49.3, 0]], leaf); X('z', -38.3, -26.5, [[50.4, 0], [50.4, 6], [49.3, 4.2], [49.3, 0]], leaf);
  skywall(-51.4, 0, -38.4, -50.3, 45, 39.4); skywall(50.3, 0, -38.4, 51.4, 45, 39.4); skywall(-50.3, 0, 38.3, 50.3, 45, 39.4); skywall(-50.3, 0, -38.6, 50.3, 45, -37.35);
  // Böschung hinaus in die Landschaft, Parkplatz im Norden, Bäume
  { const g = deco(P.hill, { mat: 'grass', cell: 5 }), h = -1.52, q = (u, v, w) => [[u, -0.03, v], [u, h, v], w]; const a = 50.4, b = 38.4, c = 57, d = 45;
    hull([...q(-a, -b, [-c, h, -d]), ...q(-a, b, [-c, h, d])], g); hull([...q(a, -b, [c, h, -d]), ...q(a, b, [c, h, d])], g); hull([...q(-a, b, [-c, h, d]), ...q(a, b, [c, h, d])], g); hull([...q(-a, -b, [-c, h, -d]), ...q(a, -b, [c, h, -d])], g); }
  B(-46, -1.6, -64, 46, -1.44, -46, deco(0x5d666c, { mat: 'concrete', cell: 6 })); for (let i = 0; i < 13; i++) B(-42 + i * 7, -1.44, -52, -41.8 + i * 7, -1.42, -46.6, deco(P.white, { thin: true, mat: 'paint' }));
  const car = (x, z, deg, col) => { const p = thing(x, -1.44, z, deg); hull([[-0.9, 0.3, -2.1], [0.9, 0.3, -2.1], [0.9, 0.3, 2.1], [-0.9, 0.3, 2.1], [-0.9, 0.95, -2.1], [0.9, 0.95, -2.1], [0.9, 0.85, 2.1], [-0.9, 0.85, 2.1]].map((c) => p.pt(...c)), deco(col)); hull([[-0.84, 0.9, -1.8], [0.84, 0.9, -1.8], [0.84, 0.9, 1.1], [-0.84, 0.9, 1.1], [-0.68, 1.5, -1.3], [0.68, 1.5, -1.3], [0.68, 1.5, 0.3], [-0.68, 1.5, 0.3]].map((c) => p.pt(...c)), deco(P.navy)); p(0, 1.48, -0.5, 1.4, 0.07, 1.7, deco(col)); for (const v of [-1.3, 1.3]) { const c = Array.from({ length: 8 }, (_, i) => [0.36 + Math.sin(i * 0.7854) * 0.36, v + Math.cos(i * 0.7854) * 0.36]); hull([-0.97, 0.97].flatMap((u) => c.map(([h, w]) => p.pt(u, h, w))), deco(P.black)); } };
  for (const [i, c] of [[0, P.red], [2, P.cream], [3, P.blue], [6, P.yellow], [7, P.green], [10, P.coral], [11, P.white]]) car(-38.4 + i * 7, -49.4, (i * 37) % 9 - 4, c);
  const far = (x, z, h, col) => { O(x, -1.5, z, h * 0.055, h * 0.04, h * 0.55, 6, deco(0x7a5a3c, { mat: 'bark' })); for (const [a, b, c, r] of [[0.03, 0.68, 0.02, 0.3], [-0.14, 0.57, -0.08, 0.23]]) blob(x + a * h, -1.5 + b * h, z + c * h, r * h, r * h * 0.85, r * h, { decor: true, mat: 'grass', col, cell: 6 }); };
  [[-58.5, -28, 9.5], [-59, -4, 10], [-61, 21, 10], [-57, 36, 9], [-38, 46.5, 9.5], [-14, 48, 10.5], [11, 46.5, 9.5], [32, 47, 9.5], [50, 47, 10.5], [58.5, 26, 9.5], [60, 4, 10.5], [59, -20, 9.5], [58, -40, 9], [-52, -44, 9], [-20, -68, 10], [12, -67, 9], [38, -69, 10.5]].forEach(([x, z, h], i) => far(x, z, h, [0x4f9a3a, 0x5aa03c, 0x3f8a34][i % 3]));

  /* ================================================ Wimpel zur Saisoneröffnung, Flutlicht mit Hakenpunkten */
  const bunting = (a, b, sag, n) => {
    const at = (t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t], l = Math.hypot(b[0] - a[0], b[2] - a[2]), d = [(b[0] - a[0]) / l, (b[2] - a[2]) / l], w = 0.34, e = 0.015;
    for (let i = 0; i < 8; i++) beam(at(i / 8), at((i + 1) / 8), 0.035, 0.035, deco(P.white, { thin: true, cell: 9 }));
    for (let i = 0; i < n; i++) { const c = at((i + 0.5) / n); hull([-1, 1].flatMap((s) => [[-w, 0], [w, 0], [0, -0.85]].map(([u, v]) => [c[0] + d[0] * u - d[1] * e * s, c[1] + v, c[2] + d[1] * u + d[0] * e * s])), deco([P.red, P.yellow, P.white, P.blue][i % 4], { thin: true, cell: 9 })); }
  };
  mast(-23.4, 13.2, 10); mast(18.3, 11.4, 10); bunting([-2.4, 11.1, -10.6], [-23.4, 10.3, 13.2], 1.6, 19); bunting([2.4, 11.1, -10.6], [18.3, 10.3, 11.4], 1.4, 16);

  pour();
  // Startpunkte: Duschen, Spinde, Vorplatz, Halle, Hof, Technik, Nordost, Kabinen, Strand, Südwiese, Tunnel-West, Biergarten, Pommesbude, Westgang, Bademeister, Ostwiese
  // true = Blick bleibt so: Sonst dreht das Spiel ihn zum Fenster hinaus, und man läuft gegen die Brüstung
  for (const [x, z, a, b, fixed] of [[-47, -31.5, -44.4, -25.2], [-27, -35.4, -26.6, -26], [-15.6, -34, -15.8, -24], [2.8, -35.4, 1.6, -24], [19.6, -30.2, 20, -15], [32.6, -32.4, 26, -28], [44.6, -23.6, 37, -18], [47.3, 6, 46.4, 20],
    [45.8, 32.2, 38, 24], [12.6, 35, 24, 26], [-13.6, 34.8, -24, 28], [-28.5, 35.9, -28.5, 24], [-44.2, 29.2, -44.2, 20], [-47.4, -4.4, -47.2, 12], [-19.2, -16, -18.8, -6, true], [33, 12.8, 21, 11.4]]) { spawn(x, 0, z, a, b); if (fixed) k.spawns.at(-1).fixed = true; }

  // js/scenery.js legt alle Schriften der Reihe nach in eine Textur mit 2048 × 2048 Punkten. Nach geschätzter Breite sortiert werden die Zeilen voll.
  { const seen = new Map(), rows = [], wide = (t) => 22 + [...t].reduce((n, c) => n + (c === ' ' ? 30 : '.,:I'.includes(c) ? 35 : 'JL1'.includes(c) ? 58 : 'FTZ23579'.includes(c) ? 66 : 'DHNRUÜ'.includes(c) ? 76 : 'CGOQÖ'.includes(c) ? 82 : 'MW%m'.includes(c) ? 105 : 72), 0);
    for (const l of k.labels) { const id = l.text + l.ink; if (seen.has(id)) seen.get(id).push(l); else seen.set(id, [l]); }
    for (const g of [...seen.values()].sort((a, b) => wide(b[0].text) - wide(a[0].text))) { const w = wide(g[0].text); let r = rows.find((q) => q.w + w < 2036); if (!r) rows.push(r = { w: 0, all: [] }); r.w += w; r.all.push(...g); }
    k.labels.splice(0, k.labels.length, ...rows.flatMap((r) => r.all)); }

  raise(k, LIFT);
  return {
    id: 'freibad', name: 'Freibad', mode: 'ffa', solids: k.solids, decor: k.decor, labels: k.labels, pads: k.pads, boosts: k.boosts, lamps: k.lamps, spawns: k.spawns, rings: ringsAt(k.spawns, [[-16, 1.5, 6], [42, 1.5, -22], [30, 1.15, 26], [-34, 5, -33], [3, 1.5, -23], [23, 1.5, -1], [-18, 1.5, -22], [-43, 1.5, -17], [28, 1.5, -31], [-24, 1.5, 27], [45, 1.5, 23], [39, 1.5, -4]]), radars: k.radars,
    // Fritteuse, Eistruhe, tropfende Dusche, Pumpe, Fahne auf dem Hügel
    sounds: [['amb.snore', 26.2, 0.6, 10.4], ['amb.loo', -45, 1.2, -29.5, [35, 90], 0.7], ['amb.lap', 42, 0.2, 29], ['amb.flies', -36.4, 0.9, 26.4], ['amb.sizzle', -45.8, 1.1, 32], ['amb.fridge', 8, 1, -29.4], ['amb.drip', -44.8, 2.3, -36.35], ['amb.motor', 30.1, 0.9, -35.3], ['amb.flag', 4.6, 10.7, 34.2]].map(([name, x, y, z, every, gain]) => ({ name, at: [x, y + LIFT, z], ...(every && { every }), ...(gain && { gain }) })),
    life: { birds: { n: 12, size: 0.95, body: 0xf2b61c, wing: 0xe39f14, tip: 0x2a2118, beak: 0xe8641c } }, // Quietscheenten in den Farben der großen auf dem Turm: Das Wasser ist weg, sie sind sauer
    killY: LIFT - 9, min: [-51.4, LIFT - 6, -38.6], max: [51.4, LIFT + 17, 39.4], sun: [0.42, 0.85, 0.45],
    light: { sun: [2.25, 2.02, 1.62], zenith: [0.28, 0.55, 0.95], horizon: [0.78, 0.88, 0.96], sea: [0.20, 0.28, 0.16], deep: [0.03, 0.24, 0.70] },
    water: null, far: 'none', menu: { at: [0, LIFT + 4, -4], r: 44, up: 17 },
    // Der Sieger steht auf Startblock 3, die anderen daneben
    podium: { yaw: 0, at: [[-32, LIFT + 0.76, 22.8], [-33.5, LIFT, 22.7], [-30.5, LIFT, 22.7]], far: 5.6, low: 0.5, look: 1.2 },
    env: { far: 'village', haze: [0.72, 0.84, 0.95], sky: { top: [0.03, 0.22, 0.68], horizon: [0.66, 0.84, 1.0], ground: [0.45, 0.62, 0.40] }, clouds: { count: 15 }, ground: { y: 0, color: [0.105, 0.33, 0.05], hole: [-56.5, -44.5, 56.5, 44.5] },
      waters: [{ x0: 19.5, z0: 19, x1: 34.5, z1: 34, y: LIFT - 0.25, color: [0.08, 0.55, 0.65], alpha: 0.6 }], fog: { near: 90, far: 700 } },
  };
}

// Hebt alles um d an. Ecken werden kopiert, weil sich Rutschenteile Punkte teilen.
function raise(k, d) {
  for (const b of [...k.solids, ...k.decor]) {
    b.verts = b.verts.map(([x, y, z]) => [x, y + d, z]); b.min[1] += d; b.max[1] += d;
    for (const p of [b.planes, b.hull]) for (let i = 0; i < p.length; i += 4) p[i + 3] += p[i + 1] * d;
  }
  for (const list of [k.labels, k.pads, k.boosts, k.lamps, k.spawns, k.radars]) for (const e of list) e.y += d;
  for (const r of k.radars) { r.y0 += d; r.y1 += d; }
}

const up = (p) => [p[0], p[1] + LIFT, ...p.slice(2)];
const route = ({ from, to, via = [], hooks, ...r }) => ({ ...r, from: up(from), to: up(to), via: via.map(up), ...(hooks ? { hooks: hooks.map(up) } : {}) });
export const routes = [
  // Speed-Linie, eine geschlossene Runde
  { name: 'Speed 1: Sportbecken aufs Dach', skill: 'normal', speed: 13, slide: true, from: [-31, -1.7, 13], via: [[-31, -3.3, -8], [-31, 0, -20.3]], to: [-28.5, 3.5, -31], r: 3, tmax: 6 },
  { name: 'Speed 2: Wandlauf am FREIBAD-Schild', skill: 'normal', speed: 13, from: [-30, 3.5, -34.5], via: [[-19, 3.5, -35.8], [-11, 4.5, -36.4]], to: [-1, 3.5, -34], r: 3, tmax: 6 },
  { name: 'Speed 3: Dachhops zum Rutschenturm', skill: 'normal', speed: 13, from: [-3, 3.5, -33.2], via: [[12, 4.3, -33.2], [25, 4.6, -33.5], [38.5, 5, -32], [39.2, 6.3, -27]], to: [39, 9, -14.4], r: 2.5, tmax: 9 },
  { name: 'Speed 4: Kamikaze durchs Sprungbecken', skill: 'normal', speed: 13, slide: true, from: [40, 9, -14.6], via: [[33.8, 8.6, -13.8], [24.4, 1, -9.6], [14, 1.2, -5], [-5, -3, 1]], to: [-13.5, 0.6, 3], r: 3, tmax: 8 },
  { name: 'Speed 5: zurück ins Sportbecken', skill: 'normal', speed: 13, from: [-13, 0, 2.5], via: [[-23, 0, 6.4]], to: [-29.6, -2.6, 1], r: 3, tmax: 5 },
  // Außenrunde im Süden
  { name: 'Kurvenrutsche ins Planschbecken', skill: 'normal', speed: 9, slide: true, from: [41.7, 9, -10], via: [[42, 8, -3], [44.6, 6.8, 2.5], [46, 5.6, 8], [44.6, 4.4, 13.5], [41.5, 3.2, 18.5], [38, 1.9, 22.8]], to: [28, -0.35, 26], r: 3, tmax: 8 },
  { name: 'Schmierseife: Hügel ins Sportbecken', skill: 'normal', speed: 10, slide: true, from: [4, 3.6, 28.5], via: [[-7, 3.4, 28.5], [-17, 0, 28.3], [-23.5, 0, 25]], to: [-30, -1.3, 18.5], r: 3, tmax: 7 },
  { name: 'Surfen auf dem Sonnensegel', skill: 'normal', speed: 9, from: [37.5, 9, -14.6], via: [[33.6, 8.8, -10], [30.4, 7, -2], [18, 5, 6.4]], to: [9, 0, 13], r: 4, tmax: 7 },
  // Hops
  { name: 'Hops: Tischtennis, Jury, Tischtennis', skill: 'normal', speed: 13, from: [16, 0, 12.6], via: [[8.8, 0.78, 12.2, 1.6], [0, 1.08, 11.2, 2.4], [-8.8, 0.78, 12.2, 1.6]], to: [-19, 0, 11], r: 2.5, tmax: 5 },
  { name: 'Hops: Startblöcke', skill: 'easy', speed: 8, from: [-44, 0, 23], via: [[-37.6, 0.75, 22.8, 1], [-32, 0.75, 22.8, 1], [-26.4, 0.75, 22.8, 1]], to: [-20, 0, 22.8], r: 2, tmax: 5 },
  // Wandläufe
  { name: 'Wandlauf: Beckenwand', skill: 'easy', speed: 11, from: [-37.6, -1.9, 9], via: [[-38.5, -0.5, 2], [-38.5, 0, -10]], to: [-36, 0, -21.5], r: 3, tmax: 5 },
  { name: 'Wandlauf: Westgang zur Dachtreppe', skill: 'easy', speed: 10, from: [-47.4, 0, 12], via: [[-46, 1.6, 4], [-46, 1.8, -8]], to: [-47.9, 1.5, -20], r: 2.5, tmax: 5 },
  // Walljump-Schächte
  { name: 'Walljumps im Sprungturm', skill: 'easy', from: [7, 0, -13.3], via: [[0, 0, -13.3], [0, 6, -13.3], [0, 10.2, -12]], to: [0, 10, -7.5], r: 2.2, tmax: 9 },
  { name: 'Walljumps im Rutschenturm', skill: 'easy', from: [37.8, 0, -4], via: [[37.8, 0, -10.5], [37.8, 5, -10.5], [37.8, 9.4, -11.6]], to: [37.8, 9, -14.4], r: 2.2, tmax: 9 },
  // Haken
  { name: 'Haken: Beckenboden aufs Zehnmeterbrett', skill: 'normal', from: [0, -4.2, 3], via: [[0, 4, -1]], hooks: [[0, 9.9, -4.55]], to: [0, 10, -7.5], r: 2.4, tmax: 6 },
  { name: 'Haken: Fahnenmast auf den Hügel', skill: 'easy', from: [-9, 0, 15.4], via: [[0, 4, 24]], hooks: [[4.6, 11.9, 35.35]], to: [1, 3.6, 29], r: 3, tmax: 6 },
  { name: 'Haken: Schornstein aufs Technikdach', skill: 'easy', from: [24, 0, -12.6], via: [[25, 3, -22]], hooks: [[26, 10.4, -28.4]], to: [28.5, 4.6, -30], r: 3, tmax: 6 },
  // Sprungbretter und Pilz
  { name: 'Sprungbrett auf den Hügel', skill: 'easy', from: [-8.8, 0, -16], via: [[-8.8, 1, -8.2]], to: [0, 3.6, 29], r: 3, tmax: 7 },
  { name: 'Wasserpilz zum Rutschenturm', skill: 'easy', from: [32.6, -0.35, 31.2], via: [[29.8, 1.2, 31.2], [24.6, 3.15, 30.6]], to: [41.6, 9, -10.4], r: 2.5, tmax: 9 },
].map(route);
