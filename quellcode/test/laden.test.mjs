// Ladebild: Rollt der Zug immer nur vorwärts, auch zwischen den Schritten, und ist er am Ende da? Aufruf: node test/laden.test.mjs
import { readFileSync } from 'node:fs';
let bad = 0;
const ok = (n, c, t = '') => { console.log(c ? 'ok  ' : 'FAIL', n, t); if (!c) bad++; };
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8'), code = html.match(/<script>([\s\S]*?)<\/script>/)[1];

// Gerade so viel Browser, wie das Skript in index.html braucht. now ist die Uhr in Millisekunden
function page(files) {
  const P = { now: 0, runs: [], live: 0, text: { textContent: '' }, boot: { className: '' } }, bar = { style: {}, offsetWidth: 500, isConnected: true };
  bar.animate = (frames, o) => { P.live++; const r = { t0: P.now, frames, ms: o.duration, cancel: () => { P.live--; } }; P.runs.push(r); return r; };
  const seen = {}, watch = (key) => class { constructor(fn) { seen[key] = fn; } observe() {} };
  const doc = { querySelector: (q) => (q === '#boot i' ? bar : q === '#boot p' ? P.text : q === '#boot' ? P.boot : null), querySelectorAll: () => Array(files), createElement: () => ({ getContext: () => ({}) }) };
  new Function('window', 'document', 'performance', 'MutationObserver', 'PerformanceObserver', 'addEventListener', code)(P, doc, { now: () => P.now }, watch('step'), watch('file'), () => {});
  P.step = (k) => { bar.style.width = `${k * 100}%`; seen.step(); };
  P.file = (n) => seen.file({ getEntries: () => Array(n) });
  // Wo der Zug steht: 0 = noch ganz weg, 1 = ganz da. Zwischen zwei Bildern der Animation gerade weiter, wie im Browser
  P.at = () => { const r = P.runs.at(-1), k = Math.min(1, (P.now - r.t0) / r.ms), x = (f) => Number(f.transform.match(/^translateX\((-?[\d.e-]+)px\)$/)[1]); let i = 1; while (i < r.frames.length - 1 && r.frames[i].offset < k) i++; const a = r.frames[i - 1], b = r.frames[i]; return 1 + (x(a) + (x(b) - x(a)) * Math.min(1, (k - a.offset) / (b.offset - a.offset))) / 500; };
  return P;
}
// Zeit in ms, dann was passiert: Zahl unter 1 = Schritt aus js/main.js, ab 1 = so viele Dateien mehr
function run(events, end) {
  const P = page(130), way = [];
  for (let next = 0; P.now <= end; P.now += 20) { while (next < events.length && events[next][0] <= P.now) { const [, k, n] = events[next++]; if (n) P.file(n); else P.step(k); } way.push(P.at()); }
  return { P, way };
}
const load = [...Array.from({ length: 13 }, (_, i) => [i * 100, 0, 10]), [420, 0.12], [1400, 0.4], [1700, 0.65], [4200, 0.9], [7900, 1]].sort((a, b) => a[0] - b[0]), { P, way } = run(load, 8600);
ok('Der Zug rollt nie zurück', way.every((v, i) => !i || v >= way[i - 1] - 1e-3), `größter Schritt zurück ${Math.max(0, ...way.slice(1).map((v, i) => way[i] - v)).toFixed(4)}`);
ok('Er steht nie länger als eine halbe Sekunde still', way.every((v, i) => i < 25 || i * 20 > 7900 || v > way[i - 25]));
ok('Die Hälfte der Dateien ist schon zu sehen', way[30] > 0.15 && way[30] < 0.45, way[30].toFixed(2));
ok('Vor dem Ende ist er nicht da, am Ende schon', way[394] < 0.985 && way.at(-1) > 0.995, `${way[394].toFixed(3)}, ${way.at(-1).toFixed(3)}`);
ok('Es läuft immer nur eine Animation', P.live === 1, `${P.runs.length} nacheinander`);
const slow = run([[300, 0, 4], [9000, 0, 30], [20000, 0, 96]], 21000).way;
ok('Lahme Leitung: bewegt sich, aber behauptet nicht, fast fertig zu sein', slow[400] > 0.1 && slow[400] < 0.65, slow[400].toFixed(2));
{ const Q = page(130); Q.bootFail(new Error('kaputt')); ok('Fehler: Der Text steht da, und nichts bewegt sich mehr', /konnte nicht laden.*kaputt/.test(Q.text.textContent) && Q.boot.className === 'kaputt' && /#boot\.kaputt svg \{ animation: none/.test(html)); }
ok('Das Logo wartet auf keine Schrift', /<div id="boot"[^>]*><section><svg[^>]*aria-label="HOPS"/.test(html) && !/<text/.test(html));
{ // Rahmen, der nur Blobs als Arbeiter erlaubt: Danach ist keine Blob-Adresse mehr offen
  const { hire } = await import('../js/tour-work.js'), open = new Set(), { createObjectURL: make, revokeObjectURL: drop } = URL; let n = 0;
  URL.createObjectURL = () => { open.add(`blob:${++n}`); return `blob:${n}`; }; URL.revokeObjectURL = (u) => open.delete(u);
  globalThis.Worker = class { constructor(u) { if (!String(u).startsWith('blob:')) throw new Error('nur Blobs'); setTimeout(() => this.onmessage({ data: 1 })); } terminate() {} };
  for (let i = 0; i < 3; i++) await new Promise((go) => { const w = hire('https://x/y.js', () => { w.end(); go(); }, go); });
  ok('Arbeiter aus dem Blob räumen ihre Adresse weg', n === 3 && !open.size, `${n} gestartet, ${open.size} offen`); Object.assign(URL, { createObjectURL: make, revokeObjectURL: drop }); delete globalThis.Worker;
}
console.log(bad ? `${bad} Fehler` : 'alles grün');
process.exit(bad ? 1 : 0);
