// Atmosphäre im Containerhafen: Wasser an der Kaimauer, Seewind, ein Diesel weit draußen, Möwen, Schiffshorn, arbeitende Leinen und Bleche.
// Nichts davon hat viel Höhen (es soll Schritte nicht verdecken), deshalb rechnet hier fast alles im Zeitraffer: k-mal so schnell und so hoch,
// am Ende mit pitch(x, 1 / k) auf normales Tempo gezogen. Zeiten stehen darum geteilt durch k, Frequenzen mal k da.
import { SR, rng, range, len, buf, noise, perc, filter, svf, mix, reverb, modal, norm, trim, pitch, widen } from './dsp.js';

const TAU = Math.PI * 2, clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const side = (p) => { const a = (clamp(p, -1, 1) + 1) * Math.PI / 4; return [Math.cos(a), Math.sin(a)]; };
const place = (out, x, g, at, p) => side(p).forEach((s, c) => mix(out[c], x, g * s, at));

// Stimme aus H Obertönen: freq(t) = Grundton, amp(h, f, t) = Stärke des h-ten Tons, beide alle 32 Samples neu, t in echten Sekunden.
// sin(h·x) kommt aus der Rekursion 2cos(x)·sin(hx) - sin((h-1)x), das spart fast alle Sinusaufrufe.
function voice(sec, k, H, freq, amp) {
  const o = buf(sec / k), S = 32, a = new Float64Array(H + 1), d = new Float64Array(H + 1);
  let p = 0, f = freq(0);
  for (let h = 1; h <= H; h++) a[h] = amp(h, h * f, 0);
  for (let i = 0; i < o.length; i += S) {
    const t = (i + S) * k / SR, g = freq(t), df = (g - f) / S;
    for (let h = 1; h <= H; h++) d[h] = (amp(h, h * g, t) - a[h]) / S;
    for (let j = i, m = Math.min(i + S, o.length); j < m; j++) {
      p += TAU * f * k / SR; f += df;
      const c = 2 * Math.cos(p);
      let s0 = 0, s = Math.sin(p), y = 0;
      for (let h = 1; h <= H; h++) { a[h] += d[h]; y += s * a[h]; const n = c * s - s0; s0 = s; s = n; }
      o[j] = y;
    }
    p %= TAU; f = g;
  }
  return o;
}

/* ---------------------------------------------------------- Dauerschleife */
// Im Kreis gerechnet statt überblendet: Rauschen, Kurven und Ereignisse laufen über das Ende in den Anfang hinein.
// So gibt es gar keine Naht, auch nicht im Brummen (eine Überblendung löscht Töne kurz aus).
const LOOP = 14, PRE = 0.8;

// Luftblase im Wasser: ein Ton, der schnell verklingt und dabei steigt. Kleine klingen höher und kürzer (Minnaert, van den Doel)
function bubble(f, rise, k) {
  const R = 3 / f, d = 0.13 / R + 0.0072 * R ** -1.5, o = buf(6 / d / k);
  let p = 0;
  for (let i = 0; i < o.length; i++) { const t = i * k / SR; p += f * (1 + rise * d * t) * k / SR; o[i] = Math.sin(TAU * p) * Math.exp(-d * t) * Math.min(1, t * f); }
  return o;
}

function harbour() {
  const r = rng(411), K = 2, F = 4, near = [0, 1].map(() => buf((LOOP + PRE) / K)), far = [0, 1].map(() => buf((LOOP + PRE) / F));   // near = Blasen, far = alles Dumpfe
  // Ereignis in den Kreis legen: was über das Ende ragt, geht am Anfang weiter
  const ring = (out, x, g, at, p, k) => { const t = (at + PRE) / k; place(out, x, g, t, p); if (len(t) + x.length > out[0].length) place(out, x, g, t - LOOP / k, p); };
  // Kurven hängen am Ort in der Schleife (0..1). drift = n zufällige Stützstellen im Kreis, weich verbunden
  const spot = (t) => ((t * F - PRE) / LOOP + 1) % 1;
  const drift = (n, lo, hi, q = r) => { const v = Array.from({ length: n }, () => range(q, lo, hi)); return (u) => { const i = Math.floor(u * n), x = u * n - i; return v[i % n] + (v[(i + 1) % n] - v[i % n]) * x * x * (3 - 2 * x); }; };
  // Rauschband mit wandernder Tonhöhe und Lautstärke. Der Vorlauf ist das eigene Ende: Filter schwingen dort ein, danach ist alles streng periodisch
  const band = (hz, q, vol) => {
    const x = noise((LOOP + PRE) / F, r); x.copyWithin(0, len(LOOP / F));
    svf(x, 'bp', (t) => hz(spot(t)) * F, q);
    for (let i = 0, a = vol(spot(0)); i < x.length; i += 32) { const c = vol(spot((i + 32) / SR)), d = (c - a) / 32; for (let j = Math.min(32, x.length - i) - 1; j >= 0; j--) x[i + j] *= a + d * j; a = c; }
    return x;
  };

  // Kleine Wellen an der Mauer. Alle ähnlich stark, damit man keine wiedererkennt
  const gaps = Array.from({ length: 15 }, () => range(r, 0.5, 1.6)), all = gaps.reduce((a, b) => a + b);
  let at = 0;
  const waves = gaps.map((g) => { const p = range(r, -0.9, 0.9), w = { t: at, p, s: side(p), g: range(r, 0.75, 1), up: range(r, 0.18, 0.4), down: range(r, 0.28, 0.6) }; at += g * LOOP / all; return w; });
  const swell = [0, 1].map((c) => {
    const table = Float32Array.from({ length: 4096 }, (_, i) => waves.reduce((sum, w) => {
      const t = (i / 4096 * LOOP - w.t + LOOP) % LOOP;
      return sum + w.g * w.s[c] * (t < w.up ? Math.sin(t / w.up * Math.PI / 2) ** 2 : Math.exp((w.up - t) / w.down));
    }, 0));
    return (u) => table[Math.floor(u * 4096)];
  });
  // Wasser und Wind sind links und rechts eigenes Rauschen, ein Fünftel geht zur anderen Seite: breit, aber in Mono nichts weg
  for (const c of [0, 1]) for (const [x, lp, g] of [
    [band((u) => 240 + 280 * swell[c](u), 0.8, (u) => 0.3 + 0.7 * swell[c](u)), 900, 0.45],   // Schwappen
    [band(drift(9, 480, 1000), 1.6, drift(7, 0.2, 1)), 1200, 0.12],                          // Wind um die Container
    [band(drift(6, 70, 190), 0.7, drift(5, 0.5, 1)), 380, 0.45],                              // Wind über dem Wasser
  ]) { filter(x, 'lp', lp * F, 0.6); mix(far[c], x, g); mix(far[1 - c], x, g * 0.2); }

  // Plätschern und Gluckern: Blasen, die meisten kurz nach einer Welle. Je kleiner, desto häufiger und leiser
  const drops = Array.from({ length: 64 }, (_, i) => bubble(250 * 2 ** (i / 16), 0.02 + 0.33 * r() ** 2, K));
  for (let k = 0; k < 4500; k++) {
    const w = r() < 0.75 ? waves[Math.floor(r() * waves.length)] : null, oct = Math.log2(1 + r() * 15);
    const t = (w ? w.t + w.up * 0.5 - Math.log(1 - r() * 0.98) * 0.3 : r() * LOOP) % LOOP, p = w ? w.p + range(r, -0.4, 0.4) : range(r, -1, 1);
    ring(near, drops[Math.floor(oct * 16)], 0.27 * r() ** 1.3 * 2 ** (-0.6 * oct) * Math.min(1, 0.5 + 0.5 * oct), t, p, K);
  }

  // Glucksen in den Fugen der Mauer: ein paar große Blasen kurz hintereinander, meist jede etwas höher
  for (const w of waves) if (r() < 0.75) {
    let n = range(r, 2, 6), i = range(r, 3, 18), step = range(r, -1.5, 2.5), t = w.t + w.up + range(r, 0, 0.4);
    for (; n > 0; n--) { ring(near, drops[Math.max(0, Math.floor(i))], range(r, 0.08, 0.2), t % LOOP, w.p, K); i += step + range(r, -1, 1); t += range(r, 0.06, 0.15); }
  }

  // Schiffsdiesel weit draußen: 48 Zündungen pro Sekunde, jeder Zylinder etwas anders. Der zweite läuft eine Spur schneller, das schwebt
  const m = rng(3);   // eigene Würfel für Diesel und Hof, so lassen sie sich einzeln stimmen
  for (const [n, f, p, g] of [[672, 98, -0.3, 0.2], [675, 128, 0.35, 0.16]]) {
    const thump = modal(0.06 / F, [[f * F, 0.009 / F, 1], [f * 1.9 * F, 0.006 / F, 0.7], [f * 3.1 * F, 0.004 / F, 0.5]]), cyl = Array.from({ length: 8 }, () => range(m, 0.4, 1)), dist = drift(6, 0.45, 1, m);
    for (let k = 0; k < n; k++) { const u = (k + range(m, 0, 0.06)) / n; ring(far, thump, g * cyl[k % 8] * range(m, 0.85, 1) * dist(u), u * LOOP, p, F); }
  }
  // Verladen am anderen Ufer: Container setzt auf, drei Ecken nacheinander. Rauschen durch Blechresonanzen, nur der Nachhall kommt an.
  // Oben wenig Güte und Pegel: sonst singt ein einzelner Schlag heraus, und den erkennt man bei jedem Durchlauf wieder
  const yard = buf(LOOP / F), h = rng(17);
  for (let t = 0.8; t < LOOP - 0.8; t += range(h, 1.5, 3)) {
    const hit = perc(noise(0.5 / F, h), 0.05 / F, { a: 0.004 / F }), size = range(h, 0.85, 1.2), x = buf(0.5 / F);
    for (const [f, q, a] of [[140, 5, 0.8], [265, 12, 0.7], [420, 13, 0.8], [655, 14, 0.9], [930, 13, 0.6], [1310, 11, 0.22]]) mix(x, filter(hit.slice(), 'bp', f * size * range(h, 0.94, 1.06) * F, q), a);
    for (let k = 0, u = t; k < 3; k++, u += range(h, 0.07, 0.24)) mix(yard, x, range(h, 0.4, 1), u / F);
  }
  reverb(yard, { t60: 3 / F, sec: (LOOP + 4) / F, size: 1.4 / F, damp: 0.3, pre: 0.03 / F }).forEach((x, c) => { for (const o of [0, LOOP]) mix(far[c], x, 1.6, (PRE - o) / F); });

  near.forEach((x) => x.copyWithin(0, len(LOOP / K))); far.forEach((x) => x.copyWithin(0, len(LOOP / F)));   // Vorlauf = Ende, jetzt mit allen Ereignissen

  // Ganz tief und ganz hoch raus: dort liegen Explosionen und Schritte. Schnitt mitten in den Vorlauf, damit beim Ziehen kein Rand stört
  const cut = len(PRE * 0.75);
  return norm(near.map((x, c) => filter(filter(mix(x, pitch(far[c], K / F)), 'hp', 38 * K), 'lp', 5200 * K, 0.6)), 0.95).map((x) => pitch(x, 1 / K).slice(cut, cut + len(LOOP)));
}

/* ------------------------------------------------------------------ Möwen */
// Ein Ruf: die Stimme steigt schnell, fällt lang und knickt am Ende weg. Der Schnabel färbt sie (Formanten rutschen beim Schließen nach unten),
// Rauheit um 80 Hz (ein Sechzehntel der Tonhöhe), halbe Töne vom Überschlagen und etwas Atem machen aus dem Ton ein Tier.
// sea = Umweg über die Wasserfläche in Sekunden: wandernde Auslöschungen, wie man sie draußen auf Entfernung hört
function cry(r, k, sea, hz, dur, { up = 0.055, from = 0.68, to = 0.7, rasp = 0.35, crack = 0.12, open = 1 } = {}) {
  const fall = (t) => clamp((t - up) / (dur - up), 0, 1), near = (f, c, w) => 1 / (1 + ((f - c) / w) ** 2), bend = range(r, 1.1, 1.6), top = up + range(r, 0.02, 0.05);
  let j = 0, q = r(), wind = 0, rough = 0;
  const freq = (t) => {
    const u = fall(t), f = hz * (t < up ? from + (1 - from) * Math.sin(t / up * Math.PI / 2) : 1 - (1 - to) * (0.7 * u ** bend + 0.3 * u ** 6));
    j += (r() * 2 - 1 - j) * 0.3; wind += (r() * 2 - 1 - wind) * 0.02; q += f / 16 * (1 + 0.5 * j) * 32 * k / SR;
    rough = (1 - rasp * (0.5 + 0.5 * Math.sin(TAU * q))) * (1 + 4 * wind);
    return f / 2 * (1 + 0.012 * j + 0.2 * wind);
  };
  const env = (t) => (t < top ? Math.sin(t / top * Math.PI / 2) ** 1.4 : Math.cos(clamp((t - top) / (dur - top), 0, 1) ** 1.6 * Math.PI / 2));
  // Grundton ist die halbe Tonhöhe: gerade Obertöne sind die Stimme, ungerade das Überschlagen
  const amp = (h, f, t) => {
    const e = env(t), m = 0.15 + 0.85 * Math.sin(Math.min(1, 0.3 + fall(t) * 0.85) * Math.PI);
    return (h % 2 ? crack * e * Math.max(0, 1 + 12 * wind) : 1) * e * rough * (near(f, 1000 + 550 * m, 520) + open * (1.7 * near(f, 1900 + 1400 * m, 700) + 0.5 * near(f, 5200, 1100))) * Math.sqrt(1000 / f * (1.36 + 1.2 * Math.cos(TAU * f * sea)));
  };
  const o = voice(dur + 0.02, k, 13, freq, amp), breath = svf(noise((dur + 0.02) / k, r), 'bp', 2700 * k, 1.4);
  for (let i = 0; i < o.length; i++) o[i] += breath[i] * 0.3 * env(i * k / SR);
  return o;
}
// [Zeit, Tonhöhe an der Spitze, Länge, Stärke, Formwerte]
const MEW = { up: 0.17, from: 0.74, to: 0.86, rasp: 0.18, crack: 0.05, open: 0.5 }, KYOW = { to: 0.58 }, FAR = { to: 0.62, open: 0.5 }, KEK = { up: 0.04, from: 0.75, to: 0.75, rasp: 0.5, crack: 0.25 };
const CALLS = [
  // Trompetenruf: tief ansetzen, zwei lange, dann immer schneller und leiser
  [[0, 1080, 0.21, 0.4, { open: 0.6 }], [0.4, 1400, 0.5, 0.95, { to: 0.74 }], [1.06, 1390, 0.41, 1], [1.57, 1340, 0.27, 0.95], [1.92, 1310, 0.22, 0.85], [2.2, 1270, 0.2, 0.7], [2.46, 1220, 0.19, 0.5]],
  // drei träge Rufe im Vorbeifliegen, weit dahinter antwortet eine andere
  [[0, 1270, 0.37, 0.8, KYOW], [0.96, 1360, 0.43, 1, KYOW], [2.23, 1210, 0.35, 0.6, KYOW], [1.66, 1130, 0.3, 0.2, FAR], [2.02, 1090, 0.27, 0.16, FAR]],
  // ein kurzer Ruf, dann klagendes Miauen. Gehaltene Töne schaukeln sich im Hall auf, deshalb so viel leiser
  [[0, 1310, 0.33, 1, KYOW], [0.66, 1070, 0.7, 0.42, MEW], [1.62, 1150, 0.82, 0.5, MEW], [2.77, 1020, 0.55, 0.3, MEW]],
  // Keckern, dann zwei lange Rufe
  [[0, 960, 0.1, 0.6, KEK], [0.17, 1010, 0.1, 0.75, KEK], [0.33, 1000, 0.11, 0.8, KEK], [0.51, 970, 0.11, 0.65, KEK], [1.12, 1380, 0.46, 1, KYOW], [1.9, 1290, 0.37, 0.7, KYOW]],
];
function gull(v) {
  const K = 2, r = rng(v * 7 + 900), sec = (Math.max(...CALLS[v].map(([t, , d]) => t + d)) + 1.5) / K, dry = buf(sec);
  for (const [t, hz, d, g, o] of CALLS[v]) mix(dry, cry(r, K, 0.0024 + 0.0003 * t, hz * range(r, 0.98, 1.02), d, o), g, t / K);
  // Entfernung: Höhen weg, ein paar Rückwürfe von Containern und Halle, viel Nachhall
  filter(dry, 'lp', 3400 * K, 0.6);
  const wall = filter(dry.slice(), 'lp', 2000 * K), [hall] = reverb(dry, { t60: 2.2 / K, sec, size: 1.6 / K, damp: 0.35, pre: 0.04 / K, seed: v + 3 });
  for (const [t, g] of [[0.13, 0.32], [0.21, 0.26], [0.37, 0.18], [0.58, 0.12]]) mix(dry, wall, g, t / K);
  return pitch(norm(trim(mix(dry, hall, 0.7), 0.002), 0.95), 1 / K);
}

/* ------------------------------------------------------------ Schiffshorn */
// Zwei leicht verstimmte Hörner auf einem Schiff weit draußen: [Beginn, Länge] je Stoß
const HORNS = [{ hz: [74, 74.45], blow: [[0, 3.6]] }, { hz: [98, 98.6], blow: [[0, 1.1], [2.05, 2.1]] }];
function horn(v) {
  const K = 4, r = rng(v + 70), { hz, blow } = HORNS[v], end = blow.at(-1)[0] + blow.at(-1)[1], sec = (end + 6) / K;
  const [one, two] = hz.map((f0) => blow.reduce((x, [t0, d]) => {
    // Druck baut sich auf und fällt ab: Höhen kommen zuletzt, die Tonhöhe sackt am Ende weg. Jeder Oberton schwankt für sich, das macht der Weg übers Wasser
    const e = (t) => (1 - Math.exp(-(t + 0.01) / 0.26)) * (t > d ? Math.exp((d - t) / 0.14) : 1), sway = Array.from({ length: 24 }, () => [range(r, 0.25, 1.1), r() * TAU]);
    return mix(x, voice(d + 1, K, Math.floor(1500 / f0), (t) => f0 * (1 - 0.03 * Math.exp(-t / 0.15) - (t > d ? 0.05 * (1 - Math.exp((d - t) / 0.2)) : 0)),
      (h, f, t) => (f / 260) ** 0.8 / (1 + (f / 330) ** 3.4) * e(t) ** (1 + 0.16 * h) * (1 + 0.3 * Math.sin(TAU * sway[h][0] * t + sway[h][1]))), 1, t0 / K);
  }, buf(sec)));
  // Das zweite Horn mit verdrehten Phasen: sonst fallen alle Obertöne im selben Moment zusammen und es pumpt
  const dry = mix(widen(two, 1.4, 12)[0], one), out = dry.slice(), shore = buf(sec);
  // Echo vom anderen Ufer: jede Rückkehr dumpfer, im Nachhall verschmiert statt als saubere Kopie
  for (const [t, g, f] of [[0.9, 0.5, 700], [1.7, 0.36, 520], [2.7, 0.24, 400]]) { const y = filter(dry, 'lp', f * K); mix(shore, y, g, t / K); mix(out, y, g * 0.5, t / K); }
  mix(out, reverb(mix(shore, dry, 0.5), { t60: 4.5 / K, sec, size: 2 / K, damp: 0.35, pre: 0.08 / K })[0], 1);
  return pitch(norm(trim(out, 0.002), 0.95), 1 / K);
}

/* ------------------------------------------------- Leinen und Blech */
// Ruckgleiten: haften, losreißen, wieder haften. Erst die unregelmäßige Folge der Rucke, dann der Körper, den sie anregen.
// go = Schübe [Beginn, Länge, Rucke/s am Anfang, in der Mitte, am Ende, Stärke], knock = einzelne Schläge [Zeit, Stärke],
// wild = wie ungleichmäßig, pull = so weit ziehen sich die Resonanzen unter Spannung hoch, modes = [Hz, Güte, Lautstärke]
const CREAKS = [
  // Festmacherleine am Poller: setzt an, zieht durch, lässt nach
  { sec: 1.35, go: [[0, 0.34, 15, 36, 24, 0.45], [0.43, 0.9, 25, 66, 17, 1]], wild: 0.16, pull: 0.18, modes: [[235, 5, 1], [410, 7, 0.9], [730, 8, 0.8], [1180, 9, 0.7], [1900, 8, 0.5], [2900, 7, 0.35]] },
  // dieselbe Leine, kürzer und heller, mit einem Nachruck
  { sec: 0.95, go: [[0, 0.52, 92, 64, 33, 1], [0.62, 0.3, 40, 30, 15, 0.5]], wild: 0.12, pull: 0.3, modes: [[290, 6, 0.7], [520, 8, 0.9], [910, 10, 0.9], [1480, 11, 0.7], [2350, 9, 0.45], [3300, 8, 0.25]] },
  // Containerwand in der Sonne: springt mit einem Plopp um und schabt sich zurecht
  { sec: 1.2, go: [[0.24, 0.24, 13, 22, 34, 0.45], [0.58, 0.5, 20, 46, 70, 0.8]], knock: [[0, 2.2], [0.1, 1.1], [1.17, 1]], wild: 0.3, pull: 0.03, modes: [[92, 9, 1.1], [168, 16, 1], [287, 24, 0.8], [471, 30, 0.7], [806, 34, 0.7], [1330, 36, 0.6], [2140, 30, 0.45], [3150, 26, 0.3]] },
];
function creak(v) {
  const { sec, go, knock = [], wild, pull, modes } = CREAKS[v], r = rng(v + 40), x = buf(sec + 0.3), dry = buf(sec + 0.3);
  const slip = (t, a) => { const w = Math.round(range(r, 14, 44)), i0 = Math.max(0, len(t) - 1); for (let i = 0; i < w && i0 + i < x.length; i++) x[i0 + i] += a * Math.sin(i / w * Math.PI) ** 2 * range(r, 0.6, 1.1); };
  for (const [t, a] of knock) slip(t, a);
  for (const [t0, d, r0, r1, r2, g] of go) for (let t = 0, slow = 0; t < d;) {
    // Je länger es haftet, desto kräftiger der Ruck. Manchmal reißt es erst beim übernächsten Mal
    const q = t / d * 2, rate = q < 1 ? r0 + (r1 - r0) * q : r1 + (r2 - r1) * (q - 1);
    slow += (r() * 2 - 1 - slow) * 0.35;
    const gap = (1 + wild * (2 * slow + r() - 0.5)) * (r() < 0.07 ? 2 : 1) / rate;
    slip(t0 + t, g * (gap * 40) ** 0.7 * (0.2 + 0.8 * Math.sin((t / d) ** 0.7 * Math.PI)) * range(r, 0.6, 1));
    t += gap;
  }
  for (const [f, q, a] of modes) mix(dry, svf(x.slice(), 'bp', (t) => f * (1 + pull * Math.sin(clamp(t / sec, 0, 1) ** 0.8 * Math.PI)), q), a);
  const out = mix(buf(sec + 0.9), reverb(dry, { t60: 0.8, sec: sec + 0.9, damp: 0.5 })[0], 0.35);
  for (const [t, g] of [[0, 1], [0.023, 0.3], [0.041, 0.24]]) mix(out, dry, g, t);
  return norm(trim(out, 0.002), 0.95);
}

// Nur die Schleife ist Stereo, der Rest kommt von einem Ort und wird beim Abspielen geortet
// Horn und Möwen sind so leise, weil der Hall im Spiel gehaltene Töne noch einmal um einige dB anhebt
export const AMBIENT = {
  'amb.harbour': { n: 1, gain: 0.08, loop: true, make: harbour },
  'amb.gull': { n: 4, gain: 0.08, make: gull },
  'amb.horn': { n: 2, gain: 0.08, make: horn },
  'amb.creak': { n: 3, gain: 0.11, make: creak },
};
