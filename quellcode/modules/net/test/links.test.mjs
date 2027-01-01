// Prüft client/links.js. Start: node --test modules/net/test/links.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { wsLink, localLink } from '../client/links.js';
import { Client } from '../client/client.js';
import { Match } from '../server/match.js';
import { PROTO, pack, unpack } from '../shared/proto.js';
import { buildMap } from '../../../js/map.js';
import { World } from '../../../js/world.js';
import { buildNav } from '../../bots/index.js';

const tick = () => new Promise(setImmediate); // danach sind alle Microtasks durch
const S = (...b) => Uint8Array.from(b);

// Verhält sich wie der WebSocket im Browser: wirft beim Senden vor dem Öffnen, schweigt danach, meldet close erst später
class FakeSocket {
  constructor(url) { Object.assign(this, { url, readyState: 0, bufferedAmount: 0, got: [], shut: [] }); FakeSocket.last = this; }
  send(b) {
    if (this.readyState === 0) throw new Error('InvalidStateError');
    if (this.readyState === 1) this.got.push(unpack(Uint8Array.from(b)));
  }
  close(code) {
    if (code !== undefined && code !== 1000 && !(code >= 3000 && code < 5000)) throw new Error('InvalidAccessError');
    this.shut.push(code);
    if (this.readyState < 2) this.readyState = 2;
  }
  // Was der Server oder der Browser tut
  open() { this.readyState = 1; this.onopen?.({ type: 'open' }); }
  say(data) { this.onmessage?.({ data }); }
  frame(state, events) { this.say(pack(state, events).buffer); }
  end(code = 1006, reason = '') { this.readyState = 3; if (code === 1006) this.onerror?.({ type: 'error' }); this.onclose?.({ code, reason, wasClean: code !== 1006 }); }
}

// Link mit Mitschrift. Die Callbacks kommen wie im Client erst nach dem Erzeugen dazu.
function listen(link) {
  const log = [];
  link.onopen = () => log.push('auf');
  link.onframe = (s, e) => log.push([s && [...s], e]);
  link.onclose = (why) => log.push(`zu: ${why}`);
  return log;
}
const ws = (WS = FakeSocket) => { const link = wsLink('wss://hops.example/ws/K7QXM', WS), log = listen(link); return { link, log, ws: WS === FakeSocket ? FakeSocket.last : null }; };

/* --------------------------------------------------------------- wsLink */
test('wsLink: auf, Frames in Reihenfolge, zu', async () => {
  const L = ws();
  assert.equal(L.ws.url, 'wss://hops.example/ws/K7QXM');
  assert.equal(L.ws.binaryType, 'arraybuffer'); // Blobs kämen erst später und durcheinander
  await tick();
  assert.deepEqual(L.log, []);
  L.ws.open();
  for (let i = 0; i < 5; i++) L.ws.frame(S(i), `[${i}]`);
  L.ws.frame(null, '[5]'); L.ws.frame(S(6), null);
  L.ws.end(1000, 'idle');
  await tick();
  assert.deepEqual(L.log, ['auf', ...[0, 1, 2, 3, 4].map((i) => [[i], `[${i}]`]), [null, '[5]'], [[6], null], 'zu: idle']);

  const M = ws(); M.ws.open();
  for (let i = 0; i < 5; i++) M.link.send(S(i), `[${i}]`);
  M.link.send(null, '[5]'); M.link.send(S(6), null); M.link.send(null, null);
  assert.deepEqual(M.ws.got.map(([s, e]) => [s && [...s], e]), [...[0, 1, 2, 3, 4].map((i) => [[i], `[${i}]`]), [null, '[5]'], [[6], null]]); // und kein leerer Frame
});

test('wsLink: warum zu ist, sagt der Server, sonst heißt es lost', async () => {
  for (const [code, reason, why] of [[1000, 'idle', 'idle'], [4000, 'replaced', 'replaced'], [1000, '', 'closed'], [1006, '', 'lost'], [1001, '', 'lost'], [1012, '', 'lost'], [1011, 'limit', 'limit']]) {
    const L = ws(); L.ws.open(); L.ws.end(code, reason); await tick();
    assert.deepEqual(L.log, ['auf', `zu: ${why}`], `${code} ${reason}`);
  }
});

test('wsLink: onclose kommt genau einmal, egal wer zuerst zumacht', async () => {
  const A = ws(); A.ws.open(); A.link.close(); A.link.close(); A.ws.end(1000); A.ws.end(1006); A.link.close(); await tick();
  assert.deepEqual(A.log, ['auf', 'zu: closed']);
  const B = ws(); B.ws.open(); B.ws.end(1006); B.link.close(); B.ws.end(1000, 'idle'); await tick();
  assert.deepEqual(B.log, ['auf', 'zu: lost']);
});

test('wsLink: new WebSocket wirft (CSP) oder fehlt ganz', async () => {
  for (const WS of [class { constructor() { throw new Error('SecurityError: Refused to connect'); } }, null, 5]) {
    const L = ws(WS);
    L.link.send(S(1), '[1]'); // darf auch vor dem onclose nichts werfen
    assert.deepEqual(L.log, [], 'nicht schon beim Erzeugen, da hört noch niemand zu');
    await tick();
    assert.deepEqual(L.log, ['zu: lost']);
    L.link.send(S(1), '[1]'); L.link.close(); await tick();
    assert.deepEqual(L.log, ['zu: lost']);
  }
  const old = Object.getOwnPropertyDescriptor(globalThis, 'WebSocket');
  try {
    Object.defineProperty(globalThis, 'WebSocket', { value: undefined, configurable: true, writable: true });
    const link = wsLink('wss://hops.example/ws/A'), log = listen(link); await tick();
    assert.deepEqual(log, ['zu: lost']);
  } finally { if (old) Object.defineProperty(globalThis, 'WebSocket', old); }
});

test('wsLink: Verbindung klappt nie', async () => {
  const A = ws(); A.link.send(S(1), '[1]'); A.ws.end(1006); await tick(); // abgelehnt
  assert.deepEqual([A.log, A.ws.got], [['zu: lost'], []]);
  const B = ws(); await tick(); B.link.close(); await tick(); // hängt, bis der Client aufgibt
  assert.deepEqual([B.log, B.ws.shut], [['zu: closed'], [1000]]);
});

test('wsLink: nach close ist Ruhe, auch wenn das open schon unterwegs war', async () => {
  const L = ws(); L.link.close(); L.ws.open(); L.ws.frame(S(1), '[1]'); L.link.send(S(2), '[2]'); L.ws.end(1000); await tick();
  assert.deepEqual([L.log, L.ws.got], [['zu: closed'], []]);
  const M = ws(); M.ws.open(); M.link.send(S(1), '["bye"]'); M.link.close(); M.link.send(S(2), '[2]'); M.ws.frame(S(3), '[3]'); await tick();
  assert.deepEqual([M.log, M.ws.got.length], [['auf', 'zu: closed'], 1]); // das Letzte vor dem close geht noch raus
});

test('wsLink: Textframes und kaputte Frames fallen weg, danach geht es weiter', async () => {
  const L = ws(); L.ws.open();
  for (const bad of ['', 'hallo', '2000000000', S().buffer, S(9).buffer, S(9, 0, 1).buffer, S(0, 0, 0xE2, 0x82).buffer, undefined]) L.ws.say(bad);
  L.ws.frame(S(1), '[1]'); await tick();
  assert.deepEqual(L.log, ['auf', [[1], '[1]']]);
});

test('wsLink: auf verstopfter Leitung fallen Zustände weg, Ereignisse nie', () => {
  const L = ws(); L.ws.open();
  L.ws.bufferedAmount = 50e3;
  L.link.send(S(1), null); L.link.send(S(2), '[2]'); L.link.send(null, '[3]');
  assert.deepEqual(L.ws.got, [[null, '[2]'], [null, '[3]']]);
  L.ws.bufferedAmount = 0;
  L.link.send(S(4), '[4]');
  assert.deepEqual([...L.ws.got[2][0]], [4]);
});

/* ------------------------------------------------------------ localLink */
const map = buildMap(), world = new World(map.solids, map.water?.y), nav = buildNav(map, world);
const room = (options = {}) => { let t = 0; const match = new Match({ map, world, nav, code: 'TEST', options: { fill: 0, ...options } }); return { match, now: () => t, step: async (ms = 17) => { t += ms; match.tick(t); await tick(); } }; };
const HELLO = (more) => JSON.stringify([['hello', { v: PROTO, name: 'Max', skin: 1, token: '', ...more }]]);
const words = (log) => log.map((e) => (Array.isArray(e) ? (e[1] ? JSON.parse(e[1]).map((x) => x[0]).join() : 'bild') : e));

test('localLink: spielt mit einem echten Match', async () => {
  const R = room(), link = localLink(R.match, { now: R.now }), log = listen(link);
  assert.deepEqual([log, R.match.peers.size], [[], 0], 'nichts sofort');
  await tick();
  assert.deepEqual([log, R.match.peers.size], [['auf'], 1]);
  link.send(null, HELLO()); await tick(); await R.step(); await R.step();
  assert.deepEqual(words(log), ['auf', 'welcome', 'bild']);
  assert.equal(R.match.humans, 1);
  link.send(null, '[["ready",{}]]'); await tick(); await R.step();
  assert.equal(words(log).at(-1), 'roster,spawn');
  link.close(); await tick();
  assert.deepEqual([log.at(-1), R.match.peers.size, R.match.humans], ['zu: closed', 0, 0]);
  await R.step(); link.send(null, HELLO()); link.close(); await R.step();
  assert.equal(log.filter((e) => e === 'zu: closed').length, 1);
  assert.equal(log.at(-1), 'zu: closed');
});

test('localLink: Match wirft raus, erst der Grund, dann einmal zu', async () => {
  const R = room(), link = localLink(R.match, { now: R.now }), log = listen(link);
  await tick(); link.send(null, HELLO({ v: PROTO + 1 })); await R.step(); await R.step(); link.close(); await tick();
  assert.deepEqual(words(log), ['auf', 'no', 'zu: version']);
  assert.equal(R.match.peers.size, 0);
});

test('localLink: vor dem Öffnen geschlossen hinterlässt keine Leiche im Match', async () => {
  const R = room(), link = localLink(R.match, { now: R.now }), log = listen(link);
  link.close(); await tick(); await R.step();
  assert.deepEqual([log, R.match.peers.size], [['zu: closed'], 0]);
});

test('localLink: was vor dem close gesendet wurde, kommt noch an', async () => {
  const R = room(), link = localLink(R.match, { now: R.now }), got = [];
  listen(link); await tick();
  const { receive } = R.match;
  R.match.receive = function (conn, s, e, now) { got.push(e); return receive.call(this, conn, s, e, now); };
  link.send(null, HELLO()); link.send(null, '[["dry",{"slot":0}]]'); link.close(); await tick(); await R.step();
  assert.deepEqual([got.length, R.match.peers.size], [2, 0]);
});

test('localLink: mit Laufzeit in Reihenfolge, für einen ganzen Client', async () => {
  const R = room(), link = localLink(R.match, { delay: 3, now: R.now }), c = new Client(link, { name: 'Max', now: R.now });
  let why = null; c.onclose = (w) => { why = w; };
  for (let i = 0; i < 40 && !c.welcome; i++) { await R.step(); await new Promise((r) => setTimeout(r, 1)); }
  assert.equal(c.welcome.name, 'Max');
  c.leave(); await new Promise((r) => setTimeout(r, 20));
  assert.deepEqual([why, R.match.peers.size], [null, 0]);
});
