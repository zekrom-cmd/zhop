// Mischt das Stück ohne Browser und viel schneller als in Echtzeit: node modules/music/tools/mixer.mjs <teil,teil> <stufe 0..4> <ziel.wav> [spur,spur]
// Beispiele: rollen,lied 4 /tmp/x.wav   oder nur einzelne Spuren: lied 4 /tmp/y.wav lead,skank   oder das Menü: kai,kai 4 /tmp/z.wav
// Übergänge, Pause und Zeitlupe kann nur studio.mjs, das nimmt die echte Maschine in Chrome.
import { slot, STEMS, PARTS, SLOT, DOOR } from '../score.js';
import { render } from '../clips.js';
import { wav } from './hear.mjs';
import { SR, duo, filter, db } from '../dsp.js';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const bank = new Map();
export const clip = (n) => { if (!bank.has(n)) { const { ch, rate } = render(n), k = SR / rate; bank.set(n, k === 1 ? ch : ch.map((c) => { const o = new Float32Array(Math.floor(c.length * k)); for (let i = 0; i < o.length; i++) { const p = i / k, j = Math.floor(p), u = p - j; o[i] = c[j] * (1 - u) + (c[j + 1] ?? 0) * u; } return o; })); } return bank.get(n); };
export function put(o, x, g, t, pan = 0) {
  const s = Math.round(t * SR), L = x[0], R = x[1] ?? x[0];
  for (let i = Math.max(0, -s); i < L.length && i + s < o[0].length; i++) { o[0][i + s] += L[i] * g * Math.min(1, 1 - pan); o[1][i + s] += R[i] * g * Math.min(1, 1 + pan); }
}
export function song(parts, level, { only = null, door = true, slots = null } = {}) {
  let n = 0; const total = parts.reduce((a, p) => a + (slots ?? PARTS[p].chords.length), 0), o = duo(total * SLOT + 1);
  for (const p of parts) for (let i = 0; i < (slots ?? PARTS[p].chords.length); i++, n++) for (const e of slot(p, i, n, () => 0.5)) {
    if (only && !only.includes(e.stem)) continue;
    const d = STEMS[e.stem].db; if (d && d[level] === null) continue; // stumm auf dieser Stufe
    const g = (d ? db(d[level]) : 1) * e.gain, x = clip(e.name);
    if (e.clip && e.t < 0) { if (i !== 0) continue; put(o, x, g, (n) * SLOT + e.t, e.pan); } // lange Clips starten nur einmal
    else put(o, x, g, n * SLOT + e.t, e.pan ?? 0);
  }
  if (door && DOOR[level] < 19000 && PARTS[parts[0]].bass) { filter(o, 'lp', DOOR[level], 0.54); filter(o, 'lp', DOOR[level], 1.31); }
  return o;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [, , p, l, f, only] = process.argv; writeFileSync(f, wav(song(p.split(','), +l, { only: only?.split(',') })));
}
