// Schüsse, Explosion und Rakete. Jeder Klang entsteht aus Schichten: Druckwelle, Tiefschlag, Rauschkörper, Metall, Mechanik, Raum.
// Aufbau: { 'name': { n: Varianten, gain, make: (v) => Float32Array | [L, R], loop? } }
import { SR, rng, range, db, buf, len, num, noise, blast, modal, env, perc, fade, peak, filter, svf, mix, reverb, limit, trim } from './dsp.js';

const TAU = Math.PI * 2, SOUND = 343;
const vary = (v) => 1 + [0, 0.022, -0.02, 0.03, -0.029][v];
// Zufallssaat je Variante: aus vielen gerechneten Takes die ausgewogensten
const TAKE = { ar: [4, 93, 132, 183, 245], shotgun: [12, 72, 134, 188], sniper: [36, 93, 122], rocket: [35, 69, 123], boom: [1, 91, 123], arFar: [28, 78, 104], shotgunFar: [22, 79], sniperFar: [17, 87, 100], rocketFar: [20, 61], boomFar: [34, 52] };

/* ------------------------------------------------------------ Bausteine */
// Auf Spitze p bringen. Eigene enge Schleife, weil norm aus dsp.js je Abtastwert eine Funktion ruft: bei langen Klängen kostet das ein Viertel der Rechenzeit.
function norm(x, p = 1) {
  const k = p / (peak(x) || 1);
  for (const c of Array.isArray(x) ? x : [x]) for (let i = 0; i < c.length; i++) c[i] *= k;
  return x;
}
// Schichten übereinander, jede erst auf Spitze 1 gebracht: [[Klang, Pegel in dB, Beginn], ...]
const stack = (sec, layers) => layers.reduce((o, [x, g, at]) => add(o, x, g, at), buf(sec));
// Mischt x mit Spitze g (dB) dazu
const add = (o, x, g, at = 0) => mix(o, x, db(g) / (peak(x) || 1), at);

// Sättigung: k ist die Dichte. Spitze bleibt 1, alles darunter rückt nach oben.
function hot(x, k) {
  const g = k / (peak(x) || 1), n = 1 / Math.tanh(k);
  for (let i = 0; i < x.length; i++) x[i] = Math.tanh(x[i] * g) * n;
  return x;
}

// Tiefschlag: gleitet von f1 auf f0. Tonhöhe und Pegel zittern (Druck ist kein Synthesizer), k gibt Obertöne für kleine Lautsprecher.
function thump(sec, r, f1, f0, glide, tau, k = 1.6) {
  const w = norm(filter(noise(sec, r), 'lp', 110)), o = buf(sec), dg = Math.exp(-1 / (glide * SR)), da = Math.exp(-1 / (tau * SR));
  for (let i = 0, p = 0.02, e = 1, g = f1 - f0; i < o.length; i++, e *= da, g *= dg) {
    p += (f0 + g) * (1 + 0.13 * w[i]) / SR;
    o[i] = Math.tanh(k * Math.sin(TAU * p)) * Math.min(1, i / 22) * e * (1 + 0.3 * w[i]);
  }
  return o;
}

// Rauschkörper aus Bändern: [[Hz, Abklingen, Pegel in dB, Güte], ...]. Tiefe Bänder klingen länger als hohe, wie bei echtem Gas.
// Rauschen, zwei Bandpässe und Abklingen in einer Schleife, weil das die meiste Rechenzeit frisst.
function gas(sec, r, bands) {
  const o = buf(sec);
  for (const [f, tau, g, q = 0.9] of bands) {
    const w = TAU * f / SR, al = Math.sin(w) / (2 * q), b = al / (1 + al), c = 2 * Math.cos(w) / (1 + al), d = (al - 1) / (1 + al), fall = Math.exp(-1 / (tau * SR)), n = Math.min(o.length, len(tau * 8));
    let e = db(g) * Math.sqrt(3000 / f), x1 = 0, x2 = 0, u1 = 0, u2 = 0, y1 = 0, y2 = 0;
    for (let i = 0; i < n; i++) {
      const x = r() * 2 - 1, u = b * (x - x2) + c * u1 + d * u2, y = b * (u - u2) + c * y1 + d * y2;
      x2 = x1; x1 = x; u2 = u1; u1 = u; y2 = y1; y1 = y;
      o[i] += y * e; e *= fall;
    }
  }
  return o;
}

// Viele kleine Stoßwellen mit steiler Front. Klingt nach Reißen und Bersten, wo reines Rauschen nur schnauft.
function shocks(sec, r, { rate, amp, dur }) {
  const o = buf(sec);
  for (let t = 0; t < sec;) {
    const d = num(dur, t) * (0.5 + 1.6 * r() ** 2), g = num(amp, t) * r() ** 1.6 * (r() < 0.28 ? -1 : 1), i0 = Math.round(t * SR), n = Math.min(o.length - i0, Math.round(d * 5 * SR));
    for (let i = 0; i < n; i++) { const q = i / SR / d; o[i0 + i] += g * (1 - q) * Math.exp(-1.1 * q); }
    t -= Math.log(1 - r()) / num(rate, t);
  }
  return o;
}

// Metall trifft Metall: kurzer Riss und ein Bündel krummer Eigentöne ab f, je höher desto kürzer
function clack(r, f, tau = 0.006, n = 9) {
  const m = [];
  for (let k = 0; k < n; k++) { const q = f * (1 + k * range(r, 0.42, 0.78)); m.push([q, tau * Math.sqrt(f / q), range(r, 0.45, 1) * (k ? 1 : 0.7)]); }
  return mix(norm(modal(tau * 9, m, { r })), norm(perc(filter(noise(0.006, r), 'bp', f * 2.6, 0.7), 0.0008)), 0.8);
}

// Rückwurf auf beide Ohren: g = Spitze in dB unter x, p = Richtung. Jedes Ohr hört leicht andere Wege, das macht breit.
function bounce(out, x, taps, g, p, lp) {
  const c = filter(filter(x.slice(), 'lp', lp), 'hp', 170);
  for (const ear of [0, 1]) {
    const side = ear ? -p : p, y = buf(x.length / SR + 0.04), T = taps(), t0 = T[0][0];
    for (const [t, k] of T) mix(y, c, k, t - t0);
    mix(out[ear], y, peak(x) / peak(y) * db(g) * Math.min(1, 1 - side * 0.8), t0 + Math.max(0, side) * 0.0006);
  }
}
// Containerwand in D Metern: Das Trapezblech wirft Rippe für Rippe zurück, das macht den Raum blechern.
const wall = (out, r, x, D, g, p, lp) => bounce(out, x, () => {
  const d = D * range(r, 0.97, 1.03), T = [];
  for (let n = 0; n < 16; n++) { const s = Math.hypot(d, n * 0.278); T.push([2 * s / SOUND, (d / s) ** 2 * (n ? 0.3 : 1)]); }
  return T;
}, g, p, lp);
// Entfernte Containerstapel: viele Kanten antworten kurz nacheinander, das schwillt an und verebbt
const slap = (out, r, x, at, g, p, lp, spread = 0.03) => bounce(out, x, () => {
  const T = [[at, 0.35]];
  for (let n = 0; n < 11; n++) { const q = (n + r()) / 11; T.push([at + q * spread, (r() < 0.3 ? -1 : 1) * Math.min(1, 0.5 + q * 2.5) * (1 - q * 0.8) * range(r, 0.5, 1)]); }
  return T;
}, g, p, lp);
// Nachhall, Pegel ebenfalls relativ zur Spitze von x
function hall(out, x, g, hp, o) { const h = reverb(filter(x.slice(), 'hp', hp), { sec: out[0].length / SR, ...o }); mix(out, h, peak(x) * db(g) / peak(h)); }
// Langer Nachhall: Rauschen in Bändern, jedes Ohr für sich, schwillt über swell Sekunden an und flackert wie im Wind. Der Hall oben würde so lang pfeifen.
function haze(ears, r, at, g, swell, bands) {
  for (const o of ears) {
    const h = gas(o.length / SR - at, r, bands), w = norm(filter(noise(h.length / SR, r), 'lp', 9)), d = Math.exp(-1 / (swell * SR));
    for (let i = 0, e = 1; i < h.length; i++, e *= d) h[i] *= (1 - e) * (1 + 0.45 * w[i]);
    add(o, h, g, at);
  }
}
// Breite ohne Verlust in Mono: links dazu, rechts abgezogen
const sides = (out, x, g, at) => { const k = db(g) / peak(x); mix(out[0], x, k, at); mix(out[1], x, -k, at); };
const head = (x, sec) => fade(x.slice(0, len(sec)), 0, sec * 0.4);

// Schluss für alle: Gleichanteil raus, sättigen und begrenzen (k = Dichte), dann den Anschlag über den verdichteten Körper heben (punch in dB).
// Tiefen und Rest sättigen getrennt, sonst drückt jede Basswelle das Rauschen platt und es klingt übersteuert.
function master(x, k, punch, out) {
  const ch = Array.isArray(x) ? x : [x], up = db(punch) - 1;
  for (const c of ch) filter(c, 'hp', 32);
  const g = k / peak(x);
  for (const c of ch) for (let i = 0, a = 0, low = 0; i < c.length; i++) {
    const v = c[i] * g;
    a += (v - a) * 0.034; low += (a - low) * 0.034;
    c[i] = Math.tanh(v - low) + Math.tanh(low);
  }
  limit(norm(x), 0.85, 0.03);
  for (const c of ch) { for (let i = 0; i < 1600 && i < c.length; i++) c[i] *= 1 + up * Math.exp(-i / 150); fade(c, 0, out); }
  return norm(trim(x), 0.95);
}

/* ------------------------------------------------- Niethammer (Sturmgewehr) */
function arDry(v) {
  const r = rng(1000 + TAKE.ar[v]), k = vary(v), sec = 0.17;
  const low = thump(sec, r, 235 * k, 74 * k, 0.01, 0.02), body = stack(sec, [
    [gas(sec, r, [[230, 0.022, -4], [520, 0.019, -3], [1150, 0.015, -2], [2300, 0.0115, 0], [4300, 0.0065, -3], [7600, 0.003, -9]]), -2, 0],
    [shocks(sec, r, { rate: (t) => 400 + 6500 * Math.exp(-t / 0.02), amp: (t) => Math.exp(-t / 0.013), dur: 0.00022 }), -2, 0],
  ]);
  hot(body, 1.6);
  const snap = mix(blast(0.006, 0.00032, 1), perc(filter(filter(noise(0.008, r), 'hp', 1300), 'lp', 11000), 0.0012), 0.8);
  return stack(sec, [[snap, 0, 0], [body, -4, 0.0009], [low, -7, 0.0009], [rivet(r, k), -8, 0.0016]]);
}
// Der Niet: Schlag auf Blech, der die Waffe unverwechselbar macht. Je zwei verstimmte Töne scheppern, einer allein würde pfeifen.
function rivet(r, k) {
  const m = [];
  for (const [f, t, a] of [[655, 0.026, 0.5], [1090, 0.022, 0.7], [1610, 0.018, 0.9], [2390, 0.014, 1], [3310, 0.01, 0.8], [4530, 0.007, 0.5]]) m.push([f * k * range(r, 0.99, 1.0), t, a], [f * k * range(r, 1.018, 1.034), t * 0.8, a * 0.8]);
  return modal(0.14, m, { r });
}
function arShot(v) {
  const r = rng(1500 + TAKE.ar[v]), k = vary(v), dry = arDry(v), out = [buf(0.36), buf(0.36)];
  mix(out, dry, 1);
  sides(out, gas(0.12, r, [[900, 0.02, -2], [2600, 0.014, 0], [6000, 0.007, -5]]), -11, 0.0008);
  add(out, clack(r, 880 * k), -17, range(r, 0.03, 0.036));     // Verschluss schlägt hinten an
  add(out, clack(r, 1450 * k, 0.005), -16, range(r, 0.054, 0.061)); // und rastet vorn ein
  add(out, env(filter(filter(noise(0.12, r), 'hp', 3800), 'lp', 9000), [[0, 0], [0.022, 1], [0.12, 0, 2]]), -25, 0.012); // Druckluft entweicht
  const src = head(dry, 0.09);
  wall(out, r, src, 1.9, -15, -0.8, 5200);
  wall(out, r, src, 2.8, -16, 0.85, 4600);
  wall(out, r, src, 5.2, -18, -0.6, 3400);
  wall(out, r, src, 7.4, -20, 0.7, 2800);
  hall(out, src, -19, 280, { t60: 0.38, size: 0.5, damp: 0.35, pre: 0.016, seed: 7 });
  return master(out, 2.4, 3, 0.12);
}

/* ------------------------------------------------- Kutter (Pumpflinte) */
function shotgunDry(v) {
  const r = rng(2000 + TAKE.shotgun[v]), k = vary(v), sec = 0.42;
  const low = stack(sec, [[thump(sec, r, 210 * k, 60 * k, 0.018, 0.052, 1.8), 0, 0], [thump(sec, r, 340 * k, 128 * k, 0.013, 0.038), -1, 0]]), body = stack(sec, [
    [gas(sec, r, [[150, 0.055, -1], [320, 0.048, -1], [680, 0.038, -1], [1400, 0.029, 0], [2800, 0.02, -1], [5400, 0.011, -4], [9000, 0.005, -11]]), -2, 0],
    [shocks(sec, r, { rate: (t) => 200 + 6500 * Math.exp(-t / 0.035), amp: (t) => Math.exp(-t / 0.03), dur: (t) => 0.0003 + t * 0.008 }), -2, 0],
    [gas(0.15, r, [[500, 0.022, -2], [1400, 0.018, 0], [3800, 0.011, -3]]), -5, 0.0065], // Gas schießt hinter dem Pfropfen nach: macht den Knall dick
  ]);
  hot(body, 1.6);
  const snap = mix(blast(0.008, 0.0006, 1), perc(filter(filter(noise(0.012, r), 'hp', 900), 'lp', 10000), 0.0018), 0.8);
  return stack(sec, [[snap, 0, 0], [body, -3.5, 0.0011], [low, -4, 0.0011]]);
}
function shotgunShot(v) {
  const r = rng(2500 + TAKE.shotgun[v]), k = vary(v), dry = shotgunDry(v), out = [buf(0.72), buf(0.72)];
  mix(out, dry, 1);
  sides(out, gas(0.25, r, [[600, 0.04, -2], [1700, 0.03, 0], [4200, 0.018, -3]]), -9, 0.0008);
  add(out, clack(r, 520 * k, 0.011), -20, range(r, 0.045, 0.055));
  const src = head(dry, 0.15);
  wall(out, r, src, 2.1, -13, -0.8, 4200);
  wall(out, r, src, 3.1, -14, 0.85, 3800);
  wall(out, r, src, 6.4, -15, -0.6, 2600);
  wall(out, r, src, 9.2, -16, 0.7, 2100);
  hall(out, src, -15, 160, { t60: 0.85, size: 0.8, damp: 0.42, pre: 0.018, seed: 9 });
  return master(out, 2.5, 3, 0.3);
}

/* ------------------------------------------------- Lotse (Scharfschütze) */
function sniperDry(v) {
  const r = rng(3000 + TAKE.sniper[v]), k = vary(v), sec = 0.5;
  // Überschallknall: harte N-Welle samt Rückwürfen vom Boden, dahinter ein peitschend fallendes Rauschband
  const wave = mix(blast(0.004, 0.00016, 0.8), blast(0.004, 0.00016, 0.8), -0.8, 0.00032), whip = buf(0.09);
  for (const [t, g] of [[0, 1], [0.0011, 0.7], [0.0024, -0.45], [0.0041, 0.5], [0.0067, 0.35], [0.0098, -0.25]]) mix(whip, wave, g, t * range(r, 0.9, 1.1));
  mix(whip, norm(perc(svf(noise(0.08, r), 'bp', (t) => 1700 + 6500 * Math.exp(-t / 0.009), 1), 0.012, { a: 0.0002 })), 0.75);
  const low = stack(sec, [[thump(sec, r, 180 * k, 50 * k, 0.026, 0.062, 2), 0, 0], [thump(sec, r, 350 * k, 110 * k, 0.014, 0.04), 0, 0]]), body = stack(sec, [
    [blast(0.02, 0.0013, 1), -3, 0],
    [gas(sec, r, [[120, 0.07, -2], [270, 0.062, -1], [600, 0.052, -1], [1300, 0.042, 0], [2700, 0.03, 0], [5200, 0.017, -3], [9000, 0.007, -9]]), -1.5, 0],
    [shocks(sec, r, { rate: (t) => 200 + 6500 * Math.exp(-t / 0.045), amp: (t) => Math.exp(-t / 0.036), dur: (t) => 0.0003 + t * 0.008 }), -1.5, 0],
  ]);
  hot(body, 2.3);
  return stack(sec, [[whip, 0, 0], [body, -1.5, 0.0015], [low, -2.5, 0.0015]]);
}
function sniperShot(v) {
  const r = rng(3500 + TAKE.sniper[v]), dry = sniperDry(v), out = [buf(1.42), buf(1.42)];
  mix(out, dry, 1);
  sides(out, gas(0.25, r, [[700, 0.04, -2], [2000, 0.03, 0], [5000, 0.018, -3]]), -8, 0.001);
  const src = head(dry, 0.17);
  wall(out, r, src, 2.4, -14, -0.85, 4200);
  wall(out, r, src, 3.6, -15, 0.8, 3600);
  wall(out, r, src, 9, -16, 0.6, 2600);
  // Die Containerstapel gegenüber antworten, dann noch einmal weiter weg
  slap(out, r, src, range(r, 0.195, 0.21), -8, -0.75, 2800);
  slap(out, r, src, range(r, 0.32, 0.34), -13, 0.8, 2100, 0.045);
  slap(out, r, src, range(r, 0.55, 0.58), -18, -0.2, 1400, 0.07);
  haze(out, r, 0.03, -29, 0.02, [[260, 0.1, -2], [700, 0.08, 0], [1800, 0.05, -2]]);                                     // die nahe Gasse, leise
  haze(out, r, 0.2, -19, 0.05, [[150, 0.3, -3], [320, 0.29, 0], [680, 0.24, 0], [1450, 0.16, -2], [2900, 0.08, -6]]); // der Hafen, erst nach dem Echo, damit davor Luft bleibt
  return master(out, 4.4, 3, 0.5);
}

/* ------------------------------------------------- Silvester (Raketenwerfer) */
// Heuler: rauer Pfeifton mit Obertönen. Tonhöhe und Kraft flattern, reiner Sinus klänge nach Spielautomat.
function howl(sec, r, f) {
  const o = buf(sec), jit = norm(filter(noise(sec, r), 'lp', 130)), rough = norm(filter(noise(sec, r), 'lp', 600));
  for (let i = 0, p = 0; i < o.length; i++) {
    const t = i / SR; p += f(t) * (1 + 0.012 * Math.sin(TAU * 23 * t) + 0.05 * jit[i]) / SR;
    o[i] = (Math.sin(TAU * p) + 0.5 * Math.sin(2 * TAU * p + 0.6) + 0.25 * Math.sin(3 * TAU * p + 1.7)) * (0.5 + 0.7 * rough[i]);
  }
  return o;
}
function rocketDry(v) {
  const r = rng(4000 + TAKE.rocket[v]), k = vary(v), sec = 0.36;
  // Das Rohr ist unten zu: Grundton und ungerade Obertöne klingen nach, das ist der Fump
  const tube = [[168, 0.042, 1], [505, 0.026, 0.75], [845, 0.017, 0.5], [1190, 0.011, 0.35]].map(([f, t, a]) => [f * k, t, a]);
  const body = gas(sec, r, [[190, 0.034, -3, 2], [350, 0.032, 1, 1.4], [560, 0.026, 0, 1.6], [1150, 0.018, 0], [2500, 0.01, -1], [5000, 0.006, -5]]);
  const snap = mix(blast(0.01, 0.0009, 1), perc(filter(filter(noise(0.01, r), 'hp', 700), 'lp', 7000), 0.0015), 0.6);
  return stack(sec, [[snap, 0, 0], [hot(body, 1.6), -5, 0.0006], [modal(sec, tube), -7, 0.0004], [thump(sec, r, 200 * k, 66 * k, 0.016, 0.036), -10, 0.0006]]);
}
function rocketShot(v) {
  const r = rng(4500 + TAKE.rocket[v]), k = vary(v), dry = rocketDry(v), out = [buf(0.64), buf(0.64)];
  mix(out, dry, 1);
  // Zündschnur zischt auf, die Rakete zieht pfeifend weg
  const fizz = svf(noise(0.6, r), 'bp', (t) => 2400 + 3000 * Math.min(1, t / 0.1) - 6500 * Math.max(0, t - 0.18), 0.7);
  add(out, env(fizz, [[0, 0.1], [0.07, 1], [0.19, 0.8], [0.6, 0, 1.8]]), -17, 0.012);
  add(out, filter(shocks(0.55, r, { rate: (t) => 500 + 2600 * Math.exp(-t / 0.15), amp: (t) => Math.min(1, t / 0.05) * Math.exp(-t / 0.16), dur: 0.00011 }), 'lp', 8000), -13, 0.015);
  add(out, env(howl(0.56, r, (t) => k * (1350 + 1250 * (1 - Math.exp(-t / 0.14)))), [[0, 0], [0.1, 0.7], [0.22, 1], [0.56, 0, 1.5]]), -22, 0.04);
  sides(out, env(filter(filter(noise(0.5, r), 'hp', 1200), 'lp', 5000), [[0, 0], [0.06, 1], [0.5, 0, 2]]), -17, 0.01);
  sides(out, gas(0.15, r, [[500, 0.03, 0], [1500, 0.018, 0]]), -13, 0.001);
  const src = head(dry, 0.16);
  wall(out, r, src, 2.1, -14, -0.8, 4200);
  wall(out, r, src, 3.0, -15, 0.85, 3800);
  wall(out, r, src, 6.1, -15, 0.6, 2600);
  hall(out, src, -18, 200, { t60: 0.6, size: 0.7, damp: 0.4, pre: 0.018, seed: 13 });
  return master(out, 1.9, 2.5, 0.2);
}
function rocketFly() {
  const r = rng(451), T = 1.2, n = len(T), o = buf(T), f0 = Math.round(2380 * T) / T, w = TAU / T;
  // Alles ist genau periodisch, deshalb gibt es keine Naht: Rauschen läuft zweimal durchs Filter, der Ton hat ganze Schwingungen
  const ring = (x, fn) => { const d = new Float32Array(n * 2); d.set(x); d.set(x, n); return norm(fn(d).slice(n)); };
  const hiss = ring(noise(T, r), (x) => filter(filter(filter(x, 'bp', 3000, 0.6), 'hp', 900), 'lp', 7000)), roar = ring(noise(T, r), (x) => filter(filter(x, 'bp', 420, 0.6), 'lp', 1300)), rough = ring(noise(T, r), (x) => filter(filter(x, 'lp', 60), 'hp', 6));
  const spit = ring(shocks(T, r, { rate: 260, amp: 1, dur: 0.00022 }), (x) => filter(filter(x, 'lp', 5000), 'hp', 300)); // Funken sprotzeln
  for (let i = 0; i < n; i++) {
    const t = i / SR, p = TAU * f0 * t + 9 * Math.sin(w * 11 * t) + 14 * Math.sin(w * 3 * t + 1), am = 0.7 + 0.3 * rough[i];
    o[i] = hiss[i] * am * 0.5 + roar[i] * (0.75 + 0.25 * Math.sin(w * 7 * t)) * 0.75 + spit[i] * 0.45 + 0.075 * am * (Math.sin(p) + 0.4 * Math.sin(2 * p + 0.6) + 0.15 * Math.sin(3 * p));
  }
  return hot(o, 1.2).map((v) => v * 0.95);
}

/* ------------------------------------------------- Explosion mit Feuerwerk */
// Knallkörner: viele winzige helle Knalle über die ganze Breite. rate, pitch und amp sagen über die Zeit, wie es abfällt.
function pops(out, r, at, sec, { rate, pitch, amp, big = 0.06 }) {
  for (let t = 0; t < sec; t += 0.0004) {
    if (r() > rate(t) * 0.0004) continue;
    const g = amp(t) * (r() < big ? 1 : 0.15 + 0.45 * r() ** 2), d = 1 / (pitch(t) * range(r, 0.6, 1.7) * 2.4), p = range(r, -1, 1), i0 = Math.round((at + t + r() * 0.0004) * SR), n = Math.round(d * 6 * SR), tail = Math.round(range(r, 0.001, 0.004) * SR);
    const gl = g * Math.min(1, 1 - p * 0.85), gr = g * Math.min(1, 1 + p * 0.85), a = i0 + Math.max(0, Math.round(p * 24)), b = i0 + Math.max(0, Math.round(-p * 24)), end = Math.min(n + tail, out[0].length - i0 - 24);
    for (let i = 0; i < end; i++) {
      const u = i / SR / d, s = (1 - u) * Math.exp(-1.1 * u) + (r() - 0.5) * 0.7 * Math.exp(-4 * i / tail);
      out[0][a + i] += s * gl; out[1][b + i] += s * gr;
    }
  }
}
function boomDry(v) {
  const r = rng(5000 + TAKE.boom[v]), k = vary(v), sec = 0.7;
  const low = stack(sec, [[thump(sec, r, 125 * k, 38 * k, 0.07, 0.12, 2.2), 0, 0], [thump(sec, r, 300 * k, 74 * k, 0.026, 0.05), 0, 0]]), body = stack(sec, [
    [blast(0.03, 0.002, 1), -2, 0],
    [gas(sec, r, [[80, 0.12, -4], [170, 0.105, -1], [360, 0.085, 0], [800, 0.064, 0], [1700, 0.044, 0], [3400, 0.027, -1], [7000, 0.013, -5]]), -1.5, 0],
    [shocks(sec, r, { rate: (t) => 110 + 5000 * Math.exp(-t / 0.08), amp: (t) => Math.exp(-t / 0.08), dur: (t) => 0.0004 + t * 0.005 }), -1, 0],
  ]);
  hot(body, 1.6);
  const snap = mix(blast(0.01, 0.0005, 1), perc(filter(filter(noise(0.02, r), 'hp', 700), 'lp', 9000), 0.003), 0.8);
  return fade(stack(sec, [[snap, 0, 0], [body, -3.5, 0.0012], [low, -3.5, 0.0012]]), 0, 0.3);
}
function boomShot(v) {
  const r = rng(5500 + TAKE.boom[v]), dry = boomDry(v), sec = 1.8, out = [buf(sec), buf(sec)], F = [buf(sec), buf(sec)];
  mix(out, dry, 1);
  sides(out, gas(0.5, r, [[400, 0.1, -2], [1200, 0.07, 0], [3200, 0.04, -3]]), -7, 0.001);
  const src = head(dry, 0.25);
  wall(out, r, src, 3.4, -12, 0.8, 3600);
  wall(out, r, src, 5.6, -13, -0.8, 3000);
  slap(out, r, src, 0.13, -13, 0.6, 1900);
  slap(out, r, src, 0.26, -16, -0.7, 1400, 0.05);
  // Kurz nach dem Knall geht das Feuerwerk los: 0 Knistern, 1 Goldregen (dichter, feiner), 2 Heuler-Rest
  if (v === 1) pops(F, r, 0.05, 1.6, { rate: (t) => 1700 * Math.min(1, t / 0.12) * Math.exp(-t / 0.5) + 60, pitch: (t) => 2600 + 3000 * Math.exp(-t / 0.6), amp: (t) => 0.75 * Math.min(1, 0.3 + t / 0.15) * Math.exp(-t / 0.75), big: 0.03 });
  else pops(F, r, 0.05, 1.6, { rate: (t) => (v ? 200 : 460) * Math.min(1, t / 0.08) * Math.exp(-t / 0.5) + 18, pitch: (t) => 1200 + 2900 * Math.exp(-t / 0.5), amp: (t) => Math.min(1, 0.3 + t / 0.15) * Math.exp(-t / 0.85) });
  norm(F);
  if (v === 2) for (const [at, f, p, g] of [[0.12, 1, -0.6, -17], [0.24, 1.17, 0.7, -20]]) {
    const h = norm(env(howl(0.7, r, (t) => f * (1400 + 1700 * Math.exp(-t / 0.3))), [[0, 0], [0.03, 1], [0.3, 0.6], [0.7, 0, 1.6]]));
    mix(F[0], h, db(g) * Math.min(1, 1 - p), at); mix(F[1], h, db(g) * Math.min(1, 1 + p), at);
  }
  mix(out, F, db(v ? 1 : 2));
  hall(out, mix(mix(buf(sec), F[0], 0.5), F[1], 0.5), -21, 400, { t60: 0.9, size: 1.4, damp: 0.3, pre: 0.03, seed: 17 }); // auch das Knistern hallt über den Hafen
  haze(out, r, 0.03, -19, 0.05, [[95, 0.26, -3], [210, 0.23, 0], [450, 0.18, 0], [950, 0.12, -1], [2000, 0.065, -4]]);
  return master(out, 3, 2.8, 0.5);
}

/* ------------------------------------------------- Aus der Ferne */
// Ein Schall kommt über viele Umwege an: verschmiert über spread Sekunden, schwillt schnell an und verebbt
function arrive(out, x, r, at, spread, g, n = 12) {
  for (let i = 0; i < n; i++) { const q = (i + r()) / n; mix(out, x, db(g) * (r() < 0.3 ? -1 : 1) * range(r, 0.6, 1) * Math.sin(Math.PI * Math.sqrt(q)) / Math.sqrt(n / 3), at + (i ? q * spread : 0)); }
}
// 60 m zwischen Containern: Höhen und Tiefstbass bleiben hängen, der Anfang wird weich, die Rückwürfe treten hervor.
// echo = [[Sekunden, Pegel in dB, Tiefpass], ...], tail = Bänder für den Nachhall
function far(x, r, { sec, lp, hp, soft, echo, tail, wet, swell = 0.03 }) {
  const c = filter(filter(filter(x.slice(), 'lp', lp, 0.6), 'lp', lp * 1.8), 'hp', hp), o = buf(sec);
  arrive(o, c, r, 0, soft, 0);
  const p = peak(o), late = head(c, 0.12);
  for (const [t, g, f] of echo) arrive(o, filter(late.slice(), 'lp', f), r, t * range(r, 0.94, 1.06), 0.022 + t * 0.06, g);
  haze([o], r, 0, wet + 20 * Math.log10(p), swell, tail);
  return o;
}
const arFar = (v) => master(far(arDry(v), rng(6000 + TAKE.arFar[v]), {
  sec: 0.6, lp: 2400, hp: 110, soft: 0.004, echo: [[0.031, -7, 2100], [0.066, -11, 1700], [0.125, -15, 1300], [0.2, -20, 1000]],
  tail: [[220, 0.09, -3], [480, 0.078, 0], [1000, 0.06, -1], [1900, 0.04, -4]], wet: -13,
}), 1.6, 0, 0.25);
const shotgunFar = (v) => master(far(shotgunDry(v), rng(6500 + TAKE.shotgunFar[v]), {
  sec: 1, lp: 1800, hp: 84, soft: 0.006, echo: [[0.041, -5, 1500], [0.088, -8, 1200], [0.16, -12, 1000], [0.27, -17, 800]],
  tail: [[150, 0.17, -2], [330, 0.14, 0], [700, 0.1, -1], [1400, 0.06, -5]], wet: -8,
}), 1.2, 0, 0.4);
function sniperFar(v) {
  // Die Kugel ist schneller als der Schall: erst der Überschallknall, dann der Mündungsknall. Daran erkennt man den Lotsen.
  const r = rng(7000 + TAKE.sniperFar[v]), dry = sniperDry(v), o = buf(1.75), crack = filter(filter(filter(head(dry, 0.03), 'hp', 700), 'lp', 3400), 'lp', 5200), gap = range(r, 0.07, 0.082);
  arrive(o, norm(crack), r, 0, 0.004, -1); arrive(o, crack, r, 0.022, 0.03, -8); add(o, gas(0.2, r, [[900, 0.03, 0], [2000, 0.022, 0]]), -17, 0.006);
  const boom = far(dry, r, {
    sec: 1.6, lp: 1600, hp: 74, soft: 0.006, echo: [[0.05, -7, 1300], [0.19, -6, 1200], [0.34, -10, 900], [0.6, -15, 700]],
    tail: [[130, 0.34, -2], [290, 0.29, 0], [620, 0.2, -1], [1300, 0.11, -5]], wet: -10, swell: 0.09,
  });
  return master(mix(o, norm(boom), 1, gap), 1.7, 0, 0.7);
}
function rocketFar(v) {
  const r = rng(7500 + TAKE.rocketFar[v]), o = far(rocketDry(v), r, {
    sec: 0.95, lp: 1600, hp: 95, soft: 0.006, echo: [[0.04, -6, 1300], [0.09, -9, 1000], [0.17, -14, 800]],
    tail: [[170, 0.13, -2], [380, 0.11, 0], [850, 0.08, -2]], wet: -10,
  });
  // Zischen und Pfeifen ziehen davon
  const go = filter(mix(norm(howl(0.8, r, (t) => vary(v) * (1350 + 1150 * (1 - Math.exp(-t / 0.16))))), norm(filter(noise(0.8, r), 'bp', 2200, 0.7)), 0.8), 'lp', 2600);
  mix(o, norm(env(go, [[0, 0], [0.12, 1], [0.3, 0.7], [0.8, 0, 1.6]])), peak(o) * db(-17), 0.03);
  return master(o, 1.3, 0, 0.35);
}
function boomFar(v) {
  const r = rng(8000 + TAKE.boomFar[v]), sec = 2.2, o = far(boomDry(v), r, {
    sec, lp: 1100, hp: 66, soft: 0.007, echo: [[0.07, -4, 900], [0.16, -5, 800], [0.31, -8, 650], [0.52, -12, 520], [0.83, -17, 420]],
    tail: [[105, 0.42, -3], [230, 0.38, 0], [480, 0.28, 0], [950, 0.17, -4]], wet: -7, swell: 0.06,
  }), F = [buf(sec), buf(sec)];
  pops(F, r, 0.12, 1.6, { rate: (t) => (v ? 700 : 260) * Math.exp(-t / 0.5) + 12, pitch: (t) => 1000 + 1200 * Math.exp(-t / 0.5), amp: (t) => Math.exp(-t / 0.7) });
  return master(mix(o, norm(filter(filter(mix(F[0], F[1]), 'lp', 2400), 'hp', 500)), peak(o) * db(-13)), 1.6, 0, 0.8);
}

export const GUNS = {
  'ar.shot': { n: 5, gain: 0.8, make: arShot },
  'shotgun.shot': { n: 4, gain: 0.95, make: shotgunShot },
  'sniper.shot': { n: 3, gain: 1, make: sniperShot },
  'rocket.shot': { n: 3, gain: 0.85, make: rocketShot },
  'ar.far': { n: 3, gain: 0.6, make: arFar },
  'shotgun.far': { n: 2, gain: 0.7, make: shotgunFar },
  'sniper.far': { n: 3, gain: 0.95, make: sniperFar },
  'rocket.far': { n: 2, gain: 0.65, make: rocketFar },
  'boom': { n: 3, gain: 1, make: boomShot },
  'boom.far': { n: 2, gain: 0.85, make: boomFar },
  'rocket.fly': { n: 1, gain: 0.4, loop: true, make: rocketFly },
};
