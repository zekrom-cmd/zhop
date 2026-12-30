// Testseite für Menü und HUD: ein kleines echtes Spiel aus den vorhandenen Teilen, ohne den Hauptcode.
//   ?state=menu|game|dead|end|pause|scores   womit es losgeht
//   ?case=low,online    schwierige Fälle, auch mehrere zusammen (Liste: CASES). Die Welt steht still, das Bild friert ein.
//   &live=1    Fall in echter Zeit abspielen und wiederholen statt einfrieren
//   &t=3       so viele Sekunden vorspulen        &freeze=1  danach anhalten
//   &click=Einstellungen>Steuerung                Knöpfe der Oberfläche der Reihe nach drücken
//   &set={"hudSize":1.4}                          Einstellungen vorgeben
//   &play=1    selbst spielen statt Autopilot     &ui=stub   ohne Oberfläche     &gl=0  ohne 3D-Bild
//   &bots=7 &seed=5 &q=niedrig|mittel|hoch
// Tasten: F2 Autopilot an und aus, F8 anhalten und weiter, F9 eine Zehntelsekunde weiter. Für Skripte: window.demo
import { THREE, clamp, damp, lerp, wrap } from '../../../js/lib.js';
import { createBus } from '../../../js/bus.js';
import { createStage, QUALITY } from '../../../js/stage.js';
import { buildMap } from '../../../js/map.js';
import { World } from '../../../js/world.js';
import { M, newState, push, speedOf } from '../../../js/move.js';
import { headOf } from '../../../js/hit.js';
import { createGame, RULES, TAGS } from '../../../js/game.js';
import { createInput } from '../../../js/input.js';
import { WEAPONS, newWeapons, refill, tick, hudInfo } from '../../weapons/logic.js';
import { createBots, rngOf } from './bots.js';

const $ = (id) => document.getElementById(id), DEG = Math.PI / 180, now = performance.now.bind(performance);
const q = new URLSearchParams(location.search);
const num = (k, d) => (q.has(k) ? Number(q.get(k)) : d), on = (k) => q.has(k) && q.get(k) !== '0';
const note = (text) => { $('note').textContent = text; };
const demo = window.demo = { ready: false, drawn: 0, calls: [], times: null, events: [] }; // times = [] misst ui.update und die Empfänger am Bus

/* ------------------------------------------------------------------- Zeit */
Math.random = rngOf(11); // auch der Zufall in fremden Teilen soll jedes Mal gleich sein
// Zeitgeber laufen mit der Uhr der Testseite, CSS-Animationen lassen sich von Hand weiterschieben. So sieht ein
// angehaltenes Bild immer gleich aus. Nur ganz kurze Zeitgeber feuern auch dann, damit Arbeit in Häppchen fertig wird.
const clock = { ms: 0, n: 1e6, list: new Map() }, realTimeout = window.setTimeout.bind(window);
function fire(id) {
  const e = clock.list.get(id);
  if (!e) return;
  if (e.every) e.at += e.every; else clock.list.delete(id);
  e.run();
}
function later(fn, ms, every, args) {
  const id = ++clock.n, wait = Math.max(0, ms || 0);
  clock.list.set(id, { at: clock.ms + wait, every, run: () => fn(...args) });
  if (!every && wait < 34) realTimeout(() => fire(id), wait);
  return id;
}
window.setTimeout = (fn, ms, ...args) => later(fn, ms, 0, args);
window.setInterval = (fn, ms, ...args) => later(fn, ms, Math.max(4, ms || 0), args);
window.clearTimeout = window.clearInterval = (id) => { clock.list.delete(id); };
function moveTimers(ms) {
  clock.ms += ms;
  for (const [id, e] of [...clock.list].sort((a, b) => a[1].at - b[1].at)) if (e.at <= clock.ms) fire(id);
}
const held = new Set();
function moveAnimations(ms) {
  for (const a of document.getAnimations()) {
    if (!held.has(a)) { if (a.playState !== 'running') continue; a.pause(); held.add(a); }
    const t = (a.currentTime ?? 0) + ms;
    if (t >= a.effect.getComputedTiming().endTime) { held.delete(a); a.finish(); } else a.currentTime = t;
  }
}
function releaseAnimations() { for (const a of held) a.play(); held.clear(); }
// Wartet in echter Zeit, bis die Oberfläche nichts mehr nachlädt, rechnet oder malt: Module, Schriften, Vorschaubilder
let touched = 0;
new MutationObserver(() => { touched = now(); }).observe($('ui'), { subtree: true, childList: true, attributes: true, characterData: true });
for (const k of ['putImageData', 'drawImage']) {
  const paint = CanvasRenderingContext2D.prototype[k];
  CanvasRenderingContext2D.prototype[k] = function (...args) { touched = now(); return paint.apply(this, args); };
}
async function settle() {
  const t0 = touched = now(), most = state === 'game' || state === 'dead' ? 250 : 5000;
  for (let t = t0; now() - touched < 40 && t - t0 < most; t = now()) {
    await new Promise((ok) => { realTimeout(ok, 10); });
    if (now() - t > 30) touched = now(); // so lange war der Browser beschäftigt
  }
}

/* ------------------------------------------------------------- Mitspieler */
// Platzhalter für die Auswahl im Menü, bis es die Module gibt
const file = { load: () => import('../../../js/map.js'), light: () => import('../../../js/bake.js') };
const MAPS = [
  { id: 'kranplatz', name: 'Kranplatz', mode: 'ffa', ...file }, { id: 'trockendock', name: 'Trockendock', mode: 'ffa', ...file },
  { id: 'kuehlhaus', name: 'Kühlhaus', mode: 'ffa', ...file }, { id: 'kaikante', name: 'Kaikante', mode: 'parkour', par: 45, info: 'Sechs Checkpoints an der Kante entlang.', ...file },
];
const SKINS = [
  { id: 'orange', name: 'Warnweste', vest: 0xff6a13, helmet: 0xf1f0ea, pants: 0x2c3e55 }, { id: 'gelb', name: 'Kranführer', vest: 0xf2ae1e, helmet: 0xe5432a, pants: 0x2c343b },
  { id: 'petrol', name: 'Taucher', vest: 0x0e9488, helmet: 0xf2ae1e, pants: 0x24323b }, { id: 'pflaume', name: 'Käpt’n', vest: 0x7b3257, helmet: 0xf1f0ea, pants: 0xc9c5ba },
  { id: 'blau', name: 'Schweißer', vest: 0x0f5aa6, helmet: 0xe5432a, pants: 0x56626b }, { id: 'weiss', name: 'Kombüse', vest: 0xf1f0ea, helmet: 0x0f5aa6, pants: 0x56626b },
];
const NAMES = ['Poller-Paula', 'Kran-Kevin', 'Tau-Torben', 'Ankerklaus', 'Möwen-Mehmet', 'Lotsen-Lotte', 'Winsch-Wiebke', 'Kombüsen-Kai',
  'Fracht-Fritzi', 'Deck-Deniz', 'Tampen-Timo', 'Schute Schulze', 'Bollard Bernd', 'Ebbe', 'Flut-Flo'];
// Höchstens 16 Zeichen, aber gemein: breit, schmal, Umlaute, Emoji, fremde Schrift, HTML
const LONG = ['Löschkran-Günter', 'WWWWWWWWWWWWWWWW', 'Möwenflüsterer🐦', '<b>Böse</b>&lt;', 'Großcontainer XL', 'Øresund_Łukasz_1', 'Kaiserschmarrn🥞',
  '👨‍👩‍👧‍👦Crew', 'iiiiiiiiiiiiiiii', 'ÄÖÜẞ ÄÖÜẞ ÄÖÜẞ 1', 'سفينة الميناء', 'Hafenmeisterin 2', 'x', 'Schleppverband 7', '🚢🚢🚢🚢🚢🚢🚢🚢'];

/* ------------------------------------------------------------------- Welt */
const map = buildMap(), world = new World(map.solids), rng = rngOf(num('seed', 5)), bus = createBus();
// Gegner aus dem Netz sollen für die Oberfläche kind 'net' haben, gerechnet werden sie hier trotzdem wie Bots.
let inside = false;
const send = bus.emit;
bus.emit = (type, data) => { const was = inside; inside = false; send(type, data); inside = was; };
const local = (fn) => { inside = true; fn(); inside = false; };

const game = createGame({ map, world, bus, weapons: { newWeapons, refill, tick }, rng });
const me = game.add({ id: 'me', name: 'Kaikante', kind: 'me', skin: 0 });
const bots = createBots({ map, world, rng });
const foes = () => game.fighters.filter((f) => f !== me);
bus.on('push', (e) => { const f = game.byId.get(e.to); if (f?.alive) push(f.s, e.x, e.y, e.z); });

let tabDown = false;
addEventListener('keydown', (e) => { if (e.code === 'Tab' && state === 'game') tabDown = true; });
addEventListener('keyup', (e) => { if (e.code === 'Tab') tabDown = false; });
let state = 'menu', still = false, frozen = false, auto = !on('play'), acc = 0, lastSlot = 0, wantSpawn = false;
let ui = null, settings = null, info = null;

// Neue Runde. Nur „ich“ bleibt dasselbe Objekt.
function begin({ bots: n = num('bots', 7), names = NAMES, time = RULES.time, online = false, name = settings.name } = {}) {
  for (const f of foes()) game.remove(f.id);
  bots.clear();
  bots.add('me', 1);
  me.name = name || 'Kaikante';
  for (let i = 0; i < n; i++) {
    const f = game.add({ id: 'b' + i, name: names[i % names.length], kind: 'bot', skin: 1 + i % (SKINS.length - 1) });
    bots.add(f.id, 0.3 + rng() * 0.35);
    if (!online) continue;
    f.ping = [14, 23, 31, 38, 47, 62, 88, 143, 260][i % 9]; f.bot = i % 5 === 4;
    Object.defineProperty(f, 'kind', { enumerable: true, get: () => (inside ? 'bot' : 'net') });
  }
  if (online) me.ping = 34;
  local(() => game.restart(time));
}

function ticks() {
  const list = bots.update(M.tick, auto && state === 'game' ? game.fighters : foes(), game.time);
  if (!auto && state === 'game' && me.alive) {
    const o = input.take(me.slot, WEAPONS.length);
    if (o.last) o.slot = lastSlot;
    if (o.slot >= 0 && o.slot !== me.slot) lastSlot = me.slot;
    list.set('me', o);
  } else if (state !== 'game') list.set('me', { f: 0, r: 0, yaw: me.yaw, pitch: me.pitch, slot: -1 });
  local(() => game.tick(M.tick, list));
}

const left = () => (me.alive ? 0 : Math.max(0, RULES.respawn - (game.time - me.deadT)));
function rules() {
  const m = game.match;
  if (state === 'game' && !me.alive) { wantSpawn = false; show('dead'); }
  if (state === 'dead' && !still && left() <= 0 && (auto ? game.time - me.deadT > RULES.respawn + 0.5 : wantSpawn || input.held('jump') || input.held('fire'))) {
    local(() => game.spawn(me));
    input.yaw = me.yaw; input.pitch = 0;
    show('game');
  }
  if (m.phase === 'end' && ['game', 'dead', 'pause'].includes(state)) show('end');
  if (state === 'end' && !still && game.time - m.endT > RULES.endTime) { local(() => game.restart()); show('game'); }
}

function show(s) {
  state = s;
  input.active = s === 'game' && !auto;
  if (s !== 'game') input.unlock();
  ui.show(s);
}

// Ein Bild ohne Zeichnen: Uhr, Welt, Kamera, Oberfläche
function play(dt) {
  moveTimers(dt * 1000);
  if (still) {
    const m = game.match;
    game.time += dt;
    for (const f of game.fighters) f.s.time += dt;
    if (m.phase === 'play' && m.timed !== false) m.left = Math.max(0, m.left - dt);
  } else if (state !== 'pause') for (acc = Math.min(acc + dt, 0.3); acc >= M.tick; acc -= M.tick) ticks();
  local(() => game.smooth(still ? 1 : acc / M.tick));
  rules();
  look(dt);
  const w = hudInfo(me, game.time);
  const t = now();
  ui.update(dt, { me, fighters: game.fighters, match: game.match, speed: me.alive ? speedOf(me.s) : 0, topSpeed: me.top, camera, w, hud: w, time: game.time, respawn: left(), input: { held: (a) => (a === 'scores' && tabDown) || input.held(a) } });
  demo.times?.push(now() - t);
  $('scope').style.visibility = w.scope > 0.3 && me.alive && (state === 'game' || state === 'pause') ? 'visible' : 'hidden';
  info = w;
}

/* ----------------------------------------------------------------- Kamera */
const camera = new THREE.PerspectiveCamera(75, 1, 0.05, 1600);
camera.rotation.order = 'YXZ';
const upright = (deg) => 2 * Math.atan(Math.tan(deg * DEG / 2) * 9 / 16) / DEG; // wie stage.setFov: waagerecht bei 16:9 gemeint
const cam = { eye: M.eye, roll: 0, yaw: 0, t: 0 };
const HOOK = { x: 0, y: 6.9, z: -4, w: 14, h: 5.2 }; // der Container am Kran samt Seilen
function look(dt) {
  const s = me.s, v = me.view, W = innerWidth, H = innerHeight;
  cam.t += dt;
  camera.view = null;
  camera.aspect = W / H;
  if (state === 'menu') {
    // Ruhige Fahrt vor dem Container. setViewOffset schiebt ihn mitten in die Fläche, die das Menü frei lässt.
    const F = ui.free?.w > 0 && ui.free.h > 0 ? ui.free : { x: 0, y: 0, w: W, h: H }, f = H / 2 / Math.tan(23 * DEG);
    const d = clamp(Math.max(HOOK.w * f / F.w, HOOK.h * f / F.h), 12, 40), a = -0.42 + 0.2 * Math.sin(cam.t * 0.16);
    camera.position.set(HOOK.x + Math.sin(a) * d, lerp(5.4, 9.8, clamp((d - 14) / 20, 0, 1)) + 0.4 * Math.sin(cam.t * 0.11), HOOK.z + Math.cos(a) * d);
    camera.lookAt(HOOK.x, HOOK.y, HOOK.z);
    camera.fov = 46;
    camera.setViewOffset(W, H, W / 2 - F.x - F.w / 2, H / 2 - F.y - F.h / 2, W, H);
  } else if (state === 'end') { // langsam um den Platz herum
    const a = 0.5 + cam.t * 0.05;
    camera.position.set(Math.sin(a) * 27, 14.5, -4 + Math.cos(a) * 27);
    camera.lookAt(0, 3.5, -4);
    camera.fov = upright(settings.fov ?? 100);
  } else if (me.alive) {
    const zoom = lerp(1, WEAPONS[me.slot].zoom, me.ads);
    cam.eye = damp(cam.eye, v.eye, 18, dt);
    cam.roll = damp(cam.roll, s.run ? -s.run.side * 0.14 : s.sliding ? 0.05 : 0, 9, dt);
    cam.yaw = me.yaw;
    camera.position.set(v.x, v.y + cam.eye - s.stepOff, v.z);
    camera.rotation.set(clamp(me.pitch + me.w.kp, -1.55, 1.55), me.yaw + me.w.ky, cam.roll);
    camera.fov = upright(2 * Math.atan(Math.tan((settings.fov ?? 100) * DEG / 2) * zoom) / DEG);
  } else { // umgefallen, Blick zum Gegner
    const t = game.time - me.deadT, k = game.byId.get(me.hitBy);
    if (k) cam.yaw += wrap(Math.atan2(v.x - k.view.x, v.z - k.view.z) - cam.yaw) * (1 - Math.exp(-3 * dt));
    camera.position.set(v.x, v.y + Math.max(0.5, M.eye - t * t * 6), v.z);
    camera.rotation.set(0.12, cam.yaw, Math.min(0.3, t));
    camera.fov = upright(settings.fov ?? 100);
  }
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
}

/* ------------------------------------------------------------------- Bild */
let stage = null, dolls = null, hand = null;
const FONT = '"Saira Stencil One"', loadFont = async () => (await document.fonts.load(`80px ${FONT}`)).length; // bringt die Oberfläche mit
async function openStage() {
  const [bake] = await Promise.all([import('../../../js/bake.js'), loadFont()]);
  stage = createStage($('view'));
  stage.setMap(map, bake, `${FONT}, Impact, sans-serif`);
  stage.setQuality(QUALITY[q.get('q')] ? q.get('q') : QUALITY[settings.quality] ? settings.quality : 'mittel');
  dolls = createDolls(stage.scene);
  hand = createHand(stage.renderer);
}
function draw(dt) {
  demo.drawn++;
  if (!stage) return;
  dolls();
  stage.camera.copy(camera);
  stage.render(dt);
  hand(camera.aspect);
}

// Für shots.mjs: Hintergründe aus dem Zwischenspeicher, dann braucht ein Bild kein WebGL. Das Sichtfeld ist senkrecht fest,
// jedes schmalere Fenster zeigt also nur die Mitte des breiten. Ein Hintergrund je Fall reicht für alle Größen, außer im Menü.
async function paint() {
  if (!window.backdrop) return draw(0);
  const menu = state === 'menu', w = menu ? innerWidth : 2560, h = menu ? innerHeight : 1080, canvas = $('view'), img = $('still');
  const key = JSON.stringify([await loadFont(), w, h, camera.fov, camera.view, camera.matrixWorld.elements, info.slot, info.scope, me.ads, me.w.kp, info.reloading && info.load, state,
    foes().map((f) => [f.view, f.yaw, f.skin, f.s.ground, f.alive || game.time - f.deadT])], (_, v) => (typeof v === 'number' ? Math.round(v * 1000) / 1000 : v));
  let url = await window.backdrop(key);
  if (!url) {
    if (!stage) await openStage();
    Object.assign(canvas.style, { display: 'block', width: w + 'px', height: h + 'px' });
    camera.aspect = w / h; camera.updateProjectionMatrix();
    draw(0);
    camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
    url = canvas.toDataURL('image/jpeg', 0.93);
    await window.backdrop(key, url);
  }
  canvas.style.display = 'none';
  img.src = url;
  await img.decode();
}

// Kämpfer als bunte Kästen, alle zusammen ein einziges Netz
const PARTS = [ // Mitte x, y, z, Größe x, y, z, Farbe, Bein (schwingt nach vorn oder hinten)
  [-0.15, 0.42, 0, 0.23, 0.84, 0.28, 'pants', 1], [0.15, 0.42, 0, 0.23, 0.84, 0.28, 'pants', -1], [0, 1.13, 0, 0.62, 0.62, 0.36, 'vest'], [0, 1.08, 0, 0.64, 0.1, 0.38, 'stripe'],
  [-0.36, 1.2, -0.16, 0.15, 0.16, 0.5, 'vest'], [0.36, 1.2, -0.16, 0.15, 0.16, 0.5, 'vest'], [0, 1.6, 0, 0.32, 0.32, 0.32, 'face'], [0, 1.76, -0.03, 0.42, 0.13, 0.46, 'helmet'],
  [0.24, 1.2, -0.62, 0.1, 0.15, 0.85, 'gun'],
];
const PLAIN = { stripe: 0xf1f0ea, face: 0xe2a87c, gun: 0x242c33 };
function createDolls(scene) {
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial(), 16 * PARTS.length);
  mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false;
  scene.add(mesh);
  const body = new THREE.Object3D(), part = new THREE.Object3D(), m = new THREE.Matrix4(), col = new THREE.Color();
  body.rotation.order = 'YXZ';
  return () => {
    let n = 0;
    for (const f of game.fighters) {
      const gone = f.alive ? 0 : game.time - f.deadT;
      if (f === me || gone > 2) continue;
      const v = f.view, air = !f.s.ground, leg = air ? 0.5 : Math.sin((v.x + v.z) * 1.9) * Math.min(0.8, speedOf(f.s) / 10);
      body.position.set(v.x, v.y + Math.min(0.2, gone), v.z);
      body.rotation.set(gone ? -Math.min(1.5, gone * 5) : f.s.sliding ? 0.5 : 0, f.yaw, 0);
      body.scale.set(1, v.h / M.tall, 1);
      body.updateMatrix();
      for (const [x, y, z, w, h, d, c, swing] of PARTS) {
        const a = swing ? swing * leg : 0;
        part.position.set(x, swing ? h - Math.cos(a) * y : y, swing ? -Math.sin(a) * y : z);
        part.rotation.x = a;
        part.scale.set(w, h, d);
        part.updateMatrix();
        mesh.setMatrixAt(n, m.multiplyMatrices(body.matrix, part.matrix));
        mesh.setColorAt(n++, col.setHex(PLAIN[c] ?? SKINS[f.skin % SKINS.length][c]));
      }
    }
    mesh.count = n;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  };
}

// Waffe in der Hand als Platzhalter für das Waffenmodul, damit die Munition vor etwas steht
const GUNS = [ // je Kasten x, y, z, Breite, Höhe, Länge, Farbe
  [[0, 0, 0, 0.06, 0.1, 0.46, 0x46525c], [0, 0.015, -0.36, 0.03, 0.03, 0.28, 0x8b98a1], [0, -0.12, -0.06, 0.045, 0.18, 0.09, 0xf2ae1e], [0, -0.1, 0.16, 0.045, 0.14, 0.07, 0x2c343b], [0, 0.07, 0.02, 0.02, 0.05, 0.12, 0x2c343b]],
  [[0, 0, 0, 0.075, 0.09, 0.3, 0xb9854f], [0, 0.02, -0.36, 0.045, 0.045, 0.46, 0x46525c], [0, -0.035, -0.32, 0.065, 0.05, 0.2, 0xb9854f]],
  [[0, 0, 0, 0.06, 0.1, 0.44, 0x0e9488], [0, 0.01, -0.55, 0.03, 0.03, 0.7, 0x46525c], [0, 0.1, 0, 0.05, 0.05, 0.26, 0x2c343b]],
  [[0, 0.02, -0.1, 0.14, 0.14, 0.66, 0xe5432a], [0, 0.02, -0.45, 0.165, 0.165, 0.05, 0xf1f0ea], [0, -0.1, 0.05, 0.045, 0.14, 0.07, 0x2c343b]],
  [[0, -0.05, 0, 0.045, 0.4, 0.045, 0xe5432a], [0, 0.19, -0.03, 0.055, 0.11, 0.13, 0x8b98a1]],
];
function createHand(renderer) {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(52, 1, 0.01, 10), box = new THREE.BoxGeometry(1, 1, 1), sun = new THREE.DirectionalLight(0xffe2b8, 2.6);
  sun.position.set(-2, 3, 1.5);
  scene.add(sun, new THREE.HemisphereLight(0xdfe9ff, 0xb9a88a, 2));
  const guns = GUNS.map((parts) => {
    const g = new THREE.Group();
    for (const [x, y, z, w, h, d, color] of parts) { const b = new THREE.Mesh(box, new THREE.MeshLambertMaterial({ color })); b.position.set(x, y, z); b.scale.set(w, h, d); g.add(b); }
    scene.add(g);
    return g;
  });
  return (aspect) => {
    if (!me.alive || !info || info.scope > 0.5 || !(state === 'game' || state === 'pause')) return;
    const a = me.ads, low = info.reloading ? Math.sin(info.load * Math.PI) * 0.5 : 0;
    guns.forEach((g, i) => {
      g.visible = i === info.slot;
      g.position.set(lerp(0.36, 0, a), lerp(-0.3, -0.13, a) - low * 0.12, -0.86 + me.w.kp * 1.2);
      g.rotation.set(me.w.kp * 1.5 - low + 0.03 * (1 - a), 0.12 * (1 - a), low * 0.6);
    });
    camera.aspect = aspect; camera.updateProjectionMatrix();
    renderer.clearDepth();
    renderer.render(scene, camera);
  };
}

/* --------------------------------------------------------------- Drehbuch */
// Standplätze: x, y, z, Blick und Neigung in Grad
const SPOTS = {
  platz: [-2, 0, 9.5, -20, 0], hoch: [-11, 2.6, 15.5, -14, -7], kran: [24, 0, 8, 75, 0], flug: [-9, 3.4, 10.2, -72, -4], weit: [-46, 2.45, 5, -88, -4.7],
  beton: [-6, 0, 8.6, 14, -17], stahl: [12.5, 0, 9.4, -172, 5], himmel: [-9, 3.4, 10.2, -72, 14], // heller Boden, blaue Wand und Himmel hinter dem HUD
};
// Gegner im Blickfeld: Winkel zur Mitte in Grad, Entfernung
const CROWD = [[7, 9], [-13, 13], [21, 16], [-25, 18], [1, 21], [13, 25], [-7, 27], [30, 22], [-19, 31], [26, 33], [-33, 26], [5, 36], [-12, 38], [18, 40], [36, 30]];

function sit(f, x, y, z, yaw, pitch, v = 0, dir = yaw, up = 0) {
  const t = game.time;
  Object.assign(f.s, newState(x, y + up, z), { time: t, landT: t - 1, leftT: t - 1, ground: !up, vx: -Math.sin(dir) * v, vz: -Math.cos(dir) * v });
  Object.assign(f, { yaw, pitch, alive: true, hp: RULES.hp, protect: 0, hitT: -99 });
}
// Stellt mich und die Gegner fest hin, Gegner nur dorthin, wo Platz ist und man sie sieht
function place([x, y, z, deg, tilt], v = 0) {
  const yaw = deg * DEG, eye = y + M.eye, used = [];
  sit(me, x, y, z, yaw, tilt * DEG, v);
  foes().forEach((f, i) => {
    let at = [x + Math.sin(yaw) * (6 + i), y, z + Math.cos(yaw) * (6 + i)]; // sonst hinter mir
    for (const [da, dd] of [[0, 0], [5, 0], [-5, 0], [0, 3], [0, -3], [10, 2], [-10, 2], [16, 0], [-16, 0], [22, -3], [-22, -3], [28, 4], [-28, 4]]) {
      const a = yaw - (CROWD[i][0] + da) * DEG, d = CROWD[i][1] + dd, px = x - Math.sin(a) * d, pz = z - Math.cos(a) * d, py = y + 3.3 - world.ray(px, y + 3.3, pz, 0, -1, 0, 20).t;
      if (!(py > -0.1) || world.solid(px, py + 0.02, pz, 0.45, 1.8) || used.some((u) => Math.hypot(u[0] - px, u[2] - pz) < 1.6)) continue;
      if (!world.sees(x, eye, z, px, py + 1, pz) || !world.sees(x, eye, z, px, py + 1.7, pz)) continue;
      at = [px, py, pz];
      break;
    }
    used.push(at);
    const face = Math.atan2(at[0] - x, at[2] - z);
    sit(f, ...at, face + (i % 3 - 1) * 0.5, 0, 6 + i % 5 * 2, face + (i % 2 ? 1.4 : -1.4), i % 4 === 1 ? 1.1 : 0);
  });
}
// Ein Spielstand wie mitten in der Runde, ich auf Platz rank
function fillScores(rank) {
  const list = foes();
  list.splice(Math.min(rank, list.length + 1) - 1, 0, me);
  list.forEach((f, i) => {
    f.score = Math.round(3150 * 0.84 ** i / 25 - i) * 25;
    f.kills = Math.round(f.score / 142); f.deaths = 4 + (i * 7) % 11; f.best = Math.max(1, 7 - (i >> 1)); f.top = 28.4 - i * 0.7;
    Object.assign(f.stats, { chain: 9 - (i >> 1), walls: 3, skims: 1, air: 2.34, surf: 1.62, flow: 3 });
  });
}

// Ereignisse, wie sie sonst aus der Waffenlogik und den Regeln kommen
function hit(a, b, dmg, { head = false, slot = a.slot, tags = [] } = {}) {
  b.protect = 0;
  const h = headOf(b), y = head ? h.y : b.s.y + 1.15, dist = Math.hypot(a.s.x - b.s.x, a.s.y - b.s.y, a.s.z - b.s.z);
  bus.emit('hit', { from: a.id, to: b.id, dmg, head, slot, x: b.s.x, y, z: b.s.z, dist: Math.round(dist * 10) / 10, tags });
}
function kill(a, b, slot, tags = []) {
  const points = a ? 100 + tags.reduce((n, t) => n + TAGS[t][1], 0) : 0;
  if (a) { a.kills++; a.streak++; a.score += points; a.best = Math.max(a.best, a.streak); }
  b.deaths++;
  bus.emit('kill', { from: a?.id ?? null, to: b.id, slot, head: tags.includes('head'), tags, points, streak: a?.streak ?? 0, x: b.s.x, y: b.s.y, z: b.s.z, vx: 0, vy: 0, vz: 0, dx: 0, dy: 0, dz: 0 });
}
function shot(slot = me.slot) {
  const f = foes()[0]?.s ?? me.s;
  bus.emit('shot', { id: 'me', slot, ox: me.s.x, oy: me.s.y + M.eye, oz: me.s.z, rays: [{ x: f.x, y: f.y + 1.1, z: f.z, nx: 0, ny: 0, nz: 1, foot: 'body' }] });
  me.w.lastT = game.time; me.w.ammo[slot]--; me.w.bloom = Math.min(WEAPONS[slot].bloomMax, me.w.bloom + WEAPONS[slot].bloom);
}
function hold(slot, ammo) { me.slot = slot; if (ammo !== undefined) me.w.ammo[slot] = ammo; }
function reload(part, t) { me.w.rel = { slot: me.slot, t0: game.time, t1: game.time + t, part }; bus.emit('reload', { id: 'me', slot: me.slot, t, part }); }
const move = (what, v = 0) => bus.emit('move', { id: 'me', what, v, x: me.s.x, y: me.s.y, z: me.s.z, foot: 'stone', speed: speedOf(me.s) });
const net = ({ room = 'K7QXM', ...data } = {}) => bus.emit('net', { state: 'online', room, open: false, link: `https://claude.ai/public/artifacts/hops#${room}`, players: game.fighters.length, max: 16, ping: 34, host: true, error: null, ...data });
const key = (code, down = true) => document.body.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code, key: code, bubbles: true, cancelable: true }));

// at = Zustand, wenn keiner in der Adresse steht. play: yield = so viele Sekunden weiterlaufen lassen.
const CASES = {
  low: { at: 'game', text: 'wenig Leben', spot: 'beton', *play() { const f = foes(); me.hp = 55; hit(f[2], me, 38); yield 0.2; hit(f[0], me, 8); yield 0.35; } },
  reload: { at: 'game', text: 'Nachladen', spot: 'beton', *play() { hold(0, 4); reload('mag', 1.55); yield 0.9; } },
  shell: { at: 'game', text: 'Schrotflinte lädt Patrone für Patrone', spot: 'stahl', *play() { hold(1, 2); reload('open', 0.28); yield 0.28; reload('shell', 0.36); yield 0.36; me.w.ammo[1]++; reload('shell', 0.36); yield 0.2; } },
  empty: { at: 'game', text: 'leeres Magazin', *play() { hold(0, 1); shot(); yield 0.15; bus.emit('dry', { id: 'me', slot: 0, t: 0 }); yield 0.15; } },
  chain: {
    at: 'game', text: 'Hop-Kette ×7 bei hohem Tempo', spot: 'flug',
    *play() {
      const hop = (v, gain) => bus.emit('hop', { id: 'me', gain, speed: v, sync: 0.7, chain: me.s.chain });
      Object.assign(me.s, { ground: false, vx: -Math.sin(me.yaw) * 10, vz: -Math.cos(me.yaw) * 10 });
      move('jump', 5); yield 0.5; move('jump', 5); hop(8, -1.4); yield 0.5;
      for (let n = 1; n <= 7; n++) {
        const v = 11 + n * 2.2;
        me.flow = { v: 0.2 + n * 0.085, level: n > 6 ? 3 : n > 3 ? 2 : 1 };
        if (n === 4 || n === 7) bus.emit('flow', { id: 'me', level: me.flow.level, up: true });
        Object.assign(me.s, { chain: n, ground: false, vx: -Math.sin(me.yaw) * v, vz: -Math.cos(me.yaw) * v });
        me.top = Math.max(me.top, v);
        move('land', 8.6); move('perfect', n); hop(v, 0.9);
        yield n < 7 ? 0.62 : 0.22;
      }
    },
  },
  hits: {
    at: 'game', text: 'viele Treffer und Schadenszahlen gleichzeitig', bots: 9, spot: 'hoch',
    *play() {
      const f = foes();
      for (const head of [false, false, true]) { shot(); hit(me, f[0], head ? 35 : 21, { head }); yield 0.09; }
      hit(me, f[1], 64, { slot: 1 }); yield 0.12;
      for (const [i, dmg] of [[2, 47], [3, 38], [4, 71]]) hit(me, f[i], dmg, { slot: 3, tags: ['airshot'] });
      yield 0.1;
      hit(me, f[5], 200, { slot: 2, head: true }); yield 0.09;
      hit(me, f[0], 21); shot(); yield 0.09;
      hit(me, f[0], 1); hit(me, f[6], 21); yield 0.09;
    },
  },
  around: {
    at: 'game', text: 'Treffer von allen Seiten', bots: 8, spot: 'beton',
    *play() {
      const f = foes();
      f.forEach((o, i) => { const a = me.yaw + (i * 45 + 10) * DEG, d = 8 + i % 3 * 4; sit(o, me.s.x - Math.sin(a) * d, 0, me.s.z - Math.cos(a) * d, a + Math.PI, 0); });
      for (const [i, o] of f.entries()) { hit(o, me, 5 + i % 4 * 3, { slot: 0 }); yield 0.05; }
      yield 0.1;
    },
  },
  kill: { at: 'game', text: 'Kill mit vielen Zusatzpunkten', spot: 'himmel', *play() { const f = foes(); me.streak = 2; hit(me, f[1], 90, { slot: 2, head: true }); kill(me, f[1], 2, ['head', 'wall', 'faster', 'noscope', 'far', 'bird', 'revenge', 'stop']); f[1].alive = false; f[1].deadT = game.time; yield 0.6; } },
  streak: { at: 'game', text: 'fünf Kills in Folge', *play() { const f = foes(); me.streak = 0; for (let i = 0; i < 5; i++) { kill(me, f[i], i % 2 ? 1 : 0, [['air'], ['slide', 'fast'], ['head'], ['hook', 'faster'], ['wall']][i]); f[i].alive = false; f[i].deadT = game.time; yield i < 4 ? 0.7 : 0.5; } } },
  feed: {
    at: 'game', text: 'voller Killfeed mit langen Namen', bots: 15, names: LONG, spot: 'hoch',
    *play() {
      const f = foes();
      for (const [a, b, slot, tags] of [
        [f[11], f[12], 1, []], [f[8], f[13], 3, ['bird']], [f[1], f[0], 0, ['head']], [f[2], me, 2, ['head', 'noscope']], [null, f[14], -1, []], [f[7], f[3], 4, ['melee']],
        [null, f[9], 3, []], [f[4], f[6], 2, ['far', 'head']], [me, f[1], 0, ['air', 'fast']], [f[10], f[5], 1, []], [f[9], f[2], 3, ['air']],
      ]) { kill(a, b, slot, tags); yield 0.16; }
    },
  },
  full: { at: 'scores', text: '16 Spieler', bots: 15, names: LONG, rank: 6 },
  last10: { at: 'game', text: 'letzte 10 Sekunden', left: 10.6, *play() { yield 2.4; } },
  online: { at: 'game', text: 'online mit Raumcode und Ping', bots: 9, online: true, spot: 'kran', *play() { net(); yield 0.4; } },
  connecting: { at: 'menu', text: 'Verbindung wird aufgebaut', *play() { net({ state: 'connecting', players: 0, ping: 0, host: false }); yield 0.6; } },
  failed: { at: 'menu', text: 'Raum nicht erreichbar', *play() { net({ state: 'connecting', players: 0 }); yield 0.4; net({ state: 'off', players: 0, error: 'Der Raum ist voll.' }); yield 0.6; } },
  lost: { at: 'game', text: 'Verbindung verloren', bots: 5, online: true, spot: 'kran', *play() { net(); yield 0.5; net({ state: 'lost', error: 'Verbindung verloren' }); yield 0.6; } },
  course: {
    at: 'game', text: 'Parcours mit Stoppuhr', bots: 0, time: 0, spot: 'flug',
    *play() {
      const best = 41.87, go = (what, n, time, delta = null) => bus.emit('course', { what, n, of: 6, time, best, delta });
      go('start', 0, 0); yield 9.4; go('checkpoint', 1, 9.4, 0.18); yield 8.8; go('checkpoint', 2, 18.2, -0.42); yield 0.9;
    },
  },
  finish: { at: 'game', text: 'Parcours im Ziel', bots: 0, time: 0, spot: 'himmel', *play() { const go = (what, n, time, delta = null) => bus.emit('course', { what, n, of: 6, time, best: what === 'finish' ? 39.52 : 41.87, delta }); go('start', 0, 0); yield 8; go('checkpoint', 5, 33.1, -1.8); yield 6; go('finish', 6, 39.52, -2.35); yield 1; } },
  scope: { at: 'game', text: 'Zielfernrohr offen', spot: 'weit', *play() { hold(2, 3); me.ads = 1; sit(foes()[0], me.s.x + 31, 0, me.s.z - 0.6, 1.2, 0, 8, -2.4); yield 0.3; } },
  hook: { at: 'game', text: 'Haken lädt, Raketenwerfer', *play() { hold(3, 2); move('hook', { x: 0, y: 8, z: -4 }); yield 0.3; me.s.hookReady = me.s.time + 1.9; move('unhook'); yield 0.3; } },
  melee: { at: 'game', text: 'Rohrzange, keine Munition', spot: 'stahl', *play() { hold(4); bus.emit('switch', { id: 'me', slot: 4, t: 0.2 }); yield 0.4; } },
  self: { at: 'dead', text: 'selbst gesprengt', *play() { hold(3); hit(me, me, 120, { slot: 3, tags: ['self'] }); yield 1.1; } },
  water: { at: 'dead', text: 'ins Wasser gefallen', *play() { bus.emit('splash', { id: 'me', x: me.s.x, y: -2.6, z: me.s.z }); game.die(me, null, -1, false); yield 1.1; } },
  shoved: { at: 'dead', text: 'von jemandem ins Wasser geschickt', *play() { const f = foes(); hit(f[1], me, 40, { slot: 3 }); yield 0.3; bus.emit('splash', { id: 'me', x: me.s.x, y: -2.6, z: me.s.z }); game.die(me, f[1].id, -1, false); yield 1.1; } },
  shove: { at: 'game', text: 'jemanden ins Wasser geschickt', spot: 'hoch', *play() { const f = foes(); me.flow = { v: 0.6, level: 2 }; hit(me, f[0], 30, { slot: 3 }); yield 0.3; game.die(f[0], 'me', -1, false); yield 0.3; } },
  lose: { at: 'end', text: 'Rundenende auf Platz 6', bots: 9, rank: 6 },
  noflow: { at: 'end', text: 'Rundenende ganz ohne Schwung', bots: 7, *play() { me.stats.flow = 0; me.stats.walls = me.stats.surf = 0; yield 0.1; } },
};

// Guter Moment für ein Bild aus dem laufenden Spiel: Tempo, Platz nach vorn, ein Gegner im Blick
function nice() {
  const s = me.s, y = s.y + M.eye, wall = (a) => world.ray(s.x, y, s.z, -Math.sin(me.yaw + a), 0, -Math.cos(me.yaw + a), 60).t;
  return me.alive && Math.abs(s.x) < 24 && Math.abs(s.z + 3) < 14 && speedOf(s) > 13 && me.slot !== 2 && Math.min(wall(0), wall(0.5), wall(-0.5)) > 9
    && foes().some((f) => f.alive && Math.abs(wrap(Math.atan2(s.x - f.s.x, s.z - f.s.z) - me.yaw)) < 0.5 && world.sees(s.x, y, s.z, f.s.x, f.s.y + 1.4, f.s.z));
}

function* script(first, names, fixed) {
  const list = names.map((n) => CASES[n]), opt = Object.assign({}, ...list), play = function* () { for (const c of list) if (c.play) yield* c.play(); };
  still = fixed && first !== 'menu' && (first !== 'game' || list.length > 0);
  begin(opt);
  if (opt.time === 0) Object.assign(game.match, { left: 0, timed: false });
  if (first === 'menu') { me.alive = false; show('menu'); yield 1.5; yield* play(); return; }
  if (first !== 'game' || still) { fillScores(opt.rank ?? 2); if (game.match.timed) game.match.left = opt.left ?? 187.4; }
  if (still) { game.match.first = true; place(SPOTS[opt.spot ?? 'platz'], 9.6); }
  show('game');
  yield 0.4;
  yield* play();
  if (fixed && !still) { yield num('t', 6); for (let i = 0; i < 200 && !nice(); i++) yield 0.05; }
  if (first === 'pause') { show('pause'); yield 0.6; }
  if (first === 'scores') { key('Tab'); yield 0.6; }
  if (first === 'dead' && me.alive) { const k = foes()[1]; hit(k, me, 42, { slot: 0 }); yield 0.2; hit(k, me, 80, { slot: 2, head: true }); yield 1.1; }
  if (first === 'end') { game.match.left = 0; game.match.phase = 'end'; game.match.endT = game.time; bus.emit('match', { phase: 'end', left: 0 }); yield 2.2; }
}

// Knöpfe der Oberfläche nach ihrer Aufschrift drücken: 'Einstellungen>Steuerung'
function* press(path) {
  for (const text of path.split('>')) {
    const want = text.trim().toLowerCase(), name = (e) => `${e.textContent} ${e.getAttribute('aria-label') ?? ''}`.toLowerCase();
    const el = [...$('ui').querySelectorAll('button, a, label, input, select, [role], [tabindex]')].filter((e) => e.getClientRects().length && name(e).includes(want)).sort((a, b) => name(a).length - name(b).length)[0];
    if (!el) { console.error(`Kein Knopf mit „${text}“ gefunden`); return; }
    el.click();
    yield 0.6;
  }
}

/* ------------------------------------------------------------------ Start */
// So viele Sekunden in festen Schritten, ohne zu zeichnen
function run(sec) {
  const n = Math.max(1, Math.round(sec * (sec > 3 ? 20 : 60)));
  for (let i = 0; i < n; i++) { play(sec / n); moveAnimations(sec / n * 1000); }
}
function freeze() { if (frozen) return; frozen = true; moveAnimations(0); }
function resume() { frozen = false; releaseAnimations(); }
function step(sec = 0.1) { freeze(); run(sec); return paint(); }
function setAuto(v) { auto = v; input.yaw = me.yaw; input.pitch = me.pitch; input.active = state === 'game' && !auto; note(auto ? '' : 'Du spielst. Klick ins Bild fängt die Maus, F2 gibt an den Autopiloten ab.'); }

const input = createInput($('view'), { onLock: (locked) => { if (!locked && state === 'game' && !auto) show('pause'); } });
addEventListener('click', (e) => { if (state === 'game' && !auto && !input.locked && !e.target.closest?.('button, a, input, select, [role]')) input.lock(); });
addEventListener('keydown', (e) => {
  if (e.code === 'F2') setAuto(!auto);
  else if (e.code === 'F8') { if (frozen) resume(); else freeze(); }
  else if (e.code === 'F9') step(0.1);
  else if (e.code === 'Escape' && state === 'game' && !input.locked) setTimeout(() => show('pause'), 0);
});

const stub = { // Ersatz, solange es die Oberfläche noch nicht gibt
  update() {}, show() {},
  get free() { return innerWidth < 760 ? { x: 0, y: 0, w: innerWidth, h: innerHeight * 0.4 } : { x: innerWidth * 0.42, y: 0, w: innerWidth * 0.58, h: innerHeight }; },
};
const DEFAULTS = { name: '', map: 'kranplatz', slot: 0, skin: 0, bots: 7, difficulty: 'mittel', mode: 'solo', sens: 1.4, adsSens: 1, invert: false, fov: 100, volume: 0.7, quality: 'mittel', keys: {}, hudSize: 1 };
const optional = async (path) => ((await fetch(new URL(path, import.meta.url))).ok ? import(path) : null);

async function start() {
  const [index, store, maps, figures] = q.get('ui') === 'stub' ? [] : await Promise.all(['../index.js', '../settings.js', '../../maps/index.js', '../../characters/index.js'].map(optional));
  settings = store?.loadSettings?.() ?? { ...DEFAULTS };
  if (q.has('set')) Object.assign(settings, JSON.parse(q.get('set')));
  const call = (name, fn) => (...args) => { demo.calls.push([name, ...args]); return fn?.(...args); };
  const back = () => { show('game'); if (!auto) input.lock(); };
  const timed = (type, fn) => bus.on(type, (data, t) => { const a = now(); fn(data, t); if (demo.times) demo.events.push(now() - a); });
  ui = !index ? stub : index.createUI({
    root: $('ui'), bus: { ...bus, on: timed }, settings, maps: [...MAPS, ...(maps?.MAPS ?? [])], weapons: WEAPONS, skins: figures?.SKINS ?? SKINS,
    onPlay: call('onPlay', (o) => {
      still = false;
      begin({ bots: o.bots, name: o.name, online: o.mode === 'online' });
      me.slot = o.slot ?? 0; me.skin = o.skin ?? 0;
      if (o.mode === 'online') net({ room: o.room && o.room !== 'NEU' ? o.room : undefined, open: !o.room });
      input.yaw = me.yaw; input.pitch = 0;
      back();
    }),
    onSettings: call('onSettings', () => { if (stage && QUALITY[settings.quality] && settings.quality !== stage.quality) stage.setQuality(settings.quality); input.sens = settings.sens; input.invert = settings.invert; }),
    onResume: call('onResume', back), onRespawn: call('onRespawn', () => { wantSpawn = true; }), onPreview: call('onPreview'),
    onLeave: call('onLeave', () => { me.alive = false; me.deadT = -99; show('menu'); }),
  });
  if (!index && q.get('ui') !== 'stub') note('Ersatz: modules/ui/index.js fehlt noch');

  if (q.get('gl') !== '0' && !window.backdrop) await openStage();

  const names = (q.get('case') ?? '').split(',').filter((n) => CASES[n] || (n && console.error(`Fall „${n}“ gibt es nicht`)));
  const first = q.get('state') ?? CASES[names[0]]?.at ?? 'menu', live = on('live') || !(names.length || on('freeze'));
  const story = function* () {
    yield* script(first, names, !live || names.length > 0);
    if (q.has('click')) yield* press(q.get('click'));
    if (q.has('t') && (first !== 'game' || still)) yield num('t');
  };
  Object.assign(demo, { ui, settings, state: () => state, show, begin, play: (names, first = CASES[names[0]].at) => { for (const sec of script(first, names, true)) run(sec); return paint(); } });
  addEventListener('resize', () => { // angehalten: Übergänge überspringen und neu zeichnen
    if (!frozen) return;
    play(0);
    for (const a of document.getAnimations()) if (!held.has(a) && a.transitionProperty && a.playState === 'running') a.finish();
    paint();
  });

  let job = null, wait = 0, last = now();
  if (live) job = story();
  else {
    await new Promise((ok) => { requestAnimationFrame(() => realTimeout(ok)); }); // einmal auslegen, das weckt Schriften und ResizeObserver
    await document.fonts.ready;
    for (const sec of story()) { run(sec); if (state !== 'game' && state !== 'dead') { await settle(); run(0.4); } }
    await settle();
    freeze();
  }
  await document.fonts.ready;
  await paint();
  requestAnimationFrame(function frame(t) {
    requestAnimationFrame(frame);
    const dt = clamp((t - last) / 1000, 0, 0.1);
    last = t;
    if (frozen) return;
    for (wait -= dt; job && wait <= 0;) {
      const r = job.next();
      if (!r.done) wait += r.value; else { job = names.length ? story() : null; wait = 3; }
    }
    play(dt);
    draw(dt);
  });
  demo.ready = true;
}
Object.assign(demo, { game, bus, me, bots, camera, world, map, input, cases: CASES, spots: SPOTS, freeze, resume, step, auto: setAuto, foes, hit, kill, net, key });
start().catch((e) => { demo.error = String(e?.stack ?? e); note(demo.error); throw e; });
