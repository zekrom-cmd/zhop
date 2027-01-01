// Möwen: sitzen, auffliegen, sich rächen, und nichts davon bleibt liegen. Aufruf: node test/life.test.mjs
import { createBus } from '../js/bus.js';
import { World, makeBrush } from '../js/world.js';
import { THREE } from '../js/lib.js';
import { createLife } from '../js/life.js';

let bad = 0;
const ok = (c, t, x = '') => { if (!c) bad++; console.log(c ? 'ok    ' : 'FEHLER', t, x); };
console.error = (...a) => { bad++; console.log('FEHLER', 'Ausnahme in einem Ereignis:', ...a.map(String)); }; // js/bus.js schluckt sie sonst
// Immer derselbe Zufall. Seite und Uhr sind nur so weit nachgebaut, wie der Klecks sie braucht
let r = 7; Math.random = () => (r = (r * 16807) % 2147483647) / 2147483647;
const wall = [], timers = [];
globalThis.document = { createElement: () => ({ style: {}, remove() { const i = wall.indexOf(this); if (i >= 0) wall.splice(i, 1); } }), body: { append: (el) => wall.push(el) } };
globalThis.setTimeout = (fn, ms) => { timers.push([fn, ms]); };

const box = (x0, y0, z0, x1, y1, z1, more = {}) => Object.assign(makeBrush([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], [[0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]], { foot: 'stone' }), more);
const ground = box(-40, -1, -40, 40, 0, 40), towers = [[-25, -25, 4], [25, -25, 6], [25, 25, 8], [-25, 25, 3], [0, -30, 5], [-30, 0, 7]].map(([x, z, h]) => box(x - 4, 0, z - 4, x + 4, h, z + 4));
const karte = (solids, more = {}) => ({ id: 'probe', solids, min: [-40, -5, -40], max: [40, 10, 40], life: { birds: { n: 10 } }, ...more });
function setup(map) {
  const bus = createBus(), scene = new THREE.Scene(), log = [], byId = new Map(), G = { fighters: [], byId }, S = { bus, scene, log, G, broken: 0, dust: 0, time: 0 };
  bus.on('bird', (d) => log.push(d));
  S.life = createLife({ scene, bus, G: () => S.G, fx: { puff: (...a) => { S.dust++; if (!a.every(Number.isFinite)) S.broken++; } } });
  S.open = (m) => { S.life.setMap(m, S.world = new World(m.solids, m.water?.y)); return S; };
  S.add = (id, x = 0, y = 0, z = 0) => { const f = { id, alive: true, view: { x, y, z, vx: 0, vy: 0, vz: 0 } }; S.G.fighters.push(f); byId.set(id, f); return f; };
  S.run = (sec, dt = 1 / 60, each) => { for (let i = 0; i < sec / dt; i++) { S.time += dt; S.life.update(dt, S.time); each?.(); } return S; };
  S.count = (what) => log.filter((d) => d.what === what).length;
  // Schuss mitten durch einen Vogel, aus 12 m Entfernung. miss = so weit daneben
  S.shoot = (b, id = 'me', { miss = 0, rays = 1, ...more } = {}) => bus.emit('shot', { id, slot: 0, ox: b.x + 12, oy: b.y + miss, oz: b.z, rays: Array.from({ length: rays }, () => ({ x: b.x - 12, y: b.y + miss, z: b.z })), ...more });
  return map ? S.open(map) : S;
}
const sitting = (S) => S.life.birds.filter((b) => b.st === 'sit');
const sane = (S) => S.life.birds.every((b) => ['x', 'y', 'z', 'vx', 'vy', 'vz', 'yaw', 'pitch', 'roll', 'ph', 'amp', 'fold', 'nod', 't'].every((k) => Number.isFinite(b[k])));

/* ---- Sitzplätze */
{
  const S = setup(karte([ground, ...towers])), sit = sitting(S);
  ok(S.life.birds.length === 10 && sit.length === 6, 'Sechs von zehn sitzen am Anfang', sit.length);
  ok(new Set(sit.map((b) => b.perch)).size === 6 && sit.every((b) => b.perch.by === b), 'Jeder auf seinem eigenen Platz');
  ok(sit.every((b) => Math.abs(S.world.ray(b.perch.x, 20, b.perch.z, 0, -1, 0, 30).t - 20 + b.perch.y) < 0.01 && b.perch.y >= 2.4), 'Oben auf einer Kante, nicht in der Luft und nicht am Boden');
  S.run(12); ok(S.count('flee') === 0 && sitting(S).length >= 6, 'Ist es ruhig, bleiben sie sitzen');
}
/* ---- Was sie stört und was nicht */
{
  const S = setup(karte([ground, ...towers])); S.run(1);
  const b = sitting(S)[0], loud = (d) => S.bus.emit('boom', { id: 'me', x: b.x, y: b.y, z: b.z, ...d });
  loud({ replay: true }); S.shoot(b, 'me', { replay: true }); ok(b.st === 'sit' && !S.count('hit'), 'Die Wiederholung stört keinen');
  loud({ x: b.x + 90 }); S.bus.emit('shot', { id: 'b1', ox: b.x + 30, oy: b.y, oz: b.z, rays: [{ x: b.x + 30, y: b.y + 40, z: b.z }] }); ok(b.st === 'sit', 'Lärm weit weg auch nicht');
  S.bus.emit('shot', { id: 'b1', ox: 0, oy: 1, oz: 0 }); S.bus.emit('shot', { id: 'b1', ox: 0, oy: 1, oz: 0, rays: [{ x: 0, y: 1, z: 0 }] }); ok(sane(S), 'Schuss ohne Kugel oder ohne Länge schadet nicht');
  S.shoot(b, 'b1', { miss: 1.2 }); ok(b.st === 'flee' && b.perch === null && S.count('flee') > 0 && !S.count('hit'), 'Knapp vorbei: Sie fliegt auf');
  const c = sitting(S)[0]; loud({ x: c.x, y: c.y, z: c.z }); ok(c.st === 'flee', 'Ein Knall daneben auch');
  const d = sitting(S)[0], f = S.add('b1', d.x + 1, d.y, d.z); S.run(0.4); ok(d.st === 'flee', 'Und wenn jemand zu nah kommt'); f.alive = false;
  S.run(3); ok([b, c, d].every((x) => x.y > 3 && x.st !== 'sit') && sane(S), 'Alle drei sind in der Luft');
}
/* ---- Rache: ein Treffer, ein Klecks */
{
  const S = setup(karte([ground, ...towers])); S.run(1); const b = sitting(S)[0], c = sitting(S)[1];
  for (const [q, d] of [[b, 9], [c, 6]]) S.bus.emit('shot', { id: 'me', slot: 0, ox: q.x + d, oy: q.y, oz: q.z, rays: [{ x: q.x - 3, y: q.y, z: q.z }] });
  ok(b.st === 'flee' && b.grudge === 1, 'Aus neun Metern getroffen: Sie ist sauer'); ok(c.grudge === 1, 'Aus sechs Metern auch, nicht nur aufgescheucht', `sauer ${c.grudge}`);
}
{
  const S = setup(karte([ground, ...towers])); S.add('me'); S.add('b1', 20, 0, 0); S.run(1);
  const b = sitting(S)[0]; S.shoot(b, 'me', { rays: 10 });
  ok(S.count('hit') === 1 && S.log.find((d) => d.what === 'hit').id === 'me' && b.st === 'flee', 'Zehn Schrotkugeln sind ein Treffer');
  S.run(20); ok(S.count('drop') === 1 && S.count('splat') === 1 && S.count('miss') === 0 && !b.grudge && b.st !== 'rache', 'Wer still steht, bekommt genau einen Klecks ab');
  ok(wall.length === 1 && wall[0].className === 'klecks' && !/NaN|undefined/.test(wall[0].innerHTML + wall[0].style.cssText), 'Er klebt auf dem Bildschirm');
  for (const [fn, ms] of timers.splice(0)) if (ms < 9000) fn(); ok(wall.length === 0, 'Und geht wieder weg');
  S.shoot(b, 'b1'); S.run(20); ok(S.count('hit') === 2 && S.count('drop') === 1, 'Hat ein Bot sie getroffen, ist sie dir nicht böse');
}
{
  const S = setup(karte([ground, ...towers, box(-6, 5, -6, 6, 5.5, 6)])), me = S.add('me'); S.run(1);
  S.shoot(sitting(S)[0]); S.run(20); ok(S.count('drop') === 0 && !S.life.birds.some((b) => b.st === 'rache'), 'Unter einem Dach bist du sicher, und sie gibt auf');
  me.view.x = 15; S.shoot(S.life.birds[0]); let hit = false; S.run(20, 1 / 60, () => { if (S.life.birds[0].st === 'rache') me.alive = false; hit ||= S.life.birds[0].st === 'rache'; });
  ok(hit && S.count('splat') === 0 && !S.life.birds[0].grudge, 'Stirbst du vorher, ist die Sache erledigt');
}
/* ---- Karte ohne Vögel, Karte ohne Kanten, gar keine Runde */
{
  const S = setup(); S.run(0.1); S.bus.emit('boom', { x: 0, y: 0, z: 0 }); S.bus.emit('shot', { id: 'me', ox: 0, oy: 0, oz: 0, rays: [{ x: 1, y: 0, z: 0 }] }); ok(S.life.birds.length === 0, 'Vor der ersten Karte passiert nichts');
  S.open(karte([ground, ...towers])); const mesh = S.scene.children[0]; let freed = 0; for (const o of [mesh, mesh.geometry]) o.addEventListener('dispose', () => freed++);
  S.open(karte([ground, ...towers], { life: undefined })); S.run(0.5); S.shoot({ x: 0, y: 5, z: 0 });
  ok(S.scene.children.length === 0 && S.life.birds.length === 0 && freed === 2, 'Karte ohne Vögel: alles weg und freigegeben', freed);
  S.open(karte([ground, ...towers])); ok(S.scene.children[0].material === mesh.material, 'Nächste Karte mit Vögeln: dasselbe Material, kein neuer Shader');
  for (let i = 0; i < 6; i++) { S.open(karte([ground, ...towers])); S.run(0.2); } ok(S.scene.children.length === 1 && S.life.birds.length === 10, 'Sechsmal gewechselt, ein Schwarm');
  const G = S.G; S.G = null; S.run(60, 0.05); ok(sane(S), 'Ohne laufende Runde sitzen und fliegen sie weiter'); S.G = G;
  S.open(karte([ground])); ok(sitting(S).length === 0 && S.life.birds.length === 10, 'Nirgends eine Kante: Alle fliegen'); S.run(90, 0.05); ok(sane(S) && sitting(S).length === 0 && S.life.birds.every((b) => b.y > 5), 'Auch auf Dauer');
  S.open(karte([ground, box(-6, 0, -6, 6, 5, 6, { clip: true })])); ok(sitting(S).length === 0, 'Unsichtbare Wände sind keine Sitzplätze');
}
/* ---- Lange laufen lassen, mit Ruckeln, Schüssen und Leuten, die herumrennen */
{
  const S = setup(karte([ground, ...towers], { life: { birds: { n: 24 } } })), seen = new Set(), states = new Set(), me = S.add('me'), wrong = new Set(); for (let i = 0; i < 7; i++) S.add('b' + i, i * 5 - 15, 0, 9);
  let n = 0;
  S.run(400, 0.1, () => {
    n++; for (const f of S.G.fighters) { if (n % 40 === 0) { f.view.vx = (Math.random() - 0.5) * 30; f.view.vz = (Math.random() - 0.5) * 30; f.alive = Math.random() < 0.9; } f.view.x = Math.max(-38, Math.min(38, f.view.x + f.view.vx * 0.1)); f.view.z = Math.max(-38, Math.min(38, f.view.z + f.view.vz * 0.1)); }
    if (n % 9 === 0) S.shoot(S.life.birds[n % 24], n % 2 ? 'me' : 'b1', { miss: n % 5 ? 0 : 1 }); if (n % 50 === 0) S.bus.emit('boom', { x: me.view.x, y: 0, z: me.view.z });
    for (const b of S.life.birds) { states.add(b.st); if (b.perch) seen.add(b.perch); if (Math.abs(b.x) > 120 || Math.abs(b.z) > 120 || b.y < -3 || b.y > 90) wrong.add('weg'); }
    const own = S.life.birds.filter((b) => b.perch).map((b) => b.perch); if (new Set(own).size !== own.length) wrong.add('Zwei auf einem Platz'); for (const p of seen) if (p.by && p.by.perch !== p) wrong.add('Platz belegt, aber leer'); if (!sane(S)) wrong.add('NaN');
  });
  ok(!wrong.size && !S.broken, 'Sieben Minuten Trubel: nichts verheddert sich', [...wrong].join() || `${S.count('hit')} Treffer, ${S.count('drop')} Kleckse, davon ${S.count('splat')} auf dir`);
  me.alive = false; S.run(3, 0.1);
  ok(['sit', 'fly', 'flee', 'land', 'rache'].every((x) => states.has(x)) && S.count('drop') === S.count('splat') + S.count('miss'), 'Alles kam vor, jeder Klecks kam unten an', [...states].join());
  wall.length = timers.length = 0;
}
/* ---- Runde vorbei oder neue Runde: Der Groll ist vergessen */
{
  let S = setup(karte([ground, ...towers])); S.add('me'); S.run(1); S.shoot(sitting(S)[0]); S.run(0.2);
  S.bus.emit('match', { phase: 'end', left: 0 }); S.run(20); ok(S.count('splat') === 0, 'Kein Klecks mehr in Wiederholung und Endtafel', S.count('splat'));
  S = setup(karte([ground, ...towers])); S.add('me'); S.run(1); const b = sitting(S)[0]; S.shoot(b); S.run(0.2); S.G = { fighters: [], byId: new Map() }; S.bus.emit('match', { phase: 'play', left: 300 }); S.run(20);
  S.G = { fighters: [], byId: new Map() }; S.add('b1', 20); const me = { id: 'me', alive: true, view: { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 } }; S.G.fighters.push(me); S.G.byId.set('me', me); S.bus.emit('match', { phase: 'play', left: 300 }); S.shoot(b, 'b1'); S.run(20);
  ok(S.count('drop') === 0, 'Neue Runde, ein Bot trifft sie: keine Rache an dir', S.count('drop'));
  wall.length = 0; S.life.splat(); S.bus.emit('match', { phase: 'play', left: 300 }); ok(wall.length === 0, 'Neue Runde oder Menü: Der alte Klecks ist weg', wall.length);
}
/* ---- Die echten Karten */
for (const [name, file] of [['Kranplatz', '../js/map.js'], ['Fahrschule', '../js/school.js']]) {
  const map = (await import(file)).buildMap(), S = setup(map), n = map.life.birds.n, sit = sitting(S);
  ok(S.life.birds.length === n && sit.length === Math.ceil(n * 0.6), `${name}: genug Sitzplätze`, `${sit.length} von ${n} sitzen`);
  ok(sit.every((b) => !S.world.ray(b.x, b.y + 0.1, b.z, 0, 1, 0, 0.4).brush && b.perch.y > (map.water?.y ?? -9) + 2), 'Keine steckt in einer Kiste');
  S.run(60, 0.05); ok(sane(S) && !S.broken, 'Eine Minute lang alles heil');
}
console.log(bad ? `\n${bad} Fehler` : '\nalles grün');
process.exit(bad ? 1 : 0);
