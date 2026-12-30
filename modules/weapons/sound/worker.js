// Rechnet die Rezepte aus, damit das Spiel dabei nicht ruckelt. Läuft als Modul-Worker.
// Geht das nicht, holt sich index.js hier list() und render() und rechnet in Häppchen selbst.
import { SOUNDS } from './list.js';
import { rng, range, buf, noise, modal, each, filter, svf, mix, fade } from './dsp.js';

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

export const list = () => Object.entries(SOUNDS).map(([name, s]) => ({ name, n: s.n ?? 1, gain: s.gain ?? 0.5, loop: !!s.loop }));

export function render(name, v) {
  const x = name === '#hall' ? harbour() : SOUNDS[name].make(v);
  // Kopien, denn ein Rezept darf sich Zwischenstände merken. Ein ungültiger Wert würde Filter und Kompressor für immer stumm machen.
  return (Array.isArray(x) ? x : [x]).map((c) => { const o = new Float32Array(c); for (let i = 0; i < o.length; i++) if (!Number.isFinite(o[i])) o[i] = 0; return o; });
}

if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
  onmessage = ({ data: [name, v] }) => {
    let ch = null;
    try { ch = render(name, v); } catch (e) { console.warn(`Klang ${name}#${v}:`, e?.message ?? e); }
    postMessage({ name, v, ch }, ch ? ch.map((c) => c.buffer) : []);
  };
  postMessage({ list: list() });
}
