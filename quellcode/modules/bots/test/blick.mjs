// Was passiert, wenn mitten im Lauf ein Gegner auftaucht? Ein Bot läuft zufällige Strecken, alle ein bis zwei Sekunden steht für 0,1 bis 1,4 s irgendwo einer:
// Der Blick springt hin, er kämpft oder läuft weiter, dann ist der Gegner wieder weg. Zählt, wie oft er dabei ins Wasser fällt, und woraus.
// node modules/bots/test/blick.mjs [strecken=250] [seeds=1,2,3,4] [karte] [stufen=normal,schwitzer,gottlos]      rund 0,5 s je 10 Strecken
import { M } from '../../../js/move.js';
import { createGame } from '../../../js/game.js';
import { createBus } from '../../../js/bus.js';
import { Bot } from '../bot.js';
import { createRng } from '../core.js';
import { levelOf, skillFrom } from '../skill.js';
import { loadMap, navOf, worldOf } from './arena.mjs';

const [runs = 250, seeds = '1,2,3,4', karte, stufen = 'normal,schwitzer,gottlos'] = process.argv.slice(2);
const map = await loadMap(karte), nav = await navOf(map), world = worldOf(map), LINK = ['laufen', 'fallen', 'klettern', 'Sprung', 'Platte', 'Trick'], STYLE = ['Slidesprung', 'Walljump', 'Wallrun', 'Schwung', 'Rakete', 'Ritt'];
// Ein Gegner, wie ihn senses.js meldet: steht still und ist gut zu sehen
const ghost = (s, r, t) => {
  const w = r.range(-Math.PI, Math.PI), d = r.range(7, 28);
  return { id: 'y', x: s.x - Math.sin(w) * d, y: s.y + r.range(-2, 2), z: s.z - Math.cos(w) * d, vx: 0, vy: 0, vz: 0, vis: true, spotted: true, sure: true, head: true, body: true, dist: d, lastT: t, firstT: t, since: t, goneT: -9, heardT: -9, hurtT: -9,
    reactT: t + r.range(0, 0.1), f: { hp: 100, protect: 0, yaw: 0, s: { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 } } };
};
for (const id of stufen.split(',')) {
  const level = levelOf(id), R = { live: 0, wet: 0, ok: 0, foes: 0, why: {} };
  for (const seed of seeds.split(',').map(Number)) {
    const rng = createRng(seed), luck = createRng(seed + 1000), game = createGame({ map, world, bus: createBus(), rng: rng.next }), f = game.add({ id: 'x', name: 'x', kind: 'bot' }), env = { map, world, nav, rng, weapons: [] };
    game.match.timed = false;
    for (let k = 0; k < +runs; k++) {
      const pick = () => nav.nodes[nav.home[Math.floor(rng.next() * nav.home.length)]];
      let a = pick(), b = pick(), T = null, next = luck.range(0.5, 2.5), end = 0, brawl = true, air = null;
      for (let i = 0; i < 50 && Math.hypot(nav.X(a) - nav.X(b), nav.Z(a) - nav.Z(b)) < 30; i++) { a = pick(); b = pick(); }
      const bot = new Bot('x', { name: 'x', style: { want: [], near: 0.5, roam: 1 }, skill: skillFrom({ aim: level, move: level, sense: level }), level }, env), m = bot.motor;
      game.spawn(f, { x: nav.X(a), y: nav.y[a] + 0.02, z: nav.Z(a), yaw: rng.range(-3, 3) });
      const t0 = game.time;
      // Der Kopf spielt nur nach, was brain.js in engage() entscheidet
      bot.brain.update = (s, t) => {
        if (!T && t - t0 > next) { T = bot.target = ghost(s, luck, t); end = t + luck.range(0.12, 1.4); brawl = luck.chance(0.75); R.foes++; }
        if (T) {
          T.lastT = t; T.dist = Math.hypot(T.x - s.x, T.y - s.y, T.z - s.z);
          if (t > end) { T = bot.target = null; bot.mode = 'roam'; next = t - t0 + luck.range(0.4, 2.2); }
          else if (t >= T.reactT) bot.mode = !brawl || (!s.ground && bot.mode !== 'fight' && (m.link || m.tricks.busy || m.pinned(s, T))) ? 'push' : 'fight';
        }
        if (bot.mode !== 'fight' && m.route.done) m.goTo(s, b);
      };
      bot.me = f; bot.spawn(f, t0); m.goTo(f.s, b);
      while (game.time - t0 < 25 && f.alive) {
        game.tick(M.tick, new Map([['x', bot.tick(M.tick, game.time + M.tick, f, [f], { at: () => false })]])); R.live += M.tick;
        const s = f.s;
        if (s.ground || !air) air = { ground: true, foe: !!T, met: !!T };
        else { if (air.ground) { air.ground = false; air.kind = m.tricks.busy ? STYLE[m.tricks.e?.style] : m.link ? LINK[m.link.kind] : 'Hop'; } if (T) air.met = true; }
        if (f.alive && Math.hypot(s.x - nav.X(b), s.z - nav.Z(b)) < 2 && Math.abs(s.y - nav.y[b]) < 1) { R.ok++; break; }
      }
      if (!f.alive) { R.wet++; const w = `${air.kind ?? 'Kante'} ${air.foe ? 'im Kampf' : air.met ? 'mit Gegner im Flug' : 'allein'}`; R.why[w] = (R.why[w] ?? 0) + 1; }
    }
  }
  const min = R.live / 60, n = +runs * seeds.split(',').length;
  console.log(`${map.id} ${id}: ${R.ok}/${n} angekommen, ${R.foes} Gegner in ${min.toFixed(0)} min, ${R.wet} im Wasser (${(R.wet / min).toFixed(3)} je min)  ${Object.entries(R.why).sort((p, q) => q[1] - p[1]).map(([k, v]) => `${v}x ${k}`).join(', ')}`);
}
