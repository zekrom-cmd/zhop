// Das Spiel aus Sicht eines Mitspielers. Gleiche Oberfläche wie createGame, dazu online = true.
// Die eigene Bewegung und die eigenen Schüsse rechnet der Browser wie offline, ohne auf den Server zu warten.
// Leben, Tod, Punkte, Rundenzeit und alle anderen Kämpfer kommen vom Match. Der eigene Kämpfer heißt hier immer 'me'.
import { newFlow, trick } from '../../../js/flow.js';
import { createGame } from '../../../js/game.js';
import { LADDER } from '../../../js/modes.js';
import { M, newState, push } from '../../../js/move.js';
import { FLAG, fromFighter, toFighter } from '../shared/proto.js';
import { Track } from '../shared/track.js';
import { Delay } from './clock.js';

const TICK = M.tick * 1000;
const OWN = new Set(['move', 'shot', 'boom', 'swing', 'reload', 'switch', 'dry', 'sticker']); // gehen an alle anderen
const WAIT = 400;               // ms: länger hebt sich kein Ereignis auf
const FADE = 35, TURN = 45;     // ms: so weich laufen Fehler bei Ort und Blick aus
export const LOOK = 20;         // ms: So viel später kommt die Blickrichtung. Eine Maus kann niemand vorausraten, und 20 ms sieht man beim Drehen nicht, ein Ruckeln schon.
const TRUST = 100, SOFT = 50;   // ms: So weit wird geraten. Danach bremst seine Zeit und steht nach TRUST + SOFT, statt ihn auf Verdacht weiterfliegen zu lassen.
const LONG = 60;                // ms: so lange Geratenes ist beim Tempo falsch, da wird auch das weich angeglichen
const LAG = 400;                // ms: So viel Rückstand wird nach einem Aussetzer aufgeholt, bei mehr springt seine Zeit nach vorn
const FAR = 3;                  // m: Noch größere Fehler springen. Muss unter dem bleiben, was das Match einem Treffer durchgehen lässt (LOOSE in server/judge.js).
const KINK = 2.5;               // m/s in einem Tick: Absprung, Landung, Aufprall oder Stoß
const TAU = Math.PI * 2;
const bound = (x, a, b) => (x < a ? a : x > b ? b : x);
const wrap = (a) => a - TAU * Math.round(a / TAU);

export function createNetGame({ client, map, world, weapons, bus, rng = Math.random }) {
  // Ertrinken entscheidet das Match, deshalb kennt das Spiel hier kein Wasser und keinen Rand
  const G = createGame({ map: { ...map, killY: -1e9, min: null, course: null }, world, bus, weapons, rules: client.welcome.mode, rng });
  for (const k of ['tags', 'scored', 'died', ...(G.mode.apply ? [] : ['tick'])]) delete G.mode[k]; // die Regeln der Spielart entscheidet auch das Match, hier bleibt nur, was man davon sieht. Und bei der Sonderschicht alles, was der Spieler selbst rechnet.
  const base = { tick: G.tick, smooth: G.smooth, spawn: G.spawn, dispose: G.dispose };
  const others = new Map(), byIdx = new Map(), tmp = {}, mine = {};
  let me = null, myId = null, myIdx = -1, life = 0, news = true, away = false; // away: Das Match hat uns vom Feld genommen (Tab im Hintergrund)
  let past = false;             // Der Raum ist schon auf der nächsten Karte, hier steht nur noch das alte Bild, bis sie geladen ist
  let phys = 0;                 // Matchzeit (ms) des eigenen Körpers: zählt Ticks und wird sanft an die Uhr gezogen
  let last = null, endAt = 0, askedT = -1e9;
  let boxT = 0, popT = 0;       // Matchzeit, bis zu der das Paket gerechnet ist, und wann es platzt
  let vx = 0, vy = 0, vz = 0, step = 0, kink = false, kinkT = 0; // eigenes Tempo nach dem letzten Tick. Knicke in der Bahn kann niemand raten, die gehen sofort raus

  G.map = map;
  G.online = true;
  G.authority = () => false;

  const local = (id) => (id === myId ? 'me' : id ?? null);
  const find = (id) => (id === myId ? me : G.byId.get(id));
  const named = (d) => { const o = { ...d }; for (const k of ['id', 'from', 'to']) if (k in o) o[k] = local(o[k]); delete o.at; return o; };
  function tally([id, score, kills, deaths, streak, best, more, ping]) {
    const f = find(id);
    if (!f) return;
    f.score = score; f.kills = kills; f.deaths = deaths; f.streak = streak; f.best = best;
    if (G.mode.id === 'leiter') climb(f, more); else if (G.mode.id === 'paket') f.parcels = more;
    if (ping !== undefined && !f.bot) f.ping = ping;
  }
  // Neue Stufe der Waffenleiter, wie set() in js/modes.js. Wer lebt, wechselt die Waffe mit dem nächsten Tick von selbst.
  function climb(f, to) {
    if (f.step === to) return;
    f.step = to; f.allow = [...new Set([LADDER.steps[to], LADDER.steps.at(-1)])];
    if (!f.alive) f.slot = f.allow[0];
  }
  function setClock({ at, left, phase, winner }) { endAt = at + left * 1000; G.match.left = left; G.match.winner = local(winner); if (phase !== G.match.phase) { G.match.phase = phase; G.match.endT = G.time; } }

  /* ------------------------------------------------------ Die anderen */
  function enter(c, at) {
    if (others.has(c.id)) remove(others.get(c.id));
    const f = G.add({ id: c.id, name: c.name, kind: 'net', skin: c.skin, bot: c.bot });
    // nt: gezeigte Zeit, ahead: wie weit geraten, seen: Ankunft der letzten Probe. ex..ez, ew, ep: Abweichung nach falsch Geratenem, sx..sz: Tempo, mit dem sie sich ändert. py: Höhe ohne Abweichung
    const W = { id: c.id, f, idx: c.idx, life: c.life, track: new Track(world), delay: new Delay(), nt: null, ahead: 0, seen: 0, fresh: false, ex: 0, ey: 0, ez: 0, sx: 0, sy: 0, sz: 0, ew: 0, ep: 0, py: 0, queue: [] };
    f.yaw = c.yaw;
    others.set(c.id, W); byIdx.set(c.idx, W);
    tally(c.s);
    f.slot = c.slot;
    if (c.alive) { f.s = newState(c.x, c.y, c.z); f.alive = true; f.hp = c.hp; appear(W, c, at); }
    return W;
  }
  function remove(W) { G.remove(W.id); others.delete(W.id); if (byIdx.get(W.idx) === W) byIdx.delete(W.idx); }

  // Neues Leben: Der Verlauf fängt am Startpunkt an, bis die ersten echten Bilder da sind
  function appear(W, d, at) {
    const { f } = W;
    W.life = d.life; W.nt = null; W.ahead = W.seen = 0; W.fresh = false; W.ex = W.ey = W.ez = W.sx = W.sy = W.sz = W.ew = W.ep = 0;
    W.delay.now = W.delay.goal; // hier sieht niemand, wenn seine Zeit springt
    W.track.clear();
    W.track.push({ t: at, life: d.life, x: d.x, y: d.y, z: d.z, vx: 0, vy: 0, vz: 0, yaw: d.yaw, pitch: 0, flags: FLAG.alive | FLAG.ground | FLAG.safe, slot: f.slot, ads: 0, hx: 0, hy: 0, hz: 0, nx: 0, ny: 0, nz: 0, hp: f.hp });
    Object.assign(f.view, { x: d.x, y: d.y, z: d.z, vx: 0, vy: 0, vz: 0, h: M.tall, eye: M.eye });
    f.nt = at; f.muzzle = null;
  }

  const play = ([type, d]) => bus.emit(type, d);
  // Viel länger gewartet hat etwas nur, wenn niemand zeichnet (Tab im Hintergrund). Dann soll nicht alles auf einmal knallen.
  const flush = (W) => { while (W?.queue.length) { const q = W.queue.shift(); if (client.clock.now() < q.until + WAIT) play(q.e); } };
  // Was andere tun, wird gezeigt, wenn ihr Bild so weit ist. Die Reihenfolge bleibt, auch wenn etwas Späteres schon dran wäre.
  function later(id, at, type, d) {
    const W = others.get(id);
    if (!W || !W.f.alive || W.nt === null || (!W.queue.length && W.nt >= at)) return play([type, d]);
    if (W.queue.length > 99) W.queue.shift(); // in einem Tab im Hintergrund zeichnet niemand, da staut es sich
    W.queue.push({ at, until: client.clock.now() + WAIT, e: [type, d] });
  }

  function draw(W, t, dt) {
    const { f, track, delay } = W;
    if (f.alive) {
      const s = f.s, v = f.view, known = track.last.t, over = W.nt === null ? 0 : W.nt - known - TRUST, lag = W.fresh ? delay.now - Math.max(delay.goal, t - known) : 0;
      if (over > 0) delay.now += dt * Math.min(1, over / SOFT); // nichts Neues: Seine Zeit bremst
      else if (lag > LAG) delay.now -= lag;
      else delay.step(dt);
      let nt = t - delay.now;
      const way = W.nt === null ? 0 : nt > W.nt || W.nt - t > LAG ? nt - W.nt : 0;
      if (W.nt !== null) nt = W.nt + way; // Seine Zeit läuft nie rückwärts, höchstens springt die Uhr
      if (Math.abs(way) > LAG) {
        W.ex = W.ey = W.ez = W.sx = W.sy = W.sz = W.ew = W.ep = W.ahead = 0;
        while (W.queue.length && W.queue[0].at < nt - LAG) W.queue.shift(); // lange vorbei, auch das soll nicht auf einmal knallen
      }
      if (W.fresh && W.ahead > 0) {
        // Zuletzt war geraten, jetzt wissen wir es besser: vom gezeigten Ort weich herüberziehen
        const q = track.look(W.nt - LOOK, track.at(W.nt, tmp, world));
        if (W.ahead > LONG) { W.sx += s.vx - q.vx; W.sy += s.vy - q.vy; W.sz += s.vz - q.vz; }
        W.ex = s.x - q.x; W.ey = s.y - q.y; W.ez = s.z - q.z; W.ew = wrap(f.yaw - q.yaw); W.ep = f.pitch - q.pitch; W.py = q.y;
        if (W.ex * W.ex + W.ey * W.ey + W.ez * W.ez > FAR * FAR) W.ex = W.ey = W.ez = W.sx = W.sy = W.sz = 0;
      }
      W.fresh = false;
      const p = track.look(nt - LOOK, track.at(nt, tmp, world));
      const lift = p.y - W.py - p.vy * way / 1000;
      // Stufe: War sie zu früh geraten, steht er schon oben (oder unten). Dann darf sie jetzt nicht noch einmal dazukommen.
      if (W.ey * lift > 0 && Math.abs(lift) > way * 0.003) W.ey -= Math.sign(lift) * Math.min(Math.abs(lift), Math.abs(W.ey));
      ease(W, p, dt, way);
      W.nt = f.nt = nt; W.ahead = p.ahead; W.py = p.y;
      p.x += W.ex; p.y += W.ey; p.z += W.ez; p.yaw = wrap(p.yaw + W.ew); p.pitch += W.ep;
      const level = f.flow.level;
      toFighter(f, p, nt / 1000);
      if (f.flow.level !== level) bus.emit('flow', { id: f.id, level: f.flow.level, up: f.flow.level > level });
      f.top = Math.max(f.top, Math.hypot(s.vx, s.vz));
      if (!(p.flags & FLAG.safe)) f.protect = 0;
      const m = f.muzzle; // stammt noch vom Bild davor, ein Schuss soll aber da herauskommen, wo die Waffe jetzt ist
      if (m) { m.x += s.x - v.x; m.y += s.y - v.y; m.z += s.z - v.z; }
      v.x = s.x; v.y = s.y; v.z = s.z; v.vx = s.vx; v.vy = s.vy; v.vz = s.vz; v.h = s.h; v.eye = (s.h < M.tall ? M.eyeLow : M.eye) * (f.twist?.size ?? 1);
    }
    while (W.queue.length && (!f.alive || W.queue[0].at <= W.nt || t > W.queue[0].until)) play(W.queue.shift().e);
  }
  // Abweichung auslaufen lassen wie eine gedämpfte Feder: Sie fängt sanft an und schwingt nicht nach. Waren wir zu weit vorn, wird er nur langsamer, nie rückwärts gezogen.
  function ease(W, p, dt, way) {
    if (!dt) return;
    const w = 1 / FADE, q = Math.exp(-w * dt), h = dt / 1000, v = Math.hypot(p.vx, p.vy, p.vz), k = 1000 * w;
    const cx = W.sx + k * W.ex, cy = W.sy + k * W.ey, cz = W.sz + k * W.ez;
    let x = (W.ex + cx * h) * q - W.ex, y = (W.ey + cy * h) * q - W.ey, z = (W.ez + cz * h) * q - W.ez;
    W.sx = (W.sx - k * cx * h) * q; W.sy = (W.sy - k * cy * h) * q; W.sz = (W.sz - k * cz * h) * q;
    if (v > 1) {
      const back = (x * p.vx + y * p.vy + z * p.vz) / v + v * way * 0.0006;
      if (back < 0) { x -= p.vx / v * back; y -= p.vy / v * back; z -= p.vz / v * back; W.sx = x / h; W.sy = y / h; W.sz = z / h; }
    }
    W.ex += x; W.ey += y; W.ez += z;
    const r = Math.exp(-dt / TURN);
    W.ew *= r; W.ep *= r;
  }

  /* ------------------------------------------ Paket und Ring, Kartoffeln */
  // Beide Objekte bleiben dieselben, andere halten sie fest
  function post({ at, by, goal, ...d }) { Object.assign(G.mode.parcel, d, { by: local(by) }); Object.assign(G.mode.goal, goal); boxT = at; popT = at + d.left * 1000; }
  // Genauso die Liste der Kartoffeln. popT: wann diese hier hochgeht
  function potatoes({ at, list }) {
    const L = G.mode.potatoes, had = burns();
    L.length = Math.min(L.length, list.length);
    list.forEach((d, i) => Object.assign(L[i] ??= { x: 0, y: 0, z: 0 }, d, { by: local(d.by), from: local(d.from), last: local(d.last), prey: local(d.prey), popT: at + d.left * 1000 }));
    if (had && !burns()) me.s.speedMul = 1; // den Rest setzt die Waffenlogik
  }
  const burns = () => G.mode.potatoes?.some((P) => P.by === 'me');
  // Zwischen zwei Meldungen: Was jemand trägt, sitzt an ihm, so wie er im Bild ist, und ein loses Paket fällt weiter. Was daraus wird, sagt das Match.
  function carry(t) {
    const { parcel: P, potatoes: L } = G.mode;
    if (G.match.phase !== 'play') return; // nach Schluss steht alles still
    for (const p of L ?? []) if (p.by) { sit(p); p.left = Math.max(0, (p.popT - t) / 1000); }
    if (!P) return;
    sit(P);
    for (; P.state === 'free' && !P.rest && boxT + TICK <= t; boxT += TICK) fall(P);
    if (P.hot && P.state !== 'wait') P.left = Math.max(0, (popT - t) / 1000);
  }
  function sit(P) { const v = P.by && G.byId.get(P.by)?.view; if (v) { P.x = v.x; P.y = v.y + 1.05; P.z = v.z; } }
  // Ein Tick wie fall() in js/modes.js
  function fall(P) {
    P.vy -= 24 * M.tick;
    const v = Math.hypot(P.vx, P.vy, P.vz), len = v * M.tick;
    if (v < 1e-3) return;
    const H = world.ray(P.x, P.y, P.z, P.vx / v, P.vy / v, P.vz / v, len + 0.25, true), hit = H.brush && H.t < len + 0.25, k = hit ? Math.max(0, H.t - 0.25) / v : M.tick;
    P.x += P.vx * k; P.y += P.vy * k; P.z += P.vz * k;
    if (!hit) return;
    const n = P.vx * H.nx + P.vy * H.ny + P.vz * H.nz;
    P.vx = (P.vx - n * H.nx * 1.35) * 0.6; P.vy = (P.vy - n * H.ny * 1.35) * 0.6; P.vz = (P.vz - n * H.nz * 1.35) * 0.6;
    if (H.ny > 0.6 && Math.abs(n) < 2.2) { P.vx = P.vy = P.vz = 0; P.rest = true; }
  }

  // Sonderschicht: Das Match zieht die Regeln, für mich gelten sie dann wie offline. Schaden und Stöße meiner Treffer, Haken, Munition, Durst und die Ansage macht js/sonder.js hier.
  function shift(ids) { G.mode.start(); G.mode.apply(ids); G.rules.regen = 0; } // geheilt wird nur auf dem Match

  /* -------------------------------------------------- Was vom Match kommt */
  let round = 0; // Nummer der Runde, die das Spiel gerade zeigt
  const on = {
    roster(d) {
      for (const W of [...others.values()]) remove(W);
      if (d.phase !== G.match.phase || d.round !== round) news = true;
      round = d.round; G.known = true;
      setClock(d);
      for (const c of d.fighters) if (c.id === myId) { myIdx = c.idx; me.name = c.name; tally(c.s); } else enter(c, d.at);
      if (d.post) post(d.post);
      if (d.potatoes) potatoes(d.potatoes);
      // Eingestiegen, oder nach einem Abriss läuft inzwischen etwas anderes: Aufnahme, Killfeed und Endtafel müssen es wissen
      if (news) {
        news = false;
        if (d.phase === 'play') { me.top = 0; for (const k in me.stats) me.stats[k] = 0; if (me.w) me.w.rockets = []; } // Bestwerte und fliegende Raketen gehören zur alten Runde
        if (d.twist) shift(d.twist);
        bus.emit('match', { phase: d.phase, left: d.left });
      }
    },
    join(d) { if (d.id === myId) return; enter(d, client.clock.now()); bus.emit('join', { id: d.id, name: d.name, bot: !!d.bot }); },
    leave(d) {
      const W = others.get(d.id);
      if (!W) return;
      flush(W); remove(W);
      bus.emit('leave', { id: d.id, name: W.f.name, bot: !!W.f.bot });
    },
    rename({ id, name }) {
      const f = find(id);
      if (!f) return;
      const was = f.name;
      f.name = name;
      bus.emit('rename', { id: f.id, name, was });
    },
    // Abstimmung über die nächste Runde, immer der ganze Stand. Wer wofür ist: { karte: [ids] }
    votes(d) { const own = (o) => Object.fromEntries(Object.entries(o).map(([k, list]) => [k, list.map(local)])); bus.emit('votes', { ...d, map: own(d.map), rules: own(d.rules) }); },
    spawn(d) {
      if (d.id === myId) {
        away = false;
        if (d.life === life && me.alive) { me.streak = 0; return; } // beim Einstieg stehen wir schon da
        life = d.life;
        base.spawn(me, { x: d.x, y: d.y, z: d.z, yaw: d.yaw, fixed: true });
        return;
      }
      const W = others.get(d.id);
      if (!W) return;
      flush(W);
      W.f.ghost = undefined;
      base.spawn(W.f, { x: d.x, y: d.y, z: d.z, yaw: d.yaw, fixed: true });
      appear(W, d, d.at);
    },
    hurt(d) {
      const f = find(d.to), { head, slot, dist, tags, hp, dmg, x, y, z, dx, dy, dz } = d, from = local(d.from), to = local(d.to);
      if (!f) return;
      if (to === 'me') { if (from !== 'me') flush(others.get(d.from)); f.hp = hp; } // erst der Schuss, dann der Schmerz
      f.hitT = G.time;
      if (from !== to) { f.hitBy = from; f.hitByT = G.time; }
      const say = (type, e) => (to === 'me' || from === 'me' ? play([type, e]) : later(d.from, d.at, type, e));
      if (from !== 'me') say('hit', { from, to, dmg, head, slot, x, y, z, dx, dy, dz, dist, tags });
      say('hurt', { from, to, dmg, hp, x, y, z });
    },
    // Ein Treffer, der nicht wehtut: mit der Zange bei der Kartoffel
    hit(d) { if (d.to === myId) { flush(others.get(d.from)); bus.emit('hit', named(d)); } else later(d.from, d.at, 'hit', named(d)); },
    kill(d) {
      const f = find(d.to);
      flush(others.get(d.from)); flush(others.get(d.to));
      if (!f) return;
      f.alive = false; f.hp = 0; f.deadT = G.time;
      for (const t of d.s) tally(t);
      const { s, ...e } = named(d);
      if (e.from) f.hitBy = e.from; // dahin schaut die Todeskamera. Bei der Kartoffel gab es davor kein hurt
      if (e.from === 'me') {
        trick(me.flow, 'kill');
        if (!me.s.hook) me.s.hookReady = Math.min(me.s.hookReady, me.s.time); // Kill lädt den Haken
      }
      bus.emit('kill', e);
      f.streak = 0;
      if (f.flow.level) bus.emit('flow', { id: f.id, level: 0, up: false });
      f.flow = newFlow();
    },
    splash(d) { bus.emit('splash', named(d)); },
    push(d) { if (d.from) bus.emit('push', named(d)); else push(me.s, d.x, d.y, d.z); }, // ohne from: das Paket ist geplatzt oder die Kartoffel hochgegangen, das wirft wie offline auch den hoch, der noch geschützt ist
    ladder(d) { bus.emit('ladder', named(d)); },
    call(d) { bus.emit('call', named(d)); },
    // Was der Admin eingestellt hat, immer der ganze Stand: { rules, boss, fill, level, god: [ids] }. Ohne Admin (offene Runde) kommt es nie.
    admin(d) {
      G.law.set(d.rules);
      client.welcome.level = d.level; // so schwer sind die Bots jetzt, das wollen die Stempel wissen
      for (const f of G.fighters) f.god = d.god.includes(f === me ? myId : f.id);
      G.admin = { ...d, boss: local(d.boss), god: d.god.map(local) };
      bus.emit('admin', G.admin);
    },
    parcel({ s, ...d }) {
      const e = named(d);
      s?.forEach(tally);
      if (d.what === 'grab') find(d.id).protect = 0;
      if (d.what === 'deliver' && e.id === 'me') trick(me.flow, 'kill');
      bus.emit('parcel', e);
    },
    post,
    potato({ s, ...d }) {
      const e = named(d);
      s?.forEach(tally);
      if (d.what === 'get' || d.what === 'pass') find(d.to).protect = 0;
      if (d.what === 'pass' && e.from === 'me') trick(me.flow, 'kill');
      bus.emit('potato', e);
    },
    potatoes,
    // Das Match hat uns vom Feld genommen, weil nichts mehr kam (Tab im Hintergrund). Sobald wieder gezeichnet wird, geht es weiter.
    // Wir selbst bleiben im Bild einfach stehen, bis der neue Startplatz da ist. Bei den anderen verschwindet die Figur, und als ghost zerplatzt sie dabei nicht.
    hide(d) { const f = find(d.id); if (!f) return; if (f === me) { away = true; return; } f.ghost = 0; f.alive = false; f.deadT = G.time - 10; },
    match(d) {
      for (const W of others.values()) flush(W);
      G.match = { phase: d.phase, left: d.left, first: false, endT: G.time, winner: local(d.winner) };
      endAt = d.at + d.left * 1000;
      if (d.phase === 'play') for (const f of G.fighters) {
        f.score = f.kills = f.deaths = f.streak = f.best = f.top = 0; f.deadT = -99;
        if (f === me && globalThis.document?.hidden) away = true; else f.alive = false;
        if (f !== me) f.ghost = 0; // wer nicht mit anfängt (Tab im Hintergrund), verschwindet wie bei hide
        f.stats = Object.fromEntries(Object.keys(f.stats).map((k) => [k, 0]));
        if (f.w) f.w.rockets = []; // sonst schlägt eine Rakete aus der letzten Runde in der neuen ein
        G.mode.join?.(f);
      }
      if (d.phase === 'play') round++;
      if (d.twist) shift(d.twist);
      bus.emit('match', { phase: d.phase, left: d.left });
    },
    sync(d) { setClock({ ...d, phase: G.match.phase }); for (const t of d.list) tally(t); if (d.post) post(d.post); if (d.potatoes) potatoes(d.potatoes); G.onsync?.(); },
  };
  function event(type, d) {
    if (on[type]) return on[type](d);
    if (!OWN.has(type)) return;
    if (others.has(d.id)) later(d.id, d.at, type, named(d)); else if (d.id === myId) bus.emit(type, named(d)); // von mir selbst kommt nur der Knall zurück, wenn mir die Kartoffel hochgeht
  }
  function state(list) {
    const t = client.clock.ready ? client.clock.now() : null;
    for (const p of list) {
      if (p.idx === myIdx) { if (p.life === life && me.alive) me.hp = p.hp; continue; }
      const W = byIdx.get(p.idx);
      if (!W || p.life !== W.life || !W.f.alive) continue;
      const old = W.track.last?.t;
      W.f.hp = p.hp;
      if (!W.track.push(p)) continue;
      W.fresh = true;
      if (t === null) continue;
      if (W.seen) W.delay.add(t - old, t - W.seen, W.track.kink === null ? 0 : t - W.track.kink, t - p.t);
      W.seen = t;
    }
  }

  /* -------------------------------------------------- Was wir ans Match schicken */
  const off = bus.on('*', (d, type) => {
    if (!d || d.replay) return;
    if (type === 'hit' && d.from === 'me') {
      const { from, ...e } = d;
      client.event('hit', { ...e, t: others.get(d.to)?.nt ?? phys, at: phys }, true);
    } else if (type === 'push' && d.from === 'me' && d.to !== 'me') client.event('push', { to: d.to, x: d.x, y: d.y, z: d.z }, true);
    else if (d.id === 'me' && OWN.has(type) && !(d.n < 0)) { const { id, ...e } = d; client.event(type, { ...e, at: phys }, type === 'shot'); } // n = -1 kam vom Match
  });
  const seen = () => client.event('away', { on: !!document.hidden });
  globalThis.document?.addEventListener?.('visibilitychange', seen);

  /* ---------------------------------------------------------- Oberfläche */
  // Wiedereinstieg: main.js ruft das, wenn der Spieler klickt oder die Wartezeit um ist
  G.spawn = (f) => {
    if (f !== me || me.alive || G.time - askedT < 0.5) return;
    askedT = G.time;
    client.event('again', {}, true);
  };
  G.tick = (dt, inputs) => {
    const { left } = G.match;
    phys += dt * 1000;
    G.match.left = 1e6; // die Rundenzeit läuft auf dem Match ab, nicht hier
    base.tick(dt, inputs);
    G.match.left = left;
    if (G.match.phase === 'play' && me.alive && burns()) G.mode.boost(me, dt); // genau hier macht das offline G.mode.tick
    if (G.match.phase !== 'play' && me.allow && !me.allow.includes(me.slot)) me.slot = me.allow[0]; // wer in der Pause nach der Runde einsteigt: js/game.js wechselt die Waffe nur, solange sie läuft
    const { s } = me;
    if (Math.abs(s.vx - vx) + Math.abs(s.vy - vy) + Math.abs(s.vz - vz) > KINK || s.stepOff > 0.1 && s.stepOff > step + 0.05) kink = true;
    step = s.stepOff;
    vx = s.vx; vy = s.vy; vz = s.vz;
  };
  // Einmal pro Bild, nach den Ticks. a = Anteil des angefangenen Ticks.
  G.smooth = (a) => {
    base.smooth(a);
    if (away && G.match.phase === 'play' && G.time - askedT > 0.5) { askedT = G.time; client.event('again', {}, true); }
    client.clock.step();
    if (client.clock.ready) {
      // Die Zeit des Bildes kommt aus den Ticks. Die Uhr direkt abzulesen würde zittern, weil jedes Bild unterschiedlich lange rechnet.
      const e = client.clock.now() - a * TICK - phys, dt = last === null ? 0 : bound(phys + a * TICK - last, 0, 250);
      phys += last === null || e > 40 || e < -150 ? e : bound(e * dt / 400, -0.05 * dt, 0.05 * dt); // nach einem langen Hänger fehlt Zeit, die holen wir sofort auf
      const t = last = phys + a * TICK;
      if (client.over) endAt = t + G.match.left * 1000; // Leitung weg: Ist der Raum jetzt leer, wartet auch das Match, und enter() soll dieselbe Runde erkennen
      for (const W of others.values()) draw(W, t, dt);
      carry(t);
      if (G.match.phase === 'play') G.match.left = Math.max(0, (endAt - t) / 1000);
      if (kink && t - kinkT > 12) { client.hurry = true; kink = false; kinkT = t; }
    }
    if (!past) client.beat(me.alive && client.clock.ready ? fromFighter(me, phys, life, mine) : null);
  };
  G.dispose = () => { past = true; base.dispose(); off(); globalThis.document?.removeEventListener?.('visibilitychange', seen); if (client.onevent === event) client.onevent = client.onstate = null; };

  // Einsteigen, auch noch einmal nach einem Abriss. c.welcome ist schon da.
  G.enter = (c) => {
    const w = c.welcome;
    client = c; myId = w.id; myIdx = -1; life = 1; last = null; away = false; kinkT = 0; // hat der Server neu angefangen, fängt auch die Matchzeit wieder bei null an
    c.onevent = event; c.onstate = state; G.known = false; // ob wir schon wissen, wer alles da ist. Das kommt mit roster, kurz nach dem Einstieg
    Object.assign(G.rules, w.rules, { regen: 0 });
    for (const W of [...others.values()]) remove(W);
    me ??= G.add({ id: 'me', name: w.name, kind: 'me', skin: w.skin });
    me.name = w.name; me.skin = w.skin;
    if (w.phase !== G.match.phase || (!round && w.left > G.match.left + 2)) news = true; // sagt das Match keine Nummer, bleibt nur die Restzeit
    setClock(w);
    base.spawn(me, w.start);
    c.event('ready', {}, true);
    if (globalThis.document?.hidden) seen(); // eine neue Leitung weiß davon noch nichts
  };
  G.enter(client);
  G.delays = () => [...others.values()].map((W) => ({ id: W.id, name: W.f.name, delay: W.delay.now }));
  return G;
}
