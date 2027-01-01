// Alle Tests auf einmal: node tools/test.mjs [filter]. Jede Datei läuft in einem eigenen Prozess, so viele gleichzeitig, wie Kerne da sind.
// Dateien, die auch die Zeit messen, laufen am Ende allein, sonst stören die anderen die Messung.
import { spawn } from 'node:child_process';
import { readdirSync, existsSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url)), TIMED = /figures\.test/, LIMIT = 60000;
const tests = (dir) => existsSync(ROOT + dir) ? readdirSync(ROOT + dir).filter((f) => f.endsWith('.test.mjs')).map((f) => `${dir}/${f}`) : [];
const all = ['test', ...readdirSync(`${ROOT}modules`).sort().map((m) => `modules/${m}/test`), 'modules/weapons/tools/voice'].flatMap(tests).filter((f) => f.includes(process.argv[2] ?? ''));

const run = (file) => new Promise((done) => {
  const t0 = Date.now(), p = spawn(process.execPath, [file], { cwd: ROOT, timeout: LIMIT });
  let out = '';
  p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { out += d; });
  p.on('close', (code, signal) => {
    const good = code === 0 && !signal;
    console.log(`${good ? 'ok    ' : 'FEHLER'} ${file}  ${((Date.now() - t0) / 1000).toFixed(1)} s${signal ? ' (abgebrochen, zu lang)' : ''}`);
    if (!good) console.log(out.split('\n').filter((l) => /fehler|not ok|error|expected|actual|assert/i.test(l) && !/^ok /.test(l)).slice(0, 12).map((l) => `         ${l.slice(0, 240)}`).join('\n'));
    done(good);
  });
});
async function pool(list, n) {
  const queue = [...list], good = [];
  await Promise.all(Array.from({ length: n }, async () => { while (queue.length) good.push(await run(queue.shift())); }));
  return good;
}
const res = [...await pool(all.filter((f) => !TIMED.test(f)), Math.max(1, availableParallelism())), ...await pool(all.filter((f) => TIMED.test(f)), 1)];
const bad = res.filter((x) => !x).length;
console.log(bad ? `\n${bad} von ${res.length} Testdateien mit Fehlern` : `\nalles grün, ${res.length} Testdateien`);
process.exit(bad ? 1 : 0);
