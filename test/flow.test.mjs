// Schwung und Punkte: node test/flow.test.mjs
import { LEVELS, newFlow, trick, flowStep } from '../js/flow.js';
import { createGame } from '../js/game.js';
import { createBus } from '../js/bus.js';
import { World, makeBrush } from '../js/world.js';
import { M } from '../js/move.js';
let bad = 0;
const ok = (name, good, info = '') => { if (!good) bad++; console.log(good ? 'ok  ' : 'FAIL', name, info); };
const at = (v, more = {}) => ({ vx: v, vz: 0, surf: 0, ground: false, ...more });
const wait = (F, s, t) => { for (let i = 0; i < t / M.tick; i++) flowStep(F, s, M.tick); return F; };

{ const F = newFlow(); for (let i = 0; i < 6; i++) trick(F, 'walljump'); const G = newFlow(); for (const w of ['walljump', 'wallrun', 'perfect', 'hook', 'slide', 'walljump']) trick(G, w);
  const H = newFlow(); for (let i = 0; i < 30; i++) trick(H, 'walljump');
  ok('Immer derselbe Trick bringt weniger', F.v < 0.4 && H.v <= 1, `6x Walljump ${F.v.toFixed(2)}, gemischt ${G.v.toFixed(2)}`); }
{ const F = newFlow(); let t = 0; const s = at(15);
  while (F.level < 4 && t < 60) { trick(F, 'strafe'); trick(F, 'perfect'); wait(F, s, 0.7); t += 0.7; }
  ok('Perfektes Hoppen bis zur höchsten Stufe dauert 8 bis 16 s', t > 8 && t < 16, `${t.toFixed(1)} s`);
  let hold = 0; while (F.level === 4) { wait(F, s, 0.1); hold += 0.1; }
  ok('Höchste Stufe hält ein paar Sekunden', hold > 2 && hold < 6, `${hold.toFixed(1)} s`); }
{ const F = newFlow(); F.v = 1; wait(F, at(15), 0.01); let t = 0; while (F.v > 0) { wait(F, at(0, { ground: true }), 0.1); t += 0.1; } ok('Stehenbleiben kostet alles', t < 4 && F.level === 0, `${t.toFixed(1)} s`); }
{ const F = newFlow(); wait(F, at(16, { surf: 1 }), 3); ok('Drei Sekunden Surfen bringen eine Stufe', F.level === 1, F.v.toFixed(2)); }
{ // Punkte im echten Spiel
  const floor = makeBrush([[-50, -1, -50], [50, -1, -50], [50, -1, 50], [-50, -1, 50], [-50, 0, -50], [50, 0, -50], [50, 0, 50], [-50, 0, 50]], [[0, 1, 2, 3], [7, 6, 5, 4], [0, 4, 5, 1], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 4, 0]]);
  const map = { spawns: [{ x: 0, y: 0, z: 0, yaw: 0 }, { x: 20, y: 0, z: 0, yaw: 0 }], killY: -9, pads: [] }, bus = createBus(), G = createGame({ map, world: new World([floor]), bus });
  const a = G.add({ id: 'a', name: 'A', kind: 'bot' }), b = G.add({ id: 'b', name: 'B', kind: 'bot' }), log = [];
  G.restart(100); a.protect = b.protect = 0;
  bus.on('kill', (d) => log.push(d)); G.match.first = true;
  const kill = () => { G.damage({ from: 'a', to: 'b', dmg: 500, x: 0, y: 0, z: 0, slot: 0 }); G.spawn(b); b.protect = 0; return log.at(-1); };
  a.s.ground = true;
  ok('Ohne Schwung 100 Punkte', kill().points === 100 && a.score === 100, `${log[0].points}, ${log[0].tags}`);
  a.flow.v = 1; a.flow.level = 4; const top = kill();
  ok('Im Hopfenrausch dreifach', top.points === 300 && top.mult === 3 && a.score === 400, `${top.points}`);
  a.flow = newFlow(); b.flow.level = 3; const joy = kill();
  ok('Spaßbremse: Gegner mit viel Schwung', joy.tags.includes('joy') && joy.points === 150, `${joy.points}, ${joy.tags}`);
  ok('Nach dem Tod ist der Schwung weg', b.flow.v === 0 && b.flow.level === 0);
}
console.log(bad ? `\n${bad} Fehler` : '\nalles grün');
process.exit(bad ? 1 : 0);
