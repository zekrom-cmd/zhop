// Treffer an Figuren und Kills. Kein Blut: Die Figur ist Spielzeug, es fliegen Lacksplitter, und am Ende zerplatzt sie in Klötze.
import { THREE, lin, pick, clamp } from '../../../js/lib.js';
import { common, show, warmUp, SPIKE, HALO } from './guns.js';

const TAU = Math.PI * 2, F = 19; // Zahlen pro Klotz: Ort, Tempo, Drehachse, Winkel, Drehung, Maße, Alter, Dauer, Boden, Form
const HOT = lin(0xfffbe6), GOLD = lin(0xffc62e), FIRE = lin(0xff8a1e);
const CONFETTI = [[0.8, 0.07, 0.03], [0.8, 0.07, 0.03], [0.85, 0.27, 0.03], [0.8, 0.78, 0.7]], STARS = [[0.9, 0.55, 0.06], [0.85, 0.8, 0.68], [0.85, 0.27, 0.03]];
const FIGURE = [0xf0742a, 0x1e3f66, 0xe0a57e].map(lin); // Oberteil, Hose, Haut

// Klotz mit gebrochenen Kanten, Kugel und Zapfen in einer Geometrie: aPart sagt, zu welcher Form eine Ecke gehört
function pieces() {
  const pos = [], part = [], add = (g, k) => { const p = g.index ? g.toNonIndexed().attributes.position : g.attributes.position; for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); part.push(k); } };
  const b = 0.36, e = 0.5, quad = (a, c, d, f) => { for (const q of [a, c, d, a, d, f]) pos.push(...q), part.push(0); };
  const at = (ax, s, u, v, w) => { const q = [0, 0, 0]; q[ax] = s * w; q[(ax + 1) % 3] = u; q[(ax + 2) % 3] = v; return q; };
  for (let ax = 0; ax < 3; ax++) for (const s of [1, -1]) {
    const c = [[-b, -b], [b, -b], [b, b], [-b, b]].map(([u, v]) => at(ax, s, u, v, e));
    s > 0 ? quad(...c) : quad(...c.reverse());
    for (const t of [1, -1]) { // Fase zur nächsten Achse
      const q = [at(ax, s, t * b, -b, e), at(ax, s, t * b, b, e), at(ax, s, t * e, b, b), at(ax, s, t * e, -b, b)];
      s * t > 0 ? quad(q[0], q[3], q[2], q[1]) : quad(...q);
    }
  }
  for (const x of [1, -1]) for (const y of [1, -1]) for (const z of [1, -1]) { const t = [[x * e, y * b, z * b], [x * b, y * e, z * b], [x * b, y * b, z * e]]; for (const q of x * y * z > 0 ? t : t.reverse()) pos.push(...q), part.push(0); }
  add(new THREE.IcosahedronGeometry(0.5, 1), 1); add(new THREE.CylinderGeometry(0.5, 0.42, 1, 7), 2);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aPart', new THREE.Float32BufferAttribute(part, 1));
  return g;
}

function createChunks(scene, cap = 240) {
  const geo = pieces(), shape = new THREE.InstancedBufferAttribute(new Float32Array(cap), 1).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('aShape', shape);
  const mat = new THREE.MeshPhongMaterial({ flatShading: true, specular: 0x3a3a3a, shininess: 40 });
  mat.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aPart, aShape;').replace('#include <begin_vertex>', 'vec3 transformed = abs(aPart - aShape) < .5 ? position : vec3(0.);');
  };
  const mesh = new THREE.InstancedMesh(geo, mat, cap), M = mesh.instanceMatrix.array, d = new Float32Array(cap * F);
  mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3).setUsage(THREE.DynamicDrawUsage);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.count = 0; mesh.name = 'fx-chunks';
  scene.add(warmUp(mesh));
  const C = mesh.instanceColor.array;
  let n = 0, next = 0;
  return {
    add(kind, x, y, z, vx, vy, vz, sx, sy, sz, life, floor, c, k) {
      let i = n; if (i >= cap) { i = next; next = (next + 1) % cap; } else n++;
      const p = i * F, u = Math.random() * 2 - 1, a = Math.random() * TAU, q = Math.sqrt(1 - u * u);
      d[p] = x; d[p + 1] = y; d[p + 2] = z; d[p + 3] = vx; d[p + 4] = vy; d[p + 5] = vz; d[p + 6] = Math.cos(a) * q; d[p + 7] = u; d[p + 8] = Math.sin(a) * q;
      d[p + 9] = a; d[p + 10] = 6 + Math.random() * 12; d[p + 11] = sx; d[p + 12] = sy; d[p + 13] = sz; d[p + 14] = 0; d[p + 15] = life; d[p + 16] = floor; d[p + 17] = Math.min(sx, sy, sz) * 0.45; d[p + 18] = kind;
      C[i * 3] = c[0] * k; C[i * 3 + 1] = c[1] * k; C[i * 3 + 2] = c[2] * k; mesh.instanceColor.needsUpdate = true;
    },
    update(dt) {
      show(mesh, n > 0);
      if (!n && !mesh.count) return;
      for (let i = 0; i < n; i++) {
        const p = i * F, m = i * 16, age = d[p + 14] += dt, life = d[p + 15];
        if (age >= life) {
          const q = --n;
          if (q !== i) { d.copyWithin(p, q * F, q * F + F); C.copyWithin(i * 3, q * 3, q * 3 + 3); mesh.instanceColor.needsUpdate = true; }
          i--; continue;
        }
        d[p + 4] -= 17 * dt;
        d[p] += d[p + 3] * dt; d[p + 1] += d[p + 4] * dt; d[p + 2] += d[p + 5] * dt; d[p + 9] += d[p + 10] * dt;
        const lo = d[p + 16] + d[p + 17];
        if (d[p + 1] < lo && d[p + 4] < 0) { d[p + 1] = lo; d[p + 4] *= -0.4; d[p + 3] *= 0.62; d[p + 5] *= 0.62; d[p + 10] *= d[p + 4] < 1 ? 0 : 0.6; if (d[p + 4] < 1) d[p + 4] = 0; }
        const k = Math.min(1, (life - age) / 0.22), x = d[p + 6], y = d[p + 7], z = d[p + 8], co = Math.cos(d[p + 9]), si = Math.sin(d[p + 9]), q = 1 - co;
        const sx = d[p + 11] * k, sy = d[p + 12] * k, sz = d[p + 13] * k;
        M[m] = (co + x * x * q) * sx; M[m + 1] = (y * x * q + z * si) * sx; M[m + 2] = (z * x * q - y * si) * sx;
        M[m + 4] = (x * y * q - z * si) * sy; M[m + 5] = (co + y * y * q) * sy; M[m + 6] = (z * y * q + x * si) * sy;
        M[m + 8] = (x * z * q + y * si) * sz; M[m + 9] = (y * z * q - x * si) * sz; M[m + 10] = (co + z * z * q) * sz;
        M[m + 12] = d[p]; M[m + 13] = d[p + 1]; M[m + 14] = d[p + 2]; M[m + 15] = 1; shape.array[i] = d[p + 18];
      }
      mesh.count = n; mesh.instanceMatrix.needsUpdate = shape.needsUpdate = true;
    },
    clear() { n = mesh.count = 0; },
  };
}

// col oder skin einer Figur: eine Farbe (0xRRGGBB), eine Liste oder ein Objekt voller Farben. Eine kleine Zahl ist nur die Nummer der Figur.
function colorsOf(f) {
  for (const v of [f?.col, f?.skin]) {
    const list = (v && typeof v === 'object' ? Object.values(v) : [v]).filter((c) => Number.isFinite(c) && c > 255).map(lin);
    if (list.length) return [list[0], list[1] ?? FIGURE[1], list[2] ?? FIGURE[2]];
  }
  return FIGURE;
}

export function createBodyFx({ scene, P, world, rand }) {
  const { lights: L, shots } = common(scene), chunks = createChunks(scene);
  const eye = new THREE.Vector3(), W = new THREE.Vector3(), U = new THREE.Vector3(), V = new THREE.Vector3(), N = new THREE.Vector3(), ahead = new THREE.Vector3();
  const chip = { grav: 13, drag: 1.2, size: 0, end: 0, life: 0, spin: 0, rot: 0, sy: 0.75, sz: 0.28, r: 0, g: 0, b: 0 };
  const puff = { size: 0, end: 0, life: 0, drag: 4, grav: -1, pop: 0.08, r: 0, g: 0, b: 0 };
  const ring = { nx: 0, ny: 1, nz: 0, size: 0, end: 0, life: 0, fade: 1.2, r: 0, g: 0, b: 0 };
  let W0 = null, pace = 1; // pace: aus der Nähe fliegt alles langsamer und breiter zurück, sonst klebt es einem im Gesicht

  // Schussrichtung: vom letzten Schuss des Angreifers zum Treffer, bei Explosionen von unten
  function aim(from, slot, x, y, z) {
    const o = slot === 3 ? null : shots.get(from);
    if (o) W.set(x - o.x, y - o.y, z - o.z).normalize(); else W.set(0, 1, 0);
    U.set(W.z, 0, -W.x); if (U.lengthSq() < 1e-4) U.set(1, 0, 0); U.normalize(); V.crossVectors(W, U);
  }
  // Zacken quer zur Schussrichtung um (x, y, z)
  function star(x, y, z, n, R, wide, life, col) {
    const a0 = rand(TAU);
    for (let i = 0; i < n; i++) {
      const a = a0 + i / n * TAU, c = Math.cos(a), s = Math.sin(a);
      L.add(SPIKE, false, x, y, z, U.x * c + V.x * s, U.y * c + V.y * s, U.z * c + V.z * s, R * (i % 2 ? 0.72 : 1.1), R * wide, life, col);
    }
  }
  // Splitter: dir 1 = mit der Kugel hinten raus, -1 = zurück zum Schützen
  function confetti(x, y, z, n, dir, v0, v1, wide, size, colors) {
    const slow = dir < 0 ? pace : 1;
    for (let i = 0; i < n; i++) {
      const a = rand(TAU), q = Math.sqrt(Math.random()) * wide * (2.2 - 1.2 * slow), c = Math.cos(a) * q, s = Math.sin(a) * q, v = rand(v0, v1) * slow, k = pick(colors);
      chip.x = x; chip.y = y; chip.z = z; chip.vx = (W.x * dir + U.x * c + V.x * s) * v; chip.vy = (W.y * dir + U.y * c + V.y * s) * v + 1.6; chip.vz = (W.z * dir + U.z * c + V.z * s) * v;
      chip.size = rand(0.7, 1.3) * size; chip.life = rand(0.35, 0.65); chip.spin = rand(9, 22); chip.rot = rand(TAU); chip.r = k[0]; chip.g = k[1]; chip.b = k[2];
      P.chip(chip);
    }
  }

  return {
    // own = mein Treffer, me = ich bin getroffen: dann nichts vor die Kamera spritzen
    hit(ev, own, me) {
      if (me) return;
      const far = Math.hypot(ev.x - eye.x, ev.y - eye.y, ev.z - eye.z), k = far > 60 ? 0.4 : own ? 1 : 0.6;
      const g = Math.min(3, 1 + far / 18) * clamp(0.4 + far / 7, 0.5, 1); // weit weg größer, auf Armlänge kleiner
      pace = clamp(far / 5, 0.4, 1);
      aim(ev.from, ev.slot, ev.x, ev.y, ev.z);
      const x = ev.x - W.x * 0.1, y = ev.y - W.y * 0.1, z = ev.z - W.z * 0.1;
      if (ev.head) {
        star(x, y, z, 8, 0.34 * g, 0.2, 0.055, GOLD); star(x, y, z, 5, 0.17 * g, 0.42, 0.045, HOT); // kurz: Im Dauerfeuer muss der Kopf zwischen zwei Treffern zu sehen sein
        L.add(HALO, false, x, y, z, 0, 0, 1, 0, 0.6 * g, 0.1, FIRE, 0.6, 0);
        ring.x = x; ring.y = y; ring.z = z; ring.nx = -W.x; ring.ny = -W.y; ring.nz = -W.z; ring.size = 0.14 * g; ring.end = 0.62 * g; ring.life = 0.2; ring.r = 2.2; ring.g = 1.3; ring.b = 0.3;
        P.ring(ring);
        confetti(x, y, z, Math.round(11 * k), -1, 2, 5.5, 1.3, 0.095 * g, STARS); confetti(ev.x, ev.y, ev.z, Math.round(7 * k), 1, 3, 8, 0.6, 0.095 * g, STARS);
      } else {
        const n = Math.min(16, 7 + ev.dmg / 9) * k;
        star(x, y, z, 6, 0.21 * g, 0.24, 0.05, FIRE); star(x, y, z, 4, 0.12 * g, 0.4, 0.045, HOT);
        confetti(x, y, z, Math.round(n * 0.7), -1, 2, 5.5, 1.5, 0.1 * g, CONFETTI); confetti(ev.x + W.x * 0.4, ev.y + W.y * 0.4, ev.z + W.z * 0.4, Math.round(n * 0.6), 1, 3, 8, 0.6, 0.1 * g, CONFETTI);
      }
    },
    // fighter = der Getroffene, seine Farben fliegen davon. Wegblenden muss ihn das Figuren-Modul
    kill(ev, fighter, own) {
      const [top, legs, skin] = colorsOf(fighter), y = ev.y, my = y + 1;
      let x = ev.x, z = ev.z, vx = (ev.vx ?? 0) * 0.65, vz = (ev.vz ?? 0) * 0.65;
      aim(ev.from, ev.slot, x, my, z);
      N.set(eye.x - x, eye.y - my, eye.z - z);
      const far = N.length(), many = far > 70 ? 0.6 : 1, mine = (!own || ev.from === ev.to) && Math.hypot(N.x, eye.y - y - 1.4, N.z) < 1.1;
      N.normalize();
      if (mine) {
        // Ich selbst: Die Kamera fährt gleich vom Täter weg nach hinten. Also platze ich ein Stück vor ihr, zum Täter hin, und nichts fliegt zurück
        const o = ev.from === ev.to ? null : shots.get(ev.from);
        if (o) N.set(x - o.x, 0, z - o.z); else N.copy(ahead).negate();
        N.normalize(); x -= N.x * 1.4; z -= N.z * 1.4;
        const back = Math.max(0, vx * N.x + vz * N.z); vx -= N.x * (back + 4); vz -= N.z * (back + 4);
      } else { vx += W.x * 3.5; vz += W.z * 3.5; }
      const shy = mine ? 1 : 1 - clamp((far - 1) / 4, 0, 1); // 1 = direkt vor der Nase: Dann fliegt nichts zur Kamera
      const H = world()?.ray(x, y + 0.3, z, 0, -1, 0, 30), floor = H?.brush ? y + 0.3 - H.t : -1e9, vy = Math.max(0, ev.vy ?? 0) * 0.5 + 3.2;
      // Klotz aus dem Körper: Lage in der Figur, von der Mitte weg
      const bit = (kind, lx, ly, lz, sx, sy, sz, c, v = 1) => {
        const l = Math.hypot(lx, ly - 1, lz) + 0.25, s = rand(2.2, 5.2) * v * (mine ? 1.8 : 1), bx = vx + lx / l * s + rand(-1, 1), by = vy + (ly - 1) / l * s + rand(0, 2), bz = vz + lz / l * s + rand(-1, 1);
        const d = Math.max(0, bx * N.x + by * N.y + bz * N.z) * shy * 1.3;
        chunks.add(kind, x + lx, y + ly, z + lz, bx - N.x * d, by - N.y * d, bz - N.z * d, sx, sy, sz, rand(0.95, 1.5), floor, c, rand(0.85, 1.12));
      };
      const r = () => rand(-0.24, 0.24);
      for (let i = 0; i < 10 * many; i++) { const s = rand(0.15, 0.27); bit(0, r(), rand(0.85, 1.45), r() * 0.8, s, s * rand(0.6, 1), s * rand(0.6, 1), top); }
      for (let i = 0; i < 6 * many; i++) bit(i % 2 ? 2 : 0, r(), rand(0.15, 0.75), r() * 0.7, 0.15, rand(0.2, 0.32), 0.15, legs);
      for (let i = 0; i < 4 * many; i++) bit(2, (i % 2 ? 0.4 : -0.4) + r() * 0.3, rand(0.95, 1.4), r(), 0.11, rand(0.18, 0.28), 0.11, i < 2 ? top : skin, 1.2);
      bit(1, 0, 1.62, 0, 0.36, 0.36, 0.36, skin, 0.9); bit(0, 0, 1.82, 0, 0.36, 0.13, 0.36, GOLD, 1.3);
      for (let i = 0; i < 9 * many; i++) { const s = rand(0.06, 0.1); bit(i % 3, r(), rand(0.4, 1.6), r(), s, s, s, [top, legs, HOT][i % 3], 1.8); }
      if (mine) return;

      const f = 1 - 0.55 * shy;
      ring.x = x + N.x * 0.3; ring.y = my + N.y * 0.3; ring.z = z + N.z * 0.3; ring.nx = N.x; ring.ny = N.y; ring.nz = N.z;
      ring.size = 0.4 * f; ring.end = (own ? 2 : 1.6) * f; ring.life = 0.26; ring.r = 1.8; ring.g = 1.3; ring.b = 0.6; P.ring(ring);
      star(x, my, z, 9, (own ? 1.15 : 0.9) * f, 0.15, 0.075, FIRE); star(x, my, z, 6, 0.55 * f, 0.3, 0.06, HOT);
      L.add(HALO, false, x, my, z, 0, 0, 1, 0, 1.6 * f, 0.1, FIRE, 0.5, 0);
      // Drei Rauchwolken mit einem Hauch der Figurfarbe, jede aus einem großen und zwei kleinen Bällen
      puff.r = 0.36 + top[0] * 0.2; puff.g = 0.35 + top[1] * 0.2; puff.b = 0.33 + top[2] * 0.2;
      for (let i = 0; i < 3; i++) {
        const cx = rand(-0.2, 0.2), cz = rand(-0.2, 0.2), s = rand(0.42, 0.6) * f;
        puff.vx = vx * 0.5 + rand(-2.5, 2.5) * f; puff.vy = rand(0.5, 2.5); puff.vz = vz * 0.5 + rand(-2.5, 2.5) * f;
        for (let j = 0; j < 3; j++) {
          puff.x = x + cx + (j && rand(-0.3, 0.3)); puff.y = y + 0.5 + i * 0.45 + (j && rand(-0.2, 0.3)); puff.z = z + cz + (j && rand(-0.3, 0.3));
          puff.size = s * (j ? rand(0.5, 0.75) : 1); puff.life = rand(0.24, 0.42); P.puff(puff);
        }
      }
    },
    update(dt, camera) {
      const w = world();
      if (w !== W0) { W0 = w; chunks.clear(); }
      if (camera) { const e = camera.matrixWorld.elements; eye.copy(camera.position); ahead.set(-e[8], 0, -e[10]).normalize(); }
      chunks.update(dt);
    },
  };
}
