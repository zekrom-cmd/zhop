// Prüft client/client.js. Start: node --test modules/net/test/client.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { Client } from '../client/client.js';
import { Match } from '../server/match.js';
import { PROTO, MAX_IN, pack, readMe, packAll, newer } from '../shared/proto.js';
import { Sim, wire, random } from './lab/net.mjs';
import { Player } from './lab/player.mjs';
import { buildMap } from '../../../js/map.js';
import { World } from '../../../js/world.js';
import { buildNav } from '../../bots/index.js';

const ME = { t: 5000, life: 1, x: 1, y: 2, z: 3, vx: 0, vy: 0, vz: 0, yaw: 0, pitch: 0, flags: 257, slot: 0, ads: 0, hx: 0, hy: 0, hz: 0, nx: 0, ny: 0, nz: 0 };

// Client an einer Leitung aus Papier und mit einer Uhr zum Stellen. sent = alles, was rausging, say und see spielen das Match.
function bench({ open = true, ...more } = {}) {
  const B = { t: 1000, sent: [], closed: 0, log: [], seq: 0 };
  B.link = { send(s, e) { B.sent.push({ t: B.t, ...readMe(s), e: e ? JSON.parse(e) : [], size: pack(s, e).length }); }, close() { B.closed++; } };
  const c = B.c = new Client(B.link, { name: 'Max', skin: 3, token: 'abc', now: () => B.t, ...more });
  c.onevent = (type, d) => B.log.push([type, d]); c.onclose = (why) => B.log.push(`zu: ${why}`);
  B.say = (...events) => B.link.onframe(null, JSON.stringify(events));
  B.see = (head = {}) => B.link.onframe(packAll({ seq: ++B.seq, ack: c.seq, ackAge: 0, time: B.t, ...head }, []), null);
  if (open) B.link.onopen();
  return B;
}
const types = (B) => B.sent.flatMap((f) => f.e.map((e) => e[0]));

/* ------------------------------------------------------------ Vorstellen */
test('hello geht als Erstes raus, und vor dem Öffnen gar nichts', () => {
  const B = bench({ open: false });
  B.c.event('ready', {}, true); B.c.beat(ME); B.go = B.t += 500; B.c.idle(); B.c.beat(null);
  assert.equal(B.sent.length, 0);
  B.c.event('away', { on: true });
  B.link.onopen();
  assert.deepEqual(B.sent[0].e, [['hello', { v: PROTO, name: 'Max', skin: 3, token: 'abc' }], ['ready', {}], ['away', { on: true }]]);
  assert.deepEqual([B.sent.length, B.sent[0].head.seq], [1, 1]);
});

test('welcome stellt die Senderate ein und wird gemeldet', () => {
  const B = bench(); let w = null; B.c.onwelcome = (d) => { w = d; };
  B.say(['welcome', { id: 'p1', rate: 20 }]);
  assert.deepEqual([w, B.c.welcome, B.c.rate, B.log], [{ id: 'p1', rate: 20 }, w, 20, []]);
  B.say(['welcome', { id: 'p1' }]);
  assert.equal(B.c.rate, 20);
});

/* ---------------------------------------------------- Nummern und Quittungen */
test('Quittung: erst nichts, dann Nummer und Alter, höchstens so viel, wie ins Feld passt', () => {
  const B = bench();
  assert.deepEqual([B.sent[0].head.ack, B.sent[0].head.ackAge], [0, 8191]);
  B.see({ seq: 65535 }); B.t += 12.5; B.c.flush(ME);
  assert.deepEqual([B.sent[1].head.ack, B.sent[1].head.ackAge], [65535, 12.5]);
  B.see({ seq: 0 }); B.t += 60e3; B.c.flush(ME);
  assert.deepEqual([B.sent[2].head.ack, B.sent[2].head.ackAge], [0, 8191]);
});

test('Nummern laufen über, ohne dass die Uhr etwas merkt', () => {
  const B = bench(), { c } = B, way = [];
  let last = 1;
  for (let i = 0; i < 70000; i++) {
    B.t += 20;
    while (way.length && way[0].t <= B.t - 40) { const f = way.shift(); B.see({ seq: i & 65535, ack: f.seq, ackAge: B.t - 20 - f.t - 20, time: B.t - 20 + 9000 }); } // 20 ms je Richtung, Matchuhr geht 9 s vor
    c.flush(null);
    const { seq } = B.sent.pop().head;
    if (newer(seq, last) !== 1) assert.fail(`${last} -> ${seq}`);
    last = seq; way.push({ seq, t: B.t });
    if (i > 5 && !(Math.abs(c.clock.goal - 9000) < 0.01 && Math.abs(c.ping - 40) < 0.01)) assert.fail(`Frame ${i}: Uhr ${c.clock.goal}, Ping ${c.ping}`);
  }
});

test('Uhr bekommt nur gültige Quittungen', () => {
  const B = bench(), got = [];
  B.c.clock.add = (...a) => got.push(a);
  B.see({ ack: 0, ackAge: 8191 });                     // noch nichts von mir angekommen
  assert.deepEqual(got, []);
  B.t = 1040; B.see({ ack: 1, ackAge: 3, time: 777 }); // hello ging bei 1000 raus
  assert.deepEqual(got.splice(0), [[1000, 1040, 777, 3]]);
  B.see({ ack: 2, ackAge: 0 }); B.see({ ack: 60000, ackAge: 0 }); // nie geschickt
  assert.deepEqual(got, []);
  for (let i = 0; i < 300; i++) { B.t += 10; B.c.flush(null); }  // Nummern 2 bis 301
  B.see({ ack: 1, ackAge: 0 }); B.see({ ack: 45, ackAge: 0 });    // Sendezeit schon überschrieben
  assert.deepEqual(got, []);
  B.see({ ack: 46, ackAge: 0, time: 5 }); B.see({ ack: 301, ackAge: 0, time: 5 });
  assert.deepEqual(got.map((a) => a[0]), [1040 + 45 * 10, 1040 + 300 * 10]);
});

/* ------------------------------------------------------------- Senderate */
// Spielt sec Sekunden mit einer Bildrate. fire: Dauerfeuer, der Schuss fällt auf einen Tick. Gibt Rate und größte Lücke zurück.
function drive({ fps, wobble = 0, hiccup = null, fire = 0, sec = 20, seed = 1 }) {
  const B = bench(), rng = random(seed), { c } = B, TICK = 1000 / 128;
  B.sent.length = 0;
  let sim = B.t, next = B.t + 50, late = 0, frames = 0;
  const t0 = B.t;
  while (B.t < t0 + sec * 1000) {
    let dt = 1000 / fps * (1 + (rng() * 2 - 1) * wobble);
    if (hiccup && rng() < dt / hiccup[0]) dt += hiccup[1];
    B.t += dt; frames++;
    let shots = 0;
    for (; sim + TICK <= B.t; sim += TICK) if (fire && sim >= next) { next += fire; shots++; c.event('shot', { n: sim }, true); c.event('hit', { n: sim }, true); }
    const n = B.sent.length;
    c.beat(ME);
    if (shots && B.sent.length !== n + 1) late++;
    if (B.sent.length > n + 1) assert.fail('zwei Frames in einem Bild');
  }
  const gaps = B.sent.slice(1).map((f, i) => f.t - B.sent[i].t);
  return { rate: B.sent.length / sec, gap: Math.max(...gaps), late, fps: frames / sec };
}

test('30 Frames pro Sekunde bei 30, 60, 144 und 240 Bildern', () => {
  for (const fps of [30, 59.94, 60, 75, 100, 144, 240, 360]) {
    const r = drive({ fps });
    assert.ok(Math.abs(r.rate - 30) < 0.7, `${fps} Bilder: ${r.rate.toFixed(1)}/s`);
    assert.ok(r.gap < 34 + 1000 / fps, `${fps} Bilder: Lücke ${r.gap.toFixed(1)} ms`);
  }
  assert.ok(Math.abs(drive({ fps: 20 }).rate - 20) < 0.2); // mehr als ein Frame pro Bild gibt es nie
});

test('30 Frames pro Sekunde auch, wenn die Bildrate zittert oder stockt', () => {
  for (const fps of [30, 60, 144, 240]) for (const seed of [1, 2, 3]) {
    const a = drive({ fps, wobble: 0.3, seed }), b = drive({ fps, wobble: 0.05, hiccup: [700, 90], seed });
    assert.ok(a.rate > 27.5 && a.rate < 31, `${fps} Bilder zittern: ${a.rate.toFixed(1)}/s`);
    assert.ok(b.rate > 25.5 && b.rate < 31, `${fps} Bilder stocken: ${b.rate.toFixed(1)}/s`);
  }
});

test('Dauerfeuer: jeder Schuss geht im selben Bild raus, trotzdem höchstens etwa 36 Frames pro Sekunde', () => {
  for (const fps of [30, 60, 100, 144, 240]) for (const wobble of [0, 0.3]) {
    const r = drive({ fps, wobble, fire: 91 });
    assert.equal(r.late, 0);
    assert.ok(r.rate > 28 && r.rate <= 36, `${fps} Bilder: ${r.rate.toFixed(1)}/s`);
    assert.ok(r.gap < 34 + 1000 / fps * (1 + wobble), `${fps} Bilder: Lücke ${r.gap.toFixed(1)} ms`);
  }
});

test('Uhr mit negativen oder riesigen Werten bremst das Senden nicht', () => {
  for (const t of [-5e6, 0, 4e9]) {
    const B = bench({ open: false }); B.t = t; B.link.onopen(); B.sent.length = 0;
    for (let i = 0; i < 60; i++) { B.t += 1000 / 60; B.c.beat(ME); }
    assert.ok(Math.abs(B.sent.length - 30) <= 1, `${t}: ${B.sent.length}`);
  }
});

test('idle: Lebenszeichen nur, wenn sonst nichts rausgeht', () => {
  const B = bench(); B.sent.length = 0;
  for (let i = 0; i < 10; i++) { B.t += 200; B.c.idle(); }
  assert.deepEqual([B.sent.length, B.sent.every((f) => f.p === null)], [10, true]);
  B.sent.length = 0;
  for (let i = 1; i <= 120; i++) { B.t += 1000 / 60; B.c.beat(ME); if (i % 12 === 0) B.c.idle(); }
  assert.ok(B.sent.length > 55 && B.sent.every((f) => f.p));
  B.sent.length = 0; B.c.event('away', { on: true }); B.t += 200; B.c.idle(); // Tab weg, es wird nicht mehr gezeichnet
  assert.deepEqual(types(B), ['away']);
});

/* ------------------------------------------------------------ Ereignisse */
test('Ereignisse gehen nie verloren, bleiben in Reihenfolge und kommen genau einmal', () => {
  const B = bench(), rng = random(7);
  let n = 0;
  for (let i = 0; i < 4000; i++) {
    B.t += rng() * 20;
    for (let k = rng() < 0.3 ? Math.floor(rng() * 4) : 0; k > 0; k--) B.c.event('move', { n: n++ }, rng() < 0.2);
    if (rng() < 0.9) B.c.beat(rng() < 0.5 ? ME : null); else B.c.idle();
  }
  B.t += 500; B.c.idle();
  assert.deepEqual(B.sent.flatMap((f) => f.e).slice(1).map((e) => e[1].n), Array.from({ length: n }, (_, i) => i));
});

test('Viele Ereignisse auf einmal: kein Frame wird größer, als das Match erlaubt', () => {
  const B = bench(); B.sent.length = 0;
  const rays = Array.from({ length: 10 }, (_, i) => ({ x: 12.3456 + i, y: 1.2345, z: -30.1234, nx: 0.1234, ny: 0.5, nz: -0.7, foot: 'metal' }));
  for (let i = 0; i < 30; i++) B.c.event('shot', { slot: 1, ox: 1, oy: 2, oz: 3, rays, n: i }, true);
  for (let i = 30; i < 400; i++) B.c.event('move', { n: i });
  B.t += 20; B.c.beat(ME);
  assert.deepEqual(B.sent.flatMap((f) => f.e.map((e) => e[1].n)), Array.from({ length: 400 }, (_, i) => i));
  for (const f of B.sent) assert.ok(f.size <= MAX_IN && f.e.length <= 80, `${f.size} Byte, ${f.e.length} Ereignisse`);
  assert.deepEqual(B.sent.map((f) => f.head.seq), B.sent.map((f, i) => B.sent[0].head.seq + i));
});

test('Ereignisse sind Momentaufnahmen, und eins, das sich nicht schreiben lässt, hält die anderen nicht auf', () => {
  const B = bench(); B.sent.length = 0;
  const d = { x: 1.23456, list: [{ y: 1 }] }, loop = {}; loop.loop = loop;
  B.c.event('move', d); d.x = 9; d.list[0].y = 9;
  try { B.c.event('move', loop); } catch { /* der Bus fängt das ab */ }
  B.c.event('dry', { x: NaN });
  B.t += 50; B.c.beat(ME);
  assert.deepEqual(B.sent.flatMap((f) => f.e), [['move', { x: 1.235, list: [{ y: 1 }] }], ['dry', { x: null }]]);
});

/* --------------------------------------------------------------- Empfang */
test('Ereignisse kommen vor dem Zustand aus demselben Frame', () => {
  const B = bench(), order = [];
  B.c.onevent = (type) => order.push(type); B.c.onstate = (list, head) => order.push(`bild ${head.seq}`);
  B.link.onframe(packAll({ seq: 7, ack: 0, ackAge: 8191, time: 1 }, []), '[["spawn",{}],["hurt",{}]]');
  assert.deepEqual(order, ['spawn', 'hurt', 'bild 7']);
});

test('Kaputtes vom Match wirft nichts um', (t) => {
  t.mock.method(console, 'error', () => {});
  const B = bench(); let seen = 0;
  B.c.onstate = () => { seen++; };
  const good = packAll({ seq: 1, ack: 0, ackAge: 8191, time: 1 }, []);
  for (const e of ['', '{', '{}', 'null', '5', '"text"', '[1]', '[null]', '[[]]', '[{}]', '[["spawn"]]']) B.link.onframe(good, e);
  assert.equal(seen, 11, 'der Zustand daneben zählt trotzdem');
  for (const s of [Uint8Array.of(), Uint8Array.of(3), Uint8Array.of(9, 9, 9), good.subarray(0, 12)]) B.link.onframe(s, null);
  assert.equal(seen, 11);
  B.log.length = 0;
  B.c.onevent = (type) => { B.log.push(type); if (type === 'a') throw new Error('kaputt'); };
  B.say(['a', {}], ['b', {}]);
  assert.deepEqual([B.log, B.c.over], [['a', 'b'], null]);
});

/* ------------------------------------------------------------------ Ende */
test('no beendet: Grund genau einmal, danach geht nichts mehr rein oder raus', () => {
  const B = bench(); B.sent.length = 0; let seen = 0; B.c.onstate = () => { seen++; };
  B.link.onframe(packAll({ seq: 1, ack: 1, ackAge: 0, time: 1 }, []), '[["hurt",{}],["no",{"why":"idle"}],["hurt",{}]]');
  assert.deepEqual([B.log, B.c.over, B.closed, seen], [[['hurt', {}], 'zu: idle'], 'idle', 1, 0]);
  B.link.onclose('closed'); B.say(['no', { why: 'full' }]); B.see(); B.c.event('move', {}, true); B.t += 999; B.c.beat(ME); B.c.idle(); B.c.leave(); B.c.end('x');
  assert.deepEqual([B.log.length, B.c.over, B.sent.length], [2, 'idle', 0]);
});

test('Leitung weg: Grund kommt durch', () => {
  const B = bench(); B.link.onclose('lost'); B.link.onclose('lost');
  assert.deepEqual([B.log, B.c.over], [['zu: lost'], 'lost']);
  const N = bench(); N.say(['no', {}]);
  assert.equal(N.c.over, 'lost');
});

test('leave schickt noch alles Wartende, dann bye, dann ist zu', () => {
  const B = bench(); B.sent.length = 0;
  B.c.event('move', { n: 1 }); B.c.leave(); B.c.leave(); B.link.onclose('closed');
  assert.deepEqual([types(B), B.closed, B.c.over, B.log], [['move', 'bye'], 1, 'closed', []]); // wer selbst geht, braucht keine Meldung
});

test('leave vor dem Öffnen: kein bye ohne hello, die Leitung geht zu', () => {
  const B = bench({ open: false }); B.c.leave(); B.link.onopen();
  assert.deepEqual([B.sent.length, B.closed], [0, 1]);
});

/* ---------------------------------------------------------------- Stille */
test('Leitung tot, aber keiner sagt es: Der Client merkt es an der Stille', () => {
  const B = bench();
  B.say(['welcome', { id: 'p1' }]);
  for (let i = 0; i < 50; i++) { B.t += 200; B.see(); B.c.idle(); }
  assert.equal(B.c.over, null);
  let ms = 0;
  while (!B.c.over && ms < 60e3) { B.t += 200; ms += 200; B.c.idle(); }
  assert.ok(ms >= 4000 && ms <= 8000, `${ms} ms`);
  assert.deepEqual([B.c.over, B.closed], ['lost', 1]);
});

test('Stille zählt nicht, solange der Browser selbst steht', () => {
  const B = bench();
  B.say(['welcome', { id: 'p1' }]);
  // Karte lädt, Tab schläft, Rechner zugeklappt: Danach liegen die Frames noch in der Warteschlange
  for (const gap of [3e3, 60e3, 60e3, 8 * 3600e3]) { B.t += gap; B.c.idle(); B.see(); }
  assert.equal(B.c.over, null);
});

/* ------------------------------------------------------- Mit echtem Match */
test('Nummern laufen im echten Spiel auf beiden Seiten über', () => {
  const map = buildMap(), world = new World(map.solids, map.water?.y), nav = buildNav(map, world), sim = new Sim(5);
  const match = new Match({ map, world, nav, code: 'TEST', rng: sim.rng, options: { fill: 2, time: 600 } });
  match.seq = 65300;
  const loop = () => { match.tick(sim.t); sim.after(16.667, loop); };
  loop();
  const P = new Player(sim, wire(sim, () => match, { ms: 25 }), { map, world, nav, fps: 60, off: -7e5 });
  P.client.seq = 65400;
  sim.run(3000);
  const peer = [...match.peers.values()][0];
  let last = null, stuck = 0, worst = 0;
  for (let t = 3000; t < 15000; t += 100) {
    sim.run(t);
    if (last !== null && newer(peer.seq, last) <= 0) stuck++;
    last = peer.seq;
    worst = Math.max(worst, Math.abs(P.client.clock.now() - match.time));
  }
  assert.ok(P.client.seq < 1000 && match.seq < 1000, 'beide sind übergelaufen');
  assert.deepEqual([stuck, peer.bad, P.client.over], [0, 0, null]);
  assert.ok(worst < 25, `Uhr geht ${worst.toFixed(1)} ms falsch`);
  assert.ok(Math.abs(P.client.ping - 50) < 25 && Math.abs(peer.ping - 50) < 25, `Ping ${P.client.ping.toFixed(0)}, Match sagt ${peer.ping.toFixed(0)}`);
});
