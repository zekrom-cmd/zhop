// Was sagt der Ansager in einer Runde? Zeigt jede Durchsage mit Uhrzeit und Anlass (! = fällt der vorigen ins Wort), darunter wie oft und wie dicht.
//   node modules/weapons/tools/voice/regie.mjs [erste Runde] [Anzahl] [Können] [Können der Gegner] [Spielart]     rechnet Runden ohne Browser, ein Bot spielt für mich (Blitzer und Möwen gibt es nur auf dem Band)
//   node modules/weapons/tools/voice/regie.mjs <datei.json> [Anzahl]     spielt ein Band aus band.mjs vor, jedes Mal mit anderem Zufall
import { readFileSync } from 'node:fs';
import { World } from '../../../../js/world.js';
import { M } from '../../../../js/move.js';
import { createGame } from '../../../../js/game.js';
import { createBus } from '../../../../js/bus.js';
import { buildMap } from '../../../../js/map.js';
import * as logic from '../../logic.js';
import { createBots } from '../../../bots/index.js';
import { createRng } from '../../../bots/core.js';
import { VOICE, createAnnouncer } from '../../sound/voice.js';

const clock = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}.${Math.floor(t * 10 % 10)}`, count = {};
// Ansager mit Protokoll. S.t = Spielzeit, S.event und S.update wie beim echten
function listen(rnd) {
  const said = [], turn = {}, S = { t: 0, kills: 0, deaths: 0 };
  let why = '', busy = -9;
  const A = createAnnouncer({ rnd, say(name) {
    const r = VOICE[name], v = turn[name] = ((turn[name] ?? Math.floor(rnd() * r.n)) + 1) % r.n; // die Klang-Maschine wechselt die Fassungen ab
    console.log(clock(S.t), S.t < busy ? '!' : ' ', r.text[v].padEnd(32), name.slice(4).padEnd(11), why);
    said.push(S.t); count[name] = (count[name] ?? 0) + 1; busy = S.t + r.sec;
  } });
  S.event = (type, e, ctx) => {
    if (type === 'kill' && !e.replay && e.to === ctx.me?.id) { S.deaths++; why = 'Tod' + (e.slot === -1 ? ' im Wasser' : ''); } else if (type === 'kill' && e.from && e.from === ctx.me?.id) { S.kills++; why = `Kill ${e.tags.join(' ')} (Serie ${e.streak})`; } else if (/^(drop|deliver|burst|splat|finish)$/.test(e.what) || (/^(ladder|radar|flow)$/.test(type) && e.id === ctx.me?.id)) why = [type, e.what, e.id, e.step ?? e.level].filter((x) => x ?? false).join(' ');
    A.event(type, e, ctx);
  };
  S.update = A.update;
  S.sum = () => {
    const gaps = said.slice(1).map((x, i) => x - said[i]), dense = Math.max(0, ...said.map((x) => said.filter((y) => y >= x && y < x + 60).length));
    console.log(`${S.kills} Kills, ${S.deaths} Tode, ${said.length} Durchsagen, ${(said.length / S.t * 60).toFixed(1)} pro Minute, dichteste Minute ${dense}, kürzester Abstand ${Math.min(...gaps).toFixed(1)} s, längste Ruhe ${Math.max(...gaps).toFixed(0)} s\n`);
  };
  return S;
}

function tape(band, seed) {
  const S = listen(createRng(seed * 77 + 5).next), F = new Map(), ctx = { me: null, fighters: [], left: 0, scene: 'menu' };
  const see = ({ left, scene, all }) => { // Schnappschuss zurück in Kämpfer verwandeln
    ctx.left = left; ctx.scene = scene;
    ctx.fighters = all.map(([id, score, kills, deaths, yaw, x, z, vx, vz]) => { if (!F.has(id)) F.set(id, { id, s: {} }); const f = F.get(id); Object.assign(f.s, { x, z, vx, vz }); return Object.assign(f, { score, kills, deaths, yaw }); });
    ctx.me = scene === 'spiel' ? F.get('me') : null;
  };
  for (const [t, type, e, snap] of band) {
    for (; S.t < t - 1e-6; S.t += 1 / 60) S.update(1 / 60, ctx); // dazwischen in Bildern von 1/60 s weiter
    if (type) { see({ ...snap, left: ctx.left, scene: ctx.scene }); S.event(type, e, ctx); continue; } // wie im Spiel: Szene und Restzeit sind bei Ereignissen vom letzten Bild
    see(snap);
  }
  S.sum();
}

function match(seed, level, foes, rules) {
  const R = createRng(seed * 77 + 5), bus = createBus(), map = buildMap(), world = new World(map.solids, map.water?.y), G = createGame({ map, world, bus, weapons: logic, rules, rng: R.next }), me = G.add({ id: 'me', name: 'Du', kind: 'me' });
  const B = createBots({ map, world, rng: seed, weapons: logic.WEAPONS, difficulty: foes }), brain = createBots({ map, world, rng: seed + 999, weapons: logic.WEAPONS, difficulty: level, nav: B.nav });
  B.listen?.(bus); brain.listen?.(bus); brain.add({ id: 'me', name: 'Auto', difficulty: level });
  for (let i = 0; i < 7; i++) G.add({ ...B.add({ difficulty: foes }), kind: 'bot' });
  const S = listen(R.next), ctx = { me, fighters: G.fighters, left: 0, scene: 'spiel' }, mask = new Proxy(me, { get: (o, k) => (k === 'kind' ? 'bot' : o[k]) });
  bus.on('*', (e, type) => S.event(type, e, ctx));
  G.restart();
  for (; G.match.phase === 'play' || S.t < G.match.endT + 4; S.t += M.tick) {
    if (G.match.phase === 'play') {
      const inputs = B.update(M.tick, G.fighters, G.time), mine = brain.update(M.tick, G.fighters.map((f) => (f === me ? mask : { ...f, kind: 'net' })), G.time).get('me');
      if (!me.alive && G.time - me.deadT > 2.4) G.spawn(me);
      if (mine) inputs.set('me', mine);
      G.tick(M.tick, inputs);
    } else ctx.scene = 'wiederholung';
    ctx.left = G.match.left; S.update(M.tick, ctx);
  }
  console.log(`Platz ${G.ranking().indexOf(me) + 1}`); S.sum();
}

const [a = '1', n = 1, level = 'schwitzer', foes = 'normal', rules = 'ffa'] = process.argv.slice(2);
for (let i = 0; i < +n; i++) { console.log(`Runde ${i + (+a || 1)}`); if (a.endsWith('.json')) tape(JSON.parse(readFileSync(a)), i + 1); else match(+a + i, level, foes, rules); }
console.log(Object.entries(count).sort((x, y) => y[1] - x[1]).map(([k, c]) => `${k.slice(4)} ${(c / n).toFixed(1)}`).join(', '));
