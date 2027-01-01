// Zeichnet alle Figuren auf einmal: ein Draw Call für die Körper, einer für die Umrisslinien, einer für den Schatten.
//
// Jeder Skin und jede Waffe liegt nur einmal auf der Grafikkarte (store.js). Jede Figur belegt einen Platz ("slot"): eine
// Zeile in einer kleinen Textur mit ihren Knochen (3 Pixel pro Knochen), der Vertex-Shader setzt die Teile damit direkt in
// die Welt. Ein Draw Call besteht aus vielen Teilen: Nummer 2 * Platz ist der Körper, 2 * Platz + 1 die Waffe. Spawn, Tod
// und Waffenwechsel ändern so nur ein paar Zahlen, hochgeladen wird im Spiel nur die Knochentextur.
import { NB } from './rig.js';
import { LIGHT, lightOf } from '../../js/light.js';
import { Store, PART_HEAD, parts, put, multi, show } from './store.js';

const EXTRA = 4;
const W = NB * 3 + EXTRA;

const VERT = /* glsl */`${PART_HEAD}
  uniform highp sampler2D uBones; uniform float uTime;
  attribute vec4 aCol; attribute vec4 aMeta; attribute vec4 aInk;
  vec4 hopsX, hopsY, hopsZ, hopsA, hopsB, hopsC;
  vec4 hopsAt(int x, int s) { return texelFetch(uBones, ivec2(x, s), 0); }
  void hopsLoad() {
    int s = PART / 2, b = int(aMeta.x + .5) * 3;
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
    hopsLoad(); vG = hopsAt(${NB * 3 + 3}, PART / 2);
    vP = hopsP(position); vA = pow(aCol.rgb, vec3(2.2)); vN = hopsN(normalize(mix(normal, aInk.xyz, .75)));
    vec4 v = viewMatrix * vec4(vP, 1.);
    v.xyz += mat3(viewMatrix) * hopsN(aInk.xyz) * max(max(-v.z, .1) * uPx, .0045) * uGrow;
    gl_Position = projectionMatrix * v;
    if (vG.a < .01) gl_Position = vec4(0., 0., -2., 1.);
  }`;
const GHOST_NEAR = 'smoothstep(.9, 3.6, length(cameraPosition - vP))';

export class Crowd {
  constructor({ THREE, scene, slots = 24, skins = 1, ink = true, shadow = true }) {
    this.THREE = THREE; this.scene = scene; this.slots = slots;
    this.data = new Float32Array(W * slots * 4);
    this.tex = new THREE.DataTexture(this.data, W, slots, THREE.RGBAFormat, THREE.FloatType);
    this.tex.minFilter = this.tex.magFilter = THREE.NearestFilter; this.tex.generateMipmaps = false; this.tex.needsUpdate = true;
    this.uniforms = {
      uBones: { value: this.tex }, uTime: { value: 0 }, uPx: { value: 0.002 }, uInk: { value: new THREE.Vector3(0.055, 0.06, 0.085) },
      uSky: { value: new THREE.Vector3() }, uRim: { value: new THREE.Vector3() }, uGround: { value: new THREE.Vector3(0.62, 0.55, 0.46) }, uNight: { value: 0 },
    };
    this.setLight(LIGHT);
    this.store = new Store(THREE, skins * 7000, skins * 32000);
    this.use = Array.from({ length: slots }, () => ({ on: false, ghost: false, body: null, gun: null, ball: new THREE.Sphere() }));
    // Vier Listen, was gezeichnet wird. flag: 1 = im Bild zu sehen, 2 = wirft Schatten (siehe extra)
    const list = (range, flag, ghost = false) => ({ range, flag, ghost, ...parts(slots * 2) });
    this.draw = { body: list('body', 1), ink: list('ink', 1), depth: list('depth', 2), ghost: list('body', 1, true) };
    this.view = new THREE.Frustum(); this.toClip = new THREE.Matrix4(); this.box = new THREE.Box3();
    const g = this.store.geo;

    const mat = this.mat = new THREE.MeshLambertMaterial();
    mat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.uniforms);
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${VERT}\n varying vec4 vCol; varying vec3 vSurf; varying vec4 vTint; varying vec4 vRim; varying vec3 vLamp, vLampD;`)
        .replace('#include <beginnormal_vertex>', 'hopsLoad(); vec3 objectNormal = hopsN(normal);')
        .replace('#include <begin_vertex>', 'vec3 transformed = hopsP(position); vCol = aCol; vSurf = aMeta.yzw / 255.; vTint = hopsB; vRim = vec4(hopsC.rgb, hopsA.x); { vec4 q = hopsAt(' + (NB * 3 + 3) + ', PART / 2); vLamp = q.rgb; vLampD = vec3(hopsA.w, 0., q.w); vLampD.y = sqrt(max(0., 1. - dot(vLampD, vLampD))); }');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n uniform float uTime, uNight; uniform vec3 uSky, uRim, uGround; varying vec4 vCol; varying vec3 vSurf; varying vec4 vTint; varying vec4 vRim; varying vec3 vLamp, vLampD;')
        .replace('#include <color_fragment>', `
          vec3 alb = pow(vCol.rgb, vec3(2.2)); float ao = vSurf.y, gloss = vSurf.x;
          diffuseColor.rgb = alb * mix(1., ao, .45);`)
        .replace('#include <aomap_fragment>', `
          vec3 Nw = inverseTransformDirection(normal, viewMatrix), V = normalize(vViewPosition);
          // Himmel oben, warmer Widerschein vom Boden unten: so liegt die Figur im selben Licht wie die Karte.
          // Auf Entfernung etwas heller und ohne dunkle Ecken, damit Gegner auch im Schatten auffallen.
          float far = smoothstep(9., 34., length(vViewPosition));
          vec3 amb = mix(uGround, uSky, smoothstep(-.9, .9, Nw.y)) + vLamp * (.16 + .84 * max(dot(Nw, vLampD), 0.));
          reflectedLight.indirectDiffuse = alb * (amb * mix(ao, 1., far * .7) + far * .30);
          vec3 E = reflectedLight.directDiffuse / max(diffuseColor.rgb * RECIPROCAL_PI, vec3(1e-4));
          #if NUM_DIR_LIGHTS > 0
            vec3 Hv = normalize(directionalLights[0].direction + V);
            totalEmissiveRadiance += E * (pow(max(dot(normal, Hv), 0.), 38.) * .22) * gloss;
          #endif
          float fr = pow(1. - max(dot(normal, V), 0.), 3.);
          totalEmissiveRadiance += uRim * fr * (.10 + .32 * gloss) * ao;
          totalEmissiveRadiance += alb * vCol.a * 1.7 + vRim.rgb * fr;
          // Im Dunkeln leuchtet die Warnweste, und die Reflexstreifen werfen das Licht zu dem zurück, der hinschaut
          float cloth = step(.25, vSurf.z), strip = step(.75, vSurf.z), face = max(dot(normal, V), 0.);
          totalEmissiveRadiance += alb * uNight * cloth * mix(.50, .25 + .95 * face * face, strip) * mix(ao, 1., .5);`)
        .replace('#include <opaque_fragment>', `
          outgoingLight = mix(outgoingLight, vTint.rgb, vTint.a);
          outgoingLight = mix(outgoingLight, vec3(1.9, 1.75, 1.6), vRim.w);
          #include <opaque_fragment>`);
    };
    mat.customProgramCacheKey = () => 'hops-figuren';
    this.body = multi(new THREE.Mesh(g, mat), this.draw.body);
    this.body.receiveShadow = true; this.body.castShadow = shadow;
    this.body.onBeforeRender = (r, _, camera) => this._pick(this.draw.body, camera);
    // Der Schatten braucht andere Teile als das Bild: auch Figuren hinter mir und mich selbst
    this.body.onBeforeShadow = (r, _, camera, sun) => { this._pick(this.draw.depth, sun); show(this.body, this.draw.depth); };
    this.body.onAfterShadow = () => show(this.body, this.draw.body);
    this.body.name = 'Figuren';
    const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
    depth.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.uniforms);
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${VERT}`)
        .replace('#include <begin_vertex>', 'hopsLoad(); vec3 transformed = hopsP(position);');
    };
    depth.customProgramCacheKey = () => 'hops-figuren-schatten';
    this.body.customDepthMaterial = depth;
    scene.add(this.body);

    if (ink) {
      this.line = multi(new THREE.Mesh(g, new THREE.ShaderMaterial({
        side: THREE.BackSide, uniforms: this.uniforms,
        vertexShader: `${VERT} uniform float uPx; varying vec4 vInk; varying float vSafe;
          void main() {
            hopsLoad();
            vec3 w = hopsP(position), n = hopsN(aInk.xyz) / max(length(hopsX.xyz), .5); // auch um Zwerge und große Köpfe gleich dick
            vec4 v = viewMatrix * vec4(w, 1.);
            float d = max(-v.z, .1);
            // gleich dick auf dem Bildschirm, aus der Nähe nie dünner als ein Pinselstrich
            v.xyz += mat3(viewMatrix) * n * max(d * uPx, .0045) * (1. + hopsC.w * 1.3);
            // Weiter weg hinter die Figur schieben: dann bleibt nur der äußere Umriss, und innen sind die Farben sauber
            v.xyz *= 1. + smoothstep(7., 22., d) * .45 / d;
            gl_Position = projectionMatrix * v;
            vInk = vec4(pow(aCol.rgb, vec3(2.2)), hopsA.x); vSafe = hopsC.w;
          }`,
        fragmentShader: `uniform vec3 uInk; varying vec4 vInk; varying float vSafe;
          void main() {
            vec3 c = mix(uInk, vInk.rgb * .22, .45);
            gl_FragColor = vec4(mix(mix(c, vec3(.12, 1.25, 1.7), min(1., vSafe * 1.4)), vec3(1.6), vInk.a), 1.); // vSafe: Spawnschutz leuchtet türkis
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      })), this.draw.ink);
      this.line.onBeforeRender = (r, _, camera) => this._pick(this.draw.ink, camera);
      this.line.name = 'Figuren-Umriss';
      scene.add(this.line);
    }
  }

  // Geister haben eine eigene Liste. Erst nur Tiefe, dann die Haut, dann der leuchtende Rand:
  // so scheint die Welt durch, aber nicht der eigene Rücken. Ohne Geist ist alles unsichtbar und kostet nichts,
  // nur das erste Bild zeichnet sie leer: So sind die Shader fertig, bevor der erste Geist losläuft.
  _ghosts() {
    const { THREE } = this;
    const make = (order, grow, frag, o) => {
      const m = multi(new THREE.Mesh(this.store.geo, new THREE.ShaderMaterial({ uniforms: { ...this.uniforms, uGrow: { value: grow } }, vertexShader: GHOST_VERT, fragmentShader: `uniform float uTime; varying vec3 vN, vP, vA; varying vec4 vG; void main() { ${frag} }`, transparent: true, ...o })), this.draw.ghost);
      m.onBeforeRender = (r, _, camera) => this._pick(this.draw.ghost, camera);
      m.renderOrder = order; m.name = 'Geist'; m.onAfterRender = () => { m.userData.warm = true; }; this.scene.add(m);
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
  setGhost(slot, on) { this.use[slot].ghost = on; if (on && !this.ghost) this._ghosts(); }

  // Lichtfarben der Karte übernehmen (siehe js/light.js)
  setLight(L) {
    const u = this.uniforms;
    u.uSky.value.set(...L.horizon.map((h, i) => h * 0.45 + L.zenith[i] * 0.75)); u.uRim.value.set(...L.horizon);
    // Der Boden wirft das Sonnenlicht zurück
    u.uGround.value.set(...L.sun.map((v, i) => 0.62 * [1, 0.887, 0.742][i] * v / LIGHT.sun[i]));
    // Wie dunkel ist die Karte? 0 = Tag, 1 = Nacht (L.night oder aus den Farben geschätzt). Dann leuchten die Warnwesten, und der Rand bekommt etwas Mondlicht.
    const lum = (v) => v.x * 0.3 + v.y * 0.55 + v.z * 0.15, t = Math.min(1, Math.max(0, ((lum(u.uSky.value) + lum(u.uGround.value)) / 2 - 0.12) / 0.33)), top = Math.max(...L.sun, 1e-3);
    const night = u.uNight.value = L.night ? 1 : 1 - t * t * (3 - 2 * t);
    // Nachtkarten geben für alles, was sich bewegt, fast Tageslicht an. Mit leuchtenden Westen und Lampen darf der Rest dunkler sein, dann fallen Gegner mehr auf.
    if (L.night) { u.uSky.value.multiplyScalar(0.6); u.uGround.value.multiplyScalar(0.6); }
    u.uRim.value.set(...L.horizon.map((h, i) => h + night * 0.5 * L.sun[i] / top));
  }
  setMap(map) { this.setLight(lightOf(map ?? {})); if (map?.mode === 'parkour' && !this.ghost) this._ghosts(); }

  // Skin (Ergebnis von compile) und Waffe auf einen Platz legen
  setBody(slot, c) { this.use[slot].body = this.store.add(c); }
  setGun(slot, c) { this.use[slot].gun = c ? this.store.add(c) : null; }
  take() {
    const i = this.use.findIndex((u) => !u.on);
    if (i >= 0) this.use[i].on = true;
    return i;
  }
  free(slot) { const u = this.use[slot]; u.on = u.ghost = false; u.body = u.gun = null; }

  row(slot) { return slot * W * 4; }                 // Beginn der Knochenmatrizen
  extra(slot) { return slot * W * 4 + NB * 12; }     // [blitz, sichtbar, schatten, lampe x], [tönung rgb, stärke], [rand rgb, schutz], [lampe rgb, lampe z] oder bei Geistern [farbe rgb, deckkraft]

  // Einmal pro Bild, wenn alle Knochen stehen
  commit(camera, dt, height = 1080) {
    this.count = this.ghostCount = 0; // Ecken aller Figuren und aller Geister
    for (let s = 0; s < this.slots; s++) {
      const u = this.use[s];
      if (!u.body) continue;
      this._ball(s, u.ball, Math.max(u.body.reach, u.gun ? u.gun.reach : 0));
      const n = u.body.body[1] + (u.gun ? u.gun.body[1] : 0);
      if (!u.ghost) this.count += n; else if (this.data[this.extra(s) + 15] > 0.01) this.ghostCount += n; // ganz durchsichtige kosten nichts
    }
    if (this.ghost) for (const m of this.ghost) m.visible = this.ghostCount > 0 || !m.userData.warm;
    this.tex.needsUpdate = true;
    this.uniforms.uTime.value += dt;
    // Weltmaß eines Pixels in 1 m Entfernung, mal Strichbreite
    if (camera?.isPerspectiveCamera) this.uniforms.uPx.value = 2 * Math.tan(camera.fov * Math.PI / 360) / height * (1.1 + height / 1080 * 1.0);
  }

  // Wer ist im Bild? Läuft direkt vor dem Zeichnen, also immer mit der Kamera, die dann gilt
  _pick(list, camera) {
    this.view.setFromProjectionMatrix(this.toClip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    for (let s = 0; s < this.slots; s++) {
      const u = this.use[s], e = this.extra(s), on = u.body && u.ghost === list.ghost && this.data[e + list.flag] > 0.5 && (!u.ghost || this.data[e + 15] > 0.01) && this.view.intersectsSphere(u.ball);
      put(list, s * 2, on && u.body[list.range]); put(list, s * 2 + 1, on && u.gun && u.gun[list.range]);
    }
  }

  // Kugel um alle Teile einer Figur, auch wenn sie gerade auseinanderfliegen: Kasten um die Knochen plus Größe der Teile
  _ball(slot, ball, reach) {
    const D = this.data, o = this.row(slot), { min, max } = this.box.makeEmpty(); let big = 1; // Quadrat der größten Streckung, für große Köpfe (resize in rig.js)
    for (let i = o + 3; i < o + NB * 12; i += 12) {
      const x = D[i], y = D[i + 4], z = D[i + 8];
      big = Math.max(big, D[i - 3] * D[i - 3] + D[i + 1] * D[i + 1] + D[i + 5] * D[i + 5]);
      if (x < min.x) min.x = x; if (x > max.x) max.x = x; if (y < min.y) min.y = y; if (y > max.y) max.y = y; if (z < min.z) min.z = z; if (z > max.z) max.z = z;
    }
    this.box.getCenter(ball.center); ball.radius = min.distanceTo(max) / 2 + reach * Math.sqrt(big) + 0.05;
  }

  dispose() {
    this.scene.remove(this.body); if (this.line) { this.scene.remove(this.line); this.line.material.dispose(); }
    if (this.ghost) for (const m of this.ghost) { this.scene.remove(m); m.material.dispose(); }
    this.store.geo.dispose(); this.mat.dispose(); this.body.customDepthMaterial.dispose(); this.tex.dispose();
  }
}
