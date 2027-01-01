// Alle Karten: Startpunkte sind frei und trocken, wer einfach losläuft, badet nicht, jede Fläche ist eben. Dazu: Nichts klebt an schrägen Flächen. node test/maps.test.mjs
import { existsSync } from 'node:fs';
import { World, makeBrush } from '../js/world.js';
import { M, newState, step, speedOf } from '../js/move.js';
import { createBus } from '../js/bus.js';
import { createGame } from '../js/game.js';

const DRY = 5; // so lange darf man nach dem Start blind geradeaus
let bad = 0;
const ok = (n, c, t = '') => { if (!c) bad++; console.log(c ? 'ok    ' : 'FEHLER', n, t); };
const inp = (o) => ({ f: 0, r: 0, yaw: 0, pitch: 0, jump: false, jumpTap: false, slide: false, hook: false, hookTap: false, ...o });
const list = [['kranplatz', () => import('../js/map.js')]];
if (existsSync(new URL('../modules/maps/index.js', import.meta.url))) for (const m of (await import('../modules/maps/index.js')).MAPS ?? []) if (m.id !== 'kranplatz' && m.mode !== 'parkour') list.push([m.id, m.load]);

for (const [id, load] of list) {
  const map = (await load()).buildMap(), world = new World(map.solids, map.water?.y);
  const G = createGame({ map: { ...map, id }, world, bus: createBus(), weapons: null, rng: () => 0.5 });
  const stuck = [], wet = [], high = [], bent = [];
  // Liegt eine Ecke neben der Ebene ihrer Fläche, passen Bild und Kollision nicht zusammen: Spalt im Bild, unsichtbarer Boden daneben
  for (const b of [...map.solids, ...map.decor]) b.faces.forEach((f, i) => {
    const n = b.normals[i], h = f.map((j) => n[0] * b.verts[j][0] + n[1] * b.verts[j][1] + n[2] * b.verts[j][2]), d = Math.max(...h) - Math.min(...h);
    if (d > 0.01) bent.push(`${d.toFixed(2)} m bei (${b.min.map((x) => x.toFixed(1)).join(', ')})`);
  });
  ok(`${id}: alle Flächen aller ${map.solids.length + map.decor.length} Körper sind eben`, !bent.length, bent.join(' '));
  for (const p of map.spawns) {
    const at = `(${p.x}, ${p.y}, ${p.z})`;
    if (world.solid(p.x, p.y + 0.05, p.z, M.r, M.tall)) stuck.push(at);
    const down = world.ray(p.x, p.y + 0.5, p.z, 0, -1, 0, 5);
    if (!down.brush || down.t > 1.2) high.push(at);
    for (const jump of [false, true]) {
      const s = newState(p.x, p.y + 0.05, p.z), yaw = G.facing(p);
      let t = 0;
      for (; t < DRY && s.y > map.killY + 0.3; t += M.tick) step(s, inp({ f: 1, yaw, jump }), M.tick, world);
      if (t < DRY) wet.push(`${at} ${jump ? 'hüpfend' : 'laufend'} nach ${t.toFixed(1)} s`);
    }
  }
  ok(`${id}: alle ${map.spawns.length} Startpunkte sind frei`, !stuck.length, stuck.join(' '));
  ok(`${id}: und haben Boden unter den Füßen`, !high.length, high.join(' '));
  ok(`${id}: ${DRY} Sekunden W führen nirgends ins Wasser`, !wet.length, wet.join(' '));
}

{ // Kranplatz: Die Platte in der Halle wirft auch Schnelle durch die Luke (wo man dann landet, lenkt man selbst), und was im Weg steht, ist auch da
  const map = (await import('../js/map.js')).buildMap(), world = new World(map.solids, map.water.y), p = map.pads[0];
  let n = 0, up = 0;
  for (const v of [2, 9.6, 15, 20]) for (let k = 0; k < 48; k++) {
    const bus = createBus(), G = createGame({ map, world, bus }), f = G.add({ id: 'me', name: 'Ich', kind: 'me' }), a = k / 48 * Math.PI * 2, off = (k % 5 - 2) * 0.4;
    let on = 0, top = 0;
    bus.on('move', (d) => { if (d.what === 'pad') on ||= G.time; });
    G.restart(300);
    const x = p.x + Math.sin(a) * 3 + Math.cos(a) * off, z = p.z + Math.cos(a) * 3 - Math.sin(a) * off;
    if (world.solid(x, 0.01, z, M.r, M.tall)) continue;
    Object.assign(f.s, { x, y: 0.01, z });
    for (let i = 0; i < 350 && !(on && G.time > on + 1); i++) { if (!on) { f.s.vx = -Math.sin(a) * v; f.s.vz = -Math.cos(a) * v; } G.tick(M.tick, new Map([['me', inp({ f: 1, yaw: a, slot: -1 })]])); if (on) top = Math.max(top, f.s.y); }
    if (on) { n++; if (top > 8.5) up++; }
  }
  ok('Hallenplatte: Mit 2 bis 20 m/s fliegt man durch die Luke', n > 120 && up / n > 0.93, `${up} von ${n}`);
  const air = [['Hubmast', 20.95, 2, -5], ['Kranstrebe', 13, 10, 0.9], ['Lampenkopf', -42.3, 11.25, -9]].filter(([, x, y, z]) => { const H = world.ray(x, y, z, 0, 0, 1, 4); return !H.brush; });
  ok('Hubmast, Kranstreben und Lampenköpfe sind fest', !air.length, air.map((x) => x[0]).join(', '));
}

{ // Gedrehte Kiste: schräg dagegen laufen heißt entlangrutschen, nie dauerhaft kleben
  const box = (cx, cz, a, hx, hz, h) => {
    const c = Math.cos(a), s = Math.sin(a), P = [[-hx, -hz], [hx, -hz], [hx, hz], [-hx, hz]].map(([x, z]) => [cx + x * c - z * s, cz + x * s + z * c]);
    return makeBrush([...P.map(([x, z]) => [x, 0, z]), ...P.map(([x, z]) => [x, h, z])], [[0, 1, 2, 3], [7, 6, 5, 4], [0, 4, 5, 1], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 4, 0]]);
  };
  const floor = makeBrush([[-60, -1, -60], [60, -1, -60], [60, -1, 60], [-60, -1, 60], [-60, 0, -60], [60, 0, -60], [60, 0, 60], [-60, 0, 60]], [[0, 1, 2, 3], [7, 6, 5, 4], [0, 4, 5, 1], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 4, 0]]);
  let runs = 0, glued = 0, seed = 5;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let k = 0; k < 900; k++) {
    const a = rnd() * Math.PI, W = new World([floor, box(0, 0, a, 6, 1.2, 3)]), side = rnd() * Math.PI * 2, off = (rnd() - 0.5) * 8;
    const s = newState(Math.cos(side) * 9 - Math.sin(side) * off, 0.05, Math.sin(side) * 9 + Math.cos(side) * off), yaw = Math.atan2(Math.cos(side), Math.sin(side)) + (rnd() - 0.5) * 0.9;
    let still = 0, worst = 0;
    const jump = k % 2 === 0;
    for (let i = 0; i < 3 * 128; i++) {
      const x = s.x, z = s.z;
      step(s, inp({ f: 1, yaw, jump }), M.tick, W);
      const v = speedOf(s), d = Math.hypot(s.x - x, s.z - z) / M.tick;
      still = v > 2 && d < v * 0.1 ? still + 1 : 0; worst = Math.max(worst, still);
    }
    runs++; if (worst > 12) glued++;
  }
  ok('Schräge Kisten: Wer Tempo hat, kommt auch voran', glued === 0, `${glued} Hänger in ${runs} Anläufen`);
}
console.log(bad ? `\n${bad} Fehler` : '\nalles grün');
process.exit(bad ? 1 : 0);
