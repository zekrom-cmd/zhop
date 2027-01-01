// Probierseite für die Musik: Anlage an, Szene wählen, am Schwung ziehen. Kein Spiel, keine Grafik-Maschine, nur die echte Musik.
// Die Seite tut so, als wäre sie das Spiel: ein Kämpfer (ich), ein zweiter, der nebenher rennt, und der echte Ereignis-Verteiler.
import { createMusic } from '../index.js';
import { STEMS, PARTS, SLOT, STEP, TOP, BASS, THEME, RIFF, PODIUM, slot } from '../score.js';
import { createBus } from '../../../js/bus.js';
import { LEVELS, newFlow, flowStep } from '../../../js/flow.js';
import('../../ui/fonts.js').catch(() => {}); // Schrift aus dem Spiel. Fehlt sie, übernimmt Impact

const $ = (id) => document.getElementById(id), clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const setText = (el, v) => { if (el._t !== v) { el._t = v; el.textContent = v; } };
const setVar = (el, k, v) => { const f = typeof v === 'number' ? v.toFixed(3) : v; if (el['_' + k] !== f) { el['_' + k] = f; el.style.setProperty(k, f); } };
const setClass = (el, k, v) => { if (el['_c' + k] !== v) { el['_c' + k] = v; el.classList.toggle(k, v); } };
const calm = matchMedia('(prefers-reduced-motion: reduce)');

/* ------------------------------------------------------------ Das Spiel, so klein es geht */
const RESPAWN = 2.4, ROUND = 300, RATE = 0.091, MAG = 32, RELOAD = 1.55, FAR = 8, RUN = 9.6; // Werte aus js/game.js, modules/weapons/logic.js (Niethammer) und js/move.js
const NAMES = LEVELS.map((l, i) => (i ? l.name : 'Steht')); // Stufe 0 hat im Spiel keinen Namen
const body = (x = 0, z = 0) => ({ x, y: 0, z, vx: 0, vy: 0, vz: 0, ground: true, surf: 0, time: 0 });
const me = { id: 'me', kind: 'me', alive: true, flow: newFlow(), s: body() }, runner = { id: 'nachbar', kind: 'bot', alive: true, flow: newFlow(), s: body(FAR) };
const bus = createBus(), settings = { music: 0.5 }, sound = { context: null, music: null, voices: [] };
// Die Musik fängt sofort an zu rechnen, auch wenn noch kein Ton erlaubt ist. So ist nach dem Klick schon etwas fertig.
const music = createMusic({ sound, bus, settings });

let ctx = null, amp = null, master = null, ear = null, bins = null, on = false;
let left = ROUND, deadFor = 0, holding = false, burst = 0, nextShot = 0, mag = MAG, steps = false, way = 0, turn = 0, tapeT = 0, tape = 1, tapeAt = 0;

/* ------------------------------------------------------------ Anlage */
// Kennlinie aus der Klang-Maschine der Waffen: bis 0,75 unverändert, darüber biegt sie weich ab
const LIMIT = Float32Array.from({ length: 8193 }, (_, i) => { const x = (i / 4096 - 1) * 4, a = Math.abs(x); return Math.sign(x) * (a < 0.75 ? a : 0.75 + 0.23 * Math.tanh((a - 0.75) / 0.23)); });
function power() {
  const AC = globalThis.AudioContext ?? globalThis.webkitAudioContext;
  if (!AC) throw new Error('kein Web Audio');
  try { ctx = new AC({ sampleRate: 44100, latencyHint: 'interactive' }); } catch { ctx = new AC(); }
  const gain = (v, to) => { const g = ctx.createGain(); g.gain.value = v; if (to) g.connect(to); return g; };
  master = gain(0.7, ctx.destination);
  ear = ctx.createAnalyser(); ear.fftSize = 2048; ear.smoothingTimeConstant = 0.7; ear.minDecibels = -82; ear.maxDecibels = -18; ear.connect(master);
  const limit = ctx.createWaveShaper(); limit.curve = LIMIT; limit.connect(ear);
  const pre = gain(0.25, limit); // die Kennlinie reicht bis zur vierfachen Aussteuerung
  const input = gain(1, pre), comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -16; comp.knee.value = 10; comp.ratio.value = 4; comp.attack.value = 0.003; comp.release.value = 0.14; comp.connect(gain(1.15, pre)); // Schüsse und Schritte gehen wie im Spiel hier durch
  amp = { game: comp, gain }; bins = new Uint8Array(ear.frequencyBinCount);
  sound.context = ctx; sound.music = input;
}

/* ------------------------------------------------------------ Echte Klänge aus dem Waffenmodul */
// Der Arbeiter rechnet nur, was bestellt wird. Kommt er nicht, bleibt es stumm, die Musik duckt sich trotzdem weg.
const kit = { shot: [], step: [], asked: false };
function order() {
  if (kit.asked) return;
  kit.asked = true;
  const want = [...[0, 1, 2, 3, 4].map((v) => ['ar.shot', v]), ...[0, 1, 2, 3, 4, 5].map((v) => ['step.stone', v])];
  try {
    const w = new Worker(new URL('../../weapons/sound/worker.js', import.meta.url), { type: 'module' });
    let open = want.length;
    w.onerror = (e) => { e.preventDefault?.(); w.terminate(); };
    w.onmessage = ({ data }) => {
      if (data.list) return w.postMessage(want);
      if (!data.name) return;
      if (data.ch) { const b = ctx.createBuffer(data.ch.length, data.ch[0].length, 44100); data.ch.forEach((c, i) => b.copyToChannel(c, i)); kit[data.name === 'ar.shot' ? 'shot' : 'step'].push(b); }
      if (!--open) w.terminate();
    };
  } catch { /* dann eben ohne */ }
}
function play(list, level, wob, at = null) {
  if (!$('echt').checked || !list.length || !settings.music) return;
  const s = ctx.createBufferSource(), g = amp.gain(level); let end = g;
  s.buffer = list[Math.floor(Math.random() * list.length)]; s.playbackRate.value = 1 + (Math.random() * 2 - 1) * wob; s.connect(g);
  if (at) { g.channelCount = 1; g.channelCountMode = 'explicit'; end = ctx.createPanner(); end.panningModel = 'HRTF'; end.rolloffFactor = 0; end.positionX.value = at.x; end.positionY.value = at.y - 1.2; end.positionZ.value = at.z; g.connect(end); }
  end.connect(amp.game); s.start();
  s.onended = () => { s.disconnect(); g.disconnect(); end.disconnect(); };
}

/* ------------------------------------------------------------ Szenen */
const scene = () => music.state.scene;
function go(name) {
  if (!on) return;
  if (name === 'match') { me.alive = true; deadFor = 0; left = ROUND; bus.emit('match', { phase: 'play' }); }
  if (name === 'replay') { tapeT = 0; tape = 1; tapeAt = 0; me.s.time = 0; }
  if (name !== 'match' && name !== 'pause') { release(); me.alive = true; deadFor = 0; }
  music.setScene(name);
}
const resume = () => music.setScene('match'); // ohne neues match-Ereignis geht dieselbe Runde weiter
function fall() {
  if (scene() !== 'match' || !me.alive) return;
  me.alive = false; me.flow = newFlow(); deadFor = RESPAWN; release();
  bus.emit('kill', { from: runner.id, to: 'me' });
}
function setFlow(v) {
  me.flow.v = v;
  flowStep(me.flow, me.s, 0); // die echte Regel aus dem Spiel, nur ohne vergehende Zeit. So hängt auch der Rückweg der Stufen wie dort nach
  if (scene() === 'pause') resume(); else if (scene() !== 'match') go('match');
}
const hold = () => { if (scene() === 'match' && me.alive && !holding) { holding = true; nextShot = Math.max(nextShot, ctx.currentTime); order(); } };
const release = () => { holding = false; burst = 0; };
function fire(t) {
  if (burst && t > burst) release();
  if (!holding) { if (t > nextShot + 0.4) mag = MAG; return; }
  while (nextShot <= t) {
    if (t - nextShot > 0.3) nextShot = t;
    bus.emit('shot', { id: 'me', slot: 0, ox: me.s.x, oy: 1.62, oz: me.s.z, rays: [] });
    play(kit.shot, 0.8, 0.03);
    nextShot += --mag > 0 ? RATE : RELOAD;
    if (mag <= 0) mag = MAG;
  }
}
// Einer rennt im Kreis um mich herum, 8 m weit weg
function jog(dt) {
  const s = runner.s;
  turn += RUN / FAR * dt; s.x = Math.cos(turn) * FAR; s.z = Math.sin(turn) * FAR; s.vx = -Math.sin(turn) * RUN; s.vz = Math.cos(turn) * RUN;
  if ((way += RUN * dt) >= 2.3) { way -= 2.3; play(kit.step, 0.24 * 2.8 * (3 / FAR) ** 0.65 * 0.32 * 0.75 * (0.88 + Math.random() * 0.24), 0.03, s); }
}
// Wiederholung: alle paar Sekunden Zeitlupe, so langsam wie in js/show.js
function reel(dt) {
  tapeAt += dt; const slow = tapeAt % 6.4 > 2.6 && tapeAt % 6.4 < 5.2;
  tape += ((slow ? 0.26 : 1) - tape) * (1 - Math.exp(-dt * (slow ? 9 : 6)));
  me.s.time = tapeT += dt * tape;
}

/* ------------------------------------------------------------ Mitlesen, wer gerade spielt */
// Das Deck bucht jedes Fach genau eine Fachlänge im Voraus. Springt state.slot weiter, beginnt also das Fach, das davor gebucht wurde.
const WHO = { beat: 'kick', tick: 'kick', hats: 'kick', brk: 'kick', ride: 'kick', mbeat: 'kick', lauer: 'kick', 'bass.lang': 'diesel', 'bass.roll': 'diesel', 'bass.tief': 'diesel', bass: 'horn', fern: 'horn', stab: 'klavier', lead: 'klavier', pad: 'klavier', bell: 'glocke', hey: 'crew', ho: 'crew', hum: 'crew', gull: 'moewe' };
const BEATS = { beat: [0, 4, 10, 12, 16, 20, 26, 28], mbeat: [0, 16], lauer: [0, 3, 16, 19], tusch: [0, 2, 8, 10, 16, 18], hats: [], brk: [], ride: [], tick: [], pad: [0], hum: [0] };
const inSlot = (notes, from) => notes.filter(([s]) => s >= from && s < from + 32).map(([s]) => s - from);
function cues(part, i, n) {
  const out = [], add = (who, stem, clip, list) => { for (const s of list.length ? list : [-1]) out.push({ who, stem, clip, t: s * STEP }); };
  if (part === 'tusch') { if (i) add('horn', 'ehre', 'tusch', [14.5]); else { add('kick', 'ehre', 'tusch', BEATS.tusch); add('horn', 'ehre', 'tusch', BEATS.tusch); } return out; }
  for (const e of slot(part, i, n, () => 0.5)) {
    const [kind, a] = e.name.split('.');
    if (kind === 'ehre') { add('klavier', e.stem, e.name, inSlot(PODIUM, i * 32)); add('horn', e.stem, e.name, [0, 16]); continue; }
    const who = WHO[`${kind}.${a}`] ?? WHO[kind];
    if (who) add(who, e.stem, e.name, BEATS[kind] ?? (kind === 'bass' ? BASS[a]?.map(([s]) => s) ?? [0, 16] : kind === 'lead' ? (a === 'riff' ? inSlot(RIFF, (i % 4) * 32) : inSlot(THEME, i * 32)) : [e.t / STEP]));
  }
  return out;
}
let seen = { part: null, slot: -1, scene: '' }, booked = [], count = 0, now = [], due = [];
function follow(st, t) {
  if (st.part === seen.part && st.slot === seen.slot) return;
  const cut = st.scene !== seen.scene || (st.slot <= 1 && seen.slot !== PARTS[seen.part]?.chords.length); // neues Deck statt Übergang
  if (cut) { booked = []; count = 0; now = []; due = []; }
  seen = st;
  if (!st.part || !st.slot) return;
  booked.push([st.part, st.slot - 1, count++]); booked = booked.slice(-2);
  if (booked.length === 2) { now = cues(...booked[0]); due = now.filter((c) => c.t >= 0).map((c) => ({ ...c, at: t + c.t })).sort((a, b) => a.at - b.at); }
}
const loud = (stem, level) => !STEMS[stem].db || STEMS[stem].db[level] !== null;

/* ------------------------------------------------------------ Die Kapelle */
// Was sie auf dem Zettel stehen haben: does(Stufe, Szene) wenn sie spielen, sonst die Ausrede (off).
// ab = ab dieser Stufe im Dienst, fern = darunter leise aus dem Container nebenan zu hören. Das zählt noch nicht als Dienst.
const BAND = [
  { id: 'kick', name: 'Kick und Snare', stems: ['beat'], at: [35, 5, 29], off: 'zählt leise mit', does: (l, s) => (s === 'menu' ? 'halbes Tempo' : s === 'replay' ? 'mit Herzklopfen' : s === 'podium' ? 'schunkelt mit' : ['nur Grundbeat', 'dazu die Kette', 'dazu Breakbeat', 'dazu Breakbeat', 'volles Blech'][l]) },
  { id: 'diesel', name: 'Schiffsdiesel', stems: ['bass0', 'bass1'], at: [70, 5, 27], off: 'wird geölt', does: (l, s) => (l && (s === 'match' || s === 'pause') ? 'rollt' : 'brummt so hin') },
  { id: 'klavier', name: 'Schifferklavier', stems: ['skank', 'lead'], ab: 2, fern: 'übt nebenan', at: [3, 5, 26], off: 'sucht die Noten', does: (l, s) => (s === 'menu' ? 'hält lange Töne' : s === 'podium' ? 'gibt den Ton an' : l === TOP ? 'spielt vorneweg' : 'hält dagegen') },
  { id: 'horn', name: 'Nebelhorn', stems: ['bass3'], at: [6, 41, 25], off: 'wartet auf Nebel', does: (l, s) => (s === 'menu' ? 'grüßt von fern' : s === 'podium' ? 'kommt zu spät' : 'macht den Bass') },
  { id: 'glocke', name: 'Glockenboje', stems: ['bells'], at: [71, 41, 24], off: 'dümpelt', does: (l, s) => (s === 'menu' ? 'spielt das Lied' : 'bimmelt mit') },
  { id: 'crew', name: 'Mannschaft', stems: ['crew'], fern: 'summt nebenan', at: [34, 41, 30], off: 'steht am Kiosk', does: (l, s) => (s === 'menu' || s === 'replay' ? 'summt' : 'ruft Hey') },
  { id: 'moewe', name: 'Möwe', stems: ['crew'], at: [59, 66, 16], off: 'klaut Pommes', does: (l, s, solo) => (solo ? 'schreit!' : 'wartet aufs Solo') },
];
const SVG = 'http://www.w3.org/2000/svg';
const figure = (id) => { const s = document.createElementNS(SVG, 'svg'), u = document.createElementNS(SVG, 'use'); s.setAttribute('viewBox', '0 0 64 64'); s.setAttribute('aria-hidden', 'true'); u.setAttribute('href', `#i-${id}`); s.append(u); return s; };
for (const m of BAND) {
  const li = document.createElement('li'), text = document.createElement('div'), b = document.createElement('b'), stamp = document.createElement('em');
  m.line = document.createElement('span'); b.textContent = m.name; stamp.textContent = 'Im Dienst'; text.append(b, m.line);
  li.append(figure(m.id), text, stamp); $('band').append(li); m.row = li;
  m.toy = figure(m.id); m.toy.style.cssText = `--x:${m.at[0]}%;--y:${m.at[1]}%;--b:${m.at[2]}%`; m.hop = 0;
}
for (const id of ['crew', 'horn', 'glocke', 'moewe', 'klavier', 'diesel', 'kick']) $('innen').append(BAND.find((m) => m.id === id).toy); // hinten zuerst

function roster(st, t, dt) {
  const hits = {}, live = st.part && settings.music > 0 && on;
  while (due.length && due[0].at <= t) { const c = due.shift(); if (loud(c.stem, st.level) && music.bank.has(c.clip)) hits[c.who] = 1; }
  let sum = 0;
  for (const m of BAND) {
    const mine = now.filter((c) => c.who === m.id && loud(c.stem, st.level) && music.bank.has(c.clip)), round = st.scene === 'match' || st.scene === 'pause';
    // In der Runde sagt die Stufe, wer dran ist. In den anderen Szenen steht es im laufenden Fach
    const an = !!live && (round ? st.level >= (m.ab ?? 0) && m.stems.some((k) => loud(k, st.level)) && (!st.open || mine.length > 0) : mine.length > 0), solo = m.id === 'moewe' && mine.length > 0;
    setClass(m.row, 'an', an); setClass(m.toy, 'an', an);
    setText(m.line, an ? m.does(st.level, st.scene, solo) : (live && round && st.level < 2 && m.fern) || m.off);
    m.hop = calm.matches || !an ? 0 : hits[m.id] ? 1 : m.hop * Math.exp(-dt / 0.09); if (m.hop < 0.01) m.hop = 0;
    setVar(m.toy, '--p', m.hop); setVar(m.row, '--p', m.hop); sum += an;
  }
  setText($('besetzt'), `${sum} von ${BAND.length}`);
}

/* ------------------------------------------------------------ Anzeigen */
const COLORS = ['#e5432a', '#0f5aa6', '#f2ae1e', '#0e9488', '#f1f0ea', '#7b3257', '#2e8540'], COLS = 15, ROWS = 6, heights = new Float32Array(COLS);
const pen = $('tanz').getContext('2d');
// Je Frequenzband ein Stapel kleiner Container. Der oberste rutscht hoch und runter, darunter stehen ganze.
function dance(dt) {
  const el = $('tanz'), r = Math.min(3, devicePixelRatio || 1), w = el.clientWidth, h = el.clientHeight;
  if (el.width !== Math.round(w * r)) el.width = Math.round(w * r);
  if (el.height !== Math.round(h * r)) el.height = Math.round(h * r);
  pen.setTransform(r, 0, 0, r, 0, 0); pen.clearRect(0, 0, w, h);
  if (ear && on) ear.getByteFrequencyData(bins);
  const cw = w / COLS, bh = h / (ROWS + 0.4), hz = (ctx?.sampleRate ?? 44100) / 2048, f = (i) => 38 * (13000 / 38) ** (i / COLS);
  for (let i = 0; i < COLS; i++) {
    let v = 0;
    if (ear && on) { const a = Math.max(1, Math.floor(f(i) / hz)), b = Math.max(a + 1, Math.ceil(f(i + 1) / hz)); for (let k = a; k < b; k++) v = Math.max(v, bins[k]); }
    const goal = v / 255 * ROWS, k = calm.matches ? 1.6 : goal > heights[i] ? 0.03 : 0.16;
    heights[i] += (goal - heights[i]) * (1 - Math.exp(-dt / k));
    for (let y = heights[i], row = Math.ceil(y) - 1, top = true; row >= 0; row--, top = false) {
      const up = top ? y : row + 1; if (up < 0.12) break;
      const X = i * cw + 1, Y = h - up * bh, W = cw - 2, c = COLORS[(i * 3 + row * 2) % COLORS.length];
      pen.fillStyle = c; pen.fillRect(X, Y, W, bh);
      pen.fillStyle = 'rgb(0 0 0/.14)'; for (let x = 4; x < W - 2; x += 5) pen.fillRect(X + x, Y + 2, 1.5, bh - 4);
      pen.fillStyle = 'rgb(255 255 255/.32)'; pen.fillRect(X, Y, W, 1.5); pen.fillStyle = 'rgb(0 0 0/.32)'; pen.fillRect(X, Y + bh - 1.5, W, 1.5);
    }
  }
}
const mmss = (s) => { const t = Math.ceil(s); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
const DOORWAY = ['Tür zu. Klingt wie eine Feier, zu der du nicht eingeladen bist.', 'Ein Spalt offen. Der Diesel rollt.', 'Halb offen. Das Schifferklavier mischt sich ein.', 'Fast offen. Das Nebelhorn hat eine Meinung.', 'Tür auf. Du stehst direkt davor, selber schuld.'];
function words(st) {
  if (!on) return ctx ? 'Strom weg. Die Kapelle spielt im Kopf weiter.' : 'Erst Strom, dann Musik.';
  if (!settings.music) return 'Regler auf null. Sauberer Feierabend.';
  if (st.scene === 'menu') return 'Halbes Tempo, offene Tür. Zieh am Schwung, dann geht die Runde los.';
  if (st.scene === 'pause') return 'Plane runter. Dahinter wird einfach weitergespielt.';
  if (st.scene === 'podium') return 'Erst der Tusch, dann wird nach Vorschrift geschunkelt.';
  if (st.scene === 'replay') return `Das Band läuft mit ${Math.round(st.speed * 100)} Prozent.`;
  if (st.dead) return 'Umgefallen. Tür zu, Ruhe im Karton.';
  if (st.level > me.flow.level) return left < 30 ? 'Endspurt. Unter Stufe 2 geht jetzt nichts mehr.' : 'Anlauf. Die ersten Takte gibt es Stufe 2 geschenkt.';
  return DOORWAY[st.level];
}
let door = 0, spin = 0, told = '', born = performance.now();
function paint(st, dt) {
  const round = st.scene === 'match' || st.scene === 'pause', live = on && settings.music > 0;
  // Außerhalb der Runde steht die Tür offen, nach dem Umfallen ist sie sofort zu. Genau so rechnet es auch index.js
  const goal = !on || (round && st.dead) ? 0 : round ? st.door / TOP : 1;
  if (calm.matches) door = Math.round(goal * TOP) / TOP; else door += (goal - door) * (1 - Math.exp(-dt / 0.07));
  if (Math.abs(goal - door) < 0.002) door = goal;
  // Am echten Container geht die rechte Tür zuerst auf, die linke klemmt darunter
  setVar($('kasten'), '--auf', door); setVar($('kasten'), '--wr', clamp(door * 1.15, 0, 1) * 99); setVar($('kasten'), '--wl', clamp(door * 1.15 - 0.15, 0, 1) * 99);
  setClass($('kasten'), 'pausiert', on && st.scene === 'pause');
  if (live && !calm.matches) { spin = (spin + dt * 150 * st.speed) % 360; $('spule1').setAttribute('transform', `rotate(${spin.toFixed(1)} 21 21)`); $('spule2').setAttribute('transform', `rotate(${spin.toFixed(1)} 57 21)`); }

  setText($('titel'), !on ? 'Noch nichts' : music.title || 'Ruhe'); setText($('stufe'), String(live && round ? st.level : 0)); setText($('spruch'), words(st));
  const all = st.ready + st.open, late = !all && performance.now() - born > 35000;
  setClass($('balken'), 'fertig', !!all && !st.open); $('spuren').hidden = !!all && !st.open;
  setVar($('fuellung'), '--v', all ? st.ready / all : 0);
  setText($('spuren'), all ? `noch ${st.open} von ${all} Spuren` : late ? 'Arbeiter kommt nicht' : 'Spuren werden gezählt');

  for (const b of document.querySelectorAll('[data-szene]')) { const v = String(on && (b.dataset.szene === st.scene || (b.dataset.szene === 'match' && st.scene === 'pause'))); if (b.getAttribute('aria-pressed') !== v) b.setAttribute('aria-pressed', v); }
  $('pause').disabled = !round; setText($('pausewort'), st.scene === 'pause' ? 'Weiter' : 'Pause'); setText($('pausezeile'), st.scene === 'pause' ? 'Plane hoch' : 'Plane runter');
  $('faelle').disabled = !on || st.scene !== 'match'; $('fallzeile').hidden = on && st.scene === 'match';
  const idle = !me.alive; $('schuss').disabled = $('tod').disabled = idle;
  setText($('todzeile'), idle ? `Steht auf in ${Math.max(0, deadFor).toFixed(1).replace('.', ',')} s` : 'Steht nach 2,4 s wieder');
  setText($('schusszeile'), !holding ? 'Gedrückt halten' : nextShot - ctx.currentTime > RATE * 1.5 ? 'Lädt nach' : `Noch ${mag} Schuss`);
  setText($('schrittzeile'), steps ? 'Rennt um dich herum' : 'Einer rennt, 8 m weg'); $('schritte').setAttribute('aria-pressed', String(steps));
  const rush = left < 30; setText($('endzeile'), rush ? `Noch ${mmss(left)}` : 'Glocke und Endspurt'); $('ende').setAttribute('aria-pressed', String(rush));

  // Der Hebel zeigt, was das Spiel weiß. Beim Umfallen fällt er mit
  const F = me.flow, range = $('schwung'), word = `${NAMES[F.level]}, ${Math.round(F.v * 100)} %`;
  if (Math.abs(range.value - F.v) > 0.004) range.value = F.v;
  setVar(range, '--v', F.v); setText($('schwungwort'), word); if (range._w !== word) range.setAttribute('aria-valuetext', range._w = word);
  [...$('stufen').children].forEach((b, i) => { const v = String(i === F.level); if (b.getAttribute('aria-pressed') !== v) b.setAttribute('aria-pressed', v); });

  // Vorleser bekommen nur Wechsel mit, nicht jedes Bild
  const say = !on ? '' : `${music.title || 'Ruhe'}. ${round ? `Stufe ${st.level}.` : ''}`;
  if (say !== told) { told = say; clearTimeout(paint.wait); paint.wait = setTimeout(() => { $('ansage').textContent = told; }, 600); }
}

/* ------------------------------------------------------------ Jedes Bild */
let last = performance.now();
function tick() {
  const time = performance.now(), dt = clamp((time - last) / 1000, 0.001, 0.5); last = time;
  if (on) {
    const s = scene();
    if (s === 'match') {
      if (!me.alive && (deadFor -= dt) <= 0) me.alive = true;
      if ((left -= dt) <= 0) left = ROUND; // Verlängerung, hier pfeift keiner ab
      if (steps) jog(dt);
      fire(ctx.currentTime);
    } else if (s === 'replay') reel(dt);
    music.update(dt, { me, fighters: s === 'replay' ? [me] : steps ? [me, runner] : [me], left });
    if (!music.state.open && music.state.ready) order();
  }
  const st = music.state;
  if (on) follow(st, ctx.currentTime);
  roster(st, ctx?.currentTime ?? 0, dt); paint(st, dt); dance(dt);
}
const frame = () => { tick(); requestAnimationFrame(frame); };
setInterval(() => { if (document.hidden) tick(); }, 400); // im Hintergrund steht das Bild, die Musik soll weiterlaufen

/* ------------------------------------------------------------ Knöpfe */
async function switchOn() {
  try {
    if (!ctx) power();
    on = true; $('start').hidden = true; $('aus').hidden = false; $('hebel').disabled = $('szenen').disabled = false;
    $('schwung').focus({ preventScroll: true });
    await ctx.resume();
  } catch (e) { on = false; $('start').hidden = false; $('aus').hidden = true; setText($('startzeile'), 'Dieser Browser gibt keinen Ton her.'); console.warn('Probierseite:', e?.message ?? e); }
}
function switchOff() {
  release(); on = false; ctx.suspend();
  $('start').hidden = false; $('aus').hidden = true; $('hebel').disabled = $('szenen').disabled = $('faelle').disabled = true; setText($('startzeile'), 'Geht genau da weiter.');
  $('start').focus({ preventScroll: true });
}
NAMES.forEach((name, i) => {
  const b = document.createElement('button'), n = document.createElement('small'); b.type = 'button'; n.textContent = i; b.append(n, name); b.setAttribute('aria-pressed', String(!i)); b.addEventListener('click', () => setFlow(LEVELS[i].at)); $('stufen').append(b);
  if (i) { const s = document.createElement('span'); s.textContent = i; s.style.setProperty('--a', LEVELS[i].at); s.setAttribute('aria-hidden', 'true'); $('schiene').append(s); }
});
$('start').addEventListener('click', switchOn); $('aus').addEventListener('click', switchOff);
for (const b of document.querySelectorAll('[data-szene]')) b.addEventListener('click', () => go(b.dataset.szene));
$('pause').addEventListener('click', () => (scene() === 'pause' ? resume() : (release(), music.setScene('pause'))));
$('schwung').addEventListener('input', (e) => setFlow(+e.target.value));
$('tod').addEventListener('click', fall);
$('ende').addEventListener('click', () => { left = left < 30 ? ROUND : 29.9; });
$('schritte').addEventListener('click', () => { steps = !steps; order(); });
const volume = () => { settings.music = +$('laut').value; setVar($('laut'), '--v', settings.music); setText($('lautwort'), settings.music ? `${Math.round(settings.music * 100)} %` : 'Aus'); $('laut').setAttribute('aria-valuetext', $('lautwort').textContent); };
$('laut').addEventListener('input', volume); volume();

// Schießen: Maus, Finger oder Leertaste halten. Wer nur klicken kann (Vorleser), bekommt einen kurzen Stoß
const gun = $('schuss');
gun.addEventListener('pointerdown', (e) => { if (e.button) return; gun.setPointerCapture?.(e.pointerId); hold(); });
for (const k of ['pointerup', 'pointercancel', 'lostpointercapture', 'blur']) gun.addEventListener(k, release);
gun.addEventListener('contextmenu', (e) => e.preventDefault());
gun.addEventListener('keydown', (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); hold(); } });
gun.addEventListener('keyup', (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); release(); } });
gun.addEventListener('click', (e) => { if (!e.detail && !holding) { hold(); if (holding) burst = ctx.currentTime + 0.8; } });
document.addEventListener('visibilitychange', () => { release(); if (!document.hidden && on) ctx.resume().catch(() => {}); });
addEventListener('pointerdown', () => { if (on && ctx.state !== 'running') ctx.resume().catch(() => {}); });

$('start').disabled = false; setText($('startzeile'), 'Bis dahin ist hier Ruhe.');
globalThis.PROBE = { music, me, bus, settings, sound, kit, get ear() { return ear; }, get steps() { return steps; }, get left() { return left; }, get door() { return door; }, get on() { return on; } }; // zum Prüfen
requestAnimationFrame(frame);
