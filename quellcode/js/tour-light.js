// Licht der Tagestour: Vorberechnen geht nicht, die Strecke entsteht erst beim Laden. Darum rechnen Arbeiter im Hintergrund dasselbe wie tools/bake.mjs mit weniger Strahlen.
// Bis sie fertig sind, steht ein einfaches Licht nach der Richtung jeder Fläche. Dieselbe Datei läuft im Spiel (later) und im Arbeiter (onmessage unten).
import { World } from './world.js';
import { pointIn } from './meshgen.js';
import { lightOf, sky } from './light.js';
import { hire, inWorker } from './tour-work.js';

export const COUNT = 0, BAKE = ''; // js/stage.js fragt danach: hier gibt es nichts Gespeichertes
const RAYS = 32, JOBS = 12, FAR = 45;
const lin = (c) => ((c / 255) <= 0.04045 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4);
const byte = (e, max) => Math.round(255 * Math.sqrt(Math.min(1, Math.max(0, e) / max)));

// Sofort: oben Himmel, unten Wasser, ohne Strahlen
export function quick(map, { nor, count }) {
  const L = lightOf(map), out = new Uint8Array(count * 3);
  for (let i = 0; i < count; i++) { const t = nor[i * 3 + 1] * 0.5 + 0.5; for (let k = 0; k < 3; k++) out[i * 3 + k] = byte((L.horizon[k] * 0.45 + L.zenith[k] * 0.55) * 0.85 * t + (L.sea[k] + L.horizon[k] * 0.3) * 0.7 * (1 - t), L.max); }
  return out;
}
// Himmelslicht und zurückgeworfene Sonne für die Ecken from bis to. -1 = steckt in einem anderen Körper
export function gather({ W, L, sun, pos, nor, wet = -99 }, from, to, rays = RAYS) {
  const out = new Float32Array((to - from) * 3).fill(-1), s = [0, 0, 0], dirs = Array.from({ length: rays }, (_, i) => { const u = (i + 0.5) / rays, a = i * 2.39996323, r = Math.sqrt(u); return [Math.cos(a) * r, Math.sin(a) * r, Math.sqrt(1 - u)]; });
  for (let i = from; i < to; i++) {
    const nx = nor[i * 3], ny = nor[i * 3 + 1], nz = nor[i * 3 + 2], flat = Math.abs(ny) >= 0.9;
    let ux = flat ? 0 : nz, uy = flat ? -nz : 0, uz = flat ? ny : -nx; const l = Math.hypot(ux, uy, uz); ux /= l; uy /= l; uz /= l; // quer zur Fläche
    const vx = ny * uz - nz * uy, vy = nz * ux - nx * uz, vz = nx * uy - ny * ux, px = pos[i * 3] + nx * 0.03, py = pos[i * 3 + 1] + ny * 0.03, pz = pos[i * 3 + 2] + nz * 0.03;
    if (py < wet) { out.fill(0.2, (i - from) * 3, (i - from) * 3 + 3); continue; } // unter Wasser sieht es niemand
    if (pointIn(W, px, py, pz)) continue;
    let r = 0, g = 0, b = 0;
    for (const d of dirs) {
      const x = ux * d[0] + vx * d[1] + nx * d[2], y = uy * d[0] + vy * d[1] + ny * d[2], z = uz * d[0] + vz * d[1] + nz * d[2], H = W.ray(px, py, pz, x, y, z, FAR);
      if (!H.brush) { sky(L, x, y, z, s); r += s[0]; g += s[1]; b += s[2]; continue; }
      const c = H.brush.col, nl = H.nx * sun[0] + H.ny * sun[1] + H.nz * sun[2], amb = 0.24 + 0.2 * Math.max(0, H.ny);
      const lit = nl > 0 && !W.ray(px + x * H.t + H.nx * 0.02, py + y * H.t + H.ny * 0.02, pz + z * H.t + H.nz * 0.02, sun[0], sun[1], sun[2], FAR).brush ? nl : 0;
      r += lin((c >> 16) & 255) * (L.sun[0] * lit + amb); g += lin((c >> 8) & 255) * (L.sun[1] * lit + amb); b += lin(c & 255) * (L.sun[2] * lit + amb);
    }
    out.set([r / rays, g / rays, b / rays], (i - from) * 3);
  }
  return out;
}
// Ecken in anderen Körpern übernehmen das Licht ihrer Nachbarn, dann werden Bytes daraus
export function finish(E, idx, count, max) {
  for (let pass = 0, open = true; open && pass < 8; pass++) {
    const sum = new Map(); open = false;
    for (let i = 0; i < idx.length; i += 3) for (let k = 0; k < 3; k++) {
      const a = idx[i + k]; if (E[a * 3] >= 0) continue;
      for (const j of [idx[i + (k + 1) % 3], idx[i + (k + 2) % 3]]) if (E[j * 3] >= 0) { const s = sum.get(a) ?? [0, 0, 0, 0]; for (let q = 0; q < 3; q++) s[q] += E[j * 3 + q]; s[3]++; sum.set(a, s); }
    }
    for (const [a, s] of sum) { open = true; for (let q = 0; q < 3; q++) E[a * 3 + q] = s[q] / s[3] * 0.8; }
  }
  const out = new Uint8Array(count * 3); for (let i = 0; i < out.length; i++) out[i] = byte(E[i], max);
  return out;
}

/* ------------------------------------------------------------- Im Spiel */
let crew = [], turn = 0;
const end = () => { for (const w of crew) w.end(); crew = []; };
export function later(stage, map) {
  const mesh = stage.mesh, t0 = performance.now(), mine = ++turn, L = lightOf(map), len = Math.hypot(...map.sun);
  let attr = null; stage.scene.traverse((o) => { const a = o.geometry?.attributes?.aBake; if (a?.array instanceof Uint8Array && a.count === mesh.count) attr = a; });
  end();
  if (!attr) return;
  attr.array.set(quick(map, mesh)); attr.needsUpdate = true;
  const job = { brushes: mesh.hide.brushes, L, sun: map.sun.map((v) => v / len), pos: Float32Array.from(mesh.pos), nor: Float32Array.from(mesh.nor), wet: map.water.y - 0.15 }, E = new Float32Array(mesh.count * 3), n = Math.max(1, Math.min(4, (navigator.hardwareConcurrency ?? 4) - 1));
  let next = 0, left = JOBS;
  const land = () => { // weich überblenden, sonst springt das Licht mitten im Lauf
    end(); const to = finish(E, mesh.idx, mesh.count, L.max), was = attr.array.slice(); let k = 0;
    const step = () => { if (mine !== turn) return; k = Math.min(1, k + 0.125); for (let i = 0; i < to.length; i++) attr.array[i] = was[i] + (to[i] - was[i]) * k; attr.needsUpdate = true; if (k < 1) setTimeout(step, 50); };
    step(); later.ms = performance.now() - t0;
  };
  const more = (w) => { if (next < JOBS) { const j = next++; w.send({ from: Math.floor(mesh.count * j / JOBS), to: Math.floor(mesh.count * (j + 1) / JOBS) }); } };
  const hear = (data, w) => { if (data.ready) { w.send(job); more(w); return; } E.set(data.part, data.from * 3); if (--left === 0) land(); else more(w); };
  for (let i = 0; i < n; i++) crew.push(hire(new URL('./tour-light.js', import.meta.url), hear));
}

/* ------------------------------------------------------------ Im Arbeiter */
if (inWorker) {
  let J = null;
  onmessage = ({ data }) => {
    if (data.brushes) { J = { ...data, W: new World(data.brushes) }; return; }
    const part = gather(J, data.from, data.to); postMessage({ from: data.from, part }, [part.buffer]);
  };
  postMessage({ ready: true });
}
