// Waffe in der Hand: eigene Szene und eigene Kamera, nach der Welt mit frischem Tiefenpuffer gezeichnet.
// Gerechnet wird alles im Kameraraum (x rechts, y hoch, z zum Auge). Erst beim Zeichnen dreht sich der Aufbau mit der Kamera
// in die Welt, damit Sonne, Himmel und Spiegelungen stimmen. Bewegung = Federn (anims.js), die Stöße und Ziele bekommen.
import { THREE, clamp, lerp, damp, wrap, TAU } from '../../js/lib.js';
import { LIGHT } from '../../js/light.js';
import { WEAPONS } from './logic.js';
import { MODELS } from './models/index.js';
import { createArms } from './models/arms.js';
import { createScope } from './scope.js';
import { makeEnv, node } from './kit.js';
import { Spring, ramp, rush, stage, path, RECOIL, DRAW, DROP, LINES, SWING } from './anims.js';

const RAD = Math.PI / 180, FOV = 56, STRIDE = 5.2; // STRIDE: Meter für zwei Schritte
const vec = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const turned = (pitch = 0, yaw = 0, roll = 0) => new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch * RAD, yaw * RAD, roll * RAD, 'YXZ'));
const spin = (a = 1) => (Math.random() * 2 - 1) * a;

// Drehpunkte im Waffenraum: zwischen den Händen, Schulter, Hüfte, Griff
const MID = vec(0, 0.02, -0.12), SHOULDER = vec(0, -0.02, 0.22), HIP = vec(0, -0.1, 0.14), GRIP = vec();
// Feste Orte im Kameraraum
const ELBOW = { right: vec(0.30, -0.42, 0.10), left: vec(-0.26, -0.44, 0.02) };
// Tasche knapp unter dem Bild: von dort kommt alles Neue. Patronen holt die Hand näher, es muss schnell gehen.
const POUCH = { p: vec(-0.15, -0.41, -0.27), q: turned(-35, 20, 25) }, BELT = { p: vec(-0.16, -0.26, -0.30), q: turned(25, -35, -30) };

// Modell in Betrieb nehmen: fehlende Punkte und Teile sinnvoll ersetzen, Ruhelagen merken
function setup({ build }, { id }) {
  const { root, parts: have = {}, points = {}, travel, hold } = build(), body = new THREE.Box3().setFromObject(root), size = vec();
  const parts = {}, rest = {}, P = { ...points };
  for (const k of ['mag', 'bolt', 'pump', 'trigger', 'shell', 'pack', 'frame', 'jaw', 'needle']) {
    if (!have[k]) root.add(parts[k] = new THREE.Object3D()); else parts[k] = have[k];
    rest[k] = { p: parts[k].position.clone(), q: parts[k].quaternion.clone() };
  }
  const give = (k, to, ...at) => { if (!P[k]) to.add(P[k] = node(...at)); };
  // Mitte eines Teils in seinem eigenen Raum
  const inside = (o) => { const b = new THREE.Box3().setFromObject(o); if (b.isEmpty()) return [0, 0, 0]; o.updateWorldMatrix(true, false); const c = o.worldToLocal(b.getCenter(size)); return [-c.z, c.y, c.x]; };
  const front = -body.min.z, two = points.gripL !== null && id !== 'melee';
  give('gripR', root, 0, -0.03, 0, -14);
  if (two) give('gripL', root, front * 0.5, 0.02, 0, 0, -78, 58);
  give('muzzle', root, front, 0.06); give('eject', root, 0.05, 0.07, 0.03); give('sight', root, 0, body.max.y + 0.01);
  give('magHand', parts.mag, ...inside(parts.mag)); give('boltHand', parts.bolt, ...inside(parts.bolt));
  // Patrone und Raketenbündel fahren auf einem Träger, an dem auch die Hand hängt. So bleibt sie sichtbar, wenn die Patrone im Rohr steckt.
  const cargo = {};
  for (const k of ['shell', 'pack']) { const o = parts[k]; root.add(cargo[k] = new THREE.Object3D()); cargo[k].add(o); o.position.set(0, 0, 0); o.quaternion.identity(); if (P[k + 'Hand']) cargo[k].add(P[k + 'Hand']); }
  give('shellHand', cargo.shell, -0.045, -0.006, 0, 46, -74, 90); give('packHand', cargo.pack, -0.06, -0.05, 0, 20, -70, 80);
  P.shellHand.userData.grip ??= { r: 0.012 }; P.packHand.userData.grip ??= { r: 0.035 };
  if (id === 'sniper') P.boltHand.quaternion.multiply(turned(0, 0, 180)); // Handfläche von unten: So bleibt der Kammerstängel zu sehen
  give('shellIn', root, 0.12, 0, 0, 20);
  if (!P.packIn) { root.add(P.packIn = new THREE.Object3D()); P.packIn.position.copy(rest.pack.p); P.packIn.quaternion.copy(rest.pack.q); }
  const m = {
    id, root, parts, rest, cargo, points: P, two, rounds: (have.rounds ?? []).map((o, i) => ({ o, z: o.position.z, color: o.userData.color ?? i })),
    grips: { mag: P.magHand, bolt: P.boltHand, shell: P.shellHand, pack: P.packHand }, travel: { bolt: 0.05, pump: 0.08, lift: 60, hinge: 35, trigger: 14, jaw: 0, needle: 0, ...travel },
    hold: { x: 0.15, y: -0.16, z: -0.36, pitch: 0, yaw: 0, roll: 0, ads: 0.2, ...hold }, sight: vec(), sightQ: new THREE.Quaternion(), line: LINES[id] ?? {},
  };
  m.hipQ = turned(m.hold.pitch, m.hold.yaw, m.hold.roll);
  locate(P.sight, m.sight, m.sightQ, root); m.sightQ.invert();
  m.hip = vec(m.hold.x, m.hold.y, m.hold.z).add(m.sight.clone().applyQuaternion(m.hipQ)); // Visier in der Hüfthaltung
  m.eye = vec(0, 0, -m.hold.ads);
  root.visible = false;
  return m;
}

// Lage eines Knotens, von seinen Eltern bis unter top aufgerechnet
function locate(o, p, q, top) {
  p.copy(o.position); q.copy(o.quaternion);
  for (let n = o.parent; n && n !== top; n = n.parent) { p.applyQuaternion(n.quaternion).add(n.position); q.premultiply(n.quaternion); }
}

export function createHand({ camera, sun = [0.5, 0.7, 0.4], light = LIGHT, world = null }) {
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(FOV, 1, 0.01, 10), rig = new THREE.Group();
  const key = new THREE.DirectionalLight(0xffffff, Math.PI), sky = new THREE.HemisphereLight(0xffffff, 0xffffff, Math.PI * 0.55);
  const fire = new THREE.PointLight(0xffa850, 0, 2, 1.6);
  scene.add(rig, key, sky); rig.add(fire);
  const models = MODELS.map((M, i) => setup(M, WEAPONS[i]));
  const arms = createArms();
  rig.add(...models.map((m) => m.root));
  const glass = createScope();
  scene.add(glass.mesh);

  /* ---------------------------------------------------------------- Zustand */
  const pose = new Spring(6, 3.6, 0.74);   // Haltung: Nachladen, Slide, Wand
  const body = new Spring(6, 3, 0.42);     // Sprung, Landung, Wandsprung
  const lag = new Spring(3, 4.4, 0.62);    // Nachhinken: Maus hoch, Maus seitlich, Seitwärtslaufen
  const rec = new Spring(6, 5, 0.6);       // Rückstoß
  const jolt = new Spring(6, 9, 0.42);     // kurze harte Schläge
  const tilt = new Spring(1, 4.6, 0.5);    // Kamera rollt
  const gear = new Spring(1, 3, 0.6);      // 0 = in der Hand, 1 = weggesteckt
  const tube = new Spring(2, 3.4, 0.5);    // Zielfernrohr wackelt vor dem Auge (Bildhöhen)
  const sum = new Float64Array(6), kicked = new Float64Array(6), swung = new Float64Array(6);
  const A = { out: 0, away: 0, bolt: 0, lift: 0, pump: 0, open: 0, shell: 0, pack: 0, full: 0, slip: 0 };
  const calm = () => { for (const k in A) A[k] = 0; };
  let me = null, time = 0, cur = -1, want = -1, stow = 0, pull = 0.3, leave = 0, sights = 0;
  let line = null, clock = 0, span = 1, loading = false;
  let swing = -1, side = 0, stop = 0, shotAge = 9, pinch = 9, flash = 0;
  let walk = 0, steps = 0, fast = 0, fall = 0, yaw = 0, pitch = 0, dragX = 0, dragY = 0, twist = 1, miss = 0, ledge = 0;
  let shade = 1, lit = 1, nextRay = 0, env = null, gauge = 0; // gauge: Druckanzeige, 0 = voll
  const tubes = [1, 1, 1, 1]; // welche Raketen noch stecken, nach Farbe

  const old = vec(), P = vec(), Q = new THREE.Quaternion(), tp = vec(), tq = new THREE.Quaternion(), a = vec(), b = vec(), q = new THREE.Quaternion(), e3 = new THREE.Euler(0, 0, 0, 'YXZ');
  const hands = ['right', 'left'].map((name) => ({ arm: arms[name], elbow: ELBOW[name], left: name === 'left', on: null, p: vec(), q: new THREE.Quaternion(), off: new Spring(6, 5, 0.88), curl: 1, snap: true }));

  function show(i) {
    if (cur >= 0) { const m = models[cur]; calm(); parts(m); m.root.visible = false; }
    cur = i; models[i].root.visible = true;
    rec.reset(); rec.tune(RECOIL[i].hz, RECOIL[i].zeta); kicked.fill(0); swung.fill(0); jolt.reset();
    swing = -1; calm(); shotAge = 9;
    for (const h of hands) { h.snap = true; h.on = null; }
    gear.x[0] = 1; gear.v[0] = -5; gear.to[0] = 0; leave = 0;
    gear.tune(DRAW[i].hz * clamp(WEAPONS[i].draw / pull, 0.7, 1.5), DRAW[i].zeta);
  }
  function swap(to, t) {
    want = to; pull = t || 0.3; line = null; loading = false;
    if (to === cur) { gear.to[0] = 0; gear.tune(DRAW[cur].hz, DRAW[cur].zeta); return; }
    stow = cur < 0 ? 0 : pull * DROP;
    gear.to[0] = 1.95; gear.tune(0.28 / Math.max(stow, 0.03), 0.999); // steht nach stow Sekunden bei 1
  }
  function play(l, t) { line = l; span = Math.max(t, 0.05); clock = 0; }

  /* ----------------------------------------------------------------- Lage */
  // Dreht die Waffe um einen Punkt im Waffenraum, der Punkt selbst bleibt stehen. Beim Zielen wandert er ins Visier.
  function turn(m, c, aim, rx, ry, rz) {
    b.copy(c).lerp(m.sight, aim);
    P.add(a.copy(b).applyQuaternion(Q));
    Q.premultiply(q.setFromEuler(e3.set(rx * RAD, ry * RAD, rz * RAD)));
    P.sub(b.applyQuaternion(Q));
  }
  // Teil in der linken Hand: von der Tasche unter dem Bild bis an seinen Platz. dx, dy, dz: Abstand davor, im Raum des Platzes
  function carry(o, p, r, dx, dy, dz, away, from = POUCH) {
    o.position.copy(a.set(dx, dy, dz).applyQuaternion(r)).add(p); o.quaternion.copy(r);
    if (away <= 0) return;
    q.copy(Q).invert();
    o.position.lerp(a.copy(from.p).sub(P).applyQuaternion(q), away);
    o.quaternion.slerp(q.multiply(from.q), away);
  }
  function parts(m) {
    const { parts: T, rest: R, travel: V, points: N } = m;
    const shot = m.id === 'ar' ? ramp(shotAge, 0, 0.02) * (1 - ramp(shotAge, 0.024, 0.078)) : 0;
    T.bolt.position.copy(R.bolt.p); T.bolt.position.z += V.bolt * Math.max(A.bolt, shot);
    T.bolt.quaternion.copy(R.bolt.q).multiply(q.setFromEuler(e3.set(0, 0, V.lift * RAD * A.lift)));
    T.pump.position.copy(R.pump.p); T.pump.position.z += V.pump * A.pump;
    T.trigger.quaternion.copy(R.trigger.q).multiply(q.setFromEuler(e3.set(-V.trigger * RAD * ramp(pinch, 0.13, 0.03), 0, 0)));
    T.frame.quaternion.copy(R.frame.q).multiply(q.setFromEuler(e3.set(V.hinge * RAD * A.open, 0, 0)));
    if (V.needle) T.needle.quaternion.copy(R.needle.q).multiply(q.setFromEuler(e3.set(0, 0, V.needle * RAD * Math.min(gauge, 1.08))));
    T.jaw.position.y = R.jaw.p.y + V.jaw * (swing >= 0 ? ramp(swing, 0, 0.06) - rush(swing, 0.07, 0.11) : 0);
    carry(T.mag, R.mag.p, R.mag.q, 0, -0.11 * A.out, 0, A.away);
    T.shell.visible = A.shell > 0; T.pack.visible = A.pack > 0;
    if (m.id === 'shotgun') { locate(N.shellIn, tp, tq, m.root); carry(m.cargo.shell, tp, tq, 0, 0, 0.09 * A.out - 0.03, A.away, BELT); }
    if (m.id === 'rocket') { locate(N.packIn, tp, tq, m.root); carry(m.cargo.pack, tp, tq, 0, 0, 0.12 * A.out, A.away); }
    // Was beim Nachladen noch steckt, rutscht aufgeklappt vorn heraus
    for (let i = 0; i < m.rounds.length; i++) { const r = m.rounds[i]; r.o.visible = A.full > 0 || (tubes[r.color] > 0 && A.slip < 1); r.o.position.z = r.z - (A.full > 0 ? 0 : 0.9 * A.slip); }
  }

  /* ---------------------------------------------------------------- Hände */
  const hook = new THREE.Object3D(), edge = new THREE.Object3D(), away = node(0.2, -0.42, -0.22, 20, 0, -20);
  rig.add(hook, edge, away);
  // Woran die Hand gerade gehört
  function spot(h, at, m) {
    const N = m.points;
    if (at === 'hook') {
      // Das Seil beginnt in js/fx.js bei (-0.34, -0.30, -0.5) vor der Weltkamera. Die Faust sitzt ein Stück weiter auf derselben Linie.
      const k = Math.tan(FOV * RAD / 2) / Math.tan(camera.fov * RAD / 2), H = me.s.hook;
      if (H) a.set(H.x, H.y, H.z).sub(b.setFromMatrixPosition(camera.matrixWorld)).applyQuaternion(q.setFromRotationMatrix(camera.matrixWorld).invert()).sub(b.set(-0.34, -0.30, -0.5)).normalize(); else a.set(0.05, 0.12, -1).normalize();
      if (a.z > -0.4) a.set(a.x, a.y, -0.4).normalize(); // Ziel seitlich oder hinter dir: Hand bleibt vorn
      hook.position.set((-0.34 + a.x * 0.2) * k, (-0.30 + a.y * 0.2) * k, -0.5 + a.z * 0.2);
      hook.quaternion.setFromEuler(e3.set(Math.asin(a.y) + 0.12, Math.atan2(-a.x, -a.z), 0.5));
      return hook;
    }
    if (at === 'ledge') { const k = 1 - ledge / 0.34; edge.position.set(-0.17, -0.13 - 0.26 * k * k, -0.44 + 0.16 * k); edge.quaternion.setFromEuler(e3.set(0.25 - k * 0.5, 0.2, -1.45)); return edge; }
    if (at === 'grip') return h.left ? (m.two ? N.gripL : away) : N.gripR;
    return m.grips[at];
  }
  // Die Hand hängt an ihrem Punkt. Wechselt er, bleibt sie erst, wo sie ist, und der Abstand klingt als Feder ab.
  function reach(h, at, m, dt) {
    const n = spot(h, at, m), O = h.off, r = h.arm.root;
    locate(n, tp, tq, rig);
    if (n !== h.on) {
      O.reset();
      if (!h.snap) {
        q.copy(tq).invert(); a.copy(h.p).sub(tp).applyQuaternion(q); q.multiply(h.q); if (q.w < 0) q.set(-q.x, -q.y, -q.z, -q.w);
        const s = Math.hypot(q.x, q.y, q.z), k = s > 1e-6 ? 2 * Math.atan2(s, q.w) / s : 2;
        O.x[0] = a.x; O.x[1] = a.y; O.x[2] = a.z; O.x[3] = q.x * k; O.x[4] = q.y * k; O.x[5] = q.z * k;
      }
      n.add(r); h.on = n; // Beim Anhängen stellt sich die Hand auf die Dicke des Griffs ein
    }
    h.snap = false;
    O.step(dt);
    const d = Math.hypot(O.x[0], O.x[1], O.x[2]), w = Math.hypot(O.x[3], O.x[4], O.x[5]), k = w > 1e-6 ? Math.sin(w / 2) / w : 0.5;
    r.position.set(O.x[0], O.x[1], O.x[2]); r.quaternion.set(O.x[3] * k, O.x[4] * k, O.x[5] * k, Math.cos(w / 2));
    h.p.copy(r.position).applyQuaternion(tq).add(tp); h.q.copy(tq).multiply(r.quaternion);
    const hold = at === 'hook' ? (me.s.hook ? 1 : 0.15) : at === 'ledge' ? 0.3 : at === 'shell' ? 0.85 : 1;
    h.curl = damp(h.curl, hold * (1 - 0.75 * clamp(d / 0.09, 0, 1)), 26, dt);
    h.arm.curl(h.curl);
    // Unterarm zeigt vom Handgelenk zum Ellenbogen
    a.set(h.left ? -0.015 : 0.015, -0.006, 0.08).applyQuaternion(h.q).add(h.p);
    h.arm.reach(b.copy(h.elbow).sub(a).applyQuaternion(q.copy(h.q).invert()));
  }

  /* ----------------------------------------------------------------- Licht */
  function setLight(s, L = LIGHT) {
    sun = s; light = L;
    key.color.setRGB(...L.sun); key.position.set(...s).normalize();
    sky.color.setRGB(...L.zenith.map((v, i) => v * 0.5 + L.horizon[i] * 0.42)); sky.groundColor.setRGB(...L.sun.map((v, i) => v * 0.16 + L.horizon[i] * 0.10));
    env = null;
  }
  setLight(sun, light);

  const H = {
    scene, cam, models, arms, scope: 0, zoom: 1,
    // Bildmitte = Schussrichtung: immer der frischeste Rückstoß aus der Logik
    kick: { get pitch() { return me?.w?.kp ?? 0; }, get yaw() { return me?.w?.ky ?? 0; }, roll: 0 },
    setLight, setColors: (c) => arms.setColors(c),

    on(type, ev) {
      const R = RECOIL[Math.max(0, cur)], m = models[cur];
      if (type === 'switch') swap(ev.slot, ev.t);
      else if (type === 'spawn') {
        for (const s of [pose, body, lag, jolt, tilt, rec, tube]) s.reset();
        line = null; loading = false; ledge = miss = flash = 0; me = null; dragX = dragY = walk = fast = fall = 0;
        if (cur >= 0) { want = cur; pull = 0.5; show(cur); }
      } else if (cur < 0) return;
      else if (type === 'shot') {
        shotAge = pinch = 0;
        if (ev.slot === 4) stop = 0.04;
        const k = lerp(1, R.ads, sights);
        for (let i = 0; i < 6; i++) rec.x[i] += (R.push[i] + spin(R.wild[i])) * (i === 3 ? k * k : k);
        jolt.hits(R.rattle, k * (Math.random() < 0.5 ? -1 : 1));
        tilt.hit(0, R.roll * (0.7 + Math.random() * 0.5) * (Math.random() < 0.5 ? -1 : 1));
        flash = R.flash;
        if (sights > 0.5) tube.hits([spin(0.03), 0.06]);
        if (ev.slot === 3) { const i = (ev.n ?? 0) % 4; tubes[tubes[i] ? i : Math.max(0, tubes.indexOf(1))] = 0; }
        if (m.line.cycle) play(m.line.cycle, m.line.cycle.time);
      } else if (type === 'reload') { const l = m.line[ev.part] ?? m.line.mag; if (l) { play(l, ev.t); loading = true; } }
      else if (type === 'swing') {
        side = swing >= 0 ? 1 - side : 0; swing = 0; line = null;
        for (let i = 0; i < 6; i++) SWING[side][0][i + 1] = swung[i];
      } else if (type === 'dry') { pinch = 0; jolt.hits([0, -0.15, 0.25, -0.5, 0, 1.6]); }
      else if (type === 'hurt') { const k = clamp((ev.dmg ?? 20) / 40, 0.3, 1.4); jolt.hits([spin(0.8), -0.7, 1, 2, spin(3), spin(5)], k); }
      else if (type === 'die') { gear.to[0] = 1.3; gear.tune(1.5, 0.9); want = cur; line = null; loading = false; }
      else if (type === 'boom') {
        b.setFromMatrixPosition(camera.matrixWorld);
        const k = 1 - Math.hypot(ev.x - b.x, ev.y - b.y, ev.z - b.z) / 14;
        if (k > 0) jolt.hits([spin(0.7), 0.6, 1.4, 3, spin(2), spin(4)], k * k);
      } else if (type === 'move') move(ev);
    },

    update(dt, f) {
      dt = clamp(dt || 0, 0, 0.1); time += dt;
      const s = f.s, w = f.w, slot = f.slot ?? 0;
      if (!me) { yaw = f.yaw; pitch = f.pitch; old.set(s.vx, s.vy, s.vz); }
      me = f;
      if (slot !== want) swap(slot, WEAPONS[slot].draw);

      // Wechseln: alte Waffe weg, neue hoch. Was vom Bild übrig ist, bekommt schon die neue.
      let left = dt;
      if (cur !== want) {
        if ((stow -= dt) <= 0) { show(want); left = Math.min(dt, -stow); }
      }
      gear.step(left); leave = damp(leave, gear.to[0] > 0 ? 1 : 0, 40, left);
      const m = models[cur], W = WEAPONS[cur], D = DRAW[cur];

      /* Zeitleiste */
      pose.to.fill(0);
      let gripL = 'grip', gripR = 'grip';
      if (line) {
        const u0 = clock / span; clock += dt;
        let u = clock / span;
        if (loading && w && !w.rel) line = null;             // die Logik ist fertig oder hat abgebrochen
        else if (u >= 1) { if (loading && w?.rel) u = 0.9999; else line = null; }
        if (line?.hits) for (const h of line.hits) if (h[0] > u0 && h[0] <= u) jolt.hits(h, 1, 1);
        if (line) {
          const p = stage(line.pose, u);
          for (let i = 0; i < 6; i++) pose.to[i] = p[i + 1];
          gripL = line.left ? stage(line.left, u)[1] : gripL; gripR = line.right ? stage(line.right, u)[1] : gripR;
          line.parts(A, u);
        } else { loading = false; calm(); }
      }

      /* Wie bewegt sich der Körper? */
      const cy = Math.cos(f.yaw), sy = Math.sin(f.yaw), speed = Math.hypot(s.vx, s.vz), across = s.vx * cy - s.vz * sy;
      const aim = f.ads ?? 0, e = sights = damp(sights, 0.5 * ramp(aim, 0, 1) + 0.5 * aim * (2 - aim), 60, dt), free = 1 - e, ground = s.ground && !s.sliding;
      walk = damp(walk, ground ? Math.min(1.25, speed / 9.6) : 0, ground ? 9 : 6, dt);
      if (ground) steps += speed * dt * TAU / STRIDE;
      fast = damp(fast, clamp((speed - 14) / 12, 0, 1), 4, dt);
      fall = damp(fall, s.ground ? 0 : clamp(s.vy, -14, 9), 12, dt);

      // Trägheit: Jede Tempoänderung (Absprung, Landung, Haken, Raketensprung) schiebt die Waffe in die Gegenrichtung.
      // Im freien Fall schwebt sie dadurch ganz von allein etwas höher.
      a.set(s.vx, s.vy, s.vz).sub(old).clampLength(0, 16); old.set(s.vx, s.vy, s.vz);
      body.hit(0, (a.z * sy - a.x * cy) * 0.11); body.hit(1, a.y * -0.3); body.hit(2, (a.x * sy + a.z * cy) * -0.2);

      // Maus: gemerkter Weg, der schnell verfliegt. Bei Dauerdrehung bleibt ein fester Rückstand.
      dragX += clamp(wrap(f.yaw - yaw), -0.7, 0.7); dragY += clamp(f.pitch - pitch, -0.7, 0.7); yaw = f.yaw; pitch = f.pitch;
      const fade = Math.exp(-13 * dt); dragX *= fade; dragY *= fade;
      lag.to[0] = Math.tanh(dragY * 2.6); lag.to[1] = Math.tanh(dragX * 2.6); lag.to[2] = clamp(across / 11, -1.2, 1.2);

      // Haltung je nach Movement, kommt zur Zeitleiste dazu
      const add = pose.to;
      if (s.sliding) { add[0] -= 2.5 * free; add[1] -= 3.2; add[2] += 1.5; add[3] += 4 * free; add[4] += 5 * free; add[5] += 25 * (0.25 + 0.75 * free); }
      if (s.run) { const o = s.run.side; add[0] += o > 0 ? 1.5 : -3; add[1] -= 0.8; add[3] += 3; add[4] += o * 3; add[5] -= o * 13; }
      if (s.hook) { add[0] += 2; add[1] -= 1.6; add[3] += 5; add[5] -= 9; }
      if (ledge > 0) { add[0] += 2; add[1] -= 4; add[3] -= 9; add[5] += 14; }
      ledge = Math.max(0, ledge - dt); miss = Math.max(0, miss - dt);

      pose.step(dt); body.step(dt); lag.step(dt); jolt.step(dt); rec.step(dt); tilt.step(dt);
      H.kick.roll = tilt.x[0] * RAD;
      // Zielfernrohr: Das Rohr hinkt dem Blick nach, wiegt sich beim Laufen und zuckt. Das Absehen selbst steht fest in der Bildmitte.
      if (aim > 0.5) { tube.to[0] = 0.05 * Math.tanh(dragX * 8); tube.to[1] = -0.05 * Math.tanh(dragY * 8); }
      tube.step(dt);
      const soft = 1 - Math.exp(-dt / RECOIL[cur].soft);
      for (let i = 0; i < 6; i++) kicked[i] += (rec.x[i] - kicked[i]) * soft;

      /* Alles, was die ganze Waffe um die Hände bewegt (cm, Grad) */
      const c1 = Math.sin(steps), c2 = Math.sin(steps * 2 + 0.35), br = Math.sin(time * 1.9), br2 = Math.sin(time * 0.95 + 1);
      const n1 = fast * (Math.sin(time * 151) + Math.sin(time * 97 + 2)), n2 = fast * (Math.sin(time * 133 + 1) + Math.sin(time * 83));
      for (let i = 0; i < 6; i++) sum[i] = pose.x[i] + body.x[i] + jolt.x[i];
      sum[0] += 1.5 * walk * c1 + 0.12 * br2 + 4.6 * lag.x[1] - 0.7 * lag.x[2] + 0.035 * n1;
      sum[1] += 0.95 * walk * c2 + 0.18 * br - 3 * lag.x[0] - 0.12 * fall - 0.9 * fast + 0.035 * n2;
      sum[2] += 0.3 * walk * c2 + 2.4 * fast;
      sum[3] += 0.7 * walk * c2 + 0.3 * br - 7 * lag.x[0] + 0.24 * fall + 0.05 * n2;
      sum[4] += -1.1 * walk * c1 - 9 * lag.x[1] + 0.05 * n1;
      sum[5] += -2.2 * walk * c1 + 0.35 * br2 + 11 * lag.x[1] - 4.5 * lag.x[2];

      /* Waffe zusammensetzen: Hüfte -> Auge, dann Bewegung, Rückstoß, Ziehen, Schwung */
      Q.copy(m.hipQ).slerp(m.sightQ, e);
      P.copy(m.hip).lerp(m.eye, e); P.y -= Math.sin(e * Math.PI) * 0.012;
      P.sub(a.copy(m.sight).applyQuaternion(Q));
      const quiet = 1 - 0.82 * e;
      turn(m, MID, e, sum[3] * quiet, sum[4] * quiet, sum[5] * quiet - Math.sin(e * Math.PI) * 5);
      P.x += sum[0] * 0.01 * free; P.y += sum[1] * 0.01 * free; P.z += sum[2] * 0.01 * (1 - 0.6 * e);
      turn(m, SHOULDER, e, kicked[3], kicked[4] * quiet, kicked[5] * quiet);
      P.x += kicked[0] * 0.01 * free; P.y += kicked[1] * 0.01 * free; P.z += kicked[2] * 0.01;
      const g = gear.x[0], o = g * leave, d = g - o, O = D.out, I = D.away;
      if (Math.abs(g) > 1e-4) { turn(m, HIP, 0, O[3] * o + I[3] * d, O[4] * o + I[4] * d, O[5] * o + I[5] * d); P.x += (O[0] * o + I[0] * d) * 0.01; P.y += (O[1] * o + I[1] * d) * 0.01; P.z += (O[2] * o + I[2] * d) * 0.01; }
      if (swing >= 0) {
        if (stop > 0) stop -= dt; else swing += dt;
        const keys = SWING[side]; path(keys, swing, swung);
        if (swing > keys[keys.length - 1][0]) swing = -1;
        turn(m, GRIP, 0, swung[3], swung[4], swung[5]);
        P.x += swung[0] * 0.01; P.y += swung[1] * 0.01; P.z += swung[2] * 0.01;
      }
      m.root.position.copy(P); m.root.quaternion.copy(Q);

      /* Teile und Hände */
      shotAge += dt; pinch += dt;
      if (cur === 3 && w) {
        let n = 0; for (let i = 0; i < 4; i++) n += tubes[i];
        if (n !== w.ammo[3]) for (let i = 0; i < 4; i++) tubes[(w.n + 1 + i) % 4] = i < w.ammo[3] ? 1 : 0;
      }
      if (w && W.mag) gauge = damp(gauge, A.full ? 0 : 1 - w.ammo[cur] / W.mag, 16, dt) + 0.35 * dt / 0.03 * Math.exp(-shotAge / 0.03); // zuckt bei jedem Schuss
      parts(m);
      if (gripL === 'grip' && (s.hook || miss > 0)) gripL = 'hook'; else if (gripL === 'grip' && ledge > 0) gripL = 'ledge';
      reach(hands[0], gripR, m, dt); reach(hands[1], gripL, m, dt);
      arms.left.root.visible = m.two || hands[1].on !== away || hands[1].p.y > -0.4;

      /* Zielfernrohr, Zoom, Licht */
      H.scope = W.scope ? ramp(aim, 0.66, 1) : 0;
      H.zoom = W.scope ? W.zoom ** ramp(aim, 0.3, 1) : lerp(1, W.zoom, e);
      flash *= Math.exp(-dt / 0.03);
      fire.intensity = flash > 0.01 ? flash * 0.9 : 0;
      if (flash > 0.01) { locate(m.points.muzzle, fire.position, q, rig); fire.position.y += 0.05; }
      const V = world?.();
      if (V && time >= nextRay) {
        nextRay = time + 0.125; b.setFromMatrixPosition(camera.matrixWorld); a.copy(key.position);
        lit = V.ray(b.x, b.y, b.z, a.x, a.y, a.z, 160).brush ? 0 : 1;
      }
      shade = damp(shade, lit, 7, dt);
      key.intensity = Math.PI * lerp(0.12, 1, shade); scene.environmentIntensity = lerp(0.5, 0.8, shade);
    },

    // Punkt der Waffe so in die Welt umrechnen, dass er am Bildschirm an derselben Stelle liegt (gilt für die Kamera von jetzt)
    toWorld(p, out) {
      const k = Math.tan(camera.fov * RAD / 2) / Math.tan(FOV * RAD / 2);
      return out.set(p.x * k, p.y * k, p.z).applyMatrix4(camera.matrixWorld);
    },
    muzzle(out) { if (cur < 0) return out.setFromMatrixPosition(camera.matrixWorld); locate(models[cur].points.muzzle, tp, tq, rig); return H.toWorld(tp, out); },
    // Hülse: Ort und Tempo in der Welt, Auswurf nach +x des Punkts, dazu das eigene Tempo
    eject(pos, vel) {
      if (cur < 0) return pos;
      locate(models[cur].points.eject, tp, tq, rig); H.toWorld(tp, pos);
      const k = Math.tan(camera.fov * RAD / 2) / Math.tan(FOV * RAD / 2);
      vel.set(2.4 + spin(0.5), 0.5 + spin(0.3), spin(0.4)).applyQuaternion(tq); vel.y += 1.1;
      vel.x *= k; vel.y *= k; vel.applyQuaternion(q.setFromRotationMatrix(camera.matrixWorld));
      if (me) vel.set(vel.x + me.s.vx, vel.y + me.s.vy, vel.z + me.s.vz);
      return pos;
    },

    render(renderer) {
      if (!env) { scene.environment = env = makeEnv(renderer, sun, light); warm(renderer); }
      if (cur < 0) return;
      camera.updateMatrixWorld();
      cam.aspect = camera.aspect; cam.updateProjectionMatrix();
      cam.quaternion.setFromRotationMatrix(camera.matrixWorld); rig.quaternion.copy(cam.quaternion);
      rig.visible = H.scope < 0.75;
      if (H.scope > 0) view();
      else glass.set(0);
      renderer.clearDepth();
      renderer.render(scene, cam);
    },
  };

  function view() {
    const c1 = Math.sin(steps), c2 = Math.sin(steps * 2 + 0.35);
    glass.set(H.scope * (1 - 0.03 * Math.max(0, kicked[2])), // der Schlag drückt das Glas ans Auge
      tube.x[0] + 0.004 * Math.sin(time * 0.95 + 1) + 0.014 * walk * c1 + 0.006 * (body.x[0] + jolt.x[0]) + 0.003 * jolt.x[5],
      tube.x[1] + 0.005 * Math.sin(time * 1.9) + 0.010 * walk * c2 + 0.006 * (body.x[1] + jolt.x[1]) + 0.004 * jolt.x[2], cam.aspect);
  }
  function move(ev) {
    const s = me?.s, v = ev.v;
    if (ev.what === 'jump') body.hits([0, 0, 0, -2, 0, 1.5]);
    else if (ev.what === 'perfect') { twist = -twist; body.hits([1 * twist, 0, -3.4, -3, 0, 11 * twist]); } // Belohnung: Stoß nach vorn und ein Schlenker
    else if (ev.what === 'land') body.hits([0, 0, 0, -4.5, 0, 1.5], clamp((v - 1) / 8, 0, 2.4));
    else if (ev.what === 'slide') body.hits([-0.8, -1.2, 1.6, 2, 0, 4]);
    else if (ev.what === 'walljump' && me) { const o = v.x * Math.cos(me.yaw) - v.z * Math.sin(me.yaw); body.hits([4 * o, 0, 0.8, -2, -4 * o, -11 * o]); }
    else if (ev.what === 'wallrun') body.hits([-1.2 * v, -0.8, 0, 0, 0, -4 * v]);
    else if (ev.what === 'hook') jolt.hits([0.4, -0.5, 1, 1.5, 0, -3]);
    else if (ev.what === 'unhook') body.hits([0, 0.6, -1, 1, 0, 2]);
    else if (ev.what === 'hookMiss') miss = 0.3;
    else if (ev.what === 'mantle') ledge = 0.34;
    else if (ev.what === 'pad') body.hits([0, -1, 1, -5, 0, 3]);
    if (ev.what === 'jump' || ev.what === 'perfect' || ev.what === 'walljump' || ev.what === 'pad') if (s) ledge = 0;
  }

  // Beim ersten Bild alles einmal in ein einziges Pixel zeichnen: Shader und Netze liegen dann bereit, kein Ruckeln beim ersten Wechsel
  function warm(renderer) {
    const shown = models.map((m) => m.root.visible), hidden = [];
    for (const m of models) m.root.visible = true;
    rig.traverse((o) => { if (!o.visible) { hidden.push(o); o.visible = true; } });
    renderer.setScissorTest(true); renderer.setScissor(0, 0, 1, 1);
    renderer.render(scene, cam);
    renderer.setScissorTest(false);
    for (const o of hidden) o.visible = false;
    models.forEach((m, i) => { m.root.visible = shown[i]; });
  }
  return H;
}
