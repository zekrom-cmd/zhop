// Prüft alle Skins und Bewegungen ohne Browser: node modules/characters/test/figures.test.mjs
import { SCENES, Actor } from '../demo/scenes.js';
import { Animator } from '../pose.js';
import { Burst } from '../burst.js';
import { BONE as B, NB, DIM, rot, writeMatrices } from '../rig.js';
import { SKINS } from '../skins/index.js';
import { meshOf, gunOf } from '../models.js';
import { HIT, hitFighter } from '../../../js/hit.js';
import { M } from '../../../js/move.js';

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
      ft = Math.min(ft, P[q + 1]);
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
    { gripRight: [0, -0.018, 0], gripLeft: [0, 0.018, -0.315], muzzle: [0, 0.074, -0.848] }, { gripRight: [0, -0.032, 0], gripLeft: [0, -0.045, -0.3385], muzzle: [0, 0.103, -0.57] },
    { gripRight: [0, 0, 0], gripLeft: null, muzzle: [0, 0.32, -0.24], melee: true },
  ], off = [];
  for (const name of ['idle', 'run', 'runB', 'hop', 'slide', 'duck', 'wallR', 'surfR', 'up', 'down', 'sieger']) for (let slot = 0; slot < 5; slot++) for (const ads of [0, 1]) {
    const S = SCENES[name], a = new Actor(name, { slot, ads }), A = new Animator(), g = GUNS[slot]; let L = 0, R = 0;
    for (let t = 0, i = 0; t < S.from + S.len; t += 1 / 60, i++) {
      a.update(1 / 60); if (i % 40 === 5) slot === 4 ? A.swing() : A.shoot(0.09, 0.16); A.update(1 / 60, a.f, g, []);
      if (t < S.from + 0.1) continue;
      const { P, Q } = A.rig, w = B.weapon;
      const gap = (hand, q) => { let T = rot(Q, w * 4, q[0], q[1], q[2]); const x = P[w * 3] + T[0], y = P[w * 3 + 1] + T[1], z = P[w * 3 + 2] + T[2]; T = rot(Q, hand * 4, 0, -DIM.hand, 0); return Math.hypot(P[hand * 3] + T[0] - x, P[hand * 3 + 1] + T[1] - y, P[hand * 3 + 2] + T[2] - z); };
      R = Math.max(R, gap(B.handR, g.gripRight)); if (g.gripLeft && name !== 'sieger' && (ads || name !== 'surfR')) L = Math.max(L, gap(B.handL, g.gripLeft));
    }
    if (R > 0.02 || L > (slot === 3 ? 0.08 : 0.045)) off.push(`${name}/${slot}${ads ? ' ads' : ''} links ${(L * 100).toFixed(0)} rechts ${(R * 100).toFixed(0)} cm`);
  }
  ok('Hände sitzen an der Waffe', !off.length, off.slice(0, 6).join(', '));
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

/* ------------------------------------------------------------ Trefferzonen: Trifft man, was man sieht? */
const SKIP = new Set([B.weapon, B.dyn0, B.dyn1, B.dyn2, B.dyn3, B.dyn4, B.dyn5, B.back]);
function look(skin, scene, at) {
  const S = SCENES[scene], a = new Actor(scene, {}), A = new Animator(), mesh = meshOf(skin), mat = new Float32Array(NB * 12);
  for (let t = 0; t < S.from + at; t += 1 / 120) { a.update(1 / 120); A.update(1 / 120, a.f, gunOf(0), mesh.dyn); }
  writeMatrices(A.rig, mat, 0, 0, 0, 0, a.f.yaw);
  const n = mesh.count, V = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const m = mesh.meta[i * 4] * 12, x = mesh.pos[i * 3], y = mesh.pos[i * 3 + 1], z = mesh.pos[i * 3 + 2];
    for (let k = 0; k < 3; k++) V[i * 3 + k] = mat[m + k * 4] * x + mat[m + k * 4 + 1] * y + mat[m + k * 4 + 2] * z + mat[m + k * 4 + 3];
  }
  // Von acht Seiten ein Raster von Strahlen: sichtbare Figur gegen Trefferzone
  const f = { s: { x: 0, y: 0, z: 0, h: a.f.s.h } }, C = 0.04, R = { seen: 0, hit: 0, zone: 0, head: 0, headHit: 0 };
  for (let d = 0; d < 8; d++) {
    const w = d / 8 * Math.PI * 2 + 0.2, dx = Math.cos(w), dz = Math.sin(w), W = 40, H = 56, pic = new Uint8Array(W * H), dep = new Float32Array(W * H).fill(1e9);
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

/* ------------------------------------------------------------ Tod: Teile fliegen und verschwinden */
{
  const A = new Animator(), a = new Actor('run', {}), D = new Float32Array(NB * 12), mesh = meshOf('worker');
  for (let i = 0; i < 60; i++) { a.update(1 / 60); A.update(1 / 60, a.f, gunOf(0), mesh.dyn); }
  writeMatrices(A.rig, D, 0, 0, 0, 0, 0);
  const b = new Burst().start(D, 0, mesh.mass, gunOf(0).mesh.mass[B.weapon], { vx: 0, vy: 0, vz: -9, dx: 0, dy: 0, dz: -1, head: true, world: a.world, floor: 0 });
  let t = 0, fine = true, deep = 0;
  while (b.update(1 / 60, D, 0) && t < 10) { t += 1 / 60; fine &&= D.every(Number.isFinite); for (let k = 0; k < NB; k++) deep = Math.min(deep, D[k * 12 + 7]); }
  ok('Tod läuft sauber ab', fine && t > 1 && t < 5 && deep > -0.6, `${t.toFixed(1)} s, tiefster Punkt ${deep.toFixed(2)} m`);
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
}

/* ------------------------------------------------------------ Tempo */
{
  const list = Array.from({ length: 16 }, (_, i) => { const a = new Actor(['run', 'hop', 'slide', 'wallL', 'hook'][i % 5], { slot: i % 5 }); return { a, A: new Animator(), m: meshOf(SKINS[i].id), out: new Float32Array(NB * 12) }; });
  const go = (n) => { const t0 = performance.now(); for (let i = 0; i < n; i++) for (const q of list) { q.A.update(1 / 144, q.a.f, gunOf(q.a.f.slot), q.m.dyn); writeMatrices(q.A.rig, q.out, 0, 0, 0, 0, 0); } return (performance.now() - t0) / n; };
  go(400); const ms = Math.min(go(300), go(300));
  ok('16 Figuren bewegen', ms < 0.8, `${ms.toFixed(3)} ms pro Bild`);
}
console.log(bad ? `\n${bad} Fehler` : '\nalles gut');
process.exit(bad ? 1 : 0);
