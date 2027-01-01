// Geist: Aufnahme, Speichern, Abspielen. Aufruf: node test/ghost.test.mjs
import { M, newState, step } from '../js/move.js';
import { World } from '../js/world.js';
import { buildMap } from '../js/map.js';
import { createBus } from '../js/bus.js';
import { createGhost, keep, newTape, pack, unpack, pose, newGhost, STEP } from '../js/ghost.js';

let bad = 0;
const ok = (n, c, t = '') => { console.log(c ? 'ok  ' : 'FAIL', n, t); if (!c) bad++; };
const map = buildMap(), world = new World(map.solids, map.water?.y);

// Echter Lauf: hüpfen, sliden, lenken. Danach alles mit dem Band vergleichen
function run(seconds, wobble) {
  const p = map.spawns[0], s = newState(p.x, p.y, p.z), T = newTape(), truth = [];
  let yaw = p.yaw ?? 0;
  for (let i = 0; i < seconds / M.tick; i++) {
    const t = i * M.tick;
    yaw += Math.cos(t * 2.4) * wobble;
    const inp = { f: 1, r: Math.sin(t * 2.4) > 0 ? 1 : -1, yaw, pitch: Math.sin(t) * 0.5, jump: t % 3 > 0.6, jumpTap: false, slide: t % 5 > 4.2, hook: false, hookTap: false };
    T.put(t, s, yaw, inp.pitch);
    truth.push([t, s.x, s.y, s.z, yaw]);
    step(s, inp, M.tick, world, () => {});
  }
  return { T, truth, s };
}
const { T, truth } = run(20, 0.008);
T.marks.push(6.5, 13.2);
const tape = T.done(20, { skin: 3, name: 'Probe' });
ok('Eine Zeile alle 33 ms', Math.abs(T.n - 20 / STEP) <= 1, `${T.n} Zeilen`);
const saved = JSON.stringify(pack(tape)), back = unpack(JSON.parse(saved));
ok('Speichern und Laden ist verlustfrei', back.D.length === tape.D.length && back.D.every((v, i) => v === tape.D[i]) && back.time === 20 && back.marks.join() === '6.5,13.2' && back.skin === 3);
ok('Eine Minute Lauf bleibt klein', saved.length / 20 * 60 < 60000, `${(saved.length / 20 * 60 / 1024).toFixed(0)} KB pro Minute`);
const f = newGhost(back, 'r:best', 0xffc02e);
let worst = 0, turn = 0, sum = 0, n = 0;
for (const [t, x, y, z, yaw] of truth) {
  if (t > 19.9) break;
  pose(back, t, f);
  const off = Math.hypot(f.view.x - x, f.view.y - y, f.view.z - z);
  worst = Math.max(worst, off); sum += off; n++;
  turn = Math.max(turn, Math.abs(Math.atan2(Math.sin(f.yaw - yaw), Math.cos(f.yaw - yaw))));
}
ok('Geist läuft auf wenige Zentimeter genau dort, wo ich war', sum / n < 0.03 && worst < 0.4, `im Schnitt ${(sum / n * 100).toFixed(1)} cm, beim Abprallen höchstens ${(worst * 100).toFixed(0)} cm`);
ok('Blickrichtung stimmt', turn < 0.02, `${(turn * 57.3).toFixed(2)} Grad`);

// Ablauf im Spiel
const mem = new Map(), store = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
function lap(G, bus, time, record) {
  const r = run(time, 0.008);
  bus.emit('course', { what: 'start', time: 0 });
  const me = { s: r.s, yaw: 0, pitch: 0, alive: true, skin: 5 };
  for (let t = 0; t < time; t += M.tick) G.record(t, me);
  bus.emit('course', { what: 'checkpoint', time: time / 2 });
  bus.emit('course', { what: 'finish', time, record });
}
const bus = createBus(), g = createGhost({ bus, mapId: 'probe', store });
g.update(0.1, null, null);
ok('Ohne Bestzeit läuft keiner mit', !g.fighters.length);
lap(g, bus, 3, true);
ok('Bestzeit wird gespeichert', g.best?.time === 3 && mem.has('hops-geist:probe') && g.best.marks.join() === '1.5');
for (let i = 0; i < 30; i++) g.update(0.1, null, null);
ok('Beim nächsten Versuch läuft sie mit', g.fighters.length === 1 && g.fighters[0].name === 'Deine Bestzeit' && g.fighters[0].skin === 5);
lap(g, bus, 4, false);
ok('Langsamerer Lauf überschreibt nichts', g.best.time === 3);
lap(g, bus, 2, true);
ok('Schnellerer Lauf schon', g.best.time === 2);
g.update(0.1, null, null); // zurück in der Startzone: neues Band
for (let i = 0; i < 30; i++) g.update(0.1, 2.5, null);
ok('Im Ziel verschwindet er', !g.fighters.length);
const guide = pack({ ...tape, time: 1.5 }), g2 = createGhost({ bus: createBus(), mapId: 'probe', store, guide });
for (let i = 0; i < 30; i++) g2.update(0.1, null, null);
ok('Vorläufer läuft mit, bis er geschlagen ist', g2.fighters.length === 2);
const g3 = createGhost({ bus: createBus(), mapId: 'probe', store, guide: pack({ ...tape, time: 9 }) });
for (let i = 0; i < 30; i++) g3.update(0.1, null, null);
ok('Geschlagener Vorläufer bleibt weg', g3.fighters.length === 1);
mem.set('hops-geist:kaputt', '{"v":1,"time":3,"data":"@@@"}');
ok('Kaputter Speicher stört nicht', createGhost({ bus: createBus(), mapId: 'kaputt', store }).best === null);
// Jede Runde bekommt einen neuen Geist, der die Bestzeit wieder aus dem Speicher holt
const no = () => { throw new Error('geht nicht'); };
for (const [name, open] of [['gesperrt', no], ['gar nicht da', () => null], ['voll', () => ({ getItem: () => null, setItem: no })], ['heil', () => store]]) {
  const S = keep(open), b = createBus();
  lap(createGhost({ bus: b, mapId: 'neu', store: S }), b, 2, true);
  ok(`Speicher ${name}: Die Bestzeit gilt auch in der nächsten Runde`, createGhost({ bus: createBus(), mapId: 'neu', store: S }).best?.time === 2 && S.getItem('gibt es nicht') === null);
}
ok('Ein heiler Speicher bekommt sie wirklich', mem.has('hops-geist:neu'));
console.log(bad ? `${bad} Fehler` : 'alles grün');
process.exit(bad ? 1 : 0);
