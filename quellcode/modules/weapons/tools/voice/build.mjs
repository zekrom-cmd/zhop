// Baut sound/voice-data.js: Pico spricht, horn.py macht den Trichter, hier wird gepackt.
//   node modules/weapons/tools/voice/build.mjs <pico-ordner> [name ...]     ohne Namen: alles bauen und schreiben. Mit Namen: nur rechnen und messen
// pico-ordner: siehe pico.mjs. Zwischenstände liegen in /tmp/stimme.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createPico, RATE } from './pico.mjs';
import { LINES } from './lines.mjs';
import { encode } from '../tape.mjs';

const HZ = 11025, MOUTH = 13760 / RATE, PITCH = 75, // so viel langsamer spielt horn.py ab: größerer Mundraum, tiefere Stimme
  dir = '/tmp/stimme', here = (f) => fileURLToPath(new URL(f, import.meta.url));
const load = (f) => { const b = readFileSync(f); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };

// Stille kostet nichts: Strecken unter -32 dB (dort liegt das Rauschen des Kanals) fallen weg, gemerkt werden Stelle und Länge. Satzpausen kürzer
function squash(x) {
  const y = [], gaps = [];
  for (let a = 0, i = 0; i <= x.length; i++) {
    if (i < x.length && Math.abs(x[i]) < 0.025) continue;
    if (i - a > HZ * 0.012) gaps.push(y.length, Math.min(i - a, Math.round(HZ * 0.25))); else y.push(...x.subarray(a, i));
    if (i < x.length) y.push(x[i]);
    a = i + 1;
  }
  if (gaps.at(-2) === y.length) gaps.length -= 2;
  return { y, gaps };
}

const [pico, ...only] = process.argv.slice(2), say = await createPico(pico), jobs = [];
mkdirSync(dir, { recursive: true });
for (const [name, list] of Object.entries(LINES)) {
  if (only.length && !only.includes(name)) continue;
  list.forEach(([text, speed, spoken = text], v) => {
    writeFileSync(`${dir}/${name}-${v}.in`, Buffer.from(say(`<volume level="38"><pitch level="${Math.round(PITCH / MOUTH)}"><speed level="${Math.round(speed / MOUTH)}">${spoken}</speed></pitch></volume>`).buffer));
    jobs.push({ name: `${name}-${v}`, key: name, text });
  });
}
writeFileSync(`${dir}/jobs.json`, JSON.stringify(jobs));
execFileSync(process.env.PYTHON ?? 'python3', ['-I', here('./horn.py'), dir], { stdio: 'inherit' });
const takes = {}; let sec = 0, bytes = 0;
for (const j of jobs) {
  const { y, gaps } = squash(load(`${dir}/${j.name}.out`)), code = Buffer.from(encode(y, 32)).toString('base64');
  let n = y.length; for (let i = 1; i < gaps.length; i += 2) n += gaps[i];
  (takes[j.key] ??= []).push([j.text, y.length, code, gaps]);
  sec += y.length / HZ; bytes += code.length;
  console.log(j.name.padEnd(13), (n / HZ).toFixed(2), 's, davon Ton', (y.length / HZ).toFixed(2), 's ', j.text);
}
console.log(`${jobs.length} Aufnahmen, ${sec.toFixed(1)} s Ton, ${(bytes / 1000).toFixed(0)} kB`);
if (!only.length) {
  writeFileSync(here('../../sound/voice-data.js'), `// Erzeugt von tools/voice/build.mjs, nicht von Hand ändern. Stimme: SVOX Pico, Deutsch (Apache-2.0).
// Name: [[Satz, Anzahl Werte, 4-Bit-ADPCM als base64, Pausen als Stelle und Länge im Wechsel], ...]
export const HZ = ${HZ};
export const TAKES = {
${Object.entries(takes).map(([k, l]) => `  ${k}: [\n${l.map((t) => `    ${JSON.stringify(t)},`).join('\n')}\n  ],`).join('\n')}
};
`);
}
