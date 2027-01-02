// Himmel, Wolken und Ferne für die neuen Maps. Der Hauptcode ruft buildEnvironment(map) auf, wenn map.env gesetzt ist,
// statt Himmel, Meer und Hafen-Skyline der ersten Map zu bauen.
import { THREE } from '../../js/lib.js';
import { lightOf } from '../../js/light.js';

const v3 = (c) => `vec3(${c.map((v) => Number(v).toFixed(4)).join(',')})`;
// #include muss am Zeilenanfang stehen, sonst ersetzt three es nicht
const OUT = `
        #include <tonemapping_fragment>
        #include <colorspace_fragment>`;

function rng(seed) {
  let s = seed;
  return (a = 1, b) => { s = (s * 16807) % 2147483647; const r = s / 2147483647; return b === undefined ? r * a : a + r * (b - a); };
}

// Große Scheibe am Himmel, z. B. eine gestreifte Retro-Sonne: { dir, size (Grad), top, bottom, stripes, halo }
const disc = (o) => {
  const D = new THREE.Vector3(...o.dir).normalize(), R = new THREE.Vector3().crossVectors(D, new THREE.Vector3(0, 1, 0)).normalize(), U = new THREE.Vector3().crossVectors(R, D), z = Math.tan((o.size ?? 16) * Math.PI / 180).toFixed(4);
  return `{ float pz = dot(n, ${v3(D.toArray())}); if (pz > .1) { vec2 q = vec2(dot(n, ${v3(R.toArray())}), dot(n, ${v3(U.toArray())})) / pz / ${z}; float l = length(q), w = fwidth(l) * 1.2, m = 1. - smoothstep(1. - w, 1., l);
    ${o.stripes ? 'float e = -q.y + .28, st = e > 0. ? smoothstep(.0, .06, fract(e * 6.) - min(.78, .16 + e * .62)) : 1.; m *= st;' : ''}
    c = mix(c, ${v3(o.halo ?? o.bottom)}, exp(-max(0., l - 1.) * 2.4) * .55 * (1. - step(l, 1.) * .4)); c = mix(c, mix(${v3(o.bottom)}, ${v3(o.top)}, smoothstep(-.8, .8, q.y)), m); } }`;
};

export function skyDome(map, sun) {
  const L = lightOf(map), E = map.env ?? {}, k = E.sky ?? {};
  const top = k.top ?? L.deep ?? L.zenith, hor = k.horizon ?? L.horizon, low = k.ground ?? hor, glow = k.glow ?? [1.02, 0.78, 0.50];
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { sun: { value: sun } },
    vertexShader: 'varying vec3 d; void main(){ d = position; vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.); gl_Position = p.xyww; }',
    fragmentShader: `uniform vec3 sun; varying vec3 d;
      float h31(vec3 p){ p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      void main(){ vec3 n = normalize(d); float y = max(n.y, 0.), s = max(dot(n, sun), 0.);
        vec3 c = mix(${v3(hor)}, ${v3(top)}, pow(y, ${(k.curve ?? 0.42).toFixed(2)}));
        c = mix(c, ${v3(glow)}, pow(s, 6.) * ${(k.glowAmount ?? 0.34).toFixed(2)} * (1. - y));
        ${k.disc ? disc(k.disc) : ''}
        ${k.moon ? `float md = smoothstep(.99955, .99965, dot(n, sun)); c = mix(c, ${v3(k.moon)}, md); c += ${v3(k.moon)} * pow(s, 90.) * .16;`
          : `c += vec3(1., .85, .6) * (pow(s, 60.) * .35 + smoothstep(.9988, .9993, s) * 6.);`}
        ${k.stars ? `vec3 q = floor(n * 210.); float st = h31(q); vec3 f = fract(n * 210.) - .5; c += vec3(.9, .95, 1.) * step(.9975, st) * smoothstep(.42, .05, length(f)) * ${Number(k.stars).toFixed(2)} * smoothstep(.02, .3, n.y);` : ''}
        if (n.y < 0.) c = mix(${v3(hor)}, ${v3(low)}, smoothstep(0., -.06, n.y));
        gl_FragColor = vec4(c, 1.);
        ${OUT}
      }`,
  });
  const m = new THREE.Mesh(new THREE.IcosahedronGeometry(10, 3), mat);
  m.frustumCulled = false; m.renderOrder = -10;
  return m;
}

// Instanzen mit einfachem Licht und Dunst. item: { p, s, ry?, rx?, rz?, c, haze?, glow? }
function many(geo, items, L, sun, haze, night) {
  if (!items.length) return null;
  const mat = new THREE.ShaderMaterial({
    uniforms: { sun: { value: sun } },
    vertexShader: `varying vec3 n, c; varying float hz; varying vec3 lp; attribute vec4 tint; void main(){ mat4 m = modelMatrix * instanceMatrix; n = normalize(mat3(m) * (normal / vec3(dot(instanceMatrix[0].xyz, instanceMatrix[0].xyz), dot(instanceMatrix[1].xyz, instanceMatrix[1].xyz), dot(instanceMatrix[2].xyz, instanceMatrix[2].xyz)))); c = tint.rgb; hz = tint.a;
      vec4 p = m * vec4(position, 1.); lp = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }`,
    fragmentShader: `uniform vec3 sun; varying vec3 n, c, lp; varying float hz;
      float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      void main(){ vec3 k = normalize(n);
      vec3 q = c * (mix(${v3(L.horizon)}, ${v3(L.zenith)}, .18) * (.66 + .24 * k.y) + ${v3(L.sun)} * .27 * max(dot(k, sun), 0.));
      ${night ? `if (abs(k.y) < .5) { vec2 u = vec2(dot(lp.xz, vec2(-k.z, k.x)), lp.y) / vec2(3.4, 4.2), id = floor(u), f = abs(fract(u) - .5);
        q += mix(vec3(1., .6, .25), vec3(.4, .75, 1.), step(.75, h21(id + 5.))) * step(f.x, .3) * step(f.y, .28) * step(.62, h21(id)) * .55; }` : ''}
      q = mix(q, ${v3(haze)}, hz);
      gl_FragColor = vec4(q, 1.);
      ${OUT}
    }`,
  });
  // Flache Seiten brauchen je Seite eigene Ecken. Der Kasten hat sie schon: 24 mit Index statt 36, bei den Schriften einer Stadt sind das 170.000 Ecken weniger je Bild
  const box = geo.type === 'BoxGeometry', flat = geo.index && !box ? geo.toNonIndexed() : geo;
  if (!box) flat.computeVertexNormals();
  const mesh = new THREE.InstancedMesh(flat, mat, items.length), tint = new Float32Array(items.length * 4), o = new THREE.Object3D();
  items.forEach((it, i) => {
    o.position.set(...it.p); o.scale.set(...it.s); o.rotation.set(it.rx ?? 0, it.ry ?? 0, it.rz ?? 0, 'YXZ');
    o.updateMatrix(); mesh.setMatrixAt(i, o.matrix); tint.set([...it.c, it.haze ?? 0.4], i * 4);
  });
  flat.setAttribute('tint', new THREE.InstancedBufferAttribute(tint, 4));
  mesh.frustumCulled = false;
  return mesh;
}

const G = {
  box: () => new THREE.BoxGeometry(1, 1, 1),
  cone: (n = 6) => new THREE.ConeGeometry(0.5, 1, n, 1),
  cyl: (n = 8) => new THREE.CylinderGeometry(0.5, 0.5, 1, n, 1),
  rock: () => { const g = new THREE.CylinderGeometry(0.5, 0.12, 1, 7, 2); return g; },
  ico: () => new THREE.IcosahedronGeometry(0.5, 1),
};

// Kulissen. Jede gibt Listen von Instanzen zurück: { box, cone, cyl, rock, ico }
const FAR = {
  none: () => ({}),
  // Schwebende Inseln und Ballons
  islands: (r, c) => {
    const o = { rock: [], cone: [], ico: [], cyl: [] };
    for (let i = 0; i < 26; i++) {
      const a = r(0, 6.283), d = r(260, 620), y = r(-50, 90), s = r(16, 58), h = s * r(0.7, 1.2), x = c[0] + Math.cos(a) * d, z = c[1] + Math.sin(a) * d, hz = 0.25 + (d - 260) / 360 * 0.4;
      o.rock.push({ p: [x, y - h / 2, z], s: [s, h, s], ry: r(6), c: [0.42, 0.34, 0.30], haze: hz });
      o.cyl.push({ p: [x, y + s * 0.02, z], s: [s * 1.04, s * 0.05, s * 1.04], ry: r(6), c: [0.30, 0.52, 0.20], haze: hz });
      const n = Math.floor(r(2, 6));
      for (let k = 0; k < n; k++) { const b = r(6.283), e = r(0, s * 0.34), t = s * r(0.12, 0.26); o.cone.push({ p: [x + Math.cos(b) * e, y + t / 2, z + Math.sin(b) * e], s: [t * 0.6, t, t * 0.6], c: [0.16, 0.38, 0.22], haze: hz }); }
    }
    return o;
  },
  alps: (r, c) => {
    const o = { cone: [], ico: [] };
    for (let i = 0; i < 46; i++) {
      const a = i / 46 * 6.283 + r(-0.05, 0.05), d = r(300, 560), h = r(90, 230) * (d > 430 ? 1.35 : 0.8), w = h * r(1.5, 2.1), hz = 0.30 + (d - 300) / 260 * 0.35;
      const x = c[0] + Math.cos(a) * d, z = c[1] + Math.sin(a) * d, ry = r(6);
      o.cone.push({ p: [x, h / 2 - 40, z], s: [w, h, w], ry, c: [0.36, 0.40, 0.50], haze: hz });
      o.cone.push({ p: [x, h - 40 - h * 0.21, z], s: [w * 0.45, h * 0.45, w * 0.45], ry, c: [0.95, 0.97, 1.0], haze: hz * 0.8 });
    }
    for (let i = 0; i < 150; i++) { const a = r(6.283), d = r(150, 290), t = r(7, 16); o.cone.push({ p: [c[0] + Math.cos(a) * d, t / 2 - 18 + (d - 150) * 0.16, c[1] + Math.sin(a) * d], s: [t * 0.5, t, t * 0.5], c: [0.12, 0.28, 0.22], haze: 0.18 + (d - 150) / 140 * 0.2 }); }
    return o;
  },
  mesas: (r, c) => {
    const o = { cyl: [], cone: [], rock: [] };
    for (let i = 0; i < 34; i++) {
      const a = r(6.283), d = r(230, 560), h = r(30, 95), w = r(35, 120), x = c[0] + Math.cos(a) * d, z = c[1] + Math.sin(a) * d, hz = 0.25 + (d - 230) / 330 * 0.42, q = i % 3;
      o.cyl.push({ p: [x, h * 0.5 - 14, z], s: [w, h, w * r(0.6, 1)], ry: r(6), c: [[0.68, 0.30, 0.17], [0.74, 0.38, 0.20], [0.60, 0.26, 0.16]][q], haze: hz });
      o.cyl.push({ p: [x, h * 0.2 - 14, z], s: [w * 1.35, h * 0.4, w * 1.2], ry: r(6), c: [0.70, 0.40, 0.22], haze: hz });
      o.cyl.push({ p: [x, h - 13, z], s: [w * 0.9, h * 0.07, w * 0.7], ry: r(6), c: [0.82, 0.52, 0.30], haze: hz });
    }
    return o;
  },
  village: (r, c) => {
    const o = { box: [], cone: [], ico: [], cyl: [] };
    for (let i = 0; i < 16; i++) { const a = i / 16 * 6.283 + r(-0.1, 0.1), d = r(330, 470), w = r(220, 380), h = r(40, 95); o.ico.push({ p: [c[0] + Math.cos(a) * d, -14, c[1] + Math.sin(a) * d], s: [w, h * 2, w * 0.7], ry: r(6), c: [0.28 + r(0.08), 0.46 + r(0.08), 0.18], haze: 0.35 + r(0.12) }); }
    for (let i = 0; i < 170; i++) { const a = r(6.283), d = r(95, 300), t = r(8, 17), x = c[0] + Math.cos(a) * d, z = c[1] + Math.sin(a) * d; o.cyl.push({ p: [x, t * 0.2, z], s: [t * 0.08, t * 0.5, t * 0.08], c: [0.35, 0.24, 0.16], haze: 0.15 }); o.ico.push({ p: [x, t * 0.62, z], s: [t * 0.62, t * 0.75, t * 0.62], ry: r(6), c: [0.20 + r(0.12), 0.44 + r(0.12), 0.14], haze: 0.10 + (d - 95) / 205 * 0.25 }); }
    for (let i = 0; i < 60; i++) { const a = r(6.283), d = r(150, 290), w = r(9, 14), h = r(5, 8), x = c[0] + Math.cos(a) * d, z = c[1] + Math.sin(a) * d, ry = r(6), hz = 0.16 + (d - 150) / 140 * 0.22; o.box.push({ p: [x, h / 2, z], s: [w, h, w * 0.75], ry, c: [[0.92, 0.88, 0.78], [0.95, 0.80, 0.58], [0.85, 0.86, 0.88]][i % 3], haze: hz }); o.cone.push({ p: [x, h + w * 0.2, z], s: [w * 1.5, w * 0.45, w * 1.25], ry: ry + 0.785, c: [0.70, 0.26, 0.16], haze: hz }); }
    const x = c[0] - 160, z = c[1] - 190; o.box.push({ p: [x, 14, z], s: [9, 28, 9], c: [0.93, 0.90, 0.82], haze: 0.25 }); o.cone.push({ p: [x, 36, z], s: [11, 17, 11], c: [0.28, 0.38, 0.40], haze: 0.25 });
    return o;
  },
  skyline: (r, c) => {
    const o = { box: [] };
    for (let i = 0; i < 260; i++) {
      const a = r(6.283), d = 130 + 380 * Math.sqrt(r(1)), h = r(26, 70) * (r(1) < 0.16 ? 2.3 : 1) * (d < 200 ? 0.7 : 1), w = r(16, 36);
      o.box.push({ p: [c[0] + Math.cos(a) * d, h / 2 - 34, c[1] + Math.sin(a) * d], s: [w, h, w * r(0.6, 1.2)], ry: Math.round(r(4)) * 0.785 + 0.1, c: [[0.10, 0.11, 0.20], [0.14, 0.10, 0.22], [0.08, 0.13, 0.22]][i % 3], haze: 0.12 + (d - 130) / 380 * 0.62 });
    }
    return o;
  },
};

// Bewegte Deko ohne Kollision (Gondeln, Züge, Ballons): { parts: { box: [{ p, s, ry?, c }] }, path: [[x,y,z], ...], speed (m/s), count (Kopien, gleichmäßig verteilt),
// closed (Runde), pause (s, nur ohne closed: danach von vorn), straight (Ecken statt Kurven), bob (m), face: false = dreht sich nicht mit, sound: 'amb.train' = Klang, der mitfährt }. Vorne ist -z.
// at: [{ x, y, z, on }] je Kopie schreibt update() selbst hinein, der Ton liest es.
// pool: Alle zusammen teilen sich je Sorte (Kasten, Kugel, ...) ein Netz, sonst wäre jede Katze und jede Gondel ein eigener Zeichenaufruf
function mover(o, pool) {
  const pts = o.path.map((p) => new THREE.Vector3(...p)), closed = !!o.closed, count = o.count ?? 1;
  const curve = pts.length < 3 && !closed ? new THREE.LineCurve3(pts[0], pts[1]) : new THREE.CatmullRomCurve3(pts, closed, 'catmullrom', o.straight ? 0 : 0.5);
  curve.arcLengthDivisions = 400;
  const len = curve.getLength(), all = len + (closed ? 0 : (o.pause ?? 0) * o.speed), obj = new THREE.Object3D(), P = new THREE.Vector3(), T = new THREE.Vector3(), A = new THREE.Matrix4(), B = new THREE.Matrix4();
  const sets = Object.keys(o.parts).map((k) => {
    const items = o.parts[k], all = pool[k] ??= { items: [], mesh: null }, from = all.items.length;
    for (let j = 0; j < count; j++) all.items.push(...items);
    const local = items.map((it) => { obj.position.set(...it.p); obj.scale.set(...it.s); obj.rotation.set(it.rx ?? 0, it.ry ?? 0, it.rz ?? 0, 'YXZ'); obj.updateMatrix(); return obj.matrix.clone(); });
    return { all, from, local };
  });
  return {
    update(t) {
      for (let j = 0; j < count; j++) {
        const d = (((t * o.speed + (o.phase ?? 0) * all + j / count * all) % all) + all) % all, on = d <= len, u = Math.min(1, d / len);
        curve.getPointAt(u, P); curve.getTangentAt(u, T);
        obj.position.copy(P); obj.position.y += (o.bob ?? 0) * Math.sin(t * 0.9 + j * 2.1); obj.scale.setScalar(on ? 1 : 0); obj.rotation.set(0, o.face === false ? 0 : Math.atan2(-T.x, -T.z), 0); obj.updateMatrix(); A.copy(obj.matrix);
        for (const q of sets) q.local.forEach((m, i) => q.all.mesh.setMatrixAt(q.from + j * q.local.length + i, B.multiplyMatrices(A, m)));
        const w = (o.at ??= [])[j] ??= {}; w.x = P.x; w.y = P.y; w.z = P.z; w.on = on; // hier ist es gerade, für den Ton
      }
    },
  };
}

// Schnee, Staub, Blüten rund um die Kamera: { count, size (m), color, fall (m/s), wind: [x, z], sway, box (m), alpha, dry: [[x0,y0,z0,x1,y1,z1], ...] = dort (drinnen) keine }
function particles(o, r) {
  const n = o.count ?? 500, pos = new Float32Array(n * 3).map(() => r(1)), geo = new THREE.BufferGeometry(), B = (o.box ?? 34).toFixed(1), dry = (o.dry ?? []).slice(0, 12);
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { t: { value: 0 }, eye: { value: new THREE.Vector3() }, h: { value: 1080 } },
    vertexShader: `uniform float t, h; uniform vec3 eye; varying float a; void main(){ float k = fract(position.x * 57.31 + position.z * 13.7);
      vec3 q = position * ${B} + vec3(${(o.wind?.[0] ?? 0.4).toFixed(2)}, ${(-(o.fall ?? 1.2)).toFixed(2)}, ${(o.wind?.[1] ?? 0.2).toFixed(2)}) * t * (.7 + .6 * k);
      q.xz += vec2(sin(t * .9 + k * 40.), cos(t * .7 + k * 60.)) * ${(o.sway ?? 0.4).toFixed(2)};
      vec3 w = mod(q - eye, ${B}) - ${B} * .5, p = w + eye; vec4 v = viewMatrix * vec4(p, 1.); float d = length(w);
      a = ${(o.alpha ?? 0.85).toFixed(2)} * smoothstep(.5, 1.6, d) * (1. - smoothstep(${B} * .32, ${B} * .5, d));
      ${dry.map((b) => `if (p.x > ${b[0].toFixed(1)} && p.x < ${b[3].toFixed(1)} && p.y > ${b[1].toFixed(1)} && p.y < ${b[4].toFixed(1)} && p.z > ${b[2].toFixed(1)} && p.z < ${b[5].toFixed(1)}) a = 0.;`).join(' ')}
      gl_Position = projectionMatrix * v; gl_PointSize = clamp(${(o.size ?? 0.07).toFixed(3)} * (.6 + .8 * k) * projectionMatrix[1][1] * h * .5 / max(.1, -v.z), 1., 60.); }`,
    fragmentShader: `varying float a; void main(){ float l = length(gl_PointCoord - .5); if (a < .01 || l > .5) discard; gl_FragColor = vec4(${v3(o.color ?? [1, 1, 1])}, a * (1. - smoothstep(.25, .5, l))); ${OUT} }`,
  });
  const m = new THREE.Points(geo, mat); m.frustumCulled = false; m.renderOrder = 5;
  return m;
}

export function buildEnvironment(map) {
  const E = map.env ?? {}, L = lightOf(map), group = new THREE.Group();
  const sun = new THREE.Vector3(...map.sun).normalize();
  const c = [(map.min[0] + map.max[0]) / 2, (map.min[2] + map.max[2]) / 2];
  const haze = E.haze ?? E.sky?.horizon ?? L.horizon, r = rng(E.seed ?? 11);
  group.add(skyDome(map, sun));
  // far: Name, eigene Funktion (r, c, FAR) => { box: [...], cone, cyl, rock, ico } oder eine Liste davon. props: eigene Teile dazu, ohne Kollision
  for (const f of [E.far ?? 'none', E.props ?? null].flat().filter(Boolean)) {
    const parts = typeof f === 'function' ? f(r, c, FAR) : typeof f === 'object' ? f : (FAR[f] ?? FAR.none)(r, c);
    for (const k of Object.keys(parts)) { const m = many(G[k](), parts[k], L, sun, haze, f === 'skyline'); if (m) group.add(m); }
  }
  // Wolken
  let clouds = null;
  const cl = E.clouds;
  if (cl) {
    const puffs = [];
    for (let i = 0; i < (cl.count ?? 17); i++) {
      const a = r(0, 6.283), d = r(cl.near ?? 300, cl.far ?? 540), y = r(cl.y?.[0] ?? 70, cl.y?.[1] ?? 170), s = r(14, 30) * (cl.size ?? 1), n = Math.floor(r(4, 8));
      for (let k = 0; k < n; k++) { const w = s * r(1.1, 2) * (1 - Math.abs(k - n / 2) / n * 0.8); puffs.push({ p: [c[0] + Math.cos(a) * d + (k - n / 2) * s * 0.75 * -Math.sin(a), y + r(-0.12, 0.3) * s, c[1] + Math.sin(a) * d + (k - n / 2) * s * 0.75 * Math.cos(a)], s: [w, w * 0.55, w], ry: k * 1.7, c: cl.color ?? [1.25, 1.28, 1.34], haze: 0.10 }); }
    }
    clouds = many(G.ico(), puffs, L, sun, haze);
    if (clouds) group.add(clouds);
  }
  // Wolkenmeer unter der Map
  let sea = null;
  if (E.cloudSea) {
    const puffs = [], R = E.cloudSea.radius ?? 520;
    for (let i = 0; i < (E.cloudSea.count ?? 420); i++) { const a = r(6.283), d = R * Math.sqrt(r(1)), s = r(26, 62) * (0.6 + d / R); puffs.push({ p: [c[0] + Math.cos(a) * d, E.cloudSea.y - s * 0.12 + r(-3, 3), c[1] + Math.sin(a) * d], s: [s, s * 0.42, s], ry: r(6), c: E.cloudSea.color ?? [1.22, 1.24, 1.30], haze: 0.08 + 0.62 * (d / R) ** 1.6 }); }
    sea = many(G.ico(), puffs, L, sun, haze);
    group.add(sea);
    const plane = new THREE.Mesh(new THREE.CircleGeometry(2400, 48).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
      uniforms: {}, vertexShader: 'varying vec3 w; void main(){ vec4 p = modelMatrix * vec4(position, 1.); w = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }',
      fragmentShader: `varying vec3 w; void main(){ float d = length(w.xz - vec2(${c[0].toFixed(1)}, ${c[1].toFixed(1)})); gl_FragColor = vec4(mix(${v3(E.cloudSea.base ?? [0.80, 0.84, 0.92])}, ${v3(haze)}, smoothstep(${(R * 0.4).toFixed(0)}., ${(R * 1.7).toFixed(0)}., d)), 1.); ${OUT} }`,
    }));
    plane.position.set(c[0], E.cloudSea.y - 6, c[1]); plane.frustumCulled = false;
    group.add(plane);
  }
  // Boden bis zum Horizont: { y, color, radius? }
  if (E.ground) {
    const hole = E.ground.hole; // [x0, z0, x1, z1]: hier liegt die Map selbst, z. B. mit Becken, die tiefer als der Boden sind
    const g = new THREE.Mesh(new THREE.CircleGeometry(2400, 48).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
      vertexShader: 'varying vec3 w; void main(){ vec4 p = modelMatrix * vec4(position, 1.); w = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }',
      fragmentShader: `varying vec3 w; void main(){ ${hole ? `if (w.x > ${hole[0].toFixed(2)} && w.x < ${hole[2].toFixed(2)} && w.z > ${hole[1].toFixed(2)} && w.z < ${hole[3].toFixed(2)}) discard;` : ''} float d = length(w.xz - vec2(${c[0].toFixed(1)}, ${c[1].toFixed(1)})); vec3 q = ${v3(E.ground.color)} * (${v3(L.horizon)} * .8 + ${v3(L.sun)} * ${(0.27 * sun.y).toFixed(3)}); ${E.ground.grid ? `{ float gs = ${E.ground.grid.size.toFixed(2)}, wd = ${(E.ground.grid.width ?? 0.12).toFixed(3)}; vec2 f = fwidth(w.xz), g = abs(fract(w.xz / gs - .5) - .5) * gs, a = 1. - smoothstep(vec2(wd), vec2(wd) + f * 1.5, g); q += ${v3(E.ground.grid.color)} * max(a.x, a.y) * clamp(1.6 - max(f.x, f.y) / gs * 3.2, 0.05, 1.); }` : ''} gl_FragColor = vec4(mix(q, ${v3(haze)}, smoothstep(60., ${(E.ground.radius ?? 700).toFixed(0)}., d)), 1.); ${OUT} }`,
    }));
    g.position.set(c[0], E.ground.y, c[1]); g.frustumCulled = false; g.renderOrder = -5; group.add(g);
  }
  // Wasserflächen: [{ x0,z0,x1,z1,y, color?, deep? }]
  const pools = [];
  for (const w of E.waters ?? []) {
    const g = new THREE.PlaneGeometry(w.x1 - w.x0, w.z1 - w.z0, Math.ceil((w.x1 - w.x0) / 1.4), Math.ceil((w.z1 - w.z0) / 1.4)).rotateX(-Math.PI / 2);
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { t: { value: 0 }, sun: { value: sun }, eye: { value: new THREE.Vector3() } },
      vertexShader: 'uniform float t; varying vec3 w; void main(){ vec4 p = modelMatrix * vec4(position, 1.); p.y += sin(p.x * 1.1 + t * 1.6) * .025 + sin(p.z * 1.4 - t * 1.3 + p.x * .5) * .025; w = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }',
      fragmentShader: `uniform float t; uniform vec3 sun, eye; varying vec3 w; void main(){
        float A = w.x * 1.1 + t * 1.6, C = w.z * 1.4 - t * 1.3 + w.x * .5, F = w.x * 3.7 + w.z * 2.3 - t * 2.1, H = w.z * 4.6 - w.x * 1.9 + t * 1.7, near = 1. - smoothstep(12., 45., length(eye - w)); // glatte Wellen, ohne Kacheln
        vec3 n = normalize(vec3(-.0275 * cos(A) - .0125 * cos(C) - (.045 * cos(F) - .025 * cos(H)) * near, 1., -.035 * cos(C) - (.028 * cos(F) + .055 * cos(H)) * near)), v = normalize(eye - w); float fr = pow(1. - max(dot(n, v), 0.), 4.);
        vec3 c = mix(${v3(w.color ?? [0.05, 0.50, 0.58])}, ${v3(L.horizon)}, .08 + fr * .6) + vec3(1., .9, .7) * pow(max(dot(n, normalize(sun + v)), 0.), 180.) * ${(L.sun[0] * 0.8).toFixed(2)};
        gl_FragColor = vec4(c, mix(${(w.alpha ?? 0.72).toFixed(2)}, .95, fr)); ${OUT} }`,
    });
    const m = new THREE.Mesh(g, mat); m.position.set((w.x0 + w.x1) / 2, w.y, (w.z0 + w.z1) / 2); pools.push(m); group.add(m);
  }
  const pool = {}, movers = (E.movers ?? []).map((m) => mover(m, pool)), moving = Object.keys(pool).map((k) => pool[k].mesh = many(G[k](), pool[k].items, L, sun, haze)).filter(Boolean);
  for (const m of moving) group.add(m);
  const dust = E.particles ? particles(E.particles, r) : null; if (dust) group.add(dust);
  const fog = E.fog ? new THREE.Fog(new THREE.Color(...(E.fog.color ?? haze)), E.fog.near, E.fog.far) : null;
  return {
    group, sun, fog, light: L,
    update(t, camera) {
      if (clouds) clouds.rotation.y = t * 0.0016;
      for (const m of movers) m.update(t);
      for (const m of moving) m.instanceMatrix.needsUpdate = true;
      if (dust) { const u = dust.material.uniforms; u.t.value = t; u.eye.value.copy(camera.position); u.h.value = (globalThis.innerHeight ?? 1080) * Math.min(2, globalThis.devicePixelRatio ?? 1); }
      for (const p of pools) { p.material.uniforms.t.value = t; p.material.uniforms.eye.value.copy(camera.position); }
    },
  };
}
