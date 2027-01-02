// Schiedsrichter eines Raums: Leben, Treffer, Punkte, Respawn, Bots und Rundenzeit. Kein DOM, kein Node, kein Cloudflare, keine eigene Uhr.
// Menschen rechnen ihre Bewegung selbst und schicken sie her. Bots laufen hier, mit denselben Regeln wie offline.
import { createGame, RULES } from '../../../js/game.js';
import { createBus } from '../../../js/bus.js';
import { World } from '../../../js/world.js';
import { M } from '../../../js/move.js';
import { POTATO } from '../../../js/modes.js';
import * as logic from '../../weapons/logic.js';
import { createBots } from '../../bots/index.js';
import { BUILD, PROTO, MAX_IN, FLAG, against, readMe, packAll, stamp, newer, fromFighter, toFighter } from '../shared/proto.js';
import { Track } from '../shared/track.js';
import { cleanName, freeName } from '../shared/names.js';
import { clean } from './clean.js';
import { NORMAL, spoken } from '../../../js/admin.js';
import { proven, question } from '../../../js/chef.js';
import { command } from './admin.js';
import { BLIND, FLIGHT, REWIND, SLACK, judge, newRate, spend } from './judge.js';

const TICK = M.tick * 1000;
const RELAY = new Set(['move', 'shot', 'boom', 'swing', 'reload', 'switch', 'dry', 'sticker']);
const SEND = 30;          // so oft pro Sekunde soll ein Client seinen Zustand schicken
const GONE = 90e3;        // so lange bleiben Punkte liegen, wenn jemand rausfliegt
const HIDE = 3e3;         // ohne Lebenszeichen vom Spieler: von der Karte nehmen
const DEAD = 100e3;       // ganz ohne Nachricht: Verbindung gilt als tot (versteckte Tabs melden sich nur einmal pro Minute)
const HELLO = 10e3;       // wer sich so lange nicht vorstellt, fliegt
const IDLE = 300e3;       // so lange ohne Bewegung: Platz machen, sonst läuft der Raum die ganze Nacht
const FLOOD = 240;        // Frames und Ereignisse pro Sekunde auf Dauer, danach fliegt man
const BURST = 1200;       // so viel davon darf auf einmal kommen: Hing eine Leitung 10 s, trifft danach alles zugleich ein
const STALE = 1000;       // was andere tun, will nach dieser Zeit niemand mehr sehen
const STICK = 450;        // Aufkleber gibt es alle halbe Sekunde einen (RULE.wait in js/sticker.js), und ganz gleich gehen die Uhren nie
const FAST = 0.12;        // m pro ms: So schnell ist niemand. Wer springt, als läge nichts dazwischen, kommt bei den anderen nur so schnell voran ...
const LEAP = 6;           // m: ... und so viel darf es auf einmal sein
const HIGH = 100;         // m: So weit über die Karte kommt niemand
const FULL = 20;          // so viele Kämpfer passen höchstens in ein Match
const CROWD = 64;         // so viele offene Leitungen und gemerkte Punkte höchstens
const NAMED = 1000;       // ms: Öfter bekommt niemand einen neuen Namen. Will er es, gilt am Ende der letzte.
const POLL = 20;          // s: So lange dauert die Pause, wenn über die nächste Runde abgestimmt wird ...
const AGREED = 3;         // ... und so lange noch, sobald alle gewählt haben
const SHOWN = 2;          // s: So lange steht das Ergebnis mindestens da
const LOAD = 20;          // s: So lange warten alle auf die neue Karte, danach bleibt es bei der alten
const PLACE = ['x', 'y', 'z', 'hx', 'hy', 'hz'];
// Verrechnet sich ein Bot, soll bei den anderen keine null stehen, wo sie eine Zahl erwarten
const round = (k, v) => (typeof v !== 'number' ? v : Number.isFinite(v) ? Math.round(v * 1000) / 1000 : 0);
const bound = (x, a, b) => (x < a ? a : x > b ? b : x);
const whole = (x, a, b, or) => (Number.isFinite(+x) && x !== null && x !== '' ? bound(Math.round(+x), a, b) : or);
const when = (x, time) => bound(+x || time, time - 1500, time + SLACK);

export class Match {
  // options: { fill: Kämpfer insgesamt mit Bots, level: Stärke der Bots, rules: Spielart, time: Sekunden pro Runde, end: Sekunden Pause danach, max: Menschen,
  //   polls: { maps, modes } = was nach jeder Runde zur Wahl steht, ohne das gibt es keine Abstimmung }
  constructor({ map, mapId, code = '', rng = Math.random, options = {}, world, nav, build = BUILD, check = proven }) {
    this.code = code; this.rng = rng; this.build = build; this.check = check; // check: Ist das die Unterschrift vom Admin? Siehe js/chef.js
    this.o = { fill: whole(options.fill, 0, 16, 8), level: options.level ?? 'normal', time: whole(options.time, 20, 3600, RULES.time), end: whole(options.end, 1, 600, RULES.endTime), max: whole(options.max, 1, 16, 12), polls: options.polls ?? null };
    this.peers = new Map();     // conn -> Verbindung
    this.gone = new Map();      // token -> Punkte von Leuten, die gerade rausgeflogen sind
    this.verdicts = {};         // gemeldete Treffer: 'ok' oder Grund aus judge.js -> Anzahl
    this.far = 0;               // so viele Zustände waren zu weit vom letzten weg, siehe FAST
    this.laws = NORMAL;         // was das Admin-Panel verstellt hat, siehe js/admin.js. Gilt auch nach einem Umzug weiter
    this.boss = '';             // Token des Admins: wer den Schlüssel hat, siehe js/chef.js. Nur in privaten Räumen, also wo auch abgestimmt wird
    this.bossT = 0;             // so lange (Matchzeit) bleibt Verstelltes noch, wenn er weg ist
    this.banned = new Set();    // Tokens von Leuten, die der Admin rausgeworfen hat
    this.poll = null;           // läuft gerade eine Abstimmung: { until, next: Ergebnis, set: die neue Karte, null = bleibt, undefined = lädt noch }
    this.onmove = null;         // (next = { map, rules }): Die Mehrheit will woandershin. Wer den Raum hält, lädt die Karte und ruft move(next, set).
    this.start = null;          // lokale Zeit, bei der die Matchzeit 0 war
    this.time = 0;              // Matchzeit in ms beim letzten Aufruf von außen
    this.sim = 0;               // Matchzeit des letzten gerechneten Ticks
    this.seq = 0; this.sentAt = new Float64Array(256);
    this.mailed = ''; this.mailAt = 0; // was zuletzt über Paket oder Kartoffeln rausging und wann
    this.count = 0; this.lastIdx = 0; this.skins = 0; this.round = 0; this.syncAt = 0; this.mute = false; this.ill = 0; this.rush = false;
    this.lay({ map, mapId, world, nav }, options.rules);
  }

  // Alles, was an Karte und Spielart hängt. set = { mapId, map, world, nav } wie aus maps.js
  lay({ map, mapId = map.id, world, nav }, rules) {
    const { rng } = this, bus = this.bus = createBus();
    this.map = map; this.mapId = mapId;
    // Die gebaute Karte teilen sich alle Räume. Tempo, Schwerkraft und Sprung stellt das Admin-Panel aber an der Welt um, deshalb hat jeder Raum seine eigene flache Kopie.
    // Aus einer leeren World, nicht aus einem leeren Objekt: So rechnet sie genauso schnell wie das Original, sonst kostet jeder Takt ein Sechstel mehr.
    this.world = world ? Object.assign(new World([]), world) : new World(map.solids, map.water?.y);
    this.top = (map.max?.[1] ?? 1900) + HIGH;
    this.hit = null;            // der Treffer, der gerade verrechnet wird
    bus.on('hit', (h) => { this.hit = h; });
    this.G = createGame({ map, world: this.world, bus, weapons: logic, rules, rng });
    this.G.law.set(this.laws);
    this.bots = createBots({ map, world: this.world, rng, weapons: logic.WEAPONS, difficulty: this.o.level, nav: nav ?? undefined }).listen(bus);
    this.who = new Map();       // id -> { id, f, idx, life, track, last, sent, peer, start, deadAt, spawnAt, had }
    bus.on('*', (d, type) => this.onBus(d, type));
  }

  get humans() { let n = 0; for (const P of this.peers.values()) if (P.id) n++; return n; }
  info() {
    const m = this.G.match;
    return { code: this.code, map: this.mapId, rules: this.G.mode.id, players: this.humans, max: this.o.max, bots: this.bots.size, phase: m.phase, left: Math.ceil(m.left) };
  }

  /* ------------------------------------------------------------ Verbindungen */
  at(now) {
    if (!Number.isFinite(now)) return this.time;
    this.start ??= now;
    const time = Math.max(this.time, now - this.start), gap = time - this.time;
    // So lange hat uns niemand gerufen, das Programm stand also still. Dafür kann kein Spieler etwas, und gleich kommt alles auf einmal an.
    if (gap > 1000) for (const P of this.peers.values()) { P.since += gap; P.heard += gap; P.body += gap; P.moved += gap; }
    if (time - this.sim > 400) this.sim = time - 100; // und die Welt stand auch still, das wird nicht nachgeholt
    return (this.time = time);
  }

  open(conn, now) {
    const time = this.at(now);
    if (this.peers.has(conn)) return;
    const P = {
      conn, id: null, W: null, token: '', out: [], ready: false, since: time, heard: time, body: time, seq: null, seqT: time, acks: [], here: null,
      known: false, ping: 0, load: 0, bad: 0, rate: newRate(), loud: { shot: newRate(), swing: newRate(), boom: newRate() }, stuck: -1e9, push: null, away: false, moved: time, shoved: time, mx: 0, mz: 0, turn: 0,
      wish: '', named: -1e9, vote: {},
    };
    this.peers.set(conn, P);
    if (this.peers.size > CROWD) this.kick(P, 'full');
  }

  closed(conn, now) {
    this.at(now);
    const P = this.peers.get(conn);
    if (P && this.part(P)) this.balance();
  }

  // Nimmt jemanden aus dem Match, seine Punkte bleiben noch eine Weile liegen. false = war noch gar nicht drin
  part(P) {
    this.peers.delete(P.conn);
    if (!P.id) return false;
    const { id, score, kills, deaths, best, parcels } = P.W.f;
    this.gone.delete(P.token); // neue Einträge gehören ans Ende, vorne fliegen die ältesten raus
    this.gone.set(P.token, { id, score, kills, deaths, best, parcels, round: this.round, until: this.time + GONE });
    if (this.gone.size > CROWD) this.gone.delete(this.gone.keys().next().value);
    this.drop(id);
    this.polled(); // vielleicht haben alle nur auf ihn gewartet
    this.crown();
    return true;
  }

  // stay: Es rückt sofort jemand nach, dafür soll kein Bot kurz auftauchen
  kick(P, why, stay = false) {
    if (this.peers.get(P.conn) !== P) return;
    try { P.conn.send(null, JSON.stringify([['no', { why }]])); } catch { /* Leitung schon weg */ }
    const was = this.part(P);
    try { P.conn.close(why); } catch { /* schon zu */ }
    if (was && !stay) this.balance();
  }

  receive(conn, state, events, now) {
    const P = this.peers.get(conn), time = this.at(now);
    if (!P) return;
    P.load = Math.max(0, P.load - (time - P.heard) * FLOOD / 1000) + 1;
    P.heard = time; P.here = null;
    let p = null, list = [];
    if (state) try { p = this.onState(P, readMe(state), time); } catch { P.bad++; }
    if (events) try { list = events.length <= MAX_IN ? JSON.parse(events) : null; } catch { list = null; }
    if (!Array.isArray(list)) { P.bad++; list = []; }
    // Erst die Ereignisse, dann der neue Zustand: Zusatzpunkte gibt es für das, was vor dem Schuss war. Danach zählt schon der Rückstoß.
    for (const e of list) {
      P.load++;
      try { this.onEvent(P, e[0], e[1] ?? {}, time); } catch { P.bad++; }
      if (this.peers.get(conn) !== P) return;
    }
    if (p) this.place(P, p);
    if (this.rush) this.flush(time); // Treffer gehen sofort raus, nicht erst mit dem nächsten Takt
    if (P.load > BURST) this.kick(P, 'flood'); else if (P.bad > 60) this.kick(P, 'garbage');
  }

  onEvent(P, type, d, time) {
    if (type === 'hello') return this.hello(P, d, time);
    if (!P.id) return;
    const { W } = P, { f } = W, { G } = this;
    if (type === 'hit') return this.onHit(P, d, time);
    if (type === 'push') { // gilt nur direkt nach einem Treffer, der gezählt hat
      const to = P.push;
      P.push = null;
      if (to && d.to === to) this.bus.emit('push', { from: P.id, ...clean.push(d) });
      return;
    }
    if (type === 'ready') { // Karte geladen, los geht es an dem Platz, der schon in welcome stand
      if (P.ready) return;
      P.ready = true; P.body = P.moved = time;
      P.out.push(JSON.stringify(['roster', { ...this.roster(), winner: this.winner, post: this.post, potatoes: this.potatoes, twist: G.twist?.ids }], round));
      if (this.o.polls) this.tell(P, 'admin', this.admin);
      G.spawn(f, W.start);
      // Die Spielart sagt nur im ersten Tick der Runde, worum es geht. Wer später kommt, erfährt es hier. Nach einem Abriss weiß er es noch.
      const { name, intro, hint } = G.mode;
      if (intro && !G.twist && !P.known && G.match.phase === 'play') this.tell(P, 'call', { to: P.id, big: name, mid: intro, small: hint?.() ?? '', tone: '', sec: 4 });
      const laws = spoken(this.laws);
      if (laws) this.tell(P, 'call', { big: laws });
      return this.polled();
    }
    if (type === 'again') {
      if (P.ready && !f.alive && G.match.phase === 'play' && G.time - f.deadT > 0.4) { P.away = false; P.body = time; G.spawn(f); }
      return;
    }
    if (type === 'away') { P.away = !!d.on; return this.polled(); } // Tab im Hintergrund
    if (type === 'rename') { P.wish = cleanName(d.name, ''); if (time - P.named > NAMED) this.rename(P); return; }
    if (type === 'key') { this.prove(P, d.sig); return; }
    if (type === 'admin') return command(this, P, d);
    if (type === 'vote') {
      const { maps = [], modes = [] } = this.o.polls ?? {};
      if (!this.poll || this.poll.next) return;
      for (const [k, list] of [['map', maps], ['rules', modes]]) if (k in d && (d[k] === '' || list.includes(d[k]))) P.vote[k] = d[k];
      return this.polled();
    }
    if (type === 'bye') { if (P.chef) this.bossT = 0; this.closed(P.conn); P.conn.close('closed'); return; }
    if (!RELAY.has(type)) return;
    const e = { id: P.id, ...clean[type](d), at: when(d.at, time) };
    if (!f.alive && e.at - W.deadAt > (type === 'boom' ? FLIGHT : BLIND)) return; // Tote spuken nicht, aber was davor war, kommt noch an
    if (P.loud[type] && !spend(P.loud[type], e.slot, e.at, '')) return; // so schnell ist keine Waffe, und im Dauerfeuer ginge bei den anderen alles unter
    if (type === 'sticker') { if (e.at - P.stuck < STICK) return; P.stuck = e.at; }
    if (type === 'move') act(f.s, e);
    if (type === 'shot' || type === 'swing') { f.protect = 0; P.moved = time; }
    if (time - e.at < STALE) this.bus.emit(type, e);
  }

  /* -------------------------------------------------------- Rein und raus */
  hello(P, d, time) {
    if (P.id) return;
    const why = against(d.build, this.build) ?? (d.v !== PROTO ? 'version' : null);
    if (why === 'ahead') for (const Q of this.peers.values()) if (Q.ready) this.tell(Q, 'call', { to: Q.id, big: 'Lade die Seite neu', mid: `${cleanName(d.name, 'Jemand')} kommt nicht rein, weil du noch die alte Version offen hast`, small: 'Der Link bleibt derselbe.', tone: '', sec: 8 });
    if (why) return this.kick(P, why);
    const wish = cleanName(d.name), skin = whole(d.skin, 0, 63, 0); // wirft bei ganz kaputten Werten, deshalb vor allem anderen
    const token = typeof d.token === 'string' && d.token.length >= 12 ? d.token.slice(0, 40) : '';
    if (token && this.banned.has(token)) return this.kick(P, 'kicked');
    // Dieselbe Person ist schon da, nur mit einer alten Leitung: die neue übernimmt
    if (token) for (const Q of [...this.peers.values()]) if (Q.id && Q.token === token) this.kick(Q, 'replaced', true);
    if (this.humans >= this.o.max) return this.kick(P, 'full');
    let old = this.gone.get(token);
    if (time > old?.until) old = null;
    const known = old?.round === this.round, fresh = this.humans === 0 && !known;
    this.seat(P, { id: old?.id ?? `p${++this.count}`, name: freeName(wish, this.names()), skin, ...(known && { score: old.score, kills: old.kills, deaths: old.deaths, best: old.best, parcels: old.parcels }) });
    P.known = known;
    P.token = token || Array.from({ length: 24 }, () => Math.floor(this.rng() * 36).toString(36)).join('');
    P.ask = this.o.polls ? question() : '';
    this.balance();
    if (fresh) this.restart(); // ein leerer Raum fängt mit einer frischen Runde an
    this.greet(P);
  }
  seat(P, more) { P.W = this.enter({ kind: 'net', ...more }, P); P.id = P.W.id; }
  // Sucht ihm einen Startplatz und begrüßt ihn. Auf dem Feld steht er erst nach ready, wenn seine Karte geladen ist.
  greet(P) {
    const { rules } = this.G, { W } = P;
    // Wer noch lädt, steht für die Platzwahl schon da. Nach einem Neustart kommen alle im selben Augenblick wieder.
    const soon = [...this.who.values()].filter((o) => o !== W && o.start && !o.f.alive && o.peer && !o.peer.ready);
    for (const o of soon) { Object.assign(o.f.s, { x: o.start.x, y: o.start.y, z: o.start.z }); o.f.alive = true; }
    const at = this.G.spawnPoint(W.f);
    for (const o of soon) o.f.alive = false;
    W.start = { x: at.x, y: at.y, z: at.z, yaw: this.G.facing(at), fixed: true };
    P.out = [JSON.stringify(['welcome', {
      v: PROTO, id: P.id, token: P.token, room: this.code, map: this.mapId, mode: this.G.mode.id, fill: this.o.fill, level: this.o.level, max: this.o.max, rate: SEND, ask: P.ask || undefined, name: W.f.name, skin: W.f.skin, start: W.start,
      rules: { hp: rules.hp, respawn: rules.respawn, protect: rules.protect }, ...this.clock(),
    }], round)];
  }

  /* ---------------------------------------------------------------- Admin */
  // Jede Verbindung hat einen Versuch. Die Unterschrift gilt nur für diesen Raum und diese Frage, eine mitgelesene nützt also niemandem etwas.
  async prove(P, sig) {
    const { ask } = P;
    P.ask = '';
    if (!ask || typeof sig !== 'string' || sig.length > 100 || !await this.check(sig, this.code, ask) || this.peers.get(P.conn) !== P) return;
    P.chef = true; this.crown();
  }
  // Admin ist, wer den Schlüssel gezeigt hat, sonst keiner. Ist er weg, bleibt alles so lange verstellt, wie er nach einem Abriss noch zurückkommen kann. Nach „Verlassen“ ist sofort alles normal.
  crown() {
    if (!this.o.polls) return;
    const all = [...this.peers.values()].filter((P) => P.id && P.chef), was = this.boss;
    if (!all.some((P) => P.token === was)) this.boss = all[0]?.token ?? '';
    if (this.boss) this.bossT = this.time + GONE;
    else if (this.time >= this.bossT) this.normal();
    if (this.boss !== was) this.decree();
  }
  normal() {
    const gods = this.G.fighters.filter((f) => f.god);
    if (!spoken(this.laws) && !gods.length) return;
    for (const f of gods) f.god = false;
    this.laws = NORMAL; this.G.law.set(NORMAL);
    this.decree(); this.send('call', { big: 'Der Admin ist weg, alles wieder normal' });
  }
  get admin() {
    const ids = (ok) => [...this.who.values()].filter(ok).map((W) => W.id);
    return { rules: this.laws, boss: ids((W) => W.peer && W.peer.token === this.boss)[0] ?? null, fill: this.o.fill, level: this.o.level, god: ids((W) => W.f.god) };
  }
  // Sagt allen, was gilt. Nach jeder Änderung
  decree() { this.send('admin', this.admin); }

  names(but) { return this.G.fighters.filter((f) => f.kind === 'net' && f !== but).map((f) => f.name); }
  // Neuer Name für jemanden, der schon drin ist
  rename(P) {
    const { f } = P.W, was = f.name;
    f.name = freeName(P.wish || was, this.names(f)); P.wish = ''; P.named = this.time;
    if (f.name !== was) this.send('rename', { id: P.id, name: f.name });
  }

  clock() { return { at: this.sim, phase: this.G.match.phase, left: this.G.match.left }; }
  // Alles, was jemand zum Einstieg wissen muss. round: Daran erkennt er nach einem Abriss, ob noch dieselbe Runde läuft. Die Restzeit verrät es nicht, weil sie
  // steht, solange der Raum leer ist oder der Server hängt. Mit start dabei passt die Nummer auch dann nicht, wenn der Server neu gestartet ist.
  roster() { return { ...this.clock(), round: Math.round(this.start) + this.round, fighters: [...this.who.values()].map((W) => this.card(W)) }; }

  card(W) {
    const { f } = W, { s } = f;
    return { id: W.id, idx: W.idx, name: f.name, skin: f.skin, bot: f.kind === 'bot', life: W.life, alive: f.alive, hp: f.hp, x: s.x, y: s.y, z: s.z, yaw: f.yaw, slot: f.slot, s: this.tally(f) };
  }
  tally(f) { return [f.id, f.score, f.kills, f.deaths, f.streak, f.best, f.step ?? f.parcels ?? 0]; }
  // Was es nur in manchen Spielarten gibt: der Sieger, wenn jemand das Ziel erreicht hat, Paket und Ring vom Eilpaket, die heißen Kartoffeln
  get winner() { return this.G.match.winner ?? undefined; }
  get post() { const { parcel, goal } = this.G.mode; return parcel && { at: this.sim, ...parcel, goal }; }
  get potatoes() { return this.G.mode.potatoes && { at: this.sim, list: this.G.mode.potatoes.map(({ by, from, last, prey, total, left }) => ({ by, from, last, prey, total, left })) }; } // wo sie sind, sieht jeder am Träger

  enter(more, peer = null) {
    const f = this.G.add(more), used = new Set([...this.who.values()].map((W) => W.idx));
    if (more.parcels) f.parcels = more.parcels; // die Spielart fängt für jeden Neuen bei null an
    // Nummern laufen im Kreis, damit eine gerade freigewordene nicht gleich jemand anderem gehört
    let idx = this.lastIdx;
    do idx = (idx + 1) & 255; while (used.has(idx));
    this.lastIdx = idx;
    // sent: Zeit des Bildes, das in den letzten 256 Frames jeweils mitging, had: bis wann er die Waffe jeweils haben durfte
    const W = { id: f.id, f, idx, life: 0, track: new Track(this.world), last: null, sent: new Float64Array(256), peer, start: null, deadAt: -1e9, spawnAt: 0, had: new Float64Array(5).fill(-1e9) };
    this.who.set(f.id, W);
    this.send('join', this.card(W), f.id);
    return W;
  }
  drop(id) {
    if (!this.who.delete(id)) return;
    this.lose(this.G.byId.get(id));
    this.G.remove(id);
    this.send('leave', { id });
  }
  // Wer geht oder vom Feld genommen wird, lässt das Paket fallen. Eine Kartoffel geht dabei nicht hoch: Nach einer Sekunde bekommt sie der Nächste, das macht js/modes.js selbst.
  lose(f) { if (this.G.mode.parcel) this.G.mode.died(f); }

  // So viele Bots, dass das Match voll genug ist. Wer am wenigsten Punkte hat, macht zuerst Platz.
  balance() {
    const { G } = this, n = this.humans, want = bound(this.o.fill - n, 0, FULL - n);
    const { added, removed } = this.bots.fill(want, { difficulty: this.o.level, worst: (id) => G.byId.get(id)?.score ?? 0 });
    for (const id of removed) this.drop(id);
    for (const b of added) G.spawn(this.enter({ id: b.id, name: b.name, kind: 'bot', skin: 1 + (this.skins++ % 16) }).f);
  }

  restart() {
    const { G } = this;
    this.round++; this.poll = null;
    // Vor den Spawns, G.restart meldet es erst danach. Die Regeln der Sonderschicht zieht es auch erst da, deshalb stehen sie erst beim Abschicken fest.
    this.send('match', { phase: 'play', left: this.o.time, at: this.sim, get twist() { return G.twist?.ids; } }, null, !!G.twist);
    this.mute = true;
    G.restart(this.o.time);
    this.mute = false;
    for (const W of this.who.values()) if (W.peer?.ready && !W.peer.away) { W.peer.body = this.time; G.spawn(W.f); }
  }

  /* ------------------------------------------- Abstimmung über die nächste Runde */
  // Der ganze Stand, so bekommt ihn jeder nach jeder Änderung
  get votes() {
    const { poll } = this, all = [...this.peers.values()].filter((P) => P.id);
    const of = (k) => { const out = {}; for (const P of all) if (P.vote[k]) (out[P.vote[k]] ??= []).push(P.id); return out; };
    return { ...this.o.polls, map: of('map'), rules: of('rules'), voters: all.length, left: Math.max(0, poll.until - this.G.time), next: poll.next };
  }
  // Etwas daran hat sich geändert. Haben alle gewählt, muss niemand mehr warten. Wer noch lädt oder den Tab gerade nicht sieht, hält niemanden auf.
  polled() {
    const { poll, G } = this, all = [...this.peers.values()].filter((P) => P.ready && !P.away);
    if (!poll || poll.jump) return;
    if (!poll.next && all.length && all.every((P) => P.vote.map && P.vote.rules)) poll.until = Math.min(poll.until, G.time + AGREED);
    this.send('votes', this.votes);
  }
  // Die meisten Stimmen gewinnen, bei Gleichstand das Los. Ohne Stimmen undefined.
  best(k) {
    const list = Object.entries(this.votes[k]), most = Math.max(...list.map(([, who]) => who.length)), top = list.filter(([, who]) => who.length === most);
    return top[Math.floor(this.rng() * top.length)]?.[0];
  }
  // In jedem Tick der Pause
  rest() {
    const { G, poll } = this;
    if (poll?.jump) return this.jump();
    if (!poll) { if (G.time - G.match.endT > this.o.end) this.restart(); return; }
    if (G.time < poll.until) return;
    if (poll.next) { if (poll.set) this.change(); else if (poll.set === null || G.time > poll.until + LOAD) this.restart(); return; }
    poll.next = { map: this.best('map') ?? this.mapId, rules: this.best('rules') ?? G.mode.id };
    poll.until = G.time + SHOWN;
    if (poll.next.map === this.mapId && poll.next.rules === G.mode.id) poll.set = null;
    this.send('votes', this.votes);
    if (poll.set !== null) this.onmove?.(poll.next);
  }
  // Der Admin will mitten in der Runde woandershin: umziehen, sobald die Karte da ist und alle es kurz lesen konnten. Lädt sie nicht, läuft die Runde weiter.
  jump() {
    const { G, poll } = this;
    if (G.time < poll.until || (poll.set === undefined && G.time < poll.until + LOAD)) return;
    if (poll.set) return this.change();
    this.poll = null;
    this.send('call', { big: 'Die Karte lädt nicht, hier geht es weiter' });
    if (G.match.phase === 'end') this.restart();
  }
  // Die Karte für das Ergebnis next ist da. set = null: Sie lädt nicht, dann bleibt alles, wie es ist. Zu spät zählt nicht mehr.
  move(next, set) { if (this.poll?.next === next) this.poll.set = set; }
  // Alle zusammen auf die neue Karte. Jeder bekommt noch einmal welcome, lädt und meldet sich mit ready, als käme er gerade erst.
  change() {
    const { next, set } = this.poll, people = [...this.peers.values()].filter((P) => P.id).map((P) => [P, P.W.f]);
    for (const [P] of people) P.ready = P.known = false;
    this.lay(set, next.rules);
    for (const [P, { id, name, skin, god }] of people) this.seat(P, { id, name, skin, god });
    this.balance();
    this.restart();
    for (const [P] of people) this.greet(P);
  }

  /* ----------------------------------------------------- Was Spieler schicken */
  // Nimmt einen neuen Zustand in den Verlauf auf und gibt ihn zurück. In f steht er erst nach place().
  onState(P, { head, p }, time) {
    if (P.seq !== null && newer(head.seq, P.seq) <= 0) return null;
    P.seq = head.seq; P.seqT = time;
    const back = newer(this.seq, head.ack); // so viele Frames alt ist die Quittung
    if (head.ackAge < 8000 && back >= 0 && back < 256) {
      const rtt = Math.max(0, time - this.sentAt[head.ack & 255] - head.ackAge);
      if (rtt < 5000) P.ping += (rtt - P.ping) * (P.ping ? 0.1 : 1);
      P.acks = [head.ack & 255, ...P.acks.slice(0, 1)];
    }
    if (!p || !P.id) return null;
    const { W } = P;
    if (p.life !== W.life || p.t < time - 5000) return null; // gehört noch zum letzten Leben oder ist uralt
    if (p.slot > 4 || PLACE.some((k) => Math.abs(p[k]) > 2000)) throw new Error('unmöglich');
    p.t = bound(p.t, W.spawnAt, time + SLACK);
    const q = W.last ?? { x: W.f.s.x, y: W.f.s.y, z: W.f.s.z, t: W.spawnAt };
    if (p.y > this.top || ((p.t > q.t || !W.last) && Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z) > FAST * (p.t - q.t) + LEAP)) { this.far++; return null; } // was älter ist, fällt gleich sowieso weg
    P.here = p;
    if (!W.f.alive || !W.track.push(p)) return null;
    P.body = time; // erst hier: Was niemand zu sehen bekommt, hält auch niemanden auf dem Feld
    W.last = p;
    // Bewegt hat sich nur, wer es selbst war. Startplätze und Stöße zählen nicht, sonst bleibt ein verlassener Rechner für immer drin.
    const far = Math.abs(p.x - P.mx) + Math.abs(p.z - P.mz) + Math.abs(p.yaw - P.turn) > 0.5;
    if (far && time > P.shoved) P.moved = time;
    if (far || time <= P.shoved) { P.mx = p.x; P.mz = p.z; P.turn = p.yaw; }
    return p;
  }

  place(P, p) {
    const { W } = P, { f } = W, { G } = this;
    if (!f.alive || W.last !== p) return; // in den Ereignissen davor gestorben oder neu gestartet
    toFighter(f, p, p.t / 1000);
    if (G.mode.potatoes) this.touch(P, p);
    if (!G.lost(f.s)) return;
    // Ins Wasser gefallen. Wer dich gerade noch getroffen hat, bekommt den Punkt.
    const by = f.hitBy && G.time - (f.hitByT ?? -99) < 5 ? f.hitBy : null;
    this.bus.emit('splash', { id: P.id, x: f.s.x, y: this.map.killY, z: f.s.z });
    if (G.match.phase === 'play') G.die(f, by, -1, false, {}); else G.spawn(f);
  }

  // Kartoffel weitergeben: Der Träger sieht die anderen ein Stück in der Vergangenheit und läuft ihnen auf dem Match deshalb hinterher.
  // Also zählt auch, wen er in seinem Bild berührt hat, auf dem ganzen Weg seit dem letzten Zustand. Welches Bild er da hatte, sagt seine Quittung.
  touch(P, p) {
    const { G } = this, Q = G.mode.potatoes.find((q) => q.by === P.id), { f, track } = P.W, a = {}, b = {};
    if (!Q || G.match.phase !== 'play' || G.time - Q.got <= POTATO.hold) return;
    for (const T of this.who.values()) {
      const seen = T.sent[P.acks[0]];
      if (T === P.W || !T.f.alive || !(seen >= T.spawnAt && seen > p.t - REWIND)) continue;
      for (let t = p.t; t > p.t - 1000 / SEND; t -= TICK) {
        track.at(t, a); T.track.at(seen + t - p.t, b);
        if (Math.hypot(b.x - a.x, b.z - a.z) >= POTATO.reach || b.y >= a.y + f.s.h + 0.3 || b.y + T.f.s.h + 0.3 <= a.y) continue;
        G.authority(T.f, { from: P.id, slot: 4 }); // ob er sie nehmen muss, entscheidet js/modes.js wie bei einem Treffer mit der Zange
        break;
      }
      if (Q.by !== P.id) { this.rush = true; return; }
    }
  }

  onHit(P, d, time) {
    const { G } = this, { W } = P, h = clean.hit(d), at = when(d.at, time), T = this.who.get(h.to), blind = this.sentAt[P.acks[0]] <= (W.f.alive ? W.had[h.slot] : W.deadAt);
    P.push = null;
    if (h.to === 'me' || T === W) { // nur die eigene Rakete trifft auch einen selbst
      if (logic.WEAPONS[h.slot].rocket && h.dmg >= 1 && h.dmg <= 45 && spend(P.rate, h.slot, at, P.id)) this.bus.emit('hit', { ...h, from: P.id, to: P.id, head: false, dist: 0, tags: ['self'], at });
      return;
    }
    const why = G.match.phase !== 'play' ? 'over' : judge(h, {
      S: W, T, from: P.here ?? W.track.at(at), at, seen: +d.t, knew: T ? P.acks.map((a) => T.sent[a]).filter((t) => t >= T.spawnAt) : [], time, blind, rate: P.rate, world: this.world,
    }) || (G.time < T.f.protect ? 'safe' : '');
    this.verdicts[why || 'ok'] = (this.verdicts[why || 'ok'] ?? 0) + 1;
    if (why) return;
    P.push = h.to; this.rush = true;
    W.f.s.time = at / 1000; // so spät war es beim Schützen, davon hängen die Zusatzpunkte ab
    this.bus.emit('hit', { from: P.id, ...h, at });
  }

  /* --------------------------------------------------------------- Ausgang */
  // late: d steht erst beim Abschicken fest
  send(type, d, except, late = false) {
    const most = RELAY.has(type) ? 600 : 3000; // steht der Takt, stauen sich die Ereignisse. Auf Schritte und Schüsse kann man dann verzichten.
    const text = () => JSON.stringify([type, d], round);
    let s = null;
    for (const P of this.peers.values()) if (P.ready && P.id !== except && P.out.length < most) P.out.push((s ??= late ? { toString: text } : text()));
  }
  tell(P, type, d) { P.out.push(JSON.stringify([type, d], round)); }

  onBus(d, type) {
    if (RELAY.has(type)) return this.send(type, { ...d, at: d.at ?? this.sim }, d.n < 0 ? null : d.id); // n = -1 ist der Knall der Kartoffel, den kennt auch der Träger noch nicht
    if (type === 'splash' || type === 'ladder' || (type === 'call' && !d.to)) return this.send(type, d);
    if (type === 'call') { const P = this.who.get(d.to).peer; if (P?.ready && !this.G.twist) this.tell(P, type, d); return; } // die Sonderschicht läuft auch beim Spieler selbst, siehe shift() in client/game.js
    if (type === 'parcel') {
      this.send(type, d.what === 'deliver' ? { ...d, s: [this.tally(this.G.byId.get(d.id))] } : d);
      if (d.what === 'burst') this.fling(d, (x, z, far, f) => (f.id === d.id ? [0, 13, 0] : far < 6 && [x * 9, 7, z * 9]));
      return;
    }
    if (type === 'potato') {
      this.mail(this.time); // Wer sie bekommt, hat sie wie offline schon, wenn das Ereignis kommt
      if (d.what !== 'boom') return this.send(type, d);
      const alive = [...this.who.values()].filter((W) => W.f.alive), s = () => alive.map((W) => this.tally(W.f)); // die Punkte fürs Überleben gibt es erst gleich danach
      this.send(type, { ...d, get s() { return s(); } }, null, true);
      return this.fling(d, (x, z, far) => { const q = 1 - 0.5 * far / POTATO.blast; return far < POTATO.blast && [x * 14 * q, 9 * q, z * 14 * q]; });
    }
    if (type === 'hurt') { const { head, slot, dist, tags, dx, dy, dz, at } = this.hit; return this.send(type, { ...d, head, slot, dist, tags, dx, dy, dz, at: at ?? this.sim }); }
    if (type === 'hit') { if (this.G.mode.potatoes) this.send(type, { ...d, at: d.at ?? this.sim }, d.from); return; } // Bei der Kartoffel tut die Zange nicht weh, also kommt kein hurt. Zu sehen ist der Treffer trotzdem.
    if (type === 'push') {
      const P = this.who.get(d.to)?.peer, { f } = P?.W ?? {};
      if (f?.alive && this.G.time >= f.protect) { P.shoved = this.time + 2000; P.out.push(JSON.stringify(['push', d], round)); }
      return;
    }
    if (type === 'spawn') {
      const W = this.who.get(d.id), { f, peer } = W;
      W.life = (W.life + 1) & 255; W.last = null; W.track.clear(); W.spawnAt = this.sim;
      if (peer) { peer.shoved = this.time + 1000; f.s.time = f.s.leftT = f.s.hookReady = this.sim / 1000; f.s.landT = f.s.time - 1; } // bei Menschen ist das die Matchzeit
      this.send('spawn', { ...d, yaw: f.yaw, life: W.life, at: this.sim });
    }
    if (type === 'kill') {
      const W = this.who.get(d.to), both = [W, this.who.get(d.from)].filter(Boolean), s = () => both.map((o) => this.tally(o.f));
      W.deadAt = this.time;
      // Die Waffenleiter rechnet erst gleich danach ab: Punkte und Stufen gelten so, wie sie beim Abschicken sind, und bis eben durfte er noch die alte Waffe haben
      for (const { f, had } of both) for (const slot of f.allow ?? []) had[slot] = this.time;
      this.send('kill', { ...d, at: this.sim, get s() { return s(); } }, null, !!this.G.mode.scored);
    }
    if (type === 'match' && !this.mute) {
      this.send('match', { ...d, at: this.sim, winner: this.winner });
      if (d.phase !== 'end' || !this.o.polls || this.poll?.jump) return;
      this.poll = { until: this.G.time + POLL, next: null };
      for (const P of this.peers.values()) P.vote = {};
      this.polled();
    }
  }
  // Platzt das Paket oder geht die Kartoffel hoch, wirft js/modes.js nur die Bots. Menschen rechnen ihre Bewegung selbst, sie bekommen denselben Stoß von hier.
  // shove(Richtung x, z, Abstand, wen) gibt den Stoß zurück oder nichts
  fling({ x, y, z }, shove) {
    for (const { f, peer } of this.who.values()) {
      if (!peer || !f.alive) continue;
      const dx = f.s.x - x, dz = f.s.z - z, d = Math.hypot(dx, dz, f.s.y + 0.9 - y), v = shove(dx / (d || 1), dz / (d || 1), d, f);
      if (!v) continue;
      peer.shoved = this.time + 2000;
      this.tell(peer, 'push', { from: null, to: f.id, x: v[0], y: v[1], z: v[2] });
    }
  }

  /* ------------------------------------------------------------------ Takt */
  // Etwa 60 mal pro Sekunde rufen. now ist irgendeine Uhr in ms, die nie rückwärts läuft.
  tick(now) {
    const time = this.at(now);
    while (this.sim + TICK <= time) this.step();
    if (time >= this.syncAt) { this.syncAt = time + 1000; this.everySecond(time); }
    this.flush(time);
  }

  step() {
    const { G } = this, { rules } = G, sick = (e) => { if (!this.ill++) console.error('Match:', e); };
    let inputs = null;
    this.sim += TICK;
    // Ein Fehler in der KI soll niemanden rauswerfen: Bots stehen dann still, für die Menschen geht es weiter
    try { inputs = this.bots.update(M.tick, G.fighters, G.time); } catch (e) { sick(e); }
    try { G.tick(M.tick, inputs ?? new Map()); } catch (e) { sick(e); }
    for (const f of G.fighters) {
      if (f.kind === 'bot') f.view.eye = (f.s.h < M.tall ? M.eyeLow : M.eye) * (f.twist?.size ?? 1);
      else if (f.alive && f.hp < rules.hp && G.time - f.hitT > rules.regenWait) f.hp = Math.min(rules.hp, f.hp + rules.regen * M.tick);
    }
    if (G.match.phase === 'end' || this.poll?.jump) this.rest();
  }

  everySecond(time) {
    if (this.ill > 60) { for (const id of this.bots.fill(0).removed) this.drop(id); this.balance(); } // geht seit einer halben Sekunde schief: neue Bots
    this.ill = 0;
    this.crown();
    for (const P of [...this.peers.values()]) {
      P.bad = Math.max(0, P.bad - 5);
      if (!P.id ? time - P.since > HELLO : time - P.heard > DEAD) { this.kick(P, 'timeout'); continue; }
      if (time - P.moved > IDLE) { this.kick(P, 'idle'); continue; }
      if (P.wish) this.rename(P);
      // Tab im Hintergrund oder Leitung weg: nicht als Zielscheibe stehen lassen
      if (P.W?.f.alive && time - P.body > HIDE) { P.W.f.alive = false; P.W.f.deadT = this.G.time; this.lose(P.W.f); this.send('hide', { id: P.id }); }
    }
    this.send('sync', { ...this.clock(), winner: this.winner, post: this.post, potatoes: this.potatoes, list: [...this.who.values()].map((W) => [...this.tally(W.f), Math.round(W.peer?.ping ?? 0)]) });
  }

  // Paket und Ring oder die Kartoffeln gehen raus, sobald sich daran etwas ändert, und ein Paket beim Fallen 20 mal pro Sekunde
  mail(time) {
    const { post, potatoes } = this, { phase } = this.G.match;
    if (!post && !potatoes) return;
    const key = `${post ? [post.state, post.by, post.rest] : potatoes.list.map((P) => [P.by, P.from, P.last, P.prey]).join(' ')} ${phase}`, falls = post?.state === 'free' && !post.rest && phase === 'play';
    if (key === this.mailed && !(falls && time - this.mailAt > 45)) return;
    this.mailed = key; this.mailAt = time;
    if (post) this.send('post', post); else this.send('potatoes', potatoes);
  }

  flush(time) {
    this.rush = false;
    if (!this.peers.size) return;
    this.mail(time);
    const list = [], seq = (this.seq = (this.seq + 1) & 65535);
    for (const W of this.who.values()) {
      const { f } = W;
      if (!f.alive) continue;
      let p = W.last;
      if (!W.peer) W.track.push(p = fromFighter(f, this.sim, W.life));
      if (!p) continue; // gerade erst gestartet, noch kein eigener Zustand da
      p.idx = W.idx; p.hp = f.hp;
      p.flags = (p.flags & ~(FLAG.safe | FLAG.away)) | FLAG.alive | (f.god || this.G.time < f.protect ? FLAG.safe : 0);
      W.sent[seq & 255] = p.t;
      list.push(p);
    }
    const all = packAll({ seq, time, ack: 0, ackAge: 0 }, list);
    this.sentAt[seq & 255] = time;
    for (const P of [...this.peers.values()]) {
      if (!P.id) continue;
      if (P.out.length >= 3000) { this.kick(P, 'lost'); continue; } // hat zu viel verpasst, neu verbinden ist sauberer
      const events = P.out.length ? `[${P.out.join(',')}]` : null;
      P.out.length = 0;
      try { P.conn.send(stamp(all, P.seq ?? 0, P.seq === null ? 8191 : time - P.seqT), events); } catch { this.kick(P, 'lost'); }
    }
  }
}

// Zwischen zwei Zuständen liegen bis zu 33 ms. Die Ereignisse sagen auf den Tick genau, was da passiert ist, und davon hängen die Zusatzpunkte ab.
function act(s, { what, v, speed, at }) {
  const t = at / 1000, now = Math.hypot(s.vx, s.vz);
  if (now > 0.1) { s.vx *= speed / now; s.vz *= speed / now; } else s.vx = speed;
  if (what === 'land') { s.ground = true; s.landT = t; s.run = null; }
  if (what === 'slide') s.sliding = true;
  if (what === 'skim') s.skimT = t;
  if (((what === 'jump' || what === 'perfect') && !s.hook) || what === 'skim' || (what === 'pad' && !v)) { s.ground = s.sliding = false; s.leftT = t; }
  if (what === 'walljump') { s.jumpWallT = t; s.run = null; }
  if (what === 'wallrun') s.run ??= { x: 0, z: 0, side: v, t };
  if (what === 'wallrunEnd') s.run = null;
  if (what === 'hook') s.hook ??= { ...v, t, len: 0 };
  if (what === 'unhook') s.hook = null;
  if (what === 'surf') { s.surf = M.surfMin + 0.01; s.surfT = t; }
  // Ein Absprung von der Schräge zählt wie in js/move.js als Walljump. Sonst war die letzte Berührung kurz vorher.
  if (what === 'surfEnd') { s.surf = 0; s.surfT = s.jumpWallT === t ? -9 : t - (s.ground ? 0 : 0.06); }
}
