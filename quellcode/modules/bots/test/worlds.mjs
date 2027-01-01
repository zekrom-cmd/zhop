// Zufallskarten für den Dauertest: Platz, Inseln, Turm, Gassen, Hügel, Halle, winzig, riesig. Gleicher Seed, gleiche Karte.
// Dazu fremde Karten aus einem Ordner (wird vorher kopiert, weil dort andere gerade schreiben).
import { cpSync, existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createKit, COL } from '../../../js/mapkit.js';
import { M } from '../../../js/move.js';
import { World, makeBrush } from '../../../js/world.js';
import { createRng } from '../core.js';

const COLORS = ['red', 'yellow', 'blue', 'teal', 'white', 'plum'];
export const KINDS = ['platz', 'inseln', 'turm', 'gassen', 'huegel', 'halle', 'winzig', 'riesig'];

// Rampe von (x, z) in Richtung axis/dir, len lang, oben h hoch, w breit
function ramp(K, axis, a, b, dir, len, y, h, w, o = { mat: 'grate', col: COL.steel }) {
  const hi = a + dir * len;
  return K.X(axis === 'x' ? 'z' : 'x', b - w / 2, b + w / 2, dir > 0 ? [[a, y], [hi, y + h], [hi, y]] : [[a, y], [hi, y], [hi, y + h]], o);
}

const build = {
  // Eine große Fläche voller Container, Kisten, Mauern und Rampen
  platz(K, r) {
    const sx = r.range(18, 42), sz = r.range(18, 42), walled = r.chance(0.4);
    K.B(-sx, -4, -sz, sx, 0, sz, { mat: 'concrete' });
    if (walled) for (const [a, b, c, d] of [[-sx, -sz, sx, -sz + 0.5], [-sx, sz - 0.5, sx, sz], [-sx, -sz, -sx + 0.5, sz], [sx - 0.5, -sz, sx, sz]]) K.B(a, 0, b, c, r.range(1, 6), d, { mat: 'brick' });
    clutter(K, r, -sx + 3, -sz + 3, sx - 3, sz - 3, 0, r.int(14, 46));
  },
  // Plattformen über Wasser, mit Stegen oder Rampen verbunden, manche nur per Sprung
  inseln(K, r) {
    const n = r.int(2, 4), m = r.int(2, 4), cell = r.range(13, 20), at = [];
    for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) {
      const w = r.range(3.5, cell / 2 - 1), d = r.range(3.5, cell / 2 - 1), y = r.range(0, 1) < 0.5 ? 0 : r.range(-0.6, 2.4), x = (i - (n - 1) / 2) * cell, z = (j - (m - 1) / 2) * cell;
      K.B(x - w, y - 2, z - d, x + w, y, z + d, { mat: 'wood' });
      if (r.chance(0.8)) clutter(K, r, x - w + 1.2, z - d + 1.2, x + w - 1.2, z + d - 1.2, y, r.int(1, 4), 0.6);
      at.push({ i, j, x, z, w, d, y });
    }
    for (const a of at) for (const b of at) {
      if (!(b.i === a.i + 1 && b.j === a.j) && !(b.j === a.j + 1 && b.i === a.i)) continue;
      if (r.chance(0.12)) continue;
      const alongX = b.i !== a.i, w = r.range(0.8, 2);
      const p = alongX ? [[a.x + a.w - 0.4, a.y], [b.x - b.w + 0.4, b.y], [b.x - b.w + 0.4, b.y - 0.3], [a.x + a.w - 0.4, a.y - 0.3]] : [[a.z + a.d - 0.4, a.y], [b.z - b.d + 0.4, b.y], [b.z - b.d + 0.4, b.y - 0.3], [a.z + a.d - 0.4, a.y - 0.3]];
      const c = (alongX ? a.z : a.x) + r.range(-1, 1);
      K.X(alongX ? 'z' : 'x', c - w, c + w, p, { mat: 'wood', col: COL.wood });
    }
  },
  // Stockwerke mit Rampen dazwischen
  turm(K, r) {
    const s = r.range(9, 17), floors = r.int(2, 4), h = r.range(3, 4.4);
    K.B(-s - 6, -3, -s - 6, s + 6, 0, s + 6, { mat: 'concrete' });
    for (let f = 1; f <= floors; f++) {
      const y = f * h, side = f % 2 ? 1 : -1, run = h * r.range(1.6, 2.4), z = side * (s - 1.8);
      // Boden mit Schlitz für die Rampe
      K.B(-s, y - 0.3, side > 0 ? -s : -s + 3.6, s, y, side > 0 ? s - 3.6 : s, { mat: 'wood', col: COL.wood });
      K.B(-s, y - 0.3, side > 0 ? s - 3.6 : -s, -s + 2.2, y, side > 0 ? s : -s + 3.6, { mat: 'wood', col: COL.wood });
      if (s * 2 - 2.2 - run > 0.5) K.B(-s + 2.2 + run, y - 0.3, side > 0 ? s - 3.6 : -s, s, y, side > 0 ? s : -s + 3.6, { mat: 'wood', col: COL.wood });
      ramp(K, 'x', -s + 2.2 + run, z, -1, run, y - h, h, 3);
      clutter(K, r, -s + 3, -s + 5, s - 3, s - 5, y, r.int(2, 6), 0.5);
    }
    for (const x of [-s, s]) for (const z of [-s, s]) K.B(x - 0.3, 0, z - 0.3, x + 0.3, floors * h - 0.3, z + 0.3, { mat: 'steel' });
    clutter(K, r, -s - 4, -s - 4, s + 4, s + 4, 0, r.int(3, 8), 0.6);
  },
  // Enge Gassen: Irrgarten aus Mauern, breit genug für einen Spieler
  gassen(K, r) {
    const n = r.int(5, 9), c = r.range(2.6, 5), half = n * c / 2, wall = [];
    K.B(-half - 1, -3, -half - 1, half + 1, 0, half + 1, { mat: 'asphalt' });
    const seen = new Set(['0,0']), stack = [[0, 0]], open = new Set();
    while (stack.length) {
      const [i, j] = stack[stack.length - 1];
      const next = r.shuffle([[1, 0], [-1, 0], [0, 1], [0, -1]]).find(([a, b]) => i + a >= 0 && j + b >= 0 && i + a < n && j + b < n && !seen.has(`${i + a},${j + b}`));
      if (!next) { stack.pop(); continue; }
      const p = [i + next[0], j + next[1]];
      seen.add(p.join()); stack.push(p);
      open.add(next[0] ? `x${Math.min(i, p[0])},${j}` : `z${i},${Math.min(j, p[1])}`);
    }
    const H = r.range(1.6, 4.5);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const x = -half + i * c, z = -half + j * c;
      if (i < n - 1 && !open.has(`x${i},${j}`) && !r.chance(0.2)) wall.push([x + c - 0.15, z - 0.15, x + c + 0.15, z + c + 0.15]);
      if (j < n - 1 && !open.has(`z${i},${j}`) && !r.chance(0.2)) wall.push([x - 0.15, z + c - 0.15, x + c + 0.15, z + c + 0.15]);
    }
    for (const [a, b, d, e] of wall) K.B(a, 0, b, d, H, e, { mat: 'brick' });
    for (const [a, b, d, e] of [[-half - 0.4, -half - 0.4, half + 0.4, -half], [-half - 0.4, half, half + 0.4, half + 0.4], [-half - 0.4, -half, -half, half], [half, -half, half + 0.4, half]]) K.B(a, 0, b, d, H + 1, e, { mat: 'brick' });
  },
  // Schräge Flächen kreuz und quer
  huegel(K, r) {
    const s = r.range(20, 34);
    K.B(-s, -4, -s, s, 0, s, { mat: 'sand' });
    for (let i = r.int(8, 22); i > 0; i--) {
      const x = r.range(-s + 5, s - 5), z = r.range(-s + 5, s - 5), t = r.next();
      if (t < 0.4) K.O(x, 0, z, r.range(3, 9), r.range(0.8, 3), r.range(1, 5.5), r.int(5, 11), { mat: 'sand', col: COL.sand });
      else if (t < 0.8) ramp(K, r.pick(['x', 'z']), x, z, r.sign(), r.range(3, 9), 0, r.range(0.8, 4), r.range(1.5, 6));
      else K.beam([x, r.range(0, 2), z], [x + r.range(-9, 9), r.range(1, 5), z + r.range(-9, 9)], r.range(0.9, 2), 0.3, { mat: 'grate' });
    }
  },
  // Niedrige Räume mit Türen, Fenstern und Decke
  halle(K, r) {
    const nx = r.int(2, 4), nz = r.int(2, 3), c = r.range(7, 11), H = r.range(2.3, 4), X = nx * c / 2, Z = nz * c / 2;
    K.B(-X - 5, -3, -Z - 5, X + 5, 0, Z + 5, { mat: 'concrete' });
    K.B(-X, H, -Z, X, H + 0.3, Z, { mat: 'sheet' });
    for (let i = 0; i <= nx; i++) for (let j = 0; j < nz; j++) door(K, r, 'z', -X + i * c, -Z + j * c, c, H);
    for (let j = 0; j <= nz; j++) for (let i = 0; i < nx; i++) door(K, r, 'x', -Z + j * c, -X + i * c, c, H);
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) if (r.chance(0.6)) K.crate(-X + (i + 0.5) * c + r.range(-1, 1), -Z + (j + 0.5) * c + r.range(-1, 1), 0, r.range(0.7, 1.5), r.range(0, 90));
    ramp(K, 'x', -X - 4.6, 0, 1, 4.6, 0, H + 0.3, 2.4);
  },
  winzig(K, r) {
    const s = r.range(2.5, 6);
    K.B(-s, -1, -s, s, 0, s, { mat: 'wood' });
    for (let i = r.int(0, 3); i > 0; i--) K.crate(r.range(-s, s) * 0.7, r.range(-s, s) * 0.7, 0, r.range(0.5, 1.6), r.range(0, 90));
  },
  riesig(K, r) {
    const s = r.range(75, 100);
    K.B(-s, -4, -s, s, 0, s, { mat: 'concrete' });
    clutter(K, r, -s + 4, -s + 4, s - 4, s - 4, 0, r.int(90, 170));
  },
};

function door(K, r, axis, q, a, c, H) {
  const t = 0.3, w = r.range(1.1, 2.6), m = a + c / 2 + r.range(-1, 1) * (c - w - 1) / 2, k = r.next();
  const wall = (u0, y0, u1, y1) => (axis === 'z' ? K.B(q - t / 2, y0, u0, q + t / 2, y1, u1, { mat: 'brick' }) : K.B(u0, y0, q - t / 2, u1, y1, q + t / 2, { mat: 'brick' }));
  if (k < 0.12) { wall(a, 0, a + c, H); return; }                 // zu
  wall(a, 0, m - w / 2, H); wall(m + w / 2, 0, a + c, H);
  if (k < 0.75) { if (H > 2.4) wall(m - w / 2, 2.2, m + w / 2, H); }      // Tür
  else wall(m - w / 2, 0, m + w / 2, Math.min(1.1, H - 1));           // Fenster zum Drüberspringen
}

function clutter(K, r, x0, z0, x1, z1, y, n, small = 0) {
  if (x1 <= x0 || z1 <= z0) return;
  for (let i = 0; i < n; i++) {
    const x = r.range(x0, x1), z = r.range(z0, z1), t = r.next() * (1 - small);
    if (t < 0.25) K.crate(x, z, y, r.range(0.5, 1.7), r.range(0, 90));
    else if (t < 0.4) K.R(x, y, z, r.range(2, 5), r.range(0.5, 1.4), 0.5, r.range(0, 180), { mat: 'concrete' });
    else if (t < 0.7) { const a = r.int(0, 1); K.C(x, z, y, a, r.pick(COLORS), { len: r.pick([6, 12]), open: r.chance(0.25) }); if (r.chance(0.35)) K.C(x, z, y + 2.6, a, r.pick(COLORS), { len: 6 }); }
    else if (t < 0.85) ramp(K, r.pick(['x', 'z']), x, z, r.sign(), r.range(3, 7), y, r.range(1, 2.7), r.range(1.4, 3));
    else if (t < 0.93) K.O(x, y, z, r.range(0.3, 1.8), r.range(0.3, 1.5), r.range(1, 8), r.int(5, 12), { mat: 'steel' });
    else { const h = r.range(2.2, 4); K.B(x - 0.15, y + h, z - 3, x + 0.15, y + h + 3, z + 3, { mat: 'plain' }); K.B(x - 0.15, y, z - 0.15, x + 0.15, y + h, z + 0.15, { mat: 'steel' }); }
  }
}

// opts: kind, pads, spawns (Anzahl, 0 = leer), lift (alles auf einer anderen Höhe)
export function randomMap(seed, opts = {}) {
  const r = createRng(seed * 7919 + 17), kind = opts.kind ?? r.pick(KINDS), K = createKit();
  build[kind](K, r);
  const lift = opts.lift ?? 0, min = [1e9, 1e9, 1e9], max = [-1e9, -1e9, -1e9], want = opts.spawns ?? r.int(4, 18);
  if (lift) K.solids.splice(0, K.solids.length, ...K.solids.map(({ verts, faces, normals, planes, hull, min: _a, max: _b, ...o }) => makeBrush(verts.map(([x, y, z]) => [x, y + lift, z]), faces, o)));
  for (const b of K.solids) for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], b.min[k]); max[k] = Math.max(max[k], b.max[k]); }
  const world = new World(K.solids), spots = [];
  // Startpunkte: von oben herunterfallen lassen, irgendein Boden, auf dem man stehen kann
  for (let i = 0; i < 4000 && spots.length < want; i++) {
    const x = r.range(min[0] + 1, max[0] - 1), z = r.range(min[2] + 1, max[2] - 1), y0 = r.range(lift + 0.5, max[1] + 2);
    if (world.solid(x, y0, z, M.r + 0.1, M.tall)) continue;
    const H = world.box(x, y0, z, 0, -40, 0, M.r + 0.1, M.tall);
    if (H.t >= 1 || H.ny < 0.95) continue;
    const y = y0 - 40 * H.t;
    if (spots.every((s) => Math.hypot(s.x - x, s.y - y, s.z - z) > (kind === 'winzig' ? 0.9 : 2.5))) spots.push({ x, y: y + 0.03, z, yaw: r.range(-3, 3) });
  }
  const pads = [];
  for (let i = opts.pads ?? (r.chance(0.6) ? r.int(1, 4) : 0); i > 0 && spots.length; i--) {
    const s = r.pick(spots), x = s.x + r.range(-3, 3), z = s.z + r.range(-3, 3), H = world.box(x, s.y + 0.3, z, 0, -1, 0, M.r, M.tall);
    if (H.t < 1 && H.ny > 0.95 && !world.solid(x, s.y + 0.1, z, 1.2, 1)) pads.push({ x, y: s.y + 0.3 - H.t, z, r: r.range(0.8, 1.4), vx: r.chance(0.5) ? r.range(-9, 9) : 0, vy: r.range(12, 23), vz: r.chance(0.5) ? r.range(-9, 9) : 0 });
  }
  const killY = Math.min(min[1] + 1, lift - 3);
  return {
    id: `zufall-${kind}-${seed}`, name: `Zufall ${kind} ${seed}`, mode: 'ffa', kind, seed, solids: K.solids, decor: [], labels: [], pads, spawns: spots, killY,
    min: min.slice(), max: max.slice(), sun: [0.3, 0.8, 0.5], far: 'none', water: kind === 'inseln' || r.chance(0.4) ? { y: killY + 0.4 } : null, // Wasserfläche wie am Hafen, sonst nur Abgrund
  };
}

// Alle echten Kampfkarten aus diesem Ordner: der Hafen, der Hafen bei Nacht und alles aus modules/maps. Was fehlt oder nicht lädt, wird übersprungen.
export async function realMaps(only) {
  const { MAPS = [] } = await import('../../maps/index.js').catch(() => ({})), out = [];
  const list = [['kranplatz', () => import('../../../js/map.js')], ['nacht', () => import('../../../js/night.js')], ...MAPS.filter((e) => e.mode !== 'parkour').map((e) => [e.id, e.load])];
  for (const [id, load] of list) if (!only || only === id) try { out.push(Object.assign((await load()).buildMap(), { kind: 'echt' })); } catch (e) { console.warn(`Karte ${id} übersprungen: ${e.message}`); }
  return out;
}

// Karten der anderen: Ordner kopieren (Netzlaufwerk, wird gerade beschrieben) und jede buildMap()-Datei laden, die sich laden lässt.
// Jeder Lauf nimmt einen eigenen Ordner, sonst löschen sich zwei Läufe gegenseitig die Karten.
export async function foreignMaps(dir = resolve(new URL('../../maps', import.meta.url).pathname)) {
  if (!existsSync(dir)) return [];
  const here = resolve(new URL('../../..', import.meta.url).pathname), out = [], cache = mkdtempSync(join(tmpdir(), 'bots-karten-'));
  process.on('exit', () => rmSync(cache, { recursive: true, force: true }));
  mkdirSync(join(cache, 'modules'), { recursive: true });
  cpSync(join(here, 'js'), join(cache, 'js'), { recursive: true });
  cpSync(dir, join(cache, 'modules/maps'), { recursive: true });
  cpSync(join(here, 'package.json'), join(cache, 'package.json'));
  // Welche es gibt, sagt das Verzeichnis der Maps. Auf Parcours laufen keine Bots.
  const { MAPS = [] } = await import(pathToFileURL(join(cache, 'modules/maps/index.js')).href);
  for (const e of MAPS) {
    if (e.mode === 'parkour') continue;
    try { out.push(Object.assign((await e.load()).buildMap(), { kind: 'fremd' })); } catch (err) { console.warn(`Karte ${e.id} lässt sich nicht laden: ${err.message}`); }
  }
  return out;
}
