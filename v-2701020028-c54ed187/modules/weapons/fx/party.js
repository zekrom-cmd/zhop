// Alles, was feiert oder spritzt: Das Eilpaket platzt mit Konfetti, letzte Stufe der Waffenleiter, Hopfenrausch, Kugeln und Raketen im Wasser.
// Ein einziges Netz mit höchstens 300 Teilen. Jedes Teil ist ein Streifen aus 5 Querschnitten mit je 4 Ecken, was daraus wird, sagt seine Art:
//   Papier und Pappe   trudeln, landen flach und bleiben liegen, auf dem Wasser schaukeln sie mit den Wellen
//   Luftschlange       STRIP Stücke hintereinander auf derselben Bahn. Schnell ist sie gestreckt, langsam kringelt sie sich
//   Ring, Fontäne      stehen auf dem Wasser
//   Tropfen            Spindel in Flugrichtung, mit Leuchten ein Funke
// Die Bahn steht beim Start fest und die Grafikkarte rechnet sie aus der Uhr: gleich bei 20 und 240 Bildern pro Sekunde, und pro Bild fast umsonst.
// Vom Paket selbst zeichnet js/parcel.js Ringe und Staub, den Sturz ins Wasser js/fx.js. Hier kommt nur dazu, was fehlt.
import { THREE, lin, clamp } from '../../../js/lib.js';
import { ROCKET_COLORS } from '../timing.js';
import { airOf } from '../kit.js';

const PINK = lin(0xff3d8b), WHITE = lin(0xfdf9f2), CARD = lin(0xc89a62), GOLD = lin(0xffc02e), FOAM = lin(0xf4fcfb), SEA = lin(0xa9dfe2);
const TOOL = [0xe04a2f, 0xfdf9f2, 0x23a19a].map(lin); // letzte Stufe der Waffenleiter: Lack der Rohrzange. Pink gehört dem Paket
const LIGHT = ROCKET_COLORS.map((h) => { const c = lin(h), k = 1.25 / Math.max(...c); return c.map((v) => v * k); });
const PAPER = 0, BOARD = 1, STREAMER = 2, RING = 3, JET = 4, DROP = 5, OWN = 0.5; // OWN: Ort und Tempo gelten vor der Kamera statt in der Welt
const N = 24, STRIP = 8, DIRS = 12, NEVER = 999, TAU = Math.PI * 2; // Zahlen pro Teil, Stücke je Luftschlange, Richtungen für die Wände, „landet nie“

/* ------------------------------------------------------------- Grafikkarte */
const HEAD = /* glsl */`
  uniform float now, sea, waves;
  attribute vec4 a, b, c, d, e, f; // Ort+Start, Tempo+Leben, Farbe+Art, Boden (Leuchten, Gefälle x, z, Landung), Breite+Länge+Bremse+Schwerkraft, je nach Art
  varying vec4 vLook;              // Glanz, Leuchten, Lage längs, Klebeband
  float rnd(float n) { return fract(sin(n * 12.9898 + f.x * 78.233) * 43758.5453); }
  vec3 path(float t, out vec3 v) {
    float q = exp(-e.z * t), s = (1. - q) / e.z;
    v = b.xyz * q; v.y -= e.w * s;
    return a.xyz + b.xyz * s - vec3(0., e.w / e.z * (t - s), 0.);
  }
  float swell(vec2 p) { return waves * (sin(p.x * .21 + sea * .9) * .16 + sin(p.y * .27 - sea * 1.1 + p.x * .11) * .15 + sin((p.x + p.y) * .53 + sea * 1.7) * .07); } // wie buildSea() in js/scenery.js
  float pixel(float far) { return far / (projectionMatrix[1][1] * 360.); } // so groß ist dort ein Bildpunkt bei 720 Zeilen`;

const BODY = /* glsl */`
  vec3 transformed = vec3(0., -1e4, 0.);
  float t = now - a.w, kind = floor(c.w + .1), X = position.x, R = position.y, Y = position.z; // quer -1 oder 1, längs 0..1, Seite 1 oben, -1 unten
  bool own = fract(c.w + .1) > .3;
  vColor = c.rgb; vLook = vec4(0., .16, R, 0.);
  if (t > 0. && t < b.w) {
    vec3 v, p, q = vec3(0.), S, T, U;
    float left = 1. - smoothstep(b.w - .4, b.w, t), L = d.w, r = R - .5;
    if (kind < 1.5) {                              // Papier und Pappe
      bool card = kind > .5;
      float k = min(t, L), lie = smoothstep(0., card ? .24 : .16, t - L), go = card ? k : k - (1. - exp(-3. * k)) / 3., turn = card ? 6.2832 : 3.1416;
      p = path(k, v);
      // Es fliegt mit der Spitze voran los und trudelt erst, wenn die Luft es gebremst hat. Beim Landen dreht es sich auf die nächste flache Lage
      float yaw = atan(b.x, b.z) + go * (rnd(1.) - .5) * 5., nick = atan(b.y, length(b.xz)) + go * f.y * (.3 + .5 * rnd(2.)), roll = rnd(3.) * 6.2832 + go * f.y;
      nick = mix(nick, floor(nick / turn + .5) * turn, lie); roll = mix(roll, floor(roll / turn + .5) * turn, lie);
      S = vec3(cos(yaw), 0., -sin(yaw)); T = vec3(sin(yaw) * cos(nick), sin(nick), cos(yaw) * cos(nick)); U = cross(T, S);
      vec3 side = S * cos(roll) + U * sin(roll); U = U * cos(roll) - S * sin(roll); S = side;
      if (!card) p.xz += vec2(cos(yaw), -sin(yaw)) * sin(k * (2.4 + 2. * rnd(4.)) + rnd(5.) * 6.28) * .28 * smoothstep(.4, 1.4, k) * (1. - smoothstep(L - .7, L, k));
      float far = distance(p, cameraPosition), big = max(1., pixel(far) * (card ? 3.4 : 2.7) / e.x) * smoothstep(.3, 1.6, far);
      if (own) big = smoothstep(.35, .6, length(p.xy * vec2(projectionMatrix[0][0], projectionMatrix[1][1]) / p.z)); // nie im Fadenkreuz
      float wid = e.x * big * left, len = e.y * big * left * (card ? 1. : 1. + 2.2 * exp(-7. * k)), thick = card ? .026 * big * left : 0., x = X * .5 * wid, z = r * len, y = Y * .5 * thick;
      if (card) {
        x += X * wid * (rnd(R * 40. + X * 3. + 10.) - .5) * .55; z += len * (rnd(R * 40. + X * 5. + 20.) - .5) * .24; // gerissene Kanten
        if (r > .01) { y += z * sin(f.z); z *= cos(f.z); }                             // geknickt
      } else { y += f.z * e.y * big * left * (.25 - r * r); x *= mix(1., sqrt(1.02 - 3.3 * r * r), f.w); } // gewölbt, manche rund
      q = S * x + U * y + T * z;
      float hop = clamp((t - L) / .26, 0., 1.), rest = thick * .5 + .014 + .02 * rnd(6.) + (U.y < 0. ? f.z * e.y * big * left * .25 : 0.);
      p.y += lie * (rest + (d.y > 5. ? .06 + swell(p.xz + q.xz) : d.y * q.x + d.z * q.z)) + (card ? f.w * hop * (1. - hop) * 4. : 0.);
      if (Y < 0.) vColor = card ? c.rgb * .68 : mix(c.rgb, vec3(.98, .95, .89), d.x);
      vLook = card ? vec4(.04, .14, R, d.x) : vec4(1.6, .5, R, 0.);
    } else if (kind < 2.5) {                       // Luftschlange: f.y = welches Stück, f.z = Sekunden je Stück, f.w = alle zusammen
      float s = (f.y + R) * f.z, k = clamp(t - s, 0., L), lie = smoothstep(0., .1, t - s - L), m = s / f.w - .5, w = 34.6 / f.w, real = 2.6 / f.w;
      p = path(k, v);
      vec3 ref = normalize(vec3(b.z, 0., -b.x) + 1e-4), A = normalize(v + 1e-4); U = cross(A, ref);
      float speed = length(v), o = sqrt(max(real * real - speed * speed, .1)) / w * (.65 + .7 * (m + .5)), an = s * w + k * 2.6 + rnd(1.) * 6.28;
      vec3 er = U * cos(an) + ref * sin(an);
      T = normalize(-A * speed + (ref * cos(an) - U * sin(an)) * o * w); S = cross(er, T);
      p += er * o + ref * (m * .55 * smoothstep(0., .8, k) + sin(k * 3. + rnd(2.) * 6.28) * .22 * smoothstep(.3, 1.2, k) * (1. - smoothstep(L - .6, L, k)));
      float far = distance(p, cameraPosition), wid = max(e.x, pixel(far) * 2.) * smoothstep(.3, 1.4, far) * left * smoothstep(0., .03, t - s);
      q = S * X * .5 * wid;
      p.y += lie * (wid * .5 + .012 + (d.y > 5. ? .04 + swell(p.xz) : d.y * er.x * o + d.z * er.z * o));
      if (Y < 0.) vColor = mix(c.rgb, vec3(.98, .95, .89), d.x);
      vLook = vec4(1., .45, R, 0.);
    } else if (kind < 3.5) {                       // Ring: ein kleiner Wall, der über die Wellen läuft. f.y = welches Stück, f.z = Anteil am Kreis
      float u = t / b.w, w = max(e.x * (1. - u), pixel(distance(a.xyz, cameraPosition)) * 1.6 * (1. - u)), o = e.y * (1. - pow(1. - u, 2.6)) - (Y > 0. ? .5 * w : X > 0. ? 0. : w), an = (f.y + R) * f.z * 6.2832;
      p = a.xyz + vec3(cos(an), 0., sin(an)) * max(o, 0.);
      p.y += swell(p.xz) + .03 + (Y > 0. ? w * .36 + .05 : 0.); // das Meer ist gröber gerastert als die Formel
      vLook.y = .34;
    } else if (kind < 4.5) {                       // Fontäne: schießt hoch, fällt in sich zusammen. f.yzw = Licht der Rakete
      float u = t / b.w, up = sin(3.1416 * pow(u, .52)), far = distance(a.xyz, cameraPosition), hot = exp(-6. * t);
      T = normalize(b.xyz); S = normalize(cross(T, vec3(sin(f.x * 50.), .1, cos(f.x * 50.)))); U = cross(T, S);
      float thin = smoothstep(.15, .6, u), w = max(e.x, pixel(far) * 2.2) * min(1., u * 14.) * (1. - smoothstep(.7, 1., u)) * (R < .1 ? 1.5 - .6 * thin : R < .3 ? 1. - .6 * thin : R < .6 ? .72 - .22 * thin : R < .8 ? .5 + .24 * thin : .2 + .1 * thin);
      R = 1. - (1. - R) * (1. - R);                // Querschnitte zur Kuppe hin enger
      float an = R * (rnd(1.) - .5) * 3.; vec3 side = S * cos(an) + U * sin(an); U = U * cos(an) - S * sin(an); S = side; // verdreht und krumm, sonst wird es ein Pfeiler
      p = a.xyz + T * e.y * up * R + S * sin(R * 4.) * w * .22; p.y += swell(a.xz) - .12 - (1. - T.y) * e.y * R * R * u * .7;
      q = (S * X + U * Y) * .5 * w;
      vColor = mix(vec3(.2, .56, .58), c.rgb, smoothstep(-.05, .75, R)); vLook.y = .42;
      if (f.y > 0.) { vColor = mix(vColor, f.yzw, hot * (1. - .75 * R)); vLook.y = mix(.42, .95, hot); }
    } else {                                       // Tropfen und Funken. d.x = Leuchten
      p = path(t, v);
      float speed = length(v) + 1e-3, far = own ? 1. : distance(p, cameraPosition), hot = exp(-6. * t), pop = min(1., t * 22.) * (1. - smoothstep(b.w * .55, b.w, t)), w = max(e.x, own ? 0. : pixel(far) * 1.7);
      T = v / speed; S = normalize(cross(T, vec3(sin(f.x * 50.), .1, cos(f.x * 50.)))); U = cross(T, S);
      q = (S * X + U * Y) * .5 * w * pop * sin(3.1416 * pow(R, .8)) + T * r * max(e.y, w) * (own ? pop : 1. + speed * .06);
      if (f.y > 0.) vColor = mix(c.rgb, f.yzw, hot);
      vLook.y = max(d.x, f.y > 0. ? max(hot, .42) : .42);
    }
    transformed = own ? cameraPosition + (p + q) * mat3(viewMatrix) : p + q;
  }`;

// Beleuchtet wie der Rest der Welt, dazu Glanz: Die Sonne blitzt auf, wenn ein Schnipsel richtig steht
function material(uniforms) {
  const m = new THREE.MeshPhongMaterial({ flatShading: true, vertexColors: true, specular: 0xfff2dc, shininess: 26, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${HEAD}`).replace('#include <color_vertex>', 'vColor = vec3(1.);')
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0., 1., 0.);').replace('#include <begin_vertex>', BODY);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 dim; varying vec4 vLook;')
      .replace('#include <color_fragment>', `#include <color_fragment>\nif (vLook.w > 0.) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(${PINK.map((v) => v.toFixed(4))}), step(abs(vLook.z - vLook.w), .13));`)
      .replace('#include <specularmap_fragment>', 'float specularStrength = vLook.x;')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * vLook.y * (1. - .62 * dim * (1. - smoothstep(.5, .9, vLook.y))); diffuseColor.rgb *= max(0., 1. - vLook.y);'); // nachts leuchtet Papier nur noch schwach, was brennt wie immer
  };
  m.customProgramCacheKey = () => 'party';
  return m;
}

function strip() { // 5 Querschnitte mit den Ecken oben links, oben rechts, unten rechts, unten links
  const pos = [], idx = [], g = new THREE.InstancedBufferGeometry();
  for (let r = 0; r < 5; r++) for (const [x, y] of [[-1, 1], [1, 1], [1, -1], [-1, -1]]) pos.push(x, r / 4, y);
  const quad = (p, q, r, s) => idx.push(p, q, r, p, r, s);
  for (let i = 0; i < 16; i += 4) { quad(i, i + 4, i + 5, i + 1); quad(i + 3, i + 2, i + 6, i + 7); quad(i + 5, i + 6, i + 2, i + 1); quad(i, i + 3, i + 7, i + 4); }
  quad(1, 2, 3, 0); quad(16, 19, 18, 17);
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  return g;
}

/* ------------------------------------------------------------------ Effekte */
export function createPartyFx({ scene, P, world, rand }) {
  const WET = { from: 0, size: 90, at: 0, until: 0 }, DRY = { from: 90, size: 210, at: 0, until: 0 }; // Kurzes (Wasser, eigenes Bild) überschreibt nie, was noch segelt
  const A = new Float32Array((WET.size + DRY.size) * N), buf = new THREE.InstancedInterleavedBuffer(A, N).setUsage(THREE.DynamicDrawUsage), geo = strip();
  ['a', 'b', 'c', 'd', 'e', 'f'].forEach((k, i) => geo.setAttribute(k, new THREE.InterleavedBufferAttribute(buf, 4, i * 4)));
  const air = airOf(scene), U = { now: { value: 0 }, sea: { value: 0 }, waves: { value: 0 }, dim: { value: air.dim } }, mesh = new THREE.Mesh(geo, material(U)), range = { start: 0, count: 0 };
  mesh.frustumCulled = mesh.visible = false; mesh.receiveShadow = true; mesh.name = 'fx-party'; geo.instanceCount = 0;
  scene.add(mesh);
  let W, clock = null, now = 0, cam = null; // W = undefined: noch keine Karte gesehen. clock = Uhr des Meeres
  const free = new Float32Array(DIRS), todo = new Int16Array(256);
  let head = 0, tail = 0, high = 99, base = 0;

  const touch = (from, to) => { // nur das Neue wandert zur Grafikkarte
    if (buf.updateRanges.length) { to = Math.max(to, range.start + range.count); from = Math.min(from, range.start); }
    range.start = from; range.count = to - from; buf.updateRanges[0] = range; buf.needsUpdate = true;
  };
  function clear() { A.fill(0); now = WET.at = WET.until = DRY.at = DRY.until = 0; head = tail; touch(0, A.length); }
  // Platz holen und eintragen, was alle haben. Ist nichts mehr zu sehen, beginnt die Uhr von vorn und bleibt so genau
  function put(Z, kind, x, y, z, vx, vy, vz, life, col, wid, len, drag, grav, late = 0) {
    if (now > WET.until && now > DRY.until) clear();
    const o = (Z.from + Z.at) * N;
    Z.at = (Z.at + 1) % Z.size; Z.until = Math.max(Z.until, now + late + life);
    A[o] = x; A[o + 1] = y; A[o + 2] = z; A[o + 3] = now + late; A[o + 4] = vx; A[o + 5] = vy; A[o + 6] = vz; A[o + 7] = life;
    A[o + 8] = col[0]; A[o + 9] = col[1]; A[o + 10] = col[2]; A[o + 11] = kind; A[o + 12] = A[o + 13] = A[o + 14] = 0; A[o + 15] = NEVER;
    if (air.night) { const t = kind % 1 ? air.near : air.tint(x, y, z); for (let i = 0; i < 3; i++) A[o + 8 + i] *= t[i]; } // Lampenlicht
    A[o + 16] = wid; A[o + 17] = len; A[o + 18] = drag; A[o + 19] = grav; A[o + 20] = Math.random(); A[o + 21] = A[o + 22] = A[o + 23] = 0;
    touch(o, o + N);
    return o;
  }

  /* Boden und Wände */
  // Wann ist das Teil auf Höhe y? Die Bahn hat keine Umkehrformel, ein paar Schritte Newton reichen
  function fall(o, y) {
    const k = A[o + 18], g = A[o + 19], vy = A[o + 5], h = A[o + 1] - y;
    let t = Math.max(0.15, (h + vy / k) * k / g + 1 / k);
    for (let i = 0; i < 6; i++) { const q = Math.exp(-k * t), s = (1 - q) / k; t -= (h + vy * s - g / k * (t - s)) / Math.min(-0.2, vy * q - g * s); t = Math.max(0.1, t); }
    return Math.min(t, NEVER);
  }
  // Ein Strahl nach unten, dort wo es ungefähr landet. Eine Luftschlange fragt nur einmal
  function land(i) {
    const o = i * N, k = A[o + 18], guess = fall(o, base), s = (1 - Math.exp(-k * guess)) / k, x = A[o] + A[o + 4] * s, z = A[o + 2] + A[o + 6] * s, top = Math.max(A[o + 1], base) + 0.4;
    const H = W?.ray(x, top, z, 0, -1, 0, 60), sea = W?.water ?? -1e9;
    let y = H?.brush ? top - H.t : -1e9, gx = 0, gz = 0;
    if (H?.brush && H.ny > 0.4) { gx = -H.nx / H.ny; gz = -H.nz / H.ny; }
    if (y < sea) { y = sea; gx = 9; }              // 9 heißt: schwimmt
    if (y < -1e8) return;
    const t = fall(o, y);
    if (t > guess + 6) return;                     // Abgrund: Es fällt weiter und verschwindet unterwegs
    const end = o + N * (A[o + 11] === STREAMER ? STRIP : 1);
    for (let q = o; q < end; q += N) { A[q + 7] += t - guess; A[q + 13] = gx; A[q + 14] = gz; A[q + 15] = t; }
    DRY.until = Math.max(DRY.until, A[o + 3] + A[o + 7]); touch(o, end);
  }
  const ask = (o) => { todo[tail] = o / N; tail = (tail + 1) % todo.length; };
  // Wie viel Platz ist um den Ort? Sonst flöge das Konfetti durch die Containerwand
  function room(x, y, z) {
    for (let i = 0; i < DIRS; i++) { const n = i / DIRS * TAU; free[i] = Math.min(12, W?.ray(x, y, z, Math.cos(n), 0, Math.sin(n), 12).t ?? 12); }
    high = Math.min(12, W?.ray(x, y, z, 0, 1, 0, 12).t ?? 12); base = y - Math.min(3, W?.ray(x, y, z, 0, -1, 0, 3).t ?? 1);
  }

  /* Papier, Pappe, Luftschlangen */
  const V = { x: 0, y: 0, z: 0 };
  // Tempo in Richtung (Winkel, Neigung aus der Senkrechten), gebremst mit drag, dazu Schwung px, pz. Endet vor der Wand und unter der Decke
  function aim(turn, lean, v, drag, px, pz) {
    let x = Math.cos(turn) * Math.sin(lean) * v + px, z = Math.sin(turn) * Math.sin(lean) * v + pz;
    const h = Math.hypot(x, z), i = Math.round((Math.atan2(z, x) / TAU + 1) * DIRS) % DIRS, near = Math.min(free[i], free[(i + 1) % DIRS], free[(i + DIRS - 1) % DIRS]), k = Math.min(1, Math.max(0.1, near - 0.3) * drag / (h || 1));
    V.x = x * k; V.y = Math.cos(lean) * v * Math.min(1, (high + 0.4) / 5.5); V.z = z * k;
  }
  // Fächer aus n Schnipseln: innen schnell und hoch, außen langsam. big = Größe
  function confetti(x, y, z, n, v0, v1, wide, px, pz, stay, big = 1) {
    const turn = rand(TAU);
    for (let i = 0; i < n; i++) {
      const u = (i + Math.random()) / n, lean = wide * Math.sqrt(u), drag = rand(2.9, 3.9);
      aim(turn + i * 2.4, lean, rand(v0, v1) * (1 - 0.3 * u), drag, px, pz);
      const pink = i % 5 < 3, w = rand(0.055, 0.085) * big, o = put(DRY, PAPER, x + V.x * 0.02, y + V.y * 0.02, z + V.z * 0.02, V.x, V.y, V.z, 0, pink ? PINK : WHITE, w, i % 4 ? w * rand(1.3, 1.8) : w, drag, drag * rand(1.2, 2.1));
      A[o + 12] = pink && i % 2 ? 1 : 0;           // jeder dritte ist hinten weiß und blinkt beim Trudeln
      A[o + 21] = rand(6, 13) * (i % 2 ? 1 : -1); A[o + 22] = rand(0.15, 0.7); A[o + 23] = i % 4 ? 0 : 1;
      ask(o); wait(o, stay * rand(0.6, 1.3));
    }
  }
  function boards(x, y, z, n, v0, v1, wide, s0, s1, px, pz, stay) {
    const turn = rand(TAU);
    for (let i = 0; i < n; i++) {
      const size = s0 + (s1 - s0) * (i / n) ** 2, drag = rand(1.1, 1.7);
      aim(turn + i * 2.4, wide * rand(0.35, 1), rand(v0, v1), drag, px, pz);
      const o = put(DRY, BOARD, x + V.x * 0.025, y + V.y * 0.025, z + V.z * 0.025, V.x, V.y, V.z, 0, CARD, size * rand(0.7, 1), size * rand(1.1, 1.5), drag, drag * rand(9, 12));
      A[o + 12] = size > 0.2 && i % 2 ? rand(0.25, 0.75) : 0; // Klebeband quer darüber
      A[o + 21] = rand(4, 10) * (i % 2 ? 1 : -1); A[o + 22] = i % 3 ? rand(0.05, 0.35) : rand(0.7, 1.4); A[o + 23] = rand(0.06, 0.2);
      ask(o); wait(o, stay * rand(0.7, 1.3));
    }
  }
  function streamer(x, y, z, turn, lean, v, col, back, stay) {
    const drag = 2.5, all = 0.5, grav = drag * rand(1.7, 2.2), seed = Math.random();
    if (DRY.at + STRIP > DRY.size) DRY.at = 0;     // alle Stücke liegen hintereinander
    aim(turn, lean, v, drag, 0, 0);
    let first = 0;
    for (let i = 0; i < STRIP; i++) {
      const o = put(DRY, STREAMER, x, y, z, V.x, V.y, V.z, 0, col, 0.05, 0, drag, grav);
      A[o + 12] = back; A[o + 20] = seed; A[o + 21] = i; A[o + 22] = all / STRIP; A[o + 23] = all;
      if (!i) first = o;
      wait(o, stay);
    }
    ask(first);
  }
  // Bis die Landung ausgerechnet ist, gilt eine geschätzte Lebenszeit. Danach zählt die Zeit am Boden
  const wait = (o, stay) => { const t = fall(o, base) + stay; A[o + 7] = t; DRY.until = Math.max(DRY.until, now + t); };

  /* Wasser */
  function drops(x, y, z, n, v0, v1, wide, wid, len, light = null) {
    for (let i = 0; i < n; i++) {
      const turn = i * 2.4 + rand(0.6), lean = rand(0.05, wide), v = rand(v0, v1), s = Math.sin(lean) * v;
      const o = put(WET, DROP, x + Math.cos(turn) * 0.05, y, z + Math.sin(turn) * 0.05, Math.cos(turn) * s, Math.cos(lean) * v, Math.sin(turn) * s, 1, i % 4 ? FOAM : SEA, wid * rand(0.6, 1.3), len * rand(0.7, 1.2), 0.5, 20);
      A[o + 7] = fall(o, y - 0.1);
      if (light) { A[o + 21] = light[0]; A[o + 22] = light[1]; A[o + 23] = light[2]; }
    }
  }
  function jet(x, y, z, turn, lean, high, wid, life, light = null, late = 0) {
    const o = put(WET, JET, x, y, z, Math.cos(turn) * Math.sin(lean), Math.cos(lean), Math.sin(turn) * Math.sin(lean), life, FOAM, wid, high, 1, 0, late);
    if (light) { A[o + 21] = light[0]; A[o + 22] = light[1]; A[o + 23] = light[2]; }
  }
  function ripple(x, y, z, n, radius, wid, life, late = 0) {
    for (let i = 0; i < n; i++) { const o = put(WET, RING, x, y, z, 0, 0, 0, life, late ? SEA : FOAM, wid, radius, 1, 0, late); A[o + 21] = i; A[o + 22] = 1 / n; }
  }

  const act = {
    // Karton zerreißt, Konfetti schießt im Fächer hoch. Trägt es jemand, fliegt alles ein Stück mit ihm mit
    burst(x, y, z, px, pz, own) {
      confetti(x, y, z, 160, own ? 14 : 11, own ? 29 : 22, 0.95, px, pz, 3.2, 1.25); // du fliegst selbst 3,5 m hoch
      boards(x, y, z, 22, 5, 11, 1.25, 0.12, 0.38, px, pz, 4);
      for (let i = 0, a = rand(TAU); i < 3; i++) streamer(x, y, z, a + i * TAU / 3, rand(0.35, 0.6), rand(13, 16), i % 2 ? WHITE : PINK, i ? 0 : 1, 4.5);
      if (!own) for (let i = 0; i < 7; i++) { const a = i * 2.4, c = i % 2 ? PINK : WHITE; P.puff({ x, y: y + 0.1, z, vx: Math.cos(a) * 3.4, vy: rand(0.5, 4), vz: Math.sin(a) * 3.4, drag: 6, size: rand(0.45, 0.8), pop: 0.3, end: 0, life: rand(0.26, 0.4), rot: rand(6), r: c[0] * 1.1, g: c[1] * 1.1 + 0.08, b: c[2] * 1.1 + 0.08 }); }
    },
    deliver(x, y, z, px, pz) {
      confetti(x, y, z, 44, 7, 13, 0.8, px, pz, 2.2);
      streamer(x, y, z, rand(TAU), rand(0.2, 0.5), 10, PINK, 1, 2.4);
    },
    land(x, y, z) { boards(x, y - 0.1, z, 6, 2.5, 5, 1.35, 0.07, 0.17, 0, 0, 1.4); },
    wet(x, y, z) { boards(x, y + 0.2, z, 9, 5, 10, 0.8, 0.1, 0.34, 0, 0, 3.5); confetti(x, y + 0.2, z, 10, 6, 10, 0.6, 0, 0, 2.5); },
  };

  return {
    // f = wer das Paket trägt, darf fehlen. Trägst du es selbst, platzt es vor dir statt im Bauch: Sonst fliegst du davon und siehst nichts
    parcel(ev, f, own) {
      if (!Object.hasOwn(act, ev.what) || !Number.isFinite(ev.x + ev.y + ev.z)) return;
      const v = f?.view ?? f?.s, y = ev.what === 'wet' ? Math.max(ev.y, W?.water ?? ev.y) : ev.y, yaw = own && f ? f.yaw || 0 : 0, dx = -Math.sin(yaw), dz = -Math.cos(yaw);
      const far = own ? Math.max(0, Math.min(2.4, (W?.ray(ev.x, y, ev.z, dx, 0, dz, 4).t ?? 4) - 0.6)) : 0, x = ev.x + dx * far, z = ev.z + dz * far;
      room(x, y, z);
      act[ev.what](x, y, z, clamp(v?.vx || 0, -30, 30) * (own ? 1.7 : 0.7), clamp(v?.vz || 0, -30, 30) * (own ? 1.7 : 0.7), own);
    },
    // Kugel im Wasser: schmale Fontäne, ein paar Tropfen, Ring
    bullet(x, y, z, slot) {
      const k = slot === 1 ? 0.62 : slot === 2 ? 1.6 : 1, turn = rand(TAU);
      jet(x, y, z, turn, rand(0.04, 0.14), rand(1, 1.4) * k, 0.16 * k, 0.42 + 0.1 * k);
      if (slot !== 1) jet(x, y, z, turn + 3, 0.5, 0.5 * k, 0.1 * k, 0.32);
      drops(x, y, z, slot === 1 ? 1 : slot === 2 ? 7 : 3, 2.6 * k, 4.6 * Math.sqrt(k), 0.45, 0.07, 0.1);
      ripple(x, y, z, slot === 1 ? 2 : 3, 0.75 * k, 0.13 * k, 0.55 + 0.15 * k);
    },
    // Rakete im Wasser: hohe Säule, Krone, Tropfen und zwei Ringe, am Anfang im Licht ihrer Farbe
    rocket(ev) {
      const { x, y, z } = ev, c = LIGHT[(ev.n ?? 0) % 4], turn = rand(TAU);
      jet(x, y, z, 0, 0.03, 4.6, 0.95, 1.05, c); jet(x + 0.25, y, z, turn, 0.14, 3.3, 0.6, 0.95, c); jet(x - 0.2, y, z + 0.1, turn + 2.6, 0.18, 2.9, 0.55, 0.9, c);
      for (let i = 0; i < 9; i++) { const a = turn + i * TAU / 9; jet(x + Math.cos(a) * 0.45, y, z + Math.sin(a) * 0.45, a, rand(0.5, 0.75), rand(1.7, 2.5), 0.42, rand(0.6, 0.8), c); }
      drops(x, y, z, 32, 6, 14, 0.75, 0.27, 0.32, c);
      ripple(x, y, z, 6, 5, 0.6, 0.95); ripple(x, y, z, 6, 6.2, 0.4, 1.3, 0.16);
    },
    // Hopfenrausch: goldene Funken wachsen am Bildrand von unten links und rechts nach oben wie ein Kranz
    wreath() {
      if (!cam) return;
      const h = Math.tan(cam.fov * Math.PI / 360), w = h * cam.aspect;
      for (let i = 0; i < 26; i++) {
        const u = (i >> 1) / 12, s = i % 2 ? 1 : -1, a = -1.2 + 2.2 * u + rand(-0.05, 0.05), x = Math.cos(a), y = Math.sin(a), out = rand(-0.1, 0.45), v = h * rand(0.35, 0.8);
        const o = put(WET, DROP + OWN, s * x * w * rand(0.84, 0.96), y * h * rand(0.82, 0.94), -1, s * (x * out - y) * v, (y * out + x) * v, 0, rand(0.22, 0.32), GOLD, rand(0.014, 0.024) * h, rand(0.08, 0.2) * h, 1, 0, u * 0.24);
        A[o + 12] = 1.1; A[o + 21] = 1.25; A[o + 22] = 0.78; A[o + 23] = 0.2; // leuchtet, anfangs heller
      }
    },
    // Letzte Stufe der Waffenleiter: zwei Konfettikanonen unten links und rechts
    cannons() {
      if (!cam) return;
      const h = Math.tan(cam.fov * Math.PI / 360), w = h * cam.aspect;
      for (let i = 0; i < 44; i++) {
        const s = i % 2 ? 1 : -1, o = put(WET, PAPER + OWN, s * w * rand(0.72, 0.8), -h * 1.05, -1, s * w * rand(-0.55, 0.5), h * rand(2.2, 4.4), 0, rand(0.9, 1.25), TOOL[i % 3], rand(0.026, 0.04) * h, rand(0.045, 0.07) * h, 2, h * 5, rand(0.07));
        A[o + 21] = rand(7, 14) * s; A[o + 22] = rand(0.2, 0.6); A[o + 23] = i % 4 ? 0 : 1;
      }
    },
    update(dt, camera) {
      now += dt; cam = camera;
      if (world() !== W) {                          // neue Karte: alles weg, und wo ist das Meer?
        W = world(); clear(); clock = null;
        scene.traverse((o) => { const u = o.material?.uniforms; if (u?.eye && u.sun && u.t && !o.material.transparent) clock = u.t; });
        U.waves.value = clock ? 1 : 0;
      }
      for (let n = 0; n < 60 && head !== tail; n++, head = (head + 1) % todo.length) land(todo[head]);
      U.now.value = now; if (clock) U.sea.value = clock.value;
      geo.instanceCount = now < DRY.until ? WET.size + DRY.size : now < WET.until ? WET.size : 0;
      mesh.visible = geo.instanceCount > 0;
    },
    dispose() { scene.remove(mesh); geo.dispose(); mesh.material.dispose(); },
  };
}
