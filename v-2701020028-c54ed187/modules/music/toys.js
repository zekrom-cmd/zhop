// Klänge vom Kai: Glockenboje, Schiffsglocke, Bootsmannspfeife, Containerstahl und die Übergänge dazwischen.
// Alles Geschlagene entsteht auf demselben Weg: Ein kurzer Stoß regt die Eigentöne eines Körpers an. Der Stoß macht die Härte, die Eigentöne machen das Ding.
import { SR, TAU, hz, rng, range, clamp, len, buf, duo, noise, osc, env, perc, filter, svf, mix, struck, norm, fade, widen, width, reverb, echoes, drive, each, limit, peak, db } from './dsp.js';

// Fertig machen: Gleichanteil raus, Rand bei null, weiches Ende, Spitze 0,9
const done = (x, out = 0.03, low = 25) => norm(fade(filter(x, 'hp', low), 0.0002, out), 0.9);
// Weicher Stoß wie ein Druck mit dem Daumen: ms = Kontaktzeit. Weiches drückt lange und regt deshalb kaum Höhen an
const push = (ms) => { const n = Math.max(2, Math.round(ms / 1000 * SR)); return Float32Array.from({ length: n }, (_, i) => 2 / n * Math.sin(Math.PI * (i + 0.5) / n) ** 2); };
// Rauer Stoß: Stahl auf Stahl trifft nie an einem Punkt, sondern reibt und splittert. Als Rauschen, das in tau Sekunden abklingt
const crack = (r, tau, sec = tau * 6) => perc(noise(sec, r), tau);
const ease = (x) => { const c = clamp(x, 0, 1); return c * c * (3 - 2 * c); };

/* -------------------------------------------------------------- Glocken */
// Bronze: Keine Glocke ist ganz rund, deshalb gibt es jeden Teilton zweimal ganz dicht beieinander, das ist die langsame Schwebung.
// Der zweite Zwilling ist leiser und klingt länger, abwechselnd links und rechts: So dreht sich der Klang im Raum und bleibt in der Mitte.
// Je höher ein Ton, desto schneller schluckt ihn das Metall (Dämpfung wächst mit dem Quadrat), so bleibt oben nichts stehen.
// parts = [[Verhältnis zum Schlagton, Abklingzeit in s, Lautstärke in dB, Schwebung], ...]
function bronze(x, sec, f, parts, r, beat = 0.0013) {
  const o = duo(sec), sets = [[], [], [], []], soft = db(-4), w = 1 / (1 + soft);
  parts.forEach(([q, tau, a, b], i) => { for (const s of [0, 1]) {
    // Der laute Zwilling liegt näher am Sollton, damit die Mitte beider genau stimmt
    const F = f * q * (1 + b * beat * (660 / f) ** 0.3 * (s ? w : w - 1));
    sets[(i > 1 ? 2 : 0) + ((s + i) & 1)].push([F, 1 / (1 / (tau * (s ? 1.5 : 1)) + (F / 1500) ** 2), db(a + range(r, -1.2, 1.2)) * (s ? soft : 1)]);
  } });
  sets.forEach((m, k) => mix(o, struck(x, sec, m), 1, 0, (k & 1 ? 1 : -1) * (k > 1 ? 0.65 : 0.2)));
  return o;
}
// Klöppel: ein weicher Stoß und eine Spur Reiben. ms = Kontaktzeit
const clapper = (r, ms) => mix(mix(buf(0.006), push(ms)), perc(filter(noise(0.005, r), 'hp', 1500), 0.0012), 0.07);
// Die Glockenboje. v = 0..1 schlägt etwas härter an. Für schnelle Arpeggien reicht ein kürzeres sec, das spart Zeit und Speicher
export function bell(midi, v = 0, { sec = 2 } = {}) {
  const r = rng(24600 + midi * 13 + Math.round(v * 97)), f = hz(midi), k = (660 / f) ** 0.4;
  // Bei D, G und A liegt die kleine Terz neben der Tonart, dort ist sie leiser
  const parts = [[0.5, 1.4, -11, 0.8], [1, 0.8, 0, 1], [1.2, 0.6, [2, 7, 9].includes(midi % 12) ? -15 : -9, 1.2], [1.5, 0.35, -15, 1.3], [2.001, 0.5, -1, 1.1], [2.6, 0.25, -14, 1.2], [3, 0.4, -5, 1.2], [4.2, 0.35, -7, 1.2], [5.5, 0.3, -9, 1.2], [6.9, 0.25, -11, 1.2], [8.4, 0.2, -13, 1.2], [11.1, 0.2, -16, 1.2]];
  return done(bronze(clapper(r, 0.22 - 0.06 * clamp(v, 0, 1)), sec, f, parts.map(([q, t, a, b]) => [q, t * k, a, b]), r), sec / 4, 60);
}
// Glasen: der Doppelschlag der Schiffsglocke. Obertöne auf G, A und H statt Terz, die passen zu jedem Akkord in E-Dorisch
export function glasen(sec = 2.5) {
  const r = rng(706), x = buf(0.2); mix(x, clapper(r, 0.22), 0.85); mix(x, clapper(r, 0.22), 1, 0.1724);
  const o = bronze(x, sec, hz(74), [[0.5, 2, -8, 0.7], [1, 1.2, 0, 1.1], [1.682, 0.73, -7, 1.1], [2.002, 0.67, 0, 1.1], [2.67, 0.58, -10, 1.1], [3.01, 0.55, -4, 1.1], [4.166, 0.47, -6, 1.1], [5.43, 0.41, -8, 1.1], [6.8, 0.36, -10, 1.1], [8.2, 0.33, -12, 1.1], [10.9, 0.29, -15, 1.1]], r, 0.0016);
  mix(o, reverb(o, { t60: 1.1, sec, size: 1.2, damp: 0.4, pre: 0.018, hp: 300 }), 0.12);
  return done(o, 0.7, 60);
}

/* ------------------------------------------------------------- Pfeife */
// Bootsmannspfeife. notes = [[Beginn s, Länge s, Midi, Midi Ziel?, Gleitzeit s?, Triller in Halbtönen?], ...]. Töne, die direkt aneinander liegen, sind gebunden:
// Dann bewegt sich nur die Hand über der Kugel. Offen = tief, leiser und hauchiger, geschlossen = hoch und voll. Der Triller läuft in Sechzehnteln, 2 bis 3 Halbtöne klingen echt
export function pipe(notes, sec, { air = 1, seed = 0 } = {}) {
  const r = rng(620 + seed), S = 32, N = Math.ceil(len(sec) / S) + 2, F = new Float32Array(N), A = new Float32Array(N), B = new Float32Array(N), ns = [...notes].sort((a, b) => a[0] - b[0]);
  let k = 0, slow = 0, fast = 0, w = 0, last = ns[0][2];
  // Erst die Kurven: F = Tonhöhe, A = Ton, B = Atem. Der Atem ist einen Moment vor dem Ton da und bleibt einen Moment länger
  for (let i = 0; i < N; i++) {
    const t = i * S / SR; while (k < ns.length - 1 && t >= ns[k + 1][0]) { last = ns[k][3] ?? ns[k][2]; k++; }
    const [t0, d, a, b = a, c = 0.04, trill = 0] = ns[k], u = t - t0, tied = k > 0 && t0 - ns[k - 1][0] - ns[k - 1][1] < 0.02, on = k < ns.length - 1 && ns[k + 1][0] - t0 - d < 0.02;
    slow += (r() * 2 - 1 - slow) * 0.02; fast += (r() * 2 - 1 - fast) * 0.25; w += TAU * 6.1 * (1 + 2.5 * slow) * S / SR;
    const sway = clamp((u - c - 0.08) / 0.3, 0, 1) * Math.sin(w), end = on ? 1 : ease((d - u) / 0.035), jump = 0.07 * Math.sin(Math.PI * clamp((u - c * 0.8) / 0.05, 0, 1));
    const m = a + (b - a) * (ease(u / (c + 1e-4)) + jump) + (tied ? (last - a) * (1 - ease(u / 0.02) - jump) : -2.5 * Math.exp(-Math.max(0, u) / 0.008)) - (1 - end) * 1.2 + 0.27 * sway + 1.3 * slow + 0.2 * fast
      - trill * (0.5 - 0.52 * Math.tanh(2 * Math.cos(TAU * 11.6 * Math.max(0, u - c))));
    const open = clamp((97 - m) / 9, 0, 1), top = clamp((m - 97) / 7, 0, 1);
    F[i] = hz(m); if (u < 0) continue;
    A[i] = (tied ? 1 : ease((u - 0.002) / 0.014)) * end * (1 - 0.32 * open - 0.25 * top) * (1 + 0.12 * sway + slow + 0.35 * fast) * (1 - 0.15 * clamp(u / 1.2, 0, 1));
    B[i] = air * (tied ? 1 : ease(u / 0.004) * (1 + 0.8 * Math.exp(-u / 0.012))) * (on ? 1 : ease((d + 0.02 - u) / 0.05)) * (1 + 0.5 * open - 0.3 * top) * (1 + 1.5 * slow);
  }
  const at = (C, i) => { const y = i / S, j = Math.floor(y); return C[j] + (C[j + 1] - C[j]) * (y - j); }, x = buf(sec), n = noise(sec, r);
  // Zweimal Luft: eine schmale Fahne um den Ton und ein breiter Hauch
  const halo = svf(n.slice(), 'bp', (t) => at(F, t * SR), 11), breath = filter(svf(n, 'bp', (t) => at(F, t * SR) * 1.15, 0.7), 'lp', 6000);
  for (let i = 0, p = 0; i < x.length; i++) {
    p += TAU * at(F, i) / SR; if (p > TAU) p -= TAU;
    const a = at(A, i), s = Math.sin(p);
    x[i] = Math.tanh(0.6 * (a * s * (0.8 + 0.8 * halo[i] + 0.1 * Math.cos(p)) + at(B, i) * (1.3 * halo[i] * (0.25 + 0.75 * a) + 0.11 * breath[i])));
  }
  return done(filter(x, 'lp', 8000), 0.01, 500);
}

/* --------------------------------------------------------------- Stahl */
// Ein Stück Containerstahl. Ein freier Stab schwingt in 1 : 2,76 : 5,4 : 8,93. Der zweite Teilton ist auf 3 gezogen wie beim Xylophon, sonst klingt jeder Ton schief
export function clank(midi, v = 0) {
  const r = rng(630 + midi * 7 + Math.round(v * 31)), f = hz(midi), sec = 0.5, x = buf(0.05), m = [];
  // Treffen und einmal nachprellen. Das Kratzen regt nur die hohen Töne an, unten wäre es Zufall und jeder Schlag käme verschieden laut
  for (const [t, g] of [[0, 1], [range(r, 0.007, 0.012), 0.15]]) { mix(x, push(0.16), 6 * g, t); mix(x, filter(crack(r, 0.0025), 'hp', 1000), 0.9 * g, t); }
  [1, 3, 5.404, 8.933, 13.34, 18.64].forEach((q, i) => {
    // Tiefe Stücke bekommen mehr Grundton, denn dort hört das Ohr ihn schlechter
    const F = f * q * (i > 1 ? range(r, 0.988, 1.012) : 1), a = (i ? range(r, 0.7, 1.3) : 1.8 * Math.max(1, 330 / f) ** 0.5) * q ** -0.1 / (1 + (F / 6000) ** 4), T = 1 / (1 / (0.13 * q ** -0.3) + (F / 3000) ** 2);
    m.push([F * 0.9994, T, a], [F * 1.0014, T * 0.9, a * 0.45]);
  });
  const y = norm(struck(x, sec, m), 1); mix(y, norm(struck(x, 0.25, [[f * 0.5, 0.03, 1], [f * 0.75, 0.022, 0.8], [f * 1.5, 0.02, 0.6]]), 1), 0.25);
  return done(each(norm(mix(y, norm(filter(x, 'bp', 2600, 0.6), 1), 0.35), 2.1), Math.tanh), 0.12, 60);
}

// Containertür: Der Riegel klackt zweimal, das Scharnier quietscht, die Luft drückt nach.
// Ein Scharnier hält fest, reißt los, hält wieder fest. Jedes Losreißen ist ein kleiner Stoß aufs Blech, und bei 900 Stößen je Sekunde wird daraus ein Ton.
// Er läuft von A5 oder H5 hoch zum E6. Unter 500 Stößen je Sekunde klingt es nicht mehr nach Stahl, sondern nach Magenknurren
export function creak(v = 0) {
  const n = Math.round(v * 97), r = rng(36640 + n), sec = 0.95, o = duo(sec), k = range(r, 0.97, 1.03), T = range(r, 0.27, 0.33), a = hz([81, 83][n & 1]), b = hz(88), chat = range(r, 28, 36), x = buf(T + 0.06), y = buf(T + 0.06);
  const rod = [[310, 0.02, 0.5], [788, 0.018, 1], [1420, 0.012, 0.9], [2350, 0.009, 0.8], [3700, 0.006, 0.6]].map(([f, t, g]) => [f * k, t, g]);
  for (const [t, g, p] of [[0, 0.4, -0.25], [range(r, 0.05, 0.06), 0.3, 0.2]]) { mix(o, struck(push(0.18), 0.12, rod), g, t, p); mix(o, struck(push(1.2), 0.2, [[96, 0.03, 1], [170, 0.03, 0.8]]), g, t); }
  // Dazu stottert das ganze Scharnier rund dreißigmal je Sekunde, jedes Mal verschieden tief
  for (let t = 0, w = 0, slow = 0, dip = 0.5; t < T;) {
    slow += (r() * 2 - 1 - slow) * 0.03; const u = t / T, gap = (1 + range(r, -0.009, 0.009) + 0.37 * slow) / (a * (b / a) ** ease(u));
    w += TAU * chat * gap * range(r, 0.7, 1.3); if (w > TAU) { w -= TAU; dip = range(r, 0.2, 0.95); }
    mix(x, push(0.18), Math.sin(Math.PI * clamp(u, 0.01, 0.99) ** 0.7) ** 0.87 * (1 - dip * (0.5 - 0.5 * Math.cos(w))), t); t += gap;
  }
  for (const [f, q, g] of [[1302, 16, 0.88], [2241, 6.5, 0.39], [3819, 20, 0.34], [5910, 19, 0.3]]) mix(y, filter(x.slice(), 'bp', f * k, q), g);
  mix(o, widen(norm(y), 0.35, 7 + n), 0.62, 0.12);
  const go = 0.12 + T * 0.8; for (const c of o) mix(c, env(svf(noise(0.5, r), 'bp', (t) => 300 + 900 * Math.exp(-t / 0.15), 0.8), [[0, 0], [0.07, 1], [0.5, 0, 2]]), 0.28, go);
  mix(o, env(osc(0.4, (t) => 52 + 30 * Math.exp(-t / 0.05)), [[0, 0], [0.03, 1], [0.4, 0, 2.5]]), 0.22, go + 0.02); // die Druckwelle, wenn die Tür freikommt
  return done(width(mix(o, reverb(o, { t60: 0.3, sec, size: 0.7, damp: 0.35, hp: 200 }), 0.22), 1, 120), 0.06, 35);
}

/* ----------------------------------------------------------- Übergänge */
// Eine Winde dreht hoch: Die Klinke klickt über die Zähne, erst in Sechzehnteln bei 174 BPM, am Ende so schnell, dass die Klicks zum Ton H4 werden.
// Der zieht zum E, und genau bei sec ist Schluss. Klicks klingen nach Metall, wenn jeder Zahn ein bisschen anders kratzt, gleiche Zähne klingen nach Synthesizer
export function riser(sec) {
  const r = rng(650), o = duo(sec), x = buf(sec), any = () => teeth[Math.floor(r() * 8)];
  const teeth = Array.from({ length: 8 }, () => { const b = crack(r, 0.0022 * range(r, 0.7, 1.4), 0.012); return mix(mix(struck(b, 0.03, [[2380, 0.0013, 0.41], [3470, 0.00105, 0.93], [4270, 0.00065, 0.76], [7690, 0.0015, 0.6]].map(([f, t, a]) => [f * range(r, 0.967, 1.033), t, a * range(r, 0.5, 1.5)])), struck(b, 0.03, [[2900, 0.006, 0.23], [5150, 0.005, 0.19]])), filter(b, 'hp', 600), 0.1); });
  const pulse = struck(push(0.16), 0.02, [[1440, 0.0035, 0.8], [2720, 0.0029, 1], [4640, 0.0019, 0.6]]), k = 0.9 / peak(teeth[0]), kp = 1.26 / peak(pulse);
  for (let t = 0, j = 0; t < sec; j++) {
    // q = wie sehr die Klicks schon Ton sind. Dann laufen sie gleichmäßig und das Kratzen macht dem reinen Impuls Platz
    const u = t / sec, R = 11.6 * (494 / 11.6) ** (u ** 2.2), q = R / (R + 80), g = (0.4 + 0.6 * u ** 1.5) * range(r, 0.88, 1), odd = j & 1 ? 0.8 : 1, d = (1 + range(r, -0.045, 0.045) * (1 - q)) / R, p = j & 1 ? 1 : -1;
    mix(o, any(), k * g * odd * (1 - 0.82 * q), t, p * (0.15 + 0.45 * u)); mix(o, any(), 0.45 * k * g * (1 - q) ** 2, t + d * 0.39, -0.2 * p); // Klinke rutscht über den Zahn, fällt in die Lücke
    mix(x, pulse, kp * g * q * odd * (45 / (45 + R)) ** 0.35, t); t += d;
  }
  mix(o, widen(x, 0.4));
  o.forEach((c, i) => mix(c, each(svf(noise(sec, rng(655 + i)), 'bp', (t) => 500 * 7 ** (t / sec), 1.8), (s, t) => s * (t / sec) ** 2.2), 0.34)); // Wind
  mix(o, reverb(o, { t60: 0.4, sec, size: 0.8, damp: 0.4, hp: 250 }), 0.2);
  return norm(fade(svf(o, 'hp', (t) => 160 + 200 * (t / sec) ** 4, 0.7), 0.0002, 0.0015), 0.9);
}

// Der Winde geht die Kraft aus: Der Motor tuckert immer langsamer, die Kette läuft noch nach, ein Ton sackt zwei Oktaven auf E1 ab, und ein Filter macht das Licht aus.
// Gegenstück zum riser: Dort werden Klicks zum Ton, hier zerfällt ein Brummen (41 Stöße je Sekunde, das ist E1) in einzelne Schläge
export function downer(sec = 1.2) {
  const r = rng(660), o = duo(sec), x = buf(sec), y = duo(sec), pick = (a) => a[Math.floor(r() * a.length)];
  // Ein Kettenglied hat viele ungleiche Eigentöne. Mit nur fünf klang die Kette nach Spieluhr
  const links = Array.from({ length: 12 }, () => { const b = crack(r, 0.0026 * range(r, 0.6, 1.6)), g = struck(b, 0.07, Array.from({ length: 14 }, (_, i) => { const f = 850 * 4 ** ((i + r()) / 14); return [f, 0.008 * (850 / f) ** 0.25 * range(r, 0.5, 1.6), range(r, 0.3, 1) * (r() < 0.5 ? -1 : 1)]; })); return norm(mix(norm(g, 1), norm(filter(b, 'hp', 500), 1), 0.4), 1); });
  const puffs = Array.from({ length: 5 }, () => norm(struck(mix(norm(push(range(r, 0.85, 1.3)), 1), norm(crack(r, 0.0014), 1), 0.5), 0.1, [[82.4, 0.0145, 1], [123.5, 0.0123, -0.7], [247, 0.0094, 0.55], [494, 0.007, 0.4]].map(([f, t, a]) => [f * range(r, 0.97, 1.03), t, a * range(r, 0.7, 1.3)])), 1));
  for (let t = 0; t < sec * 0.85;) { const u = t / sec / 0.85, g = range(r, 0.4, 1) * (1 - 0.7 * u), p = range(r, -0.6, 0.6) * (1 - 0.6 * u); mix(y, pick(links), g, t, p); if (r() < 0.6) mix(y, pick(links), g * range(r, 0.3, 0.7), t + 0.01 * range(r, 0.4, 1.6), -p); t += range(r, 0.4, 1.6) / (32 * 0.21 ** (u ** 0.7)); }
  for (let t = 0; t < sec * 0.74;) { const u = t / sec / 0.74, R = 41.2 * 0.125 ** (u ** 1.17); mix(x, pick(puffs), range(r, 0.8, 1) * (1 - 0.84 * u) * (30 / (30 + R)) ** 0.3, t); t += range(r, 0.97, 1.03) / R; }
  mix(o, norm(y, 1), 0.65); mix(o, norm(x, 1), 0.6); mix(o, env(osc(sec, (t) => hz(28) * 4 ** Math.exp(-((t / (sec * 0.34)) ** 1.3))), [[0, 0], [0.012, 1], [sec * 0.35, 0.8], [sec, 0, 1.6]]), 0.22);
  svf(o, 'lp', (t) => 300 + 2500 * Math.exp(-t / (sec * 0.28)), 0.6);
  return done(width(mix(o, reverb(o, { t60: 0.9, sec, size: 1.2, damp: 0.6, hp: 140, lp: 1400 }), 0.5), 1, 120), sec * 0.12, 30);
}

// Ein Container setzt auf. Seine vier Ecken treffen kurz nacheinander, die erste genau auf dem Schlag. Das macht ihn groß: Kleine Dinge landen auf einmal
export function impact(v = 0) {
  const r = rng(1670 + Math.round(v * 97)), sec = 1.1, o = duo(sec), k = range(r, 0.95, 1.05), x = duo(0.1), grit = duo(0.35), box = duo(0.45), low = buf(sec);
  for (const [t, g, p] of [[0, 1, 0], [range(r, 0.013, 0.018), 0.6, -0.7], [range(r, 0.026, 0.034), 0.48, 0.7], [range(r, 0.048, 0.062), 0.3, -0.3]]) { mix(x, mix(crack(r, 0.003), push(0.3), 6), g, t, p * 0.8); mix(grit, crack(r, 0.07, 0.3), g, t, p); }
  // Blech: zwanzig ungleiche Eigentöne je Seite, je höher, desto kürzer. Dazu knirscht der Boden und eine Ecke klackt
  box.forEach((c, s) => mix(c, norm(struck(x[s], 0.45, Array.from({ length: 20 }, (_, i) => { const f = 230 * 12.2 ** ((i + r() * 0.8) / 20) * k; return [f, 0.05 * (230 / f) ** 0.4 * range(r, 0.7, 1.3), range(r, 0.4, 1) * (300 / (300 + f)) ** 0.6 * (r() < 0.5 ? -1 : 1)]; })), 0.6), 0.7));
  mix(box, norm(svf(grit, 'lp', (t) => 400 + 4500 * Math.exp(-t / 0.02), 0.6), 0.6), 1.25);
  mix(box, norm(struck(push(0.12), 0.12, [[1430 * k, 0.02, 1], [2210 * k, 0.014, 0.9], [3470 * k, 0.009, 0.7], [5200 * k, 0.005, 0.4]]), 0.6), 0.9);
  for (let t = 0.075; t < 0.3; t += range(r, 0.02, 0.06)) mix(box, norm(struck(crack(r, 0.0015), 0.05, [[range(r, 900, 1500), 0.008, 1], [range(r, 2100, 3400), 0.006, 0.8]]), 0.6), 0.15 * Math.exp((0.07 - t) / 0.1) * range(r, 0.4, 1), t, range(r, -0.7, 0.7)); // Riegel zittern nach
  mix(o, drive(norm(fade(box, 0, 0.1), 1), 3.8)); mix(o, reverb(box, { t60: 0.5, sec: 0.8, size: 0.9, damp: 0.45, pre: 0.01, hp: 200 }), 0.32);
  // Der leere Kasten antwortet hohl, der Boden fällt auf E1. Beides wird für sich verzerrt, sonst zerdrückt der Bass das Blech
  mix(low, norm(struck(push(1.6), 0.6, [[82.4, 0.08, 1], [119 * k, 0.068, 0.8], [157 * k, 0.056, 0.7], [203 * k, 0.046, 0.55]]), 1));
  mix(low, perc(osc(0.3, (t) => 90 + 170 * Math.exp(-t / 0.011)), 0.045), 0.4); mix(low, perc(osc(sec, (t) => 41.2 + 80 * Math.exp(-t / 0.035)), 0.19, 0.001), 0.9);
  mix(o, each(norm(low, 2.5), Math.tanh), 1.35);
  return norm(fade(limit(norm(filter(width(o, 1, 120), 'hp', 26), 1.8), 0.95, 0.07), 0.0002, 0.25), 0.9);
}

/* ------------------------------------------------------------- Kleines */
// Ein Tropfen im leeren Container. Was man hört, ist die Luftblase, die er mit ins Wasser reißt: Ihr Ton steigt an, während sie nach oben treibt.
// Das Ohr nimmt die Mitte dieses Rutschers als Tonhöhe, deshalb liegt das Ziel f gerade so weit über der Note, dass die Mitte genau auf ihr sitzt.
// Danach springt der Schall zwischen den Seitenwänden hin und her, 2,35 m auseinander, das sind 14 ms je Runde
export function drip(midi) {
  const r = rng(680 + midi), sec = 1, o = duo(sec), x = buf(0.16), up = clamp(0.2 - 0.007 * (midi - 86), 0.03, 0.4), tau = 0.0155 * 2 ** ((86 - midi) / 63), f = hz(midi) / (1 - up * 0.05 / (0.05 + tau));
  mix(x, perc(osc(0.15, (t) => f * (1 - up * Math.exp(-t / 0.025))), tau, 0.0006), 1, 0.0008); mix(x, perc(filter(noise(0.012, r), 'bp', 4700, 0.8), 0.0035), 0.24);
  mix(o, x); mix(o, echoes(x, [[0.0137, 1, -0.6, 3500], [0.0274, 0.8, 0.6, 3000], [0.0411, 0.55, -0.5, 2500], [0.0548, 0.4, 0.5, 2000]], sec), 0.4);
  return done(mix(o, reverb(x, { t60: 1.3, sec, size: 0.85, damp: 0.3, hp: 280 }), 0.35), 0.25, 200);
}

// Kronkorken auf Beton: Er hüpft, dann taumelt er immer leiser aus. Er ist so klein, dass nur hohe Töne hineinpassen, und die Dichtung aus Kunststoff schluckt sie sofort
export function coin(v = 0) {
  const r = rng(690 + Math.round(v * 97)), sec = 0.4, o = duo(sec), cap = [4250, 4990, 6070].map((f) => [f * range(r, 0.975, 1.025), 0.0053, range(r, 0.6, 1)]);
  let t = 0, u = 0;
  // Jedes Mal trifft eine andere Kante auf, darum klingt kein Aufkommen wie das vorige. Der Beton darunter macht aus dem Klingeln ein Klacken
  const tick = (g) => { const x = mix(crack(r, 0.0011, 0.008), push(0.055)); for (const [m, a] of [[cap.map(([f, q, a]) => [f * range(r, 0.978, 1.022), q, a * range(r, 0.4, 1.3)]), 1], [[[range(r, 740, 910), 0.0025, 1], [1400, 0.002, 0.7]], 0.115]]) mix(o, norm(struck(x, 0.04, m), 1), g * a, t, t - 0.35); };
  for (const [gap, g] of [[0.063, 1], [0.0315, 0.7], [0.0158, 0.49], [0.008, 0.34]]) { tick(g * range(r, 0.85, 1)); t += gap * range(r, 0.92, 1.08); }
  for (const a = t; t < 0.37; t += 0.012 * 0.79 ** u * range(r, 0.85, 1.15)) { u = (t - a) / (0.37 - a); tick(0.61 * (1 - u) * range(r, 0.6, 1)); }
  return done(mix(o, reverb(o, { t60: 0.26, sec, size: 0.73, damp: 0.3, hp: 600 }), 0.136), 0.04, 300);
}
