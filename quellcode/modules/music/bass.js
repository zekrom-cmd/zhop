// Bässe aus dem Hafen, alles mono: der reine Tiefton (sub), das Nebelhorn (horn), der Schiffsdiesel (diesel) und ein Nebelhorn, dem die Luft ausgeht (sigh).
// Unter 75 Hz spielt nur der Sub, sonst würden sich zwei Bässe gegenseitig auslöschen. Horn und Diesel tragen ihre Töne über die Obertöne ab 150 Hz, darum bleibt die Bassmelodie auch auf dem Laptop hörbar.
import { SR, TAU, hz, rng, range, clamp, len, buf, noise, modal, filter, svf, gain, perc, mix, norm, fade } from './dsp.js';

const EIGHTH = 60 / 174 / 2;
const soft = (q) => { q = clamp(q, 0, 1); return q * q * (3 - 2 * q); };                 // weich von 0 nach 1
const glide = (from, to, t, sec) => to + (from - to) * (1 - clamp(t / sec, 0, 1)) ** 3;  // Tonhöhe rutscht schnell los und kommt sanft an
// Sägezahn als fertige Formel: Der n-te Oberton hat die Stärke r^n / n. r macht ihn also heller oder dumpfer, und weil die Obertöne von selbst ausgehen, gibt es keine Spiegeltöne.
const saw = (p, r) => Math.atan2(r * Math.sin(TAU * p), 1 - r * Math.cos(TAU * p));
const steep = (x, type, f) => filter(filter(x, type, f, 0.54), type, f, 1.31);           // steile Kante, 24 dB je Oktave
// Dreht nur die Phasen, nicht die Lautstärken. Danach liegen die Spitzen der Obertöne nicht mehr aufeinander, und der Klang wird bei gleicher Spitze 2 bis 3 dB lauter.
const turn = (x, f) => { const a = filter(x.slice(), 'notch', f, 0.5); for (let i = 0; i < x.length; i++) x[i] = 2 * a[i] - x[i]; return x; };

// Letzte Sättigung. Hier ist alles schon so dumpf, dass auch ohne doppelte Abtastung nichts zurückfaltet, und das halbiert die Rechenzeit.
const crush = (x, k) => { for (let i = 0; i < x.length; i++) x[i] = Math.tanh(k * x[i]); return x; };

/* ------------------------------------------------------------------ Sub */
// Fast reiner Sinus, startet im Nulldurchgang. from = Ton, von dem er hineingleitet. warm = 0..1 gibt Obertöne dazu, falls er allein spielt und auch der Laptop etwas davon haben soll.
// Das Ohr hört 37 Hz viel schlechter als 80 Hz. Deshalb werden hohe Töne leiser, sonst würde der Sub bei jedem Tonwechsel springen.
export function sub(midi, sec, { from = null, warm = 0 } = {}) {
  const o = buf(sec), n = o.length, r = 0.26 + 0.54 * warm, a = 0.92 * Math.min(1, hz(26) / hz(midi)) ** 1.1 / Math.asin(r);  // asin(r) ist die Spitze der Formel saw
  for (let i = 0, p = 0, f = 0; i < n; i++, p += f) {
    if (!(i & 15)) f = hz(glide(from ?? midi, midi, i / SR, 0.04)) / SR;
    o[i] = a * saw(p, r) * soft(i / (0.005 * SR)) * soft((n - 1 - i) / Math.min(n * 0.3, 0.016 * SR));
  }
  return o;
}

/* ------------------------------------------------------------ Nebelhorn */
// Eine Zunge und davor ein großes Maul. Alle Regler laufen über die Zeit: pitch = Ton (midi), mouth = Maul von 0 („m“) bis 1 („ö“), growl = Knurren 0..1,
// rate = Tempo des Knurrens, blow = Druck, hiss = Atem. v ändert nur Kleinigkeiten: ein etwas anderes Maul und anderer Atem.
function blast(sec, v, { pitch, mouth, growl, rate = () => 1, blow = () => 1, hiss = () => 1 }) {
  const r = rng(700 + v * 13), n = len(sec), x = new Float32Array(n), y = new Float32Array(n), m1 = range(r, 0.97, 1.03), m2 = range(r, 0.96, 1.04);
  // Das Knurren läuft auf einem ganzen Bruchteil des Tons (24 bis 33 Hz). So passt es immer genau zur Stimmung, und es entstehen keine schiefen Töne daneben.
  // Bei geradem Teiler fällt jeder part-te Stoß der Zunge genau ins Loch und würde ganz verschluckt. deep gleicht das aus, damit alle Töne gleich stark knurren.
  const part = Math.max(2, Math.round(hz(pitch(sec / 2)) / 29)), deep = 0.75 / (part % 2 ? Math.cos(Math.PI / 2 / part) ** 2 : 1);
  for (let i = 0, p = 0, g = 0, f = 0, fg = 0, r1 = 0, dep = 0, bl = 0, air = 0, lag = 0; i < n; i++) {
    if (!(i & 31)) {
      const t = i / SR, m = mouth(t), h = hz(pitch(t)), was = lag; lag = 0.0007 * h * m;
      f = h / SR - (i ? (lag - was) / 32 : 0);  // Beim Öffnen verzögert das Maul den Ton und würde ihn verstimmen. Die Zunge gleicht das aus.
      r1 = Math.exp(-h / (128 + 3172 * m)); fg = f / part * rate(t); dep = Math.min(1, deep * growl(t)); bl = blow(t); air = 0.2 * hiss(t);
    }
    p += f; g += fg;
    // Der Atem rauscht vor der Verzerrung mit. Erst dadurch klingt es nach Pressluft und Blech und nicht nach Synthesizer.
    const s = saw(p, r1) * bl;
    x[i] = Math.tanh(0.75 * (s + air * (r() * 2 - 1) * (0.3 + Math.abs(s))) - 1.37);
    y[i] = x[i] * (1 - dep * (0.5 - 0.5 * Math.cos(TAU * g)));
  }
  // Drei Wege: Der Bauch (tief) knurrt nicht mit, damit der Ton fest steht. Darüber liegen die beiden Formanten des Mauls. Sie werden abgezogen statt addiert, sonst löschen sie den Bauch um 200 Hz aus.
  // Der erste endet bei 392 Hz und trifft damit beim E den vierten Oberton. Etwas höher träfe er den fünften, ein G#, und das reibt sich mit dem G der Tonart.
  const o = gain(filter(x, 'lp', 295, 0.6), 0.106);
  mix(o, svf(y.slice(), 'bp', (t) => (253 + 139 * mouth(t)) * m1, 3.7), -1);
  mix(o, gain(svf(y, 'bp', (t) => (640 + 610 * mouth(t)) * m2, 1.9), (t) => 0.155 + 0.845 * mouth(t)), -1);
  // Erst begrenzen, dann verzerren: Die letzte Sättigung drückt so alles zu einem dichten Block zusammen, ohne die Höhen anzureißen, in denen man Schritte hört.
  steep(steep(o, 'hp', 75), 'lp', 2140); turn(turn(o, 300), 300); crush(norm(fade(o, 0.004, 0.02), 1), 7);
  return norm(fade(filter(filter(o, 'hp', 60), 'lp', 2300, 0.6), 0.002, 0.01), 0.9);
}
// Das „Mööp“. from = Ton, von dem es hineinrutscht, open = wie weit das Maul aufgeht (0..1), growl = Knurren 0..1, wob = Takt des Maulwackelns in Sekunden (0 = aus),
// drop = so viele Halbtöne sackt es am Schluss ab, wie bei einem echten Diaphon, wenn der Druck wegfällt.
export function horn(midi, sec, { from = midi - 2, open = 1, growl = 1, v = 0, wob = EIGHTH, drop = 0 } = {}) {
  // Kurze Töne sind ein trockenes „Möp“. Das Wackeln wächst erst zwischen 0,3 und 0,5 s hinein, vorher klänge es wie ein Verschlucken. Das Knurren wird stärker, je länger der Ton steht.
  const up = Math.min(0.06, sec * 0.32), shut = Math.min(0.05, sec * 0.27), w = wob ? 0.4 * soft((sec - 0.3) / 0.2) : 0;
  return blast(sec, v, {
    pitch: (t) => glide(from ?? midi, midi, t, Math.min(0.055, sec * 0.35)) - drop * soft((t - sec) / Math.min(0.1, sec * 0.5) + 1),
    mouth: (t) => open * soft(t / up) * soft((sec - t) / shut) * (w ? 1 - w * (1 - Math.cos(TAU * t / wob)) * soft(t / wob * 1.5 - 0.4) : 1),
    growl: (t) => growl * (0.35 + 0.65 * soft(t / 0.9)),
  });
}
// Dem Nebelhorn geht die Luft aus. Es fängt an wie immer, dann sackt der Ton um eine Quinte ab, das Knurren zerfällt in einzelne „Pf“, und am Ende bleibt nur Luft.
export function sigh(midi, sec, { v = 0 } = {}) {
  const d = Math.min(0.7, sec * 0.64), q = (t) => clamp((t - sec + d) / d, 0, 1);  // q läuft von 0 nach 1, während die Luft ausgeht
  const o = blast(sec, v, {
    pitch: (t) => glide(midi - 2, midi, t, 0.055) - 8 * Math.min(1, q(t) / 0.8) ** 1.3,
    mouth: (t) => soft(t / 0.07) * (1 - 0.6 * soft(q(t))),
    growl: (t) => 0.15 + 1.15 * soft(q(t) * 1.4),
    rate: (t) => 1 - 0.83 * soft(q(t) * 1.1),
    blow: (t) => 1 - 0.95 * soft((q(t) - 0.3) / 0.65),
    hiss: (t) => 1 + 4 * soft(q(t) * 1.2),
  });
  gain(o, (t) => 1 - soft((q(t) - 0.25) / 0.73));
  mix(o, gain(svf(noise(sec, rng(750 + v)), 'bp', (t) => 1400 - 700 * q(t), 0.8), (t) => soft(q(t) * 1.8) * (1 - soft(q(t) * 2 - 1))), 0.45);
  return norm(fade(o, 0.002, 0.03), 0.9);
}

/* --------------------------------------------------------- Schiffsdiesel */
// Leerlauf als Bass: Drei Zungen, eine Spur verstimmt, schweben langsam gegeneinander. Dazu zündet im Abstand beat (Sekunden) ein Zylinder,
// macht den Ton kurz lauter und heller und klopft gegen das Gehäuse. Sechs Zylinder, jeder etwas anders stark, das ergibt das Humpeln eines echten Motors.
// at = Lage der Note im Zündtakt (Sekunden), damit die Zündung über mehrere Noten durchläuft. Ohne Angabe zündet es auf dem Notenanfang.
export function diesel(midi, sec, { beat = EIGHTH, from = null, at = 0, v = 0 } = {}) {
  const r = rng(800 + v), n = len(sec), x = new Float32Array(n), f0 = hz(midi), cyl = [1, 0.78, 0.92, 0.72, 0.97, 0.84], ph = [0, 0.3 * r(), -0.3 * r()], amp = [1, 0.75, 0.65], off = [0, 0.35, -0.48];
  for (let i = 0, f = 0, r1 = 0, e = 0, g = 0.28; i < n; i++) {
    if (!(i & 15)) {
      const t = i / SR, k = Math.floor((t + at) / beat + 1e-6), q = t + at - k * beat;
      e = cyl[k % 6] * Math.min(1, (q + 0.002) / 0.005) * Math.exp(-q / 0.08); f = hz(glide(from ?? midi, midi, t, 0.05)); r1 = Math.exp(-f / (130 + 1220 * e));
    }
    g += (0.28 + 0.72 * e - g) * 0.01;
    let s = 0.05 * (r() * 2 - 1) * (0.38 + e);
    // Die zwei verstimmten Zungen schweigen auf dem Grundton (daher -y), sonst würde er mit der Schwebung immer wieder verschwinden.
    for (let k = 0; k < 3; k++) { const p = TAU * (ph[k] += (f + off[k]) / SR), y = r1 * Math.sin(p); s += amp[k] * (Math.atan2(y, 1 - r1 * Math.cos(p)) + (k ? -y : 0.3 * y)); }
    x[i] = Math.tanh(2.4 * s * g);
  }
  // Das Klopfen sitzt auf Obertönen des gespielten Tons. Ein fester Klopfton würde bei jeder zweiten Note schief klingen. Dazu kommt ein kurzer Stoß Rauschen, das „Tuff“ aus dem Auspuff.
  const near = (f) => f0 * Math.max(1, Math.round(f / f0)), knock = modal(0.12, [[near(95), 0.028, 1], [near(190), 0.018, 0.8], [near(330), 0.01, 0.7], [near(520), 0.006, 0.3]], { strike: 0.0015 });
  mix(knock, perc(filter(noise(0.12, r), 'bp', 260, 0.8), 0.03, 0.0015), 4);
  for (let k = Math.ceil(at / beat - 1e-6); k * beat - at < sec; k++) mix(x, knock, 1.1 * cyl[k % 6], k * beat - at);
  mix(x, filter(x.slice(), 'bp', 266, 2.1), 3.9);  // hohler Schiffsbauch: Der Buckel bei 266 Hz trägt den Ton auf kleinen Lautsprechern
  steep(steep(x, 'hp', 75), 'lp', 440); turn(turn(x, 120), 240);
  crush(norm(fade(x, 0.004, 0.014), 1), 2.7 * Math.sqrt(82 / f0));  // Tiefe Töne sind spitzer und werden stärker gesättigt, damit alle gleich laut wirken.
  return norm(fade(filter(filter(x, 'hp', 60), 'lp', 900, 0.6), 0.002, 0.008), 0.9);
}
