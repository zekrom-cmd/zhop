// Silvesterrakete im Flug und ihre Explosion: Blitz, kantiger Feuerball, Druckwelle, dann ein echtes Feuerwerk.
//   Sterne    Funken mit Schweif. Sie sind deckend, denn rein leuchtende Farben würden am hellen Tag zu Weiß ausbleichen.
//   Glut      Feuerball aus kantigen Klumpen, jede Facette glüht für sich.
//   Flächen   Brandflecken und Druckwellen, an Kanten und Wänden beschnitten.
// Alle Bahnen rechnet die Grafikkarte aus den Startwerten, pro Bild kostet das hier fast nichts.
// Rauch und Brocken kommen aus den Vorräten von particles.js.
import { THREE, lin, clamp } from '../../../js/lib.js';
import { ROCKET_COLORS } from '../timing.js';
import { rocketPart } from '../models/rocket.js';

// Dieselben Töne wie Rohr und Rakete, nur kräftig glühend. Über 1,2 bleicht das Tonemapping sie aus.
const COL = ROCKET_COLORS.map((h) => { const c = lin(h), k = 1.2 / Math.max(...c, 0.55); return c.map((v) => v * k); });
const GOLD = [1.2, 0.52, 0.03], WHITE = [1.2, 0.95, 0.55], PURE = [3, 2.9, 2.6], FIRE = [1.8, 1.05, 0.32];
const TURN = Math.PI * (3 - Math.sqrt(5)); // goldener Winkel: verteilt Richtungen gleichmäßig auf einer Kugel

// Sorten. size halbe Breite (m), life von/bis (s), drag Luftwiderstand, grav m/s², trail Schweif in s Flugzeit,
// glint ab welchem Anteil des Lebens er funkelt, crackle wie weit die Knisterpunkte am Ende streuen (m, -1 = weicher Schein)
const SORT = {
  shell: { size: 0.045, life: [0.8, 1.15], drag: 6, grav: 8, trail: 0.12, glint: 0.42, crackle: 0.35 },
  willow: { size: 0.042, life: [1, 1.4], drag: 4.6, grav: 9, trail: 0.2, glint: 0.5, crackle: 0.3 },
  core: { size: 0.038, life: [0.55, 0.85], drag: 7, grav: 6, trail: 0.07, glint: 0.25, crackle: 0.25 },
  ring: { size: 0.075, life: [0.85, 1.15], drag: 6, grav: 7, trail: 0.06, glint: 0.42, crackle: 0.4 },
  palm: { size: 0.07, life: [0.95, 1.2], drag: 3.4, grav: 13, trail: 0.2, glint: 0.7, crackle: 0.6 },
  leaf: { size: 0.034, life: [0.55, 1], drag: 3.4, grav: 13, trail: 0.12, glint: 0.3, crackle: 0.25 },
  digit: { size: 0.17, life: [0.95, 1.2], drag: 7, grav: 5, trail: 0.012, glint: 0.6, crackle: 0.4 },
  spit: { size: 0.026, life: [0.25, 0.65], drag: 2.4, grav: 9, trail: 0.035, glint: 0.3, crackle: 0.18 },
  flash: { size: 1, life: [0.016, 0.016], drag: 1, grav: 0, trail: 0, glint: 9, crackle: 0 },
  shine: { size: 2.4, life: [0.1, 0.16], drag: 1, grav: 0, trail: 0, glint: 9, crackle: -1 },
  flame: { size: 0.13, life: [1e-3, 1e-3], drag: 1, grav: 0, trail: 0, glint: 9, crackle: 0 }, // jedes Bild neu, genau ein Bild lang
  comet: { size: 0.46, life: [0.036, 0.036], drag: 1e-3, grav: 0, trail: 0.011, glint: 9, crackle: 0 }, // der Schweif der Rakete selbst, auch jedes Bild neu
  halo: { size: 0.4, life: [1e-3, 1e-3], drag: 1, grav: 0, trail: 0, glint: 9, crackle: -1 },
  glow: { size: 1, life: [0.2, 0.32], drag: 8, grav: -3, trail: 0, glint: 0, crackle: 0 }, // Klumpen im Feuerball
};

// Jahreszahl als Punkte, x von -1 bis 1: jede Ziffer 5×7, eine Zahl pro Zeile, jedes Bit ein Stern
const DIGIT = { 2: [14, 17, 1, 2, 4, 8, 31], 0: [14, 17, 17, 17, 17, 17, 14], 7: [31, 1, 2, 4, 4, 4, 4] }, YEAR = [];
[...'2027'].forEach((z, i) => DIGIT[z].forEach((bits, row) => { for (let b = 0; b < 5; b++) if (bits & (16 >> b)) YEAR.push([(i * 6 + b - 11) / 11, (3 - row) / 11]); }));

/* ------------------------------------------------------ Sterne und Glut */
const SF = 20; // Zahlen pro Stück
const FLY = /* glsl */`
  attribute vec4 iPos, iVel, iCol, iFly, iEnd;  // Ort+Start, Tempo+Leben, Farbe+Größe, drag+grav+trail+Zufall, Halt+Boden+glint+crackle
  uniform float now;
  float rnd(float n) { return fract(sin(n) * 43758.5453); }
  vec3 fly(float t) {
    float k = iFly.x, e = (1. - exp(-k * t)) / k;
    vec3 p = iPos.xyz + iVel.xyz * min(e, iEnd.x);                  // an der Wand ist Schluss, dann rutscht er herunter
    if (p.y < iEnd.y) p.y = iEnd.y + (iEnd.y - p.y) * .3;           // vom Boden springt er flach ab und bleibt dann liegen
    p.y = max(p.y - iFly.y / k * (t - e), iEnd.y);
    return p;
  }`;

const STAR_VERT = /* glsl */`${FLY}
  attribute vec4 aForm;                         // Umriss x, y, Lage 0 innen/Kopf .. 1 Rand/Ende, Art: 0 Schweif, 1 Kopf, 2.. Knisterpunkt
  varying vec3 vCol; varying vec4 vU;           // quer/Rand, Weißglut, Stärke, wie sehr es den Hintergrund verdeckt
  void main() {
    float t = now - iPos.w, life = iVel.w, q = t / life, seed = iFly.w, art = aForm.w;
    gl_Position = vec4(0., 0., 9., 1.);         // abgelaufen: außerhalb des Bildes
    vCol = iCol.rgb; vU = vec4(0., 1., 1., 1.);
    if (t < 0. || (q > 1. && art < 1.5)) return;
    float size = iCol.w * (1. - .5 * smoothstep(.7, 1., q)), r;
    vec3 p, see;
    if (art < .5) {
      float s = 1. - aForm.z, a = max(t - aForm.z * iFly.z * (1. + 2. * q), 0.); // sinkende Sterne ziehen lange dünne Fäden
      p = fly(a); see = p - cameraPosition;
      vec3 dir = fly(a + .01) - fly(max(a - .01, 0.));
      float d = length(see);
      r = size * mix(1., .5, smoothstep(.25, .6, q));
      if (iEnd.z < 1.) r = clamp(r, d * .0024, d * iCol.w * .14); // von weitem noch gut zu sehen, vor dem Auge trotzdem nur dünne Striche
      r *= smoothstep(.4, 2., d) * pow(s, .7);
      p += normalize(cross(dir, see) + 1e-6) * aForm.x * r;
      vU = vec4(aForm.x, s * s * exp(-t * 11.), s * (2. - s), 1.);
    } else {
      float on = 1., thin = 2.2, glow = exp(-t * 4.);     // thin: rundlicher Kopf bis spitze Zacken
      if (art < 1.5) {
        p = fly(t);
        if (iEnd.z > 1.) { thin = 1.; glow = 1.; }
        else if (q > iEnd.z) {                            // Funkeln: 24-mal pro Sekunde klein oder aufblitzend
          float f = rnd(floor(t * 24. + seed * 9.) * .37 + seed * 71.);
          if (f > .6) { on = 2.4 + 6. * (f - .6); thin = .5; glow = .6; size = min(size, .07); vCol = mix(vCol, vec3(1.25, .8, .12), .5); } else on = .8;
        }
      } else {
        float j = art + seed * 40., u = (t - life - rnd(j) * .26) / .06;
        if (iEnd.w <= 0. || u < 0. || u > 1.) return;
        p = fly(life) + (vec3(rnd(j + 1.), rnd(j + 2.), rnd(j + 3.)) * 2. - 1.) * iEnd.w;
        on = 4.4 - 2. * u; thin = .6; glow = .5; vCol = vec3(1.25, .6, .05);
      }
      see = p - cameraPosition;
      float d = length(see), c = cos(seed * 6.28), s = sin(seed * 6.28);
      r = (iEnd.z > 1. ? size : clamp(size * .95, d * .0024, d * iCol.w * .135)) * smoothstep(.4, 2., d) * on;
      vec2 o = mat2(c, s, -s, c) * aForm.xy * r * (length(aForm.xy) < .5 ? thin : 1.);
      p += vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]) * o.x + vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]) * o.y;
      vU = vec4(aForm.z, glow, 1., 1.);
      if (iEnd.w < 0.) vU = vec4(aForm.z, .5 * (1. - q), (1. - aForm.z) * (1. - q * q), .35);
    }
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
  }`;
const STAR_FRAG = /* glsl */`
  varying vec3 vCol; varying vec4 vU;
  void main() {
    float mid = smoothstep(.85, .1, abs(vU.x));   // innen zieht der Ton ins Gelbe wie bei echter Glut, wo es weiß glüht ganz hell
    vec3 c = mix(vCol, max(vCol, vec3(1.25, 1.1, .3 + vCol.b * .8)), mid * .2);
    gl_FragColor = vec4(mix(c, vec3(3., 2.6, 1.7), mid * min(vU.y, 1.)), 1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    gl_FragColor = vec4(gl_FragColor.rgb, vU.w) * vU.z;
  }`;

const GLOW_VERT = /* glsl */`${FLY}
  varying vec3 vCol;
  void main() {
    float t = now - iPos.w, q = t / iVel.w, s = iFly.w * 6.28, b = s * 7. + t * 5.;
    gl_Position = vec4(0., 0., 9., 1.); vCol = iCol.rgb;
    if (t < 0. || q > 1.) return;
    vec3 c = fly(t), see = cameraPosition - c;
    float d = length(see), a = 1. - min(q * 3.5, 1.), r = iCol.w * (1. - a * a * a) * (1. - smoothstep(.35, 1., q)) * smoothstep(.3, 2.4, d);
    mat3 m = mat3(cos(s), 0., sin(s), 0., 1., 0., -sin(s), 0., cos(s)) * mat3(1., 0., 0., 0., cos(b), sin(b), 0., -sin(b), cos(b));
    float lump = .84 + .3 * rnd(dot(floor(position * 9. + .5), vec3(12.9, 78.2, 37.7)) + floor(iFly.w * 8.)); // jeder Klumpen hat andere Beulen
    // Hitze pro Facette: zur Kamera hin gelb, zum Rand und mit dem Alter über Orange in die Raketenfarbe
    float heat = dot(m * normal, see / d) * .75 + 1. - q * 1.7 + (rnd(dot(normal, vec3(12.9, 78.2, 37.7))) - .5) * .3;
    vCol = heat > 1.35 ? vec3(2.6, 2.2, 1.2) : heat > .85 ? vec3(1.3, .92, .1) : heat > .45 ? vec3(1.25, .4, .02) : heat > .1 ? iCol.rgb : iCol.rgb * .55;
    gl_Position = projectionMatrix * viewMatrix * vec4(c + m * position * lump * r, 1.);
  }`;
const GLOW_FRAG = /* glsl */`
  varying vec3 vCol;
  void main() {
    gl_FragColor = vec4(vCol, 1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

function starGeometry() {
  const form = [], idx = [], SEG = 5;
  for (let i = 0; i <= SEG; i++) form.push(-1, 0, i / SEG, 0, 1, 0, i / SEG, 0);
  for (let i = 0; i < SEG; i++) { const a = i * 2; idx.push(a, a + 1, a + 3, a, a + 3, a + 2); }
  for (const art of [1, 2, 3, 4]) { // vierzackige Sterne: der Kopf und drei Knisterpunkte
    const m = form.length / 4;
    form.push(0, 0, 0, art);
    for (let i = 0; i < 8; i++) { const a = i / 4 * Math.PI, r = i % 2 ? 0.36 : 1; form.push(Math.cos(a) * r, Math.sin(a) * r, 1, art); idx.push(m, m + 1 + i, m + 1 + (i + 1) % 8); }
  }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('aForm', new THREE.Float32BufferAttribute(form, 4));
  g.setIndex(idx);
  return g;
}
function ballGeometry() {
  const b = new THREE.IcosahedronGeometry(1, 1), g = new THREE.InstancedBufferGeometry();
  b.computeVertexNormals(); // ohne gemeinsame Ecken, also eine Normale pro Facette
  g.setAttribute('position', b.attributes.position); g.setAttribute('normal', b.attributes.normal);
  return g;
}

// Ein Netz mit cap Plätzen. Nur geänderte Plätze wandern zur Grafikkarte. Die ersten `fixed` Plätze haben feste Besitzer, der Rest
// wird blockweise vergeben, immer der vorderste erloschene Block: So bleibt die Zahl der gezeichneten Plätze auch im Dauerfeuer klein.
function swarm(scene, geo, mat, name, cap, block, fixed = 0) {
  const buf = new THREE.InstancedInterleavedBuffer(new Float32Array(cap * SF), SF), A = buf.array;
  buf.setUsage(THREE.DynamicDrawUsage);
  ['iPos', 'iVel', 'iCol', 'iFly', 'iEnd'].forEach((k, i) => geo.setAttribute(k, new THREE.InterleavedBufferAttribute(buf, 4, i * 4)));
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false; mesh.renderOrder = 5; mesh.name = name;
  scene.add(mesh);
  const until = new Float64Array(Math.floor((cap - fixed) / block)); // wann ein Block erloschen ist
  let b = 0, at = 0, left = 0, held = 0, lo = 0, hi = 0;
  const send = () => { if (hi > lo) { buf.addUpdateRange(lo * SF, (hi - lo) * SF); buf.needsUpdate = true; } lo = hi = 0; };
  const mark = (i) => { if (i !== hi) { send(); lo = i; } hi = i + 1; };
  function take(t0, end) {
    if (!left) {
      b = 0;
      for (let i = 1; i < until.length && until[b] > t0; i++) if (until[i] < until[b]) b = i; // alles belegt: der älteste
      at = fixed + b * block; left = block; until[b] = 0;
    }
    left--; until[b] = Math.max(until[b], end);
    return at++;
  }
  return {
    A, mark,
    // stop = Strecke bis zur Wand geteilt durch das Tempo, floor = Bodenhöhe
    put(t0, x, y, z, vx, vy, vz, c, S, size = S.size, stop = 1e9, floor = -1e9, seed = Math.random(), slot = -1) {
      const life = S.life[0] + Math.random() * (S.life[1] - S.life[0]), end = t0 + life + (S.crackle > 0 ? 0.35 : 0);
      const i = slot < 0 ? take(t0, end) : slot, o = i * SF;
      if (slot >= 0) held = Math.max(held, end);
      A[o] = x; A[o + 1] = y; A[o + 2] = z; A[o + 3] = t0;
      A[o + 4] = vx; A[o + 5] = vy; A[o + 6] = vz; A[o + 7] = life;
      A[o + 8] = c[0]; A[o + 9] = c[1]; A[o + 10] = c[2]; A[o + 11] = size;
      A[o + 12] = S.drag; A[o + 13] = S.grav; A[o + 14] = S.trail; A[o + 15] = seed;
      A[o + 16] = stop; A[o + 17] = floor; A[o + 18] = S.glint; A[o + 19] = S.crackle;
      mark(i);
      return i;
    },
    flush(now) {
      let n = until.length;
      while (n && until[n - 1] < now) n--;
      geo.instanceCount = n ? fixed + n * block : held >= now ? fixed : 0;
      mat.uniforms.now.value = now;
      send();
    },
  };
}

/* --------------------------------------------------------------- Flächen */
const MARKS = 24, WAVES = 8, DIRS = 18, FF = 14; // Brandflecken, Druckwellen, Richtungen, Zahlen pro Ecke
const WAVE_V = DIRS * 2, MARK_V = 1 + DIRS * 2, MARK_0 = WAVES * WAVE_V; // Ecken pro Welle und Fleck, ab wo die Flecken liegen
const BURN = 10, OUT = 1.5; // so lange bleibt ein Fleck, so lange blendet er aus (s)

const FLAT_VERT = /* glsl */`
  attribute vec4 aDir, aCol; attribute vec3 aWhen; // Richtung+Reichweite, Farbe+Lage 0 innen .. 1 außen, Start+Radius+Art (0 Fleck, 1 Welle, 2 Welle in der Luft)
  uniform float now;
  varying vec3 vCol; varying vec3 vU;
  void main() {
    float t = now - aWhen.x, r = aDir.w * aCol.w, s = aCol.w;
    if (aWhen.z > .5) {
      float u = clamp(t / .34, 0., 1.), w = (.22 + 1.6 * u * (1. - u)) * (aWhen.z > 1.5 ? .45 : 1.), R = aWhen.y * (1. - pow(1. - u, 2.6));
      r = u < 1. ? clamp(R - (1. - s) * w, 0., aDir.w) : 0.;
      s = (r - R + w) / w;                         // an der Kante abgeschnitten: dort läuft die Welle einfach hinaus
    } else r = t < ${(BURN + OUT).toFixed(1)} ? r * min(t * 9., 1.) : 0.; // wächst unter dem Feuerball hervor
    vU = vec3(s, t, aWhen.z); vCol = aCol.rgb;
    gl_Position = projectionMatrix * viewMatrix * vec4(position + aDir.xyz * r, 1.);
  }`;
const FLAT_FRAG = /* glsl */`
  varying vec3 vCol; varying vec3 vU;
  void main() {
    float t = vU.y, a; vec3 c;
    if (vU.z > .5) { float u = t / .34, s = clamp(vU.x, 0., 1.); c = mix(vCol, vec3(1.6, 1.4, 1.1), s * s * (1. - u)); a = s * s * (1. - u * u) * (vU.z > 1.5 ? .75 : 1.); }
    else {
      bool inner = vU.x < .5;
      float glut = exp(-t * (inner ? 3.2 : 7.));
      c = mix(vec3(.018, .014, .012), inner ? vec3(2., .55, .06) : vec3(1.2, .16, .02), glut);
      a = mix(inner ? .78 : .42, 1., glut) * (1. - smoothstep(${BURN.toFixed(1)}, ${(BURN + OUT).toFixed(1)}, t));
    }
    gl_FragColor = vec4(c, 1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    gl_FragColor = vec4(gl_FragColor.rgb * a, a);
  }`;

// Vormultipliziertes Alpha: deckende und verblassende Teile gehen in einem Aufruf
const blend = (o) => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, side: THREE.DoubleSide,
  blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, ...o,
});

/* --------------------------------------------------------------- Brocken */
// n Stück, Größe von/bis, Form, Farben (ohne Angabe: Farbe der getroffenen Fläche)
const DEBRIS = {
  stone: { n: 10, size: [0.09, 0.24], form: [1, 1, 1], col: [0xb4b1a8, 0x8d8a82].map(lin) },
  metal: { n: 7, size: [0.12, 0.24], form: [1.2, 0.9, 0.2] },
  wood: { n: 10, size: [0.08, 0.14], form: [3.4, 0.5, 0.6], col: [0xb9854f, 0xe0b27a].map(lin) },
  sand: { n: 12, size: [0.06, 0.15], form: [1, 1, 1], col: [0xe0bd7c, 0xc79f5c].map(lin) },
};
const ROCKETS = 32;

export function createBoomFx({ scene, P, world, rand }) {
  let now = 0, W, eye = null; // W = undefined: noch keine Karte gesehen
  const near = (x, y, z) => (eye ? Math.hypot(x - eye.x, y - eye.y, z - eye.z) : 20);
  const spare = (pool) => clamp(1.5 - 1.5 * P.pools[pool].n / P.pools[pool].cap, 0.25, 1); // wird der Vorrat knapp, gibt es weniger

  const sMat = blend({ uniforms: { now: { value: 0 } }, vertexShader: STAR_VERT, fragmentShader: STAR_FRAG });
  const stars = swarm(scene, starGeometry(), sMat, 'fx-sterne', 2496, 40, ROCKETS * 3);
  const glow = swarm(scene, ballGeometry(), new THREE.ShaderMaterial({ uniforms: { now: { value: 0 } }, vertexShader: GLOW_VERT, fragmentShader: GLOW_FRAG }), 'fx-glut', 200, 5);

  /* Flächen */
  const fBuf = new THREE.InterleavedBuffer(new Float32Array((MARK_0 + MARKS * MARK_V) * FF).fill(-99), FF), B = fBuf.array;
  const fGeo = new THREE.BufferGeometry(), fIdx = [];
  for (let i = 0; i < DIRS; i++) {
    const a = i * 2, b = (i + 1) % DIRS * 2;
    for (let w = 0; w < MARK_0; w += WAVE_V) fIdx.push(w + a, w + a + 1, w + b + 1, w + a, w + b + 1, w + b);
    for (let m = 0, c = MARK_0; m < MARKS; m++, c += MARK_V) fIdx.push(c, c + 1 + a, c + 1 + b, c + 1 + a, c + 2 + a, c + 2 + b, c + 1 + a, c + 2 + b, c + 1 + b);
  }
  fGeo.setIndex(fIdx);
  [['position', 3, 0], ['aDir', 4, 3], ['aCol', 4, 7], ['aWhen', 3, 11]].forEach(([k, n, o]) => fGeo.setAttribute(k, new THREE.InterleavedBufferAttribute(fBuf, n, o)));
  const fMat = blend({ uniforms: { now: { value: 0 } }, vertexShader: FLAT_VERT, fragmentShader: FLAT_FRAG, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const flats = new THREE.Mesh(fGeo, fMat);
  flats.frustumCulled = false; flats.renderOrder = 1; flats.name = 'fx-flaechen';
  scene.add(flats);
  let waves = 0, marks = 0, shown = 0; // shown = so lange ist noch etwas zu sehen

  /* Richtungen: Achse N, dazu X und Y quer */
  const D = [0, 0, 0], X = [0, 0, 0], Y = [0, 0, 0], N = [0, 1, 0], free = new Float32Array(DIRS);
  function basis(x, y, z) {
    N[0] = x; N[1] = y; N[2] = z;
    const up = Math.abs(y) > 0.9, ax = up ? 1 : 0, ay = up ? 0 : 1; // irgendeine Achse, die nicht parallel ist
    X[0] = ay * z; X[1] = -ax * z; X[2] = ax * y - ay * x;
    const l = Math.hypot(X[0], X[1], X[2]); X[0] /= l; X[1] /= l; X[2] /= l;
    Y[0] = y * X[2] - z * X[1]; Y[1] = z * X[0] - x * X[2]; Y[2] = x * X[1] - y * X[0];
  }
  // D = Richtung aus Höhe h (-1..1) über der Achse und Winkel a
  function dir(h, a) {
    const q = Math.sqrt(Math.max(0, 1 - h * h)), c = Math.cos(a) * q, s = Math.sin(a) * q;
    for (let k = 0; k < 3; k++) D[k] = N[k] * h + X[k] * c + Y[k] * s;
  }

  // Wie weit reicht die Fläche um den Punkt x, y, z in jede Richtung? Sonst hängen Welle und Fleck über Kanten oder stecken in Wänden.
  function measure(x, y, z, max) {
    const nx = N[0], ny = N[1], nz = N[2];
    x += nx * 0.1; y += ny * 0.1; z += nz * 0.1;
    free.fill(max);
    if (!W) return;
    for (let i = 0; i < DIRS; i++) {
      dir(0, i / DIRS * Math.PI * 2);
      const far = Math.min(max, W.ray(x, y, z, D[0], D[1], D[2], max).t), fx = x + D[0] * far, fy = y + D[1] * far, fz = z + D[2] * far;
      if (W.ray(fx, fy, fz, -nx, -ny, -nz, 0.25).brush) free[i] = far;
      // Vorher zu Ende: die Kante liegt dort, wo ein Strahl knapp unter der Fläche von außen zurückkommt
      else free[i] = Math.max(0, far - W.ray(fx - nx * 0.15, fy - ny * 0.15, fz - nz * 0.15, -D[0], -D[1], -D[2], far).t);
    }
  }
  function corner(v, x, y, z, i, reach, lay, c, R, art) {
    const o = v * FF;
    dir(0, i / DIRS * Math.PI * 2);
    B[o] = x; B[o + 1] = y; B[o + 2] = z; B[o + 3] = D[0]; B[o + 4] = D[1]; B[o + 5] = D[2]; B[o + 6] = reach;
    B[o + 7] = c[0]; B[o + 8] = c[1]; B[o + 9] = c[2]; B[o + 10] = lay; B[o + 11] = now; B[o + 12] = R; B[o + 13] = art;
  }
  function sent(v, n, time) { fBuf.addUpdateRange(v * FF, n * FF); fBuf.needsUpdate = true; shown = Math.max(shown, now + time); }
  function shock(x, y, z, c, R, art = 1) {
    const v = waves * WAVE_V;
    for (let i = 0; i < DIRS; i++) for (let s = 0; s < 2; s++) corner(v + i * 2 + s, x, y, z, i, free[i], s, c, R, art);
    sent(v, WAVE_V, 0.4); waves = (waves + 1) % WAVES;
  }
  function scorch(x, y, z, c, size) {
    const v = MARK_0 + marks * MARK_V;
    corner(v, x, y, z, 0, 0, 0, c, 0, 0);
    for (let i = 0; i < DIRS; i++) { // lange und kurze Zacken im Wechsel
      const far = size * (i % 2 ? rand(0.45, 0.62) : i % 3 ? rand(0.8, 1.05) : rand(1.1, 1.5));
      corner(v + 1 + i * 2, x, y, z, i, Math.min(free[i], far * rand(0.45, 0.6)) / 0.5, 0.5, c, 0, 0);
      corner(v + 2 + i * 2, x, y, z, i, Math.min(free[i], far), 1, c, 0, 0);
    }
    sent(v, MARK_V, BURN + OUT); marks = (marks + 1) % MARKS;
  }

  /* Rakete: ein Netz pro Farbe */
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const bodies = ROCKET_COLORS.map((_, i) => {
    const g = rocketPart(i).geometry(); g.deleteAttribute('aSurf');
    const m = new THREE.InstancedMesh(g, mat, ROCKETS);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; m.count = 0; m.name = 'fx-rakete';
    scene.add(m);
    return m;
  });
  const fly = Array.from({ length: ROCKETS }, () => ({ on: false }));
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(0, 0, 0, 'YXZ'), pos = new THREE.Vector3(), scl = new THREE.Vector3();

  // Ein einziges Licht, immer in der Szene: so bleiben alle Shader gleich
  const light = new THREE.PointLight(0xffffff, 0, 16, 2);
  scene.add(light);

  /* ------------------------------------------------------------ Feuerwerk */
  // Ein Stern bis zum Abstand R in Richtung D. fine: Wände und Boden beachten
  function shoot(ev, R, c, S, size, fine) {
    const v = R * S.drag, i = stars.put(now, ev.x, ev.y, ev.z, D[0] * v, D[1] * v, D[2] * v, c, S, size);
    if (fine) { todo[tail] = i; tail = (tail + 1) % todo.length; }
  }
  // Wand und Boden sucht sich ein Stern erst nach dem Start, nur LOOK Stück pro Bild. So ruckeln auch acht Explosionen auf einmal nicht,
  // und man sieht es nicht: Wer inzwischen in einer Wand steckt, ist verdeckt.
  const todo = new Int16Array(4096), LOOK = 120;
  let head = 0, tail = 0;
  function look() {
    const A = stars.A;
    for (let k = 0; k < LOOK && head !== tail; k++, head = (head + 1) % todo.length) {
      const i = todo[head], o = i * SF, x = A[o], y = A[o + 1], z = A[o + 2], v = Math.hypot(A[o + 4], A[o + 5], A[o + 6]);
      const dx = A[o + 4] / v, dy = A[o + 5] / v, dz = A[o + 6] / v, R = v / A[o + 12], h = W.ray(x, y, z, dx, dy, dz, R + 0.2);
      if (h.ny > 0.7) A[o + 17] = y + dy * h.t + 0.04;
      else {
        const t = clamp(h.t - 0.1, 0, R), qy = y + dy * t;
        if (t < R) A[o + 16] = t / v;
        if (dy < 0.6) { const g = W.ray(x + dx * t, qy, z + dz * t, 0, -1, 0, 4); if (g.brush) A[o + 17] = qy - g.t + 0.04; }
      }
      stars.mark(i);
    }
  }
  // Gleichmäßige Kugelschale vom Pol (Höhe 1) bis zur Höhe h0 (0 = Halbkugel, -1 = ganze Kugel)
  function shell(ev, n, R, c, S, h0, fine, wild = 0.06) {
    const a0 = rand(6.283);
    for (let i = 0; i < n; i++) {
      dir(1 - (i + rand(0.2, 0.8)) / n * (1 - h0), a0 + i * TURN);
      shoot(ev, R * rand(1 - wild, 1 + wild), c, S, S.size * rand(0.85, 1.15), fine);
    }
  }
  // Die Jahreszahl steht so, dass jeder sie von seinem Platz aus lesen kann: an der Wand flach davor, sonst dem Auge zugewandt.
  // Schaut man steil von oben darauf (Raketensprung), liegt sie über dem Boden.
  function year(ev, R, c, fine, ex, ey, ez) {
    const { nx, ny, nz } = ev, wall = nx * nx + nz * nz > 0.5, flat = !wall && ny > 0.5 && ey > 0.7;
    const l = Math.hypot(wall ? nx : ex, wall ? nz : ez) || 1, fx = (wall ? nx : ex) / l, fz = (wall ? nz : ez) / l, out = wall ? 0.35 : 0;
    for (const [u, v] of YEAR) {
      D[0] = fz * u + fx * (flat ? -v : out); D[1] = flat ? 0.3 : v + ny * 0.7; D[2] = -fx * u + fz * (flat ? -v : out);
      const far = Math.hypot(D[0], D[1], D[2]);
      D[0] /= far; D[1] /= far; D[2] /= far;
      shoot(ev, R * far, c, SORT.digit, SORT.digit.size, fine);
    }
  }
  function firework(ev, kind, h0, d, fine, ex, ey, ez) {
    const c = COL[kind], n = Math.round(clamp(1.25 - d / 90, 0.65, 1) * 100), R = ev.r * 0.92, a0 = rand(6.283);
    const form = kind === 3 ? Math.floor(ev.n / 4) % 4 : -1; // jede vierte Rakete: Ring, Doppelschale, Palme oder die Jahreszahl
    if (form === 0) {
      for (let i = 0; i < 48; i++) { dir(h0 < 0 ? 0 : 0.34, a0 + i / 48 * 6.283); shoot(ev, R * rand(0.98, 1.02), i % 4 ? c : WHITE, SORT.ring, SORT.ring.size, fine); }
      shell(ev, 34, R * 0.42, GOLD, SORT.core, h0, fine);
    } else if (form === 1) {
      shell(ev, n * 0.75, R, c, SORT.shell, h0, fine);
      shell(ev, 36, R * 0.58, GOLD, SORT.shell, h0, fine);
    } else if (form === 2) {
      for (let i = 0; i < 78; i++) { // 13 Wedel, jeder mit fünf kleinen Funken, die hinter dem Kopf zurückbleiben
        const w = i % 13, leaf = i >= 13, S = leaf ? SORT.leaf : SORT.palm;
        dir((h0 < 0 ? 0.05 : 0.38) + 0.55 * (w * 0.618 % 1) + (leaf ? rand(-0.07, 0.07) : 0), a0 + w * TURN + (leaf ? rand(-0.13, 0.13) : 0));
        shoot(ev, R * (leaf ? rand(0.4, 1.05) : 1.15), w % 3 ? GOLD : c, S, S.size * rand(0.8, 1.2), fine);
      }
    } else if (form === 3) year(ev, R * 0.85, c, fine, ex, ey, ez);
    else {
      shell(ev, kind === 1 ? n * 0.8 : n, R, c, kind === 1 ? SORT.willow : SORT.shell, h0, fine);
      shell(ev, 22, R * 0.36, kind ? WHITE : GOLD, SORT.core, h0, fine);
    }
  }
  function debris({ x, y, z, foot }, d, hue = 0x8b98a1) {
    const T = DEBRIS[foot], list = T.col ?? [lin(hue)], many = spare('chip') * (d > 30 ? 0.5 : 1);
    const down = W?.ray(x, y, z, 0, -1, 0, 30).t ?? Infinity, floor = down < 30 ? y - down : -1e9;
    for (let i = 0; i < T.n * many; i++) {
      const c = list[i % list.length], v = rand(4, 11);
      dir(rand(0.25, 0.95), rand(6.283));
      P.chip({ x: x + D[0] * 0.2, y: y + D[1] * 0.2, z: z + D[2] * 0.2, vx: D[0] * v, vy: D[1] * v + 2, vz: D[2] * v, grav: 20, drag: 0.6, floor, bounce: 0.35, size: rand(T.size[0], T.size[1]), end: 0, life: rand(0.6, 1.1), spin: rand(-16, 16), sx: T.form[0], sy: T.form[1], sz: T.form[2], r: c[0], g: c[1], b: c[2] });
    }
  }

  const wait = [];
  function explode(ev) {
    const { x, y, z } = ev, kind = (ev.n ?? 0) % 4, c = COL[kind], d = Math.max(0.1, near(x, y, z)), k = clamp(0.32 + (d - 1.2) / 7, 0.32, 1); // vor der Nase kleiner
    const wall = !!DEBRIS[ev.foot], fine = !!W && d < 45, nx = wall ? ev.nx : 0, ny = wall ? ev.ny : 0, nz = wall ? ev.nz : 0;
    const ex = eye ? (eye.x - x) / d : 0, ey = eye ? (eye.y - y) / d : 0, ez = eye ? (eye.z - z) / d : 1;

    // Blitz: gekreuzte Zacken vor allem anderen, nur ein Bild lang. Dahinter etwas länger ein weicher Schein
    const f = Math.min(1, d * 0.3), up = 0.45 * k, turn = rand(1);
    for (let i = 0; i < 3; i++) {
      const long = (i ? 0.75 : 1.15) * k, a = turn + i / 12; // drei Vierzacke, um je 30 Grad versetzt
      stars.put(now, x + nx * up, y + ny * up, z + nz * up, 0, 0, 0, FIRE, SORT.shine, SORT.shine.size * long, 1e9, -1e9, a + 0.04);
      stars.put(now, x + nx * up + ex * f, y + ny * up + ey * f, z + nz * up + ez * f, 0, 0, 0, PURE, SORT.flash, SORT.flash.size * long, 1e9, -1e9, a);
    }

    if (wall) {
      // Die Logik rückt den Knall ein paar Zentimeter vor die Fläche. Welle und Fleck liegen genau darauf, knapp über den aufgemalten Linien
      const h = W?.ray(x + nx * 0.1, y + ny * 0.1, z + nz * 0.1, -nx, -ny, -nz, 0.6), hue = h?.brush?.col, lift = h?.brush ? 0.1 - h.t : -0.05;
      const sx = x + nx * lift, sy = y + ny * lift, sz = z + nz * lift;
      basis(nx, ny, nz);
      measure(sx, sy, sz, ev.r);
      shock(sx + nx * 0.04, sy + ny * 0.04, sz + nz * 0.04, c, ev.r); scorch(sx + nx * 0.016, sy + ny * 0.016, sz + nz * 0.016, c, 0.95);
      if (eye) debris(ev, d, hue);
    } else {
      if (d > 2) { basis(ex, ey, ez); free.fill(9); shock(x, y, z, WHITE, 3.6, 2); } // in der Luft: eine Kugelwelle, die man als Ring sieht
      const a = rand(6.283), u = rand(0.4, 1), q = Math.sqrt(1 - u * u);
      basis(Math.cos(a) * q, u, Math.sin(a) * q);
    }

    // Feuerball: ein großer Kern, darum kleinere Fetzen, die nach außen fliegen
    const balls = d > 40 ? 9 : 15;
    for (let i = 0; i < balls; i++) {
      dir(wall ? rand(0.1, 1) : rand(-1, 1), i * TURN);
      const v = (i ? rand(0.4, i < 6 ? 0.8 : 1.6) : 0) * k * SORT.glow.drag, size = (i ? (i < 6 ? rand(0.5, 0.75) : rand(0.22, 0.42)) : 0.95) * k;
      glow.put(now, x + nx * 0.2, y + ny * 0.2, z + nz * 0.2, D[0] * v, D[1] * v, D[2] * v, c, SORT.glow, size);
    }
    firework(ev, kind, wall ? 0.05 : -1, d, fine, ex, ey, ez);

    if (light.intensity < 25 || d < near(light.position.x, light.position.y, light.position.z)) {
      light.position.set(x + nx, y + ny, z + nz);
      light.color.setRGB(0.6 + c[0], 0.42 + c[1], 0.2 + c[2]);
      light.intensity = 90 * k;
    }
  }

  /* ------------------------------------------------------------- im Flug */
  function trail(r, x, y, z, dt) {
    const px = r.x, py = r.y, pz = r.z, l = Math.hypot(x - px, y - py, z - pz), d = near(x, y, z);
    r.x = x; r.y = y; r.z = z;
    if (!l) return;
    const floor = W ? y - W.ray(x, y, z, 0, -1, 0, 6).t : -1e9, gap = d < 30 ? 0.15 : 0.4, puff = d < 30 ? 0.4 : 0.9, back = 0.45, c = COL[r.n % 4];
    for (r.s += l; r.s >= gap; r.s -= gap) {
      const f = 1 - (r.s - gap) / l, v = rand(1, 7);
      stars.put(now - dt * (1 - f), px + (x - px) * f, py + (y - py) * f, pz + (z - pz) * f, r.dx * v + rand(-1.8, 1.8), r.dy * v + rand(-1, 1.8), r.dz * v + rand(-1.8, 1.8), rand(1) < 0.55 ? GOLD : c, SORT.spit, SORT.spit.size * rand(0.8, 1.3), 1e9, floor);
    }
    for (r.p += l; r.p >= puff; r.p -= puff) {
      const f = 1 - (r.p - puff) / l, qx = px + (x - px) * f - r.dx * back, qy = py + (y - py) * f - r.dy * back, qz = pz + (z - pz) * f - r.dz * back;
      const far = near(qx, qy, qz);
      if (far < 2.6 || rand(1) > spare('puff')) continue; // nicht vor dem eigenen Auge
      P.puff({ x: qx, y: qy, z: qz, vx: rand(-0.8, 0.8), vy: rand(-0.4, 0.9), vz: rand(-0.8, 0.8), drag: 3, size: rand(0.14, 0.32) * Math.min(1, 0.3 + far * 0.07), end: 0, life: rand(0.22, 0.42), delay: -dt * (1 - f), rot: rand(6), r: 1.6, g: 1.52, b: 1.4 }); // überhell, sonst sind sie im Schatten grau wie Kiesel
    }
  }
  function flight(dt) {
    for (const m of bodies) m.count = 0;
    for (let i = 0; i < ROCKETS; i++) {
      const r = fly[i];
      if (!r.on) continue;
      // Im ersten Bild sitzt sie genau an der Mündung
      if (r.fresh) r.fresh = false; else r.t += dt;
      const s = r.t * r.v;
      if (r.t > r.life + 0.3 || s > r.wall + 7) { r.on = false; continue; } // boom ist ausgeblieben
      const u = clamp(r.t / 0.15, 0, 1), k = 1 - u * u * (3 - 2 * u), e = Math.min(s, r.wall), big = 1 + 0.6 * u;
      const x = r.ox + r.dx * e + r.ax * k, y = r.oy + r.dy * e + r.ay * k, z = r.oz + r.dz * e + r.az * k;
      trail(r, x, y, z, dt);
      E.set(Math.asin(clamp(r.dy, -1, 1)) + Math.sin(r.t * 31 + r.n) * 0.035, Math.atan2(-r.dx, -r.dz) + Math.cos(r.t * 27 + r.n) * 0.035, r.t * 14 + r.n);
      M.compose(pos.set(x, y, z), Q.setFromEuler(E), scl.setScalar(big));
      const m = bodies[r.n % 4];
      m.setMatrixAt(m.count++, M);
      // Goldener Schweif, davor die Flamme wie eine Wunderkerze. Solange die Rakete direkt vor der Nase ist, bleibt beides klein.
      // Fliegt sie weg, rückt die Flamme etwas zum Auge, sonst sticht der Holzstab hindurch.
      const b = 0.06 * big, back = Math.min(r.t, 0.033) * r.v, fx = x - r.dx * b, fy = y - r.dy * b, fz = z - r.dz * b;
      const tx = eye.x - fx, ty = eye.y - fy, tz = eye.z - fz, d = Math.max(0.1, Math.hypot(tx, ty, tz)), small = clamp(d * 0.15, 0.2, 1);
      const f = Math.min(0.35, 0.7 / d) * clamp(-(r.dx * tx + r.dy * ty + r.dz * tz) / d, 0, 1), hx = fx + tx * f, hy = fy + ty * f, hz = fz + tz * f;
      stars.put(now - back / r.v, fx - r.dx * back, fy - r.dy * back, fz - r.dz * back, r.dx * r.v, r.dy * r.v, r.dz * r.v, GOLD, SORT.comet, SORT.comet.size * small * rand(0.8, 1.2), 1e9, -1e9, 0, i * 3);
      stars.put(now, hx, hy, hz, 0, 0, 0, GOLD, SORT.halo, SORT.halo.size * small * rand(0.8, 1.2), 1e9, -1e9, rand(1), i * 3 + 1);
      stars.put(now, hx, hy, hz, 0, 0, 0, PURE, SORT.flame, SORT.flame.size * small * rand(0.8, 1.4), 1e9, -1e9, rand(1), i * 3 + 2);
    }
    for (const m of bodies) if (m.count) m.instanceMatrix.needsUpdate = true;
  }

  // Neue Karte: alte Raketen und Flecken weg. Vorher ein paar Explosionen tief im Boden (ohne Auge und Brocken), wo sie niemand sieht:
  // Der Browser übersetzt Rechenweg und Shader erst beim ersten Gebrauch, sonst ruckelt der erste Knall im Spiel.
  function reset(w) {
    W = w; eye = null;
    for (let n = 0; n < 16; n++) { explode({ x: 0, y: -4, z: 0, nx: 0, ny: 1, nz: 0, r: 1, foot: 'stone', n }); while (head !== tail) look(); }
    for (const r of fly) r.on = false;
    light.intensity = 0;
    B.fill(-99); sent(0, B.length / FF, 0);
  }

  return {
    // from = Mündung. Die Treffer rechnet die Logik ab dem Auge, deshalb läuft das Bild auf diese Bahn ein.
    launch(ev, from) {
      const r = fly.find((q) => !q.on) ?? fly.reduce((a, b) => (a.t > b.t ? a : b));
      const wall = W ? W.ray(ev.ox, ev.oy, ev.oz, ev.dx, ev.dy, ev.dz, ev.v * ev.life).t : Infinity;
      Object.assign(r, { on: true, fresh: true, id: ev.id, n: ev.n, t: 0, v: ev.v, life: ev.life, wall, s: 0, p: 0, ox: ev.ox, oy: ev.oy, oz: ev.oz, dx: ev.dx, dy: ev.dy, dz: ev.dz, ax: from.x - ev.ox, ay: from.y - ev.oy, az: from.z - ev.oz, x: from.x, y: from.y, z: from.z });
    },
    boom(ev) {
      for (const r of fly) if (r.on && r.id === ev.id && r.n === ev.n) r.on = false;
      wait.push(ev); // gezündet wird in update, sonst wäre der Blitz im ersten Bild schon vorbei
    },
    update(dt, camera) {
      now += dt;
      if (world() !== W) reset(world());
      eye = camera.position;
      for (const ev of wait) explode(ev);
      wait.length = 0;
      flight(dt);
      look();
      stars.flush(now); glow.flush(now); fMat.uniforms.now.value = now; fGeo.drawRange.count = now < shown ? Infinity : 0;
      light.intensity = light.intensity < 0.2 ? 0 : light.intensity * Math.exp(-13 * dt);
    },
  };
}
