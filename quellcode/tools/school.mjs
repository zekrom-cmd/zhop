// Der Fahrlehrer: fährt die Fahrschule (js/school.js) einmal komplett ab und schreibt den Lauf samt Tasten nach js/school.ghost.js.
// Zugleich der Beweis, dass jede Station zu schaffen ist. Aufruf: node tools/school.mjs [--nur-testen] [--laut]
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { World } from '../js/world.js';
import { createBus } from '../js/bus.js';
import { createGame } from '../js/game.js';
import { M, speedOf } from '../js/move.js';
import { clamp, wrap } from '../js/math.js';
import { newTape, pack, STEP } from '../js/ghost.js';
import { buildMap } from '../js/school.js';
import * as logic from '../modules/weapons/logic.js';

const E = -Math.PI / 2, WE = Math.PI / 2;
const loud = process.argv.includes('--laut');

// from = nur diese Station, aus dem Stand vom Checkpoint davor (so steht man nach einem Sturz da). Ohne Angabe der ganze Kurs
export function drive({ from = null, limit = 60, rate = 7 } = {}) {
  const map = buildMap(), world = new World(map.solids, map.water.y), bus = createBus(), C = map.course;
  const G = createGame({ map, world, bus, weapons: logic, rules: 'ffa', rng: () => 0.5 });
  const me = G.add({ id: 'me', name: 'Fahrlehrer', kind: 'me', skin: 0 }), s = () => me.s;
  G.restart(0);
  const spot = from ? C.checkpoints[from - 1].back ?? C.checkpoints[from - 1] : C.start;
  G.spawn(me, { ...spot, y: spot.y + 0.05, fixed: true });
  if (from) me.course = { n: from, t0: 0, best: null, home: false, at: spot };
  const tape = newTape(), keys = [], log = [];
  let yaw = spot.yaw, pitch = -0.04, t0 = null, done = null, falls = 0, held = {}, mem = {}, n = 0;
  bus.on('course', (d) => {
    if (d.what === 'start') t0 = G.time;
    if (d.what === 'checkpoint' && from !== null) done = G.time;
    if (d.what === 'slow') log.push(`Blitzer: nur ${(d.v * 3.6).toFixed(0)} km/h`);
    if (d.what === 'checkpoint') { tape.marks.push(d.time); log.push(`${d.n}: ${d.time.toFixed(2)} s, ${(speedOf(me.s) * 3.6).toFixed(0)} km/h`); }
    if (d.what === "fall") { falls++; log.push(`Sturz an Station ${d.n + 1} bei ${mem.where}`); }
    if (d.what === 'finish') { done = d.time; log.push(`Ziel: ${d.time.toFixed(2)} s`); }
  });
  const tricks = {}; bus.on('move', (d) => { tricks[d.what] = (tricks[d.what] ?? 0) + 1; if (loud) log.push(`   ${(G.time - (t0 ?? G.time)).toFixed(2)} ${d.what} x ${me.s.x.toFixed(1)} y ${me.s.y.toFixed(1)} z ${me.s.z.toFixed(1)} v ${speedOf(me.s).toFixed(1)}`); });

  // Tasten: tap drückt einmal kurz, hold hält
  const I = () => ({ f: 0, r: 0, yaw, pitch, jump: false, jumpTap: false, slide: false, hook: false, hookTap: false, fire: false, fireTap: false, ads: false, reload: false, slot: -1 });
  let jumpT = -9;
  const tap = (i) => { if (G.time - jumpT > 0.15) { i.jumpTap = true; jumpT = G.time; } };
  const look = (goal, k = 9, max = rate) => { yaw += clamp(wrap(goal - yaw) * k, -max, max) * M.tick; };
  const nod = (goal, k = 8, max = 9) => { pitch += clamp((goal - pitch) * k, -max, max) * M.tick; };
  const to = (x, z) => Math.atan2(s().x - x, s().z - z);
  const dir = () => Math.atan2(-s().vx, -s().vz);
  const hop = (i) => { if (s().ground && G.time - jumpT > 0.15) tap(i); };
  // Nur A oder D, die ganze Kurve lang: der Blick zieht gleichmäßig mit, die Flugbahn folgt. side = 1 rechts, -1 links
  const strafe = (i, heading, side) => {
    const v = speedOf(s()), turn = clamp(v / 17 - side * wrap(heading - dir()) * 7, 0, 3); // so schnell soll die Bahn drehen, Kurvenradius 17
    i.r = side;
    look(dir() + side * Math.asin(clamp((M.strafeCap - turn * v * M.tick) / v, -1, 1)), 40);
  };

  const road = (x, z, ahead) => { // Mittellinie der S-Kurve, Punkt voraus
    const R = 17; let a;
    if (x < 65 && z < 17.5 && x >= 48) { a = Math.atan2(z - 17, x - 48) + ahead / R; if (a < 0) return [48 + Math.cos(a) * R, 17 + Math.sin(a) * R]; a = Math.PI - a; return [82 + Math.cos(a) * R, 17 + Math.sin(a) * R]; }
    if (x < 48) { const u = x + ahead - 48; if (u < 0) return [x + ahead, 0]; a = -Math.PI / 2 + u / R; return [48 + Math.cos(a) * R, 17 + Math.sin(a) * R]; }
    a = Math.atan2(z - 17, x - 82) - ahead / R; if (a > Math.PI / 2 && x < 82) return [82 + Math.cos(a) * R, 17 + Math.sin(a) * R];
    return [Math.max(x, 82) + ahead, 34];
  };

  const stations = [
    (i) => { look(to(s().x + 9, 0)); i.f = 1; i.jump = s().x > 1.7; }, // gehalten, so steht es auf der Tafel
    (i) => {
      const [x, z] = road(s().x, s().z, 4.6), h = to(x, z);
      const far = s().x + speedOf(s()) * 0.7, gap = far > 86.2 && far < 92.7; // würde genau in der Lücke landen: erst weiterlaufen
      if (!gap) hop(i);
      if (s().x < 46 || s().x > 80) { i.f = 1; look(h); } else strafe(i, h, s().z < 17 ? 1 : -1);
    },
    (i) => {
      i.f = 1; look(to(s().x + 9, 34));
      if (s().x < 92) { if (s().ground && s().x + speedOf(s()) * 0.7 > 92.9) hop(i); return; }
      const q = s(), x = q.x;
      if (!mem.slide) {
        if (q.ground) { if (x + speedOf(q) * 0.7 < 109.6) hop(i); else if (x > 108.2) mem.slide = true; }
        else if (q.vy < 0 && q.y < 1.4 && x > 104) mem.slide = true;
      }
      i.slide = !!mem.slide && x < 115.9;
      if (x > 115.7) hop(i);
    },
    (i) => {
      const q = s();
      if (!mem.up) { // zwischen die Wände laufen und W loslassen, dann von links nach rechts nach oben
        look(q.z > 29.5 ? to(128.5, 27.5) : 0, 10); i.f = q.z > 26.2 ? 1 : 0;
        if (q.z < 26.2 && q.ground && speedOf(q) < 3) { mem.up = true; mem.side = -1; }
        return;
      }
      if (q.y > 5.25 || q.z < 16) mem.top = true;
      if (mem.top) { i.f = 1; look(to(129.5, 8)); return; }
      look(0, 8); i.r = mem.side;
      if (q.ground) { if (q.vx * mem.side > 3) hop(i); }
      else if ((q.x - 128.5) * mem.side > 1.66 && q.time - q.jumpWallT > 0.2) { tap(i); mem.side = -mem.side; }
    },
    (i) => {
      const q = s(); i.f = 1;
      if (q.ground && q.z > 0) { look(to(130.9, q.z - 7)); if (q.z < 4.7) hop(i); return; }
      if (q.z > -11.6) { look(q.run ? 0.02 : -0.12); if (q.run && q.z < -10.2) tap(i); return; }
      look(to(129, -20), 5);
    },
    (i) => {
      const q = s();
      const aim = Math.atan2(14.2 - (q.y + 1.62), Math.hypot(106 - q.x, -18 - q.z));
      if (!mem.down) { mem.down = q.ground; if (!q.ground) { mem.t ??= G.time; i.f = q.z > -12.4 ? 1 : G.time - mem.t > 0.15 ? -1 : 0; look(to(129, -19), 6); return; } } // erst landen, dann anlaufen: Der Absprung gehört zur Übung
      if (q.x > 118 && !mem.hooked) { i.f = 1; look(q.x > 125.5 ? to(124, -17) : to(106, -18), 9); nod(aim, 9); if (q.x < 123.95 && q.ground) hop(i); if (q.x < 123.2 && !q.ground && Math.abs(wrap(to(106, -18) - yaw)) < 0.04) { i.hookTap = true; mem.hooked = true; } if (mem.hooked) i.hook = true; return; }
      i.hook = !!q.hook && q.x > 106.4; nod(q.hook ? aim : -0.25, q.hook ? 6 : 4); if (!q.hook) i.f = 1;
      look(q.hook ? to(82, -18) : to(79, -14.4), 5);
    },
    (i) => {
      const q = s();
      nod(-0.1, 5);
      if (q.ground && q.x > 71) { i.f = 1; look(q.x > 80 ? to(78, -14.8) : to(66, -14.8), 8); if (q.x < 74.6) hop(i); mem.surf = false; return; }
      if (q.surf > 0 || q.time - q.surfT < 0.3) mem.surf = true;
      if (!mem.surf) { i.f = 1; look(to(62, -14.8), 5); return; }
      if (q.x > 34) { i.r = 1; look(WE - 0.02 + clamp((5.4 - q.y) * -0.05, -0.1, 0.06), 6); return; }
      i.f = 1; look(to(20, -18), 5);
    },
    (i) => {
      const q = s(); i.f = 1; look(to(-4, -18), 6); nod(-0.12, 5);
      if (q.ground) { if (q.x < 24 || q.time - q.landT < 0.1) hop(i); } else if (q.x < 18.4 && q.vy < 0 && q.y < -2.2 + 0.05 - q.vy * 0.045 * 0 + 0.12) tap(i);
      i.jump = q.x < 18.6;
    },
    (i) => {
      const q = s(); i.f = 1;
      if (q.x > -13 && !mem.shot) {
        look(to(-20, -18), 7); nod(q.x < -2.5 ? -1.42 : -0.12, 6);
        if (q.x < -9.3 && q.ground && pitch < -1.3) { hop(i); i.fire = i.fireTap = true; mem.shot = true; }
        return;
      }
      nod(-0.1, 4); look(to(-24, -18), 5);
    },
  ];

  const bits = (i) => (i.f > 0 ? 1 : 0) | (i.r < 0 ? 2 : 0) | (i.f < 0 ? 4 : 0) | (i.r > 0 ? 8 : 0) | (G.time - jumpT < 0.12 || i.jump ? 16 : 0) | (i.slide ? 32 : 0) | (i.hook ? 64 : 0) | (i.fire || G.time - (mem.fired ?? -9) < 0.15 ? 128 : 0);
  while (G.time < limit && done === null && falls < (from === null ? 3 : 1)) {
    const c = me.course?.n ?? 0;
    if (c !== n) { n = c; mem = {}; }
    const i = I();
    stations[n]?.(i);
    i.yaw = yaw; i.pitch = pitch; if (i.jumpTap) i.jump = true; if (i.fireTap) mem.fired = G.time;
    mem.where = `${s().x.toFixed(1)} ${s().y.toFixed(1)} ${s().z.toFixed(1)}`;
    const before = falls;
    G.tick(M.tick, new Map([['me', i]]));
    if (falls > before) { yaw = me.yaw; mem = {}; }
    if (t0 !== null) { tape.put(G.time - t0, me.s, yaw, pitch); while (keys.length < tape.n) keys.push(bits(i)); }
  }
  return { done, falls, log, tricks, tape, keys, G, me };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const r = drive();
  console.log(r.log.join('\n')); console.log(JSON.stringify(r.tricks));
  if (r.done === null || r.falls) { console.log(`NICHT geschafft, ${r.falls} Stürze`); process.exit(1); }
  if (!process.argv.includes('--nur-testen')) {
    const band = pack(r.tape.done(r.done, { skin: 0, name: 'Fahrlehrer' }));
    band.keys = Buffer.from(Uint8Array.from(r.keys)).toString('base64');
    const file = fileURLToPath(new URL('../js/school.ghost.js', import.meta.url));
    writeFileSync(file, `// Erzeugt von tools/school.mjs, nicht von Hand ändern. keys = gedrückte Tasten je Zeile (1 W, 2 A, 4 S, 8 D, 16 Sprung, 32 Slide, 64 Haken, 128 Schuss)\nexport const GHOST = ${JSON.stringify(band)};\n`);
    console.log(`geschrieben: ${file}, ${r.keys.length} Zeilen, ${(STEP * r.keys.length).toFixed(1)} s`);
  }
}
