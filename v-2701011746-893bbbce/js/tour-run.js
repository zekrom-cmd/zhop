// Der Autopilot der Tagestour: fährt sie Abschnitt für Abschnitt mit echter Physik (js/move.js) und echten Regeln (js/game.js) ab.
// Er ist der Beweis, dass die Strecke zu schaffen ist, und sein Lauf ist der türkise Vorläufer. Vorbild: tools/school.mjs.
import { World } from './world.js';
import { createBus } from './bus.js';
import { createGame } from './game.js';
import { M, speedOf } from './move.js';
import { clamp, wrap } from './math.js';
import { newTape, pack } from './ghost.js';
import { PARTS, WATER, air, fallTime } from './tour-parts.js';
import * as logic from '../modules/weapons/logic.js';

const TOO_LONG = 13; // länger braucht kein Abschnitt, sonst hängt er fest

// map = { course, pads, killY }. Checkpoints und Körper dürfen von Abschnitt zu Abschnitt dazukommen
export function createRun(map, { human = null, log = null } = {}) {
  const world = new World([], WATER), bus = createBus(), G = createGame({ map, world, bus, weapons: logic, rng: () => 0.5 });
  const me = G.add({ id: 'me', name: 'Vorläufer', kind: 'me', skin: 0 }), inputs = new Map(), rows = [], marks = [], q = {}, A = { q, m: {}, i: null };
  let yaw = 0, pitch = -0.04, jumpT = -9, t0 = null, done = null, fell = false, n = 0, F = null;
  bus.on('course', (d) => { if (d.what === 'start') t0 = G.time; else if (d.what === 'checkpoint') marks.push(d.time); else if (d.what === 'fall') fell = true; else if (d.what === 'finish') done = d.time; });
  const tricks = {};
  bus.on('move', (d) => { tricks[d.what] = (tricks[d.what] ?? 0) + 1; log?.(`${(G.time - (t0 ?? G.time)).toFixed(2)} ${d.what} u ${q.u?.toFixed(1)} v ${q.v?.toFixed(1)} y ${me.s.y.toFixed(1)} Tempo ${speedOf(me.s).toFixed(1)}`); });

  /* ---------------------------------------------------- Augen und Finger */
  function sense() {
    const s = me.s, dx = s.x - F.x, dz = s.z - F.z;
    q.u = dx * F.ux + dz * F.uz; q.v = dx * F.rx + dz * F.rz; q.vu = s.vx * F.ux + s.vz * F.uz; q.vv = s.vx * F.rx + s.vz * F.rz;
    q.y = s.y; q.vy = s.vy; q.sp = speedOf(s); q.ground = s.ground; q.time = s.time; q.landT = s.landT; q.jumpWallT = s.jumpWallT; q.surf = s.surf; q.surfT = s.surfT; q.run = s.run; q.hook = s.hook;
  }
  const turn = (goal, k = 9, max = 7) => { yaw += clamp(wrap(goal - yaw) * k, -max, max) * M.tick; };
  const to = (u, v) => F.yaw(u - q.u, v - q.v), dir = () => Math.atan2(-me.s.vx, -me.s.vz);
  A.look = (u, v, k, max) => turn(to(u, v), k, max);
  A.face = (u, v, k, max) => turn(F.yaw(u, v), k, max);
  A.off = (u, v) => Math.abs(wrap(to(u, v) - yaw));
  A.nod = (goal, k = 8, max = 9) => { pitch += clamp((goal - pitch) * k, -max, max) * M.tick; };
  A.side = (s) => { A.i.r = s * F.s; };
  A.tap = () => { if (G.time - jumpT > 0.15) { A.i.jumpTap = A.i.jump = true; jumpT = G.time; } };
  A.hop = () => { if (me.s.ground) A.tap(); };
  // Nur A oder D, der Blick zieht gleichmäßig mit, die Bahn folgt (siehe tools/school.mjs)
  function strafe(heading, side, R) {
    const v = speedOf(me.s), rate = clamp(v / R - side * wrap(heading - dir()) * 7, 0, 3);
    A.i.f = 0; A.i.r = side; turn(dir() + side * Math.asin(clamp((M.strafeCap - rate * v * M.tick) / v, -1, 1)), 40);
  }
  // Von Insel zu Insel: springt, sobald die Landung auf einer liegt, sonst läuft er weiter bis zur Kante. S = [{ a0, a1, y, v }], a = Weg entlang der Bahn
  A.run = (S, way = null) => {
    const a = way ? way.a(q) : q.u, v = q.sp, i = A.i; i.f = 1;
    let j = 0; while (j + 1 < S.length && a > S[j].a1 + 0.45) j++;
    const here = S[j], bend = way?.bend(a) ?? 0, heading = way ? to(...way.pt(a + 4.6)) : 0;
    if (way) { if (bend && !q.ground && v > 8 && Math.abs(wrap(heading - dir())) < 0.6) strafe(heading, bend * F.s, way.R); else turn(heading, 10); } else {
      const land = a + v * (q.ground ? 0.7 : air(Math.max(-1.5, q.y - here.y)) * 0.5); let k = q.ground ? Math.min(j + 1, S.length - 1) : j; while (k + 1 < S.length && S[k].a1 < land - 0.5) k++;
      const T = S[k]; A.look(Math.max(a + 3, Math.min(T.a1, Math.max(T.a0 + 1, land))), T.v, 10);
    }
    if (!q.ground) return;
    const late = Math.abs(wrap((way ? heading : F.yaw()) - dir())) * 0.1; // so viel kostet das Drehen in der Luft
    for (let k = j; k < S.length && S[k].y - q.y < 1.4; k++) { const at = a + (v + 0.3) * Math.max(0, air(q.y - S[k].y) - late); if (at > S[k].a0 - 0.1 && at < S[k].a1 - (k === j ? 0.6 : 0)) { A.hop(); return; } }
    if (a > here.a1 + 0.15) A.hop();
  };

  // Kommt er zu schnell herein, bremst er in der Luft, damit er auf der Plattform landet und nicht dahinter
  function settle(i, y) {
    const s = me.s, t = fallTime(s.vy, s.y - y), out = Math.max(Math.abs(q.u + q.vu * t), Math.abs(q.v + q.vv * t));
    if (out < 4 || q.sp < 5) return;
    const f = -s.vx * Math.sin(yaw) - s.vz * Math.cos(yaw), r = s.vx * Math.cos(yaw) - s.vz * Math.sin(yaw);
    i.jump = i.jumpTap = false; i.f = Math.abs(f) > Math.abs(r) * 0.6 ? -Math.sign(f) : 0; i.r = Math.abs(r) > Math.abs(f) * 0.6 ? -Math.sign(r) : 0;
  }

  /* --------------------------------------------------------- Abschnitte */
  const R = { G, me, world, tricks, rows, marks, get time() { return done; } };
  const copy = (s) => ({ ...s, wall: s.wall && { ...s.wall }, lastWall: s.lastWall && { ...s.lastWall }, run: null, hook: null, lastRun: s.lastRun && { ...s.lastRun }, mantle: null });
  R.add = (solids) => { world.brushes = world.brushes.concat(solids); world._build(); };
  R.begin = () => { G.restart(0); yaw = me.yaw; pitch = -0.04; };
  const states = [];
  // Zurück an den Anfang von Abschnitt k, alles danach ist nie passiert
  R.rewind = (k) => {
    const w = states[k];
    me.s = copy(w.s); me.course = w.course && { ...w.course }; G.time = w.time; me.padT = w.padT; ({ yaw, pitch, jumpT, t0, n } = w); marks.length = w.marks; map.pads.length = w.pads; rows.length = w.rows; done = null;
    world.brushes = w.brushes; world._build();
  };
  // Einen Abschnitt fahren. solids und pads kommen dazu und verschwinden wieder, wenn es nicht klappt
  R.drive = (k, id, p, y, frame, solids, pads = []) => {
    states[k] = { s: copy(me.s), course: me.course && { ...me.course }, time: G.time, padT: me.padT, yaw, pitch, jumpT, t0, n, brushes: world.brushes, pads: map.pads.length, marks: marks.length, rows: rows.length };
    if (solids) R.add(solids);
    map.pads.push(...pads);
    F = frame; A.m = {}; fell = false; done = null;
    const go = PARTS[id].drive(p, y), T = newTape(), end = G.time + TOO_LONG; T.n = n;
    while (G.time < end && !fell && done === null && (me.course?.n ?? 0) <= k) {
      const i = A.i = { f: 0, r: 0, yaw, pitch, jump: false, jumpTap: false, slide: false, hook: false, hookTap: false, fire: false, fireTap: false, ads: false, reload: false, slot: 4 };
      sense(); go(A); if (me.s.ground || !k) A.m.down = true; else if (!A.m.down && !me.s.run) settle(i, y); human?.(i, q, G);
      i.yaw = yaw; i.pitch = pitch; inputs.set('me', i);
      G.tick(M.tick, inputs);
      if (t0 !== null && !fell) T.put(G.time - t0, me.s, yaw, pitch);
    }
    if (!fell && ((me.course?.n ?? 0) > k || done !== null)) { n = T.n; for (const v of T.rows) rows.push(v); return true; }
    R.why = `${id} ${fell ? 'Sturz' : 'hängt'} bei u ${q.u.toFixed(1)} v ${q.v.toFixed(1)} y ${q.y.toFixed(1)} Tempo ${q.sp.toFixed(1)}`;
    R.rewind(k);
    return false;
  };
  R.guide = () => pack({ time: done, marks: marks.slice(), D: Int16Array.from(rows), skin: 0, name: 'Vorläufer' });
  return R;
}
