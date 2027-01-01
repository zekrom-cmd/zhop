// Rechnet Himmelslicht und zurückgeworfenes Sonnenlicht für jede Ecke der Karte vor.
// Start: node tools/bake.mjs [karte.js] [ausgabe.js]   Ohne Angaben: js/map.js -> js/bake.js. Nach jeder Kartenänderung nötig.
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { buildMesh, pointIn } from '../js/meshgen.js';
import { lightOf, sky } from '../js/light.js';

const args = isMainThread ? process.argv.slice(2) : workerData.args;
const { buildMap } = await import(args[0] ? pathToFileURL(resolve(args[0])).href : '../js/map.js');

const RAYS = Number(process.env.RAYS ?? 160);
const lin = (c) => ((c / 255) <= 0.04045 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4);

// Nachts kommt das meiste Licht von Lampen. Damit es auch um die Ecke scheint, rechnet ein erster Durchgang (echo = null) nur das direkte
// Lampenlicht je Ecke. Der zweite schlägt es dort nach, wo ein Strahl auftrifft: Würfel von 1,6 m, getrennt nach sechs Himmelsrichtungen.
const place = (x, y, z, nx, ny, nz) => (((Math.floor(x / 1.6) + 300) * 1000 + Math.floor(y / 1.6) + 300) * 1000 + Math.floor(z / 1.6) + 300) * 6
  + (Math.abs(ny) > 0.7 ? (ny > 0 ? 0 : 1) : Math.abs(nx) > Math.abs(nz) ? (nx > 0 ? 2 : 3) : nz > 0 ? 4 : 5);
function echoes({ pos, nor }, echo) {
  const grid = new Map();
  for (let i = 0; i < echo.length; i += 3) {
    if (echo[i] < 0) continue;
    const k = place(pos[i] + nor[i] * 0.02, pos[i + 1] + nor[i + 1] * 0.02, pos[i + 2] + nor[i + 2] * 0.02, nor[i], nor[i + 1], nor[i + 2]), e = grid.get(k) ?? [0, 0, 0, 0];
    e[0] += echo[i]; e[1] += echo[i + 1]; e[2] += echo[i + 2]; e[3]++;
    grid.set(k, e);
  }
  for (const e of grid.values()) for (let k = 0; k < 3; k++) e[k] /= e[3];
  return grid;
}

function range(from, to, echo) {
  const map = buildMap(), mesh = buildMesh(map), W = mesh.hide, LIGHT = lightOf(map);
  const L = Math.hypot(...map.sun), sun = map.sun.map((v) => v / L);
  const dirs = Array.from({ length: RAYS }, (_, i) => { // cosinusverteilt
    const u = (i + 0.5) / RAYS, a = i * 2.39996323, r = Math.sqrt(u);
    return [Math.cos(a) * r, Math.sin(a) * r, Math.sqrt(1 - u)];
  });
  const lamps = (map.lamps ?? []).map((l) => ({ power: 5, reach: 13, ...l, rgb: [16, 8, 0].map((q) => lin(((l.col ?? 0xffd49a) >> q) & 255)) }));
  const out = new Float32Array((to - from) * 3).fill(-1), s = [0, 0, 0], back = LIGHT.bounce ?? [1, 1, 1], first = LIGHT.night && !echo;
  const { pos, nor, uv, dim } = mesh, grid = echo && echoes(mesh, echo);
  for (let i = from; i < to; i++) {
    const n = [nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2]];
    const t = Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    let U = [t[1] * n[2] - t[2] * n[1], t[2] * n[0] - t[0] * n[2], t[0] * n[1] - t[1] * n[0]];
    const ul = Math.hypot(...U); U = U.map((v) => v / ul);
    const V = [n[1] * U[2] - n[2] * U[1], n[2] * U[0] - n[0] * U[2], n[0] * U[1] - n[1] * U[0]];
    const p = [pos[i * 3] + n[0] * 0.03, pos[i * 3 + 1] + n[1] * 0.03, pos[i * 3 + 2] + n[2] * 0.03];
    if (pointIn(W, ...p)) continue;
    let r = 0, g = 0, b = 0;
    for (const d of first ? [] : dirs) {
      const x = U[0] * d[0] + V[0] * d[1] + n[0] * d[2], y = U[1] * d[0] + V[1] * d[1] + n[1] * d[2], z = U[2] * d[0] + V[2] * d[1] + n[2] * d[2];
      const H = W.ray(p[0], p[1], p[2], x, y, z, 220);
      if (!H.brush) { sky(LIGHT, x, y, z, s); r += s[0]; g += s[1]; b += s[2]; continue; }
      const c = H.brush.col, nl = H.nx * sun[0] + H.ny * sun[1] + H.nz * sun[2];
      const q = [p[0] + x * H.t + H.nx * 0.02, p[1] + y * H.t + H.ny * 0.02, p[2] + z * H.t + H.nz * 0.02];
      const amb = 0.24 + 0.2 * Math.max(0, H.ny), e = grid?.get(place(q[0], q[1], q[2], H.nx, H.ny, H.nz));
      const lit = nl > 0 && !W.ray(q[0], q[1], q[2], sun[0], sun[1], sun[2], 200).brush ? nl : 0;
      r += lin((c >> 16) & 255) * (LIGHT.sun[0] * lit + amb * back[0] + (e ? e[0] : 0));
      g += lin((c >> 8) & 255) * (LIGHT.sun[1] * lit + amb * back[1] + (e ? e[1] : 0));
      b += lin(c & 255) * (LIGHT.sun[2] * lit + amb * back[2] + (e ? e[2] : 0));
    }
    // Lampen der Karte: map.lamps = [{ x, y, z, col, power, reach, spot }]. spot = Strahler nach unten: Kosinus der Winkel, bis zu denen er voll und fast nicht mehr scheint
    for (const l of lamps) {
      const dx = l.x - p[0], dy = l.y - p[1], dz = l.z - p[2], d = Math.hypot(dx, dy, dz);
      if (d > l.reach || d < 1e-3) continue;
      const nl = (n[0] * dx + n[1] * dy + n[2] * dz) / d;
      if (nl < -0.25 || W.ray(p[0], p[1], p[2], dx / d, dy / d, dz / d, d - 0.05).brush) continue;
      const q = l.spot ? Math.min(1, Math.max(0, (dy / d - l.spot[1]) / (l.spot[0] - l.spot[1]))) : 1, cone = l.spot ? 0.08 + 0.92 * q * q * (3 - 2 * q) : 1;
      const k = l.power * cone * (0.12 + 0.88 * Math.max(0, nl)) / (d * d + 1.2) * (1 - (d / l.reach) ** 2) * RAYS;
      r += l.rgb[0] * k; g += l.rgb[1] * k; b += l.rgb[2] * k;
    }
    const o = (i - from) * 3;
    out[o] = r / RAYS; out[o + 1] = g / RAYS; out[o + 2] = b / RAYS;
  }
  return out;
}

if (!isMainThread) {
  parentPort.postMessage(range(workerData.from, workerData.to, workerData.echo));
} else {
  const t0 = performance.now();
  const map = buildMap(), mesh = buildMesh(map), n = mesh.count, LIGHT = lightOf(map);
  console.log(`${map.solids.length} Körper, ${map.decor.length} Deko, ${n} Ecken, ${mesh.idx.length / 3} Dreiecke, Netz ${(performance.now() - t0).toFixed(0)} ms`);
  const jobs = cpus().length * 4, E = new Float32Array(new SharedArrayBuffer(n * 12));
  const all = async (echo) => {
    let next = 0;
    await Promise.all(cpus().map(async () => {
      while (next < jobs) {
        const j = next++, from = Math.floor(n * j / jobs), to = Math.floor(n * (j + 1) / jobs);
        const part = await new Promise((res, rej) => {
          const w = new Worker(fileURLToPath(import.meta.url), { workerData: { from, to, args, echo } });
          w.on('message', res); w.on('error', rej);
        });
        E.set(part, from * 3);
      }
    }));
  };
  if (LIGHT.night) await all(null);
  await all(LIGHT.night ? new Float32Array(E) : null);
  // Ecken, die in anderen Körpern stecken, übernehmen das Licht ihrer Nachbarn auf derselben Fläche.
  const near = Array.from({ length: n }, () => new Set());
  for (let i = 0; i < mesh.idx.length; i += 3) {
    const [a, b, c] = mesh.idx.slice(i, i + 3);
    near[a].add(b).add(c); near[b].add(a).add(c); near[c].add(a).add(b);
  }
  let holes = 0;
  for (let pass = 0; pass < 12; pass++) {
    const fix = [];
    for (let i = 0; i < n; i++) {
      if (E[i * 3] >= 0) continue;
      const v = [...near[i]].filter((j) => E[j * 3] >= 0);
      if (v.length) fix.push([i, [0, 1, 2].map((k) => v.reduce((s, j) => s + E[j * 3 + k], 0) / v.length * 0.8)]);
    }
    holes += fix.length;
    for (const [i, c] of fix) E.set(c, i * 3);
  }
  const bytes = new Uint8Array(n * 3);
  for (let i = 0; i < n * 3; i++) bytes[i] = Math.round(255 * Math.sqrt(Math.min(1, Math.max(0, E[i]) / LIGHT.max)));
  const text = Buffer.from(bytes).toString('base64').replace(/.{160}/g, '$&\n');
  writeFileSync(args[1] ? resolve(args[1]) : new URL('../js/bake.js', import.meta.url),
    `// Erzeugt von tools/bake.mjs: vorberechnetes Licht je Ecke (RGB). Nicht von Hand ändern.\nexport const COUNT = ${n};\nexport const BAKE = \`${text}\`;\n`);
  console.log(`Licht fertig: ${holes} Ecken aufgefüllt, ${(text.length / 1024).toFixed(0)} KB, ${((performance.now() - t0) / 1000).toFixed(1)} s`);
}
