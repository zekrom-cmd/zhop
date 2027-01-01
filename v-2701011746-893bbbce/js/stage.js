// Bühne: Renderer, Licht, Karte. Baut aus einer Karte die sichtbare Welt.
import { THREE } from './lib.js';
import { lightOf } from './light.js';
import { createSunShadow } from './shadow.js';
import { buildMesh } from './meshgen.js';
import { buildEnvironment } from '../modules/maps/env.js';
import { mapMaterial, mapShadow, mapGeometry, decodeBake, buildLabels, buildSky, buildSea, buildFar, buildGlow, samples } from './scenery.js';
import { createWarm } from './warm.js';

// scale: Pixel je CSS-Pixel höchstens, least: so weit darf die Auflösung bei Rucklern von selbst runter
export const QUALITY = {
  niedrig: { shadow: 1024, scale: 0.8, least: 0.6 },
  mittel: { shadow: 2048, scale: 1.25, least: 0.55 },
  hoch: { shadow: 4096, scale: 2, least: 0.6 },
};

export function createStage(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', stencil: false });
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.autoUpdate = false;
  renderer.autoClear = false;
  renderer.info.autoReset = false;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(75, 1, 0.05, 1600);
  camera.rotation.order = 'YXZ';
  const sun = new THREE.DirectionalLight(0xffffff, Math.PI);
  const sky = new THREE.HemisphereLight(0xffffff, 0xffffff, Math.PI);
  scene.add(sun, sun.target, sky);
  // Nebel und Schatten stecken im Shader, deshalb gleich an. Farben und Maße kommen in setMap
  scene.fog = new THREE.Fog(0xffffff, 60, 620);
  sun.castShadow = true;

  const stage = { renderer, scene, camera, sun, sky, world: null, map: null, quality: 'mittel', frame: 0, time: 0 };
  let group = null, sea = null, far = null, env = null, glow = null;
  const push = { value: new THREE.Vector2() }; // zwei Schattenpixel in Metern, siehe mapShadow
  const fitShadow = () => { const c = sun.shadow.camera, s = sun.shadow.mapSize; push.value.set((c.right - c.left) / s.x, (c.top - c.bottom) / s.y).multiplyScalar(2); };
  const shadow = createSunShadow(renderer, sun);
  // three merkt sich an der Bildnummer, welche Puffer schon hochgeladen sind, zählt sie aber mitten in render() weiter, noch vor dem Schatten.
  // Nach jedem Bild mit Schatten gälten neue Figuren deshalb als erledigt, und man sähe ein Bild lang die alten. Also vorher selbst weiterzählen.
  const draw = (cam) => { shadow.update(); renderer.info.render.frame++; renderer.clear(); renderer.render(scene, cam); };

  // Die Shader der alten Karte bleiben, sonst müsste die Rückkehr sie alle neu übersetzen. Dafür genügt ein Material je Shader.
  // Alle weiteren kommen weg: three vergisst ein ShaderMaterial samt Uniforms erst nach dispose(), sonst wächst mit jedem Kartenwechsel der Speicher
  const spare = (m) => { const P = m && renderer.properties.get(m).programs; if (P?.size && [...P.values()].every((p) => p.usedTimes > 1)) m.dispose(); };
  stage.setMap = (map, bake, font, mesh = buildMesh(map)) => {
    if (group) { sea?.material.uniforms.ufer?.value?.dispose(); scene.remove(group); group.traverse((o) => { o.geometry?.dispose(); o.material?.map?.dispose(); o.dispose?.(); spare(o.material); spare(o.customDepthMaterial); }); }
    group = new THREE.Group();
    const L = lightOf(map), dir = new THREE.Vector3(...map.sun).normalize();
    const m = new THREE.Mesh(mapGeometry(mesh, decodeBake(bake.BAKE, bake.COUNT, mesh.count)), mapMaterial(L.night, mesh.mat.some((x) => x >= 40)));
    m.castShadow = m.receiveShadow = true; m.customDepthMaterial = mapShadow(push);
    m.frustumCulled = false;
    group.add(m);
    shadow.setMap(m);
    if (map.labels?.length) group.add(buildLabels(map.labels, font));
    env = map.env ? buildEnvironment(map) : null; // neue Maps bringen Himmel und Ferne selbst mit
    if (env) { group.add(env.group); sea = far = null; }
    else {
      group.add(buildSky(dir, L));
      sea = map.water ? buildSea(map, dir, L) : null;
      if (sea) group.add(sea);
      far = map.far === 'none' ? null : buildFar(dir, L, map.far);
      if (far) group.add(far);
      if (L.night && sea) sea.material.uniforms.ufer.value = far?.userData.shore ?? null;
    }
    glow = L.night ? buildGlow(map, far, dir) : null; // nachts: alle Lichter und Sterne in einem Aufruf
    if (glow) group.add(glow);
    // Hintergrund (renderOrder unter 0: Himmel, Boden bis zum Horizont) zuletzt und von vorn nach hinten. Wo etwas davor steht, rechnet die Grafikkarte ihn dann gar nicht erst
    group.traverse((o) => { if (o.renderOrder < 0) o.renderOrder *= -1; });
    scene.add(group);
    scene.fog = new THREE.Fog(new THREE.Color().setRGB(...L.haze.map((v, i) => v * 0.6 + L.mid[i] * 0.4)), map.fog?.[0] ?? 60, map.fog?.[1] ?? 620);
    if (env) scene.fog = env.fog ?? new THREE.Fog(0xffffff, 1e8, 1e9); // ohne Nebel brauchte jedes Material einen eigenen Shader, also lieber einen, der erst hinter dem Horizont anfängt
    renderer.toneMappingExposure = map.env?.exposure ?? 1;
    stage.env = env;

    sun.color.setRGB(...L.sun);
    sky.color.setRGB(...L.zenith.map((v, i) => v * 0.5 + L.horizon[i] * 0.42));
    sky.groundColor.setRGB(...L.sun.map((v, i) => v * 0.16 + L.horizon[i] * 0.10));
    // Schattenkamera eng um die Karte legen
    const lo = map.min, hi = map.max;
    const c = new THREE.Vector3((lo[0] + hi[0]) / 2, 2, (lo[2] + hi[2]) / 2);
    sun.target.position.copy(c);
    sun.position.copy(c).addScaledVector(dir, 160);
    sun.updateMatrixWorld(); sun.target.updateMatrixWorld();
    const cam = sun.shadow.camera;
    cam.position.copy(sun.position); cam.lookAt(c); cam.updateMatrixWorld();
    const inv = cam.matrixWorld.clone().invert(), p = new THREE.Vector3();
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (let i = 0; i < 8; i++) {
      p.set(i & 1 ? hi[0] : lo[0], i & 2 ? hi[1] : Math.max(lo[1], -4), i & 4 ? hi[2] : lo[2]).applyMatrix4(inv);
      x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z);
    }
    cam.left = x0 - 1; cam.right = x1 + 1; cam.bottom = y0 - 1; cam.top = y1 + 1; cam.near = Math.max(1, -z1 - 5); cam.far = -z0 + 5;
    cam.updateProjectionMatrix();
    sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.035;
    fitShadow();
    stage.map = map;
    stage.mesh = mesh;
    stage.retry(); // neue Karte, neuer Versuch: Vielleicht hat vorhin nur der Prozessor gebremst
    return mesh;
  };

  stage.setQuality = (q) => {
    stage.quality = q;
    const o = QUALITY[q];
    sun.shadow.mapSize.set(o.shadow, o.shadow);
    sun.shadow.map?.dispose(); sun.shadow.map = null;
    fitShadow();
    Object.assign(auto, { k: 1, before: 0, wait: 2, rest: 10 });
    stage.resize(true);
  };
  // Größe der Zeichenfläche. Wer clientWidth in jedem Bild abfragt, zwingt den Browser mitten im Bild zu einem Layout. Deshalb meldet ein Beobachter jede Änderung.
  // Ein neuer Puffer hält den Hauptfaden an. Er kommt erst, wenn die Größe kurz stillsteht, sonst wäre er beim Ziehen am Fensterrand in jedem Bild fällig.
  let W = 0, H = 0, D = 0, due = Infinity;
  const seen = ({ width, height }) => {
    if (!width || !height || (width === W && height === H)) return;
    W = width; H = height; due = 0.12;
    camera.aspect = W / H;
    camera.updateProjectionMatrix();
  };
  new ResizeObserver(([e]) => seen(e.contentRect)).observe(canvas);
  // Ruckelt es, sinkt die Auflösung stufenweise. Bringt das nichts, bremst der Prozessor, dann geht sie wieder hoch.
  const auto = stage.auto = { k: 1, ms: 12, wait: 3, before: 0, calm: 0, rest: 10, long: 0 };
  // Neue Runde, neuer Versuch. Lief gerade einer, zählt er nicht: Sonst bliebe das Bild eine Stufe unschärfer, für immer
  stage.retry = () => { if (auto.before) { auto.k = Math.min(1, auto.k / 0.84); stage.resize(true); } Object.assign(auto, { before: 0, wait: 2, rest: 10 }); };
  // Eine Stufe spart 30 % der Bildpunkte. Unter 12 % Gewinn war es Zufall oder der Prozessor, dann bliebe das Bild umsonst unscharf.
  const adapt = (dt) => {
    auto.long = dt > 0.09 ? auto.long + 1 : 0;
    if (auto.long && auto.long < 5) return; // ein paar lange Bilder: Tab war weg oder es wurde geladen. Sind alle so lang, kommt die Grafikkarte nicht nach
    if (auto.long === 5) auto.ms = dt * 1000;
    auto.ms += (Math.min(dt * 1000, auto.ms * 1.5 + 4) - auto.ms) * 0.04; // ein einzelner Ruckler zählt nur ein bisschen
    if ((auto.wait -= Math.min(dt, 0.025)) > 0) return; // der Schnitt braucht gut 50 Bilder: Bei 15 Bildern/s stand er sonst nach 1,3 s noch falsch, und die Automatik gab für immer auf
    const least = QUALITY[stage.quality].least;
    auto.wait = 1.3;
    if (auto.before) {
      if (auto.ms > auto.before * 0.88 && auto.ms < 95) { auto.k = Math.min(1, auto.k / 0.84); auto.wait = auto.rest; auto.rest *= 3; stage.resize(true); } // nach 10, 30 und 90 s noch einmal. Ab 95 ms ist das Maß voll (main.js kappt bei 100), da sagt der Vergleich nichts
      auto.before = 0;
      return;
    }
    if (auto.ms > 19.5 && auto.k > least) { auto.before = auto.ms; auto.k = Math.max(least, auto.k * 0.84); auto.calm = 0; stage.resize(true); }
    else if (auto.ms < 17.2 && auto.k < 1 && (auto.calm += 1.3) > 25) { auto.k = Math.min(1, auto.k / 0.92); auto.calm = 0; stage.resize(true); }
  };
  stage.resize = (force, dt = 0) => {
    const d = globalThis.devicePixelRatio || 1;
    if (d !== D) { D = d; due = 0.12; } // Fenster auf einen anderen Monitor geschoben oder gezoomt
    if (!force && (due -= dt) > 0) return;
    if (!W) seen(canvas.getBoundingClientRect()); // nur beim allerersten Mal, der Beobachter meldet sich erst nach dem ersten Bild
    due = Infinity;
    // Auf ganze Bildpunkte gerundet, sonst verschwimmt es bei 125 % Windows-Skalierung
    renderer.setDrawingBufferSize(Math.round(W * d) / d || 1, Math.round(H * d) / d || 1, Math.max(0.4, Math.min(d, QUALITY[stage.quality].scale) * auto.k) + 1e-7);
  };
  // fov ist waagerecht bei 16:9 gemeint, wie in den meisten Shootern
  stage.setFov = (deg, zoom = 1) => {
    const v = 2 * Math.atan(Math.tan(deg * Math.PI / 360) * 9 / 16 * zoom) * 180 / Math.PI;
    if (Math.abs(v - camera.fov) > 0.01) { camera.fov = v; camera.updateProjectionMatrix(); }
  };
  // Foto von einer anderen Stelle aus, w × h Bildpunkte: in eine Ecke der Leinwand zeichnen und sofort abholen. Danach folgt im selben Bild das normale Bild.
  stage.photo = (cam, w, h) => {
    const el = renderer.domElement, k = renderer.getPixelRatio(), out = document.createElement('canvas');
    w = Math.min(w, el.width); h = Math.min(h, el.height);
    out.width = w; out.height = h;
    cam.aspect = w / h; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    renderer.setViewport(0, 0, w / k, h / k);
    if (sea) sea.material.uniforms.eye.value.copy(cam.position);
    draw(cam);
    out.getContext('2d').drawImage(el, 0, el.height - h, w, h, 0, 0, w, h);
    renderer.setViewport(0, 0, W, H);
    return out;
  };
  stage.render = (dt, still = false) => { // still: Pause, dann stehen auch Autos, Züge und Wellen
    if (!still) stage.time += dt;
    stage.frame++;
    adapt(dt);
    stage.resize(false, dt);
    if (sea) { sea.material.uniforms.t.value = stage.time; sea.material.uniforms.eye.value.copy(camera.position); }
    if (far) {
      far.userData.clouds.rotation.y = stage.time * 0.0025;
      const s = far.userData.ship, a = (stage.time * 3.2 + 300) % 1800; // hin und zurück, dreht außer Sicht
      if (s) { const x = a < 900 ? a - 450 : 1350 - a, k = Math.max(0, (Math.abs(x) - 310) / 140); s.position.x = x; s.position.y = -2.2 - 44 * k * k * (3 - 2 * k); s.rotation.y = a < 900 ? 0 : Math.PI; } // versinkt an beiden Enden hinter dem Horizont und dreht dort
    }
    if (glow) { glow.material.uniforms.t.value = stage.time; glow.material.uniforms.px.value.set(1 / renderer.domElement.width, 1 / renderer.domElement.height).multiplyScalar(renderer.getPixelRatio() * 2); }
    if (env) env.update(stage.time, camera);
    renderer.info.reset();
    draw(camera);
  };
  stage.warm = createWarm(stage, samples());
  stage.testShadow = shadow.test;
  return stage;
}
