// Kleiner Probe-Parcours: ein Sprung, dann drei Surf-Rampen
import { createMapKit } from '../../kit.js';
export function buildMap() {
  const k = createMapKit(); const { B, surf, zone, spawn } = k;
  B(-4, 23, 0, 4, 24, 10, {}); B(-4, 21, -14, 4, 22, -7, {}); B(-4, 18, -34, 4, 19, -20, {});
  surf([6.5, 18.5, -40], [6.5, 17.5, -86], { side: -1 }); surf([-6.5, 13, -92], [-6.5, 12, -138], { side: 1 }); surf([6.5, 7, -144], [6.5, 6, -190], { side: -1 });
  B(-9, -9, -240, 9, -8, -200, {});
  const course = { start: zone('start', 0, 24, 6, 2.6, 0, { low: 14 }), checkpoints: [zone('check', 0, 19, -26, 3.2, 0, { low: -14 })], finish: zone('finish', 0, -8, -216, 7, 0) };
  spawn(0, 24, 6, 0, -10);
  return { id: 'demo3', name: 'Probe-Parcours', mode: 'parkour', course, solids: k.solids, decor: k.decor, labels: k.labels, pads: k.pads, boosts: k.boosts, spawns: k.spawns, killY: -30, min: [-12, -10, -240], max: [12, 26, 10], sun: [0.4, 0.8, 0.3], env: { cloudSea: { y: -30 }, clouds: {}, far: 'islands' }, far: 'none', water: null };
}
export const run = [
  { name: 'Hops', via: [[0, 22, -10.5, 3]] },
  { name: 'Surfen', via: [[2.6, 13.5, -52, 4], [2.6, 12.5, -80, 4], [-2.6, 8, -104, 4], [-2.6, 7, -132, 4], [2.6, 2, -156, 4], [2.6, 1, -184, 4]] },
];
