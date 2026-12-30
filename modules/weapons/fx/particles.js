// Teilchen: pro Form ein InstancedMesh, alles wird einmal angelegt und danach nur noch wiederverwendet.
//   chip   kleine Brocken, beleuchtet, drehen sich, springen am Boden (floor)
//   puff   Low-Poly-Rauchball, beleuchtet, wächst und schrumpft weg (keine Transparenz)
//   spark  leuchtender Strich in Flugrichtung
//   glow   leuchtende Scheibe, schaut immer zur Kamera
//   ring   leuchtender Ring auf einer Fläche (n = Normale)
import { THREE } from '../../../js/lib.js';

const DEF = {
  x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0.5, delay: 0,
  size: 0.05, end: null,        // Größe am Anfang / am Ende (null = bleibt)
  pop: 0,                       // Anteil der Lebenszeit, in dem es von 0 auf size aufploppt
  grav: 0, drag: 0,             // Schwerkraft in m/s², Luftwiderstand pro Sekunde
  floor: -1e9, bounce: 0.35,    // Bodenhöhe und wie viel Schwung beim Aufprall bleibt
  r: 1, g: 1, b: 1, r1: null, g1: null, b1: null, // lineare Farbe am Anfang und Ende. Über 1 leuchtet stärker (spark, glow, ring)
  fade: 1,                      // leuchtende Formen: Kurve, mit der sie verlöschen (0 = gar nicht)
  spin: 0, rot: 0,              // Drehung rad/s und Startwinkel
  stretch: 0.02, min: 0,        // spark: Länge = Tempo * stretch, mindestens min
  nx: 0, ny: 1, nz: 0, sx: 1, sy: 1, sz: 1,
};
const KEYS = Object.keys(DEF), N = KEYS.length + 4, K = Object.fromEntries(KEYS.map((k, i) => [k, i]));
const AGE = KEYS.length, AX = AGE + 1, AY = AGE + 2, AZ = AGE + 3;

function disc(n, inner = 0) {
  const pos = [], col = [], idx = [];
  if (!inner) {
    pos.push(0, 0, 0); col.push(1, 1, 1);
    for (let i = 0; i <= n; i++) { const a = i / n * Math.PI * 2; pos.push(Math.cos(a) * 0.45, Math.sin(a) * 0.45, 0, Math.cos(a), Math.sin(a), 0); col.push(0.32, 0.32, 0.32, 0, 0, 0); }
    for (let i = 0; i < n; i++) { const a = 1 + i * 2; idx.push(0, a, a + 2, a, a + 1, a + 3, a, a + 3, a + 2); }
  } else {
    for (let i = 0; i <= n; i++) {
      const a = i / n * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      for (const [r, v] of [[inner, 0], [(1 + inner) / 2, 1], [1, 0]]) { pos.push(c * r, s * r, 0); col.push(v, v, v); }
    }
    for (let i = 0; i < n; i++) for (const k of [0, 1]) { const a = i * 3 + k, b = a + 3; idx.push(a, a + 1, b + 1, a, b + 1, b); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  return g;
}

class Pool {
  constructor(kind, geo, mat, cap) {
    this.kind = kind; this.cap = cap; this.n = 0; this.next = 0;
    this.d = new Float32Array(cap * N);
    const m = this.mesh = new THREE.InstancedMesh(geo, mat, cap);
    m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.instanceColor.setUsage(THREE.DynamicDrawUsage);
    m.frustumCulled = false; m.count = 0; m.name = `fx-${kind}`;
  }
  emit(o) {
    let i = this.n;
    if (i >= this.cap) { i = this.next; this.next = (this.next + 1) % this.cap; } else this.n++;
    const d = this.d, p = i * N;
    for (let k = 0; k < KEYS.length; k++) { const v = o[KEYS[k]]; d[p + k] = v === undefined || v === null ? (DEF[KEYS[k]] ?? NaN) : v; }
    d[p + AGE] = -d[p + K.delay];
    // zufällige Drehachse
    const a = Math.random() * 6.283, u = Math.random() * 2 - 1, q = Math.sqrt(1 - u * u);
    d[p + AX] = Math.cos(a) * q; d[p + AY] = u; d[p + AZ] = Math.sin(a) * q;
  }
  update(dt, cam) {
    const d = this.d, M = this.mesh.instanceMatrix.array, C = this.mesh.instanceColor.array, kind = this.kind, e = cam?.matrixWorld.elements;
    for (let i = 0; i < this.n; i++) {
      const p = i * N;
      d[p + AGE] += dt;
      if (d[p + AGE] >= d[p + K.life]) {
        const last = --this.n;
        if (i !== last) d.copyWithin(p, last * N, last * N + N);
        i--;
        continue;
      }
      const age = d[p + AGE], m = i * 16, c = i * 3;
      if (age < 0) { M.fill(0, m, m + 16); continue; }
      let vx = d[p + K.vx], vy = d[p + K.vy], vz = d[p + K.vz];
      const drag = Math.exp(-d[p + K.drag] * dt);
      vy -= d[p + K.grav] * dt; vx *= drag; vy *= drag; vz *= drag;
      let x = d[p + K.x] + vx * dt, y = d[p + K.y] + vy * dt, z = d[p + K.z] + vz * dt;
      const lo = d[p + K.floor] + d[p + K.size] * 0.4;
      if (y < lo && vy < 0) { y = lo; vy *= -d[p + K.bounce]; vx *= 0.6; vz *= 0.6; if (vy < 0.4) { vy = 0; vx *= 0.5; vz *= 0.5; d[p + K.spin] = 0; } }
      d[p + K.vx] = vx; d[p + K.vy] = vy; d[p + K.vz] = vz; d[p + K.x] = x; d[p + K.y] = y; d[p + K.z] = z;
      d[p + K.rot] += d[p + K.spin] * dt;

      const t = age / d[p + K.life], s0 = d[p + K.size], s1 = d[p + K.end], pop = d[p + K.pop];
      let s = s1 === s1 ? s0 + (s1 - s0) * t : s0;
      if (pop > 0 && t < pop) { const q = t / pop; s *= q * (2 - q); }
      const glow = kind === 'spark' || kind === 'glow' || kind === 'ring', f = glow && d[p + K.fade] > 0 ? Math.pow(1 - t, d[p + K.fade]) : 1;
      for (let k = 0; k < 3; k++) { const a = d[p + K.r + k], b = d[p + K.r1 + k]; C[c + k] = (b === b ? a + (b - a) * t : a) * f; }
      const sx = s * d[p + K.sx], sy = s * d[p + K.sy], sz = s * d[p + K.sz];
      if (kind === 'chip' || kind === 'puff') {
        const a = d[p + K.rot], ux = d[p + AX], uy = d[p + AY], uz = d[p + AZ], co = Math.cos(a), si = Math.sin(a), q = 1 - co;
        M[m] = (co + ux * ux * q) * sx; M[m + 1] = (uy * ux * q + uz * si) * sx; M[m + 2] = (uz * ux * q - uy * si) * sx; M[m + 3] = 0;
        M[m + 4] = (ux * uy * q - uz * si) * sy; M[m + 5] = (co + uy * uy * q) * sy; M[m + 6] = (uz * uy * q + ux * si) * sy; M[m + 7] = 0;
        M[m + 8] = (ux * uz * q + uy * si) * sz; M[m + 9] = (uy * uz * q - ux * si) * sz; M[m + 10] = (co + uz * uz * q) * sz; M[m + 11] = 0;
      } else if (kind === 'spark') {
        const v = Math.hypot(vx, vy, vz) || 1, L = Math.max(d[p + K.min], v * d[p + K.stretch]), dx = vx / v, dy = vy / v, dz = vz / v;
        let rx = dy === 1 ? 1 : -dz, rz = dy === 1 ? 0 : dx; const rl = Math.hypot(rx, rz) || 1; rx /= rl; rz /= rl;
        const qx = -dy * rz, qy = dx * rz - dz * rx, qz = dy * rx;
        M[m] = rx * sx; M[m + 1] = 0; M[m + 2] = rz * sx; M[m + 3] = 0;
        M[m + 4] = qx * sy; M[m + 5] = qy * sy; M[m + 6] = qz * sy; M[m + 7] = 0;
        M[m + 8] = dx * L; M[m + 9] = dy * L; M[m + 10] = dz * L; M[m + 11] = 0;
      } else {
        let ax, ay, az, bx, by, bz;
        if (kind === 'glow' && e) { ax = e[0]; ay = e[1]; az = e[2]; bx = e[4]; by = e[5]; bz = e[6]; }
        else {
          const nx = d[p + K.nx], ny = d[p + K.ny], nz = d[p + K.nz];
          if (Math.abs(ny) > 0.9) { ax = 1; ay = 0; az = 0; } else { const l = Math.hypot(nx, nz); ax = nz / l; ay = 0; az = -nx / l; }
          bx = ny * az - nz * ay; by = nz * ax - nx * az; bz = nx * ay - ny * ax;
        }
        const a = d[p + K.rot], co = Math.cos(a), si = Math.sin(a);
        M[m] = (ax * co + bx * si) * sx; M[m + 1] = (ay * co + by * si) * sx; M[m + 2] = (az * co + bz * si) * sx; M[m + 3] = 0;
        M[m + 4] = (bx * co - ax * si) * sy; M[m + 5] = (by * co - ay * si) * sy; M[m + 6] = (bz * co - az * si) * sy; M[m + 7] = 0;
        M[m + 8] = ay * bz - az * by; M[m + 9] = az * bx - ax * bz; M[m + 10] = ax * by - ay * bx; M[m + 11] = 0;
      }
      M[m + 12] = x; M[m + 13] = y; M[m + 14] = z; M[m + 15] = 1;
    }
    this.mesh.count = this.n;
    if (this.n || this.was) {
      const im = this.mesh.instanceMatrix, ic = this.mesh.instanceColor;
      im.clearUpdateRanges(); ic.clearUpdateRanges();
      im.addUpdateRange(0, this.n * 16); ic.addUpdateRange(0, this.n * 3);
      im.needsUpdate = ic.needsUpdate = true;
    }
    this.was = this.n;
  }
}

export function createParticles(scene, { chips = 700, puffs = 420, sparks = 1400, glows = 160, rings = 40 } = {}) {
  const flat = (g) => { const f = g.index ? g.toNonIndexed() : g; f.computeVertexNormals(); return f; };
  const lit = () => new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true });
  const shine = (vertexColors) => new THREE.MeshBasicMaterial({ color: 0xffffff, vertexColors, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false });
  const P = {
    pools: {
      chip: new Pool('chip', flat(new THREE.BoxGeometry(1, 0.7, 0.5)), lit(), chips),
      puff: new Pool('puff', flat(new THREE.IcosahedronGeometry(0.5, 1)), lit(), puffs),
      spark: new Pool('spark', new THREE.BoxGeometry(1, 1, 1), shine(false), sparks),
      glow: new Pool('glow', disc(14), shine(true), glows),
      ring: new Pool('ring', disc(28, 0.72), shine(true), rings),
    },
    update(dt, camera) { for (const k in P.pools) P.pools[k].update(dt, camera); },
    get count() { let n = 0; for (const k in P.pools) n += P.pools[k].n; return n; },
    clear() { for (const k in P.pools) P.pools[k].n = 0; },
    dispose() { for (const k in P.pools) { const m = P.pools[k].mesh; scene.remove(m); m.geometry.dispose(); m.material.dispose(); m.dispose(); } },
  };
  for (const k in P.pools) { P[k] = (o) => P.pools[k].emit(o); scene.add(P.pools[k].mesh); }
  P.pools.glow.mesh.renderOrder = 6; P.pools.spark.mesh.renderOrder = 5; P.pools.ring.mesh.renderOrder = 4;
  return P;
}
