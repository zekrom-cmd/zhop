// Bilder eines gelaufenen Wegs: Blick des Spielers alle paar Meter plus Plan mit Linie. path kommt aus trace() in sim.mjs
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export function film(file, path, out, { shots = 11, cols = 3, w = 640, h = 360 } = {}) {
  const total = path.reduce((s, p, i) => s + (i ? Math.hypot(p[1] - path[i - 1][1], p[3] - path[i - 1][3]) : 0), 0), views = [], line = path.map((p) => [p[1], p[2] + 0.4, p[3]]);
  let walked = 0, next = 0;
  path.forEach((p, i) => {
    if (i) walked += Math.hypot(p[1] - path[i - 1][1], p[3] - path[i - 1][3]);
    if (walked < next) return; next += total / shots;
    const q = path[Math.min(path.length - 1, i + 14)], d = Math.hypot(q[1] - p[1], q[3] - p[3]), yaw = d > 0.4 ? Math.atan2(p[1] - q[1], p[3] - q[3]) : p[4];
    views.push({ name: `${p[0].toFixed(1)} s  ${p[5].toFixed(0)} m/s  ${p[6]}`, eye: [p[1], p[2] + (p[7] < 1.5 ? 0.86 : 1.62), p[3]], yaw, pitch: Math.max(-0.35, Math.min(0.2, -0.05 + Math.atan2(q[2] - p[2], Math.max(4, d)) * 0.4)) });
  });
  const xs = line.map((p) => p[0]), zs = line.map((p) => p[2]), size = Math.max(30, Math.max(...zs) - Math.min(...zs) + 14, (Math.max(...xs) - Math.min(...xs) + 14) * h / w);
  views.push({ name: 'Weg von oben', plan: true, x: (Math.min(...xs) + Math.max(...xs)) / 2, z: (Math.min(...zs) + Math.max(...zs)) / 2, size, grid: size > 120 ? 20 : 10, path: line });
  const root = fileURLToPath(new URL('../../..', import.meta.url)); mkdirSync(root + '.tmp', { recursive: true });
  const j = `${root}.tmp/film-${process.pid}.json`; writeFileSync(j, JSON.stringify(views));
  const q = spawnSync(process.execPath, [fileURLToPath(new URL('./look.mjs', import.meta.url)), file, out, j, String(w), String(h), String(cols)], { encoding: 'utf8', env: process.env });
  return (q.stdout + q.stderr).trim().split('\n').at(-1);
}
