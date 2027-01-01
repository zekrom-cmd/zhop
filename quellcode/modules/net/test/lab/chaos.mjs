// Dauertest mit Zufallschaos: ein Match, zwei bis acht Menschen mit Bot-KI, dazu Bots, und ständig geht irgendetwas schief. Die Spielarten wechseln sich ab, siehe RULES.
// Start: node modules/net/test/lab/chaos.mjs [Seed oder von-bis] [Sekunden Spielzeit je Seed]
// Jeder Seed läuft immer gleich ab. Ein einzelner erzählt mit, was passiert, und so findet man die Ursache.
// Echt ist alles von index.js über client/ und server/room.js bis zum Match. Künstlich sind nur Uhr, WebSocket, Timer und document.
import { fork } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { createBus } from '../../../../js/bus.js';
import { LEVELS } from '../../../../js/flow.js';
import { LADDER, POTATO } from '../../../../js/modes.js';
import { M } from '../../../../js/move.js';
import * as logic from '../../../weapons/logic.js';
import { createBots } from '../../../bots/index.js';
import { Client } from '../../client/client.js';
import { wsLink } from '../../client/links.js';
import { createNet } from '../../index.js';
import { loadMap } from '../../server/maps.js';
import { Match } from '../../server/match.js';
import { Room } from '../../server/room.js';
import { pack, unpack } from '../../shared/proto.js';
import { Pipe, Sim, random } from './net.mjs';

const CODE = 'CHAOS', NEVER = 1e12, RULES = ['ffa', 'leiter', 'paket', 'lotse', 'kartoffel', 'sonder'];
const CALM = 2000;            // ms: so lange muss alles gut sein, bevor in Ruhe verglichen wird
const BACK = 28e3;            // ms: Spätestens dann ist jemand nach einem Abriss wieder da: 5 s, bis er es merkt, 15 s Geduld, dann neu beitreten
const NAMES = ['Ada', 'Ben', 'Cem', 'Dia', 'Eli', 'Fee', 'Gil', 'Hal', 'Ida', 'Jan', 'Kim', 'Lea', 'Mio', 'Noa', 'Oki', 'Pia'];
const STILL = { f: 0, r: 0, jump: false, jumpTap: false, slide: false, hook: false, hookTap: false, fire: false, fireTap: false, ads: false, reload: false };
const settle = () => new Promise(setImmediate); // so laufen alle Promises zu Ende
// Paket und Ring, die Kartoffeln oder die Regeln der Sonderschicht. name: So heißt jemand im Match
const things = ({ mode: { parcel: P, goal: R, potatoes: L }, twist }, name) => JSON.stringify([twist?.ids, P && [P.state, name(P.by), P.hot, R.on, R.x, R.y, R.z], L?.map((q) => [name(q.by), name(q.from), name(q.last), name(q.prey), q.total])], (k, v) => (typeof v === 'number' ? Math.round(v * 1000) / 1000 : v));
const fuses = ({ parcel, potatoes }) => potatoes ?? (parcel?.hot ? [parcel] : []); // was gerade tickt

/* ------------------------------------------------------------ Programme */
// Ein Tab oder der Server: eigene Timer und eine Schlange. Hängt er, wartet alles, was hineinwill, und kommt danach auf einmal.
class Prog {
  constructor(lab) { Object.assign(this, { lab, sim: lab.sim, hidden: false, until: 0, rough: 0, busy: 0, clock: -1e9, queue: [], eyes: new Set(), timers: new Set() }); }
  // Eigene Uhr: Auch beim Rechnen vergeht Zeit (busy), und rückwärts läuft sie nie
  read(t) { return (this.clock = Math.max(this.clock, t + this.busy)); }
  get stuck() { return this.queue.length > 0 || this.sim.t < this.until; }
  do(fn) { if (this.stuck) this.queue.push(fn); else this.lab.as(this, fn); }
  hang(ms) {
    this.bad(ms); this.until = Math.max(this.until, this.sim.t + ms);
    this.sim.at(this.until, () => {
      if (this.sim.t < this.until) return;
      this.woke?.(true);
      while (this.queue.length) { this.busy += 0.1; this.lab.as(this, this.queue.shift()); }
      this.woke?.(false);
      const { busy } = this;
      this.busy = 0;
      if (busy > 1) this.hang(busy); // so lange hat das Aufholen gedauert
    });
  }
  // Bis dahin ist etwas faul, Ruhe zählt erst danach
  bad(ms) { this.rough = Math.max(this.rough, this.sim.t + ms); }
  calm(ms = CALM) { return this.sim.t - this.rough > ms; }
}

/* ------------------------------------------------------------- Menschen */
// Macht, was js/main.js macht: Menü, beitreten, Karte laden, Ticks, Bild, wieder aufstehen. Am Steuer sitzt die Bot-KI.
class Person extends Prog {
  constructor(lab, n, steal = '') {
    super(lab);
    const r = this.r = random(lab.seed * 977 + n * 31 + 5), fps = pick(r, [30, 60, 60, 75, 144, 240]), ms = 4 + r() * r() * 90;
    Object.assign(this, { n, name: NAMES[n % NAMES.length], skin: 1 + n % 16, steal, fps, cpu: r() * 4, off: r() * 1e5 - 5e4, drift: (r() - 0.5) * 2e-4, eager: r() < 0.5, level: pick(r, ['normal', 'schwitzer', 'schwitzer', 'gottlos']) });
    this.line = { up: { ms, jitter: r() * 8, loss: 0, until: 0 }, down: { ms: ms * (0.7 + r() * 0.6), jitter: r() * 8, loss: 0, until: 0 } };
    this.usual = structuredClone(this.line);
    this.G = this.me = null; this.last = 0; this.acc = 0; this.mood = ''; this.moodT = 0; this.joining = false; this.gone = false; this.yaw = this.pitch = 0; this.late = false; this.first = false; this.turn = -1; this.dead = this.lost = 0; this.limp = 0; this.lean = 0; this.hears = null; this.twin = this.due = this.slain = false; this.dialed = this.sure = this.tuned = null;
    this.bus = createBus(); this.ears = 0;
    const { on } = this.bus;
    this.bus.on = (type, fn) => { this.ears++; const off = on(type, fn); return () => { this.ears--; off(); }; };
    lab.as(this, () => {
      this.net = createNet({
        bus: this.bus, settings: { map: lab.set.mapId, bots: lab.match.o.fill - 1, difficulty: lab.match.o.level }, server: 'http://labor', now: () => this.now(),
        link: (url) => { let ws; const link = wsLink(url, function () { return (ws = lab.dial(self)); }); link.ws = ws; return link; }, fetch: async () => ({ ok: true, json: async () => [] }),
      });
    });
    const self = this;
    this.bus.on('*', (d, type) => this.hear(d, type));
    this.idle = this.ears;
  }
  say(text) { this.lab.say(`${this.name}${this.id ? ` (${this.id})` : ''} ${text}`); }
  now() { return this.read(this.sim.t * (1 + this.drift) + this.off); }
  get client() { return this.net.client; }
  get ws() { return this.client?.link.ws ?? null; }
  get id() { return this.client?.welcome?.id; }
  // Im Spiel und die Leitung steht: Dann muss alles stimmen
  get on() { return !!this.G && !!this.client && !this.client.over && !!this.ws?.first; }

  /* ---- Rein und raus */
  async join() {
    if (this.joining || this.gone || this.G) return;
    let info, why = '';
    this.joining = true;
    try { info = await this.lab.as(this, () => this.net.join({ name: this.name, skin: this.skin, room: CODE }), true); } catch (e) { why = e.why ?? String(e.stack); }
    this.joining = false;
    if (info) return this.do(() => this.load());
    this.say(`kommt nicht rein: ${why}`);
    if (!['full', 'lost', 'left', 'replaced'].includes(why)) this.lab.find('Beitritt scheitert', why);
    if (why === 'full') this.lost = 0; // dafür kann er nichts
    this.later(1000 + this.r() * 4000, () => this.join());
  }
  // Karte laden: mal kurz, mal lang, mal steht dabei der ganze Tab
  load() {
    const { r } = this, ms = r() < 0.6 ? 30 + r() * 300 : 500 + r() * r() * 9000;
    this.loading = true; this.bad(ms);
    this.say(`tritt bei, Karte lädt ${ms.toFixed(0)} ms`);
    if (r() < 0.4) this.hang(ms * 0.8);
    this.later(ms, () => this.play());
  }
  play() {
    this.loading = false;
    if (this.gone) return;
    try { this.G = this.net.game({ map: this.lab.set.map, world: this.lab.set.world, weapons: logic }); } catch (e) {
      this.say(`fliegt beim Laden raus: ${e.why ?? e.stack}`);
      if (!e.why) this.lab.find('Ausnahme', e.stack);
      this.net.leave();
      return this.later(1000 + this.r() * 3000, () => this.join());
    }
    this.me = this.G.byId.get('me'); this.turn = -1; this.last = this.now(); this.acc = 0; this.hears = new Map();
    this.ai = createBots({ map: this.lab.set.map, world: this.lab.set.world, rng: Math.random, weapons: logic.WEAPONS, difficulty: this.level, nav: this.lab.set.nav }).listen({ on: (type, fn) => this.hears.set(type, fn) });
    this.ai.add({ id: 'me', name: this.name });
    this.draw();
  }
  leave() { this.net.leave(); this.G = this.me = this.ai = this.hears = null; }
  // Fenster zu: Der Browser legt auf, bye sagt dabei niemand
  quit() {
    const { people } = this.lab;
    if (people.includes(this)) people.splice(people.indexOf(this), 1);
    this.gone = true; this.queue.length = 0;
    this.lab.as(this, () => { this.dialed?.close(1001); this.net.dispose(); });
    this.G = this.me = null;
    if (this.ears !== this.idle || this.eyes.size || this.timers.size) this.lab.find('bleibt etwas liegen', `${this.name}: ${this.ears - this.idle} Ohren, ${this.eyes.size} Augen, ${this.timers.size} Timer`);
  }
  calm(ms) { return this.on && !this.ws.dead && !this.hidden && super.calm(ms); }
  later(ms, fn) { this.sim.after(ms, () => this.do(() => { if (!this.gone) fn(); })); }

  /* ---- Bild für Bild, wie ticks() und advance() in js/main.js */
  // Im Hintergrund zeichnet niemand, und wer hängt, holt danach genau ein Bild nach
  draw(gap = 0) {
    const id = this.raf = {};
    this.sim.after(gap, () => { if (this.raf !== id || this.hidden || this.gone) return; if (this.stuck) this.late = true; else this.lab.as(this, () => this.frame()); });
  }
  // Nach einem Hänger kommt dieses Bild mal vor den liegengebliebenen Nachrichten, mal danach
  woke(before) { if (before) this.first = this.r() < 0.5; if (!this.late || before !== this.first) return; this.late = false; this.lab.as(this, () => this.frame()); }
  show(on) {
    if (this.hidden === !on) return;
    this.hidden = !on;
    this.do(() => { for (const fn of [...this.eyes]) fn(); });
    if (on) this.draw(this.r() * 16);
  }
  frame() {
    const { G, me, r } = this;
    if (!G || this.gone || this.hidden) return;
    let next = 1000 / this.fps * (0.96 + r() * 0.08);
    if (this.limp > this.sim.t && r() < 0.05) next += 60 + r() * 250;
    this.draw(next);
    const t = this.now(), dt = Math.min(0.1, Math.max(0, (t - this.last) / 1000));
    this.last = t; this.acc += dt;
    const n = Math.min(Math.floor(this.acc / M.tick), 16);
    if (n === 16) this.acc = n * M.tick;
    for (let i = 0; i < n; i++) { G.tick(M.tick, this.steer(G, me)); this.acc -= M.tick; }
    if (this.G !== G) return; // mittendrin rausgeflogen
    const { busy } = this;
    this.busy += this.cpu * r();
    G.smooth(Math.min(1, this.acc / M.tick));
    this.busy = busy;
    if (!me.alive && G.match.phase === 'play' && G.time - me.deadT > (this.eager ? 0.7 : 2.4)) { this.slain = false; G.spawn(me); }
    this.watch(G);
    if (this.due && this.calm() && this.lab.srv.calm()) this.compare();
    this.due = false;
  }
  steer(G, me) {
    // Mit dem Paket zum Ring, ohne ihm hinterher, und mit der Kartoffel zum Nächsten. Bots schickt das Match
    const { hot, at } = G.mode.hud?.(me) ?? {};
    me.errand = at && (hot || G.mode.parcel) ? { x: at.x, y: at.y, z: at.z, must: !!hot } : null;
    const inputs = this.ai.update(M.tick, G.fighters, G.time), inp = inputs.get('me'), t = this.sim.t;
    if (!inp) return inputs;
    // Die KI blickt manchmal nach NaN. Einer Maus passiert das nicht.
    if (Number.isFinite(inp.yaw + inp.pitch)) { this.yaw = inp.yaw; this.pitch = inp.pitch; } else { inp.yaw = this.yaw; inp.pitch = this.pitch; }
    let o = inp;
    if (G.match.phase !== 'play' || (this.mood === 'steht' && t < this.moodT)) o = { ...inp, ...STILL };
    else if (this.mood === 'baden' && t < this.moodT) { const c = this.lab.set.map; o = { ...inp, ...STILL, f: 1, jump: true, yaw: Math.atan2(-(me.s.x - (c.min[0] + c.max[0]) / 2), -(me.s.z - (c.min[2] + c.max[2]) / 2)) + this.lean, pitch: 0 }; }
    else if (this.mood === 'rakete' && t < this.moodT) o = { ...inp, ...STILL, f: 0.3, pitch: -1.5, fire: true, fireTap: G.time % 0.5 < M.tick, slot: 3 };
    inputs.set('me', o);
    return inputs;
  }

  /* ---- Was auf dem Bus ankommt. ws ist die Leitung, zu der es gehört. */
  hear(d, type) {
    if (type === 'net') { if (d.state !== 'gone' || !this.G) return; this.say('ist endgültig draußen'); this.leave(); if (this.twin) this.sim.after(0, () => this.quit()); else this.later(500 + this.r() * 6000, () => this.join()); return; }
    this.hears?.get(type)?.(d);
    const { ws } = this, { lab } = this;
    if (!ws) return;
    if (type === 'kill') ws.kills.push(d);
    if (type === 'spawn') ws.spawns.set(d.id, (ws.spawns.get(d.id) ?? 0) + 1);
    if (type === 'match') { ws.turns.push(d.phase); this.slain = false; }
    // Wer gestorben ist, steht erst wieder auf, wenn er darum bittet. Steht er im Match schon wieder, war das nach einem Stau noch die Bitte von vorhin.
    if (type === 'kill' && d.to === 'me') this.slain = !ws.P.W.f.alive;
    if (type === 'spawn' && d.id === 'me') { if (this.slain && ws.first) lab.find('steht ungefragt auf', this.name); this.slain = false; }
    if (type === 'join') { if (ws.known?.has(d.id)) lab.find('join doppelt', `${this.name}: ${d.id}`); ws.known?.add(d.id); ws.spawns.delete(d.id); ws.n0?.delete(d.id); }
    if (type === 'leave') { if (ws.known && !ws.known.delete(d.id)) lab.find('leave ohne join', `${this.name}: ${d.id}`); ws.spawns.delete(d.id); ws.n0?.delete(d.id); }
  }

  /* ---- Nach jedem Bild: Zahlen sind Zahlen, die Zeit der anderen läuft nie rückwärts, und eine Uhr, die einmal stimmte, stimmt weiter */
  watch(G) {
    const off = this.client.clock.now() - this.lab.time - this.busy, back = off < this.wasOff - 100;
    this.wasOff = off;
    if (this.sure !== this.client) { if (this.calm() && this.lab.srv.calm()) this.sure = this.client; } else if (Math.abs(off) > 100) { this.sure = null; this.lab.find('Uhr', `${this.name} liegt ${off.toFixed(0)} ms neben der Matchzeit`); }
    for (const f of G.fighters) {
      const { s, view: v } = f, w = f.w;
      if (!Number.isFinite(s.x + s.y + s.z + s.vx + s.vy + s.vz + f.yaw + f.pitch + f.hp + f.score + v.x + v.y + v.z + v.eye + (f.kind === 'net' && f.alive ? f.nt : 0))) this.lab.find('NaN', `${this.name} sieht ${f.id}: ${JSON.stringify({ s, yaw: f.yaw, pitch: f.pitch, nt: f.nt, v })}`);
      if (f.kind !== 'net') continue;
      const life = this.ws?.spawns.get(f.id) ?? 0;
      // Hing nach dem Schlafen auch noch der Server, liegt die Uhr zwei, drei Bilder lang daneben. Stellt sie sich zurück, springt das Bild mit.
      if (f.alive && f.wasLife === life && f.nt < f.wasNt - 1e-6 && !back) this.lab.find('Zeit rückwärts', `${this.name} sieht ${f.id}: ${(f.nt - f.wasNt).toFixed(1)} ms`);
      f.wasLife = f.alive ? life : -1; f.wasNt = f.nt;
    }
    if (!Number.isFinite(G.match.left)) this.lab.find('NaN', `${this.name}: Restzeit ${G.match.left}`);
  }

  // Nach jedem Paket: Was der Client jetzt weiß, ist genau das, was das Match beim Absenden wusste. S: Schnappschuss von damals
  look(S, ws) {
    const { G, lab } = this, bad = (kind, text) => lab.find(kind, `${this.name} (${S.me}): ${text}`);
    if (!ws.first) { ws.first = true; ws.want = (this.turn === ws.t0 ? 0 : 1) + S.turn - ws.t0; ws.known = new Set(G.fighters.map((f) => (f === this.me ? S.me : f.id))); this.bad(0); this.say('ist im Spiel'); } else ws.want = S.turn - this.turn;
    // Runden
    if (ws.turns.length !== ws.want) bad('match falsch oft', `${ws.turns.length} statt ${ws.want} mal (${ws.turns})`);
    if (ws.turns.length && ws.turns.at(-1) !== S.phase) bad('match falsch', `${ws.turns} statt ${S.phase}`);
    if (ws.turns.some((p, i) => i && p === ws.turns[i - 1])) bad('match zweimal gleich', `${ws.turns}`);
    if (G.match.phase !== S.phase) bad('Phase', `${G.match.phase} statt ${S.phase}`);
    const has = things(G, (id) => (id === 'me' ? S.me : id));
    if (has !== S.things) bad('Paket, Kartoffel oder Regeln', `${has} statt ${S.things}`);
    this.turn = S.turn; ws.turns.length = 0; ws.S = S;
    // Kills: alle seit dem Einstieg, jeder einmal, in der richtigen Reihenfolge
    if (ws.kills.length !== S.kills - ws.k0) bad('Kills falsch oft', `${ws.kills.length} statt ${S.kills - ws.k0}`);
    for (const id = (x) => (x === 'me' ? S.me : x); ws.k1 < S.kills; ws.k1++) {
      const want = lab.kills[ws.k1], got = ws.kills[ws.k1 - ws.k0];
      if (got && (id(got.from) !== want.from || id(got.to) !== want.to || got.points !== want.points || got.slot !== want.slot || got.streak !== want.streak)) bad('Kill falsch', JSON.stringify([got, want]));
    }
    // Leute
    if (G.fighters.length !== S.who.size) bad('Kämpferzahl', `${G.fighters.length} statt ${S.who.size}`);
    for (const f of G.fighters) {
      const me = f === this.me, W = S.who.get(me ? S.me : f.id), who = me ? 'ich' : f.id;
      if (!W) { bad('Kämpfer zu viel', who); continue; }
      if (f.name !== W.name || f.skin !== W.skin || (!me && !!f.bot !== W.bot)) bad('Karte', `${who}: ${f.name} ${f.skin} ${f.bot} statt ${W.name} ${W.skin} ${W.bot}`);
      if (f.alive !== W.alive && !(me && W.hid)) bad('lebt', `${who}: ${f.alive} statt ${W.alive}`);
      if (f.score !== W.score || f.kills !== W.kills || f.deaths !== W.deaths || f.streak !== W.streak || f.best !== W.best) bad('Punkte', `${who}: ${[f.score, f.kills, f.deaths, f.streak, f.best]} statt ${[W.score, W.kills, W.deaths, W.streak, W.best]}`);
      if (f.step !== W.step || f.parcels !== W.parcels) bad('Stufe oder Pakete', `${who}: ${[f.step, f.parcels]} statt ${[W.step, W.parcels]}`);
      if (S.full && W.alive && W.sent && f.hp !== W.hp) bad('Leben', `${who}: ${f.hp} statt ${W.hp}`);
      const lives = me ? Math.max(1, W.n) : W.n - (ws.n0.get(f.id) ?? 0), got = ws.spawns.get(f.id) ?? 0;
      if (got !== lives) { bad('spawn falsch oft', `${who}: ${got} statt ${lives}`); ws.spawns.set(f.id, lives); }
      if (!me && !ws.known.has(f.id)) bad('ohne join', who);
    }
    if (ws.known.size !== S.who.size) bad('join und leave', `${[...ws.known]} statt ${[...S.who.keys()]}`);
    lab.looks++;
  }

  // In Ruhe: Uhr, Orte, Waffen und Schwung gegen das, was gerade wirklich ist
  compare() {
    const { G, me, lab, ws } = this, { match, trails } = lab, W = ws.P.W, bad = (kind, text) => lab.find(kind, `${this.name} (${this.id}): ${text}`), T = lab.time;
    const off = G.match.phase === match.G.match.phase ? Math.abs(G.match.left - match.G.match.left) : 0;
    if (off > 0.3) bad('Restzeit', `${G.match.left.toFixed(2)} statt ${match.G.match.left.toFixed(2)}, ${G.match.phase}`);
    fuses(G.mode).forEach((P, i) => { const Q = fuses(match.G.mode)[i]; if (P.by && Q?.by === (P.by === 'me' ? this.id : P.by) && Math.abs(P.left - Q.left) > 0.3) bad('Zünder', `${P.left.toFixed(2)} statt ${Q.left.toFixed(2)}`); });
    const idle = W.hid && match.G.match.phase === 'end'; // vom Feld genommen und erst nach Schluss wiedergekommen: Er steht herum, bis die nächste Runde ihn aufstellt
    if (W.f.alive !== me.alive && !idle) lab.odd(this, 'lebt', () => W.f.alive !== me.alive, 400, () => `${me.alive} statt ${W.f.alive}`);
    if (W.f.alive && me.alive) {
      const at = W.last && trails.get(W).at(W.life, W.last.t);
      if (!W.last || T - W.last.t > 400) lab.odd(this, 'alter Zustand', () => W.f.alive && me.alive && !(W.last && lab.time - W.last.t < 400), 400, () => `${W.last ? (lab.time - W.last.t).toFixed(0) + ' ms alt' : 'noch keiner'}`);
      else if (at) { const d = Math.hypot(at.x - W.f.s.x, at.y - W.f.s.y, at.z - W.f.s.z); if (d > 0.3) bad('eigener Ort', `${d.toFixed(2)} m daneben`); }
    }
    for (const f of G.fighters) {
      const X = match.who.get(f.id), y = X?.peer && X.peer.ws.p;
      const life = ws.S.who.get(f.id)?.life;
      if (!X || !f.alive || !X.f.alive || life !== X.life || (y && !y.calm())) continue;
      const lag = T - f.nt;
      const L = trails.get(X), at = L.at(life, f.nt);
      if (lag > 700 || lag < -50) lab.odd(this, `Verzug ${f.id}`, () => f.alive && X.f.alive && !(lab.time - f.nt < 700 && lab.time - f.nt > -50), 500, () => `${(lab.time - f.nt).toFixed(0)} ms`);
      const ahead = () => f.nt - ws.S.who.get(f.id)?.t; // so weit ist er geraten
      if (ahead() > 60) lab.odd(this, `geraten ${f.id}`, () => f.alive && X.f.alive && !(y && !y.calm()) && ahead() > 60, 2000, () => `seit 2 s, jetzt ${ahead().toFixed(0)} ms weit`);
      if (!at) continue;
      const d = Math.hypot(at.x - f.view.x, at.y - f.view.y, at.z - f.view.z);
      lab.spots++;
      if (d > 1.5) bad('Ort', `${f.id} ${d.toFixed(2)} m daneben, Verzug ${lag.toFixed(0)} ms`);
      if (T - X.spawnAt < 500) continue; // welche Waffe er im neuen Leben trägt, sagt erst sein erster Zustand
      const round = [...L.near(life, f.nt, 100), ...L.near(life, Math.min(f.nt, ws.S.who.get(f.id).t), 20)]; // rund um diese Zeit, und was wir zuletzt von ihm wissen
      if (!round.some((p) => p.slot === f.slot)) bad('Waffe', `${f.id}: ${f.slot} statt ${at.slot}`);
      if (!round.some((p) => p.level === f.flow.level)) bad('Schwung', `${f.id}: ${f.flow.level} statt ${at.level}`);
    }
    // Was wartet, geht bald raus, und nichts horcht nach einer Wiederverbindung doppelt
    this.tuned ??= this.ears;
    if (this.client.out.length > 60 || ws.P.out.length > 300 || this.ears !== this.tuned || me.w.rockets.length > 12) bad('Liste wächst', `${this.client.out.length} Ereignisse hier, ${ws.P.out.length} im Match, ${this.ears} statt ${this.tuned} Ohren, ${me.w.rockets.length} Raketen`);
    lab.checks++;
  }
}

// Wahrer Verlauf eines Körpers in Matchzeit, getrennt nach Leben: Wer gerade gestorben oder neu gestartet ist, weiß es selbst oft als Letzter.
class Trail {
  constructor() { this.lives = []; }
  start(life, t, f) { this.lives.push({ life, L: [] }); if (this.lives.length > 3) this.lives.shift(); this.add(life, t, f); }
  list(life) { return this.lives.findLast((x) => x.life === life)?.L ?? []; }
  add(life, t, f) {
    const L = this.list(life);
    if (L.length && t <= L.at(-1).t) return;
    L.push({ t, x: f.s.x, y: f.s.y, z: f.s.z, slot: f.slot, level: f.flow.level });
    if (L.length > 1500) L.splice(0, 750);
  }
  // Ort zur Zeit t. Davor steht er am Startplatz. null = so genau weiß es niemand
  at(life, t) {
    const L = this.list(life); let i = L.length - 1;
    if (!L.length || !(t <= L[i].t)) return null;
    while (i > 0 && L[i].t > t) i--;
    const a = L[i], b = L[i + 1] ?? a, u = b === a ? 0 : Math.max(0, (t - a.t) / (b.t - a.t));
    return b.t - a.t > 150 ? null : { ...a, x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u, z: a.z + (b.z - a.z) * u };
  }
  near(life, t, ms) { const L = this.list(life); return L.filter((p, i) => (p.t > t - ms || i === L.length - 1) && (p.t < t + ms || !i)); }
}

function pick(r, list) { return list[Math.floor(r() * list.length)]; }

/* ------------------------------------------------------------------ Labor */
class Lab {
  constructor(seed, set, { loud = false } = {}) {
    Object.assign(this, { seed, set, loud, sim: new Sim(seed), r: random(seed * 7919 + 1), here: null, micro: [], finds: [], people: [], all: 0, kills: [], turn: 0, trails: new Map(), looks: 0, checks: 0, spots: 0, unfair: [], done: {}, counts: {}, saw: {}, seats: new Map(), book: new Map() });
    const { r, sim } = this;
    this.srv = new Prog(this);
    const coarse = r() < 0.5, now = () => (coarse ? 1e6 + Math.floor(sim.t / 5) * 5 : this.srv.read(1e6 + sim.t));
    this.now = () => 1e6 + sim.t;
    this.kernel = pick(r, [0, 3e4, 1e9]); // so viele Bytes schluckt das Betriebssystem, bevor bufferedAmount wächst
    this.humans = 2 + Math.floor(r() * 7);
    const o = { rules: RULES[seed % RULES.length], fill: pick(r, [0, 4, 6, 8, 10, 12]), level: pick(r, ['normal', 'schwitzer', 'gottlos']), time: 20 + Math.floor(r() * 41), end: 1 + Math.floor(r() * 4), max: r() < 0.4 ? Math.max(2, this.humans - 1) : 12 };
    const match = this.match = new Match({ ...set, code: CODE, rng: random(seed + 17), options: o });
    match.seq = 65535 - Math.floor(r() * 3000); match.lastIdx = Math.floor(r() * 256); // damit die Nummern unterwegs überlaufen
    this.room = new Room({ code: CODE, now }); this.room.match = match;
    this.say(`${this.humans} Menschen, ${JSON.stringify(o)}, ${set.mapId}${coarse ? ', grobe Uhr' : ''}`);
    this.spy(match);
  }
  get time() { return this.now() - this.match.start; } // Matchzeit in diesem Augenblick
  say(text) { if (this.loud) console.log(`${(this.sim.t / 1000).toFixed(3).padStart(8)}  ${text}`); }
  find(kind, text) { this.say(`!!! ${kind}: ${text}`); this.finds.push({ t: this.sim.t, kind, text: String(text).slice(0, 700) }); }
  // fn läuft im Programm prog. Danach kommen wie im Browser die Microtasks dran.
  as(prog, fn, raise = false) {
    const was = this.here;
    this.here = prog;
    try { return fn(); } catch (e) { if (raise) throw e; this.find('Ausnahme', e?.stack ?? e); } finally {
      this.here = was;
      if (!was) while (this.micro.length) this.as(...this.micro.shift());
    }
  }
  tick(what) { this.saw[what] = (this.saw[what] ?? 0) + 1; }
  // Etwas stimmt gerade nicht. Erst wenn es ms später immer noch so ist, ist es ein Fund: Kurz darf es unterwegs sein.
  odd(p, kind, still, ms, text) {
    const key = `${kind} ${p.n}`, G = p.G;
    if (this.done[key]) return;
    this.done[key] = true;
    const end = this.sim.t + ms, look = () => { if (p.G !== G || !p.on || !p.calm() || !this.srv.calm() || !still()) { this.done[key] = false; return; } if (this.sim.t >= end) { this.done[key] = false; this.find(kind, `${p.name} (${p.id}): ${text()}`); } else this.sim.after(20, look); };
    look();
  }

  // Horcht im Match mit, ohne etwas zu verändern
  spy(match) {
    const { onEvent, onHit, step, restart, send, enter, hello, part, kick, receive } = match, lab = this;
    match.receive = function (conn, ...a) {
      const P = match.peers.get(conn), bad = P?.bad, { far } = match;
      receive.call(match, conn, ...a);
      if (match.far > far) { lab.tick('gebremst'); if (P.ws.p.calm() && lab.srv.calm()) lab.find('zu Unrecht gebremst', P.id); }
      if (P?.bad > bad) lab.find('Match versteht nicht', `${P.id}: Frame ${a[1]}`);
    };
    match.kick = function (P, why, ...a) { lab.tick(`raus: ${why}`); if (!['full', 'replaced', 'lost', 'timeout'].includes(why)) lab.find('Rauswurf', `${P.id}: ${why}`); return kick.call(match, P, why, ...a); };
    // Wer mit seinem token wiederkommt, bekommt 90 s lang seinen Platz zurück
    match.part = function (P) { if (P.id) lab.seats.get(P.token).left = match.time; return part.call(match, P); };
    match.hello = function (P, d, time) {
      const { round } = match, { phase } = match.G.match;
      hello.call(match, P, d, time);
      if (!P.id) return;
      const old = lab.seats.get(d.token);
      if (old && time - old.left <= 90e3 && old.id !== P.id) lab.find('Platz verloren', `${P.id} statt ${old.id}`);
      lab.tick(!old ? 'neu dabei' : old.round !== round ? 'zurück in einer anderen Runde' : phase === 'end' ? 'zurück auf der Endtafel' : 'zurück in derselben Runde');
      lab.seats.set(P.token, { id: P.id, left: Infinity, round: match.round });
    };
    match.onEvent = function (P, type, d, time) {
      const was = P.ready;
      try { onEvent.call(match, P, type, d, time); } catch (e) { lab.find('Match versteht nicht', `${P.id} ${type} ${JSON.stringify(d)}: ${e.message}`); throw e; }
      if (P.ready && !was) Object.assign(P.ws, { t0: lab.turn, k0: lab.kills.length, k1: lab.kills.length, n0: new Map([...match.who.values()].map((W) => [W.id, W.n])) });
    };
    match.onHit = function (P, d, time) {
      const was = { ...match.verdicts };
      onHit.call(match, P, d, time);
      const why = Object.keys(match.verdicts).find((k) => match.verdicts[k] !== was[k]), T = match.who.get(d.to);
      if (!why || ['ok', 'dead', 'safe', 'over', 'ghost'].includes(why)) return;
      const calm = P.ws.p.calm() && lab.srv.calm() && (!T?.peer || T.peer.ws.p.calm());
      if (calm) lab.find('ehrlicher Treffer zählt nicht', `${P.id} auf ${d.to}: ${why}${match.G.twist ? `, Regeln ${match.G.twist.ids}` : ''}`);
      lab.unfair.push([why, calm]);
      lab.say(`${P.id} trifft ${d.to}, zählt nicht: ${why}${calm ? ', in aller Ruhe' : ''}`);
    };
    match.enter = function (...a) {
      const W = enter.apply(match, a), old = lab.book.get(W.id);
      W.n = 0; W.hid = false; lab.trails.set(W, new Trail());
      if (!W.peer) W.life = 253; // auch die Nummer des Lebens läuft über. Menschen fangen immer bei 0 an.
      lab.book.set(W.id, old?.round === match.round ? { ...old, streak: 0 } : { round: match.round, score: 0, kills: 0, deaths: 0, streak: 0, best: 0 });
      return W;
    };
    match.send = function (type, d, ...a) {
      if (type === 'hide') { const W = match.who.get(d.id); W.hid = true; lab.tick('versteckt'); if (W.peer.ws.p.calm(4000)) lab.find('grundlos versteckt', d.id); }
      return send.call(match, type, d, ...a);
    };
    match.restart = function () {
      lab.turn++; restart.call(match);
      for (const W of match.who.values()) { if (!W.f.alive) W.hid = true; lab.book.set(W.id, { round: match.round, score: 0, kills: 0, deaths: 0, streak: 0, best: 0 }); const seat = lab.seats.get(W.peer?.token); if (seat) seat.round = match.round; }
      lab.say(`Runde ${match.round} läuft`); lab.trouble?.('play');
    };
    match.step = function () { step.call(match); for (const W of match.who.values()) if (!W.peer && W.f.alive) lab.trails.get(W).add(W.life, match.sim, W.f); };
    match.bus.on('match', (d) => { if (d.phase !== 'end') return; lab.turn++; lab.say(`Runde ${match.round} vorbei`); lab.trouble?.('end'); });
    match.bus.on('spawn', (d) => { const W = match.who.get(d.id); W.n++; W.hid = false; lab.book.get(W.id).streak = 0; lab.trails.get(W).start((W.life + 1) & 255, match.sim, W.f); }); // die Nummer zählt das Match gleich danach hoch
    match.bus.on('kill', (d) => {
      const A = lab.book.get(d.from), B = lab.book.get(d.to), W = match.who.get(d.to);
      lab.kills.push(d); W.hid = false;
      B.deaths++; B.streak = 0;
      if (A) { A.score += d.points; A.kills++; A.best = Math.max(A.best, ++A.streak); }
      if (d.slot < 0) lab.tick('ertrunken'); else if (!d.from && match.G.mode.id !== 'kartoffel') lab.tick('selbst gesprengt');
      if (match.G.mode.id !== 'leiter' || !A) return;
      // Waffenleiter: Oben wartet jeder auf den Treffer mit der Zange, und die klaut dem anderen Punkte
      const { each, loss, steps } = LADDER, top = each * (steps.length - 1), zange = (d.slot < 0 ? W.f.hitSlot : d.slot) === 4, won = zange && match.who.get(d.from).f.step === steps.length - 1;
      A.score = won ? Math.max(A.score, top + 100) : Math.min(A.score, top);
      if (zange && !won) B.score = Math.max(0, B.score - loss);
    });
    match.bus.on('parcel', (d) => { if (d.what === 'deliver') lab.book.get(d.id).score += d.points; if (d.what !== 'tick') lab.tick(`Paket ${d.what}`); });
    match.bus.on('potato', (d) => {
      if (d.what === 'boom') for (const { id, f } of match.who.values()) if (f.alive) lab.book.get(id).score += Math.round(POTATO.alive * LEVELS[f.flow.level].mult / 5) * 5;
      if (d.what !== 'tick') lab.tick(`Kartoffel ${d.what}`);
    });
  }
  // Das Match für sich: Punkte, wie sie nach allen Kills sein müssen, und so viele Bots, wie es sein sollen
  audit() {
    const { match } = this, n = match.humans, bots = match.round ? Math.min(20 - n, Math.max(0, match.o.fill - n)) : 0; // vor dem ersten Gast ist der Raum leer
    if (match.bots.size !== bots || match.who.size !== n + bots || match.G.fighters.length !== n + bots) this.find('Kämpfer im Match', `${n} Menschen, ${match.bots.size} statt ${bots} Bots, ${match.who.size}, ${match.G.fighters.length}`);
    if (n > match.o.max) this.find('zu voll', `${n} von ${match.o.max}`);
    if (match.gone.size > 64) this.find('Liste wächst', `${match.gone.size} gemerkte Punkte`);
    for (const { id, f } of match.who.values()) {
      const B = this.book.get(id), bad = ['score', 'kills', 'deaths', 'streak', 'best'].filter((k) => f[k] !== B[k]);
      if (bad.length) this.find('Punkte im Match', `${id}: ${bad.map((k) => `${k} ${f[k]} statt ${B[k]}`)}`);
      for (const k of bad) B[k] = f[k];
    }
  }
  snap(ws, full) {
    const { match } = this, who = new Map();
    for (const W of match.who.values()) { const f = W.f; who.set(W.id, { name: f.name, skin: f.skin, bot: f.kind === 'bot', alive: f.alive, hp: Math.ceil(f.hp), sent: !W.peer || !!W.last, hid: W.hid, n: W.n, life: W.life, t: W.last?.t ?? match.sim, score: f.score, kills: f.kills, deaths: f.deaths, streak: f.streak, best: f.best, step: f.step, parcels: f.parcels }); }
    return { me: ws.P.id, who, things: things(match.G, (id) => id), full, kills: this.kills.length, turn: this.turn, phase: match.G.match.phase };
  }

  // Ein WebSocket aus Papier zwischen Tab und Raum. Was vor dem Auflegen rausging, kommt noch an, was hängt, hängt der Reihe nach.
  dial(p) {
    const { sim, srv, kernel } = this, U = new Pipe(sim), D = new Pipe(sim), lab = this;
    const go = (pipe, line, to, size, fn) => {
      pipe.load += size;
      if (ws.dead) return;
      Object.assign(pipe, { ms: line.ms + (lab.here?.busy ?? 0), jitter: line.jitter, loss: line.loss, free: Math.max(pipe.free, line.until) });
      pipe.send(size, () => to.do(() => { pipe.load -= size; if (!ws.dead) fn(); }));
    };
    const up = (size, fn) => go(U, p.line.up, srv, size, fn), down = (size, fn) => go(D, p.line.down, p, size, fn);
    const hungup = () => { if (ws.over) return; ws.over = true; line?.closed(); };
    const ws = p.dialed = {
      p, P: null, readyState: 0, onopen: null, onmessage: null, onclose: null, dead: false, over: false, first: false, kills: [], spawns: new Map(), turns: [], known: null, n0: null,
      get bufferedAmount() { return Math.max(0, U.load - kernel); },
      send(bytes) {
        if (p.steal) { const [state, events] = unpack(bytes); bytes = pack(state, events.replace('"token":""', `"token":"${p.steal}"`)); p.steal = ''; }
        up(bytes.length + 10, () => line.message(bytes.buffer));
      },
      close() { if (ws.readyState > 1) return; ws.readyState = 2; up(4, hungup); },
      // Reißt ohne Abschied ab: Der Tab merkt es nach here ms, der Server nach there ms, bei NEVER gar nicht
      cut(here, there) {
        if (ws.dead) return;
        ws.dead = true;
        if (here < NEVER) sim.after(here, () => p.do(() => { if (ws.readyState > 1) return; ws.readyState = 3; ws.onclose?.({ code: 1006, reason: '' }); }));
        if (there < NEVER) sim.after(there, () => srv.do(hungup));
      },
    };
    const sock = {
      get bufferedAmount() { return Math.max(0, D.load - kernel); },
      send(bytes) {
        const S = ws.P?.ready ? lab.snap(ws, bytes[0] + bytes[1] > 0) : null;
        down(bytes.length + 6, () => { if (ws.readyState !== 1) return; ws.onmessage?.({ data: bytes.buffer }); if (S && p.G && p.ws === ws && !p.client.over) p.look(S, ws); });
      },
      close(code, reason) { down(4, () => { if (ws.readyState < 3) { ws.readyState = 3; ws.onclose?.({ code, reason }); } up(4, hungup); }); },
    };
    let line = null;
    U.load = D.load = 0;
    // Handschlag: erst TCP und TLS, dann die Anfrage selbst
    sim.after(2 * (p.line.up.ms + p.line.down.ms), () => up(400, () => {
      line = this.room.open(sock); ws.P = [...this.match.peers.values()].at(-1); ws.P.ws = ws;
      down(200, () => { if (ws.readyState) return; ws.readyState = 1; ws.onopen?.(); });
    }));
    return ws;
  }

  /* ---- Künstliches Drumherum fürs ganze Programm */
  patch() {
    const g = globalThis, lab = this, { sim } = this, rng = random(this.seed + 99), { beat, flush } = Client.prototype;
    const was = { setTimeout: g.setTimeout, setInterval: g.setInterval, clearTimeout: g.clearTimeout, clearInterval: g.clearInterval, queueMicrotask: g.queueMicrotask, document: g.document, random: Math.random, error: console.error, warn: console.warn };
    let ids = 0;
    // Im Hintergrund weckt der Browser Timer nur noch einmal pro Sekunde
    const start = (every) => (fn, ms = 0) => {
      const id = ++ids, p = lab.here, due = () => sim.after(p.hidden ? Math.max(ms, 1000 - sim.t % 1000) : ms, () => p.do(() => { if (!p.timers.has(id)) return; if (every) due(); else p.timers.delete(id); fn(); }));
      p.timers.add(id); due();
      return id;
    }, stop = (id) => { lab.here.timers.delete(id); };
    Object.assign(g, { setTimeout: start(false), setInterval: start(true), clearTimeout: stop, clearInterval: stop, queueMicrotask: (fn) => lab.micro.push([lab.here, fn]) });
    g.document = { get hidden() { return !!lab.here?.hidden; }, addEventListener: (type, fn) => lab.here.eyes.add(fn), removeEventListener: (type, fn) => lab.here.eyes.delete(fn) };
    Math.random = rng;
    console.error = console.warn = (...a) => lab.find('Konsole', a.map((x) => x?.stack ?? String(x)).join(' '));
    // Hier steht fest, welche Zeit der eigene Körper gerade hat
    Client.prototype.beat = function (q) { const p = lab.here, W = p.ws?.P?.W; if (q && W && p.me) lab.trails.get(W).add(q.life, q.t, p.me); return beat.call(this, q); };
    Client.prototype.flush = function (p) { if (this.last === -1e9) this.seq = 65000; return flush.call(this, p); }; // läuft nach ein paar Sekunden über
    return () => {
      const { random: rnd, error, warn, document: doc, ...rest } = was;
      Object.assign(g, rest); Math.random = rnd; console.error = error; console.warn = warn; Object.assign(Client.prototype, { beat, flush });
      if (doc === undefined) delete g.document; else g.document = doc;
    };
  }

  async pass(ms) {
    const { sim } = this, end = sim.t + ms;
    while (sim.list.length && sim.list[0].t <= end) { const e = sim.list.shift(); sim.t = e.t; e.fn(); if (this.people.some((p) => p.joining)) await settle(); }
    sim.t = end;
  }
}

/* ---------------------------------------------------------------- Unfug */
// Was alles schiefgehen kann. Gibt zurück, wie lange (ms) es dauert.
const line = (p, r, ms, more) => {
  const to = pick(r, [['up'], ['down'], ['up', 'down']]);
  for (const k of to) Object.assign(p.line[k], more);
  p.bad(ms + p.line.up.ms + p.line.down.ms);
  p.sim.after(ms, () => { for (const k of to) Object.assign(p.line[k], { ...p.usual[k], until: p.line[k].until }); });
  return ms;
};
const mood = (what) => (p, r) => { p.mood = what; p.lean = (r() - 0.5) * 1.5; p.moodT = p.sim.t + 1500 + r() * 3500; return p.moodT - p.sim.t; };
const TROUBLE = {
  Stau(p, r) { const k = pick(r, ['up', 'down']), ms = 200 + r() * r() * 4800; p.line[k].until = Math.max(p.line[k].until, p.sim.t + ms); p.bad(ms + p.line[k].ms); return ms; },
  Zittern: (p, r) => line(p, r, 500 + r() * 6000, { jitter: 30 + r() * 220, loss: r() < 0.6 ? r() * 0.08 : 0 }),
  Umweg: (p, r) => line(p, r, 500 + r() * 6000, { ms: 80 + r() * 320 }),
  Riss(p, r) { p.dialed?.cut(pick(r, [0, 0, r() * 3000, NEVER]), pick(r, [0, r() * 4000, r() * 4000, NEVER])); return 0; },
  Doppelriss(p, r) { TROUBLE.Riss(p, r); const ms = 50 + r() * 3500; p.sim.after(ms, () => { if (!p.gone) TROUBLE.Riss(p, r); }); return ms; },
  Hintergrund(p, r) { if (p.hidden) return 0; const ms = 500 + r() * r() * 59500; p.show(false); p.bad(ms); p.sim.after(ms, () => { if (!p.gone) p.show(true); }); return ms; },
  // Der Tab ist eingefroren oder der Rechner schläft: Dann steht auch seine Uhr
  Schlaf(p, r) { if (p.hidden) return 0; const ms = 500 + r() * r() * 59500, clock = r() < 0.4; p.show(false); p.hang(ms); p.sim.at(p.sim.t + ms - 1e-3, () => { if (p.gone) return; if (clock) { p.off -= ms; p.sure = null; } p.show(true); }); return ms; },
  Hänger(p, r) { const ms = 100 + r() * r() * 3000; p.hang(ms); return ms; },
  Ruckeln(p, r) { const { fps } = p, ms = 1000 + r() * 6000; p.fps = 9 + r() * 20; p.limp = p.sim.t + ms; p.bad(ms); p.sim.after(ms, () => { p.fps = fps; }); return ms; },
  Menü(p, r) { p.do(() => { if (!p.G) return; p.leave(); p.later(200 + r() * 9000, () => p.join()); }); return 0; },
  Baden: mood('baden'), Raketen: mood('rakete'), Pause: mood('steht'),
};
const LIST = ['Stau', 'Stau', 'Stau', 'Zittern', 'Zittern', 'Umweg', 'Riss', 'Riss', 'Riss', 'Doppelriss', 'Hintergrund', 'Hintergrund', 'Schlaf', 'Hänger', 'Hänger', 'Ruckeln', 'Menü', 'Fenster zu', 'Zweites Fenster', 'Baden', 'Baden', 'Baden', 'Raketen', 'Raketen', 'Pause'];

/* ------------------------------------------------------------- Ablauf */
export async function run(seed, { secs = 60, loud = false } = {}) {
  const set = await loadMap(seed % 4 ? 'kranplatz' : 'freibad'), lab = new Lab(seed, set, { loud }), restore = lab.patch(), { sim, r, srv, match, people } = lab;
  const come = (steal = '') => { const p = new Person(lab, lab.all++, steal); people.push(p); p.join(); plan(p); return p; };
  const doit = (p, what) => {
    lab.counts[what] = (lab.counts[what] ?? 0) + 1;
    p.say(what);
    if (what === 'Fenster zu') { p.quit(); sim.after(r() * 9000, () => { if (people.length < 9 && !lab.over) come(); }); return 0; }
    if (what === 'Zweites Fenster') { if (p.on && !p.twin && people.length < 9) { p.twin = true; come(p.client.welcome.token); } return 0; }
    return TROUBLE[what](p, r);
  };
  // Jeder hat sein eigenes Pech. Meist ist danach ein paar Sekunden Ruhe, manchmal kommt gleich das Nächste.
  const plan = (p) => sim.after(r() < 0.2 ? r() * 1500 : 2500 + r() * 6500, () => { if (p.gone) return; const ms = doit(p, pick(r, LIST)); if (!p.gone) sim.after(r() < 0.3 ? ms * r() : ms, () => plan(p)); });
  // Rund um Rundenende und Neustart passiert besonders viel
  lab.trouble = (phase) => { for (const p of [...people]) if (r() < 0.3) sim.after(r() * (phase === 'end' ? match.o.end * 1000 : 500), () => { if (!p.gone && !lab.over) doit(p, pick(r, ['Riss', 'Riss', 'Doppelriss', 'Hintergrund', 'Schlaf', 'Stau', 'Hänger', 'Menü'])); }); };
  const stand = () => sim.after(6000 + r() * 24000, () => {
    const ms = 100 + r() * r() * 5000; lab.say(`Server steht ${ms.toFixed(0)} ms`); lab.counts.Server = (lab.counts.Server ?? 0) + 1; srv.hang(ms);
    if (r() < 0.2) for (const p of [...people]) doit(p, 'Riss'); // und manchmal reißt es dabei alle auf einmal weg
    stand();
  });
  const check = () => {
    sim.after(250, check);
    const quiet = srv.calm();
    if (!lab.over) lab.audit();
    for (const p of people) {
      const W = p.ws?.P?.W, ok = quiet && p.calm();
      p.due = ok; // verglichen wird gleich nach dem nächsten Bild
      p.dead = ok && match.G.match.phase === 'play' && !W.f.alive ? p.dead + 250 : 0;
      if (p.dead > 3000) { lab.find('zu lange tot', `${p.name} (${p.id}): ${p.dead} ms`); p.dead = 0; }
      if (p.on && !p.ws.dead) p.lost = 0; else if (!p.hidden && !p.stuck && !p.loading && !srv.stuck) p.lost += 250;
      if (p.lost > BACK) { lab.find('kommt nicht zurück', `${p.name}: ${p.net.state}`); p.lost = 0; }
    }
  };
  try {
    for (let i = 0; i < lab.humans; i++) sim.after(i === 0 ? 0 : r() * 4000, () => come());
    stand(); check();
    await lab.pass(secs * 1000);
    // Feierabend: Alle gehen, und niemand bleibt übrig. Bots dürfen im stehenden Raum warten
    lab.over = true;
    for (const p of people.splice(0)) p.quit();
    await lab.pass(125e3);
    const left = [...match.who.values()].filter((W) => W.peer).map((W) => W.id);
    if (match.peers.size || left.length || match.humans || lab.room.timer) lab.find('Raum wird nicht leer', `${match.peers.size} Leitungen, ${left}, Takt ${lab.room.timer}`);
  } finally { restore(); }
  return lab;
}

/* ---------------------------------------------------------------- Start */
// Was von einem Lauf übrig bleibt, geht als JSON zum Elternprozess
const sum = (lab) => ({ seed: lab.seed, looks: lab.looks, checks: lab.checks, spots: lab.spots, kills: lab.kills.length, rounds: lab.match.round, counts: lab.counts, saw: lab.saw, verdicts: lab.match.verdicts, unfair: lab.unfair, finds: lab.finds.slice(0, 20) });
const add = (to, from) => { for (const k in from) to[k] = (to[k] ?? 0) + from[k]; return to; };
const table = (o) => Object.entries(o).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(', ');

async function main(seeds, secs) {
  const t0 = performance.now(), all = [], queue = [...seeds];
  const crew = Array.from({ length: Math.min(seeds.length, availableParallelism()) }, () => new Promise((done) => {
    let seed = 0;
    const kid = fork(fileURLToPath(import.meta.url), ['Lauf', String(secs)]), next = () => { if (queue.length) kid.send(seed = queue.shift()); else kid.disconnect(); };
    kid.on('message', (o) => { all.push(o); for (const f of o.finds) console.log(`Seed ${o.seed}, ${(f.t / 1000).toFixed(2)} s, ${f.kind}: ${f.text}`); next(); });
    kid.on('exit', (code) => { if (code) console.log(`Seed ${seed}: Prozess abgestürzt (${code})`); done(); });
    next();
  }));
  await Promise.all(crew);
  const T = all.reduce((a, o) => { for (const k of ['looks', 'checks', 'spots', 'kills', 'rounds']) a[k] = (a[k] ?? 0) + o[k]; add(a.counts, o.counts); add(a.saw, o.saw); add(a.verdicts, o.verdicts); for (const [why, calm] of o.unfair) a.unfair[calm] = add(a.unfair[calm], { [why]: 1 }); a.bad.push(...(o.finds.length ? [o.seed] : [])); return a; }, { counts: {}, saw: {}, verdicts: {}, unfair: { true: {}, false: {} }, bad: [] });
  console.log(`Seeds ${seeds[0]} bis ${seeds.at(-1)}, ${all.length} Läufe, ${(all.length * secs / 60).toFixed(0)} Spielminuten in ${((performance.now() - t0) / 1000).toFixed(0)} s: ${T.rounds} Runden, ${T.kills} Kills`);
  console.log(`Verglichen: ${T.looks} Pakete, ${T.checks} mal in Ruhe, ${T.spots} Orte`);
  console.log(`Unfug: ${table(T.counts)}`);
  console.log(`Dabei passiert: ${table(T.saw)}`);
  console.log(`Treffer: ${table(T.verdicts)}. Zu Unrecht abgelehnt in Ruhe: ${table(T.unfair.true) || 'keiner'}, sonst: ${table(T.unfair.false) || 'keiner'}`);
  const gone = seeds.length - all.length;
  console.log(T.bad.length ? `Funde bei Seed ${T.bad.sort((a, b) => a - b).join(', ')}` : gone ? '' : 'Keine Funde');
  if (gone) console.log(`${gone} Läufe fehlen`);
  if (T.bad.length || gone) process.exitCode = 1;
}

if (process.argv[1]?.endsWith('chaos.mjs')) {
  const [, , which = '1-20', secs = '60'] = process.argv;
  if (which === 'Lauf') process.on('message', async (seed) => process.send(sum(await run(seed, { secs: +secs }))));
  else {
    const [from, to = from] = which.split('-').map(Number);
    if (from === to) { const lab = await run(from, { secs: +secs, loud: true }); console.log(sum(lab)); process.exitCode = lab.finds.length ? 1 : 0; } else await main(Array.from({ length: to - from + 1 }, (_, i) => from + i), +secs);
  }
}
