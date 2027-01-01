// Schüsse in der Welt: Mündungsfeuer, Leuchtspur, Einschlag, Einschussloch, Hülse.
// Alles Leuchtende (Zacken, Spuren, Ringe, Sterne) ist ein einziges Netz, das sich in der Grafikkarte bewegt: Ein Schuss trägt
// Ort, Richtung und Geburtszeit ein, danach kostet ein Bild nur noch das Weiterstellen der Uhr.
import { THREE, lin, clamp } from '../../../js/lib.js';
import { ROCKET_COLORS } from '../timing.js';
import { airOf } from '../kit.js';

/* ---------------------------------------------------------------- Leuchten */
const SPIKE = 0, TRACER = 1, BEAM = 2, HALO = 3, SPARK = 4, STAR = 5, RING = 6, BURST = 7;
const STRIDE = 20, POSTS = 24; // POSTS: so viele fremde Mündungen dürfen gleichzeitig brennen

// Ein leeres Netz kostet nichts. Ausgeblendet wird es aber erst, wenn es einmal dran war: Dann ist der Shader fertig und der erste Schuss ruckelt nicht
function show(mesh, on) { mesh.visible = on || !mesh.userData.warm; }
function warmUp(mesh) { mesh.onAfterRender = () => { mesh.userData.warm = true; }; return mesh; }

class Lights {
  // Zwei Kreisspeicher in einem Puffer: Kurzes (Zacken, Schein, Ringe) darf Langes (Spuren, Funken, Sterne) nicht überschreiben
  constructor(scene, short = 512, long = 640) {
    const cap = short + long;
    // 3 Reihen längs, 4 Spalten quer: Beide Hälften haben eigene Ecken, damit eine Zacke wie gefaltetes Papier aussieht
    const pos = [], idx = [], g = new THREE.InstancedBufferGeometry();
    for (const row of [0, 1, 2]) for (const [x, half] of [[-1, 0], [0, 0], [0, 1], [1, 1]]) pos.push(x, row, half);
    for (const r of [0, 4]) for (const c of [0, 2]) { const a = r + c; idx.push(a, a + 1, a + 5, a, a + 5, a + 4); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
    this.buf = new THREE.InstancedInterleavedBuffer(new Float32Array(cap * STRIDE).fill(1e6), STRIDE).setUsage(THREE.DynamicDrawUsage);
    ['aPos', 'aDir', 'aDim', 'aCol', 'aKind'].forEach((n, i) => g.setAttribute(n, new THREE.InterleavedBufferAttribute(this.buf, 4, i * 4)));
    g.instanceCount = cap;
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: { now: { value: 0 }, muzzle: { value: new THREE.Vector3() }, post: { value: new Float32Array(POSTS * 3) } }, vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide, transparent: true, depthWrite: false, toneMapped: false,
      // Farbe ist schon mit der Deckkraft malgenommen: Deckung 0 leuchtet nur dazu, 1 malt satt drüber. So bleibt Orange auch vor hellem Beton orange
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 7; this.mesh.name = 'fx-lights';
    this.rings = [{ from: 0, size: short, at: 0, fresh: 0 }, { from: short, size: long, at: 0, fresh: 0 }];
    this.now = 0; this.until = 0;
    scene.add(warmUp(this.mesh));
  }
  // Platz holen und das Gemeinsame eintragen. late: so viele Sekunden später geht es los. Rest: Zahlen 4 bis 6 (Richtung), 8 bis 10, 11, 17 bis 19
  put(kind, x, y, z, life, col, cover, late) {
    const R = this.rings[kind === SPIKE || kind === HALO || kind > STAR ? 0 : 1], d = this.buf.array, p = (R.from + R.at) * STRIDE;
    d[p] = x; d[p + 1] = y; d[p + 2] = z; d[p + 3] = late; d[p + 7] = life;
    d[p + 12] = col[0]; d[p + 13] = col[1]; d[p + 14] = col[2]; d[p + 15] = cover; d[p + 16] = kind; d[p + 17] = 0;
    R.at = (R.at + 1) % R.size; R.fresh = Math.min(R.size, R.fresh + 1);
    return p;
  }
  // own 1 oder true: Ort ab der eigenen Mündung, Achsen der Kamera. So bleibt das Feuer bei 30 m/s und im Rückstoß an der Waffe.
  // Ab 2: Ort ab der Mündung eines anderen, siehe tie(). 0: fest in der Welt.
  // Eigene Leuchtspur: x y z = Einschlag in der Welt, sie spannt sich von der Mündung dorthin. start, v, dist, more nur für Spuren
  add(kind, own, x, y, z, dx, dy, dz, len, wid, life, col, k = 1, cover = 1, start = 0, v = 0, dist = 0, more = 0) {
    const d = this.buf.array, p = this.put(kind, x, y, z, life, col, cover, 0);
    d[p + 4] = dx; d[p + 5] = dy; d[p + 6] = dz; d[p + 8] = len; d[p + 9] = wid; d[p + 10] = start; d[p + 11] = v;
    if (k !== 1) for (let i = 12; i < 15; i++) d[p + i] *= k;
    d[p + 17] = own; d[p + 18] = dist; d[p + 19] = more;
  }
  // Ring zur Kamera: außen col, innen core. Wächst von r0 auf r1 und wird dabei dünn, wid = Breite am Anfang (Anteil)
  ring(x, y, z, r0, r1, wid, life, col, core, cover = 1, late = 0) {
    const d = this.buf.array, p = this.put(RING, x, y, z, life, col, cover, late);
    d[p + 4] = core[0]; d[p + 5] = core[1]; d[p + 6] = core[2]; d[p + 8] = r1; d[p + 9] = r0; d[p + 10] = wid; d[p + 11] = d[p + 18] = d[p + 19] = 0;
  }
  // Sternform zur Kamera: n Zacken, tief = Kehlen (Anteil vom Halbmesser), rough = wie ungleich die Spitzen sind, turn = Drehung 0..1,
  // ink = Breite des Umrisses (0 = keiner). Nach dem ersten Drittel öffnet sie sich von der Mitte her und gibt den Blick frei. at = wie own oben, ab 2
  burst(x, y, z, R, n, tief, life, col, core, rough = 0.35, turn = Math.random(), ink = 0, late = 0, at = 0) {
    const d = this.buf.array, p = this.put(BURST, x, y, z, life, col, 1, late);
    d[p + 4] = core[0]; d[p + 5] = core[1]; d[p + 6] = core[2]; d[p + 8] = R; d[p + 9] = tief; d[p + 10] = n; d[p + 11] = ink; d[p + 17] = at; d[p + 18] = rough; d[p + 19] = turn;
  }
  // Stern im Feuerwerk: Die Luft bremst ihn (drag pro Sekunde), er zieht einen Schweif von tail Sekunden Flugweg
  star(x, y, z, dx, dy, dz, v, drag, grav, tail, wid, life, col, late = 0) {
    const d = this.buf.array, p = this.put(STAR, x, y, z, life, col, 0.95, late);
    d[p + 4] = dx; d[p + 5] = dy; d[p + 6] = dz; d[p + 8] = tail; d[p + 9] = wid; d[p + 10] = grav; d[p + 11] = v; d[p + 18] = drag; d[p + 19] = Math.random();
  }
  update(dt) {
    this.now += dt;
    if (dt > 1) for (const R of this.rings) R.fresh = 0; // Sprung von Sekunden (neue Runde, Wiederholung): Was eben noch kam, gehört nicht mehr dazu
    // Geburt ist erst jetzt: So steht jedes Feuer mindestens ein Bild lang voll da, auch bei 20 Bildern pro Sekunde
    for (const R of this.rings) {
      if (!R.fresh) continue;
      const d = this.buf.array, a = (R.at - R.fresh + R.size) % R.size, n = Math.min(R.fresh, R.size - a);
      for (let i = 0; i < R.fresh; i++) { const p = (R.from + (a + i) % R.size) * STRIDE; d[p + 3] += this.now; this.until = Math.max(this.until, d[p + 3] + d[p + 7]); }
      this.buf.addUpdateRange((R.from + a) * STRIDE, n * STRIDE); if (n < R.fresh) this.buf.addUpdateRange(R.from * STRIDE, (R.fresh - n) * STRIDE); // nur das Neue wandert zur Grafikkarte
      this.buf.needsUpdate = true; R.fresh = 0;
    }
    show(this.mesh, this.now < this.until);
    this.mesh.material.uniforms.now.value = this.now;
  }
}

const VERT = /* glsl */`
  attribute vec4 aPos, aDir, aDim, aCol, aKind; uniform float now; uniform vec3 muzzle, post[${POSTS}];
  varying vec4 vCol; varying vec4 vAt; varying vec4 vMore; varying vec4 vForm;
  void main() {
    float age = now - aPos.w, t = age / aDir.w, row = position.y, kind = aKind.x;
    if (age < 0. || t >= 1.) { gl_Position = vec4(0., 0., 2., 1.); return; }
    vec3 P = aPos.xyz, D = aDir.xyz; float tail = aDim.x;
    if (aKind.y > 1.5) P += post[int(aKind.y - 1.5)]; // Feuer eines anderen: hängt an seiner Mündung
    vCol = aCol; vMore = vec4(t, 0., aKind.zw);
    if (kind > 5.5) {                    // Ring und Sternform: Scheibe zur Kamera
      float R = aDim.x, c = cos(aKind.w * 6.2832), s = sin(aKind.w * 6.2832), u = 1. - t;
      R = kind < 6.5 ? mix(aDim.y, R, 1. - u * u * u) : R * (.84 + .16 * min(1., t * 4.));
      vec2 q = vec2(position.x, row - 1.);
      vForm = vec4(aDir.xyz, aDim.w); vAt = vec4(mat2(c, s, -s, c) * q, aDim.y, kind); vMore.y = aDim.z;
      vec4 C = viewMatrix * vec4(P, 1.); C.xy += q * R; gl_Position = projectionMatrix * C;
      return;
    }
    if (kind > 4.5) {                    // Stern: Luft bremst ihn (dist = Bremse, start = Schwerkraft), der Schweif folgt der Bahn
      float k = aKind.z, f = exp(-k * age), e = (1. - f) / k, g = aDim.z / k;
      tail = min(tail, e / f); P += D * aDim.w * e; P.y -= g * (age - e); D = D * aDim.w * f; D.y -= g * (1. - f);
    } else if (kind > 3.5) {             // Funke: Wurfbahn mit einem Abprall am Boden (dist = Bodenhöhe, start = Schwerkraft)
      float g = aDim.z, hit = (D.y * aDim.w + sqrt(max(0., D.y * D.y * aDim.w * aDim.w + 2. * g * (P.y - aKind.z)))) / g, q = age;
      vec3 v = D * aDim.w;
      if (age > hit) { P += v * hit; P.y = aKind.z; v = vec3(v.x * .6, .5 * (g * hit - v.y), v.z * .6); q -= hit; }
      P += v * q; P.y -= .5 * g * q * q; v.y -= g * q; D = v;
    }
    bool mine = aKind.y > .5 && aKind.y < 1.5, line = kind > .5 && kind < 1.5; float far = aKind.z, fat = 1.;
    if (!mine || line) P = (viewMatrix * vec4(P, 1.)).xyz;
    if (!mine) D = mat3(viewMatrix) * D; else if (line) { D = P - muzzle; far = length(D); D /= far; P = muzzle; } else P += muzzle;
    float a, b, s = row * .5, at = -1., w = aDim.y;
    if (kind < .5) {                     // Zacke: steht sofort voll da, löst sich dann von der Mitte und wird schmal
      a = aDim.x * (aDim.z + .75 * t * t); b = aDim.x * (1. + .18 * t); s = row == 1. ? .27 : s;
      w *= row == 1. ? 1. - t * t : 0.;
    } else if (line) {                   // Leuchtspur: fliegt, hinten spitz, wird zum Einschlag hin dünner. Eigene: more hält das Ende kurz an der Mündung
      a = min(aDim.z + aDim.w * age * age / (age + (mine ? aKind.w : 0.) + 1e-5), far); b = min(aDim.z + aDim.x + aDim.w * age, far); s = row == 1. ? .8 : s;
      if (mine && row == 1.) at = .1;    // von hinten gesehen drängt sich alles Ferne auf ein paar Pixel: Breite und Licht nach vorn holen
      w *= (row == 0. ? .2 : row == 1. ? 1. : .5) * mix(1., .45, a / far); if (!mine) fat = max(1., aKind.w);
    } else if (kind < 2.5) {             // stehende Linie. Eigene zieht sich mit v zum Ziel zurück, fremde (v < 0) zum Schützen: Was zuletzt leuchtet, ist seine Mündung
      a = min(aDim.z + max(aDim.w, 0.) * age, far); b = aDim.w < 0. ? max(a, far * (1. - t * t)) : far; w *= 1. - .5 * t; fat = max(1., aDim.x);
    } else if (kind > 4.5) { a = -max(tail, w * 3. / max(length(D), .01)); b = 0.; s = row == 1. ? .7 : s; w *= (row == 0. ? .1 : row == 1. ? 1. : .5) * (1. - t * t); }
    else { a = -aDim.x; b = 0.; s = row == 1. ? .75 : s; w *= (row == 0. ? .1 : row == 1. ? 1. : .4) * (1. - t * t); }
    bool thin = kind > .5 && (kind < 2.5 || kind > 3.5);
    if (thin) { float n = (-.05 - P.z) / (D.z < 0. ? min(D.z, -1e-4) : max(D.z, 1e-4)); if (D.z < 0.) { a = max(a, n); b = max(b, n); } else { a = min(a, n); b = min(b, n); } } // nichts hinter dem Auge
    float q = mix(a, b, at < 0. ? s : at);
    vec3 C = P + D * q;
    if (kind > 2.5 && kind < 3.5) C = P + vec3(position.x, row - 1., 0.) * aDim.y; // Schein: Scheibe zur Kamera
    else {
      if (thin) { float px = max(.05, -C.z) / (projectionMatrix[1][1] * 360.) * fat; w = kind > 4.5 ? max(w, px * 1.6) : clamp(w, px * .9, px * 2.4); } // nie dünner als ein Pixel, eine Linie nie ein Balken
      C += normalize(cross(D, C) + vec3(1e-5, 0., 0.)) * position.x * w;
    }
    gl_Position = projectionMatrix * vec4(C, 1.);
    if (mine && !line) gl_Position.z = -gl_Position.w * .98; // Eigenes Feuer verschwindet nicht in der Wand vor der Nase
    float W = thin ? gl_Position.w : 1.; // Linien sind im Bild gleich breit, also quer auch im Bild rechnen und nicht im Raum, sonst rutscht der Kern an den Rand
    vAt = vec4(position.x * W, s, position.z, kind); vForm = vec4(W); vMore.y = kind > 1.5 && kind < 2.5 ? q : row - 1.;
  }`;

const FRAG = /* glsl */`
  varying vec4 vCol; varying vec4 vAt; varying vec4 vMore; varying vec4 vForm;
  float hash(float n) { return fract(sin(n * 91.7) * 4375.5); }
  // Abstand zum Rand eines Sterns mit n geraden Zacken, innen positiv. tief = Halbmesser der Kehlen, die Spitzen sind bis rough kürzer als 1
  float spiky(vec2 u, float n, float tief, float rough) {
    float h = 3.14159 / n, q = atan(u.y, u.x + 1e-6) / (2. * h), i = floor(q + .5), f = abs(q - i) * 2. * h, R = 1. - rough * hash(mod(i + n, n) + floor(vMore.w * 8. + .5));
    vec2 V = tief * vec2(cos(h), sin(h));
    return dot(vec2(R, 0.) - length(u) * vec2(cos(f), sin(f)), normalize(vec2(V.y, R - V.x)));
  }
  void main() {
    vec3 c = vCol.rgb; float a = 1., x = abs(vAt.x / vForm.x), t = vMore.x, kind = vAt.w;
    if (kind > 6.5) {                    // Sternform: kräftiger Rand, heller Kern, dazu auf Wunsch ein Umriss wie im Comic
      vec2 u = vAt.xy; float n = floor(vMore.y + .5), k = vAt.z, ro = vMore.z, ink = vForm.w, q = clamp((t - .28) / .68, 0., 1.), o = q * (2. - q) * 1.04 + 1e-3;
      float d = spiky(u, n, k, ro), px = fwidth(d) + 1e-4, hole = spiky(u / o, n, k, ro) * o;
      a = clamp(d / px + .5, 0., 1.) * clamp(.5 - hole / px, 0., 1.);
      if (ink > 0.) c = mix(c, vec3(1., .56, .03), clamp(spiky(u * 1.38, n, k, ro) / px + .5, 0., 1.));
      c = mix(c, vForm.rgb, clamp(spiky(u * (ink > 0. ? 2.3 : 1.75), n, min(k * 1.25, .9), ro) / px + .5, 0., 1.));
      if (ink > 0.) c = mix(c, vec3(.012, .016, .035), clamp((ink - min(d, ink * (1. - .7 * o) - hole)) / px + .5, 0., 1.));
    } else if (kind > 5.5) {             // Ring: außen Farbe, innen weiß, wird dünner
      float r = length(vAt.xy), px = fwidth(r), w = max(vMore.y * (1. - t) * (1. - t), px * 1.6);
      a = clamp((1. - r) / px, 0., 1.) * clamp((r - 1. + w) / px + .5, 0., 1.) * (1. - t * t * t);
      c = mix(c, vForm.rgb, smoothstep(1. - w * .3, 1. - w * .6, r) * (1. - .6 * t) * clamp(w / px * .2 - .3, 0., 1.)); // ein dünner Ring zeigt nur noch seine Farbe
    } else if (kind < .5) c = mix(c * mix(1.18, .74, step(.5, vAt.z)), c * vec3(1.5, 1.7, 2.2), smoothstep(.45, 0., vAt.y) * .55);
    else if (kind > 1.5 && kind < 2.5) { // Linie: farbiger Rand, weißer Kern, zerfällt in Striche (more < 0: bleibt ganz, verblasst nur)
      float h = vMore.w < 0. ? 2. : hash(floor(vMore.y / .55 + vMore.w * 50.));
      a = smoothstep(1., .75, x) * step(t, .1 + .45 * h + .6 * (1. - vAt.y)) * (1. - t * t) * (vMore.w < 0. ? 1. - .6 * vAt.y : 1.); // am Schützen hält sie am längsten
      c = mix(c, vec3(1., .97, .92), smoothstep(.45, .15, x) * clamp(2.2 - fwidth(vAt.x / vForm.x) * 4.5, 0., 1.)); // dünn zeigt sie nur ihre Farbe, sonst flackert der Kern wie gestrichelt
    } else if (kind > 2.5 && kind < 3.5) { a = max(0., 1. - length(vec2(vAt.x, vMore.y))); a *= a * (1. - t); }
    else {                               // Spur, Funke, Stern: heller Kern, farbiger Rand, hinten weich
      float mid = smoothstep(.65, .15, x) * smoothstep(.2, .9, vAt.y);
      a = smoothstep(1., .4, x) * smoothstep(0., .7, vAt.y);
      if (kind > 4.5) { c = mix(c, vec3(1., .96, .86), mid * (.85 * exp(-t * 7.) + .1)); if (t > .6) a *= step(.45, hash(floor(t * 22. + vMore.w * 37.))); } // am Ende funkelt er
      else { if (kind > 3.5) c = mix(c, vec3(.9, .12, .01), t * t); c = mix(c, c * vec3(1.25, 2.3, 4.) + .04, mid); }
    }
    gl_FragColor = vec4(c, a);
    #include <colorspace_fragment>
    gl_FragColor.rgb = min(gl_FragColor.rgb, 1.) * a; gl_FragColor.a = a * vCol.a;
  }`;

// Was guns.js und body.js teilen: ein Netz für alles Leuchtende und woher der letzte Schuss jedes Kämpfers kam
const shared = new WeakMap();
export function common(scene) { if (!shared.has(scene)) shared.set(scene, { lights: new Lights(scene), shots: new Map() }); return shared.get(scene); }

/* ------------------------------------------------------- Löcher und Hülsen */
const TAU = Math.PI * 2, RAD = Math.PI / 180;

// Einschusslöcher: kleiner Krater, dunkle Mitte, aufgeworfener Rand in der Farbe des Untergrunds. Der älteste macht Platz.
function createHoles(scene, cap = 160) {
  const n = 7, pos = [], nor = [], col = [], J = [0.92, 1.12, 0.84, 1.04, 1.18, 0.86, 1.02];
  const at = (i, r, z) => { const a = i / n * TAU, q = r * J[i % n]; return [Math.cos(a) * q, Math.sin(a) * q, z]; };
  const tri = (a, b, c, k, lean, m) => { for (const p of [a, b, c]) { pos.push(...p); const t = (m + 0.5) / n * TAU; nor.push(Math.cos(t) * lean, Math.sin(t) * lean, 1); col.push(k, k, k); } };
  for (let i = 0; i < n; i++) {
    const a = at(i, 0.55, 0.1), b = at(i + 1, 0.55, 0.1), c = at(i + 1, 1, 0), d = at(i, 1, 0), k = i % 2 ? 1.12 : 0.9;
    tri(a, d, c, k, 0.8, i); tri(a, c, b, k, 0.8, i); tri([0, 0, 0.02], a, b, i % 3 ? 0.05 : 0.11, 0, i);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const mesh = new THREE.InstancedMesh(g, new THREE.MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }), cap);
  mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.instanceMatrix.array.fill(0);
  mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.count = 0; mesh.name = 'fx-holes';
  scene.add(warmUp(mesh));
  const M = mesh.instanceMatrix.array, base = new Float32Array(cap * 9), die = new Float32Array(cap);
  let next = 0, now = 0;
  const scale = (i, k) => { for (let c = 0; c < 3; c++) for (let q = 0; q < 3; q++) M[i * 16 + c * 4 + q] = base[i * 9 + c * 3 + q] * k; mesh.instanceMatrix.needsUpdate = true; };
  return {
    mesh,
    // U, V, N = Achsen der Fläche, u und v = Halbmesser in Metern
    add(x, y, z, U, V, N, turn, u, v, c) {
      const i = next, p = i * 9, m = i * 16, co = Math.cos(turn), si = Math.sin(turn);
      next = (next + 1) % cap; mesh.count = Math.max(mesh.count, i + 1);
      base[p] = (U.x * co + V.x * si) * u; base[p + 1] = (U.y * co + V.y * si) * u; base[p + 2] = (U.z * co + V.z * si) * u;
      base[p + 3] = (V.x * co - U.x * si) * v; base[p + 4] = (V.y * co - U.y * si) * v; base[p + 5] = (V.z * co - U.z * si) * v;
      base[p + 6] = N.x * u; base[p + 7] = N.y * u; base[p + 8] = N.z * u;
      M[m + 12] = x + N.x * 0.003; M[m + 13] = y + N.y * 0.003; M[m + 14] = z + N.z * 0.003; M[m + 15] = 1;
      mesh.instanceColor.setXYZ(i, c[0], c[1], c[2]); mesh.instanceColor.needsUpdate = true;
      die[i] = now + 8 + Math.random() * 4;
      for (let q = 1; q < 9; q++) { const o = (i + q) % cap; if (die[o]) die[o] = Math.min(die[o], now + q * 0.08); } // die nächsten gehen schon mal
      scale(i, 1);
    },
    update(dt) {
      now += dt; show(mesh, mesh.count > 0);
      for (let i = 0; i < mesh.count; i++) {
        if (!die[i]) continue;
        const left = die[i] - now;
        if (left <= 0) { die[i] = 0; scale(i, 0); } else if (left < 0.4) scale(i, left / 0.4);
      }
    },
    clear() { die.fill(0); M.fill(0); mesh.count = next = 0; },
  };
}

// Hülsen: Messing und rote Schrotpatrone stecken in einer Geometrie (zweite Form in pos2/col2), so bleibt es ein Netz.
// Eigene fliegen zuerst im Bild statt in der Welt: immer derselbe flache Bogen unten rechts hinaus, egal wie schnell man springt
// oder sich dreht. So ziehen sie nie durch den Himmel, wo die Gegner sind. Draußen fallen sie dann in der Welt zu Boden.
const BRASS = [[-0.5, 0], [-0.5, 0.5], [-0.42, 0.5], [-0.36, 0.45], [0.2, 0.43], [0.3, 0.29], [0.5, 0.29], [0.4, 0]];
const SHELL = [[-0.5, 0], [-0.5, 0.5], [-0.42, 0.5], [-0.4, 0.47], [-0.14, 0.47], [-0.14, 0.44], [0.5, 0.43], [0.42, 0]];
const F = 18; // Zahlen pro Hülse: x y z vx vy vz, Gier, Nick, deren Tempo, Boden, Länge, Dicke, Alter, Sprünge, slot, im Bild, Dauer
function createCasings(scene, world, rand, landed, cap = 128) {
  const n = 7, geo = new THREE.BufferGeometry(), brass = lin(0xe0ad45), red = lin(0xd8321f), dark = [0.03, 0.025, 0.02];
  for (const [rows, a, b] of [[BRASS, 'position', 'color'], [SHELL, 'pos2', 'col2']]) {
    const pos = [], col = [], pt = ([z, r], i) => [Math.cos(i / n * TAU) * r, Math.sin(i / n * TAU) * r, z];
    for (let k = 0; k < 7; k++) for (let i = 0; i < n; i++) {
      const A = pt(rows[k], i), B = pt(rows[k], i + 1), D = pt(rows[k + 1], i), E = pt(rows[k + 1], i + 1), c = k === 6 ? dark : rows === SHELL && k > 3 ? red : brass;
      for (const t of k ? k < 6 ? [A, B, E, A, E, D] : [A, B, D] : [A, E, D]) { pos.push(...t); col.push(...c); }
    }
    geo.setAttribute(a, new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute(b, new THREE.Float32BufferAttribute(col, 3));
  }
  const kind = new THREE.InstancedBufferAttribute(new Float32Array(cap), 1).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('aShell', kind);
  const mat = new THREE.MeshPhongMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide, specular: 0x8a6a3a, shininess: 24 });
  mat.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 pos2, col2; attribute float aShell;')
      .replace('#include <begin_vertex>', 'vec3 transformed = mix(position, pos2, aShell);').replace('#include <color_vertex>', 'vColor = mix(color, col2, aShell);');
  };
  const mesh = new THREE.InstancedMesh(geo, mat, cap), M = mesh.instanceMatrix.array, d = new Float32Array(cap * F);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.count = 0; mesh.name = 'fx-casings';
  scene.add(warmUp(mesh));
  const T = new THREE.Vector3(), inv = new THREE.Matrix4();
  let live = 0, next = 0;
  const drop = (p, x, y, z, vx, vy, vz) => { // ab hier fällt sie in der Welt. Boden dort suchen, wo sie ungefähr landet
    d[p] = x; d[p + 1] = y; d[p + 2] = z; d[p + 3] = vx; d[p + 4] = vy; d[p + 5] = vz; d[p + 16] = 0;
    const H = world()?.ray(x + vx * 0.3, y + 0.05, z + vz * 0.3, 0, -1, 0, 40);
    d[p + 10] = H?.brush ? y + 0.05 - H.t : -1e9;
  };
  return {
    mesh,
    // Mit cam ist es eine eigene: Ort in halben Bildhöhen, Tiefe in Metern
    add(pos, vel, slot, life, cam, big = 1) {
      let i = live; if (i >= cap) { i = next; next = (next + 1) % cap; } else live++;
      const p = i * F, shell = slot === 1;
      d[p + 6] = rand(TAU); d[p + 7] = rand(-0.5, 0.5); d[p + 8] = rand(-9, 9); d[p + 9] = rand(14, 26) * (Math.random() < 0.5 ? -1 : 1);
      d[p + 11] = (shell ? 0.066 : slot === 2 ? 0.074 : 0.052) * big; d[p + 12] = (shell ? 0.024 : slot === 2 ? 0.018 : 0.0155) * big;
      d[p + 13] = d[p + 14] = 0; d[p + 15] = slot; d[p + 17] = life; kind.array[i] = shell ? 1 : 0; kind.needsUpdate = true;
      if (!cam) { drop(p, pos.x, pos.y, pos.z, vel.x, vel.y, vel.z); return; }
      T.copy(pos).applyMatrix4(inv.copy(cam.matrixWorld).invert());
      const h = Math.tan(cam.fov * RAD / 2) * Math.max(0.05, -T.z), Y = clamp(T.y / h, -1.05, -0.2);
      const rise = Y < -0.9 ? 0.3 : clamp(-0.18 - Y, 0.03, 0.2); // beim Zielen liegt der Auswurf unter dem Bildrand: nur kurz in die Ecke springen
      d[p] = Math.max(0.2, T.x / h); d[p + 1] = Y; d[p + 2] = Math.max(0.42, -T.z);
      d[p + 3] = (slot ? 3.6 : 5.2) * rand(0.88, 1.12); d[p + 4] = Math.sqrt(52 * rise * rand(0.7, 1.1)); d[p + 5] = 0.9; d[p + 16] = 1;
    },
    // drift = Tempo der Kamera
    update(dt, cam, drift) {
      show(mesh, live > 0);
      if (!live && !mesh.count) return;
      const h = cam ? Math.tan(cam.fov * RAD / 2) : 1, e = cam?.matrixWorld.elements;
      for (let i = 0; i < live; i++) {
        const p = i * F, m = i * 16, age = d[p + 13] += dt, life = d[p + 17];
        if (age > life || (d[p + 1] < -40 && !d[p + 16])) {
          const q = --live * F;
          if (q !== p) { d.copyWithin(p, q, q + F); kind.array[i] = kind.array[live]; kind.needsUpdate = true; }
          i--; continue;
        }
        const lie = d[p + 10] + d[p + 12] * 0.5, seen = d[p + 16];
        if (d[p + 14] < 3) {
          d[p + 4] -= (seen ? 26 : 22) * dt;
          d[p] += d[p + 3] * dt; d[p + 1] += d[p + 4] * dt; d[p + 2] += d[p + 5] * dt; d[p + 6] += d[p + 8] * dt; d[p + 7] += d[p + 9] * dt;
          if (seen) {
            const w = h * d[p + 2]; T.set(d[p] * w, d[p + 1] * w, -d[p + 2]).applyMatrix4(cam.matrixWorld);
            if (d[p] > cam.aspect + 0.15 || d[p + 1] < -1.2 || age > 0.6) drop(p, T.x, T.y, T.z, drift.x + e[0] * 1.8, drift.y, drift.z + e[2] * 1.8);
          } else if (d[p + 1] < lie && d[p + 4] < 0) {
            if (++d[p + 14] === 1) landed(d[p + 15], d[p], lie, d[p + 2]);
            d[p + 1] = lie; d[p + 4] *= -0.33; d[p + 3] *= 0.55; d[p + 5] *= 0.55; d[p + 8] = rand(-12, 12); d[p + 9] *= -0.6;
            if (d[p + 4] < 0.9) d[p + 14] = 3;
          }
        } else {                          // ausrollen und flach hinlegen
          const flat = Math.round(d[p + 7] / Math.PI) * Math.PI, k = 1 - Math.exp(-22 * dt), roll = Math.exp(-7 * dt);
          d[p + 7] += (flat - d[p + 7]) * k; d[p + 1] += (lie - d[p + 1]) * k; d[p + 6] += d[p + 8] * dt;
          d[p + 3] *= roll; d[p + 5] *= roll; d[p + 8] *= roll; d[p] += d[p + 3] * dt; d[p + 2] += d[p + 5] * dt;
        }
        if (!d[p + 16]) T.set(d[p], d[p + 1], d[p + 2]);
        const s = (seen ? d[p + 15] ? 0.7 : 0.55 : 1) * Math.min(1, (life - age) / 0.3), w = d[p + 12] * s, l = d[p + 11] * s; // im Bild kleiner: So nah vor dem Auge wirkt sie sonst riesig
        const sy = Math.sin(d[p + 6]), cy = Math.cos(d[p + 6]), sp = Math.sin(d[p + 7]), cp = Math.cos(d[p + 7]);
        M[m] = cy * w; M[m + 1] = 0; M[m + 2] = -sy * w; M[m + 4] = sy * sp * w; M[m + 5] = cp * w; M[m + 6] = cy * sp * w;
        M[m + 8] = sy * cp * l; M[m + 9] = -sp * l; M[m + 10] = cy * cp * l; M[m + 12] = T.x; M[m + 13] = T.y; M[m + 14] = T.z; M[m + 15] = 1;
      }
      mesh.count = live; mesh.instanceMatrix.needsUpdate = true;
    },
    clear() { live = mesh.count = 0; },
  };
}

/* --------------------------------------------------------- Farben und Maße */
const WHITE = [1, 1, 1], HOT = lin(0xfffbe6), GOLD = lin(0xffcb3d), FIRE = lin(0xff8a1e), EMBER = lin(0xf2560f), ICE = lin(0xdff1ff), FROST = lin(0x86c4ff), BLUE = lin(0x2a7dff), ALARM = lin(0xff2d12);
const ROCKET = ROCKET_COLORS.map(lin), SMOKE = [0.58, 0.57, 0.54], DUST = [0.66, 0.61, 0.54], PALE = [0.92, 0.66, 0.34], BARK = [0.2, 0.1, 0.045]; // helles und dunkles Holz
// Was wegfliegt, wenn die Karte keine Farbe verrät, und der Rand des Lochs
const GROUND = {
  stone: { col: lin(0xb4b1a8), rim: [0.62, 0.58, 0.52] }, metal: { col: lin(0x8b98a1), rim: [0.62, 0.65, 0.68] },
  wood: { col: lin(0xb9854f), rim: [0.74, 0.47, 0.22] }, sand: { col: lin(0xe0bd7c), rim: [0.52, 0.36, 0.17] },
};
// Mündungsfeuer je Waffe: n Zacken, Neigung zur Laufachse in Grad, Stich nach vorn, Größe eigen (halbe Bildhöhen) und fremd (m),
// out = wie weit es vor dem Lauf steht (Anteil der Größe), sonst verdeckt die eigene Waffe den Kern
const FLASH = [
  { n: 5, lean: [56, 80], stab: 1.5, own: 0.21, out: 0.36, far: 0.36, wide: 0.17, life: 0.042, sparks: 0, smoke: 3 },
  { n: 9, lean: [20, 66], stab: 1.35, own: 0.34, out: 0.45, far: 0.62, wide: 0.15, life: 0.055, sparks: 14, smoke: 6 },
  { n: 4, lean: [40, 60], stab: 2.6, own: 0.24, out: 0.25, far: 0.5, wide: 0.13, life: 0.058, sparks: 4, smoke: 5, brake: true },
  { n: 8, lean: [48, 84], stab: 1.1, own: 0.29, out: 0.55, far: 0.55, wide: 0.17, life: 0.06, sparks: 16, smoke: 5 },
];
const POWER = [1.15, 2.4, 2.4, 2.2], FLARE = [1, 0.6, 0.26]; // so hell beleuchtet das Mündungsfeuer nachts die Umgebung, und in welcher Farbe. Dauerfeuer glimmt nach, statt zu flackern
const LONG = [3.2, 1.4, 6, 3.2]; // Länge der Leuchtspur in m
// Wucht des Einschlags und Halbmesser des Lochs je Waffe
const FORCE = [1, 0.42, 1.8, 0, 2.2], HOLE = [0.06, 0.045, 0.085, 0, 0.07];

export function createGunFx({ scene, P, world, rand }) {
  const air = airOf(scene), { lights: L, shots } = common(scene), holes = createHoles(scene), casings = createCasings(scene, world, rand, (...a) => fx.onLand?.(...a));
  let cam = null, W0 = null, lens = 1, burn = 0, fall = 0; // lens: Zielfernrohr holt heran. burn: so lange brennt das eigene Feuer. fall: gemessene Fallbeschleunigung der Kamera
  const mouth = L.mesh.material.uniforms.muzzle.value;
  const eye = new THREE.Vector3(), old = new THREE.Vector3(), camV = new THREE.Vector3(), inv = new THREE.Matrix4();
  const U = new THREE.Vector3(), V = new THREE.Vector3(), W = new THREE.Vector3(), O = new THREE.Vector3(), I = new THREE.Vector3(), Q = new THREE.Vector3();

  // Teilchen-Vorlagen: werden vor jedem Wurf umgefärbt und wiederverwendet, damit ein Schuss keinen Müll macht
  const chip = { grav: 16, size: 0, end: 0, life: 0, spin: 0, rot: 0, floor: -1e9, sx: 1, sy: 1, sz: 1, r: 0, g: 0, b: 0 };
  const puff = { delay: 0, size: 0, end: 0, life: 0, drag: 5, grav: -0.6, pop: 0.06, rot: 0, r: 0, g: 0, b: 0, hot: 0 };
  const tones = new Map(), toneOf = (hex) => { let c = tones.get(hex); if (!c) tones.set(hex, c = lin(hex)); return c; }; // Kartenfarben nur einmal umrechnen
  const tint = [0, 0, 0], mix = (a, b, t) => { for (let i = 0; i < 3; i++) tint[i] = a[i] + (b[i] - a[i]) * t; };
  const paint = (o, c, k = 1) => { o.r = c[0] * k; o.g = c[1] * k; o.b = c[2] * k; return o; };

  // Achsen quer zu W: U waagerecht, V nach oben
  const basis = () => { U.set(W.z, 0, -W.x); if (U.lengthSq() < 1e-4) U.set(1, 0, 0); U.normalize(); V.crossVectors(W, U); };
  let lead = 0, hollow = 0, pace = 1, open = 1; // Vorsprung in s, freie Mitte 0..1, Tempo, Öffnung
  // n Teilchen von O aus entlang W werfen, die schnellen sind die kleinen. wide 0 = Strahl, 1 = halber rechter Winkel
  function spray(kind, o, n, v0, v1, wide, s0, s1, l0, l1) {
    for (let i = 0; i < n; i++) {
      const a = rand(TAU), q = (hollow + (1 - hollow) * Math.sqrt(Math.random())) * wide * open, c = Math.cos(a) * q, s = Math.sin(a) * q, t = Math.random(), v = (v0 + (v1 - v0) * t) * pace;
      o.vx = (W.x + U.x * c + V.x * s) * v; o.vy = (W.y + U.y * c + V.y * s) * v; o.vz = (W.z + U.z * c + V.z * s) * v;
      o.x = O.x + o.vx * lead; o.y = O.y + o.vy * lead; o.z = O.z + o.vz * lead; // startet schon aufgefächert, nicht als Kugel
      o.size = s1 + (s0 - s1) * t; o.life = rand(l0, l1); o.rot = rand(TAU);
      if (kind === 'chip') o.spin = rand(8, 20) * (i % 2 ? 1 : -1);
      P[kind](o);
    }
  }
  // Glühende Späne: fliegen, fallen und hüpfen in der Grafikkarte
  function sparks(n, v0, v1, wide, g, floor) {
    for (let i = 0; i < n; i++) {
      const a = rand(TAU), q = Math.sqrt(Math.random()) * wide, c = Math.cos(a) * q, s = Math.sin(a) * q, v = rand(v0, v1);
      Q.set(W.x + U.x * c + V.x * s, W.y + U.y * c + V.y * s + 0.15, W.z + U.z * c + V.z * s).normalize();
      L.add(SPARK, false, O.x, O.y, O.z, Q.x, Q.y, Q.z, 0.013 + 0.007 * g, 0.0095 * g, rand(0.22, 0.55), GOLD, 1, 0.95, 15, v, Math.max(floor + 0.01, O.y - 60));
    }
  }
  const some = (n) => Math.floor(n + Math.random()); // 0,6 -> mal 0, mal 1

  // Feuer und Mündungslicht anderer laufen mit ihrer Waffe mit, solange sie leuchten. Jeder Schütze bekommt dafür einen Platz in post, und das
  // Netz kennt nur den Abstand dazu. Gibt die Nummer für L.add und L.burst, 0 = bleibt stehen (keine Figur, gerade gestorben, alles belegt)
  const ties = Array.from({ length: POSTS }, () => ({ f: null, life: 0, until: 0 })), post = L.mesh.material.uniforms.post.value;
  const lit = { at: 0, x: 0, y: 0, z: 0 }; // an welcher Mündung das Nachtlicht gerade hängt und wo es zuletzt stand
  function tie(f, life) {
    const m = f?.alive ? f.muzzle : null;
    if (!m || !Number.isFinite(m.x + m.y + m.z)) return 0;
    let i = -1; for (let k = 0; k < POSTS; k++) { if (ties[k].f === f) { i = k; break; } if (i < 0 && !ties[k].f) i = k; }
    if (i < 0) return 0;
    const a = ties[i]; a.f = f; a.life = Math.max(a.life, life); post[i * 3] = m.x; post[i * 3 + 1] = m.y; post[i * 3 + 2] = m.z;
    return i + 2;
  }
  // Das Licht um so viel mitnehmen. Hat es inzwischen ein Knall oder ein anderer Schuss, ist es nicht mehr unseres
  function carry(x, y, z) {
    const p = air.light.position;
    if (p.x !== lit.x || p.y !== lit.y || p.z !== lit.z) { lit.at = 0; return; }
    lit.x = p.x += x; lit.y = p.y += y; lit.z = p.z += z;
  }
  function follow() {
    for (let i = 0; i < POSTS; i++) {
      const a = ties[i], o = i * 3; if (!a.f) continue;
      if (a.life) { a.until = Math.max(a.until, L.now + a.life + 0.02); a.life = 0; } else if (L.now > a.until) { a.f = null; continue; }
      const m = a.f.alive ? a.f.muzzle : null; if (!m) continue;
      const x = m.x - post[o], y = m.y - post[o + 1], z = m.z - post[o + 2];
      if (!(x * x + y * y + z * z < 36)) continue; // so weit springt nur, wer neu einsteigt
      if (lit.at === i + 2) carry(x, y, z);
      post[o] = m.x; post[o + 1] = m.y; post[o + 2] = m.z;
    }
  }

  function arm(own, a, lean, len, wid, life, col, cover = 0.92) {
    const s = Math.sin(lean), c = Math.cos(lean), x = Math.cos(a) * s, y = Math.sin(a) * s;
    L.add(SPIKE, own, O.x, O.y, O.z, W.x * c + U.x * x + V.x * y, W.y * c + U.y * x + V.y * y, W.z * c + U.z * x + V.z * y, len, wid, life, col, 1, cover);
  }

  // Blitz beim Aufprall: ungleich lange Nadeln quer zu W um einen kleinen hellen Kern
  function star(n, R, life, col, core, k, wide) {
    const a = rand(TAU), m = k < 0.5 ? 3 : 4; // Schrotkugeln kommen zu zehnt, da reicht weniger
    n -= (4 - m) * 2;
    for (let i = 0; i < n; i++) arm(false, a + (i + rand(-0.3, 0.3)) * TAU / n, rand(60, 86) * RAD, R * (i % 2 ? rand(0.4, 0.7) : rand(0.9, 1.4)), R * wide, life, col);
    for (let i = 0; i < m; i++) arm(false, a + 0.5 + i * TAU / m, 80 * RAD, R * 0.34, R * 0.17, life, core, 1);
  }

  // Rauchwölkchen: ein paar Bälle, die zusammenbleiben, nach oben ziehen und schrumpfen
  function cloud(n, size, v, add, life) {
    const late = 0.035; // erst der Blitz, dann der Rauch. Solange er wartet, fährt der Startpunkt mit
    puff.drag = add ? 0 : 3; puff.grav = add && fall > 14 ? 24 : -1.2; puff.delay = late; puff.hot = 0.5; paint(puff, SMOKE, rand(0.85, 1.15)); // im Sprung fällt eigener Rauch mit, sonst stünde er gleich am Himmel
    const ax = add?.x ?? 0, ay = add?.y ?? 0, az = add?.z ?? 0, x = O.x + ax * late, y = O.y + ay * late, z = O.z + az * late;
    const vx = W.x * v + rand(-0.2, 0.2) + ax, vy = W.y * v + rand(0, 0.3) + ay, vz = W.z * v + rand(-0.2, 0.2) + az;
    for (let i = 0; i < n; i++) {
      puff.size = size * (i ? rand(0.5, 0.85) : 1); puff.life = life * rand(0.7, 1.1); puff.rot = rand(TAU);
      puff.x = x + rand(-0.5, 0.5) * size; puff.y = y + rand(-0.4, 0.5) * size; puff.z = z + rand(-0.5, 0.5) * size;
      puff.vx = vx + rand(-1.5, 1.5) * size; puff.vy = vy + rand(-1, 2) * size; puff.vz = vz + rand(-1.5, 1.5) * size;
      P.puff(puff);
    }
    puff.delay = puff.hot = 0;
  }

  /* ---------------------------------------------------------- Mündungsfeuer */
  // Fern reicht eine Sternform. Sie wird im Bild nie kleiner als ein paar Pixel, und größer, wenn der Schuss mir gilt (hot): Dort steht der Schütze
  function distant(ev, from, dir, far, hot, at) {
    const S = FLASH[ev.slot], R = Math.max(S.far * rand(0.85, 1.15), far * lens * (hot ? 0.045 : 0.028));
    if (at) O.set(0, 0, 0); else O.copy(from);
    O.addScaledVector(dir, 0.2); L.burst(O.x, O.y, O.z, R, S.n > 6 ? 9 : 6, 0.32, 0.055, ev.slot === 3 ? ROCKET[(ev.n ?? 0) % 4] : EMBER, HOT, 0.45, undefined, 0, 0, at);
    if (far < 35) { O.copy(from).addScaledVector(dir, 0.15); W.copy(dir); cloud(2, 0.15, 0.9, null, 0.28); }
  }

  function flash(ev, from, dir, own, far, hot, at) {
    const mine = own && cam;
    if (!mine && far * lens > 10) { distant(ev, from, dir, far, hot, at); return; }
    const S = FLASH[ev.slot], tone = ev.slot === 3 ? ROCKET[(ev.n ?? 0) % 4] : null;
    let R = S.far * rand(0.85, 1.15) * (hot ? 1.3 : 1.1), near = 0, toMid = 0; // toMid: Winkel von der Mündung zum Fadenkreuz, dort bleiben die Zacken kurz
    if (mine) {
      if (ev.slot === 2 && cam.fov < 32) return; // durchs Zielfernrohr sieht man die Mündung nicht
      O.copy(mouth); W.set(0, 0, -1);
      const h = -O.z * Math.tan(cam.fov * RAD / 2);
      near = 1 - clamp((Math.hypot(O.x, O.y) / h - 0.12) / 0.3, 0, 1); // 1 = Waffe am Auge: klein bleiben, Ziel frei lassen
      R = S.own * h * rand(0.85, 1.15) * (1 - 0.45 * near); toMid = Math.atan2(-O.y, O.x);
      O.set(-O.x, -O.y, 0).setLength(R * S.out * (1 - near));
    } else { if (at) O.set(0, 0, 0); else O.copy(from); W.copy(dir); }
    basis();
    const turn = rand(TAU), n = S.n, life = S.life, w = S.wide * R;
    const short = (a) => (mine ? 1 - 0.45 * Math.max(0, Math.cos(a - toMid)) : 1);
    L.add(HALO, at, O.x, O.y, O.z, 0, 0, 1, 0, R * (1.4 + 0.9 * air.night), life * (1.3 + 0.6 * air.night), tone ?? FIRE, 0.4, 0); // im Dunkeln strahlt es weiter
    if (air.night) {
      const c = tone ?? FLARE, x = from.x - dir.x * 0.3, y = from.y - dir.y * 0.3 + 0.12, z = from.z - dir.z * 0.3, p = air.light?.position;
      air.flare(x, y, z, c[0], c[1], c[2], (own ? POWER[ev.slot] : POWER[ev.slot] * 0.7) * air.night, ev.slot ? 14 : 9);
      if (p?.x === x && p.y === y && p.z === z) { lit.at = at; lit.x = x; lit.y = y; lit.z = z; }
    }
    for (let i = 0; i < n; i++) {
      const a = turn + (i + rand(-0.22, 0.22)) / n * TAU, lean = rand(S.lean[0], S.lean[1]) * RAD;
      if (near > 0.5 && Math.sin(a) > 0.35) continue;
      const l = R * rand(0.72, 1.28) * short(a);
      arm(at, a, lean, l, w * 1.5, life, tone ?? EMBER);
      arm(at, a + rand(0.2, 0.5), lean * 0.9, l * 0.64, w * 1.3, life * 0.92, GOLD);
    }
    if (S.brake) for (let i = 0; i < 4; i++) { // je Seite ein Strahl quer und einer schräg nach hinten
      const s = i & 1 ? Math.PI : 0, lean = (i < 2 ? 82 : 112) * RAD, l = R * (i < 2 ? 1.5 : 1.1) * short(s);
      arm(at, s, lean, l * rand(0.9, 1.1), w * 1.3, life, FIRE);
      arm(at, s, lean, l * 0.62, w * 0.9, life, HOT, 1);
    }
    arm(at, 0, 0.02, R * S.stab, w * 1.7, life, GOLD);
    for (let i = 0; i < 5; i++) arm(at, turn + 0.6 + i * TAU / 5, 72 * RAD, R * 0.42, w * 1.9, life, HOT, 1);

    // Funken und Rauch fliegen in der Welt, eigene nehmen das Tempo mit, sonst rennt man hinein
    const add = mine ? camV : null, g = mine ? 1 : 3.2;
    O.copy(from).addScaledVector(dir, 0.05 * g); W.copy(dir); W.y += 0.6;
    if (near < 0.5) cloud(S.smoke, 0.045 * g, 0.9, add, mine ? 0.22 : 0.28); // beim Zielen kein Rauch vor dem Visier
    W.copy(dir); basis();
    for (let i = 0; i < S.sparks; i++) { // Funkengarbe
      const a = rand(TAU), q = Math.sqrt(Math.random()) * 0.6, c = Math.cos(a) * q, s = Math.sin(a) * q, v = rand(6, 24);
      I.set(W.x + U.x * c + V.x * s, W.y + U.y * c + V.y * s, W.z + U.z * c + V.z * s).multiplyScalar(v); if (add) I.add(add);
      const l = I.length(), t = rand(0.07, 0.17); I.divideScalar(l);
      L.add(TRACER, false, from.x, from.y, from.z, I.x, I.y, I.z, 0.014 * v * g, 0.0045 * g, t, i % 3 ? tone ?? FIRE : GOLD, 1, 0.95, 0.1 * g, l, 99);
    }
    if (ev.slot === 3 && !mine) { // Rückstrahl. Der eigene liegt hinter dem Auge, im Raketensprung flöge man nur in seinen Rauch hinein
      O.copy(from).addScaledVector(dir, -1.1); W.copy(dir).negate();
      for (let i = 0; i < 3; i++) { O.addScaledVector(W, 0.3); cloud(3, 0.34 - i * 0.08, 2 + i * 2.5, add, 0.55); }
    }
  }

  /* -------------------------------------------------------------- Einschlag */
  function impact(r, slot, own, far) {
    const G = GROUND[r.foot];
    if (!G) return;
    // Weit weg weniger, aber größere Teile. Direkt vor der Nase spritzt es an der Wand entlang, sonst fliegt es einem ins Gesicht
    const H = world(), k = FORCE[slot] * (own ? 1 : 0.55) * (far > 60 ? 0.4 : 1), dust = slot === 4 ? 1.2 : k;
    pace = clamp(far / 5, 0.5, 1); open = 2.2 - 1.2 * pace; hollow = 0;
    const g = Math.min(3.4, 0.6 + 0.6 * pace + far / 16) * (slot === 2 ? 1.25 : 1);
    W.set(r.nx, r.ny, r.nz); basis();
    O.set(r.x + r.nx * 0.03, r.y + r.ny * 0.03, r.z + r.nz * 0.03);
    // Farbe der getroffenen Fläche: roter Container, rote Splitter
    const b = H?.ray(O.x, O.y, O.z, -W.x, -W.y, -W.z, 0.2).brush, col = b?.col !== undefined ? toneOf(b.col) : G.col;
    let floor = -1e9;
    if (r.ny > 0.6) floor = r.y; else if (H && far < 30) { const t = H.ray(O.x + W.x * 0.4, O.y, O.z + W.z * 0.4, 0, -1, 0, 6).t; if (t < 6) floor = O.y - t; }
    chip.floor = floor; chip.sy = chip.sz = 1; puff.drag = 5; puff.grav = -0.6;
    mix(r.foot === 'stone' ? col : G.rim, G.rim, 0.4); // Ziegel bricht in Ziegelfarbe, unter Lack kommt Blech
    if (air.night) { const t = air.tint(O.x, O.y, O.z); for (let i = 0; i < 3; i++) tint[i] *= t[i]; }
    holes.add(r.x, r.y, r.z, U, V, W, rand(TAU), HOLE[slot] * rand(0.85, 1.15), HOLE[slot] * rand(0.85, 1.15), tint);

    if (r.foot === 'metal') {
      star(7, 0.21 * g * Math.sqrt(k), 0.05, GOLD, HOT, k, 0.09);
      L.add(HALO, false, O.x, O.y, O.z, 0, 0, 1, 0, 0.3 * g * Math.sqrt(k), 0.06, GOLD, 0.7, 0);
      paint(chip, col, 0.9); spray('chip', chip, some(3 * k), 1.5, 5, 0.8, 0.03 * g, 0.06 * g, 0.4, 0.7);
      // Funken prallen in Flugrichtung ab, ein paar spritzen gerade weg
      sparks(some(4 * k), 3, 9, 1.2, g, chip.floor);
      W.multiplyScalar(0.9 - 2 * I.dot(W)).add(I).normalize(); basis();
      sparks(some(7 * k), 4, 15, 0.65, g, chip.floor);
    } else if (r.foot === 'wood') {
      star(5, 0.13 * g, 0.034, G.rim, HOT, k, 0.12);
      chip.sy = 0.2; chip.sz = 0.32; lead = 0.02;
      paint(chip, PALE); spray('chip', chip, some(5 * k), 2.5, 7.5, 0.7, 0.09 * g, 0.19 * g, 0.4, 0.75);
      paint(chip, BARK); spray('chip', chip, some(3 * k), 2, 6, 0.8, 0.08 * g, 0.15 * g, 0.4, 0.75);
      paint(puff, G.rim, 0.8); spray('puff', puff, some(3 * dust), 0.8, 3.4, 0.6, 0.06 * g, 0.14 * g, 0.16, 0.28);
    } else if (r.foot === 'sand') {
      W.y += 1.4; W.normalize(); basis(); puff.grav = 11; puff.drag = 0.8; lead = 0.035;
      paint(puff, col, 1.05); spray('puff', puff, some(11 * dust), 0.8, 5.6, 0.3, 0.04 * g, 0.15 * g, 0.22, 0.46);
      paint(chip, col, 0.7); spray('chip', chip, some(6 * k), 2.5, 6.5, 0.45, 0.02 * g, 0.045 * g, 0.4, 0.7);
    } else {
      star(6, 0.17 * g, 0.034, G.rim, HOT, k, 0.12);
      lead = 0.03; puff.delay = 0.012; hollow = 0.55; // Kranz: Die Mitte ist nach zwei Bildern wieder frei
      mix(col, DUST, 0.5); paint(puff, tint); spray('puff', puff, some(9 * dust), 2.4, 9, 1, 0.07 * g, 0.19 * g, 0.16, 0.36);
      hollow = 0; paint(chip, col, 0.5); spray('chip', chip, some(6 * k), 2.5, 7.5, 0.9, 0.04 * g, 0.1 * g, 0.4, 0.75);
    }
    lead = puff.delay = 0;
  }

  // Fliegt die Kugel knapp an meinem Kopf vorbei oder trifft sie mich? Dann nach wie vielen Metern, sonst 0
  function close(from, r) {
    I.set(r.x - from.x, r.y - from.y, r.z - from.z); Q.subVectors(eye, from);
    const l = I.length() || 1, q = Q.dot(I) / l;
    return q > 2.5 && q < l + 1.5 && Q.lengthSq() - q * q < 5 ? q : 0;
  }

  const fx = {
    muzzle: null, // (Vector3) => Vector3: wo die eigene Mündung gerade ist (hand.muzzle). Damit folgt das Feuer dem Rückstoß
    onLand: null, // (slot, x, y, z): eine Hülse schlägt zum ersten Mal auf
    // Woher der Schuss kam, merken: für die Treffer in body.js. Sofort beim Ereignis, denn der Treffer kommt gleich danach. Doppelt schadet nicht
    note(ev) {
      let S = shots.get(ev.id); if (!S) shots.set(ev.id, S = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, t: -9 });
      const q = L.now - S.t, k = q < 1 ? 1 / q : 0; // Tempo des Schützen, geschätzt aus zwei Schüssen
      if (q > 0) { S.vx = (ev.ox - S.x) * k; S.vy = (ev.oy - S.y) * k; S.vz = (ev.oz - S.z) * k; }
      S.x = ev.ox; S.y = ev.oy; S.z = ev.oz; S.t = L.now;
      return S;
    },
    // ev = shot-Ereignis, from = Mündung in der Welt (Vector3), dir = Blickrichtung (Vector3), own = eigener Schuss, f = Schütze (nur für andere)
    shot(ev, from, dir, own, f) {
      const far = from.distanceTo(eye), slot = ev.slot, st = own ? 0.8 : 0.4, S = fx.note(ev), at = own ? cam ? 1 : 0 : FLASH[slot] ? tie(f, slot === 2 ? 0.45 : air.night ? 0.3 : 0.1) : 0;
      if (own && cam) { mouth.copy(from).applyMatrix4(inv.copy(cam.matrixWorld).invert()); burn = L.now + 0.08; }
      let hot = 0; if (!own && !ev.replay) for (const r of ev.rays) hot ||= close(from, r);
      if (FLASH[slot]) flash(ev, from, dir, own, far, hot, at);
      if (!own && slot < 3 && far < 12) { // Hülsen der anderen, nur in der Nähe
        W.copy(dir); basis(); O.copy(from).addScaledVector(dir, -0.42);
        I.set(S.vx - U.x * rand(1.8, 2.6), S.vy + rand(1.6, 2.6), S.vz - U.z * rand(1.8, 2.6)); casings.add(O, I, slot, 1.3, null, 1 + far / 8);
      }
      let line = hot > 0;
      for (const r of ev.rays) {
        I.set(r.x - from.x, r.y - from.y, r.z - from.z);
        const l = I.length() || 1;
        I.divideScalar(l);
        if (slot !== 4 && l > st) {
          const hang = own && slot !== 2; // eigene Spur hängt an der Mündung, beim Sniper liegt sie auf der stehenden Linie
          const v = slot === 2 ? 420 : 260, len = LONG[slot] * (hang ? 3 : hot ? 1.8 : 1.3), wid = slot === 1 ? 0.012 : 0.022, col = slot === 2 ? FROST : hot ? ALARM : FIRE;
          if (hang) L.add(TRACER, true, r.x, r.y, r.z, 0, 0, 0, len, wid, (l - st) / v + 0.024, col, 1, 0.95, st, v, 0, 0.024);
          else L.add(TRACER, false, from.x, from.y, from.z, I.x, I.y, I.z, len, wid, (l - st) / v + 0.012, col, 1, 0.95, st, v, l, own ? 1 : (hot ? 2.4 : 1.6) * (slot === 1 ? 0.7 : 1));
          if (slot === 2) L.add(BEAM, false, from.x, from.y, from.z, I.x, I.y, I.z, own ? 1 : 3, 0.03, own ? 0.24 : 0.75, own ? ICE : BLUE, 1, 0.9, own ? 1.8 : st, own ? 45 : -1, hot ? Math.min(l, hot + 1) : l, Math.random()); // die eigene schwenkt sonst beim Strafen quer durchs Bild
          else if (line) { line = false; L.add(BEAM, false, from.x, from.y, from.z, I.x, I.y, I.z, 2, 0.022, 0.18, ALARM, 1, 0.8, st, -1, Math.min(l, hot + 1), -1); } // rote Linie zurück zum Schützen: von dort komme ich unter Feuer
        }
        impact(r, slot, own, Math.hypot(r.x - eye.x, r.y - eye.y, r.z - eye.z));
      }
      if (slot === 2 && !own) { // Glanzlicht: Hier sitzt der Sniper
        if (at) O.set(0, 0, 0); else O.copy(from);
        O.addScaledVector(dir, 0.1); L.burst(O.x, O.y, O.z, Math.max(0.6, far * lens * 0.075), 4, 0.11, 0.45, FROST, WHITE, 0, 0, 0, 0, at);
      }
    },
    casing(pos, vel, slot) { casings.add(pos, vel, slot, 3.3, cam && (slot !== 2 || cam.fov > 32) ? cam : null); },
    update(dt, camera) {
      const w = world();
      if (w !== W0) { W0 = w; holes.clear(); casings.clear(); } // neue Karte
      if (camera) {
        cam = camera; old.copy(eye); eye.copy(camera.position);
        const vy = camV.y;
        if (dt > 0) { camV.subVectors(eye, old).divideScalar(dt); fall += (clamp((vy - camV.y) / dt, -30, 30) - fall) * (1 - Math.exp(-20 * dt)); }
        if (camV.lengthSq() > 3600) camV.set(0, 0, 0);          // Respawn, kein Tempo
      }
      if (cam && fx.muzzle && L.now < burn) fx.muzzle(mouth).applyMatrix4(inv.copy(cam.matrixWorld).invert());
      if (cam) lens = Math.tan(cam.fov * RAD / 2) / 0.733;
      if (lit.at === 1) carry(camV.x * dt, camV.y * dt, camV.z * dt);
      air.follow(eye.x, eye.y, eye.z, dt); casings.mesh.material.color.fromArray(air.near);
      L.update(dt); follow(); holes.update(dt); casings.update(dt, cam, camV);
    },
  };
  return fx;
}
