// Zeichnet alle Figuren auf einmal: ein Draw Call für die Körper, einer für die Umrisslinien, einer für den Schatten.
//
// Jede Figur belegt einen Platz ("slot") in einem gemeinsamen Eckenpuffer. Die Knochen aller Figuren liegen in einer
// kleinen Textur (eine Zeile pro Platz, 3 Pixel pro Knochen), der Vertex-Shader setzt die Teile damit direkt in die Welt.
// Verschiedene Skins und Waffen kosten deshalb keine weiteren Draw Calls.
import { NB } from './rig.js';
import { LIGHT, lightOf } from '../../js/light.js';

const EXTRA = 4;
const W = NB * 3 + EXTRA;
export const BODY_MAX = 10800, GUN_MAX = 1800; // Ecken pro Platz (3 je Dreieck)
const CAP = BODY_MAX + GUN_MAX;
const GHOSTS = 6; // so viele durchscheinende Figuren gleichzeitig

const VERT = /* glsl */`
  uniform highp sampler2D uBones; uniform float uTime;
  attribute vec4 aCol; attribute vec4 aMeta; attribute vec4 aInk;
  vec4 hopsX, hopsY, hopsZ, hopsA, hopsB, hopsC;
  vec4 hopsAt(int x, int s) { return texelFetch(uBones, ivec2(x, s), 0); }
  void hopsLoad() {
    int s = gl_VertexID / ${CAP}, b = int(aMeta.x + .5) * 3;
    hopsX = hopsAt(b, s); hopsY = hopsAt(b + 1, s); hopsZ = hopsAt(b + 2, s);
    hopsA = hopsAt(${NB * 3}, s); hopsB = hopsAt(${NB * 3 + 1}, s); hopsC = hopsAt(${NB * 3 + 2}, s);
  }
  vec3 hopsP(vec3 p) { vec4 q = vec4(p, 1.); return vec3(dot(hopsX, q), dot(hopsY, q), dot(hopsZ, q)); }
  vec3 hopsN(vec3 n) { return vec3(dot(hopsX.xyz, n), dot(hopsY.xyz, n), dot(hopsZ.xyz, n)); }
`;

// Geist: von innen dünn, am Rand leuchtend. Sehr nah vor der Kamera fast weg, in der Ferne dichter, damit man ihn findet.
const GHOST_VERT = /* glsl */`${VERT}
  uniform float uPx, uGrow; varying vec3 vN, vP, vA; varying vec4 vG; invariant gl_Position;
  void main() {
    hopsLoad(); vG = hopsAt(${NB * 3 + 3}, gl_VertexID / ${CAP});
    vP = hopsP(position); vA = pow(aCol.rgb, vec3(2.2)); vN = hopsN(normalize(mix(normal, aInk.xyz, .75)));
    vec4 v = viewMatrix * vec4(vP, 1.);
    v.xyz += mat3(viewMatrix) * hopsN(aInk.xyz) * max(max(-v.z, .1) * uPx, .0045) * uGrow;
    gl_Position = projectionMatrix * v;
    if (vG.a < .01) gl_Position = vec4(0., 0., -2., 1.);
  }`;
const GHOST_NEAR = 'smoothstep(.9, 3.6, length(cameraPosition - vP))';

export class Crowd {
  constructor({ THREE, scene, slots = 24, ink = true, shadow = true }) {
    this.THREE = THREE; this.scene = scene; this.slots = slots;
    const n = slots * CAP;
    this.data = new Float32Array(W * slots * 4);
    this.tex = new THREE.DataTexture(this.data, W, slots, THREE.RGBAFormat, THREE.FloatType);
    this.tex.minFilter = this.tex.magFilter = THREE.NearestFilter; this.tex.generateMipmaps = false; this.tex.needsUpdate = true;
    this.uniforms = {
      uBones: { value: this.tex }, uTime: { value: 0 }, uPx: { value: 0.002 }, uInk: { value: new THREE.Vector3(0.055, 0.06, 0.085) },
      uSky: { value: new THREE.Vector3() }, uRim: { value: new THREE.Vector3() }, uGround: { value: new THREE.Vector3(0.62, 0.55, 0.46) },
    };
    this.setLight(LIGHT);
    const g = this.geo = new THREE.BufferGeometry();
    const attr = (name, array, size, norm) => { const a = new THREE.BufferAttribute(array, size, norm); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, a); return a; };
    this.at = {
      pos: attr('position', new Float32Array(n * 3), 3, false), nor: attr('normal', new Int8Array(n * 4), 4, true),
      ink: attr('aInk', new Int8Array(n * 4), 4, true), col: attr('aCol', new Uint8Array(n * 4), 4, true), meta: attr('aMeta', new Uint8Array(n * 4), 4, false),
    };
    this.index = new THREE.BufferAttribute(new Uint32Array(n), 1); this.index.setUsage(THREE.DynamicDrawUsage);
    g.setIndex(this.index); g.setDrawRange(0, 0);
    this.use = Array.from({ length: slots }, () => ({ on: false, body: 0, gun: 0 }));
    this.dirty = true;

    const mat = this.mat = new THREE.MeshLambertMaterial();
    mat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.uniforms);
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${VERT}\n varying vec4 vCol; varying vec2 vSurf; varying vec4 vTint; varying vec4 vRim;`)
        .replace('#include <beginnormal_vertex>', 'hopsLoad(); vec3 objectNormal = hopsN(normal);')
        .replace('#include <begin_vertex>', 'vec3 transformed = hopsP(position); vCol = aCol; vSurf = aMeta.yz / 255.; vTint = hopsB; vRim = vec4(hopsC.rgb, hopsA.x);')
        .replace('#include <project_vertex>', '#include <project_vertex>\n if (hopsA.y < .5) gl_Position = vec4(0., 0., -2., 1.);');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n uniform float uTime; uniform vec3 uSky, uRim, uGround; varying vec4 vCol; varying vec2 vSurf; varying vec4 vTint; varying vec4 vRim;')
        .replace('#include <color_fragment>', `
          vec3 alb = pow(vCol.rgb, vec3(2.2)); float ao = vSurf.y, gloss = vSurf.x;
          diffuseColor.rgb = alb * mix(1., ao, .45);`)
        .replace('#include <aomap_fragment>', `
          vec3 Nw = inverseTransformDirection(normal, viewMatrix), V = normalize(vViewPosition);
          // Himmel oben, warmer Widerschein vom Boden unten: so liegt die Figur im selben Licht wie die Karte.
          // Auf Entfernung etwas heller und ohne dunkle Ecken, damit Gegner auch im Schatten auffallen.
          float far = smoothstep(9., 34., length(vViewPosition));
          vec3 amb = mix(uGround, uSky, smoothstep(-.9, .9, Nw.y));
          reflectedLight.indirectDiffuse = alb * (amb * mix(ao, 1., far * .7) + far * .30);
          vec3 E = reflectedLight.directDiffuse / max(diffuseColor.rgb * RECIPROCAL_PI, vec3(1e-4));
          #if NUM_DIR_LIGHTS > 0
            vec3 Hv = normalize(directionalLights[0].direction + V);
            totalEmissiveRadiance += E * (pow(max(dot(normal, Hv), 0.), 38.) * .22) * gloss;
          #endif
          float fr = pow(1. - max(dot(normal, V), 0.), 3.);
          totalEmissiveRadiance += uRim * fr * (.10 + .32 * gloss) * ao;
          totalEmissiveRadiance += alb * vCol.a * 1.7 + vRim.rgb * fr;`)
        .replace('#include <opaque_fragment>', `
          outgoingLight = mix(outgoingLight, vTint.rgb, vTint.a);
          outgoingLight = mix(outgoingLight, vec3(1.9, 1.75, 1.6), vRim.w);
          #include <opaque_fragment>`);
    };
    mat.customProgramCacheKey = () => 'hops-figuren';
    this.body = new THREE.Mesh(g, mat);
    this.body.frustumCulled = false; this.body.receiveShadow = true; this.body.castShadow = shadow;
    this.body.name = 'Figuren';
    const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
    depth.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.uniforms);
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${VERT}`)
        .replace('#include <begin_vertex>', 'hopsLoad(); vec3 transformed = hopsP(position);')
        .replace('#include <project_vertex>', '#include <project_vertex>\n if (hopsA.z < .5) gl_Position = vec4(0., 0., -2., 1.);');
    };
    depth.customProgramCacheKey = () => 'hops-figuren-schatten';
    this.body.customDepthMaterial = depth;
    scene.add(this.body);

    if (ink) {
      this.line = new THREE.Mesh(g, new THREE.ShaderMaterial({
        side: THREE.BackSide, uniforms: this.uniforms,
        vertexShader: `${VERT} uniform float uPx; varying vec4 vInk; varying float vSafe;
          void main() {
            hopsLoad();
            vec3 w = hopsP(position), n = hopsN(aInk.xyz);
            vec4 v = viewMatrix * vec4(w, 1.);
            float d = max(-v.z, .1);
            // gleich dick auf dem Bildschirm, aus der Nähe nie dünner als ein Pinselstrich
            v.xyz += mat3(viewMatrix) * n * max(d * uPx, .0045) * (1. + hopsC.w * 1.3);
            // Weiter weg hinter die Figur schieben: dann bleibt nur der äußere Umriss, und innen sind die Farben sauber
            v.xyz *= 1. + smoothstep(7., 22., d) * .45 / d;
            gl_Position = projectionMatrix * v;
            vInk = vec4(pow(aCol.rgb, vec3(2.2)), hopsA.x); vSafe = hopsC.w;
            if (hopsA.y < .5) gl_Position = vec4(0., 0., -2., 1.);
          }`,
        fragmentShader: `uniform vec3 uInk; varying vec4 vInk; varying float vSafe;
          void main() {
            vec3 c = mix(uInk, vInk.rgb * .22, .45);
            gl_FragColor = vec4(mix(mix(c, vec3(.12, 1.25, 1.7), min(1., vSafe * 1.4)), vec3(1.6), vInk.a), 1.); // vSafe: Spawnschutz leuchtet türkis
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      }));
      this.line.frustumCulled = false; this.line.name = 'Figuren-Umriss';
      scene.add(this.line);
    }
  }

  // Geister liegen in einer eigenen Eckenliste. Erst nur Tiefe, dann die Haut, dann der leuchtende Rand:
  // so scheint die Welt durch, aber nicht der eigene Rücken. Ohne Geist ist alles unsichtbar und kostet nichts,
  // nur das erste Bild zeichnet sie leer: So sind die Shader fertig, bevor der erste Geist losläuft.
  _ghosts() {
    const { THREE } = this, g = this.ghostGeo = new THREE.BufferGeometry();
    for (const n of ['position', 'normal', 'aInk', 'aCol', 'aMeta']) g.setAttribute(n, this.geo.getAttribute(n));
    this.ghostIndex = new THREE.BufferAttribute(new Uint32Array(GHOSTS * CAP), 1); this.ghostIndex.setUsage(THREE.DynamicDrawUsage); g.setIndex(this.ghostIndex);
    const make = (order, grow, frag, o) => {
      const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: { ...this.uniforms, uGrow: { value: grow } }, vertexShader: GHOST_VERT, fragmentShader: `uniform float uTime; varying vec3 vN, vP, vA; varying vec4 vG; void main() { ${frag} }`, transparent: true, ...o }));
      m.frustumCulled = false; m.renderOrder = order; m.name = 'Geist'; m.onAfterRender = () => { m.userData.warm = true; }; this.scene.add(m); this.dirty = true;
      return m;
    };
    const out = '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n';
    this.ghost = [
      make(5, 0, 'gl_FragColor = vec4(0.);', { colorWrite: false }),
      make(6, 0, `vec3 V = cameraPosition - vP; float d = length(V), f = pow(1. - abs(dot(normalize(vN), V / d)), 2.);
        float lum = dot(vA, vec3(.35, .5, .15)), a = mix(.30, .85, f);
        gl_FragColor = vec4(vG.rgb * (.34 + .6 * lum + .55 * f), mix(a, max(a, .7), smoothstep(12., 40., d)) * vG.a * mix(.05, 1., ${GHOST_NEAR}));${out}`, { depthWrite: false }),
      make(7, 1.15, `gl_FragColor = vec4(vG.rgb * 1.12, .95 * vG.a * ${GHOST_NEAR});${out}`, { depthWrite: false, side: THREE.BackSide }),
    ];
  }
  setGhost(slot, on) { const u = this.use[slot]; if (!!u.ghost !== on) { u.ghost = on; this.dirty = true; if (on && !this.ghost) this._ghosts(); } }

  // Lichtfarben der Karte übernehmen (siehe js/light.js)
  setLight(L) {
    const u = this.uniforms;
    u.uSky.value.set(...L.horizon.map((h, i) => h * 0.45 + L.zenith[i] * 0.75)); u.uRim.value.set(...L.horizon);
    // Der Boden wirft das Sonnenlicht zurück
    u.uGround.value.set(...L.sun.map((v, i) => 0.62 * [1, 0.887, 0.742][i] * v / LIGHT.sun[i]));
  }
  setMap(map) { this.setLight(lightOf(map ?? {})); if (map?.mode === 'parkour' && !this.ghost) this._ghosts(); }

  // Skin (Ergebnis von compile) auf einen Platz legen
  setBody(slot, c) {
    if (c.count > BODY_MAX) console.warn(`Skin hat ${c.count / 3} Dreiecke, erlaubt sind ${BODY_MAX / 3}`);
    this._write(slot * CAP, c, Math.min(c.count, BODY_MAX));
    this.use[slot].body = Math.min(c.count, BODY_MAX); this.dirty = true;
  }
  setGun(slot, c) {
    const n = c ? Math.min(c.count, GUN_MAX) : 0;
    if (n) this._write(slot * CAP + BODY_MAX, c, n);
    this.use[slot].gun = n; this.dirty = true;
  }
  _write(o, c, n) {
    for (const [name, size] of [['pos', 3], ['nor', 4], ['ink', 4], ['col', 4], ['meta', 4]]) {
      const a = this.at[name];
      a.array.set(n * size === c[name].length ? c[name] : c[name].subarray(0, n * size), o * size);
      a.addUpdateRange(o * size, n * size); a.needsUpdate = true;
    }
  }
  take() {
    const i = this.use.findIndex((u) => !u.on);
    if (i >= 0) { this.use[i].on = true; this.dirty = true; }
    return i;
  }
  free(slot) { const u = this.use[slot]; u.on = u.ghost = false; u.body = u.gun = 0; this.dirty = true; this.data[this.extra(slot) + 1] = this.data[this.extra(slot) + 2] = 0; }

  row(slot) { return slot * W * 4; }                 // Beginn der Knochenmatrizen
  extra(slot) { return slot * W * 4 + NB * 12; }     // [blitz, sichtbar, schatten, -], [tönung rgb, stärke], [rand rgb, schutz], [geist rgb, deckkraft]

  commit(camera, dt, height = 1080) {
    if (this.dirty) {
      this.dirty = false;
      const list = (index, geo, ghost, most) => {
        const I = index.array;
        let n = 0;
        this.use.forEach((u, s) => {
          if (!u.on || !!u.ghost !== ghost || most-- <= 0) return;
          for (let i = 0, o = s * CAP; i < u.body; i++) I[n++] = o + i;
          for (let i = 0, o = s * CAP + BODY_MAX; i < u.gun; i++) I[n++] = o + i;
        });
        index.clearUpdateRanges(); index.addUpdateRange(0, n); index.needsUpdate = true;
        geo.setDrawRange(0, n);
        return n;
      };
      this.count = list(this.index, this.geo, false, this.slots);
      if (this.ghost) this.ghostCount = list(this.ghostIndex, this.ghostGeo, true, GHOSTS);
    }
    if (this.ghost) for (const m of this.ghost) m.visible = this.ghostCount > 0 || !m.userData.warm;
    this.tex.needsUpdate = true;
    this.uniforms.uTime.value += dt;
    // Weltmaß eines Pixels in 1 m Entfernung, mal Strichbreite
    if (camera?.isPerspectiveCamera) this.uniforms.uPx.value = 2 * Math.tan(camera.fov * Math.PI / 360) / height * (1.1 + height / 1080 * 1.0);
  }

  dispose() {
    this.scene.remove(this.body); if (this.line) { this.scene.remove(this.line); this.line.material.dispose(); }
    if (this.ghost) { for (const m of this.ghost) { this.scene.remove(m); m.material.dispose(); } this.ghostGeo.dispose(); }
    this.geo.dispose(); this.mat.dispose(); this.body.customDepthMaterial.dispose(); this.tex.dispose();
  }
}
