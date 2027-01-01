// Rettungstest: Bots fliegen mit Schwung über die Wasserkante, und nirgends in Flugrichtung liegt Land. Wie viele ziehen sich noch raus?
// node modules/bots/test/rettung.mjs [stürze je stufe=100] [stufen=chillig,normal,schwitzer,gottlos] [--leer] [--karte modules/maps/freibad.js]
// --leer: Der Haken ist gerade benutzt und erst in 2,5 s wieder da. Dann hilft nur noch umkehren oder das Flitschen übers Wasser, falls move.js das kann.
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { World } from '../../../js/world.js';
import { M } from '../../../js/move.js';
import { createGame } from '../../../js/game.js';
import { createBus } from '../../../js/bus.js';
import { Bot } from '../bot.js';
import { DX, DZ, loadNav } from '../nav.js';
import { createRng, yawTo } from '../core.js';
import { levelOf, skillFrom } from '../skill.js';
import { NAVS } from '../baked/index.js';
import { loadMap } from './arena.mjs';

const args = process.argv.slice(2), has = (n) => { const i = args.indexOf(n); return i >= 0 && !!args.splice(i, 1); }, opt = (n) => { const i = args.indexOf(n); return i < 0 ? null : args.splice(i, 2)[1]; };
const src = opt('--karte'), empty = has('--leer'), n = Number(args[0] ?? 100), levels = (args[1] ?? 'chillig,normal,schwitzer,gottlos').split(',');
const map = await loadMap(src ? pathToFileURL(resolve(src)).href : undefined), world = new World(map.solids, map.water?.y), nav = loadNav(map, world, await NAVS[map.id]());
if (!nav) throw new Error('Das vorberechnete Netz passt nicht zur Karte. Neu rechnen: node modules/bots/tools/bake.mjs');

// Kanten, hinter denen gleich das Wasser kommt
const rim = [];
for (let c = 0; c < nav.n; c++) for (let k = 0; k < 8; k += 2) if (nav.drop[c] === 0 && nav.nb[c * 8 + k] < 0 && nav.below(c, k) < 0 && !world.solid(nav.X(c) + DX[k] * 1.2, nav.y[c] + 0.1, nav.Z(c) + DZ[k] * 1.2, M.r, M.tall)) rim.push([c, k]);
if (!rim.length) { console.log('Auf dieser Karte kann niemand ins Wasser fallen.'); process.exit(0); }

const rows = [];
for (const name of levels) {
  const level = levelOf(name), S = { n: 0, lebt: 0, griff: 0, daneben: 0, nichts: 0 };
  for (let i = 0; i < n; i++) {
    const rng = createRng(1000 + i), game = createGame({ map, world, bus: createBus(), rng: rng.next }), f = game.add({ id: 'x', name: 'x', kind: 'bot' });
    game.match.timed = false; game.time = 10;
    const bot = new Bot('x', { name: 'x', style: { want: [], near: 0.5, roam: 1 }, skill: skillFrom({ aim: level, move: level, sense: level }), level }, { map, world, nav, rng, weapons: [] });
    bot.brain.update = () => {};
    // 0,05 s nach dem Absprung, schräg über die Kante. Fälle, in denen er mit oder ohne Lenken sowieso auf Land käme, zählen nicht.
    const [c, k] = rng.pick(rim), a = Math.atan2(DZ[k], DX[k]) + rng.range(-0.7, 0.7), v = rng.range(9, 20), T = 0.05, hop = rng.chance(0.75) ? M.jump : 0, dx = Math.cos(a), dz = Math.sin(a);
    const x = nav.X(c) + dx * (v * T + 0.3), z = nav.Z(c) + dz * (v * T + 0.3), y = nav.y[c] + hop * T;
    if (world.solid(x, y, z, M.r, M.tall) || [0, 0.5, -0.5, 1.1, -1.1].some((q) => nav.lands(x, y, z, Math.cos(a + q) * v, hop, Math.sin(a + q) * v) >= 0)) continue;
    // Der Weg steht wie im Match schon vor dem Sturz fest, erst dann geht es über die Kante
    game.spawn(f, { x: nav.X(c), y: nav.y[c] + 0.02, z: nav.Z(c), yaw: yawTo(dx, dz) });
    f.yaw = yawTo(dx, dz) + rng.gauss(0, 0.2);
    bot.me = f; bot.spawn(f, game.time);
    bot.motor.goTo(f.s, nav.nodes[rng.pick(nav.home)]);
    Object.assign(f.s, { x, y, z, vx: dx * v, vz: dz * v, vy: hop, leftT: f.s.time - T, hopped: true, ground: false });
    if (empty) f.s.hookReady = f.s.time + 2.5;
    const t0 = game.time;
    while (game.time - t0 < 6 && f.alive && !(f.s.ground && game.time - t0 > 0.3)) {
      game.tick(M.tick, new Map([['x', bot.tick(M.tick, game.time + M.tick, f, [f], { at: () => false })]]));
    }
    const tried = bot.motor.tricks.stats.saves > 0;
    S.n++; if (f.alive) { S.lebt++; if (tried) S.griff++; } else if (tried) S.daneben++; else S.nichts++;
  }
  rows.push({ Stufe: name, Stürze: S.n, überlebt: `${(100 * S.lebt / Math.max(1, S.n)).toFixed(0)}%`, 'davon mit Haken oder Wasser': S.griff, 'Griff daneben': S.daneben, 'nichts versucht': S.nichts });
}
console.table(rows);
