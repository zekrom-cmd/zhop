// Misst die Beine genauer als travel.mjs: Ankommen, Tempo, Hänger, und wie ruhig der Blick läuft. Zeichnet auf Wunsch einzelne Strecken.
// node modules/bots/test/beine.mjs [strecken] [seed] [stufen] [--watch] [--heiss] [--bild datei.png --nur 3,17] [--schlecht 6] [--spur 1.2-3] [--neu]
//   --watch: Blick hängt an einem herumlaufenden Punkt (wie bei einem Gegner), die Beine bekommen free = false
//   --heiss: Er trägt die Heiße Kartoffel, läuft also schneller und bekommt in der Luft Schub wie boost() in js/modes.js
//   --neu: Netz frisch bauen statt das vorberechnete zu laden, also ohne die gesuchten Tricks
import { M, speedOf } from '../../../js/move.js';
import { POTATO } from '../../../js/modes.js';
import { createGame } from '../../../js/game.js';
import { createBus } from '../../../js/bus.js';
import { Bot } from '../bot.js';
import { buildNav, openNav } from '../nav.js';
import { NAVS } from '../baked/index.js';
import { createRng, wrap, yawTo } from '../core.js';
import { DIFFICULTIES, levelOf, skillFrom } from '../skill.js';
import { CARRY } from '../motor.js';
import { loadMap, worldOf } from './arena.mjs';

const DT = M.tick, DEG = 180 / Math.PI;
for (const k in CARRY) if (CARRY[k] !== POTATO[k]) throw new Error(`CARRY.${k} in motor.js passt nicht mehr zu POTATO in js/modes.js`);

export function legsTest({ map, nav, level, runs = 60, seed = 1, limit = 40, watch = false, keep = false, only = null, from = null, hot = false }) {
  const world = worldOf(map), rng = createRng(seed), bus = createBus(), game = createGame({ map, world, bus, rng: rng.next });
  game.match.timed = false;
  const env = { map, world, nav, rng, weapons: [] };
  const R = { runs: 0, ok: 0, water: 0, late: 0, time: 0, line: 0, dist: 0, live: 0, stuck: 0, fail: 0, links: 0, idle: 0, busy: 0, ticks: 0, worst: 0, bumps: 0, list: [], ev: {}, v: [],
    yaw: { air: 0, sw: 0, rate: 0, fast: 0, jerk: 0, jump: 0, spin: 0, foot: 0, keys: 0 } };
  let log = null;
  bus.on('move', (e) => { R.ev[e.what] = (R.ev[e.what] ?? 0) + 1; log?.ev.push([game.time, e.what, e.v]); });
  const f = game.add({ id: 'x', name: 'x', kind: 'bot' });
  for (let k = 0; k < runs; k++) {
    if (only && !only.includes(k)) continue;
    // Jede Strecke hat ihren eigenen Zufall, damit man sie einzeln wiederholen kann
    const rng = env.rng = createRng(seed * 7919 + k * 104729 + 1), pick = () => nav.nodes[nav.home[Math.floor(rng.next() * nav.home.length)]];
    let a = pick(), b = pick();
    for (let i = 0; i < 50 && Math.hypot(nav.X(a) - nav.X(b), nav.Z(a) - nav.Z(b)) < 30; i++) { a = pick(); b = pick(); }
    if (from) [a, b] = from;
    const bot = new Bot('x', { name: 'x', style: { want: [], near: 0.5, roam: 1 }, skill: skillFrom({ aim: level, move: level, sense: level }), level }, env);
    const yaw0 = rng.range(-3, 3);
    const eye = { x: 0, y: 0, z: 0 }, ph = rng.range(0, 6);
    bot.brain.update = (s, t) => { if (watch) { eye.x = s.x + Math.sin(t * 0.7 + ph) * 14; eye.y = s.y; eye.z = s.z + Math.cos(t * 0.9 + ph * 2) * 14; bot.watch = eye; } };
    game.spawn(f, { x: nav.X(a), y: nav.y[a] + 0.02, z: nav.Z(a), yaw: yaw0 });
    const t0 = game.time;
    log = { k, a, b, t0, ev: [], tr: keep || only ? [] : null };
    let done = false, dist = 0, w0 = 0, y0 = yaw0, side = 0, rx = f.s.x, ry = f.s.y, rz = f.s.z, rt = t0, idle = 0, spin = 0, knock = null, keys = 0;
    bot.me = f; bot.spawn(f, t0); bot.motor.goTo(f.s, b);
    const plan = bot.motor.route.time;
    while (game.time - t0 < limit && f.alive) {
      const s = f.s, x = s.x, z = s.z, vx = s.vx, vz = s.vz, air = !s.ground;
      const c0 = performance.now(), inp = bot.tick(DT, game.time + DT, f, [f], { at: () => false }), c1 = performance.now() - c0;
      R.busy += c1; R.ticks++; if (k > 3) R.worst = Math.max(R.worst, c1);
      game.tick(DT, new Map([['x', inp]]));
      if (hot) { const v = speedOf(s); s.speedMul = POTATO.legs; s.hookReady = Math.min(s.hookReady, s.time); if (v >= 5 && v < POTATO.top && !s.ground && (inp.f > 0 || inp.r)) { const k = Math.min(POTATO.top, v + POTATO.gas * DT) / v; s.vx *= k; s.vz *= k; } }
      const v = speedOf(s), d = Math.hypot(s.x - x, s.z - z), w = wrap(inp.yaw - y0) / DT;
      dist += d; R.live += DT; R.v.push(v);
      // Aufprall wie in tools/looks.mjs: über 5 m/s auf einen Schlag weg und nach 0,3 s nicht zurück, Hochziehen und Wandlauf zählen nicht
      if (Math.hypot(vx, vz) - v > 5 && !knock) knock = { v: Math.hypot(vx, vz), t: game.time };
      if (knock) { if (s.mantle || s.run) knock = null; else if (game.time - knock.t > 0.3) { if (v < 0.7 * knock.v) { R.bumps++; log.knock = [s.x, s.y, s.z]; } knock = null; } }
      // Blick: Seitenwechsel beim Air-Strafe, Tempo, Ruck
      const Y = R.yaw, sd = !s.ground && inp.f === 0 && inp.r ? inp.r : 0;
      if (sd) { Y.air += DT; if (side && sd !== side) Y.sw++; side = sd; } else if (s.ground) side = side; 
      Y.rate += Math.abs(w) * DT; if (Math.abs(w) > 7) Y.fast += DT; Y.jerk += Math.abs(w - w0); if (Math.abs(w - w0) > 4) Y.jump++;
      // Tastenwechsel beim Laufen am Boden
      if (s.ground && v > 6) { Y.foot += DT; if (inp.f * 3 + inp.r !== keys) Y.keys++; } keys = inp.f * 3 + inp.r;
      spin = spin * Math.exp(-DT / 1.2) + w * DT; if (Math.abs(spin) > 4.2) { Y.spin++; spin = 0; }
      w0 = w; y0 = inp.yaw;
      if (game.time - rt >= 1) { if (Math.hypot(s.x - rx, s.z - rz) + Math.abs(s.y - ry) < 1.2) { idle++; log.idle = [s.x, s.y, s.z, game.time - t0]; } rx = s.x; ry = s.y; rz = s.z; rt = game.time; }
      const m = bot.motor;
      log.tr?.push([game.time - t0, s.x, s.y, s.z, v, inp.yaw, yawTo(s.vx, s.vz), inp.f, inp.r, s.ground ? 1 : 0, m.phi, m.link?.kind ?? 0, inp.jumpTap ? 1 : 0, inp.slide ? 1 : 0, m.route.eta(m.cell)]);
      if (f.alive && Math.hypot(s.x - nav.X(b), s.z - nav.Z(b)) < 2 && Math.abs(s.y - nav.y[b]) < 1) { done = true; break; }
      if (bot.motor.route.done) bot.motor.goTo(s, b);
    }
    const t = game.time - t0, line = Math.hypot(nav.X(a) - nav.X(b), nav.Z(a) - nav.Z(b)), st = bot.motor.stats;
    R.runs++; R.dist += dist; R.stuck += st.stuck; R.fail += st.fail; R.links += st.links; R.idle += idle;
    if (done) { R.ok++; R.time += t; R.line += line; } else if (!f.alive) R.water++; else R.late++;
    Object.assign(log, { t, done, alive: f.alive, dist, line, plan, idle, stuck: st.stuck, fail: st.fail, x: f.s.x, y: f.s.y, z: f.s.z, score: (done ? 0 : 100) + idle * 5 + t / plan });
    R.list.push(log);
  }
  return R;
}

export function row(R, id) {
  const Y = R.yaw, v = R.v.sort((a, b) => a - b), q = (p) => v[Math.min(v.length - 1, Math.floor(v.length * p))].toFixed(1);
  return {
    stufe: id, da: `${R.ok}/${R.runs}`, wasser: R.water, spät: R.late, 'Luftl.': +(R.line / R.time).toFixed(2), Tempo: +(R.dist / R.live).toFixed(2), 'v50/95/max': `${q(0.5)} ${q(0.95)} ${q(1)}`,
    steht: R.idle, hänger: R.stuck, kanten: `${R.links - R.fail}/${R.links}`, prall: +(R.bumps / R.live * 60).toFixed(1), 'hops/s': +(((R.ev.jump ?? 0) + (R.ev.perfect ?? 0)) / R.live).toFixed(2), perfekt: +((R.ev.perfect ?? 0) / Math.max(1, (R.ev.jump ?? 0) + (R.ev.perfect ?? 0))).toFixed(2), 'slide/s': +((R.ev.slide ?? 0) / R.live).toFixed(2),
    'wechsel/s': +(Y.sw / (Y.air || 1)).toFixed(1), 'tasten/s': +(Y.keys / (Y.foot || 1)).toFixed(1), 'blick°/s': Math.round(Y.rate / R.live * DEG), '>400°': `${(100 * Y.fast / R.live).toFixed(1)}%`, 'ruck': +(Y.jerk / R.live).toFixed(0), sprung: Y.jump, kreisel: Y.spin, µs: +(R.busy / R.ticks * 1000).toFixed(1), max: +R.worst.toFixed(2),
  };
}

if (process.argv[1]?.endsWith('beine.mjs')) {
  const args = process.argv.slice(2), opt = (n) => { const i = args.indexOf(n); if (i < 0) return null; const v = args.splice(i, n === '--watch' || n === '--heiss' ? 1 : 2); return v[1] ?? true; };
  const watch = !!opt('--watch'), hot = !!opt('--heiss'), bild = opt('--bild'), nur = opt('--nur'), bad = Number(opt('--schlecht') ?? 0), karte = opt('--karte'), von = opt('--von'), spur = opt('--spur'), neu = args.includes('--neu') && args.splice(args.indexOf('--neu'), 1);
  const runs = Number(args[0] ?? 100), seed = Number(args[1] ?? 1), levels = (args[2] ?? DIFFICULTIES.map((d) => d.id).join(',')).split(',');
  const map = await loadMap(karte ?? undefined), world = worldOf(map), rows = [];
  const nav = neu || !NAVS[map.id] ? buildNav(map, world) : openNav(map, world, await NAVS[map.id]());
  for (const id of levels) {
    const R = legsTest({ map, nav, level: levelOf(Number.isNaN(Number(id)) ? id : Number(id)), runs, seed, watch, hot, keep: !!bild || !!spur, only: nur ? nur.split(',').map(Number) : null, from: von ? von.split(',').map(Number) : null });
    rows.push(row(R, id));
    if (bad) for (const l of R.list.filter((l) => !l.done || l.idle || l.t > l.plan * 2).sort((a, b) => b.score - a.score).slice(0, bad)) {
      console.log(id, `#${l.k}`, l.done ? 'da' : l.alive ? 'SPÄT' : 'WASSER', `${l.a},${l.b}`, `t ${l.t.toFixed(1)} plan ${l.plan.toFixed(1)}`, `steht ${l.idle} hänger ${l.stuck} fehl ${l.fail}`, `Ende ${l.x.toFixed(1)} ${l.y.toFixed(1)} ${l.z.toFixed(1)}`, l.idle ? `stand bei ${l.idle.length ?? ''}` : '', l.ev.slice(-6).map((e) => e[1]).join(' '));
    }
    if (spur) for (const l of R.list) {
      const [t0, t1] = String(spur).split('-').map(Number), KIND = ['', 'drop', 'climb', 'jump', 'pad', 'trick'];
      let e = 0;
      l.tr.forEach((q, i) => {
        while (e < l.ev.length && l.ev[e][0] - (l.t0 ?? 0) <= q[0]) { if (q[0] >= t0 && q[0] <= t1) console.log('   ', l.ev[e][1], typeof l.ev[e][2] === 'number' ? l.ev[e][2].toFixed(1) : ''); e++; }
        if (q[0] >= t0 && q[0] <= t1 && i % 8 === 0) console.log(q[0].toFixed(2), 'pos', q[1].toFixed(1), q[2].toFixed(2), q[3].toFixed(1), 'v', q[4].toFixed(1), 'yaw', (q[5] * DEG).toFixed(0), 'flug', (q[6] * DEG).toFixed(0), 'ziel', (q[10] * DEG).toFixed(0), 'tasten', q[7], q[8], q[9] ? 'boden' : 'luft', KIND[q[11]], q[12] ? 'TAP' : '', q[13] ? 'slide' : '', 'eta', q[14].toFixed(2));
      });
    }
    if (bild) {
      const { drawNav } = await import('../tools/draw.mjs');
      const { C, X, Z } = drawNav(nav, 14, { edges: false });
      for (const l of R.list) {
        let p = null;
        for (const q of l.tr) {
          const c = Math.min(1, q[4] / 22), col = q[11] ? [255, 120, 255] : q[9] ? [255, 220 * (1 - c), 60] : [80 + 175 * c, 200, 255 * (1 - c)];
          if (p) C.line(X(p[1]), Z(p[3]), X(q[1]), Z(q[3]), col, 1, 2);
          if (q[12]) C.disc(X(q[1]), Z(q[3]), 3, [255, 255, 255]);
          p = q;
        }
        C.disc(X(nav.X(l.a)), Z(nav.Z(l.a)), 5, [90, 255, 90]); C.disc(X(nav.X(l.b)), Z(nav.Z(l.b)), 6, [255, 60, 60]);
      }
      C.save(bild);
    }
  }
  console.table(rows);
}
