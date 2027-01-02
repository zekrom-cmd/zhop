// Klänge der Spielarten: Eilpaket, Waffenleiter, Stempelkarte, Schwung, Blitzer, Parcours, heiße Kartoffel, Scheibenjagd, Aufkleber.
// Die Aufnahmen geben das Material (Pappe, Klingel, Kasse, Trompete, Hand), das Gerechnete Druck und Tonhöhe. Was einen Ton hat, steht in D-Dur-Pentatonik (D E Fis A H).
// Was von einem Ort kommt (parcel, radar, sticker), ist Mono, was nur mir gilt, ist Stereo.
import { SR, rng, range, len, buf, gen, noise, osc, modal, each, env, perc, fade, drive, norm, filter, svf, mix, reverb, widen, loopable, trim } from './dsp.js';
import { tape } from './tape.js';
import { TAPES } from './data/spiel.js';

const play = tape(TAPES), TAU = Math.PI * 2;
const D2 = 73.42, D3 = 146.83, A3 = 220, H3 = 246.94, D4 = 293.66, E4 = 329.63, F4 = 369.99, A4 = 440, D5 = 587.33, F5 = 739.99, A5 = 880, D6 = 1174.66, E6 = 1318.51, F6 = 1479.98, A6 = 1760, H6 = 1975.53, D7 = 2349.32; // F = Fis

/* ------------------------------------------------------------- Bausteine */
const done = (x, p = 0.95) => norm(trim(x), p);
const lay = (o, x, g, at = 0) => mix(o, norm(x), g, at); // Schicht mit bekanntem Pegel: erst auf Spitze 1, dann mit g dazu
const stereo = (sec) => [buf(sec), buf(sec)];
const put = (o, x, g, at = 0, p = 0) => { const a = (p + 1) * Math.PI / 4; mix(o[0], x, g * Math.cos(a) * 1.414, at); mix(o[1], x, g * Math.sin(a) * 1.414, at); }; // Mono an einen Platz im Stereobild
const burst = (sec, r, type, f, q, tau, a = 0) => perc(filter(noise(sec, r), type, f, q), tau, { a });
const thump = (sec, f0, f1, drop, tau) => perc(osc(sec, (t) => f1 + (f0 - f1) * Math.exp(-t / drop)), tau, { a: 0.0008 });
const swish = (sec, r, f, q, pts) => env(svf(noise(sec, r), 'bp', f, q), pts); // bewegte Luft
const cut = (x, lo, hi) => { if (lo) filter(x, 'hp', lo); return hi ? filter(x, 'lp', hi) : x; };
// Nachhall unter einen trockenen Klang legen, damit Feierliches Raum bekommt
const room = (o, x, g, t60, sec, damp = 0.45) => mix(o, reverb(x, { t60, sec, size: 1.2, damp, pre: 0.012 }), g);

/* --------------------------------------------------------- Instrumente */
// Ein Teilton als Zeiger, der sich dreht, viel schneller als Math.sin für jeden Wert. bend: kommt von etwas höher, bloom: blüht erst auf (Sekunden)
function tone(o, f, tau, amp, { a = 0.0002, bend = 0, bloom = 0 } = {}) {
  if (f > SR * 0.46) return;
  const n = Math.min(o.length, len(tau * 7.5)), d = Math.exp(-1 / (tau * SR)), up = a * SR, q = bloom ? 1 / (bloom * SR) : 0;
  let re = amp, im = 0, c = 0, s = 0, k = bloom ? 0.3 : 1;
  for (let i = 0; i < n; i++) {
    if (!i || (bend && i < 4096 && !(i & 31))) { const w = TAU * f * (1 + bend * Math.exp(-i / (0.016 * SR))) / SR; c = Math.cos(w) * d; s = Math.sin(w) * d; }
    o[i] += i < up ? im * k * i / up : im * k; k += (1 - k) * q;
    const r = re * c - im * s; im = re * s + im * c; re = r;
  }
}
// Stäbe: [Vielfaches, Abklingen, Stärke]. Marimba ist Holz, gestimmt auf 1:4:10, das Glockenspiel ein blanker Stab. Der Schlegel macht den Anschlag, der doppelte Grundton schwebt.
// Lang ausklingen lassen: Kurz abgehackt klingt beides nach Handy
const WOOD = [[1, 1, 1], [1.003, 0.8, 0.3], [3.93, 0.22, 0.5], [6.2, 0.05, 0.12], [9.55, 0.07, 0.35]], STEEL = [[1, 1, 1], [1.002, 0.7, 0.3], [2.756, 0.42, 0.55], [5.404, 0.16, 0.45], [8.93, 0.07, 0.3], [13.34, 0.04, 0.2]];
function bar(r, K, f, tau, sec = tau * 5) {
  const w = K === WOOD, o = buf(sec);
  for (const [k, t, a] of K) tone(o, f * k, tau * t, a, { a: w ? 0.0006 : 0.0002 });
  if (w) { lay(norm(o), burst(0.03, r, 'bp', 900, 0.8, 0.005), 0.5); lay(o, thump(0.05, 260, 150, 0.006, 0.012), 0.3); } else lay(norm(o), burst(0.008, r, 'hp', 5000, 0.8, 0.0012), 0.35);
  return fade(o, 0, sec * 0.3);
}
// Stahltrommel aus einem Ölfass, das Instrument vom Schwung. Vorn die echte, dahinter hält das Gerechnete den Ton: biegt sich kurz, die Oktave blüht auf, das Blech schwebt
const FASS = [[1, 1, 1, 0], [2, 0.8, 0.75, 0.016], [3.01, 0.34, 0.5, 0.02], [4.02, 0.24, 0.36, 0.008], [5.43, 0.1, 0.16, 0]];
function drum(r, f, tau, sec = tau * 5) {
  const o = buf(sec);
  for (const [k, g, t, bloom] of FASS) for (const [det, w] of [[0.9984, 0.6], [1.0019, 0.4]]) tone(o, f * k * det, tau * t, g * w, { a: 0.0014, bend: 0.014, bloom });
  norm(o); for (let i = 0; i < o.length; i++) o[i] *= 0.6;
  lay(o, perc(play('fass', { rate: f / 333.6, sec }), tau * 1.3), 0.9); lay(o, burst(0.03, r, 'bp', 2300, 1.1, 0.004), 0.24);
  return norm(fade(o, 0, sec * 0.3));
}
// Hafenglocke aus Bronze: Unterton, Schlagton, kleine Terz, Quinte, Oktave, dieselbe wie bei Rundenbeginn und Rundenende
const BRONZE = [[0.5, 1, 0.35], [1, 0.9, 0.9], [1.19, 0.6, 0.3], [1.5, 0.45, 0.25], [2.01, 0.6, 0.7], [2.66, 0.3, 0.3], [3.03, 0.22, 0.25], [4.12, 0.12, 0.2]];
function bell(r, f, tau, sec) {
  const o = buf(sec);
  for (const [k, t, a] of BRONZE) for (const [det, w] of [[0.999, 0.6], [1.0013, 0.4]]) tone(o, f * k * det, tau * t, a * w);
  return fade(lay(norm(o), burst(0.006, r, 'bp', 4200, 1, 0.0009), 0.4), 0, sec * 0.3);
}
// Hält einen Ton länger, ohne dass er tiefer wird: Körner von rund 25 ms, immer um ganze Perioden versetzt. Der Anstoß (t1) bleibt, wie er ist
function hold(x, f, sec, t1 = 0.05) {
  const P = SR / f, H = P * Math.max(2, Math.round(0.013 * f)), n = len(sec), a = t1 * SR, k = (x.length - a - 2 * H) / (n - a), o = buf(sec);
  if (k >= 1) return x;
  for (let j = 0, at = 0; at < n; at = Math.round(++j * H)) {
    const off = Math.round(Math.round(at < a ? 0 : (at - a) * (k - 1) / P) * P);
    for (let i = Math.max(-Math.floor(H), -at); i < H && at + i < n; i++) o[at + i] += (x[at + i + off] ?? 0) * (0.5 + 0.5 * Math.cos(Math.PI * i / H));
  }
  return o;
}
// Echte Trompete, umgestimmt und auf sec Sekunden gehalten. short nimmt die gestoßene Note, mute ist der Dämpfer in Hz
function horn(f, sec = 0.5, mute = 5000, short = false) {
  const x = play(short ? 'stoss' : 'trompete', { rate: f / (short ? 298.5 : 470), from: short ? 0.004 : 0.008, sec: sec || 0.3 }), y = short ? x : hold(x, f, sec);
  return norm(fade(filter(y, 'lp', mute), 0.002, y.length / SR * 0.45));
}
// Bläsersatz: [Ton, Stärke, Platz]
const brass = (o, at, sec, mute, notes, short = false) => { for (const [f, g, p = 0] of notes) put(o, horn(f, sec, f < D4 ? mute * 0.5 : mute, short), g, at, p); };
// Glitzern: viele winzige Glöckchen, immer Töne der Tonart
const HIGH = [D7, 2637.02, 2959.96, 3520, 3951.07, 4698.63, 5274.04];
function glitter(r, sec, n, t0, t1, up = 0) {
  const o = stereo(sec);
  for (let i = 0; i < n; i++) {
    const q = (i + r()) / n, f = HIGH[Math.min(HIGH.length - 1, Math.floor((up ? 0.25 + 0.75 * q * r() ** 0.3 : r()) * HIGH.length))], tau = range(r, 0.03, 0.075);
    const x = buf(tau * 6); tone(x, f, tau, 1); tone(x, f * 2.756, tau * 0.35, 0.3);
    put(o, x, range(r, 0.35, 1) * (1 - 0.55 * q), t0 + (t1 - t0) * q, range(r, -0.9, 0.9));
  }
  return norm(o);
}

/* --------------------------------------------------------------- Stempel */
// Holzgriff mit Feder: Das Kissen klatscht auf den Zettel, der Tisch darunter gibt nach, und nach 60 ms schnappt die Feder zurück. p = Tonhöhe, big = Wucht
const DESK = [[184, 0.017, 1], [291, 0.013, 0.85], [446, 0.0095, 0.7], [705, 0.006, 0.5]];
function stamp(r, v, p = 1, sec = 0.155, big = 1) {
  const x = buf(sec);
  lay(x, cut(play('buch' + (v + 1), { rate: p, fade: 0.03 }), 120, 5200), 0.85);
  lay(x, thump(sec, 230 * p, 96 * p, 0.009, 0.02 * big), 0.75 * big);
  lay(x, modal(sec, DESK.map(([f, t, a]) => [f * p, t * big, a]), { r, spread: 0.03, strike: 0.0005 }), 0.42);
  lay(x, cut(play('blatt', { rate: 1.05 }), 1500), 0.34);
  lay(x, cut(play('feder', { rate: 0.95 * p, sec: 0.06, fade: 0.03 }), 900, 5200), 0.13, 0.062 + 0.004 * v);
  return norm(fade(filter(drive(norm(x), 1.7), 'lp', 7500), 0, 0.03));
}

/* ----------------------------------------------------------------- Paket */
// Pappe: dumpf, hohl, ohne Ton. Der Karton auf dem Boden, die Hand am Karton
const PAPP = [[118, 0.03, 1], [172, 0.024, 0.9], [241, 0.018, 0.8], [338, 0.012, 0.6], [520, 0.007, 0.45]];
// Der Wecker auf dem Paket: echte Klingel, auf Fis8 und D7 gestimmt. hi = Hand drauf
const ring = (sec, { rate = 0.934, from = 0, hi = 0 } = {}) => cut(play('klingel', { rate, from, sec, fade: Math.min(0.06, sec * 0.5) }), 900, hi);
// Ein Schlag vom Uhrwerk: Aufnahme, Blechgehäuse und ein Hauch Ton, damit tick und tack auseinanderzuhalten sind
function tock(r, name, f, { rate = 1, hot = 0 } = {}) {
  const sec = 0.056, x = buf(sec);
  lay(x, cut(play(name, { rate, from: 0.003, sec: 0.05, fade: 0.02 }), 300, 9000), 0.7);
  lay(x, modal(sec, [[f, 0.0085, 1], [f * 2.756, 0.004, 0.5], [f * 5.4, 0.0018, 0.35]], { strike: 0.0002 }), 0.6 + 0.2 * hot, 0.0015);
  lay(x, burst(0.004, r, 'bp', 4200, 0.8, 0.0006), 0.5);
  if (hot) lay(x, modal(sec, [[D7, 0.011, 1], [D7 * 2.52, 0.006, 0.5]], { strike: 0.0002 }), 0.34, 0.002);
  return done(fade(drive(norm(x), 1.4), 0, 0.018));
}

/* ------------------------------------------------------------- Aufkleber */
// Flache Hand auf die Wand, dazwischen Papier. Was dahinter ist, sagt wall(x)
function slap(v, sec, wall) {
  const r = rng(900 + v * 7 + sec * 100), p = [1, 0.9][v], x = buf(sec);
  lay(x, cut(play(v ? 'hand3' : 'hand1', { rate: 0.92 * p }), 250, 8500), 0.8);
  lay(x, cut(play('hand2', { rate: p }), 90, 6000), 0.7);
  lay(x, burst(0.05, r, 'bp', 1050 * p, 0.9, 0.0055), 0.55);
  wall(x, r, p);
  lay(x, env(cut(play(v ? 'seite' : 'papier', { rate: 1.1, from: 0.02, sec: 0.16 }), 1800), [[0, 0.2], [0.03, 1], [0.1, 0.4], [0.16, 0]]), 0.16, 0.012); // glattstreichen
  return done(fade(drive(norm(x), 1.5), 0, sec * 0.25));
}

export const SPIEL = {
  /* ------------------------------------------------------------ Eilpaket */
  // Fällt bis zu 1,15 s, dann übernimmt parcel.land. Danach bleibt nur, was von den Containerwänden zurückkommt
  'parcel.drop': { n: 1, gain: 0.644, make: () => {
    const r = rng(701), sec = 1.95, end = 1.15, x = buf(end + 0.05), o = buf(sec), fall = (t) => D7 * 2 ** (-1.75 * Math.min(1, t / end) ** 1.5);
    const tumble = (t) => 0.5 + 0.5 * Math.sin(TAU * (3.4 * t + 2.6 * t * t)); // der Karton trudelt immer schneller
    let p = 0;
    const pfiff = gen(end + 0.05, (t) => { p += fall(t) * (1 + 0.008 * Math.sin(TAU * 6.2 * t)) / SR; return Math.sin(TAU * p) + 0.22 * Math.sin(2 * TAU * p) + 0.08 * Math.sin(3 * TAU * p); });
    lay(x, each(pfiff, (v, t) => v * (0.78 + 0.22 * tumble(t))), 0.62);
    lay(x, svf(noise(end + 0.05, r), 'bp', fall, 11), 0.5); lay(x, svf(noise(end + 0.05, r), 'bp', (t) => 2 * fall(t), 7), 0.13); // Luft in der Pfeife
    lay(x, each(svf(noise(end + 0.05, r), 'bp', (t) => 420 + 900 * (t / end) ** 2, 0.8), (v, t) => v * (0.25 + 0.75 * tumble(t))), 0.42); // Wind am Karton
    env(norm(x), [[0, 0.22], [0.012, 0.4], [0.5, 0.62], [end - 0.06, 1], [end, 0.8], [end + 0.045, 0]]);
    for (let k = 0; k < 3; k++) lay(x, each(ring(0.42, { rate: 0.94 - k * 0.02 }), (v, t) => v * (0.3 + 0.7 * tumble(t + k * 0.4))), 0.17 + 0.04 * k, k * 0.36);
    mix(o, x, 1);
    for (const [t, g, lp] of [[0.071, 0.22, 2600], [0.148, 0.17, 2100], [0.262, 0.12, 1700], [0.405, 0.08, 1300], [0.6, 0.045, 1000]]) mix(o, filter(x.slice(), 'lp', lp), g, t);
    return done(fade(o, 0.004, 0.4));
  } },
  // Großer Karton, voll bis oben: erst die Pappe, dann rutscht der Inhalt nach und der Wecker schlägt einmal an
  'parcel.land': { n: 2, gain: 0.214, make: (v) => {
    const r = rng(711 + v), p = [1, 0.88][v], x = buf(0.46);
    lay(x, thump(0.3, 175 * p, 56 * p, 0.017, 0.05), 1);
    lay(x, cut(play(v ? 'karton2' : 'karton1', { rate: 0.92 * p }), 60, 2600), 0.85);
    lay(x, modal(0.2, PAPP.map(([f, t, a]) => [f * p, t, a]), { r, spread: 0.04, strike: 0.0012 }), 0.5);
    lay(x, burst(0.06, r, 'bp', 950 * p, 0.7, 0.009), 0.5); lay(x, cut(play('blatt', { rate: 0.8 }), 700, 5000), 0.3);
    lay(x, cut(play('papier', { rate: 0.8 * p, from: 0.05, sec: 0.18, fade: 0.1 }), 500, 4200), 0.24, 0.012);
    lay(x, cut(play(v ? 'porzellan' : 'geschirr', { rate: [0.86, 0.8][v] }), 700, 5200), 0.42, 0.024); // das Klirren steckt in der Pappe, darum ohne Glanz
    lay(x, cut(play(v ? 'geschirr' : 'porzellan', { rate: 1.05, sec: 0.16, fade: 0.1 }), 900, 4600), 0.18, 0.13 + 0.02 * v);
    lay(x, cut(play('glocke', { rate: 0.808, sec: 0.26, fade: 0.2 }), 900), 0.085, 0.03);
    return done(fade(filter(drive(norm(x), 1.9), 'lp', 8500), 0, 0.12));
  } },
  // Hand klatscht an die Pappe, Finger greifen zu, und der Wecker fängt an zu rappeln, bis sie ihn halten
  'parcel.grab': { n: 2, gain: 0.345, make: (v) => {
    const r = rng(721 + v), p = [1, 0.92][v], x = buf(0.5);
    lay(x, cut(play('hand2', { rate: 0.82 * p }), 90, 3800), 0.75); lay(x, thump(0.12, 215 * p, 98 * p, 0.009, 0.022), 0.75);
    lay(x, modal(0.14, PAPP.map(([f, t, a]) => [f * 1.35 * p, t * 0.7, a]), { r, spread: 0.04, strike: 0.001 }), 0.55); lay(x, burst(0.04, r, 'bp', 1200 * p, 0.8, 0.006), 0.4);
    lay(x, cut(play(v ? 'papier' : 'seite', { rate: 0.95, sec: 0.2, fade: 0.08 }), 600, 5000), 0.22, 0.02);
    const b = ring(0.4, { from: 0.03 + 0.1 * v }), hz = [21, 23][v]; // der Klöppel schlägt 21-mal in der Sekunde
    lay(x, each(b, (s, t) => s * (0.35 + 0.65 * Math.exp(-((t * hz) % 1) * 2.4)) * Math.min(1, t / 0.004) * (t < 0.2 ? 1 : Math.exp(-(t - 0.2) / 0.045))), 0.5, 0.045);
    lay(x, bar(r, STEEL, D6, 0.05, 0.3), 0.2, 0.045); lay(x, bar(r, STEEL, A6, 0.06, 0.32), 0.24, 0.1);
    return done(fade(drive(norm(x), 1.4), 0, 0.12));
  } },
  // Die Maschine spielt die beiden im Wechsel: tick hoch, tack tief. In den letzten fünf Sekunden eine Quinte höher und mit Glöckchen
  'parcel.tick': { n: 2, gain: 0.269, make: (v) => tock(rng(731 + v), ['tick', 'tack'][v], [A5, D5][v], { rate: [1.06, 0.94][v] }) },
  'parcel.hot': { n: 2, gain: 0.323, make: (v) => tock(rng(735 + v), ['tick', 'tack'][v], [E6, A5][v], { rate: [1.34, 1.2][v], hot: 1 }) },
  // Rutscht aus den Fingern: ein Wischer über Pappe, dann zwei Töne abwärts, der Wecker beschwert sich
  'parcel.lose': { n: 1, gain: 0.197, make: () => {
    const r = rng(741), x = buf(0.62);
    lay(x, cut(play('papier', { rate: (t) => 1.25 - 1.2 * t, from: 0.03, sec: 0.15, fade: 0.07 }), 400, 5000), 0.4); lay(x, swish(0.16, r, (t) => 900 + 2600 * t, 1.2, [[0, 0.3], [0.06, 1], [0.16, 0]]), 0.22);
    lay(x, cut(play('hand2', { rate: 0.9, sec: 0.06, fade: 0.04 }), 120, 3200), 0.4);
    lay(x, bar(r, WOOD, A4, 0.08, 0.4), 0.6, 0.075); lay(x, bar(r, WOOD, D4, 0.13, 0.44), 0.8, 0.175);
    lay(x, modal(0.14, PAPP.map(([f, t, a]) => [f * 1.2, t * 0.8, a]), { r, spread: 0.04, strike: 0.001 }), 0.4, 0.175);
    lay(x, each(ring(0.2, { rate: 0.79 }), (s, t) => s * Math.exp(-t / 0.05)), 0.16, 0.19);
    return done(fade(drive(norm(x), 1.4), 0, 0.12));
  } },
  // 0: Registrierkasse, 1: Ladentür. Beide enden in derselben kleinen Fanfare (0,12 und 0,24 s), damit parcel.mine genau daraufpasst
  'parcel.deliver': { n: 2, gain: 0.291, make: (v) => {
    const r = rng(751 + v), x = buf(1.05), ding = (rate, g, at) => lay(x, cut(play('glocke', { rate }), 1200), g, at);
    if (v) { // die Tür stößt an die Glocke, die pendelt nach
      lay(x, cut(play('lade', { rate: 1.2, sec: 0.12, fade: 0.08 }), 150, 4000), 0.3); ding(0.605, 0.7, 0); ding(0.808, 0.6, 0.075); ding(0.605, 0.34, 0.17); ding(0.808, 0.22, 0.27);
    } else { // Taste, Glocke, die Lade springt auf, Münzen rutschen nach
      lay(x, cut(play('taste', { rate: 0.9, from: 0.019, sec: 0.07, fade: 0.03 }), 250, 9000), 0.5); lay(x, thump(0.07, 260, 130, 0.006, 0.012), 0.45);
      ding(0.808, 0.85, 0.052); lay(x, cut(play('lade', { rate: 0.95 }), 110, 5200), 0.42, 0.085); lay(x, cut(play('muenzen', { rate: 1 }), 1500), 0.24, 0.16);
    }
    lay(x, horn(A4, 0, 3800, true), 0.38, 0.12); lay(x, horn(D4, 0, 3000, true), 0.18, 0.12);
    lay(x, horn(D5, 0.5, 4200), 0.46, 0.24); lay(x, horn(A4, 0.5, 3200), 0.28, 0.24); lay(x, horn(F4, 0.55, 2600), 0.22, 0.24);
    lay(x, bar(r, STEEL, D6, 0.35, 0.8), 0.2, 0.24);
    return done(fade(drive(norm(x), 1.4), 0, 0.25));
  } },
  // Liegt 0,12 s nach parcel.deliver: Auftakt auf A, dann der volle D-Dur-Akkord mit Lauf nach oben
  'parcel.mine': { n: 1, gain: 0.416, make: () => {
    const r = rng(761), sec = 1.35, x = stereo(sec), b = stereo(1);
    brass(b, 0, 0, 5200, [[A3, 0.4], [E4, 0.4, -0.4], [A4, 0.55, 0.4]], true);
    brass(b, 0.12, 0.62, 5200, [[D4, 0.5, -0.15], [F4, 0.42, 0.55], [A4, 0.46, -0.55], [D5, 0.62, 0.15], [F5, 0.3, 0.35]]);
    lay(x, b, 0.8); room(x, b[0], 0.3, 0.9, sec);
    [D6, E6, F6, A6, D7].forEach((f, i) => put(x, bar(r, STEEL, f, 0.35, 0.95), 0.15 + 0.03 * i, 0.12 + i * 0.052, i * 0.35 - 0.7));
    lay(x, widen(cut(play('tamburin', { rate: 0.95 }), 3000), 0.9), 0.14, 0.12); lay(x, thump(0.4, 190, D2, 0.02, 0.09), 0.42, 0.12);
    for (const c of x) { drive(c, 1.25); fade(c, 0, 0.35); }
    return done(x);
  } },
  // Knallbonbon statt Bombe: Korken, Knall, Luftschlangen, und die Tröte freut sich auch noch
  'parcel.burst': { n: 2, gain: 0.34, make: (v) => {
    const r = rng(771 + v), x = buf(1.35), k = [1, 0.93][v];
    lay(x, cut(play('knaller', { rate: k }), 90), 0.9); lay(x, cut(play('hand1', { rate: 0.7 * k }), 90), 0.5); lay(x, burst(0.2, r, 'lp', 1400 * k, 0.8, 0.035), 0.8); lay(x, thump(0.12, 240 * k, 90 * k, 0.012, 0.03), 0.2);
    lay(x, env(cut(play('konfetti', { rate: [1, 1.08][v], sec: 1.25, fade: 0.3 }), 1200, 11000), [[0, 0.5], [0.1, 1], [0.5, 0.6], [1.25, 0]]), 0.7, 0.03);
    lay(x, cut(play('papier', { rate: 1.3 }), 900), 0.22, 0.05);
    lay(x, fade(cut(play('hupe', { rate: [1, 0.75][v] }), 300, 5600), 0.004, 0.03), 0.44, 0.13 + 0.02 * v); // oben D5 oder A4
    return done(fade(filter(drive(norm(x), 1.8), 'lp', 12000), 0, 0.35));
  } },
  // Der Hafen schluckt es. Den großen Platscher macht splash, hier säuft der Karton ab und der Wecker mit ihm
  'parcel.wet': { n: 1, gain: 0.223, make: () => {
    const r = rng(781), x = buf(1.35), drown = ring(0.42, { rate: 0.86 });
    lay(x, thump(0.3, 205, 62, 0.018, 0.05), 0.9); lay(x, modal(0.2, PAPP, { r, spread: 0.04, strike: 0.001 }), 0.5); lay(x, cut(play('platsch', { rate: 0.8 }), 120, 5000), 0.55);
    lay(x, svf(each(drown, (s, t) => s * (0.4 + 0.6 * Math.exp(-((t * 19) % 1) * 2))), 'lp', (t) => 200 + 7500 * Math.exp(-t / 0.13)), 0.3, 0.04);
    lay(x, cut(play('blasen', { rate: 0.72 }), 90, 2400), 0.7, 0.2); lay(x, cut(play('blasen', { rate: (t) => 1.15 - 0.5 * t, from: 0.12, sec: 0.3, fade: 0.05 }), 120, 3000), 0.34, 0.72);
    lay(x, cut(play('blasen', { rate: 1.5, from: 0.12, sec: 0.12, fade: 0.04 }), 200, 3600), 0.16, 1.1);
    return done(fade(drive(norm(x), 1.5), 0, 0.1));
  } },

  /* -------------------------------------------------------- Waffenleiter */
  // Zwei Sprossen, dann Glanz. Alles ist D in drei Oktaven: So bleibt jede Stufe in der Tonart, egal wie hoch die Maschine ihn stellt
  'ladder.up': { n: 1, gain: 0.547, make: () => {
    const r = rng(801), sec = 0.62, x = stereo(sec), rung = (f, at, g, p) => {
      const s = buf(0.32);
      lay(s, cut(play('sprosse', { rate: 0.8415 * f / D4, fade: 0.08 }), 160, 4200), 0.42); lay(s, bar(r, WOOD, f, 0.11, 0.32), 0.85);
      put(x, norm(s), g, at, p);
    };
    rung(D4, 0, 0.62, -0.35); rung(D5, 0.072, 0.68, 0.35);
    mix(x, widen(bar(r, STEEL, D6, 0.26, 0.46), 0.6), 0.42, 0.144); put(x, drum(r, D5, 0.09, 0.45), 0.34, 0.144);
    for (const c of x) { drive(c, 1.3); fade(c, 0, 0.18); }
    return done(x);
  } },
  // Oben angekommen, es gibt nur noch die Rohrzange: Lauf über alle Sprossen, dann haut sie einmal aufs dicke Rohr
  'ladder.last': { n: 1, gain: 0.6, make: () => {
    const r = rng(811), sec = 1.5, x = stereo(sec), hit = 0.27, b = stereo(1);
    [D4, F4, A4, D5, F5].forEach((f, i) => { const s = bar(r, WOOD, f, 0.11, 0.4); lay(s, cut(play('sprosse', { rate: 0.8415 * f / D4 / (i > 2 ? 2 : 1), sec: 0.12, fade: 0.06 }), 200, 4200), 0.34); put(x, s, 0.4 + 0.05 * i, i * 0.054, i * 0.3 - 0.6); });
    lay(x, widen(cut(play('platte', { rate: 0.8307, sec: 0.9, fade: 0.5 }), 200, 4200), 0.6), 0.5, hit); lay(x, thump(0.4, 260, D3 / 2, 0.018, 0.085), 0.6, hit); lay(x, burst(0.02, r, 'bp', 2600, 0.7, 0.003), 0.4, hit);
    lay(x, bell(r, D5, 0.36, 1.2), 0.5, hit);
    brass(b, 0, 0.7, 4800, [[D4, 0.5, -0.2], [A4, 0.45, 0.5], [D5, 0.55, 0.1], [F4, 0.4, -0.5]]); lay(x, b, 0.5, hit); mix(x, reverb(b[0], { t60: 1, sec: 1.2, size: 1.3, damp: 0.45 }), 0.2, hit);
    lay(x, glitter(r, 0.8, 12, 0, 0.42, 1), 0.16, hit + 0.02);
    for (const c of x) { drive(c, 1.4); fade(c, 0, 0.45); }
    return done(x);
  } },
  // Abgerutscht: zwei trockene Sprossen nach unten
  'ladder.down': { n: 1, gain: 0.298, make: () => {
    const r = rng(821), x = buf(0.34);
    for (const [f, at, g] of [[E4, 0, 0.75], [A3, 0.09, 1]]) { lay(x, cut(play('hammer', { rate: f / 330, sec: 0.12, fade: 0.08 }), 120, 3800), 0.8 * g, at); lay(x, bar(r, WOOD, f, 0.045, 0.24), 0.5 * g, at); lay(x, cut(play('sprosse', { rate: 0.8415 * f / D4, sec: 0.1, fade: 0.07 }), 120, 3000), 0.3 * g, at); }
    return done(fade(drive(norm(x), 1.6), 0, 0.08));
  } },

  /* ------------------------------------------------------- Stempelkarte */
  'ui.stamp': { n: 4, gain: 0.393, make: (v) => done(stamp(rng(831 + v), v, [1, 0.945, 1.055, 0.97][v])) },
  // Derselbe Stempel, nur satter, und was er trifft, glänzt: geschafft
  deed: { n: 2, gain: 0.319, make: (v) => {
    const r = rng(841 + v), sec = 0.95, x = stereo(sec);
    lay(x, stamp(r, [3, 1][v], [0.93, 0.9][v], 0.2, 1.25), 0.95);
    put(x, bar(r, STEEL, [D5, F5][v], 0.3, 0.9), 0.17, 0.05, -0.4); put(x, bar(r, STEEL, [A5, D6][v], 0.36, 0.85), 0.22, 0.105, 0.35); put(x, bar(r, STEEL, [F6, A6][v], 0.42, 0.79), 0.22, 0.16);
    for (const c of x) { drive(c, 1.3); fade(c, 0, 0.35); }
    return done(x);
  } },
  // Führerschein: der große Stempel mit dem Richterhammer, die Bläser stehen auf, Glockenspiel läuft nach oben
  'ui.license': { n: 1, gain: 0.302, make: () => {
    const r = rng(851), sec = 2.1, x = stereo(sec), b = stereo(1.5), s = stamp(r, 1, 0.86, 0.26, 1.5);
    lay(s, cut(play('hammer', { rate: 0.8 }), 100, 4200), 0.55); lay(s, thump(0.26, 210, 62, 0.014, 0.06), 0.7);
    lay(x, drive(norm(s), 1.6), 0.95); room(x, s, 0.1, 0.7, 0.9);
    brass(b, 0.2, 0, 4600, [[A3, 0.35, -0.3], [E4, 0.32, 0.3], [A4, 0.42]], true);
    brass(b, 0.37, 1, 4600, [[D3, 0.5], [D4, 0.5, -0.25], [F4, 0.42, 0.5], [A4, 0.42, -0.5], [D5, 0.56, 0.15]]);
    lay(x, b, 0.62); room(x, b[0], 0.3, 1.2, 1.7);
    [D6, F6, A6, D7].forEach((f, i) => put(x, bar(r, STEEL, f, 0.5, 1.4), 0.14 + 0.02 * i, 0.37 + i * 0.07, i * 0.4 - 0.6));
    lay(x, glitter(r, 0.9, 14, 0, 0.6, 1), 0.1, 0.62);
    for (const c of x) { drive(c, 1.3); fade(c, 0, 0.6); }
    return done(x);
  } },

  /* ------------------------------------------------------------- Schwung */
  // Eine Treppe auf der Stahltrommel. Jede Stufe spielt die alten Töne und einen dazu, höher, voller und breiter: D, Fis, A, D
  'flow.1': { n: 1, gain: 0.338, make: () => stair(1) },
  'flow.2': { n: 1, gain: 0.362, make: () => stair(2) },
  'flow.3': { n: 1, gain: 0.397, make: () => stair(3) },
  'flow.4': { n: 1, gain: 0.516, make: () => stair(4) },
  // Ausatmen, und ganz unten ein müder Ton
  'flow.down': { n: 1, gain: 0.167, make: () => {
    const r = rng(869), sec = 0.46, x = buf(sec);
    lay(x, swish(sec, r, (t) => 420 + 380 * Math.exp(-t / 0.15), 1.3, [[0, 0], [0.09, 1], [0.2, 0.6], [sec, 0]]), 0.7); lay(x, swish(sec, r, (t) => 1500 + 500 * Math.exp(-t / 0.15), 2, [[0, 0], [0.08, 1], [0.2, 0.4], [sec, 0]]), 0.3);
    lay(x, drum(r, D4, 0.05, 0.3), 0.14, 0.01); lay(x, drum(r, A3, 0.08, 0.38), 0.2, 0.09);
    return done(fade(x, 0.002, 0.14));
  } },

  /* ------------------------------------------------------------- Blitzer */
  // Spiegel, Verschluss, Spiegel zurück, dann pfeift der Kondensator leise wieder hoch
  radar: { n: 2, gain: 0.379, make: (v) => {
    const r = rng(871 + v), sec = 0.78, x = buf(sec), t0 = 0.15, up = (t) => (900 + 5600 * (1 - Math.exp(-t / 0.3))) * [1, 0.93][v];
    lay(x, cut(play(v ? 'kamera2' : 'kamera1', { rate: [0.9, 0.95][v] }), 180, 11000), 0.9); lay(x, burst(0.03, r, 'bp', 5200, 0.6, 0.0035), 0.5); lay(x, thump(0.05, 200, 120, 0.006, 0.01), 0.12); // mit dem Spiegel zündet die Röhre
    let p = 0; const w = gen(sec - t0, (t) => { p += up(t) / SR; return Math.sin(TAU * p) + 0.25 * Math.sin(TAU * 2 * p + 1); });
    lay(x, env(w, [[0, 0], [0.05, 0.8], [0.2, 1], [0.45, 0.4], [sec - t0, 0]]), 0.03, t0); lay(x, env(svf(noise(sec - t0, r), 'bp', up, 14), [[0, 0], [0.06, 1], [sec - t0, 0]]), 0.03, t0);
    return done(fade(drive(norm(x), 1.3), 0, 0.12));
  } },

  /* ------------------------------------------------------------ Parcours */
  // Stoppuhr gedrückt, los
  'course.start': { n: 1, gain: 0.406, make: () => {
    const r = rng(881), sec = 0.62, x = stereo(sec);
    lay(x, cut(play('klack', { rate: 1 }), 250), 0.62); lay(x, thump(0.05, 240, 140, 0.006, 0.01), 0.35);
    put(x, bar(r, WOOD, D5, 0.12, 0.45), 0.55, 0.012, -0.25); put(x, bar(r, WOOD, A5, 0.15, 0.5), 0.62, 0.085, 0.25); mix(x, widen(bar(r, STEEL, A5, 0.3, 0.5), 0.6), 0.2, 0.085);
    lay(x, widen(swish(0.36, r, (t) => 600 + 5200 * t, 1.1, [[0, 0.1], [0.1, 1], [0.36, 0]]), 0.9), 0.2);
    for (const c of x) { drive(c, 1.3); fade(c, 0, 0.18); }
    return done(x);
  } },
  // Die Fahrradklingel der Fahrschule, zweimal kurz, und das Glockenspiel hakt ab
  'course.checkpoint': { n: 1, gain: 0.392, make: () => {
    const r = rng(883), sec = 0.85, x = stereo(sec);
    put(x, ring(0.12, { hi: 4200 }), 0.2, 0, -0.25); put(x, ring(0.4, { hi: 4200 }), 0.28, 0.085, 0.2);
    put(x, bar(r, WOOD, A4, 0.12, 0.5), 0.4, 0, -0.2); put(x, bar(r, WOOD, D5, 0.18, 0.7), 0.6, 0.085, 0.1); put(x, bar(r, STEEL, D6, 0.36, 0.76), 0.4, 0.085, 0.25);
    for (const c of x) { drive(c, 1.25); fade(c, 0, 0.3); }
    return done(x);
  } },
  'course.finish': { n: 1, gain: 0.6, make: () => arrive(false) },
  'course.record': { n: 1, gain: 0.587, make: () => arrive(true) },
  // Gedämpfte Posaune, zwei Stufen runter und die letzte sackt durch
  'course.slow': { n: 1, gain: 0.36, make: () => {
    const x = buf(1.05), wah = (f, at, sec, g, sag = 0) => lay(x, env(svf(play('trompete', { rate: (t) => f / 470 * (1 - sag * (t / sec) ** 2) * (1 + 0.012 * Math.sin(TAU * 5.6 * t)), from: 0.006, sec }), 'lp', (t) => 500 + 1900 * Math.sin(Math.PI * Math.min(1, t / sec) ** 0.7) ** 2, 1.6), [[0, 0], [0.012, 1], [sec * 0.75, 0.75], [sec, 0]]), g, at);
    wah(F4, 0, 0.2, 0.7); wah(E4, 0.2, 0.2, 0.72); wah(D4, 0.4, 0.58, 0.95, 0.11);
    return done(fade(drive(norm(cut(x, 110, 3200)), 1.4), 0, 0.1));
  } },
  // Nicht schlimm: zwei weiche Töne nach unten
  'course.fall': { n: 1, gain: 0.224, make: () => {
    const r = rng(889), x = buf(0.44);
    for (const [f, at, g] of [[A4, 0, 0.6], [D4, 0.09, 0.85]]) { lay(x, bar(r, WOOD, f, 0.09, 0.35), g, at); lay(x, cut(play('hammer', { rate: f / 440, sec: 0.12, fade: 0.09 }), 100, 1800), 0.6 * g, at); } lay(x, swish(0.3, r, (t) => 1300 - 2400 * t, 1.1, [[0, 0.1], [0.05, 1], [0.3, 0]]), 0.14);
    return done(fade(filter(x, 'lp', 3600), 0.001, 0.12));
  } },

  /* ------------------------------------------------------ Heiße Kartoffel */
  // Streichholz ratscht, die Flamme schwillt an, fump, sie brennt
  'potato.light': { n: 2, gain: 0.279, make: (v) => {
    const r = rng(901 + v), x = buf(0.64), on = 0.1;
    lay(x, cut(play(['streich1', 'streich2'][v], { from: [0, 0.125][v], sec: 0.17, fade: 0.06 }), 700, 12000), 0.9);
    lay(x, env(svf(noise(0.5, r), 'bp', (t) => 300 + 900 * Math.exp(-(((t - 0.07) / 0.05) ** 2)), 0.8), [[0, 0], [0.06, 1], [0.16, 0.4], [0.5, 0]]), 0.5, on);
    lay(x, env(cut(play('dampf', { rate: 0.85, sec: 0.5, fade: 0.25 }), 900, 11000), [[0, 0.05], [0.06, 1], [0.2, 0.55], [0.5, 0]]), 0.6, on);
    lay(x, env(cut(play('fett', { rate: 0.85, from: [0.4, 1.9][v], sec: 0.52, fade: 0.12 }), 700, 9000), [[0, 0.1], [0.07, 1], [0.52, 0.5]]), 0.55, on);
    return done(fade(drive(norm(x), 1.2), 0, 0.18));
  } },
  // Nass in beide Hände, flutscht nach oben weg, und sofort zischt es
  'potato.pass': { n: 3, gain: 0.315, make: (v) => {
    const r = rng(911 + v), p = [1, 0.92, 1.08][v], x = buf(0.38);
    lay(x, cut(play(['hand1', 'hand3', 'hand1'][v], { rate: 0.8 * p }), 180, 8000), 0.8); lay(x, cut(play('klatsch', { rate: 1.1 * p, sec: 0.1, fade: 0.07 }), 200, 7000), 0.4); lay(x, thump(0.1, 230 * p, 110 * p, 0.01, 0.02), 0.2);
    lay(x, cut(play('nass' + (v + 1), { rate: (t) => (0.95 + 2.2 * t) * p, sec: 0.2, fade: 0.08 }), 150, 8000), 0.6, 0.004); lay(x, fizz(r, 0.36, 0.1), 0.6, 0.012);
    return done(fade(drive(norm(x), 1.5), 0, 0.12));
  } },
  // Autsch, heiß: scharfes Zischen, dann sagt jemand ein tiefes Oh-oh
  'potato.mine': { n: 1, gain: 0.278, make: () => {
    const r = rng(921), sec = 0.7, x = stereo(sec), y = buf(sec);
    for (const [f, dur, g, at] of [[A3, 0.13, 0.85, 0.14], [F4 / 2, 0.27, 1, 0.3]]) { lay(y, voice(f, dur), g, at); lay(y, wah(f, dur), 0.3 * g, at); }
    lay(x, widen(fizz(r, 0.5, 0.06), 0.6), 0.95); lay(x, widen(cut(fizz(r, 0.5, 0.25), 4500), 0.8), 0.22, 0.05); lay(x, cut(play('hand1', { rate: 0.85 }), 200, 7000), 0.45); lay(x, y, 0.85);
    for (const c of x) { drive(c, 1.2); fade(c, 0, 0.15); }
    return done(x);
  } },
  // Plopp, und die gestopfte Trompete macht zwei freche Töne nach oben: jetzt hat sie ein anderer
  'potato.free': { n: 1, gain: 0.323, make: () => {
    const r = rng(931), sec = 0.6, x = stereo(sec);
    lay(x, cut(play('plopp', { rate: 0.8 }), 120, 7000), 1.1);
    [[D4, 0.085, 0.1, 0.6], [A4, 0.185, 0.24, 0.75]].forEach(([f, at, dur, g], i) => { put(x, wah(f, dur, 0.8, 1, 0.045), g, at, i * 0.3 - 0.15); put(x, bar(r, WOOD, f * 2, 0.09 + 0.04 * i, 0.4), 0.34, at, i * 0.6 - 0.3); });
    for (const c of x) { drive(c, 1.4); fade(c, 0, 0.12); }
    return done(x);
  } },
  // Die Kartoffel klatscht in die Hand, darin ein trockenes Tock auf D
  'potato.tick': { n: 4, gain: 0.231, make: (v) => plop(rng(941 + v), v, 0) },
  'potato.hot': { n: 3, gain: 0.225, make: (v) => plop(rng(947 + v), v, 1) },
  // Heißes Fett und eine Zündschnur, die flackert. Die lauten Spritzer sind gezähmt, sonst hört man alle vier Sekunden denselben
  'potato.fuse': { n: 1, loop: true, gain: 0.158, make: () => {
    const r = rng(953), x = norm(cut(play('fett', { rate: 1, fade: 0 }), 800, 8000)), s = svf(noise(x.length / SR, r), 'bp', (t) => 4300 + 1000 * Math.sin(Math.PI * t), 1);
    let e = 0, w = 0.6, to = 0.6;
    for (let i = 0; i < x.length; i++) { e = Math.max(Math.abs(x[i]), e * 0.9985); x[i] /= Math.sqrt(0.04 + e); if (!(i % 1300)) to = range(r, 0.15, 1); w += (to - w) * 0.003; s[i] *= w; }
    lay(each(norm(x), (v) => Math.tanh(v * 2.5)), s, 0.2);
    return norm(loopable(cut(x, 800, 8000), 0.2));
  } },
  // Der Brei klatscht hin, dann regnet es Stücke, und ganz zum Schluss kommt noch eins
  'potato.boom': { n: 2, gain: 0.241, make: (v) => {
    const r = rng(951 + v), x = buf(1.4), p = [1, 0.9][v];
    lay(x, cut(play('klatsch', { rate: 0.7 * p }), 80, 6000), 0.9); lay(x, cut(play('platsch', { rate: 0.8 * p, sec: 0.4, fade: 0.2 }), 150, 8000), 0.6); lay(x, cut(play('nass1', { rate: 0.62 * p, sec: 0.2, fade: 0.14 }), 80, 5000), 0.7);
    lay(x, cut(play('hand2', { rate: 0.7 * p }), 90, 6000), 0.6); lay(x, burst(0.25, r, 'lp', 900, 0.8, 0.045), 0.5);
    const piece = (k, p) => (k % 3 === 1 ? play('tropf', { rate: 0.95 * p }) : perc(play(k % 3 ? 'klatsch' : 'nass' + (1 + Math.floor(r() * 3)), { rate: 1.3 * p, from: 0.002, sec: 0.12 }), range(r, 0.012, 0.03)));
    for (let k = v, t = 0.26; t < 0.88; k++, t += range(r, 0.025, 0.14)) lay(x, cut(piece(k, range(r, 0.75, 1.35)), 220, 9000), 0.5 * range(r, 0.35, 1) * (1 - 0.5 * t), t);
    lay(x, perc(cut(play('klatsch', { rate: 1.25, sec: 0.12 }), 200, 7000), 0.03), 0.45, 1.13); lay(x, cut(play('nass3', { rate: 1.15, sec: 0.16, fade: 0.1 }), 200, 7000), 0.4, 1.13);
    return done(fade(drive(norm(x), 1.5), 0, 0.12));
  } },

  /* --------------------------------------------------------- Scheibenjagd */
  // Emailleschild auf Holz: trockenes Klack, darin das D (Emaille und Holz sind darauf gestimmt), dann rieseln echte Scherben
  'target.hit': { n: 4, gain: 0.574, make: (v) => {
    const r = rng(961 + v), sec = 0.34, x = stereo(sec), p = [1, 0.95, 1.05, 0.98][v], m = buf(sec), s = stereo(sec);
    lay(m, filter(cut(play('teller', { rate: 1.05 * p }), 250), 'high', 2500, 0.7, 8), 0.8); lay(m, cut(play('klack', { rate: 1.3 * p, sec: 0.05, fade: 0.03 }), 2200), 0.4); lay(m, cut(play('emaille', { rate: 0.59, sec: 0.12, fade: 0.09 }), 400, 12000), 0.35); lay(m, cut(play('karton1', { rate: 1.184 }), 130, 6000), 0.6);
    lay(m, modal(0.26, [[D5, 0.034, 1], [D5 * 1.004, 0.03, 0.35], [D4, 0.028, 0.3], [D5 * 2.76, 0.016, 0.45], [D5 * 5.4, 0.007, 0.3]], { strike: 0.0003 }), 0.8);
    put(s, cut(play('scherben', { rate: [1.25, 1.4, 1.1, 1.35][v], from: [0, 0.128, 0.375, 0.375][v], sec: 0.27, fade: 0.1 }), 1500), 0.75, 0.05, [-0.5, 0.5, 0.35, -0.35][v]);
    for (let k = 0; k < 4; k++) put(s, cut(play(k % 2 ? 'chips' : 'splitter', { rate: range(r, 1, 1.6), fade: 0.03 }), 1500), 0.7 * 0.78 ** k * range(r, 0.6, 1), 0.045 + k * 0.045 + 0.03 * r(), range(r, -0.8, 0.8));
    lay(x, [m.slice(), m], 1); lay(x, s, 0.34);
    for (const c of x) { drive(c, 2.2); fade(c, 0, 0.12); }
    return done(x);
  } },
  // Genau die Mitte: ein echtes Glöckchen auf A, beim zweiten Mal stoßen Gläser mit an
  'target.bull': { n: 2, gain: 0.444, make: (v) => {
    const r = rng(967 + v), x = stereo(0.55);
    put(x, filter(cut(play('glocke', { rate: 0.605 }), 1200), 'peak', 4620, 1.5, -5), 0.9, 0, [-0.15, 0.15][v]); if (v) put(x, cut(play('glaeser', { rate: 1.342 }), 1200), 0.55, 0, -0.2);
    mix(x, widen(bar(r, STEEL, A6, 0.2, 0.5), 0.6), 0.3); put(x, bar(r, STEEL, A6 * [2, 1.5][v], 0.1, 0.35), 0.15, 0.012, 0.3 - 0.6 * v);
    put(x, cut(play('splitter', { rate: 1.5 }), 2500), 0.35, 0, 0.1); room(x, x[0].slice(), 0.2, 0.4, 0.5);
    for (const c of x) fade(c, 0, 0.2);
    return done(x);
  } },
  // Luft saust nach oben, oben glitzert es
  'target.air': { n: 2, gain: 0.288, make: (v) => {
    const r = rng(971 + v), x = stereo(0.5);
    lay(x, widen(swish(0.36, r, (t) => 750 * 9 ** Math.min(1, t / 0.26), 1.3, [[0, 0.4], [0.01, 0.8], [0.12, 1], [0.36, 0, 2]]), 0.9, 5 + v), 0.8); lay(x, widen(env(cut(play('dampf', { rate: (t) => 0.6 + 2.4 * t, sec: 0.3, fade: 0.2 }), 900, 13000), [[0, 0.7], [0.12, 1], [0.3, 0]]), 0.7), 0.35);
    [[D6, F6, A6, D7], [E6, A6, H6, D7]][v].forEach((f, i) => put(x, bar(r, STEEL, f * 2, 0.13, 0.3), 0.17, 0.1 + 0.05 * i + 0.02 * r(), i % 2 ? 0.7 : -0.7));
    for (const c of x) fade(c, 0, 0.12);
    return done(x);
  } },
  // Zwischenzeit: ein Tack der Stoppuhr, dann drei Töne die Treppe hoch, Holz mit echtem Glöckchen darüber
  'target.split': { n: 1, gain: 0.244, make: () => {
    const r = rng(977), x = stereo(0.95);
    lay(x, cut(play('tack'), 250), 0.5);
    [D4, F4, A4].forEach((f, i) => { put(x, bar(r, WOOD, f, 0.2, 0.75), 0.7, i * 0.1, i * 0.35 - 0.35); put(x, cut(play('glocke', { rate: 2.42 * f / A6 }), 1000), 0.25, i * 0.1, i * 0.35 - 0.35); });
    for (const c of x) { drive(c, 1.2); fade(c, 0, 0.35); }
    return done(x);
  } },
  // Hier bin ich: klopf, klopf, pling. Breit und mit hartem Anfang, damit man die Richtung hört
  'target.next': { n: 2, gain: 0.37, make: (v) => {
    const r = rng(979 + v), x = buf(0.42), p = [1, 1.06][v];
    for (const [t, g] of [[0, 1], [0.085, 0.9]]) {
      lay(x, cut(play('teller', { rate: 1.5 * p, sec: 0.055, fade: 0.03 }), 600, 14000), 0.6 * g, t); lay(x, cut(play('klack', { rate: 1.05 * p }), 500, 12000), 0.5 * g, t); lay(x, cut(play('hammer', { rate: 1.5 * p, sec: 0.07, fade: 0.04 }), 300, 7000), 0.5 * g, t);
      lay(x, modal(0.07, [[A5 * p, 0.012, 1], [2050 * p, 0.007, 0.8], [3900 * p, 0.004, 0.6]], { strike: 0.0002 }), 0.5 * g, t);
    }
    filter(x, 'high', 3200, 0.7, 7); lay(x, bar(r, STEEL, [D6, A5][v], 0.1, 0.24), 0.4, 0.17); lay(x, cut(play('glocke', { rate: 0.808, sec: 0.24, fade: 0.14 }), 1200), 0.45, 0.17);
    return done(fade(drive(norm(x), 1.4), 0, 0.1));
  } },
  'target.bronze': { n: 1, gain: 0.441, make: () => medal(0) },
  'target.silber': { n: 1, gain: 0.388, make: () => medal(1) },
  'target.gold': { n: 1, gain: 0.362, make: () => medal(2) },
  // Neue Bestzeit: drei Glöckchen im Vorbeiwischen, dann funkelt es aus. Liegt über jeder der drei Medaillen
  'target.record': { n: 1, gain: 0.345, make: () => {
    const r = rng(987), x = stereo(1.5);
    [[A6, D6, 0, 0.6, -0.5], [D7, A6, 0.07, 0.8, 0.1], [2637.02, D7, 0.15, 0.55, 0.55]].forEach(([f, low, at, g, q]) => { put(x, cut(play('glocke', { rate: 0.605 * f / A6 }), 1200), g, at, q); put(x, bar(r, STEEL, low, 0.55, 1.2), 0.14, at, -q); });
    lay(x, widen(env(cut(play('tamburin', { rate: 1.05 }), 4000), [[0, 0.4], [0.05, 1], [0.38, 0]]), 0.9), 0.6, 0.06); lay(x, widen(env(svf(noise(1.2, r), 'bp', (t) => 6000 + 3500 * Math.min(1, t * 2), 0.9), [[0, 0.2], [0.12, 1], [1.2, 0]]), 1, 7), 0.25);
    for (let k = 0; k < 9; k++) put(x, cut(play(k % 2 ? 'splitter' : 'glaeser', { rate: range(r, 1.6, 2.4), fade: 0.03 }), 3000), 0.3 * 0.86 ** k * range(r, 0.5, 1), 0.3 + 0.8 * ((k + r()) / 9) ** 1.2, range(r, -0.9, 0.9));
    room(x, x[0].slice(), 0.25, 1.1, 1.3); for (const c of x) fade(c, 0, 0.6);
    return done(x);
  } },

  /* ----------------------------------------------------------- Aufkleber */
  // Containerblech gibt nach und scheppert kurz am Rahmen
  'sticker.metal': { n: 2, gain: 0.134, make: (v) => slap(v, 0.42, (x, r, p) => {
    lay(x, cut(play('platte', { rate: [0.74, 0.66][v], sec: 0.4, fade: 0.28 }), 170, 5200), 0.62);
    lay(x, modal(0.4, [[96, 0.05, 0.8], [143, 0.05, 1], [231, 0.045, 1], [352, 0.04, 0.8], [547, 0.03, 0.6], [905, 0.022, 0.5]].map(([f, t, a]) => [f * p, t, a]), { r, spread: 0.03, strike: 0.001 }), 0.42);
    for (let k = 0, t = 0.028, g = 0.26; k < 7; k++, t += range(r, 0.017, 0.032), g *= 0.72) lay(x, modal(0.06, [[1130, 0.012, 1], [1720, 0.01, 0.9], [2540, 0.007, 0.7], [3650, 0.004, 0.5]], { r, spread: 0.06, strike: 0.0003 }), g, t);
  }) },
  'sticker.wood': { n: 2, gain: 0.242, make: (v) => slap(v, 0.26, (x, r, p) => {
    lay(x, cut(play('karton1', { rate: 1.25 * p, sec: 0.16, fade: 0.1 }), 90, 4000), 0.7); lay(x, modal(0.12, [[236, 0.016, 1], [351, 0.013, 0.9], [512, 0.01, 0.9], [790, 0.007, 0.7], [1180, 0.004, 0.5]].map(([f, t, a]) => [f * p, t, a]), { r, spread: 0.05, strike: 0.0008 }), 0.4);
  }) },
  'sticker.stone': { n: 2, gain: 0.353, make: (v) => slap(v, 0.22, (x, r, p) => { lay(x, burst(0.05, r, 'bp', 480 * p, 0.8, 0.007), 0.5); lay(x, burst(0.03, r, 'bp', 2500 * p, 0.8, 0.0028), 0.35); }) },
};

/* -------------------------------------------------------- Schwung-Treppe */
function stair(n) {
  const r = rng(860 + n), sec = [0, 0.42, 0.52, 0.64, 1.6][n], x = stereo(sec), run = [A3, D4, F4, A4, D5].slice(0, n + 1), gap = 0.055, top = n * gap, wide = [0, 0.15, 0.4, 0.65, 0.9][n];
  run.forEach((f, i) => { const last = i === n; put(x, drum(r, f, last ? [0, 0.1, 0.12, 0.15, 0.26][n] : 0.07, last ? Math.min(1, sec - top) : 0.3), last ? 0.7 : 0.4, i * gap, last ? 0 : (i % 2 ? 1 : -1) * wide * 0.8); });
  // auf dem letzten Ton stehen seine Oktave, der Akkord der Stufe und obendrauf ein Glanz
  if (n > 1) put(x, drum(r, run[n] * 2, 0.07 + 0.02 * n, Math.min(0.7, sec - top)), 0.13 * n, top);
  if (n > 1) run.slice(0, n).forEach((f, i) => put(x, drum(r, f, 0.09 + 0.02 * n, Math.min(0.7, sec - top)), 0.07 * n, top, (i % 2 ? -1 : 1) * wide));
  mix(x, widen(bar(r, STEEL, run[n] * 4, 0.12 + 0.06 * n, sec - top), wide), [0, 0.06, 0.13, 0.24, 0.26][n], top);
  lay(x, widen(swish(top + 0.24, r, (t) => 500 + (1400 + 900 * n) * t / (top + 0.1), 1.1, [[0, 0.1], [top + 0.02, 1], [top + 0.24, 0]]), wide), 0.1 + 0.03 * n);
  if (n > 2) lay(x, thump(0.3, 200, D3 / 2 * (n > 3 ? 1 : 1.5), 0.016, 0.03 + 0.012 * n), n > 3 ? 0.46 : 0.2, top);
  if (n > 3) { // Hopfenrausch: Tusch, Gläser, Schellenkranz
    const b = stereo(1);
    brass(b, 0, 0.6, 4800, [[D4, 0.5, -0.2], [F4, 0.4, 0.6], [A4, 0.45, -0.6], [D5, 0.5, 0.2]]); lay(x, b, 0.42, top); mix(x, reverb(b[1], { t60: 0.9, sec: 1.2, size: 1.2, damp: 0.45 }), 0.18, top);
    put(x, cut(play('glaeser', { rate: 0.8957 }), 600), 0.36, top + 0.1, -0.5); put(x, cut(play('glaeser', { rate: 1.129 }), 600), 0.3, top + 0.2, 0.5);
    lay(x, widen(cut(play('tamburin', { rate: 1 }), 2500), 0.9), 0.2, top); lay(x, widen(cut(play('tamburin', { rate: 1.06 }), 3000), 0.9, 9), 0.13, top + 0.2);
    [D6, F6, A6, D7].forEach((f, i) => put(x, bar(r, STEEL, f, 0.4, 0.95), 0.12, top + 0.1 + i * 0.05, 0.7 - i * 0.45));
    lay(x, glitter(r, 0.9, 16, 0, 0.62), 0.13, top + 0.12);
  }
  for (const c of x) { drive(c, 1.3); fade(c, 0, [0, 0.14, 0.17, 0.22, 0.5][n]); }
  return done(x);
}
/* ----------------------------------------------------------------- Ziel */
// Stoppuhr, Hafenglocke, Tusch. Die Bestzeit steigt eine Terz weiter, und das Glockenspiel hört gar nicht mehr auf
function arrive(record) {
  const r = rng(record ? 887 : 885), sec = record ? 2.2 : 1.7, x = stereo(sec), b = stereo(1.4), t1 = 0.13, t2 = 0.26, t3 = record ? 0.45 : 0.26;
  lay(x, cut(play('klack', { rate: 0.95 }), 250), 0.4);
  for (const at of [0, t1]) brass(b, at, 0, 5000, [[A3, 0.35, -0.4], [D4, 0.35, 0.4], [A4, 0.5]], true);
  if (record) brass(b, t2, 0.2, 5000, [[H3, 0.35, -0.4], [E4, 0.35, 0.4], [A4, 0.4]]);
  brass(b, t3, 0.9, 5000, [[D3, 0.4], [D4, 0.45, -0.25], ...(record ? [[A4, 0.42, 0.55], [D5, 0.45, -0.55], [F5, 0.55, 0.1]] : [[F4, 0.4, 0.55], [A4, 0.42, -0.55], [D5, 0.55, 0.1]])]);
  lay(x, b, 0.62); room(x, b[0], 0.3, 1.1, 1.6);
  put(x, bell(r, D5, 0.42, sec - t3), 0.4, t3, -0.15); if (record) put(x, bell(r, D6, 0.35, sec - t3 - 0.2), 0.24, t3 + 0.2, 0.3);
  lay(x, thump(0.4, 200, D2, 0.018, 0.09), 0.45, t3);
  const run = record ? [D6, E6, F6, A6, H6, D7] : [D6, A6];
  run.forEach((f, i) => put(x, bar(r, STEEL, f, 0.45, 1), 0.15, t3 + i * (record ? 0.06 : 0.09), i % 2 ? 0.5 : -0.5));
  if (record) { lay(x, widen(cut(play('tamburin', { rate: 1 }), 2500), 0.9), 0.17, t3); lay(x, glitter(r, 1.2, 20, 0, 0.9, 1), 0.13, t3 + 0.2); }
  for (const c of x) { drive(c, 1.3); fade(c, 0, 0.5); }
  return done(x);
}
/* ------------------------------------------------------- Heiße Kartoffel */
// Zischen: echter Dampf, vorn scharf, mit Spritzern vom Fett darin
function fizz(r, sec, tau) {
  const o = buf(sec);
  lay(o, perc(cut(play('dampf', { rate: range(r, 0.97, 1.05), from: 0.02, sec, fade: 0.05 }), 1200, 12000), tau, { a: 0.0008 }), 1); lay(o, burst(0.012, r, 'hp', 3500, 0.7, 0.003), 0.7);
  return norm(lay(o, perc(cut(play('fett', { rate: range(r, 1, 1.2), from: range(r, 0.2, 2.5), sec, fade: 0.05 }), 1500, 10500), tau * 1.6), 0.4));
}
// Gestopfte Trompete: Der Dämpfer geht auf und wieder zu, der Ton rutscht von a nach b, in etwa drop Sekunden
function wah(f, sec, a = 1.05, b = 0.95, drop = 0.12) {
  return norm(env(svf(play('trompete', { rate: (t) => f / 470 * (b + (a - b) * Math.exp(-t / drop)), from: 0.006, sec }), 'lp', (t) => 380 + 520 * Math.sin(Math.PI * Math.min(1, t / sec)) ** 0.8, 2.2), [[0, 0], [0.012, 1], [sec * 0.6, 0.8], [sec, 0]]));
}
// Eine Stimme sagt Oh: Obertöne unter den drei Formanten des Vokals, die Tonhöhe rutscht etwas ab und zittert. Ohne Formanten klingt es wie ein Pups
function voice(f, sec) {
  const o = buf(sec);
  for (let h = 1; h <= 14; h++) {
    let a = 0.12 / h, ph = h * h * 0.7; for (const [c, w, g] of [[430, 90, 1], [820, 110, 0.5], [2500, 200, 0.06]]) a += g / (1 + ((f * h - c) / w) ** 2);
    for (let i = 0; i < o.length; i++) { const t = i / SR; ph += TAU * h * f * (1.05 - 0.1 * t / sec + 0.006 * Math.sin(34.6 * t)) / SR; o[i] += Math.sin(ph) * a; }
  }
  return norm(env(o, [[0, 0], [0.03, 1], [sec * 0.55, 0.9], [sec, 0]]));
}
// Kartoffel in der Hand: Klatsch, etwas nass, und ein Tock wie auf Holz, das D ist der Ton für die Maschine. hot zischt und hat oben etwas Alarm
function plop(r, v, hot) {
  const sec = 0.145, x = buf(sec), p = [1, 0.95, 1.05, 0.98][v];
  lay(x, cut(play(['hand3', 'hand1', 'hand3', 'hand1'][v], { rate: [0.72, 0.9][hot] * p }), 160, [4500, 9000][hot]), 0.75); lay(x, cut(play('nass' + (1 + v % 3), { rate: 1.2 * p, sec: 0.07, fade: 0.05 }), 180, 6000), 0.45);
  lay(x, cut(play('karton1', { rate: 1.5 * p, sec: 0.08, fade: 0.05 }), 160, 3500), [0.5, 0.35][hot]); lay(x, thump(0.07, 200 * p, 110 * p, 0.007, 0.014), 0.18);
  lay(x, modal(0.11, [[D5, 0.014, 1], [D5 * 2.57, 0.006, 0.5], [D5 * 4.4, 0.003, 0.3]], { strike: 0.0004 }), 0.68, 0.001);
  if (hot) { lay(x, cut(fizz(r, 0.13, 0.05), 2200), 0.7, 0.002); lay(x, cut(play('klack', { rate: 1.5 * p }), 1500), 0.3); lay(x, modal(0.13, [[D6, 0.026, 1], [D6 * 1.5, 0.018, 0.5]], { strike: 0.0002 }), 0.3, 0.001); }
  return done(fade(drive(norm(x), 1.5), 0, 0.05));
}

/* ---------------------------------------------------------- Scheibenjagd */
// Medaillen: k = 0 Bronze, 1 Silber, 2 Gold. Dieselbe Fanfare, jedes Mal ein Stockwerk mehr
function medal(k) {
  const r = rng(981 + k), sec = [1.3, 1.6, 2.2][k], x = stereo(sec), b = stereo(1.5), top = [0.14, 0.26, 0.4][k];
  if (k) for (const at of k > 1 ? [0, 0.13] : [0]) brass(b, at, 0, 4600, [[A3, 0.35, -0.4], [D4, 0.35, 0.4], [A4, 0.5]], true); if (k > 1) brass(b, 0.26, 0.16, 4600, [[H3, 0.35, -0.4], [E4, 0.35, 0.4], [A4, 0.4]]); if (k === 1) brass(b, 0.13, 0, 4600, [[A3, 0.35, -0.4], [F4, 0.35, 0.4], [A4, 0.5]], true);
  if (!k) brass(b, 0, 0, 3600, [[A3, 0.4, -0.3], [D4, 0.5, 0.3]], true);
  brass(b, top, [0.6, 0.8, 1][k], [3400, 4600, 5400][k], [[[D4, 0.5, -0.2], [F4, 0.45, 0.4], [A4, 0.5]], [[D4, 0.45, -0.25], [A4, 0.45, 0.5], [D5, 0.55]], [[D3, 0.35], [D4, 0.45, -0.25], [A4, 0.42, 0.55], [D5, 0.45, -0.55], [F5, 0.55, 0.1]]][k]);
  lay(x, b, 0.6); room(x, b[0], 0.28, 1, 1.4); lay(x, thump(0.4, 190, D2, 0.018, 0.08), [0.25, 0.35, 0.45][k], top);
  [[D5, F5, A5], [D5, A5, D6, F6], [D6, E6, F6, A6, H6, D7]][k].forEach((f, i) => put(x, bar(r, STEEL, f, 0.42, 1), 0.18, top + i * 0.06, i % 2 ? 0.45 : -0.45));
  if (k > 1) { put(x, bell(r, D5, 0.4, sec - top), 0.35, top, -0.15); lay(x, widen(cut(play('tamburin'), 2500), 0.9), 0.17, top); lay(x, widen(env(cut(play('konfetti', { rate: 1.05, fade: 0.3 }), 1500, 11000), [[0, 0.5], [0.1, 1], [1, 0]]), 0.8), 0.12, top); lay(x, glitter(r, 1.2, 18, 0, 0.9, 1), 0.12, top + 0.15); }
  for (const c of x) { drive(c, 1.3); fade(c, 0, 0.45); }
  return done(x);
}
