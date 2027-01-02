// Schüsse, Explosion und Rakete. Riss, Textur und Raum kommen aus echten Aufnahmen (sound/data/guns.js, Liste in tools/tape/guns.mjs).
// Gerechnet ist, was verlässlich sitzen muss: Druckwelle, Tiefschlag, Nietschlag, Rückwürfe der Container.
// Aufbau: { 'name': { n: Varianten, gain, make: (v) => Float32Array | [L, R], loop? } }
import { SR, rng, range, db, buf, len, noise, modal, env, fade, norm, peak, filter, svf, mix, limit, loopable, trim } from './dsp.js';
import { tape } from './tape.js';
import { TAPES } from './data/guns.js';

const TAU = Math.PI * 2, SOUND = 343, play = tape(TAPES);
const all = (x) => (Array.isArray(x) ? x : [x]);

/* ------------------------------------------------------------ Bausteine */
// Nahaufnahme aus zwei Mikrofonen, jedes auf seinem eigenen Band: [L, R]
const pair = (name, o) => [play(`${name}l`, o), play(`${name}r`, o)];
const mono = ([l, r]) => l.map((v, i) => (v + r[i]) / 2);
// Mehrere Filter hintereinander: eq(x, ['hp', 150], ['peak', 900, 1, 3])
const eq = (x, ...list) => { for (const c of all(x)) for (const [type, f, q, g] of list) filter(c, type, f, q, g); return x; };
// Schichten übereinander, jede erst auf Spitze 1 gebracht: [[Klang, Pegel in dB, Beginn], ...]
const stack = (sec, layers) => layers.reduce((o, [x, g, at]) => add(o, x, g, at), buf(sec));
// Mischt x mit Spitze g (dB) dazu, p = Richtung von links (-1) nach rechts (1)
function add(o, x, g, at = 0, p = 0) {
  const k = db(g) / (peak(x) || 1);
  if (!p) return mix(o, x, k, at);
  mix(o[0], x, k * Math.min(1, 1 - p), at); mix(o[1], x, k * Math.min(1, 1 + p), at);
  return o;
}
// Pegel über die Zeit in dB: [[Sekunden, dB], ...]. Holt den Ausklang nach vorn, der in echten Aufnahmen 40 dB unter dem Knall liegt
function ride(x, pts) {
  for (const c of all(x)) for (let i = 0, k = 0; i < c.length; i += 32) {
    const t = i / SR; while (k < pts.length - 2 && t >= pts[k + 1][0]) k++;
    const [t0, a] = pts[k], [t1, b] = pts[k + 1], g = db(a + (b - a) * Math.min(1, Math.max(0, (t - t0) / (t1 - t0))));
    for (let j = i, e = Math.min(c.length, i + 32); j < e; j++) c[j] *= g;
  }
  return x;
}
// Sättigung: k ist die Dichte. Spitze bleibt 1, alles darunter rückt nach oben.
function hot(x, k) {
  const g = k / (peak(x) || 1), n = 1 / Math.tanh(k);
  for (const c of all(x)) for (let i = 0; i < c.length; i++) c[i] = Math.tanh(c[i] * g) * n;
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
// Rauschen aus Bändern: [[Hz, Abklingen, Pegel in dB, Güte], ...]. Tiefe Bänder klingen länger als hohe, wie bei echtem Gas.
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
// Nachhall: Rauschen in Bändern, jedes Ohr für sich, schwillt über swell Sekunden an und flackert wie im Wind. Ein Hall aus Verzögerungen (dsp.js) pfeift bei so harten Schlägen.
function haze(ears, r, at, g, swell, bands) {
  for (const o of ears) {
    const h = gas(o.length / SR - at, r, bands), w = norm(filter(noise(h.length / SR, r), 'lp', 9)), d = Math.exp(-1 / (swell * SR));
    for (let i = 0, e = 1; i < h.length; i++, e *= d) h[i] *= (1 - e) * (1 + 0.45 * w[i]);
    add(o, h, g, at);
  }
}
const head = (x, sec) => fade(x.slice(0, len(sec)), 0, sec * 0.4);

// Lautheit: lauteste 125 ms, nach Gehör gewichtet (BS.1770), in dB
function loud(ch) {
  const e = new Float32Array(ch[0].length), w = len(0.125);
  for (const c of ch) { const k = filter(filter(c.slice(), 'high', 1680, 0.71, 4), 'hp', 38, 0.5); for (let i = 0; i < e.length; i++) e[i] += k[i] ** 2 * 2 / ch.length; }
  let sum = 0, best = 0;
  for (let i = 0; i < e.length; i++) { sum += e[i] - (i >= w ? e[i - w] : 0); if (sum > best) best = sum; }
  return 10 * Math.log10(best / w + 1e-12);
}
// Schluss für alle: Gleichanteil und Zischen raus, sättigen und begrenzen (k = Dichte), dann den Anschlag über den verdichteten Körper heben (punch in dB)
// und alle Varianten in der ersten halben Sekunde auf dieselbe Lautheit bringen (level). Die ist das Mittel aus Stereo, so klingt der eigene Schuss,
// und Mono-Summe, so spielt die Maschine die Schüsse der anderen. side < 1 nimmt Breite weg, wo sich zwei weit entfernte Mikrofone in Mono auslöschen.
// Tiefen und Rest sättigen getrennt, sonst drückt jede Basswelle das Rauschen platt.
function master(x, { k, punch = 0, out, level, side = 1 }) {
  const ch = all(x), up = db(punch) - 1, [L, R] = ch;
  if (side < 1) for (let i = 0; i < L.length; i++) { const m = (L[i] + R[i]) / 2, s = (L[i] - R[i]) / 2 * side; L[i] = m + s; R[i] = m - s; }
  for (const c of ch) filter(filter(c, 'hp', 32), 'lp', 11500, 0.6);
  const g = k / peak(x);
  for (const c of ch) for (let i = 0, a = 0, low = 0; i < c.length; i++) {
    const v = c[i] * g;
    a += (v - a) * 0.034; low += (a - low) * 0.034;
    c[i] = Math.tanh(v - low) + Math.tanh(low);
  }
  limit(norm(x), 0.85, 0.03);
  for (const c of ch) { for (let i = 0; i < 1600 && i < c.length; i++) c[i] *= 1 + up * Math.exp(-i / 150); fade(c, 0, out); }
  for (let n = 0; n < 2; n++) {
    const start = ch.map((c) => c.slice(0, len(0.5))), q = db(level - (ch[1] ? (loud(start) + loud([mono(start)])) / 2 : loud(start)));
    for (const c of ch) for (let i = 0; i < c.length; i++) { const v = c[i] * q, a = Math.abs(v); c[i] = a < 0.8 ? v : Math.sign(v) * (0.8 + 0.18 * Math.tanh((a - 0.8) / 0.18)); }
  }
  return trim(x);
}

/* ------------------------------------------------- Niethammer (Sturmgewehr) */
// Der Niet: Schlag auf Blech, der die Waffe unverwechselbar macht. Je zwei verstimmte Töne scheppern, einer allein würde pfeifen.
function rivet(r, k) {
  const m = [];
  for (const [f, t, a] of [[655, 0.026, 0.5], [1090, 0.022, 0.7], [1610, 0.018, 0.9], [2390, 0.014, 1], [3310, 0.01, 0.8], [4530, 0.007, 0.5]]) m.push([f * k * range(r, 0.99, 1.0), t, a], [f * k * range(r, 1.018, 1.034), t * 0.8, a * 0.8]);
  return modal(0.14, m, { r });
}
function arShot(v) {
  const r = rng(1500 + v), k = [1, 1.03, 0.97, 0.98, 1.02][v], out = [buf(0.34), buf(0.34)];
  const shot = hot(eq(pair(`ar${v}`, { rate: [1, 1.1, 1.1, 0.98, 0.93][v] }), ['hp', 160], ['high', 2200, 0.7, 3], ['lp', 10500]), 1.7), src = head(mono(shot), 0.09);
  add(out, shot, 0);
  add(out, hot(eq(pair(`ar${(v + 2) % 5}`, { rate: 0.6 * k }), ['hp', 140], ['lp', 2600]), 2.2), -6, 0.0006); // ein zweiter Schuss, tief gespielt: der Bauch
  add(out, thump(0.17, r, 230 * k, 74 * k, 0.009, 0.023), -9, 0.0004);
  add(out, eq(play(`niet${v % 3}`, { rate: 0.82 * k }), ['hp', 700]), -6, 0.0012); // echter Verschluss schlägt auf Stahl
  add(out, rivet(r, k), -11, 0.0016);
  add(out, env(eq(play('luft', { from: 0.03 + v * 0.04, sec: 0.13, rate: 1.1 }), ['hp', 1800]), [[0, 0], [0.02, 1], [0.13, 0, 2]]), -21, 0.012); // Druckluft entweicht
  wall(out, r, src, 1.9, -16, -0.8, 5200);
  wall(out, r, src, 2.8, -16, 0.85, 4600);
  wall(out, r, src, 5.2, -17, -0.6, 3400);
  wall(out, r, src, 7.4, -19, 0.7, 2800);
  haze(out, r, 0.012, -18, 0.01, [[330, 0.05, -2], [800, 0.045, 0], [1900, 0.035, -1], [4200, 0.02, -5]]);
  return master(out, { k: 1.6, punch: 2.5, out: 0.12, level: -12, side: 0.75 });
}

/* ------------------------------------------------- Kutter (Pumpflinte) */
function shotgunShot(v) {
  // Jede Aufnahme läuft in dem Tempo, in dem sie am meisten nach Schrot und am wenigsten nach Holz klingt
  const r = rng(2500 + v), k = [0.92, 0.95, 0.9, 1][v], out = [buf(0.72), buf(0.72)];
  const shot = hot(ride(eq(pair(`sg${v}`, { rate: [0.8, 0.9, 1, 1][v] }), ['hp', 130], ['high', 2400, 0.7, 3], ['lp', 10500]), [[0.006, 0], [0.03, 3], [0.2, 6], [0.7, 11]]), 2), src = head(mono(shot), 0.15);
  add(out, shot, 0);
  add(out, hot(eq(play(`sgh${v % 3}`, { rate: k }), ['hp', 300], ['lp', 9500]), 2.5), -5, 0.0003); // was der Schütze selbst hört: rauer und länger
  add(out, hot(eq(pair(`sg${(v + 1) % 4}`, { rate: 0.6 * k, sec: 0.2, fade: 0.12 }), ['hp', 110], ['lp', 2000]), 2.2), -6, 0.0008); // ein zweiter Schuss, tief gespielt: der Bauch
  add(out, stack(0.32, [[thump(0.32, r, 200 * k, 60 * k, 0.018, 0.04, 1.8), 0, 0], [thump(0.32, r, 340 * k, 128 * k, 0.013, 0.026), -4, 0]]), -9, 0.0006);
  wall(out, r, src, 2.1, -13, -0.8, 5000);
  wall(out, r, src, 3.1, -14, 0.85, 4400);
  wall(out, r, src, 6.4, -15, -0.6, 3200);
  wall(out, r, src, 9.2, -16, 0.7, 2600);
  haze(out, r, 0.02, -23, 0.02, [[190, 0.13, -2], [430, 0.12, 0], [1000, 0.1, 0], [2300, 0.07, -1]]);
  return master(out, { k: 2.2, punch: 2.5, out: 0.3, level: -10.2, side: 0.75 });
}

/* ------------------------------------------------- Lotse (Scharfschütze) */
function sniperShot(v) {
  const r = rng(3500 + v), k = [0.92, 0.95, 0.9][v], out = [buf(1.42), buf(1.42)];
  const whip = hot(eq(play(`snh${v}`), ['hp', 900], ['high', 2600, 0.7, 6], ['lp', 11000]), 3); // Peitschenknall am Ohr des Schützen
  const shot = pair(`sn${v}`), body = hot(eq(shot.map((c) => head(c, 0.15)), ['hp', 130], ['peak', 800, 0.7, 3], ['high', 2500, 0.7, 3], ['lp', 9500]), 2), src = head(mono(body), 0.15);
  add(out, whip, 0);
  add(out, body, -3, 0.0012);
  add(out, hot(eq(pair(`sn${(v + 1) % 3}`, { rate: 0.5 * k, sec: 0.3, fade: 0.2 }), ['hp', 90], ['lp', 1700]), 2.4), -6, 0.0016); // ein zweiter Schuss, tief gespielt: der Druck
  add(out, stack(0.45, [[thump(0.45, r, 180 * k, 50 * k, 0.026, 0.06, 2), 0, 0], [thump(0.45, r, 350 * k, 110 * k, 0.014, 0.036), -3, 0]]), -8, 0.0014);
  // Das echte Rollen der Aufnahme: liegt dort 25 bis 50 dB unter dem Knall und kommt hier nach vorn
  add(out, ride(eq(shot, ['hp', 170], ['lp', 5200, 0.6]), [[0, -60], [0.1, -20], [0.16, 0], [0.5, 5], [1.4, 9]]), -11);
  wall(out, r, src, 2.4, -14, -0.85, 4200);
  wall(out, r, src, 3.6, -15, 0.8, 3600);
  wall(out, r, src, 9, -16, 0.6, 2600);
  // Die Containerstapel gegenüber antworten, dann noch einmal weiter weg
  slap(out, r, src, range(r, 0.19, 0.205), -14, -0.75, 3200, 0.05);
  slap(out, r, src, range(r, 0.32, 0.34), -17, 0.8, 2400, 0.09);
  slap(out, r, src, range(r, 0.53, 0.56), -22, -0.2, 1600, 0.16);
  haze(out, r, 0.08, -17, 0.05, [[150, 0.3, -3], [320, 0.29, 0], [680, 0.24, 0], [1450, 0.16, -2]]);
  return master(out, { k: 2, punch: 3, out: 0.5, level: -9.8 });
}

/* ------------------------------------------------- Silvester (Raketenwerfer) */
// Der Plopp: Die Luft im Rohr wird frei, während die Rakete hinausrutscht, deshalb steigt der Ton. Ungerade Obertöne, weil es unten zu ist.
function plopp(sec, r, k) {
  const o = buf(sec);
  for (let i = 0, p = 0; i < o.length; i++) {
    const t = i / SR; p += k * (135 + 210 * Math.min(1, t / 0.045) ** 1.5) / SR;
    o[i] = (Math.sin(TAU * p) + 0.35 * Math.sin(3 * TAU * p) * Math.exp(-t / 0.012) + 0.2 * Math.sin(5 * TAU * p) * Math.exp(-t / 0.007)) * Math.min(1, t / 0.0006) * Math.exp(-t / 0.024);
  }
  return o;
}
function rocketShot(v) {
  const r = rng(4500 + v), k = [1, 0.92, 1.08][v], sec = 0.95, out = [buf(sec), buf(sec)];
  const lift = hot(eq(play(`rohr${v}`, { rate: [1, 1.1, 1.15][v] }), ['hp', 90], ['lp', 3800]), 1.6), src = head(lift, 0.16);
  add(out, lift, 0);
  add(out, plopp(0.2, r, k), 0, 0.0004);
  add(out, thump(0.3, r, 170 * k, 64 * k, 0.02, 0.036), -7, 0.0006);
  // Zündschnur zischt auf, die Rakete zieht pfeifend weg: erst nah und hell, dann immer dumpfer. Geht das Zischen schneller auf, klingt es nach Ohrfeige.
  const go = [buf(sec), buf(sec)];
  add(go, eq(play('schnur', { from: 0.1, rate: 0.9, fade: 0.3 }), ['hp', 700]), 0, 0, -0.8);
  add(go, eq(play('luft', { rate: (t) => 0.9 - 0.4 * t, sec: 0.9 }), ['hp', 600]), -2, 0, 0.8);
  add(go, eq(play('schub', { from: 0.1, rate: 0.8, sec: 0.9 }), ['hp', 300]), -4, 0, 0.5);
  add(go, play('pfiff', { from: 0.1, rate: 1.1 * k, sec: 0.8 }), -1);
  for (const c of go) env(svf(c, 'lp', (t) => 1500 + 9000 * Math.exp(-t / 0.35), 0.7), [[0, 0.3], [0.1, 1], [0.3, 0.7], [0.93, 0, 1.8]]);
  add(out, go, -4);
  wall(out, r, src, 2.1, -13, -0.8, 4200);
  wall(out, r, src, 3.0, -14, 0.85, 3800);
  wall(out, r, src, 6.1, -15, 0.6, 2600);
  haze(out, r, 0.02, -24, 0.02, [[220, 0.1, -2], [500, 0.09, 0], [1200, 0.07, -1]]);
  return master(out, { k: 1.4, punch: 1.5, out: 0.2, level: -10.6 });
}
function rocketFly() {
  // Dampfstrahl, Zündschnur und Funken, dazu ein leises, hauchiges Pfeifen. Ein reiner Ton klänge nach Zahnarzt.
  const r = rng(451), T = 1.4, ring = (x, cross) => norm(loopable(x, cross)), o = ring(eq(play('schub', { rate: 0.8, sec: T }), ['hp', 350], ['lp', 6500, 0.6]), 0.2);
  const more = [[eq(noise(T, r), ['bp', 1500, 16], ['bp', 1500, 16]), 0.4], [eq(play('regen', { from: 0.1, sec: T }), ['hp', 700], ['lp', 8000]), 0.35], [eq(noise(T, r), ['bp', 520, 0.7]), 0.2]];
  for (const [x, g] of more) mix(o, ring(x, 0.2), g);
  const spit = ring(eq(play('schnur', { from: 0.16, sec: 0.7 }), ['hp', 500], ['lp', 7500]), 0.1);
  for (let i = 0; i < o.length; i++) o[i] += 0.35 * spit[i % spit.length];
  return norm(hot(o, 1.2), 0.95);
}

/* ------------------------------------------------- Explosion mit Feuerwerk */
function boomShot(v) {
  const r = rng(5500 + v), k = [1, 0.94, 1.05][v], sec = 1.6, out = [buf(sec), buf(sec)], q = [3, 0, 1][v];
  // Schrotschuss in halbem Tempo gibt den Druck aus der Nähe, die Feuerwerksbombe den Charakter
  const near = hot(ride(eq(pair(`sg${q}`, { rate: 0.5 * k, sec: 0.6, fade: 0.3 }), ['hp', 85], ['high', 1800, 0.7, 3], ['lp', 7500]), [[0.02, 0], [0.1, 6], [0.6, 8]]), 2), src = head(mono(near), 0.25);
  add(out, near, 0);
  add(out, pair(`sg${q}`, { rate: 0.95 * k, sec: 0.12, fade: 0.06 }), -3);
  add(out, ride(hot(eq(play(`bumm${v}`, { rate: 0.88 * k, sec: 1.5 }), ['hp', 90], ['high', 1500, 0.7, 4], ['lp', 9000]), 2.2), [[0.3, 0], [0.5, v === 2 ? -5 : 0], [1.5, 0]]), -2, 0.0002);
  add(out, stack(0.6, [[thump(0.6, r, 125 * k, 42 * k, 0.06, 0.1, 2.2), 0, 0], [thump(0.6, r, 300 * k, 74 * k, 0.026, 0.045), 0, 0]]), -5, 0.0008);
  wall(out, r, src, 3.4, -12, 0.8, 3600);
  wall(out, r, src, 5.6, -13, -0.8, 3000);
  slap(out, r, src, 0.13, -13, 0.6, 1900, 0.05);
  slap(out, r, src, 0.26, -16, -0.7, 1400, 0.08);
  // Dann regnet es Funken, rechts dasselbe Stück um eine halbe Sekunde versetzt
  const F = [buf(sec), buf(sec)], rain = play(v === 1 ? 'regen' : 'knister0', { rate: [0.95, 1, 1.12][v], sec: 1.45 }), half = len(0.5);
  mix(F[0], rain, 1, 0.06); mix(F[1], rain.subarray(half), 1, 0.09); mix(F[1], rain.subarray(0, half), 1, 0.09 + (rain.length - half) / SR);
  add(F, play('knister1', { rate: [0.95, 0.8, 1.12][v] }), [-1, -4, -1][v], [0.3, 0.2, 0.12][v]);
  ride(F, [[0, -4], [0.15, 0], [0.7, 0], [1.6, -13]]);
  add(out, F, v === 1 ? -9 : -6);
  haze(out, r, 0.03, -21, 0.05, [[210, 0.23, 0], [450, 0.18, 0], [950, 0.12, -1], [2000, 0.065, -4]]);
  return master(out, { k: 2, punch: 2.8, out: 0.5, level: [-8.6, -8.6, -9.5][v] });
}

/* ------------------------------------------------- Aus der Ferne */
// Ein Schall kommt über viele Umwege an: verschmiert über spread Sekunden, schwillt schnell an und verebbt
function arrive(out, x, r, at, spread, g, n = 12) {
  for (let i = 0; i < n; i++) { const q = (i + r()) / n; mix(out, x, db(g) * (r() < 0.3 ? -1 : 1) * range(r, 0.6, 1) * Math.sin(Math.PI * Math.sqrt(q)) / Math.sqrt(n / 3), at + (i ? q * spread : 0)); }
}
// 60 m zwischen Containern: Die Fernaufnahme verliert noch mehr Höhen, dazu antworten die Stapel. echo = [[Sekunden, Pegel in dB, Tiefpass], ...]
function far(x, r, { sec, lp, hp, tail, echo }) {
  const c = ride(eq(x, ['hp', hp], ['lp', lp, 0.6], ['lp', lp * 1.8]), tail), o = buf(sec);
  add(o, c, 0);
  const late = head(c, 0.12), p = peak(late);
  for (const [t, g, f] of echo) arrive(o, filter(late.slice(), 'lp', f), r, t * range(r, 0.94, 1.06), 0.022 + t * 0.06, g - 20 * Math.log10(p));
  return o;
}
const arFar = (v) => master(far(play(`arf${v}`, { rate: [1, 0.97, 1.02][v] }), rng(6000 + v), {
  sec: 0.6, lp: 3600, hp: 110, tail: [[0.03, 0], [0.12, 9], [0.6, 11]], echo: [[0.031, -7, 2600], [0.066, -11, 2000], [0.125, -15, 1500], [0.2, -20, 1000]],
}), { k: 1.8, out: 0.25, level: -10 });
const shotgunFar = (v) => master(far(play(`sgf${v}`, { rate: [0.95, 0.92][v] }), rng(6500 + v), {
  sec: 1, lp: 3400, hp: 80, tail: [[0.03, 0], [0.12, 0], [1, -4]], echo: [[0.041, -8, 2000], [0.088, -11, 1500], [0.16, -14, 1000]],
}), { k: 1.4, out: 0.4, level: -7.5 });
const sniperFar = (v) => master(far(play(`snf${v}`, { rate: 0.96 }), rng(7000 + v), {
  sec: 1.75, lp: 3400, hp: 70, tail: [[0.03, 0], [0.1, 0], [1.6, -3]], echo: [[0.05, -8, 1800], [0.19, -8, 1500], [0.34, -12, 1000], [0.6, -17, 700]],
}), { k: 1.7, out: 0.7, level: -6.7 });
function rocketFar(v) {
  const r = rng(7500 + v), o = far(play(`rohr${v * 2}`, { rate: 0.95, from: v ? 0 : 0.0022 }), r, {
    sec: 0.95, lp: 2600, hp: 90, tail: [[0, 0], [0.4, 0]], echo: [[0.04, -6, 1500], [0.09, -9, 1100], [0.17, -14, 800]],
  });
  haze([o], r, 0, -14, 0.03, [[170, 0.13, -2], [380, 0.11, 0], [850, 0.08, -2]]);
  // Zischen und Pfeifen ziehen davon
  const go = eq(add(add(buf(0.8), play('pfiff', { from: 0.1, rate: 1.1, sec: 0.8 }), 0), play('luft', { sec: 0.8 }), -3), ['lp', 3200]);
  add(o, env(go, [[0, 0], [0.12, 1], [0.3, 0.7], [0.8, 0, 1.6]]), -15, 0.03);
  return master(o, { k: 1.4, out: 0.35, level: -8.5 });
}
function boomFar(v) {
  const r = rng(8000 + v), sec = 2.2, o = far(play(`bumm${v ? 2 : 1}`, { rate: 0.82, from: v ? 0 : 0.0012 }), r, {
    sec, lp: 1900, hp: 62, tail: v ? [[0.05, 0], [0.3, 3], [0.55, -7], [0.8, 3], [2, 6]] : [[0.05, 0], [0.3, 4], [2, 6]], echo: [[0.07, -5, 1000], [0.16, -6, 850], [0.31, -9, 650], [0.52, -13, 520], [0.83, -18, 420]],
  });
  add(o, thump(0.6, r, 110, 46, 0.05, 0.12), -4, 0.002);
  haze([o], r, 0, -14, 0.06, [[105, 0.42, -3], [230, 0.38, 0], [480, 0.28, 0], [950, 0.17, -4]]);
  add(o, eq(play(v ? 'regen' : 'knister0', { rate: 0.85 }), ['hp', 600], ['lp', 3000]), -13, 0.16);
  return master(o, { k: 1.7, out: 0.8, level: -6 });
}

export const GUNS = {
  'ar.shot': { n: 5, gain: 0.92, make: arShot },
  'shotgun.shot': { n: 4, gain: 0.95, make: shotgunShot },
  'sniper.shot': { n: 3, gain: 1.06, make: sniperShot },
  'rocket.shot': { n: 3, gain: 0.62, make: rocketShot },
  'ar.far': { n: 3, gain: 0.85, make: arFar },
  'shotgun.far': { n: 2, gain: 0.89, make: shotgunFar },
  'sniper.far': { n: 3, gain: 1.09, make: sniperFar },
  'rocket.far': { n: 2, gain: 0.78, make: rocketFar },
  'boom': { n: 3, gain: 1, make: boomShot },
  'boom.far': { n: 2, gain: 0.95, make: boomFar },
  'rocket.fly': { n: 1, gain: 0.2, loop: true, make: rocketFly },
};
