// Licht für die neuen Maps vorberechnen: Himmel, zurückgeworfene Sonne und Leuchtflächen (Neon, Lampen).
// Start: node modules/maps/tools/bake.mjs <map.js> [ausgabe.bake.js]     RAYS=160 (Himmel), Ausgabe im selben Format wie tools/bake.mjs
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { buildMesh, pointIn } from '../../../js/meshgen.js';
import { lightOf, sky } from '../../../js/light.js';
import { GLOW } from '../patterns.js';

const args = isMainThread ? process.argv.slice(2) : workerData.args;
const { buildMap } = await import(pathToFileURL(resolve(args[0])).href);
const RAYS = Number(process.env.RAYS ?? 160);
const lin = (c) => ((c / 255) <= 0.04045 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4);
const rgb = (c) => [lin((c >> 16) & 255), lin((c >> 8) & 255), lin(c & 255)];
const glowOf = (b, i) => GLOW[(b.mats && b.mats[i]) || b.mat] ?? 0;

// Leuchtflächen in kleine Stücke teilen
function lamps(map) {
  const out = [];
  for (const b of [...map.solids, ...map.decor]) b.faces.forEach((f, i) => {
    const g = glowOf(b, i) * (b.power ?? 1);
    if (!g || ((b.mats && b.mats[i]) || b.mat) === 'windows') return;
    const n = b.normals[i], v = f.map((k) => b.verts[k]), c = [0, 1, 2].map((k) => v.reduce((s, p) => s + p[k], 0) / v.length);
    let area = 0;
    for (let k = 1; k + 1 < v.length; k++) { const a = [0, 1, 2].map((q) => v[k][q] - v[0][q]), e = [0, 1, 2].map((q) => v[k + 1][q] - v[0][q]); area += Math.hypot(a[1] * e[2] - a[2] * e[1], a[2] * e[0] - a[0] * e[2], a[0] * e[1] - a[1] * e[0]) / 2; }
    if (area < 0.02) return;
    const pts = area < 0.5 ? [c] : v.map((p) => [0, 1, 2].map((k) => c[k] + (p[k] - c[k]) * 0.55));
    const col = rgb(b.col).map((x) => x * g);
    for (const p of pts) out.push({ p: [0, 1, 2].map((k) => p[k] + n[k] * 0.02), n, a: area / pts.length, col, b });
  });
  return out;
}

function range(from, to) {
  const map = buildMap(), mesh = buildMesh(map), W = mesh.hide, LIGHT = lightOf(map), LP = lamps(map);
  const L = Math.hypot(...map.sun), sun = map.sun.map((v) => v / L), amb0 = map.env?.bounce ?? [0.24, 0.24, 0.24];
  const dirs = Array.from({ length: RAYS }, (_, i) => { const u = (i + 0.5) / RAYS, a = i * 2.39996323, r = Math.sqrt(u); return [Math.cos(a) * r, Math.sin(a) * r, Math.sqrt(1 - u)]; });
  const spots = (map.lamps ?? []).map((l) => ({ power: 5, reach: 13, ...l, rgb: rgb(l.col ?? 0xffd49a) })); // Punktlampen wie im Hauptcode
  const out = new Float32Array((to - from) * 3).fill(-1), s = [0, 0, 0];
  const { pos, nor } = mesh;
  // direktes Licht der Leuchtflächen an einem Punkt
  const direct = (p, n, rays, acc) => {
    for (const l of LP) {
      const dx = l.p[0] - p[0], dy = l.p[1] - p[1], dz = l.p[2] - p[2], d2 = dx * dx + dy * dy + dz * dz;
      if (d2 > 900) continue;
      const d = Math.sqrt(d2) || 1e-3, x = dx / d, y = dy / d, z = dz / d;
      const c1 = n[0] * x + n[1] * y + n[2] * z, c2 = -(l.n[0] * x + l.n[1] * y + l.n[2] * z);
      if (c1 <= 0 || c2 <= 0) continue;
      const e = l.a * c1 * c2 / (Math.PI * Math.max(d2, l.a * 0.25));
      if (e * Math.max(...l.col) < 0.0025) continue;
      if (rays && d > 0.12) { const H = W.ray(p[0], p[1], p[2], x, y, z, d - 0.05); if (H.brush && H.brush !== l.b) continue; }
      acc[0] += l.col[0] * e; acc[1] += l.col[1] * e; acc[2] += l.col[2] * e;
    }
  };
  for (let i = from; i < to; i++) {
    const n = [nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2]];
    const t = Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    let U = [t[1] * n[2] - t[2] * n[1], t[2] * n[0] - t[0] * n[2], t[0] * n[1] - t[1] * n[0]];
    const ul = Math.hypot(...U); U = U.map((v) => v / ul);
    const V = [n[1] * U[2] - n[2] * U[1], n[2] * U[0] - n[0] * U[2], n[0] * U[1] - n[1] * U[0]];
    const p = [pos[i * 3] + n[0] * 0.03, pos[i * 3 + 1] + n[1] * 0.03, pos[i * 3 + 2] + n[2] * 0.03];
    if (pointIn(W, ...p)) continue;
    const acc = [0, 0, 0];
    for (const d of dirs) {
      const x = U[0] * d[0] + V[0] * d[1] + n[0] * d[2], y = U[1] * d[0] + V[1] * d[1] + n[1] * d[2], z = U[2] * d[0] + V[2] * d[1] + n[2] * d[2];
      const H = W.ray(p[0], p[1], p[2], x, y, z, 220);
      if (!H.brush) { sky(LIGHT, x, y, z, s); acc[0] += s[0]; acc[1] += s[1]; acc[2] += s[2]; continue; }
      const c = H.brush.col, nl = H.nx * sun[0] + H.ny * sun[1] + H.nz * sun[2];
      const m = [H.nx, H.ny, H.nz], up = 0.2 / 0.24 * Math.max(0, H.ny);
      const q = [p[0] + x * H.t + H.nx * 0.02, p[1] + y * H.t + H.ny * 0.02, p[2] + z * H.t + H.nz * 0.02];
      const lit = nl > 0 && !W.ray(q[0], q[1], q[2], sun[0], sun[1], sun[2], 200).brush ? nl : 0;
      const e = [0, 0, 0];
      if (LP.length) direct(q, m, false, e); // Abpraller: ohne Schattenprüfung, dafür gedämpft
      for (let k = 0; k < 3; k++) acc[k] += lin((c >> (16 - 8 * k)) & 255) * (LIGHT.sun[k] * lit + amb0[k] * (1 + up) + e[k] * 0.6);
    }
    for (let k = 0; k < 3; k++) acc[k] /= RAYS;
    if (LP.length) direct(p, n, true, acc);
    for (const l of spots) {
      const dx = l.x - p[0], dy = l.y - p[1], dz = l.z - p[2], d = Math.hypot(dx, dy, dz);
      if (d > l.reach || d < 1e-3) continue;
      const nl = (n[0] * dx + n[1] * dy + n[2] * dz) / d;
      if (nl < -0.25 || W.ray(p[0], p[1], p[2], dx / d, dy / d, dz / d, d - 0.05).brush) continue;
      const k = l.power * (0.12 + 0.88 * Math.max(0, nl)) / (d * d + 1.2) * (1 - (d / l.reach) ** 2);
      for (let q = 0; q < 3; q++) acc[q] += l.rgb[q] * k;
    }
    out.set(acc, (i - from) * 3);
  }
  return out;
}

if (!isMainThread) parentPort.postMessage(range(workerData.from, workerData.to));
else {
  const t0 = performance.now();
  const map = buildMap(), mesh = buildMesh(map), n = mesh.count, LIGHT = lightOf(map);
  console.log(`${map.solids.length} Körper, ${map.decor.length} Deko, ${n} Ecken, ${mesh.idx.length / 3} Dreiecke, ${lamps(map).length} Lichtpunkte${n > 80000 ? '  ZU VIELE ECKEN' : ''}`);
  const cores = Number(process.env.CORES ?? cpus().length), jobs = cores * 4, E = new Float32Array(n * 3);
  let next = 0;
  await Promise.all(Array.from({ length: cores }, async () => {
    while (next < jobs) {
      const j = next++, from = Math.floor(n * j / jobs), to = Math.floor(n * (j + 1) / jobs);
      const part = await new Promise((res, rej) => { const w = new Worker(fileURLToPath(import.meta.url), { workerData: { from, to, args } }); w.on('message', res); w.on('error', rej); });
      E.set(part, from * 3);
    }
  }));
  const near = Array.from({ length: n }, () => new Set());
  for (let i = 0; i < mesh.idx.length; i += 3) { const [a, b, c] = mesh.idx.slice(i, i + 3); near[a].add(b).add(c); near[b].add(a).add(c); near[c].add(a).add(b); }
  for (let pass = 0; pass < 12; pass++) {
    const fix = [];
    for (let i = 0; i < n; i++) { if (E[i * 3] >= 0) continue; const v = [...near[i]].filter((j) => E[j * 3] >= 0); if (v.length) fix.push([i, [0, 1, 2].map((k) => v.reduce((s, j) => s + E[j * 3 + k], 0) / v.length * 0.8)]); }
    for (const [i, c] of fix) E.set(c, i * 3);
  }
  const bytes = new Uint8Array(n * 3);
  for (let i = 0; i < n * 3; i++) bytes[i] = Math.round(255 * Math.sqrt(Math.min(1, Math.max(0, E[i]) / LIGHT.max)));
  const text = Buffer.from(bytes).toString('base64').replace(/.{160}/g, '$&\n');
  const out = resolve(args[1] ?? args[0].replace(/\.js$/, '.bake.js'));
  writeFileSync(out, `// Erzeugt von modules/maps/tools/bake.mjs: vorberechnetes Licht je Ecke (RGB). Nicht von Hand ändern.\nexport const COUNT = ${n};\nexport const BAKE = \`${text}\`;\n`);
  console.log(`Licht fertig: ${(text.length / 1024).toFixed(0)} KB, ${((performance.now() - t0) / 1000).toFixed(1)} s`);
}
