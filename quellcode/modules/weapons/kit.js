// Low-Poly-Baukasten für alles, was man in der Hand hält. Sammelt flache Flächen mit Farbe und Oberfläche
// und macht daraus pro beweglichem Teil genau ein Netz (ein Draw Call).
//
// Waffenraum: Ursprung am Griff (Handfläche rechts), Lauf nach -z, y oben, x rechts, 1 = 1 m.
// Seitenprofile zeichnet man als [f, y]: f = nach vorn (Mündung rechts im Bild), also z = -f.
import { THREE, lin, clamp } from '../../js/lib.js';
import { LIGHT, lightOf } from '../../js/light.js';

// Lackfarben passend zur Karte (js/mapkit.js COL)
export const PAL = {
  red: 0xe04a2f, orange: 0xf0742a, yellow: 0xf4a81d, blue: 0x2467a8, navy: 0x1e3f66, teal: 0x23a19a, white: 0xeef0ea, plum: 0x7b3b5f,
  steel: 0x9aa7b0, iron: 0x5b6670, dark: 0x2c343b, black: 0x1a1f24, wood: 0xb9854f, brass: 0xe0ad45, skin: 0xe0a57e, signal: 0xf4a81d, glass: 0x9fd4e0, lime: 0xb8e04a,
};

// Oberflächen: [Rauheit, Metall, Leuchten]
export const SURF = {
  lack: [0.30, 0.0, 0], satin: [0.52, 0.0, 0], matt: [0.85, 0.0, 0], holz: [0.62, 0.0, 0],
  metall: [0.34, 0.85, 0], stahl: [0.48, 0.7, 0], glas: [0.06, 0.0, 0], glut: [1, 0, 2.2],
};

const V = (x, y, z) => new THREE.Vector3(x, y, z);

export class Part {
  constructor(name = '') { this.name = name; this.pos = []; this.nor = []; this.col = []; this.surf = []; this.M = new THREE.Matrix4(); this.flip = false; }

  // Verschieben/Drehen (Grad) nur für das, was in fn gebaut wird. f nach vorn, y hoch, x rechts.
  at({ f = 0, y = 0, x = 0, pitch = 0, yaw = 0, roll = 0, s = 1 }, fn) {
    const old = this.M.clone(), r = Math.PI / 180;
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch * r, yaw * r, roll * r, 'YXZ'));
    this.M.multiply(new THREE.Matrix4().compose(V(x, y, -f), q, V(s, s, s)));
    fn(this);
    this.M.copy(old);
    return this;
  }
  // Baut fn zweimal, links und rechts gespiegelt
  mirror(fn) {
    fn(this);
    const old = this.M.clone();
    this.M.multiply(new THREE.Matrix4().makeScale(-1, 1, 1));
    fn(this);
    this.M.copy(old);
    return this;
  }

  // Ebenes, konvexes Vieleck. ref ist ein Punkt innen oder { n: Vector3 } als grobe Außenrichtung.
  face(pts, ref, col, surf = SURF.lack, k = 1) {
    const w = pts.map((p) => p.clone().applyMatrix4(this.M));
    const n = V(0, 0, 0);
    for (let i = 0; i < w.length; i++) {
      const a = w[i], b = w[(i + 1) % w.length];
      n.x += (a.y - b.y) * (a.z + b.z); n.y += (a.z - b.z) * (a.x + b.x); n.z += (a.x - b.x) * (a.y + b.y);
    }
    if (n.lengthSq() < 1e-16) return;
    n.normalize();
    let out;
    if (ref.n) out = ref.n.clone().transformDirection(this.M);
    else { const c = V(0, 0, 0); for (const p of w) c.addScaledVector(p, 1 / w.length); out = c.sub(ref.clone().applyMatrix4(this.M)); }
    const list = n.dot(out) < 0 ? (n.negate(), w.reverse()) : w;
    const c = lin(col), s = surf;
    for (let i = 1; i + 1 < list.length; i++) for (const p of [list[0], list[i], list[i + 1]]) {
      this.pos.push(p.x, p.y, p.z); this.nor.push(n.x, n.y, n.z);
      this.col.push(Math.min(1.6, c[0] * k), Math.min(1.6, c[1] * k), Math.min(1.6, c[2] * k));
      this.surf.push(s[0], s[1], s[2]);
    }
  }

  // Quader mit gefasten Kanten. l = Länge nach vorn, Mitte bei (f, y, x). b = Fase, edge = Helligkeit der Fase.
  box(l, h, w, { f = 0, y = 0, x = 0, col = PAL.dark, surf = SURF.lack, b = 0.004, edge = 1.3, pitch = 0, yaw = 0, roll = 0 } = {}) {
    return this.at({ f, y, x, pitch, yaw, roll }, () => {
      const X = w / 2, Y = h / 2, Z = l / 2, O = V(0, 0, 0);
      b = Math.min(b, X * 0.6, Y * 0.6, Z * 0.6);
      const P = (x0, y0, z0) => V(x0, y0, z0), i = X - b, j = Y - b, k = Z - b;
      for (const s of [-1, 1]) {
        this.face([P(s * X, -j, -k), P(s * X, j, -k), P(s * X, j, k), P(s * X, -j, k)], O, col, surf);
        this.face([P(-i, s * Y, -k), P(i, s * Y, -k), P(i, s * Y, k), P(-i, s * Y, k)], O, col, surf);
        this.face([P(-i, -j, s * Z), P(i, -j, s * Z), P(i, j, s * Z), P(-i, j, s * Z)], O, col, surf);
      }
      if (b <= 0) return;
      for (const s of [-1, 1]) for (const t of [-1, 1]) {
        this.face([P(s * X, t * j, -k), P(s * X, t * j, k), P(s * i, t * Y, k), P(s * i, t * Y, -k)], O, col, surf, edge);
        this.face([P(s * X, -j, t * k), P(s * X, j, t * k), P(s * i, j, t * Z), P(s * i, -j, t * Z)], O, col, surf, edge);
        this.face([P(-i, s * Y, t * k), P(i, s * Y, t * k), P(i, s * j, t * Z), P(-i, s * j, t * Z)], O, col, surf, edge);
        for (const u of [-1, 1]) this.face([P(s * X, t * j, u * k), P(s * i, t * Y, u * k), P(s * i, t * j, u * Z)], O, col, surf, edge);
      }
    });
  }

  // Seitenprofil [[f, y], ...] auf Breite w ausziehen, Kanten gefast. holes = weitere Umrisse (Löcher).
  prof(pts, w, { x = 0, col = PAL.dark, surf = SURF.lack, b = 0.004, edge = 1.3, rim, holes = [] } = {}) {
    const area = (P) => { let a = 0; for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length]; a += p[0] * q[1] - q[0] * p[1]; } return a; };
    const outer = area(pts) < 0 ? pts.slice().reverse() : pts;
    const inner = holes.map((h) => (area(h) > 0 ? h.slice().reverse() : h));
    const inset = (P) => P.map((p, i) => {
      const a = P[(i + P.length - 1) % P.length], c = P[(i + 1) % P.length];
      const u = [p[0] - a[0], p[1] - a[1]], v = [c[0] - p[0], c[1] - p[1]], lu = Math.hypot(...u) || 1, lv = Math.hypot(...v) || 1;
      const n1 = [u[1] / lu, -u[0] / lu], n2 = [v[1] / lv, -v[0] / lv], d = Math.max(0.35, 1 + n1[0] * n2[0] + n1[1] * n2[1]);
      return [p[0] - (n1[0] + n2[0]) / d * b, p[1] - (n1[1] + n2[1]) / d * b];
    });
    const h = w / 2, e = Math.min(b, h * 0.9), P3 = (p, X) => V(x + X, p[1], -p[0]);
    const loops = [outer, ...inner], ins = b > 0 ? loops.map(inset) : loops;
    const v2 = ins.map((l) => l.map((p) => new THREE.Vector2(p[0], p[1])));
    const all = ins.flat();
    for (const t of THREE.ShapeUtils.triangulateShape(v2[0], v2.slice(1))) {
      this.face(t.map((i) => P3(all[i], h)), { n: V(1, 0, 0) }, col, surf);
      this.face(t.map((i) => P3(all[i], -h)), { n: V(-1, 0, 0) }, col, surf);
    }
    loops.forEach((L, k) => L.forEach((p, i) => {
      const j = (i + 1) % L.length, q = L[j], n = V(0, -(q[0] - p[0]), -(q[1] - p[1]));
      this.face([P3(p, h - e), P3(q, h - e), P3(q, -h + e), P3(p, -h + e)], { n }, rim ?? col, surf);
      if (b <= 0) return;
      const a0 = ins[k][i], a1 = ins[k][j];
      for (const s of [1, -1]) this.face([P3(p, s * (h - e)), P3(q, s * (h - e)), P3(a1, s * h), P3(a0, s * h)], { n: n.clone().setX(s * n.length()) }, col, surf, edge);
    }));
    return this;
  }

  // Drehkörper um die Laufachse: rows = [[f, r, Farbe?, Oberfläche?], ...] von hinten nach vorn. n = Ecken.
  lathe(rows, { n = 10, y = 0, x = 0, col = PAL.steel, surf = SURF.metall, caps = true, turn = 0.5 } = {}) {
    const ring = (r) => Array.from({ length: n }, (_, i) => { const a = (i + turn) / n * Math.PI * 2; return [Math.cos(a) * r, Math.sin(a) * r]; });
    for (let k = 0; k + 1 < rows.length; k++) {
      const [f0, r0, c0, s0] = rows[k], [f1, r1] = rows[k + 1], A = ring(r0), B = ring(r1);
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n, a = (i + 0.5 + turn) / n * Math.PI * 2, back = f1 < f0 ? -1 : 1;
        const nr = (f1 - f0) * back, nz = (r1 - r0) * back, R = V(Math.cos(a) * nr, Math.sin(a) * nr, nz);
        if (f1 < f0) R.negate(); // läuft zurück = Innenwand
        const q = [V(x + A[i][0], y + A[i][1], -f0), V(x + A[j][0], y + A[j][1], -f0), V(x + B[j][0], y + B[j][1], -f1), V(x + B[i][0], y + B[i][1], -f1)];
        this.face(r0 < 1e-6 ? [q[0], q[2], q[3]] : r1 < 1e-6 ? [q[0], q[1], q[2]] : q, { n: Math.abs(f1 - f0) < 1e-7 ? V(0, 0, r1 < r0 ? -1 : 1) : R }, c0 ?? col, s0 ?? surf);
      }
    }
    if (caps) for (const [k, s] of [[0, 1], [rows.length - 1, -1]]) {
      const [f, r, c, u] = rows[k];
      if (r > 1e-6) this.face(ring(r).map(([a, b]) => V(x + a, y + b, -f)), { n: V(0, 0, s) }, c ?? col, u ?? surf);
    }
    return this;
  }
  // Rohr von f nach f + len. hole > 0 bohrt vorn ein dunkles Loch.
  tube(len, r, { f = 0, r1 = r, hole = 0, b = 0.0025, n = 10, col = PAL.steel, surf = SURF.metall, ...o } = {}) {
    const c = Math.min(b, len * 0.3, r * 0.5), rows = [[f, r - c], [f + c, r], [f + len - c, r1], [f + len, r1 - c]];
    if (hole > 0) rows.push([f + len, hole, PAL.black, SURF.matt], [f + len - Math.min(0.03, len * 0.5), hole * 0.9, PAL.black, SURF.matt]);
    return this.lathe(rows, { n, col, surf, ...o });
  }
  // Rohr quer (Achse x) oder hoch (Achse y)
  tubeX(len, r, { f = 0, y = 0, x = 0, ...o } = {}) { return this.at({ f, y, x, yaw: -90 }, () => this.tube(len, r, { ...o, f: -len / 2 })); }
  tubeY(len, r, { f = 0, y = 0, x = 0, ...o } = {}) { return this.at({ f, y, x, pitch: 90 }, () => this.tube(len, r, { ...o, f: -len / 2 })); }

  // Querschnitte mit gleich vielen Ecken verbinden: sections = [{ f, pts: [[x, y], ...], col? }, ...] (konvex)
  loft(sections, { col = PAL.dark, surf = SURF.lack, caps = true } = {}) {
    const S = sections.map((s) => s.pts.map(([x, y]) => V(x, y, -s.f)));
    const mid = S.map((s) => s.reduce((a, p) => a.addScaledVector(p, 1 / s.length), V(0, 0, 0)));
    for (let k = 0; k + 1 < S.length; k++) {
      const A = S[k], B = S[k + 1], c = mid[k].clone().add(mid[k + 1]).multiplyScalar(0.5);
      for (let i = 0; i < A.length; i++) {
        const j = (i + 1) % A.length;
        this.face([A[i], A[j], B[j]], c, sections[k].col ?? col, surf);
        this.face([A[i], B[j], B[i]], c, sections[k].col ?? col, surf);
      }
    }
    if (caps) {
      this.face(S[0], { n: mid[0].clone().sub(mid[1]) }, sections[0].col ?? col, surf);
      const e = S.length - 1;
      this.face(S[e], { n: mid[e].clone().sub(mid[e - 1]) }, sections[e].col ?? col, surf);
    }
    return this;
  }
  // Schiene mit Zähnen
  rail(f0, f1, y, { w = 0.02, col = PAL.dark, surf = SURF.satin, step = 0.012 } = {}) {
    this.box(f1 - f0, 0.004, w, { f: (f0 + f1) / 2, y, col, surf, b: 0.001 });
    for (let f = f0 + step * 0.4; f < f1 - 0.004; f += step) this.box(step * 0.55, 0.005, w, { f: f + step * 0.2, y: y + 0.004, col, surf, b: 0.0012 });
    return this;
  }

  get triangles() { return this.pos.length / 9; }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('aSurf', new THREE.Float32BufferAttribute(this.surf, 3));
    g.computeBoundingSphere();
    return g;
  }
  mesh(mat = toyMaterial()) {
    const m = new THREE.Mesh(this.geometry(), mat);
    m.name = this.name; m.frustumCulled = false;
    return m;
  }
}

// Ein Material für alles: Farbe, Rauheit, Metall und Leuchten kommen aus den Ecken.
let shared = null;
export function toyMaterial() {
  if (shared) return shared;
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1 });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aSurf; varying vec3 vSurf;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSurf = aSurf;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vSurf;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vSurf.x;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vSurf.y;')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * vSurf.z;');
  };
  return (shared = m);
}

/* ------------------------------------------------------- Licht des Ortes */
const lum = (c) => c[0] * 0.3 + c[1] * 0.55 + c[2] * 0.15;
// Wie dunkel eine Karte ist: genau 0 = Tag, auch noch Abendrot, 1 = tiefe Nacht. Gleiche Rechnung wie bei den Figuren (modules/characters/crowd.js)
export function nightOf(L) {
  if (L.night) return 1; // die Karte sagt es selbst
  const up = L.horizon.map((v, i) => v * 0.45 + L.zenith[i] * 0.75), low = L.sun.map((v, i) => [0.62, 0.55, 0.46][i] * v / LIGHT.sun[i]);
  const t = clamp(((lum(up) + lum(low)) / 2 - 0.12) / 0.33, 0, 1), n = 1 - t * t * (3 - 2 * t);
  return n < 0.04 ? 0 : n;
}
// Der Himmel für die Waffe in der Hand: nachts in seinen Farben, aber nie dunkler als hier. Sonst stünde sie schwarz auf schwarz.
// Nachtkarten geben in zenith und horizon ein helles Licht nur für Figuren an, der wahre Himmel steht dann in air (js/light.js)
export function handSky(L, night = nightOf(L)) {
  const A = L.air ?? L;
  const lift = (c, least) => { const k = 1 + night * Math.max(0, least / Math.max(lum(c), 1e-3) - 1); return c.map((v) => v * k); };
  return { zenith: lift(A.zenith, 0.06), horizon: lift(A.horizon, 0.17) };
}

// Was Hand und Effekte einer Hauptszene vom Licht wissen: wie dunkel es ist, welche Lampen leuchten und das eine echte Licht, das alle teilen.
// Am Tag ist night genau 0, dann fragt hier niemand etwas ab.
const airs = new WeakMap(), CELLS = 1024, EMBERS = [1.5, 0.55, 0.12];
export function airOf(scene) { if (!airs.has(scene)) airs.set(scene, createAir()); return airs.get(scene); }
function createAir() {
  const base = [1, 1, 1], real = [1, 1, 1], moon = [0, 0, 0], dark = [1, 1, 1], spot = [0, 0, 0, 0, 1, 0], none = [0, 0, 0, 0, 1, 0], keys = new Float64Array(CELLS), tints = Array.from({ length: CELLS }, () => [1, 1, 1]), near = [1, 1, 1], sun = V(0, 1, 0), eye = V(0, 0, 0), p = V(0, 0, 0);
  let lamps = null, place = null, me = {}, last = dark, left = 0; // left: so viele neue Stellen darf ein Bild noch fragen
  // base = Licht der Bühne auf allem, was fliegt. real = Licht, das die Karte dort wirklich hat, beide ohne Mond. Das Verhältnis samt Lampen ist die Farbe der Stelle (gegen das gebackene Licht zweier Karten geprüft)
  const share = (l, k, lit) => (real[k] + moon[k] * lit + l[k] * 0.6) / (base[k] + moon[k] * lit);
  const wire = () => { lamps?.set(...place, air.night); keys.fill(0); me = {}; air.here = none; for (let i = 0; i < 3; i++) near[i] = dark[i]; last = dark; };
  const air = {
    night: 0, here: none, near, light: null,
    dim: new THREE.Vector3(),    // so viel vom Tageslicht fehlt, 0 bis 1
    embers: [0, 0, 0],           // Glut in Rauch und Staub, für Material, das selbst nicht leuchten kann: gegen das schwache Licht der Karte aufgewogen
    set(world, map) {
      const L = lightOf(map), A = L.air ?? L, light = (l, i, s = l) => (s.zenith[i] * 0.5 + s.horizon[i] * 0.52 + l.sun[i] * 0.16) / 2;
      place = [world, map]; air.night = nightOf(L); sun.set(...(map.sun ?? [0, 1, 0])).normalize();
      for (let i = 0; i < 3; i++) {
        moon[i] = L.sun[i] * 0.35; base[i] = Math.max(0.02, light(L, i)); real[i] = Math.max(0.02, light(L, i, A));
        dark[i] = share(none, i, 0.5); air.embers[i] = EMBERS[i] / (base[i] + moon[i]);
      }
      air.dim.fromArray(real.map((v, i) => air.night && 1 - Math.min(1, (v + moon[i]) / (light(LIGHT, i) + LIGHT.sun[i] * 0.35))));
      if (lamps || !air.night) wire();
      else import('../characters/lamps.js').then((m) => { lamps = m.createLamps(); wire(); }).catch(() => {}); // ohne das Figuren-Modul bleibt es beim Mondlicht
    },
    // Lampenlicht am Auge, weich nachgezogen, einmal pro Bild (guns.js): here = [r, g, b, Richtung], near = derselbe Ort als Farbe für Teilchen
    follow(x, y, z, dt) { left = 3; eye.set(x, y, z); if (lamps?.on) { air.here = lamps.follow(me, x, y, z, dt); for (let i = 0; i < 3; i++) near[i] = share(air.here, i, 0.5); } },
    // Farbe für alles, was an dieser Stelle fliegt oder klebt. Jede Stelle fragt ihre Lampen nur einmal, denn sie bewegen sich nicht.
    // Eine Schrotladung trifft zwanzig auf einmal, dann nimmt der Rest die Farbe von nebenan
    tint(x, y, z) {
      if (!lamps?.on) return dark;
      const X = Math.round(x * 0.7) + 1024, Y = Math.round(y * 0.7) + 1024, Z = Math.round(z * 0.7) + 1024, key = (X * 2048 + Y) * 2048 + Z, i = (X * 73 ^ Y * 151 ^ Z * 179) & (CELLS - 1), T = tints[i];
      if (keys[i] === key) return T;
      if (left-- <= 0) return last;
      p.set(x, y, z).sub(eye); p.setLength(Math.max(0, p.length() - 0.1)).add(eye); // ein Stück zum Auge hin, sonst träfe der Strahl die eigene Wand
      const lit = place[0].ray(p.x, p.y, p.z, sun.x, sun.y, sun.z, 160).brush ? 0.25 : 1; // Mondlicht oder Schatten, nie ganz ohne: Es fliegt vielleicht noch ins Licht
      keys[i] = key; lamps.at(p.x, p.y, p.z, spot); for (let k = 0; k < 3; k++) T[k] = share(spot, k, lit);
      return (last = T);
    },
    // Nachts leuchtet das echte Licht aus boom.js auch für Schüsse und fliegende Raketen. Was heller ist, behält es
    flare(x, y, z, r, g, b, power, fade = 14) {
      const l = air.light;
      if (!l || l.intensity > power) return;
      l.position.set(x, y, z); l.color.setRGB(r, g, b); l.intensity = power; l.distance = 12; l.decay = 1; l.userData.fade = fade; // fällt flach ab, sonst blendet die Wand neben der Mündung
    },
  };
  return air;
}

/* ------------------------------------------------ Umgebung und Vorwärmen */
// Himmel und Weichzeichner bleiben pro Renderer liegen: Ihre Shader sind unter Windows teuer, eine neue Karte tauscht nur die Farben.
const studios = new WeakMap();
function studio(renderer) {
  if (studios.has(renderer)) return studios.get(renderer);
  const room = new THREE.Scene(), uniforms = { sun: { value: V(0, 1, 0) }, light: { value: V(0, 0, 0) }, zenith: { value: V(0, 0, 0) }, horizon: { value: V(0, 0, 0) }, night: { value: 0 } };
  room.background = {}; // Die Kugel deckt alles ab. Ohne eigenen Hintergrund baut three jedes Mal ein Programm für seinen
  room.add(new THREE.Mesh(new THREE.IcosahedronGeometry(10, 4), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, uniforms,
    vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `uniform vec3 sun, light, zenith, horizon; uniform float night; varying vec3 d; void main(){ vec3 n = normalize(d); float y = n.y;
      vec3 c = y > 0. ? mix(horizon, zenith, pow(y, .5)) : mix(horizon * .62, mix(vec3(.30, .27, .22), horizon * .4, night), pow(-y, .4));
      float a = max(dot(n, sun), 0.);
      c += light * (pow(a, 24.) * .8 + smoothstep(.965, .985, a) * 5.);
      c += mix(vec3(.9, .95, 1.), horizon * 3., night) * smoothstep(.55, .75, sin(atan(n.x, n.z) * 3.) * .5 + .5) * smoothstep(.25, .5, y) * smoothstep(.95, .6, y) * .35;
      gl_FragColor = vec4(c, 1.); }`,
  })));
  const S = { room, uniforms, gen: new THREE.PMREMGenerator(renderer), made: new Map() };
  studios.set(renderer, S);
  return S;
}

// Kleine Umgebung aus Himmel, Horizont, Boden und Sonne, damit Lack und Metall etwas zu spiegeln haben. Die letzten drei werden aufgehoben.
export function makeEnv(renderer, sun, L) {
  const { room, uniforms: u, gen, made } = studio(renderer), key = [sun, L.sun, L.zenith, L.horizon].join();
  for (const [k, old] of made) if (!renderer.properties.has(old.texture)) made.delete(k); // Grafikkontext war weg, das Bild ist leer
  if (!made.has(key)) {
    const G = handSky(L);
    u.sun.value.set(...sun).normalize(); u.light.value.set(...L.sun); u.zenith.value.set(...G.zenith); u.horizon.value.set(...G.horizon); u.night.value = nightOf(L);
    made.set(key, gen.fromScene(room, 0.02));
    for (const [k, old] of made) if (made.size > 3) { old.dispose(); made.delete(k); }
  }
  return made.get(key).texture;
}

// Schickt alle Shader der Hand-Szene zum Übersetzen, auch von Verstecktem. Kehrt sofort zurück, der Treiber arbeitet nebenher.
// Die Umgebung gibt es da noch nicht, ein Platzhalter mit denselben Maßen führt zu denselben Shadern.
const blank = new THREE.Texture({ width: 768, height: 1024 }); blank.mapping = THREE.CubeUVReflectionMapping;
export function compileHand(renderer, scene, cam) {
  const { room, gen } = studio(renderer), old = scene.environment, out = new THREE.WebGLRenderTarget(1, 1);
  scene.environment = old ?? blank; renderer.compile(scene, cam); scene.environment = old;
  // Die Umgebung selbst entsteht in einer Textur statt auf dem Bildschirm, das sind für three andere Programme. Den Weichzeichner legt PMREM sonst erst beim ersten Bild an
  renderer.setRenderTarget(out); renderer.compile(room, cam);
  if (!gen._blurMaterial) { gen._setSize(256); gen._allocateTargets(); gen._compileMaterial(gen._blurMaterial); }
  renderer.setRenderTarget(null); out.dispose();
}

// Zeichnet jedes Netz einmal in eine Ecke von zwei Pixeln, auch Verstecktes und Leeres: Shader, Puffer und Texturen sind erst nach dem ersten
// echten Aufruf fertig. Pro Schritt nur ein neues Material, damit es auch im Menü nicht hakt. Das nächste Bild wischt die Ecke weg.
const ALONE = 31; // Auf dieser Ebene liegt immer nur das eine Netz und dazu alle Lichter, denn deren Zahl steckt in jedem Shader
export function* drawOnce(renderer, scene, cam) {
  const list = [], undo = [], seen = new Set(), set = (o, k, v) => { undo.push(o, k, o[k]); o[k] = v; };
  scene.traverseVisible((o) => { if (o.isLight) o.layers.enable(ALONE); });
  scene.traverse((o) => { if (o.geometry) list.push(o); });
  for (const [i, o] of list.entries()) {
    const g = o.geometry;
    for (let p = o; p; p = p.parent) set(p, 'visible', true);
    set(o, 'frustumCulled', false);
    if (o.count === 0) set(o, 'count', 1);
    if (g.instanceCount === 0) set(g, 'instanceCount', 1);
    if (g.drawRange.count === 0) set(g.drawRange, 'count', Infinity);
    set(o.layers, 'mask', 1 << ALONE); set(cam.layers, 'mask', 1 << ALONE);
    renderer.shadowMap.needsUpdate = true; // auch der Schattenwurf hat eigene Shader
    renderer.setScissorTest(true); renderer.setScissor(0, 0, 2, 2);
    try { renderer.render(scene, cam); } finally {
      renderer.setScissorTest(false);
      while (undo.length) { const v = undo.pop(), k = undo.pop(); undo.pop()[k] = v; }
      renderer.shadowMap.needsUpdate = true; // im nächsten Bild werfen wieder alle Schatten
    }
    if (!seen.has(o.material) || i % 8 === 0) { seen.add(o.material); yield; }
  }
}

export const node = (f, y, x = 0, pitch = 0, yaw = 0, roll = 0) => {
  const o = new THREE.Object3D(), r = Math.PI / 180;
  o.position.set(x, y, -f); o.rotation.set(pitch * r, yaw * r, roll * r, 'YXZ');
  return o;
};
export { clamp };
