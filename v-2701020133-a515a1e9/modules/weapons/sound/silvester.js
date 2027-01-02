// Silvester über dem Hafen (js/silvester.js, Karten mit map.silvester): das Feuerwerk über der Stadt, der Countdown am Himmel und Mitternacht, wenn alle
// Schiffe tuten und die Glocken läuten. eve.* braucht man den ganzen Abend, year.* nur um zwölf. Alles aus Aufnahmen, die es schon gibt:
// Kugelbomben und Funken (himmel.js), Schiffshorn (ambient.js), Glocken (natur.js). Alles mit Tonhöhe steht in D-Dur.
import { SR, rng, range, buf, osc, noise, modal, perc, pitch, env, fade, filter, mix, norm, reverb, drive } from './dsp.js';
import { HIMMEL, spray } from './himmel.js';
import { toot } from './ambient.js';
import { bell, DUR, finish, lay, play } from './natur.js';
import { speech } from './voice.js';
import { TAKES } from './voice-data.js';

// Kugelbombe aus 350 m. Die Luft hat den Höhen das Scharfe genommen, dafür kommt jeder Schlag wieder: von der Kaimauer, den Speichern, dem anderen Ufer.
// echo = [s, Lautstärke, Tiefpass Hz]
const BANGS = [
  { from: 0, lp: 1900, sec: 3.4, echo: [[0.41, 0.4, 900], [0.97, 0.3, 620], [1.62, 0.2, 440]] },
  { from: 1, lp: 2700, sec: 2.7, echo: [[0.29, 0.34, 1300], [0.72, 0.24, 820], [1.3, 0.14, 520]] },
  { from: 2, lp: 1600, sec: 3.6, echo: [[0.52, 0.42, 760], [1.12, 0.32, 540], [1.9, 0.2, 400]] },
  { from: 3, lp: 2200, sec: 3.2, echo: [[0.36, 0.36, 1000], [0.86, 0.3, 700], [1.5, 0.18, 480]] },
];
// Was am Hafen hängen bleibt: Einwürfe als Echo, dann verschwimmt alles
function shore(x, sec, echo, hall, t60, seed) {
  const o = buf(sec), all = buf(sec);
  mix(o, x); mix(all, x);
  for (const [t, g, lp] of echo) { const y = filter(x.slice(), 'lp', lp); mix(o, y, g, t); mix(all, y, g, t); }
  mix(o, filter(reverb(all, { t60, sec, size: 2.4, damp: 0.55, pre: 0.06, seed })[0], 'lp', 1500), hall);
  return o;
}
function bang(v) {
  const B = BANGS[v], x = filter(filter(HIMMEL['sky.burst'].make(B.from), 'lp', B.lp, 0.6), 'hp', 55);
  return norm(fade(drive(norm(shore(norm(x), B.sec, B.echo, 0.5, 2.8, v + 71)), 1.5), 0.0006, B.sec * 0.4), 0.95);
}
// Knistern aus der Ferne, so lange wie die Funken blinken: Die Schale verteilt es über den halben Himmel, deshalb hört man einzelne Körner und kein Rauschen
const CRACKLES = [
  { sec: 2.9, rate: (t) => 30 + 210 * Math.min(1, t / 0.5) * Math.exp(-t / 1), loud: (t) => Math.min(1, 0.3 + t) * Math.exp(-t / 1.5) },
  { sec: 2.5, rate: (t) => 20 + 260 * Math.sin(Math.PI * Math.min(1, t / 2)) ** 2, loud: (t) => 0.4 + 0.6 * Math.sin(Math.PI * Math.min(1, t / 2)) },
  { sec: 3.2, rate: (t) => 24 + 170 * Math.max(0, Math.cos(t * 4.6)) ** 2 * Math.exp(-t / 1.6), loud: (t) => Math.exp(-t / 1.9) },
];
function crackle(v) {
  const C = CRACKLES[v], x = spray(C.sec - 0.6, C.rate, C.loud, rng(1300 + v), 1.5, [0, 2]);
  filter(filter(x, 'lp', 4200, 0.6), 'hp', 260);
  return norm(fade(drive(norm(shore(norm(x), C.sec, [[0.33, 0.28, 1700], [0.8, 0.16, 1000]], 0.3, 1.8, v + 81)), 2), 0.002, 0.7), 0.9);
}

// Countdown: ein Schlag je Zahl, die Tonleiter hoch (D E Fis A H), Null ist der volle Akkord. Darunter eine Pauke, die jedes Mal etwas fester kommt
const STEPS = [293.7, 329.6, 370, 440, 493.9, 587.3, 659.3, 740, 880, 987.8], PARTS = [[1, 0.5, 1], [2, 0.32, 0.45], [3.01, 0.16, 0.28], [4.17, 0.1, 0.2], [5.43, 0.05, 0.12]];
function tick(v) {
  const zero = v === 10, sec = zero ? 3.6 : 1.5, r = rng(v + 91), o = buf(sec), ring = zero ? 2.6 : 1;
  for (const [f, g] of zero ? [[146.8, 0.7], [293.7, 1], [440, 0.7], [587.3, 0.8], [740, 0.6], [1174.7, 0.7]] : [[STEPS[v], 1], [STEPS[v] / 2, 0.35]]) mix(o, modal(sec, PARTS.map(([q, tau, a]) => [f * q, tau * ring, a]), { r, strike: 0.0012 }), g);
  norm(o);
  mix(o, norm(filter(drive(perc(osc(0.7, (t) => 73.4 + 70 * Math.exp(-t / 0.025), { phase: 0.02 }), zero ? 0.24 : 0.13, { a: 0.002 }), 2.2), 'lp', 420)), zero ? 0.75 : 0.32 + 0.03 * v);
  mix(o, filter(perc(noise(0.05, r), 0.007), 'bp', 2600, 0.8), 0.35);
  mix(o, reverb(o, { t60: zero ? 2.6 : 1.1, sec, size: 1.5, damp: 0.4, pre: 0.02, seed: 7 })[0], 0.35);
  return norm(fade(drive(norm(o), 1.4), 0.0005, sec * 0.35), 0.95);
}

// Schiffshörner, zusammen ein D-Dur-Akkord über den ganzen Hafen. hz = ein oder zwei Hörner zugleich, blow = [[ab s, so lange], ...]
const FLEET = [
  { hz: [73.4, 110], blow: [[0, 6.2]] },                                       // Containerriese: D2 und A2
  { hz: [110, 185], blow: [[0, 2.2], [3, 3.4]] },                              // Frachter
  { hz: [146.8, 220], blow: [[0, 1], [1.6, 1], [3.2, 3]] },                    // Fähre
  { hz: [293.7, 370], blow: [[0, 0.35], [0.65, 0.35], [1.3, 0.35], [2, 2]] },  // Schlepper, der kann es nicht abwarten
  { hz: [185, 293.7], blow: [[0, 1.4], [2, 0.5], [2.8, 2]] },                  // Barkasse
];

// Vier Glocken der Stadt, eine Runde von 12,6 s ohne Naht. Jede schwingt in ihrem eigenen Takt, dadurch klingt es nie zweimal gleich.
// [Hz, Schläge je Runde, Seite, Lautstärke, kleine Terz?]: H D Fis H. Die kleine Terz einer gewöhnlichen Glocke liegt auf H und Fis wieder in D-Dur
const PEAL = [[246.9, 6, -0.25, 1, true], [293.7, 7, 0.4, 0.85, false], [370, 8, -0.6, 0.7, true], [493.9, 9, 0.7, 0.45, true]];
function bells() {
  const K = 4, S = 12.6, n = Math.round(S / K * SR), out = [new Float32Array(n), new Float32Array(n)], r = rng(97);
  for (const [hz, many, side, g, minor] of PEAL) {
    const sec = 5.6 / K, dry = buf(sec), parts = DUR.map(([q, tau, a]) => [minor && q === 1.26 ? 1.189 : minor && q === 2.52 ? 2.38 : q, tau * 0.8, a]);
    mix(dry, filter(bell(K, hz, 4.4, r, parts, 1.7), 'lp', 4200 * K, 0.6));
    const wet = reverb(dry, { t60: 3 / K, sec, size: 2.2 / K, damp: 0.45, pre: 0.07 / K, seed: many }).map((x) => fade(x, 0, 1 / K));
    for (let k = 0; k < many; k++) {
      const at = (k + range(r, -0.03, 0.03) + hz / 777) * n / many, a = g * range(r, 0.8, 1);
      lay(out, dry, a, at, side); lay(out, wet[0], a * 0.45, at, -0.9); lay(out, wet[1], a * 0.45, at, 0.9);
    }
  }
  return finish(out, K, 90, 4500, 0);
}

// Jubel vom Kai: Menschen durcheinander, und vierzig wünschen sich ein frohes neues Jahr, jeder mit seiner Stimme und keiner gleichzeitig
function cheer() {
  const r = rng(1231), sec = 8, x = buf(sec - 1.5), wish = norm(speech(TAKES.neujahr[0]));
  for (let k = 0; k < 16; k++) mix(x, play('menge', { rate: range(r, 0.8, 1.25), from: range(r, 0, 1), sec: 1.5, fade: 0.4 }), range(r, 0.5, 1), k < 5 ? range(r, 0, 0.4) : range(r, 0.3, 4.4));
  for (let k = 0; k < 40; k++) mix(x, pitch(wish, range(r, 0.85, 1.4)), range(r, 0.05, 0.16), 0.15 + 3 * r() ** 1.6);
  env(x, [[0, 0], [0.5, 1], [2.6, 0.85], [sec - 1.5, 0, 1.6]]);
  return norm(fade(drive(norm(shore(filter(filter(x, 'lp', 2600, 0.6), 'hp', 260), sec, [[0.31, 0.25, 1300], [0.72, 0.15, 900]], 0.5, 2, 5)), 1.6), 0.002, 1), 0.95);
}

export const SILVESTER = {
  'eve.bang': { n: 4, gain: 0.121, make: bang },
  'eve.crackle': { n: 3, gain: 0.0885, make: crackle },
  'eve.tick': { n: 11, gain: 0.239, make: tick },
  'year.horn': { n: FLEET.length, gain: 0.168, make: (v) => toot(FLEET[v]) },
  'year.cheer': { n: 1, gain: 0.1, make: cheer },
  'year.bells': { n: 1, gain: 0.107, loop: true, make: bells },
};
