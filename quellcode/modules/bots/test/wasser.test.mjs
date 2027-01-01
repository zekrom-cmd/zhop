// Stürze ins Wasser: Verläuft ein Flug so, wie die Beine ihn vorausrechnen, und kommt ein Bot zurück an Land, der über die Kante rutscht?
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createKit } from '../../../js/mapkit.js';
import { M } from '../../../js/move.js';
import { World } from '../../../js/world.js';
import { createGame } from '../../../js/game.js';
import { createBus } from '../../../js/bus.js';
import { Bot } from '../bot.js';
import { createRng } from '../core.js';
import { buildNav } from '../nav.js';
import { levelOf, skillFrom } from '../skill.js';

// Eine Platte im Wasser, half Meter breit in jede Richtung
function sea(half) {
  const K = createKit(); K.B(-half, -2, -half, half, 0, half, { mat: 'concrete' });
  const map = { id: `platte-${half}`, name: 'Platte', mode: 'ffa', solids: K.solids, decor: [], labels: [], pads: [], spawns: [-1, 0, 1].map((x) => ({ x: x * 2, y: 0.03, z: 0, yaw: 0 })), killY: -4, min: [-half, -4, -half], max: [half, 1, half], sun: [0.3, 0.8, 0.5], far: 'none', water: { y: -3.6 } };
  const world = new World(map.solids, map.water.y), nav = buildNav(map, world);
  return (level, seed) => {
    const rng = createRng(seed), game = createGame({ map, world, bus: createBus(), rng: rng.next }), f = game.add({ id: 'x', name: 'x', kind: 'bot' }), lv = levelOf(level);
    game.match.timed = false;
    const bot = new Bot('x', { name: 'x', style: { want: [], near: 0.5, roam: 1 }, skill: skillFrom({ aim: lv, move: lv, sense: lv }), level: lv }, { map, world, nav, rng, weapons: [] });
    bot.brain.update = () => {};
    return { bot, f, game, nav, place(x, y, z, vx, vy, vz, yaw) { game.spawn(f, { x, y, z, yaw }); Object.assign(f.s, { vx, vy, vz }); f.protect = 0; bot.me = f; bot.spawn(f, game.time); }, tick(inp) { game.tick(M.tick, new Map([['x', inp ?? bot.tick(M.tick, game.time + M.tick, f, [f], { at: () => false })]])); } };
  };
}
const foe = (x, y, z, t) => ({ id: 'y', x, y, z, vx: 0, vy: 0, vz: 0, vis: true, spotted: true, sure: true, head: true, body: true, dist: 15, lastT: t, firstT: t, since: t, goneT: -9, heardT: -9, hurtT: -9, reactT: t, f: { hp: 100, protect: 0, yaw: 0, s: { x, y, z, vx: 0, vy: 0, vz: 0 } } });

const field = sea(60), island = sea(6);

// Kurz nach dem Absprung von einer Schräge wirkt keine Taste, die zu ihr zurück zeigt, und nach einem Walljump bremst Gegenlenken kaum (airMove in js/move.js)
for (const [name, mark] of [['einer Schräge', (s) => { s.surfOff = s.time; s.surfX = -0.8; s.surfZ = 0; }], ['einer Wand', (s) => { s.jumpWallT = s.time; }]])
  test(`Direkt nach dem Absprung von ${name} landet er dort, wo er es vorausgerechnet hat`, () => {
    const A = field('gottlos', 3), { bot, f } = A, m = bot.motor, out = { f: 0, r: 0, yaw: 0, pitch: 0 }, off = [];
    for (const yaw of [0, 1.6, -1.6, 3]) for (const turn of [-1.4, -0.7, 0, 0.7, 1.4]) {
      A.place(0, 1, 0, -6, 7, -14, yaw); mark(f.s);
      m.time = m.seen = f.s.time; m.yaw = yaw; m.w = 0; m.keyT = -9; m.f = m.r = 0; m.held.t = -9;
      const phi = Math.atan2(6, 14) + turn, F = m.load(f.s, m.F); F.bang = F.void = 0;
      assert.equal(m.flight(F, phi, 2), 1);
      const x = F.x, z = F.z;
      for (let i = 0; i < 200 && (i < 9 || !f.s.ground); i++) { out.f = out.r = 0; out.yaw = yaw; m.time = m.seen = f.s.time; m.fly(f.s, out, yaw, M.tick, 2, 7, phi); A.tick({ ...bot.inp, f: out.f, r: out.r, yaw, jump: false }); }
      off.push(Math.hypot(f.s.x - x, f.s.z - z));
    }
    assert.ok(Math.max(...off) < 1.5, `bis zu ${Math.max(...off).toFixed(1)} m daneben: ${off.map((d) => d.toFixed(1)).join(' ')}`);
  });

for (const fight of [false, true])
  test(`Rutscht er langsam über die Kante, springt er zurück an Land${fight ? ', auch im Kampf' : ''}`, () => {
    const runs = 40, rng = createRng(5); let wet = 0;
    for (let k = 0; k < runs; k++) {
      const A = island('gottlos', 100 + k), side = rng.range(-4, 4);
      A.place(6.35, 0.01, side, rng.range(3.5, 5.5), 0, rng.range(-2, 2), rng.range(-3, 3)); A.bot.motor.goTo(A.f.s, A.nav.nearest?.(0, 0, 0) ?? A.nav.cellAt(0, 0.05, 0));
      if (fight) { const w = rng.range(-3, 3); A.bot.target = foe(Math.sin(w) * 20, 0, Math.cos(w) * 20, A.game.time); A.bot.mode = 'fight'; }
      for (let t = 0; t < 1.6 && A.f.alive; t += M.tick) A.tick();
      if (!A.f.alive) wet++;
    }
    assert.ok(wet <= runs * 0.15, `${wet} von ${runs} liegen im Wasser`);
  });

test('Verliert er auf festem Boden nur kurz den Kontakt, springt er nicht', () => {
  for (const y of [0.01, 0.03, 0.06]) {
    const A = island('gottlos', 7), s = A.f.s, m = A.bot.motor;
    A.place(0, y, 0, 5, 0, 0, 0); s.ground = s.hopped = false; s.leftT = m.slipT = s.time - 0.04; m.slipAt = 0;
    assert.equal(m.slip(s, 0), null, `${y} m über dem Boden`);
  }
});
