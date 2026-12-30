// Einstieg: lädt Module, baut Karte und Runde, treibt die Bildschleife.
import { THREE, clamp, damp, lerp, wrap } from './lib.js';
import { createStage } from './stage.js';
import { World } from './world.js';
import { M, speedOf } from './move.js';
import { createGame, RULES, TAGS } from './game.js';
import { createInput } from './input.js';
import { createBus } from './bus.js';
import { createView } from './view.js';
import { createFx } from './fx.js';
import { createTips } from './tips.js';
import { createRecorder, createReplay, createPodium } from './show.js';
import { createGhost } from './ghost.js';
import { createDeeds } from './deeds.js';
import * as basic from './basic.js';

const $ = (s) => document.querySelector(s);
const params = new URLSearchParams(location.search);
const canvas = $('#c'), bus = createBus();
// Adresse für den normalen Browser: auf GitHub Pages die eigene, sonst das Artifact
const HOME = location.hostname.endsWith('.github.io') ? location.origin + location.pathname : 'https://claude.ai/artifact/K7RzPdxwT6oqSQGhiuMFx7';
const progress = (k, text) => { const i = $('#boot i'); if (i) i.style.width = Math.round(k * 100) + '%'; if (text) $('#boot p').textContent = text; };

// Fehlt ein Modul oder hat es einen Fehler, übernimmt das einfache Ersatzteil.
const part = async (path) => { try { return await import(path); } catch (e) { console.warn(`Modul ${path} nicht geladen:`, e?.message ?? e); return {}; } };
const make = (name, mod, ...args) => {
  if (mod[name]) try { return mod[name](...args); } catch (e) { console.error(`${name}:`, e); }
  return basic[name](...args);
};
const guard = (what, fn) => { try { return fn(); } catch (e) { if ((guard[what] = (guard[what] ?? 0) + 1) < 4) console.error(`${what}:`, e); } };

progress(0.12);
const [logic, gear, botMod, charMod, uiMod, mapMod, netMod] = await Promise.all([
  part('../modules/weapons/logic.js'), part('../modules/weapons/index.js'), part('../modules/bots/index.js'),
  part('../modules/characters/index.js'), part('../modules/ui/index.js'), part('../modules/maps/index.js'), part('../modules/net/index.js'),
]);
progress(0.4, 'Kran wird hochgefahren');

const settings = (uiMod.loadSettings ?? basic.loadSettings)();
const FONT = '"Saira Stencil One", Impact, "Arial Black", sans-serif';
try { await Promise.race([document.fonts.load(`80px ${FONT}`, 'HOPSÄÖÜ'), new Promise((r) => setTimeout(r, 2500))]); } catch { /* Ersatzschrift */ }

const MAPS = [
  { id: 'kranplatz', name: 'Kranplatz', mode: 'ffa', load: () => import('./map.js'), light: () => import('./bake.js') },
  ...(mapMod.MAPS ?? []).filter((m) => m.id !== 'kranplatz'),
];

const stage = createStage(canvas);
const { scene, camera, renderer } = stage;
const view = createView(stage);
const fx = createFx({ scene, camera, bus, G: () => G });

const STORE = (() => { try { return localStorage; } catch { return null; } })(); // in manchen Rahmen gesperrt
let ghost = null;
const crowd = [];
let G = null, me = null, bots = null, map = null, world = null, mode = 'menu', acc = 0, orbit = 0, topSpeed = 0, endT = 0, busy = false, lastYaw = 0, lastPitch = 0, waiting = false;
const HERO = { id: 'me', name: settings.name || 'Du', kind: 'me', skin: settings.skin ?? 0 };

const weaponView = make('createWeaponView', gear, { THREE, scene, camera, bus, me: () => me });
// Solange das Waffenmodul nur einen stummen Platzhalter hat, klingt der einfache Ersatz
const sound = make('createSound', /Platzhalter|play\(\) \{\}/.test(String(gear.createSound)) ? {} : gear, { bus, me: () => me });
const chars = make('createCharacters', charMod, { THREE, scene, bus, worldModel: gear.worldModel });
fx.ropeForAll = !charMod.createCharacters;
const deeds = createDeeds({ bus, store: STORE, info: () => ({ me, fighters: G?.fighters ?? [], level: settings.difficulty, time: G?.time ?? 0 }) });
const ui = make('createUI', uiMod, { deeds, root: $('#ui'), bus, settings, maps: MAPS, weapons: logic.WEAPONS, skins: chars.SKINS ?? charMod.SKINS, levels: botMod.DIFFICULTIES, features: { fps: true } });

const tips = createTips({ bus, settings });
const rec = createRecorder({ bus, G: () => G });
let show = null, showT = 0;
const net = netMod.createNet ? guard('createNet', () => netMod.createNet({ bus, settings })) : null;

const input = createInput(canvas, {
  settings,
  onLock: (on) => { if (!on && mode === 'game') pause(); },
  onSticky: () => tips.say('Fragt Windows nach der Einrastfunktion? Klick auf Nein. Sliden geht auch mit C.'),
  onKey: (e) => {
    if (e.code === 'Escape' && mode === 'game') pause();
    if (['Space', 'Enter', 'Escape'].includes(e.code)) skipReplay();
    if (e.code === 'F2') { e.preventDefault(); stats.on = !stats.on; }
    if (e.code === 'KeyF' && !e.ctrlKey && !e.metaKey && !e.altKey && !input.uses('KeyF')) fullscreen();
  },
});

/* ------------------------------------------------------------------ Runde */
async function openMap(id) {
  const entry = MAPS.find((m) => m.id === id) ?? MAPS[0];
  if (map?.id === entry.id && map) return map;
  // Ohne Vorläufer geht es auch, er ist nur Beiwerk
  const [data, light, guide] = await Promise.all([entry.load(), entry.light(), Promise.resolve(entry.ghost?.()).catch(() => null)]);
  map = data.buildMap();
  map.id = entry.id; map.guide = guide?.GHOST ?? null;
  world = new World(map.solids, map.water?.y);
  stage.setMap(map, light, FONT);
  fx.setMap(map);
  chars.world = world;
  for (const [name, m] of Object.entries({ weaponView, chars, sound })) guard(name + '.setWorld', () => m.setWorld?.({ world, map }));
  return map;
}

function newRound({ withMe }) {
  G?.dispose?.();
  G = createGame({ map, world, bus, weapons: logic.tick ? logic : null });
  bots = make('createBots', botMod, { map, world, rng: Math.random, bus, weapons: logic.WEAPONS, difficulty: settings.difficulty ?? 'normal' });
  ears = [];
  guard('bots.listen', () => bots.listen?.(earBus));
  const count = map.mode === 'parkour' ? 0 : clamp(settings.bots ?? 7, 0, 15) + (withMe ? 0 : 1);
  if (withMe) { me = G.add({ ...HERO, name: settings.name || 'Du', skin: settings.skin ?? 0 }); me.slot = settings.slot ?? 0; } else me = null;
  // Jede Runde andere Gegner: zufälliger Start in der Liste, deinen eigenen Skin trägt sonst keiner
  const skins = (chars.SKINS ?? charMod.SKINS ?? []).map((s) => s.id).filter((id, i) => !me || (id !== me.skin && i !== me.skin));
  const first = Math.floor(Math.random() * skins.length);
  for (let i = 0; i < count; i++) {
    const b = bots.add({ difficulty: settings.difficulty ?? 'normal' }) ?? {};
    G.add({ skin: skins[(first + i) % skins.length] ?? i + 1, ...b, id: b.id ?? 'bot' + i, name: b.name ?? 'Bot ' + (i + 1), kind: 'bot' });
  }
  view.reset(); topSpeed = 0; acc = 0;
  ghost?.dispose();
  ghost = map.course && me ? createGhost({ bus, mapId: map.id, store: STORE, guide: map.guide }) : null;
  G.courseBest = ghost?.best ?? null;
  G.restart(map.mode === 'parkour' ? 0 : RULES.time);
}

// Online rechnet der Server Schaden, Bots und Zeit. Hier läuft nur die eigene Bewegung.
async function joinRound(room) {
  const info = await net.join({ name: settings.name, skin: settings.skin, room });
  await openMap(info.map ?? settings.map);
  G?.dispose?.();
  bots = null; ears = [];
  view.reset(); topSpeed = 0; acc = 0;
  ghost?.dispose(); ghost = null;
  G = net.game({ map, world, weapons: logic.tick ? logic : null });
  me = G.byId.get('me') ?? null;
  if (me) face();
}

async function play({ mode: kind, online = kind === 'online', room = '', ...opts } = {}) {
  Object.assign(settings, Object.fromEntries(Object.entries(opts).filter(([, v]) => v !== undefined)));
  // Beides muss noch im Klick passieren, sonst erlaubt es der Browser nicht
  input.active = true;
  const locked = input.lock();
  guard('sound', () => sound.unlock());
  if (busy) return;
  busy = true;
  try {
    if (online && net) await joinRound(room);
    else { await openMap(settings.map); newRound({ withMe: true }); }
    setMode('game');
    if (!await locked && input.denied) noMouse();
  } catch (e) {
    console.error('Start fehlgeschlagen:', e);
    if (!online) throw e;
    newRound({ withMe: false });
    setMode('menu');
    guard('ui.error', () => ui.error?.(e?.message ?? 'Der Server antwortet nicht.'));
  } finally { busy = false; }
}
function setMode(m) {
  mode = m;
  if (m === 'game' || m === 'menu') show = null;
  $('#show').classList.toggle('an', m === 'replay');
  document.body.classList.toggle('spielt', m === 'game' || m === 'replay');
  input.active = m === 'game';
  if (m !== 'game') { input.clear(); if (input.locked || input.soft) input.unlock(); }
  guard('ui.show', () => ui.show(m));
}
// Nach der Runde: Kill der Runde, dann Siegerehrung mit Endtafel
function startShow(clip) {
  showT = 0;
  if (!clip) return podium();
  show = createReplay({ clip, bus, world, map, camera, setFov: stage.setFov });
  const who = clip.who.find((w) => w?.id === clip.by);
  $('#show b').textContent = who?.id === 'me' ? 'Dein Kill der Runde' : 'Kill der Runde';
  $('#show em').textContent = who?.name ?? '';
  $('#show span').textContent = [...(clip.count > 1 ? [`${clip.count} Kills am Stück`] : []), ...clip.tags.slice(0, 4).map((t) => TAGS[t]?.[0]).filter(Boolean)].join(', ');
  setMode('replay');
}
function podium() {
  show = createPodium({ ranking: G.ranking?.() ?? [...G.fighters].sort((a, b) => b.score - a.score), bus, world, map, camera, setFov: stage.setFov, facing: G.facing });
  endT = 0;
  setMode('end');
}
function skipReplay() { if (mode === 'replay' && showT > 0.8) podium(); }
addEventListener('mousedown', skipReplay);
function pause() { if (mode === 'game') setMode('pause'); }
function resume() { if (mode !== 'pause') return; input.active = true; input.lock(); guard('sound', () => sound.unlock()); setMode('game'); }
function leave() { if (G?.online) guard('net.leave', () => net.leave()); newRound({ withMe: false }); setMode('menu'); }
function face() { input.yaw = lastYaw = me.yaw; input.pitch = lastPitch = 0; view.reset(); }
function respawn() { if (me && !me.alive && G.time - me.deadT > 0.5 && G.match.phase === 'play') G.spawn(me); }

// Manche Umgebungen verbieten den Mausfang ganz. Dann sagen wir das einmal klar und bieten einen Ausweg an.
let mouseOk = false;
function noMouse() {
  if (mouseOk || mode !== 'game') return;
  const el = $('#nomouse');
  setMode('pause');
  el.classList.add('an');
  $('#nomouse input').value = HOME;
  // Eine fremde Seite öffnet die App im richtigen Browser, einen Link auf claude.ai dagegen bei sich selbst
  const a = $('#nomouse a'); a.href = HOME; a.hidden = HOME.includes('claude.ai');
}
$('#nomouse .kopie').onclick = async (e) => {
  const f = $('#nomouse input'); f.select();
  let ok = false;
  try { await navigator.clipboard.writeText(HOME); ok = true; } catch { ok = document.execCommand?.('copy'); }
  e.target.textContent = ok ? 'Kopiert, jetzt im Browser einfügen' : 'Bitte mit Strg+C kopieren';
};
$('#nomouse .hier').onclick = async () => {
  mouseOk = true;
  $('#nomouse').classList.remove('an');
  if (!document.fullscreenElement) await fullscreen();
  resume();
};

// Vollbild. Dort dürfen wir auch Tasten wie Esc und Strg+W abfangen, damit niemand aus Versehen den Tab schließt.
async function fullscreen() {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else {
      await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
      await navigator.keyboard?.lock?.().catch(() => {}); // geht nur auf der eigenen Seite, nicht eingebettet
    }
  } catch (e) { console.warn('Vollbild geht hier nicht:', e?.message ?? e); }
}

ui.onFullscreen = fullscreen;
ui.onPlay = play; ui.onResume = resume; ui.onLeave = leave; ui.onRespawn = respawn;
ui.onSettings = (s, key) => apply(key);
function apply(key) {
  if (!key || key === 'quality') stage.setQuality({ low: 'niedrig', medium: 'mittel', high: 'hoch' }[settings.quality] ?? settings.quality ?? 'mittel');
  if (!key || key === 'volume') guard('sound', () => sound.setVolume(settings.volume ?? 0.7));
  if (!key || key === 'keys') input.bind();
  if (!key || key === 'fps') stats.on = !!settings.fps || params.has('fps');
}

/* -------------------------------------------------------------- Ereignisse */
bus.on('move', (d) => {
  if (d.id !== 'me') return;
  if (d.what === 'land') view.land(d.v);
  if (d.what === 'jump' || d.what === 'perfect' || d.what === 'walljump' || d.what === 'skim') view.jump();
});
bus.on('boom', (d) => {
  const k = 1 - Math.hypot(d.x - camera.position.x, d.y - camera.position.y, d.z - camera.position.z) / 24;
  if (k > 0) view.shake(k * 0.75);
});
bus.on('hurt', (d) => { if (d.to === 'me') view.shake(clamp(d.dmg / 120, 0.1, 0.5)); });
// Die Bots hören mit, aber immer nur die der laufenden Runde
let ears = null;
const earBus = { on: (type, fn) => { ears.push([type, fn]); return () => {}; } };
bus.on('*', (d, type) => { if (!d?.replay) for (const [t, fn] of ears ?? []) if (t === type) guard('bots.' + type, () => fn(d)); });
bus.on('kill', (d) => guard('chars.die', () => chars.die?.(d.to, d)));
bus.on('spawn', (d) => { if (d.id === 'me' && me) face(); });
bus.on('match', (d) => {
  if (d.phase === 'play') { if (me) rec.start(); else rec.stop(); }
  if (d.phase === 'end') { const clip = rec.stop(); if (mode === 'game' || mode === 'pause') startShow(clip); }
  if (d.phase === 'play' && (mode === 'end' || mode === 'replay') && G.online) { topSpeed = 0; input.active = true; input.lock(); setMode('game'); }
});

/* ------------------------------------------------------------ Bildschleife */
const stats = { on: params.has('fps'), n: 0, t: 0, el: null };

function ticks(dt) {
  acc += dt;
  const n = Math.min(Math.floor(acc / M.tick), 16);
  if (n === 16) acc = n * M.tick; // Rechner kommt nicht nach: lieber kurz langsamer als springen
  for (let i = 1; i <= n; i++) {
    const inputs = (bots && guard('bots.update', () => bots.update(M.tick, G.fighters, G.time))) || new Map();
    if (me) {
      const inp = input.take(me.slot);
      if (mode !== 'game' || waiting) Object.assign(inp, { f: 0, r: 0, jump: false, jumpTap: false, fire: false, fireTap: false, slide: false, hook: false });
      // Drehung über die Ticks eines Bildes verteilen, dann fühlen sich Air-Strafes bei 60 Bildern an wie bei 240
      if (!inp.fireTap) { inp.yaw = lastYaw + wrap(inp.yaw - lastYaw) * (i / n); inp.pitch = lerp(lastPitch, inp.pitch, i / n); }
      if (map.course && inp.reload && mode === 'game' && !(me.reT > G.time)) { me.reT = G.time + 0.5; G.backToCheckpoint(me, true); }
      if (!me.alive && (inp.fireTap || inp.jumpTap) && G.time - me.deadT > 0.7) respawn();
      inputs.set('me', inp);
    }
    G.tick(M.tick, inputs);
    if (ghost && me?.course?.t0 != null) ghost.record(G.time - me.course.t0, me);
    acc -= M.tick;
  }
  if (n) { lastYaw = input.yaw; lastPitch = input.pitch; }
  G.smooth(clamp(acc / M.tick, 0, 1));
  rec.sample(G.time - M.tick + acc);
}

let shifted = false;
const look = new THREE.Vector3(), from = new THREE.Vector3(), aim = new THREE.Matrix4(), turn = new THREE.Quaternion();
function menuCamera(dt) {
  orbit += dt;
  const a = orbit * 0.05 + 2.5, r = map.menu?.r ?? 25, c = map.menu?.at ?? [0, 5.5, -4];
  camera.position.set(c[0] + Math.sin(a) * r, c[1] + (map.menu?.up ?? 3.4) + Math.sin(orbit * 0.11) * 1.6, c[2] + Math.cos(a) * r);
  // Nicht durch Wände filmen
  from.copy(camera.position); look.set(...c);
  const d = from.sub(look), l = d.length(); d.normalize();
  const H = world.ray(c[0] + d.x * 8, c[1] + d.y * 8, c[2] + d.z * 8, d.x, d.y, d.z, l - 8);
  if (H.brush) camera.position.copy(look).addScaledVector(d, 8 + H.t - 0.5);
  camera.lookAt(look);
  stage.setFov(82);
  // Der Kran mit dem Logo sitzt in der Fläche, die das Menü frei lässt
  if (mode === 'menu') intoFree();
}
// Die Bildmitte in die Fläche rücken, die Menü oder Endtafel frei lassen
function intoFree() {
  const f = ui.free, w = innerWidth, h = innerHeight;
  if (!f) return false;
  camera.setViewOffset(w, h, w / 2 - f.x - f.w / 2, h / 2 - f.y - f.h / 2, w, h);
  return shifted = true;
}
function deathCamera(dt) {
  const k = G.byId.get(me.hitBy), p = me.view, back = Math.min(3.2, (G.time - me.deadT) * 5);
  from.set(p.x, p.y + 1.3, p.z);
  if (k && k !== me && k.alive) look.set(k.view.x, k.view.y + 1.2, k.view.z); else look.set(p.x - Math.sin(input.yaw) * 4, p.y + 0.6, p.z - Math.cos(input.yaw) * 4);
  aim.lookAt(from, look, camera.up); turn.setFromRotationMatrix(aim);
  camera.quaternion.slerp(turn, 1 - Math.exp(-7 * dt));
  const d = from.clone().sub(look).setY(0).normalize(), H = world.ray(from.x, from.y, from.z, d.x, 0.35, d.z, back + 0.3);
  const t = H.brush ? Math.max(0, H.t - 0.3) : back;
  look.set(from.x + d.x * t, Math.max(from.y + 0.35 * t, (map.water?.y ?? -99) + 1.2), from.z + d.z * t);
  camera.position.lerp(look, 1 - Math.exp(-9 * dt));
  stage.setFov(settings.fov ?? 105);
}

function advance(dt) {
  if (!G) return;
  // Nach Esc gibt der Browser die Maus erst nach gut einer Sekunde wieder her. So lange steht die Welt still.
  waiting = mode === 'game' && !input.locked && !input.soft && !params.has('hand');
  input.drift(dt);
  if (G.online || (mode !== 'pause' && !waiting && !show)) ticks(dt);
  if (show) { showT += dt; guard('show', () => show.update(dt)); if (mode === 'replay' && show.done) podium(); }
  const alive = !!me?.alive, playing = alive && mode !== 'menu' && !show;
  if (shifted && mode !== 'menu' && mode !== 'end') { camera.clearViewOffset(); shifted = false; }
  if (show) { show.view(dt, mode === 'end' && intoFree()); }
  else if (playing) {
    const W = logic.WEAPONS?.[me.slot], a = me.ads ?? 0, zoom = weaponView.zoom ?? lerp(1, W?.zoom ?? 1, a * a * (3 - 2 * a));
    input.zoom = lerp(1, zoom, 0.9) * lerp(1, settings.adsSens ?? 1, a);
    view.update(dt, me, input.yaw, input.pitch, { fov: settings.fov ?? 105, zoom, kick: weaponView.viewKick, shake: settings.shake ?? 1 });
    topSpeed = Math.max(topSpeed, speedOf(me.s));
  } else if (me && mode !== 'menu') deathCamera(dt);
  else menuCamera(dt);
  camera.updateMatrixWorld();

  const cast = show?.fighters ?? G.fighters;
  crowd.length = 0;
  for (const f of cast) crowd.push(f);
  // Der Geist ist nur zu sehen: keine Schritte, kein Mündungsfeuer, keine Treffer
  if (ghost && !show && mode !== 'menu') { const c = me?.course; ghost.update(dt, c?.t0 != null ? G.time - c.t0 - M.tick + acc : null, camera.position); crowd.push(...ghost.fighters); }
  guard('chars.update', () => chars.update(dt, crowd, playing ? 'me' : null, camera));
  guard('weapons.update', () => weaponView.update(dt, show ? null : me ?? null, cast));
  guard('fx.update', () => fx.update(dt, me, playing));
  guard('deeds', () => deeds.update(dt, playing && mode === 'game' && !waiting ? me : null));
  guard('tips', () => tips.update(dt, me, playing && mode === 'game' && !waiting));
  guard('sound', () => {
    sound.listener?.(camera.position.x, camera.position.y, camera.position.z, camera.rotation.y);
    sound.update?.(dt, show ? null : me ?? null, cast);
    const s = me?.s;
    sound.loops?.(playing && mode === 'game' ? { speed: speedOf(s), sliding: s.sliding || s.surf > M.surfMin, wallrun: !!s.run, hook: !!s.hook, ground: s.ground } : { speed: 0, sliding: false, wallrun: false, hook: false, ground: true });
  });
  guard('ui.update', () => ui.update(dt, {
    me, map, fighters: G.fighters, match: G.match, speed: me ? speedOf(me.s) : 0, topSpeed, camera, time: G.time, w: me?.w ?? null,
    respawn: me && !me.alive ? Math.max(0, RULES.respawn - (G.time - me.deadT)) : 0, hud: me && logic.hudInfo && me.w ? logic.hudInfo(me, G.time) : null, input,
  }));
  if (me && !me.alive && G.match.phase === 'play' && G.time - me.deadT > RULES.respawn) respawn();
  if (mode === 'end') { endT += dt; }

  if (globalThis.HOPS?.blind) return; // nur für Tests: rechnen ohne zu zeichnen
  stage.render(dt);
  if (playing) guard('weapons.render', () => weaponView.render?.(renderer));
}

let last = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = clamp((now - last) / 1000, 0, 0.1);
  last = now;
  advance(dt);
  if (stats.on || stats.el) showStats(dt);
}
function showStats(dt) {
  stats.el ??= Object.assign(document.body.appendChild(document.createElement('div')), { style: 'position:fixed;left:8px;top:8px;font:12px/1.4 ui-monospace,monospace;color:#fff;background:#0008;padding:4px 8px;white-space:pre;pointer-events:none;z-index:9' });
  stats.el.hidden = !stats.on;
  stats.n++; stats.t += dt; stats.max = Math.max(stats.max ?? 0, dt);
  if (stats.t < 0.5) return;
  const i = renderer.info.render, s = me?.s;
  stats.el.textContent = `${Math.round(stats.n / stats.t)} Bilder/s, längstes ${(stats.max * 1000).toFixed(0)} ms\n${i.calls} Aufrufe, ${(i.triangles / 1000).toFixed(0)}k Dreiecke${s ? `\n${s.x.toFixed(1)} ${s.y.toFixed(1)} ${s.z.toFixed(1)}  ${speedOf(s).toFixed(1)} m/s` : ''}`;
  stats.n = stats.t = stats.max = 0;
}

progress(0.65, 'Möwen werden verscheucht');
await new Promise((r) => setTimeout(r, 0));
await openMap(params.get('map') ?? settings.map);
apply();
newRound({ withMe: false });
setMode('menu');
progress(0.9);
await new Promise((r) => setTimeout(r, 0));
advance(0.016);
progress(1);
$('#boot').classList.add('weg');
setTimeout(() => $('#boot')?.remove(), 600);

globalThis.HOPS = { tips, stage, scene, camera, input, bus, view, fx, ui, sound, chars, weaponView, settings, logic, MAPS, advance, play, pause, resume, leave, respawn, fullscreen, speedOf, get G() { return G; }, get ghost() { return ghost; }, deeds, get me() { return me; }, get mode() { return mode; }, get show() { return show; }, rec, get world() { return world; }, get map() { return map; }, get bots() { return bots; } };
if (!params.has('hand')) requestAnimationFrame((t) => { last = t; frame(t); });
