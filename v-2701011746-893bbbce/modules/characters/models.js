// Skins und Waffen einmal berechnen und merken. Ohne three (fremde Waffen kommen als fertige BufferGeometry herein).
import { BONE } from './rig.js';
import { createKit, compiling, finish } from './kit.js';
import { placeholder } from './guns.js';
import { skinOf } from './skins/index.js';

const built = new Map(), begun = new Map(); // fertige und angefangene Skins
function* build(s) { const k = createKit(s.pal); s.build(k); yield; return yield* compiling(k); }
function begin(s) { const g = begun.get(s.id) ?? build(s); begun.delete(s.id); return g; }
export function meshOf(id) {
  const s = skinOf(id);
  let c = built.get(s.id);
  if (!c) built.set(s.id, c = finish(begin(s)));
  return c;
}
// Skin vorrechnen, rund ms Millisekunden lang. Gibt das Netz zurück, sobald es fertig ist, sonst null
export function ahead(id, ms) {
  const s = skinOf(id);
  if (!built.has(s.id)) {
    const g = begin(s), end = performance.now() + ms;
    let r;
    do r = g.next(); while (!r.done && performance.now() < end);
    if (r.done) built.set(s.id, r.value); else begun.set(s.id, g);
  }
  return built.get(s.id) ?? null;
}

let models = null; // worldModel(slot) aus dem Waffenmodul
const guns = [];
export function useWorldModels(fn) { models = fn; guns.length = 0; }
export function gunOf(slot) {
  if (guns[slot]) return guns[slot];
  let m = null;
  try { m = models?.(slot); } catch (e) { console.warn('worldModel', slot, e); }
  return (guns[slot] = m?.geometry ? { ...m, gripRight: arr(m.gripRight) ?? [0, 0, 0], gripLeft: arr(m.gripLeft), muzzle: arr(m.muzzle) ?? [0, 0, -0.5], mesh: fromGeometry(m.geometry) } : placeholder(slot));
}
const arr = (v) => (!v ? null : Array.isArray(v) ? v : [v.x, v.y, v.z]);

// BufferGeometry (position, normal, color linear) in das Format aus kit.js bringen
function fromGeometry(g) {
  const src = g.index ? g.toNonIndexed() : g, P = src.attributes.position, C = src.attributes.color, n = P.count - P.count % 3;
  const pos = new Float32Array(n * 3), nor = new Int8Array(n * 4), ink = new Int8Array(n * 4), col = new Uint8Array(n * 4), meta = new Uint8Array(n * 4);
  const soft = new Map(), key = (i) => `${Math.round(P.getX(i) * 4000)},${Math.round(P.getY(i) * 4000)},${Math.round(P.getZ(i) * 4000)}`;
  const s8 = (v) => Math.round(Math.max(-1, Math.min(1, v)) * 127), srgb = (v) => Math.round(255 * Math.min(1, Math.max(0, v)) ** (1 / 2.2));
  const mass = { n, c: [0, 0, 0], r: 0 };
  for (let i = 0; i < n; i += 3) {
    const a = [0, 1, 2].map((k) => [P.getX(i + k), P.getY(i + k), P.getZ(i + k)]), u = a[1].map((v, k) => v - a[0][k]), w = a[2].map((v, k) => v - a[0][k]);
    let f = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]; const l = Math.hypot(...f) || 1; f = f.map((v) => v / l);
    for (let k = 0; k < 3; k++) {
      pos.set(a[k], (i + k) * 3); nor.set([s8(f[0]), s8(f[1]), s8(f[2]), 0], (i + k) * 4);
      const q = key(i + k), s = soft.get(q) ?? [0, 0, 0]; soft.set(q, [s[0] + f[0], s[1] + f[1], s[2] + f[2]]);
      if (C) col.set([srgb(C.getX(i + k)), srgb(C.getY(i + k)), srgb(C.getZ(i + k)), 0], (i + k) * 4); else col.set([70, 80, 90, 0], (i + k) * 4);
      meta.set([BONE.weapon, 150, 255, 0], (i + k) * 4);
      for (let x = 0; x < 3; x++) mass.c[x] += a[k][x] / n;
    }
  }
  for (let i = 0; i < n; i++) {
    const s = soft.get(key(i)), l = Math.hypot(...s) || 1;
    ink.set([s8(s[0] / l), s8(s[1] / l), s8(s[2] / l), 0], i * 4);
    mass.r = Math.max(mass.r, Math.hypot(P.getX(i) - mass.c[0], P.getY(i) - mass.c[1], P.getZ(i) - mass.c[2]));
  }
  return { count: n, pos, nor, ink, col, meta, mass: Object.assign([], { [BONE.weapon]: mass }) };
}
