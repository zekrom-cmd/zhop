// Start des Spiels: Führt das echte js/main.js aus, alle anderen Module sind Attrappen. Geprüft wird nur die Reihenfolge, wenn jemand klickt, Esc drückt
// oder einem Raum beitritt, bevor alles geladen ist. Aufruf: node test/start.test.mjs, mit --zeig steht jeder Ablauf da
import { readFileSync } from 'node:fs';
import * as math from '../js/math.js';
let bad = 0;
const ok = (n, c, t = '') => { console.log(c ? 'ok  ' : 'FAIL', n, t); if (!c) bad++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const code = readFileSync(new URL('../js/main.js', import.meta.url), 'utf8')
  .replace(/^import '.+?';.*$/gm, '').replace(/^import \* as (\w+) from '(.+?)';/gm, "const $1 = STUB('$2');")
  .replace(/^import (\{.+?\}) from '(.+?)';/gm, (_, what, from) => `const ${what.replace(/ as /g, ': ')} = STUB('${from}');`).replace(/\bimport\(/g, 'LOAD(');

// Lässt alles mit sich machen: Jede Eigenschaft und jeder Aufruf ergibt wieder so ein Ding
const any = (own = {}) => new Proxy(function () {}, {
  get: (_, k) => (k in own ? own[k] : k === 'then' || k === Symbol.iterator ? undefined : k === Symbol.toPrimitive ? () => 0 : any()),
  set: (_, k, v) => { own[k] = v; return true; }, apply: () => any(), construct: () => any(), has: () => true,
});

// Zeiten in ms nach dem Aufruf: gear = Waffenmodul, map = Karte, server = Antwort der Serversuche, click = „Spielen“, esc = danach Esc und eine andere Karte
// then = was nacheinander passiert: [Zeile im Ablauf, so viele ms danach, was]. phase: was im Raum beim Beitreten läuft
async function start({ gear = 40, map = 80, server = 0, join = 40, click = 0, esc = 0, then = [], phase = 'play', room = '', full = false, broken = false, end = 500 } = {}) {
  const R = { log: [], maps: [], shown: [], crash: '', done: false, boot: false, locked: () => !!doc.pointerLockElement }, t0 = performance.now();
  const acts = {
    umzug() { note('Der Raum zieht um'); net.at = { map: 'nacht', rules: 'ffa' }; bus.emit('next', net.at); },
    verlassen() { note('Klick auf „Runde verlassen“'); ui.onLeave(); }, allein() { note('Klick auf „Spielen“, allein'); play({ room: '' }); },
  };
  const note = (t) => { R.log.push(`${String(Math.round(performance.now() - t0)).padStart(5)} ms  ${t}`); if (then[0] && t.includes(then[0][0])) { const [, ms, what] = then[0]; then = then.slice(1); setTimeout(acts[what], ms); } };
  const ears = new Map(), hear = (t, f, o) => { ears.set(t, [...(ears.get(t) ?? []), { f, once: o?.once }]); }, fire = (t, d) => { const l = ears.get(t) ?? []; ears.set(t, l.filter((e) => !e.once)); for (const e of l) e.f(d, t); };
  class El {
    style = {}; textContent = ''; offsetWidth = 100;
    classList = { add: (c) => { if (c === 'weg') { R.boot = true; note('Ladebild weg'); } }, remove() {}, toggle() {}, contains: () => false };
    remove() {} focus() {} select() {} append() {} prepend() {} addEventListener() {}
  }
  const els = {}, $ = (s) => (els[s] ??= new El()), canvas = $('#c');
  const doc = { pointerLockElement: null, body: new El(), fonts: { load: async () => {} }, querySelector: $, createElement: () => new El(), hasFocus: () => true, addEventListener: hear,
    exitPointerLock() { if (this.pointerLockElement) { note('Maus frei'); this.pointerLockElement = null; fire('pointerlockchange'); } } };
  canvas.requestPointerLock = async () => { if (!doc.pointerLockElement) { doc.pointerLockElement = canvas; note('Maus gefangen'); fire('pointerlockchange'); } };
  const bus = { on: (t, f) => hear('bus:' + t, f), emit: (t, d) => fire('bus:' + t, d) };
  const round = (o) => ({ fighters: [1, 2, 3].map((id) => ({ id, s: {}, alive: true, view: {} })), byId: new Map(), mode: {}, rules: {}, law: {}, match: { phase: 'play' }, time: 0, add: (f) => ({ ...f, s: {}, alive: true, view: {} }), restart() {}, dispose() {}, smooth() {}, tick() {}, ...o });
  const net = { state: 'off', client: null, at: null, leave() { note('Raum verlassen'); }, game: ({ map }) => { R.maps.push('online ' + map.id); note(`steigt ein auf ${map.id}`); return round({ online: true, known: true, match: { phase } }); },
    async join() { note('tritt bei'); await sleep(join); if (full) throw Object.assign(new Error('voll'), { why: 'full' }); net.at = { map: 'kranplatz', rules: 'ffa' }; } };
  if (server) setTimeout(() => { net.state = 'ready'; note('Server antwortet'); bus.emit('net', { state: 'ready' }); }, server);
  const ui = { free: { x: 0, y: 0, w: 1, h: 1 }, show: (m) => { R.shown.push(m); note(`zeigt ${m}`); }, update() {}, error: (t) => note(`meldet: ${t}`) };
  const input = R.input = { active: false, everLocked: false, get locked() { return R.locked(); }, lock: async () => { await canvas.requestPointerLock(); return true; }, unlock: () => doc.exitPointerLock(), clear() {}, bind() {}, mute() {}, drift() {}, uses: () => false, take: () => ({}) };
  const settings = { map: 'kranplatz', bots: 3, difficulty: 'normal' }, land = () => ({ mode: 'ffa', spawns: [], solids: [] });
  const STUB = (p) => ({
    './lib.js': { ...math, THREE: any() }, './move.js': { M: { tick: 1 / 128 }, speedOf: () => 0 }, './meshgen.js': { buildMesh: () => ({}) }, './modes.js': { MODES: [] },
    './stage.js': { createStage: () => any({ warm: { start() {}, ready: async () => {}, busy: false } }) }, './world.js': { World: class { solid() { return false; } sees() { return true; } ray() { return {}; } } },
    './game.js': { RULES: { time: 1 }, TAGS: {}, createGame: (o) => { R.maps.push(o.map?.id ?? 'ohne Karte'); note(`Runde auf ${R.maps.at(-1)}`); return round(); } },
    './input.js': { createInput: () => input }, './pad.js': { PAD: { on: false }, createPad: () => ({ tick() {} }) }, './bus.js': { createBus: () => bus }, './tips.js': { createTips: () => any({ update() {} }), useLabels() {} }, './silvester.js': { createSilvester: () => any({ active: false }), clock: () => () => 0, since: () => null },
    './show.js': { createRecorder: () => any(), createPodium: () => any({ fighters: [], update() {}, view() {} }) },
    './ghost.js': { createGhost: () => null, keep: () => ({ getItem: () => null, setItem() {} }) }, './duell.js': { createDuell: () => any({ load: null, update() {} }), trackSum: () => 0 },
  })[p] ?? any();
  const LOAD = async (p) => {
    if (p === './map.js' || p === './night.js') { await sleep(map); if (broken) throw new Error('Karte lädt nicht'); return { buildMap: land }; }
    if (p.includes('weapons/index')) { await sleep(gear); return { createWeaponView: () => any({ zoom: 1, update() {} }), createSound: () => any({ settled: async () => {} }), prepare: async () => {} }; }
    return Object.entries({
      'net/index': { createNet: () => net }, 'ui/index': { createUI: (o) => { R.settings = o.settings; note('Menü steht'); return ui; }, loadSettings: () => settings }, 'maps/index': { MAPS: [] }, 'weapons/logic': { WEAPONS: [], tick() {} },
      'characters/index': { SKINS: [], createCharacters: () => any({ update() {}, clear() {}, SKINS: [] }) }, 'bots/index': { createBots: () => ({ add: () => ({}), update: () => new Map(), close() {} }), navFor: async () => {} },
    }).find(([k]) => p.includes(k))?.[1] ?? {};
  };
  const own = { performance, innerWidth: 900, innerHeight: 600 };
  const env = { STUB, LOAD, globalThis: own, document: doc, location: { search: '', hostname: 'x', origin: 'https://x', pathname: '/' }, addEventListener() {}, removeEventListener() {}, innerWidth: 900, innerHeight: 600, localStorage: {}, HTMLInputElement: El, matchMedia: () => ({}),
    requestAnimationFrame: (f) => { if (!R.over) setTimeout(() => f(performance.now()), 16); }, ResizeObserver: class { observe() {} }, console: { warn() {}, error: (...a) => note(`Fehler: ${a.map((x) => x?.message ?? x).join(' ')}`) } };
  const play = (o) => Promise.resolve(ui.onPlay({ mode: 'solo', room, map: R.settings.map, ...o })).catch((e) => note(`Start gescheitert: ${e.message}`));
  if (click) setTimeout(() => { note('Klick auf „Spielen“'); play(); }, click);
  if (esc) setTimeout(() => { note('Esc, dann die andere Karte'); doc.exitPointerLock(); R.settings.map = 'nacht'; }, esc);
  const run = new (Object.getPrototypeOf(async () => {}).constructor)(...Object.keys(env), code)(...Object.values(env));
  run.then(() => { R.done = !!own.HOPS; note('Spiel steht'); }, (e) => { R.crash = e.message; note(`Abbruch: ${e.message}`); });
  await sleep(end); R.over = true;
  return R;
}

const cases = {
  'Ohne Klick': [{}, (r) => r.done && r.boot && r.maps.join() === 'kranplatz' && r.shown.at(-1) === 'menu' && !r.locked()],
  'Früher Klick: gleich in die Runde': [{ click: 10 }, (r) => r.done && r.boot && r.maps.join() === 'kranplatz' && r.shown.at(-1) === 'game' && r.locked()],
  'Klick, während die Karte lädt': [{ click: 90 }, (r) => r.done && r.boot && r.maps.join() === 'kranplatz' && r.shown.at(-1) === 'game' && r.locked()],
  'Einladung, der Server antwortet vor der Karte': [{ room: 'K7QXM', click: 10, server: 60, map: 120 }, (r) => r.done && r.boot && r.maps.at(-1) === 'online kranplatz' && r.shown.at(-1) === 'game' && r.locked()],
  'Einladung, der Server antwortet nach der Karte': [{ room: 'K7QXM', click: 10, server: 300 }, (r) => r.done && r.boot && r.maps.at(-1) === 'online kranplatz' && r.shown.at(-1) === 'game' && r.locked()],
  'Einladung, in der Pause zwischen zwei Runden: gleich auf die Endtafel': [{ room: 'K7QXM', click: 10, server: 60, phase: 'end', end: 1500 }, (r) => r.done && r.maps.at(-1) === 'online kranplatz' && r.shown.at(-1) === 'end'],
  'Der Raum zieht um': [{ room: 'K7QXM', click: 10, server: 60, then: [['zeigt game', 50, 'umzug']], end: 1500 }, (r) => r.maps.slice(-2).join() === 'online kranplatz,online nacht' && r.shown.join() === 'game,game' && r.locked()],
  'Der Raum zieht um, während wir noch beitreten': [{ room: 'K7QXM', click: 10, server: 60, map: 200, then: [['tritt bei', 60, 'umzug']], end: 1500 }, (r) => r.maps.at(-1) === 'online nacht' && r.shown.join() === 'game' && r.locked()],
  'Verlassen, während die neue Karte lädt: sofort im Menü': [{ room: 'K7QXM', click: 10, server: 60, then: [['zeigt game', 50, 'umzug'], ['zieht um', 30, 'verlassen']], end: 1500 }, (r) => r.maps.slice(-2).join() === 'online kranplatz,kranplatz' && r.shown.join() === 'game,menu' && !r.locked()],
  'und wer dann allein spielt, bleibt auf seiner Karte': [{ room: 'K7QXM', click: 10, server: 60, then: [['zeigt game', 50, 'umzug'], ['zieht um', 30, 'verlassen'], ['zeigt menu', 5, 'allein']], end: 1500 }, (r) => r.maps.slice(-2).join() === 'kranplatz,kranplatz' && r.shown.join() === 'game,menu,game' && r.locked()],
  'Einladung, kein Server: allein los': [{ room: 'K7QXM', click: 10, end: 2500 }, (r) => r.done && r.boot && r.maps.join() === 'kranplatz' && r.shown.at(-1) === 'game'],
  'Einladung, der Raum ist voll': [{ room: 'K7QXM', click: 10, server: 300, full: true }, (r) => r.done && r.boot && r.maps.at(-1) === 'kranplatz' && r.shown.at(-1) === 'menu' && !r.locked()],
  'Karte lädt nicht: Die Maus ist wieder frei': [{ click: 10, broken: true }, (r) => /Karte/.test(r.crash) && !r.locked() && !r.input.active],
  'Klick, Esc, andere Karte: Die neue Wahl gilt': [{ click: 10, esc: 40, gear: 80 }, (r) => r.done && r.maps.join() === 'nacht' && r.settings.map === 'nacht'],
  'Esc vor dem Verdrahten: kein Verbot der Maus': [{ click: 10, esc: 40, gear: 80 }, (r) => r.input.everLocked === true],
};
const runs = await Promise.all(Object.values(cases).map(([o]) => start(o)));
Object.entries(cases).forEach(([name, [, test]], i) => {
  const r = runs[i], good = test(r);
  ok(name, good, r.crash && good ? '' : r.crash);
  if (!good || process.argv.includes('--zeig')) console.log(r.log.map((l) => '      ' + l).join('\n'));
});
console.log(bad ? `${bad} Fehler` : 'alles grün');
process.exit(bad ? 1 : 0);
