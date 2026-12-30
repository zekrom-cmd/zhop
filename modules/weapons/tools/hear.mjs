// Klänge ausrechnen und ansehen: node modules/weapons/tools/hear.mjs <bild.png> <name|muster*> [...]   (z. B. 'ar.shot' 'step.*')
// Schreibt WAVs nach /tmp/klang/ und zeichnet pro Variante Wellenform und Spektrogramm samt Messwerten.
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { SOUNDS } from '../sound/list.js';
import { SR } from '../sound/dsp.js';
const [png, ...pats] = process.argv.slice(2), dir = `/tmp/klang/${process.pid}`;
rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });
const want = Object.keys(SOUNDS).filter((k) => pats.some((p) => new RegExp('^' + p.replace(/\./g, '\\.').replace(/\*/g, '.*') + '$').test(k)));
if (!want.length) { console.log('Nichts gefunden. Es gibt:', Object.keys(SOUNDS).join(' ')); process.exit(1); }
export function wav(ch) {
  const n = ch[0].length, b = Buffer.alloc(44 + n * ch.length * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * ch.length * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(ch.length, 22); b.writeUInt32LE(SR, 24);
  b.writeUInt32LE(SR * ch.length * 2, 28); b.writeUInt16LE(ch.length * 2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * ch.length * 2, 40);
  for (let i = 0; i < n; i++) for (let c = 0; c < ch.length; c++) b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, ch[c][i])) * 32767), 44 + (i * ch.length + c) * 2);
  return b;
}
const files = [];
for (const k of want) for (let v = 0; v < (SOUNDS[k].n ?? 1); v++) {
  const t = performance.now(), x = SOUNDS[k].make(v), ms = performance.now() - t, ch = Array.isArray(x) ? x : [x];
  let bad = 0; for (const c of ch) for (const s of c) if (!Number.isFinite(s)) bad++;
  if (bad) console.log(`ACHTUNG ${k}#${v}: ${bad} ungültige Werte`);
  const f = `${dir}/${k}#${v}.wav`; writeFileSync(f, wav(ch)); files.push(f);
  if (ms > 120) console.log(`langsam: ${k}#${v} ${ms.toFixed(0)} ms`);
}
const r = spawnSync(process.env.PYTHON ?? 'python3', ['-I', new URL('./hear.py', import.meta.url).pathname, png, ...files], { encoding: 'utf8' });
console.log(r.stdout + r.stderr); console.log('WAVs:', dir);
