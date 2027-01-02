// Teilchen: pro Form ein InstancedMesh, alles wird einmal angelegt und danach nur noch wiederverwendet.
//   chip   kleine Brocken, drehen sich, springen am Boden (floor)
//   puff   Low-Poly-Rauchball, wächst und schrumpft weg (keine Transparenz)
// Was leuchtet (Blitze, Funken, Ringe), rechnen guns.js, boom.js und moves.js in der Grafikkarte.
import { THREE } from '../../../js/lib.js';
import { airOf } from '../kit.js';

// Zahlen pro Teilchen im Vorrat, in dieser Reihenfolge
const [X, Y, Z, VX, VY, VZ, LIFE, SIZE, END, POP, GRAV, DRAG, FLOOR, BOUNCE, R, G, B, SPIN, ROT, SX, SY, SZ, AGE, AX, AY, AZ, HOT, N] = Array(28).keys();

class Pool {
  constructor(name, geo, cap, air) {
    this.air = air; this.cap = cap; this.n = 0; this.next = 0;
    this.d = new Float32Array(cap * N);
    const flat = geo.index ? geo.toNonIndexed() : geo; flat.computeVertexNormals();
    const m = this.mesh = new THREE.InstancedMesh(flat, new THREE.MeshLambertMaterial({ flatShading: true }), cap);
    m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.instanceColor.setUsage(THREE.DynamicDrawUsage);
    m.frustumCulled = m.visible = false; m.count = 0; m.name = `fx-${name}`; // Leer wird nichts gezeichnet, das Vorwärmen macht ../index.js
    m.receiveShadow = true;
    this.used = [m.instanceMatrix, m.instanceColor].map((a) => ({ a, range: { start: 0, count: 0 } })); // Nur Belegtes wandert zur Grafikkarte
  }
  emit({
    x = 0, y = 0, z = 0, vx = 0, vy = 0, vz = 0, life = 0.5, delay = 0,
    size = 0.05, end = size,          // Größe am Anfang und am Ende
    pop = 0,                          // Anteil der Lebenszeit, in dem es von 0 auf size aufploppt
    grav = 0, drag = 0,               // Schwerkraft in m/s², Luftwiderstand pro Sekunde
    floor = -1e9, bounce = 0.35,      // Bodenhöhe und wie viel Schwung beim Aufprall bleibt
    r = 1, g = 1, b = 1,              // lineare Farbe
    spin = 0, rot = 0,                // Drehung rad/s und Startwinkel, die Achse ist Zufall
    sx = 1, sy = 1, sz = 1,
    hot = 0,                          // so viel Glut hat es nachts vom Feuer in sich, am Tag sieht man sie nicht
  }) {
    if (this.air.night) { const t = this.air.tint(x, y, z); r *= t[0]; g *= t[1]; b *= t[2]; } // Farbe der Lampen hier
    let i = this.n;
    if (i >= this.cap) { i = this.next; this.next = (this.next + 1) % this.cap; } else this.n++;
    const d = this.d, p = i * N;
    d[p + X] = x; d[p + Y] = y; d[p + Z] = z; d[p + VX] = vx; d[p + VY] = vy; d[p + VZ] = vz; d[p + LIFE] = life; d[p + AGE] = -delay;
    d[p + SIZE] = size; d[p + END] = end; d[p + POP] = pop; d[p + GRAV] = grav; d[p + DRAG] = drag; d[p + FLOOR] = floor; d[p + BOUNCE] = bounce;
    d[p + R] = r; d[p + G] = g; d[p + B] = b; d[p + SPIN] = spin; d[p + ROT] = rot; d[p + SX] = sx; d[p + SY] = sy; d[p + SZ] = sz;
    const a = Math.random() * 6.283, u = Math.random() * 2 - 1, q = Math.sqrt(1 - u * u);
    d[p + AX] = Math.cos(a) * q; d[p + AY] = u; d[p + AZ] = Math.sin(a) * q; d[p + HOT] = hot * this.air.night;
  }
  update(dt) {
    const d = this.d, M = this.mesh.instanceMatrix.array, C = this.mesh.instanceColor.array, glow = this.air.embers;
    for (let i = 0; i < this.n; i++) {
      const p = i * N;
      d[p + AGE] += dt;
      if (d[p + AGE] >= d[p + LIFE]) {
        const last = --this.n;
        if (i !== last) d.copyWithin(p, last * N, last * N + N);
        i--;
        continue;
      }
      const m = i * 16, c = i * 3;
      if (d[p + AGE] < 0) { M.fill(0, m, m + 16); continue; }
      let vx = d[p + VX], vy = d[p + VY], vz = d[p + VZ];
      const drag = Math.exp(-d[p + DRAG] * dt);
      vy -= d[p + GRAV] * dt; vx *= drag; vy *= drag; vz *= drag;
      let x = d[p + X] + vx * dt, y = d[p + Y] + vy * dt, z = d[p + Z] + vz * dt;
      const lo = d[p + FLOOR] + d[p + SIZE] * 0.4;
      if (y < lo && vy < 0) { y = lo; vy *= -d[p + BOUNCE]; vx *= 0.6; vz *= 0.6; if (vy < 0.4) { vy = 0; vx *= 0.5; vz *= 0.5; d[p + SPIN] = 0; } }
      d[p + VX] = vx; d[p + VY] = vy; d[p + VZ] = vz; d[p + X] = x; d[p + Y] = y; d[p + Z] = z;

      const t = d[p + AGE] / d[p + LIFE], pop = d[p + POP];
      let s = d[p + SIZE] + (d[p + END] - d[p + SIZE]) * t;
      if (t < pop) { const q = t / pop; s *= q * (2 - q); }
      const sx = s * d[p + SX], sy = s * d[p + SY], sz = s * d[p + SZ];
      d[p + ROT] += d[p + SPIN] * dt;
      const a = d[p + ROT], ux = d[p + AX], uy = d[p + AY], uz = d[p + AZ], co = Math.cos(a), si = Math.sin(a), q = 1 - co;
      M[m] = (co + ux * ux * q) * sx; M[m + 1] = (uy * ux * q + uz * si) * sx; M[m + 2] = (uz * ux * q - uy * si) * sx; M[m + 3] = 0;
      M[m + 4] = (ux * uy * q - uz * si) * sy; M[m + 5] = (co + uy * uy * q) * sy; M[m + 6] = (uz * uy * q + ux * si) * sy; M[m + 7] = 0;
      M[m + 8] = (ux * uz * q + uy * si) * sz; M[m + 9] = (uy * uz * q - ux * si) * sz; M[m + 10] = (co + uz * uz * q) * sz; M[m + 11] = 0;
      M[m + 12] = x; M[m + 13] = y; M[m + 14] = z; M[m + 15] = 1;
      C[c] = d[p + R]; C[c + 1] = d[p + G]; C[c + 2] = d[p + B];
      if (d[p + HOT] > 0) { const h = d[p + HOT] * Math.exp(-9 * d[p + AGE]); C[c] += glow[0] * h; C[c + 1] += glow[1] * h; C[c + 2] += glow[2] * h; }
    }
    this.mesh.count = this.n;
    this.mesh.visible = this.n > 0;
    if (this.n) for (const { a, range } of this.used) { range.count = this.n * a.itemSize; a.updateRanges.length = 0; a.updateRanges.push(range); a.needsUpdate = true; }
  }
}

export function createParticles(scene) {
  const air = airOf(scene), chip = new Pool('chip', new THREE.BoxGeometry(1, 0.7, 0.5), 700, air), puff = new Pool('puff', new THREE.IcosahedronGeometry(0.5, 1), 420, air);
  scene.add(chip.mesh, puff.mesh);
  return {
    pools: { chip, puff },
    chip: (o) => chip.emit(o), puff: (o) => puff.emit(o),
    update(dt) { chip.update(dt); puff.update(dt); },
    get count() { return chip.n + puff.n; },
    clear() { chip.n = puff.n = 0; },
    dispose() { for (const { mesh } of [chip, puff]) { scene.remove(mesh); mesh.geometry.dispose(); mesh.material.dispose(); mesh.dispose(); } },
  };
}
