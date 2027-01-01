// Misst, ob Schritte, Schüsse und Treffertöne über der Musik hörbar bleiben. Beides kommt aus den echten Maschinen in Chrome, im selben Pegelbezug.
//   node modules/music/tools/audible.mjs                 Tabelle je Stufe, Entfernung und Regler (unter einer Minute)
//   node modules/music/tools/audible.mjs --spuren        dazu: welche Spur die Schritte in 10 m verdeckt
//   node modules/music/tools/audible.mjs --json x.json   Ergebnis zusätzlich als Datei, --streng 3 = Schwelle um 3 dB strenger
// So wird gerechnet: Fenster von 25 ms alle 10 ms, 28 Bänder von je einer Hörbandbreite (ERB, 300 Hz bis 10 kHz), jedes Ohr für sich.
// Verdeckungsschwelle = Musik im selben Band, dazu was aus Nachbarbändern überspringt (8 dB je Band nach oben, 17 nach unten) und was nachklingt (35 dB je 100 ms).
// „Sicher hörbar“ = auf einem Ohr liegen drei Nachbarbänder zugleich mindestens 4 dB über der Schwelle. Geprüft wird an vielen zufälligen Stellen im Stück.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { studio } from './studio.mjs';
import { STEMS } from '../score.js';

export const HOP = 441, B = 28, NEED = 4, FAR = [5, 10, 15, 20], WOODS = ['stone', 'metal', 'wood'];
const erb = (e) => (10 ** (e / 21.4) - 1) / 0.00437;
export const CENTER = Array.from({ length: B }, (_, i) => erb(8 + i)); // Mitte jedes Bandes in Hz

/* ---------------------------------------------------------------- im Browser */
async function lab({ module, B, HOP, edges }) {
  const [{ createSound }, kit, { createMusic }, { createBus }, score, { LEVELS }] = await Promise.all(['/modules/weapons/sound/index.js', '/modules/weapons/sound/worker.js', module, '/js/bus.js', '/modules/music/score.js', '/js/flow.js'].map((u) => import(u)));
  const RATE = 44100, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), dice = (z) => () => { z = (z * 16807) % 2147483647; return z / 2147483647; }, fails = []; let wall = false; // steht gerade etwas zwischen mir und dem Klang?
  // Klänge und Clips vorab rechnen, die Clips auf drei Arbeiter verteilt
  const cards = kit.list().filter((s) => /^(step\.(stone|metal|wood)|ar\.(shot|far)|hit\.(body|head|kill))$/.test(s.name)), shelf = new Map([['#hall0', kit.render('#hall', 0)]]), bank = new Map(), owner = {};
  for (const p of ['rollen', 'lied']) for (let n = 0; n < 64; n++) for (const e of score.slot(p, n % 8, n, () => 0.5)) (owner[e.stem] ??= new Set()).add(e.name);
  const names = [...new Set(Object.values(owner).flatMap((s) => [...s]))], team = [0, 1, 2].map((k) => new Promise((ok, no) => {
    const w = new Worker('/modules/music/worker.js', { type: 'module' }), mine = names.filter((_, i) => i % 3 === k); let open = mine.length;
    w.onerror = no; w.onmessage = ({ data }) => { if (data.list) return w.postMessage({ want: mine }); const b = new AudioBuffer({ length: data.ch[0].length, numberOfChannels: data.ch.length, sampleRate: data.rate }); data.ch.forEach((c, i) => b.copyToChannel(c, i)); bank.set(data.name, b); if (!--open) { w.terminate(); ok(); } };
  }));
  for (const s of cards) for (let v = 0; v < s.n; v++) shelf.set(s.name + v, kit.render(s.name, v));
  await Promise.all(team);

  // Arbeiter, der Audio in Bandpegel (dB) verwandelt. Beide Ohren stecken als Real- und Imaginärteil in einer FFT
  const earCode = `(${(B, HOP, edges) => {
    const N = 2048, W = 1102, win = Float64Array.from({ length: W }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * (i + 0.5) / W)), norm = 2 / (N * win.reduce((a, x) => a + x * x, 0)) * N, cos = new Float64Array(N / 2), sin = new Float64Array(N / 2), rev = new Uint16Array(N), re = new Float64Array(N), im = new Float64Array(N), df = 44100 / N;
    for (let i = 0; i < N / 2; i++) { cos[i] = Math.cos(2 * Math.PI * i / N); sin[i] = -Math.sin(2 * Math.PI * i / N); }
    for (let i = 0; i < N; i++) { let r = 0; for (let b = 0; b < 11; b++) if (i & (1 << b)) r |= 1 << (10 - b); rev[i] = r; }
    const bins = edges.map(([a, b]) => { const o = []; for (let k = Math.floor(a / df); k <= Math.ceil(b / df); k++) { const g = Math.min(b, (k + 0.5) * df) - Math.max(a, (k - 0.5) * df); if (g > 0) o.push([k, g / df]); } return o; });
    onmessage = ({ data: { id, L, R, from, count } }) => {
      const out = new Float32Array(count * 2 * B);
      for (let t = 0; t < count; t++) {
        const s = from + t * HOP - (W >> 1); re.fill(0); im.fill(0);
        for (let i = 0; i < W; i++) { re[rev[i]] = (L[s + i] ?? 0) * win[i]; im[rev[i]] = (R[s + i] ?? 0) * win[i]; }
        for (let n = 2; n <= N; n <<= 1) { const h = n >> 1, q = N / n; for (let a = 0; a < N; a += n) for (let k = 0, j = 0; k < h; k++, j += q) { const x = a + k, y = x + h, c = cos[j], d = sin[j], ur = re[y] * c - im[y] * d, ui = re[y] * d + im[y] * c; re[y] = re[x] - ur; im[y] = im[x] - ui; re[x] += ur; im[x] += ui; } }
        for (let b = 0; b < B; b++) {
          let l = 0, r = 0;
          for (const [k, g] of bins[b]) { const m = N - k, a = re[k] + re[m], c = im[k] - im[m], e = im[k] + im[m], f = re[m] - re[k]; l += g * (a * a + c * c); r += g * (e * e + f * f); }
          out[(t * 2) * B + b] = 10 * Math.log10(l / 4 * norm / N + 1e-13); out[(t * 2 + 1) * B + b] = 10 * Math.log10(r / 4 * norm / N + 1e-13);
        }
      }
      postMessage({ id, out }, [out.buffer]);
    };
  }})(${B},${HOP},${JSON.stringify(edges)})`, url = URL.createObjectURL(new Blob([earCode])), jobs = new Map(), ears = [0, 1, 2, 3].map(() => { const w = new Worker(url); w.onmessage = ({ data }) => { jobs.get(data.id)(data.out); jobs.delete(data.id); }; return w; });
  let jobN = 0; const bands = (L, R, from, count) => new Promise((ok) => { const id = jobN++; jobs.set(id, ok); L = L.slice(0); R = R.slice(0); ears[id % 4].postMessage({ id, L, R, from, count }, [L.buffer, R.buffer]); });

  // Lautheit nach BS.1770 (LUFS), wie in loud.py
  const lufs = (ch) => {
    const kw = (x) => { const f = (b, a, x) => { const y = new Float64Array(x.length); let x1 = 0, x2 = 0, y1 = 0, y2 = 0; for (let i = 0; i < x.length; i++) { const v = b[0] * x[i] + b[1] * x1 + b[2] * x2 - a[1] * y1 - a[2] * y2; x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v; } return y; };
      let K = Math.tan(Math.PI * 1681.974450955533 / RATE), Q = 0.7071752369554196, a0 = 1 + K / Q + K * K; const Vh = 10 ** (3.999843853973347 / 20), Vb = Vh ** 0.4996667741545416;
      x = f([(Vh + Vb * K / Q + K * K) / a0, 2 * (K * K - Vh) / a0, (Vh - Vb * K / Q + K * K) / a0], [1, 2 * (K * K - 1) / a0, (1 - K / Q + K * K) / a0], x);
      K = Math.tan(Math.PI * 38.13547087602444 / RATE); Q = 0.5003270373238773; a0 = 1 + K / Q + K * K; return f([1, -2, 1], [1, 2 * (K * K - 1) / a0, (1 - K / Q + K * K) / a0], x); };
    const y = ch.map(kw), n = 0.4 * RATE, h = 0.1 * RATE, p = []; for (let s = 0; s + n <= y[0].length; s += h) { let e = 0; for (const c of y) for (let i = s; i < s + n; i++) e += c[i] * c[i]; p.push(e / n); }
    const db = (v) => -0.691 + 10 * Math.log10(v + 1e-12), mean = (a) => a.reduce((x, v) => x + v, 0) / (a.length || 1); let g = p.filter((v) => db(v) > -70); if (!g.length) return -99; const m = db(mean(g)) - 10; return db(mean(g.filter((v) => db(v) > m)));
  };

  const pack = (a) => { const i = new Int16Array(a.length); for (let k = 0; k < a.length; k++) i[k] = Math.round(a[k] * 200); const u = new Uint8Array(i.buffer); let s = ''; for (let k = 0; k < u.length; k += 32768) s += String.fromCharCode.apply(null, u.subarray(k, k + 32768)); return btoa(s); };
  const mate = (id, d = 0, v = 0) => ({ id, kind: id === 'me' ? 'me' : 'bot', alive: true, yaw: 0, pitch: 0, flow: { v: 0, level: 0 }, s: { x: d, y: 0, z: 0, vx: 0, vy: 0, vz: v, h: 1.8, ground: true, time: 0 } });
  // Aufnahme mit mehreren Stereo-Spuren in einem Rutsch. Jede Klang-Maschine glaubt, ihre Spur sei der Lautsprecher
  function desk(seconds, ports) {
    const ctx = new OfflineAudioContext(ports * 2, Math.ceil(seconds * RATE), RATE), merge = ctx.createChannelMerger(ports * 2); merge.connect(ctx.destination);
    const port = (i) => { const g = ctx.createGain(), s = ctx.createChannelSplitter(2); g.channelCount = 2; g.channelCountMode = 'explicit'; g.connect(s); s.connect(merge, 0, i * 2); s.connect(merge, 1, i * 2 + 1); return g; };
    const engine = async (i, bus, me, bare = false) => { // bare: nur der Weg der Musik, ohne Klänge und Hall
      const to = port(i); Object.defineProperty(ctx, 'destination', { configurable: true, get: () => to });
      const S = createSound({ bus, me: () => me, context: ctx, recipes: bare ? { list: () => [], render: () => null } : { list: () => cards, render: (n, v) => shelf.get(n + v) }, staff: {}, rnd: dice(5), occluded: () => wall });
      S.unlock(); S.setVolume(0, 'umgebung'); while (S.ready < 1) await sleep(4); delete ctx.destination; return S;
    };
    const roll = async (each, fps = 60) => { for (let i = 0; i / fps < seconds - 0.01; i++) ctx.suspend(i / fps).then(() => { try { each(ctx.currentTime, 1 / fps, i); } catch (e) { fails.push(String(e.stack)); } ctx.resume(); }); const b = await ctx.startRendering(); return Array.from({ length: ports * 2 }, (_, i) => b.getChannelData(i)); };
    return { ctx, port, engine, roll };
  }
  // Eine echte Musik-Maschine an einer Klang-Maschine. clip(name) sagt, welche Clips sie bekommt
  function band(S, ctx, bus, knob, clip) {
    const m = createMusic({ sound: { context: ctx, music: S.music, voices: [] }, bus, settings: { music: knob }, rnd: dice(7), worker: () => ({ postMessage() {}, terminate() {} }) });
    for (const [k, b] of bank) { const c = clip(k); if (c) m.bank.set(k, c === true ? b : c); }
    m.setScene('match'); return m;
  }
  // Was der Regler wirklich mit dem Pegel macht: dieselbe kurze Aufnahme bei 0,5 und bei dieser Stellung
  const turn = { 0.5: 1 }, knobGain = async (v) => { const D = desk(3, 1), me = mate('me'), g = [0, 1].map((i) => { const n = D.ctx.createGain(); n.channelCount = 1; n.channelCountMode = 'explicit'; const m = D.ctx.createStereoPanner(); m.pan.value = i ? 1 : -1; n.connect(m); m.connect(D.port(0)); return n; }), two = [0.5, v].map((k, i) => band({ music: g[i] }, D.ctx, createBus(), k, () => true)), ch = await D.roll((t, dt) => { for (const m of two) m.update(dt, { me, fighters: [me], left: 280 }); }), e = ch.map((c) => { let x = 0; for (let i = RATE; i < c.length; i++) x += c[i] * c[i]; return x; }); two.forEach((m) => m.dispose()); return Math.sqrt(e[1] / e[0]); };
  // Wie weit tritt die Musik bei einem Ereignis zurück? Statt Trommeln läuft Rauschen, einmal mit und einmal ohne Ereignisse. Der Unterschied ist das Wegducken je Band und Zeit
  async function dips(events) {
    const hiss = new AudioBuffer({ length: Math.round(score.SLOT * RATE), numberOfChannels: 1, sampleRate: RATE }), r = dice(11), x = hiss.getChannelData(0); for (let i = 0; i < x.length; i++) x[i] = r() * 0.6 - 0.3;
    const keys = Object.keys(events), from = Math.round(LEAD * RATE), gap = 1.6, run = async (loud) => {
      const D = desk(LEAD + keys.length * gap + 0.2, 1), bus = createBus(), me = mate('me'), S = await D.engine(0, createBus(), me, true), m = band(S, D.ctx, bus, 0.5, (k) => owner.beat.has(k) && hiss), when = []; let i = 0;
      const ch = await D.roll((t, dt) => { me.flow.level = 4; me.flow.v = 1; if (i < keys.length && t >= LEAD + i * gap) { when.push(t); const [type, e] = events[keys[i++]]; if (loud) bus.emit(type, e); } m.update(dt, { me, fighters: [me], left: 280 }); });
      m.dispose(); S.dispose(); return Promise.all(when.map((t) => bands(ch[0], ch[1], Math.round(t * RATE), 45)));
    }, [a, b] = await Promise.all([run(true), run(false)]);
    return Object.fromEntries(keys.map((k, i) => [k, pack(a[i].map((v, j) => v - b[i][j]))]));
  }
  // Musik auf einer festen Stufe, beide Teile einmal ganz. foe = Entfernung eines laufenden Gegners (0 = keiner), only = nur diese Spur, fire = ich halte drauf
  const LEAD = 3.2, LEN = score.SLOT * 16;
  async function song({ level, foe = 0, only = null, fire = false, seconds = LEN, knobs = [0.5, 1] }) {
    const total = LEAD + seconds + 0.1, D = desk(total, fire ? 2 : knobs.length), me = mate('me'), quiet = createBus(), bus = createBus(), d = { me, fighters: foe ? [me, mate('b1', foe, 9.6)] : [me], left: 280 }, S = [], gun = fire ? await D.engine(0, bus, me) : null;
    const tap = D.ctx.createGain(), crew = [band({ music: tap }, D.ctx, bus, 0.5, (k) => !only || owner[only].has(k))];
    for (let i = 0; i < (fire ? 1 : knobs.length); i++) { const s = S[i] = await D.engine(fire ? 1 : i, quiet, me, true), g = D.ctx.createGain(); g.gain.value = fire ? 1 : turn[knobs[i]] ??= await knobGain(knobs[i]); tap.connect(g); g.connect(s.music); }
    let next = LEAD - 0.5;
    const ch = await D.roll((t, dt) => { me.flow.level = level; me.flow.v = LEVELS[level].at + 0.02; if (fire && t >= next) { next += 0.091; bus.emit('shot', { id: 'me', slot: 0, ox: 0, oy: 1.5, oz: 0, rays: [] }); } gun?.update(dt, me, [me]); for (const m of crew) m.update(dt, d); }, fire ? 60 : 20); // auf einer festen Stufe reichen 20 Bilder je Sekunde, das spart die meiste Zeit
    if (crew[0].state.level !== level) fails.push(`Stufe ${crew[0].state.level} statt ${level}`);
    for (const x of [...crew, ...S, gun]) x?.dispose();
    const from = Math.round(LEAD * RATE), count = Math.floor(seconds * RATE / HOP), out = [];
    for (let i = 0; i < ch.length; i += 2) { let peak = 0; for (const c of [ch[i], ch[i + 1]]) for (let k = from; k < c.length; k++) if (Math.abs(c[k]) > peak) peak = Math.abs(c[k]); out.push({ lufs: lufs([ch[i].subarray(from), ch[i + 1].subarray(from)]), peak, E: pack(await bands(ch[i], ch[i + 1], from, count)) }); }
    return out;
  }
  // Spielklänge nacheinander, jeder mehrmals: Varianten, Lautstärke und Tonhöhe wechseln wie im Spiel
  async function effects(list) {
    const D = desk(list.at(-1).t + 1, 1), me = mate('me'), bus = createBus(), S = await D.engine(0, bus, me); let i = 0;
    const ch = await D.roll((t, dt) => { S.update(dt, me, [me]); if (i < list.length && t >= list[i].t) { const e = list[i++]; e.at = t; wall = !!e.wall; if (e.play) S.play(e.play, e.o); else bus.emit(e.emit, e.o); } });
    S.dispose(); const out = [];
    for (const e of list) out.push({ key: e.key, E: pack(await bands(ch[0].subarray(Math.max(0, Math.round((e.at - 0.05) * RATE)), Math.round((e.at + 0.55) * RATE)), ch[1].subarray(Math.max(0, Math.round((e.at - 0.05) * RATE)), Math.round((e.at + 0.55) * RATE)), Math.round(0.05 * RATE), 45)) });
    return out;
  }
  // Höchstens vier Aufnahmen gleichzeitig, eine je Kern
  let asked = null;
  globalThis.lab = async (kind, list) => { if (kind === 'dips') return { out: await dips(list), fails: fails.splice(0) }; const out = [], todo = list.map((x, i) => [x, i]), one = async () => { if (kind === 'song') turn[1] ??= await (asked ??= knobGain(1)); while (todo.length) { const [x, i] = todo.shift(); out[i] = await (kind === 'song' ? song(x) : effects(x)); } }; await Promise.all([one(), one(), one(), one()]); return { out, fails: fails.splice(0) }; };
  return { clips: bank.size, stems: Object.keys(owner) };
}

// Was außer Schritten hörbar bleiben muss, als Ereignis wie im Spiel
const shot = (id, d) => ['shot', { id, slot: 0, ox: d, oy: 1.4, oz: 0, rays: [] }];
export const EVENTS = { 'schuss 15 m': shot('b1', 15), 'schuss 40 m': shot('b1', 40), 'eigener schuss': shot('me', 0), treffer: ['hit', { from: 'me', to: 'b1', dmg: 25, slot: 0 }], kill: ['kill', { from: 'me', to: 'b1', slot: 0 }] };
const unpack = (s) => { const b = Buffer.from(s, 'base64'), i = new Int16Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); return Float32Array.from(i, (v) => v / 200); };
export async function open({ module = '/modules/music/index.js' } = {}) {
  const st = await studio(), info = await st.page.evaluate(lab, { module, B, HOP, edges: CENTER.map((_, i) => [erb(7.5 + i), erb(8.5 + i)]) });
  const ask = async (kind, list) => { const r = await st.page.evaluate(([k, l]) => globalThis.lab(k, l), [kind, list]); if (r.fails.length) console.warn([...new Set(r.fails)].slice(0, 5).join('\n')); return r.out; };
  return {
    info,
    async songs(list) { return (await ask('song', list)).map((r) => r.map((q) => ({ ...q, E: unpack(q.E) }))); },
    // Alle Spielklänge: Map von Name -> Liste von Aufnahmen
    async effects() {
      const all = [], gain = [0.9, 1, 1.1, 0.95, 1.05, 1], add = (key, o, gap = 0.6) => all.push({ key, gap, ...o });
      for (const m of WOODS) for (const d of FAR) for (const dir of ['vorn', 'seitlich']) for (const g of gain) add(`${m}/${d}/${dir}`, { play: `step.${m}`, o: { gain: g, pos: dir === 'vorn' ? { x: 0, y: 0, z: -d } : { x: d, y: 0, z: 0 }, up: 0.4 } }); // so ruft walk() die Klang-Maschine
      for (const m of WOODS) for (const g of gain) add(`${m}/wand`, { play: `step.${m}`, wall: true, o: { gain: g, pos: { x: 7.1, y: 0, z: -7.1 }, up: 0.4 } }); // 10 m weit weg und hinter einem Container
      for (const m of WOODS) gain.forEach((g, i) => add(`${m}/ich`, { play: `step.${m}`, o: { gain: g, pan: i % 2 ? 0.1 : -0.1 } }));
      for (const [key, [emit, o]] of Object.entries(EVENTS)) for (let i = 0; i < 6; i++) add(key, { emit, o: emit === 'hit' ? { ...o, head: i % 3 === 2 } : o.id === 'b1' && i % 2 ? { ...o, ox: 0, oz: -o.ox } : o }, o.id === 'me' ? 1.4 : 0.9);
      const parts = [[], [], [], []], ends = [0.5, 0.5, 0.5, 0.5]; all.forEach((e, i) => { const k = Math.floor(i / all.length * 4); parts[k].push({ ...e, t: ends[k] }); ends[k] += e.gap; });
      const map = new Map(); for (const r of (await ask('effects', parts)).flat()) { if (!map.has(r.key)) map.set(r.key, []); map.get(r.key).push(unpack(r.E)); } return map;
    },
    // Je Ereignis: um wie viel dB die Musik in jedem Fenster und Band zurücktritt
    async dips() { return Object.fromEntries(Object.entries(await ask('dips', EVENTS)).map(([k, v]) => [k, unpack(v)])); },
    close: () => st.close(),
  };
}

/* ------------------------------------------------------------------ Hören */
// Verdeckungsschwelle in dB, gleiche Anordnung wie E: Zeit, Ohr, Band. strict = so viele dB strenger als die Vorgabe
const UP = 10 ** -0.8, DOWN = 10 ** -1.7, AFTER = 10 ** -0.35;
export function threshold(E, strict = 0) {
  const n = E.length / B / 2, T = new Float32Array(E.length), p = new Float64Array(B), hold = [new Float64Array(B), new Float64Array(B)], k = 10 ** (strict / 10);
  for (let t = 0; t < n; t++) for (let e = 0; e < 2; e++) {
    const o = (t * 2 + e) * B, h = hold[e]; let c = 0;
    for (let b = 0; b < B; b++) { c = c * UP + 10 ** (E[o + b] / 10); p[b] = c; }
    c = 0; for (let b = B - 1; b >= 0; b--) { p[b] += c * DOWN; c = c * DOWN + 10 ** (E[o + b] / 10); }
    for (let b = 0; b < B; b++) { h[b] = Math.max(p[b], h[b] * AFTER); T[o + b] = 10 * Math.log10(h[b] * k); }
  }
  return T;
}
// Wie weit liegt ein Klang über der Schwelle, wenn er an der Stelle at beginnt? Bestes Ohr, beste drei Nachbarbänder, bester Moment
export function margin(X, T, at) {
  let best = -99; const n = X.length;
  for (let o = 0, q = at * 2 * B; o < n; o += B, q += B) { let a = X[o] - T[q], b = X[o + 1] - T[q + 1]; for (let i = 2; i < B; i++) { const c = X[o + i] - T[q + i], m = a < b ? (a < c ? a : c) : b < c ? b : c; if (m > best) best = m; a = b; b = c; } }
  return best;
}
// Nur die Fenster behalten, in denen der Klang wirklich etwas sagt, das spart Rechenzeit
const trim = (X) => { let top = -200; for (const v of X) if (v > top) top = v; let end = 0; for (let t = 0; t < X.length / B / 2; t++) for (let i = 0; i < 2 * B; i++) if (X[t * 2 * B + i] > top - 30) end = t + 1; return X.subarray(0, end * 2 * B); };
// Anteil der Zeitpunkte, an denen alle Aufnahmen sicher hörbar sind, dazu der Abstand in der Mitte und an den schlechtesten 5 %
export function audible(takes, T, { tries = 100, seed = 3 } = {}) {
  let z = seed; const n = T.length / B / 2 - 46, m = [];
  for (const X of takes) { const Y = trim(X); for (let i = 0; i < tries; i++) { z = (z * 16807) % 2147483647; m.push(margin(Y, T, Math.floor(z / 2147483647 * n))); } }
  m.sort((a, b) => a - b); return { share: m.filter((v) => v >= NEED).length / m.length, mid: m[m.length >> 1], low: m[Math.floor(m.length * 0.05)], n: m.length };
}
export const pct = (x) => `${Math.floor(x * 100 + 1e-9)}`.padStart(4);

/* ---------------------------------------------------------------- Bericht */
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const arg = (k) => { const i = process.argv.indexOf(k); return i < 0 ? null : process.argv[i + 1] ?? true; }, strict = +(arg('--streng') ?? 0), T0 = Date.now(), L = await open(), all = [], out = { strict, rows: [] };
  const sec = () => ((Date.now() - T0) / 1000).toFixed(0);
  const fx = await L.effects(), dips = await L.dips(), ducked = (n) => fx.get(n).map((X) => X.map((v, i) => v - dips[n][i])); for (let level = 0; level < 5; level++) for (const foe of [0, ...FAR]) all.push({ level, foe, seconds: foe === 5 || foe === 20 ? 22 : 44 }); // ganz nah und ganz fern reicht ein Teil, das spart Zeit
  const songs = await L.songs(all), T = songs.map((r) => r.map((q) => threshold(q.E, strict))), steps = (d, m) => [...fx].filter(([k]) => { const [a, b] = k.split('/'); return b === String(d) && (!m || a === m); }).flatMap(([, v]) => v);
  console.log(`Musik (LUFS / Spitze) ohne Gegner:`, songs.filter((_, i) => !all[i].foe).map((r, i) => `Stufe ${i}: ${r.map((q) => `${q.lufs.toFixed(1)}/${q.peak.toFixed(2)}`).join('  Regler 1: ')}`).join(' | '));
  const near = (level, foe, k = 0) => songs[all.findIndex((a) => a.level === level && a.foe === foe)][k].lufs;
  console.log('So viel leiser wird sie, wenn ein Gegner in 10 / 15 m läuft (LU):', [0, 1, 2, 3, 4].map((l) => `Stufe ${l}: ${(near(l, 0) - near(l, 10)).toFixed(1)} / ${(near(l, 0) - near(l, 15)).toFixed(1)}`).join(' | '));
  for (const [k, knob] of [[0, 0.5], [1, 1]]) {
    console.log(`\nRegler ${knob}: Anteil der Zeitpunkte, an denen ein Schritt sicher hörbar ist, in % (in Klammern ohne Platz-Filter)\nStufe |` + FAR.map((d) => `      ${`${d} m`.padEnd(10)}`).join('|') + '|  10 m: Stein Metall Holz | Mitte / schlechteste 5 % in dB');
    for (let level = 0; level < 5; level++) {
      const at = (foe) => T[all.findIndex((a) => a.level === level && a.foe === foe)][k], cell = FAR.map((d) => { const a = audible(steps(d), at(d), { tries: 60 }), b = audible(steps(d), at(0), { tries: 40 }); out.rows.push({ knob, level, d, share: a.share, off: b.share, mid: a.mid, low: a.low }); return [a, b]; });
      console.log(`  ${level}   |` + cell.map(([a, b]) => ` ${pct(a.share)}  (${pct(b.share)})   `).join('|') + '| ' + WOODS.map((m) => pct(audible(steps(10, m), at(10)).share)).join('   ') + `          | ${cell[1][0].mid.toFixed(1)} / ${cell[1][0].low.toFixed(1)}`);
    }
    for (const n of ['wand', 'ich', ...Object.keys(EVENTS)]) console.log(({ ich: 'eigene Schritte', wand: '10 m, Wand davor' }[n] ?? n).padEnd(17), [0, 1, 2, 3, 4].map((level) => { const a = audible(EVENTS[n] ? ducked(n) : steps(n), T[all.findIndex((q) => q.level === level && q.foe === (n === 'wand' ? 10 : 0))][k], { tries: EVENTS[n] ? 200 : 60 }); out.rows.push({ knob, level, d: n, share: a.share, low: a.low }); return `${pct(a.share)} % (${a.low.toFixed(0)} dB)`; }).join(' | '));
  }
  // Umgekehrt: Bleibt von der Musik etwas übrig, wenn ich draufhalte?
  const fight = await L.songs([0, 1, 2, 3, 4].map((level) => ({ level, fire: true, seconds: 14 })));
  console.log('\nDauerfeuer und Musik bei Regler 0,5 (LUFS), dazu Anteil der Zeit, in der Musik neben dem Feuer hörbar bleibt');
  fight.forEach(([gun, mus], level) => { const G = threshold(gun.E, strict), one = [], n = mus.E.length / B / 2; for (let t = 0; t + 10 < n; t += 10) one.push(margin(mus.E.subarray(t * 2 * B, (t + 10) * 2 * B), G, t) >= NEED); const share = one.filter(Boolean).length / one.length; out.rows.push({ fight: level, gun: gun.lufs, music: mus.lufs, share }); console.log(`Stufe ${level}: Feuer ${gun.lufs.toFixed(1)}, Musik ${mus.lufs.toFixed(1)}, Abstand ${(gun.lufs - mus.lufs).toFixed(1)} LU, Musik hörbar in ${pct(share)} % der Zehntelsekunden`); });
  console.log(`\nFertig nach ${sec()} s`);
  if (process.argv.includes('--spuren')) {
    const list = []; for (let level = 0; level < 5; level++) for (const only of L.info.stems) if (STEMS[only].db[level] !== null) list.push({ level, only, knobs: [0.5], seconds: 22 });
    console.log('\nNur diese Spur neben Schritten in 10 m, Regler 0,5, ohne Platz-Filter: Anteil sicher hörbar in % (– = stumm)\n' + ' '.repeat(8) + [0, 1, 2, 3, 4].map((l) => `Stufe ${l}`).join('  '));
    const solo = await L.songs(list); for (const only of L.info.stems) console.log(only.padEnd(8) + [0, 1, 2, 3, 4].map((level) => { const q = solo[list.findIndex((x) => x.level === level && x.only === only)]?.[0]; return q ? pct(audible(steps(10), threshold(q.E, strict), { tries: 60 }).share).padEnd(7) : '   –   '; }).join('  '));
  }
  if (arg('--json')) writeFileSync(arg('--json'), JSON.stringify(out, null, 1));
  await L.close();
}
