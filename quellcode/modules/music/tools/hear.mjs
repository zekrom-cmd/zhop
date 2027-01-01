// Klänge ausrechnen, messen und ansehen: node modules/music/tools/hear.mjs <bild.png> '<Ausdruck>' ['<Ausdruck>' ...]
// Im Ausdruck gibt es alle Dateien des Moduls unter ihrem Namen, z. B. 'drums.kick(0)' 'reeds.stab([52, 59, 64], 0.2)' 'dsp.osc(1, 55)'.
// Schreibt WAVs nach /tmp/musik/ (Name = Nummer), dazu Bild und Messwerte von hear.py.
import { mkdirSync, writeFileSync, readdirSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { SR } from '../dsp.js';

export function wav(x) {
  const ch = Array.isArray(x) ? x : [x], n = ch[0].length, b = Buffer.alloc(58 + n * ch.length * 4);
  b.write('RIFF', 0); b.writeUInt32LE(50 + n * ch.length * 4, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(18, 16); b.writeUInt16LE(3, 20); b.writeUInt16LE(ch.length, 22); b.writeUInt32LE(SR, 24);
  b.writeUInt32LE(SR * ch.length * 4, 28); b.writeUInt16LE(ch.length * 4, 32); b.writeUInt16LE(32, 34); b.writeUInt16LE(0, 36); b.write('fact', 38); b.writeUInt32LE(4, 42); b.writeUInt32LE(n, 46);
  b.write('data', 50); b.writeUInt32LE(n * ch.length * 4, 54);
  for (let i = 0; i < n; i++) for (let c = 0; c < ch.length; c++) b.writeFloatLE(ch[c][i], 58 + (i * ch.length + c) * 4);
  return b;
}
export function look(png, files, ...more) {
  const py = [process.env.PYTHON, `${process.env.HOME}/venv/bin/python`, 'python3'].filter(Boolean);
  for (const p of py) { const r = spawnSync(p, ['-I', fileURLToPath(new URL('./hear.py', import.meta.url)), png, ...more, ...files], { encoding: 'utf8' }); if (!r.error) return r.stdout + r.stderr.replace(/^(INFO|W0000|WARNING).*\n/gm, ''); }
  return 'Python fehlt';
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [png, ...exprs] = process.argv.slice(2), dir = `/tmp/musik/${process.pid}`, here = new URL('../', import.meta.url), kit = {};
  mkdirSync(dir, { recursive: true });
  for (const f of readdirSync(here)) if (f.endsWith('.js') && !/^(index|worker)\.js$/.test(f)) kit[f.slice(0, -3)] = await import(new URL(f, here));
  const files = exprs.map((e, i) => {
    const t = performance.now(), x = new Function(...Object.keys(kit), `return (${e})`)(...Object.values(kit)), ms = performance.now() - t;
    let bad = 0; for (const c of Array.isArray(x) ? x : [x]) for (const v of c) if (!Number.isFinite(v)) bad++;
    console.log(`${i}: ${e}  ${ms.toFixed(0)} ms${bad ? `  ACHTUNG, ${bad} ungültige Werte` : ''}`);
    const f = `${dir}/${i}.wav`; writeFileSync(f, wav(x)); return f;
  });
  console.log(look(png, files)); console.log('WAVs:', dir);
}
