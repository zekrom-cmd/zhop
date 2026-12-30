import { buildMap } from '../../../js/map.js';
import { World } from '../../../js/world.js';
import { buildNav, KIND } from '../nav.js';

const map = buildMap(), world = new World(map.solids);
let t = performance.now();
const nav = buildNav(map, world);
console.log('Bauzeit', (performance.now() - t).toFixed(0), 'ms');
const kinds = {};
for (const l of nav.edges) for (const e of l) kinds[KIND[e.kind]] = (kinds[KIND[e.kind]] ?? 0) + 1;
console.log('Zellen', nav.n, 'Knoten', nav.nodes.length, 'Kanten', kinds, 'Hauptteil', nav.home.length);
console.log('Teile', [...nav.compSize].sort((a, b) => b - a).slice(0, 12));
for (const s of map.spawns) {
  const c = nav.cellAt(s.x, s.y, s.z);
  console.log(s.x, s.y.toFixed(1), s.z, 'cell', c, c >= 0 ? nav.y[c].toFixed(2) : '', 'part', c >= 0 ? nav.comp[nav.own[c]] === nav.mainPart : '');
}
t = performance.now();
let ok = 0, len = 0, k = 0;
for (let i = 0; i < 400; i++) {
  const a = nav.nodes[nav.home[(i * 7919) % nav.home.length]], b = nav.nodes[nav.home[(i * 104729 + 13) % nav.home.length]];
  const p = nav.path(a, b); k++;
  if (p) { ok++; len += p.length; }
}
console.log('Pfade', ok, '/', k, 'Ø', (len / ok).toFixed(1), 'Kanten,', ((performance.now() - t) / k).toFixed(3), 'ms pro Pfad');
