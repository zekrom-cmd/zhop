// Reisetest: Bots laufen ohne Gegner zufällige Strecken. Misst Tempo, Stürze ins Wasser, Hänger und Abbrüche.
// node modules/bots/test/travel.mjs [strecken pro stufe] [seed] [karte] [--schicht haken]      --schicht: mit diesen Regeln der Sonderschicht (js/sonder.js)
// node modules/bots/test/travel.mjs kanten [jede n-te=4] [karte]      jede normale Kante im Netz einzeln, nennt die, die auf fast allen Stufen haken
import { M, speedOf } from '../../../js/move.js';
import { createGame } from '../../../js/game.js';
import { createBus } from '../../../js/bus.js';
import { Bot } from '../bot.js';
import { createRng } from '../core.js';
import { DIFFICULTIES, skillFrom } from '../skill.js';
import { CLIMB, DROP, JUMP } from '../nav.js';
import { loadMap, navOf, worldOf } from './arena.mjs';

// Ein Bot, der nur Beine hat: Der Kopf sucht sich keine eigenen Ziele
function walker(level, env) {
  const bot = new Bot('x', { name: 'x', style: { want: [], near: 0.5, roam: 1 }, skill: skillFrom({ aim: level, move: level, sense: level }), level }, env);
  bot.brain.update = () => {};
  return bot;
}

export function travelTest({ map, nav, level, runs = 60, seed = 1, limit = 40, onRun, twist = null }) {
  const world = worldOf(map), rng = createRng(seed), bus = createBus(), game = createGame({ map, world, bus, rng: rng.next, rules: twist ? 'sonder' : 'ffa' });
  game.match.timed = false;
  const env = { map, world, nav, rng, weapons: [] };
  const R = { runs, ok: 0, water: 0, late: 0, time: 0, line: 0, dist: 0, stuck: 0, fail: 0, top: 0, live: 0, bad: [], ev: {} };
  bus.on('move', (e) => { R.ev[e.what] = (R.ev[e.what] ?? 0) + 1; });
  const f = game.add({ id: 'x', name: 'x', kind: 'bot' });
  if (twist) game.mode.apply(twist);
  for (let k = 0; k < runs; k++) {
    const pick = () => nav.nodes[nav.home[Math.floor(rng.next() * nav.home.length)]];
    let a = pick(), b = pick();
    for (let i = 0; i < 50 && Math.hypot(nav.X(a) - nav.X(b), nav.Z(a) - nav.Z(b)) < 30; i++) { a = pick(); b = pick(); }
    const bot = walker(level, env);
    game.spawn(f, { x: nav.X(a), y: nav.y[a] + 0.02, z: nav.Z(a), yaw: rng.range(-3, 3) });
    const t0 = game.time;
    let done = false, dist = 0;
    bot.me = f; bot.spawn(f, t0); bot.motor.goTo(f.s, b);
    while (game.time - t0 < limit && f.alive) {
      const x = f.s.x, z = f.s.z;
      const inp = bot.tick(M.tick, game.time + M.tick, f, [f], { at: () => false });
      game.tick(M.tick, new Map([['x', inp]]));
      dist += Math.hypot(f.s.x - x, f.s.z - z); R.top = Math.max(R.top, speedOf(f.s)); R.live += M.tick;
      if (f.alive && Math.hypot(f.s.x - nav.X(b), f.s.z - nav.Z(b)) < 2 && Math.abs(f.s.y - nav.y[b]) < 1) { done = true; break; }
      if (bot.motor.route.done) bot.motor.goTo(f.s, b);
    }
    const t = game.time - t0;
    R.dist += dist; R.stuck += bot.motor.stats.stuck; R.fail += bot.motor.stats.fail;
    if (done) { R.ok++; R.time += t; R.line += Math.hypot(nav.X(a) - nav.X(b), nav.Z(a) - nav.Z(b)); } else { if (!f.alive) R.water++; else R.late++; R.bad.push({ a, b, x: f.s.x, y: f.s.y, z: f.s.z }); }
    onRun?.({ a, b, t, done, bot });
  }
  return R;
}

// Jede Kante einer Art für sich: kurzer Anlauf, Ziel gleich dahinter. Findet Stellen, die eine zufällige Strecke nur selten trifft.
export function edgeTest({ map, nav, level, kind, every = 4, limit = 8, slow = 1.5 }) {
  const world = worldOf(map), R = { n: 0, water: 0, late: [] };
  const E = nav.edges.flat().filter((e) => e.kind === kind && (kind === JUMP || Math.abs(nav.y[e.from] - nav.y[e.to]) > 0.9));
  for (let k = 0; k < E.length; k += every) {
    const e = E[k], rng = createRng(k + 1), game = createGame({ map, world, bus: createBus(), rng: rng.next }), f = game.add({ id: 'x', name: 'x', kind: 'bot' });
    let a = e.from;
    for (let j = 0, d0 = rng.pick([0, 2, 4, 6]); j < 8; j++) a = [d0, d0 + 2, d0 + 6].map((d) => nav.nb[a * 8 + d % 8]).find((q) => q >= 0 && nav.drop[q] > 0) ?? a; // bis zu 4 m zurück, um Ecken herum
    const bot = walker(level, { map, world, nav, rng, weapons: [] }), near = (y) => Math.hypot(f.s.x - nav.X(e.to), f.s.z - nav.Z(e.to)) < 1.2 && Math.abs(f.s.y - nav.y[e.to]) < y;
    game.spawn(f, { x: nav.X(a), y: nav.y[a] + 0.02, z: nav.Z(a), yaw: rng.range(-3, 3) });
    bot.me = f; bot.spawn(f, 0); bot.motor.goTo(f.s, e.to);
    const plan = bot.motor.route.eta(a);
    while (game.time < limit && f.alive && !near(0.85)) {
      game.tick(M.tick, new Map([['x', bot.tick(M.tick, game.time + M.tick, f, [f], { at: () => false })]]));
      if (bot.motor.route.done) bot.motor.goTo(f.s, e.to);
    }
    R.n++;
    if (!f.alive) R.water++; else if (game.time - plan > slow) R.late.push({ a, from: e.from, to: e.to, t: game.time, plan });
  }
  R.late.sort((p, q) => q.t - q.plan - p.t + p.plan);
  return R;
}

const at = process.argv.indexOf('--schicht'), twist = at > 0 ? process.argv.splice(at, 2)[1].split(',') : null;
if (process.argv[1]?.endsWith('travel.mjs') && process.argv[2] === 'kanten') {
  const every = Number(process.argv[3] ?? 4), map = await loadMap(process.argv[4]), nav = await navOf(map), at = (c) => [nav.X(c), nav.y[c], nav.Z(c)].map((v) => v.toFixed(1)).join('/'), rows = [], bad = new Map();
  for (const [kind, name] of [[DROP, 'fallen'], [JUMP, 'springen'], [CLIMB, 'klettern']]) for (const d of DIFFICULTIES.slice(0, 4)) {
    const R = edgeTest({ map, nav, level: d.s, kind, every });
    rows.push({ art: name, stufe: d.id, kanten: R.n, 'über 1,5 s zu spät': `${R.late.length} (${(100 * R.late.length / R.n).toFixed(1)} %)`, wasser: R.water });
    for (const l of R.late) { const k = `${name} ${l.from} -> ${l.to}`, o = bad.get(k); if (o) o.n++; else bad.set(k, { n: 1, l }); }
  }
  console.table(rows);
  // Einmal daneben ist Pech, auf drei Stufen daneben ist die Stelle
  const list = [...bad].filter(([, o]) => o.n > 2).sort((p, q) => q[1].n - p[1].n);
  console.log(list.length ? 'Hakt auf mindestens drei von vier Stufen:' : 'Keine Kante hakt auf mehr als zwei Stufen.');
  for (const [k, { n, l }] of list) console.log(`  ${n}/4 ${k}  (${at(l.from)} nach ${at(l.to)}, Start ${l.a}), geplant ${l.plan.toFixed(1)} s, gebraucht ${l.t.toFixed(1)} s`);
} else if (process.argv[1]?.endsWith('travel.mjs')) {
  const runs = Number(process.argv[2] ?? 100), seed = Number(process.argv[3] ?? 1), map = await loadMap(process.argv[4]);
  const nav = await navOf(map), rows = [];
  for (const d of DIFFICULTIES) {
    const R = travelTest({ map, nav, level: d.s, runs, seed, twist });
    rows.push({ stufe: d.id, angekommen: `${R.ok}/${R.runs}`, wasser: R.water, 'zu spät': R.late, 'Luftlinie m/s': (R.line / R.time).toFixed(2), 'Tempo m/s': (R.dist / R.live).toFixed(2), max: R.top.toFixed(1), hänger: R.stuck, 'kante daneben': R.fail, hops: (R.ev.jump ?? 0) + (R.ev.perfect ?? 0), perfekt: R.ev.perfect ?? 0, tricks: (R.ev.walljump ?? 0) + (R.ev.wallrun ?? 0) + (R.ev.hook ?? 0), 'haken/min': +((R.ev.hook ?? 0) / R.live * 60).toFixed(1) });
  }
  console.table(rows);
}
