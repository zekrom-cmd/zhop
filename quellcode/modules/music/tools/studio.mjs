// Spielt ein Drehbuch mit der echten Musik-Maschine in Chrome ab, schneller als in Echtzeit, und gibt die Aufnahme zurück.
//   node modules/music/tools/studio.mjs <ziel.wav> <drehbuch.mjs>      oder in eigenen Skripten: const { wav, log } = await record({ seconds, script })
// Ein Drehbuch ist eine Funktion als Text: (t, dt, S) => {} läuft vor jedem Bild. S = { music, bus, me, d, settings, sound, once(name, zeit), ctx }
//   Beispiel: (t, dt, S) => { if (S.once('los', 1)) { S.bus.emit('match', { phase: 'play' }); S.music.setScene('match'); } if (t > 10) S.flow(3); }
import { writeFileSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { open } from '../../../tools/chrome.mjs';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const server = () => new Promise((ok) => {
  const s = createServer((q, r) => {
    const p = normalize(decodeURIComponent(new URL(q.url, 'http://x').pathname));
    if (p === '/leer.html') { r.setHeader('content-type', 'text/html'); return r.end('<!doctype html><meta charset=utf-8><title>Studio</title>'); }
    try { r.setHeader('content-type', { '.js': 'text/javascript', '.mjs': 'text/javascript', '.html': 'text/html', '.json': 'application/json' }[extname(p)] ?? 'application/octet-stream'); r.end(readFileSync(join(ROOT, p))); } catch { r.statusCode = 404; r.end(); }
  }).listen(0, '127.0.0.1', () => ok(s));
});

// Mehrere Aufnahmen teilen sich eine Seite, die Clips werden nur einmal gerechnet
export async function studio({ quiet = true, module = '/modules/music/index.js' } = {}) {
  const s = await server(), { browser, page, errors } = await open(`http://127.0.0.1:${s.address().port}/leer.html`, { quiet });
  await page.evaluate(async (module) => {
    const { createMusic } = await import(module), { createBus } = await import('/js/bus.js'), { LEVELS } = await import('/js/flow.js');
    let shelf = null; // fertige Clips für alle weiteren Aufnahmen
    globalThis.take = async ({ seconds, script, settings = {}, rate = 44100, rnd = 7 }) => {
      const ctx = new OfflineAudioContext(2, Math.ceil(seconds * rate), rate), out = ctx.createGain(); out.connect(ctx.destination);
      let z = rnd; const dice = () => { z = (z * 16807) % 2147483647; return z / 2147483647; };
      const sound = { context: null, music: null, voices: [] }, bus = createBus(), cfg = { music: 0.5, ...settings }, log = [], done = new Set();
      const mate = (id, x = 0, z = 0) => ({ id, kind: id === 'me' ? 'me' : 'bot', alive: true, flow: { v: 0, level: 0 }, s: { x, y: 0, z, vx: 0, vy: 0, vz: 0, ground: true, time: 0 } });
      const me = mate('me'), d = { me, fighters: [me], left: 280, slow: 1 };
      const music = createMusic({ sound, bus, settings: cfg, G: null, rnd: dice, worker: shelf ? () => ({ postMessage() {}, terminate() {} }) : null });
      const T0 = performance.now();
      if (shelf) for (const [k, b] of shelf) music.bank.set(k, b);
      else { while (!music.state.ready || music.state.open) { await new Promise((r) => setTimeout(r, 40)); if (performance.now() - T0 > 90000) throw new Error('Clips fehlen'); } shelf = new Map(music.bank); }
      const ms = performance.now() - T0; sound.context = ctx; sound.music = out;
      const S = { music, bus, me, d, settings: cfg, sound, ctx, mate, log, once: (k, at) => ctx.currentTime >= at && !done.has(k) && !!done.add(k), flow: (l, v = null) => { me.flow.level = l; me.flow.v = v ?? LEVELS[l].at + 0.02; } };
      const run = new Function(`return (${script})`)(), dt = 1 / 60; let cpu = 0, top = 0;
      for (let i = 0; i * dt < seconds - 0.01; i++) ctx.suspend(i * dt).then(() => {
        const a = performance.now(); try { run(ctx.currentTime, dt, S); music.update(dt, d); } catch (e) { log.push('FEHLER ' + e.stack); } const b = performance.now() - a; cpu += b; if (b > top) top = b; ctx.resume();
      });
      const b = await ctx.startRendering(); music.dispose();
      const A = b.getChannelData(0), B = b.getChannelData(1), I = new Float32Array(A.length * 2); let bad = 0;
      for (let i = 0; i < A.length; i++) { I[i * 2] = A[i]; I[i * 2 + 1] = B[i]; if (!Number.isFinite(A[i] + B[i])) bad++; }
      const bytes = new Uint8Array(I.buffer); let str = ''; for (let i = 0; i < bytes.length; i += 32768) str += String.fromCharCode.apply(null, bytes.subarray(i, i + 32768));
      return { data: btoa(str), log, bad, clips: Math.round(ms), cpu: cpu / (seconds * 60), top, rate };
    };
  }, module);
  return {
    async record(o) {
      const r = await page.evaluate((o) => globalThis.take(o), { ...o, script: String(o.script) }), raw = Buffer.from(r.data, 'base64'), h = Buffer.alloc(44);
      h.write('RIFF', 0); h.writeUInt32LE(36 + raw.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(3, 20); h.writeUInt16LE(2, 22); h.writeUInt32LE(r.rate, 24); h.writeUInt32LE(r.rate * 8, 28); h.writeUInt16LE(8, 32); h.writeUInt16LE(32, 34); h.write('data', 36); h.writeUInt32LE(raw.length, 40);
      delete r.data; return { ...r, wav: Buffer.concat([h, raw]), errors };
    },
    async close() { await browser.close(); s.close(); }, page, errors,
  };
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [, , to, file] = process.argv, { seconds, script, settings } = await import(file.startsWith('/') ? file : join(process.cwd(), file)), st = await studio({ quiet: false }), r = await st.record({ seconds, script, settings });
  writeFileSync(to, r.wav); console.log(`${to}: ${seconds} s, Clips ${r.clips} ms, je Bild ${r.cpu.toFixed(3)} ms (höchstens ${r.top.toFixed(1)}), ungültig ${r.bad}`, r.log.join('\n'), r.errors.join('\n')); await st.close();
}
