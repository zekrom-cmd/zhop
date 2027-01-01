// Frachtaufkleber: Sie liegen sauber auf, jeder sieht denselben, und Bots übertreiben es nicht. Aufruf: node test/sticker.test.mjs
import { THREE } from '../js/lib.js';
import { createBus } from '../js/bus.js';
import { createKit } from '../js/mapkit.js';
import { World } from '../js/world.js';
import { M } from '../js/move.js';
import { DEEDS } from '../js/deeds.js';
import { MOTIFS, SHEET } from '../js/sticker-art.js';
import { createSticker, RULE } from '../js/sticker.js';

let bad = 0;
const ok = (t, c, x = '') => { console.log(c ? 'ok    ' : 'FEHLER', t, x); if (!c) bad++; };
console.error = (...a) => { bad++; console.log('FEHLER', 'Ausnahme in einem Ereignis:', ...a.map(String)); }; // js/bus.js schluckt sie sonst
let seed = 5; const rng = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

function setup(build, { done = [], store = new Map(), settings } = {}) {
  const kit = createKit(); kit.B(-40, -1, -40, 40, 0, 40, {}); build?.(kit);
  const map = { solids: kit.solids, decor: kit.decor }, bus = createBus(), scene = new THREE.Scene(), log = [], byId = new Map(), G = { time: 1, fighters: [], byId };
  const S = createSticker({ scene, bus, G: () => G, rng, settings, deeds: { done: (id) => done.includes(id) }, store: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) } });
  bus.on('sticker', (d) => log.push(d)); S.setMap(map, new World(map.solids));
  const add = (id, x = 0, z = 0, yaw = 0, pitch = 0) => { const f = { id, kind: id === 'me' ? 'me' : 'bot', alive: true, yaw, pitch, s: { x, y: 0, z, h: M.tall } }; G.fighters.push(f); byId.set(id, f); return f; };
  const go = (sec) => { for (let i = 0; i < sec * 60; i++) { G.time += 1 / 60; S.update(1 / 60); } };
  return { S, G, bus, scene, log, add, go, map, store };
}
// Ecken des Aufklebers im Raum, ohne gelöste Ecke
const corners = (s) => { const g = [0, 8, 72, 80].map((i) => s.pos.slice(i * 3, i * 3 + 3)); return g; };
const wall = (k) => k.B(-5, 0, -5, 5, 4, -4, {}); // Vorderseite bei z = -4

/* ---- Motive */
ok('16 Motive, sechs davon hat jeder', MOTIFS.length === 16 && MOTIFS.filter((m) => !m.deed).length === 6 && new Set(MOTIFS.map((m) => m.id)).size === 16);
ok('Alle anderen hängen an einem Stempel, den es gibt', MOTIFS.every((m) => !m.deed || DEEDS.some((d) => d.id === m.deed)) && new Set(MOTIFS.map((m) => m.deed)).size === 11);
{
  const R = Object.values(SHEET.at), apart = R.every((a, i) => R.every((b, j) => i <= j || a.x + a.w + 16 <= b.x || b.x + b.w + 16 <= a.x || a.y + a.h + 16 <= b.y || b.y + b.h + 16 <= a.y));
  ok('Auf dem Bogen überlappt nichts und alles passt drauf', apart && R.every((a) => a.x > 0 && a.y > 0 && a.x + a.w < SHEET.W && a.y + a.h < SHEET.H) && SHEET.W <= 4096 && SHEET.H <= 4096, `${SHEET.W} × ${SHEET.H}`);
}
/* ---- Kleben */
{
  // Zierkörpern fehlen in den Karten die Flächen, die man nie sieht. Der hier hängt oben vor der Wand und hat nur noch seine Vorderseite
  const T = setup(wall), box = setup((k) => k.B(1, 3, -3.4, 1.2, 3.5, -3.3, {})).map.solids.at(-1), i = box.normals.findIndex((n) => n[2] > 0.99);
  Object.assign(box, { faces: [box.faces[i]], normals: [box.normals[i]], planes: box.planes.slice(i * 4, i * 4 + 4) });
  T.S.setMap({ solids: T.map.solids, decor: [box] }, new World(T.map.solids));
  ok('Zierkörper ohne Rückseite verdecken nicht die ganze Wand', T.S.place(T.add('me')) === true && Math.abs(T.log[0].z + 4) < 1e-6);
}
{
  const T = setup(wall), me = T.add('me');
  ok('Wand in 4 m: klebt', T.S.place(me) === true && T.log.length === 1);
  const d = T.log[0];
  ok('Ereignis ist reines JSON mit allen Feldern', Object.keys(d).join() === 'id,motif,x,y,z,nx,ny,nz,a' && JSON.stringify(JSON.parse(JSON.stringify(d))) === JSON.stringify(d) && Math.abs(d.z + 4) < 1e-6 && d.nz === 1);
  ok('Sperre von einer halben Sekunde', T.S.place(me) === false && (T.go(0.4), T.S.place(me) === false) && (T.go(0.15), T.S.place(me) === true));
  T.go(1); me.pitch = 0.9; ok('In den Himmel geht nichts', T.S.place(me) === false);
  me.pitch = 0; me.s.z = 1.5; ok('Weiter als 5 m auch nicht', T.S.place(me) === false && T.S.far); me.s.z = 0.5; ok('Der Fehlversuch sperrt nicht', T.S.place(me) === true);
  T.go(1); me.pitch = -0.6; ok('Auf dem Boden, oben zeigt vom Kleber weg', T.S.place(me) && T.log.at(-1).ny === 1 && Math.abs(T.log.at(-1).a) < 0.2);
  T.go(1); me.alive = false; ok('Tote kleben nicht', T.S.place(me) === false && !T.S.far);
  ok('Ein einziges Netz, höchstens zwei Draw Calls', T.scene.children.length === 1 && T.scene.children[0].geometry.drawRange.count > 0);
}
/* ---- Sauber auf der Fläche */
{
  const T = setup(wall), me = T.add('me', 4.6, -2); let off = 0, n = 0;
  for (let i = 0; i < 40; i++) { me.s.x = 4.95 - i * 0.01; me.pitch = -0.3 + i * 0.03; T.go(0.6); if (T.S.place(me)) { n++; for (const [x, y, z] of corners(T.S.list.at(-1))) if (Math.abs(z + 4) < 0.02 && (x > 5.001 || y > 4.001 || y < -0.001)) off++; } }
  ok('An der Kante rückt er nach innen', n > 30 && off === 0, `${n} geklebt, ${off} Ecken daneben`);
}
{
  const T = setup((k) => { wall(k); k.B(0.2, 0, -4, 1.2, 1.6, -3, {}); k.B(-1.2, 0.8, -4, -0.9, 3, -3.98, { decor: true, thin: true }); }), me = T.add('me', 0, -1.4); let hit = 0, n = 0;
  for (let i = 0; i < 40; i++) { me.yaw = -0.35 + i * 0.02; T.go(0.6); if (!T.S.place(me) || T.log.at(-1).nz !== 1 || Math.abs(T.log.at(-1).z + 4) > 1e-6) continue; n++;
    const s = T.S.list.at(-1); for (let q = 0; q < 81; q++) { const [x, y] = s.pos.slice(q * 3); if ((x > 0.2 && x < 1.2 && y < 1.6) || (x > -1.2 && x < -0.9 && y > 0.8 && y < 3)) hit++; } }
  ok('Kiste davor und Zierleiste darauf: Er weicht aus', n > 10 && hit === 0, `${n} geklebt, ${hit} Punkte verdeckt`);
}
{
  const T = setup((k) => { k.B(-0.35, 0, -4.35, 0.35, 0.7 + 1.2, -4, {}); k.B(3, 0, -4.2, 3.2, 3, -4, {}); }), me = T.add('me', 0, -2);
  ok('Schmaler Pfeiler: Er klebt kleiner', T.S.place(me) && T.S.list[0].k < 1 && corners(T.S.list[0]).every(([x]) => Math.abs(x) <= 0.351), `Größe ${T.S.list[0]?.k}`);
  T.go(1); me.s.x = 3.1; ok('Dünner Pfosten: gar nicht', T.S.place(me) === false);
}
{
  const T = setup((k) => { k.B(-3, 0, -5, 0, 3, -4, {}); k.B(0, 0, -5, 3, 3, -4, {}); k.B(-3, 3, -5, 3, 5, -4, {}).clip = true; }), me = T.add('me', 0, -2);
  T.S.place(me); ok('Über die Naht zweier bündiger Körper geht es ohne Rücken', Math.abs(T.log[0]?.x) < 1e-6 && T.S.list[0].k === 1);
  T.go(1); me.pitch = 1; ok('Unsichtbare Grenzen halten keinen', T.S.place(me) === false);
}
{
  const T = setup((k) => k.B(-9, 0, -3.1, 9, 0.02, -2.8, { decor: true, thin: true })), me = T.add('me', 0, 0, 0, -0.505);
  ok('Auf einem Strich am Boden: Er klebt daneben', T.S.place(me) && Math.abs(T.log[0].y) < 1e-6 && Array.from({ length: 81 }, (_, q) => T.S.list[0].pos[q * 3 + 2]).every((z) => z < -3.1 || z > -2.8), `z ${T.log[0]?.z.toFixed(2)}`);
}
/* ---- Grenzen und Runden */
{
  const T = setup(wall), at = (id, i, motif = 'eilt') => T.bus.emit('sticker', { id, motif, x: -4 + i % 8, y: 1.5, z: -4, nx: 0, ny: 0, nz: 1, a: i / 100 });
  for (let i = 0; i < 11; i++) at('a', i);
  ok('Höchstens 8 je Kämpfer, der älteste geht', T.S.list.length === 8 && T.S.list[0].pos !== undefined && Math.abs(T.S.list[0].p[0] + 1) < 1e-9);
  for (let k = 0; k < 7; k++) for (let i = 0; i < 8; i++) at('f' + k, i);
  ok('Höchstens 48 insgesamt, die ältesten zuerst', T.S.list.length === RULE.all && !T.S.list.some((s) => s.id === 'a' || s.id === 'f7') && T.S.list[0].id === 'f1');
  at('x', 1, 'gibtsnicht'); T.bus.emit('sticker', { id: 'x', motif: 'eilt', x: NaN }); T.bus.emit('sticker', null); T.bus.emit('sticker', { id: 'r:x', motif: 'eilt', x: 0, y: 1, z: -4, nx: 0, ny: 0, nz: 1, a: 0, replay: true });
  ok('Unsinn aus dem Netz schadet nicht', T.S.list.every((s) => s.id !== 'x' && s.id !== 'r:x' && s.pos.every(Number.isFinite)));
  T.bus.emit('match', { phase: 'end' }); const before = T.S.list.length; T.bus.emit('match', { phase: 'play' });
  ok('Neue Runde: alle weg', before === 48 && T.S.list.length === 0 && T.S.mesh.geometry.drawRange.count === 0);
}
{
  const A = setup(wall), B = setup(wall), me = A.add('me', 4.4, -2.5); let same = 0;
  for (let i = 0; i < 6; i++) { me.pitch = i * 0.09; A.go(0.6); if (!A.S.place(me)) continue; B.bus.emit('sticker', JSON.parse(JSON.stringify(A.log.at(-1)))); const [a, b] = [A.S.list.at(-1), B.S.list.at(-1)]; same += a.k === b.k && a.pos.every((v, q) => v === b.pos[q]) && a.uv.every((v, q) => v === b.uv[q]); }
  ok('Wer das Ereignis bekommt, zeichnet genau denselben', same === A.log.length && same > 3, `${same} von ${A.log.length}`);
  A.S.dispose(); A.bus.emit('sticker', A.log[0]); ok('dispose räumt auf', A.scene.children.length === 0 && A.S.list.length === 0);
}
{
  const T = setup(wall), me = T.add('me'); T.S.place(me); const w = () => { const P = T.S.mesh.geometry.attributes.position.array; return P[24] - P[0]; }, big = (T.S.update(0.01), w());
  T.S.update(0.12); const fit = w(); T.S.update(0.1); ok('Klatscher: von groß nach passend in 0,12 s', Math.abs(big) > Math.abs(fit) * 1.3 && w() === fit, `${big.toFixed(2)} → ${fit.toFixed(2)} m`);
}
/* ---- Welches Motiv */
{
  const run = (o, n = 60) => { const T = setup(wall, o), me = T.add('me'); for (let i = 0; i < n; i++) { T.go(0.6); T.S.place(me); } return { ids: T.log.map((d) => d.motif), store: T.store }; };
  const a = run(), free = MOTIFS.filter((m) => !m.deed).map((m) => m.id);
  ok('Ohne Stempel nur die sechs, nie zweimal dasselbe', a.ids.length === 60 && a.ids.every((x, i) => free.includes(x) && x !== a.ids[i - 1]) && new Set(a.ids).size === 6);
  ok('Am Anfang kommt jedes einmal', new Set(a.ids.slice(0, 6)).size === 6);
  const b = run({ done: ['gull'], store: a.store }, 3); ok('Der Stempel bringt sein Motiv, und das kommt als Nächstes', b.ids[0] === 'moewe', b.ids.join());
  const free1 = free[2], c = run({ settings: { sticker: free1 } }, 5), e = run({ settings: { sticker: 'moewe' } }, 5);
  ok('Im Menü ausgesucht: immer dieses Motiv, aber nur, wenn man es schon hat', c.ids.every((x) => x === free1) && e.ids.length === 5 && !e.ids.includes('moewe'), `${c.ids.join()} / ${e.ids.join()}`);
}
/* ---- Bots */
{
  const T = setup((k) => { wall(k); k.B(-5, 0, 6, 5, 4, 7, {}); }), bot = T.add('b1', 0, -2), me = T.add('me', 0, 4), kill = (o) => { T.bus.emit('kill', { from: 'b1', to: 'me', ...o }); T.go(0.6); };
  let n = 0; for (let i = 0; i < 1000; i++) { const was = T.log.length; kill(); T.go(6); n += T.log.length - was; }
  ok('Nach etwa jedem fünften Kill klebt ein Bot einen', n > 150 && n < 250, `${n} von 1000`);
  ok('Er klebt ins Bild der Todeskamera, also hinter sich an die Wand', T.log.every((d) => d.id === 'b1' && d.nz === 1 && Math.abs(d.z + 4) < 1e-6));
  let last = -9, tight = 0; const off = T.bus.on('sticker', () => { if (T.G.time - last < 6) tight++; last = T.G.time; }), was = T.log.length;
  for (let i = 0; i < 400; i++) kill(); off();
  ok('Nie mehr als einer in 6 s', tight === 0 && T.log.length > was, `${T.log.length - was} in ${Math.round(400 * 0.6)} s`);
  const c = T.log.length; for (let i = 0; i < 60; i++) { kill({ replay: true }); kill({ from: 'me', to: 'b1' }); kill({ from: null }); kill({ to: 'b1' }); T.go(4); }
  ok('Wiederholung, eigener Kill und Unfall zählen nicht', T.log.length === c);
  bot.alive = true; me.alive = false; T.go(7); let dead = 0; for (let i = 0; i < 60; i++) { T.bus.emit('kill', { from: 'b1', to: 'me' }); bot.alive = false; T.go(1); dead += T.log.length - c; bot.alive = true; T.go(6); }
  ok('Stirbt der Bot vorher, klebt er nicht', dead === 0);
}
console.log(bad ? `\n${bad} Fehler` : '\nalles gut');
process.exit(bad ? 1 : 0);
