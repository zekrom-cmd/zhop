// Den Kill der Runde als Video speichern. Dafür läuft die Wiederholung noch einmal: Jedes Bild geht auf eine eigene Leinwand, der Ton kommt aus dem Klangmodul.
// Aufgenommen wird nur auf Klick, sonst kostet das hier nichts. Wer die Schritte auslöst, steht in js/main.js (shoot).
import { createReplay } from './show.js';
import { clamp } from './math.js';

const W = 1280, H = 720;
export const LEAD = 0.3, TAIL = 0.5, LEAST = 5, MOST = 9; // s: Standbild am Anfang und am Ende, kürzester und längster Clip
const GAP = 0.013; // s zwischen zwei Bildern. Bei 120 und 144 Hz ist das jedes zweite, so bleibt der Abstand gleichmäßig
// MP4 mit H.264 und AAC spielt jedes Handy ab. Ohne AAC lieber WebM als ein MP4 mit fremdem Ton. VP9 vor VP8, denn VP8 lässt in Chrome die meisten Bilder weg (gemessen).
const TYPES = ['video/mp4;codecs=avc1.4D0028,mp4a.40.2', 'video/mp4;codecs=avc1.42E028,mp4a.40.2', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'];
const two = (n) => String(n).padStart(2, '0');
export const fileName = (what, type, d = new Date()) => `hops-${what}-${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}.${/mp4/.test(type) ? 'mp4' : /png/.test(type) ? 'png' : 'webm'}`;

/* ------------------------------------------------------------ Ausschnitt */
// Vorne kürzen, bis der Clip mit Zeitlupe und Standbildern höchstens MOST lang ist. Der Treffer bleibt immer drin.
export function fitClip(clip, { world, map }) {
  const mute = { emit() {} }, camera = { position: { x: 0, y: 0, z: 0, set() {} }, rotation: { set() {} } };
  const R = createReplay({ clip, bus: mute, world, map, camera, setFov() {} });
  let sec = LEAD + TAIL;
  while (!R.done && sec < 60) { R.update(1 / 60); sec += 1 / 60; }
  const from = clip.T[0] + sec - MOST + 0.03, i = clip.T.findIndex((t) => t >= from);
  if (i <= 0 || clip.T[i] > clip.t - 1) return clip;
  const rest = (A) => A && A.subarray(i * A.length / clip.T.length);
  return { ...clip, T: clip.T.slice(i), D: rest(clip.D), C: rest(clip.C), log: clip.log.filter((e) => e[0] >= clip.T[i]) };
}

/* ---------------------------------------------------------------- Schild */
// Derselbe Container wie #show in index.html, hier selbst gemalt, denn HTML kommt nicht mit ins Video
const RED = '#e5432a', WHITE = '#f1f0ea', DARK = '#242c33', STENCIL = '"Saira Stencil One", Impact, sans-serif', PLAIN = '"Saira Condensed", "Arial Narrow", sans-serif';
function crate(g, x, y, w, h, u, col, side, low) {
  const rect = (c, a, b, p, q) => { g.fillStyle = c; g.fillRect(a, b, p, q); };
  rect(col, x, y, w, h);
  for (let a = 9; a < w / u - 9; a += 13) { const p = Math.min(1.5, w / u - 9 - a); rect('#ffffff21', x + a * u, y, p * u, h); rect('#00000026', x + (a + 7) * u, y, 1.5 * u, h); rect('#00000012', x + (a + 8.5) * u, y, 4.5 * u, h); }
  rect(col, x + w - 9 * u, y, 9 * u, h);
  rect(low, x, y + h - 5.5 * u, w, 5.5 * u);
  g.save(); g.transform(1, -0.7, 0, 1, x + w, y); // Türseite, liegt in der Tiefe nach rechts oben
  rect(side, 0, 0, 24 * u, h);
  for (const a of [4.3, 8.6, 13.9, 18.2]) rect('#ffffff57', a * u, 0, 1.7 * u, h);
  g.restore();
}
function roof(g, x, y, w, u, col) {
  g.save(); g.transform(1, 0, -1.43, 1, x, y);
  g.fillStyle = col; g.fillRect(0, -16.8 * u, w, 16.8 * u);
  g.fillStyle = '#00000014'; for (let a = 0; a < w; a += 20 * u) g.fillRect(a, -16.8 * u, 2 * u, 16.8 * u);
  g.restore();
}
function paint(g, { name, text }) {
  const u = 0.92, x = 48, foot = H - 40, title = 'KILL DER RUNDE';
  g.clearRect(0, 0, W, H);
  const wide = (font, s) => { g.font = font; return g.measureText(s).width; };
  name = name.toLocaleUpperCase('de');
  const big = `400 ${68 * u}px ${STENCIL}`, line = `700 ${29 * u}px ${PLAIN}`, room = 700 * u;
  const mid = 44 * u * Math.min(1, room / wide(`400 ${44 * u}px ${STENCIL}`, name)), small = 29 * u * Math.min(1, room / wide(line, text || ' '));
  const w = Math.max(wide(big, title), wide(`400 ${mid}px ${STENCIL}`, name), text ? wide(`700 ${small}px ${PLAIN}`, text) : 0) + 60 * u, h2 = (text ? 108 : 72) * u, h1 = 107 * u, y2 = foot - h2, y1 = y2 - 3 * u - h1;
  crate(g, x, y2, w, h2, u, WHITE, '#9f9e9a', '#c1c0bb');
  roof(g, x, y1, w, u, '#ea6955'); crate(g, x, y1, w, h1, u, RED, '#972c1c', '#b73622');
  for (const a of [x, x + w - 92 * u]) { // Warnstreifen an beiden Enden
    g.save(); g.beginPath(); g.rect(a, y1, 92 * u, 13 * u); g.clip(); g.fillStyle = DARK; g.fillRect(a, y1, 92 * u, 13 * u); g.fillStyle = '#f2ae1e';
    for (let p = -20; p < 110; p += 26.9) { g.beginPath(); g.moveTo(a + p * u, y1 + 13 * u); g.lineTo(a + (p + 13.4) * u, y1 + 13 * u); g.lineTo(a + (p + 32) * u, y1); g.lineTo(a + (p + 18.6) * u, y1); g.fill(); }
    g.restore();
  }
  g.textBaseline = 'alphabetic'; g.textAlign = 'left';
  g.fillStyle = WHITE; g.font = big; g.fillText(title, x + 30 * u, y1 + 81 * u);
  g.fillStyle = DARK; g.font = `400 ${mid}px ${STENCIL}`; g.fillText(name, x + 30 * u, y2 + (text ? 50 : 52) * u);
  g.font = `700 ${small}px ${PLAIN}`; g.fillText(text, x + 30 * u, y2 + 85 * u);
  const v = 0.62, m = `400 ${50 * v}px ${STENCIL}`, mw = wide(m, 'HOPS') + 40 * v, mx = W - 48 - 24 * v - mw, mh = 62 * v;
  roof(g, mx, foot - mh, mw, v, '#ea6955'); crate(g, mx, foot - mh, mw, mh, v, RED, '#972c1c', '#b73622');
  g.fillStyle = WHITE; g.font = m; g.fillText('HOPS', mx + 20 * v, foot - 15 * v);
}

/* ------------------------------------------------------------------- MP4 */
// Chrome schreibt MP4 in Häppchen, mit falschen Längen im Kopf und beiden Spuren ab null, auch wenn der Ton erst 60 ms später kam. Viele Programme mögen das nicht.
// Hier wird daraus eine gewöhnliche Datei: ein Verzeichnis vorn, dahinter Bild und Ton. Beide hören zusammen auf, also werden sie am Ende ausgerichtet.
// Was übrig bleibt, gleicht das Standbild am Anfang aus. Kennt die Funktion den Aufbau nicht, gibt sie null zurück, dann bleibt die Datei, wie sie ist.
const DEEP = new Set(['moov', 'trak', 'mdia', 'minf', 'stbl', 'mvex', 'traf']);
export function tidyMp4(u) {
  const v = new DataView(u.buffer, u.byteOffset, u.length), u32 = (...n) => { const o = new DataView(new ArrayBuffer(n.length * 4)); n.forEach((x, i) => o.setUint32(i * 4, x)); return new Uint8Array(o.buffer); };
  const box = (type, ...kids) => { const o = new Uint8Array(kids.reduce((a, k) => a + k.length, 8)); o.set(u32(o.length)); for (let i = 0; i < 4; i++) o[4 + i] = type.charCodeAt(i); let a = 8; for (const k of kids) { o.set(k, a); a += k.length; } return o; };
  const read = (a, z) => { const list = []; while (a + 8 <= z) { const n = v.getUint32(a), type = String.fromCharCode(...u.subarray(a + 4, a + 8)); if (n < 8 || a + n > z) throw new Error(`Kasten ${type}`); const b = { type, a, p: a + 8, z: a + n, raw: u.subarray(a, a + n) }; if (DEEP.has(type)) b.kids = read(b.p, b.z); list.push(b); a += n; } return list; };
  const get = (b, ...path) => path.reduce((o, type) => o?.kids.find((k) => k.type === type), b);
  // Länge in einem Kopfkasten eintragen. Version 1 hat 64-Bit-Zeiten, deshalb steht sie dort weiter hinten.
  const long = (b, at0, at1, n) => { const o = b.raw.slice(), d = new DataView(o.buffer); if (o[8]) { d.setUint32(at1, 0); d.setUint32(at1 + 4, n); } else d.setUint32(at0, n); return o; };

  const top = read(0, u.length), moov = top.find((b) => b.type === 'moov');
  if (!moov || !top.some((b) => b.type === 'moof')) return null;
  const tracks = moov.kids.filter((b) => b.type === 'trak').map((b) => {
    const T = get(b, 'tkhd'), M = get(b, 'mdia', 'mdhd');
    return { b, id: v.getUint32(T.p + (u[T.p] ? 20 : 12)), rate: v.getUint32(M.p + (u[M.p] ? 20 : 12)), video: !!get(b, 'mdia', 'minf', 'vmhd'), t: 0, dur: [], size: [], key: [], runs: [] };
  });
  const base = new Map(moov.kids.find((b) => b.type === 'mvex')?.kids.filter((b) => b.type === 'trex').map((b) => [v.getUint32(b.p + 4), [12, 16, 20].map((o) => v.getUint32(b.p + o))]));
  const order = [];
  for (const moof of top) if (moof.type === 'moof') for (const traf of read(moof.p, moof.z).filter((b) => b.type === 'traf')) {
    const H = get(traf, 'tfhd'), f = v.getUint32(H.p), T = tracks.find((t) => t.id === v.getUint32(H.p + 4));
    let o = H.p + 8 + (f & 1 ? 8 : 0) + (f & 2 ? 4 : 0);
    if (!T || f & 1) return null;
    // Die Dauer vor einer Naht ist geraten, die Uhrzeit des nächsten Häppchens stimmt
    const D = get(traf, 'tfdt'), now = D ? v.getUint32(D.p + (u[D.p] ? 8 : 4)) : T.t;
    if (T.dur.length) T.dur[T.dur.length - 1] = Math.max(1, T.dur.at(-1) + now - T.t);
    T.t = now;
    const std = (base.get(T.id) ?? [0, 0, 0]).map((x, i) => (f & (8 << i) ? v.getUint32((o += 4) - 4) : x));
    for (const run of traf.kids.filter((b) => b.type === 'trun')) {
      const g = v.getUint32(run.p), n = v.getUint32(run.p + 4);
      if (!(g & 1) || g & 0x800) return null; // Bilder in anderer Reihenfolge kann diese Funktion nicht
      const R = { T, n, at: moof.a + v.getInt32(run.p + 8), len: 0 }, first = g & 4 ? v.getUint32(run.p + 12) : null;
      let q = run.p + 12 + (g & 4 ? 4 : 0);
      for (let i = 0; i < n; i++) {
        const [dur, size, flags] = std.map((x, k) => (g & (0x100 << k) ? v.getUint32((q += 4) - 4) : x));
        T.dur.push(dur); T.size.push(size); T.t += dur; R.len += size;
        if (!((i || first === null ? flags : first) & 0x10000)) T.key.push(T.dur.length);
      }
      T.runs.push(R); order.push(R);
    }
  }
  const sum = (a) => a.reduce((x, y) => x + y, 0), sec = (T) => sum(T.dur) / T.rate, pic = tracks.find((T) => T.video), snd = tracks.find((T) => !T.video);
  if (!pic?.dur.length) return null;
  for (const T of tracks) if (T.dur.length > 1) T.dur[T.dur.length - 1] = T.dur.at(-2);
  if (snd?.dur.length) { // das letzte Päckchen Ton ist mit Stille aufgefüllt und zählt nicht mit
    let d = Math.round(clamp(sec(snd) - snd.dur.at(-1) / snd.rate - sec(pic), -LEAD, LEAD) * pic.rate);
    if (d > 0) pic.dur[0] += d;
    for (let i = 0; d < 0 && i < pic.dur.length; i++) { const k = Math.min(-d, pic.dur[i] - 1); pic.dur[i] -= k; d += k; }
  }
  const live = tracks.filter((T) => T.dur.length), mvhd = moov.kids.find((b) => b.type === 'mvhd'), scale = v.getUint32(mvhd.p + (u[mvhd.p] ? 20 : 12)), ms = (T) => Math.round(sec(T) * scale);
  // Gleiche Werte hintereinander zusammenfassen: [Anzahl, Wert]
  const pack = (a) => a.reduce((o, x) => { if (o.length && o.at(-1)[1] === x) o.at(-1)[0]++; else o.push([1, x]); return o; }, []);
  const head = (start) => {
    let at = start;
    for (const R of order) { R.to = at; at += R.len; }
    return box('moov', long(mvhd, 24, 32, Math.max(...live.map(ms))), ...live.map((T) => {
      const D = (type) => get(T.b, 'mdia', type), I = (type) => get(T.b, 'mdia', 'minf', type), times = pack(T.dur), steps = T.runs.flatMap((R, i) => (i && T.runs[i - 1].n === R.n ? [] : [i + 1, R.n, 1]));
      return box('trak', long(get(T.b, 'tkhd'), 28, 36, ms(T)), box('mdia', box('mdhd', u32(0, 0, 0, T.rate, sum(T.dur), 0x55c40000)), D('hdlr').raw, box('minf', I(T.video ? 'vmhd' : 'smhd').raw, I('dinf').raw, box('stbl', get(T.b, 'mdia', 'minf', 'stbl', 'stsd').raw,
        box('stts', u32(0, times.length, ...times.flat())), ...(T.video ? [box('stss', u32(0, T.key.length, ...T.key))] : []), box('stsc', u32(0, steps.length / 3, ...steps)),
        box('stsz', u32(0, 0, T.size.length, ...T.size)), box('stco', u32(0, T.runs.length, ...T.runs.map((R) => R.to)))))));
    }));
  };
  const ftyp = top[0].raw, size = head(0).length, total = sum(order.map((R) => R.len));
  return [ftyp, head(ftyp.length + size + 8), box('mdat').map((x, i) => (i < 4 ? u32(total + 8)[i] : x)), ...order.map((R) => u.subarray(R.at, R.at + R.len))];
}

/* --------------------------------------------------------------- Aufnahme */
export function createFilm({ canvas, sound, bus }) {
  // state: null = kein Knopf, 'bereit', 'sichert', 'fertig'. on = es wird gerade aufgenommen
  const F = { on: false, state: null, file: null, onEnd: null }, broken = new Set();
  let clip = null, words = null, shelf = null, type = '', rec = null, tap = null, pad = null, g = null, plate = null, t = 0, hold = 0, wait = 0, hint = null;
  const kind = () => (globalThis.MediaRecorder && globalThis.HTMLCanvasElement?.prototype.captureStream ? TYPES.find((x) => !broken.has(x) && MediaRecorder.isTypeSupported(x)) ?? '' : '');

  // Nach der Runde: Gibt es etwas aufzunehmen, und käme die Datei überhaupt beim Spieler an? words = { name, text } fürs Schild
  F.set = async (c, w = null) => {
    clip = c; words = w; F.file = F.state = null; type = kind();
    if (!c || !type) return;
    const { claude } = globalThis;
    try { shelf = await claude?.use?.('downloads') ?? null; } catch { shelf = null; }
    if (clip === c && (shelf || !claude)) F.state = 'bereit'; // in Claude ist der Link mit download gesperrt, dort geht es nur mit der Freigabe
  };
  bus.on('match', (d) => { if (d.phase === 'play') F.set(null); });

  // Startet die Aufnahme und gibt die Wiederholung zurück, die dabei läuft. null = geht gerade nicht
  F.begin = (stage) => {
    if (F.on || F.state !== 'bereit') return null;
    try {
      pad ??= Object.assign(document.createElement('canvas'), { width: W, height: H }); g ??= pad.getContext('2d', { alpha: false }); g.imageSmoothingQuality = 'high';
      plate ??= Object.assign(document.createElement('canvas'), { width: W, height: H }); paint(plate.getContext('2d'), words);
      const show = createReplay({ ...stage, bus, clip: fitClip(clip, stage) }), film = pad.captureStream(), ctx = sound.context, parts = [];
      // Ohne laufenden Ton keine Tonspur: Der Rekorder würde ewig auf sie warten
      if (sound.mix && ctx?.state === 'running') {
        const out = ctx.createMediaStreamDestination(), vol = ctx.createGain(), from = sound.mix;
        vol.gain.setValueAtTime(0, ctx.currentTime); vol.gain.linearRampToValueAtTime(1, ctx.currentTime + LEAD); from.connect(vol); vol.connect(out);
        film.addTrack(out.stream.getAudioTracks()[0]);
        tap = { gain: vol.gain, now: () => ctx.currentTime, off() { from.disconnect(vol); vol.disconnect(); } };
      }
      // Auch im Format darf dann keine stehen, sonst wartet Firefox trotzdem
      rec = new MediaRecorder(film, { mimeType: tap ? type : type.replace(',opus', ''), videoBitsPerSecond: 10e6, audioBitsPerSecond: 160e3 });
      rec.parts = parts; rec.ondataavailable = (e) => parts.push(e.data);
      rec.onerror = (e) => { if (!F.on || e.target !== rec) return; console.warn('Clip:', e.error?.message ?? e); useless(); F.onEnd?.(); }; // nach dem Ende ist es zu spät dafür
      t = hold = 0; wait = 1; F.on = true; label(true);
      return show;
    } catch (e) { console.warn('Clip:', e?.message ?? e); useless(); release(); return null; }
  };
  // Dieses Format kann der Browser doch nicht. Beim nächsten Klick ist das nächste dran, ist keins mehr übrig, verschwindet der Knopf.
  function useless() { broken.add(type); type = kind(); F.state = type ? 'bereit' : null; }
  // Der Hinweis unten rechts, wo sonst „überspringt“ steht. Die Endtafel bleibt, wie sie ist, sie ist nur nicht zu sehen.
  function label(on) {
    const el = document.querySelector('#show i'), ui = document.querySelector('#ui');
    if (on || hint) { ui.inert = on; ui.style.opacity = on ? 0 : ''; }
    if (on) { hint = [...el.childNodes]; const dot = Object.assign(document.createElement('strong'), { textContent: '● ' }); dot.style.color = RED; el.replaceChildren(dot, 'Clip wird aufgenommen, ', Object.assign(document.createElement('kbd'), { textContent: 'Esc' }), 'bricht ab'); } else if (hint) { el.replaceChildren(...hint); hint = null; }
  }
  function release() { F.on = false; label(false); tap?.off(); tap = null; for (const x of rec?.stream.getTracks() ?? []) x.stop(); rec = null; }

  // Wie viel Zeit vergeht in diesem Bild? 0 = Standbild: am Anfang, bis der Rekorder Tritt gefasst hat, und am Ende zum Ausklingen
  F.pace = (dt, done) => {
    if (!F.on) return dt;
    wait += dt;
    if (rec.state === 'inactive' || (t += dt) < LEAD) return 0;
    if (!done) return dt;
    const left = Math.max(TAIL - (hold += dt), LEAST - t);
    if (left < 0.4) tap?.gain.setTargetAtTime(0, tap.now(), 0.1);
    if (left <= 0) finish();
    return 0;
  };
  // Gleich nach stage.render aufrufen, danach ist das Bild in der WebGL-Leinwand weg. Es füllt den Rahmen, was übersteht, fällt weg.
  F.frame = () => {
    if (!F.on || wait < GAP) return;
    wait = 0;
    const { width: w, height: h } = canvas, k = Math.max(W / w, H / h);
    g.drawImage(canvas, (w - W / k) / 2, (h - H / k) / 2, W / k, H / k, 0, 0, W, H); g.drawImage(plate, 0, 0);
    if (rec.state === 'inactive') try { rec.start(); } catch (error) { rec.onerror({ target: rec, error }); } // F.pace wartet auf ihn, sonst stünde das Bild für immer
  };
  // Abbrechen, ohne etwas zu speichern
  F.stop = () => { if (!F.on) return; const r = rec; r.ondataavailable = r.onerror = null; if (r.state !== 'inactive') r.stop(); release(); };
  function finish() {
    const r = rec, was = clip, kindOf = type;
    r.onstop = async () => {
      let data = new Blob(r.parts, { type: kindOf.split(';')[0] });
      if (/mp4/.test(kindOf)) try { const p = tidyMp4(new Uint8Array(await data.arrayBuffer())); if (p) data = new Blob(p, { type: 'video/mp4' }); } catch (e) { console.warn('Clip:', e?.message ?? e); }
      if (clip !== was) return; // inzwischen läuft die nächste Runde
      if (data.size < 2e4) return useless();
      F.file = data; F.save();
    };
    r.stop(); F.state = 'sichert'; release(); F.onEnd?.();
  }
  // Tab weg: Dann steht das Spiel, also steht auch die Aufnahme
  document.addEventListener('visibilitychange', () => { if (rec && rec.state !== 'inactive') if (document.hidden) rec.pause(); else rec.resume(); });

  F.save = async () => {
    const data = F.file, ok = await keep(data, fileName('kill-der-runde', data.type), shelf);
    if (F.file === data) F.state = ok ? 'fertig' : 'bereit'; // abgelehnt: Der nächste Klick speichert die fertige Datei, ohne neue Aufnahme
  };
  return F;
}
// Datei zum Spieler bringen, in Claude über die Freigabe, sonst über einen Link. Auch für js/duell.js
export async function keep(data, filename, shelf) {
  try {
    if (shelf) await shelf.save({ filename, data });
    else { const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(data), download: filename }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 6e4); }
    return true;
  } catch (e) { console.warn('Speichern:', e?.message ?? e); return false; }
}
