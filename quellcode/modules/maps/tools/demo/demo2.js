// Zeigt die neueren Muster, Surf-Rampen, Tore, Mover und Teilchen
import { createMapKit, MOVE } from '../../kit.js';
export function buildMap() {
  const k = createMapKit(3); const { B, surf, zone, text, spawn } = k;
  B(-40, -2, -34, 40, 0, 30, { mat: 'checker', col: 0x27304a, cell: 1.6 });
  const mats = ['rainbow', 'dots', 'checker', 'quilt', 'tron', 'glyph', 'logs', 'carpet', 'ruin', 'strata'], cols = [0xffffff, 0x3d7dc4, 0xb8433a, 0x3b6fb5, 0xff2bd6, 0xcfa877, 0x9a6a3c, 0x7a3f6e, 0xd9b98a, 0xe0935a];
  mats.forEach((m, i) => { B(-37 + i * 7.6, 0, -30, -31.4 + i * 7.6, 5, -24, { mat: m, col: cols[i], cell: 1 }); text(m, -34.2 + i * 7.6, 5.7, -24, 0, 5, 0.9, '#fff'); });
  surf([-20, 10, 20], [-20, 8, -14], { mat: 'rainbow', col: 0xffffff });
  surf([0, 9, 20], [6, 7, -14], { side: 1, h: 7, mat: 'tron', col: 0x21e6ff });
  surf([20, 9, 20], [18, 9, -14], { side: -1, h: 7 });
  const course = { start: zone('start', -8, 0, 24, 3, 0), checkpoints: [zone('check', 10, 0, 20, 3.5, 30)], finish: zone('finish', 30, 0, 10, 4, -90) };
  spawn(0, 0, 26, 0, -10);
  const gondel = { box: [{ p: [0, 0, 0], s: [2, 2, 3], c: [0.9, 0.2, 0.1] }, { p: [0, 1.7, 0], s: [0.15, 1.6, 0.15], c: [0.2, 0.2, 0.25] }] };
  return { id: 'demo2', name: 'Baukasten 2', mode: 'parkour', course, solids: k.solids, decor: k.decor, labels: k.labels, pads: k.pads, boosts: k.boosts, spawns: k.spawns, killY: -10, min: [-40, -2, -34], max: [40, 10, 30], sun: [-0.4, 0.35, -0.8],
    light: { sun: [2.4, 1.2, 0.9], zenith: [0.25, 0.12, 0.5], horizon: [0.9, 0.35, 0.55] },
    env: { far: ['skyline'], props: { ico: [{ p: [0, 40, -120], s: [20, 24, 20], c: [0.9, 0.3, 0.2], haze: 0.1 }] }, sky: { top: [0.05, 0.02, 0.2], horizon: [0.95, 0.28, 0.45], glowAmount: 0, disc: { dir: [0, 0.16, -1], size: 13, top: [1.6, 1.1, 0.15], bottom: [1.5, 0.15, 0.55], stripes: true } },
      ground: { y: -3, color: [0.05, 0.01, 0.12], grid: { size: 10, color: [1.2, 0.15, 1.0], width: 0.14 } }, clouds: { count: 6, color: [0.8, 0.4, 0.7] }, fog: { near: 120, far: 900 },
      movers: [{ parts: gondel, path: [[-38, 12, -10], [38, 14, -10]], speed: 6, count: 5 }], particles: { count: 700, color: [1, 0.7, 0.9], fall: 0.5, box: 26 } } };
}
