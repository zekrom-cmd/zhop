// Dauerlauf ohne Bild: Spieler mit menschlichen Zufallseingaben auf allen Karten. Nichts darf haken, kleben, ruckeln oder grundlos Tempo fressen.
// Aufruf: node test/fuzz.test.mjs [karte] [minuten] [start] [leben]. Mit Leben (steht in der Meldung) läuft nur dieses eine.
import { World } from '../js/world.js';
import { M, newState, step, speedOf, push } from '../js/move.js';
import { createView } from '../js/view.js';

const MAPS = { kranplatz: '../js/map.js', freibad: '../modules/maps/freibad.js', fahrschule: '../js/school.js' }, DT = M.tick, LIFE = 20;
const [only, minutes = 3, first = 1, single] = process.argv.slice(2);
const dice = (seed) => { let a = (seed * 48271 + 11) % 2147483647; for (let i = 0; i < 5; i++) a = (a * 16807) % 2147483647; return (lo = 1, hi) => { a = (a * 16807) % 2147483647; const u = a / 2147483647; return hi === undefined ? u * lo : lo + u * (hi - lo); }; };
const clamp = (x, a, b) => Math.max(a, Math.min(b, x)), wrap = (a) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
const dir = (yaw, f, r) => [-Math.sin(yaw) * f + Math.cos(yaw) * r, -Math.cos(yaw) * f - Math.sin(yaw) * r];

function human(rnd, W) { // hält Tasten 0,1 bis 2 s, schwenkt die Maus, nimmt sich alle paar Sekunden etwas anderes vor
  let t = 0, plan = '', until = 0, yaw = rnd(-3, 3), pitch = 0, goal = yaw, look = 0, f = 1, r = 0, side = 1, omega = 2, swing = 0, keyT = 0, slideT = 0, jump = 0, slide = 0, hook = 0, hookAt = 9e9, tapAt = 9e9, tapped = -9;
  const far = (s, a, e = 0) => { const H = W.ray(s.x, s.y + 1.3, s.z, -Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e), 34); return H.brush ? H.t : 0; };
  const pick = (s) => {
    plan = ['lauf', 'halten', 'strafe', 'strafe', 'haken', 'haken', 'wand', 'wand', 'wild'][Math.floor(rnd() * 9)];
    until = t + rnd(0.8, 3.5); f = 1; r = 0; look = rnd(-0.2, 0.1); hookAt = tapAt = 9e9;
    const seen = Array.from({ length: 10 }, () => { const a = yaw + rnd(-1.8, 1.8), e = plan === 'haken' ? rnd(0, 1.1) : 0; return [far(s, a, e), a, e]; }).sort((a, b) => b[0] - a[0]);
    goal = seen[0][1];
    if (plan === 'haken' && seen[0][0] > 4) { look = seen[0][2]; hookAt = t + rnd(0.15, 0.4); until = hookAt + rnd(0.3, 2.8); if (rnd() < 0.3) tapAt = hookAt + rnd(0.1, 1.2); }
    if (plan === 'wand') goal = seen.filter((e) => e[0] > 0).at(-1)?.[1] + rnd(-1.3, 1.3) || goal;
  };
  return (s) => {
    t += DT; if (t > until) pick(s);
    let jumpTap = false, hookTap = false;
    if (plan === 'strafe') {
      if (t > keyT) { keyT = t + rnd(0.3, 0.75); side = -side; omega = rnd(0.8, 4.5); }
      swing += (-side * omega - swing) * DT * 14; yaw += swing * DT; f = s.ground ? 1 : 0; r = side;
      if (s.ground ? s.time - s.landT > 0.05 : s.vy < 0 && W.box(s.x, s.y, s.z, 0, s.vy * 0.05, 0, M.r, s.h).t < 1) tapAt = Math.min(tapAt, t + rnd(0.07));
    } else {
      yaw += clamp(wrap(goal - yaw) * 11, -9, 9) * DT; swing = 0;
      if (t > keyT) {
        keyT = t + rnd(0.1, 1.2); r = rnd() < 0.5 ? 0 : rnd() < 0.5 ? 1 : -1; if (rnd() < 0.5) goal += rnd(-1, 1); if (rnd() < 0.4) tapAt = t;
        if (plan === 'wild') { f = Math.floor(rnd() * 3) - 1; goal = yaw + rnd(-2.6, 2.6); look = rnd(-0.6, 0.8); if (rnd() < 0.2) hookAt = t; }
      }
      if (plan === 'halten') jump = t + 0.02;
      if (plan === 'wand' && s.time - s.bumpT < DT * 1.5) tapAt = Math.min(tapAt, t + rnd(0.14));
    }
    pitch += clamp((look - pitch) * 11, -8, 8) * DT;
    if (t >= tapAt && t - tapped > 0.1) { jumpTap = true; tapped = t; tapAt = 9e9; jump = Math.max(jump, t + rnd(0.05, 0.12)); }
    if (t >= hookAt) { hookTap = true; hookAt = 9e9; hook = Math.max(until - 0.2, t + 0.2); }
    if (t > slideT) { slideT = t + rnd(0.6, 4); if (rnd() < 0.5) slide = t + rnd(0.1, 2); }
    return { f, r, yaw, pitch, jump: t < jump, jumpTap, slide: t < slide, hook: t < hook, hookTap };
  };
}

async function play(name) {
  const map = (await import(MAPS[name])).buildMap(), W = new World(map.solids, map.water?.y), found = new Map(), did = {};
  // Was steht im Weg? into = Anteil des Tempos, der in eine Wand zeigt. Decken und enger werdende Spalten zählen als Wand
  const blocked = (o, h) => {
    let into = 0; const l = Math.hypot(o.vx, o.vy, o.vz), walls = [], look = [[o.vx / l * 0.3, o.vy / l * 0.3, o.vz / l * 0.3], [0, 0.1, 0], [0, 0.6, 0]];
    for (let i = 0; i < 8; i++) look.push([Math.cos(i * Math.PI / 4) * 0.25, 0, Math.sin(i * Math.PI / 4) * 0.25]);
    for (const y of [o.y, o.y + 0.2]) for (const [x, u, z] of look) { const H = W.box(o.x, y, o.z, x, u, z, M.r, h); if (H.t < 1 && H.ny < M.walk) { into = Math.max(into, H.ny < -0.2 || walls.some((n) => n[0] * H.nx + n[1] * H.nz < -0.2) ? 1 : -(o.vx * H.nx + o.vz * H.nz) / o.v); walls.push([H.nx, H.nz]); } }
    return into;
  };
  function life(seed) {
    const rnd = dice(seed), think = human(rnd, W), p = map.spawns[Math.floor(rnd() * map.spawns.length)], s = newState(p.x, p.y + 0.05, p.z), cam = { position: { set(x, y, z) { this.x = x; this.y = y; this.z = z; } }, rotation: { set() {} } };
    const me = { s, prev: { x: s.x, y: s.y, z: s.z }, view: { x: s.x, y: s.y, z: s.z } }, view = createView({ camera: cam, setFov() {} }), count = {}, path = [];
    let padT = 0, last = null, ticks = 0, still = null, quiet = 0;
    const note = (what, info = '') => { const e = found.get(what) ?? { n: 0 }; if (!e.n++) e.at = `Leben ${seed}, ${s.time.toFixed(2)} s, ${[s.x, s.y, s.z].map((v) => v.toFixed(1)).join(' ')} ${info}`; found.set(what, e); };
    const often = (what, yes, most) => { count[what] = yes ? (count[what] ?? 0) + 1 : 0; if (count[what] === most) note(what); };
    for (; ticks < LIFE / DT; ticks++) {
      const i = think(s), o = { ...s, v: speedOf(s) }, evs = [];
      me.prev.x = s.x; me.prev.y = s.y; me.prev.z = s.z;
      step(s, i, DT, W, (e) => { evs.push(e); did[e] = (did[e] ?? 0) + 1; });
      if (!Number.isFinite(s.x + s.y + s.z + s.vx + s.vy + s.vz + s.stepOff)) { note('NaN'); break; }
      let kicked = false; // Sprungplatten und Schubflächen wie in js/game.js
      for (const q of map.pads ?? []) if (s.time > padT && Math.abs(s.x - q.x) < q.r + 0.2 && Math.abs(s.z - q.z) < q.r + 0.2 && s.y > q.y - 0.2 && s.y < q.y + 0.35 && s.vy < 3) {
        if (q.vx || q.vz) { s.vx = q.vx; s.vz = q.vz; }
        s.vy = q.vy; s.ground = s.sliding = false; s.hopped = true; s.leftT = s.time; s.noStick = s.time + 0.1; s.hook = s.run = s.mantle = null; padT = s.time + 0.35; kicked = true;
      }
      for (const b of map.boosts ?? []) if (s.time > padT && s.x > b.x0 && s.x < b.x1 && s.z > b.z0 && s.z < b.z1 && Math.abs(s.y - b.y) < 0.6) { push(s, b.vx ?? 0, b.vy ?? 0, b.vz ?? 0); padT = s.time + 0.5; kicked = true; }
      if (s.y < map.killY) break;
      if (kicked || evs.includes('skim')) quiet = s.time + DT * 3;
      const v = speedOf(s), dx = s.x - o.x, dy = s.y - o.y, dz = s.z - o.z, d = Math.hypot(dx, dy, dz);
      often('steckt im Körper', W.solid(s.x, s.y + 0.01, s.z, M.r - 0.01, s.h - 0.02), 2);
      if (d > 1e-6) { const H = W.ray(o.x, o.y + 0.7, o.z, dx / d, dy / d, dz / d, d); if (H.brush && !H.brush.air) note('durch die Wand'); }
      if (!kicked && !s.hook && !o.hook && o.v > 5 && v < o.v * 0.75 && blocked(o, Math.max(o.h, s.h)) < 0.35) note('Tempo weg ohne Wand', `${o.v.toFixed(1)} -> ${v.toFixed(1)} ${evs.join(' ')}`);
      often('Haken hängt', s.hook && d < 0.01, 64);
      often('Haken bleibt', s.hook && (!i.hook || s.time - s.hook.t > M.hookMax + 0.05), 1);
      often('Wallrun ins Leere', s.run && W.box(s.x, s.y + 0.1, s.z, -s.run.x * 0.55, 0, -s.run.z * 0.55, M.r, s.h - 0.1).t === 1, 3);
      path.push([dx, dz]); if (path.length > 12) path.shift();
      if (path.reduce((n, a, k) => n + (k && a[0] * path[k - 1][0] + a[1] * path[k - 1][1] < -1e-6 && Math.hypot(...a) > 0.002 ? 1 : 0), 0) > 3) { note('zittert'); path.length = 0; }
      // 0,7 s auf der Stelle, obwohl die gedrückte Richtung frei ist, auch eine Stufe höher
      const [wx, wz] = dir(i.yaw, i.f, i.r), l = Math.hypot(wx, wz), stay = l > 0 && still && Math.hypot(s.x - still[0], s.y - still[1], s.z - still[2]) < 0.1 && wx * still[3] + wz * still[4] > 0.7 * l;
      if (!stay) still = l > 0 ? [s.x, s.y, s.z, wx / l, wz / l, s.time] : null;
      else if (s.time - still[5] > 0.7) { for (const y of [0.02, M.step]) if (W.box(s.x, s.y, s.z, 0, y, 0, M.r, s.h).t === 1 && W.box(s.x, s.y + y, s.z, wx / l * 0.6, 0, wz / l * 0.6, M.r, s.h).t > 0.7) note('steht trotz freier Bahn'); still = null; }
      // Kamera mit 64 Bildern in der Sekunde. Eine Stufe (55 cm) zeigt sie im ersten Bild zu 12 cm, mehr darf es nie sein
      if (ticks % 2) {
        me.view.x = s.x; me.view.y = s.y; me.view.z = s.z; view.update(DT * 2, me, i.yaw, i.pitch);
        const c = cam.position, now = [c.x, c.y - view.eye - view.dip, c.z, Math.max(o.v, v), Math.max(Math.abs(o.vy), Math.abs(s.vy))];
        if (last && s.time > quiet) {
          if (Math.hypot(now[0] - last[0], now[2] - last[2]) - Math.max(now[3], last[3]) * DT * 2 > 0.13) note('Kamera springt zur Seite');
          if (Math.abs(now[1] - last[1]) - Math.max(now[4], last[4]) * DT * 2 > 0.13) note('Kamera springt hoch oder runter');
        }
        last = now;
      }
    }
    return ticks;
  }
  let ticks = 0, k = 0;
  if (single) ticks = life(+single); else while (ticks * DT < minutes * 60) ticks += life(first * 10000 + k++);
  for (const [what, e] of found) console.log(`FAIL ${name}: ${what}, ${e.n}x, zuerst ${e.at}`);
  const list = ['land', 'perfect', 'walljump', 'wallrun', 'hook', 'mantle', 'slide'], idle = single ? [] : list.filter((e) => !did[e]);
  if (idle.length) console.log(`FAIL ${name}: kam nie vor: ${idle.join(', ')}`);
  console.log(`${found.size || idle.length ? '    ' : 'ok  '} ${name}: ${(ticks * DT / 60).toFixed(1)} min gespielt, ${list.map((e) => `${did[e] ?? 0} ${e}`).join(', ')}`);
  return found.size + idle.length;
}
let bad = 0;
for (const name of only ? [only] : Object.keys(MAPS)) bad += await play(name);
console.log(bad ? `\n${bad} Fehler` : '\nalles grün');
process.exit(bad ? 1 : 0);
