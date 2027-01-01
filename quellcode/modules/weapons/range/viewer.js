// Prüfstand für die Entwicklung: malt Modelle und Abläufe auf ein Kontaktblatt. Bedient wird er von tools/see.mjs.
import { THREE } from '../../../js/lib.js';
import { LIGHT, lightOf } from '../../../js/light.js';
import { World, makeBrush } from '../../../js/world.js';
import { newState, step, push, M } from '../../../js/move.js';
import { createBus } from '../../../js/bus.js';
import { newWeapons, tick, WEAPONS } from '../logic.js';
import { createWeaponView } from '../index.js';
import { makeEnv, Part, PAL, SURF, toyMaterial } from '../kit.js';
import { MODELS } from '../models/index.js';
import { createArms } from '../models/arms.js';
import { worldModel } from '../world-models.js';

const canvas = document.getElementById('c'), sheet = document.getElementById('sheet'), g2 = sheet.getContext('2d');
let renderer, seed = 1;
Math.random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }; // Bilder sind wiederholbar

const SUN = [0.52, 0.62, 0.58];
function gl(w, h) {
  if (!renderer) {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.autoClear = false;
  }
  renderer.setPixelRatio(1); renderer.setSize(w, h, false);
  return renderer;
}
function grid(cols, rows, w, h) { sheet.width = cols * w; sheet.height = rows * h; g2.fillStyle = '#20262c'; g2.fillRect(0, 0, sheet.width, sheet.height); }
function stamp(i, cols, w, h, text) {
  const x = (i % cols) * w, y = Math.floor(i / cols) * h;
  g2.drawImage(canvas, x, y, w, h);
  if (text) { g2.font = '13px monospace'; g2.fillStyle = '#000a'; g2.fillRect(x, y, g2.measureText(text).width + 10, 18); g2.fillStyle = '#fff'; g2.fillText(text, x + 5, y + 13); }
}

function studio(bg = 0x93a7b5) {
  const s = new THREE.Scene(), L = LIGHT;
  s.background = new THREE.Color(bg);
  const key = new THREE.DirectionalLight(0xffffff, Math.PI); key.color.setRGB(...L.sun); key.position.set(...SUN);
  const sky = new THREE.HemisphereLight(0xffffff, 0xffffff, Math.PI * 0.55);
  sky.color.setRGB(...L.zenith.map((v, i) => v * 0.5 + L.horizon[i] * 0.42)); sky.groundColor.setRGB(...L.sun.map((v, i) => v * 0.16 + L.horizon[i] * 0.1));
  s.add(key, sky);
  s.environment = makeEnv(renderer, SUN, L); s.environmentIntensity = 0.8;
  return s;
}
const DIRS = { rechts: [1, 0, 0], links: [-1, 0, 0], vorn: [0.75, 0.35, -1], hinten: [0.8, 0.45, 1], oben: [0.001, 1, 0], unten: [0.6, -0.8, 0.5] };

const V = {
  THREE, Part, PAL, SURF, toyMaterial, MODELS, WEAPONS, worldModel, createArms,
  // Beliebiges Object3D von allen Seiten: V.turn(obj, { views: ['rechts','vorn'], w, h, cols })
  turn(obj, { views = ['rechts', 'links', 'vorn', 'hinten', 'oben', 'unten'], w = 640, h = 360, cols = 2, zoom = 1, bg } = {}) {
    gl(w, h);
    const s = studio(bg);
    s.add(obj); obj.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(obj), c = box.getCenter(new THREE.Vector3()), R = box.getSize(new THREE.Vector3());
    grid(cols, Math.ceil(views.length / cols), w, h);
    views.forEach((v, i) => {
      const d = new THREE.Vector3(...(Array.isArray(v) ? v : DIRS[v])).normalize(), cam = new THREE.PerspectiveCamera(20, w / h, 0.01, 50);
      const wide = Math.max(Math.hypot(R.x * Math.abs(d.z), R.z * Math.abs(d.x)) / (w / h), R.y * Math.hypot(d.x, d.z) + Math.hypot(R.x, R.z) * Math.abs(d.y) * 0.6, 0.05);
      cam.position.copy(c).addScaledVector(d, wide * 3.4 / zoom + 0.1); cam.lookAt(c);
      renderer.clear(); renderer.render(s, cam);
      stamp(i, cols, w, h, `${v}`);
    });
    s.remove(obj);
    return { groesse: R.toArray().map((x) => +x.toFixed(3)) };
  },
  // Ein Waffenmodell (Nummer oder Datei-id) mit oder ohne Hände
  model(slot, { hands = false, ...o } = {}) {
    if (typeof slot === 'string') slot = WEAPONS.findIndex((w) => w.id === slot);
    const b = MODELS[slot].build();
    if (hands) { const a = createArms(); b.points.gripR?.add(a.right.root); b.points.gripL?.add(a.left.root); }
    let tris = 0, calls = 0;
    b.root.traverse((m) => { if (m.isMesh) { calls++; tris += m.geometry.attributes.position.count / 3; } });
    return { ...V.turn(b.root, o), dreiecke: tris, netze: calls, teile: Object.keys(b.parts), punkte: Object.keys(b.points) };
  },
  world(slot, o = {}) {
    const m = worldModel(slot), mesh = new THREE.Mesh(m.geometry, new THREE.MeshLambertMaterial({ vertexColors: true }));
    return { ...V.turn(mesh, o), dreiecke: m.geometry.attributes.position.count / 3, muzzle: m.muzzle, gripRight: m.gripRight, gripLeft: m.gripLeft };
  },

  // Kleines Spiel ohne Fenster: echte Logik, echtes Movement, echte Ansicht.
  // bg: 'halle' (schneller Raum) oder 'map' (die echte Karte, langsamer)
  async game({ w = 640, h = 360, bg = 'halle', slot = 0, at = [0, 0, 0], yaw = 0, pitch = 0, fov = 100, dummies = [[0, 0, -9]] } = {}) {
    gl(w, h);
    const bus = createBus(), scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(70, w / h, 0.05, 1600);
    camera.rotation.order = 'YXZ';
    camera.fov = 2 * Math.atan(Math.tan(fov * Math.PI / 360) * 9 / 16) * 180 / Math.PI; camera.updateProjectionMatrix();
    const base = camera.fov;
    let world, map = null, stage = null;
    if (bg === 'map') {
      const [{ createStage }, { buildMap }, bake] = await Promise.all([import('../../../js/stage.js'), import('../../../js/map.js'), import('../../../js/bake.js')]);
      const own = document.createElement('canvas'); own.width = w; own.height = h; own.style.cssText = `position:absolute;left:-9999px;width:${w}px;height:${h}px`; document.body.append(own);
      stage = createStage(own); map = buildMap(); stage.setMap(map, bake, 'Impact, sans-serif'); stage.setQuality('mittel');
      world = new World(map.solids);
    } else {
      const BOX = [[0, 1, 2, 3], [7, 6, 5, 4], [0, 4, 5, 1], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 4, 0]], solids = [];
      const box = (x0, y0, z0, x1, y1, z1, foot, col) => {
        solids.push(makeBrush([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], BOX, { foot }));
        const m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), new THREE.MeshLambertMaterial({ color: col })); m.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); scene.add(m);
      };
      box(-40, -1, -40, 40, 0, 40, 'stone', 0xc3bfb4);
      box(-6, 0, -14, -2.2, 2.6, -13, 'metal', 0x2467a8); box(-2, 0, -14, 2, 3.4, -13, 'stone', 0xb4573f); box(2.2, 0, -14, 6, 2.6, -13, 'wood', 0xb9854f);
      box(-9, 0, -9, -8, 5, 4, 'metal', 0x23a19a); box(8, 0, -9, 9, 2.6, 4, 'metal', 0xe04a2f); box(-6, 0, 6, 6, 1.2, 7, 'sand', 0xe0bd7c);
      const key = new THREE.DirectionalLight(0xffffff, Math.PI); key.color.setRGB(...LIGHT.sun); key.position.set(...SUN);
      const sky = new THREE.HemisphereLight(0xffffff, 0xffffff, Math.PI); sky.color.setRGB(...LIGHT.zenith.map((v, i) => v * 0.5 + LIGHT.horizon[i] * 0.42)); sky.groundColor.setRGB(...LIGHT.sun.map((v, i) => v * 0.16 + LIGHT.horizon[i] * 0.1));
      scene.add(key, sky); scene.background = new THREE.Color().setRGB(0.36, 0.6, 0.85); scene.fog = new THREE.Fog(0xc8d4da, 60, 600);
      world = new World(solids);
    }
    const S = stage?.scene ?? scene, cam = stage?.camera ?? camera, R = stage?.renderer ?? renderer;
    if (stage) { cam.fov = base; cam.updateProjectionMatrix(); }
    const mk = (id, kind, p) => ({ id, kind, name: id, s: newState(...p), yaw: 0, pitch: 0, hp: 100, alive: true, slot: 0, ads: 0, w: newWeapons(), view: { x: p[0], y: p[1], z: p[2], h: 1.8, eye: 1.62, vx: 0, vy: 0, vz: 0 } });
    const me = mk('me', 'me', at), fighters = [me];
    me.slot = slot; me.yaw = yaw; me.pitch = pitch;
    dummies.forEach((p, i) => {
      const f = mk('d' + i, 'bot', p); f.yaw = Math.PI; fighters.push(f);
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.74, 1.44, 0.74), new THREE.MeshLambertMaterial({ color: 0xf0742a })), k = new THREE.Mesh(new THREE.IcosahedronGeometry(0.24, 1), new THREE.MeshLambertMaterial({ color: 0xe0a57e }));
      m.position.y = 0.72; k.position.y = 1.62; f.mesh = new THREE.Group(); f.mesh.add(m, k); S.add(f.mesh);
    });
    const view = createWeaponView({ scene: S, camera: cam, bus, me, world, map: map ?? { sun: SUN }, moves: true });
    bus.on('hit', (e) => { const f = fighters.find((q) => q.id === e.to); if (!f) return; bus.emit('hurt', { ...e, hp: Math.max(0, f.hp -= e.dmg) }); if (f.hp <= 0 && f !== me && f.alive) { f.alive = false; f.mesh.visible = false; bus.emit('kill', { from: e.from, to: f.id, slot: e.slot, head: e.head, tags: [], points: 100, x: f.s.x, y: f.s.y, z: f.s.z, vx: 0, vy: 0, vz: 0, dx: 0, dy: 0, dz: -1 }); } });
    bus.on('push', (e) => { const f = fighters.find((q) => q.id === e.to); if (f) push(f.s, e.x, e.y, e.z); });
    const G = {
      me, fighters, bus, view, camera: cam, scene: S, renderer: R, world, map, time: 0, log: [], inp: { f: 0, r: 0, jump: false, jumpTap: false, slide: false, hook: false, hookTap: false, fire: false, fireTap: false, ads: false, reload: false, slot: -1 },
      // Eingabe einmalig auslösen: G.tap('fire'), G.tap('reload'), G.slot(2)
      taps: {}, tap(k) { G.taps[k] = true; }, slot(n) { G.taps.slot = n; },
      advance(dt) {
        const n = Math.max(1, Math.round(dt / M.tick));
        for (let i = 0; i < n; i++) {
          G.time += M.tick;
          for (const f of fighters) {
            const inp = { ...G.inp, f: 0, r: 0, fire: false, ads: false, slot: -1, yaw: f.yaw, pitch: f.pitch, ...(f === me ? G.inp : {}) };
            if (f === me) { if (G.taps.fire) { inp.fire = inp.fireTap = true; } if (G.taps.reload) inp.reload = true; if (G.taps.jump) inp.jump = inp.jumpTap = true; if (G.taps.hook) inp.hook = inp.hookTap = true; if (G.taps.slot !== undefined) inp.slot = G.taps.slot; G.taps = {}; }
            f.ev ??= (what, v) => bus.emit('move', { id: f.id, what, v: typeof v === 'object' && v ? { x: v.x, y: v.y ?? 0, z: v.z } : v ?? 0, x: f.s.x, y: f.s.y, z: f.s.z, foot: f.s.brush?.foot ?? 'stone', speed: Math.hypot(f.s.vx, f.s.vz) });
            if (f.alive) step(f.s, inp, M.tick, world, f.ev);
            tick(f, inp, M.tick, { world, fighters, emit: bus.emit, rng: Math.random, time: G.time });
            Object.assign(f.view, { x: f.s.x, y: f.s.y, z: f.s.z, h: f.s.h, eye: f.s.h < 1.8 ? 0.86 : 1.62, vx: f.s.vx, vy: f.s.vy, vz: f.s.vz });
            f.mesh?.position.set(f.s.x, f.s.y, f.s.z);
          }
        }
        G.eye = (G.eye ?? me.view.eye) + (me.view.eye - (G.eye ?? me.view.eye)) * (1 - Math.exp(-18 * dt));
        cam.position.set(me.view.x, me.view.y + G.eye, me.view.z);
        cam.rotation.set(me.pitch + view.viewKick.pitch, me.yaw + view.viewKick.yaw, view.viewKick.roll ?? 0);
        const f = view.fov(base); if (Math.abs(f - cam.fov) > 0.001) { cam.fov = f; cam.updateProjectionMatrix(); }
        view.update(dt, me, fighters);
      },
      draw() {
        if (stage) { stage.stopResize = true; stage.frame = 0; stage.resize = () => {}; R.setPixelRatio(1); R.setSize(w, h, false); stage.render(0.016); view.render(R); gl(w, h); g2.imageSmoothingEnabled = true; return R.domElement; }
        R.clear(); R.render(S, cam); view.render(R); return R.domElement;
      },
    };
    bus.on('*', (d, type) => G.log.push([+G.time.toFixed(3), type, d]));
    G.advance(0.4);
    return G;
  },
  // Ablauf als Bildfolge: V.film(G, { cols: 4, n: 12, dt: 0.05, w, h, at: { 0: (G) => G.tap('fire') }, sub: 60 })
  film(G, { cols = 4, n = 12, dt = 0.05, w = 640, h = 360, at = {}, hz = 120, label = true } = {}) {
    grid(cols, Math.ceil(n / cols), w, h);
    for (let i = 0; i < n; i++) {
      at[i]?.(G);
      if (i) { const k = Math.max(1, Math.round(dt * hz)); for (let j = 0; j < k; j++) G.advance(dt / k); } else G.advance(1 / hz);
      const c = G.draw(), x = (i % cols) * w, y = Math.floor(i / cols) * h;
      g2.drawImage(c, x, y, w, h);
      if (label) { g2.font = '13px monospace'; g2.fillStyle = '#000a'; g2.fillRect(x, y, 90, 18); g2.fillStyle = '#fff'; g2.fillText(`${i}  ${(i * dt).toFixed(2)}s`, x + 5, y + 13); }
    }
    return { teilchen: G.view.fx.P.count, ereignisse: G.log.slice(-6).map((e) => e.slice(0, 2)) };
  },
  sheet, grid, stamp, gl, studio, renderer: () => renderer,
};
window.V = V;
window.ready = true;
