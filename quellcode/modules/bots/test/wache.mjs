// Wachhund für alle Messungen. Hängt sich ein Tick auf (Endlosschleife), kann der Prozess das selbst nicht mehr melden, er frisst nur noch Zeit und Speicher.
// Ein zweiter Faden schaut deshalb zu, zeigt nach ein paar Sekunden, in welcher Funktion es klemmt, und beendet den Lauf.
// const zu = wache(() => 'Arena, Seed 1'); zu(() => tick()): führt tick aus und passt so lange auf.
import { Worker } from 'node:worker_threads';

const SECS = 8;
const DOG = `
const { workerData: beat } = require('node:worker_threads'), { Session } = require('node:inspector'), { writeSync } = require('node:fs');
let last = 0, since = Date.now(), done = false;
setInterval(() => {
  const n = Atomics.load(beat, 0);
  if (n !== last || !(n & 1)) { last = n; since = Date.now(); return; }
  if (done || Date.now() - since < ${SECS * 1000}) return;
  done = true;
  const S = new Session(), files = new Map();
  S.connectToMainThread();
  S.on('Debugger.scriptParsed', ({ params: p }) => files.set(p.scriptId, p.url.replace(/.*\\/(modules\\/bots|modules|js)\\//, '')));
  S.on('Debugger.paused', ({ params: { callFrames: F } }) => {
    const at = F.filter((f) => files.get(f.location.scriptId)).slice(0, 9).map((f) => (f.functionName || '(anonym)') + ' ' + files.get(f.location.scriptId) + ':' + (f.location.lineNumber + 1));
    S.post('Debugger.evaluateOnCallFrame', { callFrameId: F[0].callFrameId, expression: 'String(globalThis.__lauf?.())', returnByValue: true }, (e, r) => {
      writeSync(2, '\\n✗ HÄNGT: ein Tick läuft seit ${SECS} s (' + (r?.result?.value ?? '?') + ')\\n  ' + at.join('\\n  < ') + '\\n  Speicher ' + (process.memoryUsage.rss() / 1048576).toFixed(0) + ' MB, Lauf wird beendet.\\n');
      process.kill(process.pid, 'SIGKILL');
    });
  });
  S.post('Debugger.enable', () => S.post('Debugger.pause'));
}, 500);
`;
let beat = null;

export function wache(label) {
  if (!beat) { beat = new Int32Array(new SharedArrayBuffer(4)); new Worker(DOG, { eval: true, workerData: beat }).unref(); }
  return (job) => {
    globalThis.__lauf = label;
    Atomics.store(beat, 0, beat[0] + 1 | 1);
    try { return job(); } finally { Atomics.store(beat, 0, beat[0] + 1); }
  };
}
