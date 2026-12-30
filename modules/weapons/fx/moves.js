// Effekte zum Movement: Staub, Funken, Ringe, Streifen, Fahrtwind und die Kette am Greifhaken.
// Vier eigene Draw Calls (Staub, Ringe, Striche samt Wind, Kette), alle rechnen auf der Grafikkarte: Eine Instanz wird
// einmal geschrieben und kennt ihre Startzeit, danach läuft nur die Uhr. Splitter kommen aus particles.js.
// Ringe und Striche decken (statt nur zu leuchten), sonst sieht man sie auf dem hellen Kai nicht.
import { THREE, clamp, lin, rand } from '../../../js/lib.js';
import { M } from '../../../js/move.js';

const DUST = { stone: lin(0xe9e2d2), sand: lin(0xf0dcab), wood: lin(0xdcc096), metal: lin(0xccd3d6) };
const PAINT = { stone: lin(0xa8a296), sand: lin(0xe0bd7c), wood: lin(0xb9854f), metal: lin(0x8b98a1) };
const WHITE = lin(0xffffff), HOT = lin(0xff6a12), PAD = lin(0x25e0d0);
const CHAIN = [0xffffff, 0xffd11a, 0xff7a14, 0x12dccb, 0xff3f9d].map(lin);
const chainColor = (n) => CHAIN[n >= 9 ? 4 : n >= 5 ? 3 : n >= 3 ? 2 : n >= 2 ? 1 : 0];

/* ---------------------------------------------------------------- Draw Calls */
const WARM = 0.1; // so lange nach dem Start ist alles sichtbar, damit die Shader beim Laden entstehen und nicht beim ersten Hop
// Vorrat an Instanzen: n mal vec4 je Instanz, im Shader heißen sie a, b, c, ... Die ersten `keep` bleiben für immer.
function stock(scene, base, cap, vecs, mat, order = 0, keep = 0) {
  const g = new THREE.InstancedBufferGeometry(), size = vecs * 4, d = new Float32Array(cap * size), buf = new THREE.InstancedInterleavedBuffer(d, size);
  buf.setUsage(THREE.DynamicDrawUsage);
  g.setIndex(base.index);
  for (const k in base.attributes) g.setAttribute(k, base.attributes[k]);
  for (let i = 0; i < vecs; i++) g.setAttribute('abcde'[i], new THREE.InterleavedBufferAttribute(buf, 4, i * 4));
  const mesh = new THREE.Mesh(g, mat), range = { start: 0, count: 0 };
  mesh.frustumCulled = false; mesh.renderOrder = order; g.instanceCount = keep;
  scene.add(mesh);
  let at = keep;
  const S = {
    mesh, d, g, until: WARM,
    next() { const i = at * size; g.instanceCount = Math.max(g.instanceCount, at + 1); at = at + 1 < cap ? at + 1 : keep; S.touch(i); return i; },
    // Ist alles verloschen, beginnt der Vorrat wieder vorn: Die Grafikkarte rechnet nur, was gebraucht wird
    show(t, more = false) { if (t >= S.until) at = g.instanceCount = keep; mesh.visible = more || t < S.until; },
    // Nur den geänderten Teil hochladen
    touch(i) {
      const end = Math.max(i + size, buf.updateRanges.length ? range.start + range.count : 0);
      range.start = buf.updateRanges.length ? Math.min(i, range.start) : i; range.count = end - range.start;
      buf.updateRanges[0] = range; buf.needsUpdate = true;
    },
  };
  return S;
}
const flat = (uniforms, vertexShader, fragmentShader) => new THREE.ShaderMaterial({
  uniforms, vertexShader, fragmentShader, transparent: true, premultipliedAlpha: true, depthWrite: false,
  side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
});
// Beleuchtet wie der Rest der Welt. body rechnet transformed (Weltkoordinaten) und vColor aus
function lit(uniforms, head, body, soft = 0) {
  const m = new THREE.MeshLambertMaterial({ flatShading: true, vertexColors: true });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${head}`).replace('#include <color_vertex>', 'vColor = vec3(1.);').replace('#include <begin_vertex>', body);
    // soft: weniger Unterschied zwischen Licht und Schatten, sonst sieht Staub aus wie Geröll
    s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', `totalEmissiveRadiance += diffuseColor.rgb * ${(soft * 1.1).toFixed(2)}; diffuseColor.rgb *= ${(1 - soft).toFixed(2)};`);
  };
  m.customProgramCacheKey = () => head + body;
  return m;
}
const geo = (idx, attrs) => { const g = new THREE.BufferGeometry().setIndex(idx); for (const k in attrs) g.setAttribute(k, new THREE.Float32BufferAttribute(attrs[k][0], attrs[k][1])); return g; };
const quad = (x0, y0) => geo([0, 1, 2, 0, 2, 3], { position: [[x0, y0, 0, 1, y0, 0, 1, 1, 0, x0, 1, 0], 3] });
const AWAY = '{ gl_Position = vec4(2., 2., 2., 1.); return; }';
const SHOW = 'gl_FragColor = vec4(col, 1.);\n#include <colorspace_fragment>\ngl_FragColor *= k;'; // k = Deckkraft

// Staubklumpen: ein großer Ball und kleine drumherum, jeder verschwindet zu seiner Zeit
function lump() {
  const pos = [], blob = [], idx = [];
  for (const [r, x, y, z, w, n] of [[0.5, 0, 0.26, 0, 0, 1], [0.3, 0.46, 0.17, 0.1, 0.35, 0], [0.27, -0.3, 0.14, 0.4, 0.7, 0], [0.24, -0.22, 0.2, -0.42, 1, 0]]) {
    const p = new THREE.IcosahedronGeometry(r, n).attributes.position, map = new Map();
    for (let i = 0; i < p.count; i++) {
      const k = [p.getX(i), p.getY(i), p.getZ(i)].map((v) => v.toFixed(4)).join();
      if (!map.has(k)) { map.set(k, pos.length / 3); pos.push(p.getX(i), p.getY(i) * 0.78, p.getZ(i)); blob.push(x, y, z, w); }
      idx.push(map.get(k));
    }
  }
  return geo(idx, { position: [pos, 3], blob: [blob, 4] });
}
const LUMP = ['uniform float now; attribute vec4 a, b, c, d, blob;', `
  float age = now - a.w, t = (age / b.w - blob.w * .08) / (1. - blob.w * .33);
  vec3 transformed = vec3(0., -1e4, 0.);
  if (t > 0. && t < 1.) {
    float up = 1. - min(t / .24, 1.), off = max(0., (t - .42) / .58), k = d.x + t * d.y;
    vec3 q = position * (1. - up * up * up) * (1. - off * off) + blob.xyz * (.75 + .6 * t);
    q.xz = mat2(cos(k), sin(k), -sin(k), cos(k)) * q.xz;
    transformed = a.xyz + b.xyz * (1. - exp(-d.z * age)) / d.z + q * c.w;
    transformed.y += d.w * age;
  }
  vColor = c.rgb;`];

const RING = [`uniform float now; attribute vec4 a, b, c, d; varying vec2 u; varying vec3 col; varying vec2 q;
  void main() {
    float age = now - a.w, t = age / b.w;
    if (age < 0. || t >= 1.) ${AWAY}
    vec3 n = b.xyz, s = abs(n.y) > .9 ? vec3(1., 0., 0.) : vec3(-n.z, 0., n.x); s = normalize(s - n * dot(s, n));
    u = position.xy; col = d.rgb; q = vec2(t, d.w);
    vec3 p = a.xyz + n * .03 + c.xyz * age + (s * u.x + cross(n, s) * u.y) * c.w * (1. - .8 * pow(1. - t, 3.));
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
  }`, `varying vec2 u; varying vec3 col; varying vec2 q;
  void main() {
    float r = length(u), f = fwidth(r) * 1.2, t = q.x, w = max(q.y * (1. - t) + .025, f * 1.6), rim = smoothstep(1., 1. - f, r);
    float k = max(smoothstep(1. - w - f, 1. - w, r), .35 * r * r * r * (1. - t)) * rim * (1. - t * t);
    if (k < .01) discard;
    ${SHOW}
  }`];

// Striche haben zwei Enden (a, b) mit eigener Startzeit. Funken: gleicher Startpunkt, das hintere Ende fliegt etwas später los.
// Bänder: Tempo 0, das hintere Ende ist älter und verlischt zuerst. c = Tempo, Schwerkraft. d = Farbe, Dauer. e = Breite, Boden, Glut, Spitze.
// Fahrtwind (d.w < 0): Striche, die in der Welt still stehen. Der Raum um die Kamera wiederholt sich, a = Platz und Rang.
const LINE = [`uniform float now, power, flash; uniform vec3 vel, tint; attribute vec4 a, b, c, d, e; varying vec3 col, clip; varying vec2 v;
  const vec3 box = vec3(15., 9., 15.);
  vec3 fly(vec4 p) {
    float s = max(0., now - p.w), y = p.y + c.y * s - .5 * c.w * s * s;
    if (c.w > 0. && y < e.y) { // einmal vom Boden abprallen
      float hit = (c.y + sqrt(max(0., c.y * c.y + 2. * c.w * (p.y - e.y)))) / c.w, q = s - hit;
      y = e.y + max(0., (c.w * hit - c.y) * .4 * q - .5 * c.w * q * q);
    }
    return vec3(p.x + c.x * s, y, p.z + c.z * s);
  }
  void main() {
    float s = position.y, fine = .0022 / projectionMatrix[1][1], w;
    vec3 p, q;
    clip = vec3(9., 9., 1.);
    if (d.w < 0.) {
      p = (fract(a.xyz - cameraPosition / box) - .5) * box; q = abs(p / box);
      float on = smoothstep(a.w - .12, a.w + .02, power) * (1. - smoothstep(.36, .5, max(q.x, max(q.y, q.z)))) * smoothstep(.5, 1.3, length(p));
      if (on < .01) ${AWAY}
      p += cameraPosition; q = p + vel * (.03 + .04 * power);
      w = 0.; col = mix(vec3(1.), tint, min(1., flash * 2.)); v = vec2(on * (.42 + .4 * flash), s);
    } else {
      if (now < b.w || now - b.w >= d.w) ${AWAY}
      float left = clamp(1. - (now - mix(a.w, b.w, s)) / d.w, 0., 1.);
      p = fly(a); q = fly(b);
      w = e.x * sqrt(left) * mix(1. - e.w, 1., s); col = mix(d.rgb, vec3(1., .88, .45), e.z * smoothstep(.1, .8, left)); v = vec2(min(1., left * 1.8), .8);
    }
    vec3 m = mix(p, q, s), f = m - cameraPosition;
    m += normalize(cross(q - p + vec3(1e-5, 2e-5, 1e-5), f)) * position.x * max(w, length(f) * fine);
    gl_Position = projectionMatrix * viewMatrix * vec4(m, 1.);
    if (d.w < 0.) clip = gl_Position.xyw;
  }`, `varying vec3 col, clip; varying vec2 v;
  void main() { // clip hält die Bildmitte frei
    float k = v.x * smoothstep(.55, 1.1, length(clip.xy / clip.z)) * smoothstep(0., .6, v.y) * smoothstep(1., .9, v.y);
    if (k < .01) discard;
    ${SHOW}
  }`];

/* ------------------------------------------------------------- Kette am Haken */
// Rot-weiße Absperrkette mit Greifer. Alle Glieder liegen im Ursprung, der Shader fädelt sie vom Anker (Glied 0) zur Hand
// auf die Kurve. Glied -1 ist der Greifer.
function chain(count) {
  const pos = [], link = [], tone = [], idx = [], t = new THREE.Vector3(), u = new THREE.Vector3(), v = new THREE.Vector3();
  const tube = (p, r, id, c, loop) => { // vierkantiges Rohr durch die Punkte p mit Halbmessern r
    const n = p.length, o = pos.length / 3;
    p.forEach((q, i) => {
      const A = p[loop ? (i + n - 1) % n : Math.max(0, i - 1)], B = p[loop ? (i + 1) % n : Math.min(n - 1, i + 1)];
      t.set(B[0] - A[0], B[1] - A[1], B[2] - A[2]).normalize();
      u.set(0, 1, 0).cross(t); if (u.lengthSq() < 0.01) u.set(1, 0, 0); u.normalize(); v.crossVectors(t, u);
      for (const [x, y] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) { const k = r[i] ?? r[0]; pos.push(q[0] + (u.x * x + v.x * y) * k, q[1] + (u.y * x + v.y * y) * k, q[2] + (u.z * x + v.z * y) * k); link.push(id); tone.push(...c); }
    });
    for (let i = 0; i < (loop ? n : n - 1); i++) for (let k = 0; k < 4; k++) { const a = o + i * 4 + k, b = o + i * 4 + (k + 1) % 4, m = ((i + 1) % n - i) * 4; idx.push(a, b, a + m, b, b + m, a + m); }
  };
  const yellow = lin(0xf4a81d), steel = lin(0x3a444c);
  tube([[0, 0, 0.2], [0, 0, 0.23], [0, 0, 0.36], [0, 0, 0.4]], [0.05, 0.085, 0.07, 0.03], -1, yellow);
  for (let i = 0; i < 4; i++) {
    const x = Math.cos(i * 1.571), y = Math.sin(i * 1.571);
    tube([[x * 0.05, y * 0.05, 0.27], [x * 0.2, y * 0.2, 0.19]], [0.034, 0.036], -1, yellow); tube([[x * 0.2, y * 0.2, 0.19], [x * 0.17, y * 0.17, 0.05], [x * 0.07, y * 0.07, -0.05]], [0.036, 0.034, 0.008], -1, steel);
  }
  const w = 0.05, h = 0.135, ring = [[0, 0, -h], [w, 0, -h * 0.55], [w, 0, h * 0.55], [0, 0, h], [-w, 0, h * 0.55], [-w, 0, -h * 0.55]];
  for (let i = 0; i < count; i++) tube(ring, [0.022], i, i % 8 < 4 ? lin(0xe23a22) : lin(0xf4f1e6), true);
  return geo(idx, { position: [pos, 3], link: [link, 1], tone: [tone, 3] });
}
const CHAINS = [`uniform float now; attribute vec4 a, b, c; attribute float link; attribute vec3 tone;
  vec3 way(float s) { // 0 am Anker, 1 an der Hand. a = Hand und Länge, b = Anker und Wellen, c = Durchhang in der Mitte
    vec3 d = normalize(a.xyz - b.xyz), u = normalize(cross(d, vec3(.03, 1., .02))), v = cross(d, u);
    float w = s * a.w * 1.5 + now * 38.;
    return mix(b.xyz, a.xyz, s) + 4. * s * (1. - s) * (c.xyz + (u * sin(w) + v * cos(w)) * b.w);
  }`, `
  float s = (link < 0. ? 0. : .5 + link * .2) / a.w, e = .1 / a.w, k = link * 1.65 + .6;
  vec3 transformed = vec3(0., -1e4, 0.);
  if (s < 1.) {
    vec3 m = way(s), t = normalize(way(s + e) - way(s - e)), u = normalize(cross(t, vec3(.03, 1., .02))), v = cross(t, u);
    float far = distance(m, cameraPosition); // weit weg dicker, damit man die Kette sieht, an der Hand schlanker
    vec2 q = mat2(cos(k), sin(k), -sin(k), cos(k)) * position.xy * (far < 17. ? .55 + .45 * smoothstep(.5, 3., far) : far * .06);
    transformed = m + u * q.x + v * q.y + t * position.z;
  }
  vColor = tone;`];

export function createRope({ scene }) {
  const MAX = 16, now = { value: 0 }, S = stock(scene, chain(180), MAX, 3, lit({ now }, ...CHAINS)), all = new Map(), d = S.d;
  return {
    hide() { S.mesh.visible = false; },
    // hand = Punkt in der Welt, an dem meine Kette beginnt. Bei anderen ist es die linke Schulter
    update(dt, list, hand) {
      let n = 0;
      now.value += dt;
      for (const f of list) {
        const h = f.alive === false ? null : f.s?.hook, p = f.view ?? f.s;
        let r = all.get(f.id);
        if (!h && !(r?.k > 0)) continue;
        if (!r) all.set(f.id, r = { k: 0, x: 0, y: 0, z: 0, ox: 0, oy: 0, oz: 0, dx: 0, dy: 0, dz: 0, vx: 0, vy: 0, vz: 0, wave: 0, on: false });
        if (h && (!r.on || h.x !== r.x || h.z !== r.z)) { r.k = 0; r.wave = 0.3; r.ox = r.oy = r.oz = 0; r.dx = rand(-2, 2); r.dy = -3; r.dz = rand(-2, 2); r.x = h.x; r.y = h.y; r.z = h.z; }
        else if (!h && r.on) r.wave = 0.35; // losgelassen: peitscht zurück
        r.on = !!h;
        r.k = h ? Math.min(1, r.k + dt / 0.08) : r.k - dt / 0.13;
        if (r.k <= 0 || n >= MAX) continue;
        let x, y, z;
        if (f.kind === 'me' && hand) { x = hand.x; y = hand.y; z = hand.z; } else { const a = f.yaw ?? 0; x = p.x - Math.cos(a) * 0.3; y = p.y + (p.h ?? 1.8) * 0.76; z = p.z + Math.sin(a) * 0.3; }
        const ex = (r.x - x) * r.k, ey = (r.y - y) * r.k, ez = (r.z - z) * r.k, L = Math.hypot(ex, ey, ez) || 0.01;
        // Durchhang ist eine gedämpfte Feder: straff beim Ziehen, locker, wenn man schneller ist als die Winde. Haken schlagen lässt sie nachschwingen
        const vx = p.vx ?? 0, vy = p.vy ?? 0, vz = p.vz ?? 0, pull = (vx * ex + vy * ey + vz * ez) / L, q = Math.min(dt, 0.03), sag = (0.012 + 0.05 * clamp((pull - 20) / 6, 0, 1)) * L;
        r.dx += (-280 * r.ox - 11 * r.dx) * q - clamp(vx - r.vx, -4, 4) * 0.5; r.dy += (-280 * (r.oy + sag) - 11 * r.dy) * q - clamp(vy - r.vy, -4, 4) * 0.5; r.dz += (-280 * r.oz - 11 * r.dz) * q - clamp(vz - r.vz, -4, 4) * 0.5;
        r.vx = vx; r.vy = vy; r.vz = vz; r.ox += r.dx * q; r.oy += r.dy * q; r.oz += r.dz * q;
        if (h && r.k >= 1) r.wave *= Math.exp(-11 * dt);
        const i = n++ * 12;
        d[i] = x; d[i + 1] = y; d[i + 2] = z; d[i + 3] = L; d[i + 4] = x + ex; d[i + 5] = y + ey; d[i + 6] = z + ez; d[i + 7] = r.wave * Math.min(1, L / 6); d[i + 8] = r.ox; d[i + 9] = r.oy; d[i + 10] = r.oz;
        S.touch(i);
      }
      S.g.instanceCount = n; S.mesh.visible = n > 0 || now.value < WARM;
      if (all.size > list.length + 20) all.clear(); // wer gegangen ist, muss nicht gemerkt bleiben
    },
  };
}

/* ------------------------------------------------------------------- Effekte */
export function createMoveFx({ scene, P, world }) {
  const now = { value: 0 }, eye = new THREE.Vector3(), hand = new THREE.Vector3(), AIR = 320;
  const HAND = new THREE.Vector3(-0.34, -0.3, -0.5); // vor der Kamera, dort hält hand.js die linke Hand auf
  const air = { now, vel: { value: new THREE.Vector3(1, 0, 0) }, tint: { value: new THREE.Color(1, 1, 1) }, power: { value: 0 }, flash: { value: 0 } };
  const dust = stock(scene, lump(), 260, 4, lit({ now }, ...LUMP, 0.55)), rings = stock(scene, quad(-1, -1), 72, 4, flat({ now }, ...RING), 3);
  const lines = stock(scene, quad(-1, 0), AIR + 700, 5, flat(air, ...LINE), 5, AIR), rope = createRope({ scene });
  for (let i = 0; i < AIR; i++) { for (let k = 0; k < 3; k++) lines.d[i * 20 + k] = Math.random(); lines.d[i * 20 + 3] = (i + 1) / AIR; lines.d[i * 20 + 15] = -1; }

  // Staubklumpen: startet bei (x, y, z), bremst mit drag, steigt mit rise
  function puff(x, y, z, vx, vy, vz, size, life, c, drag = 4, rise = 0.25) {
    const d = dust.d, i = dust.next(), t = now.value, k = rand(0.93, 1.07);
    d[i] = x; d[i + 1] = y; d[i + 2] = z; d[i + 3] = t; d[i + 4] = vx; d[i + 5] = vy; d[i + 6] = vz; d[i + 7] = life;
    d[i + 8] = c[0] * k; d[i + 9] = c[1] * k; d[i + 10] = c[2] * k; d[i + 11] = size; d[i + 12] = rand(6.3); d[i + 13] = rand(-1, 1); d[i + 14] = drag; d[i + 15] = rise;
    dust.until = Math.max(dust.until, t + life);
  }
  // Ring auf der Fläche mit Normale n, wächst schnell auf Radius R. w = Strichstärke am Anfang (Anteil von R)
  function ring(x, y, z, nx, ny, nz, R, life, c, w = 0.4, wait = 0, vx = 0, vy = 0, vz = 0) {
    const d = rings.d, i = rings.next(), t = now.value + wait;
    d[i] = x; d[i + 1] = y; d[i + 2] = z; d[i + 3] = t; d[i + 4] = nx; d[i + 5] = ny; d[i + 6] = nz; d[i + 7] = life;
    d[i + 8] = vx; d[i + 9] = vy; d[i + 10] = vz; d[i + 11] = R; d[i + 12] = c[0]; d[i + 13] = c[1]; d[i + 14] = c[2]; d[i + 15] = w;
    rings.until = Math.max(rings.until, t + life);
  }
  // Funke: springt einmal am Boden (floor), glüht am Anfang weiß (hot) und kühlt auf Farbe c ab. long = Länge in Sekunden Flug
  function spark(x, y, z, vx, vy, vz, life, c, floor = -1e4, w = 0.014, hot = 1, long = 0.045, g = 16) {
    const d = lines.d, i = lines.next(), t = now.value;
    d[i] = d[i + 4] = x; d[i + 1] = d[i + 5] = y; d[i + 2] = d[i + 6] = z; d[i + 3] = t + long; d[i + 7] = t;
    d[i + 8] = vx; d[i + 9] = vy; d[i + 10] = vz; d[i + 11] = g; d[i + 12] = c[0]; d[i + 13] = c[1]; d[i + 14] = c[2]; d[i + 15] = life;
    d[i + 16] = w; d[i + 17] = floor + 0.02; d[i + 18] = hot; d[i + 19] = 0.8;
    lines.until = Math.max(lines.until, t + life);
  }
  // Band hinter einem bewegten Punkt: Das vorderste Stück wächst mit, alle 1/60 s fängt ein neues an
  function ribbon(r, x, y, z, w, life, c, hot = 0) {
    const d = lines.d, t = now.value;
    if (r.on) {
      let i = r.i;
      if (i < 0 || t - d[i + 3] > 0.0165) {
        i = r.i = lines.next();
        d[i] = r.x; d[i + 1] = r.y; d[i + 2] = r.z; d[i + 3] = r.t; d[i + 8] = d[i + 9] = d[i + 10] = d[i + 11] = 0;
        d[i + 12] = c[0]; d[i + 13] = c[1]; d[i + 14] = c[2]; d[i + 15] = life; d[i + 16] = w; d[i + 17] = 0; d[i + 18] = hot; d[i + 19] = 0;
      } else lines.touch(i);
      d[i + 4] = x; d[i + 5] = y; d[i + 6] = z; d[i + 7] = t;
      lines.until = Math.max(lines.until, t + life);
    }
    r.on = true; r.x = x; r.y = y; r.z = z; r.t = t;
  }
  const cut = (r) => { r.on = false; r.i = -1; };
  const B = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, size: 0, life: 0, rot: 0, spin: 0, r: 0, g: 0, b: 0, floor: 0, grav: 20, end: 0, bounce: 0.4 };
  function chip(x, y, z, vx, vy, vz, size, life, c, floor) {
    const k = rand(0.8, 1.15);
    B.x = x; B.y = y; B.z = z; B.vx = vx; B.vy = vy; B.vz = vz; B.size = size; B.life = life; B.rot = rand(6.3); B.spin = rand(8, 18); B.floor = floor;
    B.r = c[0] * k; B.g = c[1] * k; B.b = c[2] * k;
    P.chip(B);
  }

  // Fläche in Richtung d: Punkt, Normale, Untergrund, Staub- und Lackfarbe
  const S = { on: false, x: 0, y: 0, z: 0, nx: 0, ny: 1, nz: 0, foot: 'stone', dust: [0, 0, 0], paint: PAINT.stone };
  function look(x, y, z, dx, dy, dz, max, foot = 'stone') {
    const H = world()?.ray(x, y, z, dx, dy, dz, max), b = H?.brush, t = b ? H.t : 0;
    S.on = !!b; S.x = x + dx * t; S.y = y + dy * t; S.z = z + dz * t;
    S.nx = b ? H.nx : -dx; S.ny = b ? H.ny : -dy; S.nz = b ? H.nz : -dz;
    S.foot = b?.foot ?? foot; S.paint = b?.col !== undefined ? lin(b.col) : PAINT[S.foot] ?? PAINT.stone;
    const q = DUST[S.foot] ?? DUST.stone, k = S.foot === 'metal' ? 0.12 : 0.25;
    for (let i = 0; i < 3; i++) S.dust[i] = q[i] + (S.paint[i] - q[i]) * k;
    return S;
  }
  function floor(ev) { look(ev.x, ev.y + 0.4, ev.z, 0, -1, 0, 1.2, ev.foot); if (!S.on) S.y = ev.y; return S; }

  // Kranz aus n Staubklumpen, der nach außen läuft
  function wreath(x, y, z, n, v, up, size, life, c, vx = 0, vz = 0) {
    const a0 = rand(6.3);
    for (let i = 0; i < n; i++) {
      const a = a0 + (i + rand(-0.2, 0.2)) / n * 6.283, cx = Math.cos(a), cz = Math.sin(a), k = rand(0.9, 1.1);
      puff(x + cx * 0.25, y, z + cz * 0.25, cx * v * k + vx, up * rand(0.5, 1.2), cz * v * k + vz, size * rand(0.8, 1.2), life * rand(0.85, 1.15), c);
    }
  }
  // Funken in alle Richtungen, vx/vz = Schwung in eine
  function burst(x, y, z, n, v, up, life, c, fl, vx = 0, vz = 0) {
    for (let i = 0; i < n; i++) { const a = rand(6.283), k = v * rand(0.3, 1.1); spark(x, y, z, Math.cos(a) * k + vx, up * rand(0.3, 1.2), Math.sin(a) * k + vz, life * rand(0.6, 1.2), c, fl); }
  }
  // Krone aus gleichmäßig verteilten Strichen: die liest man auch flach aus der Ferne
  function crown(x, y, z, n, v, up, life, c, w, vx = 0, vz = 0) {
    const a0 = rand(6.3);
    for (let i = 0; i < n; i++) { const a = a0 + i / n * 6.283, cx = Math.cos(a), cz = Math.sin(a), k = rand(0.8, 1.1); spark(x + cx * 0.45, y, z + cz * 0.45, cx * v + vx, up * k, cz * v + vz, life * k, c, y, w, 0.15, 0.06); }
  }
  // Splitter in der Farbe der Fläche
  function chips(x, y, z, n, v, up, size, c, fl, vx = 0, vz = 0) {
    for (let i = 0; i < n; i++) { const a = rand(6.283), k = v * rand(0.3, 1.1); chip(x, y, z, Math.cos(a) * k + vx, up * rand(0.4, 1.1), Math.sin(a) * k + vz, size * rand(0.6, 1.3), rand(0.45, 0.8), c, fl); }
  }

  const act = {
    land(ev, own, r) {
      const v = ev.v, k = clamp((v - 5) / 10, 0, 1), s = floor(ev), x = ev.x, y = s.y, z = ev.z;
      wreath(x, y, z, Math.round(3 + 7 * k), 1.2 + 4 * k, 0.2 + 0.7 * k, 0.22 + 0.46 * k, 0.32 + 0.24 * k, s.dust, r.vx * 0.15, r.vz * 0.15);
      if (v > 11) { ring(x, y, z, s.nx, s.ny, s.nz, 1.2 + 0.9 * k, 0.35, s.dust, 0.16); chips(x, y + 0.1, z, 4 + 8 * k, 5, 7.5 * k, 0.14, s.paint, y); }
      if (s.foot === 'metal' && v > 6) burst(x, y + 0.05, z, 5 + 9 * k, 8, 4, 0.35, HOT, y);
    },
    jump(ev, own, r) { const s = floor(ev); wreath(ev.x, s.y, ev.z, 3, 1.2, 0.2, 0.2, 0.28, s.dust, r.vx * -0.05, r.vz * -0.05); },
    perfect(ev, own, r) {
      const n = Math.min(ev.v, 12), c = chainColor(n), s = floor(ev), x = ev.x, y = s.y, z = ev.z;
      if (!own) { ring(x, y, z, s.nx, s.ny, s.nz, 1.2 + n * 0.12, 0.42, c); crown(x, y, z, 7 + (n >> 1), 1.6 + n * 0.12, 4 + n * 0.22, 0.4, c, 0.05); return; }
      // Bei mir läuft der Ring unter mir mit, sonst sähe ich ihn nie. Funken links und rechts, der Fahrtwind blitzt in der Farbe auf
      const v = Math.hypot(r.vx, r.vz) || 1, dx = r.vx / v, dz = r.vz / v;
      ring(x + r.vx * 0.12, y, z + r.vz * 0.12, s.nx, s.ny, s.nz, 4 + n * 0.3, 0.42, c, 0.09, 0, r.vx * 1.1, 0, r.vz * 1.1);
      for (let i = 0; i < 6 + n; i++) { const q = (i % 2 ? 1 : -1) * rand(1.2, 2.2), f = rand(1.6, 3.2), o = Math.sign(q) * rand(0.5, 3); spark(x + dx * f - dz * q, y + 0.2, z + dz * f + dx * q, r.vx * 1.12 - dz * o, rand(3, 6), r.vz * 1.12 + dx * o, rand(0.3, 0.42), c, y, 0.03, 0.1, 0.03); }
      air.flash.value = 1; air.tint.value.setRGB(c[0], c[1], c[2]); air.power.value = Math.max(air.power.value, 0.22 + n * 0.02);
    },
    walljump(ev, own, r) {
      const n = ev.v, s = look(ev.x, ev.y + 0.45, ev.z, -n.x, 0, -n.z, 1.2), x = s.x + n.x * 0.05, z = s.z + n.z * 0.05;
      ring(x, s.y, z, n.x, 0, n.z, 1, 0.38, WHITE, 0.3);
      for (let i = 0; i < 7; i++) { // Kranz auf der Wand
        const a = i * 0.898 + rand(0.4), q = Math.cos(a), h = Math.sin(a), o = rand(0.4, 1.1), k = rand(2.6, 3.6);
        puff(x - n.z * q * 0.2, s.y + h * 0.2, z + n.x * q * 0.2, -n.z * q * k + n.x * o, h * k + 0.3, n.x * q * k + n.z * o, rand(0.26, 0.4), rand(0.35, 0.5), s.dust);
      }
      chips(x, s.y, z, 7, 2.4, 3.4, 0.085, s.paint, -1e4, n.x * 2.6, n.z * 2.6);
      if (s.foot === 'metal') burst(x, s.y, z, 7, 2.5, 3, 0.35, HOT, -1e4, n.x * 2, n.z * 2);
    },
    slide(ev, own, r) {
      const s = floor(ev), v = Math.hypot(r.vx, r.vz) || 1, dx = r.vx / v, dz = r.vz / v, k = clamp(ev.v / 5, 0.25, 1);
      for (let i = -3; i <= 3; i++) { if (!i) continue; const q = i * 0.75, f = v * (0.55 - Math.abs(i) * 0.05); puff(ev.x - dz * i * 0.1, s.y, ev.z + dx * i * 0.1, dx * f - dz * q, 0.8 * k, dz * f + dx * q, (0.3 + 0.22 * k) * rand(0.8, 1.15), 0.42, s.dust); }
      if (s.foot === 'metal') burst(ev.x, s.y + 0.05, ev.z, 12, 2.5, 3.4, 0.38, HOT, s.y, r.vx * 0.6, r.vz * 0.6);
    },
    mantle(ev, own, r) {
      let best = 1e9, bx = 0, bz = 0; // Die Kante liegt da, wo die Wand am nächsten ist
      const y = ev.y + ev.v;
      for (let i = 0; i < 8; i++) { const x = Math.cos(i * 0.785), z = Math.sin(i * 0.785), t = look(ev.x, y - 0.12, ev.z, x, 0, z, 1).on ? Math.hypot(S.x - ev.x, S.z - ev.z) : 1e9; if (t < best - 0.01) { best = t; bx = x; bz = z; } }
      if (best > 1) return;
      const s = look(ev.x, y - 0.12, ev.z, bx, 0, bz, 1), nx = s.nx, nz = s.nz;
      for (let i = -2; i <= 2; i++) puff(s.x - nz * i * 0.22, y - 0.05, s.z + nx * i * 0.22, nx * rand(0.4, 1) - nz * i * 0.5, rand(0.1, 0.7), nz * rand(0.4, 1) + nx * i * 0.5, rand(0.2, 0.32), rand(0.35, 0.5), s.dust);
      chips(s.x + nx * 0.06, y - 0.05, s.z + nz * 0.06, 5, 0.9, 1.2, 0.06, s.paint, ev.y, nx * 0.8, nz * 0.8);
    },
    pad(ev, own, r) {
      // Reifen auf der Flugbahn: Jeder geht auf, kurz bevor man durch ihn fliegt. Bei mir selbst weit und dünn, damit nichts die Sicht nimmt
      const x = ev.x, z = ev.z, y = ev.y + 0.15, v = Math.hypot(r.vx, r.vy, r.vz) || 1, g = r.vy > 3 ? M.gravity : 0, mid = y + 0.75 * (1 - Math.abs(r.vy) / v);
      ring(x, y, z, 0, 1, 0, 2.6, 0.45, PAD, own ? 0.12 : 0.3);
      for (let i = own ? 1 : 0; i < 6; i++) {
        const t = 0.05 + i * 0.065, vy = r.vy - g * t, q = Math.hypot(r.vx, vy, r.vz) || 1;
        ring(x + r.vx * t, mid + (r.vy - g * t / 2) * t, z + r.vz * t, r.vx / q, vy / q, r.vz / q, own ? 2.8 : 1.8 - i * 0.12, own ? 0.3 : 0.42, i % 2 ? PAD : WHITE, own ? 0.05 : 0.3, Math.max(0, t - 0.09));
      }
      crown(x, y, z, 14, 2.4, 10, 0.5, PAD, 0.06, r.vx * 0.2, r.vz * 0.2); crown(x, y, z, 8, 1, 14, 0.45, WHITE, 0.045, r.vx * 0.3, r.vz * 0.3);
    },
    hook(ev, own, r) {
      const p = ev.v, dx = p.x - ev.x, dy = p.y - ev.y - 1.5, dz = p.z - ev.z, l = Math.hypot(dx, dy, dz) || 1;
      const s = look(p.x - dx / l * 0.3, p.y - dy / l * 0.3, p.z - dz / l * 0.3, dx / l, dy / l, dz / l, 0.6);
      r.hx = p.x; r.hy = p.y; r.hz = p.z; r.nx = s.nx; r.ny = s.ny; r.nz = s.nz;
      ring(p.x, p.y, p.z, s.nx, s.ny, s.nz, 0.7, 0.3, WHITE, 0.35, 0.07);
      burst(p.x + s.nx * 0.05, p.y + s.ny * 0.05, p.z + s.nz * 0.05, 14, 3, 3.5, 0.4, HOT, -1e4, s.nx * 3, s.nz * 3);
      chips(p.x, p.y, p.z, 5, 1.6, 2.4, 0.07, s.paint, -1e4, s.nx * 2, s.nz * 2);
    },
    unhook(ev, own, r) { if (r.hy !== undefined) burst(r.hx, r.hy, r.hz, 5, 2, 2, 0.28, HOT, -1e4, r.nx * 1.5, r.nz * 1.5); },
  };

  /* ---------------------------------------------- Spuren, die jeder hinter sich her zieht */
  const seen = new Map(), band = () => ({ i: -1, on: false, x: 0, y: 0, z: 0, t: 0 });
  function track(id) {
    let r = seen.get(id);
    if (!r) seen.set(id, r = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, dust: 0, hot: 0, way: 0, side: 1, look: 0, foot: 'stone', gy: 0, col: [0, 0, 0], left: band(), right: band(), mark: band(), hy: undefined });
    return r;
  }
  // Untergrund merken, nicht jedes Bild neu suchen
  function feel(r, dt, x, y, z, dx, dy, dz, max, foot) {
    r.look -= dt;
    if (r.look > 0) return;
    r.look = 0.09;
    const s = look(x, y, z, dx, dy, dz, max, foot);
    r.foot = s.foot; r.gx = s.x; r.gy = s.on ? s.y : y - 0.3; r.gz = s.z; r.col[0] = s.dust[0]; r.col[1] = s.dust[1]; r.col[2] = s.dust[2];
  }
  // Bei mir selbst kommt alles aus den Füßen, die beim Sliden einen Meter vor der Kamera sind: wenig, klein und nach außen
  function sliding(r, dt, p, v, dx, dz, own) {
    feel(r, dt, p.x, p.y + 0.3, p.z, 0, -1, 0, 1.2);
    const metal = r.foot === 'metal', y = r.gy, k = clamp(v / 14, 0.5, 1.2) * (own ? 0.5 : 1), ahead = own ? metal ? 1.7 : 1.2 : 0, x = p.x + dx * ahead, z = p.z + dz * ahead;
    r.dust += dt * (metal ? 0 : own ? 24 : 44); r.hot += dt * (metal ? own ? 300 : 190 : 0) * k;
    for (; r.dust > 1; r.dust--) {
      const q = rand(dt) - 0.035, o = own ? (rand() < 0.5 ? -1 : 1) * rand(1.6, 2.6) : rand(-1, 1); // Zeitpunkt irgendwo im Bild, damit nichts klumpt. Etwas voraus, weil der Staub erst aufquillt
      puff(x - r.vx * q - dz * o * 0.2, y, z - r.vz * q + dx * o * 0.2, r.vx * 0.36 - dz * o, rand(0.4, 1.9), r.vz * 0.36 + dx * o, rand(0.45, 0.75) * k, rand(0.36, 0.52), r.col, 3.5, 0.3);
    }
    for (; r.hot > 1; r.hot--) { // Strahl nach hinten oben, ein paar weit zur Seite
      const q = rand(dt), o = rand(-1, 1), m = own ? rand(0.7, 1.05) : rand(-0.12, 0.42), h = rand(1), w = own ? Math.sign(o) * rand(1.5, 4.5) : o * o * o * 4.5;
      spark(x - r.vx * q - dz * o * 0.18, y + 0.04, z - r.vz * q + dx * o * 0.18, r.vx * m - dz * w, 0.6 + 4.6 * h * h, r.vz * m + dx * w, rand(0.2, 0.45), HOT, y, own ? 0.006 : 0.015, own ? 0.7 : 1, own ? 0.02 : 0.065);
    }
    if (metal) ribbon(r.mark, p.x, y + 0.03, p.z, 0.05, 0.2, HOT, 1); else cut(r.mark);
  }
  // An der Wand: Leuchtspur auf Fußhöhe, bei jedem Schritt ein Ring und Staub. Ich selbst sehe nur ein paar Funken neben der Schulter
  function running(r, dt, p, v, n, own) {
    feel(r, dt, p.x, p.y + 0.25, p.z, -n.x, 0, -n.z, 1.1, 'metal');
    const dx = r.vx / v, dz = r.vz / v, metal = r.foot === 'metal', d = 0.4 * (Math.abs(n.x) + Math.abs(n.z)) - 0.03, x = p.x - n.x * d, y = p.y + 0.08, z = p.z - n.z * d;
    const ex = own ? x + dx * 1.7 : x, ey = own ? y + 1.1 : y, ez = own ? z + dz * 1.7 : z;
    r.way += v * dt; r.hot += dt * (metal ? 42 : 0);
    if (r.way > 1.7) {
      r.way %= 1.7; r.side = -r.side;
      const h = y + 0.12 + r.side * 0.1;
      if (!own) ring(x, h, z, n.x, 0, n.z, 0.42, 0.26, WHITE, 0.4);
      for (let i = 0; i < 3; i++) puff(x, h, z, dx * v * 0.12 + n.x * rand(0.5, 1.6) + dx * rand(-1, 1), rand(-0.8, 0.8), dz * v * 0.12 + n.z * rand(0.5, 1.6) + dz * rand(-1, 1), rand(0.24, 0.36), rand(0.35, 0.5), r.col, 4, -0.4);
      if (metal) burst(x, h, z, 5, 1.4, 2, 0.32, HOT, -1e4, dx * v * 0.35 + n.x * 1.6, dz * v * 0.35 + n.z * 1.6);
    }
    for (; r.hot > 1; r.hot--) { const q = rand(dt), m = v * (own ? rand(0.65, 0.95) : rand(0.1, 0.5)), o = own ? rand(0.1, 0.6) : rand(0.3, 1.8); spark(ex - r.vx * q, ey, ez - r.vz * q, dx * m + n.x * o, rand(-0.5, 2.2), dz * m + n.z * o, rand(0.2, 0.38), HOT, -1e4, own ? 0.006 : 0.014, 1, own ? 0.02 : 0.045); }
    ribbon(r.mark, x, y, z, 0.045, 0.32, metal ? HOT : r.col, metal ? 1 : 0);
  }

  let list = [], me = null;
  const api = {
    rope: true, wind: true,
    event(ev, own) {
      if (Math.abs(ev.x - eye.x) + Math.abs(ev.z - eye.z) > 110) return;
      const r = track(ev.id), s = list.find((f) => f.id === ev.id)?.s;
      if (s?.vx !== undefined) { r.vx = s.vx; r.vy = s.vy; r.vz = s.vz; } // das Tempo von jetzt, nicht vom letzten Bild
      act[ev.what]?.(ev, own, r);
    },
    fighters(dt, fs, myId) {
      list = fs; me = null;
      now.value += dt;
      if (seen.size > fs.length + 20) seen.clear();
      for (const f of fs) {
        const r = track(f.id), s = f.s ?? f.view, p = f.view ?? s, own = f.id === myId;
        if (own) me = f;
        const moved = Math.abs(p.x - r.x) + Math.abs(p.y - r.y) + Math.abs(p.z - r.z); // 0 = Pause, viel = neu gestartet
        r.x = p.x; r.y = p.y; r.z = p.z; r.vx = p.vx ?? s.vx ?? 0; r.vy = p.vy ?? s.vy ?? 0; r.vz = p.vz ?? s.vz ?? 0;
        const v = Math.hypot(r.vx, r.vz), dx = v > 0.1 ? r.vx / v : 0, dz = v > 0.1 ? r.vz / v : 0;
        if (f.alive === false || !moved || moved > 6 || Math.abs(p.x - eye.x) + Math.abs(p.z - eye.z) > 110) { cut(r.left); cut(r.right); cut(r.mark); continue; }
        if (s.sliding && v > 2) sliding(r, dt, p, v, dx, dz, own);
        else if (s.run && v > 2) running(r, dt, p, v, s.run, own);
        else { r.dust = r.hot = r.look = 0; r.way = 1.7; cut(r.mark); }
        if (!own && v > 17) {
          const w = 0.07 * clamp((v - 17) / 3, 0, 1), h = p.y + (p.h ?? 1.8) * 0.55, life = 0.17;
          ribbon(r.left, p.x + dz * 0.34, h, p.z - dx * 0.34, w, life, WHITE); ribbon(r.right, p.x - dz * 0.34, h, p.z + dx * 0.34, w, life, WHITE);
        } else { cut(r.left); cut(r.right); }
      }
    },
    update(dt, camera) {
      eye.copy(camera.position); // matrixWorld kann noch vom letzten Bild sein
      const v = me?.alive ? me.view : null, sp = v ? Math.hypot(v.vx, v.vy * 0.5, v.vz) : 0;
      air.flash.value = Math.max(0, air.flash.value - dt * 2.8);
      air.power.value += ((sp > 15 ? 0.05 + 0.95 * clamp((sp - 15) / 17, 0, 1) ** 0.85 : 0) - air.power.value) * (1 - Math.exp(-5 * dt));
      if (sp > 1) air.vel.value.set(v.vx, v.vy, v.vz);
      if (!api.wind) air.power.value = 0;
      dust.show(now.value); rings.show(now.value); lines.show(now.value, air.power.value > 0.005);
      if (api.rope) rope.update(dt, list, hand.copy(HAND).applyQuaternion(camera.quaternion).add(eye)); else rope.hide();
    },
  };
  return api;
}
