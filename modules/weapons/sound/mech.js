// Mechanik: Nachladen, Verschlüsse, Pumpen, Ziehen, Hülsen und die Rohrzange. Alles gerechnet, keine Aufnahmen.
// Ein Klang ist eine kleine Partitur aus Anschlägen (hit), Schaben (rub), Klappern, Luft und Stoff. Jedes Bauteil hat feste
// Eigenschwingungen (T), damit Magazin, Verschluss und Ziehen hörbar am selben Gerät passieren. Die Zeiten passen zu anims.js.
// lead = Sekunden vom Anfang bis zum Hauptanschlag (vorher schabt es schon): Wer den Klang auf einen Zeitpunkt aus timing.js legt,
// startet ihn um lead früher. Ohne lead sitzt der Anfang auf dem Zeitpunkt.
import { SR, rng, range, buf, gen, noise, filter, svf, perc, each, drive, mix, pan, norm, trim, fade, widen } from './dsp.js';

const TAU = Math.PI * 2, ms = 0.001;

/* ------------------------------------------------------------ Bauteile */
// Ein Bauteil ist eine Liste von Klangfarben [Hz, Lautstärke, Abklingen ms], ähnlich wie Vokale: 750/1300 klingt nach "Klack", 450/800 nach "Tock".
// Aus jeder Farbe werden n dicht liegende, unharmonische Schwingungen, die sich aneinander reiben: Blech statt Glöckchen. Nach oben werden es mehr.
const body = (seed, ...bands) => {
  const r = rng(seed);
  return bands.flatMap(([f, g, tau, n = f < 1500 ? 3 : f < 4000 ? 4 : 5, w = 0.13]) => Array.from({ length: n }, (_, k) => [f * (1 + w * (2 * (k + r()) / n - 1)), tau * ms * range(r, 0.8, 1.2), g * range(r, 0.6, 1)]));
};
// Freie Scheibe (Bratpfanne): jede Schwingung doppelt und leicht verstimmt, das eiert schön
const disc = (seed, f, tau, tilt) => body(seed, ...[1, 1.73, 2.33, 3.91, 4.11, 6.3, 6.71, 9.2].map((k) => [f * k, k ** -tilt, tau * k ** -0.55, 2, 0.006]));

const T = {
  arMag: body(11, [780, 1, 9], [1420, 0.9, 11], [2700, 0.8, 12], [4900, 0.6, 10], [8200, 0.35, 7]),
  arBox: body(12, [1150, 0.9, 10], [2100, 1, 13], [3600, 0.9, 13], [6100, 0.65, 10], [9500, 0.4, 7]),
  arBolt: body(13, [1700, 0.6, 11], [3100, 1, 16], [5200, 0.9, 15], [8300, 0.6, 10]),
  rivet: body(14, [3400, 0.8, 7], [5600, 1, 7], [8600, 0.7, 5]),
  snMag: body(21, [620, 0.9, 9], [1080, 0.7, 10], [2900, 0.6, 12], [5400, 0.35, 9]),
  snBox: body(22, [420, 0.8, 12], [760, 0.9, 12], [1900, 0.35, 12], [3400, 0.6, 14], [6200, 0.35, 10]),
  snBolt: body(23, [1250, 0.5, 11], [2450, 1, 17], [4300, 0.9, 17], [7200, 0.5, 12]),
  sgBox: body(31, [340, 0.8, 16], [690, 1, 16], [1250, 1, 16], [2300, 0.9, 15], [4100, 0.6, 12], [7000, 0.35, 8]),
  sgWood: body(32, [240, 1, 9], [410, 0.9, 8], [730, 0.7, 6], [1150, 0.35, 4]),
  sgTube: body(33, [560, 0.8, 14], [1040, 1, 15], [1900, 0.7, 14], [3600, 0.5, 11]),
  shell: body(34, [520, 0.9, 6], [930, 1, 6], [1700, 0.6, 5], [3100, 0.3, 3]),
  rkSheet: body(41, [210, 0.8, 40], [370, 1, 38], [640, 0.9, 36], [1050, 0.8, 34], [1800, 0.6, 28], [3100, 0.45, 20], [5600, 0.25, 13]),
  rkClamp: body(42, [1350, 0.6, 16], [2350, 1, 20], [3900, 0.9, 19], [6400, 0.5, 14]),
  rkLatch: body(45, [290, 0.8, 22], [530, 1, 21], [1480, 0.7, 19], [2850, 0.9, 17], [5100, 0.6, 12], [8800, 0.35, 7]),
  rkPaper: body(43, [190, 1, 12], [330, 0.8, 9], [560, 0.5, 6], [900, 0.25, 4]),
  stick: body(44, [760, 1, 5], [1350, 0.8, 4.5], [2300, 0.4, 3]),
  palm: body(51, [190, 1, 7], [340, 0.8, 6], [620, 0.5, 4], [1300, 0.2, 2.5]),
  dry: body(52, [620, 0.8, 10], [980, 1, 12], [1700, 0.6, 11], [3300, 0.5, 10], [5800, 0.3, 7]),
  glass: body(53, [4300, 1, 14], [7100, 0.7, 9], [10400, 0.4, 6]),
  brass: body(54, [3300, 0.7, 17, 3, 0.02], [4400, 0.8, 17, 3, 0.024], [5950, 1, 16, 3, 0.026], [8100, 0.8, 13, 3, 0.03], [11000, 0.5, 8], [1800, 0.2, 3]),
  jaw: body(61, [2050, 0.8, 22], [3300, 1, 24], [5100, 0.7, 20], [7900, 0.4, 13]),
  pan: disc(62, 455, 105, 0.35),
  gong: disc(67, 418, 185, 0.1),
  steel: body(63, [820, 0.6, 34], [1480, 1, 30], [2350, 0.9, 24], [3600, 0.8, 17], [5400, 0.5, 11]),
  wall: body(64, [120, 0.9, 120, 4, 0.2], [230, 1, 110, 4, 0.2], [430, 0.9, 90, 4, 0.2], [820, 0.8, 70, 4, 0.2], [1500, 0.7, 46, 4, 0.2], [2700, 0.5, 28, 4, 0.2], [4700, 0.35, 16, 4, 0.2]),
  stone: body(65, [1100, 0.5, 3], [2300, 1, 3], [4300, 0.9, 2.2], [7000, 0.6, 1.6]),
  plank: body(66, [230, 0.7, 11], [430, 1, 11], [700, 1, 9], [1020, 0.8, 7], [1700, 0.5, 5], [2900, 0.3, 3]),
};

/* ------------------------------------------------------------ Bausteine */
// Tempo beim Schaben: ease = weich los, weich an; rush = wird immer schneller bis zum Anschlag; slow = schnell los, läuft aus
const ease = (q) => 4 * q * (1 - q), rush = (q) => 0.1 + 0.9 * q * q, slow = (q) => (1 - q) ** 1.3;
const OIL = { grit: 26000, dry: 1.6, rough: 0.3 };

// Körper mit einem beliebigen Signal anregen und ausklingen lassen. Jeder Aufruf trifft eine andere Stelle: Lautstärken würfeln, Tonhöhe minimal.
function ring(x, modes, r, p = 1) {
  const o = new Float32Array(x.length + Math.round(Math.max(...modes.map((m) => m[1])) * 7.5 * SR));
  for (const [f0, tau, amp] of modes) {
    const f = f0 * p * (1 + (r() - 0.5) * 0.02), b0 = amp * range(r, 0.35, 1.3); if (f > SR * 0.45) continue;
    const w = TAU * f / SR, d = Math.exp(-1 / (tau * SR)), a1 = 2 * d * Math.cos(w), a2 = -d * d, b = b0 * Math.sin(w), n = Math.min(o.length, x.length + Math.round(tau * 7.5 * SR));
    let y1 = 0, y2 = 0;
    for (let i = 0; i < n; i++) { const y = (i < x.length ? b * x[i] : 0) + a1 * y1 + a2 * y2; y2 = y1; y1 = y; o[i] += y; }
  }
  return o;
}
// b auf a legen, das Ergebnis ist so lang wie nötig
const lay = (a, b, g = 1, at = 0) => { const n = Math.round(at * SR) + b.length, o = a.length >= n ? a : new Float32Array(n); if (o !== a) o.set(a); return mix(o, b, g, at); };
// Kontakt: ein weicher Buckel von w ms mit Fläche 1, in einem Puffer von sec. Kurz heißt hart und hell, lang heißt weich und dumpf.
function bump(sec, w) { const x = buf(sec), n = Math.min(x.length, Math.max(3, Math.round(w * ms * SR))); for (let i = 0; i < n; i++) x[i] = (1 - Math.cos(TAU * (i + 0.5) / n)) / n; return x; }
// Gewicht in der Hand: stumpfer, tiefer Stoß aus drei stark gedämpften Tönen, damit es nicht wie eine Trommel wummert
const thud = (r, f, tau) => norm(ring(bump(0.004, 2), [[f, tau * ms, 1], [f * 1.62, tau * ms * 0.7, 0.7], [f * 2.45, tau * ms * 0.5, 0.5]], r));
// Anschlag: n Kontakte im Abstand gap, jeder trifft eine andere Stelle und klingt deshalb anders. hard = Kontaktdauer, snap = Kontaktgeräusch,
// fizz = dichtes Rauschen zwischen den Schwingungen, oben schneller weg als unten, low = Gewicht bei lf Hz,
// fat = Sättigung: staucht die Spitze, dadurch wirkt der Körper dahinter dicker
function hit(r, modes, { hard = 0.12, n = 3, gap = 4, snap = 0.6, bright = 9000, fizz = 0.18, low = 0, lf = 160, lt = 14, p = 1, fat = 2 } = {}) {
  const c = buf(n * gap * 1.5 * ms + 0.02);
  let o = buf(0.01);
  p *= range(r, 0.975, 1.025);
  for (let k = 0, t = 0, g = 1; k < n; k++) {
    const q = perc(filter(svf(noise(0.02, r), 'lp', (u) => 1800 + bright * Math.exp(-u / 0.0022), 0.6), 'hp', 900), 0.0016 + 0.0012 * r());
    o = lay(o, ring(mix(bump(0.02, hard * range(r, 0.8, 1.3)), q, 0.012), modes, r, p), g, t); mix(c, q, g, t);
    t += gap * range(r, 0.5, 1.5) * ms; g *= range(r, 0.35, 0.7);
  }
  o = lay(norm(o), norm(c), snap);
  if (fizz) o = lay(o, norm(perc(filter(svf(noise(0.06, r), 'lp', (u) => 2500 + 11000 * Math.exp(-u / 0.009), 0.6), 'hp', 1100), 0.011, { a: 0.0006 })), fizz);
  if (low) o = lay(o, thud(r, lf * p, lt), low);
  return drive(norm(o), fat);
}
// Schaben: viele winzige Stöße, dichter und heller, je schneller es geht. v(q) = Tempo 0..1 über den Weg, grit = Stöße pro Sekunde,
// f..to = Klangfarbe am Anfang und am Ende: Öffnen wird dunkler, Schließen heller. rough = Riefen und Kanten, über die es ruckelt
function rub(r, dur, modes, { v = ease, grit = 6000, f = 3000, to = f, dry = 0.6, p = 1, rough = 0.6 } = {}) {
  const x = buf(dur * ms), n = x.length;
  for (let i = 0, edge = 0, now = 0.5, goal = 0.5; i < n; i++) {
    const s = v(i / n);
    if (i >= edge) { goal = 1.6 * r() ** 1.6; edge = i + SR / (70 + 130 * s) * range(r, 0.5, 1.5); }
    now += (goal - now) * 0.012;
    if (r() * SR < grit * (0.2 + s)) x[i] = (r() * 2 - 1) * r() * s * (1 - rough + rough * now);
  }
  const o = norm(ring(x, modes, r, p));
  return norm(mix(o, norm(svf(x, 'bp', (t) => { const k = t * SR / n; return f * (to / f) ** k * (0.6 + 0.6 * v(k)); }, 0.7)), dry));
}
// Loses Zeug schüttelt sich: zufällige kleine Stöße, deren Kraft verklingt (Nieten im Magazin, Schellen am Rahmen). rate pro Sekunde
const shake = (r, dur, modes, { rate = 260, fall = 0.3 } = {}) => { const x = buf(dur * ms); x[1] = 0.3; for (let i = 0; i < x.length; i++) if (r() * SR < rate) x[i] = (0.3 + 0.7 * r()) * Math.exp(-i / x.length / fall); return norm(ring(x, modes, r)); };
// Klappern: ein Teil prallt nach, Abstände und Stärke nehmen ab
function clatter(r, modes, { n = 4, gap = 30, q = 0.8, ...o } = {}) {
  let x = buf(0.01);
  for (let k = 0, t = 0, g = 1; k < n; k++) { x = lay(x, hit(r, modes, { n: 1, ...o }), g * range(r, 0.6, 1), t); t += gap * ms * range(r, 0.5, 1.4); gap *= q; g *= q; }
  return x;
}
// Federschwirren: viele dicht liegende Teiltöne, die langsam gegeneinander schlagen
const spring = (r, f, tau = 26) => norm(ring(bump(0.002, 0.1), Array.from({ length: 16 }, (_, k) => [f * (k + 6), tau * ms * range(r, 0.6, 1.2), range(r, 0.3, 1)]), r));
// Druckluft: zischt scharf los und wird mit dem Druck dunkler
const air = (r, tau, f = 7000) => norm(perc(filter(svf(noise(tau * ms * 6, r), 'bp', (t) => f * (0.45 + 0.55 * Math.exp(-t / (tau * ms))), 0.6), 'hp', 1500), tau * ms, { a: 0.0015 }));
// Scharnier: Ruckgleiten, ein Zahn pro Haften und Lösen, die Tonhöhe rutscht unruhig
function squeak(r, dur) {
  let p = 0, j = 0;
  const x = gen(dur * ms, (t) => { const q = t / (dur * ms); j += (r() - 0.5) * 0.02 - j * 0.004; p += (900 + 620 * Math.sin(q * 2.6) + 900 * j) / SR; return (Math.exp(-(p % 1) * 7) - 0.14) * Math.sin(Math.PI * q) ** 0.6 * (0.6 + 0.4 * Math.sin(q * 23)); });
  return norm(filter(filter(x, 'bp', 2600, 0.6), 'hp', 700));
}
// Stoff: Fasern reiben, ein Schwung mit unruhiger Oberfläche. Gestaucht, sonst besteht er nur aus Spitzen
function cloth(r, dur, f = 1300) {
  const x = buf(dur * ms), a = range(r, 0.3, 0.45), w = [range(r, 9, 13), range(r, 21, 29), r() * 6, r() * 6];
  for (let i = 0; i < x.length; i++) { const q = i / x.length; if (r() < 0.12) x[i] = (r() * 2 - 1) * r() * (q < a ? 0.3 + 0.7 * q / a : ((1 - q) / (1 - a)) ** 1.4) * (0.55 + 0.45 * Math.sin(q * w[0] + w[2]) * Math.sin(q * w[1] + w[3])); }
  return drive(norm(mix(filter(x.slice(), 'bp', f, 0.5), filter(x, 'bp', f * 0.35, 0.8), 0.8)), 3.5);
}
// Luftzug: Rauschen, dessen Tonhöhe und Kraft dem Tempo folgen. arc(t) = Tempo 0..1
const whoosh = (r, sec, arc, f0, f1, q, pow = 1.6) => norm(each(svf(svf(noise(sec, r), 'bp', (t) => f0 + (f1 - f0) * arc(t), q), 'bp', (t) => f0 + (f1 - f0) * arc(t), q * 0.6), (s, t) => s * (0.03 + arc(t) ** pow) * Math.min(1, t / 0.002, (sec - t) / 0.04)));
// Schwebendes Blechfeld: so dicht liegende Schwingungen, dass es wie Rauschen klingt, oben schneller weg als unten
const wash = (r, tau, f) => norm(perc(svf(noise(tau * ms * 6, r), 'lp', (t) => 160 + f * Math.exp(-t / (tau * ms * 0.55)), 0.6), tau * ms, { a: 0.002 }));

// Griff in die Tasche nach dem nächsten Magazin, leise: Ärmel, bei at packt die Hand zu
function grab(add, r, at, f) { add(at - 115, 0.1, fade(cloth(r, 250, f), 0.07, 0)); add(at, 0.22, hit(r, T.palm, { hard: 1.2, n: 2, gap: 12, snap: 0.2, bright: 3000, fizz: 0 })); }
// Dünnes Blech klingt hart getroffen erst um den Anteil k zu hoch und sackt dann ab: BWONG
function bend(x, k, tau) {
  const o = new Float32Array(x.length), n = tau * ms * SR;
  for (let i = 0; i < o.length; i++) { const p = i + k * n * (1 - Math.exp(-i / n)), j = Math.floor(p), f = p - j; o[i] = (x[j] ?? 0) * (1 - f) + (x[j + 1] ?? 0) * f; }
  return o;
}
// Kutter: Eisen schlägt an, einen Hauch später das Holz, darunter das Gewicht, alles zusammen gestaucht
function slam(r, lf, extra = []) {
  const wood = hit(r, T.sgWood, { hard: 0.35, n: 3, gap: 6, snap: 0.3, bright: 4000, fizz: 0 });
  return drive(norm(lay(lay(hit(r, [...T.sgBox, ...extra], { n: 5, snap: 0.7 }), wood, 0.8, 3 * ms), thud(r, lf, 24), 0.5, ms)), 3.5);
}

/* ------------------------------------------------------------- Partitur */
// seed ist der Take, aus Dutzenden nach Messwerten ausgesucht: Kein Einzelton singt heraus, die Betonung stimmt, die Varianten sind gleich laut.
// Wer an einem Klang dreht, sollte ihn neu aussuchen und gain nachziehen (abgestimmt am Ausgang von index.js).
// fn(add, r, v): add(ms, Lautstärke, Klang, Pan). Danach fast trockener Raum (Rückwürfe von Boden, Körper und Wand), Breite, etwas Sättigung, volle Spitze.
// Die Breite ist ein verwaschener Abdruck der Höhen, links plus, rechts minus: Auf Mono gemischt hebt er sich auf, fremde Waffen klingen also unverändert.
const play = (seed, fn, { wet = 0.13, push = 1.3, lo = 60 } = {}) => (v) => {
  const r = rng(seed * 97 + v), list = [];
  fn((at, g, x, p = 0) => list.push([at * ms, g, x, p]), r, v);
  const sec = Math.max(...list.map(([at, , x]) => at + x.length / SR)) + 0.03, o = [buf(sec), buf(sec)];
  for (const [at, g, x, p] of list) mix(o, p ? pan(x, p) : x, g, at);
  const mid = filter(o[0].map((s, i) => (s + o[1][i]) / 2), 'hp', 300), near = filter(mid.slice(), 'lp', 3600), [a, b] = widen(filter(mid, 'hp', 700), 1);
  for (const [k, t] of [[9.7, 12.4], [16.3, 14.1], [22.6, 26.5], [35.2, 31.3]].entries()) t.forEach((at, c) => mix(o[c], near, wet * 0.68 ** k, at * ms));
  mix(o[0], a, 0.36); mix(o[0], b, -0.36); mix(o[1], a, -0.36); mix(o[1], b, 0.36);
  for (const c of o) filter(c, 'hp', lo);
  norm(o); for (const c of o) drive(c, push);
  return norm(trim(o), 0.95);
};
const mono = (fn) => (v) => { const [a, b] = fn(v); return norm(a.map((s, i) => s + b[i]), 0.95); };

export const MECH = {
  /* Niethammer: Druckluftwerkzeug, kompakt und knackig, im Magazin rasseln Nieten */
  'ar.out': { n: 1, gain: 0.35, make: play(801, (add, r) => {
    add(0, 0.45, hit(r, T.arBolt, { n: 1, snap: 0.9 }));
    add(8, 1, hit(r, [...T.arBox, ...T.arMag], { n: 4, gap: 5, low: 0.25, lf: 210 })); add(9, 0.06, spring(r, 190));
    add(12, 0.18, rub(r, 58, T.arMag, { v: slow, f: 3600, to: 1800 }));
    add(68, 0.6, hit(r, T.arMag, { hard: 0.3, n: 3, gap: 7, snap: 0.35, low: 0.35, lf: 170 }));
    add(72, 0.16, shake(r, 120, T.rivet));
    grab(add, r, 204, 1500); add(214, 0.07, shake(r, 120, T.rivet, { rate: 90, fall: 0.6 }));
  }) },
  // Nach dem Einrasten greift die Hand den Ladehebel und zieht ihn zurück (224 bis 380 nach dem Anschlag), leise
  'ar.in': { n: 1, gain: 0.34, lead: 0.052, make: play(702, (add, r) => {
    add(0, 0.3, hit(r, T.arMag, { n: 2, gap: 5 }));
    add(2, 0.18, rub(r, 49, T.arMag, { v: rush, f: 2000, to: 3600 }));
    add(52, 1, hit(r, [...T.arMag, ...T.arBox], { n: 5, gap: 3.5, low: 0.4, lf: 150, lt: 16 }));
    add(65, 0.75, hit(r, T.arBolt, { n: 2, gap: 3, snap: 0.8 }));
    add(62, 0.17, shake(r, 130, T.rivet)); add(66, 0.05, spring(r, 170));
    add(276, 0.1, hit(r, T.arBolt, { n: 2, gap: 9 })); add(286, 0.1, rub(r, 142, T.arBolt, { f: 4200, to: 2600 }));
    add(432, 0.3, hit(r, T.arBox, { n: 2, gap: 5, hard: 0.2 }));
  }) },
  'ar.bolt': { n: 1, gain: 0.36, lead: 0.034, make: play(703, (add, r) => {
    add(0, 0.55, hit(r, T.arBox, { n: 1, snap: 0.9 }));
    add(3, 0.2, rub(r, 30, T.arBolt, { v: rush, f: 3000, to: 5400 }));
    add(34, 1, hit(r, [...T.arBolt, ...T.arBox], { n: 5, gap: 3.5, low: 0.4, lf: 185, lt: 13 }));
    add(36, 0.08, spring(r, 230, 34)); add(54, 0.26, air(r, 27, 7600)); // erst schlägt es an, dann öffnet das Ventil
  }) },
  'ar.draw': { n: 1, gain: 0.23, make: play(704, (add, r) => {
    add(0, 0.7, hit(r, T.palm, { hard: 1.2, n: 2, gap: 9, snap: 0.25, bright: 3000, fizz: 0, low: 0.4, lf: 140 }));
    add(0, 0.4, hit(r, T.arMag, { n: 2, gap: 8, hard: 0.25 })); add(0, 0.14, cloth(r, 190, 1600));
    add(70, 0.24, shake(r, 110, T.rivet, { rate: 90, fall: 0.6 }));
    add(206, 1, hit(r, T.arBox, { n: 3, gap: 7, low: 0.25, lf: 200 })); add(222, 0.2, air(r, 18, 8000));
  }) },

  /* Lotse: präzise, geölt, teuer */
  'sniper.out': { n: 1, gain: 0.32, make: play(1811, (add, r) => {
    add(0, 0.5, hit(r, T.snBolt, { n: 1, snap: 0.5 }));
    add(13, 0.9, hit(r, T.snMag, { n: 2, gap: 3, low: 0.3, lf: 180 }));
    add(16, 0.1, rub(r, 78, T.snMag, { ...OIL, v: slow, f: 3400, to: 1500 }));
    add(94, 0.6, hit(r, T.snMag, { hard: 0.3, n: 1, snap: 0.3, low: 0.35, lf: 165 }));
    grab(add, r, 254, 1000); add(266, 0.12, hit(r, T.snMag, { n: 2, gap: 9, hard: 0.3, snap: 0.3 }));
  }) },
  // Danach geht der Verschluss auf: Der Stängel ist 256 nach dem Anschlag oben, 364 danach steht der Verschluss hinten
  'sniper.in': { n: 1, gain: 0.4, lead: 0.062, make: play(1312, (add, r) => {
    add(0, 0.25, hit(r, T.snMag, { n: 1, hard: 0.3 }));
    add(1, 0.11, rub(r, 60, T.snMag, { ...OIL, v: rush, f: 1700, to: 3400 }));
    add(62, 1, hit(r, T.snBox, { n: 2, gap: 4, hard: 0.2, snap: 0.5, low: 0.45, lf: 140, lt: 16 }));
    add(72, 0.6, hit(r, T.snBolt, { n: 1, snap: 0.5 }));
    add(318, 0.34, hit(r, T.snBolt, { n: 2, gap: 4 }), 0.2); add(330, 0.08, rub(r, 96, T.snBolt, { ...OIL, f: 4000, to: 2200, v: rush }), 0.15);
    add(426, 0.45, hit(r, T.snBox, { n: 2, gap: 5, hard: 0.3, snap: 0.5, low: 0.3, lf: 130, lt: 15 }), 0.1);
  }) },
  // Stängel hoch 124, hinten 298, vorn 446, runter 521: wird immer schneller und rastet tief ein
  'sniper.bolt': { n: 2, gain: 0.44, make: play(213, (add, r) => {
    add(0, 0.2, hit(r, T.palm, { hard: 0.6, n: 1, snap: 0.4, bright: 4000, fizz: 0 }), 0.2);
    add(50, 0.09, rub(r, 72, T.snBolt, { ...OIL, f: 1900, to: 3000 }), 0.2);
    add(124, 0.62, hit(r, T.snBolt, { n: 2, gap: 3, low: 0.25, lf: 200 }), 0.2); add(126, 0.05, spring(r, 160));
    add(138, 0.16, rub(r, 158, T.snBolt, { ...OIL, f: 4400, to: 2300, v: rush }), 0.15);
    add(298, 0.8, hit(r, T.snBox, { n: 2, gap: 6, hard: 0.3, snap: 0.5, low: 0.45, lf: 130, lt: 15 }), 0.1);
    add(312, 0.2, clatter(r, T.brass, { n: 3, gap: 48 }), 0.6);
    add(335, 0.15, rub(r, 110, T.snBolt, { ...OIL, f: 2300, to: 5200, v: rush }), 0.15);
    add(384, 0.16, hit(r, T.snMag, { n: 2, gap: 6 }));
    add(446, 0.92, hit(r, [...T.snBolt, ...T.snBox], { n: 2, gap: 3, low: 0.35, lf: 165 }), 0.1);
    add(521, 1, hit(r, T.snBox, { n: 2, gap: 7, low: 0.5, lf: 145, lt: 16 }), 0.15);
    add(526, 0.4, hit(r, T.snBolt, { n: 1 }), 0.2);
  }) },
  'sniper.slam': { n: 1, gain: 0.42, lead: 0.056, make: play(1414, (add, r) => {
    add(0, 0.2, hit(r, T.snBolt, { n: 1 }), 0.15);
    add(1, 0.18, rub(r, 54, T.snBolt, { ...OIL, f: 2600, to: 5200, v: rush }), 0.15);
    add(56, 0.92, hit(r, [...T.snBolt, ...T.snBox], { n: 2, gap: 4, low: 0.35, lf: 165 }), 0.1);
    add(138, 1, hit(r, T.snBox, { n: 2, gap: 7, low: 0.5, lf: 145, lt: 16 }), 0.15);
    add(143, 0.4, hit(r, T.snBolt, { n: 1 }), 0.2);
  }) },
  // Leder, eine Schutzkappe tickt, dann verriegelt es doppelt
  'sniper.draw': { n: 1, gain: 0.23, make: play(2315, (add, r) => {
    add(0, 0.6, hit(r, T.palm, { hard: 1.1, n: 2, gap: 8, snap: 0.2, bright: 2600, fizz: 0, low: 0.4, lf: 125 }));
    add(0, 0.13, cloth(r, 290, 800));
    add(158, 0.3, hit(r, [...T.glass, ...T.stick], { n: 2, gap: 17, snap: 0.3, fizz: 0 }), -0.25);
    add(296, 1, hit(r, T.snBolt, { n: 2, gap: 5, low: 0.25, lf: 190 }), 0.15); add(338, 0.7, hit(r, T.snBox, { n: 1, hard: 0.25, low: 0.45, lf: 150 }), 0.15);
  }) },

  /* Kutter: grob, schwer, Holz auf Eisen. Hinten 151, vorn 331, danach fällt der Riegel */
  'shotgun.pump': { n: 2, gain: 0.54, make: play(1521, (add, r) => {
    add(0, 0.35, hit(r, T.sgWood, { n: 2, gap: 5, hard: 0.4, snap: 0.5 }));
    add(7, 0.31, rub(r, 142, T.sgBox, { v: (q) => 0.2 * ease(q) + 0.8 * q ** 2.5, grit: 3800, f: 5200, to: 3000, dry: 0.9 }));
    add(151, 0.9, slam(r, 102)); add(190, 0.35, hit(r, T.sgBox, { n: 2, gap: 6 }));
    add(168, 0.12, clatter(r, T.shell, { n: 2, gap: 34, hard: 0.5 }), 0.6);
    add(200, 0.33, rub(r, 130, T.sgTube, { v: rush, grit: 4500, f: 2800, to: 5600, dry: 0.9 }));
    add(331, 1, slam(r, 116, T.arBox)); add(369, 0.5, hit(r, T.sgBox, { n: 2, gap: 5, snap: 0.8 }));
    add(376, 0.1, shake(r, 90, T.sgTube, { rate: 90, fall: 0.5 }));
  }) },
  'shotgun.roll': { n: 1, gain: 0.29, make: play(522, (add, r) => {
    add(0, 0.7, hit(r, T.sgWood, { hard: 0.8, n: 2, gap: 8, snap: 0.2, bright: 3000, fizz: 0, low: 0.4, lf: 130 }));
    add(0, 0.1, cloth(r, 130));
    add(16, 0.4, shake(r, 90, T.shell, { rate: 90, fall: 0.8 }));
    add(92, 1, hit(r, [...T.sgWood, ...T.sgTube], { n: 2, gap: 6, hard: 0.3, low: 0.35, lf: 150 }));
  }) },
  // Je voller das Rohr, desto kürzer die Luftsäule und desto höher der Klick
  'shotgun.shell': { n: 4, gain: 0.35, lead: 0.04, make: play(523, (add, r, v) => {
    const p = 2 ** (v * 1.7 / 12);
    add(0, 0.3, rub(r, 39, T.shell, { v: (q) => 0.4 + 0.6 * q, grit: 5000, f: 1500 * p, to: 2600 * p, p }));
    add(40, 1, hit(r, [...T.sgTube, ...T.shell], { n: 2, gap: 4, low: 0.3, lf: 175, p }));
    add(51, 0.6, hit(r, T.sgBox, { n: 1, snap: 0.8, p }));
    add(43, 0.08, spring(r, 150 * p));
  }) },
  'shotgun.rack': { n: 1, gain: 0.4, make: play(624, (add, r) => {
    add(0, 0.28, hit(r, T.sgWood, { n: 1, hard: 0.4, snap: 0.5 })); add(0, 0.28, rub(r, 29, T.sgBox, { v: rush, grit: 4200, f: 4600, to: 3400 })); add(30, 0.7, slam(r, 118));
    add(56, 0.32, rub(r, 63, T.sgTube, { v: rush, grit: 4500, f: 3200, to: 5600, dry: 0.9 }));
    add(120, 1, slam(r, 110, T.arBox)); add(154, 0.5, hit(r, T.sgBox, { n: 2, gap: 5, snap: 0.8 }));
  }) },
  'shotgun.draw': { n: 1, gain: 0.28, make: play(825, (add, r) => {
    add(0, 0.8, hit(r, T.sgWood, { hard: 0.9, n: 2, gap: 9, snap: 0.2, bright: 3000, fizz: 0, low: 0.5, lf: 115 }));
    add(0, 0.11, cloth(r, 230));
    add(120, 0.25, clatter(r, T.sgTube, { n: 3, gap: 26, hard: 0.3 }));
    add(240, 1, hit(r, [...T.sgBox, ...T.sgWood], { n: 3, gap: 9, low: 0.4, lf: 130 }));
  }) },

  /* Silvester: Blechrahmen, Papprohre, Holzstäbe */
  // timing.js nennt hier die Mitte der Klappbewegung, darum liegt lead zwischen Schelle und Anschlag
  'rocket.open': { n: 1, gain: 0.26, lead: 0.05, make: play(2031, (add, r) => {
    add(0, 0.8, hit(r, T.rkClamp, { n: 3, gap: 7, low: 0.2, lf: 200 }));
    add(8, 0.24, squeak(r, 96));
    add(18, 0.2, shake(r, 110, T.rkClamp, { rate: 70, fall: 0.8 }));
    add(110, 1, hit(r, T.rkSheet, { n: 4, gap: 9, hard: 0.3, snap: 0.5, low: 0.4, lf: 120, lt: 18 }));
    grab(add, r, 330, 800); add(330, 0.12, shake(r, 260, T.stick, { rate: 30, fall: 1.5 }));
  }) },
  'rocket.in': { n: 1, gain: 0.3, lead: 0.084, make: play(1932, (add, r) => {
    add(0, 0.18, rub(r, 82, T.rkPaper, { grit: 3000, f: 900, to: 2200, dry: 1, v: (q) => 0.2 + 0.8 * q * q }));
    add(0, 0.24, shake(r, 80, T.stick, { rate: 70, fall: 2 }));
    for (const [k, t] of [0, 17, 32, 53].entries()) add(84 + t, 1 - k * 0.13, hit(r, [...T.rkPaper, ...T.stick], { n: 1, hard: 0.35, snap: 0.5, bright: 5000, fizz: 0.05, low: 0.3, lf: 128 + 17 * k, p: 1 + 0.08 * k, fat: 3 }));
    add(87, 0.4, hit(r, T.rkSheet, { hard: 0.3, snap: 0.3 })); add(104, 0.14, shake(r, 90, T.stick, { rate: 80 }));
  }) },
  'rocket.close': { n: 1, gain: 0.42, lead: 0.06, make: play(2433, (add, r) => {
    add(0, 0.3, hit(r, T.rkClamp, { n: 1 })); add(2, 0.16, squeak(r, 52));
    add(60, 1, hit(r, T.rkSheet, { n: 3, gap: 6, hard: 0.2, low: 0.5, lf: 92, lt: 22 }));
    add(142, 0.18, rub(r, 44, T.rkClamp, { v: rush, f: 2400, to: 4200 }));
    add(188, 1, hit(r, T.rkLatch, { n: 3, gap: 4, low: 0.4, lf: 132, lt: 18 }));
    add(202, 0.12, shake(r, 120, T.rkClamp, { rate: 90 }));
  }, { push: 1.5 }) },
  // Hohle Rohre, in denen die Stäbe klappern, dann scheppert der Blechrahmen
  'rocket.draw': { n: 1, gain: 0.25, make: play(3134, (add, r) => {
    add(0, 0.9, hit(r, T.rkPaper, { hard: 0.6, n: 3, gap: 12, snap: 0.3, bright: 3500, fizz: 0, low: 0.4, lf: 105 }));
    add(0, 0.14, cloth(r, 270, 700)); add(34, 0.36, shake(r, 220, T.stick, { rate: 50, fall: 1.2 }));
    add(278, 1, hit(r, T.rkSheet, { hard: 0.25, n: 3, gap: 11, low: 0.35, lf: 112 })); add(280, 0.55, hit(r, T.rkClamp, { n: 3, gap: 9 }));
  }) },

  /* Alle Waffen */
  'gun.dry': { n: 2, gain: 0.35, make: play(141, (add, r) => {
    add(0, 0.35, hit(r, T.arBolt, { n: 1 }));
    add(9, 1, hit(r, T.dry, { n: 2, gap: 5, hard: 0.2, snap: 0.5 }));
  }) },
  'gun.ads': { n: 2, gain: 0.11, make: play(1342, (add, r) => {
    add(0, 0.2, cloth(r, 74, 1500)); add(0, 0.5, hit(r, T.palm, { hard: 0.8, n: 1, snap: 0.2, bright: 3000, fizz: 0 }));
    add(range(r, 48, 60), 1, hit(r, T.snMag, { n: 2, gap: 7, hard: 0.25 }));
  }) },
  // Das Auge kommt ans Glas: tiefer Zug, der weich im Gummi landet, dann tickt das Glas
  'scope.in': { n: 1, gain: 0.2, make: play(1143, (add, r) => {
    const arc = (t) => (t < 0.07 ? 0.25 + 0.75 * (t / 0.07) ** 2 : Math.exp(-(t - 0.07) / 0.035));
    add(0, 0.8, whoosh(r, 0.26, arc, 150, 430, 2.6, 1.2)); add(0, 0.12, whoosh(r, 0.2, arc, 900, 2600, 1));
    add(66, 0.8, hit(r, T.palm, { hard: 1.6, n: 1, snap: 0.1, bright: 2000, fizz: 0, low: 0.6, lf: 130 }));
    add(74, 0.46, hit(r, T.glass, { n: 2, gap: 14, snap: 0.2 }));
  }) },

  /* Hülsen auf Beton */
  'casing.brass': { n: 5, gain: 0.19, make: mono(play(1251, (add, r, v) => {
    const p = [1, 0.84, 1.19, 0.92, 1.09][v];
    let t = 0, gap = range(r, 104, 148), g = 1;
    for (let k = 0; k < 2 + v % 3; k++) { add(t, g, hit(r, T.brass, { n: 1, snap: 0.6, p })); add(t, g * 0.3, hit(r, T.stone, { n: 2, gap: 3 })); t += gap; gap *= range(r, 0.5, 0.66); g *= range(r, 0.45, 0.62); }
  }, { wet: 0.1, lo: 600 })) },
  'casing.shell': { n: 3, gain: 0.25, make: mono(play(2152, (add, r, v) => {
    const p = [1, 0.88, 1.12][v];
    add(0, 1, hit(r, T.shell, { n: 1, hard: 0.5, snap: 0.35, bright: 4000, p }));
    add(range(r, 95, 128), 0.5, hit(r, T.shell, { n: 2, gap: 14, hard: 0.5, snap: 0.35, bright: 4000, p: p * 1.05 }));
  }, { wet: 0.1, lo: 200 })) },

  /* Rohrzange */
  // Schweres Eisen klingt in der Hand an, dann ratscht die Stellmutter fest
  'melee.draw': { n: 1, gain: 0.19, make: play(1061, (add, r) => {
    add(0, 0.8, hit(r, T.palm, { hard: 0.7, n: 2, gap: 7, snap: 0.4, bright: 4000, fizz: 0, low: 0.5, lf: 135 }));
    add(1, 0.75, hit(r, T.steel, { hard: 0.2, n: 2, gap: 11, snap: 0.4 })); add(0, 0.12, cloth(r, 140, 1800));
    for (let k = 0; k < 5; k++) add(100 + 13 * k, 0.3 + 0.15 * k, hit(r, T.jaw, { n: 1, p: 0.94 + 0.03 * k }));
  }) },
  // Schwerer Luftzug: Tonhöhe und Kraft steigen bis zum Treffer um 90 und fallen wieder. Ärmel und lose Backe sind sofort da
  'melee.swing': { n: 4, gain: 0.65, make: play(662, (add, r, v) => {
    const p = [1, 0.8, 1.22, 0.9][v], at = [0.088, 0.098, 0.078, 0.092][v], out = [0.062, 0.075, 0.05, 0.068][v], arc = (t) => Math.exp(-(((t - at) / (t < at ? 0.05 : out)) ** 2));
    add(0, 0.07, cloth(r, 100, 1500 * p)); add(0, 0.1, hit(r, T.jaw, { n: 2, gap: 9 }));
    add(0, 1, whoosh(r, 0.27, arc, 95 * p, 330 * p, 2.2)); add(0, 0.55, whoosh(r, 0.27, arc, 230 * p, 860 * p, 1.8)); add(0, 0.12, whoosh(r, 0.25, arc, 900, 3600 * p, 1.2));
    add(range(r, 145, 172), 0.09, clatter(r, T.jaw, { n: 2, gap: 26 }));
  }, { wet: 0.05 }) },
  // Dumpfer Einschlag, darauf das Pfannen-Klong der Zange
  'melee.body': { n: 3, gain: 0.51, make: play(1363, (add, r, v) => {
    const p = [1, 0.93, 1.06][v];
    add(0, 0.9, thud(r, 88, 30)); add(0, 0.6, perc(filter(noise(0.1, r), 'lp', 1500), 0.013));
    add(1, 0.8, bend(hit(r, T.pan, { hard: 0.35, n: 1, snap: 0.3, bright: 4000, fizz: 0, p }), 0.06, 45));
    add(26, 0.12, clatter(r, T.jaw, { n: 2, gap: 40 }));
  }, { push: 1.5 }) },
  // Zange auf Containerwand: Kontakt, KLONG, das Blechfeld rauscht mit, die Zange prallt noch einmal auf
  'melee.metal': { n: 3, gain: 0.6, make: play(64, (add, r, v) => {
    const p = [1, 0.92, 1.09][v];
    add(0, 0.95, bend(hit(r, [...T.gong, ...T.steel], { hard: 0.1, n: 2, gap: 6, snap: 0.7, bright: 14000, p }), 0.035, 70));
    add(0, 0.42, hit(r, T.wall, { hard: 0.15, n: 2, gap: 8, low: 0.4, lf: 95, lt: 24, p }));
    add(0, 0.16, wash(r, 95, 7000));
    add(range(r, 74, 98), 0.22, hit(r, [...T.gong, ...T.steel], { n: 2, gap: 5, p: p * 1.02 })); add(60, 0.1, clatter(r, T.jaw, { n: 3, gap: 52 }));
  }, { push: 1.5 }) },
  // Beton: trockener, heller Schlag, die Zange klingelt kurz, dann rieselt es
  'melee.stone': { n: 2, gain: 0.91, make: play(1965, (add, r) => {
    add(0, 1, hit(r, T.stone, { hard: 0.08, n: 4, gap: 4, snap: 1, bright: 14000, low: 0.3, lf: 135, lt: 12 }));
    add(1, 0.5, hit(r, [...T.jaw, ...T.steel.slice(6)], { n: 2 })); add(20, 0.2, shake(r, 190, T.stone, { rate: 200, fall: 0.4 }));
  }, { push: 1.6 }) },
  // Holz: hohles TOCK einer Kiste, Splitter krachen nach, die Zange tickt nur
  'melee.wood': { n: 2, gain: 0.69, make: play(1066, (add, r, v) => {
    const p = [1, 0.88][v];
    add(0, 1, hit(r, T.plank, { hard: 0.28, n: 3, gap: 6, snap: 0.55, bright: 5000, fizz: 0.06, low: 0.35, lf: 112, lt: 17, p }));
    add(3, 0.4, shake(r, 90, T.stick, { rate: 330, fall: 0.28 })); add(1, 0.14, hit(r, T.jaw, { n: 1 }));
    add(range(r, 70, 84), 0.22, hit(r, T.plank, { hard: 0.4, n: 2, gap: 8, p: p * 1.1 }));
  }, { push: 1.6 }) },
};
