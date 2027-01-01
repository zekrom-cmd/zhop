// Prüft shared/track.js: Zwischenwerte gegen die echte Physik, Raten, Sonderfälle. Start: node --test modules/net/test/track.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { Track, AHEAD } from '../shared/track.js';
import { FLAG } from '../shared/proto.js';
import { M, newState, step } from '../../../js/move.js';
import { World } from '../../../js/world.js';
import { box, record, testTrack } from './lab/stunts.mjs';
import { quant } from './lab/meter.mjs';
import { random } from './lab/net.mjs';

const TICK = M.tick * 1000, GROUND = FLAG.alive | FLAG.ground;
const P = (o = {}) => ({ t: 0, life: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, pitch: 0, flags: GROUND, slot: 0, ads: 0, hx: 0, hy: 0, hz: 0, nx: 0, ny: 0, nz: 0, hp: 100, ...o });
const track = (...list) => { const T = new Track(); for (const p of list) T.push(p); return T; };
const near = (a, b, eps, what = '') => assert.ok(Math.abs(a - b) <= eps, `${what} ${a} statt ${b}`);
const flat = new World([box(-200, -2, -200, 400, 0, 200)]);

/* ------------------------------------------------------------- Sonderfälle */
test('Leer: kein Zustand, kein Fehler', () => {
  const T = new Track(), out = { yaw: 7 };
  assert.equal(T.at(100), null);
  assert.equal(T.at(100, {}, flat), null);
  assert.equal(T.last, null);
  assert.equal(T.kink, null);
  assert.equal(T.look(5, out), out);
  assert.equal(out.yaw, 7);
});

test('Eine Probe: davor steht er, danach geht es weiter, ausgegeben wird immer eine Kopie', () => {
  const p = P({ t: 1000, x: 1, vx: 10, yaw: 0.5, slot: 2, hp: 40 }), T = track(p), out = {};
  p.x = 99; // gehört uns nicht mehr
  assert.equal(T.at(900, out), out);
  assert.deepEqual([out.x, out.t, out.ahead, out.slot, out.hp, out.yaw], [1, 1000, 0, 2, 40, 0.5]);
  assert.equal(T.at(1000).ahead, 0);
  const o = T.at(1050);
  near(o.x, 1.5, 1e-9); near(o.ahead, 50, 1e-9); near(o.t, 1050, 1e-9);
  o.x = 77; near(T.at(1050).x, 1.5, 1e-9);
  T.clear();
  assert.equal(T.at(1000), null);
});

test('Doppelte und alte Zeiten: ändern den Weg nicht, nur Leben und Zustand', () => {
  const T = track(P({ t: 0 }), P({ t: 33, x: 1, vx: 30 }));
  assert.equal(T.push(P({ t: 33.2, x: 9, hp: 5, flags: GROUND | FLAG.fire })), false);
  assert.equal(T.push(P({ t: 10, x: 9, hp: 1 })), false);
  assert.equal(T.list.length, 2);
  assert.deepEqual([T.last.x, T.last.hp, T.last.flags], [1, 5, GROUND | FLAG.fire]);
  assert.equal(T.push(P({ t: 34, x: 1.03, vx: 30 })), true);
});

test('Neues Leben oder versetzt: nie quer durch die Karte', () => {
  for (const b of [P({ t: 33, life: 2, x: 0.2 }), P({ t: 33, x: 40 })]) {
    const T = track(P({ t: 0, x: 0, yaw: 0 }), { ...b, yaw: 1 });
    for (const t of [1, 16, 32]) { assert.equal(T.at(t).x, 0); assert.equal(T.look(t, {}).yaw, 0); }
    assert.equal(T.at(33).x, b.x);
    assert.equal(T.kink, null);
  }
  // Aber 40 m/s sind kein Versetzen, auch nicht nach 200 ms ohne Bild
  near(track(P({ t: 0, vx: 40 }), P({ t: 200, x: 8, vx: 40 })).at(100).x, 4, 0.001);
});

test('Der Verlauf bleibt kurz und verrät trotzdem gut eine Sekunde', () => {
  const T = new Track();
  for (let i = 0; i < 1000; i++) T.push(P({ t: i * 1000 / 60, x: i / 6, vx: 10 }));
  assert.ok(T.list.length <= 80);
  const t = 999 * 1000 / 60 - 1000;
  near(T.at(t).x, t / 100, 1e-6);
  near(T.at(0).x, T.list[0].x, 1e-9); // älter als alles: die älteste Probe
});

test('Winkel laufen den kurzen Weg über ±π', () => {
  const T = track(P({ t: 0, yaw: 3.1, pitch: 0.2 }), P({ t: 40, yaw: -3.1, pitch: 0.4 }));
  for (const f of [(t) => T.at(t), (t) => T.look(t, {})]) {
    near(Math.abs(f(20).yaw), Math.PI, 1e-9); near(f(20).pitch, 0.3, 1e-9);
    for (let t = 0; t <= 40; t++) { const o = f(t); assert.ok(Math.abs(o.yaw) >= 3.1 - 1e-9 && Math.abs(o.yaw) <= Math.PI + 1e-9); }
    const on = f(50); near(Math.abs(on.yaw - -3.1), (2 * Math.PI - 6.2) / 4, 1e-6, 'dreht kurz weiter');
    near(f(400).yaw, f(80).yaw, 1e-9, 'aber nicht ewig');
  }
  const U = track(P({ t: 0, pitch: 1.4 }), P({ t: 10, pitch: 1.56 }));
  assert.ok(U.look(40, {}).pitch <= Math.PI / 2 && U.at(40).pitch <= Math.PI / 2, 'nie über Kopf');
});

test('Blick und Haltung: weich dazwischen, Zustände wechseln einmal', () => {
  const T = track(P({ t: 0, ads: 0, slot: 0 }), P({ t: 40, ads: 1, slot: 2, flags: FLAG.alive | FLAG.hook, vy: 1, hx: 5 }));
  let last = 0, turns = 0;
  for (let t = 0; t <= 40; t++) { const o = T.at(t), on = o.flags & FLAG.hook ? 1 : 0; if (on !== last) turns++; last = on; near(o.ads, t / 40, 1e-9); assert.equal(o.hx, on ? 5 : 0); assert.equal(o.slot, on ? 2 : 0); }
  assert.equal(turns, 1);
});

/* -------------------------------------------- Trifft echte Flugbahnen */
// Alle x ms eine Probe, dann jeden Tick mit der Wahrheit vergleichen
function errors(paths, every) {
  const E = [];
  for (const L of paths) {
    const T = new Track(), keep = [];
    let next = 0, i = 0;
    for (const p of L) if (p.t >= next) { keep.push(p); next = Math.max(next + every, p.t); }
    L.forEach((p, k) => {
      while (i < keep.length && keep[i].t < p.t + every * 1.5) T.push(keep[i++]);
      if (p.t > keep.at(-1).t || L.slice(Math.max(0, k - 8), k + 8).some((q, j, W) => j && stuck(W[j - 1], q))) return;
      const o = T.at(p.t);
      E.push(100 * Math.hypot(o.x - p.x, o.y - p.y, o.z - p.z));
    });
  }
  return E;
}
// js/world.js lässt den Körper beim Surfen manchmal für einen Tick stehen. Das ist kein Fehler des Verlaufs.
const stuck = (a, b) => !(b.flags & FLAG.ground) && Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) < 0.5 * M.tick * Math.hypot(b.vx, b.vy, b.vz);
const kinked = (a, b) => Math.abs(b.vx - a.vx) + Math.abs(b.vy - a.vy) + Math.abs(b.vz - a.vz) > 2.5;

test('Zwischenwerte treffen die echte Physik auf den Zentimeter', () => {
  const ground = testTrack();
  for (const name of ['hops', 'strafe', 'zickzack', 'slide', 'gasse', 'wand', 'surfen', 'haken', 'platte', 'rakete', 'maus']) {
    const paths = record(name, { track: ground, laps: 3 });
    for (const every of [1000 / 60, 1000 / 30]) {
      const E = errors(paths, every), e = quant(E, 0.99);
      assert.ok(E.length > 500, `${name}: ${E.length} Vergleiche`);
      assert.ok(e < 1.5 && quant(E, 0.95) < 0.3 && quant(E, 1) < 5, `${name} alle ${every.toFixed(0)} ms: 99 % unter ${e.toFixed(2)} cm, höchstens ${quant(E, 1).toFixed(1)} cm`);
    }
  }
  // Bordsteine: Der Körper springt in einem Tick auf die Stufe, dazwischen kann es nicht stimmen, aber es bleibt selten
  const E = errors(record('kanten', { track: ground, laps: 3 }), 1000 / 30);
  assert.ok(quant(E, 0.85) < 1 && quant(E, 1) < 60, `Kanten ${quant(E, 0.85).toFixed(1)} / ${quant(E, 1).toFixed(0)} cm`);
});

test('Landung mit sofortigem Absprung: Knick an der richtigen Stelle, auch bei 40 m/s', () => {
  const s = Object.assign(newState(0, 3, 0), { vx: 39, vy: -2 }), L = [], none = { f: 0, r: 0, yaw: 0, pitch: 0 };
  let land = 0, was = -1;
  for (let i = 1; i <= 128; i++) {
    step(s, { ...none, jump: true, jumpTap: s.y < 0.4 && s.vy < 0 }, M.tick, flat);
    if (was < 0 && s.vy > 0) land ||= i * TICK;
    was = s.vy;
    L.push(P({ t: i * TICK, x: s.x, y: s.y, z: s.z, vx: s.vx, vy: s.vy, vz: s.vz, flags: FLAG.alive | (s.ground ? FLAG.ground : 0) }));
  }
  assert.ok(land > 100);
  for (const every of [2, 4, 8, 12]) for (let from = 0; from < every; from++) {
    const T = new Track();
    let kink = null;
    for (let i = from; i < L.length; i += every) { T.push(L[i]); if (T.kink !== null) kink ??= T.kink; }
    near(kink, land, TICK, `Knick alle ${every} Ticks`);
    for (const p of L) if (p.t > T.list[0].t && p.t < T.last.t) { const o = T.at(p.t); assert.ok(Math.hypot(o.x - p.x, o.y - p.y) < (Math.abs(p.t - land) < TICK * 1.5 ? 0.12 : 0.02), `alle ${every}, ${p.t.toFixed(0)}: ${(o.y - p.y).toFixed(3)}`); }
  }
});

test('Knicke nur, wo wirklich welche sind: nicht beim Rennen, Bremsen und Lenken in der Luft', () => {
  for (const name of ['strafe', 'maus', 'zickzack']) for (const L of record(name, { laps: 2 })) {
    const T = new Track();
    let jumps = 0, kinks = 0, z = null;
    L.forEach((p, i) => { if (z && Math.abs(p.vy - z.vy) > 4) jumps++; z = p; if (i % 4 === 0 && T.push(p) && T.kink !== null) kinks++; });
    assert.ok(kinks <= jumps + 1, `${name}: ${kinks} Knicke bei ${jumps} Sprüngen und Landungen`);
  }
});

/* ------------------------------------------------------------------ Raten */
test('Raten: kurze Lücken fallen kaum auf, solange er nicht gerade abspringt oder landet', () => {
  const ground = testTrack(), all = { 16: [], 48: [] };
  for (const name of ['hops', 'strafe', 'slide', 'surfen', 'haken', 'maus']) for (const L of record(name, { track: ground, laps: 2 })) {
    const T = new Track();
    L.forEach((p, i) => {
      if (i % 4) return;
      T.push(p);
      for (const ms in all) {
        const part = L.slice(i, i + Math.round(ms / TICK) + 1), q = part.at(-1);
        if (part.length < 2 || part.some((c, j) => j && (kinked(part[j - 1], c) || stuck(part[j - 1], c)))) continue;
        const o = T.at(q.t, {}, ground.world);
        all[ms].push(100 * Math.hypot(o.x - q.x, o.y - q.y, o.z - q.z));
      }
    });
  }
  for (const [ms, q90, q99] of [[16, 1, 3], [48, 8, 20]]) assert.ok(all[ms].length > 500 && quant(all[ms], 0.9) < q90 && quant(all[ms], 0.99) < q99, `${ms} ms: 90 % ${quant(all[ms], 0.9).toFixed(1)}, 99 % ${quant(all[ms], 0.99).toFixed(1)} cm`);
});

test('Raten endet: höchstens 150 ms Weg, wird weich langsamer, läuft nie rückwärts', () => {
  for (const world of [null, flat]) {
    const T = track(P({ t: 0, y: 0.01, vx: 40 }), P({ t: 20, x: 0.8, y: 0.01, vx: 40 }));
    let x = 0.8, v = 40;
    for (let t = 21; t < 600; t++) {
      const o = T.at(t, {}, world), w = (o.x - x) * 1000;
      assert.ok(w >= -1e-6 && w < 41 && w < v + 1.2 && w > v - 1.2, `${t}: ${w.toFixed(1)} m/s nach ${v.toFixed(1)}`);
      near(o.ahead, t - 20, 1e-9);
      x = o.x; v = w;
    }
    near(x, 0.8 + 40 * AHEAD / 1000, 1e-6);
    assert.equal(T.at(1e6, {}, world).vx, 0);
  }
});

test('Raten vor Wänden: nie hindurch, schräg geht es entlang', () => {
  const W = new World([box(-50, -2, -50, 50, 0, 50), box(5, 0, -50, 6, 9, 50)]), wall = 5 - M.r;
  for (const vx of [5, 20, 40]) for (const vz of [0, 12]) for (const flags of [GROUND, FLAG.alive, FLAG.alive | FLAG.low]) {
    const T = track(P({ t: 0, x: 4, y: 0.5, vx, vz, flags }));
    for (let t = 0; t <= 300; t += 5) {
      const o = T.at(t, {}, W);
      assert.ok(o.x <= wall + 1e-3, `steckt bei ${o.x.toFixed(3)} in der Wand`);
      if (o.x > wall - 0.01) near(o.vx, 0, 1e-6, 'läuft nicht weiter gegen die Wand');
    }
    if (vz) near(T.at(300, {}, W).z, vz * AHEAD / 1000, 0.02, 'rutscht entlang');
  }
});

test('Raten am Boden: fällt nicht hindurch, nimmt Stufen und Rampen mit', () => {
  const T = track(P({ t: 0, y: 0.3, vx: 10, vy: -8, flags: FLAG.alive }));
  for (let t = 0; t <= 300; t += 5) assert.ok(T.at(t, {}, flat).y >= -1e-6);
  near(T.at(100, {}, flat).x, 1, 0.02);

  const steps = new World([box(-50, -2, -50, 50, 0, 50), box(1, 0, -5, 50, 0.4, 5)]);
  const U = track(P({ t: 0, y: 0.001, vx: 10 }), P({ t: 20, x: 0.2, y: 0.001, vx: 10 }));
  near(U.at(30, {}, steps).y, 0, 0.02); near(U.at(100, {}, steps).y, 0.4, 0.02, 'Stufe hinauf'); near(U.at(100, {}, steps).x, 1, 0.02);
  const V = track(P({ t: 0, x: 1.4, y: 0.401, vx: -10 }), P({ t: 20, x: 1.2, y: 0.401, vx: -10 }));
  near(V.at(150, {}, steps).y, 0, 0.02, 'Stufe hinunter');
});

/* ----------------------------------------------------------------- Unsinn */
test('Zufällige Proben: immer endliche Zahlen, nie weiter weg als erlaubt', () => {
  const rng = random(5), out = {};
  for (let n = 0; n < 200; n++) {
    const T = new Track();
    let t = rng() * 1e6, x = 0;
    for (let i = 0; i < 30; i++) {
      const h = rng() < 0.2 ? rng() * 2 : rng() * 300, vx = (rng() - 0.5) * 80;
      t += h; x += vx * h / 1000 + (rng() < 0.1 ? (rng() - 0.5) * 50 : 0);
      T.push(P({ t, x, y: rng() * 3, vx, vy: (rng() - 0.5) * 40, vz: (rng() - 0.5) * 40, yaw: (rng() - 0.5) * 6.28, pitch: (rng() - 0.5) * 3, life: 1 + (rng() < 0.1 ? 1 : 0), flags: FLAG.alive | (rng() * 8191 & ~FLAG.alive) }));
      const at = t - rng() * 400 + rng() * 400, o = T.look(at - 20, T.at(at, out, flat));
      for (const k of ['t', 'x', 'y', 'z', 'vx', 'vy', 'vz', 'yaw', 'pitch', 'ads', 'ahead']) assert.ok(Number.isFinite(o[k]), `${k} ${o[k]}`);
      const near = T.list.reduce((a, p) => Math.min(a, Math.hypot(p.x - o.x, p.y - o.y, p.z - o.z)), 1e9);
      assert.ok(near < 60 * 0.3 + 3, `${near.toFixed(1)} m neben allen Proben`);
    }
  }
});
