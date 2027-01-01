// Tricktest: Der echte Bot läuft jede Trick-Kante aus mehreren gestörten Startlagen ab. Misst, wie oft er abspringt und wie oft es klappt.
// node modules/bots/test/tricks.mjs [versuche je kante=4] [stufe=gottlos] [jede n-te kante=1] [seed=1] [--schlecht 8] [--nur nr] [--karte modules/maps/freibad.js]
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { World } from '../../../js/world.js';
import { M } from '../../../js/move.js';
import { createGame } from '../../../js/game.js';
import { createBus } from '../../../js/bus.js';
import * as weapons from '../../weapons/logic.js';
import { Bot } from '../bot.js';
import { TRICK, loadNav } from '../nav.js';
import { BLAST, STYLE } from '../tricks.js';
import { createRng, hyp2, yawTo } from '../core.js';
import { levelOf, skillFrom } from '../skill.js';
import { NAVS } from '../baked/index.js';
import { loadMap } from './arena.mjs';

export const tricksOf = (nav) => nav.edges.flat().filter((e) => e.kind === TRICK);

// Ziel: ein paar Sekunden hinter der Landestelle, damit es nach dem Trick weitergeht wie im Match. Ohne den Trick muss es weiter sein.
function beyond(nav, e, rng) {
  const walk = (x) => (x.kind === TRICK ? Infinity : 0);
  for (let k = 0; k < 12; k++) {
    const p = nav.path(e.to, nav.nodes[rng.pick(nav.home)], walk);
    let t = 0, to = -1;
    if (p?.time > 1.5) for (const x of p) { t += x.cost; to = x.to; if (t > 2.5) break; }
    if (to >= 0 && (nav.path(e.from, to, walk)?.time ?? 99) > t + 0.8) return to;
  }
  return e.to;
}
// Ein Versuch: ein paar Meter vor dem Trick loslaufen, Blick und Tempo ungefähr dahin, und danach geht es weiter zu einem Ziel dahinter.
export function tryTrick({ map, world, nav, e, level, seed, onTick }) {
  const rng = createRng(seed), bus = createBus(), game = createGame({ map, world, bus, weapons, rng: rng.next }), f = game.add({ id: 'x', name: 'x', kind: 'bot' });
  game.match.timed = false; game.time = 10;
  const bot = new Bot('x', { name: 'x', style: { want: [], near: 0.5, roam: 1 }, skill: skillFrom({ aim: level, move: level, sense: level }), level }, { map, world, nav, rng, weapons: weapons.WEAPONS });
  bot.brain.update = () => {};
  // Startzelle: ein Spaziergang rückwärts vom Anlauf aus, möglichst nicht gegen die Trickrichtung
  let c = e.lift ? nav.nodes[e.a] : e.from, x = nav.X(c), z = nav.Z(c); // zu einer Sprungplatte geht es vom Knoten daneben los
  const a = Math.atan2(-e.dz, -e.dx) + rng.gauss(0, 0.8), far = e.style === BLAST ? rng.range(5, 11) : rng.range(1, 5);
  for (let d = 0.25; d < far; d += 0.25) { const b = nav.walkTo(c, x + Math.cos(a) * d, z + Math.sin(a) * d); if (b < 0 || nav.pad[b] >= 0 || nav.drop[b] < 1) break; c = b; }
  const dx = nav.X(e.from) + e.dx - nav.X(c), dz = nav.Z(e.from) + e.dz - nav.Z(c), l = hyp2(dx, dz) || 1, v = rng.range(5, 11), off = rng.gauss(0, 0.35);
  game.spawn(f, { x: nav.X(c), y: nav.y[c] + 0.02, z: nav.Z(c), yaw: yawTo(dx, dz) + off });
  f.s.vx = dx / l * v; f.s.vz = dz / l * v; f.yaw = yawTo(dx, dz) + off;
  bot.me = f; bot.spawn(f, game.time);
  const T = bot.motor.tricks;
  T.extra = (k) => (k === e ? -9 : Infinity);
  const goal = beyond(nav, e, rng);
  bot.motor.goTo(f.s, goal);
  const t0 = game.time;
  let up = 0, end = '', land = null;
  while (game.time - t0 < 9 && f.alive) {
    const inp = bot.tick(M.tick, game.time + M.tick, f, [f], { at: () => false });
    onTick?.(f, inp, bot);
    game.tick(M.tick, new Map([['x', inp]]));
    if (!up && T.busy && T.real.i >= 0) up = game.time;
    if (T.stats.fail) break;
    // Nach dem letzten Baustein übernimmt der Flugplaner. Zählen tut es erst, wenn er auch dort aufkommt, wo es gut weitergeht. Springt er
    // bei der Landung gleich weiter, steht er nie richtig, deshalb gilt der Moment des Aufkommens.
    if (T.stats.done) {
      const s = f.s, c = nav.cellAt(s.x, s.y, s.z), R = bot.motor.route;
      if (!s.ground && s.landT < s.time - M.tick * 1.5) continue;
      land = { late: R.rest(c) - R.eta(e.to), dy: s.y - nav.y[e.to], d: hyp2(s.x - nav.X(e.to), s.z - nav.Z(e.to)), v: hyp2(s.vx, s.vz) };
      end = land.late < 0.8 || land.d < 1.5 && Math.abs(land.dy) < 0.6 ? 'klappt' : 'daneben';
      break;
    }
    if (bot.motor.route.done) { if (T.stats.drop || !T.stats.start) break; bot.motor.goTo(f.s, goal); }
  }
  const S = T.stats, res = !f.alive ? 'wasser' : end || (S.done ? 'daneben' : S.fail ? 'daneben' : S.drop ? 'gelassen' : S.start ? 'hängt' : 'nie');
  return { end: res, land, t: game.time - t0, own: up ? game.time - up : 0 };
}

export function report(rows, level) {
  const T = STYLE.map((name, k) => {
    const l = rows.filter((r) => r.e.style === k), n = (w) => l.reduce((a, r) => a + (r.ends[w] ?? 0), 0), all = l.reduce((a, r) => a + r.n, 0), up = n('klappt') + n('daneben') + n('wasser');
    return { art: name, kanten: l.length, versuche: all, abgesprungen: up, klappt: n('klappt'), daneben: n('daneben'), wasser: n('wasser'), gelassen: n('gelassen'), 'nie gestartet': n('nie') + n('hängt'), 'Erfolg nach Absprung': `${(100 * n('klappt') / Math.max(1, up)).toFixed(1)}%`, 'Kanten >= 85%': l.filter((r) => (r.ends.klappt ?? 0) >= 0.85 * ((r.ends.klappt ?? 0) + (r.ends.daneben ?? 0) + (r.ends.wasser ?? 0))).length };
  });
  console.log(`Stufe ${level}`);
  console.table(T);
}

if (process.argv[1]?.endsWith('tricks.mjs') && process.argv[1].includes('test')) {
  const args = process.argv.slice(2), opt = (n) => { const i = args.indexOf(n); return i < 0 ? null : args.splice(i, 2)[1]; };
  const bad = Number(opt('--schlecht') ?? 0), only = opt('--nur'), src = opt('--karte');
  const n = Number(args[0] ?? 4), level = args[1] ?? 'gottlos', every = Number(args[2] ?? 1), seed = Number(args[3] ?? 1);
  const map = await loadMap(src ? pathToFileURL(resolve(src)).href : undefined), world = new World(map.solids, map.water?.y), nav = loadNav(map, world, await NAVS[map.id]());
  if (!nav) throw new Error('Das vorberechnete Netz passt nicht zur Karte. Neu rechnen: node modules/bots/tools/bake.mjs');
  const rows = [], list = tricksOf(nav), t0 = performance.now();
  list.forEach((e, i) => {
    if (only !== null ? !String(only).split(',').includes(String(i)) : (i + seed) % every) return;
    const ends = {};
    for (let k = 0; k < n; k++) { const r = tryTrick({ map, world, nav, e, level: levelOf(level), seed: seed * 1009 + i * 31 + k * 7919 }); ends[r.end] = (ends[r.end] ?? 0) + 1; }
    rows.push({ e, i, n, ends });
  });
  report(rows, level);
  if (bad) for (const r of rows.map((r) => ({ ...r, q: (r.ends.daneben ?? 0) + (r.ends.wasser ?? 0) * 2 })).sort((a, b) => b.q - a.q).slice(0, bad)) console.log(`#${r.i}`, STYLE[r.e.style], JSON.stringify(r.ends), 'gerechnet', r.e.odds, `(${r.e.x}, ${nav.y[r.e.at].toFixed(1)}, ${r.e.z}) -> (${nav.X(r.e.to)}, ${nav.y[r.e.to].toFixed(1)}, ${nav.Z(r.e.to)})`);
  console.log(`${((performance.now() - t0) / 1000).toFixed(1)} s`);
}
