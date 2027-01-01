// Bilderbogen für die Entwicklung: viele Ansichten auf einem Blatt. Wird von tools/sheet.mjs gesteuert.
import { THREE } from '../../../js/lib.js';
import { LIGHT } from '../../../js/light.js';
import { createCharacters, SKINS } from '../index.js';
import { register } from '../skins/index.js';
import { meshOf } from '../models.js';
import { Actor, SCENES } from './scenes.js';

const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.toneMapping = THREE.NeutralToneMapping; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.autoClear = false;
const scene = new THREE.Scene(); scene.background = null;
const camera = new THREE.PerspectiveCamera(28, 1, 0.05, 300);
const sun = new THREE.DirectionalLight(0xffffff, Math.PI), sky = new THREE.HemisphereLight(0xffffff, 0xffffff, Math.PI);
sun.color.setRGB(...LIGHT.sun);
sky.color.setRGB(...LIGHT.zenith.map((v, i) => v * 0.5 + LIGHT.horizon[i] * 0.42)); sky.groundColor.setRGB(...LIGHT.sun.map((v, i) => v * 0.16 + LIGHT.horizon[i] * 0.10));
sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.02;
Object.assign(sun.shadow.camera, { left: -3, right: 3, top: 3, bottom: -3, near: 1, far: 40 });
scene.add(sun, sun.target, sky);
const props = new THREE.Group(); scene.add(props);
const chars = createCharacters({ THREE, scene, worldModel: await import("../../weapons/world-models.js").then((m) => m.worldModel, () => null) });
const lamp = (c) => new THREE.MeshLambertMaterial({ color: c });
const LOAD = { open: 0.28, shell: 0.36, close: 0.24 }; // Kutter nachladen, Dauer wie in weapons/logic.js

function room(solids) {
  props.clear();
  for (const b of solids) {
    const v = []; for (const f of b.faces) for (let i = 2; i < f.length; i++) v.push(...b.verts[f[0]], ...b.verts[f[i - 1]], ...b.verts[f[i]]);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(v), 3)); g.computeVertexNormals();
    const m = new THREE.Mesh(g, lamp(b.col)); m.receiveShadow = true; props.add(m);
  }
}

// cell: { scene, t, skin, slot, ads, pitch, view (Grad: 0 = von vorn, 90 = von ihrer rechten Seite, 180 = von hinten), el, dist, look: [x,y,z], act: 'shoot@0.1' | 'die@0.05' ... oder mehrere, Kutter laden: ['open@0', 'shell@0.28', 'close@0.64'], label, bg }
window.sheet = async (cells, cols, cw, ch, scale = 1) => {
  document.querySelectorAll('.l').forEach((e) => e.remove());
  const rows = Math.ceil(cells.length / cols);
  renderer.setPixelRatio(scale); renderer.setSize(cols * cw, rows * ch); renderer.setScissorTest(false); renderer.setClearColor(0xe9dcc6); renderer.clear(); renderer.setScissorTest(true);
  cells.forEach((c, i) => {
    const S = SCENES[c.scene ?? 'idle'], a = new Actor(c.scene ?? 'idle', c), T = S.from + (c.t ?? 0), dt = 1 / 120;
    chars.world = a.world;
    const acts = (Array.isArray(c.act) ? c.act : c.act ? [c.act] : []).map((x) => { const [n, w] = x.split('@'); return [n, S.from + Number(w ?? 0)]; });
    if (c.ghost !== undefined) { a.f.ghost = c.ghost; a.f.ghostColor = c.ghostColor; }
    let fighters = [a.f];
    for (let t = 0; t < T; t += dt) {
      if (a.f.alive) a.update(dt);
      for (const q of acts) if (q[1] <= t && !q.done) {
        q.done = true; const A = chars.animOf(a.f.id);
        if (q[0] === 'shoot') A?.shoot(0.05, 0.08); if (q[0] === 'swing') A?.swing(); if (q[0] === 'reload') A?.reload(1.6); if (LOAD[q[0]]) A?.reload(LOAD[q[0]], q[0]); if (q[0] === 'hurt') chars.hurt(a.f.id, 0.7, 0.7);
        if (q[0] === 'die' || q[0] === 'head') { chars.die(a.f.id, { dx: 0.5, dy: 0, dz: -1, head: q[0] === 'head' }); a.f.alive = false; }
      }
      chars.update(dt, fighters, null, camera, ch * scale);
    }
    room(a.world.brushes.map((b) => (c.bg && b.max[1] === 0 ? { ...b, col: c.bg } : b)));
    const v = a.f.view, ang = (c.view ?? 30) * Math.PI / 180 - a.f.yaw * (c.free ? 0 : 1), el = (c.el ?? 8) * Math.PI / 180, d = c.dist ?? 4.6, L = c.look ?? [0, 0.95, 0];
    const tx = v.x + L[0], ty = v.y + L[1], tz = v.z + L[2];
    camera.position.set(tx + Math.sin(ang) * Math.cos(el) * d, ty + Math.sin(el) * d, tz - Math.cos(ang) * Math.cos(el) * d);
    camera.fov = c.fov ?? 28; camera.aspect = cw / ch; camera.lookAt(tx, ty, tz); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    sun.target.position.set(v.x, v.y + 1, v.z); sun.position.copy(sun.target.position).add(new THREE.Vector3(-0.52, 0.6, 0.6).normalize().multiplyScalar(18)); sun.target.updateMatrixWorld();
    chars.update(0.0001, fighters, null, camera, ch * scale);
    const x = (i % cols) * cw, y = (rows - 1 - Math.floor(i / cols)) * ch;
    renderer.setViewport(x, y, cw, ch); renderer.setScissor(x, y, cw, ch); renderer.clearDepth(); renderer.render(scene, camera);
    chars.update(0.0001, [], null, camera, ch * scale); chars.clear();
    if (c.label !== '') { const e = document.createElement('div'); e.className = 'l'; e.textContent = c.label ?? `${c.scene ?? 'idle'} ${(c.t ?? 0).toFixed(2)}`; e.style.left = x + 5 + 'px'; e.style.top = Math.floor(i / cols) * ch + 5 + 'px'; document.body.append(e); }
  });
  const tris = {}; for (const c of cells) if (c.skin) tris[c.skin] = meshOf(c.skin).count / 3;
  return { tris };
};
window.load = async (ids) => { for (const id of ids) if (!SKINS.some((s) => s.id === id)) register((await import(`../skins/${id}.js`)).default); };
window.skins = SKINS.map((s) => s.id);
window.ready = true;
