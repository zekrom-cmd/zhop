// Admin-Panel: Regeln (js/admin.js) und die Tafel gegen Bots (js/desk.js). node test/admin.test.mjs
import { World } from '../js/world.js';
import { createBus } from '../js/bus.js';
import { createGame } from '../js/game.js';
import { M } from '../js/move.js';
import { KNOBS, NORMAL, changes, cleanRules, spoken } from '../js/admin.js';
import { createDesk } from '../js/desk.js';
import * as logic from '../modules/weapons/logic.js';
import { createBots, navFor } from '../modules/bots/index.js';
import { buildMap } from '../js/map.js';

let bad = 0;
const ok = (c, t, x = '') => { if (!c) bad++; console.log(c ? 'ok    ' : 'FEHLER', t, x); };
console.error = (...a) => { bad++; console.log('FEHLER', 'Ausnahme:', ...a.map((e) => e?.stack ?? String(e))); };
const dice = (r) => () => (r = (r * 16807) % 2147483647) / 2147483647;
const map = buildMap(); map.id = 'kranplatz';
const world = new World(map.solids, map.water?.y), nav = await navFor(map, world);

function round({ n = 7, rules = 'ffa' } = {}) {
  const bus = createBus(), log = [], settings = { bots: n, difficulty: 'normal' }, S = { bus, log, settings, calls: [] };
  const G = S.G = createGame({ map, world, bus, weapons: logic, rules, rng: dice(7) }), bots = S.bots = createBots({ map, world, rng: dice(5), weapons: logic.WEAPONS, nav });
  bus.on('*', (d, type) => log.push([type, d]));
  bots.listen(bus);
  S.me = G.add({ id: 'me', name: 'Ich', kind: 'me' });
  for (let i = 0; i < n; i++) G.add({ ...bots.add(), kind: 'bot', skin: 1 });
  S.desk = createDesk({ net: () => null, settings, game: () => ({ G, me: S.me, map, bots, skins: [1, 2, 3] }), play: (o) => S.calls.push(o ?? 'play'), resume: () => S.calls.push('weiter') });
  G.restart(300); S.desk.begin(true);
  S.run = (sec) => { for (let i = 0; i < sec / M.tick; i++) { const inp = bots.update(M.tick, G.fighters, G.time); G.tick(M.tick, inp); G.smooth(1); } };
  return S;
}

ok(JSON.stringify(cleanRules({ pace: 3, pull: 'x', hp: 200, fremd: 1 })) === JSON.stringify({ ...NORMAL, hp: 200 }), 'nur erlaubte Werte');
ok(spoken(cleanRules({ pace: 2 })) === 'Tempo: Irre' && changes(cleanRules({ pace: 2, hp: 50 }), NORMAL) === 'Alles wieder normal', 'vorgelesen');
{ // Zurückgestellt rechnet es genau wie nie angefasst
  const track = (fn) => { const S = round({ n: 4 }); fn?.(S); S.run(12); return JSON.stringify(S.G.fighters.map((f) => [f.s.x, f.s.y, f.s.z, f.hp, f.score])); };
  ok(track() === track((S) => { S.desk.run({ do: 'set', rules: { pace: 2, pull: 0.3, leap: 4, head: 2.2 } }); S.desk.run({ do: 'set', rules: null }); }), 'alles normal heißt wirklich normal');
}
{
  const S = round({ n: 0 }), { G, me } = S, top = (rules) => { S.desk.run({ do: 'set', rules }); G.spawn(me); S.run(0.5); const y = me.s.y; let h = 0; for (let i = 0; i < 4 / M.tick; i++) { G.tick(M.tick, new Map([['me', { f: 0, r: 0, yaw: me.yaw, pitch: 0, jump: i < 5, jumpTap: i === 0, slot: -1 }]])); h = Math.max(h, me.s.y - y); } return h; };
  const plain = top(null), high = top({ leap: 4 }), moon = top({ leap: 1, pull: 0.3 });
  ok(Math.abs(high / plain - 4) < 0.5 && moon / plain > 2.5, 'Sprunghöhe und Schwerkraft', [plain, high, moon].map((x) => x.toFixed(2)).join(' '));
  S.desk.run({ do: 'set', rules: null }); S.desk.run({ do: 'set', rules: { hp: 200 } }); ok(me.hp === 200 && G.rules.hp === 200, 'Leben wächst mit');
  ok(me.twist?.stamps === false, 'keine Stempel');
}
{
  const S = round(), { G, desk } = S; S.run(12);
  desk.run({ do: 'bots', n: 12 }); ok(desk.state.bots === 12 && S.settings.bots === 12, 'mehr Bots'); desk.run({ do: 'bots', n: 2 }); S.run(0.1); ok(G.fighters.length === 3, 'weniger Bots');
  desk.run({ do: 'bots', level: 'gottlos' }); ok(S.settings.difficulty === 'gottlos' && desk.state.level === 'gottlos', 'Stärke');
  const b = G.fighters.find((f) => f.kind === 'bot'), { left } = G.match; G.spawn(S.me); desk.run({ do: 'here', id: b.id }); ok(Math.hypot(b.s.x - S.me.s.x, b.s.z - S.me.s.z) < 5 && b.alive, 'hergeholt');
  desk.run({ do: 'time', add: 60 }); ok(Math.abs(G.match.left - left - 60) < 0.01, 'eine Minute mehr');
  desk.run({ do: 'god', id: 'me', on: true }); S.me.protect = 0; S.bus.emit('hit', { from: b.id, to: 'me', dmg: 50, slot: 0 }); ok(S.me.hp === 100 && desk.state.god[0] === 'me', 'unverwundbar');
  desk.run({ do: 'set', rules: { damage: 9 } }); desk.run({ do: 'god', id: 'me', on: false }); G.match.left = 50;
  desk.run({ do: 'go', map: 'bahnhof' }); ok(S.calls.at(-1).map === 'bahnhof' && S.calls.at(-1).rules === 'ffa', 'andere Karte'); desk.run({ do: 'quatsch' }); desk.run({ do: 'constructor' });
  desk.run({ do: 'end' }); ok(G.match.phase === 'end' && S.calls.at(-1) === 'weiter', 'beendet');
}
{ // Ein Bot im Eilpaket geht, das Paket bleibt im Spiel
  const S = round({ rules: 'paket' }); S.run(30); const P = S.G.mode.parcel; if (P) { S.desk.run({ do: 'bots', n: 0 }); S.run(3); ok(!P.by || P.by === 'me', 'niemand, der weg ist, trägt das Paket'); }
}
// Die Bots kommen mit allem klar: Sie kämpfen weiter und ertrinken nicht reihenweise
for (const [name, rules] of [['normal', null], ...KNOBS.flatMap((k) => k.items.filter(([v]) => v !== k.plain).map(([v, t]) => [`${k.name}: ${t}`, { [k.id]: v }])), ['alles zugleich', { pace: 2, pull: 0.3, leap: 4, damage: 2, size: 0.5, ammo: 1, hook: 1 }]]) {
  const S = round(); S.desk.run({ do: 'god', id: 'me', on: true }); S.desk.run({ do: 'set', rules }); S.run(40);
  const kills = S.log.filter(([t, d]) => t === 'kill' && d.from !== d.to).length, wet = S.log.filter(([t, d]) => t === 'kill' && (!d.from || d.from === d.to)).length, sane = S.G.fighters.every((f) => Number.isFinite(f.s.x + f.s.y + f.s.z + f.hp));
  ok(sane && kills >= 3 && wet <= kills, `Bots, ${name}`, `${kills} Kills, ${wet} von selbst`);
}
process.exit(bad ? 1 : 0);
