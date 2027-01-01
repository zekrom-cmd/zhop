// Schlagzeug aus dem Hafen: Der Kick ist ein Container, der auf der Kaimauer aufsetzt, die Snare eine zugeschlagene Containertür, das Tom ein Ölfass.
// Alles ist gerechnet. v wählt eine Variante, denn zwei gleiche Schläge hintereinander verraten sofort die Maschine.
import { TAU, SR, rng, range, clamp, db, buf, duo, noise, osc, modal, each, gain, perc, fade, peak, rms, norm, copy, reverse, pitch, mix, filter, svf, comp, reverb, echoes } from './dsp.js';
const E = Math.exp, S16 = 60 / 174 / 4;
/* ------------------------------------------------------------- Bausteine */
// Legt x mit der Spitze p dazu: So stehen im Code echte Lautstärken, egal wie viele Töne in x stecken.
const add = (o, x, p, at = 0, pan = 0) => mix(o, x, p / (peak(x) || 1), at, pan);
const band = (x, lo, hi) => filter(filter(x, 'hp', lo), 'lp', hi);
const hiss = (sec, r, lo, hi, tau, a = 0) => perc(band(noise(sec, r), lo, hi), tau, a);
// Sättigung ohne doppelte Abtastung: Was hier zurückfaltet, geht in Rauschen und Blech unter, und es spart die halbe Rechenzeit.
const sat = (x, k, bias = 0) => { const z = Math.tanh(bias), n = Math.tanh(k + bias) - z; return each(x, (v) => (Math.tanh(v * k + bias) - z) / n); };
// Letzter Schritt für jeden Klang: Gleichanteil weg, in tail Sekunden weich auf null, Spitze p. Tiefen vorher wegnehmen, sonst ragt nach der Sättigung wieder etwas heraus.
const done = (x, tail, p = 0.9) => norm(fade(filter(x, 'hp', 10), 0, tail), p);
// Rauschen aus einzelnen Körnern statt aus einem Guss: So rasseln Teppich und Kette, statt zu zischen. p(t) = Dichte
const grit = (sec, r, p) => { const o = buf(sec); for (let i = 0; i < o.length; i++) { const q = p(i / SR); if (r() < q) o[i] = (r() * 2 - 1) * 0.6 / Math.sqrt(q); } return o; };
// Feste Eigentöne [Hz, tau, Lautstärke], bei jeder Variante ein wenig anders. f = gemeinsamer Faktor
const tin = (r, list, f = 1) => list.map(([k, t, a]) => [k * f * range(r, 0.985, 1.015), t * range(r, 0.85, 1.15), a * range(r, 0.75, 1.2)]);
// n Eigentöne zwischen lo und hi, wenige laut, viele leise. q legt das Blech fest, r nur, wie der Stock es gerade trifft: So bleibt es bei jedem Schlag dasselbe Becken. Alle klingen fast gleich schnell aus, sonst bliebe am Ende ein einzelner Pfeifton übrig.
const sheet = (q, r, n, lo, hi, tau, amp = () => 1, spread = 1.3) => Array.from({ length: n }, () => { const f = range(q, lo, hi); return [f, tau(f) * range(q, 0.9, 1.08), amp(f) * 10 ** (-spread * (0.7 * q() + 0.3 * r())), r() * TAU]; });
// Beckenblech Nummer id: Das Produkt zweier Bänke enthält jede Summe und Differenz ihrer Töne, aus 2 × 36 werden so 2600. Erst so dicht klingt es nach Metall und nicht nach Glöckchen.
const swirl = (sec, r, id, n, long, spread = 1.3) => norm(modal(sec, sheet(rng(id + 500), r, n, 60, 2800, () => long, () => 1, spread), { strike: 0.0004 }), 1);
function brass(sec, r, id, { n = 36, lo = 800, hi = 13000, tau, knee = 9000, mid = 6000, w = 1.35, own = 0.25, long = tau * 3, spread = 1.3, strike = 0.0002, a = swirl(sec, r, id, n, long, spread) }) {
  const b = modal(sec, sheet(rng(id), r, n, lo, hi, (f) => tau / (1 + (f / knee) ** 1.4), (f) => E(-((Math.log2(f / mid) / w) ** 2)), spread), { strike }), o = b.slice();
  for (let i = 0; i < o.length; i++) o[i] *= a[i];
  return norm(add(norm(o, 1), b, own), 1);
}
const HATS = 28, RIDE = 44, CRASH = 24;  // Nummern der Bleche, durch Messen ausgesucht: Bei diesen pfeift kein einzelner Ton heraus.
/* ---------------------------------------------------------- Einzelne Klänge */
export function kick(v = 0) {
  const r = rng(10 + v), d = 0.28, lo = [52, 50.5, 53.5][v % 3];
  const b = gain(osc(d, (t) => lo + 46 * E(-t / 0.028) + 190 * E(-t / 0.0045) + 900 * E(-t / 0.0009)), (t) => Math.min(1, t / 0.0003) * (t < 0.038 ? 1 : E(-(t - 0.038) / 0.045))), x = copy(b);
  add(x, perc(band(sat(b, 5, 0.35), 140, 1100), 0.055), 0.24);   // Obertöne, damit auch ein Laptop den Kick zeigt
  add(x, modal(0.09, tin(r, [[268, 0.016, 1], [391, 0.013, 0.7], [547, 0.011, 0.6], [683, 0.009, 0.5]]), { strike: 0.001 }), 0.15); // hohles Blech
  add(x, hiss(0.03, r, 180, 620, 0.005), 0.2);     // Beton
  add(x, hiss(0.004, r, 2000, 3800, 0.0012), 0.5); // Klick
  return done(sat(norm(filter(x, 'hp', 24), 1), 2), 0.03, 0.93);
}
const SHELL = [[268, 0.03, 0.6], [331, 0.026, 1], [437, 0.02, 0.8], [558, 0.017, 0.6], [655, 0.015, 0.5]];  // Der Kessel füllt das Loch zwischen Körper und Rauschen.
const DOOR = [[742, 0.018, 1], [913, 0.016, 0.7], [1187, 0.017, 0.8], [1463, 0.014, 0.6], [1822, 0.013, 0.7], [2391, 0.012, 0.6]];  // krumme Töne der Containertür
const ROOM = [[0.0043, 0.8, -0.8, 6000], [0.0057, 0.75, 0.8, 6000], [0.0083, 0.6, 0.5, 5000], [0.0098, 0.55, -0.6, 5000], [0.0131, 0.45, 0.9, 4200], [0.0149, 0.4, -0.9, 4200], [0.0203, 0.28, 0.3, 3500], [0.0227, 0.25, -0.4, 3500]];
export function snare(v = 0) {
  const r = rng(20 + v), d = 0.34, o = duo(d);
  // Erst knallt es 4 ms lang, dann schwillt der Körper an. Kämen beide zugleich, würde einer den anderen verdecken.
  const b = gain(osc(d, (t) => 196 * (1 + 3.5 * E(-t / 0.003) + 1.1 * E(-t / 0.013))), (t) => (1 - 0.9 * E(-t / 0.007)) * E(-((t / 0.068) ** 2))), m = copy(b);
  // Der Teppich flattert im Takt des Körpers und kommt nach dem Knall noch einmal hoch, das macht die Snare dick.
  const w = b.map((y, i) => { const t = i / SR; return (0.6 + 0.8 * Math.max(0, y)) * (1 - 0.9 * E(-t / 0.012)) * E(-((t / 0.094) ** 1.6)); });
  const wires = (lo, hi) => each(band(grit(d, r, (t) => 0.05 + 0.3 * E(-t / 0.06)), lo, hi), (n, t, i) => n * w[i]);
  add(m, modal(0.25, tin(r, SHELL), { strike: 0.002 }), 0.35);
  add(m, wires(1400, 7000), 1.6);
  add(m, each(band(noise(0.03, r), 1300, 8500), (n, t) => n * E(-((t / 0.004) ** 2))), 3.5);
  add(m, modal(0.2, tin(r, DOOR), { strike: 0.0008 }), 0.75);
  for (const c of o) { mix(c, m); add(c, wires(2240, 7600), 1.1); }
  add(o, echoes(m, ROOM, d), 0.25);  // winziger trockener Raum: nur die ersten Rückwürfe, kein Hall
  return done(sat(filter(o, 'hp', 70), 1.8), 0.03, 0.93);
}
export function ghost(v = 0) {
  const r = rng(30 + v), d = 0.115, f = 196 * [1, 1.03, 0.98, 1.05][v % 4], x = perc(osc(d, (t) => f * (1 + 0.25 * E(-t / 0.006))), 0.023, 0.001);
  add(x, modal(d, tin(r, SHELL).map(([k, t, a]) => [k, t * 0.7, a]), { strike: 0.0012 }), 0.2);
  add(x, each(band(grit(d, r, (t) => 0.04 + 0.2 * E(-t / 0.03)), 1100, 4300), (n, t) => n * Math.min(1, t / 0.0008) * (0.5 * E(-t / 0.006) + 0.5 * E(-t / 0.026))), 1.4);
  add(x, modal(d, tin(r, DOOR).map(([k, t, a]) => [k, t / 2, a]), { strike: 0.001 }), 0.2);
  return done(sat(filter(x, 'hp', 90), 1.3), 0.02);
}
export function hat(v = 0) {
  const r = rng(40 + v), d = 0.058 + 0.004 * ((v * 5) % 6), x = brass(d, r, HATS, { tau: d * 0.5, mid: 6900, w: 1.3, own: 0.15, long: 0.04, spread: 1 });
  add(x, hiss(d, r, 4500, 11000, 0.009), 0.3);
  add(x, modal(0.02, sheet(rng(HATS + 1), r, 8, 500, 2200, () => 0.003), { strike: 0.0004 }), 0.12);
  add(x, hiss(0.008, r, 1500, 7500, 0.002), 0.4);
  filter(x, 'hp', 600);
  return done(sat(x, 0.25 / rms(x)), 0.025);  // Die Sättigung richtet sich nach der mittleren Lautstärke, dadurch sind alle sechs gleich laut.
}
export function open(v = 0) {   // dasselbe Blech wie hat, nur schwingt es frei
  const r = rng(50 + v), d = 0.36, x = brass(d, r, HATS, { n: 40, tau: 0.18, knee: 7000, mid: 6200, w: 1.4 });
  add(x, hiss(d, r, 4000, 11000, 0.07), 0.2);
  add(x, modal(0.1, sheet(rng(HATS + 1), r, 8, 400, 1700, () => 0.015), { strike: 0.0006 }), 0.22);
  add(x, hiss(0.01, r, 1500, 9000, 0.0014), 0.7);
  return done(sat(filter(x, 'hp', 500), 1.5), 0.06);
}
export function ride(v = 0) {
  const r = rng(55 + v), d = 0.7, x = norm(modal(d, sheet(rng(RIDE + 1), r, 24, 2300, 8500, () => 0.03, (f) => E(-((Math.log2(f / 4600) / 0.9) ** 2))), { strike: 0.0003 }), 0.8);
  add(x, hiss(0.02, r, 2400, 9000, 0.0016), 0.7);
  add(x, brass(d, r, RIDE, { tau: 0.36, knee: 5000, mid: 4700, w: 1.4, hi: 11500, own: 0.3 }), 0.48);
  add(x, modal(d, tin(r, [[587, 0.3, 0.8], [883, 0.26, 0.6], [1319, 0.24, 1], [1864, 0.2, 0.7]]), { strike: 0.0006 }), 0.035);
  return done(sat(filter(x, 'hp', 380), 1.4), 0.15);
}
export function crash(v = 0) {
  const r = rng(60 + v), d = 2.5, o = duo(d), a = swirl(d, r, CRASH, 40, 0.7);
  // Vier Bleche nebeneinander: Jeder Teilton hat seinen eigenen Platz, das ist breit und bleibt in Mono ganz.
  [-0.9, -0.3, 0.3, 0.9].forEach((pan, k) => {
    const id = CRASH + 4 * k, x = each(brass(d, r, id, { a, tau: 0.8, knee: 5200, mid: 4600, w: 1.4, hi: 11500, own: 0.4 }), (y, t) => y * (1 - 0.3 * E(-t / 0.018)));
    mix(o, add(x, modal(0.4, sheet(rng(id + 1), r, 9, 290, 1500, () => 0.025), { strike: 0.0006 }), 0.35), 1, 0, pan);
  });
  norm(o, 1);
  for (const c of o) { add(c, perc(svf(noise(d, r), 'bp', (t) => 3000 + 4000 * E(-t / 0.3), 0.5), 0.35, 0.003), 0.15); add(c, hiss(0.04, r, 700, 9000, 0.006), 0.4); }
  return done(sat(filter(o, 'hp', 260), 1.8), 0.5);
}
export function barrel(v = 0) {
  const r = rng(65 + v), d = 0.4, f = [82.4, 98, 123.5][v % 3];
  const b = gain(osc(d, (t) => f * (1 + 0.7 * E(-t / 0.008) + 0.1 * E(-t / 0.05))), (t) => Math.min(1, t / 0.0006) * E(-((t / 0.09) ** 1.15))), x = copy(b);
  // Verhältnisse einer am Rand eingespannten Stahlplatte, das ist der Deckel des Fasses
  add(x, modal(d, tin(r, [[2.08, 0.07, 1], [3.41, 0.06, 0.9], [3.89, 0.05, 0.8], [5, 0.045, 0.8], [5.95, 0.04, 0.7], [7.3, 0.032, 0.6], [9.7, 0.024, 0.5], [13.1, 0.016, 0.4]], f), { strike: 0.0006 }), 1.1);
  add(x, modal(0.25, tin(r, [[613, 0.05, 1], [842, 0.045, 0.8], [1108, 0.038, 1], [1391, 0.034, 0.7], [1747, 0.028, 0.8], [2263, 0.022, 0.6]], (f / 98) ** 0.35), { strike: 0.0004 }), 0.2);
  add(x, each(band(grit(d, r, () => 0.08), 900, 6000), (n, t, i) => n * (0.15 + Math.max(0, b[i])) * E(-t / 0.037)), 0.95);  // Der lose Deckel scheppert mit, ohne ihn wäre es ein Synthesizer.
  add(x, hiss(0.06, r, 200, 1600, 0.012, 0.0005), 0.6);
  add(x, hiss(0.03, r, 500, 4500, 0.0035), 0.35);
  return done(sat(norm(filter(x, 'hp', 35), 1), 2.4), 0.05, 0.92);
}
export function ratchet(v = 0) {
  const r = rng(70 + v), n = 2 + (v % 4), step = [0.0431, 0.0287, 0.0215, 0.0287][v % 4], x = buf(n * step + 0.04);  // Abstände sind Teile des Sechzehntels, sonst stolpert der Beat.
  for (let k = 0; k < n; k++) {
    const c = norm(modal(0.03, tin(r, [[560, 0.005, 0.45], [840, 0.004, 0.5], [1130, 0.003, 0.6], [1720, 0.0026, 0.8], [2350, 0.0022, 1], [3080, 0.0018, 0.8], [4300, 0.0013, 0.6]], k % 2 ? 1 : 1.12), { strike: 0.0004 }), 1);
    add(c, hiss(0.006, r, 900, 4200, 0.0009), 0.7);
    mix(x, c, (1 - 0.13 * k) * range(r, 0.8, 1.05), k * step + (k ? range(r, -0.001, 0.001) : 0));
  }
  return done(filter(x, 'hp', 350), 0.008);
}
export function chain(v = 0) {
  const r = rng(80 + v), d = 0.115, x = buf(d);
  for (let k = 0; k < 40; k++) {  // 40 Glieder schlagen aneinander, jedes fünfte ist ein großes
    const t = k < 2 ? 0 : 0.085 * r() ** 1.4, big = k % 5 === 0, f = big ? range(r, 1100, 2200) : range(r, 2500, 7600);
    mix(x, modal(0.028, [[f, 0.0034, 1, r() * 6], [f * 1.47, 0.0024, 0.6, r() * 6]], { strike: 0.0003 }), range(r, 0.25, 1) * (big ? 0.5 : 1) * E(-t / 0.045), t);
  }
  norm(x, 1); add(x, perc(band(grit(d, r, () => 0.12), 2200, 6500), 0.028, 0.0008), 0.5);
  return done(filter(x, 'hp', 700), 0.02);
}
/* ------------------------- Der gespielte Break: ein zweites Kit mit echten Fellen, höher gestimmt. g = Härte 0..1 */
function bd(r, g, f = 94, tau = 0.045, skin = 0.25) {
  const d = tau * 4, x = gain(osc(d, (t) => f * (1 + 0.9 * E(-t / 0.008) + 0.12 * E(-t / 0.05))), (t) => Math.min(1, t / 0.0008) * E(-((t / tau) ** 1.2)));
  add(x, modal(0.09, tin(r, [[1.62, 0.022, 0.7], [2.13, 0.02, 1], [3.1, 0.016, 0.8], [4.6, 0.011, 0.6], [6.7, 0.009, 0.5]], f), { strike: 0.001 }), 0.5);
  add(x, hiss(0.06, r, 160, 1100, 0.012, 0.001), skin);
  add(x, hiss(0.02, r, 700, 2500 + 3000 * g, 0.0025), 0.2 + 0.4 * g);
  add(x, each(band(grit(d, r, () => 0.12), 1200, 6500), (n, t) => n * (1 - E(-t / 0.004)) * E(-t / 0.035)), 0.3 * g); // Der Snareteppich rasselt bei jedem Kick mit, daran erkennt man ein echtes Set.
  return fade(sat(x, 1), 0, 0.03);
}
function sd(r, g) {
  const d = 0.12 + 0.12 * g, f = 236 * range(r, 0.985, 1.015), b = gain(osc(d, (t) => f * (1 + (0.08 + 0.25 * g) * E(-t / 0.006))), (t) => Math.min(1, t / 0.0006) * E(-t / (0.0135 + 0.009 * g))), x = gain(copy(b), 0.65);
  // Der Stock trifft nie zweimal dieselbe Stelle, deshalb wechselt bei jedem Schlag, welche Töne des Fells laut sind.
  add(x, modal(d, tin(r, [[0.79, 0.03, 0.7], [1.36, 0.022, 0.9], [1.71, 0.018, 0.7], [2.18, 0.018, 0.6], [2.74, 0.014, 0.45], [3.3, 0.012, 0.35]], f).map(([k, t, a]) => [k, t, a * range(r, 0.5, 1.3), r() * 1.5]), { strike: 0.0006 }), 0.45);
  add(x, each(band(grit(d, r, (t) => 0.05 + 0.25 * E(-t / 0.04)), 1100, 5000 + 4000 * g), (n, t, i) => n * (0.5 + Math.max(0, b[i])) * Math.min(1, t / 0.0009) * (0.45 * E(-t / 0.006) + E(-t / (0.02 + 0.025 * g)))), 1.2);
  add(x, hiss(0.012, r, 1700, 6500, 0.0016), 0.9 * g);
  return fade(sat(x, 1 + 0.8 * g), 0, 0.02);
}
function hh(r, g, a, free = 0) {
  const tau = free ? 0.16 : 0.028 + 0.024 * g, d = free ? 0.3 : 0.05 + tau * 3, x = brass(d, r, HATS, { n: 30, a, tau, mid: 5600, strike: 0.0008 });
  add(x, hiss(d, r, 3500, 9500, tau * 0.7), 0.25);
  add(x, hiss(0.006, r, 1200, 5500, 0.0012), 0.3 * g);
  return fade(x, 0, 0.015);
}
// Zwei Takte als Notenblatt: je Sechzehntel eine Ziffer für die Härte, r = Wirbel, o = offene Hi-Hat, a b c = Toms von hoch nach tief
const LOOPS = [  // [Kick, Snare, Hi-Hat]
  ['9..3......8..2..9.....3...8.....', '....9..3.4..9.2..2..9.32.4..9.24', '7.5.6.5.7.5.6.o.7.5.6.5.7.536.5.'],
  ['9.....3...8.....9..2......8..3..', '....9.3..2.29..42...9.3..3.29.r.', '7.5.6.5.7.5.6.5.7.5.6.5.7.5.6.o.'],
  ['9..3......8..3..9..2..3...8.....', '....9..4.3..9.3.r3..9..3.4..9.42', '7.537.5.7.5.7.537.5.7.537.5.7.5.'],
  ['9..2......8.....9.....3...8.....', '....9..3.4..9..2.2..9.3.53479abc', '7.5.6.5.7.5.6.o.7.5.6.5.7.5.....'],
];
// Schnipsel wie aus dem Sampler: [Ziel, Länge, Quelle (alles in Sechzehnteln), Tempo, Lautstärke]. Tempo unter 0 läuft rückwärts.
const CHOPS = [[2, 2, 12.15, -1, 0.6], [7, 1, 4, 1, 0.6], [14, 0.5, 12, 1, 0.45], [14.5, 0.5, 12, 1.12, 0.5], [15, 0.5, 12, 1.26, 0.55], [15.5, 0.5, 12, 1.41, 0.6], [18, 2, 12.15, -1, 0.6], [22, 1, 20, 0.75, 0.6], [23, 1, 20, 0.6, 0.5], [30, 2, 28, 0.5, 0.6]];
function chop(o) {
  const src = copy(o), at = (s) => Math.round(s * S16 * SR);
  o.forEach((y, c) => {
    for (const [to, n, from, sp, g] of CHOPS) {
      const raw = src[c].slice(at(from), at(from) + Math.ceil(at(n) * Math.abs(sp)) + 2);
      y.fill(0, at(to), at(to) + at(n));
      mix(y, fade(pitch(sp < 0 ? reverse(raw) : raw, Math.abs(sp)).slice(0, at(n)), 0.0008, 0.002), g, at(to) / SR);
    }
  });
}
// Nahe Wände des Containers: Sie werfen den Schlag alle 13,7 ms quer zurück.
const WALLS = [[0.0043, 0.5, -0.7, 7000], [0.0061, 0.45, 0.8, 7000], [0.0088, 0.35, -0.3, 6000], [0.0119, 0.3, 0.5, 5500], [0.0137, 0.3, -0.9, 5000], [0.0198, 0.22, 0.9, 5000], [0.0274, 0.2, -0.8, 4200], [0.0344, 0.18, 0.2, 4000], [0.0411, 0.13, 0.8, 3500]];
export function brk(v = 0) {
  const r = rng(90 + v), d = 32 * S16 + 0.34, o = duo(d), send = buf(d), P = LOOPS[v % 4], a = swirl(0.3, r, HATS, 36, 0.12);
  // Die Hauptschläge liegen auf dem festen Beat, sonst flammt es. Alles Leise kommt ein paar Millisekunden zu spät, das ist der Mensch.
  const at = (s, late = 0) => s * S16 + (s % 2 ? 0.009 : 0) + (late ? range(r, 0, late) : range(r, -0.0008, 0.0008));
  const hit = (x, g, t, pan, wet) => { const q = g / peak(x); mix(o, x, q, Math.max(0, t), pan); mix(send, x, q * wet, Math.max(0, t)); };
  for (let s = 0; s < 32; s++) {
    const [k, n, h] = P.map((p) => p[s]), q = (c) => clamp(c / 9 * range(r, 0.92, 1.06), 0, 1), tom = 'abc'.indexOf(n);
    if (k > 0) { const g = q(k); hit(bd(r, g), g ** 1.4 * 0.8, at(s, k < 7 ? 0.005 : 0), 0, 0.5); }
    if (n === 'r') for (let j = 0; j < 3; j++) hit(sd(r, 0.3 + 0.06 * j), 0.13 + 0.04 * j, at(s) + j * 0.027, -0.08, 1);
    else if (tom >= 0) hit(bd(r, 0.9, [185, 147, 123][tom], 0.06, 0.5), 0.8, at(s, 0.003), [0.3, -0.3, 0][tom], 0.8);
    else if (n > 0) { const g = q(n); hit(sd(r, g), g ** 1.7, at(s, n < 7 ? 0.006 : 0), -0.08, 1); }
    if (h === 'o') hit(hh(r, 0.8, a, 1), 0.45, at(s, 0.002), 0.28, 0.6);
    else if (h > 0) { const g = q(h); hit(hh(r, g, a), g ** 1.2 * 0.5, at(s, 0.003), 0.28, 0.6); }
  }
  const wet = mix(reverb(send, { t60: 0.4, sec: d, size: 0.5, damp: 0.25, pre: 0.004, hp: 200, lp: 8000 }), echoes(send, WALLS, d), 0.5);
  // Nur das Raummikrofon läuft in den harten Kompressor: Er zieht den Container zwischen die Schläge, die Schläge selbst bleiben lebendig.
  comp(norm(wet, 1), { thr: -28, ratio: 4, attack: 0.003, release: 0.16 });
  mix(norm(o, 1), norm(wet, 1), 0.65);
  filter(filter(o, 'hp', 95, 0.54), 'hp', 95, 1.31);  // Darunter gehört alles dem festen Kick.
  comp(norm(o, 1), { thr: -20, ratio: 4, attack: 0.004, release: 0.08 });
  sat(o, db(-12) / rms(o), 0.12);  // Bandsättigung, bei jeder Variante gleich heiß
  filter(filter(o, 'lp', 11500, 0.6), 'hp', 80);
  if (v % 4 === 2) chop(o);
  return done(o, 0.2, 0.93);
}
