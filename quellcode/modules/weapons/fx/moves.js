// Effekte zum Movement: Staub, Funken, Wasser, Ringe, Streifen, Fahrtwind und die Kette am Greifhaken.
// Vier eigene Draw Calls (Klumpen, Ringe, Striche samt Wind, Kette), alle rechnen auf der Grafikkarte: Eine Instanz wird
// einmal geschrieben und kennt ihre Startzeit, danach läuft nur die Uhr. Splitter kommen aus particles.js.
// Ringe und Striche decken (statt nur zu leuchten), sonst sieht man sie auf dem hellen Kai nicht.
// Fast alles gibt es zweimal: für andere am Körper, für mich (own) am Bildrand. Den Boden sehe ich erst zwei Meter vor den
// Füßen und nach 0,2 s bin ich daran vorbei. Eigene Effekte beginnen deshalb vor mir und fliegen ein Stück mit.
import { THREE, clamp, lin, rand } from '../../../js/lib.js';
import { M } from '../../../js/move.js';
import { Spring } from '../anims.js';

const DUST = { stone: lin(0xe9e2d2), sand: lin(0xf0dcab), wood: lin(0xdcc096), metal: lin(0xccd3d6) };
const PAINT = { stone: lin(0xa8a296), sand: lin(0xe0bd7c), wood: lin(0xb9854f), metal: lin(0x8b98a1) };
const WHITE = lin(0xffffff), HOT = lin(0xff6a12), PAD = lin(0x25e0d0), FOAM = lin(0xf4fcfb), SEA = lin(0xa9dfe2);
const CHAIN = [0xffffff, 0xffd11a, 0xff7a14, 0x12dccb, 0xff3f9d].map(lin);
const chainColor = (n) => CHAIN[n >= 9 ? 4 : n >= 5 ? 3 : n >= 3 ? 2 : n >= 2 ? 1 : 0];

/* ---------------------------------------------------------------- Draw Calls */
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
    mesh, d, g, until: 0,
    next() { const i = at * size; g.instanceCount = Math.max(g.instanceCount, at + 1); at = at + 1 < cap ? at + 1 : keep; S.touch(i); return i; },
    // Ist alles verloschen, beginnt der Vorrat wieder vorn: Die Grafikkarte rechnet nur, was gebraucht wird. Das Vorwärmen macht ../index.js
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
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${head}`).replace('#include <color_vertex>', 'vColor = vec3(1.);').replace('#include <begin_vertex>', body)
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0., 1., 0.);'); // die Schatten brauchen irgendeine
    if (!soft) return;
    // Staub: rund statt kantig (round = Normale der Kugel) und wenig Unterschied zwischen Licht und Schatten, sonst sieht er aus wie Geröll
    s.fragmentShader = `varying vec3 round;\n${s.fragmentShader}`.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(mix(normal, normalize(round), .7));')
      .replace('#include <emissivemap_fragment>', `totalEmissiveRadiance += diffuseColor.rgb * ${(soft * 1.1).toFixed(2)}; diffuseColor.rgb *= ${(1 - soft).toFixed(2)};`);
  };
  m.customProgramCacheKey = () => head + body;
  return m;
}
const geo = (idx, attrs) => { const g = new THREE.BufferGeometry().setIndex(idx); for (const k in attrs) g.setAttribute(k, new THREE.Float32BufferAttribute(attrs[k][0], attrs[k][1])); return g; };
const quad = (x0, y0) => geo([0, 1, 2, 0, 2, 3], { position: [[x0, y0, 0, 1, y0, 0, 1, 1, 0, x0, 1, 0], 3] });
const AWAY = '{ gl_Position = vec4(2., 2., 2., 1.); return; }';
const SHOW = 'gl_FragColor = vec4(col, 1.);\n#include <colorspace_fragment>\ngl_FragColor *= k;'; // k = Deckkraft

// Klumpen: ein großer Ball und kleine drumherum, jeder verschwindet zu seiner Zeit. d.w = Auftrieb. Ist er negativ, ist es
// Wasser: Die Bälle fliegen als Tropfen auseinander, fallen und strecken sich dahin, wohin ich sie fliegen sehe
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
const LUMP = ['uniform float now; uniform vec3 vel; attribute vec4 a, b, c, d, blob; varying vec3 round;', `
  round = vec3(0., 1., 0.);
  float age = now - a.w, t = (age / b.w - blob.w * .08) / (1. - blob.w * .33);
  vec3 transformed = vec3(0., -1e4, 0.);
  if (t > 0. && t < 1.) {
    float up = 1. - min(t / .24, 1.), off = max(0., (t - .42) / .58), k = d.x + t * d.y;
    vec3 q = position * (1. - up * up * up) * (1. - off * off), m = blob.xyz * (d.w < 0. ? 1. + 5. * t : .75 + .6 * t);
    mat2 turn = mat2(cos(k), sin(k), -sin(k), cos(k));
    q.xz = turn * q.xz; m.xz = turn * m.xz; round = position; round.xz = turn * round.xz; round = mat3(viewMatrix) * round;
    if (d.w < 0.) { vec3 f = b.xyz + vec3(-vel.x, d.w * age, -vel.z); float l = length(f) + .01; q = .8 * q + f / l * dot(q, f / l) * min(l * .22, 2.2); }
    transformed = a.xyz + b.xyz * (1. - exp(-d.z * age)) / d.z;
    transformed.y += d.w * age * (d.w < 0. ? .5 * age : 1.);
    float size = abs(c.w) * smoothstep(.2, 1.3, distance(transformed, cameraPosition)); // direkt vor dem Auge klein
    if (c.w < 0.) { vec4 h = projectionMatrix * viewMatrix * vec4(transformed, 1.); size *= smoothstep(.2, .5, length(h.xy / h.w)); } // eigener: nie am Fadenkreuz
    transformed += (q + m) * size;
  }
  vColor = c.rgb;`];

// Ringe: d.w = Strichstärke. Negativ: hält die Bildmitte frei (clip), so wie der Fahrtwind, und hat innen keinen Schleier
const RING = [`uniform float now; attribute vec4 a, b, c, d; varying vec2 u; varying vec3 col, clip, q;
  void main() {
    float age = now - a.w, t = age / b.w;
    if (age < 0. || t >= 1.) ${AWAY}
    vec3 n = b.xyz, s = abs(n.y) > .9 ? vec3(1., 0., 0.) : vec3(-n.z, 0., n.x); s = normalize(s - n * dot(s, n));
    u = position.xy; col = d.rgb; q = vec3(t, abs(d.w), step(0., d.w) * .35);
    vec3 p = a.xyz + n * .03 + c.xyz * age + (s * u.x + cross(n, s) * u.y) * c.w * (1. - .8 * pow(1. - t, 3.));
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); clip = d.w < 0. ? gl_Position.xyw : vec3(9., 9., 1.);
  }`, `varying vec2 u; varying vec3 col, clip, q;
  void main() {
    float r = length(u), f = fwidth(r) * 1.2, t = q.x, w = max(q.y * (1. - t) + .025, f * 1.6), rim = 1. - smoothstep(1. - f, 1., r);
    float k = max(smoothstep(1. - w - f, 1. - w, r), q.z * r * r * r * (1. - t)) * rim * (1. - t * t) * smoothstep(.55, 1.1, length(clip.xy / clip.z));
    if (k < .01) discard;
    ${SHOW}
  }`];

// Striche haben zwei Enden (a, b) mit eigener Startzeit. Funken: gleicher Startpunkt, das hintere Ende fliegt etwas später los.
// Bänder: Tempo 0, das hintere Ende ist älter und verlischt zuerst. c = Tempo, Schwerkraft. d = Farbe, Dauer. e = Breite, Boden, Glut, Spitze
// (über 1: Funke, der mit mir fliegt. Sein Strich zeigt dahin, wohin ich ihn fliegen sehe, nicht in Flugrichtung).
// Fahrtwind (d.w < 0): Striche, die in der Welt still stehen. Der Raum um die Kamera wiederholt sich, a = Platz und Rang.
const LINE = [`uniform float now, power, flash; uniform vec3 vel, tint; attribute vec4 a, b, c, d, e; varying vec3 col, clip, v;
  const vec3 box = vec3(13., 8., 14.);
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
      p = (fract(a.xyz - cameraPosition / box) - .5) * box; q = p + vel * (.03 + .04 * power);
      vec3 far = abs(p / box); // am Rand des Raums und dicht am Auge unsichtbar, sonst springt der Strich oder wird ein Balken
      float on = smoothstep(a.w - .12, a.w + .02, power) * (1. - smoothstep(.36, .5, max(far.x, max(far.y, far.z)))) * smoothstep(.5, 1.3, min(length(p), length(q)));
      if (on < .01) ${AWAY}
      p += cameraPosition; q += cameraPosition;
      w = .009; fine *= 1.3; col = mix(vec3(1.), tint, min(1., flash * 2.)); v = vec3(on * (.75 + .25 * flash), s, position.x);
    } else {
      if (now < b.w || now - b.w >= d.w) ${AWAY}
      float left = clamp(1. - (now - mix(a.w, b.w, s)) / d.w, 0., 1.);
      p = fly(a); q = fly(b);
      if (e.w > 1.) p.xz += vel.xz * min(now - b.w, a.w - b.w);
      w = e.x * sqrt(left) * mix(1. - min(e.w, .8), 1., s); col = mix(d.rgb, vec3(1., .74, .2), e.z * smoothstep(.1, .8, left) * (1. - min(e.w, .8) * (1. - s))); v = vec3(min(1., left * 1.8), .7, position.x);
    }
    vec3 m = mix(p, q, s), f = m - cameraPosition;
    m += normalize(cross(q - p + vec3(1e-5, 2e-5, 1e-5), f)) * position.x * max(w, length(f) * fine);
    gl_Position = projectionMatrix * viewMatrix * vec4(m, 1.);
    if (d.w < 0. || e.w > 1.) clip = gl_Position.xyw * vec3(1., 1., d.w < 0. ? 1. : .45);
  }`, `varying vec3 col, clip, v; // v = Deckkraft, Stelle auf der Länge, Stelle auf der Breite
  void main() { // clip hält die Bildmitte frei. Der Wind ist eine Nadel: vorn stumpf, hinten spitz
    float f = fwidth(v.z), k = v.x * smoothstep(.55, 1.1, length(clip.xy / clip.z)) * (1. - smoothstep(-f, f, abs(v.z) - smoothstep(0., .7, v.y) * (1. - smoothstep(.92, 1., v.y))));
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
  const MAX = 16, now = { value: 0 }, S = stock(scene, chain(180), MAX, 3, lit({ now }, ...CHAINS)), all = new Map(), d = S.d; S.mesh.receiveShadow = true;
  return {
    // Meine Kette beginnt an hand (Punkt in der Welt), die der anderen an der linken Schulter. others: auch deren Ketten zeichnen
    update(dt, list, me, hand, others) {
      let n = 0;
      now.value += dt;
      for (const f of list) {
        if (f !== me && !others) continue;
        const h = f.alive === false ? null : f.s?.hook, p = f.view ?? f.s;
        let r = all.get(f.id);
        if (!h && !(r?.k > 0)) continue;
        if (!r) all.set(f.id, r = { k: 0, x: 0, y: 0, z: 0, ox: 0, oy: 0, oz: 0, dx: 0, dy: 0, dz: 0, vx: 0, vy: 0, vz: 0, wave: 0, on: false });
        if (h && (!r.on || h.x !== r.x || h.z !== r.z)) { r.k = 0; r.wave = 0.2; r.ox = r.oy = r.oz = 0; r.dx = rand(-2, 2); r.dy = -3; r.dz = rand(-2, 2); r.x = h.x; r.y = h.y; r.z = h.z; }
        else if (!h && r.on) r.wave = 0.3; // losgelassen: peitscht zurück
        r.on = !!h;
        r.k = h ? Math.min(1, r.k + dt / 0.08) : r.k - dt / 0.13;
        if (r.k <= 0 || n >= MAX) continue;
        let x, y, z;
        if (f === me) { x = hand.x; y = hand.y; z = hand.z; } else { const a = f.yaw ?? 0; x = p.x - Math.cos(a) * 0.3; y = p.y + (p.h ?? 1.8) * 0.76; z = p.z + Math.sin(a) * 0.3; }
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
      S.g.instanceCount = n; S.mesh.visible = n > 0;
      if (all.size > list.length + 20) all.clear(); // wer gegangen ist, muss nicht gemerkt bleiben
    },
  };
}

/* ------------------------------------------------------------------- Effekte */
// ropes: 'me' zeichnet nur meine Kette, die der anderen zeichnet dann modules/characters/ropes.js. 'all' zeichnet alle hier.
// Beide Schalter gehen auch später: fx.moves.ropes = 'all', fx.moves.wind = false (kein Fahrtwind)
export function createMoveFx({ scene, P, world, ropes = 'me' }) {
  const now = { value: 0 }, vec = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), eye = vec(), face = vec(0, 0, -1), AIR = 320;
  const air = { now, vel: { value: vec() }, tint: { value: new THREE.Color(1, 1, 1) }, power: { value: 0 }, flash: { value: 0 } };
  const dust = stock(scene, lump(), 260, 4, lit({ now, vel: air.vel }, ...LUMP, 0.55)); dust.mesh.receiveShadow = true;
  const rings = stock(scene, quad(-1, -1), 72, 4, flat({ now }, ...RING), 3);
  const lines = stock(scene, quad(-1, 0), AIR + 700, 5, flat(air, ...LINE), 5, AIR), rope = createRope({ scene });
  for (let i = 0; i < AIR; i++) { for (let k = 0; k < 3; k++) lines.d[i * 20 + k] = Math.random(); lines.d[i * 20 + 3] = (i + 1) / AIR; lines.d[i * 20 + 15] = -1; }

  // Klumpen: startet bei (x, y, z), bremst mit drag, steigt mit rise (negativ: Wasser, fällt mit diesem Wert in m/s²).
  // size negativ: gehört zu mir und schrumpft am Fadenkreuz weg
  function puff(x, y, z, vx, vy, vz, size, life, c, drag = 4, rise = 0.25, wait = 0) {
    const d = dust.d, i = dust.next(), t = now.value + wait, k = rand(0.93, 1.07);
    d[i] = x; d[i + 1] = y; d[i + 2] = z; d[i + 3] = t; d[i + 4] = vx; d[i + 5] = vy; d[i + 6] = vz; d[i + 7] = life;
    d[i + 8] = c[0] * k; d[i + 9] = c[1] * k; d[i + 10] = c[2] * k; d[i + 11] = size; d[i + 12] = rand(6.3); d[i + 13] = rand(-1, 1); d[i + 14] = drag; d[i + 15] = rise;
    dust.until = Math.max(dust.until, t + life);
  }
  const drop = (x, y, z, vx, vy, vz, size, life) => puff(x, y, z, vx, vy, vz, size, life, rand() < 0.75 ? FOAM : SEA, 0.4, -15);
  // Ring auf der Fläche mit Normale n, wächst schnell auf Radius R. w = Strichstärke am Anfang (Anteil von R)
  function ring(x, y, z, nx, ny, nz, R, life, c, w = 0.4, wait = 0, vx = 0, vy = 0, vz = 0) {
    const d = rings.d, i = rings.next(), t = now.value + wait;
    d[i] = x; d[i + 1] = y; d[i + 2] = z; d[i + 3] = t; d[i + 4] = nx; d[i + 5] = ny; d[i + 6] = nz; d[i + 7] = life;
    d[i + 8] = vx; d[i + 9] = vy; d[i + 10] = vz; d[i + 11] = R; d[i + 12] = c[0]; d[i + 13] = c[1]; d[i + 14] = c[2]; d[i + 15] = w;
    rings.until = Math.max(rings.until, t + life);
  }
  // Funke: springt einmal am Boden (floor), glüht am Anfang gelb (hot) und kühlt auf Farbe c ab. long = Länge in Sekunden Flug, own = fliegt mit mir
  function spark(x, y, z, vx, vy, vz, life, c, floor = -1e4, w = 0.014, hot = 1, long = 0.045, g = 16, own = false) {
    const d = lines.d, i = lines.next(), t = now.value;
    d[i] = d[i + 4] = x; d[i + 1] = d[i + 5] = y; d[i + 2] = d[i + 6] = z; d[i + 3] = t + long; d[i + 7] = t;
    d[i + 8] = vx; d[i + 9] = vy; d[i + 10] = vz; d[i + 11] = g; d[i + 12] = c[0]; d[i + 13] = c[1]; d[i + 14] = c[2]; d[i + 15] = life;
    d[i + 16] = w; d[i + 17] = floor + 0.02; d[i + 18] = hot; d[i + 19] = own ? 1.8 : 0.8;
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
  const paints = new Map(), paint = (c) => paints.get(c) ?? paints.set(c, lin(c)).get(c);
  const S = { on: false, x: 0, y: 0, z: 0, nx: 0, ny: 1, nz: 0, foot: 'stone', dust: [0, 0, 0], paint: PAINT.stone };
  function look(x, y, z, dx, dy, dz, max, foot = 'stone') {
    const H = world()?.ray(x, y, z, dx, dy, dz, max), b = H?.brush, t = b ? H.t : 0;
    S.on = !!b; S.x = x + dx * t; S.y = y + dy * t; S.z = z + dz * t;
    S.nx = b ? H.nx : -dx; S.ny = b ? H.ny : -dy; S.nz = b ? H.nz : -dz;
    S.foot = b?.foot ?? foot; S.paint = b?.col !== undefined ? paint(b.col) : PAINT[S.foot] ?? PAINT.stone;
    const q = DUST[S.foot] ?? DUST.stone, k = S.foot === 'metal' ? 0.12 : 0.25;
    for (let i = 0; i < 3; i++) S.dust[i] = q[i] + (S.paint[i] - q[i]) * k;
    return S;
  }
  function floor(ev) { look(ev.x, ev.y + 0.4, ev.z, 0, -1, 0, 1.2, ev.foot); if (!S.on) S.y = ev.y; return S; }
  const sea = (y) => world()?.water ?? y;

  // Kranz aus n Staubklumpen, der nach außen läuft. Er beginnt neben den Füßen und bleibt flach, damit er den Gegner nicht verdeckt
  function wreath(x, y, z, n, v, up, size, life, c, vx = 0, vz = 0) {
    const a0 = rand(6.3);
    for (let i = 0; i < n; i++) {
      const a = a0 + (i + rand(-0.2, 0.2)) / n * 6.283, cx = Math.cos(a), cz = Math.sin(a), k = rand(0.9, 1.1);
      puff(x + cx * 0.45, y, z + cz * 0.45, cx * v * k + vx, up * rand(0.5, 1.2), cz * v * k + vz, size * rand(0.8, 1.2), life * rand(0.85, 1.15), c);
    }
  }
  const climb = (r, x, z) => r.sx * x + r.sz * z; // so viel steigt der Boden auf dem Weg (x, z)
  const close = (r, x, z) => 0.6 / (0.6 + Math.max(0, climb(r, x, z))); // bergauf läge der Boden vor mir in der Bildmitte: näher an den Füßen beginnen
  // Staubkranz für mich: nur links und rechts vom Blick, beginnt im Abstand R und fliegt mit
  function wave(r, y, n, R, v, up, size, life, c) {
    for (let i = 0; i < n; i++) {
      const a = Math.atan2(face.x, face.z) + (i % 2 ? 1 : -1) * (0.3 + 1.1 * (i + rand()) / n), cx = Math.sin(a), cz = Math.cos(a), q = close(r, cx, cz), l = R * q, k = v * q * rand(0.85, 1.15), vx = cx * k + r.vx * 0.95 * q, vz = cz * k + r.vz * 0.95 * q;
      puff(r.x + cx * l, y + climb(r, cx, cz) * l, r.z + cz * l, vx, up * rand(0.5, 1.3) + climb(r, vx, vz), vz, -size * rand(0.7, 1.25), life * rand(0.85, 1.15), c, 1.4);
    }
  }
  // Ring auf dem Boden, der mit mir fliegt, um a Meter in Blickrichtung versetzt: genau unter mir sähe ich ihn nicht
  function halo(r, s, y, a, R, life, c, w, wait) {
    const l = Math.hypot(face.x, face.z) || 1, q = close(r, face.x / l, face.z / l), k = a * q / l, x = face.x * k, z = face.z * k, vx = r.vx * 1.08, vz = r.vz * 1.08;
    ring(r.x + x, y + climb(r, x, z), r.z + z, s.nx, s.ny, s.nz, R, life, c, q < 0.8 || face.y < -0.25 ? -w : w, wait, vx, climb(r, vx, vz), vz);
  }
  // Funken in alle Richtungen, vx/vz = Schwung in eine
  function burst(x, y, z, n, v, up, life, c, fl, vx = 0, vz = 0, own = false) {
    for (let i = 0; i < n; i++) { const a = rand(6.283), k = v * rand(0.3, 1.1); spark(x, y, z, Math.cos(a) * k + vx, up * rand(0.3, 1.2), Math.sin(a) * k + vz, life * rand(0.6, 1.2), c, fl, own ? 0.009 : 0.014, 1, 0.045, 16, own); }
  }
  // Krone aus gleichmäßig verteilten Strichen: die liest man auch flach aus der Ferne
  function crown(x, y, z, n, v, up, life, c, w, vx = 0, vz = 0) {
    const a0 = rand(6.3);
    for (let i = 0; i < n; i++) { const a = a0 + i / n * 6.283, cx = Math.cos(a), cz = Math.sin(a), k = rand(0.8, 1.1); spark(x + cx * 0.45, y, z + cz * 0.45, cx * v + vx, up * k, cz * v + vz, life * k, c, y, w, 0.15, 0.06); }
  }
  // Splitter in der Farbe der Fläche. own: nur zur Seite, nie nach vorn durchs Bild
  function chips(x, y, z, n, v, up, size, c, fl, vx = 0, vz = 0, own = false) {
    for (let i = 0; i < n; i++) { const a = own ? Math.atan2(-face.z, face.x) + (i % 2 ? 1 : -1) * rand(0.8, 1.8) : rand(6.283), k = v * rand(0.3, 1.1); chip(x, y, z, Math.cos(a) * k + vx, up * rand(0.4, 1.1), Math.sin(a) * k + vz, size * rand(0.6, 1.3), rand(0.45, 0.8), c, fl); }
  }
  // Bugwelle vor meinen Füßen, abwechselnd links und rechts: läuft nach außen und rutscht neben mir aus dem Bild. q = Sekunden seit dem Start
  function bow(r, q, y, v, dx, dz, size, c) {
    const o = r.side = -r.side, w = o * rand(2.4, 3.8), e = close(r, dx, dz), f = (v - rand(1.4, 2.8)) * (0.6 + 0.4 * e), a = rand(1.4, 1.7) * e - v * q, b = o * rand(0.25, 0.45), x = dx * a - dz * b, z = dz * a + dx * b, vx = dx * f - dz * w, vz = dz * f + dx * w;
    puff(r.x + x, y + climb(r, x, z), r.z + z, vx, rand(0.2, 1.1) + climb(r, vx, vz), vz, -size * rand(0.7, 1.3), rand(0.28, 0.42), c, 0.9, 0.2);
  }
  // Dasselbe auf Blech als Funke. Tempo zur Seite, nach oben und nach hinten hängen zusammen (h), so wird es ein Schweif und kein Gestrüpp
  function grind(r, q, y, v, dx, dz) {
    const o = r.side = -r.side, h = rand(1), w = o * (1 + 5 * h) * rand(0.85, 1.15), e = close(r, dx, dz), f = (v * (1 - 0.2 * h) - rand(1.5)) * (0.6 + 0.4 * e), a = rand(1.35, 1.6) * e - v * q, b = o * 0.25, x = dx * a - dz * b, z = dz * a + dx * b, vx = dx * f - dz * w, vz = dz * f + dx * w, g = climb(r, x, z), up = climb(r, vx, vz);
    spark(r.x + x, y + g + 0.04, r.z + z, vx, 0.5 + 3.6 * h * h * rand(0.6, 1.3) + up, vz, rand(0.22, 0.45), HOT, Math.abs(up) > 0.5 ? -1e4 : y + g, 0.007, 0.8, 0.045, 13, true);
  }

  const act = {
    land(ev, own, r) {
      const v = Math.max(ev.v, r.fall), k = clamp((v - 5) / 10, 0, 1), s = floor(ev), x = ev.x, y = s.y, z = ev.z, metal = s.foot === 'metal';
      if (v < 3) return;
      if (own) {
        keep(r, s, 0);
        if (v > 7) wave(r, y, v > 10 ? 8 + 8 * k : 4, 1.3, 2 + 5 * k, 0.2 + 0.9 * k, 0.14 + 0.3 * k, 0.3 + 0.14 * k, s.dust);
        if (v > 11) halo(r, s, y, 1.2, 3.6, 0.42, s.dust, 0.12, 0);
      } else {
        wreath(x, y, z, Math.round(4 + 9 * k), 1.4 + 4.6 * k, 0.1 + 0.4 * k, 0.2 + 0.28 * k, 0.32 + 0.24 * k, s.dust, r.vx * 0.15, r.vz * 0.15);
        if (v > 11) ring(x, y, z, s.nx, s.ny, s.nz, 1.2 + 0.9 * k, 0.35, s.dust, 0.16);
      }
      const q = own ? 1 : 0;
      if (v > 11) chips(x, y + 0.1, z, 4 + 8 * k, own ? 7 : 5, (own ? 5 : 7.5) * k, 0.14, s.paint, y, r.vx * q, r.vz * q, own);
      if (metal && v > 6) burst(x, y + 0.05, z, 5 + 9 * k, own ? 11 : 8, 4, 0.35, HOT, y, r.vx * q, r.vz * q, own);
    },
    jump(ev, own, r) { if (own) return; const s = floor(ev); wreath(ev.x, s.y, ev.z, 3, 1.2, 0.2, 0.2, 0.28, s.dust, r.vx * -0.05, r.vz * -0.05); },
    perfect(ev, own, r) {
      const n = Math.min(ev.v, 12), c = chainColor(n), s = floor(ev), x = ev.x, y = s.y, z = ev.z;
      if (!own) { ring(x, y, z, s.nx, s.ny, s.nz, 1.2 + n * 0.12, 0.42, c); crown(x, y, z, 7 + (n >> 1), 1.6 + n * 0.12, 4 + n * 0.22, 0.4, c, 0.05); return; }
      // Bei mir läuft der Ring mit und der Fahrtwind blitzt in der Farbe auf
      keep(r, s, 0);
      halo(r, s, y, 2.1, 3.2 + n * 0.13, 0.42, c, 0.1, 0);
      if (n > 4) halo(r, s, y, 2.1, 3 + n * 0.1, 0.4, WHITE, 0.05, 0.07);
      air.flash.value = 1; air.tint.value.setRGB(c[0], c[1], c[2]); air.power.value = Math.max(air.power.value, 0.26 + n * 0.03);
    },
    walljump(ev, own, r) {
      const n = ev.v, s = look(ev.x, ev.y + 0.45, ev.z, -n.x, 0, -n.z, 1.2), vn = r.vx * n.x + r.vz * n.z, tx = r.vx - n.x * vn, tz = r.vz - n.z * vn;
      if (own) { // Der Ring läuft an der Wand mit, der Staub mit mir
        const t = Math.hypot(tx, tz) || 1, x = s.x + n.x * 0.04 + tx / t * 0.5, y = ev.y + 1.1, z = s.z + n.z * 0.04 + tz / t * 0.5;
        ring(x, y - 0.4, z, n.x, 0, n.z, 1.15, 0.3, WHITE, 0.1, 0, tx * 0.9, 1.5, tz * 0.9);
        for (let i = 0; i < 12; i++) { const a = rand(0.5, 1.4), h = rand(-0.6, 0.35); puff(x + tx / t * a, y + h, z + tz / t * a, r.vx * 0.9 - n.x * rand(3, 6), r.vy * 0.5 + h, r.vz * 0.9 - n.z * rand(3, 6), -rand(0.06, 0.17), rand(0.26, 0.42), s.dust, 1); }
        chips(x + tx / t * 0.6, y - 0.3, z + tz / t * 0.6, 8, 1.6, 2.6, 0.06, s.paint, -1e4, r.vx * 0.8, r.vz * 0.8, true);
        if (s.foot === 'metal') burst(x + tx / t * 0.8, y - 0.2, z + tz / t * 0.8, 18, 3, 4.5, 0.4, HOT, -1e4, r.vx * 0.85, r.vz * 0.85, true);
        air.flash.value = Math.max(air.flash.value, 0.6); air.tint.value.setRGB(1, 1, 1); air.power.value = Math.max(air.power.value, 0.3);
        return;
      }
      const x = s.x + n.x * 0.05, z = s.z + n.z * 0.05;
      ring(x, s.y, z, n.x, 0, n.z, 1, 0.38, WHITE, 0.3);
      for (let i = 0; i < 7; i++) { // Kranz auf der Wand
        const a = i * 0.898 + rand(0.4), q = Math.cos(a), h = Math.sin(a), o = rand(0.4, 1.1), k = rand(2.6, 3.6);
        puff(x - n.z * q * 0.2, s.y + h * 0.2, z + n.x * q * 0.2, -n.z * q * k + n.x * o, h * k + 0.3, n.x * q * k + n.z * o, rand(0.26, 0.4), rand(0.35, 0.5), s.dust);
      }
      chips(x, s.y, z, 7, 2.4, 3.4, 0.085, s.paint, -1e4, n.x * 2.6, n.z * 2.6);
      if (s.foot === 'metal') burst(x, s.y, z, 7, 2.5, 3, 0.35, HOT, -1e4, n.x * 2, n.z * 2);
    },
    slide(ev, own, r) {
      const s = floor(ev), v = Math.hypot(r.vx, r.vz) || 1, dx = r.vx / v, dz = r.vz / v, k = clamp(ev.v / 5, 0.25, 1), metal = s.foot === 'metal';
      if (own) {
        keep(r, s, 0);
        for (let i = 0; i < (metal ? 30 : 6 + 6 * k); i++) if (metal) grind(r, 0, s.y, v, dx, dz); else bow(r, 0, s.y, v, dx, dz, 0.2 + 0.14 * k, s.dust);
        return;
      }
      for (let i = -3; i <= 3; i++) { if (!i) continue; const q = i * 0.75, f = v * (0.55 - Math.abs(i) * 0.05); puff(ev.x - dz * i * 0.1, s.y, ev.z + dx * i * 0.1, dx * f - dz * q, 0.8 * k, dz * f + dx * q, (0.3 + 0.22 * k) * rand(0.8, 1.15), 0.42, s.dust); }
      if (metal) burst(ev.x, s.y + 0.05, ev.z, 12, 2.5, 3.4, 0.38, HOT, s.y, r.vx * 0.6, r.vz * 0.6);
    },
    mantle(ev, own) {
      const y = ev.y + ev.v;
      if (own) { // Die Kante selbst liegt unter dem Bild. Staub gibt es da, wo hand.js die linke Hand auflegt: ein Stück vor mir links
        const l = Math.hypot(face.x, face.z) || 1, a = 2.4 - ev.v, fx = face.x / l, fz = face.z / l, s = look(ev.x + (fx + fz * 0.8) * a, y + 0.3, ev.z + (fz - fx * 0.8) * a, 0, -1, 0, 0.6);
        if (s.on) for (let i = 0; i < 10; i++) { const o = rand(6.3), k = rand(1.6, 3.2); puff(s.x + Math.cos(o) * 0.25, y, s.z + Math.sin(o) * 0.25, Math.cos(o) * k, rand(1, 3), Math.sin(o) * k, -rand(0.06, 0.16), rand(0.25, 0.42), s.dust, 4, 0.25, 0.05); }
        return;
      }
      let best = 1e9, bx = 0, bz = 0; // Die Kante liegt da, wo die Wand am nächsten ist
      for (let i = 0; i < 8; i++) { const x = Math.cos(i * 0.785), z = Math.sin(i * 0.785), t = look(ev.x, y - 0.12, ev.z, x, 0, z, 1).on ? Math.hypot(S.x - ev.x, S.z - ev.z) : 1e9; if (t < best - 0.01) { best = t; bx = x; bz = z; } }
      if (best > 1) return;
      const s = look(ev.x, y - 0.12, ev.z, bx, 0, bz, 1), nx = s.nx, nz = s.nz;
      for (let i = -2; i <= 2; i++) puff(s.x - nz * i * 0.22, y - 0.05, s.z + nx * i * 0.22, nx * rand(0.4, 1) - nz * i * 0.5, rand(0.1, 0.7), nz * rand(0.4, 1) + nx * i * 0.5, rand(0.2, 0.32), rand(0.35, 0.5), s.dust);
      chips(s.x + nx * 0.06, y - 0.05, s.z + nz * 0.06, 5, 0.9, 1.2, 0.06, s.paint, ev.y, nx * 0.8, nz * 0.8);
    },
    pad(ev, own, r) {
      // Reifen auf der Flugbahn. Bei mir weit und dünn, jeder geht auf, kurz bevor ich durch ihn fliege. Bei anderen erst dahinter, sonst
      // verdecken sie den Gegner
      const x = ev.x, z = ev.z, y = ev.y + 0.15, v = Math.hypot(r.vx, r.vy, r.vz) || 1, g = r.vy > 3 ? M.gravity : 0, mid = y + 0.75 * (1 - Math.abs(r.vy) / v);
      ring(x, y, z, 0, 1, 0, 2.6, 0.45, PAD, own ? 0.12 : 0.3);
      for (let i = own ? 1 : 0; i < 6; i++) {
        const t = 0.05 + i * 0.065, vy = r.vy - g * t, q = Math.hypot(r.vx, vy, r.vz) || 1;
        ring(x + r.vx * t, mid + (r.vy - g * t / 2) * t, z + r.vz * t, r.vx / q, vy / q, r.vz / q, own ? 2.8 : 1.8 - i * 0.12, own ? 0.3 : 0.42, i % 2 ? PAD : WHITE, own ? -0.05 : 0.3, own ? Math.max(0, t - 0.09) : t + 0.05);
      }
      crown(x, y, z, 14, 2.4, 10, 0.5, PAD, 0.06, r.vx * 0.2, r.vz * 0.2); crown(x, y, z, 8, 1, 14, 0.45, WHITE, 0.045, r.vx * 0.3, r.vz * 0.3);
    },
    hook(ev, own, r) {
      const p = ev.v, dx = p.x - ev.x, dy = p.y - ev.y - 1.5, dz = p.z - ev.z, l = Math.hypot(dx, dy, dz) || 1;
      const s = look(p.x - dx / l * 0.3, p.y - dy / l * 0.3, p.z - dz / l * 0.3, dx / l, dy / l, dz / l, 0.6);
      r.hx = p.x; r.hy = p.y; r.hz = p.z; r.nx = s.nx; r.ny = s.ny; r.nz = s.nz;
      ring(p.x, p.y, p.z, s.nx, s.ny, s.nz, own ? 0.45 : 0.7, 0.3, WHITE, 0.35, 0.07);
      burst(p.x + s.nx * 0.05, p.y + s.ny * 0.05, p.z + s.nz * 0.05, 14, 3, 3.5, 0.4, HOT, -1e4, s.nx * 3, s.nz * 3);
      chips(p.x, p.y, p.z, 5, 1.6, 2.4, 0.07, s.paint, -1e4, s.nx * 2, s.nz * 2);
    },
    unhook(ev, own, r) { if (r.hy !== undefined) burst(r.hx, r.hy, r.hz, 5, 2, 2, 0.28, HOT, -1e4, r.nx * 1.5, r.nz * 1.5); },
    surf(ev, own, r) { for (let i = 0; i < 12; i++) spray(r, 0, own, 1.5); },
    surfEnd(ev, own, r) { for (let i = 0; i < 8; i++) spray(r, 0, own, 1.3); },
    // Flitschen: zwei Flügel aus Wasser links und rechts, Ring auf dem Wasser. Perfekt in der Farbe der Kette
    skim(ev, own, r) {
      const n = Math.min(ev.v, 12), c = n ? chainColor(n) : FOAM, v = Math.hypot(r.vx, r.vz) || 1, dx = r.vx / v, dz = r.vz / v, y = sea(ev.y), a = own ? 1.3 : 0.2, m = own ? 0.8 : 0.3; // Die Kamera steigt mit 7 m/s, die Flügel müssen mit
      ring(ev.x + dx * a, y + 0.32, ev.z + dz * a, 0, 1, 0, own ? 3.2 : 2.4, 0.5, c, 0.2, 0, r.vx * m, 0, r.vz * m);
      ring(ev.x + dx * a, y + 0.3, ev.z + dz * a, 0, 1, 0, own ? 4.2 : 3.4, 0.7, FOAM, 0.08, 0.08, r.vx * m, 0, r.vz * m);
      for (let i = 0; i < 24; i++) { // h: unten am Flügel langsam, an der Spitze schnell
        const o = i % 2 ? 1 : -1, h = i / 23, w = o * (1.2 + 3.6 * h) * rand(0.85, 1.15), f = own ? 1.02 - 0.12 * h : rand(0.35, 0.9), b = o * (own ? 0.55 + 0.5 * h : 0.4), l = own ? rand(2, 2.7) : a, up = (own ? 3.6 + 3.8 * h : 3 + 4 * h) * rand(0.88, 1.1), s = rand();
        drop(ev.x + dx * l - dz * b, y + 0.15, ev.z + dz * l + dx * b, r.vx * f - dz * w, up, r.vz * f + dx * w, own ? -0.06 - 0.1 * s * s : rand(0.14, 0.32), rand(0.45, 0.65));
        spark(ev.x + dx * l - dz * b, y + 0.2, ev.z + dz * l + dx * b, r.vx * f - dz * w * 1.2, up * 1.12, r.vz * f + dx * w * 1.2, rand(0.35, 0.55), i % 5 ? FOAM : c, y, 0.018, 0, 0.055, 16, own);
      }
      if (own && n) { air.flash.value = 1; air.tint.value.setRGB(c[0], c[1], c[2]); air.power.value = Math.max(air.power.value, 0.26 + n * 0.03); }
    },
    // Ins Wasser gefallen: Säule, Krone, Ringe
    splash(ev, own, r) {
      if (now.value - r.wet < 0.5) return;
      r.wet = now.value;
      const x = ev.x, y = sea(ev.y), z = ev.z;
      for (let i = 0; i < 28; i++) { const a = rand(6.283), q = i < 10 ? rand(0.8) : rand(2, 4.4), cx = Math.cos(a), cz = Math.sin(a); drop(x + cx * 0.3, y + 0.1, z + cz * 0.3, cx * q, i < 10 ? rand(7, 12) : rand(3, 7), cz * q, rand(0.1, 0.28), rand(0.65, 1)); }
      crown(x, y + 0.3, z, 18, 3.2, 8, 0.75, FOAM, 0.022);
      ring(x, y + 0.36, z, 0, 1, 0, 2.6, 0.7, FOAM, 0.3); ring(x, y + 0.34, z, 0, 1, 0, 4.6, 1.1, FOAM, 0.1, 0.14);
    },
    spawn(ev, own) {
      const s = floor(ev);
      ring(ev.x, s.y, ev.z, s.nx, s.ny, s.nz, own ? 3.6 : 1.6, 0.5, WHITE, own ? 0.12 : 0.3);
      if (!own) crown(ev.x, s.y, ev.z, 10, 0.6, 7, 0.45, WHITE, 0.04);
    },
  };

  /* ---------------------------------------------- Spuren, die jeder hinter sich her zieht */
  const seen = new Map(), band = () => ({ i: -1, on: false, x: 0, y: 0, z: 0, t: 0 });
  function track(id) {
    let r = seen.get(id);
    if (!r) seen.set(id, r = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, dust: 0, hot: 0, way: 0, side: 1, look: 0, foot: 'stone', gy: 0, sx: 0, sz: 0, up: 0, col: [0, 0, 0], left: band(), right: band(), mark: band(), hy: undefined,
      s: null, dead: false, fall: 0, fallT: 0, wet: -9, ride: false, n: { x: 0, y: 1, z: 0 } }); // fall: Fallgeschwindigkeit eben noch, ride und n: surft gerade, Normale der Schräge
    return r;
  }
  // Untergrund merken, nicht jedes Bild neu suchen. gy: Boden über den Füßen. sx, sz: so steil steigt er nach x und z
  const due = (r, dt) => { r.look -= dt; if (r.look > 0) return false; r.look = 0.09; return true; };
  function keep(r, s, y) { r.foot = s.foot; r.gy = y; r.sx = s.ny > 0.3 ? -s.nx / s.ny : 0; r.sz = s.ny > 0.3 ? -s.nz / s.ny : 0; r.col[0] = s.dust[0]; r.col[1] = s.dust[1]; r.col[2] = s.dust[2]; }
  function sliding(r, dt, p, v, dx, dz, own) {
    if (due(r, dt)) { look(p.x, p.y + 0.3, p.z, 0, -1, 0, 1.2); keep(r, S, S.on ? S.y - p.y : 0); }
    const metal = r.foot === 'metal', y = p.y + r.gy, k = clamp(v / 14, 0.5, 1.2);
    r.dust += dt * (metal ? 0 : own ? 100 : 44); r.hot += dt * (metal ? own ? 420 : 190 : 0) * k;
    for (; r.dust > 1; r.dust--) {
      const q = rand(dt); // Zeitpunkt irgendwo im Bild, damit nichts klumpt
      if (own) { bow(r, q, y, v, dx, dz, 0.21 * k, r.col); continue; }
      const o = rand(-1, 1), b = q - 0.035; // etwas voraus, weil der Staub erst aufquillt
      puff(p.x - r.vx * b - dz * o * 0.2, y, p.z - r.vz * b + dx * o * 0.2, r.vx * 0.36 - dz * o, rand(0.4, 1.9), r.vz * 0.36 + dx * o, rand(0.45, 0.75) * k, rand(0.36, 0.52), r.col, 3.5, 0.3);
    }
    for (; r.hot > 1; r.hot--) {
      const q = rand(dt);
      if (own) { grind(r, q, y, v, dx, dz); continue; }
      const o = rand(-1, 1), h = rand(1), m = rand(-0.12, 0.42), w = o * o * o * 4.5; // Strahl nach hinten oben, ein paar weit zur Seite
      spark(p.x - r.vx * q - dz * o * 0.18, y + 0.04, p.z - r.vz * q + dx * o * 0.18, r.vx * m - dz * w, 0.6 + 4.6 * h * h, r.vz * m + dx * w, rand(0.2, 0.45), HOT, y, 0.015, 1, 0.065);
    }
    if (metal) ribbon(r.mark, p.x, y + 0.03, p.z, 0.05, 0.2, HOT, 1); else cut(r.mark);
  }
  // An der Wand: bei anderen eine Leuchtspur auf Fußhöhe und bei jedem Schritt ein Ring und Staub
  function running(r, dt, p, v, n, own) {
    // Ich selbst sehe von der Wand nur, was neben der Schulter ist: links an den Fingerspitzen (hand.js legt die Hand an die Wand), rechts
    // muss es über die Waffe. Ist die Wand da schon zu Ende, eben tiefer
    if (due(r, dt)) { r.up = own ? 1.85 : 0.25; while (!look(p.x, p.y + r.up, p.z, -n.x, 0, -n.z, 1.1, 'metal').on && r.up > 0.4) r.up -= 0.35; keep(r, S, 0); }
    // low: Die Wand endet unter der Hand und liegt hinter dem Arm. Dann sprüht es weiter vorn über die Kante
    const dx = r.vx / v, dz = r.vz / v, metal = r.foot === 'metal', low = r.up < 1.2, d = 0.4 * (Math.abs(n.x) + Math.abs(n.z)) - 0.03, a = own ? low ? 1.5 : 0.66 : 0, x = p.x - n.x * d + dx * a, y = p.y + (own ? r.up : 0.08), z = p.z - n.z * d + dz * a;
    r.way += v * dt; r.hot += dt * (metal ? own ? 230 : 42 : 0); r.dust += dt * (own ? metal ? 30 : 90 : 0);
    if (r.way > 1.7 && !own) {
      r.way %= 1.7; r.side = -r.side;
      const h = y + 0.12 + r.side * 0.1;
      ring(x, h, z, n.x, 0, n.z, 0.42, 0.26, WHITE, 0.4);
      for (let i = 0; i < 3; i++) puff(x, h, z, dx * v * 0.12 + n.x * rand(0.5, 1.6) + dx * rand(-1, 1), rand(-0.8, 0.8), dz * v * 0.12 + n.z * rand(0.5, 1.6) + dz * rand(-1, 1), rand(0.24, 0.36), rand(0.35, 0.5), r.col, 4, 0);
      if (metal) burst(x, h, z, 5, 1.4, 2, 0.32, HOT, -1e4, dx * v * 0.35 + n.x * 1.6, dz * v * 0.35 + n.z * 1.6);
    }
    for (; r.dust > 1; r.dust--) { const q = rand(dt), m = v * rand(0.78, 0.96), o = low ? rand(-3, 0.3) : rand(0.1, 0.6); puff(x - r.vx * q, y + rand(-0.06, 0.06), z - r.vz * q, dx * m + n.x * o, low ? rand(1, 2.6) : rand(-1, 1.2), dz * m + n.z * o, -rand(0.05, 0.15), rand(0.22, 0.38), r.col, 0.8, 0); }
    for (; r.hot > 1; r.hot--) {
      const q = rand(dt), h = rand(1), m = v * (own ? 1.04 - 0.22 * h : 0.1 + 0.4 * h), o = !own ? rand(0.3, 1.8) : low ? rand(-4, 0.4) : rand(0.1, 0.7);
      spark(x - r.vx * q, y, z - r.vz * q, dx * m + n.x * o, !own ? rand(-0.5, 2.2) : low ? rand(1.4, 4) : 3 * h * rand(0.5, 1.2) - 0.3, dz * m + n.z * o, rand(0.2, 0.38), HOT, -1e4, own ? 0.0045 : 0.014, 1, 0.045, 16, own);
    }
    if (!own) ribbon(r.mark, x, y, z, 0.045, 0.32, metal ? HOT : r.col, metal ? 1 : 0);
  }
  // Gischt an der Schräge: ein Klumpen Schaum und ein Strahl, die Schräge hinauf und von ihr weg. q = Sekunden seit dem Start
  function spray(r, q, own, k = 1) {
    const n = r.n, l = Math.hypot(n.x, n.z) || 1, v = Math.hypot(r.vx, r.vy, r.vz) || 1, a = own ? rand(1.5, 2.3) : -0.45, d = 0.4 * (Math.abs(n.x) + Math.abs(n.z)) / l; // a: vor mir, bei anderen hinter den Fersen
    // Liegt die Schräge links, zieht meine Hand mit durch die Gischt: ein Teil beginnt an ihren Fingern statt an den Füßen
    const h = own && n.z * r.vx > n.x * r.vz && rand() < 0.4 ? rand(1.15, 1.4) : rand(0.25);
    const ux = -n.x * n.y / l, uy = l, uz = -n.z * n.y / l; // die Schräge hinauf
    const x = r.x - n.x / l * d + r.vx * (a / v - q) + ux * h, y = r.y + 0.05 + r.vy * (a / v - q) + uy * h, z = r.z - n.z / l * d + r.vz * (a / v - q) + uz * h;
    for (let i = 0; i < 2; i++) {
      const g = rand(), s = rand(), f = own ? 0.98 - 0.13 * g : rand(0.1, 0.5), u = (1.2 + 4.3 * g) * k, o = (0.4 + 1.6 * g * rand(0.7, 1.3)) * k, vx = r.vx * f + ux * u + n.x * o, vy = r.vy * f + uy * u + n.y * o, vz = r.vz * f + uz * u + n.z * o;
      if (i) spark(x, y, z, vx, vy + 1, vz, rand(0.25, 0.45), FOAM, -1e4, own ? 0.011 : 0.018, 0, 0.05, 14, own); else drop(x, y, z, vx, vy + 0.6, vz, own ? -0.04 - 0.09 * s * s : rand(0.14, 0.3), rand(0.3, 0.5));
    }
  }
  function surfing(r, dt, p, own) {
    const n = r.n, l = Math.hypot(n.x, n.z) || 1, d = 0.4 * (Math.abs(n.x) + Math.abs(n.z)) / l - 0.03;
    for (r.dust += dt * (own ? 90 : 60); r.dust > 1; r.dust--) spray(r, rand(dt), own);
    ribbon(r.mark, p.x - n.x / l * d, p.y + 0.05, p.z - n.z / l * d, 0.07, 0.4, FOAM);
  }

  /* ------------------------------------------------------------- Meine linke Faust */
  // hand.js streckt sie vom Vorderschaft zum Haken: bei (-0.34, -0.30, -0.5) vor der Kamera und 0,2 m weiter Richtung Anker. Der Weg
  // dorthin und zurück ist dieselbe Feder wie dort. Beim Nachladen bleibt die Hand am Magazin, dann kommt die Kette von unten ins Bild
  const FIST = vec(-0.34, -0.3, -0.5), LOW = vec(-0.3, -0.46, -0.5), REST = [[0.17, -0.11, -0.66], [0.12, -0.11, -0.55], [0.17, -0.17, -0.68], [0.34, -0.27, -0.7], [-0.22, -0.42, -0.2]].map((p) => vec(...p));
  const grab = new Spring(1, 5, 0.88), aim = vec(0, 0, -1), hand = vec(), from = vec(), back = new THREE.Quaternion();
  function fist(dt, camera) {
    const h = me?.s.hook, busy = !!me?.w?.rel, k = Math.tan(camera.fov * 0.00873) / 0.5317; // 0,5317: halbe Bildhöhe der Kamera, mit der die Hand gezeichnet wird (56 Grad)
    grab.to[0] = h && !busy ? 1 : 0; grab.step(dt);
    if (h) { aim.set(h.x, h.y, h.z).sub(eye).applyQuaternion(back.copy(camera.quaternion).invert()).sub(FIST).normalize(); if (aim.z > -0.4) aim.setZ(-0.4).normalize(); }
    if (busy) from.copy(LOW); else { from.copy(REST[me?.slot] ?? REST[0]); from.x *= k; from.y *= k; }
    return hand.copy(FIST).addScaledVector(aim, 0.2).lerp(from, 1 - grab.x[0]).applyQuaternion(camera.quaternion).add(eye);
  }

  let list = [], me = null;
  const api = {
    ropes, wind: true,
    event(ev, own) {
      const r = track(ev.id), v = ev.v, s = r.s;
      if (ev.what === 'surf') { r.ride = true; r.n.x = v.x; r.n.y = v.y; r.n.z = v.z; } else if (ev.what === 'surfEnd') r.ride = false;
      if (Math.abs(ev.x - eye.x) + Math.abs(ev.z - eye.z) > 110) return;
      if (s?.vx !== undefined) { r.vx = s.vx; r.vy = s.vy; r.vz = s.vz; } // das Tempo von jetzt, nicht vom letzten Bild
      act[ev.what]?.(ev, own, r);
    },
    fighters(dt, fs, myId) {
      const water = world()?.water ?? -1e9;
      list = fs; me = null;
      now.value += dt;
      if (seen.size > fs.length + 20) seen.clear();
      for (const f of fs) {
        const r = track(f.id), s = f.s ?? f.view, p = f.view ?? s, own = f.id === myId, y0 = r.y;
        if (own) me = f;
        const moved = Math.abs(p.x - r.x) + Math.abs(p.y - r.y) + Math.abs(p.z - r.z); // 0 = Pause, viel = neu gestartet
        r.s = s; r.x = p.x; r.y = p.y; r.z = p.z; r.vx = p.vx ?? s.vx ?? 0; r.vy = p.vy ?? s.vy ?? 0; r.vz = p.vz ?? s.vz ?? 0;
        if (-r.vy >= r.fall || now.value - r.fallT > 0.05) { r.fall = -r.vy; r.fallT = now.value; } // move.js bremst manchmal schon einen Tick vor der Landung ab, dann fehlt im Ereignis die Wucht
        const near = Math.abs(p.x - eye.x) + Math.abs(p.z - eye.z) < 110, dead = f.alive === false;
        if (near && moved < 6 && y0 > water - 0.15 && p.y <= water - 0.15) act.splash(r, own, r);
        if (near && r.dead && !dead) act.spawn(r, own);
        r.dead = dead;
        const v = Math.hypot(r.vx, r.vz), dx = v > 0.1 ? r.vx / v : 0, dz = v > 0.1 ? r.vz / v : 0;
        if (dead || !moved || moved > 6 || !near) { cut(r.left); cut(r.right); cut(r.mark); if (dead) { r.ride = false; r.fall = 0; } continue; }
        if (r.ride && s.surf > 0) { r.n.x = s.surfX; r.n.y = s.surfY; r.n.z = s.surfZ; }
        if (s.sliding && v > 2) sliding(r, dt, p, v, dx, dz, own);
        else if (s.run && v > 2) running(r, dt, p, v, s.run, own);
        else if (r.ride && !s.ground) surfing(r, dt, p, own);
        else { r.dust = r.hot = r.look = 0; r.way = 1.7; cut(r.mark); }
        if (!own && v > 17) {
          const w = 0.07 * clamp((v - 17) / 3, 0, 1), x = p.x - dx * 0.4, z = p.z - dz * 0.4, h = p.y + (p.h ?? 1.8) * 0.55, life = 0.17; // hinter dem Rücken
          ribbon(r.left, x + dz * 0.34, h, z - dx * 0.34, w, life, WHITE); ribbon(r.right, x - dz * 0.34, h, z + dx * 0.34, w, life, WHITE);
        } else { cut(r.left); cut(r.right); }
      }
    },
    update(dt, camera) {
      eye.copy(camera.position); face.set(0, 0, -1).applyQuaternion(camera.quaternion); // matrixWorld kann noch vom letzten Bild sein
      const v = me?.alive ? me.view : null, sp = v ? Math.hypot(v.vx, v.vy * 0.5, v.vz) : 0;
      air.flash.value = Math.max(0, air.flash.value - dt * 2.8);
      air.power.value += ((sp > 13 ? 0.05 + 0.95 * clamp((sp - 13) / 17, 0, 1) ** 0.9 : 0) - air.power.value) * (1 - Math.exp(-5 * dt));
      if (v) air.vel.value.set(v.vx, v.vy, v.vz); else air.vel.value.set(0, 0, 0);
      if (!api.wind) air.power.value = 0;
      dust.show(now.value); rings.show(now.value); lines.show(now.value, air.power.value > 0.005);
      rope.update(dt, list, me, fist(dt, camera), api.ropes === 'all');
    },
  };
  return api;
}
