// Ganze Runden mit echten Clients auf Kranplatz: Punkte überall gleich, ehrliche Treffer zählen. Start: node --test modules/net/test/lang/runden.test.mjs
// Dauert zu lange für npm test, deshalb ein eigener Ordner. Die Regeln einzeln prüft match.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createBus } from '../../../../js/bus.js';
import { createGame } from '../../../../js/game.js';
import { buildMap } from '../../../../js/map.js';
import { World } from '../../../../js/world.js';
import { buildNav } from '../../../bots/index.js';
import { Match } from '../../server/match.js';
import { Player } from '../lab/player.mjs';
import { Sim, drive, random, serverClock, wire } from '../lab/net.mjs';

// Der Bus verschluckt Ausnahmen und schreibt sie nur in die Konsole. Deshalb gilt hier jede Zeile dort als Fehler.
const errors = [];
console.error = (...a) => { errors.push(a.map((x) => x?.stack ?? String(x)).join(' ')); };
const check = (name, fn) => test(name, async (t) => { errors.length = 0; await fn(t); assert.deepEqual(errors, []); });

const SNIPER = 2, port = { map: buildMap() };
port.world = new World(port.map.solids, port.map.water?.y); port.nav = buildNav(port.map, port.world);

// Clients mit eigener Uhr und Bildrate, am Steuer sitzt die KI oder pilot. coarse: Uhr in 5-ms-Schritten wie auf Cloudflare.
function lab({ n = 4, net = { ms: 15, jitter: 8 }, options = {}, seed = 1, rules = {}, pilot = null, coarse = false }) {
  const sim = new Sim(seed), now = serverClock(sim, coarse), match = new Match({ ...port, code: 'LAB', rng: sim.rng, options }), P = [], refused = [], { onEvent } = match;
  match.onEvent = function (...a) { try { return onEvent.apply(this, a); } catch (e) { refused.push(`${a[1]} ${JSON.stringify(a[2])}: ${e.message}`); throw e; } }; // was echte Clients schicken, muss das Match verstehen
  const join = (i, more) => { P[i] = new Player(sim, wire(sim, () => match, net, net, now), { ...port, name: 'S' + i, off: 7000 * i - 9000, drift: (i - 2) * 1e-5, fps: [60, 144, 240, 75][i % 4], pilot: pilot?.(i), ...more }); };
  Object.assign(match.G.rules, rules);
  drive(sim, match, { now });
  for (let i = 0; i < n; i++) sim.after(200 + 300 * i, () => join(i));
  return { sim, match, P, join, refused };
}
const table = (G, me) => G.fighters.map((f) => [f.id === 'me' ? me : f.id, f.score, f.kills, f.deaths, f.streak, f.best]).sort((a, b) => (a[0] < b[0] ? -1 : 1));
// Anteil der Treffer, die der Schütze gesehen hat und die trotzdem nicht zählen. Tote und Geschützte kann er nicht treffen, und nach Schluss zählt nichts mehr.
const share = ({ ok = 0, dead = 0, safe = 0, over = 0, ...wrong }) => { const no = Object.values(wrong).reduce((a, b) => a + b, 0); return no / (ok + dead + safe + over + no); };

check('Lange Runden mit vier echten Clients und Bots: gleiche Punkte überall, ehrliche Treffer zählen', (t) => {
  for (const { name, secs, limit, ...more } of [
    { name: 'normales Netz', secs: 150, limit: 0.01, net: { ms: 15, jitter: 8 } },
    { name: 'WLAN mit Hängern, grobe Serveruhr', secs: 100, limit: 0.03, net: { ms: 25, jitter: 13, loss: 0.005, stall: [6000, 250] }, coarse: true },
  ]) {
    const { sim, match, P, join, refused } = lab({ options: { fill: 8, time: 45, end: 3, level: 'schwitzer' }, seed: 5, ...more });
    let rounds = 0, load = 0, done = 0, killT = 0;
    match.bus.on('kill', () => { killT = sim.t; });
    for (let q = 250; q <= secs * 1000; q += 250) {
      sim.run(q);
      // Einem reißt mitten in der Runde die Leitung, er kommt mit seinem Token wieder
      if (q === 20000) { const { token } = P[1].client.welcome; P[1].link.cut(); sim.after(1500, () => join(1, { token })); }
      for (const p of match.peers.values()) load = Math.max(load, p.load);
      const { phase, endT } = match.G.match, since = match.G.time - endT;
      if (phase !== 'end' || since < 1 || sim.t - killT < 500 || done === match.round) continue; // auch in der Pause ertrinkt noch jemand
      done = match.round; rounds++; // jetzt ist alles angekommen, was in der Runde passiert ist
      for (const p of P) { assert.equal(p.client.over, null); assert.equal(p.G.match.phase, 'end'); assert.deepEqual(table(p.G, p.client.welcome.id), table(match.G), `${name}: ${p.name} nach Runde ${rounds}`); }
    }
    const V = match.verdicts;
    assert.ok(rounds >= Math.floor(secs / 48)); assert.ok(V.ok > secs / 2, `${V.ok} Treffer`);
    assert.ok(share(V) < limit, `${name}: ${JSON.stringify(V)}`); assert.deepEqual(refused, []);
    assert.ok(load < 400, `Last ${load}, ab 1200 fliegt man`);
    t.diagnostic(`${name}: ${rounds} Runden, Urteile ${JSON.stringify(V)}, zu Unrecht ${(share(V) * 100).toFixed(2)} %, höchste Last ${load.toFixed(0)}`);
  }
});

// Ballert auf alles, was er sieht, und macht dabei zufällig jedes Kunststück, das es gibt
function acrobat(seed) {
  const r = random(seed), { world } = port;
  let m = {}, next = 0, tap = 0, hookT = 0, fireT = 0, slotT = 0, slot = 0;
  return (time, me, G) => {
    const { s } = me;
    let near = 70, to = null;
    if (time > next) { const slide = r() < 0.3; next = time + 0.2 + r() * 0.8; m = { f: r() < 0.8 ? 1 : -1, r: r() < 0.6 ? (r() < 0.5 ? 1 : -1) : 0, slide, jump: r() < (slide ? 0.4 : 0.8), turn: (r() - 0.5) * 3 }; }
    if (time > slotT) { slotT = time + 2 + r() * 4; slot = Math.floor(r() * 4); }
    for (const f of G.fighters) {
      const d = Math.hypot(f.s.x - s.x, f.s.y - s.y, f.s.z - s.z);
      if (f !== me && f.alive && G.time > f.protect && d < near && world.sees(s.x, s.y + 1.5, s.z, f.s.x, f.s.y + 0.8, f.s.z)) { near = d; to = f; }
    }
    const inp = { f: m.f, r: m.r, yaw: me.yaw + m.turn / 128, pitch: 0.4, jump: m.jump, jumpTap: false, slide: m.slide, hook: false, hookTap: false, fire: !!to, fireTap: !!to && time > fireT, ads: slot === SNIPER, reload: false, slot };
    if (m.jump && time > tap && (s.ground || r() < 0.04)) { inp.jumpTap = true; tap = time + 0.15; }
    if (inp.fireTap) fireT = time + 0.15;
    if (to) { inp.yaw = Math.atan2(s.x - to.s.x, s.z - to.s.z); inp.pitch = Math.atan2(to.s.y + 0.8 - s.y - me.view.eye, Math.hypot(to.s.x - s.x, to.s.z - s.z)); }
    if (!s.hook && time > hookT && r() < 0.03) { inp.hookTap = true; hookT = time + 1; }
    inp.hook = inp.hookTap || (!!s.hook && r() > 0.005);
    return inp;
  };
}

check('Zusatzpunkte online wie offline: Bei jedem Treffer hätte js/game.js dasselbe gegeben', (t) => {
  // Was die() für diesen Zustand des Schützen vergibt, nur das fürs Movement
  const MOVE = new Set(['hook', 'surf', 'wall', 'water', 'slide', 'air', 'fast', 'faster']), bus = createBus(), G = createGame({ ...port, bus, weapons: null }), k = G.add({ id: 'k' }), f = G.add({ id: 'f' });
  let tags = '';
  bus.on('kill', (d) => { tags = d.tags.filter((x) => MOVE.has(x)).join(' ') || 'nichts'; });
  const offline = (s, h) => { Object.assign(k.s, s); f.alive = true; G.die(f, 'k', h.slot, h.head, h); return tags; };

  const { sim, match, P, refused } = lab({ n: 5, seed: 8, options: { fill: 8, time: 300 }, rules: { respawn: 0.3, protect: 0.2 }, pilot: (i) => acrobat(50 + i) });
  const mine = new Map(), all = {}, diff = {}, key = (from, h) => `${from} ${h.to} ${h.at?.toFixed(2)}`, count = (o, x) => { o[x] = (o[x] ?? 0) + 1; };
  sim.run(3000);
  for (const { client, me } of P) {
    const { event } = client;
    client.event = function (type, d, now) { if (type === 'hit' && d.to !== 'me') mine.set(key(client.welcome.id, d), offline(me.s, d)); return event.call(this, type, d, now); };
  }
  let n = 0, same = 0;
  match.bus.on('hit', (h) => {
    const want = mine.get(key(h.from, h));
    if (!want) return;
    const got = offline(match.who.get(h.from).f.s, h);
    n++; want.split(' ').forEach((x) => count(all, x));
    if (want === got) same++; else count(diff, `${want} statt ${got}`);
  });
  // Was passiert, hängt an jeder Kleinigkeit im Client. Deshalb so lange, bis alles oft genug vorkam.
  const rare = () => ['hook', 'wall', 'slide', 'air', 'fast'].filter((x) => !(all[x] > 4));
  for (let q = 15e3; q <= 240e3 && (n < 250 || rare().length); q += 15e3) sim.run(q);
  assert.ok(n >= 250 && !rare().length, `${n} Treffer, zu selten: ${rare()}`);
  // Zwischen zwei Zuständen liegen 33 ms, da ist er an der Schwelle zu „fast“ mal knapp drüber und mal knapp drunter
  assert.ok(same / n > 0.96, `${same} von ${n}: ${JSON.stringify(diff)}`);
  assert.ok(share(match.verdicts) < 0.01, JSON.stringify(match.verdicts)); assert.deepEqual(refused, []);
  t.diagnostic(`${n} Treffer, ${(same / n * 100).toFixed(1)} % gleich, sonst ${JSON.stringify(diff)}. Vergeben: ${JSON.stringify(all)}. Urteile ${JSON.stringify(match.verdicts)}`);
});

