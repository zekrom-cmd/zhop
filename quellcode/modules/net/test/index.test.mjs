// Prüft index.js: Raum suchen, beitreten, Abriss, Rückkehr. Start: node --test modules/net/test/index.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createNet } from '../index.js';
import { loadMap } from '../server/maps.js';
import { Match } from '../server/match.js';
import { codeOf } from '../server/options.js';
import { Room } from '../server/room.js';
import { PROTO } from '../shared/proto.js';
import { Sim, wire } from './lab/net.mjs';
import { createBus } from '../../../js/bus.js';
import { buildMap } from '../../../js/map.js';
import { World } from '../../../js/world.js';
import { M } from '../../../js/move.js';
import * as logic from '../../weapons/logic.js';
import { buildNav } from '../../bots/index.js';

const map = buildMap(), world = new World(map.solids, map.water?.y), nav = buildNav(map, world);
const HOST = 'https://hops.example', GAME = { map, world, weapons: logic };
const drain = ((real) => () => new Promise(real))(setImmediate);

/* -------------------------------------------------------------- Attrappen */
// Setzt Globales und räumt es nach dem Test wieder weg
function put(t, things) {
  for (const [k, value] of Object.entries(things)) {
    const old = Object.getOwnPropertyDescriptor(globalThis, k);
    Object.defineProperty(globalThis, k, { configurable: true, ...(value === BLOCKED ? { get() { throw new Error('SecurityError'); } } : { value, writable: true }) });
    t.after(() => { if (old) Object.defineProperty(globalThis, k, old); else delete globalThis[k]; });
  }
}
const BLOCKED = Symbol('Zugriff wirft');

// Künstliche Zeit fürs ganze Programm: setTimeout und Co. laufen auf der Uhr des Labors, nach jedem Schritt laufen alle Promises zu Ende.
class Time extends Sim {
  constructor(t) {
    super(1);
    this.timers = new Set();
    let ids = 0;
    const start = (fn, ms = 0, every = false) => {
      const id = ++ids, run = () => { if (!this.timers.has(id)) return; if (every) this.after(ms, run); else this.timers.delete(id); fn(); };
      this.timers.add(id); this.after(ms, run);
      return id;
    };
    const stop = (id) => { this.timers.delete(id); }, limit = AbortSignal.timeout;
    put(t, { setTimeout: (fn, ms) => start(fn, ms), setInterval: (fn, ms) => start(fn, ms, true), clearTimeout: stop, clearInterval: stop });
    AbortSignal.timeout = (ms) => { const c = new AbortController(); this.after(ms, () => c.abort(new Error('zu langsam'))); return c.signal; };
    t.after(() => { AbortSignal.timeout = limit; });
  }
  async pass(ms) {
    const until = this.t + ms;
    await drain();
    while (this.list.length && this.list[0].t <= until) { const e = this.list.shift(); this.t = e.t; e.fn(); await drain(); }
    this.t = until;
  }
  async until(fn, ms = 20e3) { const end = this.t + ms; while (!fn()) { if (this.t >= end) assert.fail(`nach ${ms} ms immer noch nicht: ${fn}`); await this.pass(10); } }
}

// Adresszeile
function page(t, url) {
  let u = new URL(url);
  const P = { get url() { return u.href; }, state: { alt: 1 } };
  put(t, {
    location: { get origin() { return u.origin; }, get pathname() { return u.pathname; }, get search() { return u.search; }, get hash() { return u.hash; } },
    history: { get state() { return P.state; }, replaceState(state, _, to) { P.state = state; u = new URL(to, u); } },
  });
  return P;
}

// Bus, der mitschreibt und zählt, wer noch zuhört
function spy() {
  const bus = createBus(), { on } = bus;
  Object.assign(bus, { ears: 0, log: [], states: [] });
  bus.on = (type, fn) => { let here = 1; bus.ears++; const off = on(type, fn); return () => { bus.ears -= here; here = 0; off(); }; };
  on('net', (d) => bus.states.push(d.state + (d.error ? `: ${d.error}` : ''))); // als Erster, sonst steht das ready aus leave() vor dem gone
  on('*', (d, type) => bus.log.push([type, d]));
  bus.count = (type, fn = () => true) => bus.log.filter((e) => e[0] === type && fn(e[1])).length;
  bus.net = () => bus.log.filter((e) => e[0] === 'net').at(-1)?.[1];
  bus.path = () => bus.states.filter((s, i) => s !== bus.states[i - 1]).join(' > '); // ohne die Wiederholung jede Sekunde
  return bus;
}

// Server aus Papier. say(code) entscheidet, was passiert: 'weg' = keine Verbindung, 'stumm' = nie eine Antwort,
// anderer Text = no mit diesem Grund, sonst welcome. 20 ms bis zum Öffnen, 20 ms bis zur Antwort.
function paper(time, say, list) {
  const S = { calls: [], asked: 0, list, say, get open() { return S.calls.filter((c) => c.open).length; } };
  S.fetch = async (url) => { S.asked++; assert.equal(url, `${HOST}/rooms`); await new Promise((r) => time.after(15, r)); return { ok: true, json: async () => S.list }; };
  S.link = (url) => {
    const u = new URL(url), code = u.pathname.split('/').pop(), C = { url, code, query: Object.fromEntries(u.searchParams), t: time.t, sent: [], open: true, hello: null };
    const link = { onopen: null, onframe: null, onclose: null, close() { if (!C.open) return; C.open = false; queueMicrotask(() => link.onclose?.('closed')); } };
    const answer = (...events) => { if (C.open) link.onframe(null, JSON.stringify(events)); };
    C.cut = (why = 'lost') => { if (!C.open) return; C.open = false; link.onclose(why); };
    C.no = (why) => answer(['no', { why }]);
    C.welcome = (more) => answer(['welcome', { v: PROTO, id: 'p1', token: 'schein-' + code, room: code, map: map.id, mode: 'ffa', max: 12, rate: 30, name: C.hello.name, skin: C.hello.skin, start: { x: 0, y: 1, z: 0, yaw: 0, fixed: true }, rules: {}, at: time.t, phase: 'play', left: 300, ...S.more }], ...(more ?? []));
    link.send = (state, events) => {
      if (!C.open) return;
      const got = JSON.parse(events ?? '[]'); C.sent.push(...got.map((e) => e[0]));
      if (got[0]?.[0] !== 'hello') return;
      C.hello = got[0][1];
      const how = S.say?.(code);
      if (how !== 'stumm') time.after(20, () => (how ? C.no(how) : C.welcome()));
    };
    S.calls.push(C);
    time.after(20, () => { if (!C.open) return; if (S.say?.(code) === 'weg') C.cut(); else link.onopen(); });
    return link;
  };
  return S;
}

// Alles zusammen für einen Test ohne echtes Match
async function stage(t, { say, list = [], url = HOST + '/', settings = { map: map.id, bots: 5, difficulty: 'schwitzer' }, ...more } = {}) {
  const time = new Time(t), P = page(t, url), server = paper(time, say, list), bus = spy();
  const net = createNet({ bus, settings, link: server.link, now: () => time.t, fetch: server.fetch, ...more });
  t.after(() => net.dispose());
  await time.pass(100); // so lange braucht die Frage, ob ein Server da ist
  return { time, page: P, server, bus, net, settings, async play(room = 'A') { const w = watch(net.join({ room })); await time.pass(100); net.game(GAME); return w.value; } };
}
// Promise beobachten, ohne darauf zu warten
const watch = (p) => { const w = { done: false }; p.then((value) => Object.assign(w, { done: true, value }), (error) => Object.assign(w, { done: true, error, why: error.why, text: error.message })); return w; };

/* ----------------------------------------------------------- Kein Server */
test('Kein Server: bleibt off, meldet nichts und wirft nie', async (t) => {
  const here = { location: new URL(HOST) }, say = (r) => async () => r, no = async () => { throw new TypeError('Failed to fetch'); };
  for (const [name, globals, more] of [
    ['keine Adresse, kein fetch', { fetch: undefined, location: undefined, history: undefined }],
    ['eingebettet ohne Ursprung', { location: { origin: 'null', pathname: 'srcdoc', search: '', hash: '' }, fetch: no }],
    ['Datei von der Platte', { location: { origin: 'file://', pathname: '/x/index.html', search: '', hash: '' }, fetch: no }],
    ['schon der Zugriff wirft', { location: BLOCKED, history: BLOCKED, fetch: BLOCKED }],
    ['fetch wirft sofort (CSP)', { ...here, fetch: () => { throw new Error('CSP'); } }],
    ['fetch fehlt', { ...here, fetch: undefined }],
    ['fetch scheitert', here, { fetch: no }],
    ['404', here, { fetch: say({ ok: false, json: async () => [] }) }],
    ['liefert die Startseite', here, { fetch: say({ ok: true, json: async () => JSON.parse('<!DOCTYPE html>') }) }],
    ['liefert etwas anderes', here, { fetch: say({ ok: true, json: async () => ({ hallo: 1 }) }) }],
    ['antwortet nie', here, { fetch: (u, { signal }) => new Promise((_, x) => { signal.addEventListener('abort', () => x(signal.reason)); }) }],
    ['abgeschaltet', here, { server: '' }],
  ]) await t.test(name, async (t) => {
    const time = new Time(t), bus = spy();
    put(t, globals);
    const net = createNet({ bus, now: () => time.t, link: () => { const l = { send() {}, close() {}, onclose: null }; time.after(5, () => l.onclose?.('lost')); return l; }, ...more });
    await time.pass(8000);
    assert.deepEqual([net.state, net.room, net.link, net.ping, bus.log, time.timers.size], ['off', '', '', 0, [], 0]);
    net.leave();
    const w = watch(net.join({ name: 'Max' })); await time.pass(30e3);
    assert.deepEqual([w.why, w.text, net.state], ['lost', 'Der Server antwortet nicht.', 'off']);
    assert.throws(() => net.game(GAME), { why: 'lost' });
    net.leave(); net.dispose();
    assert.deepEqual([net.state, bus.ears, time.timers.size], ['off', 0, 0]);
  });
});

test('Server da: ready, einmal gefragt, danach läuft nichts weiter', async (t) => {
  const { time, net, bus, server } = await stage(t);
  assert.deepEqual([net.state, bus.log], ['ready', [['net', { state: 'ready', room: '', link: '', ping: 0 }]]]);
  await time.pass(60e3);
  assert.deepEqual([time.timers.size, bus.ears, bus.log.length, server.asked, server.calls.length], [0, 0, 1, 1, 0]);
});

test('Adresse des Servers: Angabe vor HOPS_SERVER vor eigener Seite', (t) => {
  page(t, 'http://localhost:8000/spiel/');
  const at = (server) => createNet({ bus: spy(), server, fetch: async () => ({ ok: false }) }).base();
  assert.equal(at(), 'http://localhost:8000');
  put(t, { HOPS_SERVER: 'https://a.example/' });
  assert.deepEqual([at(), at('https://b.example/hops//'), at('ftp://c.example'), at('')], ['https://a.example', 'https://b.example/hops', '', '']);
});

/* --------------------------------------------------------------- Beitreten */
const open = (code, players, max = 12) => ({ code, map: map.id, players, max, bots: 3, phase: 'play', left: 100 });

test('join: Leer nimmt die vollste offene Runde mit Platz, und ist die inzwischen voll, die nächste', async (t) => {
  const { time, net, server } = await stage(t, { list: [open('OPEN1', 2), open('OPEN2', 12), open('OPEN3', 9), open('OPEN4', 5)], say: (code) => (code === 'OPEN3' ? 'full' : null) });
  const w = watch(net.join({ name: 'Max' })); await time.pass(500);
  assert.deepEqual([server.calls.map((c) => c.code), w.value.room, net.room, server.open], [['OPEN3', 'OPEN4'], 'OPEN4', 'OPEN4', 1]);
  assert.deepEqual(server.calls[0].query, { map: map.id }); // Bots und Stärke sind in offenen Runden nicht meine Sache
});

test('join: keine Runde mit Platz, dann die erste freie Nummer', async (t) => {
  const { time, net, server } = await stage(t);
  net.join(); await time.pass(500);
  server.list = [open('OPEN1', 12), open('OPEN2', 12), open('OPEN4', 12)]; net.join(); await time.pass(500);
  server.list = { kaputt: 1 }; net.join(); await time.pass(500);
  assert.deepEqual(server.calls.map((c) => c.code), ['OPEN1', 'OPEN3', 'OPEN1']);
});

test('join: überall voll', async (t) => {
  const { time, net, server, bus } = await stage(t, { list: [open('OPEN1', 3)], say: () => 'full' });
  const w = watch(net.join()); await time.pass(3000);
  assert.deepEqual([w.why, w.text, net.state, server.open, bus.path()], ['busy', 'Gerade ist überall voll.', 'ready', 0, 'ready > connecting > ready']);
  const codes = server.calls.map((c) => c.code);
  assert.ok(codes.length >= 3 && codes.length <= 8 && new Set(codes).size === codes.length, codes.join());
});

test('join: eigener Raum bekommt einen neuen Code und meine Einstellungen', async (t) => {
  const { time, net, server, settings } = await stage(t);
  const w = watch(net.join({ name: '  Max  ', skin: 4, room: 'NEU' })); await time.pass(100);
  const [c] = server.calls;
  assert.match(c.code, /^[A-HJ-NP-Z2-9]{5}$/);
  assert.equal(c.url.split('?')[0], `wss://hops.example/ws/${c.code}`);
  assert.deepEqual(c.query, { map: map.id, level: 'schwitzer', fill: '6' });
  assert.deepEqual(c.hello, { v: PROTO, name: 'Max', skin: 4, token: '' });
  assert.deepEqual(w.value, { map: map.id, rules: 'ffa', room: c.code, id: 'p1', name: 'Max', link: `${HOST}/#${c.code}` });
  Object.assign(settings, { map: undefined, bots: undefined, difficulty: '' }); // nichts eingestellt, dann entscheidet der Server
  net.join({ room: 'neu' }); await time.pass(100);
  assert.deepEqual([server.calls[1].query, server.calls[1].hello.name], [{}, 'Gast']);
  assert.notEqual(server.calls[1].code, c.code);
});

test('join: Code oder ganzer Link', async (t) => {
  const { time, net, server } = await stage(t);
  for (const [text, want] of [
    ['K7QXM', 'K7QXM'], [' k7-qxm\n', 'K7QXM'], ['#K7QXM', 'K7QXM'], ['https://hops.example/#K7QXM', 'K7QXM'], ['https://hops.example/spiel/index.html?x=1#k7qxm', 'K7QXM'],
    ['hops.example/#K7QXM', 'K7QXM'], ['Komm rein: https://hops.example/#K7QXM bis gleich', 'K7QXM'],
    ['https://hops.example/', 'OPEN1'], ['hops.example', 'OPEN1'], ['   ', 'OPEN1'], [null, 'OPEN1'], [{}, 'OPEN1'], [4711, '4711'],
  ]) { const w = watch(net.join({ room: text })); await time.pass(100); assert.equal(w.value?.room, want, String(text)); }
  assert.equal(server.open, 1);
});

test('join: was schiefgeht, steht kurz und auf Deutsch im Fehler, danach ist wieder ready', async (t) => {
  for (const [why, text] of Object.entries({
    full: 'Der Raum ist voll.', version: 'Das Spiel hat ein Update bekommen, lade die Seite neu.', old: 'Das Spiel hat ein Update bekommen, lade die Seite neu.', ahead: 'Der Gastgeber hat noch die alte Version offen und muss die Seite neu laden.', limit: 'Für heute ist der Server voll ausgelastet, morgen geht es wieder.',
    replaced: 'Du spielst schon in einem anderen Fenster.', timeout: 'Die Verbindung ist abgerissen.', komisch: 'Der Server antwortet nicht.',
  })) await t.test(why, async (t) => {
    const { time, net, server, bus, page } = await stage(t, { say: () => why });
    const w = watch(net.join({ room: 'K7QXM' })); await time.pass(100);
    assert.deepEqual([w.error instanceof Error, w.why, w.text], [true, why, text]);
    // Den Text zeigt das Hauptspiel aus dem Error, im Ereignis stünde er doppelt
    assert.deepEqual([bus.path(), server.calls.length, server.open, net.room, page.url, time.timers.size], ['ready > connecting > ready', 1, 0, '', HOST + '/', 0]);
  });
});

test('join: Server weg oder stumm', async (t) => {
  const { time, net, server, bus } = await stage(t, { say: () => 'weg' });
  const a = watch(net.join({ room: 'A' })); await time.pass(100);
  assert.deepEqual([a.why, server.calls.length], ['lost', 1]);
  server.say = () => 'stumm';
  const b = watch(net.join({ room: 'B' })); await time.pass(8000);
  assert.equal(b.done, false);
  await time.pass(1500);
  assert.deepEqual([b.why, b.text, server.open, net.state, time.timers.size], ['lost', 'Der Server antwortet nicht.', 0, 'ready', 0]);
  assert.equal(bus.path(), 'ready > connecting > ready > connecting > ready');
});

test('join: zweimal schnell hintereinander, der zweite zählt', async (t) => {
  for (const gap of [0, 10, 30, 50]) await t.test(`${gap} ms`, async (t) => {
    const { time, net, server, bus } = await stage(t);
    const a = watch(net.join({ room: 'A' })); if (gap) await time.pass(gap);
    const b = watch(net.join({ room: 'B' })); await time.pass(100);
    if (gap < 40) assert.deepEqual([a.why, a.text], ['left', 'Abgebrochen.']); else assert.deepEqual(server.calls[0].sent, ['hello', 'bye']);
    assert.deepEqual([b.value.room, net.room, net.state, server.open, server.calls.at(-1).open], ['B', 'B', 'connecting', 1, true]);
    assert.ok(!bus.states.slice(1).includes('ready'), 'dazwischen kein ready, sonst springt das Menü');
  });
});

test('leave während join bricht sofort ab, in jeder Phase', async (t) => {
  for (const [what, want, ms] of [['fragt noch nach Räumen', '', 5], ['wählt noch', 'A', 10], ['wartet auf welcome', 'A', 30], ['sucht weiter', '', 60]]) await t.test(what, async (t) => {
    const { time, net, server, bus } = await stage(t, { say: () => (what === 'sucht weiter' ? 'full' : null) });
    const w = watch(net.join({ room: want })); await time.pass(ms);
    const n = server.calls.length;
    net.leave(); await time.pass(20); // höchstens die Frage nach den Räumen läuft noch zu Ende
    assert.deepEqual([w.why, w.text, net.state, net.room, server.open], ['left', 'Abgebrochen.', 'ready', '', 0]);
    await time.pass(20e3);
    assert.deepEqual([server.calls.length, net.state, time.timers.size, bus.path()], [n, 'ready', 0, 'ready > connecting > ready']);
  });
});

test('join nach leave', async (t) => {
  const { net, server, bus, play } = await stage(t);
  await play('A'); net.leave();
  assert.deepEqual([net.state, net.room, net.link, server.calls[0].sent.at(-1), server.open], ['ready', '', '', 'bye', 0]);
  await play('B');
  assert.deepEqual([net.room, server.open], ['B', 1]);
  assert.equal(server.calls[1].hello.token, '', 'der Schein für Raum A geht Raum B nichts an');
  assert.equal(bus.path(), 'ready > connecting > online > ready > connecting > online');
});

/* ---------------------------------------------------------------- Adresse */
test('Adresse: Code kommt rein, geht beim Verlassen wieder raus, der Rest bleibt', async (t) => {
  for (const url of [HOST + '/', HOST + '/spiel/index.html?fps=1', HOST + '/?map=x']) await t.test(url, async (t) => {
    const { net, page, play } = await stage(t, { url });
    await play('K7QXM');
    assert.deepEqual([page.url, page.state], [url + '#K7QXM', { alt: 1 }]);
    net.leave();
    assert.deepEqual([page.url, page.state], [url, { alt: 1 }]);
  });
});

test('Adresse: ein mitgebrachter Code bleibt stehen, bis wir wirklich drin waren', async (t) => {
  const { time, net, page, server, play } = await stage(t, { url: HOST + '/#K7QXM', say: () => 'full' });
  net.leave();
  assert.equal(page.url, HOST + '/#K7QXM');
  watch(net.join({ room: 'K7QXM' })); await time.pass(100);
  assert.equal(page.url, HOST + '/#K7QXM');
  server.say = null; await play('K7QXM'); net.leave();
  assert.equal(page.url, HOST + '/');
});

test('Adresse: Geht nach dem Beitreten etwas schief, steht der Einladungslink noch da', async (t) => {
  const { time, net, page, server } = await stage(t, { url: HOST + '/#K7QXM' });
  net.join({ room: 'K7QXM' }); await time.pass(100);
  net.leave(); // Karte lädt nicht, js/main.js gibt auf
  assert.deepEqual([page.url, server.open, net.state], [HOST + '/#K7QXM', 0, 'ready']);
  server.more = { map: 'mondbasis' }; net.join({ room: 'K7QXM' }); await time.pass(100);
  assert.throws(() => net.game(GAME), { why: 'map' }); net.leave();
  assert.deepEqual([page.url, server.open, net.state], [HOST + '/#K7QXM', 0, 'ready']);
});

test('Adresse: lässt sie sich nicht ändern, geht alles andere trotzdem', async (t) => {
  const { net, bus, play } = await stage(t);
  put(t, { history: { state: null, replaceState() { throw new Error('SecurityError'); } } });
  await play('A'); net.leave();
  put(t, { history: undefined });
  await play('B'); net.leave();
  assert.equal(bus.path(), 'ready > connecting > online > ready > connecting > online > ready');
});

test('Einladungslink: eigene Seite mit Pfad, im Rahmen die Seite des Servers', async (t) => {
  for (const [url, server, framed, want] of [
    [HOST + '/', undefined, false, HOST + '/#A'], [HOST + '/spiel/', undefined, false, HOST + '/spiel/#A'], [HOST + '/spiel/index.html?fps=1#X', undefined, false, HOST + '/spiel/index.html#A'],
    ['https://woanders.example/hops/', HOST, false, 'https://woanders.example/hops/#A'], ['https://rahmen.example/x/y.html', HOST, true, HOST + '/#A'], ['about:srcdoc', HOST + '/', true, HOST + '/#A'],
  ]) await t.test(url + (framed ? ' im Rahmen' : ''), async (t) => {
    if (framed) put(t, { self: { ich: 1 }, top: { oben: 1 } });
    const { net, bus, play } = await stage(t, { url, server }), { link } = await play('A');
    assert.deepEqual([link, net.link, bus.net().link], [want, want, want]);
  });
});

/* ----------------------------------------------- Abriss, Server aus Papier */
test('Rausgeworfen: gleich gone, ohne neue Versuche, die Adresse bleibt', async (t) => {
  for (const [why, text] of [['idle', 'Du warst zu lange weg.'], ['replaced', 'Du spielst schon in einem anderen Fenster.'], ['garbage', 'Die Verbindung ist abgerissen.'], ['closed', 'Der Server hat die Runde beendet.']])
    for (const how of ['no', 'cut']) await t.test(`${why} per ${how}`, async (t) => {
      const { time, net, server, bus, page, play } = await stage(t);
      await play('A'); server.calls[0][how](why); await time.pass(20e3);
      assert.deepEqual([server.calls.length, server.open, bus.path(), page.url, net.room, bus.ears], [1, 0, `ready > connecting > online > gone > ready: ${text}`, HOST + '/#A', '', 0]);
    });
});

test('Abriss: endgültige Gründe beim Wiederkommen, ohne weitere Versuche', async (t) => {
  for (const [why, text] of [['full', 'Der Raum ist voll.'], ['version', 'Das Spiel hat ein Update bekommen, lade die Seite neu.'], ['old', 'Das Spiel hat ein Update bekommen, lade die Seite neu.'], ['ahead', 'Der Gastgeber hat noch die alte Version offen und muss die Seite neu laden.'], ['limit', 'Für heute ist der Server voll ausgelastet, morgen geht es wieder.']]) await t.test(why, async (t) => {
    const { time, server, bus, play } = await stage(t);
    await play('A'); server.say = () => why; server.calls[0].cut(); await time.pass(20e3);
    assert.deepEqual([server.calls.length, bus.path(), time.timers.size], [2, `ready > connecting > online > lost > gone > ready: ${text}`, 0]);
  });
});

test('Das Match hat uns für tot gehalten: neuer Versuch mit demselben Schein', async (t) => {
  const { time, server, bus, play } = await stage(t);
  await play('A'); server.calls[0].no('timeout'); await time.pass(1000);
  assert.deepEqual([server.calls.length, server.calls[1].hello.token, bus.path()], [2, 'schein-A', 'ready > connecting > online > lost > online']);
});

test('Abriss: Hängt ein Versuch, kommt trotzdem bald der nächste', async (t) => {
  const { time, net, server, play } = await stage(t);
  await play('A'); server.say = () => 'stumm'; server.calls[0].cut(); await time.pass(9000);
  assert.ok(server.calls.length >= 3, `${server.calls.length - 1} Versuche in 9 s`);
  server.say = null; await time.pass(2900);
  assert.deepEqual([net.state, server.open], ['online', 1]);
});

test('Leitung stirbt still, wie bei ausgestecktem Kabel: Wir merken es selbst', async (t) => {
  const { time, server, bus, play } = await stage(t);
  await play('A'); await time.pass(10e3);
  assert.match(bus.path(), /online > lost > online/);
  assert.equal(server.open, 1);
});

test('leave während lost beendet die Versuche sofort', async (t) => {
  for (const ms of [0, 10, 100, 640]) await t.test(`nach ${ms} ms`, async (t) => {
    const { time, net, server, bus, page, play } = await stage(t);
    await play('A'); server.say = () => 'weg'; server.calls[0].cut(); if (ms) await time.pass(ms);
    net.leave(); const n = server.calls.length; server.say = null;
    assert.deepEqual([server.open, time.timers.size, bus.ears], [0, 0, 0]);
    await time.pass(20e3);
    assert.deepEqual([server.calls.length, net.state, bus.path(), page.url], [n, 'ready', 'ready > connecting > online > lost > ready', HOST + '/']);
  });
});

test('Rausgeworfen zwischen join() und game(): game() sagt, warum', async (t) => {
  const { time, net, server, bus } = await stage(t);
  net.join({ room: 'A' }); await time.pass(100); server.calls[0].no('version'); await time.pass(500);
  assert.throws(() => net.game(GAME), (e) => e.why === 'version' && /lade die Seite neu/.test(e.message));
  await time.pass(1000);
  assert.deepEqual([bus.path(), time.timers.size, bus.ears], ['ready > connecting > ready', 0, 0]);
});

test('welcome und Abriss im selben Augenblick', async (t) => {
  for (const why of ['lost', 'idle']) await t.test(why, async (t) => {
    const { time, net, server, bus } = await stage(t, { say: () => 'stumm' }), w = watch(net.join({ room: 'A' })), [C] = server.calls;
    await time.pass(50); server.say = null;
    if (why === 'idle') C.welcome([['no', { why }]]); else { C.welcome(); C.cut(); }
    await time.pass(100);
    assert.equal(w.done, true);
    if (why === 'lost') { net.game(GAME); await time.pass(1000); assert.deepEqual([net.state, server.calls.length], ['online', 2]); return; }
    if (!w.error) assert.throws(() => net.game(GAME), { why });
    assert.deepEqual([w.why ?? why, net.state, server.calls.length, bus.states.includes('gone')], [why, 'ready', 1, false]);
  });
});

/* ------------------------------------------------ Abriss, mit echtem Match */
// Echte Matches mit echter Laufzeit. up = false: nimmt keine Verbindung mehr an. home: Karte, wenn sich niemand etwas wünscht, only: die einzige Karte
class Server {
  constructor(time, options = {}) {
    Object.assign(this, { time, up: true, rooms: new Map(), tries: [], links: [], home: map.id, only: null });
    // Wie in server/room.js: Wünsche zählen nur, wenn gerade niemand da ist, und wer keine hat, findet das alte Match vor
    this.room = (code, query = {}) => {
      const old = this.rooms.get(code), same = () => query.map === old.mapId && (query.rules ?? 'ffa') === old.G.mode.id && query.fill === old.query.fill && query.level === old.query.level;
      if (old && (old.peers.size || !Object.keys(query).length || same())) return old;
      const m = new Match({ map, mapId: this.only ?? query.map ?? this.home, world, nav, code, rng: time.rng, options: { fill: 3, time: 300, rules: query.rules, ...options } });
      m.onmove = (next) => m.move(next, { map, mapId: next.map, world, nav }); // dieselbe Karte unter einem anderen Namen reicht hier
      this.rooms.set(code, Object.assign(m, { query }));
      return m;
    };
    this.link = (url) => {
      const u = new URL(url), code = u.pathname.split('/').pop();
      this.tries.push(time.t);
      if (!this.up) { const l = { send() {}, close() {}, onclose: null }; time.after(5, () => l.onclose?.('lost')); return l; }
      let m = null;
      return this.links[this.links.push(wire(time, () => (m ??= this.room(code, Object.fromEntries(u.searchParams))), { ms: 20 })) - 1];
    };
    this.fetch = async () => ({ ok: true, json: async () => [...this.rooms.values()].filter((m) => m.humans).map((m) => m.info()) });
    const loop = () => { for (const m of this.rooms.values()) if (m.peers.size) m.tick(time.t); time.after(16.667, loop); };
    loop();
  }
  // Leitung reißt, ohne dass sich jemand verabschiedet. Das Match merkt es erst nach ms.
  cut(ms = 1000) { this.links.at(-1).cut(ms); }
}

// Wer das Spiel steuert, macht es wie js/main.js: 60 Bilder pro Sekunde, bei gone sofort leave()
const IDLE = { f: 0, r: 0, yaw: 0, pitch: 0, jump: false, jumpTap: false, slide: false, hook: false, hookTap: false, fire: false, fireTap: false, ads: false, reload: false, slot: -1 };
const burst = (n) => { let left = n; return () => ({ ...IDLE, pitch: 1, fire: left > 0 && !!left--, fireTap: true }); };
class Seat {
  constructor(t, time, server) {
    Object.assign(this, { time, server, G: null, me: null, mode: 'menu', shown: [], pilot: null, page: page(t, HOST + '/'), bus: spy() });
    const { bus } = this, settings = { map: map.id, bots: 2, difficulty: 'normal' }; // 2 Bots und wir, so baut die Attrappe ihre Matches
    this.net = createNet({ bus, settings, link: server.link, now: () => time.t, fetch: server.fetch });
    bus.on('net', (d) => { if (d.error && this.mode === 'menu') this.shown.push(d.error); });
    bus.on('net', (d) => { if (d.state === 'gone' && this.G) this.leave(); });
    this.ears = bus.ears; // was ab hier dazukommt, muss nach leave wieder weg sein
    t.after(() => { this.G?.dispose(); this.net.dispose(); });
  }
  async play(room = 'K7QXM', load = 300) {
    await this.time.pass(10);
    const w = watch(this.net.join({ name: 'Max', skin: 2, room }));
    await this.time.until(() => w.done);
    if (w.error) throw w.error;
    await this.time.pass(load); // Karte lädt
    this.start();
  }
  start(id = map.id) {
    const { time } = this, G = this.G = this.net.game({ ...GAME, map: { ...map, id } }), me = this.me = G.byId.get('me');
    let acc = 0;
    this.mode = 'game';
    const frame = () => {
      if (this.G !== G) return;
      for (acc += 1 / 60; acc >= M.tick; acc -= M.tick) G.tick(M.tick, new Map([['me', this.pilot?.() ?? IDLE]]));
      G.smooth(acc / M.tick);
      if (!me.alive && G.match.phase === 'play' && G.time - me.deadT > G.rules.respawn) G.spawn(me);
      time.after(1000 / 60, frame);
    };
    frame();
  }
  leave() { this.net.leave(); this.G?.dispose(); this.G = this.me = this.pilot = null; this.mode = 'menu'; }
}
function lab(t, options) { const time = new Time(t), server = new Server(time, options); return { time, server, seat: new Seat(t, time, server) }; }
const ids = (G) => G.fighters.map((f) => (f.id === 'me' ? 'p1' : f.id)).sort();

test('Spielen: online mit Raum, Link und Ping, jede Sekunde frisch', async (t) => {
  const { time, server, seat } = lab(t), { bus, net } = seat;
  await seat.play(); await time.pass(3000);
  const { ping } = bus.net();
  assert.equal(bus.path(), 'ready > connecting > online');
  assert.deepEqual(bus.net(), { state: 'online', room: 'K7QXM', link: HOST + '/#K7QXM', ping });
  assert.ok(ping >= 40 && ping < 80 && Number.isInteger(ping), `Ping ${ping}`);
  assert.ok(bus.count('net', (d) => d.state === 'online') >= 3);
  assert.deepEqual([seat.G.online, seat.me.alive, seat.G.fighters.length, net.state], [true, true, 3, 'online']);
  assert.deepEqual(server.room('K7QXM').query, { map: map.id, level: 'normal', fill: '3' });
});

test('Abriss: bald wieder drin, Punkte da, Gegner da, nichts doppelt', async (t) => {
  const { time, server, seat } = lab(t), { bus, net } = seat;
  await seat.play(); await time.pass(1500);
  const { G, me } = seat, match = server.room('K7QXM'), kill = async () => {
    let foe; await time.until(() => (foe = match.G.fighters.find((f) => f.kind === 'bot' && f.alive && G.byId.get(f.id)?.alive)));
    match.G.die(foe, 'p1', 0, true, {}); await time.pass(200);
  };
  await kill();
  const { score } = me;
  assert.ok(score >= 150 && me.kills === 1);
  assert.deepEqual(ids(G), ids(match.G));

  bus.log.length = 0; server.cut();
  assert.equal(net.state, 'lost');
  await time.pass(1000);
  assert.equal(bus.path(), 'ready > connecting > online > lost > online');
  await time.pass(1500);
  assert.equal(seat.G, G, 'dasselbe Spiel läuft weiter');
  assert.deepEqual([me.score, me.kills, me.alive, G.byId.get('me')], [score, 1, true, me]); // Leben: vielleicht hat schon ein Bot getroffen
  assert.deepEqual([ids(G), G.fighters.length, match.humans, match.peers.size], [ids(match.G), 3, 1, 1]);
  assert.ok(G.fighters.some((f) => f !== me && f.alive && Math.hypot(f.view.x, f.view.z) > 0.1), 'Gegner stehen im Bild');
  assert.deepEqual([bus.count('spawn', (d) => d.id === 'me'), bus.count('leave'), bus.count('join')], [1, 0, 0]);

  // Jeder Schuss und jeder Kill kommt genau einmal an
  let shots = 0; match.bus.on('shot', (d) => { if (d.id === 'p1') shots++; });
  bus.log.length = 0; seat.pilot = burst(100); await time.pass(1000); seat.pilot = null; await time.pass(100);
  assert.ok(shots > 3);
  assert.equal(bus.count('shot', (d) => d.id === 'me'), shots);
  bus.log.length = 0; await kill();
  assert.deepEqual([bus.count('kill', (d) => d.from === 'me'), me.kills], [1, 2]);
});

test('Seite neu geladen: Der Schein liegt beim Tab, die Punkte sind noch da', async (t) => {
  const box = new Map(); put(t, { sessionStorage: { getItem: (k) => box.get(k) ?? null, setItem: (k, v) => box.set(k, v) } });
  const { time, server, seat } = lab(t);
  await seat.play('K7QXM'); server.room('K7QXM').G.byId.get('p1').score = 1234; await time.pass(1500); assert.equal(seat.me.score, 1234);
  const { me } = seat; seat.G = null; server.cut(200); await time.pass(500); // der Tab lädt neu, niemand verabschiedet sich
  const next = new Seat(t, time, server); await next.play('K7QXM'); await time.pass(1500);
  assert.deepEqual([next.me.score, next.me === me, ids(next.G).length, next.bus.count('call')], [1234, false, 3, 0]);
  // Ein anderer Tab hat seinen eigenen, und was dort liegt, muss nicht stimmen
  for (const junk of [undefined, 'Müll', 'null', '5', '{"room":"K7QXM","token":7}']) {
    if (junk === undefined) box.clear(); else box.set('hops.raum', junk);
    const o = new Seat(t, time, server); await o.play('K7QXM'); await time.pass(1200); assert.equal(o.me.score, 0, String(junk)); o.leave();
  }
});

test('Mit einem Code gekommen, und keiner ist da: Das wird nach ein paar Sekunden gesagt', async (t) => {
  const said = (s) => s.bus.log.filter((e) => e[0] === 'call').map((e) => [e[1].to, e[1].big, e[1].mid]), { time, server, seat } = lab(t);
  await seat.play('K7QXM'); await time.pass(5000); assert.deepEqual(said(seat), []);
  await time.pass(3000); assert.deepEqual(said(seat), [['me', 'Noch keiner da', 'Du bist der Erste in Raum K7QXM']]);
  await time.pass(5000); assert.equal(said(seat).length, 1);
  // Hier ist schon jemand, der eigene Raum ist mit Absicht leer, und in offenen Runden ist es egal
  for (const room of ['K7QXM', 'NEU', 'OPEN3', '']) { const o = new Seat(t, time, server); await o.play(room); await time.pass(9000); assert.deepEqual(said(o), [], room); o.leave(); }
  // Wer in seinen eigenen Raum zurückkommt, weiß es
  seat.leave(); await seat.play('K7QXM'); await time.pass(9000); assert.equal(said(seat).length, 1);
});

test('Abriss: Reißt die neue Leitung gleich wieder, geht es von vorn los', async (t) => {
  const { time, server, seat } = lab(t), { bus, net } = seat;
  await seat.play(); await time.pass(1000);
  const match = server.room('K7QXM');
  for (const wait of [0, 30, 60, 90, 200, 1300]) { // vor dem Öffnen, vor welcome, danach, vor den ersten Bildern, mitten im Spiel
    server.cut(100); if (wait) await time.pass(wait);
    server.cut(100); await time.pass(2500);
    assert.deepEqual([net.state, match.humans, match.peers.size, seat.me.alive, seat.me.name, ids(seat.G)], ['online', 1, 1, true, 'Max', ids(match.G)], `zweiter Abriss nach ${wait} ms`);
  }
  assert.ok(!/gone|:/.test(bus.path()));
  assert.ok(match.who.has('p1'), 'immer noch derselbe Spieler');
});

test('Abriss: Versuche alle 0,6 s, nach 12 s ist Schluss', async (t) => {
  const { time, server, seat } = lab(t), { bus, net } = seat;
  await seat.play(); await time.pass(1000);
  server.up = false; server.tries.length = 0; server.cut(); const t0 = time.t;
  await time.pass(11e3);
  assert.deepEqual([net.state, seat.mode, seat.me.alive], ['lost', 'game', true], 'das Spiel läuft solange weiter');
  await time.pass(2000);
  const { tries } = server, gaps = tries.slice(1).map((x, i) => x - tries[i]);
  assert.ok(tries.length >= 17 && tries.length <= 21 && Math.max(...gaps) < 700 && Math.min(...gaps) >= 600 && tries.at(-1) - t0 <= 12e3, `${tries.length} Versuche`);
  assert.equal(bus.path(), 'ready > connecting > online > lost > gone > ready > ready: Die Verbindung ist abgerissen.');
  assert.deepEqual([seat.mode, seat.shown, net.room, seat.page.url], ['menu', ['Die Verbindung ist abgerissen.'], '', HOST + '/#K7QXM']); // ein Klick, und man ist wieder da
  const n = tries.length; server.up = true; await time.pass(30e3);
  assert.deepEqual([tries.length, time.timers.size, bus.ears], [n, 0, seat.ears], 'zu spät ist zu spät');
});

test('Abriss: Server nach 8 s wieder da, und nach gone kommt man per Klick an seine Punkte', async (t) => {
  const { time, server, seat } = lab(t);
  await seat.play(); await time.pass(1000);
  const match = server.room('K7QXM');
  match.who.get('p1').f.score = 700; await time.pass(1100);
  server.up = false; server.cut(); await time.pass(8000); server.up = true; await time.pass(1500);
  assert.deepEqual([seat.net.state, seat.me.score], ['online', 700]);
  server.up = false; server.cut(); await time.pass(15e3); server.up = true;
  assert.equal(seat.mode, 'menu');
  await seat.play(); await time.pass(500);
  assert.deepEqual([seat.me.score, match.humans], [700, 1]);
});

test('Abriss zwischen join() und game(): Das Spiel fängt an und holt sich eine neue Leitung', async (t) => {
  const { time, server, seat } = lab(t), { bus, net } = seat;
  await time.pass(10);
  const w = watch(net.join({ name: 'Max', room: 'K7QXM' }));
  await time.until(() => w.done); server.cut(100); await time.pass(2000); // Karte lädt noch
  assert.equal(bus.path(), 'ready > connecting');
  seat.start(); await time.pass(1500);
  assert.equal(bus.path(), 'ready > connecting > lost > online');
  assert.deepEqual([seat.me.alive, seat.G.fighters.length, server.room('K7QXM').humans], [true, 3, 1]);
});

test('Server neu gestartet: Der Raum geht genauso wieder auf, nur die Punkte sind weg', async (t) => {
  const { time, server, seat } = lab(t);
  await seat.play('NEU'); await time.pass(1000);
  const code = seat.net.room, { query } = server.room(code);
  server.room(code).who.get('p1').f.score = 700; await time.pass(1100);
  server.rooms.clear(); server.home = 'mondbasis'; server.cut(); await time.pass(1500);
  assert.equal(seat.bus.path(), 'ready > connecting > online > lost > online');
  assert.deepEqual([seat.net.room, server.room(code).mapId, server.room(code).query, server.tries.length], [code, map.id, query, 2]);
  assert.deepEqual([seat.me.alive, seat.me.score, seat.G.fighters.length, server.room(code).humans], [true, 0, 3, 1]);
});

test('Sagt das Match, wie der Raum wirklich ist, geht er auch bei einem Gast genauso wieder auf', async (t) => {
  const { time, net, server } = await stage(t);
  for (const [room, more, query] of [['A', { fill: 12, level: 'normal' }, { map: map.id, level: 'normal', fill: '12' }], ['B', {}, { map: map.id, level: 'schwitzer', fill: '6' }], ['', {}, { map: map.id }]]) {
    server.more = more; server.calls.length = 0;
    watch(net.join({ room })); await time.pass(200); net.game(GAME);
    server.calls[0].cut(); await time.pass(1);
    assert.deepEqual(server.calls[1].query, query);
  }
});

/* ------------------------------------------------------------------ Karte */
test('Karte, die das Spiel nicht kennt: game() lehnt ab, der Platz im Raum ist wieder frei', async (t) => {
  const { time, server, seat } = lab(t); server.only = 'mondbasis';
  await assert.rejects(seat.play('A'), (e) => e.why === 'map' && /lade die Seite neu/.test(e.message));
  await time.pass(500);
  assert.deepEqual([seat.net.state, server.room('A').humans, time.timers.size, seat.bus.ears], ['ready', 0, 0, seat.ears]);
});

/* ------------------------------------------------- Umzug und neuer Name */
const POLLS = { maps: [map.id, 'freibad'], modes: ['ffa', 'leiter'] }, all = (bus, type) => bus.log.filter((e) => e[0] === type).map((e) => e[1]);
const whistle = async (time, m) => { m.G.match.left = 0.01; await time.until(() => m.G.match.phase === 'end'); await time.pass(100); };

test('Umzug: Nach der Abstimmung geht es im selben Raum auf der neuen Karte weiter', async (t) => {
  const { time, server, seat } = lab(t, { polls: POLLS }), { bus, net } = seat, NEXT = { map: 'freibad', rules: 'leiter' };
  await seat.play(); await time.pass(1000);
  const m = server.room('K7QXM'), old = seat.G, { ears } = bus, votes = () => all(bus, 'votes').at(-1);
  assert.deepEqual(net.at, { map: map.id, rules: 'ffa' });
  await whistle(time, m); assert.deepEqual([votes().maps, votes().modes, votes().map], [POLLS.maps, POLLS.modes, {}]);
  net.vote({ map: 'freibad', quatsch: 1 }); await time.pass(100); assert.deepEqual([votes().map, votes().rules], [{ freibad: ['me'] }, {}]);
  net.vote({ rules: 'leiter' }); await time.pass(3200); assert.deepEqual([votes().next, bus.count('next')], [NEXT, 0], 'erst steht das Ergebnis da');
  bus.states.length = 0; await time.pass(2000); assert.deepEqual([all(bus, 'next'), net.at], [[NEXT], NEXT]);

  // Solange die Karte lädt, bleibt das alte Bild stehen, und der Raum wartet
  await time.pass(2500); assert.deepEqual([seat.G === old, seat.mode, m.humans, m.who.get('p1').f.alive, server.tries.length], [true, 'game', 1, false, 1]);
  seat.start('freibad'); await time.pass(1200);
  assert.deepEqual([seat.G.mode.id, seat.G.map.id, seat.G.match.phase, seat.me.alive, seat.me.name, m.who.get('p1').f.alive, ids(seat.G), bus.ears], ['leiter', 'freibad', 'play', true, 'Max', true, ids(m.G), ears]);
  assert.deepEqual([new Set(bus.states), seat.page.url, server.tries.length], [new Set(['online']), HOST + '/#K7QXM', 1]);
  seat.pilot = burst(100); bus.log.length = 0; await time.pass(1000); seat.pilot = null; assert.ok(bus.count('shot', (d) => d.id === 'me') > 3);

  // Nach einem Abriss geht es genau dort weiter, auch wenn der Raum neu aufgemacht werden muss
  server.cut(); await time.pass(1500); assert.deepEqual([net.state, seat.me.alive, bus.count('next')], ['online', true, 0]);
  server.rooms.clear(); server.cut(); await time.pass(1500); assert.deepEqual([net.state, bus.count('next'), server.room('K7QXM').query], ['online', 0, { map: 'freibad', level: 'normal', fill: '3', rules: 'leiter' }]);
});

test('Umzug: Reißt beim Laden die Leitung, geht es danach trotzdem los, und wer beim Laden geht, ist weg', async (t) => {
  for (const what of ['Abriss', 'Abschied']) await t.test(what, async (t) => {
    const { time, server, seat } = lab(t, { polls: POLLS }), { bus, net } = seat; await seat.play(); await time.pass(500);
    const m = server.room('K7QXM'); await whistle(time, m); net.vote({ map: 'freibad', rules: 'ffa' }); await time.until(() => bus.count('next')); await time.pass(200); bus.states.length = 0;
    if (what === 'Abschied') { net.leave(); await time.pass(200); assert.throws(() => seat.start('freibad'), { why: 'left' }); assert.deepEqual([net.state, m.humans, seat.page.url], ['ready', 0, HOST + '/']); return; }
    server.cut(100); await time.pass(1000); assert.equal(net.state, 'online', 'solange die Karte lädt, merkt das niemand'); seat.start('freibad'); await time.pass(1500);
    assert.deepEqual([bus.path(), seat.me.alive, server.room('K7QXM') === m, m.humans, m.who.has('p1')], ['lost > online', true, true, 1, true]);
  });
});

test('Umzug: Wer gerade keine Leitung hat, findet die anderen danach auf der neuen Karte', async (t) => {
  const { time, server, seat } = lab(t), { bus, net } = seat;
  await seat.play('A'); await time.pass(500); const { G } = seat;
  server.rooms.clear(); server.only = 'freibad'; server.cut(); await time.pass(1500);
  assert.match(bus.path(), /online > lost > online$/); assert.deepEqual([all(bus, 'next'), server.room('A').humans, server.tries.length, seat.G === G], [[{ map: 'freibad', rules: 'ffa' }], 1, 2, true]);
  seat.start('freibad'); await time.pass(500); assert.deepEqual([seat.me.alive, net.state, ids(seat.G)], [true, 'online', ids(server.room('A').G)]);
  // Kennt das eigene Spiel die Karte nicht, geht es nicht weiter
  server.rooms.clear(); server.only = 'mondbasis'; server.cut(); await time.pass(1500); assert.equal(net.at.map, 'mondbasis');
  assert.throws(() => seat.start(), { why: 'map' }); seat.leave(); await time.pass(500); assert.deepEqual([net.state, server.room('A').humans, time.timers.size], ['ready', 0, 0]);
});

test('Umbenennen: gilt sofort, auch wenn die Leitung gerade weg ist oder der Raum noch nicht geantwortet hat', async (t) => {
  const { time, server, seat } = lab(t), { bus, net } = seat;
  net.rename('Niemand'); net.vote({ map: 'freibad' }); // noch nirgends dabei
  await seat.play(); await time.pass(500); const m = server.room('K7QXM'), now = () => [seat.me.name, m.who.get('p1').f.name];
  assert.deepEqual(now(), ['Max', 'Max']); net.rename('  Moritz '); await time.pass(100); assert.deepEqual([now(), all(bus, 'rename')], [['Moritz', 'Moritz'], [{ id: 'me', name: 'Moritz', was: 'Max' }]]);
  let n = 0;
  for (const wait of [0, 30, 60, 90]) { // vor dem Öffnen, vor hello, vor welcome, danach
    const name = 'Ina ' + ++n; await time.pass(1500); server.cut(100); if (wait) await time.pass(wait); net.rename(name); await time.pass(1500);
    assert.deepEqual([net.state, ...now()], ['online', name, name], `${wait} ms nach dem Abriss`);
  }
  seat.leave(); await time.pass(100); net.rename('Niemand'); assert.equal(net.state, 'ready');
  await seat.play(); await time.pass(200); assert.deepEqual(now(), ['Max', 'Max'], 'beim Beitreten gilt, was join sagt');
});

/* ------------------------------------ Die ganze Kette: createNet, wsLink, WebSocket-Attrappe, echter Raum */
test('Echter Raum: Reißt es allein in einem Raum, den jemand mit anderen Einstellungen aufgemacht hat, bleiben die Punkte', async (t) => {
  const set = await loadMap(map.id);
  for (const ms of [0, 1000]) await t.test(`der Server merkt es nach ${ms} ms`, async (t) => { // sofort: Raum ist leer, später: Der alte Platz ist noch besetzt
    const time = new Time(t), rooms = new Map(), socks = [], later = (fn) => time.after(20, fn);
    class Socket {
      readyState = 0; bufferedAmount = 0; line = null;
      constructor(url) {
        const u = new URL(url), code = codeOf(u.pathname);
        this.query = u.search; socks.push(this);
        later(async () => {
          if (!rooms.has(code)) rooms.set(code, new Room({ code, now: () => time.t }));
          await rooms.get(code).prepare(u.searchParams);
          this.line = rooms.get(code).open({ bufferedAmount: 0, send: (b) => { const { buffer } = b.slice(); later(() => this.readyState === 1 && this.onmessage({ data: buffer })); }, close: (c, why) => later(() => this.shut(c, why)) });
          later(() => { this.readyState = 1; this.onopen(); });
        });
      }
      send(b) { const c = b.slice(); later(() => this.line.message(c)); }
      close() { this.shut(1000); later(() => this.line.closed()); }
      shut(code, reason = '') { if (this.readyState === 3) return; this.readyState = 3; this.onclose({ code, reason }); }
      cut() { this.shut(1006); time.after(ms, () => this.line.closed()); }
    }
    page(t, HOST + '/'); put(t, { WebSocket: Socket });
    const seat = async (name, settings) => {
      const bus = spy(), net = createNet({ bus, settings, now: () => time.t, fetch: async () => ({ ok: true, json: async () => [] }) });
      t.after(() => net.dispose());
      watch(net.join({ name, room: 'K7QXM' })); await time.pass(200);
      return { bus, net, G: net.game({ ...GAME, map: set.map }) };
    };
    const host = await seat('Anna', { map: map.id, bots: 11, difficulty: 'schwitzer' }), { bus, net, G } = await seat('Ben', { map: map.id, bots: 3, difficulty: 'normal' });
    await time.pass(500); host.net.leave(); await time.pass(200);
    const { match } = rooms.get('K7QXM'), ben = match.G.fighters.find((f) => f.name === 'Ben');
    ben.score = 700; await time.pass(1100);
    assert.equal(G.byId.get('me').score, 700);
    socks[1].cut(); await time.pass(1); assert.equal(net.state, 'lost'); await time.pass(1500);
    assert.equal(bus.path(), 'connecting > online > lost > online');
    assert.deepEqual([rooms.get('K7QXM').match === match, G.byId.get('me').score, match.G.fighters.length, match.humans], [true, 700, 12, 1]);
    assert.deepEqual(socks.map((s) => s.query), [`?map=${map.id}&level=schwitzer&fill=12`, `?map=${map.id}&level=normal&fill=4`, `?map=${map.id}&level=schwitzer&fill=12`]);
    net.leave(); await time.pass(500);
    assert.equal(match.peers.size, 0);
  });
});

/* --------------------------------------------------------------- Aufräumen */
test('Zehn Runden hintereinander: nichts bleibt liegen, nichts kommt doppelt', async (t) => {
  const ears = new Set(), document = { hidden: false, addEventListener: (type, fn) => ears.add(fn), removeEventListener: (type, fn) => ears.delete(fn) };
  put(t, { document });
  const { time, server, seat } = lab(t), { bus, net } = seat;
  await seat.play(); seat.leave(); await time.pass(200);
  const match = server.room('K7QXM');
  let shots = 0; match.bus.on('shot', (d) => { if (/^p/.test(d.id)) shots++; });
  for (let i = 0; i < 10; i++) {
    bus.log.length = shots = 0;
    await seat.play('K7QXM', 50); seat.pilot = burst(100); await time.pass(1000); seat.pilot = null; await time.pass(100);
    assert.deepEqual([bus.count('spawn', (d) => d.id === 'me'), match.humans, ears.size], [1, 1, 1], `Runde ${i}`);
    assert.ok(shots > 3 && shots === bus.count('shot', (d) => d.id === 'me'), `Runde ${i}: ${shots} Schüsse beim Match`);
    seat.leave(); await time.pass(200);
    assert.deepEqual([bus.ears, ears.size, time.timers.size, net.state, match.peers.size, seat.page.url], [seat.ears, 0, 0, 'ready', 0, HOST + '/'], `nach Runde ${i}`);
  }
});

test('leave räumt auch das Spiel weg, falls es das Hauptspiel vergisst', async (t) => {
  const { net, bus, play } = await stage(t);
  await play();
  assert.ok(bus.ears > 0);
  net.leave();
  assert.equal(bus.ears, 0);
});

test('dispose: danach ist es still, egal wobei', async (t) => {
  const steps = { 'tritt bei': async ({ net, time }) => { watch(net.join({ room: 'A' })); await time.pass(30); }, spielt: ({ play }) => play(), 'ist lost': async ({ play, server, time }) => { await play(); server.say = () => 'weg'; server.calls[0].cut(); await time.pass(300); }, 'ist gone': async ({ play, server }) => { await play(); server.calls[0].no('idle'); } };
  for (const [what, step] of Object.entries(steps)) await t.test(what, async (t) => {
    const S = await stage(t), { time, net, bus, server } = S;
    await step(S); net.dispose(); const n = bus.log.length; await time.pass(20e3);
    assert.deepEqual([bus.log.length, bus.ears, time.timers.size, server.open], [n, 0, 0, 0]);
  });
  await t.test('fragt noch, ob ein Server da ist', async (t) => {
    const time = new Time(t), bus = spy(), server = paper(time, null, []); page(t, HOST);
    createNet({ bus, link: server.link, now: () => time.t, fetch: server.fetch }).dispose(); await time.pass(1000);
    assert.deepEqual([bus.log, time.timers.size], [[], 0]);
  });
});
