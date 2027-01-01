// Aus Instrumenten werden fertige Spuren: Jeder Clip ist ein Stück Musik, das index.js nur noch zur richtigen Zeit startet.
// Alles Teure (Hall, Wegdrücken unter der Kick, Verzerrung) steckt schon drin, im Spiel laufen nur Abspieler und Lautstärken.
// Der Name sagt, was drin ist: 'bass.roll.em' ruft CLIPS.bass('roll', 'em') auf. Welche Namen es gibt, steht in score.js.
import * as D from './drums.js';
import * as B from './bass.js';
import * as R from './reeds.js';
import * as T from './toys.js';
import * as C from './crew.js';
import { SR, db, hz, len, buf, duo, rng, noise, gain, env, each, fade, copy, mix, stereo, mono, width, filter, svf, comp, limit, reverb, delay, pump, trim, peak, norm } from './dsp.js';
import { SLOT, BAR, STEP, CHORDS, THEME, SECOND, RIFF, PODIUM, BASS, PARTS, SLOTS, at, deg, step, slot } from './score.js';

// Dieselbe Trommel kommt in vielen Clips vor und wird nur einmal gerechnet. mix() liest nur, darum darf das Original geteilt werden.
const kept = new Map();
const of = (kit, name, ...a) => { const k = [name, ...a].join(); if (!kept.has(k)) kept.set(k, kit[name](...a)); return kept.get(k); };
const drum = (name, ...a) => of(D, name, ...a);

const TAIL = 0.35; // so lange darf ein Clip über sein Fach hinaus ausklingen
const KICKS = [[0, 1], [10, 0.9], [16, 1], [26, 0.9]], SNARES = [4, 12, 20, 28];
// Unter der Kick geht der Bass weg, unter der Snare tritt alles einen Hauch zurück
const DUCK = [...KICKS.map(([s, k]) => [at(s), k]), ...SNARES.map((s) => [at(s), 0.35])];
const under = (x, depth, rel = 0.11) => pump(x, DUCK, depth, rel);
// Alle Kicks eines Fachs, so weggedrückt wie der Bass selbst: Daran misst jeder Basston, ob er mitschiebt
let kicks = null;
const bed = () => { if (!kicks) { kicks = buf(SLOT); for (const [s, g] of KICKS) mix(kicks, drum('kick', 0), g, at(s)); under(filter(kicks, 'lp', 120), 0.75); } return kicks; };
// Hall dazu, so lang wie der Klang selbst
const room = (x, g, o = {}) => { const s = stereo(x); return mix(s, reverb(s, { sec: s[0].length / SR, ...o }), g); };
const HAFEN = { t60: 1.3, size: 1.3, damp: 0.45, pre: 0.02, hp: 260, lp: 5200 }, KISTE = { t60: 0.45, size: 0.7, damp: 0.5, pre: 0.006, hp: 220, lp: 6000 };
// Weniger Abtastwerte für alles, was keine Höhen hat: spart Speicher. k = 2 oder 4
export function thin(x, k) {
  return (Array.isArray(x) ? x : [x]).map((c) => {
    c = filter(filter(c.slice(), 'lp', 0.42 * SR / k, 0.54), 'lp', 0.42 * SR / k, 1.31);
    const o = new Float32Array(Math.floor(c.length / k)); for (let i = 0; i < o.length; i++) o[i] = c[i * k]; return o;
  });
}
const VOL = { kick: 0.72, snare: 0.6, ghost: 0.17, hat: 0.24, open: 0.19, ride: 0.17, crash: 0.26, barrel: 0.42, ratchet: 0.12, chain: 0.18 };
// Schlagzeug nach Noten: [Schritt, Instrument, Variante, Stärke, Seite]
function play(o, notes, shift = 0) { for (const [s, what, v = 0, g = 1, p = 0] of notes) mix(o, drum(what, v), VOL[what] * g, at(s) + shift, p); return o; }

/* ----------------------------------------------------------- Schlagzeug */
const GROOVE = [[0, 'kick', 0], [4, 'snare', 0], [7, 'ghost', 0, 0.8, 0.1], [9, 'ghost', 1, 0.55, -0.1], [10, 'kick', 1, 0.92], [12, 'snare', 1], [15, 'ghost', 2, 0.7, 0.1], [16, 'kick', 0], [20, 'snare', 2], [23, 'ghost', 3, 0.8, -0.1], [25, 'ghost', 1, 0.5, 0.1]];
const FORMS = [
  [...GROOVE, [26, 'kick', 1, 0.92], [28, 'snare', 3], [31, 'ghost', 0, 0.75]],
  [...GROOVE, [26, 'kick', 2, 0.92], [28, 'snare', 3], [29, 'ghost', 1, 0.7], [30, 'kick', 1, 0.75], [31, 'snare', 2, 0.5]],
  // Schluss eines Teils: Die Fässer rollen vom Kai
  [...GROOVE.slice(0, -1), [24, 'barrel', 2, 0.9, 0.3], [25, 'barrel', 2, 0.6, 0.3], [26, 'barrel', 1, 0.95], [27, 'barrel', 1, 0.6], [28, 'snare', 3], [28, 'barrel', 0, 0.8, -0.3], [29, 'ghost', 2, 1.1], [30, 'snare', 1, 0.7], [31, 'snare', 0, 0.9]],
  // Halt: Nach einem letzten Schlag ist einen halben Takt lang Pause, dann holt nur die Snare kurz Luft
  [...GROOVE.slice(0, 9), [22, 'kick', 1, 1], [22, 'barrel', 0, 0.9, -0.2], [31, 'ghost', 1, 1.2], [31, 'snare', 2, 0.4]],
  // Leerer Takt: Ein Becken steht allein im Raum, danach kommt das Schlagzeug wieder herein
  [[0, 'kick', 0], [0, 'crash', 0, 0.8], [14, 'ghost', 0, 0.8, 0.1], [15, 'ghost', 1, 1.1, -0.1], ...GROOVE.slice(7), [26, 'kick', 1, 0.92], [28, 'snare', 3], [29, 'ghost', 1, 0.9], [30, 'snare', 1, 0.5], [31, 'snare', 2, 0.7]],
];
// Schneidet Hi-Hats und Break nach diesem letzten Schlag ab
const halt = (x) => env(x, [[0, 1], [22.5 * STEP, 1], [22.7 * STEP, 0], [SLOT, 0]]);
const HATS = [0, 2, 4, 6, 8, 10, 12, 14].flatMap((s) => [s, s + 16]).map((s) => [s, 'hat', (s * 5 + 1) % 6, s % 4 === 2 ? 1 : 0.5, s % 8 < 4 ? 0.22 : -0.22]);
// Zweites Muster im Galopp: lang, kurz, kurz
const GALOPP = [0, 4, 8, 12, 16, 20, 24, 28].flatMap((s) => [[s, 'hat', (s / 4) % 6, 0.5, 0.22], [s + 2, 'hat', (s / 4 + 3) % 6, 1, -0.22], [s + 3, 'hat', (s / 4 + 1) % 6, 0.45, -0.22]]);

const LEAD = { riff: RIFF, lied: THEME };
export const CLIPS = {
  beat(v) { const o = play(duo(SLOT + TAIL), FORMS[v]); return comp(mix(o, reverb(o, { sec: SLOT + TAIL, ...KISTE }), 0.1), { thr: -9, ratio: 2.5, attack: 0.012, release: 0.09, makeup: 1.5 }); },
  // Leises Klirren über 6 kHz, dort sucht niemand Schritte. Ohne das wüsste man auf Stufe 0 kaum, wie schnell das Stück ist.
  tick(v) { const o = duo(SLOT + 0.1); for (let s = 0; s < 32; s += 2) mix(o, drum('chain', (s / 2 + v) % 4), 0.5 * (s % 8 === 4 ? 1 : s % 4 ? 0.7 : 0.45), at(s), s % 4 ? 0.3 : -0.3); return filter(filter(o, 'hp', 6200), 'lp', 11500); },
  hats(v) {
    const o = play(duo(SLOT + TAIL), [...(v === 2 ? GALOPP : [...HATS, [3, 'hat', 3, 0.35, 0.3], [11, 'hat', 5, 0.4, -0.3], [19, 'hat', 2, 0.35, 0.3], [27, 'hat', 4, 0.45, -0.3]]), [v === 2 ? 10 : 14, 'open', 0, 0.8, 0.15], ...(v === 1 ? [[26, 'open', 1, 0.7, -0.15], [30, 'open', 0, 0.9, 0.15]] : [[30, 'open', 0, 0.75, 0.15]])]);
    for (const [s, k, p] of [[6, 0, 0.5], [13, 1, -0.5], [22, 2, 0.5], [29, 3, -0.4]]) mix(o, drum('chain', k), VOL.chain, at(s), p);
    filter(o, 'hp', 500); return v === 3 ? halt(o) : o;
  },
  // Das Snare-Fell im Break singt bei 236 Hz, zwischen A# und H, und durch den Kompressor steht der Ton lange. Auf E klingt das nach Tritonus, darum wird er herausgenommen. Den Bauch macht die feste Snare bei 196 Hz.
  brk(v) { if (v === 4) return halt(CLIPS.brk(1)); return under(limit(comp(filter(filter(copy(drum('brk', v)), 'hp', 170), 'peak', 236, 2.5, -13), { thr: -22, ratio: 3, attack: 0.003, release: 0.06, makeup: 7 }), 0.85, 0.04), 0.35, 0.06); },
  ride() { const o = duo(SLOT + 0.4); for (let s = 0; s < 32; s += 2) mix(o, drum('ride', (s / 2) % 3), VOL.ride * (s % 4 ? 0.55 : 1), at(s), 0.35); return under(o, 0.3, 0.07); },
  crash(v) { return room(drum('crash', v), 0.15, HAFEN); },
  // Ein einzelnes Fass für die Einwürfe zwischendurch
  fass(v) { const o = duo(0.8); mix(o, drum('barrel', v), VOL.barrel, 0, v ? 0.3 : -0.3); return fade(room(o, 0.25, KISTE), 0, 0.2); },

  /* ------------------------------------------------------------- Bässe */
  bass(way, c) {
    const root = CHORDS[c].bass, sub = buf(SLOT + 0.05), top = duo(SLOT + TAIL), n = PARTS.rollen.chords.indexOf(c), N = BASS[way]?.length - 1;
    // Beide leben um 50 Hz. Je nach Ton würde der Sub den Kick anschieben oder auslöschen, darum nimmt jede Note das Vorzeichen, mit dem sie schiebt.
    const low = (m, s, l, g = 1, o = {}) => { const x = B.sub(m, l, o), k = bed(), a = len(s); let d = 0; for (let i = 0; i < x.length && a + i < k.length; i++) d += x[i] * k[a + i]; return mix(sub, x, (d < 0 ? -0.42 : 0.42) * g, s); };
    // Im Menü ist der Bass nur ein warmer Boden mit Obertönen, damit auch ein Laptop ihn zeigt. Er atmet am Ende jedes Fachs aus.
    if (way === 'tief') { low(root - 12, 0, STEP * 25, 0.42, { warm: 0.95 }); low(root, at(26), STEP * 5, 0.3, { warm: 0.9 }); return thin(sub, 4); }
    if (way === 'lang') { BASS.lang.forEach(([s, l, k]) => low(deg(root, k) - 12, at(s), l * STEP, 1, { warm: 0.9 })); return thin(under(sub, 0.75), 4); }
    // Unter dem Lied macht das Horn den Mund nur halb auf. Erst seine Antwort am Ende kommt mit voller Kraft.
    const meek = /unten|antwort|halb/.test(way);
    for (const [i, [s, l, k, from]] of BASS[way].entries()) {
      let m = step(c, k, l); const a = at(s), t = Math.min(l * STEP, SLOT - a), to = m, solo = way === 'antwort' && i === N; while (m > 50) m -= 12;
      low(m - 12, a, t, 0.95, { from: from === undefined ? null : deg(root, from) - 12 - (to - m), warm: 0.15 });
      if (way === 'roll') mix(top, B.diesel(m - 12 < 33 ? m : m - 12, t, { at: a % (STEP * 2), v: i % 3 }), 0.36, a);
      else mix(top, B.horn(m, t, { from: from === undefined ? m - 1 : deg(root, from) - (to - m), v: (i + n) % 4, open: meek && !solo ? 0.5 : 1, growl: meek && !solo ? 0.7 : 1, drop: l > 5 ? 3 : 0 }), solo ? 0.46 : meek ? 0.34 : 0.4, a);
    }
    under(sub, 0.75); under(top, 0.55);
    const o = way === 'roll' ? top : room(top, 0.13, { t60: 0.7, size: 1, damp: 0.5, pre: 0.012, hp: 220, lp: 3000 });
    return thin(mix(o, sub), 2);
  },

  /* ----------------------------------------------- Akkordeon und Glocken */
  stab(c, v) { const x = R.stab(CHORDS[c].keys, 0.085, { v }), o = duo(0.42); mix(o, x, 0.85); return filter(room(o, 0.35, { ...KISTE, t60: 0.4 }), 'hp', 240); },
  bell(m) { const o = duo(1.7); mix(o, T.bell(m, 0.2, { sec: 1.5 }), 0.24); return trim(fade(room(o, 0.4, HAFEN), 0, 0.4), 0.0006); },
  lead(what, k) {
    const from = k * 64, sec = SLOT * 2 + 0.8, cut = (list) => list.filter(([s]) => s >= from && s < from + 64).map(([s, l, m, v, orn]) => [at(s - from), l * STEP, m, v, orn]);
    const o = duo(sec), two = what === 'lied' ? cut(SECOND) : [];
    mix(o, R.phrase(cut(LEAD[what]), sec, { register: 'musette' }), what === 'lied' ? 0.45 : 0.44);
    if (two.length) mix(o, R.phrase(two, sec, { register: 'bandoneon' }), 0.17, 0, -0.35);
    filter(o, 'high', 1900, 0.7, -2.5); // vorn sein soll die Melodie zwischen 400 und 1500 Hz, darüber hört man die Schritte
    const wet = mix(reverb(o, { sec, ...HAFEN }), delay(o, { time: STEP * 6, fb: 0.35, lp: 2600, hp: 400, sec, n: 4 }), 0.55);
    // Kick und Snare schlagen kurz Löcher in die Melodie, sonst ginge der Knall zwischen 700 und 2500 Hz unter
    pump(o, [0, SLOT].flatMap((q) => [...KICKS.map(([s, d]) => [q + at(s), d * 0.8]), ...SNARES.map((s) => [q + at(s), 1.5])]), 0.32, 0.06);
    return mix(o, wet, 0.26);
  },
  pad(c) { const x = R.pad(CHORDS[c].pad, SLOT, { swell: 0.5 }), s = x[0].length / SR; return thin(fade(mix(gain(x, 0.17), reverb(x, { sec: s, ...HAFEN, t60: 2.2 }), 0.06), 0.02, 0.3), 2); },

  /* -------------------------------------------------- Mannschaft und Möwe */
  hey(v) { const o = duo(1); mix(o, C.hey(v), 0.42); return fade(room(o, 0.4, HAFEN), 0, 0.3); },
  ho(v) { const o = duo(1); mix(o, C.ho(v), 0.42); return fade(room(o, 0.4, HAFEN), 0, 0.3); },
  hum(c) { const x = C.hum(CHORDS[c].hum, SLOT, { rest: 0.35, swell: 0.4 }); return thin(fade(room(gain(x, 0.3), 0.4, { ...HAFEN, t60: 1.8 }), 0, 0.25), 2); },
  gull(m, v) { const o = duo(1); mix(o, C.gull(m, v), 0.2, 0, 0.3); return trim(fade(room(o, 0.5, HAFEN), 0, 0.3)); },
  laugh(v) { const o = duo(2); mix(o, C.laugh(v), 0.3); return fade(room(o, 0.4, HAFEN), 0, 0.4); },

  /* --------------------------------------------------------------- Menü */
  // Feierabend am Kai: Beat in halbem Tempo aus weiter Ferne, dazu Wasser, Kette und Holz
  mbeat(v) {
    const o = play(duo(SLOT + 0.7), [[0, 'kick', 0, 0.75], [16, 'snare', 0, 0.3], [6, 'chain', 0, 0.8, 0.4], [14, 'chain', 2, 0.6, -0.4], [22, 'chain', 1, 0.8, 0.4], [12, 'ghost', 0, 0.5], [8, 'hat', 1, 0.6, 0.2], [24, 'hat', 3, 0.6, 0.2], ...(v ? [[10, 'kick', 1, 0.5], [27, 'barrel', 1, 0.28, 0.3], [30, 'barrel', 0, 0.32, -0.3]] : [[26, 'kick', 1, 0.45], [28, 'ghost', 2, 0.7]])]);
    filter(o, 'lp', 5200); return mix(o, reverb(o, { sec: SLOT + 0.7, ...HAFEN, t60: 1.6 }), 0.5);
  },
  drip(m) { const o = duo(1.6); mix(o, T.drip(m), 0.16); return trim(fade(room(o, 0.7, HAFEN), 0, 0.5)); },
  // Das Nebelhorn weit draußen: Man hört fast nur noch die Bucht
  fern(m) { const o = duo(3.4); mix(o, B.horn(m, 1.5, { open: 0.7, growl: 0.6, wob: 0, drop: 3 }), 0.12); filter(o, 'lp', 900); return thin(fade(mix(o, reverb(o, { sec: 3.4, t60: 2.6, size: 2, damp: 0.6, pre: 0.09, hp: 100, lp: 1200 }), 1.1), 0, 0.8), 2); },
  // Wiederholung: Herzklopfen und eine tickende Winde
  lauer() { const o = play(duo(SLOT + TAIL), [[0, 'kick', 0, 0.9], [3, 'kick', 2, 0.55], [16, 'kick', 0, 0.9], [19, 'kick', 2, 0.55]]); for (let s = 0; s < 32; s += 4) mix(o, drum('ratchet', (s / 4) % 4), VOL.ratchet * (s % 16 ? 0.7 : 1), at(s), s % 8 ? 0.4 : -0.4); return mix(o, reverb(o, { sec: SLOT + TAIL, ...HAFEN }), 0.3); },

  /* ----------------------------------------------------------- Einwürfe */
  // Zwei Takte vor dem ersten Schlag: Glasen, Bootsmannspfeife, Trommelwirbel, die Winde dreht hoch, kurz Stille
  auftakt() {
    const o = duo(SLOT + 0.4), end = at(31);
    mix(o, T.glasen(2), 0.24, 0, 0.3);
    mix(o, T.pipe([[0, 3, 91], [3, 5, 91, 103, 1.6], [8, 4, 103, 103, 0, 2], [12, 3.5, 103, 91, 1.5]].map(([s, l, a, b, c = 0, tr = 0]) => [at(s), l * STEP, a, b ?? a, c * STEP, tr]), 1.6), 0.15, at(2), -0.3);
    for (let s = 16; s < 31; s++) mix(o, drum('ghost', s % 4), 0.1 + 0.32 * ((s - 15) / 16) ** 1.6 * (s % 2 ? 0.75 : 1), at(s), s % 2 ? 0.15 : -0.15);
    for (const [s, v, g] of [[16, 2, 0.5], [20, 1, 0.6], [24, 0, 0.7], [28, 0, 0.8]]) mix(o, drum('barrel', v), VOL.barrel * g, at(s));
    mix(o, T.riser(end), 0.1); mix(o, B.horn(40, 0.4, { v: 1 }), 0.24, at(24)); mix(o, B.horn(40, 0.14, { v: 2 }), 0.26, at(29));
    return room(o, 0.22, HAFEN);
  },
  // Der erste Schlag: Ein Container setzt auf
  wumms(v) { const o = duo(2.6); mix(o, T.impact(v), 0.5); mix(o, drum('crash', v), VOL.crash); return fade(room(o, 0.2, HAFEN), 0, 0.5); },
  // Ein Takt Anlauf vor einem neuen Teil. index.js steigt mittendrin ein, wenn weniger Zeit ist.
  anlauf() { const o = duo(BAR + 0.25); for (let s = 0; s < 15; s++) if (s % 2 === 0 || s > 7) mix(o, drum('snare', s % 4), (0.1 + 0.3 * (s / 15) ** 1.4), at(s)); for (const [s, v] of [[8, 2], [10, 1], [12, 0], [13, 0]]) mix(o, drum('barrel', v), 0.3, at(s)); mix(o, T.riser(at(15)), 0.13); return room(o, 0.15, KISTE); },
  tuer(v) { const o = duo(1.6); mix(o, T.creak(v), 0.2); return trim(fade(room(o, 0.3, HAFEN), 0, 0.4)); },
  juchz() { const o = duo(1); mix(o, R.phrase([[0, STEP, 64, 0.7], [STEP, STEP, 67, 0.8], [STEP * 2, STEP, 71, 0.9], [STEP * 3, STEP * 4, 76, 1, 'tr']], 0.8), 0.3); return fade(room(o, 0.35, HAFEN), 0, 0.2); },
  moep() { const o = duo(1.4); mix(o, B.horn(40, 0.62, { drop: 4, v: 3 }), 0.46); return fade(room(o, 0.3, { ...HAFEN, lp: 3000 }), 0, 0.3); },
  luft() { const o = duo(1.5); mix(o, R.sag([59, 64, 67], 0.9), 0.24); return fade(room(o, 0.25, HAFEN), 0, 0.3); },
  aus() { const o = duo(1.7); mix(o, T.downer(1.1), 0.34); return fade(room(o, 0.2, HAFEN), 0, 0.4); },
  glasen() { const o = duo(2.6); mix(o, T.glasen(2.4), 0.24); return fade(room(o, 0.2, HAFEN), 0, 0.4); },

  /* -------------------------------------------------------- Siegerehrung */
  // Tätä, tätä, tätää. Danach Stille, und dann merkt es auch das Nebelhorn.
  tusch() {
    const o = duo(SLOT * 2 + 0.2), put = (s, l, m, g = 1) => mix(o, R.brass(m, l * STEP, { v: s % 5, vel: g }), 0.5, at(s));
    put(0, 1.3, [50, 57, 62, 66, 69], 0.8); put(2, 5, [50, 57, 62, 66, 69]); put(8, 1.3, [50, 59, 62, 67, 71], 0.8); put(10, 5, [43, 59, 62, 67, 71]); put(16, 1.3, [45, 61, 64, 69, 73], 0.8); put(18, 13, [38, 62, 66, 69, 74]);
    for (let s = 0; s < 31; s += 0.5) { const g = s < 18 ? (s % 8 < 2 ? 0.12 : 0.05 + 0.03 * (s % 8) / 8) : 0.26 * Math.exp(-(((s - 29) / 9) ** 2)) + 0.05; mix(o, drum('ghost', (s * 2) % 4), g * 1.3, s * STEP, s % 1 ? 0.2 : -0.2); }
    for (const [s, v, g] of [[2, 0, 0.6], [10, 1, 0.6], [18, 0, 1]]) { mix(o, drum('crash', v), VOL.crash * g, at(s)); mix(o, drum('kick', 0), VOL.kick * 0.8 * g, at(s)); }
    mix(o, T.glasen(1.7), 0.26, at(18), 0.3); mix(o, drum('snare', 0), 0.5, at(31)); mix(o, drum('kick', 0), 0.6, at(31));
    mix(o, B.sub(26, STEP * 13, { warm: 0.5 }), 0.3, at(18)); mix(o, B.horn(38, 0.8, { drop: 4, v: 2 }), 0.4, at(46.5)); mix(o, T.coin(0), 0.09, at(58), 0.4);
    return room(o, 0.25, HAFEN);
  },
  // Danach schunkelt die Hafenkapelle: Bass, Schlag, Bass, Schlag, und obendrauf das Lied in Dur
  ehre() {
    const S = SLOT * 4, o = duo(S + 0.8), top = duo(S + 0.8), chords = PARTS.ehre.chords;
    chords.forEach((c, i) => {
      const { bass, keys } = CHORDS[c], root = c === 'd' ? 38 : bass, T0 = i * SLOT;
      for (const [s, m] of [[0, root], [16, c === 'a' ? 40 : root + (root > 43 ? -5 : 7)]]) { mix(o, B.sub(m - (m > 40 ? 12 : 0), STEP * 7, { warm: 0.6 }), 0.32, T0 + at(s)); mix(o, B.horn(m, STEP * 6, { open: 0.5, growl: 0.4, wob: 0 }), 0.2, T0 + at(s)); }
      for (const s of [8, 24, 28]) if (s < 28 || i === 3) mix(top, R.stab(keys, 0.16, { v: i % 2 }), 0.17, T0 + at(s), 0.2);
    });
    mix(top, R.phrase(PODIUM.map(([s, l, m, v, orn]) => [at(s), l * STEP, m, v, orn]), S), 0.36);
    return mix(mix(o, top), reverb(top, { sec: S + 0.8, ...HAFEN }), 0.26);
  },
};

export function render(name) {
  const [what, ...a] = name.split('.'), x = CLIPS[what](...a.map((v) => (/^\d+$/.test(v) ? +v : v))), ch = Array.isArray(x) ? x : [x];
  // Ein ungültiger Wert würde die Filter im Spiel für immer stumm machen
  for (const c of ch) for (let i = 0; i < c.length; i++) if (!Number.isFinite(c[i])) c[i] = 0;
  return { ch: ch.map((c) => new Float32Array(c)), rate: SR / (THIN[what === 'bass' ? `bass.${a[0]}` : what] ?? 1) };
}
const THIN = { 'bass.tief': 4, 'bass.lang': 4, 'bass.roll': 2, 'bass.ruf': 2, 'bass.stur': 2, 'bass.unten': 2, 'bass.antwort': 2, 'bass.wippe': 2, 'bass.kurz': 2, 'bass.halb': 2, pad: 2, hum: 2, fern: 2 };

// Alle Namen, die ein Teil je braucht, direkt aus den Noten gelesen. So fehlt nie ein Clip, wenn sich das Stück ändert.
export function names(part) {
  const all = new Set();
  for (let n = 0; n < 48; n++) for (const e of slot(part, n % PARTS[part].chords.length, n, () => 0.5)) all.add(e.name);
  return [...all];
}
// Reihenfolge beim Rechnen: erst das Menü, dann die Runde von Stufe 0 aufwärts, zuletzt die Siegerehrung
const RANK = [/^beat|^bass\.lang|^tick|^wumms|^auftakt/, /^hats|^bass\.roll|^aus|^tuer/, /^brk|^stab|^fass|^juchz|^anlauf/, /^bass|^bell|^moep/, /^/];
export function list() {
  const play = [...new Set(['rollen', 'lied'].flatMap(names)), 'auftakt', 'wumms.0', 'wumms.1', 'aus', 'tuer.0', 'tuer.1', 'juchz', 'anlauf', 'moep', 'luft', 'glasen', 'laugh.0', 'laugh.1'];
  play.sort((a, b) => RANK.findIndex((r) => r.test(a)) - RANK.findIndex((r) => r.test(b)));
  return [...new Set([...names('kai'), ...play, ...names('lauer'), ...names('tusch'), ...names('ehre')])];
}
