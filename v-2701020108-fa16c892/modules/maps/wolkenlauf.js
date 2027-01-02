// „Wolkenlauf“: Parcours über den Wolken. Eine große Schleife um die Kirmesinsel, von der Startinsel bis zum goldenen Tor darunter.
// 1 Hop-Inseln, 2 Luftschiff-Schlucht, 3 Himmelswal, 4 Glockenturm, 5 Ballonfahrt, 6 Regenbogen, 7 Himmelssee.
import { createMapKit, hullOf, MOVE } from './kit.js';

const RAD = Math.PI / 180, SEE = 12;

// Eigene Achsen für schräg stehende Teile: Ursprung [x, z], Blickrichtung deg. Punkte darin: u nach vorn, y hoch, v nach rechts.
const achse = (x, z, deg) => {
  const f = [-Math.sin(deg * RAD), -Math.cos(deg * RAD)], r = [Math.cos(deg * RAD), -Math.sin(deg * RAD)];
  return { deg, p: (u, y, v = 0) => [x + f[0] * u + r[0] * v, y, z + f[1] * u + r[1] * v] };
};

/* ================================================================ Strecke (Fußhöhen) */
// Hop-Inseln [x, y, z, r]. Jede zweite liegt außen im Bogen, die lässt man auf der schnellen Linie aus.
const HOPS = [
  [-78.5, 35.2, 95, 2.5], [-76.8, 35.6, 86, 2.3], [-85.4, 35.9, 83, 2.5], [-94.4, 36.2, 81.2, 2.3], [-94, 36.6, 72, 2.5], [-89.5, 36.9, 64.1, 2.3],
  [-96.8, 37.2, 58.7, 2.5], [-102.3, 37.5, 51.2, 2.3], [-95.8, 37.8, 44.5, 2.5], [-93.5, 38, 35.4, 2.3], [-101.9, 38.3, 31.4, 2.5],
];
// Wände der Schlucht: Mitte der Gasse [x, z], Richtung, Seite (-1 links, 1 rechts)
const GASSE = 3.4, WAENDE = [[-110.6, 1.4, 8, -1], [-110.6, -15.6, -7, 1], [-106.2, -32, -23, -1], [-97.4, -46.6, -39, 1], [-85, -58.2, -55, -1]];
// Wal, Landewiese und Turm liegen auf einer Achse
const WAL = achse(-56.2, -69.7, -78), T0 = 128; // Turm beginnt bei u = 128
// Rücken des Wals [u, y]: Kopf, Hang, Schwanzflosse als Schanze
const RUECKEN = (() => {
  const p = [[0, 37]];
  for (const [d, deg] of [[5, 0], [2.6, 5], [2.6, 10], [2.6, 15], [2.6, 19.5], [28, 23], [3, 18], [3, 12], [3, 6], [3, 0], [2.6, -6], [2.6, -12], [2.6, -17], [2.6, -21]]) { const [u, y] = p.at(-1); p.push([u + d, y - Math.tan(deg * RAD) * d]); }
  return p;
})();
const ruecken = (u) => { let i = 1; while (i < RUECKEN.length - 1 && RUECKEN[i][0] < u) i++; const [a, b] = [RUECKEN[i - 1], RUECKEN[i]]; return a[1] + (b[1] - a[1]) * (u - a[0]) / (b[0] - a[0]); };
// Ballonfahrt: Heißluftdüse (Platte, gibt nur Höhe), zwei Hakenpunkte unter den Körben, dazwischen Inseln [x, y, z, r]
const DUESE = [76.5, 28.4, -79.5], BALLONS = [[82.6, 42, -50.6], [69, 48.6, -15.2]];
const KORBINSELN = [[76.5, 28.4, -79.5, 2.6], [84, 33, -70.2, 3], [89.6, 33.6, -62.4, 2.6], [77.6, 38, -40.4, 3.2], [70, 38.6, -37.2, 2.3], [62.4, 39.2, -32.8, 2.3], [60.2, 39.8, -24.1, 2.4]];
// Regenbogen: Fahrspur (Anfang, Richtung), Grathöhe Anfang und Ende, Seite der Schräge
const BOGEN = [[79, 6, 172, 42.5, 39.5, 1], [69.6, 55.8, 130, 35, 32, -1], [29.3, 86.5, 90, 27.5, 24.5, 1]].map(([x, z, deg, y0, y1, side]) => ({ ...achse(x, z, deg), y0, y1, side }));
const LANG = 44, NEBEN = 4, spur = (b, u, v = 0, runter = 0) => b.p(u, b.y0 + (b.y1 - b.y0) * u / LANG - runter, v);
const ROSEN = [[-59, 83], [-66, 87], [-73.5, 84], [-80.5, 87.5]];

const F = {
  gras: 0x548f38, gras2: 0x6a9c3c, fels: 0x8a7a72, erde: 0x7d5a3f, holz: 0xb9854f, dunkel: 0x6b4a33, rot: 0xd2432f, gelb: 0xf0ae27, petrol: 0x2a9385, lila: 0x7a5cc9, rosa: 0xe4668f, creme: 0xeadfc6,
  blau: 0x3c78b4, orange: 0xec8a2c, minze: 0x74c4a4, gold: 0xf2b632, stein: 0xb9ab98, wal: 0x3f6f9f, bauch: 0xdfd9cb, schwarz: 0x232a35, weiss: 0xf1efe8, sand: 0xe2c68c,
};
const lin = (h, k = 1) => [16, 8, 0].map((s) => (((h >> s) & 255) / 255) ** 2.2 * k);

export function buildMap() {
  const k = createMapKit(23), { B, R, O, beam, put, ramp, blob, tree, pine, text, spawn, zone, surf, rnd, BOX, labels } = k;
  const P = { box: [], cone: [], cyl: [], rock: [], ico: [] }, movers = []; // billige Deko ohne Kollision, bewegte Deko

  /* ================================================================ Bausteine */
  // Hülle ohne Kerben: Punkte, die nur innerhalb einer Fläche liegen, fallen aus dem Rand heraus
  const hull = (punkte, o) => {
    const [v, flaechen] = hullOf(punkte), minus = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], kreuz = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    return put(v, flaechen.map((f) => {
      for (let i = 0; f.length > 3 && i < f.length; i++) {
        const m = f.reduce((q, _, j) => { const c = kreuz(minus(v[f[j]], v[f[0]]), minus(v[f[(j + 1) % f.length]], v[f[0]])); return [q[0] + c[0], q[1] + c[1], q[2] + c[2]]; }, [0, 0, 0]);
        const a = minus(v[f[i]], v[f.at(i - 1)]), b = minus(v[f[(i + 1) % f.length]], v[f[i]]), c = kreuz(a, b);
        if ((c[0] * m[0] + c[1] * m[1] + c[2] * m[2]) / (Math.hypot(...a) * Math.hypot(...b) * Math.hypot(...m)) < -0.004) { f = f.filter((_, j) => j !== i); i = -1; }
      }
      return f;
    }), o);
  };
  const deko = (col, o) => ({ decor: true, mat: 'plain', col, cell: 4, ...o });
  // Quader, Hülle, Balken und Schrift auf einer Achse. Schrift: 0 schaut dem Läufer entgegen, 90 nach rechts, -90 nach links, 180 nach vorn
  const Q = (a, u0, y0, v0, u1, y1, v1, o) => put([[u1, y0, v0], [u1, y0, v1], [u0, y0, v1], [u0, y0, v0], [u1, y1, v0], [u1, y1, v1], [u0, y1, v1], [u0, y1, v0]].map((q) => a.p(...q)), BOX, { dir: a.deg, ...o });
  const H = (a, pts, o) => hull(pts.map((q) => a.p(...q)), { dir: a.deg, ...o });
  const S = (a, p, q, w, h, o) => beam(a.p(...p), a.p(...q), w, h, deko(F.schwarz, o));
  const TX = (a, t, u, y, v, dreh, w, h, ink, big) => text(t, ...a.p(u, y, v), a.deg + dreh, w, h, ink, big);
  // Schlauch aus Ringen: pts = Mittelpunkte, rad = Radien
  const schlauch = (pts, rad, n, o) => {
    const ringe = pts.map((c, i) => {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], d = [0, 1, 2].map((q) => b[q] - a[q]), l = Math.hypot(...d), t = d.map((q) => q / l);
      const e = Math.abs(t[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], s = [t[1] * e[2] - t[2] * e[1], t[2] * e[0] - t[0] * e[2], t[0] * e[1] - t[1] * e[0]], m = Math.hypot(...s), r = s.map((q) => q / m), w = [r[1] * t[2] - r[2] * t[1], r[2] * t[0] - r[0] * t[2], r[0] * t[1] - r[1] * t[0]];
      return Array.from({ length: n }, (_, j) => { const f = j / n * 6.2832; return [0, 1, 2].map((q) => c[q] + (r[q] * Math.cos(f) + w[q] * Math.sin(f)) * rad[i]); });
    });
    for (let i = 0; i + 1 < ringe.length; i++) hull([...ringe[i], ...ringe[i + 1]], typeof o === 'function' ? o(i) : o);
  };
  // Scheibe an einer Wand (Uhr, Backe): Mitte, Richtung der Normalen in Grad (wie Schrift), Radius
  const scheibe = (c, yaw, r, d, n, o) => { const s = [Math.cos(yaw * RAD), -Math.sin(yaw * RAD)], m = [Math.sin(yaw * RAD), Math.cos(yaw * RAD)]; return hull([0, d].flatMap((q) => Array.from({ length: n }, (_, i) => { const f = (i + 0.5) / n * 6.2832; return [c[0] + s[0] * Math.cos(f) * r + m[0] * q, c[1] + Math.sin(f) * r, c[2] + s[1] * Math.cos(f) * r + m[1] * q]; })), deko(F.weiss, o)); };

  // Uhr an einer Wand: Mitte, Blickrichtung, Radius, Stunden- und Minutenzeiger im Bogenmaß
  const uhr = (c, yaw, r, h, m, rand = F.gold, q = r / 2.1) => {
    const s = [Math.cos(yaw * RAD), -Math.sin(yaw * RAD)], n = [Math.sin(yaw * RAD), Math.cos(yaw * RAD)], at = (a, w, d) => [c[0] + s[0] * Math.sin(a) * w + n[0] * d, c[1] + Math.cos(a) * w, c[2] + s[1] * Math.sin(a) * w + n[1] * d], D = deko(F.schwarz, { thin: true });
    scheibe(c, yaw, r, 0.12, 16, { col: rand }); scheibe(at(0, 0, 0.1), yaw, r * 0.88, 0.08, 16, { col: F.weiss });
    for (let i = 0; i < 12; i++) beam(at(i / 6 * Math.PI, 1.45 * q, 0.2), at(i / 6 * Math.PI, 1.7 * q, 0.2), (i % 3 ? 0.07 : 0.16) * q, 0.05, D);
    beam(at(0, 0, 0.22), at(m, 1.45 * q, 0.22), 0.12 * q, 0.05, D); beam(at(0, 0, 0.25), at(h, 0.95 * q, 0.25), 0.18 * q, 0.05, D);
  };

  // Blumen und Büschel am Rand einer Insel, Wölkchen
  const BLUETEN = [0xf27ba5, 0xffd447, 0xf4f1ea, 0xe8503a, 0xb78bf0].map((h) => lin(h));
  const blumen = (x, y, z, r, n, r0 = 0.55) => { for (let i = 0; i < n; i++) { const a = rnd(6.28), q = r * Math.sqrt(rnd(r0 * r0, 0.94)), px = x + Math.cos(a) * q, pz = z + Math.sin(a) * q; if (i % 3) { const s = rnd(0.16, 0.28); P.ico.push({ p: [px, y + 0.2, pz], s: [s, s * 0.7, s], c: BLUETEN[i % 5], haze: 0.02 }); } else P.cone.push({ p: [px, y + 0.18, pz], s: [0.3, rnd(0.3, 0.55), 0.3], ry: rnd(6), c: lin(0x3f7d2c), haze: 0.02 }); } };
  const puff = (x, y, z, s, sy = 0.55, haze = 0.05) => P.ico.push({ p: [x, y, z], s: [s, s * sy, s], ry: rnd(6), c: [1.18, 1.17, 1.24], haze });
  const wolke = (x, y, z, s, n = 5, breit = 1) => { for (let i = 0; i < n; i++) { const a = i / n * 6.28 + rnd(1), q = s * rnd(0.35, 0.8); puff(x + Math.cos(a) * q * breit, y + rnd(-0.12, 0.12) * s, z + Math.sin(a) * q, s * rnd(0.7, 1.1)); } };

  // Schwebende Insel: Rasen, Erdschicht, Felszapfen
  const insel = (x, y, z, r, { tief = r * 1.5, n = 10, gras = F.gras, fels = F.fels, bunt = Math.round(r * 3.2) } = {}) => {
    O(x, y - 0.55, z, r * 0.96, r, 0.55, n, { mat: 'grass', col: gras, cell: 2.4, foot: 'sand' });
    O(x, y - 1.25, z, r * 0.8, r * 0.93, 0.7, n, { mat: 'rock', col: F.erde, cell: 3 });
    const p = []; for (const [t, w] of [[0, 0.8], [0.45, 0.56], [1, 0.12]]) for (let i = 0; i < 7; i++) { const a = i / 7 * 6.2832 + t, q = r * w * rnd(0.82, 1.08); p.push([x + Math.cos(a) * q, y - 1.25 - (tief - 1.25) * t * rnd(0.92, 1.05), z + Math.sin(a) * q]); }
    hull(p, { mat: 'rock', col: fels, cell: 3 });
    if (bunt) blumen(x, y, z, r, bunt);
  };
  // Holzschild auf zwei Pfosten. deg = Blickrichtung des Läufers, der es liest
  const schild = (x, y, z, deg, zeilen, { w = 2.8, h = 0.62, hoch = 1.0, col = F.holz, ink = '#fff6df' } = {}) => {
    const a = achse(x, z, deg), n = zeilen.length, H0 = y + hoch;
    for (const s of [-1, 1]) Q(a, 0.06, y, s * w * 0.4 - 0.06, 0.18, H0 + n * h + 0.12, s * w * 0.4 + 0.06, deko(F.dunkel, { mat: 'wood' }));
    Q(a, -0.05, H0, -w / 2, 0.06, H0 + n * h + 0.1, w / 2, deko(col, { mat: 'wood' }));
    zeilen.forEach((t, i) => TX(a, t, -0.05, H0 + (n - i - 0.5) * h + 0.05, 0, 0, w * 0.92, h * 0.84, ink));
  };
  // Heißluftballon: Hülle in Ringen, Korb, Seile. y = Unterkante der Hakenplatte
  const ballon = (x, y, z, r, cols, { haken = false, n = 12, mat = 'plain', fest = true } = {}) => {
    const o = (col, q) => ({ col, cell: 5, decor: !fest, ...q }), y0 = y + (haken ? 0.35 : 0), m = y0 + 1.5 + r * 0.55;
    if (haken) { O(x, y, z, 1.05, 1.25, 0.35, 8, o(MOVE.hook)); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) B(x + a * 1.35 - 0.12, y - 0.1, z + b * 1.35 - 0.12, x + a * 1.35 + 0.12, y + 0.6, z + b * 1.35 + 0.12, deko(MOVE.hook)); }
    O(x, y0, z, r * 0.17, r * 0.22, 1.3, 8, o(F.holz, { mat: 'wood' })); O(x, y0 + 1.3, z, r * 0.245, r * 0.245, 0.2, 8, o(F.dunkel));
    const prof = [[0, 0.26], [0.42, 0.66], [0.85, 0.93], [1.25, 1], [1.6, 0.9], [1.88, 0.62], [2.02, 0.24]];
    for (let i = 0; i + 1 < prof.length; i++) O(x, m + prof[i][0] * r, z, prof[i][1] * r, prof[i + 1][1] * r, (prof[i + 1][0] - prof[i][0]) * r, n, o(cols[i % cols.length], { mat: i === 3 ? mat : 'plain' }));
    for (const [a, b] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) beam([x + a * r * 0.15, y0 + 1.4, z + b * r * 0.15], [x + a * r * 0.19, m + 0.1, z + b * r * 0.19], 0.07, 0.07, deko(F.dunkel, { thin: true }));
    P.cone.push({ p: [x, y0 + 2.1, z], s: [r * 0.12, r * 0.3, r * 0.12], c: [2.2, 1.0, 0.2], haze: 0 });
  };
  // Haus mit Satteldach
  const haus = (x, y, z, deg, w, t, h, col, dach) => {
    const a = achse(x, z, deg); Q(a, -t / 2, y, -w / 2, t / 2, y + h, w / 2, { col, cell: 3 });
    H(a, [[-t / 2 - 0.4, y + h, -w / 2 - 0.4], [-t / 2 - 0.4, y + h, w / 2 + 0.4], [t / 2 + 0.4, y + h, -w / 2 - 0.4], [t / 2 + 0.4, y + h, w / 2 + 0.4], [-t / 2 - 0.4, y + h + w * 0.55, 0], [t / 2 + 0.4, y + h + w * 0.55, 0]], { col: dach, cell: 3 });
    Q(a, -t / 2 - 0.05, y, -0.55, -t / 2 + 0.1, y + 1.9, 0.55, deko(F.dunkel, { mat: 'wood' })); for (const s of [-1, 1]) Q(a, -t / 2 - 0.05, y + 1.0, s * w * 0.32 - 0.4, -t / 2 + 0.1, y + 1.8, s * w * 0.32 + 0.4, deko(0xffd98a, { mat: 'neon' }));
    Q(a, t * 0.12, y + h + w * 0.2, w * 0.18, t * 0.12 + 0.7, y + h + w * 0.66, w * 0.18 + 0.7, deko(F.stein));
  };
  // Zaun aus Punkten
  const zaun = (pts, col = F.weiss) => { for (let i = 0; i + 1 < pts.length; i++) { const [a, b] = [pts[i], pts[i + 1]], up = (p, h) => [p[0], p[1] + h, p[2]]; beam(up(a, 0.75), up(b, 0.75), 0.08, 0.14, deko(col, { thin: true })); beam(up(a, 0.38), up(b, 0.38), 0.08, 0.14, deko(col, { thin: true })); } for (const p of pts) B(p[0] - 0.08, p[1], p[2] - 0.08, p[0] + 0.08, p[1] + 0.95, p[2] + 0.08, deko(col, { thin: true })); };
  // Wasserfall: Bahn von (x, y0) bis y1, w breit, deg = Richtung, in die das Wasser schaut. Der Schaum läuft als bewegte Deko
  const wasserfall = (x, y0, z, y1, w, deg, { gischt = true } = {}) => {
    const a = achse(x, z, deg); Q(a, 0, y1, -w / 2, 0.3, y0, w / 2, deko(0x79c8e6, { mat: 'ice', cell: 6 })); Q(a, -2.2, y0 - 0.12, -w / 2, 0.45, y0 + 0.03, w / 2, deko(0x79c8e6, { mat: 'ice' }));
    const teile = []; for (let i = 0; i < 5; i++) teile.push({ p: [(i - 2) * w * 0.19 + rnd(-0.1, 0.1) * w, rnd(-1.2, 1.2), 0], s: [rnd(0.14, 0.3) * w, rnd(0.7, 1.6), 0.12], c: [1.05, 1.15, 1.25], haze: 0 });
    movers.push({ parts: { box: teile.map((t) => ({ ...t, ry: deg * RAD })).map((t) => ({ ...t, p: [t.p[0] * Math.cos(deg * RAD), t.p[1], -t.p[0] * Math.sin(deg * RAD)] })) }, path: [a.p(0.42, y0 - 0.9, 0), a.p(0.42, y1 + 0.9, 0)], speed: 11, count: Math.max(4, Math.round((y0 - y1) / 3)), face: false });
    if (gischt) for (let i = 0; i < 7; i++) puff(...a.p(rnd(0.2, 1.8), y1 + rnd(0, 0.9), rnd(-0.6, 0.6) * w), rnd(1.6, 3), 0.7, 0);
  };

  // Felszapfen unter großen Flächen
  const zapfen = (x, y, z, rx, rz, tief, col = F.fels) => { const p = [], d = rnd(1); for (const [t, w] of [[0, 1], [0.4, 0.74], [1, 0.16]]) for (let i = 0; i < 8; i++) { const f = i / 8 * 6.2832 + t + d, q = w * rnd(0.84, 1.06); p.push([x + Math.cos(f) * rx * q, y - tief * t * rnd(0.9, 1.06), z + Math.sin(f) * rz * q]); } hull(p, { mat: 'rock', col, cell: 4 }); };
  const kreisel = (x, y, z, r, n = 8) => Array.from({ length: n }, (_, i) => [x + Math.cos(i / n * 6.2832) * r, y, z + Math.sin(i / n * 6.2832) * r]);
  const pilz = (x, y, z, h, col = F.rot) => { O(x, y, z, h * 0.16, h * 0.12, h * 0.7, 6, deko(F.creme)); O(x, y + h * 0.62, z, h * 0.5, h * 0.12, h * 0.38, 8, deko(col, { mat: 'dots' })); };
  const laterne = (x, y, z, h = 2.6) => { B(x - 0.07, y, z - 0.07, x + 0.07, y + h, z + 0.07, deko(F.schwarz, { thin: true })); O(x, y + h, z, 0.16, 0.24, 0.36, 6, deko(0xffdf9a, { mat: 'neon' })); O(x, y + h + 0.36, z, 0.3, 0.04, 0.22, 6, deko(F.schwarz)); };
  const busch = (x, y, z, s, col = 0x4f9440) => blob(x, y + s * 0.42, z, s * 0.72, s * 0.6, s * 0.72, { decor: true, mat: 'grass', col, cell: 4 });
  // Schaf als billige Deko: Wolle, Kopf, Beine
  const SCHAF = (x = 0, y = 0, z = 0, ry = 0, s = 1) => {
    const c = Math.cos(ry), n = Math.sin(ry), at = (a, b, d) => [x + (a * c + d * n) * s, y + b * s, z + (-a * n + d * c) * s], w = [1.12, 1.1, 1.08], d = lin(0x3a3038), I = (q, e, col) => ({ p: at(...q), s: e.map((v) => v * s), ry, c: col, haze: 0.02 });
    return { ico: [I([0, 0.95, 0], [1.2, 1.0, 1.5], w), I([0.35, 1.2, 0.35], [0.8, 0.7, 0.8], w), I([-0.3, 1.25, -0.2], [0.85, 0.7, 0.9], w), I([0, 1.25, -0.95], [0.5, 0.6, 0.62], d), I([0, 1.55, -0.85], [0.55, 0.35, 0.45], w)], box: [[-0.3, -0.45], [0.3, -0.45], [-0.3, 0.45], [0.3, 0.45]].map(([a, b]) => I([a, 0.25, b], [0.14, 0.55, 0.14], d)).concat([I([0.36, 1.3, -0.9], [0.3, 0.1, 0.16], d), I([-0.36, 1.3, -0.9], [0.3, 0.1, 0.16], d)]) };
  };
  const schaf = (...a) => { const q = SCHAF(...a); P.ico.push(...q.ico); P.box.push(...q.box); };
  const KUH = (x = 0, y = 0, z = 0, ry = 0, s = 1) => {
    const c = Math.cos(ry), n = Math.sin(ry), w = [1.12, 1.1, 1.05], d = [0.03, 0.03, 0.045], I = ([a, b, e], g, col) => ({ p: [x + (a * c + e * n) * s, y + b * s, z + (-a * n + e * c) * s], s: g.map((v) => v * s), ry, c: col, haze: 0.02 });
    return [I([0, 1.25, 0], [1.0, 0.95, 1.95], w), I([0.48, 1.4, 0.35], [0.1, 0.55, 0.75], d), I([-0.48, 1.2, -0.3], [0.1, 0.6, 0.6], d), I([-0.48, 1.45, 0.62], [0.1, 0.4, 0.5], d), I([0.1, 1.7, -0.25], [0.6, 0.1, 0.7], d), I([0, 1.8, -1.25], [0.6, 0.62, 0.75], w), I([0.16, 1.86, -1.2], [0.34, 0.56, 0.56], d), I([0, 1.62, -1.66], [0.52, 0.36, 0.22], lin(0xf2a6ae)), I([0, 0.72, 0.5], [0.42, 0.22, 0.42], lin(0xf2a6ae)),
      ...[[-0.36, -0.75], [0.36, -0.75], [-0.36, 0.75], [0.36, 0.75]].map(([a, b]) => I([a, 0.4, b], [0.2, 0.8, 0.2], a * b > 0 ? w : d)), ...[-1, 1].flatMap((q) => [I([q * 0.45, 1.98, -1.1], [0.34, 0.12, 0.2], d), I([q * 0.2, 2.2, -1.15], [0.09, 0.24, 0.09], lin(F.creme))]), I([0, 1.2, 1.05], [0.08, 0.8, 0.08], d)];
  };

  /* ================================================================ 0 Startinsel */
  insel(-76, 35, 112, 10, { tief: 17, n: 14, bunt: 46 });
  {
    const y = 35;
    // Kiosk
    const K = achse(-69.4, 115.4, 125); Q(K, -1.5, y, -2.2, 1.5, y + 2.7, 2.2, { col: 0xe9c9d4, cell: 3 }); Q(K, 1.45, y + 1.0, -1.6, 1.62, y + 2.1, 1.6, deko(F.schwarz)); Q(K, 1.4, y + 0.9, -1.8, 2.1, y + 1.02, 1.8, deko(F.holz, { mat: 'wood' }));
    H(K, [[1.4, y + 2.9, -2.5], [1.4, y + 2.9, 2.5], [2.9, y + 2.25, -2.5], [2.9, y + 2.25, 2.5], [1.4, y + 2.75, -2.5], [1.4, y + 2.75, 2.5], [2.9, y + 2.1, -2.5], [2.9, y + 2.1, 2.5]], deko(F.rosa, { mat: 'stripes' })); Q(K, -1.7, y + 2.7, -2.4, 1.7, y + 2.95, 2.4, { col: F.weiss, cell: 4 });
    Q(K, 1.2, y + 2.95, -2.1, 1.35, y + 3.9, 2.1, deko(F.lila)); TX(K, 'WOLKENKIOSK', 1.36, y + 3.42, 0, 180, 3.9, 0.7, '#fff6df');
    for (const [v, c] of [[-1.1, F.rosa], [-0.4, F.minze], [0.35, 0xf6e27a], [1.05, 0x9fd0f2]]) { const q = K.p(1.85, 0, v); O(q[0], y + 1.02, q[2], 0.05, 0.05, 0.5, 5, deko(F.creme, { thin: true })); blob(q[0], y + 1.75, q[2], 0.3, 0.32, 0.3, deko(c)); }
    // Quelle, Bach und Wasserfall in den See
    O(-69.2, y - 0.02, 107.6, 1.9, 1.8, 0.06, 9, deko(0x4fb3d9, { mat: 'ice', thin: true })); for (let i = 0; i < 7; i++) { const f = 2.2 + i * 0.75; blob(-69.2 + Math.cos(f) * 2.0, y + 0.1, 107.6 + Math.sin(f) * 2.0, 0.4, 0.32, 0.4, deko(F.stein, { mat: 'rock' })); }
    wasserfall(-68.6, y, 105.3, SEE, 2.6, -45);
    tree(-83.2, y, 116.2, 6.5, { col: 0xe58fb0 }); tree(-79.5, y, 119.4, 7.5, { col: 0xf0a8c0 }); tree(-73.6, y, 119.6, 6, { col: 0xe58fb0 }); busch(-84.4, y, 111.4, 1.5); busch(-76.4, y, 120.3, 1.7); busch(-67.4, y, 111.4, 1.3);
    schild(-81.8, y, 106.8, 28, ['Nicht fallen.', 'Ist weit.'], { w: 3.4 }); schild(-72.3, y, 104.6, -20, ['Leertaste halten,', 'dann fliegst du.'], { w: 3.2, h: 0.56 });
    laterne(-84.6, y, 107.6); laterne(-68.0, y, 113.6);
    zaun([[-85.6, y, 113.6], [-84.2, y, 117], [-81.6, y, 119.9], [-78, y, 121.3], [-74, y, 121.3], [-70.4, y, 119.8], [-67.8, y, 117.2]]);
    schaf(-80.6, y, 113.2, 0.9); schaf(-77.8, y, 116.6, -1.9, 0.8);
  }

  /* ================================================================ 1 Hop-Inseln */
  for (const [x, y, z, r] of HOPS) insel(x, y, z, r);
  {
    const am = (i, f, q = 0.82) => { const [x, y, z, r] = HOPS[i]; return [x + Math.cos(f * RAD) * r * q, y, z + Math.sin(f * RAD) * r * q]; };
    pilz(...am(0, 8), 1.1); pilz(...am(0, 38, 0.75), 0.6); schild(...am(1, -10), 25, ['Jede zweite', 'reicht auch.'], { w: 2.0, h: 0.42, hoch: 0.8 }); pilz(...am(3, 100), 1.3, F.lila); laterne(...am(2, 85), 2.2); schild(...am(4, 180), 20, ['Rasen betreten', 'erwünscht'], { w: 2.1, h: 0.42, hoch: 0.8 });
    pilz(...am(5, 20), 1.2, F.orange); pilz(...am(5, -15), 0.7, F.rot); laterne(...am(6, 150), 2.2); pilz(...am(7, 160), 1.5, F.lila); pilz(...am(7, 130, 0.9), 0.7, F.rosa); pilz(...am(8, 15), 1.0, F.rosa); pilz(...am(9, -30), 1.4, F.rot); laterne(...am(10, 150), 2.2);
    // Strickleitern
    for (const i of [1, 5, 9]) { const [x, y, z, r] = HOPS[i]; for (const q of [-0.22, 0.22]) beam([x + q, y - 0.3, z + r + 0.05], [x + q, y - 4.2, z + r + 0.05], 0.07, 0.07, deko(F.creme, { thin: true })); for (let j = 0; j < 6; j++) beam([x - 0.22, y - 0.9 - j * 0.6, z + r + 0.05], [x + 0.22, y - 0.9 - j * 0.6, z + r + 0.05], 0.06, 0.06, deko(F.holz, { thin: true })); }
  }

  /* ================================================================ 2 Luftschiff-Schlucht */
  insel(-107, 38.5, 18.5, 6.5, { tief: 11, n: 12 });
  const wand = (a, s, rueck) => Q(a, -7, 34.6, s * GASSE + (s < 0 ? -0.35 : 0), 7, 41.8, s * GASSE + (s < 0 ? 0 : 0.35), { mat: 'plain', mats: ['plain', 'plain', 'plain', s < 0 ? 'arrow' : rueck, 'plain', s < 0 ? rueck : 'arrowBack'], col: MOVE.wallrun, foot: 'metal', cell: 2.4 });
  // Luftschiff: achteckiger Rumpf, Laufwand an der Flanke, Gondel, Leitwerk
  const schiff = (a, s, col, col2, name, ink = '#fff6df') => {
    const y = 38.2, w = 4.2, m = s * (GASSE + 0.35 + w), o = { col, cell: 4, foot: 'metal' };
    const ring = (u, q, dy = 0) => [[-1, 0.62], [-0.5, 1], [0.5, 1], [1, 0.62], [1, -0.62], [0.5, -1], [-0.5, -1], [-1, -0.62]].map(([i, j]) => [u, y + dy + j * 5.6 * q, m + i * w * q]);
    wand(a, s, 'plain');
    H(a, [...ring(-7.4, 1), ...ring(7.4, 1)], { ...o, mat: 'stripes' }); H(a, [...ring(7.4, 1), ...ring(12.6, 0.68)], { ...o, col: col2 }); H(a, [...ring(12.6, 0.68), ...ring(16, 0.22)], o);
    H(a, [...ring(-7.4, 1), ...ring(-13, 0.62, 0.3)], { ...o, col: col2 }); H(a, [...ring(-13, 0.62, 0.3), ...ring(-17.5, 0.16, 0.6)], o);
    for (const q of [-1, 1]) H(a, [[-11, y + q * 3.6, m - 0.14], [-11, y + q * 3.6, m + 0.14], [-17, y + q * 0.6, m - 0.14], [-17, y + q * 0.6, m + 0.14], [-19.5, y + q * 6.4, m - 0.14], [-19.5, y + q * 6.4, m + 0.14], [-15.5, y + q * 6.6, m - 0.14], [-15.5, y + q * 6.6, m + 0.14]], { ...o, col: col2 });
    H(a, [[-11.5, y + 0.2, m + s * 2.6], [-11.5, y + 0.5, m + s * 2.6], [-17, y + 0.4, m + s * 0.5], [-17, y + 0.7, m + s * 0.5], [-19, y + 0.4, m + s * 5.8], [-19, y + 0.7, m + s * 5.8], [-15.5, y + 0.4, m + s * 6], [-15.5, y + 0.7, m + s * 6]], { ...o, col: col2 });
    Q(a, -3.4, y - 8.2, m - 1.2, 3.4, y - 6.3, m + 1.2, { col: F.holz, mat: 'wood', cell: 4 }); for (const q of [-1, 1]) Q(a, -2.9, y - 7.35, m + q * 1.2 - 0.04, 2.9, y - 6.65, m + q * 1.2 + 0.04, deko(0xffd98a, { mat: 'neon', cell: 6 }));
    for (const u of [-2.6, 2.6]) for (const q of [-1, 1]) S(a, [u, y - 6.4, m + q * 1.0], [u * 1.2, y - 5.2, m + q * 1.5], 0.14, 0.14, { thin: true });
    S(a, [-18, y - 2.2, m], [-18, y + 3.4, m], 0.3, 0.12, { thin: true }); S(a, [-18, y + 0.6, m - 2.8], [-18, y + 0.6, m + 2.8], 0.12, 0.3, { thin: true });
    TX(a, name, 0, y - 7.75, m - s * 1.2, -s * 90, 6, 0.8, ink, true); Q(a, -5, 41.8, s * (GASSE + 0.1), 5, 43.3, s * (GASSE + 0.1) + s * 0.2, deko(col2, { cell: 5 })); TX(a, name, 0, 42.55, s * (GASSE + 0.1), -s * 90, 9.4, 1.2, ink, true);
  };
  // Segelschiff: das Segel ist die Laufwand, das Deck fängt Leute auf, die runterfallen
  const segler = (a, s, col, segel, name) => {
    const m = s * 3.9, d = 33.2; wand(a, s, segel);
    H(a, [[-8.5, d, m - 2.2], [-8.5, d, m + 2.2], [5, d, m - 2.2], [5, d, m + 2.2], [11, d + 0.0, m], [-7, d - 3, m - 1], [-7, d - 3, m + 1], [6, d - 3, m]], { col, mat: 'wood', cell: 3, foot: 'wood' });
    Q(a, -8.3, d, m + s * 0.2, -5.6, d + 1.5, m + s * 2.1, { col: F.creme, cell: 4 }); Q(a, -8.5, d + 1.5, m + s * 0.0, -5.4, d + 1.7, m + s * 2.2, deko(F.rot));
    S(a, [0, d, m + s * 0.15], [0, 45, m + s * 0.15], 0.36, 0.36, { col: F.dunkel, mat: 'wood' });
    for (const y of [34.4, 41.95]) S(a, [-7.6, y, m - s * 0.1], [7.6, y, m - s * 0.1], 0.26, 0.26, { col: F.dunkel, mat: 'wood' });
    H(a, [[0.2, 45, m], [0.2, 43.8, m], [0.2, 45, m + 0.06], [0.2, 43.8, m + 0.06], [2.6, 44.7, m], [2.6, 44.7, m + 0.06]], deko(F.rosa)); O(...a.p(0, 0, m + s * 0.15).map((v, i) => (i === 1 ? 42.4 : v)), 0.7, 0.95, 0.9, 8, deko(F.holz, { mat: 'wood' }));
    S(a, [9.2, d - 0.1, m], [13.6, d + 1.5, m], 0.2, 0.2, { col: F.dunkel }); S(a, [13.4, d + 1.5, m], [0, 44.4, m], 0.06, 0.06, { thin: true }); S(a, [-8.4, d + 1.6, m + s * 1], [0, 44.4, m], 0.06, 0.06, { thin: true });
    TX(a, name, -1, d - 1.0, m - s * 1.72, -s * 90, 8, 0.9, '#fff6df');
  };
  const [w1, w2, w3, w4, w5] = WAENDE.map(([x, z, deg]) => achse(x, z, deg));
  schiff(w1, -1, F.rot, F.creme, 'LUFTPOST', '#b3341f'); segler(w2, 1, F.dunkel, 'stripes', 'TEILZEITPIRATEN'); schiff(w3, -1, F.gelb, F.lila, 'TAXI (BESETZT)');
  segler(w4, 1, 0x4d6a8a, 'quilt', 'FLICKEN-AIRLINES'); schiff(w5, -1, F.rosa, F.blau, 'EIS UND HELIUM');
  insel(-107.5, 34.6, -24.5, 2.3); insel(-90.5, 34, -53.5, 2.3);
  const cp2 = WAL.p(-14.5, 37, 1);
  insel(...cp2, 9, { tief: 15, n: 12 });
  {
    // Poststelle: Pakete, Briefkasten, Windsack
    const y = 38.5; for (const [x, z, q, w, c] of [[-101.7, 19.6, 0, 1.3, 0xc99a62], [-102.1, 18.1, 0, 1.0, 0xb98650], [-101.8, 19.4, 1.3, 0.9, 0xd9ad74], [-103.0, 21.4, 0, 0.8, 0xc99a62]]) { R(x, y + q, z, w, w, w, x * 40 % 60, { col: c, cell: 3 }); R(x, y + q - 0.01 + w * 0.42, z, w + 0.03, w * 0.16, w + 0.03, x * 40 % 60, deko(F.rot, { thin: true })); }
    R(-111.8, y, 21.8, 0.7, 1.3, 0.6, 30, { col: F.gelb, cell: 3 }); O(-111.8, y + 1.3, 21.8, 0.36, 0.2, 0.18, 8, deko(F.gelb));
    B(-112.9, y, 16.4, -112.75, y + 5, 16.55, deko(F.weiss, { thin: true })); schlauch([[-112.8, y + 4.8, 16.5], [-111.9, y + 4.7, 17.2], [-111.0, y + 4.45, 17.9], [-110.3, y + 4.1, 18.4]], [0.5, 0.42, 0.33, 0.2], 7, (i) => deko(i % 2 ? F.weiss : F.orange, { thin: true }));
    schild(-103.2, y, 14.6, -5, ['An die Wand,', 'W halten!'], { w: 3.0, h: 0.55 }); schild(-111.9, y, 13.9, 25, ['Hier endet der', 'Bürgersteig.'], { w: 2.4, h: 0.48 });
    // Vor dem Wal: leise sein
    const [cx, , cz] = cp2, h = 37; schild(cx - 1.5, h, cz - 8.0, -62, ['PSST!', 'Wal schläft.'], { w: 3.4, h: 0.8, col: F.lila }); schild(cx + 5.6, h, cz + 6.2, -80, ['Rutschen ja,', 'trampeln nein.'], { w: 3.0, h: 0.6 });
    tree(cx + 2.6, h, cz - 8.2, 5.5); busch(cx - 5.2, h, cz + 6.4, 1.4); busch(cx + 5.6, h, cz - 6.4, 1.3); laterne(cx + 7.6, h, cz + 3.6); laterne(cx + 6.6, h, cz - 5.2);
    // Riesenwecker, zeigt allen das Gesicht, die aus der Schlucht kommen
    const g = -58, w = [cx + 2.0, h + 1.75, cz + 7.3], n = [Math.sin(g * RAD), Math.cos(g * RAD)], q = [n[1], -n[0]]; scheibe([w[0] - n[0] * 0.5, w[1], w[2] - n[1] * 0.5], g, 1.42, 0.5, 14, { col: F.rot, decor: false }); uhr(w, g, 1.36, -0.02, -0.26, F.gold);
    for (const t of [-0.85, 0.85]) { blob(w[0] - n[0] * 0.25 + q[0] * t, w[1] + 1.4, w[2] - n[1] * 0.25 + q[1] * t, 0.46, 0.36, 0.46, deko(F.gold)); beam([w[0] - n[0] * 0.25 + q[0] * t * 0.8, w[1] - 1.1, w[2] - n[1] * 0.25 + q[1] * t * 0.8], [w[0] - n[0] * 0.25 + q[0] * t * 1.3, h, w[2] - n[1] * 0.25 + q[1] * t * 1.3], 0.2, 0.2, deko(F.rot)); }
  }

  /* ================================================================ 3 Himmelswal */
  {
    const seg = (a, b, v, y0, y1, o) => H(WAL, [[a[0], a[1] + y0, v[0]], [a[0], a[1] + y0, v[1]], [a[0], a[1] + y1, v[0]], [a[0], a[1] + y1, v[1]], [b[0], b[1] + y0, v[0]], [b[0], b[1] + y0, v[1]], [b[0], b[1] + y1, v[0]], [b[0], b[1] + y1, v[1]]], o);
    // Decke auf dem Rücken: die Rutschbahn. Kissenrollen an den Rändern halten einen drauf
    for (let i = 0; i + 1 < RUECKEN.length; i++) {
      const a = RUECKEN[i], b = RUECKEN[i + 1]; seg(a, b, [-3.4, 3.4], -0.35, 0, { mat: 'quilt', col: MOVE.slide, cell: 2, foot: 'wood' });
      if (i < 10) for (const s of [-1, 1]) for (let q = 0, n = i === 5 ? 6 : 1; q < n; q++) { const m = (t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; seg(m(q / n), m((q + 1) / n), s > 0 ? [3.4, 4.05] : [-4.05, -3.4], -0.4, 0.6, { col: (i + q) % 2 ? F.weiss : F.rot, cell: 5, foot: 'wood' }); }
    }
    // Körper: Ringe [u, oben, unten, halbe Breite]
    const L = (u) => ruecken(u) - 0.36, KR = [[-3.6, 33.4, 28.4, 3.2], [0.2, L(0.2), 26, 5.9], [5, L(5), 24.4, 7.0], [10.2, L(10.2), 22.8, 7.8], [15.4, L(15.4), 21.2, 8.0], [24.7, L(24.7), 18.2, 7.5], [34, L(34), 15.4, 6.5], [43.4, L(43.4), 14.4, 5.3], [49.4, L(49.4), 15.2, 4.5], [55.4, L(55.4), 16.6, 4.1], [60.6, L(60.6), 18.8, 3.9], [65.8, L(65.8), 21.9, 3.6]];
    const oben = ([u, t, b, w]) => { const h = t - b; return [-1, 1].flatMap((s) => [[u, t, s * Math.min(4.2, w * 0.93)], [u, t - h * 0.2, s * w * 0.88], [u, t - h * 0.52, s * w]]); }, unten = ([u, t, b, w]) => { const h = t - b; return [-1, 1].flatMap((s) => [[u, t - h * 0.52, s * w], [u, b + h * 0.17, s * w * 0.78], [u, b, s * w * 0.36]]); };
    for (let i = 0; i + 1 < KR.length; i++) { H(WAL, [...oben(KR[i]), ...oben(KR[i + 1])], { mat: i > 1 && i < 9 ? 'dots' : 'plain', col: F.wal, cell: 4, foot: 'sand' }); H(WAL, [...unten(KR[i]), ...unten(KR[i + 1])], { col: F.bauch, cell: 4, foot: 'sand' }); }
    const seite = (u) => { let i = 1; while (i < KR.length - 1 && KR[i][0] < u) i++; const a = KR[i - 1], b = KR[i], t = (u - a[0]) / (b[0] - a[0]), m = (q) => a[q] + (b[q] - a[q]) * t; return [m(1) - (m(1) - m(2)) * 0.52, m(3)]; };
    for (const s of [-1, 1]) {
      // Maul, geschlossenes Auge mit Wimpern, Backe
      let p = null; for (const u of [-3.6, 0.2, 5, 8.2]) { const [y, w] = seite(u), q = [u, y - 0.05, s * (w + 0.03)]; if (p) S(WAL, p, q, 0.14, 0.2, { thin: true }); p = q; } S(WAL, p, [9.6, p[1] + 1.1, p[2] + s * 0.18], 0.14, 0.2, { thin: true });
      const A = (t) => { const u = 6.6 + Math.cos(t) * 1.5, [, w] = seite(u); return [u, 33.0 + Math.sin(t) * 0.8, s * (w * 0.945 + 0.12)]; };
      for (let i = 0; i < 5; i++) S(WAL, A(Math.PI + i / 5 * Math.PI), A(Math.PI + (i + 1) / 5 * Math.PI), 0.16, 0.26, { thin: true });
      for (const t of [1.25, 1.5, 1.75]) { const e = A(t * Math.PI); S(WAL, e, [e[0] + Math.cos(t * Math.PI) * 0.6, e[1] - 0.65, e[2] + s * 0.12], 0.1, 0.16, { thin: true }); }
      H(WAL, [0, 1, 2, 3, 4, 5, 6, 7].flatMap((i) => { const f = i / 8 * 6.2832, u = 9.6 + Math.cos(f) * 1.0, y = 31.5 + Math.sin(f) * 0.75, w = seite(u)[1] * 0.985; return [[u, y, s * (w - 0.3)], [u, y, s * (w + 0.07)]]; }), deko(0xf08fa8, { thin: true }));
      // Brustflosse und Schwanzflosse
      H(WAL, [[13, 26, s * 7.2], [21, 23.4, s * 7.2], [13, 25.2, s * 7.2], [21, 22.4, s * 7.2], [24.5, 17.6, s * 16], [21.5, 18.4, s * 16.6], [24.5, 17.1, s * 16], [21.5, 17.9, s * 16.6]], { col: F.wal, cell: 4, foot: 'sand' });
      H(WAL, [[57, 20.7, s * 3.3], [65.8, 23.4, s * 3.3], [57, 19.6, s * 3.3], [65.8, 22.3, s * 3.3], [70.5, 25.0, s * 10.6], [66, 23.7, s * 12], [70.5, 24.5, s * 10.6], [66, 23.2, s * 12], [68.4, 24.3, s * 6]], { col: F.wal, cell: 4, foot: 'sand' });
      for (let i = 0; i < 3; i++) { let q = null; for (const u of [9, 15.4, 24.7, 34]) { const r = KR.find((e) => e[0] === u) ?? [u, 0, 0, 0], [y, w] = seite(u), h = (r[1] || L(u)) - (r[2] || 23), e = [u, y - h * (0.1 + i * 0.09), s * (w * (0.955 - i * 0.075) + 0.05)]; if (q) S(WAL, q, e, 0.08, 0.16, { thin: true, col: 0xb9b2a4 }); q = e; } }
    }
    // Schlafmütze auf der rechten Schulter, damit man sie von der ganzen Strecke aus sieht
    const M0 = [[3.2, 34.4, 5.0], [3.2, 36.6, 6.6], [3.6, 37.9, 8.6], [4.2, 37.5, 10.8], [4.6, 35.7, 12.2]];
    schlauch(M0.map((q) => WAL.p(...q)), [2.5, 2.0, 1.45, 0.9, 0.3], 9, { mat: 'dots', col: F.rot, cell: 5, foot: 'sand' }); schlauch([WAL.p(3.2, 33.9, 4.6), WAL.p(3.2, 34.9, 5.35)], [2.85, 2.85], 10, { col: F.weiss, cell: 5 }); blob(...WAL.p(4.7, 35.0, 12.5), 0.95, 0.95, 0.95, { col: F.weiss, cell: 5 });
    // Wolkenbett
    for (let i = 0; i < 46; i++) { const u = rnd(-2, 52), w = seite(Math.max(0, u))[1], q = KR.reduce((m, e) => (Math.abs(e[0] - u) < Math.abs(m[0] - u) ? e : m))[2]; puff(...WAL.p(u, q + rnd(-2.2, 0.6), rnd(-1, 1) * (w + 3)), rnd(6, 11), 0.5, 0.08); }
    for (const [i, t] of ['Z', 'z', 'z'].entries()) for (const d of [90, -90]) text(t, ...WAL.p(-1.5 - i * 2.6, 40.2 + i * 2.5, 4.4 + i * 1.6), WAL.deg + d, 4, 3.4 - i * 0.8, '#ffffff');
    movers.push({ parts: { ico: [{ p: [0, 0, 0], s: [0.9, 1.2, 0.9], c: [0.75, 1.0, 1.25], haze: 0 }, { p: [0.4, 0.7, 0.2], s: [0.5, 0.7, 0.5], c: [1.1, 1.2, 1.3], haze: 0 }] }, path: [WAL.p(2.6, 34.6, -4.9), WAL.p(2.6, 41.5, -4.9), WAL.p(2.2, 43.4, -5.8), WAL.p(1.8, 41.6, -7.4), WAL.p(1.6, 36, -8.4)], speed: 9, count: 12, face: false });
  }
  // Ringe über der Schanze
  const flugring = (u, y, r, col) => { for (let i = 0; i < 14; i++) { const q = (j) => { const f = j / 14 * 6.2832; return [u, y + Math.sin(f) * r, Math.cos(f) * r]; }; S(WAL, q(i), q(i + 1), 0.42, 0.42, { mat: 'neon', col, cell: 9 }); } };
  flugring(74, 26.8, 3.6, F.gold); flugring(85, 27, 3.9, F.rosa); flugring(96, 24.4, 4.2, F.gold);
  // Landewiese
  H(WAL, [[81, 19.6, -8], [81, 19.6, 8], [114, 13, -9], [114, 13, 9], [81, 18.4, -8], [81, 18.4, 8], [114, 11.8, -9], [114, 11.8, 9]], { mat: 'grass', col: F.gras2, cell: 2.6, foot: 'sand' });
  Q(WAL, 114, 11.8, -9, 128, 13, 9, { mat: 'grass', col: F.gras2, cell: 2.6, foot: 'sand' });

  {
    const hang = (u) => (u < 81 ? 19.6 : u > 114 ? 13 : 19.6 - (u - 81) * 0.2);
    for (const [u, r, t] of [[87, 7, 9], [99, 8.5, 13], [112, 9, 11], [126, 11, 15]]) zapfen(...WAL.p(u, hang(Math.min(128, u + r * 1.1)) - 1.0), r, r, Math.min(t, hang(u + r) - 1.4));
    // Landebahn mit Streifen und Pfeilen, wie auf dem Flughafen
    const strich = (u0, u1, v0, v1, col = F.weiss) => H(WAL, [[u0, v0], [u0, v1], [u1, v0], [u1, v1]].flatMap(([u, v]) => [[u, hang(u) + 0.02, v], [u, hang(u) + 0.045, v]]), deko(col, { mat: 'paint', thin: true, cell: 9 }));
    for (let i = -3; i <= 3; i++) if (i) strich(83, 87, i * 1.5 - 0.4, i * 1.5 + 0.4); for (let u = 90; u < 112; u += 4.4) strich(u, u + 2.4, -0.22, 0.22); for (const q of [-1, 1]) strich(83, 113, q * 6.2 - 0.12, q * 6.2 + 0.12);
    const tilt = Math.atan(0.2) / RAD; labels.push({ text: '27', x: WAL.p(89, 0)[0], y: hang(89) + 0.05, z: WAL.p(89, 0)[2], yaw: WAL.deg, tilt: 90 - tilt, w: 4, h: 3, ink: '#f1efe8' });
    for (const [u, v, h] of [[92, -7.6, 5.5], [104, 7.7, 6.5], [112, -8, 5], [117, 8.1, 6]]) tree(...WAL.p(u, hang(u) - 0.1, v), h); for (const [u, v, q] of [[86, 7.3, 1.2], [98, -7.6, 1.4], [109, 8.1, 1.5], [120, -8, 1.4]]) busch(...WAL.p(u, hang(u) - 0.1, v), q);
    for (const [u, v] of [[95, 7.2], [101, -7.4]]) { const c = WAL.p(u, hang(u) + 0.75, v), d = WAL.p(u, hang(u) + 0.75, v + 1.4 * Math.sign(-v)); schlauch([c, d], [0.8, 0.8], 9, { col: 0xe0b95a, mat: 'bark', cell: 4 }); }
    schaf(...WAL.p(107, hang(107), -7.2), 2.2); schaf(...WAL.p(90, hang(90), 7.0), 0.6, 0.85); schaf(...WAL.p(114, 13, 7.4), -0.8);
    schild(...WAL.p(83.6, hang(83.6), -7.2), WAL.deg, ['Landebahn 27.', 'Tisch hoch!'], { w: 2.9, h: 0.5 });
    // Hecken lenken in die Tür
    for (const q of [-1, 1]) H(WAL, [[115.5, 13, q * 8.9], [115.5, 13, q * 8.1], [127.6, 13, q * 3.2], [127.6, 13, q * 2.3], [115.5, 14.5, q * 8.8], [115.5, 14.5, q * 8.2], [127.6, 14.5, q * 3.1], [127.6, 14.5, q * 2.4]], { mat: 'grass', col: 0x3d7a33, cell: 2.6, foot: 'sand' });
  }

  /* ================================================================ 4 Glockenturm */
  const T = (u0, y0, v0, u1, y1, v1, o) => Q(WAL, T0 + u0, y0, v0, T0 + u1, y1, v1, { mat: 'brick', col: 0xd2a07e, cell: 2.4, ...o });
  {
    const D = (col, o) => deko(col, o), cr = F.creme;
    T(0, 12, -4, 8, 28, -1.87); T(0, 12, 1.87, 8, 28, 4); T(0, 18, -1.87, 1, 28, 1.87); T(7, 12, -1.87, 8, 28, 1.87);
    T(1, 13, -1.87, 7, 27.9, -1.75, { mat: 'plain', col: MOVE.shaft }); T(1, 13, 1.75, 7, 27.9, 1.87, { mat: 'plain', col: MOVE.shaft });
    T(0, 12, -1.87, 7, 13, 1.87, { mat: 'wood', col: F.holz }); T(5.7, 20, -1.75, 7, 20.3, 1.75, { mat: 'wood', col: MOVE.hop });
    // Leuchtpfeile zeigen den Weg nach oben und machen den Schacht hell
    const PF = { mat: 'neon', col: 0xffc545, thin: true, cell: 9 };
    for (const y of [16.5, 19.4, 22.6, 25.6]) { const [lx, ly, lz] = WAL.p(T0 + 4, y); k.lamps.push({ x: lx, y: ly, z: lz, col: 0xffdca8, power: 5, reach: 7 }); }
    for (const y of [14.6, 16.4, 18.2, 21.4, 23.2, 25]) for (const q of [-1, 1]) S(WAL, [T0 + 6.96, y, q * 0.95], [T0 + 6.96, y + 0.8, 0], 0.06, 0.3, PF);
    for (const y of [15.6, 19.2, 22.8, 26.2]) for (const v of [-1.72, 1.72]) for (const q of [-1, 1]) S(WAL, [T0 + 3.8 + q * 0.85, y, v], [T0 + 3.8, y + 0.7, v], 0.05, 0.24, PF);
    // Sockel, Ecksteine, Gesims
    for (const q of [-1, 1]) { T(-0.3, 12.2, q > 0 ? 1.9 : -4.3, 8.3, 14.1, q > 0 ? 4.3 : -1.9, { col: cr, mat: 'ruin' }); for (const u of [-0.12, 7.4]) T(u, 14.1, q > 0 ? 3.45 : -4.12, u + 0.72, 27.1, q > 0 ? 4.12 : -3.45, D(cr, { mat: 'ruin' })); T(-0.35, 27.1, q > 0 ? 2.05 : -4.35, 8.35, 27.7, q > 0 ? 4.35 : -2.05, D(cr)); }
    T(-0.35, 27.1, -2.05, 0.3, 27.7, 2.05, D(cr)); T(-0.2, 17.6, -2.3, 0.25, 18.3, 2.3, D(cr)); T(8.0, 12.2, -1.87, 8.3, 14.1, 1.87, D(cr, { mat: 'ruin' }));
    // Glockenstube mit Dach, Glocke, Wetterhahn
    for (const u of [0.05, 7.05]) for (const v of [-3.95, 3.05]) T(u, 28, v, u + 0.9, 34, v + 0.9, { col: cr, mat: 'ruin' });
    T(-0.3, 34, -4.3, 8.3, 34.5, 4.3, { mat: 'wood', col: F.dunkel });
    H(WAL, [[T0 - 0.9, 34.5, -4.9], [T0 - 0.9, 34.5, 4.9], [T0 + 8.9, 34.5, -4.9], [T0 + 8.9, 34.5, 4.9], [T0 + 4, 42.5, 0]], { col: F.petrol, mat: 'tiles', cell: 3 });
    const m = (y) => WAL.p(T0 + 4, y); schlauch([m(33.8), m(33.2), m(32.2), m(31.1), m(30.7)], [0.35, 0.85, 1.05, 1.35, 1.65], 12, D(F.gold)); blob(...m(30.6), 0.35, 0.35, 0.35, D(F.dunkel)); blob(...m(42.8), 0.4, 0.4, 0.4, D(F.gold));
    H(WAL, [[T0 + 2.8, 43.4, -0.04], [T0 + 5.2, 43.4, -0.04], [T0 + 5.6, 44.8, -0.04], [T0 + 3.0, 44.4, -0.04], [T0 + 2.8, 43.4, 0.04], [T0 + 5.2, 43.4, 0.04], [T0 + 5.6, 44.8, 0.04], [T0 + 3.0, 44.4, 0.04]], D(F.gold, { thin: true }));
    // Uhren: es ist immer fünf vor zwölf
    for (const [u, v, dreh] of [[-0.02, 0, 0], [4, 4.02, 90], [4, -4.02, -90]]) uhr(WAL.p(T0 + u, 23.6, v), WAL.deg + dreh, 2.1, -0.04, -0.52);
    for (const q of [-1, 1]) for (const [u, y] of [[2, 16.4], [6, 16.4], [6.2, 20]]) { T(u - 0.5, y - 0.1, q > 0 ? 4 : -4.08, u + 0.5, y + 1.7, q > 0 ? 4.08 : -4, D(cr)); T(u - 0.36, y + 0.04, q > 0 ? 4.06 : -4.12, u + 0.36, y + 1.55, q > 0 ? 4.12 : -4.06, D(0xffd98a, { mat: 'neon', cell: 9 })); }
    for (const [u, y, v, r] of [[1.2, 14.6, -4.3, 1.1], [2.4, 15.8, -4.2, 0.9], [1.0, 17.2, -4.2, 0.8], [7.4, 14.4, 4.4, 1.0], [7.8, 15.8, 4.2, 0.8]]) blob(...WAL.p(T0 + u, y, v), r, r, r * 0.6, D(0x4a8a3a, { mat: 'grass' }));
    TX(WAL, 'NICHT LÄUTEN!', T0 - 0.22, 17.95, 0, 0, 4.2, 0.55, '#6b2a20');
    schild(...WAL.p(T0 - 3.4, 13, -5.2), WAL.deg + 12, ['Aufzug kaputt.', 'Wände hoch!'], { w: 2.7, h: 0.55 }); schild(...WAL.p(T0 - 4.4, 13, 6.4), WAL.deg - 14, ['Oder Haken', 'ans rote Schild'], { w: 3.0, h: 0.52, col: MOVE.hook });
    // Balkon mit Streben, Geländer und Hakenring
    T(-1.5, 27.4, 4, 9.5, 28, 13, { mat: 'wood', col: F.holz }); for (const u of [0, 7.6]) S(WAL, [T0 + u + 0.2, 23.6, 4.1], [T0 + u + 0.2, 27.3, 10], 0.34, 0.34, { col: F.dunkel, mat: 'wood' });
    zaun([[-1.3, 4.4], [-1.3, 7.2], [-1.3, 10], [-1.3, 12.8]].map(([u, v]) => WAL.p(T0 + u, 28, v)), cr); zaun([[9.3, 4.4], [9.3, 7.2], [9.3, 10], [9.3, 12.8]].map(([u, v]) => WAL.p(T0 + u, 28, v)), cr);
    S(WAL, [T0 - 1.3, 28, 5.6], [T0 - 1.3, 33.2, 5.6], 0.2, 0.2, { col: F.dunkel, mat: 'wood' }); T(-1.55, 32.0, 4.7, -1.2, 33.6, 6.5, { mat: 'dots', col: MOVE.hook });
    schild(...WAL.p(T0 + 8.2, 28, 11.6), -168, ['Haken an', 'den Ballon!'], { w: 2.6, h: 0.55, col: MOVE.hook }); laterne(...WAL.p(T0 - 0.9, 28, 12.4)); laterne(...WAL.p(T0 + 8.9, 28, 4.6));
  }

  /* ================================================================ 5 Ballonfahrt */
  ballon(...BALLONS[0], 6.2, [F.rot, F.creme, F.rot, F.gelb], { haken: true, mat: 'stripes' }); ballon(...BALLONS[1], 6.2, [F.petrol, F.creme, F.petrol, F.orange], { haken: true, mat: 'checker' });
  for (const [x, y, z, r] of KORBINSELN) insel(x, y, z, r);
  insel(79, 44.5, -5, 8, { tief: 14, n: 12, bunt: 34 });
  k.pad(...DUESE, 7.4, null, 1.5);
  {
    const am = (i, f, q = 0.82) => { const [x, y, z, r] = KORBINSELN[i]; return [x + Math.cos(f * RAD) * r * q, y, z + Math.sin(f * RAD) * r * q]; };
    // Heißluftdüse mit Brennern
    const [x, y, z] = DUESE; for (let i = 0; i < 8; i++) { const f = i / 8 * 6.2832; O(x + Math.cos(f) * 1.95, y, z + Math.sin(f) * 1.95, 0.16, 0.12, 0.5, 6, deko(F.schwarz, { mat: 'steel' })); O(x + Math.cos(f) * 1.95, y + 0.5, z + Math.sin(f) * 1.95, 0.1, 0.02, 0.35, 5, deko(0xff9a2e, { mat: 'neon' })); }
    movers.push({ parts: { ico: Array.from({ length: 9 }, (_, i) => { const f = i / 9 * 6.2832 * 2; return { p: [Math.cos(f) * 1.75, i * 0.42, Math.sin(f) * 1.75], s: [0.2, 0.42, 0.2], c: [2.0, 0.8 + i * 0.05, 0.2], haze: 0 }; }) }, path: [[x, y + 0.2, z], [x, y + 6.5, z]], speed: 8, count: 3, face: false });
    schild(...am(1, 200, 0.86), 160, ['Ballon-Tanke:', '1,99 das Grad'], { w: 2.7, h: 0.44, hoch: 0.9 }); pilz(...am(1, 20), 1.2, F.orange); laterne(...am(2, 60), 2.3); schild(...am(3, -20, 0.86), 130, ['Bitte lächeln,', 'du fliegst.'], { w: 2.7, h: 0.44, hoch: 0.9 }); pilz(...am(4, -60), 1.1, F.rosa); laterne(...am(5, 200), 2.3); pilz(...am(6, 170), 1.3, F.lila);
    // Gipfelinsel
    const [gx, gy, gz] = [79, 44.5, -5]; B(gx + 6.1, gy, gz - 4.1, gx + 6.25, gy + 7, gz - 3.95, deko(F.weiss, { thin: true })); hull([[gx + 6.2, gy + 6.9, gz - 4.05], [gx + 6.2, gy + 5.1, gz - 4.05], [gx + 6.2, gy + 6.9, gz - 3.98], [gx + 6.2, gy + 5.1, gz - 3.98], [gx + 9.4, gy + 6.2, gz - 4.05], [gx + 9.4, gy + 5.8, gz - 4.05], [gx + 9.4, gy + 6.2, gz - 3.98], [gx + 9.4, gy + 5.8, gz - 3.98]], deko(F.rot, { mat: 'stripes' }));
    schild(gx - 5.3, gy, gz + 4.0, 160, ['Höchster Punkt.', 'Jetzt bergab.'], { w: 2.9, h: 0.52 }); schild(gx + 5.4, gy, gz + 3.6, -168, ['A oder D zur', 'Schräge halten!'], { w: 3.0, h: 0.55, col: F.lila });
    pine(gx - 7.1, gy, gz + 1.0, 6); pine(gx + 4.9, gy, gz - 5.5, 7.5); pine(gx + 2.4, gy, gz - 7.0, 6); busch(gx + 6.6, gy, gz + 0.6, 1.3); schaf(gx - 5.2, gy, gz + 1.2, 1.8, 0.9); laterne(gx + 7.2, gy, gz + 2.0); laterne(gx - 7.3, gy, gz - 1.4);
    // Fernrohr
    beam([gx + 6.3, gy, gz - 1.6], [gx + 6.3, gy + 1.2, gz - 1.6], 0.14, 0.14, deko(F.schwarz)); beam([gx + 5.7, gy + 1.2, gz - 1.9], [gx + 7.1, gy + 1.5, gz - 1.2], 0.3, 0.3, deko(F.gold));
  }
  // Ballons zum Anschauen, auch an ihnen hält der Haken
  for (const [x, y, z, r, c, m] of [[96, 33, -40, 5, [F.lila, F.rosa, F.creme], 'dots'], [47, 44, -52, 5.4, [F.gelb, F.creme, F.gelb, F.rot], 'plain'], [93, 52, -22, 4.6, [F.blau, F.creme, F.blau, F.gelb], 'stripes'], [42, 34, -18, 4.4, [F.rosa, F.creme, F.rosa, F.minze], 'dots'], [-52, 46, 58, 5, [F.minze, F.creme, F.petrol, F.gelb], 'stripes'], [-118, 47, 60, 5.2, [F.orange, F.creme, F.rot], 'checker'], [-60, 47, 20, 4.6, [F.rot, F.weiss, F.rot, F.blau], 'plain']]) ballon(x, y, z, r, c, { mat: m, n: 10 });

  /* ================================================================ 6 Regenbogen */
  for (const b of BOGEN) {
    surf(spur(b, 0, -b.side * NEBEN), spur(b, LANG, -b.side * NEBEN), { side: b.side, mat: 'rainbow', col: 0xffffff, cell: 3 });
    // Der Bogen steht auf Wolken
    for (const u of [2, 13, 24, 35, 43]) { const [x, y, z] = spur(b, u, -b.side * (NEBEN + 0.5) + b.side * 3.5, 10.5); wolke(x, y, z, u === 24 ? 5.5 : 4.2, 5); }
  }

  /* ================================================================ 7 Himmelssee */
  {
    // Becken, Strand zum Anlaufen, Zielstrand
    B(-101, 10, 69, -16, 10.6, 104, { mat: 'sand', col: F.sand, cell: 4 });
    B(-30, 10.6, 76, -13, 14.5, 97, { mat: 'grass', col: F.gras2, cell: 2.6, foot: 'sand' }); ramp(-43, 76, -30, 97, 11.2, 14.5, 'e', { mat: 'sand', col: F.sand, base: 10.6, cell: 2.6 });
    ramp(-90, 77, -84, 96, 11.2, 12.7, 'w', { mat: 'sand', col: F.sand, base: 10.6, cell: 2.6 }); B(-104, 10.6, 77, -90, 12.7, 96, { mat: 'sand', col: F.sand, cell: 2.6 });
    // Seerosen, die sichere Linie
    for (const [i, [x, z]] of ROSEN.entries()) { O(x, 11.75, z, 2.15, 2.35, 0.35, 10, { mat: 'plain', col: i % 2 ? 0x3f9d4a : 0x4bab52, cell: 3, foot: 'sand' }); const f = i * 1.7 + 0.6, bx = x + Math.cos(f) * 1.7, bz = z + Math.sin(f) * 1.7; for (let j = 0; j < 5; j++) { const g = j / 5 * 6.28; P.ico.push({ p: [bx + Math.cos(g) * 0.24, 12.3, bz + Math.sin(g) * 0.24], s: [0.42, 0.34, 0.42], c: lin(0xf6a3c4), haze: 0 }); } P.ico.push({ p: [bx, 12.42, bz], s: [0.3, 0.3, 0.3], c: lin(0xffd447), haze: 0 }); }
    for (let i = 0; i < 26; i++) { const x = rnd(-82, -46), z = rnd(0, 1) < 0.5 ? rnd(73, 79) : rnd(93, 100); P.cyl.push({ p: [x, 12.05, z], s: [rnd(1, 2), 0.06, rnd(1, 2)], c: lin(0x3f8f45), haze: 0 }); if (i % 3 === 0) P.ico.push({ p: [x, 12.25, z], s: [0.5, 0.4, 0.5], c: lin(i % 2 ? 0xf6a3c4 : 0xfff2f6), haze: 0 }); }
    // Ufer: überlappende Grasbuckel in verschiedenen Höhen, damit nichts flimmert
    const ufer = [[-22, 71, 7.5, 13.4], [-34, 69.5, 6.5, 12.9], [-45, 68, 7, 13.2], [-57.5, 68, 6.2, 12.7], [-68, 67, 7.2, 13.3], [-80, 68.5, 6.6, 12.85], [-92, 70.5, 7.6, 13.5], [-104, 73.5, 6.4, 13.0], [-107.5, 84, 6.8, 13.6], [-107, 95, 7, 13.15], [-96, 102.5, 7.4, 13.4], [-84, 105.5, 6.4, 12.8], [-73, 106, 7, 13.25], [-61, 105.5, 6.6, 12.75], [-49.5, 105.5, 7.2, 13.35], [-37.5, 105, 6.5, 12.9], [-26, 103.5, 7.6, 13.55], [-14, 98, 7, 13.1], [-9.5, 87, 7.2, 13.7], [-12, 76, 6.6, 13.25]];
    for (const [x, z, r, y] of ufer) { O(x, y - 1.1, z, r * 1.04, r, 1.1, 10, { mat: 'grass', col: F.gras, cell: 3, foot: 'sand' }); zapfen(x, y - 1.1, z, r * 1.0, r * 1.0, rnd(6.5, 11)); }
    for (const [x, z, r, t] of [[-86, 87, 19, 10], [-60, 87, 20, 10], [-34, 87, 19, 10]]) zapfen(x, 10.05, z, r, r * 0.95, t);
    const u = (i, f, q) => { const [x, z, r, y] = ufer[i]; return [x + Math.cos(f * RAD) * r * q, y, z + Math.sin(f * RAD) * r * q]; };
    for (const [i, f, q, h, c] of [[1, 250, 0.4, 7], [3, 270, 0.3, 6, 0xe58fb0], [5, 280, 0.4, 7.5], [8, 185, 0.78, 7, 0xf0a8c0], [9, 150, 0.8, 6], [11, 90, 0.4, 7], [13, 80, 0.4, 6.5, 0xe58fb0], [15, 90, 0.5, 7.5], [17, 100, 0.55, 6.5], [19, 255, 0.5, 6.5, 0xe58fb0], [6, 250, 0.4, 5.5, 0xe58fb0]]) tree(...u(i, f, q), h, c ? { col: c } : {});
    for (const [i, f, q, h] of [[0, 240, 0.5, 1.8], [2, 270, 0.2, 1.6], [4, 250, 0.4, 2], [7, 200, 0.4, 1.7], [10, 100, 0.4, 1.8], [12, 60, 0.4, 1.6], [14, 100, 0.3, 2], [16, 60, 0.4, 1.8], [19, 200, 0.4, 1.6]]) busch(...u(i, f, q), h);
    for (const [x, z, r, y] of ufer) blumen(x, y, z, r, 7, 0.2);
    // Schilf
    for (let i = 0; i < 60; i++) { const [x, z, r] = ufer[i % ufer.length], f = Math.atan2(87 - z, -60 - x) + rnd(-0.9, 0.9), h = rnd(1.1, 2.1), px = x + Math.cos(f) * r * 1.07, pz = z + Math.sin(f) * r * 1.07; P.cone.push({ p: [px, 11.8 + h / 2, pz], s: [0.12, h, 0.12], c: lin(0x5f8f3a), haze: 0 }); if (i % 2) P.cyl.push({ p: [px, 11.8 + h, pz], s: [0.14, 0.4, 0.14], c: lin(0x6b3f22), haze: 0 }); }
    // Überlauf ins Wolkenmeer
    wasserfall(-51.5, 12.02, 63.2, 1.5, 4, 0); wasserfall(-86, 12.02, 63.6, 2, 3, 0);
    schild(-31.5, 14.5, 77.4, 78, ['Baden verboten.', 'Flitschen ok.'], { w: 3.2, h: 0.55, col: F.blau }); schild(-31.5, 14.5, 95.6, 102, ['Anlauf nehmen,', 'Leertaste halten!'], { w: 3.2, h: 0.55, col: F.blau });
    // Strandkörbe
    for (const [x, z, g] of [[-17, 79.5, 60], [-17.5, 94.6, 120]]) { const a = achse(x, z, g); Q(a, -0.7, 14.5, -1.0, 0.6, 15.3, 1.0, { col: F.holz, mat: 'wood', cell: 4 }); H(a, [[-0.9, 15.3, -1.05], [-0.9, 15.3, 1.05], [-0.3, 15.3, -1.05], [-0.3, 15.3, 1.05], [-0.9, 16.6, -1.05], [-0.9, 16.6, 1.05], [0.5, 16.9, -1.05], [0.5, 16.9, 1.05], [0.3, 16.6, -1.05], [0.3, 16.6, 1.05]], { col: F.blau, mat: 'stripes', cell: 4 }); }
    // Riesige Badeente
    const E = achse(-50, 99, -60); blob(...E.p(0, 12.9, 0), 2.3, 1.5, 1.8, { col: 0xf6c22e, cell: 4, foot: 'metal' }); blob(...E.p(1.3, 14.9, 0), 1.15, 1.1, 1.05, { col: 0xf6c22e, cell: 4 }); H(E, [[2.2, 14.8, -0.45], [2.2, 14.8, 0.45], [3.1, 14.6, -0.35], [3.1, 14.6, 0.35], [2.2, 14.45, -0.45], [2.2, 14.45, 0.45]], deko(F.orange)); for (const q of [-1, 1]) blob(...E.p(2.0, 15.3, q * 0.6), 0.16, 0.2, 0.16, deko(F.schwarz)); H(E, [[-2.6, 14.0, 0], [-1.6, 13.4, -0.8], [-1.6, 13.4, 0.8], [-1.4, 12.8, 0]], { col: 0xf6c22e, cell: 4 });
    // Goldenes Tor
    const gx = -93.5, gz = 86.5, au = (o) => ({ col: F.gold, cell: 3, foot: 'metal', ...o });
    for (const q of [-1, 1]) { const z = gz + q * 7.6; O(gx, 12.7, z, 1.5, 1.35, 0.9, 10, au()); O(gx, 13.6, z, 0.95, 0.85, 8.2, 10, au()); O(gx, 21.8, z, 0.9, 1.4, 0.8, 10, au()); O(gx, 22.6, z, 1.1, 0.05, 2.2, 8, au({ col: F.rot })); blob(gx, 25, z, 0.35, 0.35, 0.35, au({ decor: true })); for (const y of [15.2, 17.6, 20]) O(gx, y, z, 1.02, 1.02, 0.35, 10, au({ decor: true, col: F.weiss })); }
    const bogen = (f, r) => [gx, 21.2 + Math.sin(f) * r * 0.62, gz - Math.cos(f) * r]; for (let i = 0; i < 9; i++) { const a = bogen(i / 9 * Math.PI, 6.9), b = bogen((i + 1) / 9 * Math.PI, 6.9); beam(a, b, 1.1, 0.9, au()); } for (let i = 1; i < 12; i++) { const f = i / 12 * Math.PI, a = bogen(f, 7.4), b = bogen(f, i % 2 ? 9.4 : 8.6); beam(a, b, 0.3, 0.3, au({ decor: true, col: i % 2 ? F.gold : F.weiss })); }
    for (const [q, d] of [[0.62, 90], [-0.62, -90]]) { B(gx + (q > 0 ? 0.4 : -0.62), 20.1, gz - 4.4, gx + (q > 0 ? 0.62 : -0.4), 22.3, gz + 4.4, deko(F.lila, { cell: 4 })); text(q > 0 ? 'ZIEL' : 'NOCH MAL? R!', gx + (q > 0 ? 0.64 : -0.64), 21.2, gz, d, 7.6, 1.9, '#fff3c4', q > 0); }
    B(gx - 1.6, 12.7, gz - 6.1, gx + 1.6, 12.73, gz + 6.1, deko(F.schwarz, { mat: 'checker', thin: true, cell: 5 }));
    // Kissenburg: fängt alle auf, die mit vollem Tempo durchs Tor fliegen
    const kissen = (x, y, z, deg, w, h, col, mat) => { const a = achse(x, z, deg), t = 1.5; H(a, [[-t * 0.3, y + 0.25, -w / 2 + 0.3], [-t * 0.3, y + 0.25, w / 2 - 0.3], [-t * 0.3, y + h - 0.25, -w / 2 + 0.3], [-t * 0.3, y + h - 0.25, w / 2 - 0.3], [0, y, -w / 2], [0, y, w / 2], [0, y + h, -w / 2], [0, y + h, w / 2], [t * 0.3, y + 0.25, -w / 2 + 0.3], [t * 0.3, y + 0.25, w / 2 - 0.3], [t * 0.3, y + h - 0.25, -w / 2 + 0.3], [t * 0.3, y + h - 0.25, w / 2 - 0.3], [-t, y + h / 2, 0], [t, y + h / 2, 0]], { col, mat, cell: 4, foot: 'sand' }); };
    [[-0.98, 4.6], [-0.65, 5.2], [-0.33, 5.8], [0, 6.2], [0.33, 5.8], [0.65, 5.2], [0.98, 4.6]].forEach(([f, h], i) => { const c = [F.rosa, F.petrol, F.gelb, F.lila, F.orange, F.blau, F.rosa][i], x = gx - Math.cos(f) * 14.5, z = gz - Math.sin(f) * 14.5; kissen(x, 12.9, z, 90 - f / RAD, 5.2, h, c, i % 2 ? 'dots' : 'stripes'); if (i < 6) { const e = f + 0.165; kissen(gx - Math.cos(e) * 15.0, 12.9 + (h + [5.2, 5.8, 6.2, 5.8, 5.2, 4.6][i]) / 2 - 0.7, gz - Math.sin(e) * 15.0, 90 - e / RAD, 3.4, 2.6, i % 2 ? F.creme : F.weiss, 'plain'); } });
    // Topf voll Gold am Ende des Regenbogens
    O(-100.2, 12.7, 80.6, 1.0, 1.5, 0.9, 10, { col: F.schwarz, cell: 4 }); O(-100.2, 13.6, 80.6, 1.5, 1.2, 0.8, 10, { col: F.schwarz, cell: 4 }); O(-100.2, 14.4, 80.6, 1.15, 0.2, 0.6, 9, deko(F.gold)); for (let i = 0; i < 16; i++) { const f = rnd(6.28), q = rnd(1.4, 2.8); P.cyl.push({ p: [-100.2 + Math.cos(f) * q, 12.76, 80.6 + Math.sin(f) * q], s: [0.42, 0.08, 0.42], c: [1.1, 0.72, 0.1], haze: 0 }); }
    schild(-98.6, 12.7, 93.6, 105, ['Gold ist alle.', 'Ruhm noch da.'], { w: 3.0, h: 0.55 });
    movers.push({ parts: { box: Array.from({ length: 16 }, (_, i) => ({ p: [rnd(-2, 2), rnd(-2, 2), rnd(-6.5, 6.5)], s: [0.16, 0.16, 0.03], ry: rnd(6), rx: rnd(3), c: BLUETEN[i % 5].map((v) => v * 1.2), haze: 0 })) }, path: [[gx, 23.5, gz], [gx, 11, gz]], speed: 1.8, count: 3, face: false });
    // Enten und Papierboote
    movers.push({ parts: { ico: [{ p: [0, 0.22, 0], s: [0.6, 0.45, 0.9], c: [1.1, 1.1, 1.05], haze: 0 }, { p: [0, 0.66, -0.36], s: [0.34, 0.36, 0.36], c: [0.05, 0.3, 0.16], haze: 0 }], box: [{ p: [0, 0.62, -0.6], s: [0.16, 0.07, 0.24], c: [1.0, 0.5, 0.05], haze: 0 }] }, path: [[-48, 12, 78], [-60, 12, 75], [-72, 12, 76.5], [-64, 12, 78.5]], speed: 0.8, count: 5, closed: true });
  }

  /* ================================================================ Kirmesinsel in der Mitte */
  {
    const cx = -6, cz = 2, y = 22; insel(cx, y, cz, 24, { tief: 24, n: 18, bunt: 70 }); O(cx + 5, y, cz - 9, 12, 8, 1.6, 12, { mat: 'grass', col: F.gras2, cell: 3, foot: 'sand' });
    // Windmühle auf dem Hügel
    const mx = cx + 6, mz = cz - 10, my = y + 1.6; O(mx, my, mz, 3.6, 2.5, 9.5, 8, { col: F.weiss, cell: 3 }); O(mx, my + 9.5, mz, 2.9, 0.2, 2.6, 8, { col: F.rot, cell: 4 }); O(mx, my, mz, 3.75, 3.7, 0.8, 8, deko(F.stein, { mat: 'ruin' }));
    const M = achse(mx, mz, 140), nabe = [3.4, my + 8.6, 0]; S(M, [1.5, my + 8.6, 0], [3.6, my + 8.6, 0], 0.5, 0.5, { col: F.dunkel }); Q(M, 3.2, my, -0.7, 3.5, my + 2.1, 0.7, deko(F.dunkel, { mat: 'wood' }));
    for (let i = 0; i < 4; i++) { const f = i * Math.PI / 2 + 0.45, c = Math.cos(f), q = Math.sin(f), at = (r, b, d = 0) => [nabe[0] + d, nabe[1] + c * r - q * b, q * r + c * b]; S(M, at(0, 0), at(7.4, 0), 0.24, 0.24, { col: F.dunkel, mat: 'wood' }); H(M, [at(1.6, 0.1, 0.05), at(7.2, 0.1, 0.05), at(1.6, 1.5, 0.05), at(7.2, 1.9, 0.05), at(1.6, 0.1, 0.13), at(7.2, 0.1, 0.13), at(1.6, 1.5, 0.13), at(7.2, 1.9, 0.13)], deko(i % 2 ? F.weiss : F.rot, { mat: 'stripes', cell: 3 })); }
    // Riesenrad: Gestell steht, die Gondeln fahren
    const A = achse(cx - 11, cz + 3, 148), hy = y + 11, r = 9; for (const v of [0]) for (const d of [-0.9, 0.9]) { let p = null; for (let i = 0; i <= 18; i++) { const f = i / 18 * 6.2832, q = [d, hy + Math.sin(f) * r, v + Math.cos(f) * r]; if (p) S(A, p, q, 0.26, 0.26, { col: F.rosa }); if (i % 3 === 0 && i < 18) S(A, [d, hy, v], q, 0.12, 0.12, { col: F.weiss, thin: true }); p = q; } for (const q of [-1, 1]) S(A, [d * 2.0, y, q * 5], [d * 1.2, hy, 0], 0.4, 0.4, { col: F.blau }); }
    S(A, [-1.6, hy, 0], [1.6, hy, 0], 0.7, 0.7, { col: F.gelb }); scheibe(A.p(1.25, hy, 0), A.deg + 180, 1.5, 0.16, 12, { col: F.gelb });
    movers.push({ parts: { cyl: [{ p: [0, -1.35, 0], s: [1.7, 0.8, 1.7], c: lin(F.petrol, 1.1), haze: 0.03 }, { p: [0, -0.6, 0], s: [0.1, 1.2, 0.1], c: [1, 1, 1], haze: 0.03 }], cone: [{ p: [0, 0.1, 0], s: [2.0, 0.6, 2.0], c: lin(F.gelb, 1.1), haze: 0.03 }] }, path: Array.from({ length: 16 }, (_, i) => { const f = i / 16 * 6.2832; return A.p(0, hy + Math.sin(f) * r, Math.cos(f) * r); }), speed: 1.3, count: 9, closed: true, face: false, sound: 'amb.gondola' });
    // Karussell
    const kx = cx + 9, kz = cz + 9; O(kx, y, kz, 4.4, 4.2, 0.4, 12, { col: F.lila, cell: 4 }); O(kx, y + 0.4, kz, 0.5, 0.4, 4.2, 8, deko(F.gold)); O(kx, y + 4.2, kz, 4.9, 0.3, 2.0, 12, { mat: 'stripes', col: F.rot, cell: 5 }); blob(kx, y + 6.4, kz, 0.4, 0.4, 0.4, deko(F.gold));
    movers.push({ parts: { box: [{ p: [0, 1.3, 0], s: [0.45, 0.6, 1.3], c: [1.1, 1.08, 1.0], haze: 0.03 }, { p: [0, 1.85, -0.75], s: [0.3, 0.75, 0.4], c: [1.1, 1.08, 1.0], haze: 0.03 }, { p: [0, 2.15, -1.0], s: [0.26, 0.28, 0.5], c: [1.1, 1.08, 1.0], haze: 0.03 }, { p: [0, 1.66, 0.05], s: [0.5, 0.14, 0.5], c: lin(F.rosa, 1.2), haze: 0.03 }], cyl: [{ p: [0, 2.3, 0], s: [0.09, 3.8, 0.09], c: [1.1, 0.75, 0.15], haze: 0.03 }] }, path: Array.from({ length: 10 }, (_, i) => { const f = i / 10 * 6.2832; return [kx + Math.cos(f) * 3.2, y + 0.2, kz + Math.sin(f) * 3.2]; }), speed: 2.4, count: 6, closed: true, bob: 0.25 });
    // Dorf, Buden, Bäume
    haus(cx + 15, y, cz - 5, 70, 5, 6, 3.4, 0xf0dcb4, F.rot); haus(cx + 13.5, y, cz + 2.4, 100, 4.4, 5, 3, 0xd9e6ea, F.blau); haus(cx - 3, y, cz - 15.5, 165, 5, 6.4, 3.4, 0xf3d0c4, F.petrol);
    for (const [x, z, g, c, t] of [[cx + 1.5, cz + 19, 175, F.rosa, 'ZUCKERWATTE'], [cx - 6, cz + 19.4, 188, F.gelb, 'WURFBUDE'], [cx + 16.6, cz + 10, 225, F.minze, 'LOSE: ALLE']]) { const a = achse(x, z, g); Q(a, -1.2, y, -1.8, 1.2, y + 2.5, 1.8, { col: F.weiss, cell: 3 }); Q(a, 1.18, y + 1, -1.4, 1.26, y + 2.1, 1.4, deko(F.schwarz)); H(a, [[-1.5, y + 2.5, -2.1], [-1.5, y + 2.5, 2.1], [2.3, y + 2.3, -2.1], [2.3, y + 2.3, 2.1], [0, y + 3.7, -2.1], [0, y + 3.7, 2.1]], { mat: 'stripes', col: c, cell: 4 }); Q(a, 2.0, y + 2.35, -1.9, 2.42, y + 3.0, 1.9, deko(F.lila)); TX(a, t, 2.44, y + 2.68, 0, 180, 3.5, 0.5, '#fff6df'); }
    for (const [a, q, h, c] of [[20, 0.85, 7], [55, 0.9, 6, 0xe58fb0], [82, 0.62, 5.5], [118, 0.92, 7], [160, 0.9, 6.5, 0xf0a8c0], [200, 0.88, 7.5], [225, 0.72, 6], [250, 0.9, 7, 0xe58fb0], [282, 0.88, 7.5], [330, 0.9, 7], [345, 0.7, 5.5]]) tree(cx + Math.cos(a * RAD) * 24 * q, y, cz + Math.sin(a * RAD) * 24 * q, h, c ? { col: c } : {});
    schaf(cx + 1, y, cz + 12, 0.6); schaf(cx + 3.5, y, cz + 14, 2.5, 0.8); schaf(cx + 18, y, cz + 5, 1.2);
    wasserfall(cx - 9, y, cz + 22.6, 2, 3.4, 158); O(cx - 7.4, y - 0.02, cz + 17.4, 2.8, 2.7, 0.06, 10, deko(0x4fb3d9, { mat: 'ice', thin: true })); wasserfall(cx + 21.2, y, cz + 11, 3, 2.6, -118);
    for (let i = 0; i < 7; i++) { const f = i / 7 * 6.28 + 0.4; wolke(cx + Math.cos(f) * 21, y - rnd(9, 15), cz + Math.sin(f) * 21, rnd(6, 9), 5); }
  }

  /* ================================================================ Kleine Inseln zwischen Strecke und Kirmes */
  {
    // Leuchtturm, der Kopf dreht sich
    { const x = 38, y = 13, z = 37; insel(x, y, z, 8, { tief: 14, n: 12, bunt: 22 }); O(x, y, z, 2.7, 2.5, 1.0, 10, { col: F.stein, mat: 'ruin', cell: 3 });
      for (let i = 0; i < 5; i++) O(x, y + 1 + i * 2.4, z, 2.15 - i * 0.16, 1.99 - i * 0.16, 2.4, 10, { col: i % 2 ? F.weiss : F.rot, cell: 4 });
      O(x, y + 13, z, 2.1, 2.1, 0.3, 10, { col: F.schwarz, cell: 4 }); O(x, y + 13.3, z, 0.7, 0.7, 1.9, 8, deko(0xffe08a, { mat: 'neon' })); O(x, y + 15.2, z, 1.7, 0.1, 1.4, 10, { col: F.rot, cell: 4 }); for (let i = 0; i < 6; i++) { const f = i / 6 * 6.2832; beam([x + Math.cos(f) * 1.35, y + 13.3, z + Math.sin(f) * 1.35], [x + Math.cos(f) * 1.35, y + 15.25, z + Math.sin(f) * 1.35], 0.1, 0.1, deko(F.schwarz, { thin: true })); }
      movers.push({ parts: { box: [{ p: [0, 0, -1.05], s: [0.9, 1.1, 0.5], c: [2.4, 2.1, 1.1], haze: 0 }, { p: [0, 0, 1.05], s: [0.9, 1.1, 0.5], c: [2.4, 2.1, 1.1], haze: 0 }] }, path: kreisel(x, y + 14.2, z, 0.12), speed: 0.18, count: 1, closed: true });
      haus(x - 4.4, y, z + 2.6, 60, 3.4, 4.2, 2.4, 0xf3e6d0, F.blau); tree(x + 4.6, y, z + 3.6, 5.5); busch(x + 5.4, y, z - 2.4, 1.4); zaun([[x - 2, y, z + 7], [x + 1.6, y, z + 7.2], [x + 5, y, z + 5.6], [x + 7, y, z + 2.4]]); schaf(x + 2.2, y, z + 5.2, 1.2, 0.8); schild(x + 3.4, y, z - 5.4, 200, ['Ahoi!'], { w: 2.0, h: 0.7 }); }
    // Kuhweide mit UFO
    { const x = -50, y = 19, z = -24; insel(x, y, z, 8, { tief: 13, n: 12, bunt: 24 }); for (const [a, b, g, q] of [[-4.2, 2.4, 0.7, 1], [3.8, 3.6, 2.4, 1], [4.4, -3.4, 4.2, 0.9], [-3.4, -4.4, 5.4, 0.7]]) P.box.push(...KUH(x + a, y, z + b, g, q));
      zaun(Array.from({ length: 9 }, (_, i) => { const f = 0.6 + i / 8 * 3.6; return [x + Math.cos(f) * 7.3, y, z + Math.sin(f) * 7.3]; })); tree(x - 5.6, y, z - 1.6, 6); O(x + 5.6, y, z + 0.4, 0.9, 0.9, 0.7, 8, deko(F.stein, { mat: 'ruin' })); schild(x + 0.4, y, z + 6.2, 0, ['Milchstraße'], { w: 2.8, h: 0.6 });
      const ufo = kreisel(x, y + 12.5, z, 0.7, 10), licht = lin(0x7dffb0, 1.6);
      movers.push({ parts: { cyl: [{ p: [0, 0, 0], s: [6.4, 0.55, 6.4], c: lin(0xb9c2cf, 1.1), haze: 0 }, { p: [0, -0.45, 0], s: [3.6, 0.5, 3.6], c: lin(0x6f7c90), haze: 0 }, { p: [0, -0.75, 0], s: [2.2, 0.16, 2.2], c: licht, haze: 0 }], ico: [{ p: [0, 0.6, 0], s: [2.9, 2.4, 2.9], c: lin(0x67d6c6, 1.2), haze: 0 }, ...Array.from({ length: 10 }, (_, i) => ({ p: [Math.cos(i / 10 * 6.2832) * 2.85, 0.32, Math.sin(i / 10 * 6.2832) * 2.85], s: [0.42, 0.34, 0.42], c: i % 2 ? [2.2, 0.5, 0.4] : [2.2, 1.8, 0.4], haze: 0 }))] }, path: ufo, speed: 1.0, count: 1, closed: true, bob: 0.35 });
      movers.push({ parts: { box: KUH(0, -1.2, 0, 0.6, 1).map((q) => ({ ...q, haze: 0 })) }, path: [[x, y + 1.4, z], [x + 0.3, y + 6, z + 0.2], [x, y + 11.4, z]], speed: 1.1, count: 1, face: false }); // die hier hat gerade Besuch
      movers.push({ parts: { box: Array.from({ length: 10 }, (_, i) => { const f = i / 10 * 6.2832; return { p: [Math.cos(f) * 1.7, (i % 3) * 0.5, Math.sin(f) * 1.7], s: [0.1, 0.8, 0.1], c: licht, haze: 0 }; }) }, path: [[x, y + 0.6, z], [x, y + 11, z]], speed: 4.5, count: 5, face: false }); }
    // Zeltplatz
    { const x = -46, y = 16.5, z = 37; insel(x, y, z, 7.5, { tief: 12, n: 12, bunt: 20 });
      const zelt = (u, v, g, w, l, h, col) => { const a = achse(x + u, z + v, g); H(a, [[-l / 2, y, -w / 2], [-l / 2, y, w / 2], [l / 2, y, -w / 2], [l / 2, y, w / 2], [-l / 2, y + h, 0], [l / 2, y + h, 0]], { col, mat: 'stripes', cell: 3, foot: 'wood' }); H(a, [[-l / 2 - 0.03, y, -w * 0.2], [-l / 2 - 0.03, y, w * 0.2], [-l / 2 - 0.03, y + h * 0.66, 0], [-l / 2 + 0.05, y, -w * 0.2], [-l / 2 + 0.05, y, w * 0.2], [-l / 2 + 0.05, y + h * 0.66, 0]], deko(F.schwarz, { thin: true })); };
      zelt(-3.4, 2.6, 215, 3.2, 3.8, 2.3, F.orange); zelt(3.6, 3.4, 150, 2.8, 3.2, 2.0, F.petrol);
      // Wohnwagen, Lagerfeuer, Wäscheleine
      const w = achse(x + 3.4, z - 3.6, 70); Q(w, -2.2, y + 0.45, -1.1, 2.2, y + 2.5, 1.1, { col: F.weiss, cell: 3 }); Q(w, -2.24, y + 1.0, -1.14, 2.24, y + 1.3, 1.14, deko(F.rosa, { cell: 6 })); for (const v of [-1.13, 1.05]) Q(w, 0.3, y + 1.5, v, 1.6, y + 2.2, v + 0.08, deko(0xffd98a, { mat: 'neon', cell: 6 })); for (const u of [-1, 1]) scheibe(w.p(u * 0.9, y + 0.42, 1.12), w.deg + 90, 0.42, 0.1, 8, { col: F.schwarz }); Q(w, 2.2, y + 0.5, -0.1, 3.3, y + 0.65, 0.1, deko(F.schwarz));
      for (let i = 0; i < 5; i++) { const f = i / 5 * 6.2832; beam([x - 0.4 + Math.cos(f) * 0.7, y + 0.1, z - 0.8 + Math.sin(f) * 0.7], [x - 0.4, y + 0.6, z - 0.8], 0.2, 0.2, deko(F.dunkel, { mat: 'bark' })); } P.cone.push({ p: [x - 0.4, y + 0.9, z - 0.8], s: [0.8, 1.4, 0.8], c: [2.2, 0.9, 0.15], haze: 0 }, { p: [x - 0.3, y + 0.75, z - 0.7], s: [0.45, 1.0, 0.45], c: [2.4, 1.8, 0.4], haze: 0 });
      movers.push({ parts: { ico: [{ p: [0, 0, 0], s: [0.7, 0.6, 0.7], c: [0.85, 0.84, 0.9], haze: 0.05 }] }, path: [[x - 0.4, y + 1.6, z - 0.8], [x - 0.2, y + 5, z - 0.4], [x + 0.8, y + 9, z + 0.4]], speed: 1.2, count: 5, face: false });
      for (const [a, b] of [[-5.6, -2.8], [-1.6, -5.6]]) beam([x + a, y, z + b], [x + a, y + 1.9, z + b], 0.12, 0.12, deko(F.holz, { thin: true })); beam([x - 5.6, y + 1.85, z - 2.8], [x - 1.6, y + 1.85, z - 5.6], 0.04, 0.04, deko(F.weiss, { thin: true })); for (const [t, c] of [[0.2, F.rot], [0.4, F.gelb], [0.62, F.weiss], [0.8, F.lila]]) R(x - 5.6 + 4 * t, y + 1.15, z - 2.8 - 2.8 * t, 0.62, 0.7, 0.05, 35, deko(c, { thin: true }));
      pine(x - 0.4, y, z + 6.0, 6.5); pine(x + 6.0, y, z + 0.2, 5.5); schaf(x + 1.8, y, z + 0.4, 4.4, 0.8); schild(x + 0.2, y, z - 6.4, 180, ['Dauercamper'], { w: 2.6, h: 0.6 }); }
    // Riesige Teetasse
    { const x = 31, y = 21, z = -50; insel(x, y, z, 7.5, { tief: 12, n: 12, bunt: 18 }); O(x, y + 0.1, z, 3.2, 5.0, 0.7, 14, { col: F.weiss, cell: 4 }); O(x, y + 0.75, z, 1.9, 3.3, 1.9, 14, { col: F.weiss, cell: 4 }); O(x, y + 2.65, z, 3.3, 3.75, 1.7, 14, { mat: 'dots', col: F.rosa, cell: 4 }); O(x, y + 4.33, z, 3.45, 3.45, 0.06, 14, deko(0x8a4b22, { thin: true }));
      schlauch([[x + 3.4, y + 3.9, z], [x + 4.9, y + 4.0, z], [x + 5.5, y + 3.0, z], [x + 4.6, y + 1.9, z], [x + 2.9, y + 1.8, z]], [0.32, 0.34, 0.36, 0.34, 0.32], 6, { col: F.weiss, cell: 4 }); beam([x - 1.4, y + 4.0, z + 1.2], [x - 4.6, y + 7.2, z + 2.6], 0.3, 0.16, deko(F.stein, { mat: 'steel' })); O(x - 3.6, y + 0.8, z - 2.2, 1.0, 1.0, 0.45, 10, deko(0xc98a4a, { mat: 'dots' }));
      movers.push({ parts: { ico: [{ p: [0, 0, 0], s: [1.5, 1.2, 1.5], c: [1.15, 1.14, 1.2], haze: 0.04 }, { p: [0.7, 0.5, 0.2], s: [0.9, 0.8, 0.9], c: [1.15, 1.14, 1.2], haze: 0.04 }] }, path: [[x, y + 4.6, z], [x + 0.6, y + 7.5, z - 0.4], [x - 0.3, y + 11, z + 0.4]], speed: 1.1, count: 5, face: false });
      busch(x + 5.8, y, z + 2.6, 1.3); tree(x - 5.4, y, z + 3.4, 5, { col: 0xe58fb0 }); schild(x + 0.6, y, z - 6.2, 180, ['Abwarten und', 'Tee trinken'], { w: 2.8, h: 0.5 }); }
  }

  /* ================================================================ Himmel voller Leben */
  {
    const kreis = (x, z, rx, rz, y, dy, n = 10, a0 = 0) => Array.from({ length: n }, (_, i) => { const f = a0 + i / n * 6.2832; return [x + Math.cos(f) * rx, y + Math.sin(f * 2) * dy, z + Math.sin(f) * rz]; });
    // Wenn Schweine fliegen
    const sau = lin(0xf2a0b4, 1.1), sau2 = lin(0xe07f98, 1.1);
    movers.push({ parts: { ico: [{ p: [0, 0, 0], s: [1.5, 1.35, 2.1], c: sau }, { p: [0, 0.35, -1.1], s: [1.0, 0.95, 0.95], c: sau }].map((q) => ({ ...q, haze: 0.03 })), box: [[-0.45, -0.7, -0.5], [0.45, -0.7, -0.5], [-0.45, -0.7, 0.6], [0.45, -0.7, 0.6]].map((q) => ({ p: q, s: [0.26, 0.5, 0.26], c: sau2, haze: 0.03 })).concat([{ p: [0, 0.3, -1.6], s: [0.4, 0.34, 0.2], c: sau2, haze: 0.03 }, { p: [1.35, 0.75, 0.1], s: [1.7, 0.09, 0.9], rz: 0.45, c: [1.2, 1.2, 1.2], haze: 0.03 }, { p: [-1.35, 0.75, 0.1], s: [1.7, 0.09, 0.9], rz: -0.45, c: [1.2, 1.2, 1.2], haze: 0.03 }]), cone: [{ p: [0.34, 0.9, -1.1], s: [0.3, 0.42, 0.2], c: sau2, haze: 0.03 }, { p: [-0.34, 0.9, -1.1], s: [0.3, 0.42, 0.2], c: sau2, haze: 0.03 }] }, path: kreis(-8, 2, 52, 46, 41, 3), speed: 6, count: 7, closed: true, bob: 0.6 });
    // Wolkenschafe ziehen vorbei
    const w = SCHAF(0, 0, 0, 0, 1.5); movers.push({ parts: { ico: w.ico.concat([[0, 0.3, 0.3, 2.6, 1.0, 3.0], [0.9, 0.2, -0.6, 1.8, 0.8, 2.0], [-0.9, 0.25, 0.9, 1.8, 0.8, 2.0]].map(([a, b, c, d, e, f]) => ({ p: [a, b, c], s: [d, e, f], c: [1.18, 1.17, 1.24], haze: 0.03 }))), box: w.box.slice(4) }, path: kreis(-8, 6, 40, 36, 31, 1.5, 10, 2), speed: 2, count: 6, closed: true, bob: 0.5 });
    // Vögel in Formation
    const vogel = [[0, 0], [1.6, 1.4], [-1.6, 1.4], [3.2, 2.8], [-3.2, 2.8], [4.8, 4.2], [-4.8, 4.2]]; movers.push({ parts: { box: vogel.flatMap(([a, b]) => [{ p: [a, 0, b], s: [0.18, 0.18, 0.8], c: [1.1, 1.1, 1.1], haze: 0.05 }, { p: [a + 0.55, 0.16, b], s: [1.1, 0.05, 0.4], rz: 0.3, c: [1.1, 1.1, 1.1], haze: 0.05 }, { p: [a - 0.55, 0.16, b], s: [1.1, 0.05, 0.4], rz: -0.3, c: [1.1, 1.1, 1.1], haze: 0.05 }]) }, path: kreis(-10, 6, 78, 84, 54, 4, 12, 1), speed: 11, count: 3, closed: true });
    // Ballons und kleine Luftschiffe in der Ferne
    movers.push({ parts: { ico: [{ p: [0, 8, 0], s: [11, 12, 11], c: lin(F.rot, 1.1), haze: 0.16 }, { p: [0, 8.6, 0], s: [11.4, 4.2, 11.4], c: lin(F.creme, 1.1), haze: 0.16 }], box: [{ p: [0, 0, 0], s: [2.2, 1.6, 2.2], c: lin(F.holz), haze: 0.16 }], cone: [{ p: [0, 2.6, 0], s: [5.4, 4.6, 5.4], rx: Math.PI, c: lin(F.gelb, 1.1), haze: 0.16 }] }, path: kreis(-10, 6, 165, 160, 42, 14, 12, 0.6), speed: 1.6, count: 6, closed: true, bob: 1.5 });
    movers.push({ parts: { ico: [{ p: [0, 0, 0], s: [6, 6, 20], c: lin(F.petrol, 1.1), haze: 0.12 }, { p: [0, 0, 0], s: [6.2, 6.2, 7], c: lin(F.creme, 1.1), haze: 0.12 }], box: [{ p: [0, -3.5, 0], s: [1.8, 1.4, 5], c: lin(F.holz), haze: 0.12 }, { p: [0, 2.8, 8.6], s: [0.3, 4, 3], c: lin(F.rot), haze: 0.12 }, { p: [0, 0, 8.8], s: [8, 0.3, 3], c: lin(F.rot), haze: 0.12 }] }, path: kreis(-10, 6, 122, 128, 62, 5, 12, 3), speed: 4, count: 3, closed: true });
    // Einhörner galoppieren neben dem Regenbogen her
    const E = (p, e, c, q = {}) => ({ p, s: e, c, haze: 0.02, ...q }), wei = [1.18, 1.14, 1.2], ma = lin(0xe85fa0, 1.2), ma2 = lin(0x8f6be0, 1.2), ma3 = lin(0x4fc3e8, 1.2);
    movers.push({ parts: { box: [E([0, 0, 0], [0.95, 0.95, 2.0], wei), E([0, 0.75, -1.05], [0.6, 1.2, 0.62], wei, { rx: 0.45 }), E([0, 1.38, -1.6], [0.52, 0.55, 1.0], wei, { rx: -0.25 }), E([0, 1.2, -0.72], [0.22, 1.1, 0.4], ma, { rx: 0.45 }), E([0, 1.72, -1.2], [0.24, 0.35, 0.5], ma2), E([0, 0.62, -0.42], [0.24, 0.5, 0.45], ma3, { rx: 0.45 }), E([0, 0.12, 1.25], [0.28, 0.34, 0.8], ma, { rx: 0.5 }), E([0, -0.2, 1.62], [0.24, 0.3, 0.7], ma2, { rx: 0.95 }),
      ...[[-0.32, -0.78, -0.62], [0.32, -0.78, -0.62], [-0.32, 0.62, 0.7], [0.32, 0.62, 0.7]].map(([a, b, r]) => E([a, -0.82, b + r * 0.45], [0.24, 1.0, 0.26], wei, { rx: r * -0.9 })), ...[[-0.27, 1.5, -1.72], [0.27, 1.5, -1.72]].map((p) => E(p, [0.06, 0.16, 0.14], [0.02, 0.02, 0.05]))], cone: [E([0, 2.05, -1.86], [0.2, 0.95, 0.2], [1.6, 1.05, 0.15], { rx: -0.5 })], ico: [[-0.5, -1.55, 0.2, 1.7], [0.6, -1.65, 0.9, 1.5], [0.1, -1.6, -0.9, 1.4]].map(([a, b, c, q]) => E([a, b, c], [q, q * 0.5, q], [1.18, 1.17, 1.24])) },
      path: [[92, 41, -2], [91, 38, 22], [86, 35, 48], [74, 32, 66], [56, 29, 84], [34, 25, 99], [12, 21, 104], [28, 24, 116], [58, 30, 106], [84, 34, 82], [100, 38, 50], [104, 41, 16]], speed: 9, count: 6, closed: true, bob: 0.7 });
    // Papierflieger an den Hop-Inseln
    movers.push({ parts: { box: [{ p: [0.3, 0.1, 0], s: [0.62, 0.03, 1.3], rz: 0.35, c: [1.2, 1.2, 1.2], haze: 0 }, { p: [-0.3, 0.1, 0], s: [0.62, 0.03, 1.3], rz: -0.35, c: [1.2, 1.2, 1.2], haze: 0 }, { p: [0, -0.1, 0.05], s: [0.04, 0.3, 1.2], c: lin(F.rot, 1.2), haze: 0 }] }, path: kreis(-88, 62, 20, 38, 42, 2.5, 10), speed: 7, count: 5, closed: true, bob: 0.5 });
    // Wolken dicht an der Strecke, unter den Inseln
    for (const [x, y, z, q] of [[-84, 27, 72, 5], [-98, 28, 47, 6], [-88, 29, 33, 5], [-112, 27, 12, 6], [-122, 32, -8, 6], [-100, 29, -20, 5], [-112, 30, -44, 6], [-86, 27, -44, 5], [-72, 27, -60, 5], [84, 24, -72, 5], [94, 26, -58, 6], [72, 30, -44, 5], [56, 31, -30, 6], [68, 34, -12, 5], [90, 35, 2, 6], [88, 17, -112, 7], [26, 9, -100, 7], [44, 5, -80, 6], [70, 16, 20, 7], [54, 11, 56, 7], [20, 8, 92, 7]]) wolke(x, y, z, q, 5);
  }

  /* ================================================================ Zonen */
  const course = {
    start: zone('start', -77, 35, 105, 3, 8, { low: 30.5 }),
    checkpoints: [
      zone('check', -107, 38.5, 18.5, 4.6, 8, { low: 32.4, h: 7 }),
      zone('check', ...cp2, 6, -76, { low: 10.8, h: 8 }),
      zone('check', ...WAL.p(121, 13), 6, -78, { low: 10, h: 20 }),
      zone('check', ...WAL.p(132, 28, 8), 3.6, -168, { low: 25.5, h: 8, tall: 3.6 }),
      zone('check', 79, 44.5, -5, 6, 176, { low: 13, h: 12 }),
      zone('check', -22.5, 14.5, 86.5, 8, 90, { low: 11.2, h: 16 }),
    ],
    finish: zone('finish', -93.5, 12.7, 86.5, 6.6, 90, { h: 14, gate: false }),
  };
  spawn(-77, 35, 105, -90, 0);

  return {
    id: 'wolkenlauf', name: 'Wolkenlauf', mode: 'parkour', course,
    solids: k.solids, decor: k.decor, labels: k.labels, pads: k.pads, boosts: k.boosts, lamps: k.lamps, spawns: k.spawns,
    killY: 6, min: [-127, 0, -110], max: [102, 62, 124], sun: [0.55, 0.6, 0.42],
    light: { sun: [2.3, 1.95, 1.5], zenith: [0.30, 0.55, 0.95], horizon: [0.95, 0.86, 0.86], sea: [0.45, 0.45, 0.50], deep: [0.10, 0.34, 0.80] },
    env: {
      far: 'islands', props: P, movers, haze: [0.98, 0.82, 0.80], sky: { top: [0.07, 0.30, 0.80], horizon: [1.0, 0.79, 0.70], glow: [1.08, 0.78, 0.46], glowAmount: 0.6, curve: 0.5 },
      clouds: { count: 16, y: [60, 150], color: [1.3, 1.2, 1.2] }, cloudSea: { y: -24, count: 420, radius: 560, color: [1.36, 1.2, 1.16], base: [0.76, 0.72, 0.90] }, waters: [{ x0: -100, z0: 69, x1: -17, z1: 104, y: SEE, color: [0.02, 0.58, 0.72], alpha: 0.78 }], fog: { near: 120, far: 900 }, particles: { count: 420, size: 0.085, color: [1.0, 0.66, 0.78], fall: 0.5, wind: [0.9, -0.35], sway: 0.8, box: 34, alpha: 0.9 },
    },
    far: 'none', water: { y: SEE }, menu: { at: [-10, 26, 0], r: 120, up: 40 },
    sounds: [{ name: 'amb.box', at: [3, 24.5, 11] }, { name: 'amb.flag', at: [0, 32, -8] }, { name: 'amb.clock', at: WAL.p(T0, 23.6, 0) }, { name: 'amb.fire', at: [DUESE[0], DUESE[1] + 0.8, DUESE[2]] },
      { name: 'amb.motor', at: [WAENDE[1][0], 34, WAENDE[1][1]] }, { name: 'amb.fall', at: [-51.5, 9.5, 63.4] }, { name: 'amb.brook', at: [-68.6, 13, 104.6] }],
  };
}

const WANDWEG = WAENDE.map(([x, z, deg, s], i) => [...achse(x, z, deg).p(1, 37.5 - i * 0.4, s * 2.8), 2.8]);
export const run = [
  { name: 'Hop-Inseln', via: HOPS.map(([x, y, z]) => [x, y, z, 2.6]) },
  { name: 'Luftschiff-Schlucht', via: WANDWEG },
  { name: 'Himmelswal', slide: true, via: [[...WAL.p(2, 37), 3], [...WAL.p(20, 31.8), 3], [...WAL.p(48, 20.5), 3], [...WAL.p(67, 22.6), 3], [...WAL.p(92, 17.4), 7]] },
  { name: 'Glockenturm', via: [[...WAL.p(T0 + 3.5, 13), 1.8], [...WAL.p(T0 + 4, 20), 1.6], [...WAL.p(T0 + 4, 27), 1.6]] },
  { name: 'Ballonfahrt', hooks: BALLONS.map(([x, y, z]) => [x, y + 0.2, z]), via: [[81.5, 37, -54, 5], ...KORBINSELN.slice(3).map(([x, y, z]) => [x, y, z, 2.8]), [70, 45, -14.5, 4]] },
  { name: 'Regenbogen', via: BOGEN.flatMap((b) => [[...spur(b, 6, 0, 4.6), 4], [...spur(b, LANG - 5, 0, 4.8), 4]]) },
  { name: 'Himmelssee', via: [[-35, 13, 86.5, 5], [-59, 12.1, 83, 5], [-73.5, 12.1, 84, 5]] },
];
// Einzelne Linien, Abkürzungen und Rückwege nachweisen: node modules/maps/tools/check.mjs modules/maps/wolkenlauf.js --routes
const START = [-77, 35, 105], CP1 = [-107, 38.5, 18.5], CP2 = WAL.p(-14.5, 37, 1), CP3 = WAL.p(121, 13), CP4 = WAL.p(132, 28, 8), CP5 = [79, 44.5, -5], CP6 = [-22.5, 14.5, 86.5], TOR = [-93.5, 12.7, 86.5];
export const routes = [
  { name: '1 sicher: alle elf Inseln', skill: 'easy', from: START, via: HOPS.map(([x, y, z]) => [x, y, z, 2.6]), to: CP1, r: 4.4, tmax: 14 },
  { name: '1 schnell: jede zweite Insel', skill: 'normal', speed: 13, from: START, via: HOPS.filter((_, i) => i % 2 === 0).map(([x, y, z]) => [x, y, z, 2.6]), to: CP1, r: 4.4, tmax: 10 },
  { name: '2 sicher: Pause auf den Rastinseln', skill: 'easy', from: CP1, via: [WANDWEG[0], WANDWEG[1], [-107.5, 34.6, -24.5, 2.3], WANDWEG[2], [-90.5, 34, -53.5, 2.3]], to: CP2, r: 6, tmax: 18 },
  { name: '2 runtergefallen: vom Piratendeck zurück', skill: 'easy', from: achse(...WAENDE[1].slice(0, 3)).p(-3, 33.2, 3.4), via: [[-107.5, 34.6, -24.5, 2.3], [-90.5, 34, -53.5, 2.2]], to: CP2, r: 6, tmax: 16 },
  { name: '3 Kür: durch alle drei Ringe', skill: 'normal', speed: 16, slide: true, from: CP2, via: [[...WAL.p(2, 37), 3], [...WAL.p(20, 31.8), 3], [...WAL.p(48, 20.5), 3], [...WAL.p(67, 22.6), 3], [...WAL.p(74, 26.8), 3], [...WAL.p(85, 27), 3.4], [...WAL.p(96, 24.4), 4]], to: CP3, r: 6, tmax: 9 },
  { name: '4 Haken aus dem Stand ans rote Schild', skill: 'easy', speed: 9, from: CP3, via: [], hooks: [WAL.p(T0 - 1.4, 32.8, 5.6)], to: CP4, r: 3.6, tmax: 6 },
  { name: '4 schnell: aus dem Flug direkt an den Haken', skill: 'normal', speed: 36, from: WAL.p(100, 17), via: [], hooks: [WAL.p(T0 - 1.4, 32.8, 5.6)], to: CP4, r: 3.6, tmax: 5 },
  { name: '5 nur Haken, keine Insel', skill: 'normal', speed: 9, from: CP4, via: [[81.5, 37, -54, 5], [70, 45, -14.5, 5]], hooks: BALLONS.map(([x, y, z]) => [x, y + 0.2, z]), to: CP5, r: 6, tmax: 10 },
  { name: '5 sicher: mit der Düse zur Ballon-Tanke', skill: 'easy', from: CP4, via: [[DUESE[0], DUESE[1], DUESE[2], 1.6]], to: KORBINSELN[1].slice(0, 3), r: 2.6, tmax: 7 },
  { name: '5 sicher: von der Tanke mit einem Haken weiter', skill: 'easy', from: KORBINSELN[1].slice(0, 3), via: [[81.5, 37, -54, 5]], hooks: [[BALLONS[0][0], BALLONS[0][1] + 0.2, BALLONS[0][2]]], to: KORBINSELN[3].slice(0, 3), r: 2.8, tmax: 7 },
  { name: '5 sicher: mit dem zweiten Haken auf den Gipfel', skill: 'easy', from: KORBINSELN[3].slice(0, 3), via: [[70, 45, -14.5, 5]], hooks: [[BALLONS[1][0], BALLONS[1][1] + 0.2, BALLONS[1][2]]], to: CP5, r: 6, tmax: 7 },
  { name: '7 sicher: über die Seerosen', skill: 'easy', from: CP6, via: [[-38, 12.4, 85, 4], ...ROSEN.map(([x, z]) => [x, 12.1, z, 2.3])], to: TOR, r: 6, tmax: 12 },
  { name: '7 mit Tempo: nur flitschen', skill: 'normal', speed: 30, from: CP6, via: [[-62, 12.3, 92.5, 3]], to: TOR, r: 6, tmax: 5 },
];
export const ghostName = 'Wolkenschaf Berta';
