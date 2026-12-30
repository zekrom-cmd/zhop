// Bühne: Renderer, Licht, Karte. Baut aus einer Karte die sichtbare Welt.
import { THREE } from './lib.js';
import { lightOf } from './light.js';
import { buildMesh } from './meshgen.js';
import { buildEnvironment } from '../modules/maps/env.js';
import { mapMaterial, mapGeometry, decodeBake, buildLabels, buildSky, buildSea, buildFar } from './scenery.js';

// scale: Pixel je CSS-Pixel höchstens, least: so weit darf die Auflösung bei Rucklern von selbst runter
export const QUALITY = {
  niedrig: { shadow: 1024, scale: 0.8, every: 3, soft: false, least: 0.6 },
  mittel: { shadow: 2048, scale: 1.25, every: 2, soft: true, least: 0.55 },
  hoch: { shadow: 4096, scale: 2, every: 1, soft: true, least: 0.6 },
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

  const stage = { renderer, scene, camera, sun, sky, world: null, map: null, quality: 'mittel', frame: 0, time: 0 };
  let group = null, sea = null, far = null, env = null;

  stage.setMap = (map, bake, font) => {
    if (group) { scene.remove(group); group.traverse((o) => { o.geometry?.dispose(); o.material?.dispose?.(); }); }
    group = new THREE.Group();
    const L = lightOf(map), dir = new THREE.Vector3(...map.sun).normalize();
    const mesh = buildMesh(map);
    const m = new THREE.Mesh(mapGeometry(mesh, decodeBake(bake.BAKE, bake.COUNT, mesh.count)), mapMaterial());
    m.castShadow = m.receiveShadow = true;
    m.frustumCulled = false;
    group.add(m);
    if (map.labels?.length) group.add(buildLabels(map.labels, font));
    env = map.env ? buildEnvironment(map) : null; // neue Maps bringen Himmel und Ferne selbst mit
    if (env) { group.add(env.group); sea = far = null; }
    else {
      group.add(buildSky(dir, L));
      sea = map.water ? buildSea(map, dir, L) : null;
      if (sea) group.add(sea);
      far = map.far === 'none' ? null : buildFar(dir, L, map.far);
      if (far) group.add(far);
    }
    scene.add(group);
    scene.fog = new THREE.Fog(new THREE.Color().setRGB(...L.haze.map((v, i) => v * 0.6 + L.mid[i] * 0.4)), map.fog?.[0] ?? 60, map.fog?.[1] ?? 620);
    if (env) scene.fog = env.fog;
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
    sun.castShadow = true;
    sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.035;
    stage.map = map;
    stage.mesh = mesh;
    return mesh;
  };

  stage.setQuality = (q) => {
    stage.quality = q;
    const o = QUALITY[q];
    renderer.shadowMap.type = o.soft ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    sun.shadow.mapSize.set(o.shadow, o.shadow);
    sun.shadow.map?.dispose(); sun.shadow.map = null;
    Object.assign(auto, { k: 1, before: 0, stuck: false, wait: 2 });
    stage.resize(true);
  };
  let W = 0, H = 0;
  // Ruckelt es, sinkt die Auflösung stufenweise. Bringt das nichts, bremst der Prozessor, dann geht sie wieder hoch.
  const auto = stage.auto = { k: 1, ms: 12, wait: 3, before: 0, stuck: false, calm: 0 };
  const adapt = (dt) => {
    if (dt > 0.09) return; // Tab war weg oder es wurde geladen
    auto.ms += (dt * 1000 - auto.ms) * 0.04;
    if ((auto.wait -= dt) > 0) return;
    const least = QUALITY[stage.quality].least;
    auto.wait = 1.3;
    if (auto.before) {
      if (auto.ms > auto.before * 0.94) { auto.k = Math.min(1, auto.k / 0.84); auto.stuck = true; stage.resize(true); }
      auto.before = 0;
      return;
    }
    if (auto.ms > 19.5 && auto.k > least && !auto.stuck) { auto.before = auto.ms; auto.k = Math.max(least, auto.k * 0.84); auto.calm = 0; stage.resize(true); }
    else if (auto.ms < 17.2 && auto.k < 1 && (auto.calm += 1.3) > 25) { auto.k = Math.min(1, auto.k / 0.92); auto.calm = 0; stage.resize(true); }
  };
  stage.resize = (force) => {
    const w = canvas.clientWidth || 1, h = canvas.clientHeight || 1;
    if (!force && w === W && h === H) return;
    W = w; H = h;
    const q = QUALITY[stage.quality];
    renderer.setPixelRatio(Math.max(0.4, Math.min(globalThis.devicePixelRatio || 1, q.scale) * auto.k));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  // fov ist waagerecht bei 16:9 gemeint, wie in den meisten Shootern
  stage.setFov = (deg, zoom = 1) => {
    const v = 2 * Math.atan(Math.tan(deg * Math.PI / 360) * 9 / 16 * zoom) * 180 / Math.PI;
    if (Math.abs(v - camera.fov) > 0.01) { camera.fov = v; camera.updateProjectionMatrix(); }
  };
  stage.render = (dt) => {
    stage.time += dt; stage.frame++;
    adapt(dt);
    stage.resize();
    if (sea) { sea.material.uniforms.t.value = stage.time; sea.material.uniforms.eye.value.copy(camera.position); sea.position.x = Math.round(camera.position.x / 12) * 12; sea.position.z = Math.round(camera.position.z / 12) * 12; }
    if (far) far.userData.clouds.rotation.y = stage.time * 0.0025;
    if (env) env.update(stage.time, camera);
    if (stage.frame % QUALITY[stage.quality].every === 0 || stage.frame < 4) renderer.shadowMap.needsUpdate = true;
    renderer.info.reset();
    renderer.clear();
    renderer.render(scene, camera);
  };
  return stage;
}
