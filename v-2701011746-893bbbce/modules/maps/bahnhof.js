// „Bahnhof“: Bad Hüpfingen Hbf an einem heißen Spätnachmittag. Alle Züge haben Verspätung. Grund: Hüpfer im Gleis.
//
// Lageplan (x nach Osten, z nach Süden, 1 = 1 m). Bahnsteige, Halle und Vorplatz liegen auf y = 0, Gleise und Güterhof auf -0,9, die Unterführung auf -4,9.
//
//   z -39 ┌ Baugrube ─ Uhrturm ─ Bäckerei ─ Schalterhalle ─ Wartesaal ┬───────────────┐
//     -25 │ Gerüst     Bahnsteig 1 (Vordach zum Laufen)               │ Bahnhofs-     │   Unterführung: x 2..8, von der Schalterhalle
//     -16 │ ───────── Gleis 1: Dampflok „Emma“ ─────────────────      │ vorplatz:     │   unter allen Gleisen durch bis in den Güterhof,
//     -10 │ Fußgänger  Bahnsteig 2, darüber das Hallendach = SURFRAMPE ⊙ Brunnen, Bus, │   Seitenarm zum Vorplatz, Treppen zu Bahnsteig 2 und 3
//      -1 │ brücke    Gleis 2 roter Zug, Gleis 3 Güterwagen           │ Taxi, Kiosk   │   ⊙ = offene Bahnhofsuhr, da fliegt man durch
//       7 │ x -43      Bahnsteig 3                                    │               │
//      18 │ Erdhügel   Güterhof mit Ladestraße                        └ Portalkran ───┤
//      32 └ Bahnhof 21 Güterschuppen: Aufzugschacht → Hängebühnen → STELLWERK 1 ──────┘ z 39
//
// Große Runde: Surframpe → Uhr → Vorplatz → Güterhof nach Westen → Erdhügel → Brücke → Platte → Surframpe.
// Nordrunde: Uhr → Treppe am Wartesaal → Vordach nach Westen mit Wandlauf → Platte am Turm → Glasdach → Surframpe.
import { createMapKit, MOVE, ringsAt } from './kit.js';

// Maße, die an mehreren Stellen gebraucht werden
const BED = -0.9, TUN = -4.9, CEIL = -1.25;                                   // Gleisbett, Boden und Decke der Unterführung
const RA = [-37.5, 16.2, -9.6], RB = [18.5, 14.8, -9.6], RH = 8.6, RDEG = 52; // First der Surframpe von A nach B, Höhe der Schräge, Neigung
const LOFT = 9.6;                                                             // Hängebühnen und Stellwerk

export function buildMap() {
  const k = createMapKit(11);
  const { B, R, X, O, beam, hull, ramp, tree, blob, text, clip, skywall, slick, spawn, lamp, rnd, disc } = k;

  const P = {
    brick: 0x9a4a36, brick2: 0x7e3a2b, cream: 0xe2d4b4, stone: 0xc4b89f, plat: 0xb3a998, edge: 0xd9d0bd, ballast: 0x857868, asphalt: 0x6b7077, cobble: 0xb09f86, green: 0x2d6a4d, green2: 0x1f4a37,
    slate: 0x4b5763, roof: 0x66727c, red: 0xbf2a1e, red2: 0x8f1f18, yellow: 0xeeb02c, white: 0xe6e0d2, dark: 0x262c32, black: 0x171b1f, steel: 0x87939b, wood: 0xa57747, wood2: 0x80592f, coal: 0x24282c, earth: 0x96693f,
    blue: 0x2c5f94, navy: 0x1d3655, orange: MOVE.hop, slide: MOVE.slide, surf: MOVE.surf, surf2: 0xcdbcff, tile: 0xdcd6c4, copper: 0x5d9c86, rust: 0x8a5438, taxi: 0xe9d9a6, leaf: 0x4c8234,
  };
  const paint = (col, o) => ({ mat: 'plain', col, cell: 1.8, ...o }), iron = (col, o) => ({ mat: 'plain', col, foot: 'metal', cell: 1.8, ...o }), deco = (col, o) => ({ decor: true, mat: 'plain', col, cell: 3, ...o });
  const wood = (col = P.wood, o) => ({ mat: 'wood', col, foot: 'wood', cell: 2, ...o }), bricks = (o) => ({ mat: 'brick', col: P.brick, cell: 1.9, ...o });

  /* ================================================================ Helfer */
  const floors = [], lay = (x0, z0, x1, z1, key) => floors.push([x0, z0, x1, z1, key]);
  const FLOOR = {
    plat: [0, { mat: 'concrete', col: P.plat, cell: 2 }], bed: [BED, { mat: 'sand', col: P.ballast, foot: 'sand', cell: 2.1 }], yard: [BED, { mat: 'concrete', col: 0x8d8a84, cell: 2.6 }], hall: [0, { mat: 'checker', col: 0x8e5a48, cell: 1.8 }],
    room: [0, { mat: 'tiles', col: 0xcdb48c, cell: 1.8 }], plaza: [0, { mat: 'concrete', col: P.cobble, cell: 2 }], earth: [BED, { mat: 'sand', col: P.earth, foot: 'sand', cell: 2.9 }], shed: [0, { mat: 'wood', col: 0x9b7650, foot: 'wood', cell: 1.8 }],
  };
  const pour = () => { // Rechtecke nach Material, spätere überschreiben frühere, 'loch' lässt frei, gleiche Nachbarn verschmelzen
    const cut = (a, b) => [...new Set(floors.flatMap((f) => [f[a], f[b]]))].sort((p, q) => p - q), xs = cut(0, 2), zs = cut(1, 3), W = xs.length - 1, H = zs.length - 1;
    const at = (i, j) => { const x = (xs[i] + xs[i + 1]) / 2, z = (zs[j] + zs[j + 1]) / 2; let m = 'loch'; for (const f of floors) if (x > f[0] && x < f[2] && z > f[1] && z < f[3]) m = f[4]; return m; };
    const tile = (n, m, get) => {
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
    for (const [i, j, a, b, w] of one.length < two.length ? one : two) { const f = B(xs[i], -6.4, zs[j], xs[a], FLOOR[w][0], zs[b], FLOOR[w][1]); if (w === 'shed') slick(f); } // im Schuppen ist alles gefettet
  };
  const slab = (x0, z0, x1, z1, key) => { floors.push([x0, z0, x1, z1, 'loch']); B(x0, CEIL + 0.1, z0, x1, FLOOR[key][0], z1, FLOOR[key][1]); }; // Boden über der Unterführung
  const line = (x0, z0, x1, z1, col, y = 0, o) => B(x0, y, z0, x1, y + 0.02, z1, { decor: true, thin: true, mat: 'paint', col, cell: 7, ...o });
  // Wand mit Öffnungen. axis 'x': läuft entlang x, steht auf z = p..p+t. holes: [[von, bis, unten, oben], ...]
  const wall = (axis, p, t, a, b, y0, y1, holes, o) => {
    const out = [], box = (u0, u1, v0, v1) => u1 - u0 > 0.01 && v1 - v0 > 0.01 && out.push(axis === 'x' ? B(u0, v0, p, u1, v1, p + t, o) : B(p, v0, u0, p + t, v1, u1, o));
    const top = holes.length > 1 ? Math.max(...holes.map((h) => h[3])) : y1; let at = a; // bei mehreren Öffnungen ein durchgehender Sturz
    for (const [h0, h1, lo, hi] of [...holes].sort((m, n) => m[0] - n[0])) { box(at, h0, y0, top); box(h0, h1, y0, lo); box(h0, h1, hi, top); at = h1; }
    box(at, b, y0, top); box(a, b, top, y1); return out;
  };
  // Platte mit rechteckigem Loch [x0, z0, x1, z1]
  const holed = (x0, z0, x1, z1, y0, y1, [a, c, b, d], o) => [[x0, z0, x1, c], [x0, d, x1, z1], [x0, c, a, d], [b, c, x1, d]].filter(([p, q, r, s]) => r - p > 0.01 && s - q > 0.01).map(([p, q, r, s]) => B(p, y0, q, r, y1, s, o));
  const DIR = { n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0] };
  const pointed = (b, dx, dz, glow = false) => { // Pfeile in Laufrichtung (dx, dz)
    const A = glow ? 'glowArrow' : 'arrow', Z = A + 'Back'; b.dir = Math.atan2(-dz, dx) * 180 / Math.PI;
    b.mats = b.normals.map((n) => { if (n[1] > 0.95) return glow ? A : null; if (Math.abs(n[1]) > 0.5) return null; const s = n[2] * dx - n[0] * dz; return s > 0.5 ? A : s < -0.5 ? Z : null; });
    return b;
  };
  const RUN = { mat: 'plain', col: MOVE.wallrun, foot: 'metal', cell: 1.4 };
  const runWall = (x0, y0, z0, x1, y1, z1, to, o) => pointed(B(x0, y0, z0, x1, y1, z1, { ...RUN, ...o }), ...DIR[to]);
  const boost = (x0, z0, x1, z1, y, to, add) => { const [dx, dz] = DIR[to]; k.boosts.push({ x0, z0, x1, z1, y, vx: dx * add, vy: 0, vz: dz * add }); pointed(B(x0, y, z0, x1, y + 0.03, z1, deco(MOVE.goal, { thin: true, cell: 1.5 })), dx, dz, true); };
  // Treppe: laufen tust du auf einer unsichtbaren Schräge, die Stufen sind nur Optik. full = Stufen bis base
  const flight = (x0, z0, x1, z1, y0, y1, to, { col = P.stone, n = Math.round((y1 - y0) / 0.34), full = false, base = y0, foot = 'stone' } = {}) => {
    const g = 0.03, ns = to === 'n' || to === 's';
    ramp(ns ? x0 + g : to === 'w' ? x0 + g : x0, ns ? (to === 'n' ? z0 + g : z0) : z0 + g, ns ? x1 - g : to === 'e' ? x1 - g : x1, ns ? (to === 's' ? z1 - g : z1) : z1 - g, y0, y1, to, { foot, ...(full ? { base: base - 0.2 } : { thick: 0.3 }) }).clip = true;
    for (let i = 0; i < n; i++) {
      const a = i / n, b = (i + 1) / n, y = y0 + (y1 - y0) * (i + 0.5) / n, lo = full ? base - 0.05 : y - 0.2;
      const [ax, az, bx, bz] = to === 'n' ? [x0, z1 - (z1 - z0) * b, x1, z1 - (z1 - z0) * a] : to === 's' ? [x0, z0 + (z1 - z0) * a, x1, z0 + (z1 - z0) * b] : to === 'e' ? [x0 + (x1 - x0) * a, z0, x0 + (x1 - x0) * b, z1] : [x1 - (x1 - x0) * b, z0, x1 - (x1 - x0) * a, z1];
      B(ax, lo, az, bx, y, bz, deco(col));
    }
    const lo = (y) => y - (full ? 0.5 : 0.34), W = [[0, y0], [1, y1]].map(([t, y]) => [to === 'n' ? z1 - (z1 - z0) * t : to === 's' ? z0 + (z1 - z0) * t : to === 'e' ? x0 + (x1 - x0) * t : x1 - (x1 - x0) * t, y]); // Wangen
    for (const [u0, u1] of ns ? [[x0 + 0.004, x0 + 0.07], [x1 - 0.07, x1 - 0.004]] : [[z0 + 0.004, z0 + 0.07], [z1 - 0.07, z1 - 0.004]]) hull(W.flatMap(([v, y]) => [u0, u1].flatMap((u) => [lo(y), y + 0.13].map((h) => (ns ? [u, h, v] : [v, h, u])))), deco(col, { cell: 9 }));
  };
  // Eigenes Koordinatensystem für ein Ding: p(u, h, v, Breite, Höhe, Tiefe, Optik), h ist die Unterkante
  const thing = (x, y, z, deg = 0) => {
    const a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), at = (u, v) => [x + u * c + v * s, z - u * s + v * c];
    const p = (u, h, v, su, sh, sv, o) => { const [X1, Z1] = at(u, v); return R(X1, y + h, Z1, su, sh, sv, deg, o); };
    p.pt = (u, h, v) => { const [X1, Z1] = at(u, v); return [X1, y + h, Z1]; }; return p;
  };
  // Schild. yaw wie bei text(): 0 = lesbar von Süden. post = Pfosten bis zum Boden y0
  const sign = (x, z, yaw, w, h, lines, { y = 1.1, y0 = 0, col = P.navy, ink = '#f6f4ec', post = true, both = post } = {}) => {
    const p = thing(x, y0, z, yaw), n = lines.length; p(0, y, 0, w, h, 0.08, y < 2.2 || w > 2 ? iron(col, { cell: 3 }) : deco(col)); // was auf Augenhöhe hängt oder breit ist, hält auch Kugeln auf. Über Laufwegen ab 3,4 m: Da passt ein Sprung drunter durch
    if (post) for (const u of [-w * 0.36, w * 0.36]) p(u, 0, 0, 0.07, y + 0.03, 0.05, deco(P.steel));
    lines.forEach((t, i) => { for (const s of both ? [1, -1] : [1]) { const [X1, Y1, Z1] = p.pt(0, y + h - (i + 0.5) * h / n, 0.045 * s); text(t, X1, Y1, Z1, yaw + (s > 0 ? 0 : 180), w * 0.92, h / n * 0.8, ink); } });
  };
  const rail = (a, b, h = 1, col = P.green) => { // Geländer ohne Kollision
    beam([a[0], a[1] + h, a[2]], [b[0], b[1] + h, b[2]], 0.08, 0.08, deco(col)); beam([a[0], a[1] + h * 0.5, a[2]], [b[0], b[1] + h * 0.5, b[2]], 0.05, 0.05, deco(col));
    const l = Math.hypot(b[0] - a[0], b[2] - a[2]), n = Math.max(1, Math.round(l / 2.6)); for (let i = 0; i <= n; i++) { const t = i / n, q = [0, 1, 2].map((m) => a[m] + (b[m] - a[m]) * t); B(q[0] - 0.035, q[1], q[2] - 0.035, q[0] + 0.035, q[1] + h, q[2] + 0.035, deco(col)); }
  };
  const ringOf = (n, r, a0 = 0) => Array.from({ length: n }, (_, i) => { const a = a0 + i / n * 6.28319; return [Math.cos(a) * r, Math.sin(a) * r]; });
  // Liegender Zylinder entlang x (Kessel) oder z
  const drum = (axis, from, to, a, y, r, n, o, a0 = Math.PI / n) => X(axis, from, to, ringOf(n, r, a0).map(([u, v]) => [a + u, y + v]), o);
  const hookMark = (x, y, z, s = 0.5) => B(x - s / 2, y - s / 2, z - s / 2, x + s / 2, y + s / 2, z + s / 2, iron(MOVE.hook, { cell: 2 }));

  /* ================================================================= Boden */
  lay(-50.5, -39.5, 50.5, 39.5, 'yard'); lay(-50.5, -39.5, -32, -18, 'earth'); lay(-50.5, 14, -24, 39.5, 'earth');
  lay(-50.5, -18, 19, -13.6, 'bed'); lay(-50.5, -5.6, 19, 3.6, 'bed'); lay(-50.5, -13.6, -40, -5.6, 'bed'); lay(-50.5, 3.6, -40, 10.6, 'bed');
  lay(-32, -39.5, -10, -25, 'room'); lay(-10, -39.5, 10, -25, 'hall'); lay(10, -39.5, 20, -25, 'room');
  lay(-40, -25, 24, -18, 'plat'); lay(-40, -13.6, 24, -5.6, 'plat'); lay(-40, 3.6, 24, 10.6, 'plat'); lay(19, -25, 24, 10.6, 'plat');
  lay(20, -39.5, 50.5, -25, 'plaza'); lay(24, -25, 50.5, 10.6, 'plaza'); lay(-30, 24.2, 24.2, 39.5, 'shed');
  // Löcher der Unterführung (Innenmaß plus 0,3 m Kachelwand), darüber dünne Decken
  const U0 = 2, U1 = 7.6;
  lay(U0 - 0.3, -36.4, U1 + 0.3, 22.4, 'loch');
  slab(U0 - 0.3, -30, U1 + 0.3, -25, 'hall'); slab(U0 - 0.3, -25, U1 + 0.3, -18, 'plat'); slab(U0 - 0.3, -18, U1 + 0.3, -13.6, 'bed'); slab(U0 - 0.3, -13.6, U1 + 0.3, -5.6, 'plat'); slab(U0 - 0.3, -5.6, U1 + 0.3, 3.6, 'bed'); slab(U0 - 0.3, 3.6, U1 + 0.3, 10.6, 'plat'); slab(U0 - 0.3, 10.6, U1 + 0.3, 15, 'yard');
  lay(U1 + 0.3, -23.3, 31, -19.3, 'loch'); slab(U1 + 0.3, -23.3, 24, -19.3, 'plat');              // Arm zum Vorplatz
  lay(U1 + 0.3, -11.5, 16.3, -8.3, 'loch'); slab(U1 + 0.3, -11.5, 9.7, -8.3, 'plat');            // Bahnsteig 2
  lay(-6.7, 5.5, U0 - 0.3, 8.7, 'loch'); slab(-0.1, 5.5, U0 - 0.3, 8.7, 'plat');                  // Bahnsteig 3
  lay(-2.5, -4.9, U0 - 0.3, 0.9, 'loch'); slab(-2.5, -4.9, U0 - 0.3, 0.9, 'bed');                 // Nische

  /* ====================================================== Unterführung */
  const kach = { mat: 'tiles', col: P.tile, cell: 1.5 }, kach2 = { ...kach, col: P.green }, UF = { mat: 'tiles', col: 0x9c9484, cell: 1.6 };
  B(U0 - 0.3, -6.4, -28.4, U1 + 0.3, TUN, 13.4, UF); B(U1 + 0.3, -6.4, -23.3, 22.6, TUN, -19.3, UF); B(-2.5, -6.4, -4.9, U0 - 0.3, TUN, 0.9, UF);
  wall('z', U0 - 0.3, 0.3, -36.4, -30, TUN, 0, [], kach); wall('z', U1, 0.3, -36.4, -30, TUN, 0, [], kach);
  wall('z', U0 - 0.3, 0.3, -30, 15, TUN, CEIL + 0.1, [[-4.6, 0.6, TUN, -1.7], [5.8, 8.4, TUN, CEIL + 0.1]], kach); wall('z', U1, 0.3, -30, 15, TUN, CEIL + 0.1, [[-23, -19.6, TUN, CEIL + 0.1], [-11.2, -8.6, TUN, CEIL + 0.1]], kach);
  wall('z', U0 - 0.3, 0.3, 15, 22.4, TUN, BED, [], kach); wall('z', U1, 0.3, 15, 22.4, TUN, BED, [], kach);
  ramp(U0, 13.4, U1, 22.4, TUN, BED, 's', { base: -6.4, mat: 'concrete', col: 0x9a9388, cell: 1.4 });                                   // Südrampe in den Güterhof
  flight(U0, -36.4, 4.3, -28.4, TUN, 0, 'n', { full: true, col: P.stone }); ramp(4.3, -36.4, U1, -28.4, TUN, 0, 'n', { base: -6.4, ...iron(P.slide, { cell: 1.3 }) }); // Treppe und Rutsche aus der Halle
  // Arm nach Osten mit Treppe zum Vorplatz
  B(U1 + 0.3, -5, -23.3, 24, CEIL + 0.1, -23, kach); B(U1 + 0.3, -5, -19.6, 24, CEIL + 0.1, -19.3, kach); B(24, -5, -23.3, 31, 0, -23, kach); B(24, -5, -19.6, 31, 0, -19.3, kach); flight(22.6, -23, 31, -19.6, TUN, 0, 'e', { full: true });
  // Treppen zu Bahnsteig 2 und 3
  B(U1 + 0.3, -5, -11.5, 9.7, CEIL + 0.1, -11.2, kach); B(U1 + 0.3, -5, -8.6, 9.7, CEIL + 0.1, -8.3, kach); B(9.7, -5, -11.5, 16.3, 0, -11.2, kach); B(9.7, -5, -8.6, 16.3, 0, -8.3, kach); flight(U1 + 0.3, -11.2, 16.3, -8.6, TUN, 0, 'e', { full: true });
  B(-0.1, -5, 5.5, U0 - 0.3, CEIL + 0.1, 5.8, kach); B(-0.1, -5, 8.4, U0 - 0.3, CEIL + 0.1, 8.7, kach); B(-6.7, -5, 5.5, -0.1, 0, 5.8, kach); B(-6.7, -5, 8.4, -0.1, 0, 8.7, kach); flight(-6.7, 5.8, U0 - 0.3, 8.4, TUN, 0, 'w', { full: true });
  // Nische im Westen
  B(-2.5, -5, -4.9, U0 - 0.3, CEIL + 0.1, -4.6, kach); B(-2.5, -5, 0.6, U0 - 0.3, CEIL + 0.1, 0.9, kach); B(-2.5, -5, -4.6, -2.2, CEIL + 0.1, 0.6, kach);

  /* ===================================== Hallendach: DIE Surframpe und das Laufdach */
  const slope = (x, z) => RA[1] + (RB[1] - RA[1]) * (x - RA[0]) / (RB[0] - RA[0]) - (z - RA[2]) * Math.tan(RDEG * Math.PI / 180);
  { const w = RH / Math.tan(RDEG * Math.PI / 180), n = [0.3 * Math.cos(RDEG * Math.PI / 180), 0.3 * Math.sin(RDEG * Math.PI / 180)];
    const s = hull([RA, RB].flatMap(([x, y, z]) => [[x, y, z], [x, y - n[0], z - n[1]], [x, y - RH, z + w], [x, y - RH - n[0], z + w - n[1]]]), { mat: 'plain', col: P.surf, foot: 'metal', cell: 1.6 }); // eine Platte aus einem Stück
    s.mats = s.normals.map((m) => (m[1] < -0.3 ? 'glass' : null));
    hull([RA, RB].map(([x, y, z]) => [x + (x < 0 ? 0.03 : -0.03), y, z]).flatMap(([x, y, z]) => [[x, y - 0.03, z], [x, y - 0.33, z], [x, y - 2.9, z - 9.8], [x, y - 3.15, z - 9.8]]), { mat: 'glass', col: 0x9fc4c0, foot: 'metal', cell: 1.8 });
    for (let i = 0; i <= 14; i++) { const x = RA[0] + 0.12 + (RB[0] - RA[0] - 0.24) * i / 14, y = slope(x, RA[2]); beam([x, y + 0.02, RA[2] + 0.03], [x, y - RH + 0.02, RA[2] + w + 0.03], 0.16, 0.05, deco(P.surf2, { thin: true, cell: 9 })); beam([x, y, RA[2]], [x, y - 2.87, RA[2] - 9.75], 0.16, 0.1, deco(P.green, { cell: 9 })); }
    beam([RA[0], RA[1] + 0.02, RA[2]], [RB[0], RB[1] + 0.02, RB[2]], 0.3, 0.14, deco(P.surf2, { cell: 6 })); beam([RA[0], RA[1] - RH, RA[2] + w], [RB[0], RB[1] - RH, RB[2] + w], 0.24, 0.24, deco(P.surf2, { cell: 6 }));
    beam([RA[0], RA[1] - 3.05, RA[2] - 9.8], [RB[0], RB[1] - 3.05, RB[2] - 9.8], 0.3, 0.34, deco(P.green, { cell: 6 }));
    for (const x of [-34, -24, -14, -4, 6, 18]) { const y = slope(x, RA[2]); // Stützen mit Auslegern
      B(x - 0.25, 0, -9.85, x + 0.25, y - 0.5, -9.35, iron(P.green, { cell: 2.4 })); B(x - 0.31, 0, -9.91, x + 0.31, 0.6, -9.29, deco(P.green2));
      B(x - 0.18, 0, -19.2, x + 0.18, y - 3.1, -18.84, iron(P.green, { cell: 2.4 }));
      beam([x, y - 6.4, -9.6], [x, y - RH + 0.25, RA[2] + w - 0.75], 0.2, 0.24, deco(P.green)); beam([x, y - 4.4, -9.6], [x, y - 4.4, -6.6], 0.16, 0.2, deco(P.green)); beam([x, y - 5.4, -9.6], [x, y - 2.8, -18.4], 0.2, 0.24, deco(P.green)); beam([x, y - 3.3, -19], [x, y - 2, -14.6], 0.14, 0.16, deco(P.green)); }
  }

  /* ================================================= Empfangsgebäude */
  const slabO = { mat: 'concrete', col: P.roof, cell: 2 };
  // Mitte: Schalterhalle mit Galerie
  wall('x', -25.4, 0.4, -10.4, 10.4, 0, 4.7, [[-8.6, -5.2, 0, 3.4], [-1.7, 1.7, 0, 3.4], [5.2, 8.6, 0, 3.4]], bricks()); runWall(-10.4, 4.7, -25.4, 10.4, 7.9, -25, 'w'); B(-10.4, 7.9, -25.4, 10.4, 9, -25, bricks());
  wall('x', -39.4, 0.4, -10.4, 10.4, 0, 9, [], bricks()); wall('z', -10.4, 0.4, -39, -25.4, 0, 9, [[-28.4, -25.8, 0, 3], [-38.7, -36.1, 4.4, 7.4]], bricks()); wall('z', 10, 0.4, -39, -25.4, 0, 9, [[-29.8, -26.4, 0, 3], [-38.7, -36.1, 4.4, 7.4]], bricks());
  holed(-10.8, -39.4, 10.8, -24.7, 9, 9.35, [-6.4, -35, 1.6, -31], slabO);
  B(-10, 4.1, -39, 10, 4.4, -35.9, wood(P.wood2)); flight(-9.9, -35.9, -7.5, -28.4, 0, 4.4, 'n', { col: P.wood2, foot: 'wood' });
  // Westen: Bäckerei und Schließfächer
  wall('x', -25.4, 0.4, -25.2, -10.4, 0, 4.1, [[-23.6, -20.4, 0, 3], [-19, -15, 1.05, 2.9], [-13.8, -11.2, 0, 3]], bricks()); wall('x', -39.4, 0.4, -25.2, -10.4, 0, 4.1, [], bricks()); wall('z', -25.2, 0.4, -39, -25.4, 0, 4.1, [[-37.6, -34.4, 0, 3]], bricks());
  holed(-25.18, -39.4, -10.4, -24.7, 4.1, 4.4, [-24.4, -34, -21.8, -31.4], slabO); wall('z', -16.4, 0.25, -39, -25.4, 0, 4.1, [[-31.6, -28.4, 0, 3]], paint(P.cream));
  // Osten: Wartesaal
  wall('x', -25.4, 0.4, 10.4, 20, 0, 4.1, [[12.2, 15.4, 0, 3], [16.4, 19, 1.05, 2.9]], bricks()); wall('x', -39.4, 0.4, 10.4, 20, 0, 4.1, [], bricks()); wall('z', 19.6, 0.4, -39, -25.4, 0, 4.1, [[-33.6, -30.2, 0, 3]], bricks());
  B(10.4, 4.1, -39.4, 20, 4.4, -24.7, slabO);
  // Vordach über Bahnsteig 1
  B(-25.6, 4.1, -24.7, 20, 4.4, -21.4, iron(P.green, { cell: 2 })); for (const x of [-23.5, -16.4, -9.4, -2.6, 9.6, 18.6]) B(x - 0.13, 0, -21.9, x + 0.13, 4.1, -21.64, iron(P.green2, { cell: 2.4 }));
  // Treppe vom Vorplatz aufs Dach
  flight(20, -34.4, 22.6, -26.6, 0, 4.4, 'n', { col: P.stone }); B(20, 4.1, -38.9, 22.6, 4.4, -34.4, slabO);

  /* ============================================================ Uhrturm */
  const T = bricks({ cell: 2.1 });
  B(-32, 0, -31.8, -30.4, 16.1, -25, T); wall('z', -26.8, 1.6, -31.8, -25, 0, 16.1, [[-29.9, -27.2, 4.4, 7.4]], T); B(-30.4, 0, -31.8, -26.8, 16.1, -31.3, T); wall('x', -25.5, 0.5, -30.4, -26.8, 0, 16.1, [[-30, -27.2, 0, 3]], T);
  holed(-33.4, -33.2, -23.8, -23.6, 16.1, 16.5, [-30.4, -31.3, -26.8, -25.5], paint(P.cream));
  for (const [x, z] of [[-31.7, -31.5], [-25.5, -31.5], [-31.7, -25.3], [-25.5, -25.3]]) B(x - 0.3, 16.5, z - 0.3, x + 0.3, 20.4, z + 0.3, bricks({ cell: 2.4 }));
  B(-32.9, 20.4, -32.7, -24.3, 20.8, -24.1, paint(P.cream)); hull([[-32.5, 20.8, -32.3], [-24.7, 20.8, -32.3], [-24.7, 20.8, -24.5], [-32.5, 20.8, -24.5], [-28.6, 27.5, -28.4]], iron(P.copper, { cell: 2.4 }));

  /* ===================================== Westen: Fußgängerbrücke, Balkon mit Platte */
  const deckO = iron(P.green, { mat: 'concrete', col: 0x9aa39c, foot: 'metal', cell: 2 });
  B(-44.6, 5.05, -25, -41, 5.4, 14.7, deckO); B(-49.8, 5.05, -10.4, -44.6, 5.4, -1.8, deckO);
  for (const z of [-20.4, -8.6, 2.2, 11]) { B(-43.2, BED, z - 0.3, -42.4, 4.4, z + 0.3, iron(P.green2, { cell: 2.4 })); hull([[-43.2, 4.3, z - 0.3], [-42.4, 4.3, z - 0.3], [-43.2, 4.3, z + 0.3], [-42.4, 4.3, z + 0.3], [-44.5, 5.05, z - 0.3], [-41.1, 5.05, z - 0.3], [-44.5, 5.05, z + 0.3], [-41.1, 5.05, z + 0.3]], deco(P.green2)); }
  B(-48.4, BED, -7.3, -47.6, 5.05, -6.7, iron(P.green2));
  flight(-41, -24.6, -31.4, -22, 0, 5.4, 'w'); flight(-41, -13.4, -31.4, -11, 0, 5.4, 'w'); flight(-41, 5.4, -31.4, 8, 0, 5.4, 'w');
  k.pad(-48, 5.4, -6, 8.3, [-34, 12.4, -5.9]);
  // Erdhügel: im Osten und Süden Slide-Hang, im Norden Spundwand
  hull([[-49.8, 5.4, 14.7], [-39, 5.4, 14.7], [-39, 5.4, 23], [-49.8, 5.4, 23], [-49.8, -1.4, 14.7], [-23.4, -1.4, 14.7], [-23.4, -1.4, 23], [-39, -1.4, 38.2], [-49.8, -1.4, 38.2], [-29, -1.4, 34]], { mat: 'sand', col: P.earth, foot: 'sand', cell: 1.8 });

  /* =================================================== Güterschuppen mit Hängebühnen */
  const S0 = -30, S1 = 24.2, N0 = 26.5, N1 = 38.6, LOW = 3.6, TOP = 13, IN = 3.9, sl = (b) => slick(b);
  const shedW = { mat: 'sheet', col: 0x7d3f30, foot: 'metal', cell: 2.7 }, glass = (pts) => sl(hull(pts, { mat: 'glass', col: 0x9fc4c0, foot: 'metal', cell: 2 }));
  wall('x', N0, 0.3, S0, S1, 0, LOW, [[-24.5, -20.5, 0, 3.1], [-12.5, -8.5, 0, 3.1], [-1.4, 2.6, 0, 3.1], [12.5, 16.5, 0, 3.1]], shedW).forEach(sl); wall('x', N1 - 0.3, 0.3, S0, S1, 0, LOW, [], shedW).forEach(sl);
  // Scheiben: 22 Grad nach innen gekippt, da trägt keine Wand einen Walljump. Und frisch geputzt: Da hält kein Haken
  const pane = (x0, x1, s, y0, y1, see) => { const z = (y, d) => s > 0 ? N1 - (y - LOW) / (TOP - LOW) * IN - d : N0 + (y - LOW) / (TOP - LOW) * IN + d, pts = [x0, x1].flatMap((x) => [[x, y0, z(y0, 0)], [x, y1, z(y1, 0)], [x, y0, z(y0, 0.25)], [x, y1, z(y1, 0.25)]]); return see ? glass(pts) : sl(hull(pts, shedW)); };
  pane(S0 + 0.3, S1 - 0.3, -1, LOW, TOP, true); pane(S0 + 0.3, S1 - 0.3, 1, LOW, 7.2, false); pane(S0 + 0.3, S1 - 0.3, 1, 7.2, TOP, true);
  sl(B(S0 - 0.2, TOP, N0 + IN - 0.15, S1 - 0.45, TOP + 0.25, N1 - IN + 0.15, shedW));
  // Giebel
  const gable = (x, holes, t = 0.3) => { const g = (y) => (y - LOW) / (TOP - LOW) * IN, bits = holes; for (const [z0, z1, y0, y1] of bits) { const c = [[z0, y0], [z1, y0], [z1, y1], [z0, y1]].map(([z, y]) => [Math.max(N0 + g(Math.max(LOW, y)), Math.min(N1 - g(Math.max(LOW, y)), z)), y]); sl(X('x', x, x + t, c, shedW)); } };
  gable(S0, [[N0, N1, LOW, TOP]]); sl(B(S0, 0, N0 + 0.3, S0 + 0.3, LOW, N1 - 0.3, shedW));
  gable(S1 - 0.3, [[N0, N1, LOW, LOFT - 0.3]]); gable(S1 - 0.3, [[N0, 30.4, LOFT - 0.3, TOP], [34.6, N1, LOFT - 0.3, TOP]], 0.24); wall('z', S1 - 0.3, 0.3, N0 + 0.3, N1 - 0.3, 0, LOW, [[27.6, 30.6, 0, 3.1]], shedW).forEach(sl);
  sl(B(20.9, 0, 27, 21.15, 3.1, 31.1, wood(P.wood2))); sl(B(20.9, 3.1, 27, S1 - 0.3, 3.3, 31.1, wood(P.wood2))); // Windfang: durch die Osttür kommt kein Haken von den Bühnen nach draußen
  // Aufzugschacht, zwei Bühnen, zwei Lücken von 9,6 m: aus dem Lauf (9,6 m/s) sind höchstens 9,2 m drin, mit Slide und Sprung (ab 12 m/s) klappt es
  const steelS = iron(P.steel, { cell: 1.8 }), PL = [[-25.8, -7.5], [2.1, 14.2]];
  wall('x', 30.7, 0.3, S0 + 0.3, -25.8, 0, LOFT, [[-29, -26.8, 0, 2.7]], steelS).forEach(sl); sl(B(S0 + 0.3, 0, 34, -25.8, LOFT, 34.3, steelS)); sl(B(-26.1, 0, 31, -25.8, LOFT, 34, steelS));
  for (const [a, b] of PL) { sl(B(a, LOFT - 0.3, 30.5, b, LOFT, 34.5, iron(P.yellow, { cell: 1.6 }))); B(a + 0.15, LOFT, 30.65, b - 0.15, LOFT + 0.015, 34.35, { decor: true, thin: true, mat: 'grate', col: 0x6d747a, cell: 2 }); }
  // Querwände mit versetztem Durchgang: Deckung vor jeder Lücke. Die ersten zwei nehmen dem Walljump aus dem Schacht das Tempo, danach zählt nur der Hop
  const quer = (x, open, z, a, b, y0 = LOFT, y1 = TOP, o = wood(P.wood2)) => sl(hull((open === 'n' ? [[z, y0], [b(y0), y0], [b(y1), y1], [z - (y1 - y0) * 0.36, y1]] : [[a(y0), y0], [z, y0], [z + (y1 - y0) * 0.36, y1], [a(y1), y1]]).flatMap(([w, y]) => [0, 0.25].map((d) => [x + d + (y - y0) * 0.36, y, w])), o)); // alles geneigt: Weder an der Rückseite noch am Türrahmen stößt sich jemand ab
  const lN = (y) => N0 + (y - LOW) / (TOP - LOW) * IN + 0.2, lS = (y) => N1 - (y - LOW) / (TOP - LOW) * IN - 0.2;
  for (const [x, open, z] of [[-24.4, 'n', 32.5], [-22.2, 's', 32.6], [-11.2, 'n', 32.9], [8.6, 's', 32.2]]) quer(x, open, z, lN, lS);

  // Zweiter Weg, die Förderbrücke: eigener Walljump-Turm an der Laderampe, gleiche Schleuse, eine Lücke, eigene Tür ins Stellwerk. Wände 19 Grad nach innen geneigt: kein Walljump, kein Surf
  const KB = [-8, 22.9, 14.4, 28.3], KT = [-7.6, 23.3, -4.4, 26.2], kN = (y) => KB[1] + (y - LOFT) * 0.35, kS = (y) => KB[3] - (y - LOFT) * 0.35, shedG = { mat: 'glass', col: 0x9fc4c0, foot: 'metal', cell: 3 };
  holed(...KB, LOFT - 0.3, LOFT, KT, iron(P.yellow, { cell: 2.6 })).forEach(sl); sl(B(KB[0], 12.9, kN(12.9) - 0.2, 23.74, 13.12, 30.3, shedW));
  for (const [f, d, o] of [[kN, -0.2, shedG], [kS, 0.2, shedW]]) for (const [a, b] of [[KB[0], KB[2]], [KB[2], 23.74]]) sl(hull([a, b].flatMap((x) => [[x, 9.2, f(9.2)], [x, 12.95, f(12.95)], [x, 9.2, f(9.2) + d], [x, 12.95, f(12.95) + d]]), o));
  sl(X('x', KB[0] - 0.2, KB[0], [[kN(9.2) - 0.2, 9.2], [kS(9.2) + 0.2, 9.2], [kS(12.95) + 0.2, 12.95], [kN(12.95) - 0.2, 12.95]], shedW)); sl(X('x', 23.44, 23.7, [[kN(9.22) - 0.18, 9.22], [23.3, 9.22], [24.28, 12]], shedW));
  sl(hull([22.95, 29.2].flatMap((z) => [[23.78, 9.28, z], [23.98, 9.28, z], [25.58, 4.4, z], [25.78, 4.4, z]]), iron(P.steel, { cell: 2.4 }))); // Schürze unter der Tür: kein Haken unter dem Stellwerk hindurch
  for (const [y, z1] of [[7.4, 28.9], [3.4, 26.4]]) k.boosts.push({ x0: 13.2, z0: 22.6, x1: 24.4, z1, y, vx: -9, vy: -14, vz: -5 }); // Wer zu kurz springt, fällt. Von unten kommt hier niemand hoch
  { const st = iron(P.steel, { cell: 1.8 }), [a, c, b, d] = KT, y1 = LOFT - 0.3; sl(B(a, BED, c, b, 0, 24.2, st)); sl(B(a - 0.3, BED, c - 0.3, b + 0.3, y1, c, st)); sl(B(a - 0.3, 0, d, b + 0.3, y1, d + 0.3, st)); for (const x of [a - 0.3, b]) wall('z', x, 0.3, c, d, BED, y1, [[24.3, 26, -0.03, 2.8]], st).forEach(sl); }
  for (const [x, open, z] of [[-3, 's', 25.2], [-0.8, 'n', 26], [9.2, 's', 25.2]]) quer(x, open, z, kN, kS, LOFT, 12.9);

  for (const y of [5.2, 6.4, 7.6]) k.boosts.push({ x0: -25.4, z0: 26.8, x1: 23.8, z1: 38.4, y, vx: 0, vy: -14, vz: 0 }); // Raketensprung vom Hallenboden: Unter den Bühnen bläst es abwärts, sonst wäre man mit einer Rakete ohne Walljump oben

  /* ======================================================= Stellwerk 1 */
  const sbW = iron(P.cream, { cell: 1.8 }), Q = { x0: 23.8, x1: 31.2, z0: 23.6, z1: 36.4 }, slit = [LOFT + 1.2, LOFT + 2.05], HO = [28.2, 31.4, 30, 33.2];
  holed(Q.x0, Q.z0, Q.x1, Q.z1, LOFT - 0.3, LOFT, HO, wood(P.wood, { foot: 'wood' })).forEach(sl); sl(B(Q.x0, 12.9, Q.z0, Q.x1, 13.15, Q.z1, sbW));
  wall('z', Q.x0 - 0.05, 0.4, Q.z0, Q.z1, LOFT, 12.9, [[24.3, 26.3, LOFT, 12.55], [30.45, 32.8, LOFT, 12.55]], sbW).forEach(sl); wall('x', Q.z0, 0.3, Q.x0 + 0.3, Q.x1 - 0.3, LOFT, 12.9, [[24.7, 30.3, ...slit]], sbW).forEach(sl);
  wall('z', Q.x1 - 0.3, 0.3, Q.z0, Q.z1, LOFT, 12.9, [[24.4, 30.6, ...slit]], sbW).forEach(sl); wall('x', Q.z1 - 0.3, 0.3, Q.x0 + 0.3, Q.x1 - 0.3, LOFT, 12.9, [[26.6, 30.4, LOFT, 12.05]], sbW).forEach(sl); // nach Süden offen: Wer oben eine Rakete abbekommt, fliegt da raus
  sl(B(Q.x0 + 0.35, LOFT, 28.9, 28, 12.9, 29.1, wood(P.wood2))); // Trennwand: Von einem Platz aus hält niemand beide Türen
  sl(hull([[Q.x0 - 0.7, 13.15, Q.z0 - 0.7], [Q.x1 + 0.7, 13.15, Q.z0 - 0.7], [Q.x1 + 0.7, 13.15, Q.z1 + 0.7], [Q.x0 - 0.7, 13.15, Q.z1 + 0.7], [27.5, 17.9, 28], [27.5, 17.9, 32]], iron(P.slate, { cell: 2 })));
  for (const [x, z] of [[28, Q.z0 + 0.3], [Q.x1 - 0.3, Q.z0 + 0.3], [Q.x1 - 0.3, 28.2]]) sl(B(x - 0.25, BED, z - 0.25, x + 0.25, LOFT - 0.3, z + 0.25, iron(P.green, { cell: 2.4 })));
  for (const y of [4.6, 5.8, 7, 8.2, 9.4, 10.6, 11.8]) k.boosts.push({ x0: 24.2, z0: 36.42, x1: 33, z1: 38.98, y, vx: 0, vy: -26, vz: 3 }); // Südluke geht nur nach draußen auf: Im Streifen dahinter zieht es abwärts, da klettert keiner hoch
  // Falltür: Haube, nach unten weiter, dazu ein Sog abwärts. Raus geht es schnell, rein kommt hier niemand
  for (const y of [8.9, 6.4]) k.boosts.push({ x0: HO[0] - 0.7, z0: HO[1] - 0.7, x1: HO[2] + 0.7, z1: HO[3] + 0.7, y, vx: 0, vy: -16, vz: 0 });
  { const [a, c, b, d] = HO, y1 = LOFT - 0.3, y0 = 5.4, w = 1.4, t = 0.12, f = (p) => sl(hull(p, iron(P.yellow, { cell: 1.6 })));
    f([[a, y1, c], [a, y1, d], [a - t, y1, c], [a - t, y1, d], [a - w, y0, c - w], [a - w, y0, d + w], [a - w - t, y0, c - w], [a - w - t, y0, d + w]]); f([[b, y1, c], [b, y1, d], [b + t, y1, c], [b + t, y1, d], [b + w, y0, c - w], [b + w, y0, d + w], [b + w + t, y0, c - w], [b + w + t, y0, d + w]]);
    f([[a, y1, c], [b, y1, c], [a, y1, c - t], [b, y1, c - t], [a - w, y0, c - w], [b + w, y0, c - w], [a - w, y0, c - w - t], [b + w, y0, c - w - t]]); f([[a, y1, d], [b, y1, d], [a, y1, d + t], [b, y1, d + t], [a - w, y0, d + w], [b + w, y0, d + w], [a - w, y0, d + w + t], [b + w, y0, d + w + t]]); }

  /* ====================================================== Züge (nur Grundkörper) */
  // Gleis 2: roter Regionalzug, zwei Wagen, innen begehbar. Die Nase im Osten ist die Rampe aufs Dach
  const Z0 = -5.35, Z1 = -2.4, redO = iron(P.red, { cell: 1.8 });
  for (const [a, b] of [[-34, -14.4], [-13.6, 6]]) {
    B(a, -0.4, Z0, b, 0.03, Z1, iron(0x6f7f86, { mat: 'tiles', cell: 1.8 })); B(a, 2.95, Z0, b, 3.3, Z1, iron(0xb9bdb9, { cell: 1.8 }));
    for (const z of [Z0, Z1 - 0.14]) wall('x', z, 0.14, a, b, 0.03, 2.95, [[a + 2, a + 4.6, 0.03, 2.55], [a + 5.6, b - 5.6, 1.05, 2.55], [b - 4.6, b - 2, 0.03, 2.55]], redO);
  }
  B(-14.4, -0.4, Z0 + 0.5, -13.6, 0.03, Z1 - 0.5, iron(P.dark)); B(-14.4, 2.6, Z0 + 0.3, -13.6, 3.2, Z1 - 0.3, iron(P.dark)); for (const z of [Z0 + 0.3, Z1 - 0.5]) B(-14.4, 0.03, z, -13.6, 2.6, z + 0.2, iron(P.dark));
  hull([[6, -0.4, Z0], [6, -0.4, Z1], [10.6, -0.4, Z0 + 0.3], [10.6, -0.4, Z1 - 0.3], [10.6, 0.1, Z0 + 0.3], [10.6, 0.1, Z1 - 0.3], [6, 3.3, Z0], [6, 3.3, Z1], [6.6, 3.3, Z0 + 0.05], [6.6, 3.3, Z1 - 0.05]], redO); B(-34.3, -0.4, Z0, -34, 3.3, Z1, redO);

  /* ================================================ Offene Bahnhofsuhr */
  const CL = [23.4, 8.9, -5.4], CR = 3.3;
  { const t = 0.42, N = 12, sec = ringOf(6, t), at = (a, [q, w]) => { const r = CR + q; return [CL[0] + w, CL[1] + Math.sin(a) * r, CL[2] + Math.cos(a) * r]; };
    for (let i = 0; i < N; i++) { const a = i / N * 6.28319 + 0.2618, b = a + 6.28319 / N; hull([...sec.map((q) => at(a, q)), ...sec.map((q) => at(b, q))], iron(i % 3 === 1 ? P.white : P.green, { cell: 2.4 })); }
    for (const s of [-1, 1]) B(CL[0] - 0.22, 0, CL[2] + s * (CR + 0.35) - 0.22, CL[0] + 0.22, CL[1], CL[2] + s * (CR + 0.35) + 0.22, iron(P.green, { cell: 2.4 })); }

  /* ================================================ Gleise, Bahnsteigkanten */
  const tracks = [[-15.8, -49.8, 18.4], [-3.85, -49.8, 18.4], [1.2, -49.8, 18.4], [13, -23, 1.2], [13, 8.4, 33]];
  for (const [z, x0, x1] of tracks) {
    for (const s of [-0.72, 0.72]) B(x0, BED, z + s - 0.06, x1, BED + 0.17, z + s + 0.06, deco(P.rust, { cell: 9 }));
    for (let x = x0 + 0.7; x < x1; x += 2.7) B(x - 0.15, BED, z - 1.25, x + 0.15, BED + 0.05, z + 1.25, deco(0x5b4636, { thin: true, cell: 9 }));
  }
  for (const [z, x] of [[-15.8, 18], [-3.85, 18], [1.2, 18], [13, 0.9], [13, 32.6]]) { // Prellböcke
    B(x - 0.35, BED, z - 1.35, x + 0.35, BED + 1.45, z + 1.35, iron(P.dark)); B(x - 0.55, BED + 0.75, z - 1.36, x + 0.36, BED + 1.47, z + 1.36, deco(P.red, { mat: 'hazard' })); for (const s of [-0.75, 0.75]) drum('x', x - 0.85, x - 0.55, z + s, BED + 1.1, 0.24, 8, deco(P.black)); }
  const kante = (x0, x1, z, s) => { line(x0, Math.min(z, z + s * 0.28), x1, Math.max(z, z + s * 0.28), P.edge); line(x0, Math.min(z + s * 0.8, z + s * 1.0), x1, Math.max(z + s * 0.8, z + s * 1.0), P.white); };
  kante(-40, 19, -18, -1); kante(-40, 19, -13.6, 1); kante(-40, 19, -5.6, -1); kante(-40, 19, 3.6, 1); kante(-40, 1.7, 10.6, -1); kante(7.9, 24, 10.6, -1);
  line(24.02, -19.2, 24.3, 10.5, P.edge); line(24.02, -25, 24.3, -23.4, P.edge);

  /* --- Möbel */
  const bench = (x, z, deg, col = P.wood, y = 0, solid = true) => { const p = thing(x, y, z, deg); p(0, 0.42, 0, 2.2, 0.09, 0.5, wood(col, { cell: 3, decor: !solid })); p(0, 0.5, -0.26, 2.2, 0.52, 0.07, wood(col, { cell: 3 })); for (const u of [-0.85, 0.85]) p(u, 0, 0, 0.08, 0.42, 0.46, deco(P.green2)); };
  const bin = (x, z, col = P.green, y = 0) => { O(x, y, z, 0.27, 0.32, 0.85, 8, deco(col)); O(x, y + 0.85, z, 0.36, 0.3, 0.1, 8, deco(P.dark)); };
  const lantern = (x, z, y = 0, h = 4.6) => { O(x, y, z, 0.17, 0.1, 0.7, 6, deco(P.green2)); O(x, y, z, 0.075, 0.06, h, 6, iron(P.green2, { cell: 3 })); O(x, y + h, z, 0.16, 0.3, 0.5, 6, deco(0xffe9b8, { mat: 'lamp' })); O(x, y + h + 0.5, z, 0.42, 0.08, 0.24, 6, deco(P.green2)); };
  const suitcase = (x, z, deg, col, s = 1, y = 0) => { const p = thing(x, y, z, deg); p(0, 0, 0, 0.8 * s, 0.6 * s, 0.32 * s, deco(col)); p(0, 0.6 * s, 0, 0.26 * s, 0.09, 0.07, deco(P.dark)); for (const u of [-0.24, 0.24]) p(u * s, -0.03, 0, 0.07, 0.6 * s + 0.05, 0.32 * s + 0.04, deco(P.wood2)); };
  const plant = (x0, z0, x1, z1, h = 0.7, grow = 1.2, y = 0) => { B(x0, y, z0, x1, y + h, z1, paint(P.stone)); const a = 0.15, t = y + h + grow; hull([[x0 + a, y + h - 0.05, z0 + a], [x1 - a, y + h - 0.05, z0 + a], [x1 - a, y + h - 0.05, z1 - a], [x0 + a, y + h - 0.05, z1 - a], [x0 + 0.4, t, z0 + 0.4], [x1 - 0.4, t, z0 + 0.4], [x1 - 0.4, t, z1 - 0.4], [x0 + 0.4, t, z1 - 0.4]], { mat: 'grass', col: P.leaf, foot: 'sand', cell: 1.8, ...(1 ? { decor: true, thin: true } : {}) }); };
  const pillar = (x, z, a, b, h = 3.1, y = 0) => { O(x, y, z, 0.85, 0.85, h, 10, paint(P.cream, { cell: 2 })); O(x, y + h, z, 1.02, 0.94, 0.22, 10, deco(P.green)); O(x, y + h + 0.22, z, 0.8, 0.1, 0.5, 10, deco(P.green)); for (const [i, w] of [0, 90, 180, -90].entries()) { const q = w * Math.PI / 180, X1 = x + Math.sin(q) * 0.86, Z1 = z + Math.cos(q) * 0.86; R(X1, y + 0.7 + (i % 2) * 0.3, Z1, 0.7, 1.5, 0.03, w, deco([P.red, P.navy, P.red2, P.green][i])); text(i % 2 ? b : a, x + Math.sin(q) * 0.9, y + 1.5 + (i % 2) * 0.3, z + Math.cos(q) * 0.9, w, 0.68, 0.44, '#f6f4ec'); } };
  // Bahnhofsuhr, zeigt immer 17:42
  const uhr = (x, y, z, yaw, r, all = true) => { const a = yaw * Math.PI / 180, nx = Math.sin(a), nz = Math.cos(a), at = (w, q, d) => [x + nz * Math.sin(w) * q + nx * d, y + Math.cos(w) * q, z - nx * Math.sin(w) * q + nz * d];
    disc(x, y, z, yaw, r * 1.1, -0.04, 0.05, { col: P.dark, cell: 9 }); disc(x, y, z, yaw, r, 0.05, 0.08, { col: 0xf4efe0, cell: 9 });
    const T = { decor: true, thin: true, cell: 9, mat: 'plain' }; for (let i = 0; i < 12; i += all ? 1 : 3) { const w = i / 12 * 6.28319; beam(at(w, r * (i % 3 ? 0.84 : 0.74), 0.095), at(w, r * 0.94, 0.095), r * (i % 3 ? 0.05 : 0.09), 0.03, { ...T, col: P.dark }); }
    const h = (17 + 42 / 60) / 12 * 6.28319, m = 42 / 60 * 6.28319; beam(at(h, -r * 0.12, 0.12), at(h, r * 0.5, 0.12), r * 0.11, 0.03, { ...T, col: P.dark }); beam(at(m, -r * 0.16, 0.15), at(m, r * 0.8, 0.15), r * 0.08, 0.03, { ...T, col: P.red }); };
  const gleis = (x, z, n, y = 3.1) => { B(x - 0.06, y, z - 0.75, x + 0.06, y + 0.75, z + 0.75, deco(P.navy)); for (const s of [1, -1]) text('GLEIS ' + n, x + s * 0.07, y + 0.38, z, s * 90, 1.4, 0.55, '#f6f4ec'); beam([x, y + 0.75, z], [x, y + 1.3, z], 0.05, 0.05, deco(P.dark)); };

  /* --- Gleis 1: Dampflok „Emma“ mit Tender, davor die Gepäckkarren für die Siegerehrung */
  { const z = -15.8, wheel = (x, r, s, col = P.red) => { const a = z + s * 1.72, c = z + s * 1.8; drum('z', Math.min(a, a + s * 0.12), Math.max(a, a + s * 0.12), x, BED + 0.17 + r, r, r > 0.6 ? 14 : 9, r > 0.6 ? iron(P.black, { cell: 3 }) : deco(P.black)); drum('z', Math.min(c, c + s * 0.06), Math.max(c, c + s * 0.06), x, BED + 0.17 + r, r * 0.84, r > 0.6 ? 14 : 9, deco(col)); if (r > 0.6) drum('z', Math.min(c, c + s * 0.12), Math.max(c, c + s * 0.12), x, BED + 0.17 + r, r * 0.3, 8, deco(P.dark)); };
    B(-18.6, -0.3, -17.5, -7.4, 0.15, -14.1, iron(0x343d46)); B(-18.63, 0.03, -17.54, -7.36, 0.13, -14.06, deco(P.red));
    for (const s of [-1, 1]) { for (const x of [-16.6, -14.55, -12.5]) wheel(x, 0.95, s); for (const x of [-10.6, -7.9]) wheel(x, 0.45, s); beam([-17, 0.07, z + s * 1.94], [-12, 0.07, z + s * 1.94], 0.07, 0.17, deco(P.steel)); beam([-12, 0.07, z + s * 1.94], [-9.5, 0.02, z + s * 1.94], 0.05, 0.09, deco(P.steel)); B(-9.9, -0.4, z + s * 1.6 - 0.34, -8.5, 0.4, z + s * 1.6 + 0.34, deco(P.dark)); }
    drum('x', -17, -8.6, z, 1.4, 1.2, 12, iron(0x5d7083, { cell: 1.6 })); drum('x', -8.6, -7.7, z, 1.4, 1.26, 12, iron(0x4c5a69, { cell: 2 })); for (const x of [-15.2, -13, -10.8]) drum('x', x, x + 0.14, z, 1.4, 1.235, 12, deco(P.yellow)); drum('x', -7.7, -7.62, z, 1.4, 1.0, 12, deco(P.dark)); drum('x', -7.62, -7.54, z, 1.4, 0.3, 8, deco(P.yellow)); beam([-7.56, 1.4, z - 0.85], [-7.56, 1.4, z + 0.85], 0.07, 0.07, deco(P.steel)); text('42', -7.6, 1.95, z, 90, 0.8, 0.5, '#ffc52e');
    O(-9.1, 2.5, z, 0.34, 0.3, 1.0, 10, iron(0x4c5a69, { cell: 2 })); O(-9.1, 3.5, z, 0.42, 0.58, 0.5, 10, iron(MOVE.hook, { cell: 2 })); O(-9.1, 4, z, 0.44, 0.44, 0.03, 10, deco(P.black)); O(-12, 2.5, z, 0.46, 0.4, 0.42, 10, iron(P.yellow, { cell: 2 })); O(-12, 2.92, z, 0.4, 0.14, 0.24, 10, deco(P.yellow)); O(-14.4, 2.5, z, 0.42, 0.36, 0.4, 10, iron(P.red, { cell: 2 }));
    B(-19.6, 0.15, -17.4, -17, 3.25, -14.2, iron(P.green)); B(-19.95, 3.25, -17.6, -16.7, 3.45, -14, iron(P.dark)); for (const s of [-1, 1]) { const a = s < 0 ? -17.44 : -14.2; B(-18.9, 1.7, a, -17.5, 2.7, a + 0.04, deco(P.navy, { mat: 'glass' })); B(-19.55, 1.35, a, -17.05, 1.45, a + 0.05, deco(P.yellow)); text('EMMA', -18.3, 0.8, s < 0 ? -17.43 : -14.17, s < 0 ? 180 : 0, 2, 0.7, '#ffc52e'); }
    B(-25.8, -0.3, -17.4, -20.1, 1.7, -14.2, iron(P.green)); B(-25.84, 1.3, -17.44, -20.06, 1.42, -14.16, deco(P.yellow)); hull([[-25.5, 1.6, -17.1], [-20.4, 1.6, -17.1], [-20.4, 1.6, -14.5], [-25.5, 1.6, -14.5], [-24.6, 2.35, -16.4], [-21.4, 2.5, -16.2], [-21.8, 2.45, -15.2], [-24.3, 2.3, -15.3]], { mat: 'rock', col: P.coal, cell: 1.8 }); B(-20.1, -0.2, -16.4, -19.6, 0.1, -15.2, deco(P.dark)); for (const s of [-1, 1]) for (const x of [-24.6, -22.9, -21.2]) wheel(x, 0.5, s, P.dark); text('EMMA', -23, 0.75, -14.17, 0, 4.4, 0.6, '#f6f4ec');
    hull([[-7.4, -0.75, -17.2], [-7.4, -0.75, -14.4], [-6.4, -0.75, -16.6], [-6.4, -0.75, -15], [-7.4, 0, -17], [-7.4, 0, -14.6]], iron(P.red, { cell: 2 })); for (const s of [-0.85, 0.85]) { drum('x', -7.4, -7, z + s, 0.12, 0.13, 8, deco(P.dark)); drum('x', -7, -6.9, z + s, 0.12, 0.27, 8, deco(P.steel)); O(-7.3, 0.4, z + s * 1.2, 0.17, 0.17, 0.3, 8, deco(0xffe9b8, { mat: 'lamp' })); }
    for (const [x, y, q, r] of [[-9.2, 4.9, 0, 0.5], [-9.8, 5.9, 0.2, 0.75], [-10.9, 7, -0.1, 1.0], [-12.4, 8.2, 0.3, 1.25], [-14.4, 9.3, 0, 1.45]]) blob(x, y, z + q, r, r * 0.8, r, deco(0xf6f1e8, { thin: true, cell: 9 })); // Dampf
    B(-4.6, BED + 0.35, -16.7, -2.6, 0.1, -14.9, wood(P.wood)); for (const x of [-4.2, -3]) for (const s of [-1, 1]) drum('z', z + s * 0.95 - 0.06, z + s * 0.95 + 0.06, x, BED + 0.27, 0.27, 8, deco(P.black)); beam([-4.6, 0.05, -15.8], [-5.3, 1.0, -15.8], 0.08, 0.08, deco(P.red)); suitcase(-4.9, -17.5, 20, P.yellow, 1, BED); suitcase(-5.4, -14.1, -30, P.blue, 1.1, BED); }

  /* --- Gleis 2: roter Zug: Streifen, Fensterrahmen, Dachgeräte zum Hüpfen */
  for (const [a, b] of [[-34, -14.4], [-13.6, 6]]) for (const [z, s] of [[Z0, -1], [Z1, 1]]) {
    const q = (y0, y1, x0, x1, c, d = 0.03) => B(x0, y0, s < 0 ? z - d : z, x1, y1, s < 0 ? z : z + d, deco(c)); q(2.62, 2.8, a, b, P.white); q(0.72, 0.9, a + 4.6, b - 4.6, P.white); for (const x of [a + 4.6, b - 5.55]) q(0.03, 0.72, x, x + 0.95, P.red2);
    for (const x of [a + 2, b - 4.6]) { q(0.03, 2.55, x - 0.1, x, P.yellow, 0.05); q(0.03, 2.55, x + 2.6, x + 2.7, P.yellow, 0.05); }
    text('VERSPÄTUNG: JA', (a + b) / 2, 0.38, z + s * 0.01, s < 0 ? 180 : 0, 6, 0.52, '#f6f4ec');
    for (let x = a + 6.2; x < b - 6; x += 2.2) { const v = s < 0 ? Z0 + 0.45 : Z1 - 0.45; B(x, 0.03, v - 0.26, x + 0.5, 0.5, v + 0.26, deco(P.blue)); B(x + 0.42, 0.5, v - 0.26, x + 0.54, 1.15, v + 0.26, deco(P.blue)); } }
  for (const x of [-30, -23.5, -17, -9.5, -2]) { B(x - 1.1, 3.3, -4.9, x + 1.1, 3.95, -2.9, iron(P.orange)); B(x - 0.8, 3.95, -4.7, x + 0.8, 4.0, -3.1, deco(P.dark, { mat: 'grate' })); }
  B(10.05, 1.02, Z0 + 0.6, 10.1, 1.1, Z1 - 0.6, deco(P.white)); hull([[7.1, 2.98, -5], [7.1, 2.98, -2.75], [9, 1.55, -4.95], [9, 1.55, -2.8], [7.1, 2.9, -5], [7.1, 2.9, -2.75], [9, 1.47, -4.95], [9, 1.47, -2.8]], deco(P.navy, { thin: true, mat: 'glass' })); for (const v of [-4.6, -3.1]) O(10.45, 0.12, v, 0.2, 0.16, 0.12, 8, deco(0xffe9b8, { mat: 'lamp' }));
  for (const x of [-24.2, -3.8]) { B(x - 5, 2.9, -4, x + 5, 2.95, -3.75, { ...deco(0xfff1d0, { thin: true, mat: 'neon' }) }); k.lamps.push({ x: x - 3, y: 2.8, z: -3.9, col: 0xffe6bd, power: 3, reach: 8 }, { x: x + 3, y: 2.8, z: -3.9, col: 0xffe6bd, power: 3, reach: 8 }); }

  /* --- Gleis 3 und Güterhof: Wagen */
  const axles = (x0, x1, z) => { for (const x of [x0 + 1.4, x1 - 1.4]) for (const s of [-1, 1]) drum('z', z + s * 0.8 - 0.08, z + s * 0.8 + 0.08, x, BED + 0.62, 0.45, 8, deco(P.dark)); for (const [x, d] of [[x0, -1], [x1, 1]]) for (const s of [-0.75, 0.75]) drum('x', Math.min(x, x + d * 0.35), Math.max(x, x + d * 0.35), z + s, -0.1, 0.18, 8, deco(P.black)); };
  const flat = (x0, x1, z, col) => { B(x0, -0.3, z - 1.4, x1, 0, z + 1.4, wood(P.wood2)); B(x0 - 0.02, -0.28, z - 1.43, x1 + 0.02, -0.1, z + 1.43, deco(col)); axles(x0, x1, z); };
  const open = (x0, x1, z, col, fill) => { B(x0, -0.3, z - 1.4, x1, 1.25, z + 1.4, iron(col)); for (let x = x0 + 0.1; x < x1; x += (x1 - x0 - 0.3) / 5) for (const s of [-1, 1]) B(x, -0.25, z + s * 1.45 - 0.055, x + 0.11, 1.3, z + s * 1.45 + 0.055, deco(P.dark)); hull([[x0 + 0.25, 1.2, z - 1.2], [x1 - 0.25, 1.2, z - 1.2], [x1 - 0.25, 1.2, z + 1.2], [x0 + 0.25, 1.2, z + 1.2], [x0 + 1.6, 1.75, z - 0.6], [x1 - 1.6, 1.8, z - 0.5], [x1 - 1.8, 1.75, z + 0.6], [x0 + 1.5, 1.8, z + 0.5]], { mat: 'rock', col: fill, foot: 'sand', cell: 1.8 }); axles(x0, x1, z); };
  flat(-31, -20, 1.2, P.rust); for (const [v, y] of [[-0.95, 0.5], [0, 0.5], [0.95, 0.5], [-0.48, 1.32], [0.48, 1.32]]) { drum('x', -30.6, -20.4, 1.2 + v, y, 0.5, 8, deco(0x8a5f3a, { mat: 'bark' })); for (const x of [-30.62, -20.4]) drum('x', x, x + 0.02, 1.2 + v, y, 0.4, 8, deco(0xd9b27a)); } X('x', -30.55, -20.45, [[-0.2, 0.02], [2.6, 0.02], [2.6, 0.75], [1.95, 1.75], [0.45, 1.75], [-0.2, 0.75]], { foot: 'wood' }).clip = true; for (const x of [-28.6, -22.4]) for (const s of [-1, 1]) B(x - 0.07, 0, 1.2 + s * 1.44 - 0.05, x + 0.07, 1.9, 1.2 + s * 1.44 + 0.05, deco(P.dark));
  B(-17, -0.3, -0.1, -6, 0, 2.5, iron(P.dark)); axles(-17, -6, 1.2); drum('x', -16.6, -6.4, 1.2, 1.3, 1.25, 12, iron(P.cream)); for (const x of [-15.2, -7.9]) drum('x', x, x + 0.2, 1.2, 1.3, 1.29, 12, deco(P.red)); O(-11.5, 2.45, 1.2, 0.6, 0.55, 0.35, 10, iron(P.red)); for (const s of [-1, 1]) text('KAKAO. HEISS.', -11.5, 1.32, 1.2 + s * 1.215, s > 0 ? 0 : 180, 5, 0.8, '#8f1f18');
  open(-22, -12.4, 13, P.rust, P.coal); flat(-11, -1, 13, P.blue); open(10, 19.6, 13, P.green, 0xb98a55);
  for (const x of [-9.2, -6, -2.8]) { drum('z', 11.93, 14.07, x, 0.96, 0.96, 8, { foot: 'wood' }).clip = true; drum('z', 11.9, 12.05, x, 0.98, 0.98, 12, deco(P.wood, { mat: 'wood' })); drum('z', 13.95, 14.1, x, 0.98, 0.98, 12, deco(P.wood, { mat: 'wood' })); drum('z', 12.05, 13.95, x, 0.98, 0.74, 12, deco(x < -5 && x > -7 ? P.red : P.black)); }
  // Postwagen als Deckung am Vorplatz
  B(21.4, -0.3, 11.6, 31, 2.78, 14.4, iron(P.yellow)); hull([[21.2, 2.7, 11.4], [31.2, 2.7, 11.4], [31.2, 2.7, 14.6], [21.2, 2.7, 14.6], [21.2, 3.05, 12.4], [31.2, 3.05, 12.4], [31.2, 3.05, 13.6], [21.2, 3.05, 13.6]], deco(P.dark)); axles(21.4, 31, 13); for (const s of [-1, 1]) { B(25, 0, 13 + s * 1.42 - 0.03, 27.4, 2.4, 13 + s * 1.42 + 0.03, deco(P.navy)); text('EILPOST', 23.2, 1.5, 13 + s * 1.41, s > 0 ? 0 : 180, 3, 0.8, '#1d2b3a'); text('(LANGSAM)', 29.2, 1.5, 13 + s * 1.41, s > 0 ? 0 : 180, 3, 0.6, '#1d2b3a'); }

  /* --- Bahnsteige: Treppenbrüstungen, Wartehalle, Kiosk, Schilder */
  const para = (x0, z0, x1, z1, h = 1.05) => { B(x0, 0, z0, x1, h, z1, bricks()); B(x0 - 0.05, h, z0 - 0.05, x1 + 0.05, h + 0.1, z1 + 0.05, deco(P.cream)); };
  para(9.4, -11.5, 16.3, -11.2); para(9.4, -8.6, 16.3, -8.3); para(9.4, -11.2, 9.7, -8.6, 2.2); para(-6.7, 5.5, 0.2, 5.8); para(-6.7, 8.4, 0.2, 8.7); para(-0.1, 5.8, 0.2, 8.4, 2.2);
  para(24, -23.3, 31, -23); para(24, -19.6, 31, -19.3); para(23.7, -23.3, 24, -19.3, 2.2);
  for (const [x, z, w] of [[9.72, -9.9, 90], [-0.12, 7.1, -90], [24.02, -21.3, 90]]) { B(Math.min(x, x + Math.sign(w) * 0.04), 1.2, z - 1.1, Math.max(x, x + Math.sign(w) * 0.04), 2.05, z + 1.1, deco(P.navy)); text('UNTERFÜHRUNG', x + Math.sign(w) * 0.05, 1.62, z, w, 2.1, 0.45, '#f6f4ec'); }
  // Wartehalle auf Bahnsteig 2: Glas mit drei Türen
  { const W2 = iron(P.green, { cell: 2 }); for (const [x, z] of [[-29.8, -12.2], [-23.2, -12.2], [-29.8, -7.4], [-23.2, -7.4]]) B(x - 0.14, 0, z - 0.14, x + 0.14, 2.7, z + 0.14, iron(P.green)); B(-30.1, 2.7, -12.5, -22.9, 2.95, -7.1, W2); wall('x', -12.25, 0.1, -29.7, -23.3, 0, 2.7, [[-27.6, -25.2, 0, 2.7]], { mat: 'glass', col: 0x9fc4c0, foot: 'metal', cell: 2 }); wall('x', -7.45, 0.1, -29.7, -23.3, 0, 2.7, [[-27.6, -25.2, 0, 2.7]], { mat: 'glass', col: 0x9fc4c0, foot: 'metal', cell: 2 }); B(-23.25, 0, -12.1, -23.15, 2.7, -7.5, { mat: 'glass', col: 0x9fc4c0, foot: 'metal', cell: 2 }); bench(-28.4, -11.6, 0, P.wood, 0, false); bench(-24.6, -8.1, 180, P.wood, 0, false); text('BITTE WARTEN', -26.4, 2.83, -7.08, 0, 4, 0.24, '#f6f4ec'); text('BITTE WARTEN', -26.4, 2.83, -12.52, 180, 5, 0.24, '#f6f4ec'); }
  // Zeitungskiosk auf Bahnsteig 2, Imbiss auf Bahnsteig 3
  const kiosk = (x0, z0, x1, z1, col, name, h = 2.6) => { B(x0, 0, z0, x1, h, z1, paint(col)); B(x0 - 0.35, h, z0 - 0.35, x1 + 0.35, h + 0.2, z1 + 0.35, deco(P.cream)); for (const [z, s] of [[z0, -1], [z1, 1]]) { B(x0 + 0.3, 1, s < 0 ? z - 0.04 : z, x1 - 0.3, 2, s < 0 ? z : z + 0.04, deco(P.dark)); B(x0 + 0.2, 0.86, s < 0 ? z - 0.3 : z, x1 - 0.2, 0.96, s < 0 ? z : z + 0.3, deco(P.white)); hull([[x0 + 0.1, 2.5, z], [x1 - 0.1, 2.5, z], [x0 + 0.1, 2.42, z], [x1 - 0.1, 2.42, z], [x0 + 0.1, 2.15, z + s * 0.95], [x1 - 0.1, 2.15, z + s * 0.95], [x0 + 0.1, 2.08, z + s * 0.95], [x1 - 0.1, 2.08, z + s * 0.95]], deco(P.red, { mat: 'stripes' })); text(name, (x0 + x1) / 2, h + 0.1, z + s * 0.365, s > 0 ? 0 : 180, (x1 - x0) * 0.9, 0.24, '#8f1f18'); for (let i = 0; i < 5; i++) B(x0 + 0.5 + i * (x1 - x0 - 1.3) / 4, 1.1 + (i % 2) * 0.35, s < 0 ? z - 0.07 : z + 0.04, x0 + 0.85 + i * (x1 - x0 - 1.3) / 4, 1.5 + (i % 2) * 0.35, s < 0 ? z - 0.04 : z + 0.07, deco([P.yellow, P.red, P.white, P.blue, P.orange][i])); } };
  kiosk(-19.2, -12, -15.6, -9.9, P.green, 'ZEITUNG: ALT'); kiosk(10.6, 5, 14.6, 7.4, P.yellow, 'WURST'); kiosk(-21, 5, -16.4, 7.6, P.blue, 'FUNDBÜRO: LEER');
  pillar(4, -20.4, 'KOMMT', 'GLEICH'); pillar(-31, 7.2, 'ZUG?', 'NÖ.'); pillar(20.4, 8.4, 'ZUG?', 'NÖ.'); pillar(21, -14.2, 'KOMMT', 'GLEICH');
  for (const [x, z, n] of [[-20, -19.6, 1], [0, -19.6, 1], [14, -19.6, 1], [-10, -7, 2], [6, -12.6, 2], [18, -7, 2]]) gleis(x, z, n, 3); for (const [x, z] of [[-10, 9.6], [4.6, 9.6], [18, 9.6]]) { B(x - 0.055, 0, z - 0.055, x + 0.055, 3.75, z + 0.055, deco(P.green2)); gleis(x, z, 3, 3); }
  for (const [x, z, d] of [[-6, -12.8, 0], [2, -6.4, 180], [-12, 9.8, 180], [4, 4.4, 0], [22, 1.6, -90], [-14.6, -24.4, 0], [13.8, -24.4, 0]]) bench(x, z, d); for (const [x, z] of [[-4.2, -12.8], [-13.6, 9.8], [22, 3.4], [-31.2, -20.6], [11.4, -24.4]]) bin(x, z);
  for (const [x, z, d, c, s] of [[-8.4, -12.6, 15, P.red, 1], [-8.9, -12.1, 70, P.blue, 0.8], [0.4, -6.6, -20, P.green, 1.1], [21.7, -1.2, 80, P.yellow, 1], [-11, 9.4, 10, P.red, 0.9]]) suitcase(x, z, d, c, s);
  // Gepäckstapel als Deckung
  for (const [x, y, z, a, b, c, d, col] of [[-10.6, 0, -22.4, 2.6, 1.15, 1.7, 8, P.wood2], [-10.8, 1.15, -22.3, 1.5, 0.8, 1.1, -14, P.red], [-37, 0, -8, 2.2, 1.2, 2.2, 20, P.wood], [-36.8, 1.2, -8, 1.3, 1, 1.3, -8, P.blue], [6, 0, -7, 2, 1.2, 1.4, 12, P.wood2]]) R(x, y, z, a, b, c, d, wood(col, { mat: col === P.red || col === P.blue ? 'plain' : 'wood' }));
  // Große Anzeigetafel am Querbahnsteig: hält den Blick vom Vorplatz auf die Gleise auf
  const tafel = (x, y, z, w, h, deg, rows) => { const p = thing(x, y, z, deg); p(0, 0, 0, w, h, 0.4, iron(P.navy, { cell: 2 })); p(0, h, 0, w + 0.3, 0.16, 0.6, deco(P.green)); rows.forEach((t, i) => { const n = rows.length, v = h - (i + 0.5) * h / n; p(0, v - h / n * 0.4, 0.2, w * 0.96, h / n * 0.8, 0.03, deco(P.black)); const c = p.pt(0, v, 0.24); text(t, c[0], c[1], c[2], deg, w * 0.92, h / n * 0.62, i ? '#ffd35a' : '#f6f4ec'); }); };
  tafel(21.6, 1, 4.2, 7, 3.4, 90, ['ABFAHRT 17:42', 'HOPSEN +240 MIN', 'SPRINGE FÄLLT AUS', 'GRUND: HÜPFER IM GLEIS']); for (const z of [1.2, 7.2]) B(21.45, 0, z - 0.12, 21.75, 1, z + 0.12, iron(P.green2)); B(21.42, 1.2, 0.9, 21.44, 4.2, 7.5, deco(P.red2)); text('BITTE NICHT', 21.39, 3.3, 4.2, -90, 6, 0.9, '#f6f4ec'); text('EINSTEIGEN', 21.39, 2.2, 4.2, -90, 6, 0.9, '#f6f4ec');

  /* --- Empfangsgebäude außen: Gesimse, Fenster, Name */
  const trim = (x0, z0, x1, z1, y, h = 0.3) => B(x0, y, z0, x1, y + h, z1, deco(P.cream));
  trim(-25.2, -25, -10.4, -24.94, 3.3); trim(10.4, -25, 20, -24.94, 3.3); trim(20, -39.4, 20.06, -25, 3.6); trim(-10.8, -24.96, 10.8, -24.6, 8.6, 0.4); trim(-10.75, -39.4, -10.4, -25, 8.6, 0.4); trim(10.4, -39.4, 10.75, -25, 8.6, 0.4); trim(-25.2, -25, 20, -24.92, 0, 0.5);
  for (const [a, b, h, t] of [[-8.6, -5.2, 3.4, ''], [-1.7, 1.7, 3.4, ''], [5.2, 8.6, 3.4, ''], [-23.6, -20.4, 3, ''], [-13.8, -11.2, 3, ''], [12.2, 15.4, 3, '']]) { for (const x of [a - 0.11, b]) B(x, 0, -25, x + 0.11, h, -24.9, deco(P.cream)); B(a - 0.22, h, -25, b + 0.22, h + 0.22, -24.88, deco(P.cream)); void t; }
  B(-9.5, 9.35, -25.3, 9.5, 11.5, -25.05, iron(P.navy, { cell: 2 })); B(-9.7, 11.5, -25.4, 9.7, 11.68, -24.95, deco(P.cream)); text('BAD HÜPFINGEN HBF', 0, 10.42, -25.05, 0, 18, 1.5, '#ffd35a', true);
  for (const x of [-8.4, -4.2, 0, 4.2, 8.4]) beam([x, 9.35, -27], [x, 11, -25.3], 0.12, 0.12, deco(P.steel));
  const win = (axis, at, s, u, y, w, h) => { const b = (u0, u1, y0, y1, d, o) => (axis === 'x' ? B(u0, y0, Math.min(at, at + s * d), u1, y1, Math.max(at, at + s * d), o) : B(Math.min(at, at + s * d), y0, u0, Math.max(at, at + s * d), y1, u1, o)); b(u - w / 2 - 0.15, u + w / 2 + 0.15, y - 0.15, y + h + 0.15, 0.06, deco(P.cream)); b(u - w / 2, u + w / 2, y, y + h, 0.09, deco(P.navy, { mat: 'glass' })); };
  for (const z of [-36.5, -28.2]) win('z', 20, 1, z, 1.2, 1.8, 1.6); for (const z of [-33, -29]) { win('z', 10.4, 1, z, 5.2, 1.7, 2.4); win('z', -10.4, -1, z, 5.2, 1.7, 2.4); }
  text('BÄCKEREI KRÜMEL', -17, 3.72, -24.95, 0, 6, 0.55, '#f6f4ec'); text('WARTESAAL', 17.6, 3.72, -24.95, 0, 4, 0.55, '#f6f4ec'); B(20, 3.72, -33.6, 20.05, 4.3, -30.2, deco(P.navy)); text('WARTESAAL', 20.06, 4.0, -31.9, 90, 3, 0.4, '#f6f4ec');
  // Uhrturm: Ecksteine, Uhren, Glocke, Schachtwände
  for (const [x, z] of [[-32, -25], [-25.2, -25], [-32, -31.8], [-25.2, -31.8]]) for (let i = 0; i < 8; i++) { const w = i % 2 ? 0.5 : 0.36; B(x - w * (x < -30 ? 0.1 : 1) + (x < -30 ? -0.02 : 0.02), 0.2 + i * 2, z - w * (z > -28 ? 1 : 0.1) + (z > -28 ? 0.04 : -0.02), x + w * (x < -30 ? 1 : 0.1) + (x < -30 ? -0.02 : 0.02), 1.4 + i * 2, z + w * (z > -28 ? 0.1 : 1) + (z > -28 ? 0.04 : -0.02), deco(P.cream)); }
  uhr(-28.6, 13.1, -24.98, 0, 2.2); uhr(-25.18, 13.1, -28.4, 90, 2.2); uhr(-28.6, 13.1, -31.82, 180, 2.2, false); uhr(-32.02, 13.1, -28.4, -90, 2.2, false);
  B(-32.3, 10, -32.1, -24.9, 10.3, -31.8, deco(P.cream)); B(-32.3, 10, -25, -24.9, 10.3, -24.7, deco(P.cream)); B(-32.3, 10, -31.8, -32, 10.3, -25, deco(P.cream)); B(-25.2, 10, -31.8, -24.9, 10.3, -25, deco(P.cream));
  for (const [x, s] of [[-30.4, 1], [-26.8, -1]]) { const b = (y0, y1, z0 = -31.1, z1 = -25.7) => B(Math.min(x, x + s * 0.03), y0, z0, Math.max(x, x + s * 0.03), y1, z1, deco(MOVE.shaft, { cell: 2 })); if (s > 0) b(0.3, 15.8); else { b(0.3, 4.3); b(7.5, 15.8); b(4.4, 7.4, -31.1, -30); } }
  O(-28.6, 18.1, -28.4, 0.95, 0.5, 1.1, 10, deco(P.yellow)); O(-28.6, 19.2, -28.4, 0.5, 0.15, 0.3, 10, deco(P.yellow)); O(-28.6, 17.8, -28.4, 0.18, 0.18, 0.4, 8, deco(P.dark)); B(-31.4, 19.6, -28.6, -25.8, 19.9, -28.2, deco(P.wood2, { mat: 'wood' })); O(-28.6, 27.2, -28.4, 0.14, 0.05, 1.6, 6, iron(P.yellow, { cell: 3 })); hookMark(-28.6, 29, -28.4, 0.6);
  for (const [a, b] of [[[-33.3, 16.5, -33.1], [-23.9, 16.5, -33.1]], [[-33.3, 16.5, -33.1], [-33.3, 16.5, -23.7]]]) rail(a, b);
  text('WALLJUMP: JA', -28.6, 3.5, -24.95, 0, 2.8, 0.42, '#1f4a37'); text('LIFT: NEIN', -28.6, 4.05, -24.95, 0, 2.6, 0.42, '#8f1f18');
  // Dächer: Hüpfkästen, Schornsteine, Tauben-Schild, Platte aufs Glasdach
  for (const [x, y, z] of [[16.4, 4.4, -28], [-12.8, 4.4, -28.2], [-17.3, 4.4, -28.2], [5.6, 9.35, -36.4], [5.6, 9.35, -30]]) { B(x - 1.1, y, z - 0.9, x + 1.1, y + 0.75, z + 0.9, paint(P.orange, { foot: 'metal' })); B(x - 0.9, y + 0.75, z - 0.7, x + 0.9, y + 0.8, z + 0.7, deco(P.dark, { mat: 'grate' })); }
  for (const [x, y, z, h] of [[-13, 4.4, -37.6, 3.4], [13.4, 4.4, -37.6, 3.4], [-9, 9.35, -38, 2.8], [9, 9.35, -38, 2.8]]) { B(x - 0.55, y, z - 0.55, x + 0.55, y + h, z + 0.55, bricks()); B(x - 0.7, y + h, z - 0.7, x + 0.7, y + h + 0.25, z + 0.7, deco(P.cream)); for (const s of [-0.25, 0.25]) O(x + s, y + h + 0.25, z, 0.16, 0.13, 0.5, 8, deco(P.rust)); }
  k.pad(-20.4, 4.4, -29.4, 11.6, [-12, 14.4, -14.6]); B(-21.9, 4.4, -30.9, -18.9, 4.42, -27.9, deco(P.dark, { thin: true }));
  sign(-17.6, -39.05, 0, 4.2, 1, ['TAUBEN FÜTTERN', 'VERBOTEN'], { y: 1.1, y0: 4.4, col: P.cream, ink: '#1f4a37', both: false });
  rail([10.8, 4.4, -24.8], [20, 4.4, -24.8], 0.5); rail([22.5, 4.4, -38.8], [22.5, 4.4, -34.5]);

  // Leuchtbalken: billiger als hängende Lampen
  const glow = (x, y, z, power, reach, l = 1.6, col = 0xffdcae) => { B(x - l / 2, y, z - 0.12, x + l / 2, y + 0.1, z + 0.12, deco(col, { thin: true, mat: 'neon' })); k.lamps.push({ x, y: y - 0.15, z, col, power, reach }); };
  for (const x of [-20, -8, 4, 15]) glow(x, 4, -23, 6, 12);
  for (const x of [-34, -24, -14, -4, 6, 18]) glow(x, 5.2, -9.23, 6.5, 13, 1);
  /* --- Schalterhalle innen: Tafel, Schalter, Geländer, Licht */
  tafel(-2.4, 5.1, -35.6, 9.6, 3.5, 0, ['ABFAHRT 17:42', 'HOPSEN +240 MIN', 'SPRINGE FÄLLT AUS', 'HEUTE UMGEKEHRTE', 'WAGENREIHUNG', 'UND SCHWERKRAFT']);
  B(-6.4, 0, -37.6, 0.6, 1.1, -36.9, wood(P.wood2)); B(-6.5, 1.1, -37.7, 0.7, 1.2, -36.8, deco(P.cream)); for (const x of [-5.2, -2.9, -0.6]) { B(x - 0.9, 1.2, -37.4, x + 0.9, 2.4, -37.34, deco(P.navy, { mat: 'glass' })); B(x - 1, 2.4, -37.45, x + 1, 2.8, -37.3, deco(P.green)); text(x < -4 ? 'ZU' : x < -2 ? 'AUCH ZU' : 'PAUSE', x, 2.6, -37.29, 0, 1.6, 0.3, '#f6f4ec'); }
  for (const [x, z] of [[-9.6, -26.4], [9.4, -31.4]]) { B(x - 0.4, 0, z - 0.45, x + 0.4, 1.9, z + 0.45, iron(P.red)); B(x + (x < 0 ? 0.4 : -0.43), 0.95, z - 0.32, x + (x < 0 ? 0.43 : -0.4), 1.6, z + 0.32, deco(0x7fd6ff, { mat: 'neon' })); }
  rail([4.2, 0, -30], [7.6, 0, -30]); rail([1.9, 0, -36.3], [1.9, 0, -30.1]); rail([1.9, 0, -30], [4.2, 0, -30]); rail([-7.4, 4.4, -35.95], [9.9, 4.4, -35.95]);
  for (const [x, z] of [[-6, -29], [0, -29], [6.6, -28], [-2, -34], [8.8, -34]]) lamp(x, 6.6, z, { power: 9, reach: 15, col: 0xffdcae, cable: 2.3 }); for (const x of [-7, 0, 7]) lamp(x, 3.5, -37.6, { power: 4, reach: 9, cable: 0.5 });
  for (let i = 0; i < 6; i++) line(-9 + i * 0.001, -29.5 + i * 0.6, -8.999 + i * 0.001, -29.4 + i * 0.6, P.white); // Taubenspuren
  /* --- Bäckerei und Schließfächer */
  B(-24.6, 0, -30.6, -19, 1.05, -29.7, wood(P.wood)); B(-24.7, 1.05, -30.7, -18.9, 1.14, -29.6, deco(P.cream)); B(-24.4, 1.14, -30.5, -20.8, 1.7, -30.1, deco(0x9fc4c0, { mat: 'glass' })); for (let i = 0; i < 6; i++) blob(-19.9 + (i % 3) * 0.32, 1.24 + Math.floor(i / 3) * 0.18, -30.1, 0.2, 0.12, 0.14, deco(0xb9783a, { cell: 9 }));
  B(-24.7, 0, -38.9, -18, 2.3, -38.2, wood(P.wood2)); for (let i = 0; i < 9; i++) blob(-24.2 + i * 0.72, 1.35 + (i % 2) * 0.62, -38.05, 0.27, 0.16, 0.2, deco(i % 3 ? 0xb9783a : 0xd9a55c, { cell: 9 })); B(-24.6, 2.5, -38.95, -18.1, 3.4, -38.9, deco(P.red2)); text('BREZELN: ALT', -21.3, 2.95, -38.89, 0, 6, 0.62, '#f6f4ec');
  { const wall2 = (x0, z0, x1, z1, s, y = 0, h = 2.1) => { B(x0, y, z0, x1, y + h, z1, iron(P.steel)); const L = z1 - z0, n = Math.round(L / 0.95), xf = s > 0 ? x1 : x0; for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) { const a = z0 + i * L / n + 0.03, b = z0 + (i + 1) * L / n - 0.03, u = y + 0.08 + j * (h - 0.1) / 3; B(Math.min(xf, xf + s * 0.03), u, a, Math.max(xf, xf + s * 0.03), u + (h - 0.1) / 3 - 0.06, b, deco([P.yellow, P.yellow, P.orange, P.blue][(i * 3 + j * 5) % 4], { cell: 9 })); } };
    wall2(-16.1, -38.8, -15.4, -32.2, 1); wall2(-12, -36.8, -11.3, -30.8, -1); wall2(-2.15, -4.5, -1.6, -1.2, 1, TUN, 1.9); }
  text('SCHLÜSSEL? WEG.', -13, 3.55, -25.42, 180, 4.6, 0.5, '#f6f4ec');
  for (const [x, z] of [[-21, -34.4], [-20.6, -28], [-13.6, -35], [-13.6, -28.6], [15, -35.4], [15, -29]]) glow(x, 4, z, 6.5, 12, 1.4, 0xffd9a4);
  /* --- Wartesaal */
  for (const [x, z, d] of [[12.6, -34.4, 0], [16, -34.4, 0], [12.6, -31.6, 180], [16, -31.6, 180]]) bench(x, z, d, P.wood, 0, false); plant(11, -38.6, 12.6, -37, 0.6, 1.5); B(15.6, 0, -38.9, 18.8, 2.1, -38.1, iron(P.dark)); for (const [i, c] of [0xff7a4d, 0x7fd6ff, 0xffd35a].entries()) B(15.8 + i, 0.7, -38.1, 16.6 + i, 1.95, -38.06, deco(c, { mat: 'neon' }));
  B(11.4, 1.3, -25.8, 11.9, 2.7, -25.42, deco(P.cream)); text('BITTE WARTEN', 15.2, 3.0, -38.94, 0, 6.4, 0.7, '#f6f4ec');

  /* --- Unterführung: Licht, Band, Nische, Wandlauf, Blitzer */
  B(U0, CEIL, -30, U1, CEIL + 0.1, 15, deco(P.cream, { cell: 2 })); B(U1, CEIL, -23, 24, CEIL + 0.1, -19.6, deco(P.cream, { cell: 2 })); B(-2.2, CEIL, -4.6, U0, CEIL + 0.1, 0.6, deco(P.cream)); B(U1, CEIL, -11.2, 9.7, CEIL + 0.1, -8.6, deco(P.cream)); B(-0.1, CEIL, 5.8, U0, CEIL + 0.1, 8.4, deco(P.cream));
  { const band = (x, s, a, b, y0, y1, c) => B(Math.min(x, x + s * 0.03), y0, a, Math.max(x, x + s * 0.03), y1, b, deco(c, { mat: 'tiles', cell: 2.4 })); // Kachelband, links Wandlauf
    pointed(B(U0, TUN + 0.5, -26.4, U0 + 0.06, CEIL - 0.3, -5.2, { ...RUN, decor: true, thin: true }), 0, 1); band(U0, 1, 0.8, 5.6, TUN + 0.9, TUN + 1.5, P.green); band(U0, 1, 8.6, 15, TUN + 0.9, TUN + 1.5, P.green); for (const [a, b] of [[-30, -23.2], [-19.4, -11.4], [-8.4, 15]]) { band(U1, -1, a, b, TUN + 0.9, TUN + 1.5, P.green); band(U1, -1, a, b, TUN + 1.62, TUN + 1.74, P.yellow); }
    for (const z of [-23, -19.6]) B(U1 + 0.3, TUN + 0.9, z < -21 ? z : z - 0.03, 24, TUN + 1.5, z < -21 ? z + 0.03 : z, deco(P.blue, { mat: 'tiles', cell: 2.4 })); }
  [[-27, 1], [-21.4, 0], [-15.8, 1], [-10, 0], [-4.4, 2], [1.4, 0], [7, 1], [12.4, 0]].forEach(([z, m]) => { const c = m ? 0xffd2a0 : 0xcfe4ff; B(4.1, CEIL - 0.08, z - 0.16, 5.5, CEIL, z + 0.16, deco(m === 2 ? 0x55514a : m ? 0xffdfb2 : 0xdcecff, { thin: true, mat: m === 2 ? 'plain' : 'neon' })); if (m !== 2) k.lamps.push({ x: 4.8, y: CEIL - 0.2, z, col: c, power: 8.5, reach: 12 }); }); // die fünfte Lampe ist kaputt
  for (const x of [12, 18, 23.4]) { B(x - 0.7, CEIL - 0.08, -21.45, x + 0.7, CEIL, -21.15, deco(0xffdfb2, { thin: true, mat: 'neon' })); k.lamps.push({ x, y: CEIL - 0.2, z: -21.3, col: 0xffd2a0, power: 6.5, reach: 10 }); } k.lamps.push({ x: -0.2, y: CEIL - 0.3, z: -2.4, col: 0xffc98a, power: 5, reach: 8 }, { x: 0.8, y: CEIL - 0.3, z: 7.1, col: 0xffd2a0, power: 4, reach: 8 }, { x: 9.6, y: CEIL - 0.3, z: -9.9, col: 0xffd2a0, power: 4, reach: 8 });
  B(-2.1, TUN, -0.6, -1.2, TUN + 2, 0.5, iron(P.red)); B(-1.2, TUN + 0.6, -0.5, -1.16, TUN + 1.85, 0.4, deco(0xff9f5a, { mat: 'neon' })); for (let i = 0; i < 9; i++) B(-1.16, TUN + 0.72 + (i % 3) * 0.38, -0.42 + Math.floor(i / 3) * 0.28, -1.12, TUN + 0.96 + (i % 3) * 0.38, -0.22 + Math.floor(i / 3) * 0.28, deco([P.red, P.blue, P.green, P.yellow][i % 4], { thin: true, cell: 9 }));
  // Straßenmusik: Gitarrenkoffer mit Kleingeld, Hocker, Verstärker, Gitarre
  { const p = thing(1, TUN, -3.7, 60); p(0, 0, 0, 1.3, 0.12, 0.5, deco(P.dark)); p(0, 0.12, 0, 1.16, 0.03, 0.38, deco(P.red2, { thin: true })); for (const [u, v] of [[-0.3, 0.05], [0.1, -0.08], [0.32, 0.1]]) { const c = p.pt(u, 0.15, v); O(c[0], c[1], c[2], 0.05, 0.05, 0.02, 6, deco(P.yellow, { thin: true })); } } O(-0.7, TUN, -3.9, 0.24, 0.2, 0.55, 8, deco(P.wood)); B(-1.5, TUN, -4.5, -0.9, TUN + 0.6, -4.15, deco(P.dark)); beam([-0.3, TUN + 0.05, -4.35], [-0.2, TUN + 1.15, -4.55], 0.1, 0.05, deco(P.wood2)); blob(-0.32, TUN + 0.35, -4.36, 0.24, 0.3, 0.08, deco(P.orange, { cell: 9 }));
  text('HALLO?', U1 - 0.05, -2.3, 2.6, -90, 3.2, 0.9, '#c2361f'); text('HALLO.', U1 - 0.05, -2.5, 6.6, -90, 2.6, 0.7, '#2c5f94'); text('hallo.', U1 - 0.05, -2.7, 9.8, -90, 1.8, 0.5, '#2d6a4d'); text('WER LIEST, STEHT', U1 - 0.05, -2.3, -15.4, -90, 5.6, 0.6, '#7a3fb0'); text('ECHO KOSTENLOS', U0 + 0.05, -2.3, 11.6, 90, 4.6, 0.6, '#7a3fb0');
  for (const [z, t] of [[-24.6, '← VORPLATZ   GLEIS 2, 3 →']]) { B(3, CEIL - 0.62, z - 0.05, 6.6, CEIL - 0.1, z + 0.05, deco(P.navy)); void t; text('GLEIS 2', 4.8, CEIL - 0.36, z - 0.06, 180, 3.3, 0.36, '#f6f4ec'); text('VORPLATZ', 4.8, CEIL - 0.36, z + 0.06, 0, 3.3, 0.36, '#f6f4ec'); }
  k.radar(U1 - 0.42, TUN, -6.6, -160, [U0, -19, U1, -9], 45, { h: 0.9 }); disc(U1 - 0.06, -2.6, -4.6, -90, 0.42, -0.02, 0.03, { col: P.red }); disc(U1 - 0.06, -2.6, -4.6, -90, 0.32, 0.03, 0.05, { col: 0xf4efe0 }); text('30', U1 - 0.13, -2.6, -4.6, -90, 0.5, 0.36, '#171b1f');

  /* --- Güterschuppen: Rahmen, Hängeseile, Fracht, Schilder */
  { const fr = deco(P.green, { cell: 9 }), zA = (y) => N0 + (y - LOW) / (TOP - LOW) * IN, zB = (y) => N1 - (y - LOW) / (TOP - LOW) * IN; // Rahmen außen an den Scheiben
    for (let i = 0; i <= 9; i++) { const x = S0 + 0.45 + i * (S1 - S0 - 1.1) / 9; beam([x, LOW, zA(LOW) - 0.04], [x, TOP, zA(TOP) - 0.04], 0.2, 0.16, fr); beam([x, LOW, zB(LOW) + 0.02], [x, TOP, zB(TOP) + 0.02], 0.2, 0.16, fr); }
    for (const y of [LOW + 0.05, 6.6, 9.4, 12.2]) beam([S0 + 0.2, y, zA(y) - 0.05], [S1 - 0.2, y, zA(y) - 0.05], 0.14, 0.14, fr);
    for (let i = 0; i < 9; i++) { const x = S0 + 3 + i * 6; for (const [d, w] of [[0, 0.1], [0.35, 0.05]]) beam([x + d, 7.2, zA(7.2) - 0.02], [x + d + 0.9, 8.7, zA(8.7) - 0.02], w, 0.01, deco(0xf2f6f6, { thin: true, cell: 9 })); } // Schlieren auf dem Glas
    for (const [a, b] of PL) for (const x of [a + 0.3, b - 0.3]) for (const z of [30.7, 34.3]) beam([x, LOFT - 0.2, z], [x, TOP, z], 0.07, 0.07, deco(P.dark)); }
  // Förderbrücke: Rahmen, Streben, Schilder, Licht, orange Absprungkanten
  { const fr = deco(P.green, { cell: 9 }); for (const x of [-7.9, -1.6, 4.7, 11, 17.3, 23.5]) beam([x, 9.2, kN(9.2) - 0.24], [x, 12.95, kN(12.95) - 0.24], 0.2, 0.1, fr); for (const y of [9.3, 11.2, 12.9]) beam([-8.1, y, kN(y) - 0.24], [23.6, y, kN(y) - 0.24], 0.16, 0.12, fr); for (const x of [0.6, 6.8, 12.6, 18.6]) beam([x, 6.2, 27.4], [x, 9.25, 23.4], 0.18, 0.18, deco(P.steel, { cell: 9 }));
    for (const [x, y] of [[-7.91, -90], [-4.09, 90]]) text('STELLWERK 1', x, 3.4, 25.1, y, 2.6, 0.42, '#f6f4ec'); for (const [x, y] of [[-7.905, 0], [-4.125, 1]]) B(x, 3.1, 23.7, x + 0.03, 3.7, 26.5, deco(P.navy)), void y; text('FRISCH GEFETTET.', 2, 8.9, 22.62, 180, 7, 0.7, '#f6f4ec'); B(-1.8, 8.45, 22.63, 5.8, 9.3, 22.68, deco(P.navy));
    for (const [x, z] of [[-5.4, 25.6], [4, 25.6], [11.4, 25.6], [18.4, 25.6]]) glow(x, 12.79, z, 8, 13, 1.6, 0xffd9a4); for (const [a, z0, z1] of [[KB[2] - 0.35, KB[1] + 0.05, KB[3] - 0.05], [PL[0][1] - 0.35, 30.5, 34.5], [PL[1][1] - 0.35, 30.5, 34.5], [PL[1][0], 30.5, 34.5]]) line(a, z0, a + 0.35, z1, MOVE.hop, LOFT + (z0 > 30 ? 0.012 : 0));
    for (const y of [3.4, 6.3]) for (const z of [23.3, 26.16]) B(-7.4, y, z, -4.6, y + 2.2, z + 0.04, deco(MOVE.shaft, { cell: 3 })); }
  B(S0, 3.35, N0 - 0.06, S1, 3.6, N0, deco(P.cream)); for (const [a, b, n] of [[-24.5, -20.5, 1], [-12.5, -8.5, 2], [-1.4, 2.6, 3], [12.5, 16.5, 4]]) { for (const x of [a - 0.11, b]) B(x, 0, N0 - 0.1, x + 0.11, 3.1, N0, deco(P.yellow)); B(a - 0.2, 3.1, N0 - 0.1, b + 0.2, 3.34, N0, deco(P.yellow)); text('TOR ' + n, (a + b) / 2, 3.22, N0 - 0.11, 180, 1.8, 0.22, '#1d2b3a'); }
  line(S0, 24.2, S1, 24.5, P.yellow, 0, { mat: 'hazard' });
  const box = (x, y, z, a, b, c, d = 0, col = P.wood) => slick(R(x, y, z, a, b, c, d, wood(col))), cart = 0xb98f5e;
  // Zwischenwände und Fracht, versetzt, damit niemand durch den ganzen Schuppen schießt
  sl(B(-13.6, 0, 30.6, -13.3, 3, N1 - 0.3, wood(P.wood2))); sl(B(5.4, 0, 26.8, 5.7, 3, 34, wood(P.wood2)));
  for (const [x, y, z, a, b, c, d, col] of [[-19, 0, 34.6, 2.6, 2.2, 2.4, 6, cart], [-16.6, 0, 37, 2, 1.2, 2, 0, P.wood], [-23, 0, 36.8, 2.4, 1.2, 2, -8, P.wood], [-8.6, 0, 35.6, 2.6, 1.3, 2.6, 4, cart], [-8.8, 1.3, 35.7, 1.6, 1.2, 1.6, -12, P.wood], [0, 0, 36.6, 3, 1.2, 2.2, 0, cart], [3.6, 0, 29.4, 2, 1.3, 2, 10, P.wood], [9, 0, 36.6, 2.8, 2.3, 2.2, -5, cart], [12.4, 0, 31.4, 2, 1.2, 2, 14, P.wood], [18.4, 0, 33.4, 2.2, 1.2, 2.2, 0, cart], [21.6, 0, 36.8, 2.4, 2.2, 2.2, 5, P.wood]]) box(x, y, z, a, b, c, d, col);
  { const p = thing(-3.6, 0, 31.6, 35); slick(p(0, 0.3, 0, 1.3, 0.7, 2.1, iron(P.yellow))); slick(p(0, 1, -0.4, 1.2, 1.2, 0.1, iron(P.dark))); for (const u of [-0.45, 0.45]) { p(u, 1, -0.4, 0.09, 1.3, 0.09, deco(P.dark)); p(u, 1, 0.8, 0.09, 1.3, 0.09, deco(P.dark)); p(u, 0.1, 1.8, 0.14, 0.07, 1.4, deco(P.steel)); p(u * 0.7, 0.1, 1.12, 0.1, 2.3, 0.1, deco(P.dark)); } p(0, 2.3, 0.2, 1.3, 0.08, 1.5, deco(P.yellow)); for (const [u, v] of [[-0.6, -0.7], [0.6, -0.7], [-0.6, 0.7], [0.6, 0.7]]) { const c = p.pt(u, 0.3, v); drum('x', c[0] - 0.12, c[0] + 0.12, c[2], 0.3, 0.3, 8, deco(P.black)); } } // Stapler
  for (const [x, z, y] of [[-24, 31, 9.3], [-17, 32, 9.3], [-9.4, 31, 9.3], [3.6, 32, 9.3], [10, 31, 9.3], [18, 34, 13]]) { glow(x, 5.8, z, 10, 16, 1.8, 0xffd9a4); for (const u of [-0.7, 0.7]) B(x + u - 0.02, 5.9, z - 0.02, x + u + 0.02, y, z + 0.02, deco(P.dark, { cell: 9 })); }
  for (const x of [-27.6, -19, -12.6, -2.7, 7, 18.4]) glow(x, 12.88, 32.55, 11, 14, 1.8, 0xffe2b0); // oben im Dachraum, seit das Glas Licht schluckt
  B(-30.6, 0, 0, -30.5, 0.01, 0.01, deco(P.dark)); B(-28.9, 2.8, 30.62, -26.9, 3.9, 30.7, deco(P.red2)); text('AUFZUG', -27.9, 3.68, 30.61, 180, 1.8, 0.34, '#f6f4ec'); text('AUSSER BETRIEB', -27.9, 3.33, 30.61, 180, 1.9, 0.28, '#ffd35a'); text('SEIT 1987', -27.9, 3.0, 30.61, 180, 1.8, 0.26, '#ffd35a');
  B(-14.6, 7.4, 30.55, -8.6, 9.0, 30.62, deco(P.navy)); text('FRISCH GEFETTET.', -11.6, 8.65, 30.54, 180, 5.6, 0.62, '#f6f4ec'); text('HAKEN ZWECKLOS.', -11.6, 7.85, 30.54, 180, 5.6, 0.62, '#ffd35a'); text('FRISCH GEFETTET.', -11.6, 8.65, 30.63, 0, 5.6, 0.62, '#f6f4ec'); text('HAKEN ZWECKLOS.', -11.6, 7.85, 30.63, 0, 5.6, 0.62, '#ffd35a');
  for (const y of [3.2, 6.4]) B(-29.7, y, 31.1, -29.66, y + 2.2, 33.9, deco(MOVE.shaft, { cell: 2 })); B(-26.14, 3.2, 31.1, -26.1, 8.8, 33.9, deco(MOVE.shaft, { cell: 2 }));

  /* --- Stellwerk 1: Hebelbank, Tisch, Schild */
  for (const [y0, y1, c] of [[LOFT - 0.3, LOFT + 0.1, P.green], [LOFT + 0.95, LOFT + 1.15, P.green], [LOFT + 2.1, LOFT + 2.3, P.green], [12.9, 13.15, P.green]]) { B(Q.x0 - 0.1, y0, Q.z0 - 0.06, Q.x1 + 0.06, y1, Q.z0, deco(c)); B(Q.x1, y0, Q.z0, Q.x1 + 0.06, y1, Q.z1, deco(c)); }
  for (let x = Q.x0 + 0.9; x < Q.x1; x += 1.12) B(x - 0.05, LOFT + 1.2, Q.z0 - 0.04, x + 0.05, LOFT + 2.05, Q.z0 + 0.02, deco(P.green, { thin: true }));
  B(24.6, LOFT + 0.25, Q.z0 - 0.09, 30.4, LOFT + 0.9, Q.z0 - 0.06, deco(P.navy)); text('STELLWERK 1', 27.5, LOFT + 0.57, Q.z0 - 0.1, 180, 5.4, 0.55, '#f6f4ec'); B(Q.x1 + 0.06, LOFT + 0.25, 25, Q.x1 + 0.09, LOFT + 0.9, 30.6, deco(P.navy)); text('STELLWERK 1', Q.x1 + 0.1, LOFT + 0.57, 27.8, 90, 5.2, 0.55, '#f6f4ec');
  sl(B(25, LOFT, 24.1, 30, LOFT + 0.75, 24.7, iron(P.dark))); for (let i = 0; i < 9; i++) { const x = 25.3 + i * 0.55, b = i % 3 ? 0.18 : -0.15; beam([x, LOFT + 0.75, 24.4], [x, LOFT + 1.45, 24.4 + b], 0.06, 0.06, deco(P.steel)); O(x, LOFT + 1.42, 24.4 + b, 0.07, 0.07, 0.14, 6, deco([P.red, P.blue, P.yellow][i % 3])); }
  B(24.3, LOFT, 35, 26.4, LOFT + 0.75, 35.9, deco(P.wood, { mat: 'wood' })); B(25, LOFT + 0.75, 35.2, 25.7, LOFT + 1.25, 35.6, deco(P.red)); uhr(25.4, LOFT + 2.3, 36.08, 180, 0.45, false); line(HO[0] - 0.25, HO[1] - 0.25, HO[2] + 0.25, HO[1], P.yellow, LOFT); line(HO[0] - 0.25, HO[3], HO[2] + 0.25, HO[3] + 0.25, P.yellow, LOFT); line(HO[0] - 0.25, HO[1], HO[0], HO[3], P.yellow, LOFT); line(HO[2], HO[1], HO[2] + 0.25, HO[3], P.yellow, LOFT); text('NOTAUSGANG', 28.5, LOFT + 2.87, 36.08, 180, 2, 0.4, '#8f1f18');
  k.lamps.push({ x: 27.5, y: 12.6, z: 28, col: 0xffd9a4, power: 7, reach: 9 }, { x: 27, y: 12.6, z: 34, col: 0xffd9a4, power: 5, reach: 8 });
  hull([[26.6, BED, 29.4], [31.4, BED, 29.4], [31.6, BED, 34], [26.4, BED, 34], [28, 0.5, 30.8], [30, 0.6, 31], [29.8, 0.5, 32.6], [28.2, 0.55, 32.5]], { mat: 'rock', col: P.coal, foot: 'sand', cell: 1.8 });

  /* --- Güterhof: Lärmschutzwand zum Drüberlaufen, Hüpfstrecke, Lkw, Fässer */
  runWall(-21, BED, 15.4, -3.4, 4.1, 15.75, 'w'); for (const x of [-21, -15.2, -9.3, -3.4]) B(x - 0.055, BED, 15.37, x + 0.055, 4.2, 15.78, deco(P.green2));
  for (const [x, z] of [[31.5, 20.4], [22.6, 19.6], [13.6, 19.2], [-1.4, 19.2], [-10.4, 19.6]]) { B(x - 1.3, BED, z - 1.3, x + 1.3, -0.15, z + 1.3, wood(P.orange)); for (const s of [-0.9, 0, 0.9]) B(x - 1.32, BED + 0.1, z + s - 0.14, x + 1.32, BED + 0.55, z + s + 0.14, deco(P.wood2)); }
  for (const [x, z, c] of [[-17.8, 22.9, P.blue], [-16.9, 23.4, P.red], [18.6, 23.2, P.red], [8.2, 23.4, P.yellow]]) { O(x, BED, z, 0.42, 0.42, 1.15, 9, iron(c, { cell: 2 })); O(x, BED + 1.15, z, 0.35, 0.35, 0.04, 9, deco(P.dark)); }
  for (const x of [-26.4, 9.6, 22.4]) ramp(x, 22.6, x + 2.4, 24.2, BED, 0, 's', wood(P.wood)); ramp(24.2, 27.4, 26, 30.8, BED, 0, 'w', wood(P.wood));
  { const p = thing(43, BED, 17.2, 90), c = P.blue; p(0, 0.55, -1, 2.4, 0.25, 6.4, iron(P.dark)); p(0, 0.8, -1.4, 2.4, 2.1, 5.4, iron(P.cream)); p(0, 0.45, 2.6, 2.3, 1.9, 1.9, iron(c)); p(0, 1.4, 3.56, 2, 0.75, 0.04, deco(P.navy, { mat: 'glass' })); p(0, 0.38, 3.56, 2.2, 0.3, 0.1, deco(P.dark)); for (const v of [-3, -1.8, 2.6]) for (const s of [-1, 1]) { const q = p.pt(s * 1.1, 0.45, v); drum('z', q[2] - 0.14, q[2] + 0.14, q[0], BED + 0.48, 0.48, 10, deco(P.black)); } for (const s of [-1, 1]) { const q = p.pt(s * 1.22, 1.9, -1.4); text('INHALT: NIX', q[0], q[1], q[2], 90 + s * 90, 4.9, 0.6, '#8f1f18'); } }

  /* --- Portalkran */
  { const c = iron(P.yellow, { cell: 2.2 }); for (const x of [37, 48.4]) { for (const z of [20.6, 33]) { B(x - 0.35, BED, z - 0.35, x + 0.35, 9.4, z + 0.35, c); B(x - 0.5, BED, z - 0.8, x + 0.5, BED + 0.5, z + 0.8, deco(P.dark)); } sl(B(x - 0.4, 9.4, 18.6, x + 0.4, 10.2, 35, c)); beam([x, 1, 20.6], [x, 9, 33], 0.16, 0.16, deco(P.yellow)); beam([x, 9, 20.6], [x, 1, 33], 0.16, 0.16, deco(P.yellow)); }
    sl(B(35.6, 10.2, 25.6, 49.6, 11, 27.8, c)); sl(B(41, 11, 25.4, 44, 12, 28, iron(P.red))); for (const [x, z] of [[41.3, 26], [43.7, 26], [41.3, 27.4], [43.7, 27.4]]) beam([x, 10.2, z], [x, 6.4, z], 0.05, 0.05, deco(P.dark)); B(39.4, 3.9, 25.5, 45.6, 6.4, 27.9, { mat: 'ribs', col: P.blue, foot: 'metal', cell: 1.8 }); hookMark(36.6, 8.8, 26.7, 0.6); hookMark(48.8, 8.8, 26.7, 0.6); for (const s of [-1, 1]) text('INHALT: NIX', 42.5, 5.15, 26.7 + s * 1.21, s > 0 ? 0 : 180, 5, 0.9, '#f6f4ec'); }
  for (const [x, z, d, y, c] of [[40, 36.6, 0, BED, P.red], [46, 36.2, 4, BED, P.green], [40.8, 36.5, -3, BED + 2.6, P.yellow]]) R(x, y, z, 6, 2.6, 2.5, d, { mat: 'ribs', col: c, foot: 'metal', cell: 1.8 });

  /* --- Vorplatz: Brunnen mit Platte, Bus, Taxis, Haltestelle, Bäume */
  { const x = 35, z = -15; O(x, 0, z, 3, 3, 0.6, 12, paint(P.stone)); O(x, 0.6, z, 2.7, 2.7, 0.03, 12, deco(0x58b7c9)); O(x, 0.5, z, 1.35, 1.35, 0.55, 10, paint(P.cream)); k.pad(x, 1.05, z, 12.2, [5, 9.4, -28.6]); for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283; beam([x + Math.cos(a) * 1.4, 0.7, z + Math.sin(a) * 1.4], [x + Math.cos(a) * 1.75, 1.7, z + Math.sin(a) * 1.75], 0.055, 0.055, deco(0xd8f2f6, { thin: true })); beam([x + Math.cos(a) * 1.75, 1.7, z + Math.sin(a) * 1.75], [x + Math.cos(a) * 2.35, 0.65, z + Math.sin(a) * 2.35], 0.08, 0.08, deco(0xd8f2f6, { thin: true })); } sign(35, -10.6, 0, 3.4, 1, ['SPRINGBRUNNEN', 'WÖRTLICH NEHMEN'], { y: 3.4, col: P.blue }); }
  { const p = thing(45.8, 0, -13.5, 0); p(0, 0.35, 0, 2.6, 2.6, 11, iron(P.cream)); p(0, 0.34, 0, 2.66, 0.9, 11.06, deco(P.red)); p(0, 2.95, -1, 1.8, 0.4, 3, iron(P.orange)); for (const s of [-1, 1]) { p(s * 1.31, 1.45, 0, 0.04, 1.05, 10, deco(P.navy, { mat: 'glass' })); const q = p.pt(s * 1.37, 0.8, 0); text('SCHIENENERSATZVERKEHR', q[0], q[1], q[2], s * 90, 9.6, 0.62, '#f6f4ec'); for (const v of [-3.5, 3.4]) { const c = p.pt(s * 1.2, 0.5, v); drum('x', c[0] - 0.14, c[0] + 0.14, c[2], 0.5, 0.5, 10, deco(P.black)); } } p(0, 1.4, 5.51, 2.3, 1.2, 0.04, deco(P.navy, { mat: 'glass' })); p(0, 2.62, 5.51, 1.8, 0.3, 0.05, deco(P.black)); const c = p.pt(0, 2.77, 5.56); text('FÄHRT NIE', c[0], c[1], c[2], 0, 1.7, 0.24, '#ffd35a'); }
  { B(41.4, 2.5, -19.4, 43.6, 2.7, -9.4, iron(P.green)); for (const z of [-19, -14.4, -9.8]) B(41.5, 0, z - 0.055, 41.61, 2.5, z + 0.055, deco(P.green2)); B(41.5, 0.3, -18.9, 41.56, 2.3, -14.5, { mat: 'glass', col: 0x9fc4c0, foot: 'metal', cell: 2 }); bench(42.2, -16.6, 90); sign(43, -8.4, 0, 1.3, 1.3, ['H'], { y: 2.2, col: P.yellow, ink: '#2d6a4d' }); }
  const taxi = (x, z, deg) => { const p = thing(x, 0, z, deg), c = P.taxi; hull([[-0.95, 0.3, -2.2], [0.95, 0.3, -2.2], [0.95, 0.3, 2.2], [-0.95, 0.3, 2.2], [-0.95, 0.95, -2.2], [0.95, 0.95, -2.2], [0.95, 0.85, 2.2], [-0.95, 0.85, 2.2]].map((q) => p.pt(...q)), iron(c)); hull([[-0.88, 0.9, -1.9], [0.88, 0.9, -1.9], [0.88, 0.88, 1.1], [-0.88, 0.88, 1.1], [-0.72, 1.55, -1.4], [0.72, 1.55, -1.4], [0.72, 1.55, 0.3], [-0.72, 1.55, 0.3]].map((q) => p.pt(...q)), iron(P.navy)); p(0, 1.55, -0.55, 1.5, 0.06, 1.8, deco(c)); p(0, 1.61, -0.5, 0.9, 0.28, 0.3, deco(P.yellow)); for (const s of [1, -1]) { const q = p.pt(0, 1.75, -0.5 + s * 0.16); text('TAXI', q[0], q[1], q[2], deg + (s > 0 ? 0 : 180), 0.8, 0.24, '#171b1f'); } for (const v of [-1.35, 1.35]) { const ring = ringOf(8, 0.36); hull([-1, 1].flatMap((u) => ring.map(([a, b]) => p.pt(u * 1.0, 0.36 + a, v + b))), deco(P.black)); } };
  taxi(33, 4.2, 82); taxi(38.8, 3.4, 95); taxi(27.6, -33, 8); sign(36, 7.2, 180, 4.6, 1.1, ['PREIS: JA'], { y: 5, col: P.yellow, ink: '#1d2b3a' });
  kiosk(27, -2.2, 31, 0.4, P.red, 'WURST', 2.6); pillar(28.4, -13, 'HÜPF', 'WEITER'); pillar(40.6, -24.4, 'SEV', 'FÄHRT NIE'); pillar(33, -30.6, 'HÜPF', 'WEITER');
  for (const [x, z] of [[30.4, -28], [38, -31.4], [46.4, -28.4], [47, 0.6], [40.8, 9], [29.6, 7.8]]) { plant(x - 1.1, z - 1.1, x + 1.1, z + 1.1, 0.6, 0.35); tree(x, 0.55, z, 6.4, { solid: true, col: [0x5a9a3c, 0x6fa63f, 0x4d8c37][Math.abs(Math.round(x)) % 3] }); }
  for (const [x, z] of [[26, -26.6], [26, -9.6], [37.6, -7.6], [46.6, -4.6], [33.6, 9.4], [36, -23.6]]) lantern(x, z);
  for (const [x, z] of [[25.2, -37.4], [26.4, -37.4], [27.6, -37.4]]) { beam([x, 0, z - 0.8], [x, 0.8, z - 0.8], 0.06, 0.06, deco(P.steel)); beam([x, 0.8, z - 0.8], [x, 0.8, z + 0.6], 0.06, 0.06, deco(P.steel)); beam([x, 0.8, z + 0.6], [x, 0, z + 0.6], 0.06, 0.06, deco(P.steel)); }
  for (const z of [-26, -20, -14]) line(31.4, z, 34.4 - 3, z + 3, P.white);
  runWall(49.55, 0, -4, 50, 5.4, 14, 's'); // Plakatwand zum Entlanglaufen
  // Markt, Café, Fahrräder, Gepäck. Die Blumenkübel mit orangem Rand sind eine Hüpfstrecke
  { const stand = (x, z, deg, col, w) => { const p = thing(x, 0, z, deg); p(0, 0, 0, 2.6, 1, 1.1, wood(P.wood, { cell: 3 })); w.forEach((c, i) => p(-0.85 + i * 0.85, 0.98, 0.08, 0.72, 0.16, 0.8, deco(c))); for (const u of [-1.25, 1.25]) for (const v of [-0.62, 0.62]) p(u, 0, v, 0.07, 2.6, 0.07, deco(P.wood2)); hull([[-1.55, 2.8, -0.95], [1.55, 2.8, -0.95], [-1.55, 2.3, 1.25], [1.55, 2.3, 1.25]].flatMap(([u, h, v]) => [p.pt(u, h, v), p.pt(u, h + 0.07, v)]), deco(col, { mat: 'stripes' })); };
    stand(33.4, -37.2, 6, P.red, [P.orange, P.leaf, P.red]); stand(37.4, -37.4, -4, P.green, [P.yellow, P.red2, 0x7a4a8c]); stand(41.2, -37.1, -10, P.navy, [P.wood2, P.cream, P.orange]);
    for (const [x, z, d] of [[46.8, -36.6, 20], [44.6, -33.4, 75], [47.4, -32.2, -30]]) { O(x, 0, z, 0.2, 0.55, 0.76, 8, iron(P.white, { cell: 3 })); O(x, 0.7, z, 0.045, 0.045, 1.9, 6, deco(P.steel)); O(x, 2.3, z, 1.55, 0.1, 0.62, 8, deco(P.red, { mat: 'stripes' })); const p = thing(x, 0, z, d); for (const v of [-1, 1]) { p(0, 0.4, v, 0.46, 0.07, 0.46, deco(P.wood)); p(0, 0.44, v * 1.22, 0.46, 0.5, 0.05, deco(P.wood)); for (const u of [-0.2, 0.2]) p(u, 0, v, 0.05, 0.42, 0.4, deco(P.dark)); } }
    for (const [x, d, c] of [[25.55, 4, P.red], [26.85, -5, P.blue]]) { const p = thing(x, 0, -37.5, d), rad = (v) => hull(ringOf(8, 0.36).flatMap(([a, b]) => [-0.025, 0.025].map((u) => p.pt(u, 0.36 + a, v + b))), deco(P.dark, { cell: 9 })), st = (a, b, w = 0.05) => beam(p.pt(0, ...a), p.pt(0, ...b), w, w, deco(c, { cell: 9 })); rad(-0.55); rad(0.55); st([0.36, -0.55], [0.8, 0.2]); st([0.36, -0.55], [0.86, -0.3]); st([0.8, -0.28], [0.84, 0.36]); st([0.36, 0.55], [1, 0.34]); beam(p.pt(-0.26, 1, 0.34), p.pt(0.26, 1, 0.34), 0.04, 0.04, deco(P.dark)); p(0, 0.86, -0.32, 0.16, 0.06, 0.28, deco(P.dark)); }
    suitcase(40.3, -17.6, 20, P.red2); suitcase(40.5, -16.6, -15, P.blue, 0.8); suitcase(44, -6.4, 60, P.yellow, 1.1);
    for (const [i, [x, z]] of [[29.7, -25], [33.6, -22.4], [37.9, -20.9], [42.2, -22.3]].entries()) { O(x, 0, z, 0.68, 0.86, 0.74, 8, paint(P.stone, { cell: 3 })); O(x, 0.72, z, 0.89, 0.89, 0.06, 8, deco(MOVE.hop, { cell: 9 })); O(x, 0.78, z, 0.62, 0.3, 0.2, 7, deco([0xe0567a, P.yellow, 0xb06ad0, P.white][i], { thin: true, cell: 9 })); } }
  // Rampen vom Vorplatz in den Güterhof
  ramp(33.8, 10.6, 39.6, 13.4, BED, 0, 'n', { base: -2, mat: 'concrete', col: P.cobble }); ramp(41.4, 10.6, 49.4, 13.4, BED, 0, 'n', { base: -2, mat: 'concrete', col: P.cobble });
  // Uhr-Schild
  B(CL[0] - 0.12, CL[1] + CR + 0.5, CL[2] - 3.4, CL[0] + 0.12, CL[1] + CR + 1.9, CL[2] + 3.4, deco(P.navy)); for (const s of [1, -1]) { text('ZEIGER GEKLAUT', CL[0] + s * 0.13, CL[1] + CR + 1.52, CL[2], s * 90, 6.4, 0.62, '#f6f4ec'); text('ZEIT IST RELATIV', CL[0] + s * 0.13, CL[1] + CR + 0.86, CL[2], s * 90, 6.4, 0.56, '#ffd35a'); } for (let i = 0; i < 12; i++) { const a = i / 12 * 6.28319, r = CR - 0.62, w = i % 3 ? 0.14 : 0.24; for (const s of [1, -1]) beam([CL[0] + s * 0.3, CL[1] + Math.cos(a) * (CR - 0.18), CL[2] + Math.sin(a) * (CR - 0.18)], [CL[0] + s * 0.3, CL[1] + Math.cos(a) * r, CL[2] + Math.sin(a) * r], w, 0.08, deco(P.dark)); }

  /* --- Kulisse aus Instanzen (env.props): keine Kollision, kostet keine Ecken */
  const lin = (c, f = 1) => [16, 8, 0].map((v) => Math.pow(((c >> v) & 255) / 255, 2.2) * f), props = { box: [], ico: [], cone: [], cyl: [] }, movers = [];
  const klotz = (x0, y0, z0, x1, y1, z1, c, haze = 0.03, o) => props.box.push({ p: [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2], s: [x1 - x0, y1 - y0, z1 - z0], c: lin(c), haze, ...o });
  const pwin = (axis, at, u, y, w, h, haze = 0.03) => { for (const [q, d, e, c] of [[w + 0.3, 0.05, 0.15, P.cream], [w, 0.08, 0, P.navy]]) axis === 'x' ? klotz(u - q / 2, y - e, at - d, u + q / 2, y + h + e, at + d, c, haze) : klotz(at - d, y - e, u - q / 2, at + d, y + h + e, u + q / 2, c, haze); };

  /* --- Häuserzeile im Osten und Norden, Mauer im Westen, Zaun im Süden */
  // Kugeln und Haken gehen durch die Himmelswand. Alles Sichtbare dahinter hat deshalb einen eigenen festen Körper. Am Südzaun rutscht der Haken ab, so steht es ja auch drauf
  const fest = ([x0, x1], y0, y1, z0, z1, top = []) => { const b = hull([...[x0, x1].flatMap((x) => [y0, y1].flatMap((y) => [[x, y, z0], [x, y, z1]])), ...top], { col: 0, foot: 'stone' }); b.clip = true; return b; };
  fest([20.03, 49.97], -0.97, 7.77, -45.97, -39.45); fest([-50.6, -50.02], BED + 0.02, 4.86, -39.37, 14.72); slick(fest([S1 + 0.03, 49.97], BED + 0.02, 3.16, 39.02, 39.5)); fest([50.02, 50.5], BED + 0.02, 4.01, 24.05, 38.97);
  const haus = (z0, z1, h, col, roofc) => { B(50.02, -1, z0, 57, h, z1, deco(col, { cell: 4 })); hull([[49.7, h, z0 - 0.1], [57, h, z0 - 0.1], [49.7, h, z1 + 0.1], [57, h, z1 + 0.1], [52.6, h + 2.6, z0 + 0.8], [54.4, h + 2.6, z0 + 0.8], [52.6, h + 2.6, z1 - 0.8], [54.4, h + 2.6, z1 - 0.8]], deco(roofc, { cell: 5 })); fest([50.04, 56.97], -0.97, h - 0.02, z0 + 0.03, z1 - 0.03, [[50.02, h, z0 - 0.07], [56.95, h, z0 - 0.07], [50.02, h, z1 + 0.07], [56.95, h, z1 + 0.07], [52.62, h + 2.57, z0 + 0.82], [54.38, h + 2.57, z0 + 0.82], [52.62, h + 2.57, z1 - 0.82], [54.38, h + 2.57, z1 - 0.82]]); for (let z = z0 + 1.6; z < z1 - 1; z += 2.5) for (let y = 4.1; y < h - 1.4; y += 2.7) pwin('z', 50, z, y, 1.1, 1.5); };
  haus(-39.6, -30.5, 9.6, 0xd9b98a, P.rust); haus(-30.5, -21, 11.4, 0xb8674a, P.slate); haus(-21, -12, 9, 0xe2d4b4, P.rust); haus(-12, -4, 10.6, 0x8fae9a, P.slate); haus(14, 24, 8.4, 0xb8674a, P.slate);
  for (const [z, t, c] of [[-34.7, 'HOTEL SPÄT', P.red2], [-25.8, 'BITTE WARTEN', P.navy], [-16.5, 'PIZZA LANGSAM', P.green], [-8, 'ZEIT IST RELATIV', P.red2]]) { B(49.86, 2.9, z - 3.6, 50, 3.6, z + 3.6, deco(c)); text(t, 49.84, 3.25, z, -90, 7, 0.5, '#f6f4ec'); B(49.92, 0.4, z - 3, 50, 2.6, z + 3, deco(P.navy, { mat: 'glass' })); hull([[49.9, 2.85, z - 3.3], [49.9, 2.85, z + 3.3], [49.9, 2.75, z - 3.3], [49.9, 2.75, z + 3.3], [48.7, 2.45, z - 3.3], [48.7, 2.45, z + 3.3], [48.7, 2.35, z - 3.3], [48.7, 2.35, z + 3.3]], deco(c, { mat: 'stripes' })); }
  B(20, -1, -46, 50, 7.4, -39.43, deco(0xc98d5f, { cell: 4 })); B(19.8, 7.4, -46.2, 50.2, 7.8, -39.1, deco(P.slate, { cell: 5 })); for (let x = 25; x < 49; x += 3.1) for (const y of [1.1, 4.4]) pwin('x', -39.43, x, y, 1.2, 1.7); B(20, 3.4, -39.4, 50, 3.6, -39.3, deco(P.cream));
  for (const z of [-3.98, 13.98, 24.02]) for (const x of [51.6, 53.9]) for (const y of [1.4, 4.1, 6.4]) if (z < 0 || y < 6) pwin('x', z, x, y, 1.1, 1.5); for (const x of [19.98, 50.02]) for (const z of [-44.4, -41.6]) for (const y of [1.1, 4.4]) pwin('z', x, z, y, 1.2, 1.7); // auch die kahlen Seiten haben Fenster
  B(-50.4, BED, -39.4, -50.01, 4.6, 14.7, bricks({ col: P.brick2, decor: true })); B(-50.5, 4.6, -39.4, -49.92, 4.85, 14.7, deco(P.cream)); for (const [z, t] of [[-15.8, 'TUNNEL: 2087'], [-1.3, 'FERTIG: BALD']]) { const w = z < -5 ? 2.3 : 4; B(-50.05, BED, z - w, -49.9, 3.2, z + w, deco(P.black)); for (const s of [-1, 1]) B(-50.06, BED, z + s * (w + 0.2) - 0.2, -49.86, 3.3, z + s * (w + 0.2) + 0.2, deco(P.stone)); B(-50.07, 3.2, z - w - 0.4, -49.82, 3.7, z + w + 0.4, deco(P.navy)); text(t, -49.8, 3.45, z, 90, w * 1.9, 0.4, '#f6f4ec'); }
  B(S1, BED, 39.01, 50, 3, 39.3, { mat: 'sheet', col: P.green, decor: true, cell: 2.6 }); B(S1, 3, 38.93, 50, 3.15, 39.35, deco(P.cream)); text('HIER HÄLT NIX', 30.5, 1.9, 38.98, 180, 9, 1.1, '#f6f4ec');
  B(50.01, BED, 24.02, 50.3, 4, 39, { mat: 'sheet', col: P.green, decor: true, cell: 2.6 });

  /* --- Wartesaal: Teppich, Musikbox, Bilder, liegen gebliebenes Gepäck */
  line(11.7, -35.5, 17, -30.5, P.red2); line(12, -35.2, 16.7, -30.8, 0xa8483a, 0.012); B(19, 0, -37.5, 19.7, 1.75, -36.3, iron(P.red, { cell: 3 })); B(18.95, 0.55, -37.35, 19, 1.6, -36.45, deco(0xffb14a, { mat: 'neon' })); plant(18.3, -29.6, 19.5, -28.4, 0.6, 1.4);
  R(18.5, 0, -26.5, 1.7, 1, 1, 0, paint(P.red2, { cell: 3 })); R(18.3, 1, -26.5, 1, 0.3, 0.7, 9, deco(P.blue)); for (const [x, w, h, c] of [[11.9, 1.5, 1.3, P.green2], [18.6, 1.9, 1.3, P.navy]]) { B(x - w / 2 - 0.1, 2.4, -39, x + w / 2 + 0.1, 2.6 + h, -38.95, deco(0xc79a3e)); B(x - w / 2, 2.5, -39, x + w / 2, 2.5 + h, -38.92, deco(c)); }
  /* --- Baugrube: Ziegel, Mischer, Kabeltrommel, Absperrung */
  R(-47.9, BED, -33.4, 1.4, 1.15, 1.1, 8, bricks({ cell: 3 })); drum('z', -25.2, -24.2, -48, BED + 0.8, 0.8, 10, wood(P.wood, { cell: 3 })); for (const z of [-25.28, -24.24]) drum('z', z, z + 0.12, -48, BED + 0.83, 0.83, 10, deco(P.wood2, { cell: 9 }));
  O(-37.4, BED + 0.35, -21, 0.42, 0.62, 0.75, 8, iron(P.orange, { cell: 3 })); O(-37.4, BED + 1.1, -21, 0.62, 0.3, 0.45, 8, deco(P.yellow)); for (const v of [-0.4, 0.4]) beam([-37.9, BED, -21 + v], [-37.1, BED + 0.6, -21 + v], 0.08, 0.08, deco(P.dark)); B(-34.6, BED, -20.8, -33.4, 1.5, -19.6, iron(P.blue, { cell: 3 })); B(-34.7, 1.5, -20.9, -33.3, 1.62, -19.5, deco(P.white));
  for (const [x, z, d] of [[-43.4, -25.4, 20], [-36.6, -23.9, -30]]) R(x, BED + 0.25, z, 2.2, 0.75, 0.16, d, iron(P.red, { mat: 'hazard', cell: 3 })); lantern(-42.4, -36.2, BED, 4.2);
  /* --- Nordwesten: Baugrube mit Gerüst, Bagger, Container */
  { const plankO = wood(P.wood), post = deco(P.steel); B(-41, 5.1, -28.8, -32, 5.4, -25, plankO); B(-38.9, 2.3, -31.4, -33.4, 2.55, -28.2, plankO); B(-41, 2.3, -34.2, -36.6, 2.55, -31.4, plankO); B(-38, 4.6, -38.6, -25.4, 4.9, -35.4, plankO); for (const x of [-40.8, -36.6, -32.4]) for (const z of [-28.7, -25.2]) B(x - 0.05, BED, z - 0.05, x + 0.05, 6.4, z + 0.05, post); for (const x of [-37.8, -31.6, -25.8]) for (const z of [-38.5, -35.5]) B(x - 0.05, BED, z - 0.05, x + 0.05, 5.9, z + 0.05, post); rail([-41, 5.4, -28.75], [-32.1, 5.4, -28.75], 1, P.red);
    ramp(-41, -31.4, -39, -26, BED, 2.55, 'n', plankO); B(-49.4, BED, -38.8, -43.4, 1.7, -36.4, { mat: 'ribs', col: P.cream, foot: 'metal', cell: 1.8 }); B(-46.9, BED, -36.4, -45.8, 1.2, -36.36, deco(P.blue)); text('BAULEITUNG', -47.9, 0.9, -36.35, 0, 1.7, 0.36, '#8f1f18'); text('IM URLAUB', -47.9, 0.45, -36.35, 0, 1.7, 0.34, '#1d2b3a');
    const p = thing(-45, BED, -28.4, 150); p(0, 0, 0, 2.4, 0.8, 3, { clip: true, foot: 'metal' }); for (const s of [-1, 1]) p(s * 0.95, 0, 0, 0.56, 0.81, 3.02, deco(P.black)); p(0, 0.3, 0, 1.4, 0.5, 1.6, deco(P.dark)); p(0, 0.8, -0.3, 2.3, 1.2, 2.5, iron(P.yellow)); p(-0.5, 2, 0.1, 1.1, 1.2, 1.4, iron(P.yellow)); p(-0.5, 2.15, 0.81, 0.95, 0.85, 0.04, deco(P.navy, { mat: 'glass' })); const q = (u, h, v) => p.pt(u, h, v); beam(q(0.5, 1.6, 0.8), q(0.5, 3.9, 2.8), 0.36, 0.42, iron(P.yellow)); beam(q(0.5, 3.9, 2.8), q(0.5, 1.6, 4.4), 0.3, 0.34, iron(P.yellow)); hull([[-0.1, 1.7, 4.1], [1.1, 1.7, 4.1], [-0.1, 0.7, 4], [1.1, 0.7, 4], [-0.1, 0.9, 5], [1.1, 0.9, 5], [-0.1, 1.6, 4.9], [1.1, 1.6, 4.9]].map((c) => q(...c)), iron(P.dark));
    hull([[-41.4, BED, -21.6], [-48.6, BED, -23.4], [-48.4, BED, -19], [-42, BED, -18.4], [-46, 1.3, -21.6], [-44.4, 1.4, -20.8]], { mat: 'sand', col: P.earth, foot: 'sand', cell: 1.8 }); for (let i = 0; i < 6; i++) drum('x', -38.8, -34.4, -33.6 + (i % 3) * 0.72 + (i > 2 ? 0.36 : 0), BED + 0.36 + (i > 2 ? 0.62 : 0), 0.35, 8, deco(P.orange)); hull([[-38.7, BED, -33.8], [-34.5, BED, -33.8], [-38.7, BED, -31.9], [-34.5, BED, -31.9], [-38.7, BED + 0.6, -33.8], [-34.5, BED + 0.6, -33.8], [-38.7, BED + 0.6, -31.9], [-34.5, BED + 0.6, -31.9], [-38.7, BED + 1.26, -33.3], [-34.5, BED + 1.26, -33.3], [-38.7, BED + 1.26, -32.4], [-34.5, BED + 1.26, -32.4]], { foot: 'metal' }).clip = true; }
  sign(-41.4, -33.2, 90, 3.8, 1.5, ['BAHNHOF 21', 'FERTIG: BALD'], { y: 1, y0: BED, col: P.red });
  /* --- Südwesten: Spundwand, Bauzaun, Schild am Hang */
  for (let i = 0; i < 24; i++) { const x = -49.6 + i * 1.02; if (x > -45.6 && x < -40.9) continue; B(x, BED, 14.54 - (i % 2) * 0.1, x + 1, 5.32 - Math.max(0, x + 40) * 0.436, 14.76, deco(P.rust)); }
  sign(-49.3, 21.2, 90, 3.6, 1.1, ['BREMSEN? NÖ.'], { y: 1, y0: 5.4, col: P.yellow, ink: '#1d2b3a', both: false }); for (const [x, z] of [[-33, 24.6], [-36, 27.4]]) O(x, x < -34 ? 2.2 : 1.6, z, 0.24, 0.05, 0.75, 8, deco(P.orange));

  /* ======================================================== Rand */
  // Glatt, damit kein Haken an der Luft hält
  for (const q of [[-51.5, -7, -40.5, -50, 45, 40.5], [50, -7, -40.5, 51.5, 45, 40.5], [-50, -7, -40.5, 50, 45, -39.4], [-50, -7, 39, 50, 45, 40.5]]) sl(skywall(...q));
  sl(skywall(S0, TOP + 0.25, N0 + IN, S1, 44.9, 39)); sl(skywall(Q.x0, 13.2, Q.z0, Q.x1, 44.8, 39));

  pour();
  // Startpunkte: keiner sieht einen anderen (geprüft auf 0,9 bis 1,7 m Höhe), und vom Stellwerk aus sieht man keinen
  for (const [x, z, a, b, y = 0] of [[47.5, -21.5, 37.5, -21.5], [38, 27, 33, 18, BED], [26.5, 22, 16.5, 22, BED], [21, -1, 11, -1], [20.5, -20, 11.3, -23.8], [4, -3.5, -6, -3.5], [-5, -9.5, 2.1, -16.6], [-23.75, 6.45, -23.75, 16.45], [-47, -12.5, -47, -2.5, BED], [-26, -23, -16.8, -19.2], [-20, -32, -10.8, -28.2], [8.5, -33.5, 1.4, -26.4], [5.5, 5.5, 5.5, -4.5, TUN], [8.5, -21.5, 1.4, -14.4, TUN], [-15.5, 32.5, -8.4, 25.4], [-42.5, -30.5, -42.5, -20.5, BED]]) spawn(x, y, z, a, b);
  Object.assign(k.spawns[0], { yaw: 104 * Math.PI / 180, fixed: true }); // knapp am Blumenkübel vorbei

  /* ============== Draußen: Bahndamm im Süden, alle paar Sekunden rauscht ein Zug durch, ohne Halt */
  props.box.push({ p: [0, 0.2, 47], s: [420, 2.6, 13], c: lin(0x7c8a44) }, { p: [0, 1.6, 47], s: [420, 0.3, 9.4], c: lin(P.ballast) }); for (const z of [44, 45.5, 48.5, 50]) props.box.push({ p: [0, 1.83, z], s: [420, 0.16, 0.12], c: lin(0xb9a48c) });
  for (let i = -8; i <= 8; i++) props.box.push({ p: [i * 24 + 7, 5, 42.4], s: [0.3, 8, 0.3], c: lin(P.green2) }, { p: [i * 24 + 7, 8.6, 45.6], s: [0.16, 0.16, 6.6], c: lin(P.green2) }); for (const z of [44.75, 49.2]) props.box.push({ p: [0, 7.9, z], s: [420, 0.05, 0.05], c: lin(P.dark) });
  const zug = (cols, n) => { const box = []; for (let i = 0; i < n; i++) { const z = i * 11.2, c = lin(cols[i % cols.length]); box.push({ p: [0, 2, z], s: [2.9, 3, 10.7], c }, { p: [0, 3.65, z], s: [2.6, 0.34, 10.4], c: lin(0xc9ccd0) }, { p: [0, 0.4, z], s: [2.4, 0.6, 9.6], c: lin(P.dark) }, { p: [0, 2.35, z], s: [2.96, 0.95, 9.4], c: lin(P.navy) }); } box.push({ p: [0, 2.5, -5.4], s: [2.4, 1, 0.12], c: lin(P.navy) }, ...[-0.9, 0.9].map((u) => ({ p: [u, 1, -5.42], s: [0.45, 0.35, 0.1], c: [5, 4.6, 3.6], haze: 0 }))); return { box }; };
  movers.push({ parts: zug([P.white, P.white, P.blue], 7), path: [[-230, 1.7, 44.75], [230, 1.7, 44.75]], speed: 38, count: 1, pause: 3.5, sound: 'amb.train' }, { parts: zug([P.green, P.rust, P.yellow, P.rust], 9), path: [[230, 1.7, 49.25], [-230, 1.7, 49.25]], speed: 21, count: 1, pause: 5, phase: 0.4, sound: 'amb.train' });
  // Bad Hüpfingen: drei Häuserreihen im Norden und Osten, zwei im Westen und hinter dem Bahndamm, zwei Straßen mit Verkehr
  { let q = 4711; const zu = (a = 0, b = 1) => a + (q = q * 16807 % 2147483647) / 2147483647 * (b - a), aus = (l) => l[Math.floor(zu(0, l.length))], FA = [0xd9b98a, 0xb8674a, 0xe2d4b4, 0x8fae9a, 0xc98d5f, 0xcfc6b0, 0xa9b7bd, 0xd6a07a], DA = [P.rust, P.slate, 0x7a3b2c, 0x5a4a44];
    const bau = (x, z, w, d, h, to, hoch) => { const hz = Math.min(0.46, 0.05 + Math.hypot(Math.max(0, Math.abs(x) - 50), Math.max(0, Math.abs(z) - 40)) / 230), c = aus(FA), r = aus(DA); klotz(x - w / 2, -1, z - d / 2, x + w / 2, h, z + d / 2, c, hz);
      if (hoch) klotz(x - w / 2 - 0.3, h, z - d / 2 - 0.3, x + w / 2 + 0.3, h + 0.5, z + d / 2 + 0.3, r, hz); else { const alongX = to === 'n' || to === 's', b = (alongX ? d : w) * 0.74; props.box.push({ p: [x, h, z], s: alongX ? [w + 0.7, b, b] : [b, b, d + 0.7], c: lin(r), haze: hz, [alongX ? 'rx' : 'rz']: Math.PI / 4 }); if (zu() < 0.6) klotz(x + w * 0.2, h + 1, z + d * 0.12, x + w * 0.2 + 0.9, h + 5.2, z + d * 0.12 + 0.9, 0x7e4a3b, hz); }
      const L = to === 'n' || to === 's' ? w : d; for (let y = hoch ? h - 6.8 : 1.3; y < h - 1.7; y += 2.8) for (let u = -L / 2 + 1.5; u < L / 2 - 1; u += 2.6) { const g = zu() < 0.16 ? 0xffd98a : 0x26394c, f = to === 's' ? z + d / 2 : to === 'n' ? z - d / 2 : to === 'e' ? x + w / 2 : x - w / 2; if (to === 'n' || to === 's') klotz(x + u - 0.6, y, f - 0.07, x + u + 0.6, y + 1.5, f + 0.07, g, hz); else klotz(f - 0.07, y, z + u - 0.6, f + 0.07, y + 1.5, z + u + 0.6, g, hz); } };
    const reihe = (n, f) => { let t = 0; for (let i = 0; i < n; i++) { const b = zu(8.5, 11.5); f(t + b / 2, b); t += b + (zu() < 0.25 ? 3.5 : 0.4); } };
    reihe(16, (t, b) => bau(-100 + t, -63, b, 9, zu(6, 9.5), 's')); reihe(15, (t, b) => bau(-96 + t, -79, b, 10, zu(9, 12.5), 's')); reihe(10, (t, b) => bau(-90 + t * 1.5, -99, b * 1.3, 12, zu(15, 23), 's', true));
    reihe(8, (t, b) => bau(74, -56 + t, 9, b, zu(6, 9.5), 'w')); reihe(9, (t, b) => bau(90, -60 + t, 10, b, zu(9, 13), 'w')); reihe(6, (t, b) => bau(112, -58 + t * 1.5, 12, b * 1.3, zu(15, 24), 'w', true));
    reihe(9, (t, b) => bau(-66, -52 + t, 9, b, zu(6, 9), 'e')); reihe(8, (t, b) => bau(-84, -48 + t, 10, b, zu(9, 13), 'e')); reihe(16, (t, b) => bau(-88 + t, 64, b, 9, zu(6, 9.5), 'n')); reihe(9, (t, b) => bau(-84 + t * 1.6, 84, b * 1.3, 11, zu(12, 18), 'n', true));
    klotz(-125, -1.2, -56, 66, -0.93, -48.5, 0x5a5e63, 0.06); klotz(58.6, -1.2, -120, 66, -0.92, 41, 0x5a5e63, 0.06); klotz(-125, -1.2, -58, 58, -0.85, -56, 0xa49c8c, 0.06); klotz(66, -1.2, -58, 68.4, -0.85, 41, 0xa49c8c, 0.06); for (let i = 0; i < 26; i++) klotz(-122 + i * 7, -0.94, -52.4, -119 + i * 7, -0.91, -52.15, 0xe6e0d2, 0.06); for (let i = 0; i < 20; i++) klotz(62.2, -0.93, -112 + i * 7.4, 62.45, -0.9, -109 + i * 7.4, 0xe6e0d2, 0.06);
    klotz(-34, -1, -86, -26, 21, -78, 0xcfc6b0, 0.2); props.cone.push({ p: [-30, 28.5, -82], s: [11, 15, 11], c: lin(P.copper), haze: 0.2 }); for (const y of [9, 15]) klotz(-31, y, -78.1, -29, y + 3, -77.9, P.navy, 0.2); // Kirche
    for (const [n, f] of [[17, (i) => [-112 + i * 10.6, -57]], [9, (i) => [67.2, -50 + i * 10]], [12, (i) => [-57, -46 + i * 8.4]], [15, (i) => [-90 + i * 12.4, 57.4]]]) for (let i = 0; i < n; i++) { const [x, z] = f(i), h = zu(3.6, 5.4); props.cyl.push({ p: [x, h * 0.3 - 1, z], s: [0.34, h * 0.7, 0.34], c: lin(0x6b4a30), haze: 0.08 }); props.ico.push({ p: [x, h * 0.86 - 1, z], s: [h * 0.62, h * 0.7, h * 0.62], c: lin(aus([0x5a9a3c, 0x6fa63f, 0x4d8c37])), haze: 0.08 }); }
    const auto = (c) => ({ box: [{ p: [0, 0.62, 0], s: [1.8, 0.66, 4.2], c: lin(c), haze: 0.05 }, { p: [0, 1.2, 0.2], s: [1.6, 0.56, 2.2], c: lin(P.navy), haze: 0.05 }, { p: [0, 1.5, 0.2], s: [1.5, 0.08, 1.9], c: lin(c), haze: 0.05 }, ...[-1.3, 1.3].map((v) => ({ p: [0, 0.28, v], s: [1.86, 0.56, 0.6], c: lin(P.black), haze: 0.05 }))] });
    for (const [c, a, b, speed, count, phase] of [[P.red, [-125, -0.93, -50.6], [58, -0.93, -50.6], 12, 3, 0], [P.white, [58, -0.93, -54], [-125, -0.93, -54], 10, 3, 0.3], [P.taxi, [64.4, -0.92, 41], [64.4, -0.92, -120], 11, 2, 0.1], [P.blue, [60.6, -0.92, -120], [60.6, -0.92, 41], 13, 2, 0.6]]) movers.push({ parts: auto(c), path: [a, b], speed, count, pause: 0, phase, sound: 'amb.car' });
  }

  return {
    id: 'bahnhof', name: 'Bahnhof', mode: 'ffa', solids: k.solids, decor: k.decor, labels: k.labels, pads: k.pads, boosts: k.boosts, lamps: k.lamps, radars: k.radars, spawns: k.spawns, rings: ringsAt(k.spawns, [[13, -0.9, 0], [-45, 5.4, 19], [-18, 4.4, -35], [46, -0.9, 29], [-46, -0.9, -15], [16, 4.4, -33], [42, 0, -2], [-21, -0.9, 20], [-2, 0, -29], [-37, -0.9, 0], [27, 0, -6], [-10, 0, -9]]),
    life: { birds: { n: 16, size: 0.72, body: 0x4f5966, wing: 0x65707c, tip: 0x262c33, beak: 0xa0525a } }, // Tauben. Es ist ein Bahnhof
    echo: [{ min: [2, -5, -30], max: [7.6, -1.2, 15], t60: 2.6, wet: 0.55 }, { min: [7.6, -5, -23], max: [31, -1.2, -19.6], t60: 2.2, wet: 0.5 }, { min: [-10, 0, -39], max: [10, 9, -25.4], t60: 1.7, wet: 0.3 }, { min: [-30, 0, 26.5], max: [24.2, 13, 38.6], t60: 1.2, wet: 0.2 }],
    sounds: [{ name: 'amb.diesel', at: [8, 0.8, -3.9], gain: 0.6 }, { name: 'amb.snore', at: [-0.6, 1.4, -38.3] }, { name: 'amb.flies', at: [-21.3, 1.6, -38.4] }, { name: 'amb.cat', at: [-18.7, 1.2, 6.4], every: [25, 70] }, { name: 'amb.clock', at: [-28.6, 13, -25] }, { name: 'amb.brook', at: [35, 1, -15] }, { name: 'amb.fire', at: [-17.6, 1.2, -15.8] }, { name: 'amb.sizzle', at: [12.6, 1.2, 6.2] }, { name: 'amb.drip', at: [15, -4.5, -21.4] }, { name: 'amb.box', at: [19, 1.2, -36.6] }, { name: 'amb.motor', at: [45.8, 1, -8.4] }, { name: 'amb.fridge', at: [-9.6, 1, -26.4] }],
    killY: -12, low: -5.6, min: [-50.5, -6, -39.5], max: [50.5, 21, 39.5], sun: [-0.52, 0.66, 0.54],
    light: { sun: [2.35, 1.90, 1.34], zenith: [0.30, 0.48, 0.80], horizon: [0.94, 0.84, 0.70], sea: [0.30, 0.25, 0.18], deep: [0.05, 0.26, 0.64] },
    water: null, far: 'none', menu: { at: [-6, 9, -2], r: 36, up: 24 },
    podium: { yaw: 3.534, at: [[41, 0.85, 4], [42.95, 0, 3.73], [39.44, 0, 5.19]], far: 5.6, low: 0.5, look: 1.2 }, // Siegerehrung auf der Taxihaube: viel Himmel fürs Feuerwerk, dahinter Uhr, Surfdach und Brunnen
    env: { bounce: [0.72, 0.63, 0.52], far: 'village', haze: [0.93, 0.83, 0.70], sky: { top: [0.06, 0.27, 0.66], horizon: [0.98, 0.82, 0.62], ground: [0.52, 0.47, 0.36] }, clouds: { count: 15 }, ground: { y: -1, color: [0.20, 0.26, 0.10], hole: [-50.4, -39.4, 50.4, 39.4] }, props, movers, fog: { near: 110, far: 720 } },
  };
}

export const routes = [
  // Pflicht 1: Surframpe
  { name: 'Surframpe: Platte, Dach, Uhr', skill: 'easy', from: [-43, 5.4, -1], via: [[-48, 5.4, -6, 1.6], [-34, 12.3, -5.9], [-10, 11, -6.4, 4], [18, 9, -5.6, 3], [23.4, 6.5, -5.4, 2.4]], to: [36, 0, -4], r: 6, tmax: 14 },
  { name: 'Surframpe: vom Uhrturm über den First', skill: 'normal', from: [-24.6, 16.5, -28.6], speed: 8, via: [[-22, 13.6, -18], [-12, 14.5, -9], [18, 8.4, -5.4, 3], [23.4, 6.5, -5.4, 2.4]], to: [38, 0, -4], r: 6, tmax: 12 },
  // Pflicht 2: Stellwerk 1
  { name: 'Stellwerk 1: Aufzugschacht und zwei Lücken', skill: 'normal', from: [-24.4, 0, 28.6], via: [[-27.9, 0, 29.4, 1.6], [-28, 0.5, 32.5, 1.6], [-28, 5, 32.5], [-25.2, 9.6, 31.6, 1.3], [-23.1, 9.6, 31.4, 1.1], [-21, 9.6, 33.6, 1.4], [-11, 9.6, 31.2, 1.6], [3.6, 9.6, 32.4, 2.4], [8.8, 9.6, 33.9, 1.6], [12.6, 9.6, 33.2, 2], [23.6, 10.2, 31.7, 1.8]], to: [27, 9.6, 31.4], r: 2.8, tmax: 20 },
  { name: 'Stellwerk 1: Förderbrücke', skill: 'normal', from: [-10.5, 0, 25.2], via: [[-6, 0.2, 25, 1.4], [-6, 5, 24.8], [-5, 9.6, 26.4, 1.6], [-2.9, 9.6, 26.7, 1.2], [-0.7, 9.6, 24.6, 1.3], [9.3, 9.6, 26.6, 1.5], [12.6, 9.6, 26.2, 1.6], [23.6, 10.2, 25.3, 1.6]], to: [27, 9.6, 26], r: 2.6, tmax: 18 },
  // Speed-Linie, eine geschlossene Runde
  { name: 'Speed 1: Vorplatz in den Güterhof', skill: 'easy', speed: 13, from: [36, 0, -4], via: [[36.8, 0, 9, 3]], to: [32, -0.9, 19], r: 4, tmax: 6 },
  { name: 'Speed 2: Palettenhops nach Westen', skill: 'normal', speed: 13, from: [35.5, -0.9, 20.4], via: [[31.5, -0.15, 20.4, 2], [22.6, -0.15, 19.6, 2.2], [13.6, -0.15, 19.2, 2.2]], to: [-17, -0.9, 19.4], r: 4, tmax: 8 },
  { name: 'Speed 3: über den Erdhügel zur Brücke', skill: 'easy', speed: 13, from: [-15, -0.9, 19.4], via: [[-30, 2, 19, 4]], to: [-43, 5.4, 10], r: 3.5, tmax: 7 },
  { name: 'Speed 4: Brücke, Platte, Hallendach, Uhr', skill: 'easy', speed: 13, from: [-43, 5.4, 11], via: [[-48, 5.4, -6, 1.6], [-34, 12.3, -5.9, 3], [-10, 11, -6.4, 4], [18, 9, -5.6, 3], [23.4, 6.5, -5.4, 2.4]], to: [36, 0, -4], r: 6, tmax: 14 },
  // Hüpfstrecken
  { name: 'Hops: über die Dachkästen vom Regionalzug', skill: 'easy', speed: 8, from: [9.8, 0.6, -3.9], via: [[4, 3.3, -3.9, 2], [-2, 3.95, -3.9, 1.6], [-9.5, 3.95, -3.9, 1.6], [-17, 3.95, -3.9, 1.6]], to: [-32, 3.3, -3.9], r: 2, tmax: 9 },
  // Wandläufe
  { name: 'Wandlauf: unter dem Bahnhofsschild', skill: 'easy', speed: 10, from: [18.6, 4.4, -23.4], via: [[11, 5, -24], [0, 6, -24.4]], to: [-13.6, 4.4, -23.6], r: 3, tmax: 6 },
  { name: 'Wandlauf: Lärmschutzwand', skill: 'easy', speed: 10, from: [2.6, -0.9, 16.6], via: [[-4, 0.6, 16.2], [-14, 1.4, 16.1]], to: [-24, -0.6, 16.4], r: 3, tmax: 6 },
  { name: 'Wandlauf: Hallo-Hallo-Tunnel', skill: 'easy', speed: 11, from: [3.4, -4.9, -1], via: [[2.6, -3.6, -8], [2.6, -3.4, -20]], to: [3.4, -3, -31.6], r: 3, tmax: 6 },
  // Walljump-Schächte
  { name: 'Walljumps im Uhrturm', skill: 'easy', from: [-28.6, 0, -22.8], via: [[-28.6, 0, -28, 1.6], [-28.6, 6, -28.4], [-28.6, 12, -28.4], [-28.6, 16, -27]], to: [-25, 16.5, -28.4], r: 2.4, tmax: 14 },
  { name: 'Walljumps im Aufzugschacht', skill: 'easy', from: [-24.4, 0, 28.6], via: [[-27.9, 0, 29.4, 1.6], [-28, 0.5, 32.5, 1.6], [-28, 5, 32.5], [-27, 9.4, 32.5, 2]], to: [-22, 9.6, 32.5], r: 2.4, tmax: 12 },
  // Rutschhänge
  { name: 'Rutsche: Schalterhalle in den Tunnel', skill: 'easy', speed: 8, slide: true, from: [6, 0, -38], via: [[6, -2.6, -32]], to: [5, -4.9, -10], r: 3, tmax: 6 },
  { name: 'Rutsche: Erdhügel in den Güterhof', skill: 'easy', speed: 8, slide: true, from: [-43, 5.4, 19], via: [[-34, 3.6, 19.4]], to: [-14, -0.9, 19.4], r: 3.4, tmax: 6 },
  // Haken
  { name: 'Haken: Emmas Schornstein aufs Vordach', skill: 'normal', from: [-1, 0, -20], via: [[-6, 4.6, -19]], hooks: [[-9.1, 3.75, -15.8]], to: [-14, 4.4, -23], r: 3, tmax: 6 },
  { name: 'Haken: Portalkran auf den Container', skill: 'easy', from: [27, -0.9, 22], via: [[34, 5, 25]], hooks: [[36.6, 8.8, 26.7]], to: [42, 6.4, 26.7], r: 3, tmax: 7 },
  // Nordrunde
  { name: 'Nordrunde: Springbrunnen aufs Hallendach', skill: 'easy', from: [41, 0, -9], via: [[35, 1.1, -15, 1.4]], to: [5, 9.4, -29], r: 4, tmax: 8 },
  { name: 'Nordrunde: Vordach, Platte, Surframpe, Uhr', skill: 'easy', speed: 9, from: [-8, 4.4, -23.4], via: [[-20.4, 4.4, -29.4, 1.6], [-12, 14.4, -14.6, 3], [-4, 10.4, -5.8, 4], [18, 9, -5.6, 3], [23.4, 6.5, -5.4, 2.4]], to: [36, 0, -4], r: 6, tmax: 14 },
];
