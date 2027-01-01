// Silvester im Hafen: Vom 31.12. um 17 Uhr bis zum 1.1. um 23 Uhr steigt über einer Karte mit `silvester` Feuerwerk auf. Um Mitternacht zählt der Himmel
// von 10 herunter, dann steht die neue Jahreszahl aus Lichtpunkten da und die Skyline brennt drei Minuten lang ab.
// Alles hängt nur an der Uhr: Aus der Nummer der Fünftelsekunde wird gewürfelt, was dann platzt. So sehen alle dasselbe, und nach Kartenwechsel, Pause oder
// einem Tab im Hintergrund steht sofort wieder der richtige Himmel da, ohne dass etwas doppelt kommt.
// Zwei Zeichenaufrufe: eckige Funken (höchstens SLOTS mal N) und ein matter Schein dahinter. Die Bahnen rechnet die Grafikkarte aus der Zeit.
// Ereignisse: year { left: 10..0 }, call (Neujahrsgruß), sky { x,y,z, big, n, wait, form } für jeden Knall, wait = so viele Sekunden braucht der Schall
// Dazu der Neujahrslauf: Auf einer Karte mit `salute` (js/tour.js am 1. Januar) bekommt jeder im Ziel ein paar Raketen, siehe SALUTE
import { THREE, lin } from './lib.js';

const N = 125, SLOTS = 48, SF = 24, CELL = 0.2, AHEAD = 2.4, PAST = 6.5; // Punkte je Schale, Schalen auf einmal, Zahlen je Schale, Würfeltakt (s), so weit voraus und zurück wird geplant (s)
const HOUR = 3600, START = -7 * HOUR, END = 23 * HOUR, FINALE = 180, SIGN = 12.6, LOUD = 6; // Sekunden ab Mitternacht. LOUD = höchstens so viele Knalle pro Sekunde
const ROT = lin(0xff4a2e), GOLD = lin(0xffc02e), TUERKIS = lin(0x2fd0c0), WEISS = lin(0xfff4e2), VIOLETT = lin(0x9a5cff), BLAU = lin(0x3d8bff);
const PAIRS = [[ROT, GOLD], [GOLD, WEISS], [TUERKIS, WEISS], [VIOLETT, GOLD], [BLAU, WEISS], [ROT, WEISS], [TUERKIS, VIOLETT], [BLAU, GOLD], [VIOLETT, TUERKIS], [GOLD, ROT]];

/* ---------------------------------------------------------------- Uhr */
// ?jetzt=2026-12-31T23:59:30 stellt die Uhr, sie läuft von da an normal weiter
export function clock(search = globalThis.location?.search ?? '', real = () => Date.now()) {
  const wish = +new Date(new URLSearchParams(search).get('jetzt') ?? NaN), off = wish - real();
  return () => new Date(real() + (off || 0));
}
// Sekunden seit dem Jahreswechsel, davor negativ. null = heute ist kein Feuerwerk
export function since(d) {
  const eve = d.getMonth() === 11 && d.getDate() === 31;
  if (!eve && (d.getMonth() || d.getDate() !== 1)) return null;
  const year = d.getFullYear() + (eve ? 1 : 0), t = (d - new Date(year, 0, 1)) / 1000;
  return t >= START && t < END ? { t, year } : null;
}
// Schalen pro Sekunde
export function rate(t) {
  if (t < -11.5) return 0.3 * 5 ** ((1 - t / START) ** 1.5);
  if (t < 0) return 0.35;                          // die Zahlen sollen allein stehen
  if (t < FINALE) return t > FINALE - 12 ? 7 : 6.5;
  return t < 3 * HOUR ? 1.3 - 0.7 * t / (3 * HOUR) : 0.12;
}
const dice = (k) => { let h = Math.imul(k ^ 0x5bd1e995, 0x85ebca6b); return () => { h = (h + 0x6d2b79f5) | 0; let t = Math.imul(h ^ (h >>> 15), 1 | h); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };

/* -------------------------------------------------------------- Formen */
// Jede Form ist eine Zeile in einer Tabelle: für jeden Punkt Richtung mal Reichweite, dazu Farbe (ganze Zahl) und Verspätung (Rest), mit der er dem ersten hinterherfliegt
const TURN = Math.PI * (3 - Math.sqrt(5)), arc = (n, x, y, rx, ry, a, b) => Array.from({ length: n + 1 }, (_, i) => { const w = (a + (b - a) * i / n) * Math.PI / 180; return [x + Math.cos(w) * rx, y + Math.sin(w) * ry]; });
const ball = (i, n, k = 1, low = -1) => { const y = 1 - (i + 0.5) / n * (1 - low), q = Math.sqrt(1 - y * y) * k; return [Math.cos(i * TURN) * q, y * k, Math.sin(i * TURN) * q]; };
// n Punkte im gleichen Abstand auf Linienzügen, abwechselnd links und rechts davon: So wird der Strich kräftig
function beads(paths, n, wide = 0) {
  const seg = paths.flatMap((p) => p.slice(1).map((b, i) => [p[i], b, Math.hypot(b[0] - p[i][0], b[1] - p[i][1])])), all = seg.reduce((s, g) => s + g[2], 0), out = [];
  for (let k = 0, i = 0, done = 0; k < n; k++) {
    const at = (k + 0.5) / n * all;
    while (done + seg[i][2] < at) done += seg[i++][2];
    const [a, b, l] = seg[i], f = (at - done) / l, w = k % 2 ? wide : -wide;
    out.push([a[0] + (b[0] - a[0]) * f - (b[1] - a[1]) / l * w, a[1] + (b[1] - a[1]) * f + (b[0] - a[0]) / l * w]);
  }
  return out;
}
const HEART = Array.from({ length: 97 }, (_, i) => { const a = i / 48 * Math.PI; return [Math.sin(a) ** 3, (13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)) / 16 + 0.12]; });
const SIX = [arc(9, 0.62, -0.42, 1.24, 1.42, 104, 180), arc(28, 0, -0.42, 0.62, 0.58, 180, 540)];
export const DIGITS = [
  [arc(36, 0, 0, 0.62, 1, 90, 450)], [[[-0.42, 0.52], [0.1, 1], [0.1, -1]], [[-0.36, -1], [0.56, -1]]], [[...arc(20, 0, 0.4, 0.6, 0.6, 165, -36), [-0.62, -1], [0.64, -1]]],
  [arc(18, -0.04, 0.5, 0.56, 0.5, 150, -90), arc(20, -0.04, -0.48, 0.64, 0.52, 90, -152)], [[[0.36, -1], [0.36, 1], [-0.66, -0.4], [0.7, -0.4]]], [[[0.54, 1], [-0.46, 1], [-0.54, 0.08], ...arc(20, -0.04, -0.36, 0.64, 0.64, 128, -146)]],
  SIX, [[[-0.62, 1], [0.62, 1], [-0.14, -1]]], [arc(24, 0, 0.5, 0.5, 0.48, -90, 270), arc(26, 0, -0.49, 0.62, 0.51, 90, 450)], SIX.map((p) => p.map(([x, y]) => [-x, -y])),
];
const FORMS = {
  kugel: (i) => (i < 95 ? [...ball(i, 95), 0] : [...ball(i - 95, 30, 0.4), 1]),
  ring: (i) => { const a = i / 80 * 2 * Math.PI; return i < 80 ? [Math.cos(a), Math.sin(a) * 0.36, Math.sin(a) * 0.93, 0] : [...ball(i - 80, 45, 0.4), 1]; },
  palme: (i) => { const w = i % 9, j = Math.floor(i / 9), a = w * TURN, y = 0.3 + 0.6 * (w * 0.618 % 1), q = Math.sqrt(1 - y * y); return [Math.cos(a) * q, y, Math.sin(a) * q, (j ? 0 : 1) + j / 14.5]; },
  doppel: (i) => (i < 75 ? [...ball(i, 75), 0] : [...ball(i - 75, 50, 0.52), 1]),
  knister: (i) => [...ball(i, N, 0.55 + 0.45 * (i * 0.618 % 1)), i % 3 ? 0 : 1],
  weide: (i) => { const w = i % 25, j = Math.floor(i / 25); return [...ball(w, 25, 1, -0.3), (j ? 0 : 1) + j / 5.6]; },
  herz: (() => { const a = beads([HEART], 80, 0.03), b = beads([HEART.map(([x, y]) => [x * 0.55, y * 0.55])], 45); return (i) => (i < 80 ? [...a[i], 0, 0] : [...b[i - 80], 0, 1]); })(),
};
const NAMES = Object.keys(FORMS);
// Reichweite (m), Leben (s), Luftwiderstand, Schwerkraft, Schweif (s), Punktgröße (m), Kette (s: so weit hängt der letzte Punkt zurück), Farbwechsel ab, Knistern
const LOOK = {
  kugel: [58, 2.9, 2.6, 6, 0.24, 2, 0, 0.62, 0], ring: [60, 2.7, 2.8, 5, 0.14, 2.3, 0, 2, 0], palme: [66, 3.1, 1.7, 17, 0.17, 2.7, 0.75, 2, 0], doppel: [64, 2.9, 2.6, 6, 0.2, 2, 0, 2, 0],
  knister: [56, 3.2, 2.4, 5, 0.05, 1.7, 0, 2, 1], weide: [62, 4.3, 1.6, 13, 0.34, 1.8, 1.2, 2, 0], herz: [50, 2.9, 3.4, 3, 0.06, 2.5, 0, 2, 0],
};

/* --------------------------------------------------------- Grafikkarte */
const HEAD = /* glsl */`
  attribute vec4 a, b, c, d, e, f; // Mitte+Zeitpunkt, Reichweite+Leben+Bremse+Schwerkraft, Farbe+Form, zweite Farbe+Steigzeit, Start x, z+Schweif+Größe, Kette+Farbwechsel+Knistern+Halt
  uniform float now;
  varying vec3 col; varying vec3 u;`;
const VERT = /* glsl */`${HEAD}
  uniform sampler2D forms;
  float rnd(float n) { return fract(sin(n * 12.9898 + a.w * 7.233 + a.x) * 43758.5453); }
  vec3 up(float s) { float k = 1. - clamp(s / d.w + 1., 0., 1.); return mix(a.xyz, vec3(e.x, -2., e.y), k * k); }          // steigt schnell und wird oben langsam
  vec3 fly(vec3 to, float s) { float k = b.z, q = 1. - exp(-k * s), g = max(s - f.w, 0.); return a.xyz + to * q - vec3(0., b.w / k * (g - (1. - exp(-k * g)) / k), 0.); }
  void main() {
    float t = now - a.w, i = position.z, r = e.w, on = 1.;
    vec3 p, q; col = c.rgb; u = vec3(position.xy, 0.);
    gl_Position = vec4(0., 0., 9., 1.);           // nichts zu sehen: außerhalb des Bildes
    if (t < 0.) {                                 // Steigflug: Jeder Punkt ist ein Funke, der unterwegs liegen bleibt und verglüht
      float born = i < .5 ? t : (i / ${N}. - 1.) * d.w, age = t - born, life = .22 + .5 * rnd(i);
      if (t < -d.w || age < 0. || age > life) return;
      p = up(born) + vec3(rnd(i + 1.) - .5, 0., rnd(i + 2.) - .5) * age * 5. - vec3(0., 3. * age * age, 0.); q = p + up(born - .03) - up(born);
      on = 1. - age / life; r *= i < .5 ? 1.1 : .75 * on; col = mix(vec3(1., .16, .02), vec3(1., .62, .2), on); u.z = i < .5 ? 1. : .4 * on;
    } else {
      vec4 m = texelFetch(forms, ivec2(int(i + .5), int(c.w + .5)), 0);
      float life = b.y * (f.w > 0. ? 1. : .72 + .28 * rnd(i)), s = t - fract(m.w) * f.x * min(1., t * .8), k = t / life;
      if (k > 1. || s < 0.) return;
      vec3 z = normalize(vec3(-a.x, 0., -a.z)), x = vec3(z.z, 0., -z.x), to = (x * m.x + vec3(0., m.y, 0.) + z * m.z) * b.x;
      p = fly(to, s); q = fly(to, max(s - e.z * (1. + k), 0.));
      col = m.w >= 1. ? d.rgb : mix(c.rgb, d.rgb, smoothstep(-.04, .04, k - f.y));
      float blink = rnd(i + floor(t * 13. + i * .37) * 3.1);
      on = (1. - smoothstep(.7, 1., k)) * (1. - .45 * fract(m.w));
      if (f.w > 0.) { on = (1. - smoothstep(.9, 1., k)) * (.86 + .2 * sin(t * 4.4 - m.x * 3. + a.x * .03) + .5 * step(.93, blink)); } // Zahlen stehen still und schimmern
      else if (f.z > 0. && k > .22) { on *= blink > .62 ? 1.35 : .3; p += (vec3(rnd(i + 5.), rnd(i + 6.), rnd(i + 7.)) - .5) * 7. * step(.62, blink); q = p; }
      else on *= mix(1., .55 + .9 * step(.45, blink), smoothstep(.55, .75, k));
      r *= on; u.z = max(exp(-t * 7.), f.w > 0. ? .35 * step(.93, blink) : 0.);
    }
    // Ein Drachenviereck: vorn stumpf, hinten so lang, wie der Funke gerade schnell ist. Steht er still, bleibt eine Raute
    vec3 see = p - cameraPosition, run = p - q + vec3(1e-4, 2e-4, 0.); float far = length(see);
    r = max(r, far * .9 * on / (projectionMatrix[1][1] * 360.));
    vec3 side = normalize(cross(run, see)), along = normalize(cross(see, side)) * r;
    p = position.y < -.5 ? q - along : p + side * position.x * r + along * max(position.y, 0.);
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
  }`;
const FRAG = /* glsl */`
  varying vec3 col; varying vec3 u;               // u.z = wie weiß er glüht
  void main() {
    float core = step(abs(u.x) + abs(u.y), .5);    // heller Kern, satter Rand, mit klarer Kante wie lackiert
    vec3 k = mix(col * .92, min(col * 1.12 + .10, vec3(1.25)), core);
    gl_FragColor = vec4(mix(k, vec3(1.15, 1.08, .95), min(u.z, 1.) * .85), 1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;
// Der Schein: eine matte Scheibe um jede Schale. Sie hellt auch die Wolken dahinter auf
const HALO_VERT = /* glsl */`${HEAD}
  void main() {
    float t = now - a.w, k = t / b.y;
    gl_Position = vec4(0., 0., 9., 1.); u = position; col = vec3(0.);
    if (t < 0. || k > (f.w > 0. ? 1. : .5)) return; // nur am Anfang und nicht größer als die Schale: Große durchsichtige Flächen kosten auf schwachen Rechnern viel
    float s = f.w > 0. ? .12 : (.16 * exp(-t * 5.) + .14 * (1. - 2. * k)) * min(1., t * 30.), q = b.x * (f.w > 0. ? 1.3 : .5 + .7 * (1. - exp(-b.z * t)));
    col = mix(c.rgb, d.rgb, .3) * s;
    gl_Position = projectionMatrix * (viewMatrix * vec4(a.xyz, 1.) + vec4(position.xy * q, 0., 0.));
  }`;
const HALO_FRAG = /* glsl */`
  varying vec3 col; varying vec3 u;
  void main() { float r = max(0., 1. - dot(u.xy, u.xy)); gl_FragColor = vec4(col * r * r, 1.); }`;

function table() {
  const rows = [...NAMES.map((n) => Array.from({ length: N }, (_, i) => FORMS[n](i))), ...DIGITS.map((p) => beads(p, N, 0.055).map(([x, y], i) => [x, y, 0, i % 5 ? 0 : 1]))];
  const tex = new THREE.DataTexture(new Float32Array(rows.flat(2)), N, rows.length, THREE.RGBAFormat, THREE.FloatType);
  tex.needsUpdate = true;
  return tex;
}
function net(corners, index, count, attrs, mat, name, order) {
  const g = new THREE.InstancedBufferGeometry(), pos = [], idx = [];
  for (let i = 0; i < count; i++) { for (const [x, y] of corners) pos.push(x, y, i); idx.push(...index.map((k) => k + i * 4)); }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  for (const [k, v] of attrs) g.setAttribute(k, v);
  g.instanceCount = 0;
  const m = new THREE.Mesh(g, mat);
  m.frustumCulled = false; m.name = name; m.renderOrder = order;
  return m;
}

/* --------------------------------------------------------- Neujahrslauf */
// Raketen im Ziel: [s nach dem Ziel, Richtung ab dem Blick (rad, plus = links, denn rechts steckt der Lieferschein), Höhe (m), Sorte aus SKY in modules/weapons/timing.js].
// Es sind die vom Siegertreppchen, samt Klang (modules/weapons/fx/boom.js): Sie sind für den hellen Tag gemacht, die Funken oben für die Nacht. Sorte 7 schreibt 2027 an den Himmel, in anderen Jahren kommt dafür ein Herz
const SALUTE = [[0.3, 0.08, 16, 7], [1.3, 0.6, 18, 0], [2, -0.24, 20, 4], [2.8, 0.32, 20, 3], [3.5, 0.7, 16, 2], [4.2, 0.02, 17, 5], [5.1, 0.38, 17, 1]], AWAY = 50;

/* ------------------------------------------------------------ Feuerwerk */
export function createSilvester({ scene, bus, now = clock(), known = () => false }) { // known(Jahr): schon gegrüßt, etwa um Mitternacht auf einer anderen Karte
  let site = null, year = 0, last = null, next = 0, base = 0, rest = 0, said = null, shown = null, born = null, count = 0, group = null, sparks, halo, buf, ship = null, sea = null, on = false;
  const A = new Float32Array(SLOTS * SF), until = new Float64Array(SLOTS).fill(-Infinity), bang = new Float64Array(SLOTS).fill(Infinity), big = new Uint8Array(SLOTS), form = new Uint8Array(SLOTS), heard = [], U = { now: { value: 0 } };

  function build() {
    buf = new THREE.InstancedInterleavedBuffer(A, SF).setUsage(THREE.DynamicDrawUsage);
    const attrs = ['a', 'b', 'c', 'd', 'e', 'f'].map((k, i) => [k, new THREE.InterleavedBufferAttribute(buf, 4, i * 4)]);
    sparks = net([[0, 1], [1, 0], [0, -1], [-1, 0]], [0, 3, 1, 3, 2, 1], N, attrs, new THREE.ShaderMaterial({ uniforms: { ...U, forms: { value: table() } }, vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide }), 'silvester-funken', 0);
    halo = net([[-1, -1], [1, -1], [1, 1], [-1, 1]], [0, 1, 2, 0, 2, 3], 1, attrs, new THREE.ShaderMaterial({ uniforms: U, vertexShader: HALO_VERT, fragmentShader: HALO_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, premultipliedAlpha: true }), 'silvester-schein', 1);
    group = new THREE.Group(); group.add(sparks, halo);
  }

  // Eine Schale eintragen. t0 = Zeitpunkt des Knalls, k = Größe, loud = 1 klein, 2 groß, 0 stumm
  function put(t0, x, y, z, f, k, [c, c2], { rise = 0, dx = 0, hold = 0, loud = 0, lay = LOOK[f], row = NAMES.indexOf(f) } = {}) {
    let i = 0;
    for (let j = 0, least = Infinity; j < SLOTS; j++) { if (until[j] < last) { i = j; break; } if (until[j] < least && form[j] < NAMES.length) { i = j; least = until[j]; } } // alles belegt: Die Schale weicht, die ohnehin gleich erlischt, eine Zahl nie
    const [R, life, drag, grav, trail, size, chain, turn, crackle] = lay, l = Math.hypot(x, z) || 1;
    A.set([x, y, z, t0 - base, R * k, life, drag, grav, ...c, row, ...c2, rise, x - z / l * dx, z + x / l * dx, trail, size * k, chain, turn, crackle, hold], i * SF);
    until[i] = t0 + life; bang[i] = loud && t0 > last ? t0 : Infinity; big[i] = loud > 1 ? 1 : 0; form[i] = row;
    buf.needsUpdate = true;
  }
  // Was in der k-ten Fünftelsekunde platzt. Im Finale kommt alle vier Sekunden ein Fächer dazu: fünf gleiche nebeneinander, zuletzt alle zwei
  function plan(k) {
    const r = dice(k), R = (a, b) => a + r() * (b - a), any = (list) => list[Math.floor(r() * list.length)], t = (k + r()) * CELL, big = t >= 0 && t < FINALE, last10 = big && t > FINALE - 10;
    if (t < START || t >= END) return;
    const one = (t0, turn, d, f, pair, size) => {
      if (t0 > -13 && t0 < (born ?? 0) + SIGN + 1) { const w = Math.atan2(Math.sin(turn - site.sign), Math.cos(turn - site.sign)), s = w > 1.571 ? w - Math.PI : w < -1.571 ? w + Math.PI : w; if (Math.abs(s) < 0.62) turn += (s < 0 ? -1 : 1) * 0.62 - s; } // die Zahlen bleiben frei
      put(t0, Math.cos(turn) * d, 58 + LOOK[f][0] * size + R(0, 42), Math.sin(turn) * d, f, size, pair, { rise: big ? R(1.2, 1.7) : R(1.5, 2.1), dx: R(-16, 16), loud: size > 1.1 ? 2 : 1 }); // der untere Rand bleibt über den Dächern
    };
    if (big && k % (last10 ? 10 : 20) === 0) {
      const f = k ? any(NAMES) : 'kugel', p = any(PAIRS), mid = R(site.from + 0.5, site.to - 0.5), n = k ? 5 : 8; // um Mitternacht gleich acht über die ganze Skyline
      for (let i = 0; i < n; i++) one(k * CELL + (k ? i * 0.09 : 0), k ? mid + (i - 2) * 0.24 : site.from + (site.to - site.from) * (i + 0.5) / n, 350, f, p, 1.15);
    }
    if (r() > rate(t) * CELL) return;
    const f = any(last10 ? ['weide', 'palme', 'kugel', 'doppel'] : NAMES), p = any(PAIRS), where = r();
    if (where < 0.12 && ship && Math.abs(ship.position.x) < 260) put(t, ship.position.x + R(-50, 50), R(62, 84), ship.position.z, f, 0.55, p, { rise: R(1.2, 1.6), dx: R(-8, 8), loud: 1 }); // vom Containerriesen
    else if (where < 0.34) one(t, site.to + (site.from + 2 * Math.PI - site.to) * r(), R(290, 400), f, p, R(0.7, 1)); // draußen auf dem Meer
    else one(t, R(site.from, site.to), R(320, 430), f, p, R(0.75, 1.3));
  }
  // Zahl aus Lichtpunkten, einmal über der Skyline und einmal gegenüber. H = halbe Höhe in m. menu = Blickrichtung im Menü: Dort ist weniger Himmel zu sehen, also steht sie kleiner, tiefer und genau in der Mitte
  function sign(text, t0, life, H, pair, menu) {
    const inMenu = menu !== null, y = site.y * (inMenu ? 0.8 : 1); if (inMenu) H *= 0.66;
    for (const turn of inMenu ? [menu] : [site.sign, site.sign + Math.PI]) {
      const x = Math.cos(turn) * site.far, z = Math.sin(turn) * site.far;
      [...text].forEach((n, i) => { const q = (i - (text.length - 1) / 2) * 1.76 * H; put(t0, x - Math.sin(turn) * q, y, z + Math.cos(turn) * q, n, 1, pair, { lay: [H, life, 8, 26, 0.02, H * 0.058, 0, 2, 0], row: NAMES.length + +n, hold: life - (life > 2 ? 1 : 0.22) }); });
    }
  }

  // Schein auf dem Wasser: js/scenery.js spiegelt alles, was am Horizont leuchtet, aus einem Bild von 1 Punkt Höhe, einmal rundherum. Dort kommen die Schalen dazu
  function shine(t, top) {
    if (!sea) return;
    const d = sea.tex.image.data, W = d.length / 4;
    d.set(sea.dry); sea.tex.needsUpdate = true;
    for (let i = 0; i < top; i++) {
      const o = i * SF, s = t - base - A[o + 3], life = A[o + 5];
      if (s < 0 || s > life || until[i] < t) continue;
      const k = 200 * (1 - s / life) * Math.min(1, s * 12), u = Math.atan2(A[o + 2], A[o]) / 6.28318531 * W, w = A[o + 4] * 0.8 / Math.hypot(A[o], A[o + 2]) / 6.28318531 * W;
      for (let j = Math.ceil(u - w); j <= u + w; j++) { const g = k * (1 - ((j - u) / w) ** 2) ** 2, q = (j + W) % W * 4; d[q] = Math.min(255, d[q] + g * A[o + 8]); d[q + 1] = Math.min(255, d[q + 1] + g * A[o + 9]); d[q + 2] = Math.min(255, d[q + 2] + g * A[o + 10]); }
    }
  }

  // salute = Jahr des Neujahrslaufs oder 0, goal = so viele Sekunden ist das Ziel her, null = noch keiner da oder alles abgebrannt
  let salute = 0, goal = null;
  bus.on('course', (d) => { if (d.what === 'finish' && salute) goal = 0; else if (d.what === 'start' || d.what === 'restart') goal = null; }); // wer hinter dem Ziel ins Wasser fällt, sieht den Rest vom Checkpoint aus
  bus.on('match', () => { goal = null; });
  function greet(dt, camera) {
    if (globalThis.document?.body.classList.contains('spielt') === false) return; // Pause: Da steht auch der Himmel still
    const c = camera.position, v = camera.matrixWorld.elements, yaw = Math.atan2(v[8], v[10]), dip = Math.max(Math.min(-v[9] / Math.hypot(v[8], v[10]), 0) * AWAY, -17), from = goal; goal += dt; // dip: Wer beim Landen nach unten schaut, sieht sie sonst nicht
    SALUTE.forEach(([at, turn, up, kind], i) => {
      if (at < from || at >= goal) return;
      const n = 2e6 + i * 8 + (kind === 7 && salute !== 2027 ? 5 : kind); // ab 2e6 ist es Feuerwerk, der Rest nach acht die Sorte
      bus.emit('boom', { id: 'r:feuerwerk', slot: 3, n, x: c.x - Math.sin(yaw + turn) * AWAY, y: c.y + up + dip, z: c.z - Math.cos(yaw + turn) * AWAY, r: 5, nx: 0, ny: 1, nz: 0, foot: null, replay: true });
    });
    if (goal > SALUTE.at(-1)[0]) goal = null;
  }

  function clear() { until.fill(-Infinity); bang.fill(Infinity); shown = null; }
  function off() { if (group) scene.remove(group); if (on) { clear(); shine(0, 0); } on = false; last = null; }
  // Der Himmel von jetzt, von Grund auf neu: beim ersten Mal, nach einem Tab im Hintergrund, wenn jemand die Uhr stellt
  function fill(t) { clear(); base = Math.floor(t); last = t; next = Math.floor((t - PAST) / CELL); }

  return {
    get active() { return on; },
    get sign() { return on && last > -10.5 && last < (born ?? 0) + SIGN; }, // gerade stehen Zahlen am Himmel
    // map.silvester = { sign: Richtung der Zahlen, from, to: Skyline von bis (alles in rad, x = cos, z = sin), far: Abstand, y: Höhe der Zahlen }
    setMap(map) {
      off(); site = map?.silvester ?? null; rest = 0; ship = sea = goal = null; salute = map?.salute ?? 0;
      if (site && since(now())) { if (!group) build(); scene.add(group); } // gleich mit der Karte, dann übersetzt js/warm.js die Shader mit
      if (site) scene.traverse((o) => { const tex = o.material?.uniforms?.ufer?.value; ship ??= o.userData.ship ?? null; if (tex) sea = { tex, dry: tex.image.data.slice() }; });
    },
    update(dt, camera) {
      if (goal !== null) greet(dt, camera);
      if (!site || (!on && (rest -= dt) > 0)) return;
      const s = since(now());
      if (!s) { off(); rest = 1; return; }        // kein Silvester: nur einmal pro Sekunde auf die Uhr schauen
      let { t } = s;
      if (!group) build();
      if (!on || Math.abs(t - last) > 1.5 || s.year !== year) { if (last - t > 20) said = null; if (!on) scene.add(group); on = true; year = s.year; fill(t); } // Uhr von Hand zurückgestellt: alles noch mal
      t = last = Math.max(t, last);               // stellt sich die Uhr ein paar Millisekunden zurück, wartet der Himmel
      if (t < -10.5) said = null;
      if (born > t) born = null;
      if (t >= -10 && t < FINALE) {
        const left = t < 0 ? Math.ceil(-t) : 0;
        if (!left) born ??= t < 1 ? 0 : t;        // wer später kommt, sieht die Jahreszahl trotzdem
        if (shown !== left) {
          shown = left; const v = camera.matrixWorld.elements, menu = camera.view?.enabled ? Math.atan2(-v[10], -v[8]) : null; // so verschiebt js/main.js dort die Bildmitte
          if (left) sign(String(left), -left, 1, 38, [PAIRS[left % 3][0], WEISS], menu); else if (t < born + SIGN) sign(String(year), born, SIGN, 34, [GOLD, WEISS], menu);
        }
        if (said === null || left < said) {
          const old = known(s.year); // vor year, denn js/main.js merkt sich den Gruß dabei
          said = left; bus.emit('year', { left });
          if (!left && !old) bus.emit('call', { to: null, big: 'Frohes neues Jahr!', mid: '', small: '', tone: '' });
        }
      }

      while (next * CELL < t + AHEAD) plan(next++);

      let top = 0;
      for (let i = 0; i < SLOTS; i++) {
        if (until[i] < t) continue;
        top = i + 1;
        if (bang[i] > t) continue;
        bang[i] = Infinity; count++;
        while (heard.length && (heard[0] <= t - 1 || heard[0] > t)) heard.shift();
        if (heard.length >= LOUD) continue;
        heard.push(t);
        const x = A[i * SF], y = A[i * SF + 1], z = A[i * SF + 2], c = camera.position;
        bus.emit('sky', { x, y, z, big: !!big[i], n: count, wait: Math.hypot(x - c.x, y - c.y, z - c.z) / 340, form: NAMES[form[i]] });
      }
      U.now.value = t - base;
      if (top || sparks.geometry.instanceCount) shine(t, top);
      sparks.geometry.instanceCount = halo.geometry.instanceCount = top;
    },
  };
}
