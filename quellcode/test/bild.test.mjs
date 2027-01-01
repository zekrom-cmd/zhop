// Bild ohne Browser: Lücken im Kartennetz, das Meer und die Nacht. Was man sehen muss, steht hier als Zahl.
import assert from 'node:assert/strict';
import { buildMesh } from '../js/meshgen.js';
import { createKit } from '../js/mapkit.js';
import { buildFar, buildGlow, buildSea } from '../js/scenery.js';
import { LIGHT, lightOf } from '../js/light.js';
import { THREE } from '../js/lib.js';
import { World } from '../js/world.js';
import { buildMap as buildDay } from '../js/map.js';
import { buildMap as buildNight } from '../js/night.js';
import * as dayBake from '../js/bake.js';
import * as nightBake from '../js/night.bake.js';

const ok = (name) => console.log('ok', name);

{ // Zwei Kisten mit 10 cm Spalt auf dem Boden: Mitte und Ecken der Bodenzellen stecken in den Kisten, im Spalt muss der Boden trotzdem da sein
  const { solids, decor, B } = createKit(), cell = { cell: 1 };
  B(-3, -1, -3, 3, 0, 3, cell); B(-2, 0, -2, 0.2, 1, 2, cell); B(0.3, 0, -2, 2, 1, 2, cell);
  const m = buildMesh({ solids, decor }), at = (i) => [m.pos[i * 3], m.pos[i * 3 + 1], m.pos[i * 3 + 2]];
  const covers = (x, z) => { for (let i = 0; i < m.idx.length; i += 3) { const T = [0, 1, 2].map((k) => at(m.idx[i + k])); if (T.some((p) => Math.abs(p[1]) > 1e-6)) continue; const s = T.map((p, k) => { const q = T[(k + 1) % 3]; return (q[0] - p[0]) * (z - p[2]) - (q[2] - p[2]) * (x - p[0]); }); if (s.every((v) => v >= 0) || s.every((v) => v <= 0)) return true; } return false; };
  for (const z of [-1.7, -0.9, 0.1, 0.8, 1.6]) assert(covers(0.25, z), `Loch im Boden bei z ${z}`);
  assert(!covers(-1.5, 0.5), 'Boden mitten unter der Kiste ist unnötig');
  ok('Boden im schmalen Spalt zwischen zwei Kisten');
}
{ // Das Meer liegt fest, hat nahe der Karte überall gleich große Dreiecke, keine Löcher und schaut nach oben
  const map = { min: [-60, 0, -50], max: [80, 9, 50], water: { y: -2 } }, m = buildSea(map, new THREE.Vector3(0, 1, 0), lightOf({})), p = m.geometry.attributes.position, I = m.geometry.index.array, edges = new Map();
  const P = (i) => new THREE.Vector3().fromBufferAttribute(p, i);
  for (let i = 0; i < I.length; i += 3) {
    const [a, b, c] = [I[i], I[i + 1], I[i + 2]], n = P(b).sub(P(a)).cross(P(c).sub(P(a)));
    assert(n.y > 0, 'Dreieck liegt verkehrt herum');
    for (const [u, v] of [[a, b], [b, c], [c, a]]) { edges.set(Math.min(u, v) * 1e6 + Math.max(u, v), (edges.get(Math.min(u, v) * 1e6 + Math.max(u, v)) ?? 0) + 1); if (Math.hypot(p.getX(u), p.getZ(u)) < 100 && Math.hypot(p.getX(v), p.getZ(v)) < 100) assert(Math.abs(P(u).distanceTo(P(v)) - 4) < 1e-3); }
  }
  const open = [...edges].filter(([, n]) => n === 1).length;
  assert.equal(open, 180); assert(![...edges].some(([, n]) => n > 2)); assert(P(p.count - 1).length() > 1400, 'reicht nicht bis zum Horizont');
  assert(I.length / 3 <= 8832, `${I.length / 3} Dreiecke, vorher waren es 8832`);
  assert.deepEqual([m.position.x, m.position.y, m.position.z], [10, -2, 0]);
  ok('Meer liegt fest und ist dicht');
}
{ // Nachts ist es derselbe Hafen: gleiche Körper, Wege und Startplätze. Dazu kommt nur Deko, die nichts aufhält, und der Tag merkt davon nichts
  const day = buildDay(), night = buildNight(), body = (b) => [b.verts, b.mat, b.foot, b.air, b.thin], same = (m) => JSON.stringify([m.solids.map(body), m.pads, m.spawns, m.radars, m.labels, m.water, m.min, m.max, m.killY, m.mode]);
  assert.equal(same(night), same(day));
  assert.equal(JSON.stringify(night.decor.slice(0, day.decor.length).map(body)), JSON.stringify(day.decor.map(body)));
  assert(night.decor.slice(day.decor.length).every((b) => b.thin), 'neue Deko darf beim Licht nichts verdecken');
  assert(!day.glows && !day.light && day.lamps.length === 11 && day.id === 'kranplatz' && night.id === 'nacht');
  ok('Nacht hat dieselben Körper und Wege wie der Tag');

  const mesh = buildMesh(night), world = new World(night.solids), raw = Buffer.from(nightBake.BAKE.replace(/\s/g, ''), 'base64'), lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2], floor = [];
  assert.equal(nightBake.COUNT, mesh.count, 'Licht passt nicht: node tools/bake.mjs js/night.js js/night.bake.js'); assert.equal(dayBake.COUNT, buildMesh(day).count); assert(mesh.count < 90000);
  // Alles, worauf man stehen kann, nur mit gebackenem Licht, also im Mondschatten
  for (let i = 0; i < mesh.count; i++) {
    const [x, y, z] = mesh.pos.subarray(i * 3, i * 3 + 3);
    if (mesh.nor[i * 3 + 1] > 0.7 && !world.solid(x, y + 0.05, z, 0.35, 1.7)) floor.push(lum([0, 1, 2].map((k) => (raw[i * 3 + k] / 255) ** 2 * LIGHT.max)));
  }
  floor.sort((a, b) => a - b);
  const at = (k) => floor[Math.floor(floor.length * k)], L = lightOf(night), figure = lum(L.horizon.map((h, i) => h * 0.45 + L.zenith[i] * 0.75));
  assert(at(0.02) > 0.06 && at(0.1) > 0.085 && at(0.5) > 0.2, `Boden zu dunkel: ${[0.02, 0.1, 0.5].map((k) => at(k).toFixed(3))}`);
  assert(figure > 0.45 && figure > 5 * at(0.1), `Figuren fallen im Dunkeln nicht auf: ${figure.toFixed(2)}`);
  ok('Nachts bleibt der Boden hell genug und Figuren sind heller als dunkle Ecken');

  const dir = new THREE.Vector3(...night.sun).normalize(), far = buildFar(dir, L), glow = buildGlow(night, far, dir), dayFar = buildFar(dir, lightOf(day));
  assert.equal(far.children.length, dayFar.children.length); assert(glow.isMesh && glow.geometry.instanceCount > 1000 && far.userData.shore.image.width === 1024 && !dayFar.userData.shore);
  assert(night.glows.every((l) => [l.x, l.y, l.z, l.size, l.col].every(Number.isFinite)) && glow.geometry.attributes.a.data.array.every(Number.isFinite));
  ok('Alle Lichter und Sterne stecken in einem Zeichenaufruf');
}
