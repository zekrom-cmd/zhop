// Prüft das Movement in kleinen Testwelten. Start: node test/move.test.mjs
import { World, makeBrush } from '../js/world.js';
import { M, newState, step, speedOf } from '../js/move.js';
import { createView } from '../js/view.js';

const DT = M.tick;
export function box(x0, y0, z0, x1, y1, z1, p) {
  const v = [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]];
  return makeBrush(v, [[0, 1, 2, 3], [7, 6, 5, 4], [0, 4, 5, 1], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 4, 0]], p);
}
// Rampe steigt Richtung -z von y0 auf y1
function ramp(x0, x1, z0, z1, y0, y1, below = -1) {
  const v = [[x0, below, z0], [x1, below, z0], [x1, below, z1], [x0, below, z1], [x0, y1, z0], [x1, y1, z0], [x1, y0, z1], [x0, y0, z1]];
  return makeBrush(v, [[0, 1, 2, 3], [7, 6, 5, 4], [0, 4, 5, 1], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 4, 0]]);
}
const floor = box(-500, -1, -500, 500, 0, 500);
const inp = (o) => ({ f: 0, r: 0, yaw: 0, pitch: 0, jump: false, jumpTap: false, slide: false, hook: false, hookTap: false, ...o });

let bad = 0;
const ok = (name, cond, info = '') => { console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}  ${info}`); if (!cond) bad++; };
const run = (s, W, secs, fn, log = []) => {
  for (let i = 0; i < secs / DT; i++) { step(s, inp(fn(i * DT, s) || {}), DT, W, (e, v) => log.push([e, v, s.time])); if (!Number.isFinite(s.x + s.y + s.z + s.vx)) throw new Error('NaN'); }
  return log;
};
const f1 = (x) => x.toFixed(2);

{ // Laufen
  const W = new World([floor]), s = newState(0, 0.1, 0);
  run(s, W, 0.35, () => ({ f: 1 }));
  ok('nach 0,35 s fast volles Tempo', speedOf(s) > M.run * 0.9, f1(speedOf(s)));
  run(s, W, 1, () => ({ f: 1 }));
  ok('Lauftempo', Math.abs(speedOf(s) - M.run) < 0.2, f1(speedOf(s)));
  run(s, W, 0.5, () => ({}));
  ok('bremst schnell', speedOf(s) < 0.3, f1(speedOf(s)));
}
{ // Sprunghöhe und Flugzeit
  const W = new World([floor]), s = newState(0, 0.01, 0);
  run(s, W, 0.1, () => ({}));
  let top = 0; const log = run(s, W, 1, (t) => { top = Math.max(top, s.y); return { jumpTap: t === 0 }; });
  const land = log.filter((e) => e[0] === 'land').at(-1), j = log.find((e) => e[0] === 'jump');
  ok('Sprunghöhe', top > 1.4 && top < 1.6, f1(top) + ' m, Flugzeit ' + f1(land[2] - j[2]));
}
{ // Leertaste halten: Tempo bleibt
  const W = new World([floor]), s = newState(0, 0.1, 0);
  run(s, W, 1, () => ({ f: 1 }));
  const a = speedOf(s);
  const log = run(s, W, 6, () => ({ f: 1, jump: true }));
  ok('Halten verliert kein Tempo', speedOf(s) >= a - 0.05, `${f1(a)} -> ${f1(speedOf(s))}, ${log.filter((e) => e[0] === 'jump').length} Hops`);
}
function perfectBot(W, s, secs, omega = 0, sync = 1) {
  // Tippt genau zur Landung. omega: so schnell (rad/s) zieht die Hand die Maus mit, im Wechsel links/rechts.
  let yaw = Math.atan2(-s.vx, -s.vz), side = 1, last = 0;
  const log = [];
  for (let i = 0; i < secs / DT; i++) {
    const H = W.box(s.x, s.y, s.z, 0, -0.35, 0, M.r, s.h);
    const near = !s.ground && s.vy < 0 && H.t < 1 && H.t * 0.35 / -s.vy < 0.03;
    const tap = (near && s.time - last > 0.3) || (s.ground && s.time - s.landT > 0.05);
    if (tap) { last = s.time; side = -side; yaw = Math.atan2(-s.vx, -s.vz); }
    let o = { f: 1, yaw, jumpTap: tap };
    if (omega && !s.ground) {
      yaw += side * omega * DT;
      o = { r: (i % 100) < sync * 100 ? -side : side, yaw, jumpTap: tap };
    }
    step(s, inp(o), DT, W, (e, v) => log.push([e, v, s.time]));
  }
  return log;
}
{
  const W = new World([floor]), s = newState(0, 0.1, 0);
  run(s, W, 1, () => ({ f: 1 }));
  const log = perfectBot(W, s, 7, false);
  const p = log.filter((e) => e[0] === 'perfect').length;
  ok('10 perfekte Hops geben Tempo', p >= 9 && speedOf(s) > M.run + 3, `${p} perfekt, ${f1(speedOf(s))} m/s`);
}
for (const [omega, sync] of [[1, 1], [2, 1], [3, 1], [4.5, 1], [2, 0.8], [9, 1]]) {
  const W = new World([floor]), s = newState(0, 0.1, 0);
  run(s, W, 1, () => ({ f: 1 }));
  const marks = [];
  for (let k = 0; k < 5; k++) { perfectBot(W, s, 2, omega, sync); marks.push(f1(speedOf(s))); }
  const good = omega > 5 ? speedOf(s) < 20 : speedOf(s) > 13 && speedOf(s) < 40;
  ok(`Air-Strafe ${Math.round(omega * 57.3)} Grad/s, Sync ${sync * 100} %`, good, 'alle 2 s: ' + marks.join(' '));
}
{ // Wer nur W hält und die Maus dreht, fliegt eine Kurve ohne Verlust
  const W = new World([floor]), s = newState(0, 0.1, 0);
  run(s, W, 1, () => ({ f: 1 }));
  s.vz = -16; let yaw = 0;
  run(s, W, 0.7, (t) => { yaw = Math.min(Math.PI / 2, t * 3.2); return { f: 1, jump: true, yaw }; });
  const dir = Math.atan2(-s.vx, -s.vz);
  ok('90 Grad Kurve in der Luft', speedOf(s) > 15.5 && Math.abs(dir - yaw) < 0.35, `${f1(speedOf(s))} m/s, Winkel ${f1(dir)} von ${f1(yaw)}`);
}
{ // Slide
  const W = new World([floor]), s = newState(0, 0.1, 0);
  run(s, W, 1, () => ({ f: 1 }));
  run(s, W, 0.05, () => ({ f: 1, slide: true }));
  const a = speedOf(s);
  run(s, W, 1, () => ({ f: 1, slide: true }));
  ok('Slide gibt Schub und hält', a > 12.5 && speedOf(s) > 6.5, `${f1(a)} -> ${f1(speedOf(s))}`);
}
{ // Slide bergab
  const W = new World([ramp(-5, 5, -40, 0, 0, 16), box(-50, -1, 0, 50, 0, 100), box(-5, 0, -60, 5, 16, -40)]);
  const s = newState(0, 16.1, -45);
  run(s, W, 0.8, () => ({ f: -1 }));
  let top = 0;
  run(s, W, 2.2, () => { top = Math.max(top, speedOf(s)); return { f: -1, slide: true }; });
  ok('Hang macht schnell', top > 17, f1(top));
}
{ // Walljump frontal: Tempo bleibt
  const W = new World([floor, box(-50, 0, -31, 50, 12, -30)]), s = newState(0, 0.1, 0);
  run(s, W, 1, () => ({ f: 1 }));
  s.vz = -17;
  let hit = -1, back = 0;
  const log = run(s, W, 2.2, (t) => {
    if (s.time - s.jumpWallT < 0.3) back = s.vz;
    if (hit < 0 && s.time - s.bumpT < 0.01) hit = t;
    return { f: 1, jump: t < 0.02 || (hit < 0), jumpTap: hit >= 0 && Math.abs(t - hit - 0.08) < DT / 2 };
  });
  const w = log.find((e) => e[0] === 'walljump');
  ok('Walljump frontal behält Tempo', w && back > 13, `0,3 s nach der Wand ${f1(back)} m/s, W gehalten`);
}
{ // Zwei Wände hochspringen
  const W = new World([floor, box(-2.2, 0, -50, -1.6, 40, 50), box(1.6, 0, -50, 2.2, 40, 50)]), s = newState(0, 0.1, 0);
  let top = 0, side = 1;
  run(s, W, 6, (t) => {
    top = Math.max(top, s.y);
    const tap = t < 0.01 || (s.time - s.jumpWallT > 0.22 && s.time - s.bumpT < 0.05);
    return { f: 0, r: s.vx >= 0 ? 1 : -1, jumpTap: tap };
  });
  ok('Schacht aus zwei Wänden hoch', top > 12, f1(top) + ' m');
}
{ // Eine Wand allein reicht nicht
  const W = new World([floor, box(1.6, 0, -50, 2.2, 40, 50)]), s = newState(1, 0.1, 0);
  let top = 0;
  run(s, W, 6, (t) => { top = Math.max(top, s.y); return { r: 1, jumpTap: (Math.round(t / DT) % 32) === 0 }; });
  ok('Eine Wand reicht nicht endlos', top < 9, f1(top) + ' m');
}
{ // Wallrun
  const W = new World([floor, box(1.6, 0, -200, 2.2, 10, 50)]), s = newState(1.0, 0.1, 0);
  run(s, W, 0.8, () => ({ f: 1 }));
  let t0 = null, t1 = null, ys = [], z0 = 0, z1 = 0;
  run(s, W, 2.6, (t) => {
    if (s.run) { if (t0 === null) { t0 = t; z0 = s.z; } t1 = t; z1 = s.z; ys.push(s.y); }
    return { f: 1, yaw: -0.05, jumpTap: t === 0 };
  });
  ok('Wallrun trägt über eine Sekunde', t1 - t0 > 1.2, `${f1((t1 ?? 0) - (t0 ?? 0))} s, ${f1(z0 - z1)} m weit, Höhe ${f1(ys[0])} -> max ${f1(Math.max(...ys))} -> ${f1(ys.at(-1))}`);
}
{ // Kante: ein Container (2,6 m) ist aus dem Lauf zu schaffen
  const W = new World([floor, box(-6, 0, -20, 6, 2.6, -8)]), s = newState(0, 0.1, 0);
  let jumpedAt = null;
  const log = run(s, W, 2.2, () => { const j = s.ground && s.z < -5.4 && s.z > -7.5; return { f: 1, jumpTap: j, yaw: 0 }; });
  ok('Container hochziehen', s.y > 2.55, `y ${f1(s.y)}, ${f1(speedOf(s))} m/s, ${log.map((e) => e[0]).join(' ')}`);
}
{ // Treppen und Bordsteine kosten kein Tempo
  const W = new World([floor, ...Array.from({ length: 8 }, (_, i) => box(-5, 0, -40, 5, 0.3 * (i + 1), -8 - i * 0.8))]), s = newState(0, 0.1, 0);
  let min = 99;
  run(s, W, 1.8, (t) => { if (t > 0.6) min = Math.min(min, speedOf(s)); return { f: 1 }; });
  ok('Treppe bremst nicht', min > 9 && s.y > 2.3, `min ${f1(min)}, y ${f1(s.y)}`);
}
{ // Haken
  const W = new World([floor, box(-3, 14, -34, 3, 18, -28)]), s = newState(0, 0.1, 0);
  let top = 0;
  const log = run(s, W, 1.6, (t) => { top = Math.max(top, s.y); return { f: 1, pitch: Math.atan2(14, 28), hook: t > 0.05, hookTap: Math.abs(t - 0.06) < DT / 2 }; });
  ok('Haken zieht hoch', top > 6 && log.some((e) => e[0] === 'hook'), `y ${f1(top)}, v ${f1(speedOf(s))}`);
}
{ // Übers Wasser flitschen
  const quay = box(-500, -9, -500, 500, 0, 0), skips = (v, fn) => {
    const W = new World([box(-500, -90, -500, 500, -80, 500)], -2.2), s = newState(0, 0, 0); s.vz = -v;
    const log = run(s, W, 9, (t) => fn(t, s)); return [log.filter((e) => e[0] === 'skim').length, s];
  };
  const [held] = skips(15, () => ({ f: 1, jump: true })), [slow] = skips(7.5, () => ({ jump: true })), [none] = skips(15, () => ({ f: 1 }));
  let was = 0; const [good] = skips(15, (t, s) => { const j = s.vy < 0 && s.y < -1.85 && was >= -1.85; was = s.y; return { f: 1, jumpTap: j }; });
  ok('Flitschen: Taste halten reicht ein paar Mal', held === M.skimMax, `${held} Aufsetzer`);
  ok('Flitschen: perfekt getroffen geht es weit', good >= 12, `${good} Aufsetzer`);
  ok('Flitschen: zu langsam oder ohne Leertaste gehst du unter', slow === 0 && none === 0, `${slow}, ${none}`);
  const W = new World([quay], -2.2), s = newState(0, -0.5, 7); s.vz = -10;
  run(s, W, 1.6, () => ({ f: 1, jump: true }));
  ok('Vom Wasser wieder auf den Kai', s.y > -0.1 && s.z < -1, `y ${f1(s.y)}, z ${f1(s.z)}`);
}
{ // Zufallstest: nie steckenbleiben, nie durch Wände
  const rnd = (() => { let a = 7; return () => ((a = (a * 16807) % 2147483647) / 2147483647); })();
  const B = [floor, box(-41, 0, -41, -40, 30, 41), box(40, 0, -41, 41, 30, 41), box(-41, 0, -41, 41, 30, -40), box(-41, 0, 40, 41, 30, 41), box(-41, 30, -41, 41, 31, 41)];
  for (let i = 0; i < 90; i++) {
    const x = rnd() * 70 - 35, z = rnd() * 70 - 35, w = 1 + rnd() * 6, d = 1 + rnd() * 6, h = 0.3 + rnd() * 6;
    if (i % 3 === 0) B.push(ramp(x, x + w, z, z + d, 0, h, -0.5));
    else {
      const a = rnd() * 3, c = Math.cos(a), n = Math.sin(a), y = rnd() < 0.3 ? rnd() * 5 : 0;
      const p = [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]].map(([u, v]) => [x + u * c - v * n, z + u * n + v * c]);
      const v = [...p.map(([u, q]) => [u, y, q]), ...p.map(([u, q]) => [u, y + h, q])];
      B.push(makeBrush(v, [[0, 1, 2, 3], [7, 6, 5, 4], [0, 4, 5, 1], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 4, 0]]));
    }
  }
  const W = new World(B);
  let stuck = 0, escaped = 0, top = 0, inside = 0, still = 0, ticks = 0;
  const t0 = performance.now();
  for (let k = 0; k < 40; k++) {
    const s = newState(rnd() * 60 - 30, 14, rnd() * 60 - 30);
    let o = {}, yaw = rnd() * 6, lx = s.x, lz = s.z;
    for (let i = 0; i < 20 / DT; i++) {
      ticks++;
      if (i % 40 === 0) { yaw += (rnd() - 0.5) * 3; o = { f: rnd() < 0.8 ? 1 : 0, r: Math.floor(rnd() * 3) - 1, jump: rnd() < 0.5, slide: rnd() < 0.2, pitch: rnd() - 0.3, hook: rnd() < 0.3 }; }
      step(s, inp({ ...o, yaw, jumpTap: rnd() < 0.02, hookTap: o.hook && i % 40 === 0 }), DT, W);
      top = Math.max(top, speedOf(s));
      if (Math.abs(s.x) > 40.5 || Math.abs(s.z) > 40.5 || s.y < -0.5 || s.y > 30) escaped++;
      if (W.solid(s.x, s.y + 0.02, s.z, M.r - 0.02, s.h - 0.04)) inside++;
      if (i % 384 === 383) { if (Math.hypot(s.x - lx, s.z - lz) < 0.25 && o.f && !s.sliding) still++; lx = s.x; lz = s.z; }
    }
  }
  const ms = performance.now() - t0;
  ok('Zufallstest: niemand entkommt', escaped === 0, `${escaped}`);
  ok('Zufallstest: niemand steckt in Körpern', inside < 20, `${inside} von ${ticks} Ticks`);
  console.log(`     still ${still}, Topspeed ${f1(top)}, ${f1(ms / ticks * 1000)} µs pro Tick`);
}
{ // Surfen: steiles Satteldach entlang x, Fahrt nach +x auf der Seite mit z < 0
  const deg = 52, k = 1 / Math.tan(deg * Math.PI / 180), h = 12, base = -3, w = (h - base) * k;
  const roof = (x0, x1) => makeBrush([[x0, base, -w], [x0, base, w], [x0, h, 0], [x1, base, -w], [x1, base, w], [x1, h, 0]], [[0, 1, 2], [5, 4, 3], [0, 2, 5, 3], [1, 4, 5, 2], [0, 3, 4, 1]]);
  const start = () => { const s = newState(0, 7, -(h - 7) * k - 0.75); s.vx = 12; s.vy = -4; s.leftT = -1; return s; };
  const east = -Math.PI / 2, W = new World([roof(-10, 200)]);
  let s = start(), log = run(s, W, 2, () => ({ r: 1, yaw: east }));
  ok('Surfen: zur Schräge lenken hält Höhe und Tempo', s.y > 6 && speedOf(s) > 12 && log.some((e) => e[0] === 'surf'), `Höhe ${f1(s.y)}, ${f1(speedOf(s))} m/s`);
  s = start(); run(s, W, 1.2, () => ({ r: 1, yaw: east + 0.26 }));
  ok('Surfen: Blick leicht weg gibt Tempo', speedOf(s) > 17 && s.y < 5.5, `Höhe ${f1(s.y)}, ${f1(speedOf(s))} m/s`);
  run(s, W, 0.6, () => ({ r: 1, yaw: east - 0.3 }));
  const low = s.y; run(s, W, 0.5, () => ({ r: 1, yaw: east - 0.3 }));
  ok('Surfen: mit Tempo wieder hoch', s.y > low + 0.8, `${f1(low)} -> ${f1(s.y)}`);
  s = start(); log = run(s, W, 0.6, (t) => ({ r: 1, yaw: east, jumpTap: Math.abs(t - 0.5) < DT / 2 }));
  ok('Surfen: Absprung', log.some((e) => e[0] === 'walljump') && log.some((e) => e[0] === 'surfEnd') && s.vz < -5 && s.vy > 3, `weg ${f1(-s.vz)}, hoch ${f1(s.vy)} m/s`);
  // Umgreifen und einen Hauch zu spät gedrückt: Der Absprung kommt noch, genau einmal. Danach nicht mehr, und gehalten nie
  const late = (wait, more = {}) => run(start(), W, 0.72, (t) => ({ r: t < 0.5 ? 1 : -1, yaw: east, jumpTap: [wait, wait + 0.04].some((x) => Math.abs(t - 0.5 - x) < DT / 2), ...more })).filter((e) => e[0] === 'walljump').length;
  const soon = [0, 0.04, 0.06, 0.08, 0.1, 0.12].map((x) => late(x)), after = [0.15, 0.18].map((x) => late(x));
  ok('Surfen: Absprung klappt kurz nach dem Loslassen, aber nur einmal', soon.every((n) => n === 1) && after.every((n) => n === 0) && late(9, { jump: true }) === 0, `${soon.join(' ')}, zu spät ${after.join(' ')}`);
  // Oben über den First hinaus: Leertaste gehört jetzt der Landung, sie wirft dich nicht über den First zurück
  const back = [0.08, 0.1, 0.12, 0.14].map((wait) => { const q = newState(0, 9, -(h - 9) * k - 0.75); Object.assign(q, { vx: 13, vz: 8, vy: 10, leftT: -1 }); let over = null; return run(q, W, 0.8, () => { if (q.z > -0.45) over ??= q.time; return { r: 1, yaw: east - 0.35, jump: over !== null, jumpTap: over !== null && Math.abs(q.time - over - wait) < DT / 2 }; }).filter((e) => e[0] === 'walljump').length; });
  ok('Surfen: über den First hinaus gibt es keinen Absprung mehr', back.every((n) => n === 0), back.join(' '));
  const seams = new World(Array.from({ length: 12 }, (_, i) => roof(-10 + i * 7, -3 + i * 7)));
  s = start(); run(s, seams, 3, () => ({ r: 1, yaw: east }));
  ok('Surfen: Nähte zwischen Körpern bremsen nicht', speedOf(s) > 12 && s.x > 34, `${f1(speedOf(s))} m/s nach ${f1(s.x)} m`);
  s = start(); log = run(s, W, 1, () => ({ f: 1, r: 1, jump: true, yaw: east }));
  ok('Surfen: geht auch mit W und gehaltener Leertaste', s.y > 6 && !log.some((e) => e[0] === 'walljump' || e[0] === 'wallrun'), `Höhe ${f1(s.y)}`);
}
{ // Kante im Vorbeiflug gestreift: hochziehen ja, aber Richtung und Tempo bleiben
  const W = new World([floor, box(0.41, 0, -60, 3, 2.6, 0)]), out = [];
  for (const [v, vx] of [[9.7, 0.5], [9.7, 1.6], [14, 0.6], [20, 1]]) {
    const s = newState(0, 1.45, -4); s.vz = -v; s.vx = vx; s.leftT = -1; s.hopped = true;
    let up = false, turn = null;
    run(s, W, 0.6, () => { if (s.mantle) up = true; else if (up && turn === null) turn = [Math.atan2(s.vx, -s.vz) * 57.3, speedOf(s) / Math.hypot(v, vx)]; return { r: 1 }; });
    out.push({ turn, top: s.y > 2.55 });
  }
  ok('Kante gestreift: kein Herumreißen, kein geschenktes Tempo', out.every((o) => o.turn && Math.abs(o.turn[0]) < 20 && o.turn[1] > 0.97 && o.turn[1] < 1.06 && o.top), out.map((o) => (o.turn ? `${f1(o.turn[0])} Grad x${f1(o.turn[1])}` : 'nicht hoch') + (o.top ? '' : ' unten')).join(', '));
  // Am Ende der Wand gibt es nichts mehr zum Hochziehen
  const s = newState(0, 1.45, -59); s.vz = -9.7; s.vx = 0.6; s.leftT = -1; s.hopped = true;
  const log = run(s, W, 0.3, () => ({ r: 1 }));
  ok('Wand zu Ende: kein Hüpfer ins Leere', !log.some((e) => e[0] === 'mantle') && speedOf(s) > 9.5, `${f1(speedOf(s))} m/s`);
}
{ // Schräg auf einen Container zu: Wer die Kante erreicht, kommt hoch. Wer an der Wand entlangschaut, läuft an ihr entlang
  const W = new World([floor, box(-60, 0, -20, 60, 2.6, -8)]), go = (deg) => {
    const a = deg / 57.3, s = newState(0, 0.01, 0); s.vx = Math.sin(a) * M.run; s.vz = -Math.cos(a) * M.run; s.z = -8 + 0.4 + Math.cos(a) * M.run * 0.3; s.y = 0.01;
    const log = run(s, W, 1.1, (t) => ({ f: 1, yaw: -a, jumpTap: t === 0 }));
    return { top: s.y > 2.55 || log.some((e) => e[0] === 'mantle') && s.z < -8.2, wallrun: log.some((e) => e[0] === 'wallrun'), v: speedOf(s), dir: Math.atan2(s.vx, -s.vz) * 57.3 };
  };
  const steep = [0, 25, 35, 45, 55, 62].map((d) => [d, go(d)]), flat = [72, 80].map((d) => [d, go(d)]);
  ok('Schräg an den Container: oben und noch in Blickrichtung', steep.every(([d, r]) => r.top && !r.wallrun && r.v > 9 && Math.abs(r.dir - d) < 12), steep.map(([d, r]) => `${d}: ${r.top ? 'oben' : 'unten'} ${f1(r.v)}`).join(', '));
  ok('Blick an der Wand entlang bleibt ein Wallrun', flat.every(([, r]) => r.wallrun), flat.map(([d, r]) => `${d}: ${r.wallrun}`).join(', '));
}
{ // Mit der Rakete an einer Wand hoch: Die Oberkante hält niemanden fest
  const W = new World([floor, box(0.41, 0, -60, 3, 2.6, 0)]), s = newState(0, 0.6, -4); s.vz = -10; s.vx = 0.8; s.vy = 15; s.leftT = -1; s.hopped = true; s.noStick = 0.1;
  let top = 0; run(s, W, 0.8, () => { top = Math.max(top, s.y); return { r: 1 }; });
  ok('Raketensprung an der Wand entlang behält seine Höhe', top > 4.6, f1(top) + ' m');
}
{ // Ecke nur um ein paar Zentimeter erwischt: ohne Verlust vorbei. Ist daneben zu, bleibt es eine Wand
  const crate = box(0, 0, -20, 2.5, 2.6, -8), free = new World([floor, crate]), tight = new World([floor, crate, box(-3, 0, -20, -0.78, 2.6, -8)]), open = new World([floor]);
  const go = (W, cm, deg, air) => {
    const a = deg / 57.3, s = newState(-0.4 + cm / 100 - Math.tan(a) * 4.6, air ? 0.6 : 0.01, -3); s.vx = Math.sin(a) * 14; s.vz = -Math.cos(a) * 14; if (air) { s.vy = 5; s.hopped = true; }
    run(s, W, 0.5, () => ({ f: 1, yaw: -a }));
    return [speedOf(s), s.z];
  };
  const lost = [], through = [];
  for (const air of [false, true]) for (const deg of [-10, 0, 10]) for (const cm of [1, 5, 10]) {
    const [v, z] = go(free, cm, deg, air), [v0, z0] = go(open, cm, deg, air), [, zt] = go(tight, cm, 0, air);
    if (v < v0 - 0.3 || z > z0 + 0.4) lost.push(`${air ? 'Luft' : 'Boden'} ${deg} Grad ${cm} cm: ${f1(v)} statt ${f1(v0)}`);
    if (zt < -7.7) through.push(`${cm} cm: z ${f1(zt)}`);
  }
  ok('Ecke gestreift: ohne Bremse vorbei', !lost.length, lost.slice(0, 3).join(', '));
  ok('Spalt zu eng: niemand rutscht hindurch', !through.length, through.slice(0, 3).join(', '));
  const [v] = go(free, 30, 0, false); ok('Voll getroffen bleibt voll getroffen', v < 1, f1(v));
}
{ // Fallhöhe zählt bei jeder Landung gleich, egal wo der Tick endet
  const W = new World([floor]), hits = [], after = [];
  for (let i = 0; i < 24; i++) {
    const s = newState(0, 7.5 + i * 0.013, 0); s.vz = -11; s.hopped = true;
    let low = 0, at = null; run(s, W, 1, () => { if (!s.ground && at === null) low = s.vy; return { slide: s.y < 0.9 }; }, { push: (e) => { if (e[0] === 'land') hits.push(e[1] / Math.sqrt(2 * M.gravity * (7.5 + i * 0.013))); if (e[0] === 'slide' && at === null) { at = 1; after.push(speedOf(s)); } } });
  }
  ok('Aufprall ist immer die Fallgeschwindigkeit', hits.every((k) => k > 0.95 && k < 1.02), `${f1(Math.min(...hits))} bis ${f1(Math.max(...hits))}`);
  ok('Slide aus der Höhe gibt immer denselben Schwung', Math.min(...after) > 18.5 && Math.max(...after) - Math.min(...after) < 0.4, `${f1(Math.min(...after))} bis ${f1(Math.max(...after))} m/s`);
}
{ // Haken: nahe Ziele, vorbei am Ziel, um die Ecke
  const throwAt = (W, s, ax, ay, az, secs, fn = () => ({})) => {
    const yaw = Math.atan2(s.x - ax, s.z - az), pitch = Math.atan2(ay - s.y - M.eye, Math.hypot(ax - s.x, az - s.z));
    return run(s, W, secs, (t) => ({ yaw, pitch, hook: true, hookTap: t === 0, ...fn(t) }));
  };
  const near = newState(0, 0.01, 0), n = throwAt(new World([floor]), near, 0, 0, -1.2, 0.1);
  ok('Haken zu nah: kostet nicht die volle Ladezeit', !n.some((e) => e[0] === 'hook') && n.some((e) => e[0] === 'hookMiss') && near.hookReady < 0.5, `gesperrt bis ${f1(near.hookReady)} s`);
  const out = [];
  for (const up of [6, 9, 12]) for (const v of [9.6, 20]) {
    const s = newState(0, 0.8, 0); s.vz = -v; s.vy = 4; s.hopped = true;
    const log = throwAt(new World([floor, box(-1.5, up, -18.5, 1.5, up + 2.5, -15.5, { air: true })]), s, 0, up + 1.2, -17, 1.4), off = log.find((e) => e[0] === 'unhook');
    out.push({ off: off?.[2], z: s.z, v: speedOf(s) });
  }
  ok('Unter der Boje durch: Haken löst sich, du fliegst weiter', out.every((o) => o.off < 1 && o.z < -24 && o.v > 15), out.map((o) => `${f1(o.off ?? 9)} s, z ${f1(o.z)}`).join(' | '));
  const corner = new World([floor, box(8, 0, -10, 40, 9, 60)]), swing = [];
  for (const v of [9.6, 14, 20]) { const s = newState(0, 0.8, 0); s.vz = -v; s.vy = 4; s.hopped = true; let most = 0; const log = throwAt(corner, s, 8.05, 3.5, -9.85, 0.75, () => { most = Math.max(most, Math.atan2(s.vx, -s.vz) * 57.3); return {}; }); swing.push({ most, off: log.find((e) => e[0] === 'unhook')?.[2] }); }
  ok('Um die Ecke schwingen reißt nicht ab', swing.every((o) => o.most > 80 && !o.off), swing.map((o) => `${f1(o.most)} Grad${o.off ? ' ab nach ' + f1(o.off) : ''}`).join(', '));
  const s = newState(0, 3, 0); s.vz = -9; s.hopped = true; s.leftT = -1;
  const log = run(s, new World([floor, box(-3, 14, -34, 3, 18, -28)]), 0.4, (t) => ({ pitch: 0.45, jumpTap: t === 0, hook: t > 0.04, hookTap: Math.abs(t - 0.05) < DT / 2 }));
  ok('Leertaste kurz vor dem Haken löst ihn nicht gleich wieder', log.some((e) => e[0] === 'hook') && !log.some((e) => e[0] === 'unhook'), log.map((e) => e[0]).join(' '));
}
{ // Kamera: Stufen hoch und runter weich, bei jeder Bildrate. Bild für Bild wie im Spiel, zwischen zwei Ticks überblendet
  const cam = { position: { set(x, y) { this.y = y; } }, rotation: { set() {} } }, worst = [];
  const film = (W, s, fps, fn) => {
    const me = { s, prev: { x: s.x, y: s.y, z: s.z }, view: { x: s.x, y: s.y, z: s.z } }, view = createView({ camera: cam, setFov() {} }), ys = [];
    let acc = 0, big = 0;
    for (let k = 0; k < fps * 0.9; k++) {
      for (acc += 1 / fps; acc >= DT; acc -= DT) { me.prev = { x: s.x, y: s.y, z: s.z }; step(s, inp(fn(s)), DT, W); }
      for (const c of ['x', 'y', 'z']) me.view[c] = me.prev[c] + (s[c] - me.prev[c]) * acc / DT;
      view.update(1 / fps, me, 0, 0); ys.push(cam.position.y);
      if (ys.length > 3) { const [a, b, c] = ys.slice(-3); if ((b - a) * (c - b) < 0) big = Math.max(big, Math.min(Math.abs(b - a), Math.abs(c - b))); else big = Math.max(big, Math.abs(c - b) - 40 / fps); }
    }
    return big;
  };
  for (const fps of [60, 144, 240]) for (let i = 0; i < 12; i++) {
    const over = newState(0, 0.95 + i * 0.01, -1); over.vz = -9.6; over.vy = -1; over.hopped = true;
    worst.push(['hoch', film(new World([floor, box(-3, 0, -8, 3, 1.2, -2)]), over, fps, () => ({ f: 1 }))]);
    const down = newState(0, 0.51, -i * 0.06); down.vz = -9;
    worst.push(['runter', film(new World([floor, box(-3, 0, -3, 3, 0.5, 5)]), down, fps, () => ({ f: 1 }))]);
  }
  const top = (what) => Math.max(...worst.filter((e) => e[0] === what).map((e) => e[1]));
  ok('Kamera zuckt beim Drübersteigen nicht', top('hoch') < 0.05, `${(top('hoch') * 100).toFixed(1)} cm`);
  ok('Kamera zuckt beim Runterlaufen nicht', top('runter') < 0.05, `${(top('runter') * 100).toFixed(1)} cm`);
}
{ // Landung bergauf: egal in welchem Tick und wie steil, der Hang nimmt dir nichts und wirft dich nicht zurück
  const out = [];
  for (const deg of [12, 24, 32, 42]) for (const v of [9.6, 14]) for (const vy of [-4, -8.7, -14]) for (let i = 0; i < 12; i++) {
    const k = Math.tan(deg / 57.3), W = new World([ramp(-20, 20, -60, 20, -20 * k, 60 * k, -50)]), s = newState(0, 2.2 + i * 0.009, 0);
    s.vz = -v; s.vy = vy; s.hopped = true; s.leftT = -1;
    for (let j = 0; j < 200 && !s.ground; j++) step(s, inp({ f: 1 }), DT, W);
    out.push([-s.vz / v, deg]);
  }
  const low = out.sort((a, b) => a[0] - b[0])[0];
  ok('Landung bergauf kostet kein Tempo', low[0] > 0.95, `mindestens ${(low[0] * 100).toFixed(0)} % bleiben (${low[1]} Grad)`);
}
const prism = (pts, y0, y1) => { // senkrechter Körper über einem Vieleck
  const n = pts.length, ring = pts.map((_, i) => i);
  return makeBrush([...pts.map(([x, z]) => [x, y0, z]), ...pts.map(([x, z]) => [x, y1, z])], [ring, ring.map((i) => 2 * n - 1 - i), ...ring.map((i) => [i, i + n, (i + 1) % n + n, (i + 1) % n])]);
};
const thrown = (x, y, z, v, deg, vy = 0) => { const s = newState(x, y, z); s.vx = Math.sin(deg / 57.3) * v; s.vz = -Math.cos(deg / 57.3) * v; s.vy = vy; s.hopped = true; s.leftT = -1; return s; };
{ // Wände streifen, anlegen, abspringen
  const wall = new World([floor, box(1.4, 0, -300, 3, 30, 300)]);
  const glide = thrown(0.4, 3, 0, 14, 19, 3); let low = 99;
  const log = run(glide, wall, 0.5, () => { low = Math.min(low, speedOf(glide)); return { f: 1, yaw: -0.1 }; });
  ok('An die Wand legen kostet beim Streifen nichts', log.some((e) => e[0] === 'wallrun') && low > 13.9, `${f1(low)} von 14 m/s`);
  const leap = (deg, v, wait) => { const s = thrown(0.4, 3, 0, v, deg, 3); let at = -1, i = 0, ran = 0; const l = run(s, wall, 1.2, () => { if (at < 0 && s.x > 0.98) at = i; const tap = at >= 0 && i === at + wait; if (tap) ran = speedOf(s); i++; return { f: 1, yaw: at < 0 ? -deg / 57.3 : 0, jumpTap: tap }; }); return l.some((e) => e[0] === 'walljump') ? [speedOf(s), ran] : [0, 0]; };
  const steep = leap(45, 17, 2)[0], late = leap(20, 9.6, 16);
  ok('Walljump gleich nach dem Anlegen gibt das Tempo zurück', steep > 16.5, `${f1(steep)} von 17 m/s`);
  ok('Walljump behält, was der Wandlauf gebracht hat', late[1] > 10.5 && late[0] > Math.hypot(late[1], M.wallPush) - 0.5, `${f1(late[1])} -> ${f1(late[0])}`);
  const corner = new World([floor, box(1, 0, -20, 2, 20, 20), box(-20, 0, -11, 20, 20, -10)]), out = [];
  for (const deg of [25, 45, 65]) { const s = thrown(-4, 5, -5, 12, deg, 3); let hit = -1, least = 99; run(s, corner, 1, (t) => { if (hit < 0 && s.time - s.bumpT < 0.02) hit = t; if (s.time - s.jumpWallT < 0.15) least = Math.min(least, speedOf(s)); return { f: 1, yaw: -deg / 57.3, jumpTap: hit >= 0 && Math.abs(t - hit - 0.05) < DT / 2 }; }); out.push(least); }
  ok('Walljump in der Ecke bringt dich mit vollem Tempo raus', out.every((v) => v > 11 && v < 13), out.map(f1).join(' ') + ' von 12 m/s');
  const mast = new World([floor, prism(Array.from({ length: 8 }, (_, i) => [1.35 + Math.cos(i * Math.PI / 4) * 0.6, -6 - Math.sin(i * Math.PI / 4) * 0.6]), 0, 12)]), slow = [];
  for (let x = 0; x < 0.46; x += 0.05) { const s = thrown(x, 3, 0, 14, 0, 3); run(s, mast, 0.7, () => ({ f: 1 })); slow.push(speedOf(s)); }
  ok('Am Mast vorbei reißt es dich nicht herum', Math.min(...slow) > 12, `mindestens ${f1(Math.min(...slow))} von 14 m/s`);
}
{ // Zwei Wandstücke stoßen mit Knick aneinander: Die Naht ist keine Kante, an der man hängen bleibt
  const piece = (x, z, deg, len) => { const s = Math.sin(deg / 57.3), c = -Math.cos(deg / 57.3), d = 0.6; return prism([[x, z], [x + s * len, z + c * len], [x + s * len - c * d, z + c * len + s * d], [x - c * d, z + s * d]], 0, 9); };
  const out = [];
  for (const [deg, bend, over] of [[22.5, 15, 0.15], [45, 5, 0.15], [60, -5, 0], [82.5, -10, 0]]) for (let i = 0; i < 6; i++) {
    const x = Math.sin(deg / 57.3), z = -Math.cos(deg / 57.3), W = new World([floor, piece(-x * 12, -z * 12, deg, 12 + over), piece(0, 0, deg + bend, 12)]), off = 0.62 + i * 0.03, s = thrown(-x * 5 + z * off, 2.5, -z * 5 - x * off, 14, deg + 2, 2);
    let low = 99;
    run(s, W, 0.5, () => { low = Math.min(low, speedOf(s)); return { f: 1, yaw: -(deg + 2) / 57.3 }; });
    out.push(low);
  }
  ok('Knick in der Wand hält dich nicht auf', Math.min(...out) > 13, `mindestens ${f1(Math.min(...out))} von 14 m/s`);
}
{ // Schräge Wand mit Kante: ein Griff, ein Ereignis. Und am Fuß einer steilen Schräge bleibst du am Boden
  const lean = makeBrush([[-9, 0, -9], [9, 0, -9], [9, 0, -2], [-9, 0, -2], [-9, 2.2, -9], [9, 2.2, -9], [9, 2.2, -2.5], [-9, 2.2, -2.5]], [[0, 1, 2, 3], [7, 6, 5, 4], [0, 4, 5, 1], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 4, 0]]);
  const s = thrown(0, 1, 0, 9.6, 0, 3), grip = run(s, new World([floor, lean]), 0.8, () => ({ f: 1, jump: true })).filter((e) => e[0] === 'mantle').length;
  ok('Hochziehen an schräger Wand', grip === 1 && s.y > 2, `${grip}x gemeldet, y ${f1(s.y)}`);
  const foot = new World([ramp(-300, 300, -9, -3, 0, 7.2), floor]), flicker = [];
  for (const slide of [false, true]) for (const r of [0, 0.5, 1]) { const q = newState(0, 0.01, -1); q.vx = 11; let flips = 0, was = true; run(q, foot, 0.5, () => ({ f: 1, r })); run(q, foot, 1, () => { if (q.ground !== was) flips++; was = q.ground; return { f: 1, r, slide }; }); flicker.push(flips); }
  ok('Fuß einer steilen Schräge: Boden bleibt Boden', Math.max(...flicker) <= 1, flicker.join(' ') + ' Wechsel');
}
{ // Beim Hochziehen umgedreht: oben angekommen bleibt das Tempo weg von der Wand
  const W = new World([floor, box(-9, 0, -9, 9, 2.1, -2)]), s = thrown(0, 0.95, 0, 9.6, 0, 2); let up = false, drop = 0, last = 0;
  const log = run(s, W, 0.8, () => { if (s.mantle) up = true; if (up && !s.ground) { drop = Math.max(drop, last - Math.max(0, s.vz)); last = Math.max(0, s.vz); } return { f: up ? -1 : 1 }; });
  ok('Hochziehen abgebrochen: kein Schubs zurück', log.some((e) => e[0] === 'mantle') && drop < 1, `größter Verlust in einem Tick ${f1(drop)} m/s`);
}
{ // „Perfekt ×N“ heißt N am Stück: Ein verpatzter Hop fängt von vorn an, der nächste gute zählt wieder als 1
  const W = new World([floor]), s = thrown(0, 1, 0, 12, 0, 0); let n = 0;
  const log = run(s, W, 9, () => { const wait = n % 4 === 3 ? 0.1 : 0; return { f: 1, jumpTap: s.ground && s.time - s.landT > wait && ++n > 0 }; }).filter((e) => e[0] === 'perfect' || e[0] === 'jump').map((e) => (e[0] === 'jump' ? '-' : e[1]));
  ok('Kette: nach einem verpatzten Hop geht es bei 1 los', log.join(' ').startsWith('1 2 3 - 1 2 3 - 1 2'), log.join(' '));
}
{ // Die Leertaste kam rechtzeitig, die Kante liegt aber schon hinter dir: trotzdem perfekt
  const got = [];
  for (let i = 0; i < 30; i++) { const s = thrown(0, 1.2, 0, 14, 0, 0), W = new World([box(-5, -1, -3 - i * 0.1, 5, 0, 5)]); let gone = false; got.push(...run(s, W, 0.6, () => { const tap = !gone && !s.ground && s.landT > 0 && s.time - s.landT < 0.06; if (tap) gone = true; return { f: 1, jumpTap: tap }; }).filter((e) => e[0] === 'perfect' || e[0] === 'jump').map((e) => e[0])); }
  ok('Perfekt auch, wenn du schon über die Kante bist', got.length > 3 && got.every((e) => e === 'perfect'), got.join(' '));
}
{ // Eine steile Rampe hoch ist der Flug für einen perfekten Hop zu kurz. Das ist kein Fehler, die Kette läuft weiter
  const W = new World([floor, ramp(-20, 20, -31, -20, 0, 10), box(-20, -1, -90, 20, 10, -31)]), s = thrown(0, 1, 0, 14, 0, 0), log = [];
  run(s, W, 5, () => ({ f: 1, jumpTap: s.ground }), log);
  const hops = log.filter((e) => e[0] === 'perfect' || e[0] === 'jump').map((e) => (e[0] === 'jump' ? '-' : e[1])), line = hops.join(' '), up = hops.filter((x) => x !== '-');
  ok('Kette: Rampe hoch reißt sie nicht ab', hops.includes('-') && up.every((x, i) => x === i + 1), line);
}
{ // Fenster: In eine Öffnung, in die du nur geduckt passt, greifst du stehend nicht immer wieder hinein. Passt du stehend durch, geht es so flott wie immer
  const hole = (sill, gap) => new World([floor, box(-9, 0, -4, 9, sill, -3), box(-9, sill + gap, -4, 9, 12, -3)]), out = [];
  const go = (sill, gap, more = {}) => { const s = newState(0, 0.01, 0); s.vz = -9.6; let t = 0; const log = run(s, hole(sill, gap), 3, () => { if (s.z > -4.5) t = s.time; return { f: 1, jump: true, ...more }; }); return { t: s.z < -4.5 ? t : 9, grip: log.filter((e) => e[0] === 'mantle').length }; };
  const low = [[2, 1.3], [2, 1.7]].map(([a, b]) => go(a, b)), slid = [[1.2, 1.3], [2, 1.3], [2, 1.7]].map(([a, b]) => go(a, b, { slide: true })), tall = [[2, 1.9], [2, 2.7]].map(([a, b]) => go(a, b));
  ok('Niedriges Fenster: stehend kein Gezappel, im Slide rein', low.every((x) => x.grip === 0) && slid.every((x) => x.t < 1.2 && x.grip < 2), `Griffe ${low.map((x) => x.grip).join(' ')}, im Slide drin nach ${slid.map((x) => f1(x.t)).join(' ')} s`);
  ok('Hohes Fenster: in einem Zug durch', tall[0].t < 1.1 && tall[1].t < 0.7, tall.map((x) => f1(x.t)).join(' ') + ' s');
}
{ // Die Füße sind nur Millimeter unter der Oberkante, beim Anflug oder gleich nach dem Hochziehen: Das ist keine Wand mehr, das Tempo bleibt
  const W = new World([floor, box(-9, 0, -30, 9, 2.6, -2)]), fly = [], up = [];
  for (let mm = -12; mm <= 6; mm++) { const s = thrown(0, 2.6 + mm / 1000, -2 + M.r + 0.001, 10.5, 0, -8); let low = 99; run(s, W, 0.3, () => { low = Math.min(low, speedOf(s)); return { f: 1 }; }); fly.push(low); }
  for (let i = 0; i < 80; i++) { const s = thrown(0, 0.6 + i * 0.012, 0, 12, 0, 3); let top = false, low = 99; run(s, W, 0.8, () => { if (s.mantle) top = true; else if (top) low = Math.min(low, speedOf(s)); return { f: 1 }; }); if (top) up.push(low); }
  ok('Genau auf Höhe der Kante bleibt das Tempo', Math.min(...fly) > 9.5 && up.length > 20 && Math.min(...up) > 9.5, `im Anflug mindestens ${f1(Math.min(...fly))}, nach ${up.length}x Hochziehen ${f1(Math.min(...up))} m/s, ${up.filter((v) => v < 9).length}x gebremst`);
}
{ // Kamera beim Surfen: Schaust du quer zur Schräge, kippt sie nicht mit einem Ruck auf die andere Seite
  let roll = 0; const cam = { position: { set() {} }, rotation: { set(x, y, z) { roll = z; } } }, s = newState(0, 0, 0); Object.assign(s, { surf: 1, surfX: 0, surfY: 0.6, surfZ: -0.8 });
  const at = (yaw) => { const me = { s, view: { x: 0, y: 0, z: 0 } }, v = createView({ camera: cam, setFov() {} }); for (let i = 0; i < 120; i++) v.update(1 / 60, me, yaw, 0); return roll; };
  const left = at(-Math.PI / 2), right = at(Math.PI / 2), mid = [-0.03, 0.03].map(at);
  ok('Kamera beim Surfen: volle Neigung nur entlang der Schräge', Math.abs(left + right) < 1e-6 && Math.abs(left) > 0.09 && Math.abs(mid[0] - mid[1]) < 0.02, `${f1(left)}, quer ${mid.map(f1).join(' ')}, ${f1(right)}`);
}
{ // Randwand: hält dich auf, aber Schüsse, Haken und Blicke gehen durch. Wer es anders braucht, sagt es dazu
  const rim = box(-9, 0, -5, 9, 20, -4); rim.sky = true;
  const W = new World([floor, rim]), s = newState(0, 0.01, 0); run(s, W, 1.5, () => ({ f: 1 }));
  ok('Randwand: für dich eine Wand, für Strahlen nicht', s.z > -4 && !W.ray(0, 1, 0, 0, 0, -1, 50).brush && W.sees(0, 1, 0, 0, 1, -9) && W.ray(0, 1, 0, 0, 0, -1, 50, true).brush === rim && !W.sees(0, 1, 0, 0, 1, -9, true), `z ${f1(s.z)}`);
}
console.log(bad ? `\n${bad} Fehler` : '\nalles grün');
process.exit(bad ? 1 : 0);
