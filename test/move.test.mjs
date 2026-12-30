// Prüft das Movement in kleinen Testwelten. Start: node test/move.test.mjs
import { World, makeBrush } from '../js/world.js';
import { M, newState, step, speedOf } from '../js/move.js';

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
  const seams = new World(Array.from({ length: 12 }, (_, i) => roof(-10 + i * 7, -3 + i * 7)));
  s = start(); run(s, seams, 3, () => ({ r: 1, yaw: east }));
  ok('Surfen: Nähte zwischen Körpern bremsen nicht', speedOf(s) > 12 && s.x > 34, `${f1(speedOf(s))} m/s nach ${f1(s.x)} m`);
  s = start(); log = run(s, W, 1, () => ({ f: 1, r: 1, jump: true, yaw: east }));
  ok('Surfen: geht auch mit W und gehaltener Leertaste', s.y > 6 && !log.some((e) => e[0] === 'walljump' || e[0] === 'wallrun'), `Höhe ${f1(s.y)}`);
}
console.log(bad ? `\n${bad} Fehler` : '\nalles grün');
process.exit(bad ? 1 : 0);
