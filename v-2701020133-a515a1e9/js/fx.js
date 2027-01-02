// Effekte rund ums Movement: Staub, Spritzer, Ringe, Tempolinien, Sprungplatten, Seil.
// Schüsse, Einschläge und Explosionen gehören dem Waffenmodul.
import { THREE, clamp, damp, rand, lin } from './lib.js';
import { M, speedOf } from './move.js';

const DUST = { stone: 0xd8d2c4, sand: 0xe8cf98, wood: 0xcfae82, metal: 0xb9c2c6 };
const NEON = 0xd9f20b, GOLD = 0xffc02e;

export function createFx({ scene, camera, bus, G }) {
  const fx = { ropeForAll: false };
  const group = new THREE.Group();
  scene.add(group);

  /* --------------------------------------------- Klumpen: Staub und Wasser */
  const MAX = 480, mesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshLambertMaterial({ flatShading: true }), MAX);
  mesh.frustumCulled = false;
  mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3);
  group.add(mesh);
  const P = Array.from({ length: MAX }, () => ({ age: 1, life: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, s: 0, g: 0, d: 0, a: 0, cr: 0, cg: 0, cb: 0 }));
  let at = 0, alive = 0;
  const O = new THREE.Object3D();
  mesh.count = 0;
  const puff = (x, y, z, vx, vy, vz, s, life, col, g = 0, d = 3) => {
    const p = P[at], c = lin(col), k = rand(0.88, 1.08);
    p.age = 0; p.life = life; p.x = x; p.y = y; p.z = z; p.vx = vx; p.vy = vy; p.vz = vz; p.s = s; p.g = g; p.d = d; p.a = rand(6);
    p.cr = c[0] * k; p.cg = c[1] * k; p.cb = c[2] * k;
    at = (at + 1) % MAX;
  };
  // Die Lebenden stehen in jedem Bild dicht am Anfang der Puffer. Nur die werden hochgeladen und gezeichnet.
  const upload = (attr, n) => { attr.clearUpdateRanges(); attr.addUpdateRange(0, n * attr.itemSize); attr.needsUpdate = true; };
  function moveDust(dt) {
    const tint = mesh.instanceColor.array;
    alive = 0;
    for (const p of P) {
      if (p.age >= p.life) continue;
      p.age += dt;
      const q = Math.exp(-p.d * dt), at = alive * 3;
      p.vx *= q; p.vz *= q; p.vy = p.vy * q - p.g * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      const t = clamp(p.age / p.life, 0, 1);
      O.position.set(p.x, p.y, p.z); O.rotation.set(p.a + t, p.a * 2, t * 2);
      O.scale.setScalar(Math.max(0.0001, p.s * Math.min(1, t * 6 + 0.25) * (1 - t * t)));
      O.updateMatrix(); mesh.setMatrixAt(alive++, O.matrix);
      tint[at] = p.cr; tint[at + 1] = p.cg; tint[at + 2] = p.cb;
    }
    mesh.count = alive; // 0 heißt: kein Zeichenaufruf. visible bleibt an, sonst fehlte beim ersten Staub der Shader
    if (alive) { upload(mesh.instanceMatrix, alive); upload(mesh.instanceColor, alive); }
  }
  const dust = (x, y, z, n, v, size, foot, dx = 0, dz = 0) => {
    for (let i = 0; i < n; i++) {
      const a = (i + rand(0.8)) / n * Math.PI * 2, k = v * rand(0.6, 1.2);
      puff(x + Math.cos(a) * 0.25, y + 0.08, z + Math.sin(a) * 0.25, Math.cos(a) * k + dx, rand(0.4, 1.4), Math.sin(a) * k + dz, size * rand(0.6, 1.2), rand(0.28, 0.55), DUST[foot] ?? DUST.stone, -0.6, 4);
    }
  };

  /* ------------------------------------------------------------------ Ringe */
  const RN = 20, ring = new THREE.InstancedBufferGeometry();
  ring.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, -1, 1, 0, -1, 1, 0, 1, -1, 0, 1], 3));
  ring.setIndex([0, 2, 1, 0, 3, 2]);
  const rPos = new THREE.InstancedBufferAttribute(new Float32Array(RN * 4), 4), rCol = new THREE.InstancedBufferAttribute(new Float32Array(RN * 4), 4);
  ring.setAttribute('a', rPos); ring.setAttribute('b', rCol);
  ring.instanceCount = 0;
  const rings = []; // nur die lebenden
  const rMesh = new THREE.Mesh(ring, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: 'attribute vec4 a, b; varying vec2 u; varying vec4 c; void main(){ u = position.xz; c = b; gl_Position = projectionMatrix * viewMatrix * vec4(a.xyz + position * a.w, 1.); }',
    fragmentShader: `varying vec2 u; varying vec4 c; void main(){ float r = length(u), t = c.a, w = .30 * (1. - t) + .02;
      float k = smoothstep(1., .97, r) * smoothstep(1. - w - .03, 1. - w, r); if (t >= 1. || k < .01) discard; gl_FragColor = vec4(c.rgb, k * (1. - t * t)); 
      #include <colorspace_fragment>
    }`,
  }));
  rMesh.frustumCulled = false; rMesh.renderOrder = 3;
  group.add(rMesh);
  const addRing = (x, y, z, r, life, col) => {
    if (rings.length === RN) rings.shift();
    rings.push({ x, y: y + 0.03, z, r, life, age: 0, c: lin(col) });
  };
  function moveRings(dt) {
    let n = 0;
    for (const r of rings) {
      r.age += dt;
      const t = r.age / r.life;
      if (t >= 1) continue;
      rPos.setXYZW(n, r.x, r.y, r.z, r.r * (0.25 + 0.75 * (1 - (1 - t) ** 3))); rCol.setXYZW(n, r.c[0], r.c[1], r.c[2], t);
      rings[n++] = r;
    }
    rings.length = ring.instanceCount = n;
    if (n) { upload(rPos, n); upload(rCol, n); }
  }

  /* ------------------------------------------------------------ Tempolinien */
  const lines = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.ShaderMaterial({
    transparent: true, depthTest: false, depthWrite: false,
    uniforms: { k: { value: 0 }, t: { value: 0 }, asp: { value: 1 }, c: { value: new THREE.Vector2() }, gold: { value: 0 } },
    // 110 Strahlen um den Zielpunkt c. Jeder ist ein eigenes schmales Viereck, so rechnet die Grafikkarte nur, wo auch etwas zu sehen ist.
    // position: Nummer des Strahls, innen oder außen (0, 1), Seite (-1, 1). ray: Kopf, Schwanz und wie schmal er ist.
    vertexShader: `uniform float t, asp; uniform vec2 c; varying vec2 q; varying vec3 ray;
      float h(float n){ return fract(sin(n * 127.1) * 43758.5453); }
      void main(){
        float id = position.x, s = h(id), cyc = t * (1.3 + s * 1.9) + h(id + 7.), rad = .5 + fract(cyc) * 1.9;
        float on = step(.52, h(id + floor(cyc) * 3.7)), a = ((id + .5) / 110. - .5) * 6.28318;
        ray = vec3(rad, rad - .22 - .38 * s, 1.4 + s);
        q = mix(max(ray.y, .55) * .999, max(rad + .02, .55), position.y) * vec2(1., position.z * tan(.5 / ray.z / 110. * 6.28318)) * on;
        gl_Position = vec4(mat2(cos(a), sin(a), -sin(a), cos(a)) * q / vec2(asp, 1.) + c, 0., 1.);
      }`,
    fragmentShader: `uniform float k, gold; varying vec2 q; varying vec3 ray;
      void main(){
        float r = length(q);
        float w = smoothstep(ray.y, ray.x, r) * (1. - smoothstep(ray.x, ray.x + .02, r)) * smoothstep(.5, .1, abs(q.y) / r * 110. / 6.28318 * ray.z);
        gl_FragColor = vec4(1., 1. - .22 * gold, 1. - .72 * gold, w * smoothstep(.55, 1.35, r) * k * (1. + .6 * gold));
      }`,
  }));
  const rays = Array.from({ length: 110 }, (_, i) => i);
  lines.geometry.setAttribute('position', new THREE.Float32BufferAttribute(rays.flatMap((i) => [i, 0, -1, i, 1, -1, i, 1, 1, i, 0, 1]), 3));
  lines.geometry.setIndex(rays.flatMap((i) => [0, 1, 2, 0, 2, 3].map((k) => i * 4 + k)));
  lines.frustumCulled = false; lines.renderOrder = 900;
  group.add(lines);

  /* ---------------------------------------------------------- Sprungplatten */
  let pads = null;
  const padMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { t: { value: 0 } },
    vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.); }',
    fragmentShader: `uniform float t; varying vec2 u; void main(){ float s = fract(u.y * 2.6 - t * 1.5); float k = smoothstep(.0, .12, s) * (1. - smoothstep(.34, .46, s)) * pow(1. - u.y, 1.6);
      gl_FragColor = vec4(mix(vec3(.10, .85, .78), vec3(1.), .35), k * .72);
      #include <colorspace_fragment>
    }`,
  });
  // Platten, Seil und Staub teilen sich einen einzigen Shader. Dafür brauchen alle eine Farbe je Instanz, Weiß ändert nichts am Bild
  const white = (geo, mat, n) => { const m = new THREE.InstancedMesh(geo, mat, n); m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3).fill(1), 3); return m; };
  // Alle Platten einer Karte zusammen sind drei Zeichenaufrufe, egal wie viele es sind
  const padParts = [
    [new THREE.CylinderGeometry(1, 1.12, 0.14, 8), new THREE.MeshLambertMaterial({ color: 0x2c343b, flatShading: true }), 0.05],
    [new THREE.CylinderGeometry(0.86, 0.86, 0.05, 8), new THREE.MeshLambertMaterial({ color: 0x23b9ad, emissive: 0x0f6f68, flatShading: true }), 0.14],
    [new THREE.CylinderGeometry(0.95, 0.86, 2.3, 24, 1, true), padMat, 1.3],
  ];
  fx.setMap = (map) => {
    if (pads) { group.remove(pads); for (const m of pads.children) m.dispose(); }
    pads = new THREE.Group();
    const list = map.pads ?? [], m4 = new THREE.Matrix4();
    if (list.length) {
      for (const [geo, mat, up] of padParts) {
        const m = mat === padMat ? new THREE.InstancedMesh(geo, mat, list.length) : white(geo, mat, list.length);
        list.forEach((p, i) => m.setMatrixAt(i, m4.makeScale(p.r, 1, p.r).setPosition(p.x, p.y + up, p.z)));
        m.frustumCulled = false; m.receiveShadow = mat !== padMat;
        if (mat === padMat) m.renderOrder = 4;
        pads.add(m);
      }
    }
    group.add(pads);
  };

  /* --------------------------------------------------------- Seil am Haken */
  const ropes = new Map(), ropeGeo = new THREE.BoxGeometry(1, 1, 1).translate(0, 0, -0.5), ropeMat = new THREE.MeshLambertMaterial({ color: 0x2c343b, flatShading: true }), tipMat = new THREE.MeshLambertMaterial({ color: 0xf4a81d, flatShading: true });
  const A = new THREE.Vector3(), T = new THREE.Vector3();
  const addRope = (id) => {
    const r = { g: new THREE.Group(), line: white(ropeGeo, ropeMat, 1), tip: white(new THREE.OctahedronGeometry(0.16), tipMat, 1) };
    r.g.visible = false; r.g.add(r.line, r.tip); group.add(r.g); ropes.set(id, r);
    return r;
  };
  addRope('me'); // von Anfang an da, sonst hängt das Bild beim ersten Haken, bis Shader und Puffer fertig sind
  function rope(f, id, mine) {
    let r = ropes.get(id);
    const h = f?.alive ? f.s.hook : null;
    if (!h) { if (r) r.g.visible = false; return; }
    r ??= addRope(id);
    r.g.visible = true;
    if (mine) A.set(-0.34, -0.30, -0.5).applyQuaternion(camera.quaternion).add(camera.position);
    else A.set(f.view.x, f.view.y + f.view.h * 0.7, f.view.z);
    T.set(h.x, h.y, h.z);
    const k = clamp((f.s.time - h.t) / 0.07, 0.05, 1);
    T.lerpVectors(A, T, k);
    r.line.position.copy(A);
    r.line.lookAt(A.x * 2 - T.x, A.y * 2 - T.y, A.z * 2 - T.z);
    r.line.scale.set(0.024, 0.024, A.distanceTo(T));
    r.tip.position.copy(T);
  }

  /* -------------------------------------------------------------- Ereignisse */
  const near = (d) => Math.hypot(d.x - camera.position.x, d.y - camera.position.y, d.z - camera.position.z) < 60;
  bus.on('move', (d) => {
    if (!near(d)) return;
    if (d.what === 'land' && d.v > 4) dust(d.x, d.y, d.z, Math.round(clamp(d.v * 0.6, 3, 12)), 1.2 + d.v * 0.1, 0.09 + d.v * 0.005, d.foot);
    if (d.what === 'surf') dust(d.x, d.y, d.z, 8, 2.4, 0.13, d.foot);
    if (d.what === 'slide') dust(d.x, d.y, d.z, 7, 2, 0.12, d.foot);
    if (d.what === 'perfect') addRing(d.x, d.y, d.z, 1.1 + Math.min(1.4, d.v * 0.12), 0.34, NEON);
    if (d.what === 'walljump') dust(d.x - (d.v?.x ?? 0) * 0.42, d.y + 0.5, d.z - (d.v?.z ?? 0) * 0.42, 7, 1.8, 0.1, 'stone', (d.v?.x ?? 0) * 1.5, (d.v?.z ?? 0) * 1.5);
    if (d.what === 'skim') { // spritzt nach vorn weg, damit man es auch selbst sieht
      const s = G().byId.get(d.id)?.s, vx = s?.vx ?? 0, vz = s?.vz ?? 0;
      splash(d.x + vx * 0.12, d.y, d.z + vz * 0.12, 22, 0.5, 0.75, vx * 1.25, vz * 1.25);
      addRing(d.x + vx * 0.16, d.y + 0.02, d.z + vz * 0.16, 2.4, 0.6, d.v ? NEON : 0xe8fbfa);
    }
    if (d.what === 'pad') { addRing(d.x, d.y + 0.1, d.z, 2.6, 0.45, 0x5ff0e2); dust(d.x, d.y + 0.1, d.z, 10, 3, 0.14, 'stone'); }
  });
  const splash = (x, y, z, n, k, side = 1, wx = 0, wz = 0) => {
    for (let i = 0; i < n; i++) { const a = rand(6.283), v = rand(0.6, 4) * side; puff(x + Math.cos(a) * 0.3, y + 0.1, z + Math.sin(a) * 0.3, Math.cos(a) * v + wx, rand(4, 13) * k, Math.sin(a) * v + wz, rand(0.08, 0.26) * (0.6 + k * 0.4), rand(0.6, 1.2) * (0.4 + k * 0.6), i % 3 ? 0xdff4f2 : 0x6fc3c4, 20, 0.4); }
  };
  bus.on('splash', (d) => {
    splash(d.x, d.y + 0.4, d.z, 34, 1);
    addRing(d.x, d.y + 0.6, d.z, 4.5, 0.9, 0xe8fbfa);
  });
  bus.on('flow', (d) => {
    const f = d.up && G()?.byId.get(d.id);
    if (f?.alive && near(f.view)) addRing(f.view.x + f.view.vx * 0.1, f.view.y + 0.2, f.view.z + f.view.vz * 0.1, 1 + d.level * 0.5, 0.5, GOLD);
  });
  bus.on('spawn', (d) => { if (near(d)) addRing(d.x, d.y, d.z, 1.6, 0.5, 0xffffff); });

  let trail = 0;
  const dir = new THREE.Vector3();
  fx.update = (dt, me, playing) => {
    // Schleifspur
    trail += dt;
    if (trail > 0.035) {
      trail = 0;
      for (const f of G().fighters) {
        if (f.alive && f.flow?.level > 2 && f !== me && near(f.view)) puff(f.view.x + rand(-0.2, 0.2), f.view.y + rand(0.3, 1.3), f.view.z + rand(-0.2, 0.2), f.view.vx * 0.2, rand(0.2, 1.2), f.view.vz * 0.2, rand(0.05, 0.12), rand(0.35, 0.7), GOLD, -0.5, 3);
        if (!f.alive || !(f.s.sliding || f.s.run || f.s.surf > M.surfMin)) continue;
        const s = f.s, k = s.run;
        if (s.surf > M.surfMin) { // Gischt dort, wo du an der Schräge schleifst
          const l = Math.hypot(s.surfX, s.surfZ) || 1, n = 1 + Math.min(2, Math.floor(speedOf(s) / 9));
          for (let i = 0; i < n; i++) puff(f.view.x - s.surfX / l * 0.36 + rand(-0.1, 0.1), f.view.y + 0.05, f.view.z - s.surfZ / l * 0.36 + rand(-0.1, 0.1), s.vx * 0.45 + s.surfX * rand(1, 3), rand(1, 3.5), s.vz * 0.45 + s.surfZ * rand(1, 3), rand(0.05, 0.15), rand(0.25, 0.55), 0xf2fbfb, 9, 2);
          continue;
        }
        puff(f.view.x - (k ? k.x * 0.4 : 0) + rand(-0.15, 0.15), f.view.y + 0.08, f.view.z - (k ? k.z * 0.4 : 0) + rand(-0.15, 0.15), s.vx * 0.25 + rand(-0.6, 0.6), rand(0.5, 1.5), s.vz * 0.25 + rand(-0.6, 0.6), rand(0.05, 0.13), rand(0.25, 0.5), DUST[s.brush?.foot] ?? DUST.stone, -0.5, 4);
      }
    }
    moveDust(dt); moveRings(dt);
    padMat.uniforms.t.value += dt;

    // Tempolinien laufen aus dem Punkt, auf den du zufliegst
    const u = lines.material.uniforms, v = me && playing ? Math.hypot(me.s.vx, me.s.vy * 0.7, me.s.vz) : 0;
    let want = clamp((v - 13.5) / 15, 0, 1) * 0.42;
    if (want > 0) {
      dir.set(me.s.vx, me.s.vy * 0.5, me.s.vz).normalize();
      const f = camera.getWorldDirection(T).dot(dir);
      A.copy(camera.position).addScaledVector(dir, 10).project(camera);
      if (f > 0.35) u.c.value.set(clamp(A.x, -1.2, 1.2), clamp(A.y, -1, 1)); else want *= 0.25;
    }
    u.k.value = damp(u.k.value, want, 7, dt);
    u.gold.value = damp(u.gold.value, clamp((me?.flow?.level ?? 0) - 2, 0, 2) / 2, 5, dt); // viel Schwung färbt die Linien golden
    u.t.value += dt; u.asp.value = camera.aspect;
    lines.visible = u.k.value > 0.01;

    for (const f of G().fighters) if (f === me || fx.ropeForAll) rope(f, f.id, f === me && playing);
    for (const id of ropes.keys()) if (!G().byId.has(id)) rope(null, id);
  };
  fx.puff = puff; fx.ring = addRing; fx.dust = dust;
  Object.defineProperty(fx, 'count', { get: () => alive });
  Object.assign(fx, { puff, dust, ring: addRing, splash }); // auch für js/parcel.js
  return fx;
}
