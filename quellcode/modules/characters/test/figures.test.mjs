// Prüft alle Skins und Bewegungen ohne Browser: node modules/characters/test/figures.test.mjs
import { SCENES, Actor, box, slope, track } from '../demo/scenes.js';
import { Animator } from '../pose.js';
import { Burst } from '../burst.js';
import { BONE as B, NB, DIM, rot, writeMatrices, resize } from '../rig.js';
import { SKINS } from '../skins/index.js';
import { meshOf, gunOf } from '../models.js';
import * as Hit from '../../../js/hit.js';
import { M } from '../../../js/move.js';
const { HIT, headOf, hitFighter } = Hit;

let bad = 0;
const ok = (name, cond, info = '') => { console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}  ${info}`); if (!cond) bad++; };

/* ------------------------------------------------------------ Skins */
const ids = new Set(), long = [], fat = [], noNeon = [];
for (const s of SKINS) {
  ids.add(s.id);
  if (!s.name || s.name.length > 18 || !s.text || s.text.length > 60 || !Number.isFinite(s.color) || !['sleeve', 'glove', 'accent'].every((k) => Number.isFinite(s.arm?.[k]))) long.push(s.id);
  const c = meshOf(s.id);
  if (c.count / 3 > 3500 || !c.pos.every(Number.isFinite)) fat.push(`${s.id} ${c.count / 3}`);
  // Warnweste: Wie viel neongelbe Fläche trägt die Figur am Rumpf?
  let area = 0;
  for (let i = 0; i < c.count; i += 3) {
    const [r, g, b] = c.col.subarray(i * 4, i * 4 + 3);
    if (!(g > 200 && r > 170 && b < 90 && g >= r)) continue;
    const p = c.pos, a = i * 3, u = [0, 1, 2].map((k) => p[a + 3 + k] - p[a + k]), v = [0, 1, 2].map((k) => p[a + 6 + k] - p[a + k]);
    area += Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2;
  }
  if (area < 0.28) noNeon.push(`${s.id} ${area.toFixed(2)} m²`);
}
ok('Skins: eindeutige ids', ids.size === SKINS.length, `${SKINS.length} Skins`);
ok('Skins: Name, Text und Armfarben', !long.length, long.join());
ok('Skins: höchstens 3500 Dreiecke', !fat.length, fat.join());
ok('Skins: genug Neongelb am Rumpf', !noNeon.length, noNeon.join());

/* ------------------------------------------------------------ Bewegungen */
const nan = [], headOff = [], knee = [], foot = [];
for (const name of Object.keys(SCENES)) for (let slot = 0; slot < 5; slot++) {
  const S = SCENES[name], a = new Actor(name, { slot }), A = new Animator(), g = gunOf(slot), dyn = meshOf(SKINS[slot * 3 % SKINS.length].id).dyn, dt = 1 / 90;
  let low = null, since = 0, worst = 0, kn = 9, ft = 9;
  for (let t = 0, i = 0; t < S.from + S.len; t += dt, i++) {
    a.update(dt);
    if (i % 23 === 11) A.shoot(g.back, g.rise);
    if (i % 71 === 50) A.reload(1.4);
    if (i % 97 === 60) A.hurt(0.7, -0.7, 1);
    if (slot === 4 && i % 60 === 20) A.swing();
    A.update(dt, a.f, g, dyn);
    const { P, Q } = A.rig, L = a.f.s.h < M.tall;
    if (!P.every(Number.isFinite) || !Q.every(Number.isFinite)) { nan.push(`${name}/${slot} bei ${t.toFixed(2)}`); break; }
    if (L !== low) { low = L; since = 0; } else since += dt;
    const T = rot(Q, B.head * 4, 0, DIM.head, 0);
    if (since > 0.2) worst = Math.max(worst, Math.hypot(P[B.head * 3] + T[0], P[B.head * 3 + 1] + T[1] - (L ? HIT.headLow : HIT.headY), P[B.head * 3 + 2] + T[2]));
    for (const s of ['L', 'R']) {
      const p = B['thigh' + s] * 3, q = B['foot' + s] * 3, d = Math.hypot(P[p] - P[q], P[p + 1] - P[q + 1], P[p + 2] - P[q + 2]);
      kn = Math.min(kn, Math.acos(Math.max(-1, Math.min(1, (DIM.thigh ** 2 + DIM.shin ** 2 - d * d) / (2 * DIM.thigh * DIM.shin)))));
      ft = Math.min(ft, P[q + 1] - A.soles[s === 'L' ? 0 : 1].y * A.plant); // über dem Boden, auch auf Schrägen
    }
  }
  if (worst > 0.075) headOff.push(`${name}/${slot} ${worst.toFixed(3)}`);
  if (kn < 0.49) knee.push(`${name}/${slot} ${(kn * 57.3).toFixed(0)}°`);
  if (ft < 0.075 && !name.startsWith('surf')) foot.push(`${name}/${slot} ${ft.toFixed(2)}`);
}
ok('Keine kaputten Zahlen', !nan.length, nan.slice(0, 4).join(', '));
ok('Kopf bleibt in der Trefferkugel', !headOff.length, headOff.slice(0, 6).join(', '));
ok('Knie knicken nicht durch', !knee.length, knee.slice(0, 6).join(', '));
ok('Füße nicht im Boden', !foot.length, foot.slice(0, 6).join(', '));

/* ------------------------------------------------------------ Hände an der Waffe */
{
  // Maße wie bei den echten Waffen (modules/weapons/models), damit der Test ohne three läuft
  const GUNS = [
    { gripRight: [0, 0, 0.01], gripLeft: [0, 0.048, -0.246], muzzle: [0, 0.08, -0.454] }, { gripRight: [0, -0.008, 0.006], gripLeft: [0, 0.027, -0.306], muzzle: [0, 0.066, -0.517] },
    { gripRight: [0, -0.018, 0], gripLeft: [0, 0.018, -0.315], muzzle: [0, 0.074, -0.848] }, { gripRight: [0, -0.032, 0], gripLeft: [0, -0.045, -0.24], muzzle: [0, 0.103, -0.57] },
    { gripRight: [0, 0, 0], gripLeft: null, muzzle: [0, 0.32, -0.24], melee: true },
  ], off = [];
  for (const name of ['idle', 'run', 'runB', 'hop', 'slide', 'duck', 'wallR', 'surfR', 'up', 'down', 'sieger']) for (let slot = 0; slot < 5; slot++) for (const ads of [0, 1]) {
    const S = SCENES[name], a = new Actor(name, { slot, ads }), A = new Animator(), g = GUNS[slot]; let L = 0, R = 0;
    for (let t = 0, i = 0; t < S.from + S.len; t += 1 / 60, i++) {
      a.update(1 / 60); if (i % 40 === 5) slot === 4 ? A.swing() : A.shoot(0.09, 0.16); A.update(1 / 60, a.f, g, []);
      if (t < S.from + 0.1) continue;
      const { P, Q } = A.rig, w = B.weapon;
      // Abstand der Faust vom Griff. Die linke darf am Vorderschaft bis slide Meter weiter hinten sitzen
      const gap = (hand, q, slide = 0) => { let T = rot(Q, hand * 4, 0, -DIM.hand, 0); const d = [0, 1, 2].map((k) => P[hand * 3 + k] + T[k] - P[w * 3 + k]); const [i, j, k, l] = Q.subarray(w * 4, w * 4 + 4); T = rot([-i, -j, -k, l], 0, ...d); const z = T[2] - q[2]; return Math.hypot(T[0] - q[0], T[1] - q[1], z - Math.min(slide, Math.max(0, z))); };
      R = Math.max(R, gap(B.handR, g.gripRight)); if (g.gripLeft && name !== 'sieger' && (ads || name !== 'surfR')) L = Math.max(L, gap(B.handL, g.gripLeft, 0.05));
    }
    if (R > 0.02 || L > 0.045) off.push(`${name}/${slot}${ads ? ' ads' : ''} links ${(L * 100).toFixed(0)} rechts ${(R * 100).toFixed(0)} cm`);
  }
  ok('Hände sitzen an der Waffe', !off.length, off.slice(0, 6).join(', '));

  // Der rechte Unterarm liegt vor dem Rumpf und nicht in ihm. Gezählt wird, welcher Teil seiner Achse in einem Teil von Brust oder Becken steckt
  const mat = new Float32Array(NB * 12), top = { ruhig: [0, ''], tief: [0, ''] };
  const at = (b, x, y, z) => { const o = b * 12; return [0, 4, 8].map((r) => mat[o + r] * x + mat[o + r + 1] * y + mat[o + r + 2] * z + mat[o + r + 3]); };
  const inside = (T, p) => { let s = 0; for (const t of T) { const [a, b, c] = t.map((q) => q.map((v, k) => v - p[k])), [u, v, w] = [a, b, c].map((q) => Math.hypot(...q)), dot = (q, r) => q[0] * r[0] + q[1] * r[1] + q[2] * r[2]; s += Math.atan2(a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]), u * v * w + dot(a, b) * w + dot(b, c) * u + dot(c, a) * v); } return s > Math.PI; }; // Raumwinkel: 2 Pi je geschlossenes Teil um den Punkt
  for (const [name, ads, kind, pitch] of [['idle', 0, 'ruhig'], ['idle', 1, 'ruhig'], ['run', 0, 'ruhig'], ['run', 1, 'ruhig'], ['hop', 0, 'ruhig'], ['duck', 0, 'ruhig'], ['idle', 0, 'ruhig', -0.3], ['slide', 0, 'tief'], ['idle', 0, 'tief', -0.8]]) for (let slot = 0; slot < 4; slot++) {
    const S = SCENES[name], a = new Actor(name, { slot, ads, pitch }), A = new Animator(); for (let t = 0; t < S.from + S.len * 0.5; t += 1 / 60) { a.update(1 / 60); A.update(1 / 60, a.f, GUNS[slot], []); }
    writeMatrices(A.rig, mat, 0, 0, 0, 0, 0);
    for (const s of SKINS) {
      const m = meshOf(s.id), T = []; for (let i = 0; i < m.count; i += 3) if (m.meta[i * 4] === B.chest || m.meta[i * 4] === B.hips) T.push([0, 1, 2].map((k) => at(m.meta[i * 4], ...m.pos.subarray((i + k) * 3, (i + k) * 3 + 3))));
      let n = 0; for (let i = 0; i <= 10; i++) n += inside(T, at(B.foreR, 0, -DIM.fore * i / 10, 0)) / 11;
      if (n > top[kind][0]) top[kind] = [n, `${name}${ads ? ' ads' : ''}${pitch ? ' ' + pitch : ''}/${slot} ${s.id}`];
    }
  }
  ok('Unterarm steckt nicht im Bauch', top.ruhig[0] < 0.1 && top.tief[0] < 0.1, Object.entries(top).map(([k, [n, who]]) => `${k} ${(n * 100).toFixed(0)} % (${who})`).join(', '));
}

/* ------------------------------------------------------------ Vor der Wand: Waffe hoch, mit Platz bleibt alles beim Alten */
{
  const { worldModel } = await import('../../weapons/world-models.js'), { useWorldModels } = await import('../models.js'), { box } = await import('../demo/scenes.js'), { World } = await import('../../../js/world.js'), { newState } = await import('../../../js/move.js');
  const DT = 1 / 60, SHOW = new Set([B.weapon, B.handL, B.handR]), mat = new Float32Array(NB * 12);
  // Wand 12 cm dick wie bei den offenen Containern, ihre Fläche liegt bei z = 0, die Figur steht bei z > 0 und schaut hinein
  const floor = box(-50, -1, -50, 50, 0, 50), wall = new World([floor, box(-9, 0, -0.12, 9, 3, 0)]), door = new World([floor, box(0, 0, -0.12, 9, 3, 0)]);
  const man = (slot, z, o) => { const s = Object.assign(newState(0, 0, z), { ground: true }, o); return { id: 'w', kind: 'bot', slot, ads: 0, yaw: 0, pitch: 0, alive: true, s, view: s }; };
  const corners = (m) => { const all = new Map(); for (let i = 0; i < m.count; i++) { const q = [m.meta[i * 4], ...m.pos.subarray(i * 3, i * 3 + 3)]; if (SHOW.has(q[0])) all.set(q.join(), q); } return [...all.values()]; };
  const hands = corners(meshOf('worker')), act = (A, slot) => (slot === 4 ? A.swing() : A.shoot(0.09, 0.16));
  const deep = (A, f, gun) => { let d = -9; writeMatrices(A.rig, mat, 0, f.s.x, 0, f.s.z, f.yaw); for (const L of [hands, gun]) for (const [b, x, y, z] of L) { const o = b * 12 + 8; d = Math.max(d, -mat[o] * x - mat[o + 1] * y - mat[o + 2] * z - mat[o + 3]); } return d; };
  const calm = [-9], busy = [-9], fast = [-9], shaky = [], note = (r, d, text) => { if (d > r[0]) { r[0] = d; r[1] = text; } };
  for (const real of [false, true]) {
    useWorldModels(real ? worldModel : null);
    for (let slot = 0; slot < 5; slot++) {
      const g = gunOf(slot), gun = corners(g.mesh), who = `Waffe ${slot}${real ? '' : ' (Ersatz)'}`;
      for (let w = -60; w <= 60; w += 15) for (const ads of [0, 1]) for (const h of [M.tall, M.low]) {
        const A = new Animator(), f = man(slot, 0.4, { h }); f.ads = ads; f.yaw = w / 57.3; A.world = wall;
        for (let i = 0; i < 40; i++) { if (i === 12) act(A, slot); A.update(DT, f, g, []); note(i < 12 ? calm : busy, deep(A, f, gun), `${who}, ${w}°${ads ? ', zielt' : ''}${h < M.tall ? ', geduckt' : ''}`); }
      }
      for (const v of [10, 20]) for (const w of [-35, 0, 35]) { // rennt hinein und bleibt an der Wand stehen
        const A = new Animator(), f = man(slot, 2.5, { vz: -v }); f.yaw = w / 57.3; A.world = wall;
        for (let i = 0; i < 30; i++) { f.s.z = Math.max(M.r, f.s.z - v * DT); if (f.s.z === M.r) f.s.vz = 0; A.update(DT, f, g, []); note(fast, deep(A, f, gun), `${who}, ${v} m/s, ${w}°`); }
      }
      for (const x of [-0.3, -0.2, -0.1, 0, 0.1]) { // wackelt 2 cm um eine Türkante
        const A = new Animator(), f = man(slot, 0.42); A.world = door; let lo = 1, hi = 0;
        for (let i = 0; i < 80; i++) { f.s.x = x + 0.02 * Math.sin(i / 2); f.s.vx = 0.6 * Math.cos(i / 2); A.update(DT, f, g, []); if (i > 30) { lo = Math.min(lo, A.near); hi = Math.max(hi, A.near); } }
        if (hi - lo > 0.05) shaky.push(`${who} bei ${x} m: ${lo.toFixed(2)} bis ${hi.toFixed(2)}`);
      }
    }
  }
  const cm = ([d, text]) => `${(d * 100).toFixed(1)} cm (${text})`;
  ok('Waffe ragt nicht durch die Wand', calm[0] < 0.02 && busy[0] < 0.04 && fast[0] < 0.06, `tiefster Punkt in der Wand: ruhig ${cm(calm)}, Schuss und Schlag ${cm(busy)}, Anlauf ${cm(fast)}`);
  ok('An der Türkante flattert nichts', !shaky.length, shaky.slice(0, 4).join(', '));

  // Zwei gleiche Figuren, nur eine kennt die Karte: Ohne Wand vor der Waffe müssen sie sich genau gleich bewegen, auch beim Wallrun
  const other = [];
  for (const name of ['look', 'run', 'hop', 'slide', 'duck', 'down', 'hook', 'wallL', 'wallR', 'Wand 1,3 m vor ihm']) for (let slot = 0; slot < (name.startsWith('wall') ? 4 : 5); slot++) {
    const a = SCENES[name] ? new Actor(name, { slot }) : { f: man(slot, 1.3), world: wall, update() {} }, A = new Animator(), E = new Animator(); let same = true;
    A.world = a.world; A.t = E.t; A.phase = E.phase;
    for (let i = 0; i < 90; i++) { a.update(DT); for (const X of [A, E]) { if (i % 30 === 5) act(X, slot); X.update(DT, a.f, gunOf(slot), []); } same &&= A.rig.P.every((v, k) => v === E.rig.P[k]) && A.rig.Q.every((v, k) => v === E.rig.Q[k]); }
    if (!same) other.push(`${name}/${slot}`);
  }
  ok('Mit Platz ändert sich nichts', !other.length, other.join(', '));

  const A = new Animator(), f = man(4, 0); let far = 0; for (let i = 0; i < 30; i++) A.update(DT, f, gunOf(4), []);
  const rest = [...A.muzzle]; A.swing(); for (let i = 0; i < 25; i++) { A.update(DT, f, gunOf(4), []); far = Math.max(far, Math.hypot(...rest.map((v, k) => A.muzzle[k] - v))); }
  ok('Zange schlägt sichtbar zu', far > 0.4, `${far.toFixed(2)} m`);
  useWorldModels(null);
}

/* ------------------------------------------------------------ Nichts zuckt: Kein Gelenk springt von einem Bild zum nächsten */
{
  const DT = 1 / 64, JOINTS = ['hips', 'chest', 'footL', 'footR', 'shinL', 'shinR', 'foreL', 'foreR'], jumpy = [];
  const base = (o) => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, h: M.tall, ground: true, sliding: false, run: null, hook: null, mantle: null, surf: 0, jumpWallT: -9, lastWall: null, impact: 0, ...o });
  const CASES = {
    'rückwärts sliden': (t, i) => ({ s: { sliding: true, h: M.low, vx: i % 2 ? 0.01 : -0.01, vz: 12 } }),
    'beim Sliden umdrehen': (t) => ({ yaw: t * 5, s: { sliding: true, h: M.low, vz: -13 } }),
    'links und rechts tippeln': (t) => ({ s: { vx: Math.max(-9.5, Math.min(9.5, Math.sin(t * 8) * 14)) } }),
    'gegen die Wand rutschen': (t) => ({ s: { sliding: t % 1 < 0.6, h: t % 1 < 0.6 ? M.low : M.tall, vx: t % 1 < 0.6 ? -11 : 2, vz: t % 1 < 0.6 ? 6 : 5 } }),
    'perfekt hüpfen': (t, i) => ({ s: { ground: i % 40 === 0, vz: -14, vy: 8.7 - (i % 40) / 39 * 17.4 } }),
    'Walljump aus der Luft': (t, i) => { const n = Math.floor(i / 36), d = n % 2 ? 1 : -1; return { s: { ground: false, vx: 7 * d, vz: -9, vy: 8.7 - (i % 36) / 35 * 15, jumpWallT: n, lastWall: { x: d, y: 0, z: 0 } } }; },
  };
  for (const [name, at] of Object.entries(CASES)) {
    const A = new Animator(); let p1 = null, p2 = null, top = 0, who = '';
    for (let i = 0; i < 260; i++) {
      const c = at(i * DT, i), f = { id: 'z', kind: 'bot', slot: 0, ads: 0, yaw: c.yaw ?? 0, pitch: 0, alive: true, s: base(c.s) }; f.view = f.s;
      A.update(DT, f, gunOf(0), []);
      const now = Float64Array.from(A.rig.P);
      if (p2 && i > 20) for (const j of JOINTS) { const o = B[j] * 3, d = Math.hypot(...[0, 1, 2].map((k) => now[o + k] - 2 * p1[o + k] + p2[o + k])); if (d > top) { top = d; who = j; } }
      p2 = p1; p1 = now;
    }
    if (top > 0.4) jumpy.push(`${name}: ${who} ${top.toFixed(2)} m`);
  }
  ok('Nichts zuckt', !jumpy.length, jumpy.join(', '));
}

/* ------------------------------------------------------------ Kutter: Jede Patrone ist ein eigenes Ereignis. Die Waffe bleibt gekippt, nur die linke Hand pendelt zwischen Gürtel und Ladeschacht */
{
  const THREE = await import('../../../js/vendor/three.module.min.js'), { createCharacters } = await import('../index.js'), { useWorldModels } = await import('../models.js'), { worldModel } = await import('../../weapons/world-models.js');
  const { WEAPONS, newWeapons, tick } = await import('../../weapons/logic.js'), { TIMING } = await import('../../weapons/timing.js');
  const on = {}, chars = createCharacters({ THREE, scene: new THREE.Scene(), bus: { on(type, fn) { on[type] = fn; } }, worldModel, slots: 4 }), cam = new THREE.PerspectiveCamera(), DT = 1 / 120;
  const gap = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), angle = (a, b) => Math.acos(Math.min(1, Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]))) * 360 / Math.PI;
  // Ereignisse aus der echten Waffenlogik: Drei Patronen fehlen, R bei 0,1 s, dazu weitere Tasten
  const record = (keys) => {
    const a = new Actor('idle', { slot: 1 }), log = []; a.f.w = newWeapons(); a.f.w.ammo[1] -= 3;
    for (let t = 0; t < 1.9; t += M.tick) tick(a.f, { reload: t > 0.1 && t < 0.2, ...keys?.(t) }, M.tick, { world: a.world, fighters: [a.f], rng: () => 0.5, time: t, emit: (type, e) => { if (on[type]) log.push({ t, type, e }); } });
    return log;
  };
  // Spielt sie ab. Ein Zwilling macht alles mit, nur das Nachladen nicht. turn, hand = so viel weiter als seine bewegen sich Waffe (Grad) und linke Hand (m) höchstens in einem Bild.
  // film, je Bild: tilt = Winkel zwischen beiden Waffen, apart = Abstand der linken Hände, port = linke Hand bis Ladeschacht. ads = 1: Beim ersten Ereignis zielt er noch
  const play = (log, dt, { scene = 'idle', ads = 0 } = {}) => {
    const two = [0, 1].map(() => new Actor(scene, { slot: 1, ads })), F = two.map((a) => a.f), film = []; let turn = 0, hand = 0, k = 0, was = null;
    chars.clear(); chars.world = two[0].world;
    for (let t = 0; t < log.at(-1).t + 1.6; t += dt) {
      for (; log[k]?.t <= t; k++) for (const f of F) { const { type, e } = log[k]; if (type === 'switch') f.slot = e.slot; if (type !== 'reload' || f === F[0]) on[type]({ ...e, id: f.id }); }
      for (const a of two) { a.f.ads = Math.max(0, ads - Math.max(0, t - log[0].t) * 1.25 / WEAPONS[1].adsTime); a.update(dt); }
      chars.update(dt, F, null, cam);
      const now = F.map((f) => {
        const A = chars.animOf(f.id), { P, Q } = A.rig, at = (b, x, y, z) => rot(Q, b * 4, x, y, z).map((v, i) => P[b * 3 + i] + v); if (!t) A.t = A.phase = 0;
        return { gun: Q.slice(B.weapon * 4, B.weapon * 4 + 4), fist: at(B.handL, 0, -DIM.hand, 0), port: at(B.weapon, 0, 0.008, -0.121) };
      }), [a, z] = now;
      if (t > 0.05) { const [w, g] = was.map((x, i) => [angle(now[i].gun, x.gun), gap(now[i].fist, x.fist)]).reduce((p, q) => [p[0] - q[0], p[1] - q[1]]); turn = Math.max(turn, w); hand = Math.max(hand, g); }
      was = now; film.push({ t, tilt: angle(a.gun, z.gun), apart: gap(a.fist, z.fist), port: gap(a.fist, a.port) });
    }
    return { turn, hand, film };
  };
  const during = ({ film }, from, to, key, pick) => pick(...film.filter(({ t }) => t >= from && t <= to).map((x) => x[key]));

  // Größter Schritt pro Bild. Bei viermal so vielen Bildern muss er viermal so klein sein, ein echter Sprung bleibt gleich groß
  const full = record(), shells = full.filter(({ e }) => e.part === 'shell'), jumpy = [], calm = [], moments = [0.2, 0.35, 0.5, 0.65, 0.8, 0.95, 1.1, 1.25, 1.4, 1.55];
  for (const [name, logs, ads] of [
    ['drei Patronen', [full]], ['R beim Zielen', [full], 1],
    ['Schuss bricht ab', moments.map((c) => record((t) => ({ fire: t > c && t < c + 0.05 })))], ['Waffenwechsel', moments.map((c) => record((t) => ({ slot: t > c ? 0 : 1 })))],
  ]) for (const fps of [60, 240]) {
    let turn = 0, hand = 0; for (const log of logs) { const R = play(log, 1 / fps, { ads }); turn = Math.max(turn, R.turn); hand = Math.max(hand, R.hand); }
    const text = `${name} ${turn.toFixed(1)}° und ${(hand * 100).toFixed(1)} cm`; if (fps === 60) calm.push(text);
    if (turn > 270 / fps || hand > 4.8 / fps) jumpy.push(`${text} bei ${fps} Bildern/s`);
  }
  ok('Kutter lädt ohne Zucken', full.length === 5 && !jumpy.length, (jumpy.length ? jumpy : calm).join(', '));

  const R = play(full, DT), trips = shells.map(({ t, e }) => { const x = t + e.t * TIMING.shotgun.shell.in; return [during(R, t - 0.1, x, 'port', Math.max), during(R, x - DT, x + DT, 'port', Math.min)]; });
  ok('Jede Patrone kommt vom Gürtel und steckt pünktlich', trips.every(([far, near]) => far > 0.3 && near < 0.09), trips.map((x) => x.map((v) => (v * 100).toFixed(0)).join(' -> ') + ' cm').join(', '));

  // Online: 60 ms Zittern, eine Patrone fehlt, close fehlt. Dazwischen kippt sie nicht zurück, danach bleibt nichts hängen
  const shift = (d) => full.map((x, i) => ({ ...x, t: x.t + (i % 2 ? d : -d) })), hang = [], low = [];
  for (const [name, log] of Object.entries({ pünktlich: full, 'früh und spät': shift(0.06), 'spät und früh': shift(-0.06), 'Patrone fehlt': full.filter((x) => x !== shells[1]), 'close fehlt': full.slice(0, 4) })) {
    const R = play(log, DT), tilt = during(R, full[1].t, full[4].t, 'tilt', Math.min), end = R.film.at(-1); low.push(`${name} ${tilt.toFixed(0)}°`);
    if (tilt < 18 || end.tilt > 0.1 || end.apart > 0.001) hang.push(`${name}: ${tilt.toFixed(0)}°, am Ende ${end.tilt.toFixed(1)}° und ${(end.apart * 100).toFixed(1)} cm`);
  }
  ok('Kutter bleibt in der Ladehaltung, bis er voll ist', !hang.length, (hang.length ? hang : low).join(', '));

  const most = (scene, key) => during(play(full, DT, { scene }), 0.7, 1.1, key, Math.max), hook = most('hook', 'apart'), wall = most('wand', 'tilt'), joy = most('sieger', 'apart');
  ok('Haken, Wand und Siegerehrung gehen vor', hook < 0.002 && wall < 1 && joy < 0.002, `Hand am Seil ${(hook * 1000).toFixed(1)} mm, Waffe vor der Wand ${wall.toFixed(1)}°, Jubel ${(joy * 1000).toFixed(1)} mm`);

  const mag = [{ t: 1.4 }, { t: 1.4, part: 'mag' }].map((e) => play([{ t: 0.1, type: 'reload', e }], DT).film.map((x) => x.tilt));
  ok('Ohne part ist es ein Magazin', Math.max(...mag[0]) > 20 && mag[0].every((v, i) => v === mag[1][i]), `${Math.max(...mag[0]).toFixed(0)}° gekippt`);
  chars.dispose(); useWorldModels(null);
}

/* ------------------------------------------------------------ Füße auf der Schräge: Sohlen liegen auf, stecken nicht im Boden, und zwischen eben und schräg zuckt nichts */
if (!Hit.settle) console.log('     Schrägen übersprungen, js/hit.js ist noch ohne settle'); else {
  const mesh = meshOf('worker'), mat = new Float32Array(NB * 12), DT = 1 / 64, off = [], cm = (v) => (v * 100).toFixed(1), worst = { stand: 0, fold: 0, over: 0, deep: 0, jump: 0 };
  const sole = ['footL', 'footR'].map((b) => [...new Set(Array.from({ length: mesh.count }, (_, i) => i).filter((i) => mesh.meta[i * 4] === B[b] && mesh.pos[i * 3 + 1] < -0.09).map((i) => [...mesh.pos.subarray(i * 3, i * 3 + 3)].join()))].map((q) => [B[b] * 12, ...q.split(',').map(Number)]));
  // Spielt einen Ablauf. Je Bild: Abstand der Sohlen zum Boden [tiefster, höchster Punkt je Fuß], größter Ruck eines Gelenks
  const play = (S, seen) => {
    SCENES.probe = S;
    const a = new Actor('probe', {}), A = new Animator(), W = A.world = a.world, v = a.f.view; let p1 = null, p2 = null; A.t = A.phase = 0;
    for (let t = 0; t < S.from + S.len; t += DT) {
      a.update(DT); A.update(DT, a.f, gunOf(0), []);
      const now = Float64Array.from(A.rig.P); let jump = 0;
      if (p2) for (const j of ['hips', 'chest', 'footL', 'footR', 'shinL', 'shinR', 'foreL', 'foreR']) { const o = B[j] * 3; jump = Math.max(jump, Math.hypot(...[0, 1, 2].map((k) => now[o + k] - 2 * p1[o + k] + p2[o + k]))); }
      p2 = p1; p1 = now;
      if (t < S.from) continue;
      writeMatrices(A.rig, mat, 0, v.x, v.y - a.f.s.sag, v.z, a.f.yaw);
      seen(sole.map((list) => { let lo = 9, hi = -9; for (const [o, X, Y, Z] of list) { const [x, y, z] = [0, 4, 8].map((k) => mat[o + k] * X + mat[o + k + 1] * Y + mat[o + k + 2] * Z + mat[o + k + 3]), H = W.ray(x, y + 1, z, 0, -1, 0, 9), d = (H.t - 1) * H.ny; lo = Math.min(lo, d); hi = Math.max(hi, d); } return [lo, hi]; }), jump, a.f.s);
    }
    delete SCENES.probe;
  };
  const start = [0, 0.4, 0], dirs = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => i * Math.PI / 4), fwd = (yaw, v, deg) => [-Math.sin(yaw) * v, Math.cos(yaw) * v * Math.tan(deg * Math.PI / 180), -Math.cos(yaw) * v];
  for (const deg of [15, 30, 37]) {
    const solids = [slope(deg, 90)], grad = (w) => `${deg}° ${Math.round(w * 57.3)}°`;
    for (const yaw of dirs) {
      let d = 0; play({ solids, start, from: 1, len: 0.1, keys: () => ({ yaw }) }, (feet) => { d = Math.max(d, ...feet.flat().map(Math.abs)); });
      worst.stand = Math.max(worst.stand, d); if (d > 0.05) off.push(`stehen ${grad(yaw)}: ${cm(d)} cm`);
    }
    for (const yaw of dirs.filter((_, i) => i % 2 === 0)) for (const [name, S] of Object.entries({
      vorwärts: { from: 0.8, len: 0.5, keys: () => ({ yaw, f: 1 }) }, rückwärts: { from: 0.8, len: 0.5, keys: () => ({ yaw, f: -1 }) }, seitwärts: { from: 0.8, len: 0.5, keys: () => ({ yaw, r: 1 }) },
      geduckt: { from: 0.8, len: 0.6, keys: () => ({ yaw, f: 1, slide: true }) }, rutschen: { from: 0.5, len: 0.5, vel: fwd(yaw, 12, deg), keys: (t) => ({ yaw, f: 1, slide: t > 0.2 }) },
    })) {
      let deep = 9, n = 0, down = 0;
      play({ solids, start, ...S }, (feet) => { const d = Math.min(feet[0][0], feet[1][0]); deep = Math.min(deep, d); n++; if (d < 0.02) down++; });
      worst.deep = Math.min(worst.deep, deep);
      if (deep < -0.06 || down < n * 0.3) off.push(`${name} ${grad(yaw)}: ${cm(deep)} cm, ${Math.round(down / n * 100)} % am Boden`);
    }
  }
  // Quer über den Knick zwischen zwei Flächen (Steigung a, dann b): Fuß einer Rampe, Mulde, Kuppe. Die Box liegt schon oder noch auf der anderen Fläche auf, die Sohlen trotzdem auf ihrer
  for (const [a, b] of [[0, 15], [0, 22], [0, 37], [15, 37], [15, 0], [22, 0], [37, 0], [37, 15]]) {
    const [p, q] = [a, b].map((w) => Math.tan(w * Math.PI / 180)), solids = [track(9, [90, -90 * p], [0, 0], [0, -99], [90, -99]), track(9, [0, 0], [-90, 90 * q], [-90, -99], [0, -99])], top = (z) => -z * (z > 0 ? p : q);
    for (const [view, yaw] of [['bergauf', 0], ['quer', Math.PI / 2], ['bergab', Math.PI]]) {
      for (const slide of [false, true]) for (let i = -6; i <= 6; i++) { // Mitte von 0,6 m davor bis 0,6 m dahinter
        const z = i / 10; let d = 0; play({ solids, start: [0, top(z - M.r) + 0.002, z], from: 0.5, len: 0.02, keys: () => ({ yaw, slide }) }, (feet) => { d = Math.max(d, ...feet.map((f) => Math.abs(f[0]))); });
        worst.fold = Math.max(worst.fold, d); if (d > 0.04) off.push(`${slide ? 'hocken' : 'stehen'} ${view} zwischen ${a}° und ${b}°, bei ${z} m: ${cm(d)} cm`);
      }
      for (const way of [-1, 1]) for (const [name, v, slide] of [['laufen', 9, false], ['rutschen', 10, true]]) { // und mit Tempo darüber, bergauf und bergab
        const z = -5 * way, on = z > 0 ? p : q, walk = [Math.cos(yaw) * -way, Math.sin(yaw) * -way]; let deep = 0, high = 0;
        play({ solids, start: [0, top(z - M.r) + 0.002, z], vel: [0, -way * v * on, way * v], from: 0, len: 7 / v, keys: () => ({ yaw, f: walk[0], r: walk[1], slide }) }, (feet, jump, s) => { if (!s.ground || Math.abs(s.z) > 1.2) return; const d = Math.min(feet[0][0], feet[1][0]); deep = Math.min(deep, d); high = Math.max(high, d); });
        worst.over = Math.min(worst.over, deep); if (deep < -0.05 || (slide && high > 0.1)) off.push(`${name} ${way < 0 ? 'rauf' : 'runter'}, Blick ${view}, über ${a}° und ${b}°: ${cm(deep)} bis ${cm(high)} cm`);
      }
    }
  }
  // Über einen Damm: eben, bergauf, oben entlang, bergab, eben
  const T = Math.tan(Math.PI / 6), solids = [box(-90, -1, -90, 90, 0, 90), track(9, [1 / T - 3, -1], [-2 / T - 3, 2], [-2 / T - 6, 2], [-5 / T - 6, -1])];
  for (const [name, keys] of Object.entries({
    laufen: () => ({ f: 1 }), gehen: () => ({ f: 0.6 }), rückwärts: () => ({ f: -1, yaw: Math.PI }), geduckt: () => ({ f: 1, slide: true }), 'Slide an und aus': (t) => ({ f: 1, slide: (t + 0.35) % 1.1 > 0.4 }), 'Slide über die Kante': (t) => ({ f: 1, slide: (t + 0.25) % 1.1 > 0.4 }), springen: (t) => ({ f: 1, jumpTap: t % 0.9 < 0.008 }), umdrehen: (t) => ({ f: Math.cos(t * 4), r: Math.sin(t * 4), yaw: t * 4 }),
  })) {
    let top = 0; play({ solids, from: 0.3, len: 4, keys }, (feet, jump) => { top = Math.max(top, jump); });
    worst.jump = Math.max(worst.jump, top); if (top > 0.35) off.push(`${name} über den Damm: Ruck ${top.toFixed(2)} m`);
  }
  ok('Füße auf der Schräge', !off.length, off.slice(0, Number(process.env.ALLE ?? 6)).join(', ') || `Stand ${cm(worst.stand)} cm, am Knick ${cm(worst.fold)} cm, mit Tempo darüber ${cm(worst.over)} cm, tiefste Sohle ${cm(worst.deep)} cm, größter Ruck ${worst.jump.toFixed(2)} m`);
}

/* ------------------------------------------------------------ Trefferzonen: Trifft man, was man sieht? */
const SKIP = new Set([B.weapon, B.dyn0, B.dyn1, B.dyn2, B.dyn3, B.dyn4, B.dyn5, B.back]);
function look(skin, scene, at, twist) {
  const S = SCENES[scene], a = new Actor(scene, {}), A = new Animator(), mesh = meshOf(skin), mat = new Float32Array(NB * 12);
  for (let t = 0; t < S.from + at; t += 1 / 120) { a.update(1 / 120); A.update(1 / 120, a.f, gunOf(0), mesh.dyn); }
  writeMatrices(A.rig, mat, 0, 0, 0, 0, a.f.yaw); if (twist) resize(mat, 0, 0, 0, 0, twist, mesh.dyn);
  const n = mesh.count, V = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const m = mesh.meta[i * 4] * 12, x = mesh.pos[i * 3], y = mesh.pos[i * 3 + 1], z = mesh.pos[i * 3 + 2];
    for (let k = 0; k < 3; k++) V[i * 3 + k] = mat[m + k * 4] * x + mat[m + k * 4 + 1] * y + mat[m + k * 4 + 2] * z + mat[m + k * 4 + 3];
  }
  // Von acht Seiten ein Raster von Strahlen: sichtbare Figur gegen Trefferzone
  const f = { yaw: a.f.yaw, twist, s: { ...a.f.s, x: 0, y: 0, z: 0 } }, C = 0.04 * (twist?.size ?? 1), R = { seen: 0, hit: 0, zone: 0, head: 0, headHit: 0 };
  for (let d = 0; d < 8; d++) {
    const w = d / 8 * Math.PI * 2 + 0.2, dx = Math.cos(w), dz = Math.sin(w), W = 40, H = twist ? 72 : 56, pic = new Uint8Array(W * H), dep = new Float32Array(W * H).fill(1e9);
    for (let i = 0; i < n; i += 3) {
      const b = mesh.meta[i * 4]; if (SKIP.has(b)) continue;
      const p = [0, 1, 2].map((k) => { const q = (i + k) * 3; return [(-V[q] * dz + V[q + 2] * dx) / C + W / 2, V[q + 1] / C + 4, V[q] * dx + V[q + 2] * dz]; });
      const ar = (p[1][0] - p[0][0]) * (p[2][1] - p[0][1]) - (p[1][1] - p[0][1]) * (p[2][0] - p[0][0]); if (Math.abs(ar) < 1e-6) continue;
      const [x0, x1] = [Math.min(p[0][0], p[1][0], p[2][0]), Math.max(p[0][0], p[1][0], p[2][0])], [y0, y1] = [Math.min(p[0][1], p[1][1], p[2][1]), Math.max(p[0][1], p[1][1], p[2][1])];
      for (let y = Math.max(0, Math.ceil(y0 - 0.5)); y <= y1 - 0.5 && y < H; y++) for (let x = Math.max(0, Math.ceil(x0 - 0.5)); x <= x1 - 0.5 && x < W; x++) {
        const u = ((x + 0.5 - p[0][0]) * (p[2][1] - p[0][1]) - (y + 0.5 - p[0][1]) * (p[2][0] - p[0][0])) / ar, v = ((p[1][0] - p[0][0]) * (y + 0.5 - p[0][1]) - (p[1][1] - p[0][1]) * (x + 0.5 - p[0][0])) / ar;
        if (u < 0 || v < 0 || u + v > 1) continue;
        const z = p[0][2] + u * (p[1][2] - p[0][2]) + v * (p[2][2] - p[0][2]);
        if (z < dep[y * W + x]) { dep[y * W + x] = z; pic[y * W + x] = b === B.head || b === B.hat ? 2 : 1; }
      }
    }
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const s = (x + 0.5 - W / 2) * C, h = hitFighter(f, -dz * s - dx * 10, (y + 0.5 - 4) * C, dx * s - dz * 10, dx, 0, dz, 100), v = pic[y * W + x];
      if (v) { R.seen++; if (h) R.hit++; }
      if (h) { R.zone++; if (!v) R.air = (R.air ?? 0) + 1; }
      if (v === 2) { R.head++; if (h?.head) R.headHit++; }
    }
  }
  return R;
}
const pct = (a, b) => Math.round(a / b * 100);
const table = [];
for (const [scene, at] of [['idle', 0.5], ['run', 0.1], ['runB', 0.2], ['hop', 0.4], ['slide', 0.6], ['duck', 0.5], ['wallL', 0.7], ['surfR', 0.6], ['hook', 0.8], ['up', 0.5], ['down', 0.5]]) {
  const R = look('worker', scene, at);
  table.push([scene, pct(R.hit, R.seen), pct(R.air ?? 0, R.zone), pct(R.headHit, R.head)]);
}
console.log('     Was man sieht und trifft (Figur, Luft in der Zone, Kopf):', table.map(([s, a, b, c]) => `${s} ${a}/${b}/${c}`).join('  '));
ok('Was man sieht, trifft man', table.every((r) => r[1] >= 78), `im Schnitt ${Math.round(table.reduce((a, r) => a + r[1], 0) / table.length)} %`);
ok('Kopftreffer sitzen', table.every((r) => r[3] >= 75), `im Schnitt ${Math.round(table.reduce((a, r) => a + r[3], 0) / table.length)} %`);
const heads = SKINS.map((s) => { const R = look(s.id, 'idle', 0.5); return [s.id, pct(R.headHit, R.head), pct(R.hit, R.seen)]; });
console.log('     Kopf und ganze Figur je Skin:', heads.map((h) => h.join(' ')).join(', '));
if (headOf({ s: { x: 0, y: 0, z: 0, h: M.tall } }).r === undefined) console.log('     Sonderschicht übersprungen, js/hit.js kennt noch kein twist'); else {
  // Sonderschicht: Große Köpfe und Zwerge ändern ihre Größe genau wie ihre Trefferzone (resize in rig.js, js/hit.js)
  const rows = [[1, 2.2], [0.5, 1], [0.5, 2.2]].flatMap(([size, head]) => ['idle', 'slide'].map((scene) => { const R = look('worker', scene, 0.5, { size, head }); return [`${scene} ${size}/${head}`, pct(R.hit, R.seen), pct(R.headHit, R.head)]; }));
  ok('Große Köpfe und Zwerge trifft man, wo man sie sieht', rows.every((r) => r[1] >= 78 && r[2] >= 75), rows.map(([n, a, b]) => `${n}: ${a} %, Kopf ${b} %`).join(', '));
}

/* ------------------------------------------------------------ Tod: Teile fliegen und verschwinden */
{
  const A = new Animator(), a = new Actor('run', {}), D = new Float32Array(NB * 12), mesh = meshOf('worker');
  for (let i = 0; i < 60; i++) { a.update(1 / 60); A.update(1 / 60, a.f, gunOf(0), mesh.dyn); }
  writeMatrices(A.rig, D, 0, 0, 0, 0, 0);
  const b = new Burst().start(D, 0, mesh.mass, gunOf(0).mesh.mass[B.weapon], { vx: 0, vy: 0, vz: -9, dx: 0, dy: 0, dz: -1, head: true, world: a.world, floor: 0 });
  let t = 0, fine = true, deep = 0;
  while (b.update(1 / 60, D, 0) && t < 10) { t += 1 / 60; fine &&= D.every(Number.isFinite); for (let k = 0; k < NB; k++) deep = Math.min(deep, D[k * 12 + 7]); }
  ok('Tod läuft sauber ab', fine && t > 1 && t < 5 && deep > -0.6, `${t.toFixed(1)} s, tiefster Punkt ${deep.toFixed(2)} m`);
  // Sonderschicht: Ein großer Kopf versinkt nicht im Boden, der Kopf eines Zwergs schwebt nicht darüber
  const lies = (twist) => {
    writeMatrices(A.rig, D, 0, 0, 0, 0, 0); if (twist) resize(D, 0, 0, 0, 0, twist, mesh.dyn);
    const b = new Burst().start(D, 0, mesh.mass, null, { floor: 0 }), k = (twist?.size ?? 1) * (twist?.head ?? 1);
    for (let i = 0; i < 95; i++) b.update(1 / 60, D, 0);
    return b.parts.find((p) => p.b === B.head).y / (mesh.mass[B.head].r * k);
  }, [plain, big, small] = [null, { size: 1, head: 2.2 }, { size: 0.5, head: 1 }].map(lies);
  ok('Auch große und kleine Köpfe liegen auf dem Boden', [big, small].every((v) => Math.abs(v - plain) < 0.12), `Kopfmitte in Kopfradien über dem Boden: normal ${plain.toFixed(2)}, groß ${big.toFixed(2)}, Zwerg ${small.toFixed(2)}`);
}

/* ------------------------------------------------------------ Geist: durchscheinend, ohne Schatten und Umriss, verschwindet ohne Knall */
{
  const THREE = await import('../../../js/vendor/three.module.min.js'), { createCharacters } = await import('../index.js');
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(), chars = createCharacters({ THREE, scene, slots: 4 }), C = chars.crowd;
  const [a, b] = ['run', 'hop'].map((n) => { const x = new Actor(n, {}); x.update(1 / 60); return x.f; }), both = [a, b], full = meshOf(SKINS[0].id).count + gunOf(0).mesh.count, all = () => scene.children.filter((m) => m.name === 'Geist' && m.visible).length;
  b.kind = 'replay'; b.ghost = 0.5; b.ghostColor = 0x2fd0c0;
  chars.update(1 / 60, both, null, cam); for (const m of C.ghost) m.userData.warm = true;
  const e = C.extra(1) + 12, on = C.count === full && C.ghostCount === full && all() === 3 && Math.abs(C.data[e + 3] - 0.5) < 1e-6 && C.data[e + 1] > C.data[e] * 5;
  delete b.ghost; chars.update(1 / 60, both, null, cam); const back = C.count === full * 2 && C.ghostCount === 0 && all() === 0;
  b.ghost = 1; chars.update(1 / 60, both, null, cam); b.alive = false; chars.update(1 / 60, both, null, cam); const gone = C.count === full && C.ghostCount === 0 && C.use.filter((u) => u.on).length === 1;
  ok('Geist', on && back && gone, `an ${on}, zurück ${back}, weg ${gone}`);

  // Am Hang: Der gezeichnete Kopf sitzt genau auf der Trefferkugel, Mündung und linke Hand (Blitz, Seil) an der gezeichneten Figur
  const wide = { head: 0, muzzle: 0, hand: 0 };
  for (const [name, till] of [['hill', 1.8], ['hill', 3.2], ['hillSlide', 1.4]]) {
    const x = new Actor(name, {}), f = x.f; chars.clear();
    for (let t = 0; t < till; t += M.tick) { x.update(M.tick); chars.update(M.tick, [f], null, cam); }
    const D = C.data, h = headOf(f), m = chars.handOf(f.id);
    const gap = (bone, [px, py, pz], to) => { const o = C.row(0) + bone * 12; return Math.hypot(...[to.x, to.y, to.z].map((v, k) => D[o + k * 4] * px + D[o + k * 4 + 1] * py + D[o + k * 4 + 2] * pz + D[o + k * 4 + 3] - v)); };
    wide.head = Math.max(wide.head, gap(B.head, [0, DIM.head, 0], { x: h.x + f.view.x - f.s.x, y: h.y + f.view.y - f.s.y, z: h.z + f.view.z - f.s.z })); wide.muzzle = Math.max(wide.muzzle, gap(B.weapon, gunOf(0).muzzle, f.muzzle)); wide.hand = Math.max(wide.hand, gap(B.handL, [0, -0.07, 0], m));
  }
  ok('Am Hang sitzen Kopf, Mündung und Hand richtig', wide.head < 0.01 && wide.muzzle < 0.002 && wide.hand < 0.002, Object.entries(wide).map(([k, v]) => `${k} ${(v * 1000).toFixed(1)} mm`).join(', '));
}

/* ------------------------------------------------------------ Nacht: Warnweste und Streifen leuchten, Lampen strahlen die Figuren an, am Tag ändert sich nichts */
{
  const THREE = await import('../../../js/vendor/three.module.min.js'), { createCharacters } = await import('../index.js');
  const poor = SKINS.filter((k) => { const m = meshOf(k.id), n = [0, 0]; for (let v = 0; v < m.count; v++) { const w = m.meta[v * 4 + 3]; if (w === 128) n[0]++; else if (w === 255) n[1]++; } return n[0] < 60 || n[1] < 30; });
  ok('Jeder Skin hat Warnweste und Reflexstreifen', !poor.length, poor.map((k) => k.id).join(', ') || `${SKINS.length} Skins`);

  const chars = createCharacters({ THREE, scene: new THREE.Scene(), slots: 4 }), C = chars.crowd, cam = new THREE.PerspectiveCamera(), a = new Actor('idle', {}), f = a.f;
  a.update(1 / 60);
  const night = { sun: [0.16, 0.22, 0.40], zenith: [0.012, 0.026, 0.07], horizon: [0.045, 0.06, 0.11] }, lamps = [{ x: 0, y: 5, z: 0, power: 26, reach: 17 }];
  const open = { ray: () => ({ t: 1e9, brush: null }) }, wall = { ray: () => ({ t: 1, brush: {} }) };
  const look = (map, world, x, t = 1) => { chars.clear(); chars.setWorld({ world, map }); f.view.x = f.s.x = x; for (let i = 0; i < t * 60; i++) chars.update(1 / 60, [f], null, cam); const e = C.extra(0); return { k: C.uniforms.uNight.value, r: C.data[e + 12], b: C.data[e + 14], dx: C.data[e + 3], alpha: C.data[e + 15] }; };
  const day = look({ lamps }, open, 0), near = look({ light: night, lamps }, open, 0), side = look({ light: night, lamps }, open, 5), away = look({ light: night, lamps }, open, 30), shut = look({ light: night, lamps }, wall, 0);
  ok('Lampen nur nachts, nur in der Nähe, nicht durch Wände', day.k === 0 && day.r === 0 && near.k === 1 && near.r > 0.5 && near.r > near.b * 1.5 && side.r < near.r && side.r > 0.1 && side.dx < -0.5 && away.r === 0 && shut.r === 0, `Tag ${day.r}, darunter ${near.r.toFixed(2)}, 5 m daneben ${side.r.toFixed(2)}, 30 m ${away.r}, hinter Wand ${shut.r}`);
  const spot = [{ ...lamps[0], spot: [0.9, 0.7] }], cone = [0, 5].map((x) => look({ light: night, lamps: spot }, open, x).r), flag = look({ light: { night: true, horizon: [0.56, 0.61, 0.74], zenith: [0.28, 0.4, 0.66] }, lamps }, open, 0);
  ok('Strahler leuchten nur nach unten, night: true zählt als Nacht', Math.abs(cone[0] - near.r) < 0.01 && cone[1] < side.r * 0.15 && cone[1] > 0 && flag.k === 1 && flag.r > 0.5, `darunter ${cone[0].toFixed(2)}, 5 m daneben ${cone[1].toFixed(2)}, night ${flag.k}`);
  // Aus dem Dunkeln unter die Lampe laufen: Das Licht kommt weich, nicht in einem Bild
  chars.setWorld({ world: open, map: { light: night, lamps } }); chars.clear(); f.view.x = f.s.x = 20; chars.update(1 / 60, [f], null, cam);
  let was = C.data[C.extra(0) + 12], jump = 0; for (let i = 0; i < 90; i++) { f.view.x = f.s.x = 20 - i * 0.25; chars.update(1 / 60, [f], null, cam); const r = C.data[C.extra(0) + 12]; jump = Math.max(jump, Math.abs(r - was)); was = r; }
  ok('Licht der Lampen kommt weich', jump > 0.005 && jump < 0.12, `größter Sprung ${jump.toFixed(3)} pro Bild bei 15 m/s`);
  chars.dispose();
}

/* ------------------------------------------------------------ Tempo */
{
  const list = Array.from({ length: 16 }, (_, i) => { const a = new Actor(['run', 'hop', 'slide', 'wallL', 'hook'][i % 5], { slot: i % 5 }); const A = new Animator(); A.world = a.world; return { a, A, m: meshOf(SKINS[i].id), out: new Float32Array(NB * 12) }; });
  const go = (n) => { const t0 = performance.now(); for (let i = 0; i < n; i++) for (const q of list) { q.A.update(1 / 144, q.a.f, gunOf(q.a.f.slot), q.m.dyn); writeMatrices(q.A.rig, q.out, 0, 0, 0, 0, 0); } return (performance.now() - t0) / n; };
  go(400); const ms = Math.min(go(300), go(300));
  ok('16 Figuren bewegen', ms < 0.8, `${ms.toFixed(3)} ms pro Bild`);
}
console.log(bad ? `\n${bad} Fehler` : '\nalles gut');
process.exit(bad ? 1 : 0);
