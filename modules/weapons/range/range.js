// Schießstand: alle Waffen, Effekte und Klänge sofort ausprobieren.
// Karte, Movement, Eingabe und Regeln sind die echten aus js/, hier liegen nur Ziele, eine schlichte Anzeige und der Ablauf.
import { createInput } from '../../../js/input.js';
import { createBus } from '../../../js/bus.js';
import { createGame, TAGS } from '../../../js/game.js';
import { World } from '../../../js/world.js';
import { M, speedOf } from '../../../js/move.js';
import { clamp, damp, lerp, wrap, rand } from '../../../js/math.js';
import * as logic from '../logic.js';
import { SOUNDS } from '../sound/list.js';

const { WEAPONS, hudInfo } = logic, $ = (id) => document.getElementById(id);
const canvas = $('bild'), bus = createBus(), hand = new URLSearchParams(location.search).has('hand'); // ?hand: ein Skript treibt die Zeit
const START = { x: -3, y: 0.05, z: 10.6 };
const oops = (what, e) => { if ((oops[what] = (oops[what] ?? 0) + 1) < 4) console.error(`${what}:`, e); };
const pauseFor = (ms) => new Promise((r) => setTimeout(r, ms));

/* ---------------------------------------------------------- Einstellungen */
const settings = { sens: 1.6, fov: 105, volume: 0.7, quality: 'auto' }, STORE = 'hops-schiessstand';
try { Object.assign(settings, JSON.parse(localStorage.getItem(STORE))); } catch { /* ohne Speicher gelten die Startwerte */ }
const save = () => { try { localStorage.setItem(STORE, JSON.stringify(settings)); } catch { /* dann eben beim nächsten Mal neu */ } };

/* ------------------------------------------------------------------- Ziele */
// ort = Fußpunkt, was = Aufgabe, breit = Pendelweg nach jeder Seite, gun = damit schießt die Puppe zurück, wenn B an ist
const ROT = 0xe04a2f, WEISS = 0xf4f5ef, GELB = 0xf4a81d, BLAU = 0x2f86d6;
const PUPPEN = [
  { name: 'Kranführer Kalle', ort: [-3, 0, 0.4], was: 'steht', helm: BLAU },
  { name: 'Poller Paul', ort: [-0.3, 2.5, -4.2], was: 'steht', helm: ROT, gun: 0 },
  { name: 'Lotsin Lotte', ort: [-36, 5.2, -30.3], was: 'steht', helm: ROT, gun: 2 },
  { name: 'Möwe Moni', ort: [7.5, 13.8, -13.5], was: 'steht', helm: GELB },
  { name: 'Stapler Steffi', ort: [5.4, 0, -7.2], was: 'pendelt', breit: 3, helm: WEISS },
  { name: 'Ebbe Eddy', ort: [-8.8, 0, -1], was: 'pendelt', breit: 2.6, helm: ROT, gun: 0 },
  { name: 'Hüpfer Hannes', ort: [4.9, 0, 0.6], was: 'springt', breit: 1, helm: GELB },
  { name: 'Springflut Susi', ort: [-8, 0, -14.2], was: 'springt', breit: 1.6, helm: ROT, gun: 0 },
  { name: 'Rundlauf Rudi', ort: [8.3, 0, 5], was: 'rennt', helm: BLAU },
  { name: 'Dauerlauf Dirk', ort: [-8.3, 0, -12.4], was: 'rennt', back: true, hop: true, helm: WEISS },
];
const RUNDE = [[8.3, 5], [8.3, -12.4], [-8.3, -12.4], [-8.3, 5]];
// So nennt man es, je nach Waffe. -1 = vom Kai gefallen
const ERLEDIGT = { 0: 'umgenietet', 1: 'versenkt', 2: 'heimgelotst', 3: 'weggeböllert', 4: 'abgeschraubt', [-1]: 'baden geschickt' };

/* --------------------------------------------------------------- Zustand */
let mode = 'laden', eager = false, angry = false, acc = 0, lastYaw = 0, lastPitch = 0, last = 0;
let game, me, view, sound, stage, cam, dolls, fx, hud, map, world, T;
const inputs = new Map(), stats = { shots: 0, hits: 0, kills: 0, top: 0 };
const say = (text) => { $('los').firstElementChild.textContent = text; };
const beep = (what) => bus.emit('ui', { what });

const input = createInput(canvas, {
  settings,
  onLock: (on) => { if (!on) pause(); },
  onKey: (e) => {
    if (mode !== 'spiel') return;
    if (e.code === 'Escape') pause();
    if (e.code === 'KeyB') { angry = !angry; hud.angry(angry); beep('click'); }
  },
});

/* ------------------------------------------------------------------- Laden */
const progress = (k) => $('los').style.setProperty('--k', k);
$('los').addEventListener('click', () => {
  // Maus fangen geht nur direkt im Klick, notfalls schon während noch geladen wird
  grab();
  if (mode === 'laden') { eager = true; say('Gleich geht’s los'); } else begin();
});
async function load() {
  const font = '"Saira Stencil One", Impact, "Arial Black", sans-serif';
  const [lib, kit, stageMod, viewMod, fxMod, gear, mapMod, bake] = await Promise.all([
    import('../../../js/lib.js'), import('../kit.js'), import('../../../js/stage.js'), import('../../../js/view.js'), import('../../../js/fx.js'),
    import('../index.js'), import('../../../js/map.js'), import('../../../js/bake.js'),
    Promise.race([document.fonts.load(`80px ${font}`, 'Schießtand'), pauseFor(2500)]).catch(() => {}),
  ]);
  T = lib.THREE;
  progress(0.45); await pauseFor(0);

  // Für ganz schwache Rechner gibt es automatisch noch eine Stufe unter niedrig
  stageMod.QUALITY.sparsam = { shadow: 512, scale: 0.42, every: 6, soft: false };
  stage = stageMod.createStage(canvas);
  map = mapMod.buildMap(); world = new World(map.solids);
  stage.setMap(map, bake, font);
  progress(0.7); await pauseFor(0);

  // Mein Ohr für hit muss vor dem der Regeln hängen, dann weiß die Anzeige beim Schaden schon, ob es der Kopf war
  hud = createHud(); listen();
  game = createGame({ map, world, bus, weapons: logic });
  Object.assign(game.rules, { respawn: 2, protect: 0, regenWait: 2.2, regen: 34 });
  game.authority = (f, h) => h.from !== h.to || f.hp > h.dmg; // an der eigenen Rakete stirbt hier niemand
  const any = game.spawnPoint;
  game.spawnPoint = (f) => f.home ?? any(f);
  me = game.add({ id: 'me', name: 'Du', kind: 'me', home: START, doll: { helm: WEISS } });
  PUPPEN.forEach((p, i) => game.add({ id: 'p' + i, name: p.name, kind: 'bot', home: { x: p.ort[0], y: p.ort[1] + 0.05, z: p.ort[2], yaw: 0 }, doll: newBrain(p) }));
  game.restart(0);

  cam = viewMod.createView(stage);
  view = gear.createWeaponView({ scene: stage.scene, camera: stage.camera, bus, me: () => me, world, map, moves: true });
  const muffled = (x, y, z) => { const c = stage.camera.position; return !world.sees(c.x, c.y, c.z, x, y, z); };
  try { sound = gear.createSound({ bus, me: () => me, occluded: muffled }); } catch (e) { oops('Ton', e); sound = {}; }
  // Aus dem Hauptcode kommen nur Sprungplatten, Wasser und der Ring beim Einstieg. Staub, Kette und Fahrtwind hat das Waffenmodul selbst.
  const nobody = { fighters: [], byId: game.byId };
  fx = fxMod.createFx({ scene: stage.scene, camera: stage.camera, G: () => nobody, bus: { on: (type, fn) => { if (type !== 'move') bus.on(type, fn); } } });
  stage.scene.children.at(-1).traverse((o) => { if (o.isInstancedMesh) o.instanceMatrix.array.fill(0); }); // sonst liegen alle unbenutzten Staubkugeln schwarz im Nullpunkt
  fx.setMap(map);
  dolls = createDolls(kit, gear);
  progress(0.9); await pauseFor(0);

  setQuality(); buildPause(); sound.setVolume?.(settings.volume);
  setMode('start');
  advance(1 / 60);
  globalThis.R = { // für Tests: spielt auch ohne Mausfang
    me, game, view, sound, input, stage, bus, dolls, hud, settings, stats, advance, pause, blind: false,
    start() { input.soft = true; begin(); }, resume() { input.soft = true; resume(); }, get mode() { return mode; },
  };
  if (!hand) requestAnimationFrame((t) => { last = t; frame(t); });
  if (eager) begin(); else say('Losballern');
}

/* ------------------------------------------------------------------ Ablauf */
function setMode(m) {
  mode = m; document.body.className = m;
  input.active = m === 'spiel';
  if (m !== 'spiel') input.clear();
}
// Bis der Browser die Maus fängt (oder falls er nicht will), reicht die Bewegung im Fenster. Am Rand dreht man dann weiter.
let edge = 0, told = false;
async function grab() {
  input.active = true; input.soft = true;
  try { sound?.unlock?.(); } catch (e) { oops('Ton', e); }
  if (await input.lock() || told || mode !== 'spiel' || !input.soft) return;
  told = true; hud.toast('Die Maus lässt sich hier nicht fangen. Am Fensterrand drehst du weiter.');
}
addEventListener('mousemove', (e) => { edge = e.clientX < 30 ? 1 : e.clientX > innerWidth - 30 ? -1 : 0; });

function begin() {
  if (mode === 'spiel') return;
  try { sound.unlock?.(); } catch (e) { oops('Ton', e); }
  beep('start');
  setMode('spiel');
  $('start').classList.add('weg'); setTimeout(() => { $('start').hidden = true; }, 480);
  document.activeElement?.blur();
  for (const f of game.fighters) if (f !== me && !f.alive) game.spawn(f);
  me.slot = 0; respawn(); Object.assign(stats, { shots: 0, hits: 0, kills: 0, top: 0 });
  view.fx?.P?.clear();
}
function respawn() {
  game.spawn(me);
  me.yaw = input.yaw = lastYaw = 0; me.pitch = input.pitch = lastPitch = 0;
  me.protect = game.time + 1;
  cam.reset(); hud.reset();
}
function pause() {
  if (mode !== 'spiel') return;
  setMode('pause'); input.unlock();
  $('start').hidden = true; $('pause').hidden = false; showStats(); $('pause').focus({ preventScroll: true });
}
function resume() {
  if (mode !== 'pause') return;
  $('pause').hidden = true; document.activeElement?.blur(); hush();
  setMode('spiel');
}
addEventListener('blur', () => pause());
addEventListener('mousedown', () => { if (mode === 'spiel' && !input.locked) grab(); });

/* ------------------------------------------------------------ Puppen steuern */
function newBrain(p) {
  return { ...p, at: 1, side: 1, lost: 0, wait: rand(0.5, 1.6), face: Math.atan2(p.ort[0] - START.x, p.ort[2] - START.z),
    inp: { f: 0, r: 0, yaw: 0, pitch: 0, jump: false, jumpTap: false, slide: false, hook: false, hookTap: false, fire: false, fireTap: false, ads: false, reload: false, slot: p.gun ?? -1 } };
}
function think(f, dt) {
  const D = f.doll, s = f.s, h = f.home, i = D.inp, dx = h.x - s.x, dz = h.z - s.z, off = Math.hypot(dx, dz);
  let wx = 0, wz = 0, yaw = D.face;
  i.fire = i.fireTap = i.ads = false; i.pitch = 0; i.jump = !!D.hop || D.was === 'springt';
  if (D.was === 'rennt') {
    const n = RUNDE.length, w = RUNDE[D.at], a = w[0] - s.x, b = w[1] - s.z, d = Math.hypot(a, b) || 1;
    if (d < 1.3) D.at = (D.at + (D.back ? n - 1 : 1)) % n;
    wx = a / d; wz = b / d; yaw = Math.atan2(-wx, -wz);
    D.lost = speedOf(s) < 1.5 ? D.lost + dt : 0;
  } else {
    if (D.breit) { // zwischen zwei Punkten hin und her
      if (s.x > h.x + D.breit) D.side = -1; else if (s.x < h.x - D.breit) D.side = 1;
      wx = D.side * (D.was === 'springt' ? 0.35 : 1); wz = clamp(dz, -0.5, 0.5);
    } else if (off > 0.35) { const k = Math.min(0.6, off) / off; wx = dx * k; wz = dz * k; } // weggeschubst: zurücklaufen
    D.lost = Math.abs(s.y - h.y) > (D.was === 'springt' ? 2.4 : 1) || off > 9 ? D.lost + dt : 0;
  }
  if (D.lost > 1.6) { D.lost = 0; game.spawn(f); return i; }

  D.armed = D.gun !== undefined && angry && mode === 'spiel';
  if (D.armed && me.alive) {
    const ax = me.s.x - s.x, ay = me.s.y + me.s.h * 0.62 - (s.y + M.eye), az = me.s.z - s.z, d = Math.hypot(ax, az) || 1;
    yaw = Math.atan2(-ax, -az); i.pitch = Math.atan2(ay, d); i.ads = true;
    D.wait -= dt;
    if (D.wait < 0) {
      // Meist knapp am Ohr vorbei, damit es zischt. Der Lotse trifft nie, das wäre sofort tödlich.
      D.wait = rand(1, 2.4);
      if (world.sees(s.x, s.y + M.eye, s.z, me.s.x, me.s.y + 1.3, me.s.z)) {
        if (D.gun === 2 || rand() > 0.16) { yaw += (rand() < 0.5 ? -1 : 1) * rand(0.65, 1.3) / d; i.pitch += rand(-0.1, 0.7) / d; }
        i.fire = i.fireTap = true;
      }
    }
  }
  const sy = Math.sin(yaw), cy = Math.cos(yaw);
  i.yaw = yaw; i.f = -(sy * wx + cy * wz); i.r = cy * wx - sy * wz;
  return i;
}

/* ------------------------------------------------------------------ Vorspiel */
// Hinter dem Startbild spielt sich der Stand selbst. Nebenbei sind danach alle Effekte schon einmal gezeichnet, nichts ruckelt beim ersten Schuss.
const demo = { goal: null, wait: 0, slot: 0, left: 5, inp: { f: 0, r: 0, yaw: 0, pitch: 0, jump: false, jumpTap: false, slide: false, hook: false, hookTap: false, fire: false, fireTap: false, ads: false, reload: false, slot: -1 } };
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const inView = (f, max) => { const a = Math.atan2(f.s.x - me.s.x, me.s.z - f.s.z); return f.alive && f.s.y < 4 && a > -0.06 && a < max; };
function autopilot(dt) {
  const i = demo.inp, s = me.s;
  i.fire = i.fireTap = false; i.slot = -1;
  if (calm.matches) return i;
  demo.left -= dt; demo.wait -= dt;
  if (demo.left < 0) { demo.left = 4.5; demo.slot = (demo.slot + 1) % 4; i.slot = demo.slot; demo.wait = 0.8; }
  // Nur Ziele nahe der Mitte: Der Blick bleibt ruhig und das Logo am Kran neben dem Titel frei
  if (!demo.goal || !inView(demo.goal, 0.24)) demo.goal = game.fighters.find((f) => f !== me && inView(f, 0.2) && rand() < 0.3) ?? null;
  const g = demo.goal;
  if (!g) return i;
  const dx = g.s.x + g.s.vx * 0.05 - s.x, dy = g.s.y + 1.15 - (s.y + M.eye), dz = g.s.z - s.z;
  const ey = wrap(Math.atan2(-dx, -dz) - input.yaw), ep = Math.atan2(dy, Math.hypot(dx, dz)) - input.pitch, k = 1 - Math.exp(-5 * dt);
  input.yaw += clamp(ey * k, -1.4 * dt, 1.4 * dt); input.pitch += clamp(ep * k, -1.4 * dt, 1.4 * dt);
  if (demo.wait < 0 && Math.hypot(ey, ep) < 0.035) { i.fire = i.fireTap = true; if (demo.slot) demo.wait = 0.9; }
  i.yaw = input.yaw; i.pitch = input.pitch;
  return i;
}

/* ------------------------------------------------------------- Zeit und Bild */
function ticks(dt) {
  acc += dt;
  const n = Math.min(Math.floor(acc / M.tick), 16);
  if (n === 16) acc = n * M.tick; // Rechner kommt nicht nach: lieber kurz langsamer als springen
  for (let i = 1; i <= n; i++) {
    for (const f of game.fighters) if (f !== me) inputs.set(f.id, think(f, M.tick));
    let inp;
    if (mode === 'spiel') {
      inp = input.take(me.slot);
      // Drehung über die Ticks eines Bildes verteilen, dann fühlt sich Air-Strafen bei 60 Bildern an wie bei 240
      if (!inp.fireTap) { inp.yaw = lastYaw + wrap(inp.yaw - lastYaw) * (i / n); inp.pitch = lerp(lastPitch, inp.pitch, i / n); }
      if (!me.alive && game.time - me.deadT > 1.6) respawn();
    } else inp = autopilot(M.tick);
    inputs.set('me', inp);
    game.tick(M.tick, inputs);
    acc -= M.tick;
  }
  if (n) { lastYaw = input.yaw; lastPitch = input.pitch; }
  game.smooth(clamp(acc / M.tick, 0, 1));
}

function advance(dt) {
  const play = mode === 'spiel', { camera } = stage;
  if (play && input.soft && !hand) input.yaw += edge * 2.6 * dt;
  if (mode !== 'pause') ticks(dt); else dt = 0;
  input.zoom = lerp(1, view.zoom, 0.9);
  cam.update(dt, me, input.yaw, input.pitch, { fov: settings.fov, zoom: view.zoom, kick: view.viewKick });
  camera.rotation.z += view.viewKick.roll ?? 0;
  if (!me.alive) { // zurückfahren, damit man die eigenen Einzelteile fliegen sieht
    const k = 1 - Math.exp(-9 * (game.time - me.deadT)), c = camera.position, x = Math.sin(input.yaw) * 0.94, z = Math.cos(input.yaw) * 0.94;
    const d = k * Math.max(0, Math.min(4.6, world.ray(c.x, c.y, c.z, x, 0.34, z, 5).t - 0.3));
    c.x += x * d; c.y += 0.34 * d; c.z += z * d; camera.rotation.x -= 0.3 * k;
  }
  camera.updateMatrixWorld();
  stats.top = Math.max(stats.top, play ? speedOf(me.s) : 0);
  dolls.update(dt, game.fighters, 'me', camera);
  try { view.update(dt, me, game.fighters); } catch (e) { oops('Waffen', e); }
  fx.update(dt, null, false);
  try {
    sound.listener?.(camera.position.x, camera.position.y, camera.position.z, camera.rotation.y, camera.rotation.x);
    if (mode === 'pause') sound.update?.(dt, null, []); else sound.update?.(dt, me, game.fighters); // ohne Kämpfer verstummen Wind und Rutschen
  } catch (e) { oops('Ton', e); }
  hud.update(dt);
  if (globalThis.R?.blind) return; // Tests rechnen ohne zu zeichnen
  stage.render(dt);
  try { view.render(stage.renderer); } catch (e) { oops('Hand', e); }
}

let idle = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const raw = (now - last) / 1000;
  last = now;
  if (mode === 'pause') { // steht eh alles, nur das Klangbrett leuchtet
    if ((idle += raw) < 0.15) return;
    lightUp();
  }
  idle = 0;
  watch(raw);
  advance(clamp(raw, 0, 0.1));
}

/* ------------------------------------------------------------------- Grafik */
const LEVELS = ['hoch', 'mittel', 'niedrig', 'sparsam'];
let level = 'mittel', slowT = 0, slowN = 0;
function setQuality() {
  level = settings.quality === 'auto' ? 'mittel' : settings.quality;
  slowT = -1.5; slowN = 0; // die ersten Bilder nach dem Umstellen zählen nicht
  stage.setQuality(level);
}
// Nur ein schlechter Schnitt über drei Sekunden zählt, einzelne Ruckler nicht.
function watch(raw) {
  if (settings.quality !== 'auto' || mode === 'pause' || raw > 0.4) return;
  slowT += raw;
  if (slowT < raw) return;
  slowN++;
  if (slowT < 3) return;
  const ms = slowT / slowN * 1000, next = LEVELS[LEVELS.indexOf(level) + 1];
  slowT = slowN = 0;
  if (ms < 23 || !next) return;
  level = next; stage.setQuality(level); slowT = -1.5;
  hud.toast(`Grafik auf ${level} gestellt, läuft flüssiger`);
}

/* -------------------------------------------------------------- Ereignisse */
let lastHit = null, blast = null;
function listen() {
  bus.on('hit', (e) => { lastHit = e; });
  bus.on('boom', (e) => {
    blast = e;
    const c = stage.camera.position, k = 1 - Math.hypot(e.x - c.x, e.y - c.y, e.z - c.z) / 24;
    if (k > 0) cam.shake(k * 0.75);
  });
  bus.on('move', (e) => {
    if (e.id !== 'me') return;
    if (e.what === 'land') cam.land(e.v);
    if (e.what === 'jump' || e.what === 'perfect' || e.what === 'walljump') cam.jump();
  });
  bus.on('shot', (e) => { if (e.id === 'me') { stats.shots++; hud.shot(); } });
  bus.on('switch', (e) => { if (e.id === 'me' && mode === 'spiel') hud.weapon(e.slot); });
  bus.on('hurt', (e) => {
    if (e.to !== 'me') { dolls.flash(e.to); if (e.from === 'me') { stats.hits++; hud.damage(e, lastHit?.head, e.hp <= 0); } return; }
    cam.shake(clamp(e.dmg / 120, 0.1, 0.5));
    hud.hurt(e.dmg, e.from === 'me' ? null : game.byId.get(e.from));
  });
  bus.on('kill', (e) => {
    const f = game.byId.get(e.to), by = game.byId.get(e.from), c = e.slot === 3 && blast ? blast : (by ?? f).s;
    const dx = f.s.x - c.x, dz = f.s.z - c.z, l = Math.hypot(dx, dz) || 1;
    dolls.die(e.to, { dx: dx / l, dz: dz / l, power: e.slot === 3 ? 1.7 : e.slot === 2 ? 1.35 : 1, head: e.head });
    if (e.to === 'me') { if (by) hud.message(by.name, `hat dich ${ERLEDIGT[e.slot]}`); else hud.message('Platsch', ''); }
    if (e.from !== 'me' || mode !== 'spiel') return;
    stats.kills++;
    hud.message(f.name, ERLEDIGT[e.slot], e.tags.filter((t) => t !== 'melee' && t !== 'revenge').map((t) => TAGS[t][0]).join(', '));
  });
}

/* ------------------------------------------------------------------ Anzeige */
function createHud() {
  const cross = [...$('kreuz').children], mark = $('marke'), numbers = [], lines = [], v = new T.Vector3();
  const gun = $('waffe'), at = (s) => gun.querySelector(s);
  const el = {
    gun, name: at('h2'), num: at('.zahl'), ammo: at('.zahl b'), mag: at('.zahl small'), bar: at('.magazin'), fill: at('.magazin i'), slots: at('ol'),
    speed: $('tempo').firstElementChild, hp: $('leben'), hpNum: $('leben').firstElementChild, hpFill: $('leben').querySelector('i'),
  };
  for (let i = 0; i < 18; i++) { const e = document.createElement('span'); $('zahlen').append(e); numbers.push({ e, t: 9, x: 0, y: 0, z: 0, dx: 0 }); }
  for (let i = 0; i < 4; i++) { const e = document.createElement('p'); e.innerHTML = '<b></b> <span></span><em></em>'; $('meldungen').append(e); lines.push({ e, t: 9 }); }
  for (const W of WEAPONS) { const e = document.createElement('li'); e.textContent = W.slot + 1; el.slots.append(e); }
  const FAN = [-30, 26, -58, 54, 0, -44, 42];
  const S = { hit: 9, kill: false, head: false, red: 0, bump: 0, tip: 9, toast: 9, gap: -1, slot: -1, at: 0, line: 0, hp: 0, seen: new Set() };
  // Text und Stil nur anfassen, wenn sich wirklich etwas ändert
  const text = (e, t) => { if (e.shown !== t) { e.shown = t; e.textContent = t; } };
  const style = (e, k, t) => { const c = e.css ??= {}; if (c[k] !== t) { c[k] = t; e.style[k] = t; } };
  const full = (e, k) => { k = k.toFixed(3); if (e.full !== k) { e.full = k; e.style.setProperty('--voll', k); } };

  return {
    shot() { S.bump = 1; },
    reset() { S.red = 0; S.hit = 9; for (const n of [...numbers, ...lines]) n.t = 9; S.slot = -1; },
    angry(on) { $('feind').classList.toggle('an', on); text($('feind').lastElementChild, on ? 'Puppen schießen zurück!' : 'Puppen schießen zurück'); },
    toast(t) { text($('toast'), t); S.toast = 0; },
    weapon(slot) { if (S.seen.has(slot)) { S.tip = 9; return; } S.seen.add(slot); text($('tipp'), WEAPONS[slot].text); S.tip = 0; },
    message(name, what, extra = '') {
      const l = lines[S.line = (S.line + 1) % lines.length], [b, s, em] = l.e.children;
      b.textContent = name; s.textContent = what; em.textContent = extra; l.t = 0;
      S.tip = Math.max(S.tip, 3.9); // die Meldung geht vor
      for (const o of lines) o.row = o === l ? 0 : (o.row ?? 0) + 1;
    },
    damage(e, head, kill) {
      const n = numbers[S.at = (S.at + 1) % numbers.length];
      Object.assign(n, { t: 0, x: e.x, y: e.y + 0.25, z: e.z, dx: FAN[S.at % FAN.length] });
      n.e.textContent = e.dmg; n.e.className = kill ? 'kill' : head ? 'kopf' : '';
      S.hit = 0; S.kill = kill; S.head = head;
      mark.className = kill ? 'kill' : head ? 'kopf' : '';
    },
    hurt(dmg, from) {
      S.red = Math.min(1, S.red + 0.35 + dmg / 60);
      let x = 0, y = 0;
      if (from) { // der Rand ist dort am rötesten, wo der Schuss herkam
        const dx = from.s.x - me.s.x, dz = from.s.z - me.s.z, l = Math.hypot(dx, dz) || 1, sy = Math.sin(input.yaw), cy = Math.cos(input.yaw);
        x = (cy * dx - sy * dz) / l; y = (sy * dx + cy * dz) / l;
      }
      $('rand').style.setProperty('--x', x.toFixed(2)); $('rand').style.setProperty('--y', y.toFixed(2));
    },
    update(dt) {
      const { camera } = stage, H = hudInfo(me, game.time), w = innerWidth, h = innerHeight;
      S.red = damp(S.red, 0, 3.2, dt);
      if (S.alive !== me.alive) { S.alive = me.alive; $('hud').classList.toggle('tot', !me.alive); }
      style($('rand'), 'opacity', mode === 'start' ? '0' : S.red.toFixed(2));
      if (mode === 'start') return;

      // Fadenkreuz: Abstand = echte Streuung
      const gap = Math.round(Math.max(3, Math.tan(H.spread) / Math.tan(camera.fov * Math.PI / 360) * h / 2) * 2) / 2 + 2, on = me.alive ? 1 - clamp((me.ads ?? 0) * 2.2 - 0.6, 0, 1) : 0;
      if (gap !== S.gap) { S.gap = gap; [`0,${-gap}px`, `0,${gap}px`, `${-gap}px,0`, `${gap}px,0`].forEach((p, i) => { cross[i].style.transform = `translate(${p})`; }); }
      style($('kreuz'), 'opacity', on.toFixed(2));

      // Hitmarker: springt auf und schnappt zu
      S.hit += dt;
      const life = S.kill ? 0.42 : 0.24, k = clamp(S.hit / life, 0, 1);
      style(mark, 'opacity', k < 1 ? (1 - k * k).toFixed(2) : '0');
      if (k < 1) mark.style.transform = `scale(${(S.kill ? 1.35 : S.head ? 1.15 : 1) * (1 + 0.55 * Math.exp(-S.hit * 26))})`;

      for (const n of numbers) {
        if (n.t > 0.85) { style(n.e, 'opacity', '0'); continue; }
        n.t += dt;
        v.set(n.x, n.y, n.z).project(camera);
        const q = n.t / 0.85, pop = 1 + 0.7 * Math.exp(-n.t * 24);
        n.e.style.transform = `translate(${((v.x + 1) / 2 * w + n.dx * Math.min(1, q * 2)).toFixed(1)}px,${((1 - v.y) / 2 * h - 34 - 44 * (1 - (1 - q) ** 3)).toFixed(1)}px) translate(-50%,-50%) scale(${pop.toFixed(3)})`;
        style(n.e, 'opacity', v.z > 1 ? '0' : clamp((1 - q) * 3, 0, 1).toFixed(2));
      }
      for (const l of lines) {
        if (l.t > 2.2) { style(l.e, 'opacity', '0'); continue; }
        l.t += dt;
        l.y = damp(l.y ?? 0, l.row * 2.3, 16, dt); if (l.t <= dt) l.y = 0;
        l.e.style.transform = `translate(-50%,${l.y.toFixed(2)}em) scale(${(1 + 0.22 * Math.exp(-l.t * 20)).toFixed(3)})`;
        style(l.e, 'opacity', (clamp((2.2 - l.t) * 3, 0, 1) * (l.row > 2 ? 0 : 1)).toFixed(2));
      }

      // Waffe und Munition
      if (S.slot !== H.slot) {
        S.slot = H.slot;
        text(el.name, H.name);
        el.bar.style.setProperty('--n', H.mag ?? 1); style(el.bar, 'visibility', H.mag ? '' : 'hidden');
        H.slots.forEach((s, i) => el.slots.children[i].classList.toggle('da', i === H.slot));
      }
      H.slots.forEach((s, i) => { const e = el.slots.children[i], c = s.ammo === 0; if (e.empty !== c) { e.empty = c; e.classList.toggle('leer', c); } });
      text(el.ammo, H.ammo ?? ''); text(el.mag, H.mag ? `/ ${H.mag}` : '');
      const low = H.mag !== null && H.ammo <= Math.ceil(H.mag * 0.2), cls = (low ? 'knapp ' : '') + (H.reloading ? 'laedt' : '');
      if (el.gun.className !== cls) el.gun.className = cls;
      S.bump = damp(S.bump, 0, 18, dt);
      style(el.num, 'transform', `scale(${(1 + S.bump * 0.1).toFixed(3)})`);
      if (H.mag) full(el.fill, H.reloading ? H.load : H.ammo / H.mag);
      S.tip += dt; style($('tipp'), 'opacity', clamp((4.2 - S.tip) * 3, 0, 1).toFixed(2));
      S.toast += dt; style($('toast'), 'opacity', clamp((3.5 - S.toast) * 3, 0, 1).toFixed(2));

      const speed = speedOf(me.s);
      text(el.speed, Math.round(speed * 3.6));
      style(el.speed, 'transform', `scale(${(1 + clamp((speed - 10) / 25, 0, 1) * 0.45).toFixed(2)})`);
      text(el.hpNum, Math.ceil(me.hp)); full(el.hpFill, me.hp / 100);
      S.hp = damp(S.hp, me.hp < 100 ? 1 : 0, me.hp < 100 ? 20 : 2, dt); style(el.hp, 'opacity', S.hp.toFixed(2));
    },
  };
}

/* ------------------------------------------------------------- Puppen zeichnen */
// Hafenpuppen aus Klötzen. Gleiche Aufrufe wie das Figuren-Modul (update, die), damit man sie später einfach austauscht.
function createDolls({ Part, PAL }, { worldModel }) {
  const N = PUPPEN.length + 1, HAUT = PAL.skin, HOSE = 0x26425e, HEMD = 0x2f86b4, WESTE = 0xd9f20b, BAND = 0xffffff;
  const shape = (fn) => { const p = new Part(); fn(p); const g = p.geometry(); g.deleteAttribute('aSurf'); return g; };
  const mat = new T.MeshLambertMaterial({ vertexColors: true });
  const mesh = (geo, n) => {
    const m = new T.InstancedMesh(geo, mat, n);
    m.instanceColor = new T.InstancedBufferAttribute(new Float32Array(n * 3).fill(1), 3);
    m.castShadow = m.receiveShadow = true; m.frustumCulled = false;
    stage.scene.add(m);
    return m;
  };
  // Maße passen zu js/hit.js: Kopfkugel um 1,62 m, Körper 0,74 breit und 1,44 hoch
  const leg = mesh(shape((p) => p.box(0.25, 0.44, 0.21, { y: -0.22, col: HOSE, b: 0.02 }).box(0.262, 0.06, 0.222, { y: -0.34, col: BAND, b: 0.006 })
    .box(0.24, 0.12, 0.2, { y: -0.47, col: PAL.dark, b: 0.02 }).box(0.33, 0.14, 0.22, { f: 0.035, y: -0.59, col: PAL.dark, b: 0.03 })), N * 2);
  const torso = mesh(shape((p) => {
    p.box(0.28, 0.17, 0.44, { y: 0.05, col: HOSE, b: 0.025 }).box(0.30, 0.055, 0.46, { y: 0.145, col: PAL.dark, b: 0.008 }).box(0.02, 0.05, 0.08, { f: 0.152, y: 0.145, col: PAL.brass, b: 0.005 });
    p.box(0.32, 0.53, 0.47, { y: 0.44, col: WESTE, b: 0.045 }).box(0.02, 0.44, 0.07, { f: 0.156, y: 0.45, col: HEMD, b: 0.004 });
    for (const y of [0.29, 0.44]) p.box(0.336, 0.055, 0.486, { y, col: BAND, b: 0.006 });
    for (const x of [-0.13, 0.13]) p.box(0.336, 0.2, 0.055, { y: 0.56, x, col: BAND, b: 0.006 });
    p.tubeY(0.08, 0.085, { y: 0.72, n: 8, col: HAUT });
  }), N);
  const arm = mesh(shape((p) => p.box(0.17, 0.3, 0.145, { y: -0.12, col: HEMD, b: 0.03 }).box(0.14, 0.2, 0.12, { y: -0.34, col: HEMD, b: 0.02 }).box(0.15, 0.14, 0.13, { y: -0.48, col: GELB, b: 0.03 })), N * 2);
  const head = mesh(shape((p) => {
    p.box(0.29, 0.29, 0.3, { y: 0.16, col: HAUT, b: 0.05, edge: 1.1 }).box(0.05, 0.06, 0.05, { f: 0.155, y: 0.14, col: HAUT, b: 0.012 });
    for (const x of [-0.07, 0.07]) p.box(0.012, 0.055, 0.04, { f: 0.147, y: 0.195, x, col: PAL.black, b: 0.003 });
    for (const x of [-0.045, 0.045]) p.box(0.04, 0.05, 0.1, { f: 0.152, y: 0.088, x, roll: x > 0 ? -14 : 14, col: 0x6b3f22, b: 0.012 });
  }), N);
  const helm = mesh(shape((p) => {
    p.at({ y: 0.27, pitch: 90 }, () => p.lathe([[0, 0.215], [0.03, 0.225], [0.045, 0.2], [0.12, 0.195], [0.18, 0.15], [0.215, 0.07]], { n: 10, col: 0xffffff }));
    p.box(0.12, 0.022, 0.27, { f: 0.215, y: 0.285, col: 0xffffff, b: 0.006 }).box(0.3, 0.035, 0.055, { y: 0.475, col: 0xffffff, b: 0.01 });
  }), N);
  const guns = [0, 2].map((slot) => ({ slot, info: worldModel(slot), mesh: mesh(worldModel(slot).geometry, N) }));

  // Teile, die beim Zerplatzen fliegen: Netz, Platz pro Puppe, Schwerpunkt im Teil, halbe Dicke
  const BITS = [[torso, 1, 0, 0.36, 0.16], [head, 1, 0, 0.16, 0.14], [helm, 1, 0, 0.36, 0.09], [arm, 2, 0, -0.24, 0.07], [arm, 2, 1, -0.24, 0.07], [leg, 2, 0, -0.32, 0.1], [leg, 2, 1, -0.32, 0.1]];
  const all = new Map(), root = new T.Matrix4(), up = new T.Matrix4(), out = new T.Matrix4(), m = new T.Matrix4();
  const q = new T.Quaternion(), q2 = new T.Quaternion(), e = new T.Euler(0, 0, 0, 'YXZ'), p = new T.Vector3(), sc = new T.Vector3(), axis = new T.Vector3(), col = new T.Color();
  const put = (base, x, y, z, rx = 0, ry = 0, rz = 0) => out.multiplyMatrices(base, m.compose(p.set(x, y, z), q.setFromEuler(e.set(rx, ry, rz)), sc.set(1, 1, 1)));
  const make = (f) => {
    const d = { n: all.size, walk: 0, pop: 0, flash: 0, flinch: 0, aim: 0, dead: 9, was: false, bits: BITS.map(() => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, q: new T.Quaternion(), ax: 0, ay: 1, az: 0, w: 0, floor: 0 })) };
    all.set(f.id, d); scatter(d, 0);
    f.muzzle = { x: 0, y: 0, z: 0 };
    return d;
  };

  function pose(f, d, dt) {
    const v = f.view, sy = Math.sin(f.yaw), cy = Math.cos(f.yaw), go = -(v.vx * sy + v.vz * cy), side = v.vx * cy - v.vz * sy, speed = Math.hypot(go, side), air = !f.s.ground;
    d.pop = Math.min(1, d.pop + dt / 0.3); d.flinch = damp(d.flinch, 0, 9, dt); d.aim = damp(d.aim, f.doll.armed ? 1 : 0, 10, dt);
    if (!air) d.walk += speed * dt * 1.75;
    const c = d.pop - 1, size = 1 + 2.7 * c * c * c + 1.7 * c * c, k = Math.min(1, speed / 6), swing = Math.sin(d.walk) * 0.8 * k, a = speed ? go / speed : 1, b = speed ? side / speed : 0;
    const idle = Math.sin(f.s.time * 2.1 + d.n * 1.7) * 0.03;
    root.compose(p.set(v.x, v.y + (air ? 0 : Math.abs(Math.cos(d.walk)) * 0.05 * k), v.z), q.setFromEuler(e.set(0, f.yaw, 0)), sc.set(size, size, size));
    up.copy(put(root, 0, 0.66, 0, -go * 0.02 + d.flinch * 0.4, 0, -side * 0.018 + idle));
    torso.setMatrixAt(d.n, up);
    put(up, 0, 0.72, 0, f.pitch * 0.6 - d.flinch * 0.3, idle * 3, 0);
    head.setMatrixAt(d.n, out); helm.setMatrixAt(d.n, out);
    for (let i = 0; i < 2; i++) {
      const s = i ? 1 : -1, w = i ? swing : -swing;
      if (air) put(root, s * 0.12, 0.66, 0, i ? 0.75 : -0.35, 0, s * 0.08); else put(root, s * 0.12, 0.66, 0, w * a, 0, w * b);
      leg.setMatrixAt(d.n * 2 + i, out);
      const free = 1 - d.aim;
      put(up, s * 0.3, 0.63, 0, (air ? 0.5 : -w * 1.1) * free + d.aim * (1.5 + f.pitch) + d.flinch * 0.8 * free, d.aim * (i ? 0.32 : -0.5), s * (0.1 + (air ? 1 : 0) + d.flinch * 0.6) * free);
      arm.setMatrixAt(d.n * 2 + i, out);
    }
    for (const g of guns) {
      const on = d.aim > 0.02 && f.doll.gun === g.slot, z = on ? d.aim : 0;
      put(up, 0.1, 0.62, -0.42 * d.aim, f.pitch);
      if (on) { p.set(...g.info.muzzle).applyMatrix4(out); f.muzzle.x = p.x; f.muzzle.y = p.y; f.muzzle.z = p.z; }
      g.mesh.setMatrixAt(d.n, out.scale(sc.set(z, z, z)));
    }
  }

  function scatter(d, dt) {
    d.dead += dt;
    const size = clamp((1.95 - d.dead) / 0.3, 0, 1);
    BITS.forEach(([net, per, k, mid, r], i) => {
      const b = d.bits[i];
      b.vy -= 19 * dt;
      b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
      if (b.y < b.floor + r) { // von der Kiste gefallen? Dann liegt der Boden tiefer.
        const R = world.ray(b.x, b.y + 0.6, b.z, 0, -1, 0, 30), y = R.brush ? b.y + 0.6 - R.t : -9;
        if (y < b.floor - 0.05) b.floor = y;
        else { b.floor = y; b.y = y + r; b.vy = Math.abs(b.vy) * 0.38; b.vx *= 0.6; b.vz *= 0.6; b.w *= 0.55; }
      }
      b.q.premultiply(q2.setFromAxisAngle(axis.set(b.ax, b.ay, b.az), b.w * dt));
      out.compose(p.set(b.x, b.y, b.z), b.q, sc.set(size, size, size)).multiply(m.makeTranslation(0, -mid, 0));
      net.setMatrixAt(d.n * per + k, out);
    });
    for (const g of guns) g.mesh.setMatrixAt(d.n, m.makeScale(0, 0, 0));
  }

  return {
    update(dt, fighters) {
      for (const f of fighters) {
        const d = all.get(f.id) ?? make(f);
        if (f.alive && f !== me) { if (!d.was) d.pop = 0; pose(f, d, dt); } else if (d.dead < 2) scatter(d, dt); // mich sieht man nur in Einzelteilen
        d.was = f.alive;
        // Treffer: kurz weiß aufblitzen
        d.flash = Math.max(0, d.flash - dt / 0.11);
        const w = 1 + d.flash * 5;
        for (const [net, per, k] of BITS) if (net !== helm) net.setColorAt(d.n * per + k, col.setRGB(w, w, w));
        helm.setColorAt(d.n, col.setHex(f.doll.helm).multiplyScalar(w));
      }
      for (const n of [torso, head, helm, arm, leg, ...guns.map((g) => g.mesh)]) { n.instanceMatrix.needsUpdate = true; n.instanceColor.needsUpdate = true; }
    },
    flash(id) { const d = all.get(id); if (d) d.flash = d.flinch = 1; },
    die(id, { dx = 0, dz = 0, power = 1, head: popped = false } = {}) {
      const d = all.get(id), f = game.byId.get(id);
      if (!d) return;
      if (f === me) { d.pop = 1; pose(f, d, 0); }
      d.dead = 0; d.flash = 1;
      BITS.forEach(([net, per, k, mid], i) => {
        const b = d.bits[i];
        net.getMatrixAt(d.n * per + k, out);
        out.decompose(p, b.q, sc); p.set(0, mid, 0).applyMatrix4(out);
        const kick = rand(2, 5) * power, up = rand(2.5, 6) * power * (i === 2 ? (popped ? 1.9 : 1.3) : 1);
        Object.assign(b, { x: p.x, y: p.y, z: p.z, vx: f.s.vx * 0.4 + dx * kick + rand(-2.2, 2.2), vy: up, vz: f.s.vz * 0.4 + dz * kick + rand(-2.2, 2.2), w: rand(5, 14), floor: f.s.y });
        axis.set(rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize(); b.ax = axis.x; b.ay = axis.y; b.az = axis.z;
      });
    },
  };
}

/* -------------------------------------------------------- Pause und Klangbrett */
// Gruppen: Titel, Farbe des Containers, Schriftfarbe, Anfänge der Klangnamen
const GRUPPEN = [
  ['Niethammer', '#f4a81d', '#1a1f24', 'ar'], ['Kutter', '#c8401f', '', 'shotgun'], ['Lotse', '#eef0ea', '#1d4f86', 'sniper scope'], ['Silvester', '#7b3b5f', '', 'rocket boom'],
  ['Rohrzange', '#a33a22', '', 'melee'], ['Alle Waffen', '#4a565f', '', 'gun casing'], ['Treffer', '#1b827c', '', 'hit hurt die impact ricochet whizz'],
  ['Laufen und Springen', '#2467a8', '', 'step jump perfect land slide walljump wallrun mantle pad wind'], ['Greifhaken', '#1b827c', '', 'hook'], ['Hafen', '#2467a8', '', 'amb splash spawn'], ['Menü', '#4a565f', '', 'ui match'],
];
const KLANG = {
  'ar.shot': 'Schuss', 'ar.far': 'Schuss von weitem', 'ar.out': 'Magazin raus', 'ar.in': 'Magazin rein', 'ar.bolt': 'Durchladen', 'ar.draw': 'Ziehen',
  'shotgun.shot': 'Schuss', 'shotgun.far': 'Schuss von weitem', 'shotgun.pump': 'Pumpen', 'shotgun.roll': 'Wegdrehen', 'shotgun.shell': 'Patrone rein', 'shotgun.rack': 'Durchladen', 'shotgun.draw': 'Ziehen',
  'sniper.shot': 'Schuss', 'sniper.far': 'Schuss von weitem', 'sniper.bolt': 'Repetieren', 'sniper.out': 'Magazin raus', 'sniper.in': 'Magazin rein', 'sniper.slam': 'Verschluss zu', 'sniper.draw': 'Ziehen', 'scope.in': 'Zielfernrohr',
  'rocket.shot': 'Abschuss', 'rocket.far': 'Abschuss von weitem', 'rocket.fly': 'Rakete fliegt', 'rocket.open': 'Aufklappen', 'rocket.in': 'Raketen rein', 'rocket.close': 'Zuklappen', 'rocket.draw': 'Ziehen', 'boom': 'Explosion', 'boom.far': 'Explosion von weitem',
  'melee.swing': 'Schwung', 'melee.body': 'Auf Puppe', 'melee.metal': 'Auf Metall', 'melee.stone': 'Auf Stein', 'melee.wood': 'Auf Holz', 'melee.draw': 'Ziehen',
  'gun.dry': 'Magazin leer', 'gun.ads': 'Anlegen', 'casing.brass': 'Hülse', 'casing.shell': 'Schrothülse',
  'hit.body': 'Körpertreffer', 'hit.head': 'Kopftreffer', 'hit.kill': 'Kill', 'hurt': 'Selbst getroffen', 'die': 'Selbst umgefallen', 'impact.stone': 'Einschlag Stein', 'impact.metal': 'Einschlag Metall', 'impact.wood': 'Einschlag Holz', 'impact.sand': 'Einschlag Sand', 'impact.body': 'Einschlag Puppe', 'ricochet': 'Querschläger', 'whizz': 'Kugel zischt vorbei',
  'step.stone': 'Schritt Stein', 'step.metal': 'Schritt Metall', 'step.wood': 'Schritt Holz', 'step.sand': 'Schritt Sand', 'jump': 'Sprung', 'perfect': 'Perfekter Hop', 'land.stone': 'Landen Stein', 'land.metal': 'Landen Metall', 'land.wood': 'Landen Holz', 'land.sand': 'Landen Sand', 'land.hard': 'Harte Landung',
  'slide.start': 'Slide', 'slide.stone': 'Slide Stein', 'slide.metal': 'Slide Metall', 'walljump': 'Walljump', 'wallrun.start': 'Wallrun', 'wallrun.loop': 'Wallrun läuft', 'mantle': 'Hochziehen', 'pad': 'Sprungplatte', 'wind.loop': 'Fahrtwind',
  'hook.fire': 'Abschuss', 'hook.hit': 'Sitzt', 'hook.loop': 'Seil zieht', 'hook.off': 'Loslassen', 'hook.miss': 'Daneben', 'hook.no': 'Lädt noch',
  'amb.harbour': 'Hafen', 'amb.gull': 'Möwe', 'amb.horn': 'Schiffshorn', 'amb.creak': 'Kran knarzt', 'splash': 'Platsch', 'spawn': 'Einstieg',
  'ui.hover': 'Drüber', 'ui.click': 'Klick', 'ui.back': 'Zurück', 'ui.start': 'Start', 'ui.count': 'Countdown', 'match.start': 'Runde los', 'match.end': 'Runde vorbei',
};

// Lange Klänge (Hafen, Wind, Horn) hören auf, sobald der nächste dran ist oder es weitergeht
const own = (v) => v.own && v.dur > 0;
function hush() {
  for (const v of [...sound.voices ?? []]) if (own(v) && v.dur > 2) { const t = v.src.context.currentTime; v.gain.setTargetAtTime(0, t, 0.03); v.src.stop(t + 0.15); }
}
const knobs = new Map();
function lightUp() {
  for (const [n, b] of knobs) b.classList.toggle('an', !!sound.voices?.some((v) => own(v) && v.name === n));
}
function buildPause() {
  const list = Object.keys(SOUNDS), used = new Set();
  for (const [title, back, ink, heads] of [...GRUPPEN, ['Sonstiges', '#4a565f', '', '']]) {
    const names = list.filter((n) => !used.has(n) && (!heads || heads.split(' ').includes(n.split('.')[0])));
    if (!names.length) continue;
    const box = document.createElement('section'), row = document.createElement('div');
    box.append(Object.assign(document.createElement('h3'), { textContent: title }), row);
    for (const n of names) {
      used.add(n);
      const b = Object.assign(document.createElement('button'), { type: 'button', textContent: KLANG[n] ?? n, title: n });
      b.style.setProperty('--k', back); if (ink) b.style.color = ink;
      b.addEventListener('click', () => {
        const stop = SOUNDS[n].loop && b.classList.contains('an');
        try { sound.unlock?.(); hush(); if (!stop) sound.play?.(n); } catch (e) { oops('Ton', e); }
        lightUp(); if (stop) b.classList.remove('an');
      });
      row.append(b); knobs.set(n, b);
    }
    $('klaenge').append(box);
  }

  const show = { sens: (v) => v.toFixed(2).replace('.', ','), fov: (v) => `${v}°`, volume: (v) => `${Math.round(v * 100)} %` };
  for (const key of ['sens', 'fov', 'volume']) {
    const e = $(key), paint = () => { $(key + '-wert').textContent = show[key](settings[key]); e.style.setProperty('--p', `${(e.value - e.min) / (e.max - e.min) * 100}%`); };
    e.value = settings[key]; settings[key] = Number(e.value); paint();
    e.addEventListener('input', () => { settings[key] = Number(e.value); paint(); save(); if (key === 'volume') sound.setVolume?.(settings.volume); idle = 1; });
  }
  for (const r of document.getElementsByName('quality')) {
    r.checked = r.value === settings.quality;
    r.addEventListener('change', () => { settings.quality = r.value; save(); setQuality(); beep('click'); idle = 1; });
  }
  $('links').append(Object.assign($('tasten').cloneNode(true), { id: '' })); // wer eine Taste vergisst, schaut hier nach
  $('weiter').addEventListener('click', () => { grab(); beep('click'); resume(); });
  for (const b of [$('los'), $('weiter')]) b.addEventListener('pointerenter', () => beep('hover'));
}
function showStats() {
  const { kills, shots, hits, top } = stats;
  $('bilanz').textContent = shots ? `${kills} ${kills === 1 ? 'Puppe' : 'Puppen'} umgelegt, ${Math.min(100, Math.round(hits / shots * 100))} % getroffen, Spitze ${Math.round(top * 3.6)} km/h` : '';
}

progress(0.08);
try { await load(); } catch (e) {
  console.error(e);
  $('los').hidden = true; $('fehler').hidden = false;
  $('fehler').textContent = document.createElement('canvas').getContext('webgl2')
    ? 'Der Schießstand hat nicht geladen. Lade die Seite neu.'
    : 'Dein Browser zeigt gerade kein 3D. Schalte in den Browser-Einstellungen die Hardwarebeschleunigung ein und lade neu.';
}
