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

export function mapMaterial() {
  const m = new THREE.MeshLambertMaterial();
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
      attribute vec3 aBake; attribute vec3 aCol; attribute vec2 aUv; attribute vec2 aDim; attribute float aMat;
      varying vec3 vBake; varying vec3 vAlb; varying vec3 vNw; varying vec3 vPw; varying vec2 vU; varying vec2 vD; varying float vM;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      vBake = aBake * aBake * ${LIGHT.max.toFixed(2)}; vAlb = aCol; vU = aUv; vD = aDim; vM = aMat; vNw = normal; vPw = position;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vBake; varying vec3 vAlb; varying vec3 vNw; varying vec3 vPw; varying vec2 vU; varying vec2 vD; varying float vM;
      ${PATTERNS}`)
      .replace('#include <color_fragment>', `
      int M = int(vM + .5);
      vec3 alb = pow(vAlb, vec3(2.2));
      vec2 fw = fwidth(vU) + 1e-5;
      float fu = fw.x, fv = fw.y, u = vU.x, v = vU.y;
      float edge = min(min(u, vD.x - u), min(v, vD.y - v)), fe = max(fu, fv);
      float tilt = 0.;          // Neigung der Rippen für das Licht
      float big = vnoise(vPw.xz * .23 + vPw.y * .31), mid = vnoise(vPw.xz * 1.7 + vPw.y * 2.3);
      vec3 glow = vec3(0.);
      if (M == 1) {
        float g = max(line(rep(vPw.x, 4.), .018, fwidth(vPw.x)), line(rep(vPw.z, 4.), .018, fwidth(vPw.z))) * step(.9, vNw.y);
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
        alb = mix(r, vec3(.05), g); glow = r * .35 * (1. - g);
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
      ${EXTRA}
      diffuseColor.rgb = alb;`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      if (tilt != 0.) { vec3 U = normalize(abs(vNw.y) > .9 ? vec3(dFdx(vU.x) == 0. ? 1. : 1., 0., 0.) : cross(vec3(0., 1., 0.), vNw));
        normal = normalize(normal + (viewMatrix * vec4(U, 0.)).xyz * tilt * .85); }`)
      .replace('#include <aomap_fragment>', `
      reflectedLight.indirectDiffuse = diffuseColor.rgb * vBake * (1. + tilt * .10);
      totalEmissiveRadiance += glow;`);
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
  g.setIndex(new THREE.BufferAttribute(mesh.idx, 1));
  return g;
}

export function decodeBake(text, count, need) {
  if (count !== need) { console.warn('Licht passt nicht zur Karte, tools/bake.mjs neu starten'); return new Uint8Array(need * 3).fill(150); }
  const s = atob(text.replace(/\s/g, '')), a = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i);
  return a;
}

// Alle Schilder liegen in einer Textur und sind ein einziges Netz.
export function buildLabels(labels, font) {
  const S = 2048, cv = document.createElement('canvas'), c = cv.getContext('2d');
  const slots = new Map(), pos = [], nor = [], uv = [], idx = [], keyOf = (l) => l.text + l.ink + (l.big ? 230 : 104);
  for (const l of labels) {
    const px = l.big ? 230 : 104;
    if (slots.has(keyOf(l))) continue;
    c.font = `${px}px ${font}`;
    slots.set(keyOf(l), { text: l.text, ink: l.ink, px, w: Math.min(S - 12, Math.ceil(c.measureText(l.text).width) + 12), h: Math.ceil(px * 1.24) });
  }
  // Reihen füllen, große und lange Schilder zuerst. Reicht der Platz nicht, wird die Textur höher.
  const rows = [];
  let need = 4;
  for (const s of [...slots.values()].sort((a, b) => b.px - a.px || b.w - a.w)) {
    let r = rows.find((q) => q.px === s.px && q.x + s.w <= S - 4);
    if (!r) { rows.push(r = { px: s.px, x: 4, y: need }); need += s.h + 8; }
    s.x = r.x; s.y = r.y; r.x += s.w + 8;
  }
  const T = need <= 1024 ? 1024 : need <= 2048 ? 2048 : 4096;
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
  const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  m.receiveShadow = true;
  return m;
}

const glsl = (c) => c.map((v) => v.toFixed(3)).join(',');
// Der sichtbare Himmel ist oben satter als das Licht, das er wirft
const SKY = (L) => `vec3 skyAt(float y){ vec3 c = mix(vec3(${glsl(L.haze)}), vec3(${glsl(L.mid)}), smoothstep(0., .13, y));
  c = mix(c, vec3(${glsl(L.high)}), smoothstep(.06, .46, y)); return mix(c, vec3(${glsl(L.deep)}), smoothstep(.34, 1., y)); }`;

export function buildSky(sun, L) {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { sun: { value: sun } },
    vertexShader: 'varying vec3 d; void main(){ d = position; vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.); gl_Position = p.xyww; }',
    fragmentShader: `uniform vec3 sun; varying vec3 d; ${SKY(L)}
      void main(){ vec3 n = normalize(d); float y = max(n.y, 0.), s = max(dot(n, sun), 0.);
        vec3 c = skyAt(y);
        c = mix(c, vec3(1.02, .84, .60), pow(s, 6.) * .30 * (1. - y));
        c += vec3(1., .85, .6) * (pow(s, 60.) * .35 + smoothstep(.9988, .9993, s) * 6.);
        gl_FragColor = vec4(c, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const m = new THREE.Mesh(new THREE.IcosahedronGeometry(10, 3), mat);
  m.frustumCulled = false; m.renderOrder = -10;
  return m;
}

export function buildSea(map, sun, L) {
  const HOR = glsl(L.haze), shore = map.water.shore ?? [];
  const seaDeep = glsl(L.sea.map((v) => v * 0.42 + 0.01)), seaLight = glsl(L.sea.map((v) => v * 1.1 + 0.03));
  // Ringe, die nach außen größer werden: nah viele kleine Dreiecke, fern wenige große
  const seg = 96, rings = 46, pos = [], idx = [];
  for (let r = 0; r <= rings; r++) {
    const R = r ? 3 + 150 * (r / rings) + 1300 * (r / rings) ** 5 : 0;
    for (let i = 0; i < seg; i++) { const a = (i + (r % 2) * 0.5) / seg * Math.PI * 2; pos.push(Math.cos(a) * R, 0, Math.sin(a) * R); }
  }
  for (let r = 0; r < rings; r++) for (let i = 0; i < seg; i++) {
    const a = r * seg + i, b = r * seg + (i + 1) % seg, c = a + seg, d = b + seg;
    if (r % 2) idx.push(a, d, c, a, b, d); else idx.push(a, b, c, b, d, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  const mat = new THREE.ShaderMaterial({
    uniforms: { t: { value: 0 }, sun: { value: sun }, eye: { value: new THREE.Vector3() } },
    vertexShader: `uniform float t; varying vec3 w;
      void main(){ vec4 p = modelMatrix * vec4(position, 1.); float f = 1. - smoothstep(120., 420., length(p.xz));
        p.y += f * (sin(p.x * .21 + t * .9) * .16 + sin(p.z * .27 - t * 1.1 + p.x * .11) * .15 + sin((p.x + p.z) * .53 + t * 1.7) * .07);
        w = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }`,
    fragmentShader: `uniform float t; uniform vec3 sun, eye; varying vec3 w; ${PATTERNS} ${SKY(L)}
      float box(vec2 p, vec2 a, vec2 b){ vec2 q = max(a - p, p - b); return length(max(q, 0.)) + min(max(q.x, q.y), 0.); }
      void main(){
        vec3 n = normalize(cross(dFdx(w), dFdy(w))); if (n.y < 0.) n = -n;
        vec3 v = normalize(eye - w); float dist = length(eye - w);
        n = normalize(mix(n, vec3(0., 1., 0.), smoothstep(60., 300., dist)));
        float fr = pow(1. - max(dot(n, v), 0.), 4.);
        vec3 deep = vec3(${seaDeep}), light = vec3(${seaLight});
        vec3 c = mix(deep, light, clamp(n.x * -1.4 + n.z * 1.6 + .45, 0., 1.));
        c = mix(c, skyAt(.10 + .3 * (1. - fr)) * vec3(.80, .92, .96), fr * .72);
        c += vec3(1., .82, .55) * pow(max(dot(n, normalize(sun + v)), 0.), 160.) * 1.6;
        float d = 1e3;
        ${shore.map((b) => `d = min(d, box(w.xz, vec2(${b[0].toFixed(2)}, ${b[1].toFixed(2)}), vec2(${b[2].toFixed(2)}, ${b[3].toFixed(2)})));`).join('\n        ')}
        float fo = vnoise(w.xz * 1.3 + t * .35) * .9 + sin(t * 1.2 + w.x * .4 + w.z * .4) * .18;
        c = mix(c, vec3(.86, .95, .93), (1. - smoothstep(fo, fo + .10, d)) * .85);
        c = mix(c, vec3(${HOR}), smoothstep(260., 1100., dist) * .96);
        gl_FragColor = vec4(c, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const m = new THREE.Mesh(g, mat);
  m.position.y = map.water.y; m.frustumCulled = false;
  return m;
}

function far(count, geo, fill, color, HOR) {
  const mat = new THREE.ShaderMaterial({
    uniforms: { sun: { value: new THREE.Vector3() } },
    vertexShader: `varying vec3 n, c, w; attribute vec3 tint; void main(){ mat4 m = modelMatrix * instanceMatrix; n = normalize(mat3(m) * normal); c = tint;
      vec4 p = m * vec4(position, 1.); w = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }`,
    fragmentShader: `uniform vec3 sun; varying vec3 n, c, w; void main(){
      vec3 k = normalize(n); vec3 q = c * (vec3(${HOR}) * (.62 + .22 * k.y) + vec3(.55, .42, .26) * max(dot(k, sun), 0.));
      q = mix(q, vec3(${HOR}), ${color});
      gl_FragColor = vec4(q, 1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  });
  const flat = geo.index ? geo.toNonIndexed() : geo;
  flat.computeVertexNormals();
  const mesh = new THREE.InstancedMesh(flat, mat, count), tint = new Float32Array(count * 3), o = new THREE.Object3D();
  for (let i = 0; i < count; i++) {
    const c = fill(i, o) || [1, 1, 1];
    o.updateMatrix(); mesh.setMatrixAt(i, o.matrix); tint.set(c, i * 3);
  }
  flat.setAttribute('tint', new THREE.InstancedBufferAttribute(tint, 3));
  mesh.frustumCulled = false;
  return mesh;
}

export function buildFar(sun, L, kind = 'harbour') {
  const HOR = glsl(L.haze.map((v, i) => v * 0.5 + L.mid[i] * 0.5)), group = new THREE.Group();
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
    return [1.25, 1.28, 1.34];
  }, '.10', HOR);
  clouds.material.uniforms.sun.value.copy(sun);
  group.add(clouds);
  group.userData.clouds = clouds;
  if (kind !== 'harbour') return group;
  // Stadt am anderen Ufer
  const city = [];
  for (let i = 0; i < 120; i++) {
    const a = r(2.75, 6.1), d = r(330, 430), h = r(8, 26) * (r(0, 1) < 0.12 ? 2.4 : 1), w = r(9, 24);
    city.push([Math.cos(a) * d, h, Math.sin(a) * d, w, -a, [[0.55, 0.42, 0.38], [0.5, 0.52, 0.55], [0.62, 0.56, 0.48]][i % 3]]);
  }
  const land = far(city.length + 1, new THREE.BoxGeometry(1, 1, 1), (i, o) => {
    if (i === city.length) { o.position.set(0, -2, -395); o.scale.set(900, 6, 90); o.rotation.set(0, 0, 0); return [0.42, 0.44, 0.40]; }
    const [x, h, z, w, a, c] = city[i];
    o.position.set(x, h / 2 - 2, z); o.scale.set(w, h, w * 0.7); o.rotation.set(0, a, 0);
    return c;
  }, '.62', HOR);
  // Hafenkräne in der Ferne
  const bars = [];
  for (const [x, z, s] of [[-250, -210, 1], [-215, -235, 1.05], [-178, -255, 0.95], [210, -230, 1.1], [250, -205, 1]]) {
    const a = Math.atan2(x, z), c = Math.cos(a), n = Math.sin(a);
    const at = (u, y, w, su, sy, sw, tilt = 0) => bars.push([x + (u * c + w * n) * s, y * s, z + (-u * n + w * c) * s, su * s, sy * s, sw * s, a, tilt]);
    for (const u of [-9, 9]) at(u, 17, 0, 1.6, 38, 1.6);
    at(0, 32, 0, 19, 1.8, 1.8); at(0, 14, 0, 19, 1.4, 1.4); at(14, 36, 0, 64, 2, 2); at(9, 45, 0, 1.4, 18, 1.4);
    at(26, 45, 0, 38, 0.7, 0.7, -0.42);
  }
  const cranes = far(bars.length, new THREE.BoxGeometry(1, 1, 1), (i, o) => {
    const [x, y, z, sx, sy, sz, a, t] = bars[i];
    o.position.set(x, y - 2, z); o.scale.set(sx, sy, sz); o.rotation.set(0, a, t);
    return i % 2 ? [0.75, 0.25, 0.16] : [0.7, 0.24, 0.15];
  }, '.5', HOR);
  for (const m of [land, cranes]) { m.material.uniforms.sun.value.copy(sun); group.add(m); }
  return group;
}
