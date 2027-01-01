// Prüft den Weg ohne Server: client/direct.js, meet.js, mqtt.js, wire.js und server/tab.js. Start: node --test modules/net/test/direkt.test.mjs
// Echte Leitungen von Browser zu Browser gibt es hier nicht, die prüft test/browser/direkt.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createNet } from '../index.js';
import { createDirect } from '../client/direct.js';
import { meet } from '../client/meet.js';
import { mqtt } from '../client/mqtt.js';
import { wire } from '../client/wire.js';
import { serve } from '../server/tab.js';
import { loadMap } from '../server/maps.js';
import { PROTO, pack, packAll, packMe, unpack } from '../shared/proto.js';
import { broker } from './lab/broker.mjs';
import { Sim } from './lab/net.mjs';
import { createBus } from '../../../js/bus.js';
import { M } from '../../../js/move.js';
import * as logic from '../../weapons/logic.js';

const drain = ((real) => () => new Promise(real))(setImmediate), sleep = ((real) => (ms) => new Promise((r) => real(r, ms)))(setTimeout);
async function until(fn, ms = 3000) { for (const t = Date.now(); !fn();) { if (Date.now() - t > ms) assert.fail(`nach ${ms} ms immer noch nicht: ${fn}`); await sleep(5); } }
const S = (...b) => Uint8Array.from(b), text = (s) => new TextEncoder().encode(s);

/* -------------------------------------------------------------- Attrappen */
// Setzt Globales und räumt es nach dem Test wieder weg. first: so war es, bevor der erste Test etwas angefasst hat
const first = new Map(), { random } = Math;
function put(t, things) {
  for (const [k, value] of Object.entries(things)) {
    if (!first.has(k)) first.set(k, Object.getOwnPropertyDescriptor(globalThis, k));
    const old = first.get(k);
    Object.defineProperty(globalThis, k, { configurable: true, writable: true, value });
    t.after(() => { if (old) Object.defineProperty(globalThis, k, old); else delete globalThis[k]; });
  }
}

// Künstliche Zeit fürs ganze Programm, auch der Zufall ist jedes Mal derselbe
class Time extends Sim {
  constructor(t, seed = 1) {
    super(seed);
    this.timers = new Set();
    let ids = 0;
    const start = (fn, ms = 0, every = false) => {
      const id = ++ids, run = () => { if (!this.timers.has(id)) return; if (every) this.after(ms, run); else this.timers.delete(id); fn(); };
      this.timers.add(id); this.after(ms, run);
      return id;
    };
    const stop = (id) => { this.timers.delete(id); };
    put(t, { setTimeout: (fn, ms) => start(fn, ms), setInterval: (fn, ms) => start(fn, ms, true), clearTimeout: stop, clearInterval: stop });
    Math.random = this.rng; t.after(() => { Math.random = random; });
  }
  async pass(ms) {
    const end = this.t + ms;
    await drain();
    while (this.list.length && this.list[0].t <= end) { const e = this.list.shift(); this.t = e.t; e.fn(); await drain(); }
    this.t = end;
  }
  async until(fn, ms = 60e3) { const t0 = this.t; while (!fn()) { if (this.t - t0 >= ms) assert.fail(`nach ${ms} ms immer noch nicht: ${fn}`); await this.pass(20); } return this.t - t0; }
}

// Der echte Adapter mit dem echten Raum, nur ohne eigenen Thread. Übergebene Puffer sind danach auch hier weg.
function desk(time) {
  const D = { dead: false, onmessage: null, port: { onmessage: null, postMessage: (m, more) => pass(m, more, (data) => { if (!D.dead) D.onmessage({ data }); }) } };
  const pass = (m, transfer = [], fn) => { const data = structuredClone(m, { transfer }); time.after(0, () => fn(data)); };
  D.postMessage = (m, more) => pass(m, more, (data) => { if (!D.dead) D.port.onmessage({ data }); });
  D.terminate = () => { D.dead = true; const { room } = D.port; if (room) { clearTimeout(room.timer); room.loop = () => {}; } };
  serve(D.port, () => time.t);
  return D;
}

const state = (seq) => packAll({ seq, time: 0, ack: 0, ackAge: 0 }, []);

// Broker, Router und Worker aus Papier. Jeder Teilnehmer (seat) erreicht seine Broker nach so vielen ms (reach), und seine Uhr geht falsch (skew).
// Nachrichten brauchen lag ms, einige gehen verloren (loss).
class World {
  constructor(time) { Object.assign(this, { time, lag: () => 80, loss: 0, hello: pack(state(65500), null), rooms: new Map(), said: [], ends: new Map(), wires: [], desks: [] }); }
  // real: mit echtem Raum im Worker. late: Eine Adresse, ohne die keine Leitung zustande kommt, findet sein Browser erst nach so vielen ms.
  seat({ reach = { a: 100 }, line = true, gather = 200, start = 500, fail = '', skew = 0, real = false, late = 0 } = {}) {
    const W = this, { time } = this, P = { reach, line, desks: [], wires: [], links: [], slept: 0 };
    P.direct = {
      date: () => 1.8e12 + time.t + skew, brokers: Object.keys(reach), ice: [],
      meet(code, brokers) {
        const M = { up: 0, on: new Set(), onup: null, onmessage: null, ondark: null, code, close(last) { if (last) M.say(last); M.on.clear(); M.up = 0; W.rooms.get(code).delete(M); } };
        M.say = (m) => { const e = structuredClone(m), on = [...M.on]; W.said.push([time.t, e, P]); for (const o of W.rooms.get(code)) if (o !== M && time.rng() >= W.loss) time.after(W.lag(), () => { if (on.some((b) => o.on.has(b))) o.onmessage?.(structuredClone(e)); }); };
        if (!W.rooms.has(code)) W.rooms.set(code, new Set());
        W.rooms.get(code).add(M); P.meet = M;
        for (const b of brokers) if (P.reach[b] >= 0) time.after(P.reach[b], () => { if (!W.rooms.get(code).has(M)) return; M.on.add(b); M.up = M.on.size; M.onup?.(); });
        if (brokers.every((b) => P.reach[b] === -1)) time.after(50, () => M.ondark?.());
        return M;
      },
      wire() {
        if (fail === 'Leitung') throw new Error('kein WebRTC');
        let over = false, other = null, up = false;
        const w = { P, onopen: null, onbytes: null, onclose: null, all: !late, get over() { return over; }, get up() { return up && !over; } }, name = `sdp${W.wires.length}`; // all: Der andere kennt alle unsere Adressen
        const local = () => new Promise((r) => { time.after(gather, () => r(name)); if (late) time.after(late, () => { if (!over) w.onmore?.(`${name} ganz`); }); }), open = () => { if (!over && !up) { up = true; w.onopen?.(); } };
        const know = (sdp) => { other = W.ends.get(sdp.split(' ')[0]); if (!other) throw new Error('kein SDP'); w.more(sdp); };
        const join = () => time.after(60, () => { if (over || other.over || !P.line || !other.P.line || !w.all || !other.all) return; open(); other.open(); });
        W.ends.set(name, w); W.wires.push(w); P.wires.push(w);
        w.open = open;
        w.end = (why, bye) => { if (over) return; over = true; w.onclose?.(why, bye); };
        w.offer = local;
        w.answer = async (sdp) => { know(sdp); return local(); };
        w.accept = async (sdp) => { know(sdp); w.paired = other.paired = true; join(); };
        w.more = (sdp) => { if (sdp.endsWith(' ganz')) other.all = true; if (w.paired) join(); };
        w.send = (b) => { const c = Uint8Array.from(b), o = other; if (up && !over) time.after(20, () => { if (!o.over) o.onbytes?.(c.buffer); }); };
        w.close = (why = 'closed') => { if (over) return; over = true; const o = other; if (up) time.after(20, () => o.end(why, true)); };
        // Reißt ohne Abschied
        w.cut = () => { over = true; other.end('lost', false); };
        return w;
      },
      worker() {
        if (fail === 'Datei fehlt') { const d = { postMessage() {}, terminate() {} }; time.after(100, () => d.onerror?.({})); return d; }
        const say = (ms, m) => time.after(ms, () => { if (!d.dead) d.onmessage({ data: m }); });
        const d = real ? desk(time) : { dead: false, got: [], terminate() { d.dead = true; }, postMessage(m) {
          if (!d.dead) d.got.push(m);
          if (m[0] === 'start') say(start, [fail === 'Karte kaputt' ? 'fail' : 'ready']); else if (m[0] === 'open' && W.hello) say(5, ['data', m[1], W.hello.slice()]); // begrüßt jeden
        } };
        P.desks.push(d); W.desks.push(d);
        return d;
      },
    };
    P.way = createDirect({ ...P.direct, now: () => time.t - P.slept });
    P.link = (code = 'K7QXM', more = '') => {
      const l = P.way.link(`wss://hops.example/ws/${code}?map=x${more}`), at = time.t;
      Object.assign(l, { took: null, why: null, frames: [], onopen: () => { l.took = time.t - at; }, onframe: (s, e) => l.frames.push([s && [...s], e]), onclose: (why) => { l.why = why; } });
      P.links.push(l);
      return l;
    };
    return P;
  }
  get hosts() { return this.desks.filter((d) => !d.dead).length; }
  get lines() { return this.wires.filter((w) => w.up).length / 2; }
  talk(kind) { return this.said.filter((e) => e[1].t === kind); }
}
const lab = (t, seed) => { const time = new Time(t, seed), world = new World(time); return { time, world }; };

/* -------------------------------------------------------- Wer macht auf? */
test('NEU macht sofort auf, ohne zu fragen', async (t) => {
  const { time, world } = lab(t), A = world.seat(), a = A.link('K7QXM', '&neu=1');
  await time.until(() => a.took);
  assert.ok(a.took <= 520, `${a.took} ms`);
  assert.deepEqual([world.talk('ask').length, A.desks[0].got[0], A.desks[0].got[1][0]], [0, ['start', 'K7QXM', 'map=x'], 'open']);
  await time.pass(10e3);
  assert.ok(world.talk('host').length >= 4, 'meldet sich regelmäßig');
});

test('Gastgeber da: Gast ist gleich drin und braucht die Broker nicht mehr', async (t) => {
  const { time, world } = lab(t), A = world.seat(), B = world.seat();
  A.link('K7QXM', '&neu=1'); await time.pass(5000);
  const b = B.link(); await time.until(() => b.took);
  assert.ok(b.took < 1000, `${b.took} ms`);
  await time.pass(5000);
  assert.deepEqual([world.hosts, world.lines, B.meet.up, A.meet.up, world.talk('ask').length, world.talk('answer').length], [1, 1, 0, 1, 1, 1]);
  assert.deepEqual(A.desks[0].got.map((m) => m[0]), ['start', 'open', 'open']);
});

test('Niemand da: Nach ein paar Sekunden macht er selbst auf', async (t) => {
  const { time, world } = lab(t), a = world.seat().link(); await time.until(() => a.took);
  assert.ok(a.took > 3000 && a.took < 5500, `${a.took} ms`);
  assert.deepEqual([world.hosts, world.lines], [1, 0]);
});

test('Mehrere mit demselben Link: am Ende sind alle in einem Raum, egal wer wann kommt', async (t) => {
  let slowest = 0, doubles = 0;
  for (let seed = 1; seed <= 40; seed++) {
    await t.test(`Zufall ${seed}`, async (t) => {
      const { time, world } = lab(t, seed);
      world.lag = () => 30 + time.rng() ** 3 * 800; world.loss = 0.1; // zähe Broker, jede zehnte Nachricht fehlt
      const n = 2 + seed % 4, seats = Array.from({ length: n }, () => world.seat({ reach: { a: 50 + time.rng() * 900 }, gather: 50 + time.rng() * 1400, start: 300 + time.rng() * 1500, skew: (time.rng() - 0.5) * 6e5 }));
      const links = seats.map(() => null), spread = [0, 200, 3000, 6000][seed % 3 ? seed % 4 : 0];
      // Wer rausfliegt, versucht es sofort noch einmal, so wie index.js
      const go = (i) => { const l = links[i] = seats[i].link(); l.onclose = (why) => { l.why = why; assert.match(why, /^(lost|yield|host)$/); doubles++; time.after(1, () => go(i)); }; };
      seats.forEach((_, i) => time.after(time.rng() * spread, () => go(i)));
      const took = await time.until(() => links.every((l) => l?.took !== null && l && !l.why) && world.hosts === 1 && world.lines === n - 1, 30e3);
      slowest = Math.max(slowest, took - spread);
      await time.pass(15e3);
      assert.deepEqual([world.hosts, world.lines], [1, n - 1], 'und dabei bleibt es');
    });
  }
  assert.ok(slowest < 10e3, `langsamster Fall ${slowest} ms`);
  assert.ok(doubles <= 4, `${doubles} mal musste jemand noch einmal ran`);
});

test('Zwei Gastgeber in einem Raum: Der jüngere gibt auf, seine Gäste kommen mit', async (t) => {
  for (let seed = 1; seed <= 6; seed++) await t.test(`Zufall ${seed}`, async (t) => {
    const { time, world } = lab(t, seed), A = world.seat(), B = world.seat({ reach: { a: -2, b: 100 } }), C = world.seat({ reach: { a: -2, b: 100 } }); // B und C erreichen erst einen anderen Broker
    const a = A.link(); await time.until(() => a.took);
    const b = B.link(), c = C.link(); await time.until(() => b.took && c.took);
    assert.equal(world.hosts, 2);
    B.meet.on.add('a'); C.meet.on.add('a'); // jetzt hören sie einander
    await time.until(() => b.why && c.why, 8000);
    assert.deepEqual([a.why, b.why, c.why, world.hosts], [null, 'yield', 'yield', 1]);
    for (const P of [B, C]) P.reach.a = 100;
    const again = [B, C].map((P) => { const l = P.way.link('/ws/K7QXM'); l.onopen = () => { l.took = true; }; return l; });
    await time.until(() => again.every((l) => l.took), 8000);
    assert.deepEqual([a.why, world.hosts, world.lines], [null, 1, 2]);
  });
});

test('Zweiter Gastgeber noch beim Aufmachen: Er wird Gast, ohne dass es jemand merkt', async (t) => {
  const { time, world } = lab(t), A = world.seat(), B = world.seat({ start: 3000 });
  const a = A.link('K7QXM', '&neu=1'), b = B.link('K7QXM', '&neu=1'); await time.until(() => a.took && b.took);
  await time.pass(5000);
  assert.deepEqual([a.why, b.why, world.hosts, world.lines], [null, null, 1, 1]);
});

test('Gastgeber hat geschlafen und seine Gäste sind längst woanders: Er kommt nach', async (t) => {
  for (const [os, slept] of [['Windows', 0], ['Mac und Linux: Dort bleibt im Schlaf auch performance.now() stehen', 60e3]]) await t.test(os, async (t) => {
    const { time, world } = lab(t), A = world.seat(), B = world.seat(), a = A.link('K7QXM', '&neu=1'); await time.pass(2000);
    const { onmessage } = A.meet; A.meet.on.clear(); A.meet.onmessage = null; // Deckel zu
    const list = time.list.splice(0), until = time.t + 60e3; // seine Timer stehen
    const b = B.link(); await time.until(() => b.took); time.run(until); time.list.push(...list.map((e) => ({ ...e, t: until })));
    Object.assign(A.meet, { onmessage }); A.meet.on.add('a'); A.slept = slept;
    await time.until(() => a.why ?? b.why, 10e3);
    assert.deepEqual([a.why, b.why, world.hosts], ['yield', null, 1]);
  });
});

/* ---------------------------------------------------------- Weg und wieder da */
test('Gastgeber geht: Er sagt Bescheid, und einer der Gäste macht wieder auf', async (t) => {
  for (const how of ['Runde verlassen', 'Tab zu']) await t.test(how, async (t) => {
    const page = new Map(); put(t, { addEventListener: (k, fn) => page.set(fn, k), removeEventListener: (k, fn) => page.delete(fn) });
    const { time, world } = lab(t, 3), A = world.seat(), rest = [world.seat(), world.seat(), world.seat()];
    const a = A.link('K7QXM', '&neu=1'), [leave] = [...page.keys()]; await time.pass(1000);
    const links = rest.map((P) => P.link()); await time.until(() => links.every((l) => l.frames.length));
    assert.deepEqual([page.size, page.get(leave)], [4, 'pagehide']);
    if (how === 'Tab zu') leave(); else a.close();
    await time.until(() => links.every((l) => l.why === 'lost'), 100);
    assert.deepEqual([a.why, world.hosts, page.size], [how === 'Tab zu' ? 'lost' : 'closed', 0, 0]);
    const again = rest.map((P) => P.link()), took = await time.until(() => again.every((l) => l.took));
    assert.ok(took < 4500, `alle wieder da nach ${took} ms`);
    assert.deepEqual([world.hosts, world.lines], [1, 2]);
  });
});

test('Nach einem Wechsel wieder Gast: Reißt dann die Leitung, fragt er so geduldig wie beim ersten Mal, bevor er selbst aufmacht', async (t) => {
  const { time, world } = lab(t), B = world.seat(), a = world.seat().link('K7QXM', '&neu=1'); await time.pass(1000);
  const b = B.link(); await time.until(() => b.took); a.close(); await time.until(() => b.why);
  world.seat().link('K7QXM', '&neu=1'); await time.pass(1000); const c = B.link(); await time.until(() => c.took); assert.ok(world.talk('ask').at(-1)[1].left < 2000, 'der alte Gastgeber ist weg');
  c.close(); B.link(); await time.pass(1000); const { left } = world.talk('ask').at(-1)[1]; assert.ok(left >= 3000, `${left} ms`);
});

test('Gast geht: Beim Gastgeber ist sein Platz sofort frei', async (t) => {
  const { time, world } = lab(t), A = world.seat(), B = world.seat(); A.link('K7QXM', '&neu=1'); await time.pass(1000);
  for (const how of ['close', 'cut']) {
    const b = B.link(); await time.until(() => b.took);
    if (how === 'close') b.close(); else B.wires.at(-1).cut();
    await time.pass(50);
    assert.deepEqual([A.desks[0].got.at(-1)[0], world.lines, world.hosts], ['shut', 0, 1], how);
  }
});

test('Der Raum wirft jemanden raus: Der Grund kommt an, die anderen spielen weiter', async (t) => {
  const { time, world } = lab(t), A = world.seat(), B = world.seat(), C = world.seat(), a = A.link('K7QXM', '&neu=1'); await time.pass(1000);
  const b = B.link(), c = C.link(); await time.until(() => b.took && c.took);
  const id = A.desks[0].got.filter((m) => m[0] === 'open')[1][1]; A.desks[0].onmessage({ data: ['shut', id, 'idle'] }); await time.pass(50);
  assert.deepEqual([[b.why, c.why].sort(), a.why, world.lines], [['idle', null], null, 1]);
  A.desks[0].onmessage({ data: ['shut', A.desks[0].got[1][1], 'idle'] }); await time.pass(50); // den Gastgeber selbst
  assert.deepEqual([a.why, [b.why, c.why].sort(), world.hosts], ['idle', ['idle', 'lost'], 0]);
});

/* ------------------------------------------------------ Was schiefgehen kann */
test('Kein Broker erreichbar', async (t) => {
  for (const more of ['', '&neu=1']) for (const [reach, ms] of [[{ a: -1, b: -1 }, 100], [{ a: -2, b: -1 }, 8400]]) { // -1: scheitert gleich, -2: hängt
    const { time, world } = lab(t), l = world.seat({ reach }).link('K7QXM', more), took = await time.until(() => l.why);
    assert.deepEqual([l.why, took <= ms, took > ms - 1000, l.took, time.timers.size, world.hosts], ['dark', true, true, null, 0, 0], `${took} ms`);
  }
});

test('Nur einer von mehreren Brokern geht, und der kommt spät', async (t) => {
  const { time, world } = lab(t), A = world.seat({ reach: { a: -1, b: 2500, c: -2 } }), B = world.seat({ reach: { a: 60, b: 3000, c: 80 } });
  const a = A.link('K7QXM', '&neu=1'); await time.until(() => a.took); await time.pass(3000);
  const b = B.link(); await time.until(() => b.took);
  assert.deepEqual([world.hosts, world.lines], [1, 1]);
});

test('Ein Broker nimmt uns an und wirft uns gleich wieder raus, immer wieder: Der Raum geht trotzdem auf', async (t) => {
  const { time, world } = lab(t), A = world.seat(), a = A.link(); await time.until(() => A.meet.up);
  const M = A.meet, off = () => { M.on.clear(); M.up = 0; time.after(1000, on); }, on = () => { M.on.add('a'); M.up = 1; M.onup(); time.after(300, off); }; time.after(300, off);
  await time.until(() => a.took ?? a.why, 10e3); assert.deepEqual([a.why, world.hosts], [null, 1]);
});

test('Antwort da, aber keine Leitung: Es liegt an den Routern, und das steht da', async (t) => {
  const { time, world } = lab(t), A = world.seat(), B = world.seat({ line: false }), a = A.link('K7QXM', '&neu=1'); await time.pass(1000);
  const b = B.link(), took = await time.until(() => b.why);
  assert.deepEqual([b.why, b.took, took < 12e3, a.why, world.hosts], ['nat', null, true, null, 1]);
  await time.pass(15e3);
  assert.deepEqual([A.wires.every((w) => w.over), B.wires.every((w) => w.over)], [true, true], 'der Gastgeber räumt auf');
});

test('Der Gastgeber wartet in einem anderen Tab, und sein Takt läuft nur noch einmal pro Minute: Liegt es an den Routern, steht das trotzdem da', async (t) => {
  const { time, world } = lab(t), A = world.seat(), B = world.seat({ line: false }), { setInterval } = globalThis;
  globalThis.setInterval = (fn) => setInterval(fn, 60e3); A.link('K7QXM', '&neu=1'); globalThis.setInterval = setInterval; await time.pass(5000);
  const b = B.link(), took = await time.until(() => b.why, 40e3); assert.deepEqual([b.why, took < 12e3], ['nat', true], `${took} ms`);
});

test('Der STUN-Server lässt sich Zeit: Die Adresse, die erst nach Angebot oder Antwort da ist, wird nachgeschickt', async (t) => {
  for (const [who, guest, host] of [['beim Gast', 3000, 0], ['beim Gastgeber', 0, 3000], ['bei beiden', 3000, 4000]]) await t.test(who, async (t) => {
    const { time, world } = lab(t), a = world.seat({ late: host }).link('K7QXM', '&neu=1'); await time.pass(1000);
    const b = world.seat({ late: guest }).link(); await time.until(() => b.took ?? b.why); await time.pass(5000);
    assert.deepEqual([a.why, b.why, b.took < 6000, world.hosts, world.lines], [null, null, true, 1, 1]);
  });
  await t.test('und genau diese Nachricht geht verloren', async (t) => {
    const { time, world } = lab(t), A = world.seat({ late: 3000 }), B = world.seat({ late: 2000 }), a = A.link('K7QXM', '&neu=1'); await time.pass(1000); const b = B.link(), lost = [];
    for (const { meet } of [A, B]) { const { say } = meet; meet.say = (m) => { if (/ ganz/.test(m.sdp) && !lost.includes(meet)) lost.push(meet); else say(m); }; }
    await time.until(() => b.took ?? b.why); assert.deepEqual([a.why, b.why, lost.length, b.took < 7000], [null, null, 2, true], `${b.took} ms`);
  });
  await t.test('und es ist noch gar kein Gastgeber da', async (t) => {
    const { time, world } = lab(t), a = world.seat().link(), b = world.seat({ late: 700 }).link(); await time.until(() => a.took && b.took, 12e3);
    assert.deepEqual([a.why, b.why, world.hosts, world.lines], [null, null, 1, 1]);
  });
});

test('Gastgeber verschwindet mitten im Kennenlernen: Dann macht der Gast selbst auf', async (t) => {
  for (const when of ['vor der Antwort', 'nach der Antwort']) await t.test(when, async (t) => {
    const { time, world } = lab(t), A = world.seat({ gather: when === 'vor der Antwort' ? 900 : 100 }), B = world.seat(); A.link('K7QXM', '&neu=1'); await time.pass(1000);
    const b = B.link(); await time.until(() => world.talk(when === 'vor der Antwort' ? 'ask' : 'answer').length); await time.pass(90);
    A.line = false; A.meet.close(); A.desks[0].terminate(); // Strom weg
    await time.until(() => b.took);
    assert.deepEqual([b.why, world.hosts, b.took < 25e3], [null, 1, true], `${b.took} ms`);
  });
});

test('Gastgeber ist da, antwortet aber nie', async (t) => {
  const { time, world } = lab(t), A = world.seat({ gather: 1e6 }), B = world.seat(); A.link('K7QXM', '&neu=1'); await time.pass(1000);
  const b = B.link(), took = await time.until(() => b.why);
  assert.deepEqual([b.why, took < 17e3, world.hosts], ['host', true, 1]);
});

test('Der Worker geht nicht, oder nicht einmal eine Leitung', async (t) => {
  t.mock.method(console, 'error', () => {});
  for (const [fail, more] of [['Datei fehlt', '&neu=1'], ['Karte kaputt', '&neu=1'], ['Leitung', '']]) {
    const { time, world } = lab(t), l = world.seat({ fail }).link('K7QXM', more); await time.until(() => l.why, 2000);
    assert.deepEqual([l.why, l.took], ['load', null]);
  }
});

test('Gastgeber geht, bevor er den neuen Gast begrüßt hat', async (t) => {
  const { time, world } = lab(t), a = world.seat().link('K7QXM', '&neu=1'); await time.pass(1000);
  const b = world.seat().link(); await time.until(() => b.frames.length); world.hello = null; const c = world.seat().link(); await time.until(() => c.took);
  await time.pass(50); a.close(); await time.pass(50); assert.deepEqual([b.why, c.why].sort(), ['host', 'lost']);
});

test('Halbe Leitungen: höchstens 24, nach 20 s sind sie weg und es ist wieder Platz', async (t) => {
  const { time, world } = lab(t), A = world.seat(); A.link('K7QXM', '&neu=1'); await time.pass(1000);
  const air = A.meet, X = world.seat({ line: false });
  for (let i = 0; i < 60; i++) { const w = X.way && world.ends; air.onmessage({ t: 'ask', id: `x${i}`, sdp: 'gibt es nicht', left: 1000 }); assert.ok(w); }
  await time.pass(10);
  assert.equal(A.wires.filter((w) => !w.over).length, 0, 'kaputte Angebote fliegen gleich');
  const dummy = X.way, offers = Array.from({ length: 60 }, () => { X.link('ANDER'); return X.wires.at(-1); }); assert.ok(dummy); await time.pass(300);
  A.wires.length = 0;
  for (const [i, w] of offers.entries()) air.onmessage({ t: 'ask', id: `y${i}`, sdp: `sdp${world.wires.indexOf(w)}`, left: 1000 });
  assert.equal(A.wires.length, 24);
  await time.pass(19e3); assert.equal(A.wires.filter((w) => !w.over).length, 24);
  await time.pass(1500); assert.equal(A.wires.filter((w) => !w.over).length, 0);
  const b = world.seat().link(); await time.until(() => b.took); assert.equal(world.lines, 1);
});

test('Jemand flutet den Raum mit Angeboten: Der Gastgeber hört höchstens hundert pro Sekunde, und danach kommt wieder jeder rein', async (t) => {
  const { time, world } = lab(t), A = world.seat(), a = A.link('K7QXM', '&neu=1'); await time.pass(1000);
  const b = world.seat().link(); await time.until(() => b.took); await time.pass(1500);
  const n = A.wires.length; for (let i = 0; i < 3000; i++) { A.meet.onmessage({ t: 'ask', id: `x${i}`, sdp: 'gibt es nicht', left: 1000 }); await drain(); }
  assert.equal(A.wires.length - n, 100);
  await time.pass(1500); const c = world.seat().link(); await time.until(() => c.took);
  assert.deepEqual([a.why, b.why, c.took < 1000, world.lines], [null, null, true, 2]);
});

test('Jemand ohne Raumcode spielt eine alte Meldung noch einmal ab: Die laufende Runde geht weiter', async (t) => {
  const { time, world } = lab(t), A = world.seat(), a = A.link('K7QXM', '&neu=1'); await time.pass(1000);
  const [, old] = world.talk('host')[0]; a.close(); await time.pass(60e3);
  const B = world.seat(), b = B.link('K7QXM', '&neu=1'), c = world.seat().link(); await time.until(() => b.took && c.took);
  for (let i = 0; i < 5; i++) { B.meet.onmessage(structuredClone(old)); await time.pass(1000); }
  assert.deepEqual([b.why, c.why, world.hosts, world.lines], [null, null, 1, 1]);
});

test('Müll im Raum stört niemanden, und auf eine wiederholte Frage kommt dieselbe Antwort', async (t) => {
  const { time, world } = lab(t), A = world.seat({ gather: 900 }), B = world.seat(), a = A.link('K7QXM', '&neu=1'); await time.pass(1000);
  const junk = [{}, { t: 'ask' }, { t: 'ask', id: 5 }, { t: 'ask', id: 'x' }, { t: 'ask', id: 'x', sdp: 7 }, { t: 'host', id: 'x' }, { t: 'host', id: 'x', born: 'alt' }, { t: 'host', id: 'x', born: null }, { t: 'gone', id: 'x', to: 'niemand' }, { t: 'answer', id: 'x', to: 'y', sdp: 'z' }, { t: 'quatsch', id: 'x' }, [], { id: {} }];
  for (const m of junk) A.meet.onmessage(m);
  const b = B.link(); await time.pass(500);
  for (const m of [...junk, { t: 'ask', id: 'x', left: -1e9 }, { t: 'ask', id: 'x', left: 1e300 }, { t: 'answer', id: 'x', to: 'nicht wir', sdp: 'z' }]) B.meet.onmessage(m);
  const ask = world.talk('ask')[0][1]; A.meet.onmessage(ask); A.meet.onmessage(ask); // zweimal wiederholt, bevor die Antwort fertig ist
  await time.until(() => b.took); A.meet.onmessage(ask); await time.pass(200);
  const answers = world.talk('answer').map((e) => e[1]);
  assert.deepEqual([a.why, b.why, A.wires.length, answers.length >= 2, new Set(answers.map((m) => m.sdp)).size], [null, null, 1, true, 1]);
});

test('Frames: gehen durch, alte Zustände fallen weg, ihre Ereignisse nicht', async (t) => {
  const { time, world } = lab(t), A = world.seat(), B = world.seat(), a = A.link('K7QXM', '&neu=1'); await time.pass(1000);
  const b = B.link(); await time.until(() => b.took);
  await time.pass(50); a.frames.length = b.frames.length = 0;
  const [d] = A.desks, [me, id] = d.got.filter((m) => m[0] === 'open').map((m) => m[1]);
  b.send(S(1, 2, 3, 4), '[1]'); b.send(null, '[2]'); b.send(null, null); a.send(S(9), null); await time.pass(50);
  assert.deepEqual(d.got.filter((m) => m[0] === 'data').map(([, who, x]) => [who === id, ...unpack(x).map((y) => (y?.length && typeof y !== 'string' ? [...y] : y))]), [[false, [9], null], [true, [1, 2, 3, 4], '[1]'], [true, null, '[2]']]);
  for (const who of [me, id]) for (const [seq, e] of [[65534, null], [65535, '[1]'], [65534, '[2]'], [65533, null], [0, null], [65535, null], [1, '[3]']]) d.onmessage({ data: ['data', who, pack(state(seq), e)] });
  d.onmessage({ data: ['data', me, S(9)] }); d.onmessage({ data: ['data', id, S(9)] }); d.onmessage({ data: ['data', 'niemand', S(9)] });
  await time.pass(50);
  for (const l of [a, b]) assert.deepEqual(l.frames.map(([s, e]) => [s && (s[2] | s[3] << 8), e]), [[65534, null], [65535, '[1]'], [null, '[2]'], [0, null], [1, '[3]']]);
});

/* --------------------------------------------------------------- Leitung */
// Zwei RTCPeerConnections aus Papier. Was rausgeht, liegt in fast.out und sure.out, link() verbindet zwei.
class RTC {
  static all = [];
  constructor(conf) { Object.assign(this, { conf, channels: [], added: [], connectionState: 'new', iceGatheringState: 'new', localDescription: null, remoteDescription: null, over: false }); RTC.all.push(this); }
  createDataChannel(label, more) { const c = { label, more, readyState: 'connecting', bufferedAmount: 0, out: [], send(x) { if (c.readyState !== 'open') throw new Error('InvalidStateError'); c.out.push(x); } }; this.channels.push(c); this[label] = c; return c; }
  async createOffer() { return { type: 'offer', sdp: 'Angebot' }; }
  async createAnswer() { return { type: 'answer', sdp: 'Antwort' }; }
  async setLocalDescription(d) { this.localDescription = { ...d }; this.iceGatheringState = 'gathering'; }
  async setRemoteDescription(d) { if (!/^v=0|Angebot|Antwort/.test(d.sdp)) throw new Error('OperationError'); this.remoteDescription = d; }
  async addIceCandidate(c) { this.added.push(c); }
  found(type) { this.localDescription.sdp += ` ${type}`; this.onicecandidate?.({ candidate: { type, candidate: 'candidate:1' } }); }
  close() { this.over = true; }
  open(...names) { for (const n of names) { this[n].readyState = 'open'; this[n].onopen?.(); } }
}
const LINE = 'm=application 9 UDP/DTLS/SCTP webrtc-datachannel\r\n';
function cable(t) {
  const time = new Time(t), log = [], w = wire(['stun:a', 'stun:b'], { RTC, now: () => time.t }), pc = RTC.all.pop();
  Object.assign(w, { onopen: () => log.push('auf'), onbytes: (b) => log.push([...new Uint8Array(b)]), onclose: (why, bye) => log.push([why, bye]) });
  return { time, w, pc, log };
}

test('Leitung: zwei Kanäle, und das Angebot wartet kurz auf Adressen', async (t) => {
  const { time, w, pc } = cable(t);
  assert.deepEqual(pc.conf, { iceServers: [{ urls: 'stun:a' }, { urls: 'stun:b' }] });
  assert.deepEqual(pc.channels.map((c) => [c.label, c.more]), [['sure', { negotiated: true, id: 0 }], ['fast', { negotiated: true, id: 1, ordered: false, maxRetransmits: 0 }]]);
  for (const [name, happen, ms, want] of [
    ['alles gefunden', (pc) => { pc.found('host'); pc.iceGatheringState = 'complete'; pc.onicegatheringstatechange(); }, 1, 'Angebot host'],
    ['Adresse aus dem Internet da, der zweite Server schweigt', (pc) => { pc.found('host'); pc.found('srflx'); }, 250, 'Angebot host srflx'],
    ['kein Server antwortet', (pc) => pc.found('host'), 1500, 'Angebot host'],
  ]) {
    const w = wire([], { RTC, now: () => time.t }), pc = RTC.all.pop(); let got = null;
    w.offer().then((sdp) => { got = sdp; }); await time.pass(1); happen(pc);
    await time.pass(ms - 10 > 0 ? ms - 10 : 0); if (ms > 10) assert.equal(got, null, name);
    await time.pass(10); assert.equal(got, want, name);
  }
  let got = null; w.answer(`v=0\r\n${LINE}`).then((sdp) => { got = sdp; }); await time.pass(1600);
  assert.deepEqual([got, pc.remoteDescription.type], ['Antwort', 'offer']);
  await assert.rejects(w.accept('Müll'));
});

test('Leitung: Was nach dem Zeitlimit noch an Adressen kommt, geht hinterher, und die der anderen Seite kommen dazu', async (t) => {
  const { time, w, pc } = cable(t), more = [], sdp = (...list) => `v=0\r\n${LINE}${list.map((c) => `a=candidate:${c}\r\n`).join('')}a=mid:0\r\n`; w.onmore = (x) => more.push(x);
  let got = null; w.offer().then((x) => { got = x; }); await time.pass(1); pc.found('host'); await time.pass(1500);
  pc.found('srflx'); pc.onicecandidate({ candidate: null }); assert.deepEqual([got, more], ['Angebot host', ['Angebot host srflx']]);
  await w.accept(sdp('null')); w.more(sdp('null', 'eins')); w.more(sdp('null', 'eins', 'zwei')); assert.deepEqual(pc.added, ['eins', 'zwei'].map((c) => ({ candidate: `candidate:${c}`, sdpMLineIndex: 0 })), 'jede einmal');
  w.more(sdp(...Array.from({ length: 500 }, (_, i) => `Nr. ${i} udp`))); assert.equal(pc.added.length, 40, 'jede kostet Rechenzeit');
  w.close(); pc.found('srflx'); assert.equal(more.length, 1);
});

test('Leitung: Ein Angebot mit Ton und Bild ist nicht von uns und kostet nur Rechenzeit', async (t) => {
  for (const sdp of ['v=0\r\n', `v=0\r\n${LINE.repeat(2)}`, `v=0\r\n${'m=audio 9 UDP/TLS/RTP/SAVPF 0\r\n'.repeat(150)}`]) { const { time, w, pc } = cable(t); let no = ''; w.answer(sdp).catch((e) => { no = e.message; }); await time.pass(2000); assert.deepEqual([no, pc.remoteDescription], ['kein Angebot von uns', null]); }
});

test('Leitung: Zustände laufen auf dem schnellen Kanal, alles mit Ereignissen auf dem sicheren', (t) => {
  const { w, pc, log } = cable(t), sent = () => ['sure', 'fast'].map((k) => pc[k].out.splice(0).map((b) => [...b]));
  w.send(pack(S(1), null)); assert.deepEqual(sent(), [[], []]); // noch zu
  pc.open('sure'); assert.deepEqual(log.splice(0), ['auf']);
  w.send(pack(S(1), null)); assert.deepEqual(sent(), [[[...pack(S(1), null)]], []], 'der schnelle ist noch nicht so weit');
  pc.open('fast');
  w.send(pack(S(1), null)); w.send(pack(null, '[1]')); w.send(pack(S(2), '[2]'));
  assert.deepEqual(sent(), [[pack(null, '[1]'), pack(S(2), '[2]')].map((b) => [...b]), [[...pack(S(1), null)]]]);
  for (const k of ['sure', 'fast']) pc[k].onmessage({ data: S(4, 5).buffer });
  assert.deepEqual(log, [[4, 5], [4, 5]]);
});

test('Leitung: Im Stau fallen Zustände weg, Ereignisse nicht, und nach 10 s ist Schluss', async (t) => {
  const { time, w, pc, log } = cable(t); pc.open('sure', 'fast');
  const push = () => { w.send(pack(S(1, 2, 3), null)); w.send(pack(S(1, 2, 3), '["ä"]')); return ['sure', 'fast'].map((k) => pc[k].out.splice(0).map((b) => unpack(b).map((x) => x && (typeof x === 'string' ? x : [...x])))); };
  const all = [[[[1, 2, 3], '["ä"]']], [[[1, 2, 3], null]]], thin = [[[null, '["ä"]']], []];
  pc.sure.bufferedAmount = 4000; assert.deepEqual(push(), all);
  pc.fast.bufferedAmount = 1; assert.deepEqual(push(), thin);
  await time.pass(9900); assert.deepEqual(push(), thin);
  pc.sure.bufferedAmount = 0; assert.deepEqual(push(), all, 'geht es weiter, fängt die Zeit von vorn an');
  pc.sure.bufferedAmount = 5000; push(); await time.pass(9900); assert.deepEqual(push(), thin); assert.deepEqual(log, ['auf']);
  await time.pass(200); push();
  assert.deepEqual([log, pc.over], [['auf', ['lost', false]], true]);
});

test('Leitung: Wer auflegt, sagt warum. Reißt sie, merken wir es auch', async (t) => {
  for (const [name, happen, want] of [
    ['Abschied', (pc) => pc.sure.onmessage({ data: 'idle' }), ['idle', true]],
    ['Kanal zu', (pc) => pc.sure.onclose(), ['lost', false]],
    ['Leitung tot', (pc) => { pc.connectionState = 'failed'; pc.onconnectionstatechange(); }, ['lost', false]],
    ['Senden geht nicht', (pc, w) => { pc.sure.send = () => { throw new Error('zu'); }; w.send(pack(null, '[1]')); }, ['lost', false]],
  ]) await t.test(name, (t) => {
    const { w, pc, log } = cable(t); pc.open('sure', 'fast'); happen(pc, w);
    assert.deepEqual([log, pc.over], [['auf', want], true]);
    pc.sure.onclose(); pc.sure.onmessage({ data: S(1).buffer }); pc.fast.onmessage({ data: 'lost' }); w.send(pack(S(1), null)); w.close();
    assert.equal(log.length, 2, 'danach ist es still');
  });
  await t.test('wir selbst', async (t) => {
    const { time, w, pc, log } = cable(t); pc.connectionState = 'disconnected'; pc.onconnectionstatechange(); // fängt sich meist wieder
    pc.open('sure', 'fast'); w.close('idle'); w.close();
    assert.deepEqual([pc.sure.out, pc.over], [['idle'], false], 'der Abschied muss noch raus');
    await time.pass(1100); assert.deepEqual([log, pc.over], [['auf'], true]);
  });
  await t.test('bevor sie steht', (t) => { const { w, pc, log } = cable(t); w.close(); assert.deepEqual([log, pc.over], [[], true]); });
});

/* ---------------------------------------------------------------- Broker */
// WebSocket aus Papier
function socket() {
  const all = [];
  function WS(url, kind) { Object.assign(this, { url, kind, readyState: 0, out: [], over: false, send: (b) => this.out.push([...b]), close: () => { this.over = true; } }); all.push(this); }
  return { WS, all, get last() { return all.at(-1); } };
}
const CONNACK = [0x20, 2, 0, 0], SUBACK = [0x90, 3, 0, 1, 0], word = (s) => [s.length >> 8, s.length & 255, ...text(s)], hear = (ws, ...b) => ws.onmessage({ data: S(...b.flat()).buffer });
const publish = (topic, body) => { const n = 2 + topic.length + body.length; return [0x30, ...(n < 128 ? [n] : n < 16384 ? [n & 127 | 128, n >> 7] : [n & 127 | 128, n >> 7 & 127 | 128, n >> 14]), ...word(topic), ...body]; };

test('MQTT: Handschlag Byte für Byte, Name und Passwort stehen nicht in der Adresse', (t) => {
  new Time(t);
  const P = socket(), m = mqtt('wss://Max:ge%3Aheim@broker.example:8084/mqtt', 'k', {}, P.WS), ws = P.last;
  assert.deepEqual([ws.url, ws.kind, ws.binaryType], ['wss://broker.example:8084/mqtt', 'mqtt', 'arraybuffer']);
  ws.readyState = 1; ws.onopen();
  const [c] = ws.out, id = String.fromCharCode(...c.slice(14, 14 + c[13]));
  assert.match(id, /^hops[a-z0-9]{1,19}$/);
  assert.deepEqual(c, [0x10, c.length - 2, ...word('MQTT'), 4, 0xC2, 0, 60, ...word(id), ...word('Max'), ...word('ge:heim')]);
  m.send(S(1)); assert.equal(ws.out.length, 1, 'vorher geht nichts raus');
  hear(ws, CONNACK); assert.deepEqual([ws.out[1], m.up], [[0x82, 6, 0, 1, ...word('k'), 0], false]);
  hear(ws, SUBACK); m.send(S(1, 2)); assert.deepEqual([ws.out[2], m.up], [[0x30, 5, ...word('k'), 1, 2], true]);
  m.close(); assert.deepEqual([ws.out[3], ws.over, m.up], [[0xE0, 0], true, false]);
  const Q = socket(); mqtt('ws://broker.example', 'k', {}, Q.WS); Q.last.onopen(); assert.equal(Q.last.out[0][9], 2, 'ohne Namen');
});

test('MQTT: halbe Pakete, mehrere auf einmal, Riesen und Müll', (t) => {
  const time = new Time(t), P = socket(), got = [], fails = [], m = mqtt('ws://b', 'k', { onmessage: (b) => got.push([...b]), onfail: () => fails.push(time.t) }, P.WS), ws = P.last; ws.onopen();
  for (const b of [CONNACK, SUBACK, publish('k', [7, 8]), publish('k', new Array(300).fill(5))].flat()) hear(ws, b);
  assert.deepEqual([m.up, got.splice(0).map((b) => b.length)], [true, [2, 300]], 'jedes Byte einzeln');
  hear(ws, publish('k', [1]), publish('k', []), [0xD0, 0], [0x32, 6, ...word('k'), 0, 9, 3], publish('andere', [2])); // auch QoS 1, da steht noch eine Nummer drin
  assert.deepEqual(got.splice(0), [[1], [], [3], [2]]);
  hear(ws, 0x31, publish('k', [9]).slice(1)); assert.deepEqual(got, [], 'aufgehoben hat der Broker nur Altes, wir selbst bitten nie darum');
  const giant = publish('k', new Array(50e3).fill(1)); // in Stücken und mit dem nächsten Paket am Ende
  hear(ws, giant.slice(0, 3)); hear(ws, giant.slice(3, 20e3)); hear(ws, giant.slice(20e3), publish('k', [4])); hear(ws, giant, publish('k', [5]));
  assert.deepEqual([got.splice(0), fails], [[[4], [5]], []]);
  ws.onmessage({ data: 'Text' }); hear(ws, 0x30, 1, 0); assert.deepEqual([m.up, fails], [true, []]);
  got.length = 0; hear(ws, 0x30, 255, 255, 255, 255, 1); assert.deepEqual([m.up, fails.length, ws.over, got], [false, 1, true, []], 'da passt nichts mehr zusammen');
  hear(ws, publish('k', [6])); ws.onclose(); assert.deepEqual([got, fails.length], [[], 1], 'von der alten Leitung kommt nichts mehr');
});

test('MQTT: Lebt der Broker nicht mehr, kommt ein neuer Versuch, mit immer längeren Pausen', async (t) => {
  const time = new Time(t), P = socket(), ups = [], fails = [], m = mqtt('ws://b', 'k', { onup: () => ups.push(time.t), onfail: () => fails.push(Math.round(time.t / 100) / 10) }, P.WS);
  const greet = () => { P.last.readyState = 1; P.last.onopen(); hear(P.last, CONNACK); hear(P.last, SUBACK); };
  await time.pass(100e3); assert.deepEqual(fails.splice(0), [8, 17, 27, 39, 55, 79]); // antwortet nie: je 8 s, dazwischen 1, 2, 4, 8, 16, 30 s
  await time.pass(9e3 + 1); greet(); const at = time.t, ws = P.last;
  assert.deepEqual([m.up, P.all.length], [true, 7]);
  await time.pass(21e3); assert.deepEqual(ws.out.at(-1), [0xC0, 0]); hear(ws, 0xD0, 0);
  await time.pass(20e3); assert.deepEqual([ws.out.filter((b) => b[0] === 0xC0).length, m.up], [2, true]);
  await time.pass(20e3); assert.deepEqual([m.up, fails, ws.over], [false, [Math.round((at + 60e3) / 100) / 10], true], 'keine Antwort auf den Ping');
  await time.pass(1100); greet(); assert.deepEqual([m.up, ups.length], [true, 2], 'danach geht es wieder schnell');
  for (const no of [[0x20, 2, 0, 5], [0x90, 3, 0, 1, 128]]) { P.last.onclose(); await time.pass(1100); P.last.onopen(); if (no[0] === 0x90) hear(P.last, CONNACK); const n = fails.length; hear(P.last, no); assert.equal(fails.length, n + 1, 'abgelehnt'); await time.pass(2100); greet(); }
  m.close(); const n = P.all.length; await time.pass(200e3); assert.deepEqual([P.all.length, time.timers.size], [n, 0]);
  const bad = []; const x = mqtt('ws://b', 'k', { onfail: () => bad.push(1) }, function () { throw new Error('CSP'); }); await time.pass(500); assert.equal(bad.length, 1); x.close();
});

test('MQTT: Das Netz war weg und ist wieder da (anderes WLAN, aufgewacht): gleich neu verbinden, der Ping merkt es erst nach 40 s', (t) => {
  const page = new Map(); put(t, { addEventListener: (k, fn) => page.set(k, fn), removeEventListener: (k, fn) => { if (page.get(k) === fn) page.delete(k); } });
  new Time(t); const P = socket(), fails = [], m = mqtt('ws://b', 'k', { onfail: () => fails.push(1) }, P.WS), greet = () => { P.last.onopen(); hear(P.last, CONNACK, SUBACK); };
  greet(); page.get('online')(); assert.deepEqual([P.all.length, P.all[0].over, m.up, fails], [2, true, false, []]);
  greet(); assert.equal(m.up, true); m.close(); assert.equal(page.size, 0);
});

/* ------------------------------------------------------------- Treffpunkt */
async function brokers(t, ...list) { const B = await Promise.all(list.map((o) => broker(o))); t.after(() => Promise.all(B.map((b) => b.close()))); return B; }
function ear(t, code, urls) { const m = meet(code, urls), got = []; Object.assign(m, { onmessage: (x) => got.push(x), onup: () => got.ups++, ondark: () => { got.dark = true; } }); got.ups = 0; t.after(() => m.close()); return Object.assign(m, { got }); }

test('Treffpunkt: Gleicher Code trifft sich, jede Nachricht kommt einmal, und kein Broker erfährt etwas', async (t) => {
  const B = await brokers(t, {}, {}, { user: 'public', word: 'public' }), urls = B.map((b) => b.url), [a, b, c] = ['K7QXM', 'K7QXM', 'K7QXN'].map((code) => ear(t, code, urls));
  await until(() => a.up === 3 && b.up === 3 && c.up === 3);
  const long = { t: 'ask', id: 'abc', sdp: 'v=0 '.repeat(1500), left: 5 }; a.say(long); a.say({ t: 'host', id: 'abc' }); b.say({ t: 'ä' });
  await until(() => b.got.length === 2 && a.got.length === 1); await sleep(40);
  assert.deepEqual([b.got, a.got, c.got].map((g) => [...g]).map((g) => g.map((m) => m.t).sort()), [['ask', 'host'], ['ä'], []]);
  assert.deepEqual(b.got.find((m) => m.t === 'ask'), long);
  for (const x of B) {
    assert.deepEqual([x.log.length, x.wrong, x.topics.size], [3, [], 2]);
    const seen = [...x.topics].join() + x.log.map((d) => d.toString('latin1')).join();
    assert.ok(!/K7QX[MN]|"ask"|"host"|v=0 v=0/i.test(seen)); assert.match([...x.topics][0], /^hops\/[0-9a-f]{32}$/);
  }
  assert.equal(new Set(B[0].log.map((d) => d.subarray(0, 12).toString('hex'))).size, 3, 'nie zweimal derselbe Vorspann');
  a.close(); b.close(); c.close(); await until(() => B.every((x) => !x.lines.size));
});

test('Treffpunkt: Müll, Riesen und Wiederholtes stören nicht', async (t) => {
  const [B] = await brokers(t, {}), [a, b] = [1, 2].map(() => ear(t, 'K7QXM', [B.url])); await until(() => a.up && b.up);
  const [topic] = B.topics; a.say({ t: 'eins' }); await until(() => b.got.length);
  const [old] = B.log, broken = Buffer.from(old); broken[20] ^= 1;
  for (const d of [Buffer.alloc(0), Buffer.from('hallo'), Buffer.alloc(12), Buffer.alloc(13), Buffer.alloc(12e3, 7), Buffer.alloc(16e3, 7), Buffer.alloc(2e5, 7), Buffer.from('{"t":"host","id":"x"}'), broken, old, old, old.subarray(0, 30)]) B.say(topic, d);
  a.say(null); a.say(5); a.say('x'); a.say({ t: 'zwei' }); await until(() => b.got.length > 1); await sleep(20);
  assert.deepEqual([[...b.got], a.got.length, B.lines.size], [[{ t: 'eins' }, { t: 'zwei' }], 0, 2]);
});

test('Treffpunkt: Ein Broker reicht, und ist keiner da, sagt er es', async (t) => {
  const [B, off, late] = await brokers(t, {}, {}, {}), dead = off.url, { port } = late; await off.close(); await late.close();
  const a = ear(t, 'K7QXM', [dead, B.url, 'wss://kaputt:x', late.url]), b = ear(t, 'K7QXM', [B.url]), x = ear(t, 'K7QXM', [dead, dead.replace('/mqtt', '/x')]);
  await until(() => a.up && b.up && x.got.dark);
  a.say({ t: 'eins' }); await until(() => b.got.length); assert.deepEqual([a.up, a.got.dark, x.up], [1, undefined, 0]);
  const again = await broker({ port }); t.after(() => again.close()); await until(() => a.up === 2); assert.equal(a.got.ups, 2, 'kommt einer dazu, ist er sofort dabei');
});

/* ---------------------------------------------------------------- Worker */
const { map, world: walls } = await loadMap('kranplatz'), GAME = { map, world: walls, weapons: logic };

test('Worker: Der Raum geht auf wie gewünscht, auch unter OPEN1, und was zu früh kam, geht nicht verloren', async (t) => {
  const time = new Time(t), D = desk(time), got = [], say = (...m) => D.postMessage(m); D.onmessage = ({ data }) => got.push(data);
  const hello = (name, v = PROTO) => pack(packMe({ seq: 1, ack: 0, ackAge: 8191 }, null), JSON.stringify([['hello', { v, name, skin: 1, token: '' }]])).buffer;
  const events = (id) => got.filter((m) => m[0] === 'data' && m[1] === id).flatMap((m) => JSON.parse(unpack(m[2])[1]) ?? []);
  say('start', 'OPEN1', 'map=kranplatz&fill=3&level=schwitzer'); say('open', 'a'); say('data', 'a', hello('Anna')); say('open', 'b'); say('shut', 'b');
  await time.pass(200);
  const { room } = D.port, w = events('a').find((e) => e[0] === 'welcome')[1];
  assert.deepEqual([got[0], w.room, w.name, room.match.G.fighters.length, room.match.o.level, room.match.humans], [['ready'], 'OPEN1', 'Anna', 3, 'schwitzer', 1]);
  assert.ok(got.filter((m) => m[1] === 'a').length >= 5 && !got.some((m) => m[1] === 'b' && events('b').length), 'Zustände laufen');
  say('open', 'c'); say('data', 'c', hello('Cleo', PROTO + 1)); say('data', 'niemand', hello('X')); say('shut', 'niemand'); await time.pass(50);
  assert.deepEqual([got.filter((m) => m[0] === 'shut'), events('c')], [[['shut', 'c', 'version']], [['no', { why: 'version' }]]]);
  say('shut', 'a'); await time.pass(50); assert.deepEqual([room.match.humans, time.timers.size], [0, 0]);

  t.mock.method(console, 'error', () => {}); const no = desk(time), back = []; no.onmessage = ({ data }) => back.push(data);
  no.postMessage(['start', 'K7QXM', [['kaputt']]]); await time.pass(50); assert.deepEqual(back, [['fail']]);
});

test('Worker: Der Gastgeber rührt sich nicht. Solange andere spielen, bleibt er drin, denn ohne ihn wäre die Runde für alle vorbei', async (t) => {
  const time = new Time(t), D = desk(time), out = [], say = (...m) => D.postMessage(m); D.onmessage = ({ data: [what, id, why] }) => { if (what === 'shut') out.push([id, why, Math.round(time.t / 60e3)]); };
  let seq = 0; const send = (id, ...events) => say('data', id, pack(packMe({ seq: ++seq, ack: 0, ackAge: 8191 }, null), JSON.stringify(events)).buffer), hello = (name) => ['hello', { v: PROTO, name, skin: 1, token: '' }];
  say('start', 'K7QXM', 'map=kranplatz&fill=1'); say('open', 'a'); say('open', 'b'); send('a', hello('Anna'), ['ready', {}]); send('b', hello('Bodo'), ['ready', {}]);
  for (let s = 0; s < 480; s += 2) { send('a'); send('b', ['again', {}], ['swing', { slot: 4, t: 0 }]); await time.pass(2000); }
  assert.deepEqual([out, D.port.room.match.humans], [[], 2]);
  say('shut', 'b'); for (let s = 0; s < 360; s += 2) { send('a'); await time.pass(2000); }
  assert.deepEqual(out, [['a', 'idle', 13]], 'allein hält er den Raum nicht ewig offen');
});

/* -------------------------------------------------------------- createNet */
const HOST = 'https://hops.example', watch = (p) => { const w = { done: false }; p.then((value) => Object.assign(w, { done: true, value }), (error) => Object.assign(w, { done: true, why: error.why, text: error.message })); return w; };
const none = async () => { await new Promise((r) => setTimeout(r, 30)); return { ok: false }; }; // Hier liegen nur Dateien

// Ein Mitspieler mit echtem index.js, echtem Client und echtem Spiel. Steuert es so wie js/main.js.
const IDLE = { f: 0, r: 0, yaw: 0, pitch: 0, jump: false, jumpTap: false, slide: false, hook: false, hookTap: false, fire: false, fireTap: false, ads: false, reload: false, slot: -1 };
function player(t, world, seat = world.seat({ real: true, start: 0 }), { name = 'Anna', settings = { map: 'kranplatz', bots: 1, difficulty: 'schwitzer' }, ...more } = {}) {
  const { time } = world, bus = createBus(), P = { seat, G: null, path: [], errors: [], net: createNet({ bus, settings, server: HOST, direct: seat.direct, now: () => time.t, fetch: none, ...more }) };
  bus.on('net', (d) => { if (P.path.at(-1) !== d.state) P.path.push(d.state); if (d.error) P.errors.push(d.error); if (d.state === 'gone') P.leave(); });
  P.join = (room) => watch(P.net.join({ name, room }));
  P.start = () => {
    const G = P.G = P.net.game(GAME); let acc = 0;
    const frame = () => { if (P.G !== G) return; for (acc += 1 / 60; acc >= M.tick; acc -= M.tick) G.tick(M.tick, new Map([['me', IDLE]])); G.smooth(acc / M.tick); time.after(1000 / 60, frame); };
    frame();
  };
  P.play = async (room) => { const w = P.join(room); await time.until(() => w.done); assert.equal(w.text, undefined); P.start(); return w.value; };
  P.leave = () => { P.net.leave(); P.G?.dispose(); P.G = null; };
  P.sees = () => P.G.fighters.map((f) => f.name).filter((n) => ['Anna', 'Bodo', 'Cleo'].includes(n)).sort().join();
  P.room = () => seat.desks.at(-1)?.port.room;
  t.after(() => { P.leave(); P.net.dispose(); });
  return P;
}
const browser = (t, more) => put(t, { RTCPeerConnection: RTC, ...more });

test('Schalter: Aus ändert sich nichts, und es geht keine Anfrage raus', async (t) => {
  const made = [], count = (what, Base = Object) => class extends Base { constructor(...a) { super(...a); made.push(what); } };
  for (const [name, globals, more, want] of [
    ['nicht angefasst', {}, {}, 'off'], ['ausgeschaltet', { HOPS_DIRECT: false }, {}, 'off'], ['Angabe geht vor', { HOPS_DIRECT: true }, { direct: false }, 'off'],
    ['kein WebRTC', { RTCPeerConnection: undefined }, { direct: true }, 'off'], ['kein https', { crypto: {} }, { direct: true }, 'off'], ['im Rahmen einer fremden Seite', { top: {}, self: {} }, { direct: true }, 'off'],
    ['an', { HOPS_DIRECT: true }, {}, 'ready'], ['an mit eigenen Listen', { HOPS_DIRECT: { brokers: [], ice: [] } }, {}, 'ready'], ['an als Angabe', {}, { direct: true }, 'ready'],
    ['Server da', { HOPS_DIRECT: true }, { fetch: async () => ({ ok: true, json: async () => [] }) }, 'ready'],
  ]) await t.test(name, async (t) => {
    const time = new Time(t), asked = [], ways = [], bus = createBus(), flags = []; made.length = 0; bus.on('net', (d) => flags.push(!!d.direct));
    browser(t, { RTCPeerConnection: count('rtc'), WebSocket: count('ws'), Worker: count('worker'), ...globals });
    const fetch = more.fetch ?? none, net = createNet({ bus, server: HOST, now: () => time.t, ...more, fetch: (u) => { asked.push(u); return fetch(u); }, link: (u) => { ways.push(u); return { send() {}, close() {} }; } });
    for (let i = 0; i < 20 && net.state !== want; i++) { await time.pass(20); await sleep(2); } // import() braucht echte Zeit
    await time.pass(1000);
    const server = name === 'Server da', direct = want === 'ready' && !server;
    assert.deepEqual([net.state, made, asked, time.timers.size], [want, [], [`${HOST}/rooms`], 0]);
    assert.deepEqual(flags, want === 'ready' ? [direct] : [], 'Das Menü weiß, ob es offene Runden gibt');
    const list = watch(net.rooms()); await time.pass(50); assert.deepEqual([list.value, asked.length], direct ? [[], 1] : [server ? [] : null, 2]);
    if (!direct) { watch(net.join({ room: 'K7QXM' })); await time.pass(10); assert.deepEqual([ways, made], [[`wss://hops.example/ws/K7QXM`], []], 'der alte Weg'); }
    net.dispose();
  });
});

test('Eingeschaltet auf einer Seite, die keinen Server nennt: Dann fragt auch niemand nach einem, auf GitHub Pages stünde sonst nur ein 404 in der Konsole', async (t) => {
  for (const [name, globals, want, asks] of [
    ['an', { HOPS_DIRECT: true }, 'ready direkt', []], ['an, und ein Server ist genannt, antwortet aber nicht', { HOPS_DIRECT: true, HOPS_SERVER: 'https://server.example' }, 'ready direkt', ['https://server.example/rooms']],
    ['an, aber der Browser kann es nicht', { HOPS_DIRECT: true, RTCPeerConnection: undefined }, 'off', [`${HOST}/rooms`]], ['aus', {}, 'off', [`${HOST}/rooms`]],
  ]) await t.test(name, async (t) => {
    const time = new Time(t), asked = [], bus = createBus(); let seen = 'off'; bus.on('net', (d) => { seen = `${d.state}${d.direct ? ' direkt' : ''}`; });
    browser(t, { location: new URL(`${HOST}/spiel/`), ...globals });
    const net = createNet({ bus, now: () => time.t, fetch: (u) => { asked.push(u); return none(); } }); t.after(() => net.dispose());
    for (let i = 0; i < 20 && seen !== want; i++) { await time.pass(20); await sleep(2); }
    await time.pass(1000); assert.deepEqual([seen, asked], [want, asks]);
  });
});

test('Leere Raumwahl und NEU machen einen eigenen Raum auf, jeder andere Code fragt erst', async (t) => {
  browser(t);
  for (const [room, code, asks] of [['', /^[A-Z2-9]{5}$/, false], [undefined, /^[A-Z2-9]{5}$/, false], ['neu', /^[A-Z2-9]{5}$/, false], ['OPEN1', /^OPEN1$/, true], ['https://hops.example/#k7-qxm', /^K7QXM$/, true]]) await t.test(String(room), async (t) => {
    const { world, time } = lab(t), A = player(t, world), w = A.join(room); // ohne zu warten, ob ein Server da ist
    await time.until(() => w.done);
    assert.match(w.value.room, code); assert.deepEqual([w.value.link, world.talk('ask').length > 0], [`${HOST}/#${w.value.room}`, asks]);
    const { match, code: own } = A.room(); assert.deepEqual([own, match.o.level, match.G.fighters.length, match.mapId], [w.value.room, 'schwitzer', 2, 'kranplatz']);
    assert.ok(asks || time.t < 1000, `nach ${time.t} ms drin`);
  });
});

test('Drei spielen zusammen, dann geht der Gastgeber: Die anderen beiden sind gleich wieder in einem Raum', async (t) => {
  browser(t);
  const { world, time } = lab(t), A = player(t, world), [B, C] = ['Bodo', 'Cleo'].map((name) => player(t, world, undefined, { name })), { room, link } = await A.play('');
  await Promise.all([B.play(link), C.play(room)]); await time.pass(500);
  assert.deepEqual([A, B, C].map((P) => P.sees()), ['Anna,Bodo,Cleo', 'Anna,Bodo,Cleo', 'Anna,Bodo,Cleo']);
  assert.deepEqual([A.room().info().players, world.hosts, world.lines, B.seat.meet.up, B.net.link], [3, 1, 2, 0, link]);
  const at = time.t; A.leave(); await time.pass(50); assert.deepEqual([A.net.state, B.net.state, C.net.state], ['ready', 'lost', 'lost']);
  await time.until(() => B.net.state === 'online' && C.net.state === 'online', 6000); await time.pass(500);
  assert.deepEqual([B, C].map((P) => [P.sees(), P.net.room]), [['Bodo,Cleo', room], ['Bodo,Cleo', room]], `nach ${time.t - at} ms`);
  assert.deepEqual([world.hosts, world.lines, B.path, B.errors], [1, 1, ['ready', 'connecting', 'online', 'lost', 'online'], []]);
  const { match } = (B.room() ?? C.room()); assert.deepEqual([match.o.level, match.G.fighters.length], ['schwitzer', 2], 'mit denselben Einstellungen');
  await A.play(room); await time.pass(500); assert.deepEqual([A, B, C].map((P) => P.sees()), new Array(3).fill('Anna,Bodo,Cleo'), 'und Anna kann als Gast zurück');
});

test('Abbrechen beim Verbinden: gleich vorbei, nichts bleibt offen, und danach klappt es', async (t) => {
  browser(t);
  for (const code of ['', 'K7QXM']) for (const ms of [0, 10, 60, 150, 250, 400, 600, 1000, 3000]) await t.test(`${code ? 'zu Bodo in den Raum' : 'eigener Raum'}, nach ${ms} ms`, async (t) => {
    const { world, time } = lab(t), B = player(t, world, undefined, { name: 'Bodo' }); if (code) await B.play(code);
    const hosts = world.hosts, A = player(t, world, world.seat({ real: true, start: 0 })), w = A.join(code); await time.pass(ms);
    const was = w.done; A.leave(); await time.pass(60); if (!was) assert.deepEqual([w.why, w.text], ['left', 'Abgebrochen.']);
    await time.pass(4000); assert.deepEqual([A.net.state, A.net.room, world.hosts, world.lines, A.seat.meet?.up ?? 0, A.errors], ['ready', '', hosts, 0, 0, []]);
    if (was) assert.throws(() => A.net.game(GAME), { why: 'left' });
    await A.play(code); await time.pass(500); assert.deepEqual([A.sees(), world.hosts, A.errors], [code ? 'Anna,Bodo' : 'Anna', 1, []]);
  });
});

test('Was schiefgeht, steht kurz und auf Deutsch da', async (t) => {
  browser(t);
  for (const [name, seat, text, prepare, hello] of [
    ['kein Broker', { reach: { a: -1 } }, 'Die Vermittlung antwortet nicht. Prüf dein Internet oder versuch es später noch einmal.'],
    ['Router', { line: false }, 'Eure Router lassen keine direkte Verbindung zu. Lass jemand anderen den Raum aufmachen.', {}],
    ['Gastgeber stumm', {}, 'Der Gastgeber antwortet nicht.', { gather: 1e9 }],
    ['Worker', { fail: 'Datei fehlt' }, 'Bei dir geht der Raum nicht auf, lade die Seite neu.'],
    ['Raum beim Gastgeber hängt', {}, 'Der Gastgeber antwortet nicht.', {}, null],
    ['verschiedene Fassungen, unklar, wer weiter ist', {}, 'Ihr habt verschiedene Versionen vom Spiel. Ladet beide die Seite neu.', {}, pack(null, '[["no",{"why":"version"}]]')],
    ['Gastgeber hat noch das alte Spiel', {}, 'Der Gastgeber hat noch die alte Version offen und muss die Seite neu laden.', {}, pack(null, '[["no",{"why":"ahead"}]]')],
    ['Gast hat noch das alte Spiel', {}, 'Das Spiel hat ein Update bekommen, lade die Seite neu.', {}, pack(null, '[["no",{"why":"old"}]]')],
  ]) await t.test(name, async (t) => {
    const { world, time } = lab(t); if (hello !== undefined) world.hello = hello; if (prepare) world.seat(prepare).link('K7QXM', '&neu=1'); await time.pass(1000);
    const P = player(t, world, world.seat(seat)), w = P.join('K7QXM'); await time.until(() => w.done);
    assert.deepEqual([w.text, P.net.state, P.path], [text, 'ready', ['ready', 'connecting', 'ready']]);
  });
});

test('Nach einem Abriss reicht die Geduld für diesen Weg, und wer die anderen nicht mehr erreicht, erfährt warum', async (t) => {
  browser(t);
  for (const how of ['Broker auch weg', 'Router', 'Gastgeber kommt nach 20 s wieder']) await t.test(how, async (t) => {
    const { world, time } = lab(t), settings = { map: 'kranplatz', bots: 0 }, A = player(t, world, undefined, { settings }), B = player(t, world, undefined, { settings, name: 'Bodo' }), { room } = await A.play(''); await B.play(room); await time.pass(500);
    const at = time.t, lines = B.seat.wires.at(-1);
    if (how === 'Broker auch weg') { B.seat.reach.a = -2; lines.cut(); lines.end('lost'); await time.until(() => B.errors.length); assert.deepEqual([B.errors, B.path.at(-2)], [['Die Verbindung ist abgerissen.'], 'gone']); assert.ok(time.t - at > 40e3 && time.t - at < 60e3, `${time.t - at} ms`); }
    if (how === 'Router') { B.seat.line = false; lines.cut(); lines.end('lost'); await time.until(() => B.errors.length, 90e3); assert.deepEqual(B.errors, ['Eure Router lassen keine direkte Verbindung zu. Lass jemand anderen den Raum aufmachen.']); assert.equal(A.net.state, 'online'); }
    if (how.startsWith('Gastgeber')) { B.seat.reach.a = 20e3; lines.cut(); lines.end('lost'); B.seat.reach = { a: 7000 }; await time.until(() => B.net.state === 'online'); assert.deepEqual([B.sees(), B.errors, A.net.state], ['Anna,Bodo', [], 'online']); }
  });
});

test('Seite und Raum lesen ihre Fassung aus dem Ordner, in dem das Paket alle Skripte hat', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'hops-fassung-')), OLD = 'v-2612010000-aaaaaaaa', NEW = 'v-2612020000-bbbbbbbb', at = (name) => pathToFileURL(join(dir, name, 'modules/net/')).href;
  t.after(() => rmSync(dir, { recursive: true })); for (const name of [OLD, NEW, 'ohne']) symlinkSync(fileURLToPath(new URL('../../../', import.meta.url)), join(dir, name));
  // Der Raum aus dem einen Ordner, die Seite aus dem anderen, dazwischen eine Leitung aus Papier. -> warum es nicht geht, oder leer
  const meet = (room, page) => execFileSync(process.execPath, ['--preserve-symlinks', '--input-type=module', '-e', `
    const { Match } = await import('${at(room)}server/match.js'), { loadMap } = await import('${at(room)}server/maps.js'), { Client } = await import('${at(page)}client/client.js');
    const match = new Match(await loadMap('kranplatz')), conn = { send: (...a) => link.onframe(...a), close() {} }, link = { send: (...a) => match.receive(conn, ...a, 0), close() {} }, c = new Client(link, { name: 'Bodo' });
    c.onclose = (why) => console.log(why); match.open(conn, 0); link.onopen(); match.tick(20); if (c.welcome) console.log('drin');`], { encoding: 'utf8' }).trim();
  assert.deepEqual([meet(OLD, OLD), meet(OLD, NEW), meet(NEW, OLD), meet('ohne', NEW), meet(NEW, 'ohne')], ['drin', 'ahead', 'old', 'drin', 'drin']);
});

test('Der Raum rechnet in jedem Browser wie Node, auch wenn der Browser in der letzten Stelle anders rundet', () => {
  const at = (f) => JSON.stringify(new URL(f, import.meta.url).href);
  // Ein eigener Prozess, denn hier im Test ist der Raum schon geladen. Cosinus und Länge weichen dort ein bisschen ab, so wie in Chrome und Firefox
  const run = (file) => execFileSync(process.execPath, ['--input-type=module', '-e', `const { cos, sqrt } = Math; Math.cos = (x) => cos(x) * (1 + 3e-16); Math.hypot = (...a) => sqrt(a.reduce((s, v) => s + v * v, 0)); const before = Math.cos(1); await import(${at(file)}); console.log(before === ${Math.cos(1)}, Math.cos(1) === ${Math.cos(1)}, Math.hypot(1, 1e-3) === ${Math.hypot(1, 1e-3)})`], { encoding: 'utf8' }).trim();
  assert.equal(run('../server/tab.js'), 'false true true');
  // Cloudflare und Node laden dieselbe Datei, und immer zuerst: Danach kommen Module, die schon beim Laden rechnen
  for (const f of ['tab.js', 'worker.js', 'node.mjs']) assert.equal(/^import .*?'([^']+)'/m.exec(readFileSync(new URL('../server/' + f, import.meta.url), 'utf8'))[1], '../../../js/steady.js', f);
});
