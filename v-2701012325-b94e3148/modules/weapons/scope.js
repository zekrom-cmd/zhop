// Blick durchs Zielfernrohr: ein Vollbild-Viereck, alles gerechnet, keine Bilder.
// set(k, dx, dy, aspect, tan): k = wie nah das Auge am Glas ist (0..1), dx/dy = Verschiebung des Rohrs in Bildhöhen (rechts und oben positiv),
// tan = Tangens des halben senkrechten Blickwinkels der Welt ohne Zoom.
// Das Absehen steht immer genau auf dem Treffpunkt (Bildmitte), nur Rohr und Schattenrand wandern.
//
// Entfernungsleiter unter der Mitte: Fadenkreuz auf den Kopf, an den Füßen steht die Entfernung in Metern (die Striche sind so breit wie
// eine Figur). Die Maße der Teilungen gelten für Sichtfeld 105 bei Zoom 0,24, mark rechnet sie auf das eingestellte Sichtfeld um. Der Peilring außen dreht sich mit dem Blick: oben am Fadenkreuz steht der Kurs, 0 = Norden (-z).
import { THREE } from '../../js/lib.js';

// Ziffern 0 bis 9 als Linienzüge im Raster 4 × 6
const DIGITS = [
  '1,0 3,0 4,1 4,5 3,6 1,6 0,5 0,1 1,0', '.8,4.8 2.2,6 2.2,0', '0,5 1,6 3,6 4,5 4,3.8 0,0 4,0', '0,6 4,6 2,3.6 3,3.6 4,2.6 4,1 3,0 1,0 0,1', '3,0 3,6 0,1.8 4,1.8',
  '3.8,6 .4,6 .2,3.4 1,3.8 3,3.8 4,2.8 4,1 3,0 1,0 0,1', '3.4,6 2.2,6 0,3.4 0,1 1,0 3,0 4,1 4,2.6 3,3.6 1,3.6 0,2.6', '0,6 4,6 1.4,0',
  '1,3.2 0,2.2 0,1 1,0 3,0 4,1 4,2.2 3,3.2 1,3.2 .2,4 .2,5.2 1,6 3,6 3.8,5.2 3.8,4 3,3.2', '.6,0 1.8,0 4,2.6 4,5 3,6 1,6 0,5 0,3.4 1,2.4 3,2.4 4,3.4',
].map((s) => s.split(' ').map((p) => new THREE.Vector2(...p.split(',').map(Number))));
const PTS = DIGITS.flat(), AT = DIGITS.reduce((a, d) => [...a, a.at(-1) + d.length], [0]);

const vert = 'varying vec2 vUv; void main(){ vUv = position.xy; gl_Position = vec4(position.xy, 0., 1.); }';

// Farben sind fertige Bildschirmwerte, vormultipliziert: rgb mit a = 0 ist Licht auf dem Glas, rgb = 0 mit a = 1 ist Schwarz.
const frag = /* glsl */`
uniform vec4 view;    // dx, dy, k, Seitenverhältnis
uniform float course; // Blickrichtung in Grad
uniform float night;  // 0 = Tag, 1 = Nacht
uniform float mark;   // Maßstab der Teilungen, 1 = Sichtfeld 105
uniform vec2 pts[${PTS.length}];
uniform int at[11];
varying vec2 vUv;
float px;             // Größe eines Bildpunkts in Bildhöhen

float cover(float d) { return clamp(.5 - d / px, 0., 1.); }
// Balken quer zu v, n Bildpunkte breit und auf das Pixelraster gerückt: steht bei jeder Auflösung gestochen scharf
float bar(float v, float n) {
  float q = v / px, f = fract(abs(q)), even = step(.25, f) * step(f, .75);
  return step(abs(q - .5 + .5 * mod(n + even, 2.)), n * .5);
}
float wide(float w) { return max(1., floor(w / px + .5)); }

float digit(int n, vec2 p) {
  float d = 9.;
  for (int i = at[n]; i < at[n + 1] - 1; i++) { vec2 a = pts[i], b = pts[i + 1] - a, q = p - a; d = min(d, length(q - b * clamp(dot(q, b) / dot(b, b), 0., 1.))); }
  return d;
}
// Zahl um den Nullpunkt, h = Ziffernhöhe
float number(int v, vec2 p, float h) {
  p *= 6. / h;
  int m = v > 99 ? 3 : v > 9 ? 2 : 1;
  float x = p.x + float(m) * 2.75, i = floor(x / 5.5);
  if (i < 0. || i >= float(m) || abs(p.y) > 4.) return 0.;
  for (int j = m - 1 - int(i); j > 0; j--) v /= 10;
  return cover(digit(v % 10, vec2(x - i * 5.5 - .75, p.y + 3.)) * h / 6. - max(h * .075, px * .55));
}

const vec3 INK = vec3(.022, .040, .075), BRASS = vec3(.93, .78, .50);

void main() {
  vec2 p = vUv * vec2(view.w, 1.) * .5, q = p - view.xy, z = abs(p);
  px = fwidth(p.y);
  float k = view.z, open = pow(1. - k, 1.7), fit = min(1., view.w);
  float R = .447 * fit, r = mix(R, .5 * length(vec2(view.w, 1.)) + .08, open);
  float d = length(q), soft = px * .8 + .0012 + .05 * open, pupil = length(p - view.xy * 2.4), clear = r * (.88 - .25 * open);

  // Weitab vom Rand ist alles schwarz, mitten im Glas ist fast alles frei: beides kostet nichts
  if (d > r + .05 + soft) { gl_FragColor = vec4(0., 0., 0., 1.); return; }
  bool free = d < r - .012 - soft && pupil < clear;
  if (free && min(z.x, z.y) > .011 && (p.x < -.003 - .042 * mark || p.x > .035 + .042 * mark || p.y > .009 - .046 * mark || p.y < -.009 - .1842 * mark)) discard;

  float rim = smoothstep(r - soft, r + soft, d), a = rim;
  vec3 c = vec3(0.);
  if (rim < 1.) {
    // Schattenrand: die Austrittspupille wandert stärker als das Rohr, so wächst auf einer Seite eine dunkle Sichel
    float s = smoothstep(clear, r * 1.07, pupil), lit = (1. - s * s) * (1. - rim), ink = smoothstep(.45, .85, k) * (1. - rim);
    a = 1. - lit;
    if (!free) {
      // Farbsaum an der Blende: außen blau, innen warm
      float e = (r - d) / .0026;
      c = (vec3(.04, .20, .62) * exp(-e * e) + vec3(.42, .20, .04) * exp(-(e - 2.) * (e - 2.) * .7)) * .5 * (1. - rim);
    }
    if (ink > 0.) {
      float m = 0., w = 0., thin = wide(.0013), fat = wide(.0085);
      // Fadenkreuz mit Lücke um den Leuchtpunkt
      vec2 gap = step(.011, z);
      m = max(bar(p.y, thin) * gap.x, bar(p.x, thin) * gap.y);
      float halo = max(bar(p.y, thin + 2.) * gap.x, bar(p.x, thin + 2.) * gap.y);
      // Balken links, rechts, unten: schwarz-weiß geteilt wie der Kartenrand
      vec2 f = z.x > z.y ? vec2(z.x, p.y) : vec2(-p.y, p.x);
      f.x -= .285 * fit;
      if (f.x > 0.) {
        m = max(m, bar(f.y, fat)); halo = max(halo, bar(f.y, fat + 2.));
        w = bar(f.y, fat - 2.) * step(.5, fract(f.x / .044)) * step(px, f.x);
      }
      // Teilung auf der Waagerechten: alle 10 Strich, jeder fünfte länger
      float unit = .02842 * mark, n = floor(z.x / unit + .5);
      if (n > 0. && n * unit < .27) m = max(m, bar(z.x - n * unit, thin) * step(z.y, mod(n, 5.) < .5 ? .0105 : .0055));
      // Entfernungsleiter
      if (p.y < .009 - .046 * mark && p.y > -.009 - .1842 * mark) {
        vec4 rung = vec4(.18416, .09208, .06139, .04604) * mark;
        for (int i = 0; i < 4; i++) m = max(m, bar(p.y + rung[i], thin) * step(z.x, rung[i] * .228));
        // Die Zahl steht am rechten Ende ihres Strichs, zwischen 50 und 100 bleibt der 75er ohne Zahl
        int j = p.y < -.13 * mark ? 0 : p.y < -.069 * mark ? 1 : 3; float to = -rung[j];
        m = max(m, number(j == 0 ? 25 : j == 1 ? 50 : 100, p - vec2(to * -.228 + (j == 3 ? .025 : .020), to), .0135));
      }
      // Nachts ist das Absehen beleuchtet: helle Linien mit dunklem Saum statt dunkler mit hellem. Die Balken glühen rot, sonst gingen ihre weißen Felder unter
      vec4 o = mix(vec4(c, a), vec4(vec3(1. - night), 1.), max(halo - m, 0.) * mix(.20, .5, night) * ink * lit);
      o = mix(o, vec4(mix(INK, f.x > 0. ? vec3(.86, .30, .13) : vec3(.97, .80, .52), night) * lit, 1.), m * mix(.94, .85, night) * ink);
      o = mix(o, vec4(vec3(.93, .94, .90) * lit, 1.), w * .92 * ink);
      // Leuchtpunkt: heller Kern, dunkler Saum, damit er auch auf Rot und Weiß steht
      float l = length(p);
      if (l < .03) {
        o = mix(o, vec4(.10, .0, .0, 1.), cover(l - .0052) * .55 * ink);
        o = mix(o, vec4(1., .13, .07, 1.), cover(l - .0036) * ink);
        o.rgb += (vec3(.0, .28, .16) * cover(l - .0014) + vec3(.55, .05, .02) * exp(-l * l / .00009) * .5) * ink;
      }
      c = o.rgb; a = o.a;
    }
  }
  if (rim > 0.) {
    // Tubuswand: unten fällt etwas Licht hinein
    float e = (d - r) / fit;
    c += rim * vec3(.15, .18, .215) * (1. - .6 * night) * exp(-max(e, 0.) / .013) * (.35 + .65 * smoothstep(.6, -1., q.y / d));
    // Peilring, im Rohr eingraviert
    float g = smoothstep(.6, 1., k) * rim;
    if (g > 0. && e > .003 && e < .047) {
      float deg = degrees(atan(q.x, q.y)) + course, len = d * radians(1.);
      float n2 = floor(deg / 2. + .5) * 2., n30 = floor(deg / 30. + .5) * 30.;
      float t = cover(abs(deg - n2) * len - max(px * .5, .0006)) * step(e, mod(n2, 10.) < .5 ? .0155 : .0095) * (mod(n2, 10.) < .5 ? 1. : .55);
      t = max(t, number(int(mod(n30 + 720., 360.)), vec2((deg - n30) * len, e - .0275), .0135));
      c += BRASS * t * step(.0045, e) * .56 * g;
    }
  }
  gl_FragColor = vec4(c, a);
}`;

export function createScope() {
  const view = new THREE.Vector4(0, 0, 0, 16 / 9), course = { value: 0 }, night = { value: 0 }, mark = { value: 1 }, FULL = Math.tan(52.5 * Math.PI / 180) * 9 / 16;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: { view: { value: view }, course, night, mark, pts: { value: PTS }, at: { value: AT } }, vertexShader: vert, fragmentShader: frag,
    transparent: true, premultipliedAlpha: true, depthTest: false, depthWrite: false, toneMapped: false,
  }));
  mesh.frustumCulled = false; mesh.renderOrder = 100; mesh.visible = false;
  mesh.onBeforeRender = (r, s, camera) => { const e = camera.matrixWorld.elements; course.value = Math.atan2(-e[8], e[10]) * 180 / Math.PI; };
  return {
    mesh,
    night(k) { night.value = k; },
    set(k, dx = 0, dy = 0, aspect = 16 / 9, tan = FULL) { mesh.visible = k > 0.001; view.set(dx, dy, Math.min(1, k), aspect); mark.value = FULL / tan; },
  };
}
