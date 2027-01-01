// Duell-Labor: zwei Bots gleicher Stufe, viele kurze Kämpfe an zufälligen Stellen mit freier Sicht. Misst, was Beinarbeit und Kopf wirklich bringen.
// node modules/bots/test/duell.mjs [duelle] [stufen] [A gegen B, z. B. neu:neu-alt:alt = Kopf:Beine] [seed] [stil]
import { M, speedOf } from '../../../js/move.js';
import { createRng } from '../core.js';
import { createArena, loadMap, navOf } from './arena.mjs';
import { levelOf, setLevel } from '../skill.js';
import { Brain } from '../brain.js';
import { Fight } from '../fight.js';
import { Brain as AltBrain } from './alt/brain.js';
import { Fight as AltFight } from './alt/fight.js';

export const KOPF = {}, BEINE = {}; // eigene Varianten zum Vergleichen: KOPF.x = class extends Brain { ... }, dann 'x:neu', mit BEINE.y 'neu:y'
export function equip(b, spec) { // 'neu:alt' = neuer Kopf, alte Beine. 'neu:neu,strafe=1,hop=0' überschreibt Charakterwerte, 'kann.move=0.9' nur dieses Können (aim, move, sense)
  const [kind, ...all] = spec.split(','), [k, f] = kind.split(':'), set = all.filter((x) => !x.startsWith('kann.'));
  for (const x of all) if (x.startsWith('kann.')) { const [n, v] = x.slice(5).split('='); b.skill.off = { ...b.skill.off, [n]: Number(v) - levelOf(b.level) }; setLevel(b.skill, levelOf(b.level)); }
  if ((k !== 'neu' && k !== 'alt' && !KOPF[k]) || (f !== 'neu' && f !== 'alt' && !BEINE[f])) throw new Error(`Variante ${kind} gibt es nicht`);
  b.fight = f === 'alt' ? new AltFight(b) : new (BEINE[f] ?? Fight)(b);
  b.brain = k === 'alt' ? new AltBrain(b) : new (KOPF[k] ?? Brain)(b);
  // move.x wird festgehalten, sonst schreibt die Tagesform (skill.js) darüber
  if (set.length) { const P = { ...b.fight.P }; for (const x of set) { const [n, v] = x.split('='); if (n.startsWith('move.')) Object.defineProperty(b.skill.move, n.slice(5), { get: () => Number(v), set() {}, enumerable: true, configurable: true }); else P[n] = Number(v); } b.fight.P = P; if (k !== 'alt') b.brain.P = P; }
  // Der alte Kopf kennt die Zusätze der neuen Beine nicht und umgekehrt
  if (f === 'alt') { b.fight.track = () => {}; b.fight.peeking = false; b.fight.stuckT = -9; }
  if (k === 'alt' && f !== 'alt') { const u = b.brain.update.bind(b.brain); b.brain.update = (s, t) => { b.fight.track(s, t); u(s, t); }; }
}

export function duels({ map, nav, level, kinds, n = 400, seed = 1, near = 8, far = 34, limit = 10, styles, onTick }) {
  const A = createArena({ map, nav, seed, levels: [level, level], styles }), rng = createRng(seed * 7 + 3), W = A.world, G = A.game, [f, g] = A.fighters;
  const R = { a: 0, b: 0, none: 0, wet: [0, 0], time: 0, hp: 0, speed: [0, 0], live: 0, dmg: [0, 0] };
  // Gleiches Können für beide: ohne gewürfelte Persönlichkeit und mit demselben Platz in der Mischung
  [f, g].forEach((x, i) => {
    const b = A.bots.bots.get(x.id), y = b.style;
    b.care.rung = 0; b.level = levelOf(level); b.skill.off = { aim: y.aim, move: y.move, sense: y.sense }; setLevel(b.skill, b.level);
    equip(b, kinds[i]);
  });
  let dead = null;
  A.bus.on('kill', (e) => { dead ??= e; });
  A.bus.on('hurt', (e) => { if (e.from !== e.to) R.dmg[e.from === f.id ? 0 : 1] += e.dmg; });
  for (let k = 0; k < n; k++) {
    let p, q;
    for (let i = 0; i < 400; i++) {
      p = nav.nodes[nav.home[Math.floor(rng.next() * nav.home.length)]]; q = nav.nodes[nav.home[Math.floor(rng.next() * nav.home.length)]];
      const d = Math.hypot(nav.X(p) - nav.X(q), nav.Z(p) - nav.Z(q));
      if (d > near && d < far && Math.abs(nav.y[p] - nav.y[q]) < 5 && W.sees(nav.X(p), nav.y[p] + 1.6, nav.Z(p), nav.X(q), nav.y[q] + 1.4, nav.Z(q))) break;
    }
    const put = (x, c, o) => { const yaw = Math.atan2(-(nav.X(o) - nav.X(c)), -(nav.Z(o) - nav.Z(c))) + rng.range(-0.5, 0.5); G.spawn(x, { x: nav.X(c), y: nav.y[c] + 0.02, z: nav.Z(c), yaw }); x.yaw = yaw; x.protect = 0; x.hitT = -99; A.bots.bots.get(x.id).live = false; };
    if (k & 1) { put(f, p, q); put(g, q, p); } else { put(f, q, p); put(g, p, q); }
    // Beide haben sich gerade gesehen, die Reaktionszeit läuft
    A.step();
    for (const [x, o] of [[f, g], [g, f]]) { const b = A.bots.bots.get(x.id), c = b.senses.get(o); c.vis = c.spotted = c.body = c.head = true; c.aware = 1; c.since = c.lastT = A.time; c.x = o.s.x; c.y = o.s.y; c.z = o.s.z; c.sure = true; c.err = 0; c.reactT = A.time + b.rng.logNormal(b.skill.aim.reaction, b.skill.aim.reactionVar); b.brain.thinkT = 0; }
    const t0 = A.time;
    dead = null;
    while (!dead && A.time - t0 < limit) { A.step(); R.speed[0] += speedOf(f.s); R.speed[1] += speedOf(g.s); R.live++; onTick?.(A, f, g, k); }
    R.time += A.time - t0;
    if (!dead) R.none++;
    else { const lose = dead.to === f.id ? 1 : 0; if (dead.slot < 0 && !dead.from) R.wet[lose ? 0 : 1]++; else { if (lose) R.b++; else R.a++; R.hp += lose ? -g.hp : f.hp; } }
  }
  return R;
}

if (process.argv[1]?.endsWith('duell.mjs')) {
  const n = Number(process.argv[2] ?? 400), levels = (process.argv[3] ?? 'chillig,normal,schwitzer,gottlos').split(','), kinds = (process.argv[4] ?? 'neu:neu-alt:alt').split('-'), seed = Number(process.argv[5] ?? 1), style = process.argv[6];
  const map = await loadMap(), nav = await navOf(map), rows = {};
  for (const level of levels) {
    // Stile jede 40 Duelle neu würfeln, für beide gleich, damit der Charakter nichts verzerrt
    const S = { a: 0, b: 0, none: 0, wa: 0, wb: 0, time: 0, va: 0, vb: 0, live: 0, da: 0, db: 0 }, ids = style ? [style] : ['allrounder', 'rusher', 'hopper', 'jaeger', 'taktiker', 'feuerwerker'];
    let i = 0;
    for (const id of ids) {
      const R = duels({ map, nav, level, kinds, n: Math.ceil(n / ids.length), seed: seed + 100 * i++, styles: [id, id] });
      S.a += R.a; S.b += R.b; S.none += R.none; S.wa += R.wet[0]; S.wb += R.wet[1]; S.time += R.time; S.va += R.speed[0]; S.vb += R.speed[1]; S.live += R.live; S.da += R.dmg[0]; S.db += R.dmg[1];
    }
    const N = S.a + S.b, p = S.a / N;
    rows[level] = { [`${kinds[0]} gewinnt`]: `${(100 * p).toFixed(1)}% ±${(196 * Math.sqrt(p * (1 - p) / N)).toFixed(1)}`, siege: `${S.a}:${S.b}`, offen: S.none, wasser: `${S.wa}:${S.wb}`, 'Dauer s': (S.time / n).toFixed(2), 'm/s': `${(S.va / S.live).toFixed(1)} : ${(S.vb / S.live).toFixed(1)}`, schaden: (S.da / S.db).toFixed(2) };
  }
  console.log(`${kinds[0]} gegen ${kinds[1]}${style ? ` (${style})` : ''}`);
  console.table(rows);
}
