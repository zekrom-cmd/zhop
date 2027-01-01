// Klänge ausrechnen und ansehen: node modules/weapons/tools/hear.mjs <bild.png> <name|muster*> [...]   (z. B. 'ar.shot' 'step.*')
// Schreibt WAVs nach /tmp/klang/ und zeichnet pro Variante Wellenform und Spektrogramm samt Messwerten.
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { SOUNDS } from '../sound/list.js';
import { SR } from '../sound/dsp.js';
import { wav } from './wav.mjs';
const [png, ...pats] = process.argv.slice(2), dir = `/tmp/klang/${process.pid}`;
rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });
const want = Object.keys(SOUNDS).filter((k) => pats.some((p) => new RegExp('^' + p.replace(/\./g, '\\.').replace(/\*/g, '.*') + '$').test(k)));
if (!want.length) { console.log('Nichts gefunden. Es gibt:', Object.keys(SOUNDS).join(' ')); process.exit(1); }
const files = [];
for (const k of want) for (let v = 0; v < (SOUNDS[k].n ?? 1); v++) {
  const t = performance.now(), x = SOUNDS[k].make(v), ms = performance.now() - t, ch = Array.isArray(x) ? x : [x];
  let bad = 0; for (const c of ch) for (const s of c) if (!Number.isFinite(s)) bad++;
  if (bad) console.log(`ACHTUNG ${k}#${v}: ${bad} ungültige Werte`);
  const f = `${dir}/${k}#${v}.wav`; writeFileSync(f, wav(ch, SR)); files.push(f);
  if (ms > 120) console.log(`langsam: ${k}#${v} ${ms.toFixed(0)} ms`);
}
const r = spawnSync(process.env.PYTHON ?? 'python3', ['-I', new URL('./hear.py', import.meta.url).pathname, png, ...files], { encoding: 'utf8' });
console.log(r.stdout + r.stderr); console.log('WAVs:', dir);
