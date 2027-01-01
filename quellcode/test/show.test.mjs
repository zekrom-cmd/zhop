// Kill der Runde und Siegerehrung ohne Browser: node test/show.test.mjs
import { World, makeBrush } from '../js/world.js';
import { createBus } from '../js/bus.js';
import { createGame } from '../js/game.js';
import { M } from '../js/move.js';
import { buildMap } from '../js/map.js';
import { MAPS } from '../modules/maps/index.js';
import { createRecorder, createReplay, createPodium } from '../js/show.js';

let bad = 0;
const ok = (c, t, x = '') => { if (!c) bad++; console.log(c ? 'ok    ' : 'FEHLER', t, x); };
console.error = (...a) => { bad++; console.log('FEHLER', 'Ausnahme in einem Ereignis:', ...a.map(String)); }; // js/bus.js schluckt sie sonst
const box = (x0, y0, z0, x1, y1, z1) => makeBrush([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], [[0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]], { foot: 'stone' });
const W = 21, SLOTS = 16; // Aufbau eines Bildes in js/show.js

// Kamera wie die von three, soweit js/show.js sie braucht
function lens() {
  const c = { fov: 60, aspect: 16 / 9, view: null, position: { x: 0, y: 0, z: 0, set(x, y, z) { Object.assign(this, { x, y, z }); } }, rotation: { x: 0, y: 0, set(x, y) { this.x = x; this.y = y; } } };
  c.lookAt = (x, y, z) => { const p = c.position, dx = x - p.x, dy = y - p.y, dz = z - p.z; c.rotation.set(Math.atan2(dy, Math.hypot(dx, dz)), Math.atan2(-dx, -dz)); };
  c.rotateY = (a) => { c.rotation.y += a; };
  c.setFov = (deg) => { c.fov = 2 * Math.atan(Math.tan(deg * Math.PI / 360) * 9 / 16) * 180 / Math.PI; };
  // Wo landet ein Punkt im Bild? -1 bis 1, d = Entfernung nach vorn
  c.at = ({ x, y, z }) => {
    const p = c.position, X = x - p.x, Y = y - p.y, Z = z - p.z, sy = Math.sin(c.rotation.y), cy = Math.cos(c.rotation.y), sp = Math.sin(c.rotation.x), cp = Math.cos(c.rotation.x);
    const f = -X * sy - Z * cy, d = f * cp + Y * sp, t = Math.tan(c.fov * Math.PI / 360), V = c.view;
    return { d, x: (X * cy - Z * sy) / (d * t * c.aspect) - (V ? 2 * V.offsetX / V.fullWidth : 0), y: (Y * cp - f * sp) / (d * t) + (V ? 2 * V.offsetY / V.fullHeight : 0) };
  };
  return c;
}
function setup({ rules = 'ffa', walls = [], people = 3 } = {}) {
  let r = 7;
  const rng = () => (r = (r * 16807) % 2147483647) / 2147483647, solids = [box(-90, -1, -90, 90, 0, 90), ...walls];
  const map = { id: 'probe', solids, spawns: [[-70, -70], [70, 70], [-70, 70], [70, -70]].map(([x, z]) => ({ x, y: 0, z, yaw: 0 })), killY: -4, min: [-90, -5, -90], max: [90, 10, 90] };
  const world = new World(solids), bus = createBus(), G = createGame({ map, world, bus, rules, rng }), rec = createRecorder({ bus, G: () => G });
  G.add({ id: 'me', name: 'Ich', kind: 'me' });
  for (let i = 1; i < people; i++) G.add({ id: 'b' + i, name: 'Bot ' + i, kind: 'bot' });
  let clip = null;
  bus.on('match', (d) => { if (d.phase === 'play') rec.start(); else clip = rec.stop(); });
  G.restart(300); for (const f of G.fighters) if (!f.alive) G.spawn(f); // alle gleich da statt einer nach dem anderen
  const go = new Map(), idle = { f: 0, r: 0, pitch: 0, jump: false, jumpTap: false, slide: false, hook: false, hookTap: false, fire: false, fireTap: false, ads: false, reload: false, slot: -1 };
  const run = (sec) => { for (let i = 0; i < sec / M.tick && G.match.phase === 'play'; i++) { G.tick(M.tick, new Map(G.fighters.map((f) => [f.id, { ...idle, yaw: f.yaw, ...go.get(f.id) }]))); if (G.match.phase === 'play') { G.smooth(1); rec.sample(G.time); } } };
  const put = (f, x, z, yaw = 0) => { Object.assign(f.s, { x, y: 0, z, vx: 0, vy: 0, vz: 0 }); f.yaw = yaw; f.protect = 0; };
  const kill = (k, f, slot = 0) => G.damage({ from: k?.id ?? f.id, to: f.id, dmg: 500, slot, head: false });
  const [me, a, b] = G.fighters;
  return { G, map, world, bus, rec, go, run, put, kill, me, a, b, end: () => { if (G.match.phase === 'play') { G.match.left = 0; run(M.tick); } return clip; } };
}
const row = (c, i, id) => { const o = i * SLOTS * W + c.who.findIndex((w) => w?.id === id) * W; return c.D.subarray(o, o + W); };
const watch = (S, clip) => { const cam = lens(), R = createReplay({ clip, bus: S.bus, world: S.world, map: S.map, camera: cam, setFov: cam.setFov }); return { cam, R }; };

/* ---- Ausschnitt */
{
  const S = setup(), { G, me, a, b } = S;
  S.put(me, 0, 0); S.put(a, 0, -8); S.go.set('me', { f: 1 }); S.run(1);
  S.kill(b, me); S.run(1.5); G.spawn(me); S.put(me, 30, 0); S.run(1.8);
  S.put(a, 30, me.s.z - 8); S.kill(me, a); S.run(2);
  const c = S.end();
  ok(c?.by === 'me' && c.to === 'b1', 'Mein Kill wird gezeigt');
  ok([...c.T.keys()].filter((i) => c.T[i] <= c.t).every((i) => row(c, i, 'me')[0] === 1 && row(c, i, 'me')[1] > 25), 'Held lebt vom ersten Bild an und steht nicht mehr am Ort seines Todes', `${(c.t - c.T[0]).toFixed(2)} s Anlauf`);
  ok(c.t - c.T[0] > 1.6 && Math.abs(c.T.at(-1) - c.t - 1.2) < 0.05, 'Danach noch 1,2 s', (c.T.at(-1) - c.t).toFixed(2));
  ok(c.count === 1, 'Kills aus dem Leben davor zählen nicht als Serie');
}
{
  const S = setup(), { me, a, b } = S;
  S.put(me, 0, 0); S.put(a, 0, -8); S.run(3); S.kill(b, me); S.run(0.4); S.kill(me, a); S.run(2); // meine Rakete war noch unterwegs
  const c = S.end();
  ok(c.by === 'b2' || row(c, 0, 'me')[0] === 1, 'Wer beim Treffer schon weg ist, ist wenigstens am Anfang zu sehen', c.by);
}
/* ---- Der Kill beendet die Runde oder fällt kurz davor. Online trägt jeder andere die Uhr des Servers, und die läuft schon viel länger. */
for (const [wait, online] of [[0], [0.4], [0.4, true]]) {
  const S = setup(), { G, me, a, b } = S;
  S.put(me, 0, 0); S.put(a, 0, -30); S.go.set('me', { f: 1 }); S.go.set('b2', { f: 1, jump: true }); S.run(2);
  if (online) { b.kind = 'net'; b.s.time += 600; }
  if (wait) { S.kill(me, a); S.run(wait); } else { S.bus.on('*', (d, type) => { if (type === 'kill') G.finish(me); }); S.kill(me, a); }
  const before = me.s.z, c = S.end(), n = c.T.length;
  ok(Math.abs(c.T.at(-1) - c.t - 1.2) < 0.05, `Abpfiff ${wait} s nach dem Kill${online ? ', online' : ''}: trotzdem 1,2 s danach`, (c.T.at(-1) - c.t).toFixed(2));
  let gap = 0, off = 0;
  for (let i = 1; i < n; i++) for (const id of online ? ['me'] : ['me', 'b2']) {
    const p = row(c, i - 1, id), q = row(c, i, id), h = c.T[i] - c.T[i - 1];
    gap = Math.max(gap, h); off = Math.max(off, Math.hypot(q[1] - p[1] - p[6] * h, q[3] - p[3] - p[8] * h));
  }
  ok(gap < 0.03 && off < 0.12, 'Ruckfrei: Alle laufen weiter, wie ihr Tempo es sagt', `größte Lücke ${(gap * 1000).toFixed(0)} ms, ${(off * 100).toFixed(1)} cm neben der Bahn`);
  ok(Math.abs(me.s.z - before) < 0.1, 'Das echte Spiel bleibt dabei stehen');
}
/* ---- Kamera */
const hit = (name, S, at, need) => {
  S.run(3); S.kill(S.me, S.a, 2); S.run(2);
  const { cam, R } = watch(S, S.end()), c = R.clip;
  let inWall = 0, jump = 0, was = null, shot = null;
  for (let i = 0; i < 1500 && !R.done; i++) {
    const before = R.t; R.update(1 / 60); R.view(1 / 60);
    const p = cam.position;
    if (S.world.solid(p.x, p.y - 0.1, p.z, 0.1, 0.2)) inWall++;
    if (was) jump = Math.max(jump, Math.hypot(p.x - was.x, p.y - was.y, p.z - was.z)); was = { ...p };
    if (before < c.t && R.t >= c.t) { const q = cam.at({ x: at[0], y: 1, z: at[1] }); shot = { ...q, size: 1.8 / (2 * q.d * Math.tan(cam.fov * Math.PI / 360)), sees: S.world.sees(p.x, p.y, p.z, at[0], 1.2, at[1]) }; }
  }
  ok(shot && shot.d > 0 && Math.abs(shot.x) < 0.7 && Math.abs(shot.y) < 0.7 && shot.sees && shot.size > need, `${name}: Opfer beim Treffer gut im Bild`, shot && `x ${shot.x.toFixed(2)}, y ${shot.y.toFixed(2)}, ${(shot.size * 100).toFixed(0)} % der Bildhöhe`);
  ok(!inWall && jump < 1.6, `${name}: nie in der Wand, kein Sprung`, `größter Schritt ${jump.toFixed(2)} m je Bild`);
};
{ const S = setup(); S.put(S.me, 0, 0); S.put(S.a, 0, -9); hit('Nahkampf auf 9 m', S, [0, -9], 0.12); }
{ const S = setup(); S.put(S.me, 0, 0); S.put(S.a, 5, -60, 2); hit('Fernschuss auf 60 m', S, [5, -60], 0.3); }
{ const S = setup({ walls: [box(-20, 0, 0.6, 20, 6, 1.6)] }); S.put(S.me, 0, 0.1); S.put(S.a, 0, -14); hit('Mit dem Rücken zur Wand', S, [0, -14], 0.12); }
/* ---- Zeitlupe: Danach richten sich auch Figuren, Raketen und Effekte */
{
  const S = setup(); S.put(S.me, 0, 0); S.put(S.a, 0, -9); S.run(3); S.kill(S.me, S.a, 2); S.run(2);
  const { R } = watch(S, S.end()), from = R.t; let world = 0, low = 1, start = null;
  while (!R.done) { R.update(1 / 60); world += R.pace / 60; low = Math.min(low, R.pace); start ??= R.pace; }
  ok(start === 1 && low < 0.35 && Math.abs(world - R.t + from) < 0.03, 'pace sagt, wie schnell die Welt gerade läuft', `am Anfang ${start}, beim Treffer ${low.toFixed(2)}`);
}
/* ---- Eilpaket */
{
  const S = setup({ rules: 'paket' }), { G, me, a } = S, P = G.mode.parcel;
  S.put(me, 0, 0); S.put(a, 0, -8);
  Object.assign(P, { state: 'held', by: 'me', left: 15, hot: true }); Object.assign(G.mode.goal, { x: 60, z: 60, on: true }); S.go.set('me', { f: 0.4 }); S.run(3); S.kill(me, a); S.run(2);
  const { R } = watch(S, S.end()), Q = R.G?.mode.parcel; let held = 0, n = 0;
  while (!R.done && n < 1500) { R.update(1 / 60); n++; if (Q.state === 'held' && Q.by === 'r:me' && R.G.byId.get(Q.by) === R.hero && Q.left > 5) held++; }
  ok(held === n, 'Eilpaket: Das Bild weiß, wer es trägt', `${held} von ${n} Bildern`);
  ok(watch(setup(), S.end()).R.G !== undefined, 'Clip bleibt lesbar');
}
/* ---- Heiße Kartoffel: der knappste Untergejubelt-Moment, und das Bild weiß, wer sie hat */
{
  const S = setup({ rules: 'kartoffel' }), { G, me, a } = S, seen = [];
  S.put(me, 0, 0); S.put(a, 0, -6); S.run(5.2);
  const P = G.mode.potatoes[0], give = (left, gap) => { me.s.vx = me.s.vz = a.s.vx = a.s.vz = 0; S.put(me, 0, 0); S.put(a, 0, -6); Object.assign(P, { by: 'me', from: null, total: 20, left, got: G.time - 2 }); S.run(0.5); S.put(a, 0, -1.2); S.run(0.1); S.put(a, 0, -6); S.run(gap); };
  give(1.4, 4); // drei Sekunden nach der Übergabe geht sie hoch (POTATO.spare)
  const clip = S.end(), R = watch(S, clip).R, Q = R.G?.mode.potatoes;
  ok(clip?.tags.includes('potato') && clip.by === 'me' && clip.to === a.id, 'Heiße Kartoffel: Der Untergejubelt-Moment ist der Kill der Runde', JSON.stringify([clip?.by, clip?.to, clip?.tags]));
  let n = 0; while (!R.done && n++ < 1500) { R.update(1 / 60); const by = Q[0].by; if (by && seen.at(-1) !== by) seen.push(by); }
  ok(seen.join() === 'r:me,r:' + a.id, 'Heiße Kartoffel: Die Wiederholung zeigt die Übergabe', seen.join());
}
/* ---- Feuerwerk: Von jeder Schale (fast 20 m groß) ist neben der Endtafel viel zu sehen, auf allen Kampfkarten */
const arenas = [['kranplatz', buildMap()]];
for (const m of MAPS) if (m.mode !== 'parkour' && m.id !== 'kranplatz') arenas.push([m.id, (await m.load()).buildMap()]);
for (const [id, map] of arenas) {
  const world = new World(map.solids.filter((b) => !b.clip), map.water?.y), bus = createBus(), cam = lens(), sky = [], seen = []; let r = 5, shots = 0;
  const P = createPodium({ ranking: [1, 2, 3].map((i) => ({ name: 'S' + i, skin: i })), bus, world: new World(map.solids, map.water?.y), map, camera: cam, setFov: cam.setFov, rng: () => (r = (r * 16807) % 2147483647) / 2147483647 });
  cam.view = { enabled: true, offsetX: -0.225 * 1600, offsetY: 0, fullWidth: 1600, fullHeight: 900 }; // die Endtafel nimmt links 45 % ein
  bus.on('boom', (d) => sky.push({ d, t: P.t + 1.6 })); bus.on('shot', () => shots++);
  for (let i = 0; i < 60 * 60; i++) {
    P.update(1 / 60); P.view(1 / 60, true);
    while (sky.length && sky[0].t <= P.t) { // 1,6 s später steht sie in voller Größe
      const { d } = sky.shift(), p = cam.position, h = Math.hypot(d.x - p.x, d.z - p.z), rx = -(d.z - p.z) / h, rz = (d.x - p.x) / h; let n = 0;
      for (let k = 0; k < 13; k++) {
        const w = k * Math.PI / (k < 5 ? 2 : 4), e = k ? k < 5 ? 5 : 9.5 : 0, o = { x: d.x + rx * Math.cos(w) * e, y: d.y + Math.sin(w) * e, z: d.z + rz * Math.cos(w) * e }, q = cam.at(o);
        if (q.d > 0 && q.x > -0.1 && q.x < 1 && q.y > -1 && q.y < 1 && world.sees(p.x, p.y, p.z, o.x, o.y, o.z)) n++;
      }
      seen.push(n / 13);
    }
  }
  const mean = seen.reduce((a, v) => a + v, 0) / seen.length, poor = seen.filter((v) => v < 0.3).length;
  ok(seen.length > 40 && mean > 0.55 && poor < seen.length * 0.05, `Feuerwerk ${id}: Schalen neben der Tafel gut zu sehen`, `im Schnitt ${(mean * 100).toFixed(0)} %, fast verdeckt ${poor} von ${seen.length}`);
  ok(!shots, `Feuerwerk ${id}: nur eine Rakete je Schale`, 'das Waffenmodul lässt sie selbst steigen');
}
console.log(bad ? `${bad} Fehler` : 'alles gut');
process.exit(bad ? 1 : 0);
