// Prüft den Reserveweg über PeerJS: client/peer.js am Mini-Server aus lab/peerserver.mjs, und mit MQTT zusammen über client/meet.js.
// Start: node --test modules/net/test/peer.test.mjs
// Bis auf den letzten Teil ist die Zeit künstlich und der WebSocket aus Papier, er hängt direkt am Mini-Server.
import test from 'node:test';
import assert from 'node:assert/strict';
import { meet } from '../client/meet.js';
import { peer } from '../client/peer.js';
import { broker } from './lab/broker.mjs';
import { Pipe, Sim } from './lab/net.mjs';
import { peerserver } from './lab/peerserver.mjs';

const { setTimeout, clearTimeout } = globalThis, { random } = Math, sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });
const enc = new TextEncoder(), dec = new TextDecoder();
const TOPIC = 'hops/0123456789abcdef0123456789abcdef', HUB = 'hops-0123456789abcdef0123456789abcdef';

// Zeit, Netz und Server. ms, jitter: Laufzeit je Richtung
class Lab extends Sim {
  static async open(t, { seed = 1, alive, ms = 40, jitter = 20 } = {}) {
    const L = new Lab(seed), timers = L.timers = new Set();
    let ids = 0;
    globalThis.setTimeout = (fn, ms) => { const id = ++ids; timers.add(id); L.after(ms, () => { if (timers.delete(id)) fn(); }); return id; };
    globalThis.clearTimeout = (id) => { timers.delete(id); };
    Math.random = L.rng;
    t.after(() => { Object.assign(globalThis, { setTimeout, clearTimeout }); Math.random = random; });
    Object.assign(L, { net: { ms, jitter }, seats: [], alive });
    await L.on(t);
    return L;
  }
  async on(t) { const S = this.server = await peerserver({ alive: this.alive }); t.after(() => S.close()); }
  // Server weg: Alle Leitungen gehen zu, neue kommen nicht zustande
  off() { this.server = null; for (const S of this.seats) S.line.shut(); }
  pass(ms) { this.run(this.t + ms); }
  until(fn, ms = 120e3) { const t0 = this.t; while (!fn()) { if (this.t - t0 >= ms) assert.fail(`nach ${ms} ms immer noch nicht: ${fn}`); this.pass(20); } return this.t - t0; }

  // Ein Teilnehmer. net: seine Leitung, away: Rechner weg, nichts geht mehr raus oder rein, und der Server merkt es nicht
  seat(name = '', { topic = TOPIC, url = 'wss://vermittler.example/peerjs?key=peerjs', net = this.net } = {}) {
    const L = this, S = { name, got: [], self: 0, ups: 0, fails: 0, asked: [], away: false, line: null, said: 0, talk: 0 };
    function WS(url) {
      const W = Object.assign(this, { url, readyState: 0, mute: false }), up = new Pipe(L, net), down = new Pipe(L, net);
      const go = (pipe, fn) => pipe.send(0, () => { if (!W.mute && !S.away) fn(); });
      W.shut = () => { if (W.readyState < 3) { W.readyState = 3; W.onclose?.({}); } };
      // Beide Seiten müssen zumachen, erst dann vergisst der Server die id
      const far = { onmessage: null, onclose: null, send: (text) => go(down, () => { if (W.readyState === 1) W.onmessage?.({ data: text }); }), close: () => go(down, () => { W.shut(); go(up, () => far.onclose?.()); }) };
      W.send = (text) => { if (W.readyState === 0) throw new Error('InvalidStateError'); if (W.readyState === 1) go(up, () => far.onmessage?.(text)); };
      W.close = () => { if (W.readyState < 2) { W.readyState = 2; go(up, far.close); } };
      W.kill = () => { go(up, () => far.onclose?.()); W.readyState = 3; }; // Tab abgeschossen: Das Betriebssystem macht die Leitung zu
      // TCP und TLS brauchen zwei Wege hin und zurück, dann kommt die Anfrage selbst
      L.after(4 * net.ms, () => go(up, () => {
        if (W.readyState) return;
        if (!L.server) return go(down, W.shut);
        go(down, () => { if (W.readyState === 0) { W.readyState = 1; W.onopen?.({}); } });
        L.server.serve(far, url);
      }));
      S.line = W; S.asked.push(new URL(url).searchParams.get('id'));
    }
    S.peer = peer(url, topic, { onup: () => { S.ups++; }, onmessage: (b) => { const m = dec.decode(b); S.got.push(m); if (S.said && m.startsWith(name)) S.self++; }, onfail: () => { S.fails++; } }, WS);
    S.say = (s) => S.peer.send(enc.encode(s));
    // Redet wie direct.js: alle paar Sekunden dasselbe
    S.chat = (every = 2000 + L.rng() * 1000) => { S.talk++; const n = S.talk, loop = () => { if (S.talk !== n || S.away) return; S.say(`${name}${S.said++}`); L.after(every, loop); }; loop(); };
    S.leave = () => { S.talk++; S.peer.close(); L.seats.splice(L.seats.indexOf(S), 1); };
    S.die = (how) => { S.talk++; if (how === 'kill') S.line.kill(); S.away = how !== 'kill'; S.peer.close(); L.seats.splice(L.seats.indexOf(S), 1); };
    L.seats.push(S);
    return S;
  }
  // Hört jeder jeden? Gezählt wird ab jetzt.
  meets(list = this.seats, ms) { for (const S of list) S.got.length = 0; return this.until(() => list.every((S) => list.every((o) => o === S || S.got.some((m) => m.startsWith(o.name)))), ms); }
  // Was seit dem letzten Mal beim Server ankam, ohne die Lebenszeichen
  sent() { return this.server.log.splice(0).filter((m) => m.type !== 'HEARTBEAT' && m.src !== m.dst); }
}

/* ------------------------------------------------------------------ Kanal */
test('Allein: Er ist die Nabe, und außer dem Lebenszeichen geht nichts raus', async (t) => {
  const L = await Lab.open(t), A = L.seat('A'); L.pass(1000);
  const { searchParams: q, host, pathname } = new URL(A.line.url);
  assert.deepEqual([host, pathname, q.get('key'), q.get('id'), q.get('version')], ['vermittler.example', '/peerjs', 'peerjs', HUB, '1.5.5']);
  assert.match(q.get('token'), /^\w{6,}$/);
  assert.deepEqual([A.peer.up, A.ups, A.fails, [...L.server.ids.keys()]], [true, 1, 0, [HUB]]);
  A.chat(); L.pass(600e3);
  const { log } = L.server, beats = log.filter((m) => m.type === 'HEARTBEAT').length;
  assert.deepEqual([A.got, A.ups, A.fails, L.server.asked, L.server.wrong], [[], 1, 0, 1, []]);
  assert.ok(beats >= 28 && beats <= 31 && log.length === 2 * beats && log.every((m) => m.type === 'HEARTBEAT' || (m.dst === HUB && !m.payload)), `${log.length} Nachrichten in zehn Minuten`);
  A.leave(); L.pass(1000); assert.deepEqual([A.peer.up, L.server.ids.size, L.timers.size], [false, 0, 0]);
});

test('Zu zweit: Der Zweite bekommt eine eigene id, beide hören sich, und danach ist wieder Ruhe', async (t) => {
  const L = await Lab.open(t), A = L.seat('A'); L.pass(1000);
  const B = L.seat('B'); L.pass(1000);
  assert.deepEqual([B.peer.up, B.ups, B.fails, B.asked[0], B.asked.length], [true, 1, 0, HUB, 2]);
  assert.match(B.asked[1], /^hops-[a-z0-9]{6,10}$/);
  B.say('b1'); L.pass(200); A.say('a1'); L.pass(200);
  assert.deepEqual([A.got, B.got], [['b1'], ['a1']]);
  const bytes = Uint8Array.from({ length: 12e3 }, (_, i) => i * 7), seen = []; // jedes Byte kommt vor
  const C = peer('ws://x/peerjs?key=peerjs', TOPIC, { onmessage: (b) => seen.push(b) }, B.line.constructor); L.pass(1000);
  C.send(enc.encode('c1')); L.pass(200); A.peer.send(bytes); L.pass(200); assert.deepEqual(seen.at(-1), bytes); C.close();
  L.pass(500); A.chat(); L.pass(10e3); assert.ok(B.got.length > 3); L.sent(); B.leave(); L.pass(500);
  assert.deepEqual(L.sent().filter((m) => m.src !== HUB).map((m) => [m.type, m.dst]), [['LEAVE', HUB]], 'wer geht, sagt es');
  L.pass(60e3); assert.deepEqual([L.sent(), A.ups], [[], 1]);
});

test('Zu dritt und mehr: Alle hören alles genau einmal, und ein anderer Kanal hört nichts', async (t) => {
  const L = await Lab.open(t), all = ['A', 'B', 'C', 'D', 'E'].map((n) => { const S = L.seat(n); L.pass(500); return S; }), X = L.seat('X', { topic: 'hops/anders' }); L.pass(1000);
  for (let i = 0; i < 3; i++) for (const S of all) S.say(`${S.name}${i}`);
  L.pass(1000);
  for (const S of all) assert.deepEqual([...S.got].sort(), all.filter((o) => o !== S).flatMap((o) => [0, 1, 2].map((i) => `${o.name}${i}`)).sort());
  assert.deepEqual([X.got, L.server.ids.size, L.server.wrong], [[], 6, []]);
});

test('Zwei kommen im selben Moment: Einer wird die Nabe, der andere nicht, und das war es schon', async (t) => {
  for (let seed = 1; seed <= 10; seed++) await t.test(`Zufall ${seed}`, async (t) => {
    const L = await Lab.open(t, { seed }), all = ['A', 'B', 'C'].slice(0, 2 + seed % 2).map((n) => L.seat(n));
    L.until(() => all.every((S) => S.peer.up), 2000); for (const S of all) S.chat();
    const took = L.meets(all, 4000); assert.ok(took < 3500, `${took} ms`);
    assert.deepEqual([all.map((S) => [S.ups, S.fails]), L.server.ids.has(HUB), L.server.ids.size], [all.map(() => [1, 0]), true, all.length]);
  });
});

/* ------------------------------------------------------- Die Nabe ist weg */
test('Nabe geht: Sie sagt Bescheid, und die anderen finden sich gleich wieder', async (t) => {
  for (let seed = 1; seed <= 12; seed++) await t.test(`Zufall ${seed}`, async (t) => {
    // Auch wenn ihre Leitung viel langsamer ist als die der anderen und der Server ihre id noch nicht frei hat, wenn die es schon wissen
    const L = await Lab.open(t, { seed }), A = L.seat('A', { net: { ms: [40, 100, 150][seed % 3], jitter: 20 } }); L.pass(2000);
    const [B, C] = ['B', 'C'].map((n) => L.seat(n, { net: { ms: [10, 40][seed % 2], jitter: 5 } })); L.pass(1000);
    A.leave(); B.say('B1'); L.pass(L.rng() * 600); C.say('C1'); // die beiden sagen gerade noch etwas, auch mitten im Wechsel, und danach nichts mehr
    const took = L.until(() => B.got.includes('C1') && C.got.includes('B1'), 3000);
    assert.ok(took < 2000, `${took} ms`);
    assert.deepEqual([[B, C].map((S) => S.fails), L.server.ids.has(HUB), L.server.ids.size], [[0, 0], true, 2]);
  });
});

test('Wer kommt, während die Nabe gerade geht: Ihre id ist noch vergeben, aber sie antwortet nicht mehr', async (t) => {
  for (let seed = 1; seed <= 10; seed++) await t.test(`Zufall ${seed}`, async (t) => {
    const L = await Lab.open(t, { seed }), A = L.seat('A', { net: { ms: 150, jitter: 20 } }); L.pass(2000); A.leave(); L.pass(160 + L.rng() * 100);
    const [B, C] = ['B', 'C'].map((n) => L.seat(n, { net: { ms: 10, jitter: 5 } })); L.pass(150); B.say('B1'); C.say('C1'); assert.ok([B, C].every((S) => S.asked.length === 2), 'beide halten sie noch für da');
    const took = L.until(() => B.got.includes('C1') && C.got.includes('B1'), 4000);
    assert.ok(took < 2000, `${took} ms`); L.pass(60e3); assert.deepEqual([L.server.ids.size, B.fails, C.fails, B.asked.length + C.asked.length <= 8], [2, 0, 0, true]);
  });
});

test('Nabe tot, aber ihre id noch vergeben: Neue sehen immer seltener nach, und wird sie frei, finden sie sich', async (t) => {
  const L = await Lab.open(t), A = L.seat('A'); L.pass(5000); A.die('away'); L.pass(1000);
  const [B, C] = ['B', 'C'].map((n) => { const S = L.seat(n); S.chat(); L.pass(500); return S; }); L.pass(75e3);
  for (const S of [B, C]) assert.ok(S.asked.length >= 10 && S.asked.length <= 14 && S.fails === 0, `${S.asked.length} Verbindungen in 75 s`);
  assert.deepEqual([B.got, C.got], [[], []]); assert.ok(L.meets(undefined, 30e3) < 25e3); L.pass(5000); const n = B.asked.length + C.asked.length; L.pass(300e3); assert.equal(B.asked.length + C.asked.length, n, 'danach ist Ruhe');
  // Antwortet nie jemand, bleibt es bei einem Versuch alle 30 s
  const X = L.seat('X', { topic: 'hops/stumm' }), far = { send() {}, close() {} }; L.server.serve(far, '/peerjs?key=peerjs&token=t&id=hops-stumm'); const beat = () => { far.onmessage('{"type":"HEARTBEAT"}'); L.after(20e3, beat); }; beat();
  L.pass(100e3); const m = X.asked.length; L.pass(600e3); assert.ok(X.asked.length - m <= 42, `${X.asked.length - m} Verbindungen in zehn Minuten`);
});

test('Nabe ohne Abschied weg: Wer etwas sagt, merkt es am EXPIRE', async (t) => {
  for (const [how, limit] of [['kill', 11e3], ['away', 105e3]]) for (let seed = 1; seed <= 5; seed++) await t.test(`${how === 'kill' ? 'Tab abgeschossen' : 'Rechner weg'}, Zufall ${seed}`, async (t) => {
    const L = await Lab.open(t, { seed }), A = L.seat('A'); L.pass(500);
    const [B, C] = ['B', 'C'].map((n) => L.seat(n)); L.pass(1000); for (const S of [A, B, C]) S.chat(); L.meets();
    A.die(how); L.pass(200);
    const took = L.meets([B, C], limit); L.pass(5000);
    assert.deepEqual([L.server.ids.has(HUB), L.server.ids.size, B.fails + C.fails], [true, 2, 0], `${took} ms`);
    assert.ok(L.meets([B, C]) < 4000, 'und dabei bleibt es');
  });
});

test('Wer kommt, während die Nabe weg ist, wird selbst eine, hört noch, was gerade gesagt wurde, und antwortet gleich', async (t) => {
  const L = await Lab.open(t), A = L.seat('A'); L.pass(500); const B = L.seat('B'); L.pass(1000);
  A.die('kill'); L.pass(300); B.say('B1'); L.pass(500);
  const C = L.seat('C'); C.say('C1'); L.pass(1000); assert.deepEqual([C.got, B.got], [['B1'], ['C1']]); C.say('C2'); L.pass(300);
  assert.deepEqual([C.got, B.got, C.asked, B.ups], [['B1'], ['C1', 'C2'], [HUB], 1]);
});

/* ------------------------------------------------------- Schlechte Leitung */
test('Leitung tot: Das Echo bleibt aus, und jeder bekommt seine id gleich zurück', async (t) => {
  for (const who of ['Nabe', 'Mitglied']) await t.test(who, async (t) => {
    const L = await Lab.open(t), A = L.seat('A'); L.pass(500); const B = L.seat('B'); L.pass(1000); A.chat(); B.chat(); L.meets();
    const S = who === 'Nabe' ? A : B, asked = S.asked.length, old = S.asked.at(-1); S.line.mute = true;
    const took = L.until(() => S.fails, 40e3); assert.ok(took < 29e3, `gemerkt nach ${took} ms`);
    L.until(() => S.ups === 2, 2500); assert.equal(S.asked.at(-1), old, 'dieselbe id');
    assert.deepEqual([S.asked.length - asked, L.server.ids.size], [who === 'Nabe' ? 1 : 2, 2], 'der alte Eintrag ist ersetzt');
    assert.ok(L.meets() < 4000); L.pass(200e3); assert.deepEqual([S.ups, S.fails, L.server.ids.size], [2, 1, 2], 'und die Frist läuft nicht weiter');
  });
});

test('Kurzer Abriss: Die Nabe kennt danach ihre Leute noch, und wer selbst weg war, gehört gleich wieder dazu, auch wenn keiner etwas sagt', async (t) => {
  const L = await Lab.open(t), [A, B, C] = ['A', 'B', 'C'].map((n) => { const S = L.seat(n); L.pass(1000); return S; });
  A.line.shut(); L.pass(1400); A.say('A1'); L.pass(200);
  assert.deepEqual([A.ups, A.asked, B.got, C.got], [2, [HUB, HUB], ['A1'], ['A1']]);
  B.line.shut(); L.pass(60e3); assert.deepEqual([B.ups, B.fails, B.asked], [2, 1, [HUB, B.asked[1], HUB, B.asked[1]]], 'die Nabe antwortet, obwohl sie ihn noch kennt');
});

test('Server weg und wieder da: immer längere Pausen, danach finden sich alle wieder', async (t) => {
  const L = await Lab.open(t, { jitter: 0 }), all = ['A', 'B', 'C'].map((n) => { const S = L.seat(n); L.pass(500); S.chat(); return S; }), [A] = all; L.meets(); L.pass(30e3);
  L.off(); const n = A.asked.length; L.pass(65e3);
  assert.deepEqual([A.asked.length - n, A.peer.up, A.fails], [6, false, 7]); // nach 1, 2, 4, 8, 16, 30 s
  await L.on(t); L.pass(35e3); assert.ok(all.every((S) => S.peer.up && S.ups === 2)); assert.ok(L.meets() < 4000);
  L.pass(25e3); A.line.shut(); L.pass(1500); assert.deepEqual([A.peer.up, A.ups], [true, 3], 'hat die Leitung gehalten, geht es wieder schnell');
  for (const S of [...all]) S.leave(); L.pass(6500); assert.deepEqual([L.timers.size, L.server.ids.size], [0, 0]); const { asked } = L.server; L.pass(100e3); assert.equal(L.server.asked, asked, 'zu ist zu');
});

test('Hält die Leitung nie lange, werden die Pausen trotzdem länger', async (t) => {
  const L = await Lab.open(t), A = L.seat('A');
  for (let i = 0; i < 400; i++) { if (A.peer.up) { L.pass(1000); A.line.shut(); } L.pass(500); }
  assert.ok(A.asked.length < 14, `${A.asked.length} Versuche in gut drei Minuten`);
});

test('Das Netz war weg und ist wieder da: gleich neu verbinden, das Echo merkt es erst später', async (t) => {
  const page = new Map(), was = [globalThis.addEventListener, globalThis.removeEventListener];
  Object.assign(globalThis, { addEventListener: (k, fn) => page.set(fn, k), removeEventListener: (k, fn) => page.delete(fn) }); t.after(() => Object.assign(globalThis, { addEventListener: was[0], removeEventListener: was[1] }));
  const L = await Lab.open(t), [a, b] = ['a', 'b'].map((n) => { const S = L.seat(n); L.until(() => S.peer.up); return S; }), n = a.asked.length;
  assert.deepEqual([...page.values()], ['online', 'online']); a.line.mute = true; [...page.keys()][0](); // die alte Leitung der Nabe ist stumm
  assert.ok(L.until(() => a.peer.up && a.asked.length > n) < 1000); assert.equal(a.fails, 0); L.pass(2000); a.say('a1'); b.say('b1'); L.pass(1000); assert.ok(b.got.includes('a1') && a.got.includes('b1'));
  a.leave(); b.leave(); assert.equal(page.size, 0);
});

test('Server nimmt an und sagt nichts, lehnt ab oder darf gar nicht gefragt werden', async (t) => {
  const L = await Lab.open(t), A = L.seat('A', { url: 'ws://x/peerjs?key=falsch' }); L.pass(1000); assert.deepEqual([A.ups, A.fails], [0, 1], 'falscher Schlüssel'); A.leave();
  const { serve } = L.server; L.server.serve = () => {}; const B = L.seat('B'); L.pass(7990); assert.equal(B.fails, 0); L.pass(20); assert.deepEqual([B.ups, B.fails], [0, 1], 'stumm');
  L.server.serve = serve; L.pass(2000); assert.equal(B.ups, 1);
  for (const [url, WS] of [['ws://x/peerjs', function () { throw new Error('CSP'); }], ['wss://kaputt:x/peerjs', B.line.constructor]]) { let n = 0; const p = peer(url, TOPIC, { onfail: () => n++ }, WS); p.send(enc.encode('x')); L.pass(500); assert.deepEqual([n, p.up], [1, false]); p.close(); }
  B.leave(); L.pass(500); assert.equal(L.server.ids.size, 0);
});

/* ------------------------------------------------------------------- Müll */
// Damit fängt niemand etwas an, egal von wem es kommt ...
const JUNK = [null, 0, true, 'x', [], {}, { type: 5 }, { type: 'QUATSCH', payload: 'YQ==' }, { type: 'ANSWER', payload: 'YQ==' }, { type: 'OFFER' }, ...[null, 5, 1234, {}, [], ['YQ=='], '%%%', 'YQ=', 'ä', 'A'.repeat(1e5)].flatMap((payload) => [{ type: 'OFFER', payload }, { type: 'CANDIDATE', payload }])];
// ... und solche Absender kann sich nur ein kaputter Server ausdenken
const NOBODY = [undefined, null, 5, ['x'], {}, 'x'.repeat(5000)].map((src) => ({ type: 'OFFER', src, payload: 'YQ==' }));

test('Müll vom Server: nichts wirft, nichts kommt an, und danach geht es weiter', async (t) => {
  const L = await Lab.open(t), A = L.seat('A'); L.pass(500); const B = L.seat('B'); L.pass(1000); const own = B.asked[1];
  for (const id of [HUB, own]) for (const m of ['', '{', 'kein JSON', '"'.repeat(1e5), new ArrayBuffer(8), ...[...JUNK, ...JUNK.map((m) => ({ ...m, src: HUB })), ...JUNK.map((m) => ({ ...m, src: 'x' })), ...NOBODY].map((m) => JSON.stringify(m)), '{"type":"OPEN"}', '{"type":"EXPIRE"}', '{"type":"LEAVE","src":"x"}']) L.server.say(id, m);
  L.pass(1000); assert.deepEqual([A.got, B.got, A.ups, B.ups, A.fails, B.fails], [[], [], 1, 1, 0, 0]);
  A.chat(); B.chat(); assert.ok(L.meets() < 4000);
  L.sent(); L.pass(10e3); assert.deepEqual(new Set(L.sent().map((m) => m.dst)), new Set([HUB, own]), 'die Nabe hat sich nichts davon gemerkt');
});

test('Müll von anderen: Wer nicht die Nabe ist, kann keinem etwas vormachen, und die Nabe merkt sich höchstens 24', async (t) => {
  const L = await Lab.open(t), A = L.seat('A'); L.pass(500); const B = L.seat('B'); L.pass(1000); A.chat(); B.chat(); L.meets(); const own = B.asked[1];
  const evil = Array.from({ length: 60 }, (_, i) => { const E = { got: [], onmessage: null, onclose: null, send: (s) => E.got.push(JSON.parse(s)), close() {} }; L.server.serve(E, `/peerjs?key=peerjs&token=t&id=evil${i}`); return E; }), [E] = evil, tell = (m) => E.onmessage(JSON.stringify(m));
  A.got.length = B.got.length = 0; const [ups, n] = [[A.ups, B.ups], E.got.length];
  for (const dst of [HUB, own]) for (const type of ['EXPIRE', 'LEAVE', 'ANSWER', 'OPEN', 'ID-TAKEN']) tell({ type, dst, src: HUB, payload: 'YQ==' });
  for (const m of JUNK) for (const dst of [HUB, own]) tell({ ...m, dst });
  tell({ type: 'OFFER', dst: own, payload: btoa('X1') }); // an der Nabe vorbei
  L.pass(5000); assert.ok(![...A.got, ...B.got].some((m) => !/^[AB]\d+$/.test(m)), 'nur, was die beiden gesagt haben'); assert.deepEqual([[A.ups, B.ups], A.fails + B.fails, E.got.length], [ups, 0, n], 'und es bleibt alles beim Alten');
  for (const e of evil) e.onmessage(JSON.stringify({ type: 'OFFER', dst: HUB, payload: btoa('X2') })); L.pass(500);
  assert.equal(A.got.filter((m) => m === 'X2').length, 60, 'was sich nicht entschlüsseln lässt, wirft erst meet.js weg');
  const to = () => { L.sent(); A.say('A!'); L.pass(100); return L.sent().filter((m) => m.src === HUB).map((m) => m.dst); };
  A.talk++; B.talk++; L.pass(500); assert.equal(new Set(to()).size, 24);
  A.chat(); B.chat(); const C = L.seat('C'); L.pass(1000); C.chat(); assert.ok(L.meets([A, B, C]) < 4000, 'für alte und neue Freunde ist trotzdem Platz');
  const alive = () => { for (const e of evil) e.onmessage('{"type":"HEARTBEAT"}'); L.after(20e3, alive); }; alive(); // sie bleiben am Server und sagen nichts mehr
  L.pass(130e3); A.talk++; B.talk++; C.talk++; L.pass(500); assert.deepEqual(to().sort(), [own, C.asked[1]].sort(), 'wer lange nichts sagt, gehört nicht mehr dazu');
});

/* ----------------------------------------------------------------- Zufall */
test('Kommen, Gehen, Abstürze und Funklöcher, wild durcheinander: Am Ende hören sich alle', async (t) => {
  let slowest = 0;
  for (let seed = 1; seed <= 60; seed++) await t.test(`Zufall ${seed}`, async (t) => {
    const L = await Lab.open(t, { seed, alive: seed % 2 ? 60e3 : 90e3, ms: [10, 40, 120, 300][seed % 4], jitter: [0, 20, 200][seed % 3] }), { rng } = L;
    let n = 0; const come = () => { const S = L.seat('ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz'[n++]); S.chat(); };
    come(); come();
    for (let i = 0; i < 30; i++) {
      L.pass(rng() ** 3 * 15e3);
      const S = L.seats[Math.floor(rng() * L.seats.length)], dice = rng();
      if (!S || L.seats.length < 2 || (dice < 0.4 && L.seats.length < 6)) come(); else if (dice < 0.65) S.leave(); else if (dice < 0.75) S.die('kill'); else if (dice < 0.82) S.die('away'); else if (dice < 0.9) S.line.mute = true; else S.line.shut();
    }
    while (L.seats.length < 3) come();
    L.pass(20e3); const took = L.meets(undefined, 130e3); slowest = Math.max(slowest, took);
    L.pass(130e3); assert.ok(L.meets() < 6000, 'und dabei bleibt es');
    assert.deepEqual([L.server.ids.has(HUB), L.server.ids.size, L.server.wrong, L.seats.map((S) => S.self)], [true, L.seats.length, [], L.seats.map(() => 0)]);
  });
  assert.ok(slowest < 100e3, `langsamster Fall ${slowest} ms`);
});

/* ------------------------------------------- Mit meet.js, über echte Leitungen */
async function until(fn, ms = 3000) { for (const t = Date.now(); !fn();) { if (Date.now() - t > ms) assert.fail(`nach ${ms} ms immer noch nicht: ${fn}`); await sleep(5); } }
function ear(t, urls, code = 'K7QXM') { const got = [], m = Object.assign(meet(code, urls), { onmessage: (x) => got.push(x.n), ondark: () => { m.dark = true; } }); t.after(() => m.close()); return Object.assign(m, { got, tell: (n) => m.say({ n, sdp: 'v=0 ä '.repeat(900) }) }); }
const open = async (t, make) => { const s = await make(); t.after(() => s.close()); return s; };

test('Treffpunkt nur über PeerJS: Jeder hört alles genau einmal, auch wenn die Nabe geht, und der Server versteht nichts', async (t) => {
  const P = await open(t, peerserver), a = ear(t, [P.url]); await until(() => a.up);
  const [b, c] = [1, 2].map(() => ear(t, [P.url])), x = ear(t, [P.url], 'K7QXN'); await until(() => b.up && c.up && x.up);
  const [hub] = [...P.ids.keys()]; assert.match(hub, /^hops-[0-9a-f]{32}$/);
  b.tell('b1'); c.tell('c1'); await until(() => a.got.length === 2); a.tell('a1'); b.tell('b2'); await until(() => b.got.length === 2 && c.got.length === 3 && a.got.length === 3);
  await a.close({ n: 'a geht' }); b.tell('b3'); c.tell('c2'); await until(() => b.got.includes('c2') && c.got.includes('b3')); await sleep(50);
  assert.deepEqual([a, b, c, x].map((m) => [...m.got].sort()), [['b1', 'b2', 'c1'], ['a geht', 'a1', 'c1', 'c2'], ['a geht', 'a1', 'b1', 'b2', 'b3'], []]);
  assert.deepEqual([P.ids.has(hub), P.ids.size, P.wrong], [true, 3, []]);
  assert.ok(!/K7QX|v=0|"n"/.test(JSON.stringify(P.log)) && P.log.every((m) => m.payload === undefined || !/K7QX|v=0|"n"/.test(atob(m.payload))));
});

test('Treffpunkt mit gemischter Liste: Einer von beiden Wegen reicht, und gehen beide, kommt trotzdem alles nur einmal', async (t) => {
  const [M, P, m0, p0] = [await open(t, broker), await open(t, peerserver), await broker(), await peerserver()]; await m0.close(); await p0.close();
  for (const [name, urls, up] of [['MQTT tot', [p0.url, m0.url, P.url], 1], ['PeerJS tot', [p0.url, m0.url, M.url], 1], ['beide da', [P.url, M.url], 2]]) await t.test(name, async (t) => {
    const [a, b] = [ear(t, urls), ear(t, [...urls].reverse())]; await until(() => a.up === up && b.up === up);
    b.tell('b1'); await until(() => a.got.length); a.tell('a1'); await until(() => b.got.length); await sleep(50);
    assert.deepEqual([a.got, b.got, a.dark, b.dark], [['b1'], ['a1'], undefined, undefined]);
  });
  const a = ear(t, [p0.url, m0.url]); await until(() => a.dark); assert.equal(a.up, 0);
});
