// Prüft client/clock.js: die Uhr des Matches und den Verzug pro Gegner. Start: node --test modules/net/test/clock.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { Clock, Delay } from '../client/clock.js';
import { NETS, Pipe, Sim, random, serverClock } from './lab/net.mjs';

const near = (a, b, eps, what = '') => assert.ok(Math.abs(a - b) <= eps, `${what} ${a} statt ${b}`);

/* ------------------------------------------------------------------- Uhr */
// Ein Client schickt 30-mal pro Sekunde, das Match antwortet 60-mal, gezeichnet wird mit 144. Fehler = Uhr minus wahre Matchzeit, pro Bild.
// off: so falsch geht die eigene Uhr, drift: und so viel läuft sie zu schnell. at(sim, ctx): Eingriffe zu bestimmten Zeiten
function run({ up = NETS.normal, down = up, secs = 20, off = -5e6, drift = 0, coarse = false, seed = 1, at } = {}) {
  const sim = new Sim(seed), U = new Pipe(sim, up), D = new Pipe(sim, down), server = serverClock(sim, coarse), ctx = { off, U, D };
  const local = () => sim.t * (1 + drift) + ctx.off, C = new Clock(local), sent = [], err = [];
  let seq = 0, ack = null, ackT = 0;
  const say = () => { const n = seq++; sent[n] = local(); U.send(40, () => { ack = n; ackT = server(); }); sim.after(1000 / 30, say); };
  const answer = () => { if (ack !== null) { const a = ack, time = server(), hold = time - ackT; D.send(400, () => C.add(sent[a], local(), time, hold)); } sim.after(1000 / 60, answer); };
  const frame = () => { C.step(); if (C.ready) err.push({ t: sim.t, e: C.now() - sim.t }); sim.after(1000 / 144, frame); };
  sim.after(3, say); sim.after(5, answer); sim.after(0, frame);
  at?.(sim, ctx);
  sim.run(secs * 1000);
  return { C, err };
}
const span = (err, from, to = 1e9) => { const L = err.filter((x) => x.t >= from && x.t < to).map((x) => x.e); return { lo: Math.min(...L), hi: Math.max(...L), mid: L.reduce((a, x) => a + x, 0) / L.length }; };
// Schnellster Gang der Uhr in einem Bild: 0,01 = ein Prozent zu schnell oder zu langsam
const pace = (err, from) => { let m = 0; for (let i = 1; i < err.length; i++) if (err[i].t > from) m = Math.max(m, Math.abs(err[i].e - err[i - 1].e) / (err[i].t - err[i - 1].t)); return m; };

test('Vor der ersten Quittung: nicht bereit, aber auch kein Unsinn', () => {
  let t = 500;
  const C = new Clock(() => t);
  assert.equal(C.ready, false); assert.equal(C.now(), 500);
  C.step(); t = 600; C.step(); assert.equal(C.now(), 600);
  C.add(560, 600, 90000, 0);
  assert.equal(C.ready, true); assert.equal(C.now(), 90020); assert.equal(C.ping, 40);
});

test('Jedes Netz: stimmt auf wenige Millisekunden und läuft gleichmäßig', () => {
  const most = { glasfaser: 0.6, normal: 1.5, wlan: 3, hotspot: 4, mies: 3 };
  for (const net in NETS) for (const seed of [1, 2]) {
    const { C, err } = run({ up: NETS[net], seed }), s = span(err, 1000);
    assert.ok(s.lo > -most[net] && s.hi < most[net], `${net}: ${s.lo.toFixed(2)} bis ${s.hi.toFixed(2)} ms`);
    assert.ok(pace(err, 1000) < 0.0081, `${net}: Gang ${(100 * pace(err, 1000)).toFixed(2)} %`);
    near(C.ping, 2 * NETS[net].ms, 40, `${net}: Ping`);
    assert.ok(Math.max(...err.filter((x) => x.t < 1000).map((x) => Math.abs(x.e))) < (NETS[net].loss ? 110 : 25), `${net}: gleich am Anfang schon brauchbar`);
  }
});

test('Eigene Uhr geht falsch, läuft zu schnell oder springt (Rechner hat geschlafen)', () => {
  for (const off of [0, 1.7e12, -3e7]) near(span(run({ off }).err, 1000).mid, 0, 1, `Versatz ${off}:`);
  for (const drift of [2e-4, -2e-4]) { const s = span(run({ drift, secs: 40 }).err, 5000); assert.ok(s.lo > -2.5 && s.hi < 2.5, `Drift: ${s.lo.toFixed(2)} bis ${s.hi.toFixed(2)}`); }
  for (const jump of [-60000, 300, 60000]) {
    const { err } = run({ at: (sim, ctx) => sim.at(8000, () => { ctx.off += jump; }) }), s = span(err, 8150);
    assert.ok(s.lo > -4 && s.hi < 4, `nach einem Sprung von ${jump} ms: ${s.lo.toFixed(1)} bis ${s.hi.toFixed(1)}`);
  }
});

test('Ungleiche Wege: konstant halb daneben, mehr kann niemand wissen, aber ruhig', () => {
  const s = span(run({ up: { ms: 10, jitter: 2 }, down: { ms: 50, jitter: 2 } }).err, 2000);
  near(s.mid, -20, 1); assert.ok(s.hi - s.lo < 2);
});

test('Stau in einer Richtung: kurz ist egal, lang zieht die Uhr nur sanft mit und danach zurück', () => {
  const jam = (ms) => (sim, { U }) => { sim.at(6000, () => { U.ms += 200; }); sim.at(6000 + ms, () => { U.ms -= 200; }); };
  const short = span(run({ at: jam(2500) }).err, 1000);
  assert.ok(short.lo > -3 && short.hi < 3, `2,5 s Stau: ${short.lo.toFixed(1)} bis ${short.hi.toFixed(1)}`);
  const { err } = run({ at: jam(9000), secs: 30 }), s = span(err, 1000), after = span(err, 22000);
  assert.ok(s.hi < 105 && s.lo > -5, `9 s Stau: ${s.lo.toFixed(1)} bis ${s.hi.toFixed(1)}`);
  assert.ok(pace(err, 1000) < 0.061, `Gang ${(100 * pace(err, 1000)).toFixed(1)} %`);
  assert.ok(after.lo > -3 && after.hi < 3, 'danach stimmt sie wieder');
});

test('Grobe Uhr auf dem Server (5-ms-Schritte): kleiner fester Fehler, kein Eiern', () => {
  for (const net of ['glasfaser', 'normal', 'wlan']) {
    const { err } = run({ up: NETS[net], coarse: true }), s = span(err, 2000);
    assert.ok(s.lo > -7 && s.hi < 2 && s.hi - s.lo < 4.5, `${net}: ${s.lo.toFixed(1)} bis ${s.hi.toFixed(1)}`);
    assert.ok(pace(err, 1000) < 0.0081);
  }
});

/* ---------------------------------------------------------------- Verzug */
// Proben alle gap ms, line ms unterwegs, dazu extra(i). Rechnet wie state() in game.js, gibt den Verzug pro Bild zurück
function feed({ gap = 1000 / 30, line = 40, secs = 20, extra = () => 0, kink = () => 0, D = new Delay(), rng = random(3), dt = 1000 / 144 }) {
  const list = [], out = [];
  let free = 0;
  for (let i = 0; i * gap < secs * 1000; i++) { free = Math.max(free + 0.01, i * gap + line + extra(i, rng)); list.push({ t: i * gap, at: free }); }
  let i = 0, seen = 0, old = null, guess = 0, n = 0;
  for (let T = line; T < secs * 1000; T += dt) {
    for (; i < list.length && list[i].at <= T; i++) { if (old !== null) D.add(list[i].at - old, list[i].at - seen, kink(i, rng), list[i].at - list[i].t); seen = list[i].at; old = list[i].t; }
    const d = D.step(dt);
    if (T > secs * 300) { n++; if (T - d - old > 25) guess++; }
    out.push({ T, d });
  }
  return { D, out, guess: guess / n, last: out.at(-1).d };
}

test('Verzug: so klein, dass nur kurz geraten wird', () => {
  // Alle 33 ms eine Probe, 40 ms unterwegs: Das Neueste ist 40 bis 73 ms alt. Gut die Hälfte des Abstands darf geraten sein.
  const a = feed({}), b = feed({ gap: 1000 / 60, line: 25 });
  assert.ok(a.last > 48 && a.last < 60, `Mensch ${a.last.toFixed(1)} ms`);
  assert.ok(b.last > 18 && b.last < 30, `Bot ${b.last.toFixed(1)} ms`);
  assert.equal(a.guess, 0);
  // Zittert die Leitung, wächst er mit, aber nicht bis zum schlimmsten Fall
  const c = feed({ extra: (i, r) => r() * 25 });
  assert.ok(c.last > a.last + 3 && c.last < a.last + 25, `mit Zittern ${c.last.toFixed(1)} ms`);
  assert.ok(c.guess < 0.05, `${(100 * c.guess).toFixed(1)} % lange geraten`);
});

test('Verzug: Absprünge und Stöße sollen bekannt sein, bevor sie zu sehen sind', () => {
  const late = feed({ kink: (i) => (i % 15 === 0 ? 75 : 0) }), none = feed({});
  assert.ok(late.last > 65 && late.last > none.last + 8, `${late.last.toFixed(1)} ms statt ${none.last.toFixed(1)}`);
});

test('Verzug: Ein einzelner Aussetzer wird nicht sekundenlang bestraft', () => {
  const { out } = feed({ secs: 25, extra: (i) => (i === 300 ? 220 : 0) }), at = (T) => out.find((x) => x.T >= T).d, calm = at(9900), top = Math.max(...out.filter((x) => x.T > 10000).map((x) => x.d));
  assert.ok(top < calm + 55, `${calm.toFixed(0)} ms, danach bis ${top.toFixed(0)} ms`);
  assert.ok(at(14500) < calm + 6, `nach vier Sekunden noch ${at(14500).toFixed(0)} ms, vorher ${calm.toFixed(0)}`);
});

test('Verzug: Schlechtes Netz treibt ihn schnell hoch, gutes sanft wieder herunter, nie ruckartig', () => {
  const { out } = feed({ secs: 40, extra: (i, r) => (i > 300 && i < 600 && r() < 0.15 ? 150 : 0) }), at = (T) => out.find((x) => x.T >= T).d;
  assert.ok(at(13000) > at(9000) + 40, `${at(9000).toFixed(0)} auf ${at(13000).toFixed(0)} ms in drei Sekunden`);
  assert.ok(at(26000) < at(20000) - 30 && at(31000) < at(9000) + 5, `und wieder herunter: ${[20, 23, 26, 29, 31].map((s) => at(s * 1000).toFixed(0)).join(', ')} ms`);
  for (let i = 1; i < out.length; i++) if (out[i].T > 1000) { const v = (out[i].d - out[i - 1].d) / (out[i].T - out[i - 1].T); assert.ok(v < 0.1201 && v > -0.1001, `Tempo ${v}`); }
});

test('Verzug: Eine lange Leitung ist kein schlechtes Netz, aber mehr als 200 ms Puffer gibt es nie', () => {
  const far = feed({ line: 340 });
  assert.ok(far.last > 348 && far.last < 360 && far.guess === 0, `Satellit ${far.last.toFixed(0)} ms`);
  const { out } = feed({ secs: 30, extra: (i, r) => (r() < 0.05 ? 500 : 0) }), top = Math.max(...out.filter((x) => x.T > 3000).map((x) => x.d));
  assert.ok(top > 150 && top < 250, `dauernd halbe Sekunden Loch: bis ${top.toFixed(0)} ms`);
});

test('Verzug bleibt in seinen Grenzen, auch bei Unsinn', () => {
  const D = new Delay();
  for (const a of [[70, -2.1, 0, 54], [NaN, NaN], [70, 0, 5]]) { const E = new Delay(); E.add(...a); E.step(16); E.add(73, 33, 0, 40); E.step(16); assert.ok(E.now > 5 && E.now < 600, `${a}: ${E.now}`); } // am Anfang springt die Uhr noch, auch zurück
  for (let i = 0; i < 500; i++) { D.add(1e5, i % 2 ? 5000 : 500, 1e5); D.step(250); assert.ok(D.now <= 600 && D.now >= 5); }
  for (const [age, gap] of [[0, 0], [-50, 10], [20, 20]]) for (let i = 0; i < 2000; i++) { D.add(age, gap, 0, 0); D.step(16); assert.ok(Number.isFinite(D.now) && D.now >= 5 && D.now <= 600); }
  assert.ok(D.now < 10);
});
