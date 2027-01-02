// Einstieg: lädt Module, baut Karte und Runde, treibt die Bildschleife.
import './steady.js'; // zuerst, siehe dort
import { THREE, TAU, clamp, damp, lerp, wrap } from './lib.js';
import { createStage } from './stage.js';
import { World } from './world.js';
import { buildMesh } from './meshgen.js';
import { M, speedOf } from './move.js';
import { createGame, RULES, TAGS } from './game.js';
import { MODES } from './modes.js';
import { createInput } from './input.js';
import { PAD, padSkip, createPad } from './pad.js';
import { createAssist } from './pad-aim.js';
import { createBus } from './bus.js';
import { createView } from './view.js';
import { createFx } from './fx.js';
import { createTips, useLabels } from './tips.js';
import { createRecorder, createReplay, createPodium } from './show.js';
import { createGhost, keep } from './ghost.js';
import { createDeeds } from './deeds.js';
import { createParcel } from './parcel.js';
import { createPotato } from './potato.js';
import { createScheiben } from './scheiben-bild.js';
import { createLife } from './life.js';
import { createSilvester, clock, since } from './silvester.js';
import { createStrafe } from './strafe.js';
import { createCoach } from './coach.js';
import { createRadar } from './radar.js';
import { createSticker } from './sticker.js';
import { createFilm } from './clip.js';
import { createCard } from './tour-card.js';
import { chef } from './chef.js';
import { createDesk } from './desk.js';
import { createDuell, trackSum } from './duell.js';
import * as basic from './basic.js';

const $ = (s) => document.querySelector(s);
const params = new URLSearchParams(location.search);
const SKIP = 2, HOLD = 0.6; // s: ab wann sich der Kill der Runde überspringen lässt, wie lange R zurück an den Start führt
const canvas = $('#c'), bus = createBus();
const HOME = location.hostname.endsWith('.github.io') ? location.origin + location.pathname : 'https://claude.ai/artifact/K7RzPdxwT6oqSQGhiuMFx7'; // Adresse für den normalen Browser
const SHARE = location.hostname.endsWith('.github.io') ? HOME : 'https://zekrom-cmd.github.io/zhop/'; // steht im kopierten Ergebnis der Tagestour: Den Link oben können andere nicht öffnen
const progress = (k, text) => { const i = $('#boot i'); if (i) i.style.width = Math.round(k * 100) + '%'; if (text) $('#boot p').textContent = text; };

// Fehlt ein Modul oder hat es einen Fehler, übernimmt das einfache Ersatzteil.
const part = async (path) => { try { return await import(path); } catch (e) { console.warn(`Modul ${path} nicht geladen:`, e?.message ?? e); return {}; } };
const make = (name, mod, ...args) => {
  if (mod[name]) try { return mod[name](...args); } catch (e) { console.error(`${name}:`, e); }
  return basic[name](...args);
};
const guard = (what, fn) => { try { return fn(); } catch (e) { if ((guard[what] = (guard[what] ?? 0) + 1) < 4) console.error(`${what}:`, e); } };
// Beim Laden zwischen zwei Stücken Arbeit: Der Browser darf zeichnen und Klicks annehmen. setTimeout wäre im Hintergrund auf eine Sekunde gedrosselt.
const air = () => globalThis.scheduler?.yield?.() ?? new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0); });
const painted = () => new Promise((r) => { requestAnimationFrame(() => setTimeout(r)); setTimeout(r, 120); }); // bis das nächste Bild wirklich zu sehen ist
const ahead = async (what, fn) => { try { await fn(); } catch (e) { console.error(`${what} vorab:`, e); } }; // klappt es nicht, wird später am Stück gerechnet

progress(0.12);
const settings = {}; // füllt sich, sobald das Modul dafür da ist
let net = null, heard = null; // heard: was net zuletzt gemeldet hat
bus.on('net', (d) => { heard = d; });
// Erst nur, was das Menü braucht. Die Waffen folgen, sobald es steht
const modules = Promise.all([
  part('../modules/weapons/logic.js'), part('../modules/bots/index.js'),
  part('../modules/characters/index.js'), part('../modules/ui/index.js'), part('../modules/maps/index.js'),
  part('../modules/music/index.js'),
  // Fragt gleich nach dem Server. Dann steht „Mit Freunden“ von Anfang an im Menü und rutscht nicht erst später hinein
  part('../modules/net/index.js').then((m) => { net = m.createNet ? guard('createNet', () => m.createNet({ bus, settings, prove: chef.prove })) : null; }),
]);
// Bühne schon jetzt: Während die Module laden, übersetzt der Grafiktreiber nebenher die Shader der Karte
canvas.style.visibility = 'hidden'; // bis das erste Bild fertig ist, sonst holt der Browser zwischendurch die leere Leinwand ab und wartet dabei auf die Shader
const stage = createStage(canvas);
guard('warm', () => stage.warm.start(stage.testShadow));
const [logic, botMod, charMod, uiMod, mapMod, musicMod] = await modules;
progress(0.4, 'Kran wird hochgefahren');

Object.assign(settings, (uiMod.loadSettings ?? basic.loadSettings)());
const FONT = '"Saira Stencil One", Impact, "Arial Black", sans-serif';
const fontIn = Promise.race([document.fonts.load(`80px ${FONT}`, 'HOPSÄÖÜ'), new Promise((r) => setTimeout(r, 2500))]).catch(() => {}); // sonst Ersatzschrift

const MAPS = [
  { id: 'kranplatz', name: 'Kranplatz', mode: 'ffa', group: 'kampf', load: () => import('./map.js'), light: () => import('./bake.js') },
  { id: 'nacht', name: 'Kranplatz bei Nacht', mode: 'ffa', group: 'kampf', get info() { return ((s) => (!s ? 'Derselbe Hafen im Mondschein, mit Lichterketten und warmen Lampen.' : s.t < 0 ? 'Heute mit Feuerwerk. Um Mitternacht zählt der Himmel herunter.' : 'Heute noch mit Feuerwerk über dem Hafen.'))(since(clock()())); }, load: () => import('./night.js'), light: () => import('./night.bake.js') },
  { id: 'fahrschule', name: 'Fahrschule', mode: 'parkour', group: 'ueben', info: 'Vom ersten Hüpfer bis zum Raketensprung.', load: () => import('./school.js'), light: () => import('./school.bake.js'), ghost: () => import('./school.ghost.js') },
  ...(mapMod.MAPS ?? []).filter((m) => m.id !== 'kranplatz'),
  { id: 'tour', get name() { return today().endsWith('-01-01') ? 'Neujahrslauf' : 'Tagestour'; }, mode: 'parkour', group: 'parcours', info: 'Jeden Tag eine neue Strecke, für alle dieselbe.', load: (day) => import('./tour.js').then((m) => m.load(day)), light: () => import('./tour-light.js'), ghost: () => import('./tour.js') },
];

const { scene, camera, renderer } = stage;
const view = createView(stage);
const fx = createFx({ scene, camera, bus, G: () => G });
const parcel = createParcel({ scene, bus, fx }), life = createLife({ scene, bus, fx, G: () => G }), radar = createRadar({ scene, stage, bus, settings });
const silvester = createSilvester({ scene, bus, known: (year) => STORE.getItem('hops.gruss') === String(year) }); // Feuerwerk zum Jahreswechsel, nur auf Karten mit map.silvester

const STORE = keep(() => localStorage);
{ // Silvester: Wer an dem Abend zum ersten Mal reinschaut, steht gleich im Nachthafen unterm Feuerwerk. Danach gilt wieder die eigene Wahl
  const s = since(clock()()), before = STORE.getItem('hops.vorher'), take = (id, old) => { STORE.setItem('hops.vorher', old); if (id) { settings.map = id; STORE.setItem('hops.settings', JSON.stringify(settings)); } };
  if (s && !params.has('map') && STORE.getItem('hops.silvester') !== String(s.year)) { STORE.setItem('hops.silvester', String(s.year)); take('nacht', settings.map); }
  else if (!s && before) take(settings.map === 'nacht' && before, ''); // das Fest ist vorbei, zurück auf die Karte von vorher
}
// Neujahrsgruß, einmal im Jahr auf jeder Karte: Wer um Mitternacht spielt, bekommt ihn sofort (unterm Feuerwerk von js/silvester.js), alle anderen kurz nach dem nächsten Einstieg
const wall = clock(), greeted = (year) => { newYear = 0; STORE.setItem('hops.gruss', String(year)); };
let greet = 2.5, newYear = 0, peek = 0; // greet: so viele Sekunden bis er kommen darf, newYear: das Jahr, solange der Gruß noch aussteht
bus.on('year', (d) => { if (!d.left && mode === 'game' && !show && !waiting) greeted(since(wall())?.year); });
let ghost = null;
const crowd = [];
let G = null, me = null, bots = null, holdR = 0, map = null, world = null, mode = 'menu', acc = 0, orbit = since(clock()()) ? 68 : 0 /* zum Feuerwerk hin */, topSpeed = 0, endT = 0, busy = true, lastYaw = 0, lastPitch = 0, waiting = false;
const HERO = { id: 'me', name: settings.name || 'Du', kind: 'me', skin: settings.skin ?? 0 };

// Das Menü steht zuerst, es braucht weder Karte noch Modelle. Alles andere entsteht dahinter, siehe Start ganz unten.
const today = () => new Date().toLocaleDateString('sv'); // 2026-12-30, Ortszeit
const card = createCard({ bus, store: STORE, home: SHARE, day: today(), more: () => duell.line() }); // vor der Oberfläche: Die Bestzeit von gestern gilt heute nicht mehr
const deeds = createDeeds({ bus, store: STORE, skip: MAPS.some((m) => m.mode === 'parkour') ? [] : ['Parcours'], info: () => ({ me, fighters: G?.fighters ?? [], level: G?.online ? net?.client?.welcome?.level : settings.difficulty, rules: G?.mode?.id, time: G?.time ?? 0 }) });
const ui = make('createUI', uiMod, { home: HOME, deeds, root: $('#ui'), bus, settings, maps: MAPS, weapons: logic.WEAPONS, skins: charMod.SKINS ?? [], levels: botMod.DIFFICULTIES, modes: MODES, features: { fps: true, music: !!musicMod.createMusic, strafe: true, voice: true } });
let early = null; // „Spielen“ geklickt, bevor unten alles verdrahtet ist. Esc nimmt es zurück
let grabbed = false; // Gab der Browser die Maus schon einmal her? Dann ist sein Nein kurz nach Esc nur eine Sperre auf Zeit und kein Verbot
document.addEventListener('pointerlockchange', () => { grabbed = true; }, { once: true });
// Die Maus holen wir trotzdem sofort: Fünf Sekunden nach dem Klick erlaubt es der Browser nicht mehr, bei langsamem Internet begänne die Runde dann mit der Pause
const grab = async () => { for (const how of [{ unadjustedMovement: true }, undefined]) try { return await canvas.requestPointerLock?.(how); } catch (e) { if (e?.name !== 'NotSupportedError') return; } };
ui.onPlay = (o) => new Promise((go) => { if (!PAD.on) grab(); early = (start) => go(start?.({ mode: o.mode, room: o.room })); /* der Rest steht in settings, dort vielleicht schon neuer */ }); ui.onLeave = () => { early?.(); early = null; document.exitPointerLock?.(); }; ui.onFullscreen = fullscreen;
// Controller: wird in jedem Bild zuerst gelesen, beim Laden schon fürs Menü
let controls = null;
const assist = createAssist(), prey = [];
const pad = createPad({
  bus, settings, input: () => controls, mode: () => mode, pause: () => pause(), nav: (what) => guard('ui.nav', () => ui.nav?.(what)), scroll: (px) => guard('ui.scroll', () => ui.scroll?.(px)),
  skip: (what) => { if (!film.on) skipReplay(); else if (what !== 'ok') film.onEnd(); },
  press: (code) => { if (code === padSkip()) coach.pass(); },
  aim: (dt, look, move) => {
    if (!me?.alive || !world || waiting || over) return null;
    prey.length = 0;
    for (const f of G.fighters) if (f !== me && f.alive && !(f.protect > G.time)) prey.push({ id: f.id, x: f.view.x, y: f.view.y + f.s.h * 0.55, z: f.view.z, r: 0.6, h: f.s.h * 0.5 });
    (G.mode?.discs?.up ?? []).forEach((T) => { prey.push({ id: `${T.x} ${T.y} ${T.z}`, x: T.x, y: T.y, z: T.z, r: 0.7, h: 0.7 }); });
    return assist.step(dt, { x: me.view.x, y: me.view.y + me.view.eye, z: me.view.z, yaw: controls.yaw, pitch: controls.pitch, list: prey, sees: (...a) => world.sees(...a), look: look.m, move: move.m, k: settings.padAim ?? 1 });
  },
});
requestAnimationFrame(function early() { if (globalThis.HOPS) return; pad.tick(1 / 60); requestAnimationFrame(early); });
let fell = null; // Duell-Datei, die ins Menü fällt, bevor js/duell.js zuhört. Sonst öffnet der Browser sie anstelle des Spiels
const catchFile = (e) => { if (!e.dataTransfer?.types.includes('Files')) return; e.preventDefault(); if (e.type === 'drop') fell = [...e.dataTransfer.files]; };
for (const type of ['dragover', 'drop']) addEventListener(type, catchFile);
if (heard) bus.emit('net', heard); // die Antwort war schneller als das Menü
beside(ui.free);
new ResizeObserver(() => beside(ui.free)).observe($('#boot')); // auch wenn jemand beim Laden am Fenster zieht. Die Oberfläche misst zuerst, ihr Beobachter ist älter
await painted();
performance.mark('menue');
const gear = await part('../modules/weapons/index.js');
await ahead('Waffen', () => gear.prepare?.(air));

const weaponView = make('createWeaponView', gear, { THREE, scene, camera, bus, me: () => me });
const potato = createPotato({ scene, camera, bus, fx, hand: weaponView.hand }), discs = createScheiben({ scene, camera, bus, fx, settings, G: () => G });
// Solange das Waffenmodul nur einen stummen Platzhalter hat, klingt der einfache Ersatz
const sound = make('createSound', /Platzhalter|play\(\) \{\}/.test(String(gear.createSound)) ? {} : gear, { bus, me: () => me });
const music = musicMod.createMusic ? guard('createMusic', () => musicMod.createMusic({ sound, bus, settings, G: () => G })) : null;
const chars = make('createCharacters', charMod, { THREE, scene, bus, worldModel: gear.worldModel });
fx.ropeForAll = !charMod.createCharacters;
const sticker = createSticker({ scene, bus, G: () => G, store: STORE, deeds, settings });

const tips = createTips({ bus, settings }), strafe = createStrafe({ settings }), coach = createCoach({ bus, settings, store: STORE });
coach.done = tips.learn; coach.skip = () => G.skip(me);
if (uiMod.label) useLabels((c) => uiMod.label(c, true));
const rec = createRecorder({ bus, G: () => G });
let show = null, showT = 0;
let over = null; // { t, clip } nach dem Abpfiff: Zwei Sekunden läuft das Bild weiter, erst in Zeitlupe. So sieht man die anderen jubeln und schmollen, dann kommt der Kill der Runde
const OVER = 2;
const film = createFilm({ canvas, sound, bus });

const input = createInput(canvas, {
  settings,
  onLock: (on) => { if (!on) pause(); },
  onAway: () => pause(),
  onSticky: () => tips.say('Fragt Windows nach der Einrastfunktion? Klick auf Nein. Sliden geht auch mit C.'),
  onKey: (e) => {
    if (film.on) { if (e.code === 'Escape') film.onEnd(); return; }
    if (e.code === 'Escape') { if (mode === 'menu' && input.active) input.unlock(); else pause(); } // Esc, während die Karte noch lädt: Dann beginnt die Runde mit der Pause
    if (['Space', 'Enter', 'Escape'].includes(e.code)) skipReplay();
    if (e.code === 'F2' && !input.uses('F2')) { e.preventDefault(); stats.on = !stats.on; }
    if (e.code === 'KeyF' && !e.ctrlKey && !e.metaKey && !e.altKey && !input.uses('KeyF')) fullscreen();
    if (e.code === 'KeyP' && !e.ctrlKey && !e.metaKey && !e.altKey && !input.uses('KeyP')) power();
  },
});
if (grabbed) input.everLocked = true;
controls = input;
let mute = false; // Runde mit dem Controller begonnen, bevor je geklickt wurde: Dann lässt der Browser den Ton noch nicht zu
for (const type of ['pointerdown', 'keydown']) addEventListener(type, () => { if (mute) { mute = false; guard('sound', () => sound.unlock()); } });

const duell = createDuell({ bus, settings, maps: MAPS, input, game: () => ({ busy, map, ghost }), pause, start: (rival) => { if (G?.online) leave(); play({ rival }); } });
for (const type of ['dragover', 'drop']) removeEventListener(type, catchFile);
if (fell) duell.drop(fell);

let duelling = false;
const desk = createDesk({
  allowed: () => chef.on,
  net: () => net, settings, play: (o) => play(o), resume: () => resume(),
  game: () => ({ G, me, map, bots, rival: duelling, get skins() { return (chars.SKINS ?? charMod.SKINS ?? []).map((s) => s.id).filter((id) => id !== me?.skin); } }), // wird in jedem Bild gefragt, die Skins nur für neue Bots
});

/* ------------------------------------------------------------------ Runde */
let trip = 0; // zählt hoch, wenn jemand den Raum verlässt. Was für diesen Raum noch lädt, hört dann einfach auf
const inTime = (mine) => { if (mine !== trip) throw Object.assign(new Error('Inzwischen verlassen'), { why: 'left' }); };
const entryOf = (id) => MAPS.find((m) => m.id === id);
async function openMap(id, track = null) { // track = fertige Karte aus einem Duell, die Tagestour kann dann auch von einem anderen Tag sein
  const entry = entryOf(id) ?? MAPS[0], mine = trip;
  if (map?.id === entry.id && map && (!map.day || map.day === (track?.day ?? today()))) return map; // die Tagestour wechselt erst mit der nächsten Runde
  // Ohne Vorläufer geht es auch, er ist nur Beiwerk
  const [data, light, guide] = await Promise.all([track ?? entry.load(), entry.light(), Promise.resolve(entry.ghost?.()).catch(() => null), fontIn]);
  const next = track ?? data.buildMap(); // ab hier in Stücken, damit das Menü derweil auf Klicks antwortet
  next.id = entry.id; next.guide = guide?.GHOST ?? null;
  guard('sound', () => sound.prepare?.({ map: next })); // ihre Hallräume rechnet der Arbeiter, während hier das Wegenetz und die Bühne entstehen
  const space = new World(next.solids, next.water?.y);
  await air();
  if (next.mode !== 'parkour') try { await botMod.navFor?.(next, space); } catch (e) { console.error('Wegenetz:', e); } // dann können die Bots vom ersten Schritt an alles
  await air();
  const mesh = buildMesh(next);
  await air(); inTime(mine);
  map = next; world = space; // erst jetzt: Bis hier fliegt die Kamera im Menü noch durch die alte Karte
  stage.setMap(map, light, FONT, mesh); light.later?.(stage, map);
  fx.setMap(map);
  life.setMap(map, world); silvester.setMap(map);
  coach.setMap(map, map.guide); tips.quiet = coach.has(); // in der Fahrschule erklärt der Fahrlehrer
  radar.setMap(map); sticker.setMap(map, world); card.setMap(map);
  chars.world = world;
  for (const [name, m] of Object.entries({ weaponView, chars, sound })) guard(name + '.setWorld', () => m.setWorld?.({ world, map }));
  guard('warm', () => stage.warm.start());
  return map;
}

// Von der alten Runde bleibt nichts übrig: keine Leichen, keine Raketen, kein Rauch
function sweep() {
  if (!G) return;
  G.dispose?.(); wipe();
}
function wipe() {
  guard('chars.clear', () => chars.clear?.());
  guard('weapons.update', () => weaponView.update(20, null, [])); guard('fx.update', () => fx.update(20, null, false)); guard('potato', () => potato.update(20, null, null)); // auch die Pommes vom letzten Knall
}
const keepLevel = () => { if (bots?.level > 0 && settings.difficulty === 'auto') STORE.setItem('hops.auto', bots.level.toFixed(3)); };
function newRound({ withMe, rival = null }) { // rival = Gegner im Duell (js/duell.js)
  over = null;
  sweep();
  guard('bots.close', () => { keepLevel(); bots?.close?.(); });
  G = createGame({ map, world, bus, settings, weapons: logic.tick ? logic : null, rules: withMe ? settings.rules : 'ffa' });
  bots = make('createBots', botMod, { map, world, rng: Math.random, bus, weapons: logic.WEAPONS, difficulty: settings.difficulty ?? 'normal', level: +STORE.getItem('hops.auto') || undefined }); // „Passt sich an“ macht da weiter, wo die letzte Runde aufgehört hat
  ears = [];
  guard('bots.listen', () => bots.listen?.(earBus));
  const count = map.mode === 'parkour' || G.mode.solo ? 0 : clamp(settings.bots ?? 7, 0, 15) + (withMe ? 0 : 1);
  if (withMe) { me = G.add({ ...HERO, name: settings.name || 'Du', skin: settings.skin ?? 0 }); me.slot = settings.slot ?? 0; } else me = null;
  // Jede Runde andere Gegner: zufälliger Start in der Liste, deinen eigenen Skin trägt sonst keiner
  const skins = (chars.SKINS ?? charMod.SKINS ?? []).map((s) => s.id).filter((id, i) => !me || (id !== me.skin && i !== me.skin));
  const first = Math.floor(Math.random() * skins.length);
  for (let i = 0; i < count; i++) {
    const b = bots.add({ difficulty: settings.difficulty ?? 'normal' }) ?? {};
    G.add({ skin: skins[(first + i) % skins.length] ?? i + 1, ...b, id: b.id ?? 'bot' + i, name: b.name ?? 'Bot ' + (i + 1), kind: 'bot' });
  }
  view.reset(); topSpeed = 0; acc = 0; stage.retry(); // die Karte ist oft dieselbe wie im Menü, wo beim Laden der Prozessor bremst
  desk.begin(withMe && !rival); duelling = !!rival;
  ghost?.dispose();
  ghost = map.course && me ? createGhost({ bus, mapId: map.key ?? map.id, store: STORE, guide: map.guide, rival, sum: trackSum(map) }) : null;
  Object.defineProperty(G, 'courseBest', { get: () => ghost?.versus ?? null }); // immer der neueste Stand, auch nach einer Bestzeit in dieser Runde
  G.restart(map.mode === 'parkour' || G.mode.solo || !withMe ? 0 : RULES.time); // im Menü-Hintergrund ohne Uhr, sonst sterben die Bots dort nach fünf Minuten aus
}

// Online rechnet der Server Schaden, Bots und Zeit. Hier läuft nur die eigene Bewegung.
async function joinRound(room) {
  await net.join({ name: settings.name, skin: settings.skin, rules: settings.rules, room });
  await first; // die erste Karte entsteht vielleicht noch
  await enterRound();
}
// Karte laden und einsteigen: beim Beitreten und jedes Mal, wenn der ganze Raum umzieht. Zieht er dabei schon wieder um, gleich hinterher.
async function enterRound() {
  const mine = trip;
  for (let at; at !== net.at;) {
    at = net.at;
    await openMap(at.map);
    if (at !== net.at) continue;
    film.stop(); rec.stop(); sweep();
    bots = show = over = null; ears = [];
    view.reset(); topSpeed = 0; acc = 0;
    ghost?.dispose(); ghost = null;
    G = net.game({ map, world, weapons: logic.tick ? logic : null });
    me = G.byId.get('me') ?? null;
    // Der Startplatz stand schon fest, bevor wir me kannten: jetzt noch einmal für Waffe, HUD und Blick
    if (me) { me.slot = settings.slot ?? 0; bus.emit('spawn', { id: 'me', x: me.s.x, y: me.s.y, z: me.s.z }); }
    await settle();
    for (const end = performance.now() + 2000; mine === trip && !G.known && performance.now() < end;) await painted(); // wer alles da ist, kommt einen Moment später
    inTime(mine);
  }
}
// Was die ersten Bilder der Runde anhalten würde, passiert vorher: Shader übersetzen, Hallräume einbauen
async function settle() {
  if (!globalThis.HOPS) await figures(); // Klick, bevor alles geladen ist
  await Promise.all([stage.warm.ready((k) => progress(0.9 + 0.1 * k)), sound.settled?.()]);
}
// Wer online zwischen zwei Runden dazukommt, landet auf der Endtafel, denn dort wird abgestimmt
function begin() { if (G.online && G.match.phase === 'end') podium(); else setMode('game'); }
async function failed(e, online) {
  if (e?.why !== 'left') console.error('Start fehlgeschlagen:', e); // left: Du hast das Verbinden mit Esc abgebrochen
  if (online) guard('net.leave', () => net?.leave()); // etwa wenn die Karte nicht geladen hat
  await first; // Verbinden abgebrochen, bevor die erste Karte steht
  newRound({ withMe: false }); // auf der Karte von vorher, die ist noch da
  setMode('menu');
  guard('ui.error', () => (online ? ui.error?.(e?.why ? e.message : 'Das Laden hat nicht geklappt.') : ui.error?.('Die Karte lädt gerade nicht. Prüf dein Internet und versuch es noch mal.', '')));
}

async function play({ mode: kind, online = kind === 'online', room = '', rival = null, ...opts } = {}) {
  if (!rival && duell.load) { input.lock(); if (await duell.load) return; } // „Spielen“, während ein Duell lädt: Der Klick holt ihm nur die Maus. Klappt es nicht, geht es normal los
  Object.assign(settings, Object.fromEntries(Object.entries(opts).filter(([, v]) => v !== undefined)));
  // Beides muss noch im Klick passieren, sonst erlaubt es der Browser nicht
  input.active = true;
  const locked = input.lock();
  guard('sound', () => sound.unlock());
  if (busy) return;
  busy = online && net ? 'online' : 'solo';
  const mine = trip;
  try {
    if (!online && room && net) { // Einladungslink, aber beim Klick sucht net noch nach einem Server: kurz abwarten
      for (const end = performance.now() + 2000; net.state === 'off' && performance.now() < end;) await painted();
      if (net.state !== 'off') { online = true; busy = 'online'; }
    }
    if (online && net) await joinRound(room);
    else { await first; await openMap(rival?.map ?? settings.map, rival?.track); newRound({ withMe: true, rival }); await settle(); }
    begin();
  } catch (e) { if (mine === trip) await failed(e, online); return; } finally { if (mine === trip) busy = ''; }
  if (!await locked && input.denied) noMouse();
  if (chef.fresh) { chef.fresh = false; tips.say('Dein Admin-Panel ist an. Drück in der Runde P oder geh in der Pause auf „Admin“.', 7); }
  if (PAD.on && navigator.userActivation?.hasBeenActive === false) { mute = true; tips.say('Kein Ton? Klick einmal ins Spiel, danach geht alles mit dem Controller.', 7); }
}
function setMode(m, keep = false) { // keep: Die Oberfläche bleibt dahinter stehen, wie sie ist
  if (m !== 'replay') film.stop();
  mode = m;
  if (m === 'game' || m === 'menu') show = null;
  if (m === 'game') greet = 2.5;
  $('#show').classList.toggle('an', m === 'replay');
  document.body.classList.toggle('spielt', m === 'game' || m === 'replay');
  input.active = m === 'game';
  if (m !== 'game') { input.clear(); input.unlock(); } // auch wenn der Fang noch unterwegs ist
  if (!keep) guard('ui.show', () => ui.show(m));
  guard('music.scene', () => music?.setScene({ game: 'match', end: 'podium' }[m] ?? m));
}
// Nach der Runde: Kill der Runde, dann Siegerehrung mit Endtafel
function startShow(clip) {
  showT = 0; over = null;
  if (!clip) { film.set(null); return podium(); }
  show = createReplay({ clip, bus, world, map, camera, setFov: stage.setFov });
  const who = clip.who.find((w) => w?.id === clip.by);
  $('#show b').textContent = who?.id === 'me' ? 'Dein Kill der Runde' : 'Kill der Runde';
  $('#show em').textContent = who?.name ?? '';
  $('#show span').textContent = [...(clip.count > 1 ? [`${clip.count} Kills am Stück`] : []), ...clip.tags.slice(0, 4).map((t) => TAGS[t]?.[0]).filter(Boolean)].join(', ');
  film.set(clip, { name: who?.name ?? '', text: $('#show span').textContent });
  setMode('replay');
}
// „Clip speichern“ auf der Endtafel: Der Kill der Runde läuft noch einmal und wird dabei aufgenommen. Treppchen und Tafel warten so lange.
function shoot() {
  if (mode !== 'end' || film.on) return;
  if (film.file) return film.save(); // schon aufgenommen, nur das Speichern hat nicht geklappt
  const stand = show, key = document.activeElement, next = film.begin({ world, map, camera, setFov: stage.setFov });
  if (!next) return;
  film.onEnd = () => { show = stand; setMode('end', true); key?.focus?.({ preventScroll: true }); };
  show = next; showT = 0;
  wipe(); // sonst steht im Clip noch das Feuerwerk vom Treppchen am Himmel
  setMode('replay', true);
}
function podium() {
  show = createPodium({ ranking: G.ranking?.() ?? [...G.fighters].sort((a, b) => b.score - a.score), bus, world, map, camera, setFov: stage.setFov, facing: G.facing });
  endT = 0;
  setMode('end');
}
// Wer beim Abpfiff noch hüpft oder schießt, soll den Kill der Runde trotzdem sehen
function skipReplay() { if (mode === 'replay' && showT > SKIP && !film.on) podium(); }
addEventListener('mousedown', skipReplay);
function pause() { if (mode === 'game') setMode('pause'); }
// Admin-Panel: P macht die Pause und die Tafel darin auf, noch mal P geht zurück ins Spiel
function power() {
  if (busy || !desk.state) return;
  pause();
  if (mode === 'pause' && guard('ui.admin', () => ui.admin?.()) === 'zu') resume();
}
function resume() {
  if (mode !== 'pause') return;
  if (G.online && G.match.phase === 'end') return podium(); // die Runde ging inzwischen ohne uns zu Ende
  input.active = true; input.lock().then((ok) => { if (!ok && input.denied) noMouse(); }); guard('sound', () => sound.unlock()); setMode('game');
}
function leave() {
  if (G?.online || busy === 'online') guard('net.leave', () => net.leave());
  if (busy === 'online' && !G?.online) return; // Esc hat das Verbinden abgebrochen, dann räumt play() selbst auf
  if (busy) { trip++; busy = ''; } // der Raum zieht gerade um, aber ohne uns
  newRound({ withMe: false }); setMode('menu');
}
function face() { input.yaw = lastYaw = me.yaw; input.pitch = lastPitch = 0; view.reset(); }
function respawn() { if (me && !me.alive && G.time - me.deadT > 0.5 && G.match.phase === 'play') { if (map.course && G.backToCheckpoint) G.backToCheckpoint(me); else G.spawn(me); } }

// Manche Umgebungen verbieten den Mausfang ganz. Dann sagen wir das einmal klar und bieten einen Ausweg an.
let mouseOk = false;
function noMouse() {
  if (mouseOk || mode !== 'game') return;
  const el = $('#nomouse');
  setMode('pause');
  el.classList.add('an'); $('#ui').inert = true; // sonst landet Tab dahinter im Menü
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
  $('#nomouse').classList.remove('an'); $('#ui').inert = false;
  if (!document.fullscreenElement) await fullscreen();
  resume();
};

// Vollbild. Dort dürfen wir auch Tasten wie Esc und Strg+W abfangen, damit niemand aus Versehen den Tab schließt.
async function fullscreen() {
  try {
    if (document.fullscreenElement) await input.keep(() => document.exitFullscreen());
    else {
      await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
      await navigator.keyboard?.lock?.().catch(() => {}); // geht nur auf der eigenen Seite, nicht eingebettet
    }
  } catch (e) { console.warn('Vollbild geht hier nicht:', e?.message ?? e); }
}

ui.onPlay = play; ui.onResume = resume; ui.onLeave = leave; ui.onRespawn = respawn; ui.onClip = shoot; ui.onVote = (v) => net?.vote(v);
ui.onSettings = (s, key) => apply(key);
ui.onAdmin = (cmd) => guard('admin', () => desk.run(cmd));
function apply(key) {
  if (!key || key === 'quality') stage.setQuality({ low: 'niedrig', medium: 'mittel', high: 'hoch' }[settings.quality] ?? settings.quality ?? 'mittel');
  if (!key || key === 'volume') guard('sound', () => sound.setVolume(settings.volume ?? 0.7));
  if (!key || key === 'voice') guard('voice', () => sound.setVolume(settings.voice ?? 1, 'ansage')); // der Hafen-Ansager
  if (!key || key === 'keys' || key === 'padKeys') input.bind();
  if (key === 'padKeys') bus.emit('device', { pad: PAD.on, there: PAD.there, kind: PAD.kind }); // ein Tipp, der gerade dasteht, nennt den neuen Knopf
  if (!key || key === 'fps') stats.on = !!settings.fps || params.has('fps');
  // Neuer Name mitten im Spiel. Online sagt ihn das Match allen, auch uns selbst
  if (key === 'name') {
    if (G?.online || busy === 'online') net.rename(settings.name);
    else if (me && me.name !== (settings.name || 'Du')) { const was = me.name; bus.emit('rename', { id: 'me', name: me.name = settings.name || 'Du', was }); }
  }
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
bus.on('spawn', (d) => { if (d.id === 'me' && me) { face(); input.mute(); } }); // der Klick zum Einsteigen ist kein Schuss und beendet nicht den Startschutz
bus.on('match', (d) => {
  if (d.phase === 'play') { if (me) rec.start(); else rec.stop(); }
  if (d.phase === 'end') { guard('bots.level', keepLevel); const clip = rec.stop(); if (mode === 'game') { if (G.online || !me?.alive) startShow(clip); else over = { t: 0, clip }; } } // in der Pause bleibt online die Pause stehen
  if (d.phase === 'play' && (mode === 'end' || mode === 'replay') && G.online && !busy) { topSpeed = 0; input.active = true; input.lock(); setMode('game'); }
});

// Der ganze Raum zieht auf eine andere Karte oder Spielart um, meistens nach der Abstimmung auf der Endtafel. Bis sie geladen ist, bleibt alles stehen, wie es ist.
bus.on('votes', ({ next }) => { if (next) for (const k of ['load', 'light']) entryOf(next.map)?.[k]().catch(() => {}); }); // das Ergebnis steht zwei Sekunden da, so lange kann der Browser die Dateien schon holen
bus.on('next', async () => {
  if (busy) return; // enterRound() läuft schon und nimmt dann gleich das Neue
  const mine = trip;
  busy = 'online';
  try {
    await enterRound();
    if (mode !== 'pause') { input.active = true; input.lock(); begin(); }
  } catch (e) { if (mine === trip) await failed(e, true); } finally { if (mine === trip) busy = ''; }
});

// Verbindung endgültig weg: zurück ins Menü, der Grund steht dort oben
bus.on('net', (d) => { if (d.state === 'gone' && G?.online) leave(); });

/* ------------------------------------------------------------ Bildschleife */
const stats = { on: params.has('fps'), n: 0, t: 0, el: null };

function ticks(dt) {
  acc += dt;
  const n = Math.min(Math.floor(acc / M.tick), 16);
  if (n === 16) acc = n * M.tick; // Rechner kommt nicht nach: lieber kurz langsamer als springen
  for (let i = 1; i <= n; i++) {
    const inputs = (bots && guard('bots.update', () => bots.update(M.tick, G.fighters, G.time))) || new Map();
    if (me) {
      const inp = input.take(me.slot, 5, !me.s.ground);
      if (mode !== 'game' || waiting || over || busy) Object.assign(inp, { f: 0, r: 0, jump: false, jumpTap: false, fire: false, fireTap: false, slide: false, hook: false, hookTap: false, sticker: false });
      // Drehung über die Ticks eines Bildes verteilen, dann fühlen sich Air-Strafes bei 60 Bildern an wie bei 240. Schuss und Haken gehen genau dorthin, wo du beim Drücken hingeschaut hast.
      if (!inp.exact) { inp.yaw = lastYaw + wrap(inp.yaw - lastYaw) * (i / n); inp.pitch = lerp(lastPitch, inp.pitch, i / n); }
      if (map.course || G.mode?.solo) again(inp.reload && mode === 'game');
      if (!me.alive && (inp.fireTap || inp.jumpTap) && G.time - me.deadT > 0.7) { respawn(); inp.fire = inp.fireTap = false; }
      inp.eye = me.view.eye; // die Kamera vom letzten Bild: Der Haken fliegt genau dorthin, wo das Fadenkreuz stand
      inputs.set('me', inp);
      strafe.tick(me.s, inp);
    }
    G.tick(M.tick, inputs);
    if (inputs.get('me')?.sticker) guard('sticker', () => { if (!sticker.place(me) && sticker.far) tips.want('sticker', 6); });
    if (ghost && me?.course?.t0 != null) ghost.record(G.time - me.course.t0, me);
    acc -= M.tick;
  }
  if (n) { lastYaw = input.yaw; lastPitch = input.pitch; }
  G.smooth(clamp(acc / M.tick, 0, 1));
  rec.sample(G.time - M.tick + acc);
}

// R im Parcours: Kurz gedrückt geht es vom letzten Checkpoint weiter, die Uhr läuft. Halten führt an den Start. Steht die Uhr (Start, Ziel), reicht kurz.
function again(on) {
  const was = holdR, idle = me.course?.t0 == null;
  holdR = on ? was + M.tick : 0;
  if (!on || (was && (was >= HOLD || holdR < HOLD))) return;
  if (idle) holdR = HOLD; // schon am Start, weiter halten soll nicht noch mal springen
  G.backToCheckpoint(me, idle || !!was);
}

let shifted = false;
const look = new THREE.Vector3(), from = new THREE.Vector3(), aim = new THREE.Matrix4(), turn = new THREE.Quaternion();
// Einmal je Karte: Wie weit darf die Menükamera in jede Richtung weg (1 = ganz)? Ein Kranbein zieht einfach durchs Bild.
// Vor einer Wand, die alles verdeckt, gleitet sie rechtzeitig näher ran und danach wieder raus, statt zu springen.
const RAIL = 240, SOFT = 12, SEAT = {}; // SEAT: immer dasselbe Objekt, sonst rechnet menuCamera die Fahrt in jedem Bild neu
let rail = null;
function menuRail(c, r, up) {
  const n = 8 / Math.hypot(r, up), open = (s, o, k) => [-1.6, 0, 1.6].every((h) => {
    const x = c[0] + s * r * k, y = c[1] + (up + h) * k, z = c[2] + o * r * k;
    return !world.solid(x, y - 0.6, z, 0.6, 1.2) && [[0, 0], [4, 0], [-4, 0], [0, 2.5], [0, -2.5]].some(([q, v]) => world.sees(x, y, z, c[0] + s * r * n + o * q, c[1] + (up + h) * n + v, c[2] + o * r * n - s * q, true));
  });
  const free = Array.from({ length: RAIL }, (_, i) => { const a = i / RAIL * TAU; let k = 1; while (k > 0.4 && !open(Math.sin(a), Math.cos(a), k)) k -= 0.02; return k > 0.4 ? k : 1; });
  const near = (list, i) => Array.from({ length: SOFT * 2 + 1 }, (_, j) => list[(i + j - SOFT + RAIL) % RAIL]);
  const low = free.map((_, i) => Math.min(...near(free, i)));
  return { map, k: low.map((_, i) => near(low, i).reduce((a, v) => a + v) / (SOFT * 2 + 1)) };
}
function menuCamera(dt) {
  orbit += dt * (silvester.sign ? 0.2 : 1); // solange Zahlen am Himmel stehen, bleibt die Kamera fast stehen
  const a = orbit * 0.05 + 2.5, seat = (silvester.active && map.silvester.menu) || map.menu || SEAT, { at: c = [0, 5.5, -4], r = 25, up = 3.4 } = seat; // an Silvester sitzt sie höher, mit freiem Himmel
  if (rail?.map !== map || rail.seat !== seat) rail = { ...menuRail(c, r, up), seat };
  const u = a / TAU * RAIL, i = Math.floor(u), k = lerp(rail.k[i % RAIL], rail.k[(i + 1) % RAIL], u - i);
  camera.position.set(c[0] + Math.sin(a) * r * k, c[1] + (up + Math.sin(orbit * 0.11) * 1.6) * k, c[2] + Math.cos(a) * r * k);
  camera.lookAt(look.set(...c));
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
  pad.tick(dt);
  if (!G) return;
  dt = film.pace(dt, show?.done);
  // Nach Esc gibt der Browser die Maus erst nach gut einer Sekunde wieder her. So lange steht die Welt still.
  waiting = mode === 'game' && !input.locked && !input.soft && !input.free && !params.has('hand');
  if (waiting && !input.trying) pause(); // Fang gescheitert oder schon wieder weg: nicht ohne Maus herumstehen
  const still = !G.online && (mode === 'pause' || waiting);
  input.drift(dt);
  if (over && mode === 'game' && !waiting) {
    if (!over.t) { const first = (G.ranking?.() ?? [])[0]; bus.emit('call', { to: 'me', big: 'Abpfiff', mid: first === me ? 'Du gewinnst' : `${first?.name} gewinnt`, small: '', tone: '' }); } // erst jetzt: Beim Abpfiff selbst räumt das HUD noch auf
    if ((over.t += dt) > OVER || !me?.alive) startShow(over.clip); else if (over.t < 0.6) { dt *= 0.3; sound.setTime?.(0.3); }
  }
  if (G.online || (mode !== 'pause' && !waiting && !show && !stage.warm.busy)) ticks(dt);
  if (show) { showT += dt; $('#show i').hidden = showT < SKIP && !film.on; guard('show', () => show.update(dt)); if (mode === 'replay' && show.done && !film.on) podium(); }
  const alive = !!me?.alive, playing = alive && mode !== 'menu' && !show;
  if (shifted && mode !== 'menu' && mode !== 'end') { camera.clearViewOffset(); shifted = false; }
  if (show) { show.view(dt, mode === 'end' && intoFree()); }
  else if (playing) {
    const W = logic.WEAPONS?.[me.slot], a = me.ads ?? 0, zoom = weaponView.zoom ?? lerp(1, W?.zoom ?? 1, a * a * (3 - 2 * a));
    input.zoom = lerp(1, zoom, 0.9) * lerp(1, (W?.scope ? (PAD.on ? settings.padScope : settings.scopeSens) : settings.adsSens) ?? 1, a); // im Zielfernrohr gilt ein eigener Faktor, je einer für Maus und Controller
    view.update(dt, me, input.yaw, input.pitch, { fov: settings.fov ?? 105, zoom, kick: weaponView.viewKick, shake: settings.shake ?? 1 });
    topSpeed = Math.max(topSpeed, speedOf(me.s));
  } else if (me && mode !== 'menu') deathCamera(dt);
  else menuCamera(dt);
  camera.updateMatrixWorld();

  const cast = show?.fighters ?? G.fighters, step = still ? 0 : dt * (show?.pace ?? 1); // step = so viel Zeit vergeht in der Welt: keine in der Pause, wenig in der Zeitlupe
  crowd.length = 0;
  for (const f of cast) { f.twist = G.law.twist; crowd.push(f); } // Sonderschicht: auch auf dem Treppchen und im Kill der Runde große Köpfe
  // Der Geist ist nur zu sehen: keine Schritte, kein Mündungsfeuer, keine Treffer
  if (ghost && !show && mode !== 'menu') {
    const c = me?.course;
    guard('coach', () => coach.update(mode === 'pause' ? 0 : dt, me, playing && !waiting, camera.position));
    ghost.update(dt, c?.t0 != null ? G.time - c.t0 - M.tick + acc : null, camera.position, coach.on);
    crowd.push(...ghost.fighters, ...coach.fighters);
  }
  strafe.on = !!ghost && coach.on && !!coach.lesson?.strafe;
  guard('chars.update', () => chars.update(step, crowd, playing ? 'me' : null, camera)); // sonst laufen in der Pause alle auf der Stelle
  guard('weapons.update', () => weaponView.update(step, show ? null : me ?? null, cast));
  guard('fx.update', () => fx.update(step, me, playing));
  if (mode !== 'pause' && !waiting) guard('life', () => life.update(dt, stage.time));
  guard('silvester', () => silvester.update(dt, camera)); // auch in der Pause: Mitternacht wartet nicht
  if ((peek -= dt) <= 0) { peek = 0.2; const s = since(wall()); newYear = s?.t >= (silvester.active ? 3 : 0) && STORE.getItem('hops.gruss') !== String(s.year) ? s.year : 0; }
  if (playing && mode === 'game' && !waiting && (greet -= dt) <= 0 && newYear) { greeted(newYear); bus.emit('call', { to: 'me', big: 'Frohes neues Jahr!', mid: '', small: '', tone: 'vor', sec: 4 }); }
  guard('sticker', () => sticker.update(dt));
  guard('parcel', () => parcel.update(step, show ? show.G ?? null : G, playing ? me : null));
  guard('potato', () => potato.update(step, show ? show.G ?? null : G, playing ? me : null));
  guard('discs', () => discs.update(step, show ? null : G));
  guard('deeds', () => deeds.update(dt, playing && mode === 'game' && !waiting ? me : null));
  guard('tips', () => tips.update(dt, me, playing && mode === 'game' && !waiting));
  guard('duell', () => duell.update(dt, playing && mode === 'game' && !waiting));
  guard('strafe', () => strafe.update(dt, playing && mode === 'game' && !waiting));
  guard('sound', () => {
    sound.listener?.(camera.position.x, camera.position.y, camera.position.z, camera.rotation.y, camera.rotation.x);
    sound.update?.(dt, show ? null : me ?? null, cast, G.match); // mit der Uhr der Runde: Den Anpfiff hört ein Tab im Hintergrund nicht
    const s = me?.s;
    sound.loops?.(playing && mode === 'game' ? { speed: speedOf(s), sliding: s.sliding || s.surf > M.surfMin, wallrun: !!s.run, hook: !!s.hook, ground: s.ground } : { speed: 0, sliding: false, wallrun: false, hook: false, ground: true });
  });
  guard('music', () => music?.update(dt, { me, fighters: cast, left: G.match.left }));
  guard('ui.update', () => ui.update(dt, {
    online: !!G.online, admin: mode === 'menu' ? null : desk.state, hpMax: G.rules.hp, me, map, fighters: G.fighters, match: G.match, speed: me ? speedOf(me.s) : 0, topSpeed, camera, time: G.time, w: me?.w ?? null,
    respawn: me && !me.alive ? Math.max(0, RULES.respawn - (G.time - me.deadT)) : 0, hud: me && logic.hudInfo && me.w ? logic.hudInfo(me, G.time) : null, input,
    again: me?.course?.t0 == null ? 0 : clamp(holdR / HOLD, 0, 1), rules: G.mode?.id ?? 'ffa', goal: me && !show && G.match.phase !== 'end' ? G.mode?.hud?.(me) ?? null : null, photo: radar.best, clip: film.state,
  }));
  if (me && !me.alive && G.match.phase === 'play' && G.time - me.deadT > RULES.respawn) respawn();
  if (mode === 'end') { endT += dt; }

  if (stage.warm.busy) { if (globalThis.HOPS) stage.warm.ready(); return; } // neue Karte: Shader werden noch übersetzt, das alte Bild bleibt so lange stehen
  const blind = globalThis.HOPS?.blind; // nur für Tests: rechnen ohne zu zeichnen
  if (mode === 'game' && !waiting && !show) guard('radar', () => { radar.update(dt, G, me, blind ? null : snap); coach.photo = radar.last; });
  if (blind) return;
  stage.render(dt, still);
  film.frame();
  if (playing) guard('weapons.render', () => weaponView.render?.(renderer));
}

// Foto vom Blitzer: Auf dem Bild ist auch die eigene Figur zu sehen, die sonst nur Schatten wirft
function snap(cam, w, h) {
  chars.update(0, crowd, null, cam);
  const out = stage.photo(cam, w, h);
  chars.update(0, crowd, me?.alive ? 'me' : null, camera);
  return out;
}

// F5 liegt direkt über der 5, und Strg+W ist beim Laufen schnell gedrückt: mitten in der Runde erst nachfragen
addEventListener('beforeunload', (e) => { if (mode === 'game') { e.preventDefault(); e.returnValue = ''; } });

let last = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = clamp((now - last) / 1000, 0, 0.1);
  last = now;
  advance(dt);
  if (stats.on || stats.el) showStats(dt);
}
function showStats(dt) {
  stats.el ??= Object.assign(document.body.appendChild(document.createElement('div')), { style: 'position:fixed;left:8px;top:50%;font:12px/1.4 ui-monospace,monospace;color:#fff;background:#0008;padding:4px 8px;white-space:pre;pointer-events:none;z-index:9' });
  stats.el.hidden = !stats.on;
  stats.n++; stats.t += dt; stats.max = Math.max(stats.max ?? 0, dt);
  if (stats.t < 0.5) return;
  const i = renderer.info.render, s = me?.s;
  stats.el.textContent = `${Math.round(stats.n / stats.t)} Bilder/s, längstes ${(stats.max * 1000).toFixed(0)} ms\n${i.calls} Aufrufe, ${(i.triangles / 1000).toFixed(0)}k Dreiecke${s ? `\n${s.x.toFixed(1)} ${s.y.toFixed(1)} ${s.z.toFixed(1)}  ${speedOf(s).toFixed(1)} m/s` : ''}`;
  stats.n = stats.t = stats.max = 0;
}

/* ------------------------------------------------------------------- Start */
// Das Ladebild rückt dorthin, wo das Menü Platz lässt und gleich der Kran mit dem Logo zu sehen ist
function beside(f) {
  const s = $('#boot section');
  if (!f || !s) return;
  // Im schmalen Fenster bleibt über dem Menü nur ein Streifen, dort haben bloß Text und Schute Platz
  const [mid, high] = f.h < innerHeight / 2 ? [0.68, 0.24] : [0.5, 1], k = Math.min(1, (f.w - 32) / ($('#boot div').offsetWidth * 1.12), f.h / innerHeight / high);
  s.style.transformOrigin = `50% ${mid * 100}%`;
  s.style.transform = `translate(${f.x + (f.w - innerWidth) / 2}px, ${f.y + f.h / 2 - innerHeight * mid}px) scale(${k})`;
}
// Jede Figur rechnet beim ersten Mal ihr Modell aus: eine je Stück. Beginnt dabei eine andere Runde, kümmert die sich selbst
const dressed = new WeakSet();
async function figures() {
  const g = G;
  if (dressed.has(g)) return;
  for (let i = 1; await air(), G === g && i <= g.fighters.length; i++) {
    guard('chars.update', () => chars.update(0, g.fighters.slice(0, i), me ? 'me' : null, camera));
    progress(0.7 + 0.2 * i / g.fighters.length, 'Waffen werden geölt');
  }
  dressed.add(g);
}
// Das Menü steht schon und nimmt Klicks an. Die Welt dahinter entsteht in Stücken.
progress(0.65, 'Möwen werden verscheucht');
apply();
guard('warm', () => stage.warm.start((...a) => weaponView.warm?.(...a))); // Shader übersetzt der Treiber nebenher, solange hier die Karte entsteht
busy = false; // ab jetzt darf play() laufen, es wartet auf alles, was noch fehlt
const first = openMap(params.get('map') ?? settings.map);
first.catch(() => { input.active = false; input.unlock(); }); // Karte nicht da: Der Fehler steht im Ladebild (bootFail), dafür muss die Maus wieder frei sein
duell.ready(); // vor dem frühen Klick: Der holt dem Duell dann nur die Maus
early?.(play);
await first;
await air();
do {
  while (busy === 'solo') await painted(); // wer schon geklickt hat, landet gleich im Spiel
  if (!G) { newRound({ withMe: false }); if (!busy) setMode('menu'); } // wer gerade noch verbindet, sieht solange die Bots kämpfen
  await figures();
  advance(0.016); // rechnet das erste Bild schon aus, gezeichnet wird es erst, wenn alle Shader fertig sind
  const began = performance.now();
  await stage.warm.ready((k) => progress(0.9 + 0.1 * k, performance.now() - began > 3000 && 'Grafikkarte macht sich warm')); // unter Windows dauert das beim ersten Mal einige Sekunden
} while (busy === 'solo');
advance(0.016);
canvas.style.visibility = '';
progress(1);
$('#boot').classList.add('weg');
setTimeout(() => $('#boot')?.remove(), 600);

globalThis.HOPS = { film, duell, tips, coach, pad, assist, radar, sticker, life, silvester, stage, scene, camera, input, bus, view, fx, ui, sound, music, chars, weaponView, settings, logic, MAPS, advance, play, pause, resume, leave, respawn, fullscreen, speedOf, get G() { return G; }, get ghost() { return ghost; }, get net() { return net; }, deeds, get me() { return me; }, get mode() { return mode; }, get show() { return show; }, rec, get world() { return world; }, get map() { return map; }, get bots() { return bots; } };
if (!params.has('hand')) requestAnimationFrame((t) => { last = t; frame(t); });
