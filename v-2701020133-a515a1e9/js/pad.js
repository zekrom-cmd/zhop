// Controller: liest den Gamepad aus, macht daraus Tasten ('Pad0', 'Pad1' ...) und Blickdrehung und lässt ihn vibrieren.
// Der obere Teil baut kein DOM und läuft auch in Node. Die Nummern sind die der Gamepad API (mapping 'standard').
import { clamp } from './math.js';

// on = zuletzt kam etwas vom Controller (danach richten sich Beschriftungen und Zielhilfe), there = einer ist angeschlossen, held = gerade ist ein Knopf gedrückt
export const PAD = { on: false, there: false, kind: 'xbox' /* oder 'ps' */, held: false,
  keys: null /* die geltende Belegung, settings.padKeys */, grab: null /* (code) => ...: bekommt den nächsten Knopf, solange neu belegt wird */ };

// Vorgabe, umstellbar in den Optionen (settings.padKeys). Springen und Haken liegen auf den Schultern, Sliden auch auf dem rechten Stick: So bleibt der Daumen beim Hüpfen am Zielen
export const PAD_KEYS = {
  jump: ['Pad4', 'Pad0'], slide: ['Pad11', 'Pad1'], hook: ['Pad5'], fire: ['Pad7'], ads: ['Pad6'], reload: ['Pad2'],
  next: ['Pad3', 'Pad15'], prev: ['Pad14'], last: ['Pad13'], sticker: ['Pad12'], scores: ['Pad8'], pause: ['Pad9'],
  slot1: [], slot2: [], slot3: [], slot4: [], slot5: [], inspect: [],
};
const keysOf = (act) => (PAD.keys ?? PAD_KEYS)[act];
const isPause = (code) => !!keysOf('pause')?.includes(code) || (!keysOf('pause')?.length && code === 'Pad9');
export const padSkip = () => keysOf('scores')?.[0] ?? 'Pad8'; // in der Fahrschule eine Station auslassen, die Rangliste gibt es dort nicht

const NAMES = {
  xbox: ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'Ansicht', 'Menü', 'L3', 'R3'], // ab 12 das Steuerkreuz, dann was der Browser sonst noch meldet
  ps: ['✕', '○', '□', '△', 'L1', 'R1', 'L2', 'R2', 'Create', 'Options', 'L3', 'R3'],
};
const CROSS = ['Steuerkreuz hoch', 'Steuerkreuz runter', 'Steuerkreuz links', 'Steuerkreuz rechts'], STICK = { forward: 'Stick hoch', back: 'Stick runter', left: 'Stick links', right: 'Stick rechts' };
export function padName(code, kind = PAD.kind) {
  const n = Number(/^Pad(\d+)$/.exec(code)?.[1] ?? -1);
  if (n < 0) return code;
  return NAMES[kind]?.[n] ?? CROSS[n - 12] ?? (kind === 'ps' ? { 16: 'PS-Taste', 17: 'Touchpad' }[n] : n === 16 ? 'Xbox-Taste' : null) ?? `Knopf ${n + 1}`;
}
// Aufschrift zu einer Aktion, leer wenn sie auf dem Controller nicht liegt
export const padCap = (act, kind) => STICK[act] ?? (keysOf(act)?.[0] ? padName(keysOf(act)[0], kind) : '');

/* ---------------------------------------------------------------- Rechnen */
const DEG = Math.PI / 180, TURN = 220 * DEG, EDGE = 0.7, TILT = 0.65; // rad/s am Rand, so viel kommt dort nach kurzer Zeit dazu (zum Umdrehen), senkrecht langsamer
// Runde Totzone: darunter 0, darüber wächst es gleichmäßig bis 1. Ganz außen ist Luft, denn viele Sticks kommen schräg nie auf 1.
export function stick(x = 0, y = 0, dead = 0.1) {
  const l = Math.hypot(x, y), m = clamp((l - dead) / (0.95 - dead), 0, 1);
  return l > dead ? { x: x / l * m, y: y / l * m, m } : { x: 0, y: 0, m: 0 };
}
// Linker Stick -> f und r. Am Boden in jede Richtung und auch langsam, in der Luft wie Tasten: js/move.js unterscheidet dort W, W+D und nur D, und nur mit D allein strafst du.
export function steer({ x, y, m }, air) {
  if (!m) return { f: 0, r: 0 };
  const a = Math.abs(Math.atan2(x, -y)) / DEG, side = Math.sign(x);
  if (!air) return a < 10 ? { f: m, r: 0 } : a > 170 ? { f: -m, r: 0 } : { f: -y, r: x };
  if (m < 0.35) return { f: 0, r: 0 };
  return { f: a < 62 ? 1 : a > 118 ? -1 : 0, r: a > 25 && a < 155 ? side : 0 };
}
// Blick in rad/s. t = so lange steht der Stick schon am Rand
export function turn({ x, y, m }, t, sens = 1) {
  const k = m ? m ** 0.8 * TURN * sens * (1 + EDGE * clamp((t - 0.08) / 0.3, 0, 1)) : 0; // zusammen mit x und y wächst es mit m hoch 1,8: in der Mitte fein
  return { x: x * k, y: y * k * TILT };
}

/* ------------------------------------------------------------------ Lesen */
const NAV = { Pad0: 'ok', Pad1: 'back', Pad4: 'tabL', Pad5: 'tabR', Pad9: 'start', Pad12: 'up', Pad13: 'down', Pad14: 'left', Pad15: 'right' }, WAYS = ['up', 'down', 'left', 'right'];
const SHOTS = [[0, 0.3, 45], [0.75, 0.5, 130], [0.85, 0.5, 160], [0.6, 0.6, 150], [0.2, 0.3, 60]]; // Vibration je Waffe: stark, schwach, ms

// input() darf beim Laden noch fehlen. mode(): 'menu', 'game', 'pause', 'replay', 'end'. nav(was) und scroll(px) bedienen die Oberfläche,
// aim(dt, blick, lauf) ist die Zielhilfe { slow, yaw, pitch }, start() kommt bei Pause im Spiel, skip() beim Überspringen, press(code) bei jedem Knopf im Spiel
export function createPad({ bus, settings, input, mode, nav, scroll, aim, pause, skip, press, pads = () => navigator.getGamepads?.() ?? [] }) {
  let at = -1, fresh = true, edge = 0, way = '', again = 0, nudge = 0, nudgeT = 0, loud = 0, until = 0, now = 0, actuator = null, told = '', walk = true, roll = true, calmL = false, calmR = false; // walk, roll: Dürfen linker und rechter Stick das Menü schon bedienen?
  const down = new Set(), P = { on: PAD };
  PAD.keys = settings.padKeys ?? null;
  const tell = () => { const s = `${PAD.on}|${PAD.there}|${PAD.kind}`; if (s !== told) { told = s; bus.emit('device', { pad: PAD.on, there: PAD.there, kind: PAD.kind }); } };
  const other = () => { if (PAD.on) { PAD.on = false; tell(); } };
  for (const t of ['keydown', 'mousedown', 'wheel', 'touchstart']) globalThis.addEventListener?.(t, other, { capture: true, passive: true });
  // Ein Stoß an den Tisch ist noch kein Griff zur Maus
  globalThis.addEventListener?.('mousemove', (e) => {
    if (!PAD.on) return;
    if (e.timeStamp - nudgeT > 300) nudge = 0; // erst eine Pause fängt neu an: Auch wer langsam schiebt, meint die Maus
    nudgeT = e.timeStamp;
    if ((nudge += Math.abs(e.movementX || 0) + Math.abs(e.movementY || 0)) > 80) { nudge = 0; other(); }
  }, true);

  const list = () => { try { return [...pads()].filter((p) => p && p.connected !== false && p.buttons.length >= 12 && p.axes.length >= 4); } catch { return []; } }; // der Rahmen einer fremden Seite darf es verbieten
  const value = (b) => (typeof b === 'number' ? b : b.value || (b.pressed ? 1 : 0));
  const busy = (p) => p.buttons.some((b) => value(b) > 0.4) || p.axes.slice(0, 4).some((a) => Math.abs(a) > 0.5);
  function letGo() { for (const c of down) input()?.padUp(c); down.clear(); PAD.held = false; edge = 0; way = ''; const I = input(); if (I) I.stick = null; }

  P.tick = (dt) => {
    now += dt;
    const all = list(), cur = all.find((p) => p.index === at), p = cur && busy(cur) ? cur : all.find(busy) ?? cur ?? all[0];
    if (!p || globalThis.document?.hidden) {
      letGo();
      if (!p && PAD.there) { const lost = PAD.on && mode() === 'game'; PAD.there = PAD.on = false; actuator = null; at = -1; fresh = true; tell(); if (lost) pause(); }
      return;
    }
    if (p.index !== at) { letGo(); at = p.index; fresh = true; calmL = calmR = false; }
    actuator = p.vibrationActuator ?? null;
    PAD.there = true; PAD.kind = /054c|sony|dualsense|dualshock|playstation|^wireless controller/i.test(p.id) ? 'ps' : 'xbox';
    const dead = settings.padDead ?? 0.1; let L = stick(p.axes[0], p.axes[1], Math.max(0.14, dead)), R = stick(p.axes[2], p.axes[3], dead); const new_ = [];
    // Ein Stick zählt erst, wenn er einmal losgelassen war. Hängt er von Anfang an (kaputt, Lenkrad, fremde Belegung), nähme er sonst der Maus jedes Mal das Spiel weg
    calmL ||= L.m <= 0.4; calmR ||= R.m <= 0.4;
    if (!calmL) L = stick(); if (!calmR) R = stick();
    p.buttons.forEach((b, i) => {
      const c = 'Pad' + i, v = value(b);
      if (down.has(c)) { if (v < 0.15) { down.delete(c); input()?.padUp(c); } } else if (v > 0.3) { down.add(c); new_.push(c); }
    });
    PAD.held = down.size > 0;
    const used = new_.length > 0 || Math.max(L.m, R.m) > 0.4;
    if (used) PAD.on = true;
    tell();
    // Neu belegen: Der Knopf geht an die Optionen und bedient das Menü nicht, auch nicht, solange er noch gehalten wird
    if (PAD.grab && mode() !== 'game') { way = ''; walk = roll = false; if (used) fresh = false; if (new_.length) PAD.grab(new_[0]); return; }
    if (fresh && used) { fresh = false; new_.length = 0; } // Erst mit einem Druck meldet der Browser den Controller. Dieser eine soll noch nichts auslösen
    if (mode() === 'game') play(dt, L, R, new_); else menu(dt, L, p.axes[3], new_);
  };

  function play(dt, L, R, list) {
    const I = input();
    way = ''; walk = roll = false;
    if (!I) return;
    I.stick = PAD.on ? L : null; // Liegt er nur daneben, darf ein wandernder Stick Maus und Tasten nicht stören
    edge = PAD.on && R.m > 0.98 ? edge + dt : 0;
    if (PAD.on) {
      const A = aim?.(dt, R, L) || { slow: 1, yaw: 0, pitch: 0 }, V = turn(R, edge, settings.padSens ?? 1), k = A.slow * I.zoom * dt;
      if (V.x || V.y || A.yaw || A.pitch) I.look(-V.x * k + A.yaw, V.y * k * (settings.padInvert ? 1 : -1) + A.pitch);
    }
    for (const c of list) {
      if (isPause(c)) { pause(); return; }
      I.padDown(c); press?.(c);
    }
  }

  function menu(dt, L, y, list) {
    const I = input(); if (I) I.stick = null;
    edge = 0;
    if (mode() === 'replay') { way = ''; walk = roll = false; }
    for (const c of list) {
      const what = NAV[c] ?? (isPause(c) ? 'start' : '');
      if (mode() === 'replay') { if (['ok', 'back', 'start'].includes(what)) skip(what); } else if (what && !WAYS.includes(what)) nav(what);
    }
    // Richtung halten: erst ein Schritt, nach einer Pause laufen sie durch
    const big = Math.abs(L.x) > Math.abs(L.y) ? (L.x > 0 ? 'right' : 'left') : L.y > 0 ? 'down' : 'up', want = WAYS.find((w) => down.has(Object.keys(NAV).find((c) => NAV[c] === w))) ?? (L.m > (way || !walk ? 0.35 : 0.55) ? big : ''), far = Math.abs(y) > 0.25;
    // Wer beim Abpfiff noch läuft, soll nicht von „Nochmal“ auf „Menü“ rutschen: Ein Stick zählt erst, wenn er einmal los war
    if (!want || list.some((c) => WAYS.includes(NAV[c]))) walk = true;
    if (!far) roll = true;
    if (walk && want !== way) { way = want; again = 0.38; if (way && mode() !== 'replay') nav(way); } else if (way && (again -= dt) <= 0) { again = 0.11; if (mode() !== 'replay') nav(way); }
    if (roll && far) scroll(y * Math.abs(y) * 1400 * dt);
  }

  /* -------------------------------------------------------------- Vibration */
  // Ein schwacher Stoß darf einen starken nicht abwürgen
  P.buzz = (strong, weak, ms) => {
    const k = (settings.padRumble ?? 1), force = Math.max(strong, weak * 0.6);
    if (!PAD.on || !k || !actuator?.playEffect || mode() !== 'game' || (now < until && force < loud)) return;
    loud = force; until = now + ms / 1000;
    try { actuator.playEffect('dual-rumble', { startDelay: 0, duration: ms, strongMagnitude: clamp(strong * k, 0, 1), weakMagnitude: clamp(weak * k, 0, 1) })?.catch?.(() => {}); } catch { /* kann er nicht */ }
  };
  bus.on('shot', (d) => { if (d.id === 'me' && !d.replay) P.buzz(...SHOTS[d.slot] ?? SHOTS[0]); });
  bus.on('swing', (d) => { if (d.id === 'me' && !d.replay) P.buzz(...SHOTS[4]); });
  bus.on('hurt', (d) => { if (d.to === 'me' && !d.replay) P.buzz(clamp(d.dmg / 70, 0.25, 1), 0.3, 130); });
  bus.on('kill', (d) => { if (d.replay) return; if (d.to === 'me') P.buzz(1, 1, 350); else if (d.from === 'me') P.buzz(0.4, 1, 180); });
  bus.on('move', (d) => {
    if (d.id !== 'me' || d.replay) return;
    if (d.what === 'perfect') P.buzz(0, 0.55, 50); else if (d.what === 'walljump') P.buzz(0.2, 0.5, 60); else if (d.what === 'hook') P.buzz(0.25, 0.4, 70);
    else if (d.what === 'land' && d.v > 9) P.buzz(clamp(d.v / 40, 0.2, 0.6), 0.1, 80);
  });
  return P;
}
