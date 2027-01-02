// Alles Unbewegliche: Karte, Schilder, Himmel, Meer, Wolken, Skyline.
import { THREE, lin, rand } from './lib.js';
import { LIGHT } from './light.js';
import { EXTRA } from '../modules/maps/patterns.js';

const PATTERNS = /* glsl */`
  float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
    return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y); }
  float rep(float x, float p){ return (fract(x / p + .5) - .5) * p; }
  float line(float d, float w, float f){ return 1. - smoothstep(max(0., w - f * .5), w + f, abs(d)); }
  float fine(float f, float p){ return clamp(1.6 - f / p * 3.2, 0., 1.); }
`;

// extra: mit den Zusatzmustern aus modules/maps/patterns.js. Sie sind länger als alle anderen zusammen, also nur für Karten, die sie benutzen
export function mapMaterial(night = false, extra = false) {
  const m = new THREE.MeshLambertMaterial({ shadowSide: THREE.DoubleSide }); // siehe mapShadow
  m.customProgramCacheKey = () => `karte ${!!night} ${extra}`; // daran unterscheidet three die Fassungen, den Text der Muster sieht es nicht
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
      attribute vec3 aBake; attribute vec3 aCol; attribute vec2 aUv; attribute vec2 aDim; attribute float aMat;
      varying vec3 vBake; varying vec3 vAlb; varying vec3 vLin; varying vec3 vNw; varying vec3 vPw; varying vec2 vU; varying vec2 vD; varying float vM; varying float vBig;
      ${PATTERNS}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      vBake = aBake * aBake * ${LIGHT.max.toFixed(2)}; vAlb = aCol; vU = aUv; vD = aDim; vM = aMat; vNw = normal; vPw = position;
      vLin = pow(aCol, vec3(2.2)); vBig = vnoise(position.xz * .23 + position.y * .31); // beides reicht je Ecke: Farbe ist je Fläche gleich, die Flecken sind 4 m groß`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vBake; varying vec3 vAlb; varying vec3 vLin; varying vec3 vNw; varying vec3 vPw; varying vec2 vU; varying vec2 vD; varying float vM; varying float vBig;
      ${PATTERNS}`)
      .replace('#include <color_fragment>', `
      // feines Rauschen, wird nur gerechnet, wo ein Muster es benutzt
      #define mid vnoise(vPw.xz * 1.7 + vPw.y * 2.3)
      int M = int(vM + .5);
      vec3 alb = vLin;
      vec2 fw = fwidth(vU) + 1e-5, fp = fwidth(vPw.xz); // Ableitungen gehören vor die Zweige, darin sind sie nicht definiert
      float fu = fw.x, fv = fw.y, u = vU.x, v = vU.y;
      float edge = min(min(u, vD.x - u), min(v, vD.y - v)), fe = max(fu, fv);
      float tilt = 0.;          // Neigung der Rippen für das Licht
      float big = vBig;
      vec3 glow = vec3(0.);
      if (M == 1) {
        float g = max(line(rep(vPw.x, 4.), .018, fp.x), line(rep(vPw.z, 4.), .018, fp.y)) * step(.9, vNw.y);
        vec2 slab = floor(vPw.xz / 4. + .5);
        alb *= .9 + .12 * big + .06 * (mid - .5) + .07 * (h21(slab) - .5) * step(.9, vNw.y);
        alb *= 1. - .34 * g * fine(fe, .3);
        alb *= 1. - .10 * smoothstep(.62, .8, vnoise(vPw.xz * .55 + 9.));
      } else if (M == 2 || M == 4 || M == 8) {
        float p = M == 2 ? .30 : M == 4 ? .62 : .42;
        float x = rep(u, p) / (p * .5), a = abs(x);
        float body = step(.17, edge), k = fine(fu, p) * (M == 8 ? 1. : body);
        tilt = sign(x) * smoothstep(.30, .40, a) * (1. - smoothstep(.62, .72, a)) * k * (M == 2 ? 1. : .55);
        alb *= 1. - .16 * smoothstep(.45, .8, a) * k;
        alb *= mix(.80, 1., mix(1., body, clamp(1.4 - fe * 6., 0., 1.)));
        alb *= .93 + .12 * big;
        if (M == 2) alb *= mix(.80, 1., smoothstep(.0, .5, v)) * (1. - .22 * smoothstep(.66, .9, vnoise(vec2(u * 3.1, v * .5) + vPw.xz * .1)));
      } else if (M == 3) {
        float c = u - vD.x * .5, k = fine(fe, .2);
        alb *= 1. - .5 * line(c, .012, fu) * k;
        float bars = max(line(abs(abs(c) - .42), .022, fu), line(abs(abs(c) - .8), .022, fu)) * step(.12, edge);
        alb = mix(alb, vec3(.62, .66, .68), bars * k * .85);
        alb *= mix(.78, 1., smoothstep(.11, .11 + fe, edge));
        alb *= .93 + .1 * big;
      } else if (M == 5) {
        float p = .26, r = floor(v / p), t = h21(vec2(r, floor((u + r * .83) / 2.6)));
        alb *= .78 + .34 * t + .06 * (vnoise(vec2(u * 2., v * 26.)) - .5);
        alb *= 1. - .45 * max(line(rep(v, p), .010, fv), line(rep(u + r * .83, 2.6), .012, fu)) * fine(fv, p);
      } else if (M == 6) {
        float s = fract((u + v) / .8), f = (fu + fv) / .8;
        alb = mix(vec3(.028, .032, .038), alb, smoothstep(.5 - f, .5 + f, s) - smoothstep(1. - f, 1., s) + (1. - smoothstep(0., f, s)));
      } else if (M == 7) {
        float hgt = .19, w = .52, r = floor(v / hgt), uu = u + mod(r, 2.) * w * .5;
        float t = h21(vec2(floor(uu / w), r)), k = fine(fe, hgt);
        alb *= mix(1., .80 + .4 * t, k);
        alb = mix(alb, vec3(.60, .52, .45), max(line(rep(v, hgt), .010, fv), line(rep(uu, w), .010, fu)) * k * .6);
        alb *= .9 + .16 * big;
      } else if (M == 10) {
        alb *= .92 + .12 * big;
        alb *= 1. - .22 * line(rep(v, 2.4), .012, fv) * fine(fv, .4) * step(3., vD.y);
      } else if (M == 11) {
        alb *= .9 + .16 * mid + .10 * vnoise(vPw.xz * 7. + vPw.y * 9.);
      } else if (M == 12) {
        float g = max(line(rep(u, 1.2), .03, fu), line(edge, .05, fe));
        vec3 r = mix(vec3(.05, .13, .17), vec3(.35, .52, .60), smoothstep(-.2, 1., v / vD.y + .25 * sin(vPw.x * .7 + vPw.z * .6)));
        ${night ? `float an = .5 + .5 * h21(vec2(floor(u / 1.2), floor(vPw.y) + floor(vPw.x * .11))); // Licht im Zimmer, oben heller. Dunkle Scheiben spiegeln nur den Himmel
        glow = (alb * an * mix(.85, 1.9, v / vD.y) + r * .10) * (1. - g); alb = mix(vec3(.03), vec3(.05), g);` : 'alb = mix(r, vec3(.05), g); glow = r * .35 * (1. - g);'}
      } else if (M == 13) {
        float k = fine(fu, .16);
        alb *= mix(.80, .62 + .5 * line(rep(u, .16), .035, fu), k) * (.92 + .1 * big);
        alb = mix(alb, vec3(.93, .42, .02), smoothstep(.10, .10 - fe, edge) * .0);
      } else if (M == 16) {
        glow = vAlb * vec3(2.2, 1.9, 1.35);
      } else if (M == 0) {
        alb *= .94 + .1 * big;
      }
      // helle Kante wie bei lackiertem Spielzeug
      if (M != 1 && M != 15 && M != 11 && M != 12 && M != 16) alb = mix(alb, min(vec3(1.), alb * 1.55 + .03), (1. - smoothstep(.012, .034 + fe, edge)) * clamp(1.3 - fe * 12., 0., 1.) * .75);
      ${extra ? EXTRA : ''}
      diffuseColor.rgb = alb;`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      if (tilt != 0.) { vec3 U = normalize(abs(vNw.y) > .9 ? vec3(1., 0., 0.) : cross(vec3(0., 1., 0.), vNw));
        normal = normalize(normal + (viewMatrix * vec4(U, 0.)).xyz * tilt * .85); }`)
      .replace('#include <aomap_fragment>', `
      reflectedLight.indirectDiffuse = diffuseColor.rgb * vBake * (1. + tilt * .10);
      totalEmissiveRadiance += glow;`);
  };
  m.onBeforeRender = (renderer, scene, camera, geometry) => { const e = camera.matrixWorld.elements; faceView(geometry, Math.atan2(e[8], e[10])); };
  m.depthFunc = THREE.LessDepth; // sind zwei Flächen in der Ferne gleichauf, gewinnt die zuerst gezeichnete, also die vordere
  return m;
}

// Schatten der Karte. Nur mit den Rückseiten, wie three es sonst macht, scheint am Fuß jeder Wand die Sonne durch. Darum werfen auch die
// besonnten Seiten Schatten, aber um push (zwei Schattenpixel, je nach Neigung) vom Licht weggerückt: So bekommen sie keine Streifen von sich selbst.
// 6 cm davon deckt schon shadow.bias in js/stage.js ab.
export function mapShadow(push) {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  m.onBeforeCompile = (s) => {
    s.uniforms.push = push;
    s.vertexShader = `uniform vec2 push;\n${s.vertexShader}`.replace('#include <project_vertex>', `vec4 mvPosition = modelViewMatrix * vec4(transformed, 1.);
      vec3 k = mat3(modelViewMatrix) * normal; if (k.z > 0.) mvPosition.z -= clamp(dot(abs(k.xy), push) / max(k.z, .001) - .06, 0., 1.5);
      gl_Position = projectionMatrix * mvPosition;`);
  };
  return m;
}

export function mapGeometry(mesh, bake) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(mesh.pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(mesh.nor, 3));
  g.setAttribute('aUv', new THREE.BufferAttribute(mesh.uv, 2));
  g.setAttribute('aDim', new THREE.BufferAttribute(mesh.dim, 2));
  g.setAttribute('aMat', new THREE.BufferAttribute(mesh.mat, 1));
  g.setAttribute('aCol', new THREE.BufferAttribute(mesh.col, 3, true));
  g.setAttribute('aBake', new THREE.BufferAttribute(bake, 3, true));
  g.setIndex(new THREE.BufferAttribute(sortFaces(mesh), 1));
  faceView(g, 0);
  return g;
}

// Von vorn nach hinten gezeichnet rechnet die Grafikkarte verdeckte Bildpunkte gar nicht erst. Deshalb stehen alle Dreiecke
// mehrmals im Index, einmal sortiert für jede von VIEWS Blickrichtungen. Gezeichnet wird immer nur die Reihenfolge, die zum Blick passt.
const VIEWS = 4;
const faceView = (g, yaw) => { const n = g.index.count / VIEWS; g.setDrawRange((Math.round(yaw / 6.2831853 * VIEWS) % VIEWS + VIEWS) % VIEWS * n, n); };
function sortFaces({ idx, face, pos, count }) {
  const from = [], box = []; // je Fläche: wo ihre Dreiecke anfangen, und von wo bis wo sie reicht (x0, x1, z0, z1)
  for (let i = 0, id = -1, q = 0; i < idx.length; i++) {
    const v = idx[i], x = pos[v * 3], z = pos[v * 3 + 2];
    if (face[v] !== id) { id = face[v]; q = box.length; from.push(i); box.push(x, x, z, z); }
    if (x < box[q]) box[q] = x; else if (x > box[q + 1]) box[q + 1] = x;
    if (z < box[q + 2]) box[q + 2] = z; else if (z > box[q + 3]) box[q + 3] = z;
  }
  const n = from.length, key = new Float64Array(n), out = new (count > 65535 ? Uint32Array : Uint16Array)(idx.length * VIEWS);
  from.push(idx.length);
  for (let k = 0, o = 0; k < VIEWS; k++) {
    const dx = -Math.sin(k / VIEWS * 6.2831853), dz = -Math.cos(k / VIEWS * 6.2831853), X = dx > 0 ? 1 : 0, Z = dz > 0 ? 3 : 2;
    // Entscheidend ist die hinterste Ecke, so kommt der große Boden von selbst zuletzt.
    // Entfernung und Nummer der Fläche stecken in einer Zahl, das sortiert sich zehnmal schneller als mit Vergleichsfunktion.
    for (let j = 0; j < n; j++) key[j] = Math.round((box[j * 4 + X] * dx + box[j * 4 + Z] * dz + 4096) * 128) * 1048576 + j;
    key.sort();
    for (let j = 0; j < n; j++) { const f = key[j] % 1048576; for (let i = from[f], e = from[f + 1]; i < e; i++) out[o++] = idx[i]; }
  }
  return out;
}

export function decodeBake(text, count, need) {
  if (count !== need) { if (count) console.warn('Licht passt nicht zur Karte, tools/bake.mjs neu starten'); return new Uint8Array(need * 3).fill(150); }
  const s = atob(text.replace(/\s/g, '')), a = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i);
  return a;
}

// Alle Schilder liegen in einer Textur und sind ein einziges Netz.
export function buildLabels(labels, font) {
  const S = 2048, cv = document.createElement('canvas'), c = cv.getContext('2d');
  const slots = new Map(), pos = [], nor = [], uv = [], idx = [], pxOf = (l) => (l.big ? 230 : l.h < 0.5 ? 60 : 104), keyOf = (l) => l.text + l.ink + pxOf(l); // kleine Schilder brauchen keine große Schrift, sonst wird das Bild zu hoch
  for (const l of labels) {
    const px = pxOf(l);
    if (slots.has(keyOf(l))) continue;
    c.font = `${px}px ${font}`;
    slots.set(keyOf(l), { text: l.text, ink: l.ink, px, w: Math.min(S - 12, Math.ceil(c.measureText(l.text).width) + 12), h: Math.ceil(px * 1.24) });
  }
  // Reihen füllen, große und lange Schilder zuerst. Die Textur wird so hoch wie nötig, eine Zweierpotenz braucht WebGL 2 dafür nicht.
  const rows = [];
  let need = 4;
  for (const s of [...slots.values()].sort((a, b) => b.px - a.px || b.w - a.w)) {
    let r = rows.find((q) => q.px === s.px && q.x + s.w <= S - 4);
    if (!r) { rows.push(r = { px: s.px, x: 4, y: need }); need += s.h + 8; }
    s.x = r.x; s.y = r.y; r.x += s.w + 8;
  }
  const T = Math.min(4096, Math.ceil(need / 256) * 256);
  cv.width = S; cv.height = T;
  c.textBaseline = 'middle';
  for (const s of slots.values()) { c.font = `${s.px}px ${font}`; c.fillStyle = s.ink; c.fillText(s.text, s.x + 6, s.y + s.h / 2 + s.px * 0.09, S - 24); }
  for (const l of labels) {
    const slot = slots.get(keyOf(l)), k = Math.min(l.w / slot.w, l.h / slot.h), w = slot.w * k / 2, h = slot.h * k / 2;
    // tilt: Neigung nach hinten in Grad, für Schrift auf Schrägen
    const a = l.yaw * Math.PI / 180, e = (l.tilt ?? 0) * Math.PI / 180, ce = Math.cos(e), se = Math.sin(e);
    const n = [Math.sin(a) * ce, se, Math.cos(a) * ce], r = [Math.cos(a), 0, -Math.sin(a)], q = [-Math.sin(a) * se, ce, -Math.cos(a) * se], o = pos.length / 3;
    for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      pos.push(...[0, 1, 2].map((v) => [l.x, l.y, l.z][v] + r[v] * w * i + q[v] * h * j + n[v] * 0.02));
      nor.push(...n);
      uv.push((slot.x + (i + 1) / 2 * slot.w) / S, 1 - (slot.y + (1 - (j + 1) / 2) * slot.h) / T);
    }
    idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
  }
  // abgewetzte Farbe
  c.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < need * 3; i++) {
    c.globalAlpha = rand(0.15, 0.7);
    c.fillRect(rand(S), rand(need), rand(1, 7), rand(1, 3));
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  const m = new THREE.Mesh(g, labelMaterial(tex));
  m.receiveShadow = true;
  return m;
}
const labelMaterial = (map) => new THREE.MeshLambertMaterial({ map, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });

// Farben und Ufer der Karte kommen als Uniforms in die Shader, nicht als feste Zahlen. So brauchen alle Karten dieselben Shader (die Nachtkarte ihre eigenen),
// und js/warm.js kann sie übersetzen lassen, bevor die Karte geladen ist.
const rgb = (c) => ({ value: new THREE.Vector3(...c) });
// Der sichtbare Himmel ist oben satter als das Licht, das er wirft
const SKY = `uniform vec3 haze, mid, high, deep;
  vec3 skyAt(float y){ vec3 c = mix(haze, mid, smoothstep(0., .13, y));
  c = mix(c, high, smoothstep(.06, .46, y)); return mix(c, deep, smoothstep(.34, 1., y)); }`;
const skyOf = (L) => ({ haze: rgb(L.haze), mid: rgb(L.mid), high: rgb(L.high), deep: rgb(L.deep) });

// Nachts: Mond mit Meeren und Hof, Lichtschein der Stadt im Norden, ein Hauch Milchstraße. Die Sterne zeichnet buildGlow
const NIGHT_SKY = `
        vec3 R = normalize(cross(sun, vec3(0., 1., 0.))), U = cross(R, sun); vec2 q = vec2(dot(n, R), dot(n, U)) / .034; float l = length(q), m = 1. - smoothstep(1. - fwidth(l) * 1.5, 1., l);
        float way = dot(n, normalize(vec3(.55, .35, .75)));
        if (y > .05 && abs(way) < .50) { // Milchstraße nur dort rechnen, wo sie steht
          float band = 1. - smoothstep(.0, .42, abs(way + (vnoise(n.xz * 5.) - .5) * .16));
          c += vec3(.030, .036, .062) * band * (.35 + .9 * vnoise(n.xz * 9. + n.y * 7.)) * smoothstep(.05, .5, y);
        }
        c += vec3(.26, .13, .055) * exp(-y * 9.) * smoothstep(-.25, .9, -n.z);
        c += vec3(.20, .28, .44) * (exp(-l * .42) * .75 + pow(s, 10.) * .22);
        if (m > 0.) c = mix(c, vec3(1.02, .99, .90) * (.80 + .20 * sqrt(max(0., 1. - l * l)) - .22 * smoothstep(.45, .70, vnoise(q * 1.9 + 3.)) - .06 * smoothstep(.5, .7, vnoise(q * 5. + 8.))), m);`;

function skyMaterial(sun, L) {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { sun: { value: sun }, ...skyOf(L) },
    vertexShader: 'varying vec3 d; void main(){ d = position; vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.); gl_Position = p.xyww; }',
    fragmentShader: `uniform vec3 sun; varying vec3 d; ${L.night ? PATTERNS : ''} ${SKY}
      void main(){ vec3 n = normalize(d); float y = max(n.y, 0.), s = max(dot(n, sun), 0.);
        vec3 c = skyAt(y);
        ${L.night ? NIGHT_SKY : `c = mix(c, vec3(1.02, .84, .60), pow(s, 6.) * .30 * (1. - y));
        c += vec3(1., .85, .6) * (pow(s, 60.) * .35 + smoothstep(.9988, .9993, s) * 6.);`}
        gl_FragColor = vec4(c, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

export function buildSky(sun, L) {
  const m = new THREE.Mesh(new THREE.IcosahedronGeometry(10, 3), skyMaterial(sun, L));
  m.frustumCulled = false; m.renderOrder = -10;
  return m;
}

// Nachts spiegelt das Wasser Lichter als lange Streifen: Je flacher die Welle liegen müsste, die ein Licht genau ins Auge wirft, desto heller.
// Mond und nahe Lampen einzeln, alles am Horizont aus shoreLights: ein Bild von 1 Punkt Höhe, einmal rundherum.
const wet = (lamps) => `
        vec2 rp = vec2(vnoise(w.xz * .8 + t * .55), vnoise(w.xz * .8 + vec2(31., 7.) - t * .45)) - .5;
        vec3 nn = normalize(n * vec3(.55, 1., .55) + vec3(rp.x, 0., rp.y) * .13 * (1. - smoothstep(40., 160., dist)));
        float gl = .35 + 1.3 * smoothstep(.42, .75, vnoise(vec2(dot(w.xz, vec2(.74, -.67)) * .35, dot(w.xz, vec2(.67, .74)) * 1.1) + t * vec2(.3, -.5)));
        #define SHINE(m) (a = max(dot(nn, h), .001), exp((1. - dot(h, h) / (a * a)) / (m)))
        vec3 h = sun + v, glow = vec3(0.); float a; // h = Licht + Auge. 1 / cos² = h·h / (nn·h)², so braucht h nicht die Länge 1
        c += vec3(.86, .94, 1.) * SHINE(.030) * (.10 + 1.15 * fr) * gl * .62;
        ${near(lamps).map(({ x, z, r, of }) => `if (dot(w.xz - vec2(${x.toFixed(1)}, ${z.toFixed(1)}), w.xz - vec2(${x.toFixed(1)}, ${z.toFixed(1)})) < ${r}) {${of.map((l) => `
          { vec3 q = vec3(${[l.x, l.y, l.z].map((k) => k.toFixed(2))}) - w; float d2 = dot(q, q); h = q * inversesqrt(d2) + v; glow += vec3(${lin(l.col).map((k) => k.toFixed(3))}) * (SHINE(.035) / (d2 + 9.)); }`).join('')} }`).join('\n        ')}
        c += glow * (5.5 * gl);
        vec2 e = w.xz - eye.xz, o = eye.xz; float ab = dot(e, o) / dot(e, e), k2 = -ab + sqrt(max(0., ab * ab + (${(FAR_R * FAR_R).toFixed(1)} - dot(o, o)) / dot(e, e))); vec2 far = o + e * k2;
        c += texture2D(ufer, vec2(atan(far.y, far.x) / 6.28318531, .5)).rgb * exp(-v.y * v.y / .034) * (.25 + .75 * smoothstep(3., 60., dist)) * (.45 + .75 * gl) * .9;`;
const FAR_R = 350, REACH = 70;
// Lampen am Wasser, die beieinander hängen, als Gruppe. Wo die ganze Gruppe weiter als REACH weg ist, sieht man ihren Streifen nicht mehr: dann rechnet das Wasser sie gar nicht erst
function near(lamps) {
  const groups = [], mid = (of, k) => +(of.reduce((s, l) => s + l[k], 0) / of.length).toFixed(1);
  for (const l of lamps) (groups.find((of) => Math.hypot(of[0].x - l.x, of[0].z - l.z) < 45) ?? groups[groups.push([]) - 1]).push(l);
  return groups.map((of) => { const x = mid(of, 'x'), z = mid(of, 'z'); return { x, z, r: ((Math.max(...of.map((l) => Math.hypot(l.x - x, l.z - z))) + REACH) ** 2).toFixed(1), of }; });
}
function shoreLights(lights) {
  const N = 1024, a = new Float32Array(N * 3), d = new Uint8Array(N * 4);
  for (const { x, z, col, k, wide = 1.2 } of lights) {
    const r = Math.hypot(x, z), u = Math.atan2(z, x) / 6.28318531 * N, s = Math.max(0.9, wide / r / 6.28318531 * N);
    for (let i = Math.floor(u - s * 2); i <= u + s * 2 + 1; i++) { const g = Math.exp(-(((i + 0.5 - u) / s) ** 2)) * k, j = ((i % N) + N) % N; for (let q = 0; q < 3; q++) a[j * 3 + q] += col[q] * g; }
  }
  for (let i = 0; i < N; i++) { for (let q = 0; q < 3; q++) d[i * 4 + q] = Math.round(255 * Math.min(1, a[i * 3 + q])); d[i * 4 + 3] = 255; }
  const tex = new THREE.DataTexture(d, N, 1); tex.wrapS = THREE.RepeatWrapping; tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.needsUpdate = true;
  return tex;
}

export function buildSea(map, sun, L) {
  // Gleich große Dreiecke von 4 m, die fest in der Welt liegen: Sonst springen Wellen und Sonnenfleck beim Laufen um. Weiter draußen wachsen sechs mal N Bahnen bis zum Horizont
  const N = 30, S = 4, pos = [0, 0, 0], idx = [], at = (r, i) => (r ? 1 + 3 * r * (r - 1) + i % (6 * r) : 0);
  for (let r = 1; r <= N; r++) for (let i = 0; i < 6 * r; i++) {
    const k = Math.floor(i / r), t = i % r, a = k * Math.PI / 3, b = a + Math.PI / 3, j = k * (r - 1) + t;
    pos.push((Math.cos(a) * (r - t) + Math.cos(b) * t) * S, 0, (Math.sin(a) * (r - t) + Math.sin(b) * t) * S);
    idx.push(at(r - 1, j), at(r, i + 1), at(r, i));
    if (t < r - 1) idx.push(at(r - 1, j), at(r - 1, j + 1), at(r, i + 1));
  }
  const edge = at(N, 0);
  for (let k = 1; k <= 9; k++) for (let i = 0, n = 6 * N; i < n; i++) {
    const p = 3 * (edge + i), f = 1 + 11.5 * (k / 9) ** 2.6, a = edge + (k - 1) * n + i, b = a - i + (i + 1) % n;
    pos.push(pos[p] * f, 0, pos[p + 2] * f);
    idx.push(a, b, b + n, a, b + n, a + n);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  const m = new THREE.Mesh(g, seaMaterial(map, sun, L));
  m.position.set((map.min[0] + map.max[0]) / 2, map.water.y, (map.min[2] + map.max[2]) / 2); m.frustumCulled = false;
  return m;
}

const SHORES = 32;
function seaMaterial(map, sun, L) {
  const shore = map.water?.shore ?? [], boxes = new Float32Array(SHORES * 4), rim = new THREE.Vector4(1e6, 1e6, -1e6, -1e6);
  if (shore.length > SHORES) console.warn(`Ufer: nur die ersten ${SHORES} Kästen bekommen Schaum`);
  shore.slice(0, SHORES).forEach((b, i) => { boxes.set(b, i * 4); rim.set(Math.min(rim.x, b[0]), Math.min(rim.y, b[1]), Math.max(rim.z, b[2]), Math.max(rim.w, b[3])); });
  return new THREE.ShaderMaterial({
    uniforms: {
      t: { value: 0 }, sun: { value: sun }, eye: { value: new THREE.Vector3() }, ...skyOf(L), ...(L.night && { ufer: { value: null } }),
      dark: rgb(L.sea.map((v) => v * 0.42 + 0.01)), light: rgb(L.sea.map((v) => v * 1.1 + 0.03)),
      shore: { value: boxes }, shores: { value: Math.min(shore.length, SHORES) }, rim: { value: rim }, // rim umschließt alle Uferkästen
    },
    vertexShader: `uniform float t; varying vec3 w;
      void main(){ vec4 p = modelMatrix * vec4(position, 1.); float f = 1. - smoothstep(120., 420., length(p.xz));
        p.y += f * (sin(p.x * .21 + t * .9) * .16 + sin(p.z * .27 - t * 1.1 + p.x * .11) * .15 + sin((p.x + p.z) * .53 + t * 1.7) * .07);
        w = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }`,
    fragmentShader: `uniform float t; uniform vec3 sun, eye, dark, light; uniform vec4 rim, shore[${SHORES}]; uniform int shores; varying vec3 w; ${L.night ? 'uniform sampler2D ufer;' : ''} ${PATTERNS} ${SKY}
      float box(vec2 p, vec2 a, vec2 b){ vec2 q = max(a - p, p - b); return length(max(q, 0.)) + min(max(q.x, q.y), 0.); }
      void main(){
        vec3 n = normalize(cross(dFdx(w), dFdy(w))); if (n.y < 0.) n = -n;
        vec3 v = normalize(eye - w); float dist = length(eye - w);
        n = normalize(mix(n, vec3(0., 1., 0.), smoothstep(60., 300., dist)));
        float fr = pow(1. - max(dot(n, v), 0.), 4.);
        vec3 c = mix(dark, light, clamp(n.x * -1.4 + n.z * 1.6 + .45, 0., 1.));
        c = mix(c, skyAt(.10 + .3 * (1. - fr)) * vec3(.80, .92, .96), fr * .72);
        ${L.night ? wet((map.glows ?? []).filter((l) => l.wet)) : 'c += vec3(1., .82, .55) * pow(max(dot(n, normalize(sun + v)), 0.), 160.) * 1.6;'}
        if (box(w.xz, rim.xy, rim.zw) < 1.3) { // Schaum, höchstens 1,2 m breit: weiter draußen gar nicht erst suchen
          float d = 1e3;
          for (int i = 0; i < shores; i++) d = min(d, box(w.xz, shore[i].xy, shore[i].zw));
          float fo = vnoise(w.xz * 1.3 + t * .35) * .9 + sin(t * 1.2 + w.x * .4 + w.z * .4) * .18;
          c = mix(c, vec3(${L.night ? '.20, .29, .42' : '.86, .95, .93'}), (1. - smoothstep(fo, fo + .10, d)) * .85);
        }
        c = mix(c, haze, smoothstep(260., 1100., dist) * .96);
        gl_FragColor = vec4(c, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

// Nachts: dunkle Umrisse im Mondlicht. Vierte Zahl der Farbe: 1 = Haus mit erleuchteten Fenstern, 2 = leuchtet selbst
const NIGHT_FAR = `uniform vec3 sun, hor; uniform float k; varying vec3 n, c, w; varying float lit; ${PATTERNS}
      void main(){ vec3 e = normalize(n), q = c * (hor * (.42 + .30 * e.y) + vec3(.16, .23, .40) * max(dot(e, sun), 0.));
      q = mix(q, hor, k * .36);
      if (lit > 1.5) q = c;
      else if (lit > .5 && abs(e.y) < .5) { vec2 u = vec2(dot(w.xz, vec2(-e.z, e.x)), w.y) / vec2(3.1, 3.7), id = floor(u), f = abs(fract(u) - .5); float a = h21(id), b = h21(id + 5.3);
        q += mix(vec3(1., .62, .27), vec3(.62, .80, 1.), step(.86, b)) * step(f.x, .29) * step(f.y, .27) * step(.56, a) * (.30 + .70 * b); }
      gl_FragColor = vec4(q, 1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`;

function farMaterial(sun, hor, haze, night = false) {
  return new THREE.ShaderMaterial({
    uniforms: { sun: { value: sun }, hor: rgb(hor), k: { value: haze } }, // k: wie viel Dunst davor liegt
    vertexShader: `varying vec3 n, c, w; varying float lit; attribute vec4 tint; void main(){ mat4 m = modelMatrix * instanceMatrix; n = normalize(mat3(m) * normal); c = tint.rgb; lit = tint.a;
      vec4 p = m * vec4(position, 1.); w = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }`,
    fragmentShader: night ? NIGHT_FAR : `uniform vec3 sun, hor; uniform float k; varying vec3 n, c, w; void main(){
      vec3 e = normalize(n); vec3 q = c * (hor * (.62 + .22 * e.y) + vec3(.55, .42, .26) * max(dot(e, sun), 0.));
      q = mix(q, hor, k);
      gl_FragColor = vec4(q, 1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  });
}

function far(count, geo, fill, mat) {
  const flat = geo.index ? geo.toNonIndexed() : geo;
  flat.computeVertexNormals();
  const mesh = new THREE.InstancedMesh(flat, mat, count), tint = new Float32Array(count * 4), o = new THREE.Object3D();
  for (let i = 0; i < count; i++) {
    const c = fill(i, o) || [1, 1, 1];
    o.updateMatrix(); mesh.setMatrixAt(i, o.matrix); tint.set(c, i * 4);
  }
  flat.setAttribute('tint', new THREE.InstancedBufferAttribute(tint, 4));
  mesh.frustumCulled = false;
  return mesh;
}

// Jedes Material dieser Datei an einem leeren Netz. Damit lässt js/warm.js die Shader übersetzen, noch bevor die Karte geladen ist.
// Weggeworfen werden diese Materialien nie, deshalb überleben die Shader auch jeden Kartenwechsel.
// Die Zahl der Lampen steckt im Shader, deshalb steht das Licht der Explosionen (modules/weapons/fx/boom.js) schon mit da.
export function samples() {
  const sun = new THREE.Vector3(0, 1, 0), geo = new THREE.BufferGeometry();
  return [new THREE.PointLight(0xffffff, 0), new THREE.InstancedMesh(geo, farMaterial(sun, LIGHT.haze, 0), 1),
    ...[mapMaterial(), labelMaterial(new THREE.Texture()), skyMaterial(sun, LIGHT), seaMaterial({}, sun, LIGHT)].map((m) => new THREE.Mesh(geo, m))];
}

export function buildFar(sun, L, kind = 'harbour') {
  const night = !!L.night, look = (haze) => farMaterial(sun, L.haze.map((v, i) => v * 0.5 + L.mid[i] * 0.5), haze, night), group = new THREE.Group(), lights = group.userData.lights = [];
  let seed = 11;
  const r = (a, b) => { seed = (seed * 16807) % 2147483647; return a + (seed / 2147483647) * (b - a); };
  // Wolken aus Klumpen
  const puffs = [];
  for (let i = 0; i < 17; i++) {
    const a = r(0, 6.283), d = r(300, 520), y = r(70, 170), s = r(14, 30), n = Math.floor(r(4, 8));
    for (let k = 0; k < n; k++) puffs.push([Math.cos(a) * d + (k - n / 2) * s * 0.75 * -Math.sin(a), y + r(-0.12, 0.3) * s, Math.sin(a) * d + (k - n / 2) * s * 0.75 * Math.cos(a), s * r(0.55, 1) * (1 - Math.abs(k - n / 2) / n * 0.8)]);
  }
  const clouds = far(puffs.length, new THREE.IcosahedronGeometry(1, 1), (i, o) => {
    const [x, y, z, s] = puffs[i];
    o.position.set(x, y, z); o.scale.set(s, s * 0.55, s); o.rotation.set(0, i * 1.7, 0);
    return night ? [0.55, 0.62, 0.80] : [1.25, 1.28, 1.34];
  }, look(0.10));
  group.add(clouds);
  group.userData.clouds = clouds;
  if (kind !== 'harbour') return group;
  // Stadt am anderen Ufer
  const city = [];
  for (let i = 0; i < 120; i++) {
    const a = r(2.75, 6.1), d = r(330, 430), h = r(8, 26) * (r(0, 1) < 0.12 ? 2.4 : 1), w = r(9, 24);
    if (Math.abs(Math.sin(a) * d + 170) < 28) continue; // Fahrrinne für den Containerriesen
    city.push([Math.cos(a) * d, h, Math.sin(a) * d, w, -a, [[0.55, 0.42, 0.38], [0.5, 0.52, 0.55], [0.62, 0.56, 0.48]][i % 3]]);
  }
  const land = far(city.length + 1, new THREE.BoxGeometry(1, 1, 1), (i, o) => {
    if (i === city.length) { o.position.set(0, -2, -395); o.scale.set(900, 6, 90); o.rotation.set(0, 0, 0); return [0.42, 0.44, 0.40]; }
    const [x, h, z, w, a, c] = city[i];
    o.position.set(x, h / 2 - 2, z); o.scale.set(w, h, w * 0.7); o.rotation.set(0, a, 0);
    return night ? [...c, 1] : c;
  }, look(0.62));
  // Hafenkräne in der Ferne
  const bars = [];
  for (const [x, z, s] of [[-250, -210, 1], [-215, -235, 1.05], [-178, -255, 0.95], [210, -230, 1.1], [250, -205, 1]]) {
    const a = Math.atan2(x, z), c = Math.cos(a), n = Math.sin(a);
    const at = (u, y, w, su, sy, sw, tilt = 0) => bars.push([x + (u * c + w * n) * s, y * s, z + (-u * n + w * c) * s, su * s, sy * s, sw * s, a, tilt]);
    for (const u of [-9, 9]) at(u, 17, 0, 1.6, 38, 1.6);
    at(0, 32, 0, 19, 1.8, 1.8); at(0, 14, 0, 19, 1.4, 1.4); at(14, 36, 0, 64, 2, 2); at(9, 45, 0, 1.4, 18, 1.4);
    at(26, 45, 0, 38, 0.7, 0.7, -0.42);
    for (const [u, y] of [[9, 55], [46, 38]]) lights.push({ x: x + u * c * s, y: y * s - 2, z: z - u * n * s, col: [1, 0.10, 0.05], size: 0.5, kind: 6, k: 0.3 });
  }
  if (night) shore(city, bars, lights);
  const cranes = far(bars.length, new THREE.BoxGeometry(1, 1, 1), (i, o) => {
    const [x, y, z, sx, sy, sz, a, t, c] = bars[i];
    o.position.set(x, y - 2, z); o.scale.set(sx, sy, sz); o.rotation.set(0, a, t);
    return c ?? (i % 2 ? [0.75, 0.25, 0.16] : [0.7, 0.24, 0.15]);
  }, look(0.5));
  // Ein Containerriese zieht ganz langsam vorbei, js/stage.js schiebt ihn
  const load = [[0, 4.6, 0, 150, 9.2, 22, [0.07, 0.13, 0.24]], [70, 6.4, 0, 14, 8.6, 15, [0.07, 0.13, 0.24]], [79, 7.6, 0, 8, 6.2, 8, [0.07, 0.13, 0.24]], [1, 0.3, 0, 151, 1.6, 21.4, [0.42, 0.09, 0.07]],
    [-54, 19, 0, 11, 21, 19, [0.86, 0.84, 0.78]], [-52, 27, 0, 9, 3, 27, [0.86, 0.84, 0.78]], [-48.2, 27.3, 0, 1, 1.4, 22, [0.05, 0.08, 0.1]], [-65, 17, 0, 7, 17, 8, [0.78, 0.30, 0.06]], [-65, 24, 0, 7.3, 2.4, 8.3, [0.9, 0.86, 0.78]], [-53, 34, 0, 0.8, 12, 0.8, [0.8, 0.8, 0.8]]];
  const paint = [[0.62, 0.10, 0.05], [0.05, 0.22, 0.48], [0.03, 0.42, 0.38], [0.76, 0.42, 0.05], [0.74, 0.71, 0.64], [0.28, 0.06, 0.22]];
  for (let x = -40; x <= 60; x += 6.9) for (const z of [-7.2, 0, 7.2]) for (let k = 0, n = Math.floor(r(2, 5.6)); k < n; k++) load.push([x, 10.6 + k * 2.75, z, 6.4, 2.6, 6.9, paint[Math.floor(r(0, 6))]]);
  if (night) { // Licht im Deckshaus, dazu Topp- und Seitenlichter, die mitfahren
    load[4] = [...load[4].slice(0, 6), [0.86, 0.84, 0.78, 1]]; load[6] = [...load[6].slice(0, 6), [1.5, 1.05, 0.55, 2]];
    for (const [x, y, z, col] of [[-53, 41, 0, [1, 0.85, 0.6]], [80, 12.5, 0, [1, 0.85, 0.6]], [-50, 29, 13.5, [0.1, 1, 0.3]], [-50, 29, -13.5, [1, 0.12, 0.06]]]) lights.push({ x, y, z, col, size: 0.62, kind: 4 });
    for (let x = -36; x <= 72; x += 12) lights.push({ x, y: 9.6, z: 11.4, col: [1, 0.72, 0.4], size: 0.3, kind: 4 }, { x, y: 9.6, z: -11.4, col: [1, 0.72, 0.4], size: 0.3, kind: 4 });
  }
  const ship = far(load.length, new THREE.BoxGeometry(1, 1, 1), (i, o) => {
    const [x, y, z, sx, sy, sz, c] = load[i];
    o.position.set(x, y, z); o.scale.set(sx, sy, sz); o.rotation.set(0, 0, 0);
    return c;
  }, look(0.30));
  ship.position.set(0, -2.2, -170);
  group.userData.ship = ship;
  group.add(land, cranes, ship);
  if (night) group.userData.shore = shoreLights(lights.filter((l) => l.k));
  return group;
}

/* ------------------------------------------------------------------ Nacht */
// Das andere Ufer bei Nacht: Lichterkette an der Promenade, Schein der Häuser und ein Leuchtturm auf seinem Felsen im Südosten.
// Neue Kästen kommen zu bars ([x, y, z, Maße, Drehung, Neigung, Farbe]), Lichter zu lights.
const TOWER = [172, 172], WARM = [1, 0.66, 0.32];
function shore(city, bars, lights) {
  for (const [x, h, z, w] of city) lights.push({ x, z, col: WARM, k: 0.10 + h / 170, wide: w * 0.5 });
  for (let i = 0, n = 84; i < n; i++) {
    const a = 2.86 + i / n * 3.16, x = Math.cos(a) * 322, z = Math.sin(a) * 322, q = i % 6 / 6;
    if (Math.abs(z + 170) > 34) lights.push({ x, y: 6.5 - 14 * q * (1 - q), z, col: WARM, size: i % 6 ? 0.42 : 0.7, kind: 0, k: 0.42 });
  }
  const [x, z] = TOWER, add = (y, w, h, a, c, dx = 0, dz = 0, d = w) => bars.push([x + dx, y, z + dz, w, h, d, a, 0, c]);
  for (const [w, h, a, dx, dz] of [[34, 7, 0.4, 0, 0], [24, 9, 1.2, -9, 4], [20, 6, 0.1, 13, 6], [15, 11, 0.8, 6, -8]]) add(h / 2 - 1, w, h, a, [0.20, 0.19, 0.20], dx, dz, w * 0.8);
  for (let i = 0; i < 6; i++) for (const a of [0.2, 0.985]) add(11 + i * 5, 9.6 - i * 0.66, 5, a, i % 2 ? [0.86, 0.84, 0.78] : [0.78, 0.12, 0.06]);
  for (const a of [0.2, 0.985]) { add(39.2, 8.6, 1, a, [0.10, 0.11, 0.13]); add(45.3, 5.6, 1.4, a, [0.78, 0.12, 0.06]); }
  add(42, 3.9, 4.6, 0.2, [2.6, 2.1, 1.2, 2]); add(46.7, 2.4, 1.6, 0.2, [0.78, 0.12, 0.06]);
  add(10, 11, 7, 0.3, [0.75, 0.70, 0.60, 1], -13, 3, 8);
  lights.push({ x, y: 40, z, col: [1, 0.86, 0.56], size: 1.5, kind: 5, k: 0.75, wide: 2.4 });
  for (const phase of [0, Math.PI]) lights.push({ x, y: 40, z, col: [1, 0.88, 0.62], size: 1, kind: 3, phase });
}

// Alles, was nachts leuchtet, in einem einzigen Zeichenaufruf: Höfe um Lampen, Sterne, Lichtkegel, Leuchtfeuer. Jedes Licht ist ein Rechteck,
// das sich zur Kamera dreht. kind: 0 Hof, 1 Stern, 2 Kegel, 3 Strahl des Leuchtturms, 4 Hof auf dem Containerriesen, 5 Leuchtfeuer, 6 Blinklicht
export function buildGlow(map, far, moon) {
  const list = [], put = (x, y, z, size, col, kind, c = 0) => list.push([x, y, z, size, ...col, kind, c]);
  let seed = 77;
  const r = (a, b) => { seed = (seed * 16807) % 2147483647; return a + (seed / 2147483647) * (b - a); };
  for (let i = 0; i < 1300; i++) {
    const y = r(0.02, 1), a = r(0, 6.283), q = Math.sqrt(1 - y * y), v = new THREE.Vector3(Math.cos(a) * q, y, Math.sin(a) * q), k = 0.30 + 0.70 * r(0, 1) ** 5;
    if (v.dot(moon) < 0.985) put(v.x, v.y, v.z, 1.0 + 1.7 * k, [[0.80, 0.90, 1], [1, 0.90, 0.76], [0.92, 0.95, 1]][i % 3].map((c) => c * k * Math.min(1, y * 5 + 0.15)), 1, r(0, 9));
  }
  for (const l of map.glows ?? []) { put(l.x, l.y, l.z, l.size, lin(l.col), 0); if (l.cone) put(l.x, l.y, l.z, l.cone * 0.5, lin(l.col), 2, l.cone); }
  for (const l of far?.userData.lights ?? []) if (l.kind !== undefined) put(l.x, l.y, l.z, l.size, l.col, l.kind, l.phase ?? l.x);
  const g = new THREE.InstancedBufferGeometry(), all = new Float32Array(list.flat()), I = new THREE.InstancedInterleavedBuffer(all, 9);
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  [['a', 4, 0], ['b', 4, 4], ['c', 1, 8]].forEach(([n, size, at]) => g.setAttribute(n, new THREE.InterleavedBufferAttribute(I, size, at)));
  g.instanceCount = list.length;
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, premultipliedAlpha: true, side: THREE.DoubleSide,
    uniforms: { t: { value: 0 }, px: { value: new THREE.Vector2() }, ship: { value: far?.userData.ship?.matrixWorld ?? new THREE.Matrix4() } },
    vertexShader: `attribute vec4 a, b; attribute float c; uniform float t; uniform vec2 px; uniform mat4 ship; varying vec2 u; varying vec3 k; flat varying float art;
      void main(){
        u = position.xy; k = b.rgb; art = b.w; vec3 p = a.xyz, e = cameraPosition - p; float v = .5 - u.y * .5, g = t * .45;
        if (art == 1.) {
          vec4 q = projectionMatrix * vec4(mat3(viewMatrix) * p, 1.); k *= .74 + .26 * sin(t * (.7 + fract(c * 7.) * 2.4) + c * 40.);
          gl_Position = vec4(q.xy + u * px * a.w * q.w, q.w, q.w); return; }
        if (art == 2.) {
          float d = length(e.xz); p.y -= v * c; p.xz += vec2(-e.z, e.x) / max(d, .01) * u.x * a.w; k *= smoothstep(a.w, a.w * 3.2, d);
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); return; }
        if (art == 3.) {
          vec3 d = vec3(cos(g + c), -.03, sin(g + c)); k *= .45 + .75 * pow(max(dot(d, normalize(e)), 0.), 6.);
          p += d * v * 210. + normalize(cross(d, e)) * u.x * 12.; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); return; }
        float s = a.w;
        if (art == 4.) p = (ship * vec4(p, 1.)).xyz;
        if (art == 5.) s *= .55 + 1.9 * pow(abs(dot(normalize(e.xz), vec2(cos(g), sin(g)))), 50.);
        if (art == 6.) k *= smoothstep(-.1, .5, sin(t * 2.1 + c));
        vec4 m = viewMatrix * vec4(p, 1.); float d = length(m.xyz);
        m.xyz *= 1. - min(.5, .3 / d); m.xy += u * s * (.5 + d * .024); k *= smoothstep(.3, 3., d);
        gl_Position = projectionMatrix * m;
      }`,
    fragmentShader: `varying vec2 u; varying vec3 k; flat varying float art;
      void main(){
        float r = length(u), v = .5 - u.y * .5, i, core = 0.;
        if (art == 1.) i = smoothstep(1., .1, r);
        else if (art == 2.) i = smoothstep(1., .0, abs(u.x) / mix(.08, 1., v)) * pow(1. - v, 1.4) * .17;
        else if (art == 3.) i = smoothstep(1., .0, abs(u.x) / mix(.09, 1., v)) * pow(1. - v, 1.5) * .42;
        else { i = pow(max(0., 1. - r), 2.6) * .62; core = smoothstep(.20, .08, r); }
        gl_FragColor = vec4(k * i + mix(k, vec3(1., .95, .85), .55) * core, 1.);
      }`,
  }));
  m.frustumCulled = false; m.renderOrder = 2;
  return m;
}
