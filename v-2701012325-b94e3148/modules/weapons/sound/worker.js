// Rechnet die Rezepte aus, damit das Spiel dabei nicht ruckelt. Läuft als Modul-Worker.
// Geht das nicht, holt sich index.js hier list() und render() und rechnet in Häppchen selbst.
import { SOUNDS, BUS, more } from './list.js';
import { SR, rng, range, len, buf, noise, modal, each, filter, svf, mix, fade } from './dsp.js';

// Hafenhall: erst einzelne Rückwürfe von Blechwänden, dann ein dichter Schweif, der seine Höhen verliert.
// Jede Wand klingt anders mit, sonst hätte der ganze Hafen einen Ton.
function harbour(sec = 1.3) {
  const r = rng(41), o = [buf(sec), buf(sec)], n = 34;
  for (let i = 0; i < n; i++) {
    const t = 0.007 + 0.3 * ((i + r() * 0.9) / n) ** 1.5, modes = Array.from({ length: 4 }, () => [230 * 18 ** r(), range(r, 0.002, 0.009), range(r, 0.05, 0.16)]);
    const wall = modal(0.05, modes, { r, strike: 0.0002 }), side = r() * 1.6 - 0.8, g = Math.exp(-t / 0.13) * range(r, 0.5, 1);
    wall[0] += r() < 0.5 ? -1 : 1;
    filter(wall, 'lp', 1500 + 9000 * Math.exp(-t / 0.12));
    for (const c of [0, 1]) mix(o[c], wall, g * (c ? 1 + side : 1 - side), t + r() * 0.004); // jedes Ohr etwas zu einer anderen Zeit, das macht den Raum weit
  }
  for (const c of [0, 1]) {
    const tail = svf(noise(sec, r), 'lp', (t) => 700 + 7500 * Math.exp(-t / 0.22));
    mix(o[c], each(tail, (v, t) => v * 0.15 * Math.min(1, t / 0.05) * 10 ** (-3 * t / 1.25)));
    fade(filter(o[c], 'hp', 140), 0, 0.25);
  }
  return o;
}

// Raumhall für eine Nachhallzeit: erst die einzelnen Rückwürfe eines Quaders (Spiegelquellen, dazwischen flattert es), dann ein dichter Schweif gleicher Stärke.
// Ein Raum mit Volumen V wirft je Sekunde immer gleich viel Kraft zurück, 4 PI c / V. Deshalb passen beide ohne Naht aneinander, und das Abklingen kommt erst
// zum Schluss darüber, in vier Bändern: Höhen sterben schneller. size = Maße in m, sonst Container (0,6 s), Gang (1,2 s) oder Halle (2,2 s) passend zur Zeit.
const LAST = [1.08, 1, 0.72, 0.42], CUT = [400, 1600, 5000]; // Nachhall je Band gegen das Mittelband, Grenzen in Hz
export function raum(t60, size = null) {
  const r = rng(Math.round(t60 * 100) + 7), u = Math.min(1.15, Math.max(0, Math.log(t60 / 0.6) / Math.log(2.2 / 0.6))), [W, H, D] = size ?? [2.4 * 5 ** u, 2.4 * 3 ** u, 11 * 3.4 ** u];
  const sec = Math.max(0.25, t60 * 0.92), n = len(sec), C = 343, V = W * H * D, near = Math.min(0.12, sec * 0.5), o = [buf(sec), buf(sec)];
  // Ohr etwas neben der Mitte, der Schuss einen Meter davor. In der Mitte fielen alle Rückwürfe zusammen, das wäre ein einziger Ton.
  // least: Der erste vom Boden wäre sonst so stark, dass vom Schweif, den man als Hall hört, kaum etwas übrig bliebe
  const ear = [W * 0.44, Math.min(1.6, H * 0.6), D * 0.41], src = [ear[0] + Math.min(0.35, W * 0.1), ear[1] - 0.25, ear[2] - Math.min(0.9, D * 0.1)], L = [W, H, D], direct = Math.hypot(...src.map((v, k) => v - ear[k])) / C;
  const least = 0.6 * Math.cbrt(V), far = (near + direct) * C, axis = L.map((l, k) => { const a = []; for (let i = -Math.ceil(far / l / 2) - 1; i <= far / l / 2 + 1; i++) for (const m of [1, -1]) a.push(2 * i * l + m * src[k] - ear[k]); return a; });
  for (const x of axis[0]) for (const y of axis[1]) for (const z of axis[2]) {
    const d = Math.hypot(x, y, z), t = d / C - direct;
    if (t < 0.0006 || t > near) continue;
    const fade = t < near * 0.5 ? 1 : Math.sqrt(2 - 2 * t / near), side = x / d; // zum Schluss übernimmt der Schweif
    for (const c of [0, 1]) { const s = c ? side : -side, p = (t + s * -0.0003 + 0.0003) * SR, i = Math.floor(p), f = p - i, g = fade / Math.max(d, least) * (1 + 0.45 * s); if (i + 1 < n) { o[c][i] += g * (1 - f); o[c][i + 1] += g * f; } }
  }
  const power = Math.sqrt(3 * 4 * Math.PI * C / V / SR); // 3: gleichverteiltes Rauschen von -1 bis 1 hat ein Drittel Leistung
  for (const x of o) for (let i = Math.floor(near * 0.5 * SR); i < n; i++) { const t = i / SR; x[i] += (r() * 2 - 1) * power * (t < near ? Math.sqrt(2 * t / near - 1) : 1); }
  const out = o.map((x) => {
    const sum = new Float32Array(n); let rest = x;
    for (let b = 0; b < 4; b++) {
      const low = b < 3 ? filter(rest.slice(), 'lp', CUT[b], 0.6) : rest, d = 10 ** (-3 / (LAST[b] * t60) / SR); let g = 1;
      for (let i = 0; i < n; i++) { sum[i] += low[i] * g; g *= d; }
      if (b < 3) { const next = rest === x ? x.slice() : rest; for (let i = 0; i < n; i++) next[i] -= low[i]; rest = next; }
    }
    if (u < 0.5) for (const [f, q, g] of PANEL) filter(sum, 'peak', f * (0.97 + 0.06 * r()), q, g * (1 - 2 * u)); // Blech scheppert mit
    filter(filter(sum, 'hp', 130), 'hp', 110); // sonst dröhnt es
    return fade(sum, 0, sec * 0.12);
  });
  // Energie 1 für alles, was klingt wie die Klänge des Spiels (gemessen liegt ihre Kraft zwischen 250 und 4000 Hz): Steht der Verstärker davor auf 1, ist der Hall so laut wie der Klang selbst
  const tone = (x) => { let e = 0; for (const v of filter(filter(x, 'hp', 250), 'lp', 4000, 0.6)) e += v * v; return e; }, unit = new Float32Array(2000); unit[0] = 1;
  const k = Math.sqrt(2 * tone(unit) / (tone(out[0].slice()) + tone(out[1].slice())));
  for (const x of out) for (let i = 0; i < n; i++) x[i] *= k;
  return out;
}
const PANEL = [[310, 9, 7], [540, 12, 6], [890, 14, 7], [1430, 16, 6], [2350, 18, 6], [3700, 16, 5]]; // Eigentöne einer Containerwand: Hz, Güte, dB

// Was die Klang-Maschine über ein Rezept wissen muss. lead = Sekunden vom Anfang bis zum Schlag, der auf das Bild passen soll
export const list = () => Object.entries(SOUNDS).map(([name, s]) => ({ name, n: s.n ?? 1, gain: s.gain ?? 0.5, loop: !!s.loop, lead: s.lead ?? 0, bus: BUS[name] }));
// Alles noch einmal, sobald auch Musik und Ansage geladen sind
export const later = () => more.then(list);

// '#raum:1.2' oder mit den Maßen des Kastens '#raum:2.4:5x3x30'
const room = (name) => { const [, t60, size] = name.split(':'); return [Math.min(8, Math.max(0.15, +t60 || 1.2)), size ? size.split('x').map((v) => Math.min(80, Math.max(1.5, +v || 4))) : null]; };
export function render(name, v) {
  const x = name === '#hall' ? harbour() : name.startsWith('#raum:') ? raum(...room(name)) : SOUNDS[name].make(v);
  // Kopien, denn ein Rezept darf sich Zwischenstände merken. Ein ungültiger Wert würde Filter und Kompressor für immer stumm machen.
  return (Array.isArray(x) ? x : [x]).map((c) => { const o = new Float32Array(c); for (let i = 0; i < o.length; i++) if (!Number.isFinite(o[i])) o[i] = 0; return o; });
}

if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
  const queue = [], next = new MessageChannel();
  let busy = false;
  next.port1.onmessage = async () => {
    if (!queue.length) { busy = false; return; }
    const [name, v] = queue.shift();
    let ch = null;
    if (name[0] !== '#' && !SOUNDS[name]) await more;
    try { ch = render(name, v); } catch (e) { console.warn(`Klang ${name}#${v}:`, e?.message ?? e); }
    postMessage({ name, v, ch }, ch ? ch.map((c) => c.buffer) : []);
    next.port2.postMessage(0); // nach jedem Klang kurz Luft holen, damit ein eiliger dazwischenkommt
  };
  // Entweder eine Liste [[Name, Variante], ...] oder ein Name, der als Nächstes gebraucht wird
  onmessage = ({ data }) => {
    if (typeof data === 'string') queue.sort((a, b) => (b[0] === data) - (a[0] === data)); else queue.push(...data);
    if (!busy) { busy = true; next.port2.postMessage(0); }
  };
  postMessage({ list: list() });
  later().then((l) => postMessage({ more: l }));
}
