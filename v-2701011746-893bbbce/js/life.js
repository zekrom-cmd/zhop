// Leben auf der Karte: Möwen, die auf Kanten sitzen, auffliegen, wenn es knallt oder jemand zu nah kommt, und irgendwann wieder landen.
// Reine Zierde ohne Kollision. Wer eine Möwe trifft, macht sie sauer. Eine Karte bekommt Vögel mit map.life = { birds: { n, size, body, wing, tip, beak } }.
// Ereignis: bird { what: 'flee' | 'hit' | 'splat', x,y,z }
import { THREE, clamp, damp, lin, wrap } from './lib.js';

const GULL = { n: 18, size: 0.85, body: 0xffffff, wing: 0x9fadb6, tip: 0x20262c, beak: 0xf4a81d };
const R = (a, b) => a + Math.random() * (b - a);

// Schnabel zeigt nach -z. aWing = Abstand vom Rumpf (Vorzeichen = Seite), aLeg = 1 bei den Beinen
function birdGeometry(C) {
  const pos = [], col = [], wing = [], leg = [];
  const v = (p, c, w = 0, l = 0) => { pos.push(...p); col.push(...lin(c)); wing.push(w); leg.push(l); };
  const tri = (a, b, c, k, l = 0) => { for (const p of [a, b, c]) v(p, k, 0, l); };
  const ring = (z, r, y = 0) => Array.from({ length: 6 }, (_, i) => { const a = i / 6 * Math.PI * 2 + Math.PI / 6; return [Math.cos(a) * r, y + Math.sin(a) * r * 0.92, z]; });
  const rings = [ring(-0.3, 0.055, 0.045), ring(-0.13, 0.125), ring(0.1, 0.115), ring(0.34, 0.03, 0.02)];
  for (let k = 0; k < 3; k++) for (let i = 0; i < 6; i++) {
    const [a, b] = [rings[k], rings[k + 1]], j = (i + 1) % 6, c = k > 0 && i < 3 ? C.wing : C.body;
    tri(a[i], b[i], b[j], c); tri(a[i], b[j], a[j], c);
  }
  tri([0, 0.03, 0.28], [-0.1, 0.02, 0.52], [0.1, 0.02, 0.52], C.body);
  const blob = (geo, x, y, z, c) => { const g = geo.index ? geo.toNonIndexed() : geo, p = g.attributes.position; for (let i = 0; i < p.count; i++) v([p.getX(i) + x, p.getY(i) + y, p.getZ(i) + z], c); };
  blob(new THREE.IcosahedronGeometry(0.088, 0), 0, 0.085, -0.34, C.body);
  blob(new THREE.ConeGeometry(0.034, 0.15, 4).rotateX(-Math.PI / 2), 0, 0.072, -0.47, C.beak);
  for (const s of [-1, 1]) blob(new THREE.BoxGeometry(0.02, 0.026, 0.026), s * 0.07, 0.11, -0.375, C.tip);
  for (const s of [-1, 1]) {
    // Flügel: innen, außen, Spitze
    const P = [[0.09, -0.15], [0.42, -0.21], [0.74, -0.1], [0.97, 0.08], [0.74, 0.05], [0.42, 0.07], [0.09, 0.11]], q = (i) => [P[i], P[i][0] * s];
    for (const [a, b, c, k] of [[0, 1, 5, C.wing], [0, 5, 6, C.wing], [1, 2, 4, C.wing], [1, 4, 5, C.wing], [2, 3, 4, C.tip]]) for (const i of [a, b, c]) { const [p, w] = q(i); v([w, 0.05, p[1]], k, w); }
    for (const [dx, dz] of [[0.014, 0], [0, 0.014]]) { // Beine
      const x = s * 0.045, a = [x - dx, -0.06, 0.02 - dz], b = [x + dx, -0.06, 0.02 + dz], c = [x + dx, -0.27, dz], d = [x - dx, -0.27, -dz];
      tri(a, b, c, C.beak, 1); tri(a, c, d, C.beak, 1);
    }
  }
  const g = new THREE.BufferGeometry();
  for (const [n, a, k] of [['position', pos, 3], ['color', col, 3], ['aWing', wing, 1], ['aLeg', leg, 1]]) g.setAttribute(n, new THREE.Float32BufferAttribute(a, k));
  g.computeVertexNormals();
  return g;
}

export function createLife({ scene, bus, fx, G }) {
  const L = { birds: [] };
  let mesh = null, mat = null, state = null, map = null, world = null, perches = [], tick = 0, drops = [], cx = 0, cz = 0, top = 14;
  const O = new THREE.Object3D();
  O.rotation.order = 'YXZ';

  /* ---------------------------------------------------------- Sitzplätze */
  // Kanten hoch über dem Boden: von oben auf die Karte fallen lassen und schauen, wo daneben nichts mehr ist
  function findPerches() {
    const list = [], hit = (x, z) => { const H = world.ray(x, map.max[1] + 30, z, 0, -1, 0, 90, true); return H.brush && !H.brush.clip && H.ny > 0.97 ? map.max[1] + 30 - H.t : -99; };
    for (let i = 0; i < 1400 && list.length < 70; i++) {
      const x = R(map.min[0], map.max[0]), z = R(map.min[2], map.max[2]), y = hit(x, z);
      if (y < 2.4 || list.some((p) => Math.hypot(p.x - x, p.z - z) < 2.5)) continue;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { // bis an die Kante rücken
        let k = 0;
        while (k < 1.6 && Math.abs(hit(x + dx * (k + 0.2), z + dz * (k + 0.2)) - y) < 0.05) k += 0.2;
        if (k >= 1.6 || hit(x + dx * (k + 0.5), z + dz * (k + 0.5)) > y - 1.2) continue;
        const px = x + dx * (k + 0.06), pz = z + dz * (k + 0.06), yaw = Math.atan2(-dx, -dz), n = Math.random() < 0.5 ? 1 : 3;
        for (let m = 0; m < n; m++) { const u = (m - (n - 1) / 2) * R(0.65, 0.95), qx = px - dz * u, qz = pz + dx * u; if (Math.abs(hit(qx, qz) - y) < 0.05) list.push({ x: qx, y, z: qz, yaw: yaw + R(-0.6, 0.6), by: null }); }
        break;
      }
    }
    return list;
  }
  const people = () => G()?.fighters ?? [];
  const busy = (p, d) => people().some((f) => f.alive && Math.hypot(f.view.x - p.x, f.view.y - p.y, f.view.z - p.z) < d);

  L.setMap = (m, w) => {
    if (mesh) { scene.remove(mesh); mesh.geometry.dispose(); mesh.dispose(); mesh = null; }
    map = m; world = w; L.birds = []; drops = [];
    if (!map.life?.birds) return;
    const C = { ...GULL, ...map.life.birds };
    cx = (map.min[0] + map.max[0]) / 2; cz = (map.min[2] + map.max[2]) / 2; top = map.max[1];
    perches = findPerches();
    mat ??= new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide }); // eins für alle Karten, sonst entsteht der Shader jedes Mal neu
    mat.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aWing, aLeg; attribute vec4 aBird;').replace('#include <begin_vertex>', `
        vec3 transformed = position;                                  // aBird: Flügelschlag, Ausschlag, angelegt, Kopfnicken
        float w = abs(aWing), sd = sign(aWing), fold = aBird.z;
        if (w > 0.) {
          float a = aBird.y * sin(aBird.x), b = a + aBird.y * .85 * sin(aBird.x - 1.1) - .12, i = min(w, .42) - .09, o = max(0., w - .42);
          vec3 open = vec3(sd * (.09 + cos(a) * i + cos(b) * o), position.y + sin(a) * i + sin(b) * o, position.z);
          transformed = mix(open, vec3(sd * (.118 - .05 * w), .075 - .06 * w, position.z * .55 + .06 + w * .42), fold);
        }
        transformed = mix(transformed, mix(vec3(position.x, -.05, .2), position, fold), aLeg);
        if (position.z < -.2 && w == 0.) transformed.y += aBird.w * .05;`);
    };
    mesh = new THREE.InstancedMesh(birdGeometry(C), mat, C.n);
    state = new THREE.InstancedBufferAttribute(new Float32Array(C.n * 4), 4);
    mesh.geometry.setAttribute('aBird', state);
    mesh.frustumCulled = false;
    scene.add(mesh);
    for (let i = 0; i < C.n; i++) {
      const b = { i, size: C.size * R(0.9, 1.1), st: 'fly', t: R(4, 40), x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, pitch: 0, roll: 0, ph: R(0, 9), amp: 0.4, fold: 0, nod: 0, want: 0, perch: null, grudge: 0, r: R(14, 42), h: top + R(1, 13), dir: Math.random() < 0.5 ? -1 : 1, ox: R(-14, 14), oz: R(-12, 12) };
      const p = i < C.n * 0.6 ? perches.find((q) => !q.by) : null;
      if (p) sit(b, p); else { const a = R(0, 6.28); Object.assign(b, { x: cx + b.ox + Math.cos(a) * b.r, y: b.h, z: cz + b.oz + Math.sin(a) * b.r }); }
      L.birds.push(b);
    }
  };
  function sit(b, p) { Object.assign(b, { st: 'sit', t: R(15, 80), perch: p, x: p.x, y: p.y + 0.27 * b.size, z: p.z, vx: 0, vy: 0, vz: 0, yaw: p.yaw, want: p.yaw, fold: 1, pitch: 0, roll: 0 }); p.by = b; }
  function flee(b, x, z, hit = false) {
    if (b.perch) { b.perch.by = null; b.perch = null; }
    const a = Math.atan2(b.x - x, b.z - z) + R(-0.7, 0.7), v = R(3, 5.5);
    if (b.st === 'sit') bus.emit('bird', { what: 'flee', x: b.x, y: b.y, z: b.z });
    Object.assign(b, { st: 'flee', t: R(0.9, 1.7), vx: Math.sin(a) * v, vz: Math.cos(a) * v, vy: R(4, 6.5) + (hit ? 2 : 0) });
  }

  /* ---------------------------------------------------------- Was sie stört */
  const scare = (x, y, z, r) => { for (const b of L.birds) if (b.st === 'sit' && Math.hypot(b.x - x, b.y - y, b.z - z) < r) flee(b, x, z); };
  bus.on('boom', (d) => { if (mesh && !d.replay) scare(d.x, d.y, d.z, 24); });
  bus.on('shot', (d) => {
    if (!mesh || d.replay) return;
    for (const q of d.rays ?? []) {
      const dx = q.x - d.ox, dy = q.y - d.oy, dz = q.z - d.oz, l2 = dx * dx + dy * dy + dz * dz || 1;
      for (const b of L.birds) {
        const t = clamp(((b.x - d.ox) * dx + (b.y - d.oy) * dy + (b.z - d.oz) * dz) / l2, 0, 1), e = Math.hypot(d.ox + dx * t - b.x, d.oy + dy * t - b.y, d.oz + dz * t - b.z);
        if (e < 0.42 * b.size && b.st !== 'flee') {
          for (let i = 0; i < 9; i++) fx.puff(b.x, b.y, b.z, R(-2.5, 2.5), R(0, 3), R(-2.5, 2.5), R(0.04, 0.09), R(0.7, 1.4), i % 4 ? 0xffffff : 0x9fadb6, 2.2, 2.6);
          flee(b, d.ox, d.oz, true);
          bus.emit('bird', { what: 'hit', x: b.x, y: b.y, z: b.z, id: d.id });
          if (d.id === 'me') { b.grudge = 1; b.lead = R(0.62, 0.84); }
        } else if (e < 1.8 && b.st === 'sit') flee(b, d.ox, d.oz);
      }
    }
    scare(d.ox, d.oy, d.oz, 8); // erst nach den Treffern, wer schon flieht, ist nicht mehr zu treffen
  });

  // Runde vorbei, neue Runde oder zurück ins Menü: Groll, Kleckse und alles in der Luft ist vergessen
  const spots = [];
  bus.on('match', () => {
    drops = []; for (const el of spots.splice(0)) el.remove();
    for (const b of L.birds) { b.grudge = 0; if (b.st === 'rache') { b.st = 'fly'; b.t = R(10, 30); } }
  });

  /* --------------------------------------------------------- Einmal pro Bild */
  function steer(b, x, y, z, speed, turn, dt) {
    const dx = x - b.x, dy = y - b.y, dz = z - b.z, l = Math.hypot(dx, dy, dz) || 1, k = Math.min(1, turn * dt);
    b.vx += (dx / l * speed - b.vx) * k; b.vy += (dy / l * speed - b.vy) * k; b.vz += (dz / l * speed - b.vz) * k;
    return l;
  }
  function think(b, dt, time) {
    b.t -= dt;
    if (b.st === 'sit') {
      if (Math.random() < dt * 0.5) b.want = b.perch.yaw + R(-1.1, 1.1);
      b.yaw += wrap(b.want - b.yaw) * Math.min(1, dt * 9);
      b.nod = damp(b.nod, Math.sin(time * 1.3 + b.i * 2) > 0.8 ? 1 : 0, 14, dt);
      b.fold = damp(b.fold, 1, 9, dt); b.pitch = damp(b.pitch, 0, 8, dt); b.roll = damp(b.roll, 0, 8, dt);
      if ((tick + b.i) % 12 === 0 && busy(b, 4.2)) { const f = people().find((o) => o.alive && Math.hypot(o.view.x - b.x, o.view.z - b.z) < 4.5) ?? { view: b }; return flee(b, f.view.x, f.view.z); }
      if (b.t < 0) flee(b, b.x + Math.sin(b.yaw), b.z + Math.cos(b.yaw));
      return;
    }
    const me = b.grudge ? G()?.byId.get('me') : null;
    if (b.st === 'flee') { b.vy += (3 - b.vy) * dt; if (b.t < 0) { b.st = me ? 'rache' : 'fly'; b.t = me ? 14 : R(12, 45); } }
    else if (b.st === 'rache') { // sauer: genau über dich fliegen und etwas fallen lassen
      const v = me?.view;
      if (!me?.alive || b.t < 0) { b.st = 'fly'; b.t = R(10, 30); b.grudge = 0; }
      else {
        // Vorhalten: Bis unten braucht der Klecks gut 0,7 Sekunden
        const x = v.x + v.vx * b.lead, z = v.z + v.vz * b.lead, far = Math.hypot(x - b.x, z - b.z);
        steer(b, x, v.y + 8, z, Math.min(Math.hypot(v.vx, v.vz) + 1.5 + far * 1.8, 27), 4.5, dt);
        if (far < 0.65 && b.y > v.y + 5 && world.sees(b.x, b.y - 0.3, b.z, v.x, v.y + 1.8, v.z)) {
          drops.push({ x: b.x, y: b.y - 0.2, z: b.z, vy: -2 });
          bus.emit('bird', { what: 'drop', x: b.x, y: b.y, z: b.z });
          Object.assign(b, { st: 'fly', t: R(10, 30), grudge: 0 });
        }
      }
    } else if (b.st === 'land') {
      const p = b.perch, far = Math.hypot(p.x - b.x, p.z - b.z), l = Math.hypot(far, p.y + 0.27 * b.size - b.y);
      if (l < 0.22) return sit(b, p);
      steer(b, p.x, p.y + 0.27 * b.size + Math.min(5, Math.max(0, far - 1.2) * 0.42), p.z, clamp(l * 1.5, 1.1, 8), l < 5 ? 5 : 1.8, dt);
      if ((tick + b.i) % 16 === 0 && busy(p, 6)) { p.by = null; b.perch = null; b.st = 'fly'; b.t = R(6, 20); }
    } else {
      const x = b.x - cx - b.ox, z = b.z - cz - b.oz, a = Math.atan2(z, x) + b.dir * 0.55;
      steer(b, cx + b.ox + Math.cos(a) * b.r, b.h + Math.sin(time * 0.35 + b.i) * 2, cz + b.oz + Math.sin(a) * b.r, 7.4, 1.3, dt);
      if (b.t < 0) {
        b.t = R(10, 40);
        const free = perches.filter((p) => !p.by && !busy(p, 9));
        if (free.length && Math.random() < 0.75) { const p = free[Math.floor(Math.random() * free.length)]; p.by = b; b.perch = p; b.st = 'land'; }
      }
    }
    b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
    const h = Math.hypot(b.vx, b.vz), yaw = h > 0.6 ? Math.atan2(-b.vx, -b.vz) : b.yaw, d = wrap(yaw - b.yaw);
    b.yaw += d * Math.min(1, dt * 7);
    b.roll = damp(b.roll, clamp(d * 1.6, -0.9, 0.9), 4, dt);
    b.pitch = damp(b.pitch, clamp(Math.atan2(b.vy, h + 2) * 0.7, -0.6, 0.7), 5, dt);
    b.fold = damp(b.fold, 0, 16, dt); b.nod = damp(b.nod, 0, 8, dt);
    const slow = b.st === 'land' && h < 4, hard = b.st === 'flee' || slow, lazy = !hard && b.vy < 1 && Math.sin(time * 0.55 + b.i * 1.9) > -0.1;
    b.amp = damp(b.amp, hard ? 0.95 : lazy ? 0.07 : 0.55, 6, dt);
    b.ph += dt * (hard ? 21 : lazy ? 3 : 10.5);
  }

  L.update = (dt, time) => {
    if (!mesh) return;
    tick++;
    for (const b of L.birds) {
      think(b, dt, time);
      O.position.set(b.x, b.y, b.z); O.rotation.set(b.pitch, b.yaw, b.roll); O.scale.setScalar(b.size); O.updateMatrix();
      mesh.setMatrixAt(b.i, O.matrix); state.setXYZW(b.i, b.ph, b.amp, b.fold, b.nod);
    }
    mesh.instanceMatrix.needsUpdate = state.needsUpdate = true;
    for (let i = drops.length - 1; i >= 0; i--) {
      const d = drops[i], v = G()?.byId.get('me');
      d.vy -= 18 * dt; const y0 = d.y;
      d.y += d.vy * dt;
      fx.puff(d.x, d.y, d.z, 0, 0, 0, 0.05, 0.12, 0xf3f5ee, 0, 0);
      const head = v?.alive && d.y < v.view.y + 1.9 && y0 > v.view.y + 0.4 && Math.hypot(v.view.x - d.x, v.view.z - d.z) < 0.85;
      const floor = !head && world.ray(d.x, y0, d.z, 0, -1, 0, Math.max(0.05, y0 - d.y + 0.05)).brush;
      if (!head && !floor && d.y > map.min[1] - 4) continue;
      if (head) splat(); 
      for (let k = 0; k < 7; k++) fx.puff(d.x, d.y + 0.1, d.z, R(-1.6, 1.6), R(0.6, 2.4), R(-1.6, 1.6), R(0.03, 0.08), R(0.25, 0.5), 0xf3f5ee, 12, 1);
      bus.emit('bird', { what: head ? 'splat' : 'miss', x: d.x, y: d.y, z: d.z });
      drops.splice(i, 1);
    }
  };

  // Getroffen: ein Klecks auf der Scheibe, nie über dem Fadenkreuz
  function splat() {
    // Zackiger Stern mit runden Enden, dazu Spritzer und zwei dunkle Schlieren
    const n = 22, pts = Array.from({ length: n }, (_, i) => { const a = (i + R(-0.25, 0.25)) / n * Math.PI * 2, r = i % 2 ? R(15, 21) : R(26, 47); return [50 + Math.cos(a) * r, 50 + Math.sin(a) * r * 0.9]; });
    const mid = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2].map((x) => x.toFixed(1)).join(' ');
    const path = `M${mid(pts[n - 1], pts[0])}` + pts.map((p, i) => `Q${p[0].toFixed(1)} ${p[1].toFixed(1)} ${mid(p, pts[(i + 1) % n])}`).join('') + 'Z';
    const dots = Array.from({ length: 9 }, () => { const a = R(0, 6.28), r = R(36, 50); return `<ellipse cx="${(50 + Math.cos(a) * r).toFixed(1)}" cy="${(50 + Math.sin(a) * r).toFixed(1)}" rx="${R(1, 3.2).toFixed(1)}" ry="${R(1, 2.6).toFixed(1)}"/>`; }).join('');
    const el = document.createElement('div');
    el.className = 'klecks';
    el.style.cssText = `left:${Math.random() < 0.5 ? R(4, 20) : R(62, 78)}vw;top:${R(6, 30)}vh`;
    el.innerHTML = `<svg viewBox="0 0 100 130"><g fill="#f4f6ef"><path d="${path}"/>${dots}<path d="M40 60Q43 100 45 104Q48 100 49 60ZM55 60Q57 118 60 124Q63 118 63 58Z"/></g><g fill="none" stroke="#6f6f4a" stroke-linecap="round" stroke-width="3.4"><path d="M41 47Q48 41 55 46T62 53"/><path d="M46 56Q50 60 57 58" stroke-width="2.4"/></g></svg>`;
    document.body.append(el); spots.push(el);
    setTimeout(() => el.remove(), 6000);
  }
  L.splat = splat;
  return L;
}
