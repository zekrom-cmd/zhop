// Zeichnet Tricks: oben die Draufsicht, darunter die Flugbahn von der Seite (abgewickelt, mit allem, was darunter und darüber steht).
// node modules/bots/tools/tricks.mjs [karte.js] [nr,nr,...] [ausgabe.png]   Ohne Nummern: Übersicht aller Trick-Kanten.
// Nummern sind dieselben wie in test/tricks.mjs. Farben: Gelb Slidesprung, Grün Walljump, Blau Wallrun, Rosa Haken, Orange Rakete.
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Canvas, drawNav } from './draw.mjs';

const COL = [[255, 210, 70], [90, 230, 130], [80, 190, 255], [255, 110, 200], [255, 140, 60]];
const PHASE = [[235, 235, 235], [255, 210, 70], [90, 230, 130], [80, 190, 255], [255, 110, 200], [255, 140, 60]];

// tracks: [{ pts: [{ x, y, z, i, hook }], marks: [{ x, y, z, c }], title }]. Eine Kachel je Bahn.
export function drawTracks(nav, tracks, file, { cols = 3, size = 420, side = 150 } = {}) {
  const rows = Math.ceil(tracks.length / cols), C = new Canvas(cols * size, rows * (size + side), [18, 20, 26]);
  tracks.forEach((T, k) => tile(nav, C, (k % cols) * size, Math.floor(k / cols) * (size + side), size, side, T));
  C.save(file);
}
function tile(nav, C, ox, oy, size, side, { pts, marks = [] }) {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, y1 = 0;
  for (const p of [...pts, ...marks]) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); y1 = Math.max(y1, p.y); }
  const span = Math.max(x1 - x0, z1 - z0, 8) + 6, sc = (size - 6) / span, cx = (x0 + x1) / 2 - span / 2, cz = (z0 + z1) / 2 - span / 2;
  const X = (x) => ox + 3 + (x - cx) * sc, Z = (z) => oy + 3 + (z - cz) * sc, step = 0.5 * sc;
  const inside = (px, pz) => px >= ox + 2 && px < ox + size - 4 && pz >= oy + 2 && pz < oy + size - 4;
  const order = [];
  for (let c = 0; c < nav.n; c++) if (inside(X(nav.X(c)), Z(nav.Z(c)))) order.push(c);
  order.sort((a, b) => nav.y[a] - nav.y[b]);
  for (const c of order) {
    const t = Math.min(1, Math.max(0, (nav.y[c] + 1) / 14)), k = nav.wall[c] === 0 ? 0.7 : 1;
    C.rect(Math.floor(X(nav.X(c)) - step / 2), Math.floor(Z(nav.Z(c)) - step / 2), Math.ceil(step), Math.ceil(step), [(45 + 120 * t) * k, (55 + 110 * t) * k, (75 + 100 * t) * k]);
  }
  for (const m of marks) C.disc(X(m.x), Z(m.z), 4, m.c, 0.9);
  for (let i = 1; i < pts.length; i++) C.line(X(pts[i - 1].x), Z(pts[i - 1].z), X(pts[i].x), Z(pts[i].z), PHASE[pts[i].hook ? 4 : Math.min(3, pts[i].i + 1)], 1, 2);
  // Seitenansicht
  let len = 0;
  const L = pts.map((p, i) => (len += i ? Math.hypot(p.x - pts[i - 1].x, p.z - pts[i - 1].z) : 0)), hi = Math.max(8, y1 + 3), lo = -2.5;
  const sx = (size - 6) / Math.max(6, len), sy = (side - 6) / (hi - lo), Y = (y) => oy + size + side - 3 - (y - lo) * sy;
  C.rect(ox + 1, oy + size, size - 3, side - 2, [30, 33, 42]);
  for (let px = 0, j = 0; px < size - 6; px += 2) {
    const l = px / sx;
    while (j < pts.length - 2 && L[j + 1] < l) j++;
    const t = L[j + 1] > L[j] ? Math.min(1, (l - L[j]) / (L[j + 1] - L[j])) : 0, x = pts[j].x + (pts[j + 1].x - pts[j].x) * t, z = pts[j].z + (pts[j + 1].z - pts[j].z) * t;
    for (const [a, b] of nav.column(x, z, 0.01, 0.01)) { const top = Math.min(hi, b), bot = Math.max(lo, a); if (top > bot) C.rect(ox + 3 + px, Math.floor(Y(top)), 2, Math.max(1, Math.ceil((top - bot) * sy)), [96, 104, 122]); }
  }
  for (let i = 1; i < pts.length; i++) {
    const c = PHASE[pts[i].hook ? 4 : Math.min(3, pts[i].i + 1)];
    C.line(ox + 3 + L[i - 1] * sx, Y(pts[i - 1].y), ox + 3 + L[i] * sx, Y(pts[i].y), c, 1, 2);
    C.line(ox + 3 + L[i - 1] * sx, Y(pts[i - 1].y + 1.8), ox + 3 + L[i] * sx, Y(pts[i].y + 1.8), c, 0.35);
  }
}

// Übersicht: alle Trick-Kanten als Linien über der Karte
export function drawAll(nav, tricks, file, scale = 12) {
  const { C, X, Z } = drawNav(nav, scale, { edges: false });
  for (const e of tricks) {
    let x = e.x, z = e.z;
    for (const a of e.acts) { C.line(X(x), Z(z), X(a.x), Z(a.z), a.kind === 2 ? [255, 110, 200] : COL[e.style], a.kind === 2 ? 0.25 : 0.7); if (a.kind !== 2) { x = a.x; z = a.z; } }
    C.line(X(x), Z(z), X(nav.X(e.to)), Z(nav.Z(e.to)), COL[e.style], 0.55);
    C.disc(X(nav.X(e.to)), Z(nav.Z(e.to)), 2, COL[e.style], 0.9);
  }
  C.save(file);
}

if (process.argv[1]?.replaceAll('\\', '/').endsWith('tools/tricks.mjs')) {
  const args = process.argv.slice(2), src = args.find((a) => a.endsWith('.js')), out = args.find((a) => a.endsWith('.png')) ?? 'tricks.png', nr = args.find((a) => /^[\d,]+$/.test(a));
  const { World } = await import('../../../js/world.js'), { TRICK, loadNav } = await import('../nav.js'), { NAVS } = await import('../baked/index.js');
  const map = (await import(src ? pathToFileURL(resolve(src)).href : '../../../js/map.js')).buildMap(), world = new World(map.solids, map.water?.y), nav = NAVS[map.id] && loadNav(map, world, await NAVS[map.id]());
  if (!nav) throw new Error('Kein passendes vorberechnetes Netz. Erst: node modules/bots/tools/bake.mjs');
  const tricks = nav.edges.flat().filter((e) => e.kind === TRICK);
  if (nr) {
    const { Referee } = await import('./search.mjs'), R = new Referee(map, world, nav);
    drawTracks(nav, nr.split(',').map((i) => {
      const e = tricks[i], pts = [], at = (c) => ({ x: nav.X(c), y: nav.y[c], z: nav.Z(c) });
      R.play(e, null, (s, o, r) => pts.push({ x: s.x, y: s.y, z: s.z, i: r.i, hook: !!s.hook }));
      return { pts, marks: [{ ...at(e.from), c: [255, 255, 255] }, { ...at(e.to), c: COL[e.style] }, ...e.acts.filter((a) => a.x !== undefined).map((a) => ({ x: a.x, y: a.y, z: a.z, c: [255, 140, 60] }))] };
    }), out);
  } else drawAll(nav, tricks, out);
  console.log(`${nr ? nr.split(',').length : tricks.length} Tricks -> ${resolve(out)}`);
}
