// Clip vom Kill der Runde ohne Browser: Ausschnitt, MP4, Knopf, Abbruch, Speichern. Aufruf: node test/clip.test.mjs
import { World, makeBrush } from '../js/world.js';
import { createBus } from '../js/bus.js';
import { createReplay } from '../js/show.js';
import { createFilm, fitClip, tidyMp4, fileName, LEAD, TAIL, LEAST, MOST } from '../js/clip.js';

let bad = 0;
const ok = (c, t, x = '') => { if (!c) bad++; console.log(c ? 'ok    ' : 'FEHLER', t, x); };
const near = (a, b, e = 1e-3) => Math.abs(a - b) <= e;

/* ---- Ausschnitt: ein Held läuft geradeaus und trifft einmal */
const W = 21, SLOTS = 16;
const floor = makeBrush([[-90, -1, -90], [90, -1, -90], [90, -1, 90], [-90, -1, 90], [-90, 0, -90], [90, 0, -90], [90, 0, 90], [-90, 0, 90]], [[0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]], { foot: 'stone' });
const map = { id: 'probe', solids: [floor] }, stage = { map, world: new World([floor]), camera: { position: { x: 0, y: 0, z: 0, set() {} }, rotation: { set() {} } }, setFov() {} };
function tape(before, after = 1.2) {
  const n = Math.round((before + after) * 62), T = Array.from({ length: n + 1 }, (_, i) => 100 + i / 62), D = new Float32Array(T.length * SLOTS * W), C = new Float32Array(T.length * 14);
  T.forEach((t, i) => { for (const [k, z] of [[0, 0], [1, -9]]) { const o = i * SLOTS * W + k * W; D[o] = k && t > 100 + before ? 0 : 1; D[o + 1] = (t - 100) * 3; D[o + 3] = z; D[o + 9] = 1.8; D[o + 10] = 1; } C[i * 14] = i; });
  const kill = { from: 'me', to: 'b1', slot: 0, x: before * 3, y: 0, z: -9, tags: [], points: 100 };
  return { T, D, C, t: 100 + before, by: 'me', to: 'b1', tags: [], count: 1, who: [{ id: 'me', name: 'Ich', skin: 0 }, { id: 'b1', name: 'Bot', skin: 1 }], log: [[100.1, 'shot', { id: 'me' }], [100 + before, 'kill', kill]] };
}
const real = (clip) => { const R = createReplay({ ...stage, clip, bus: createBus() }); let s = 0; while (!R.done) { R.update(1 / 60); s += 1 / 60; } return s; };
{
  const kurz = tape(4.4), lang = tape(7.7), a = fitClip(kurz, stage), b = fitClip(lang, stage), sec = real(b) + LEAD + TAIL;
  ok(a === kurz, 'Ein normaler Clip bleibt ganz', `${(real(a) + LEAD + TAIL).toFixed(2)} s`);
  ok(real(lang) + LEAD + TAIL > MOST && sec <= MOST && sec > MOST - 0.2, 'Ein langer wird vorne gekürzt', `${sec.toFixed(2)} s`);
  ok(b.D.length / b.T.length === SLOTS * W && b.C.length / b.T.length === 14 && b.C[0] === lang.T.indexOf(b.T[0]) && b.t === lang.t, 'Bewegung, Paket und Zeiten passen danach noch zusammen');
  ok(b.log.length === 1 && b.log[0][1] === 'kill', 'Der Treffer bleibt drin, Schüsse von davor nicht');
}
/* ---- Dateiname */
ok(fileName('kill-der-runde', 'video/mp4', new Date(2026, 11, 30)) === 'hops-kill-der-runde-2026-12-30.mp4' && fileName('kill-der-runde', 'video/webm', new Date(2027, 0, 2)) === 'hops-kill-der-runde-2027-01-02.webm', 'Dateiname mit Datum');

/* ---- MP4: so zerstückelt, wie Chrome es schreibt (Naht mit geratener Dauer, beide Spuren ab null) */
const u32 = (...n) => Buffer.concat(n.map((x) => { const b = Buffer.alloc(4); b.writeUInt32BE(x >>> 0); return b; })), box = (type, ...kids) => { const b = Buffer.concat(kids); return Buffer.concat([u32(b.length + 8), Buffer.from(type, 'latin1'), b]); };
function chopped({ late = 0 } = {}) { // 2 s Bild mit 50 Bildern je Sekunde, Ton in Päckchen zu 0,1 s, der erst nach late Sekunden beginnt
  const trak = (id, rate, head) => box('trak', box('tkhd', u32(0x01000003, 0, 0, 0, 0, id, 0, 0, 77), Buffer.alloc(60)), box('mdia', box('mdhd', u32(0x01000000, 0, 0, 0, 0, rate, 0, 77, 0)), box('hdlr', u32(id)), box('minf', box(head, u32(0)), box('dinf', u32(0)), box('stbl', box('stsd', u32(id, 1, 2, 3)), box('stts', u32(0, 0))))));
  const parts = [box('ftyp', Buffer.from('isom')), box('moov', box('mvhd', u32(0x01000000, 0, 0, 0, 0, 1000, 0, 77), Buffer.alloc(80)), trak(1, 1000, 'vmhd'), trak(2, 48000, 'smhd'), box('mvex', box('trex', u32(0, 1, 1, 0, 0, 0)), box('trex', u32(0, 2, 1, 0, 0, 0))))];
  const audio = Math.round((2 - late) / 0.1);
  for (const [i, f] of [[0, 0], [1, 1]]) {
    const pics = Array.from({ length: 50 }, (_, k) => i * 50 + k), snds = Array.from({ length: audio }, (_, k) => k).filter((k) => (k < 10) === !f), pic = (k) => Buffer.alloc(3 + k % 5, k), snd = (k) => Buffer.alloc(4, 200 + k);
    const make = (o1, o2) => box('moof', box('mfhd', u32(0, i)), box('traf', box('tfhd', u32(0x20020, 1, 0x1010000)), box('tfdt', u32(0x1000000, 0, i * 1000)), box('trun', u32(0x305, 50, o1, 0x2000000), ...pics.map((k, n) => u32(n === 49 ? 33 : 20, pic(k).length)))),
      box('traf', box('tfhd', u32(0x20020, 2, 0x2000000)), box('tfdt', u32(0x1000000, 0, i * 48000)), box('trun', u32(0x301, snds.length, o2), ...snds.map((k, n) => u32(n === snds.length - 1 ? 1008 : 4800, 4)))));
    const size = make(0, 0).length, vid = Buffer.concat(pics.map(pic));
    parts.push(make(size + 8, size + 8 + vid.length), box('mdat', vid, ...snds.map(snd)));
  }
  return new Uint8Array(Buffer.concat(parts));
}
const tree = (b, a = 0, z = b.length, o = {}) => { while (a < z) { const n = b.readUInt32BE(a), t = b.toString('latin1', a + 4, a + 8); (o[t] ??= []).push(b.subarray(a + 8, a + n)); if (['moov', 'trak', 'mdia', 'minf', 'stbl'].includes(t)) tree(b, a + 8, a + n, o); a += n; } return o; };
const list = (b, at = 8) => Array.from({ length: (b.length - at) / 4 }, (_, i) => b.readUInt32BE(at + i * 4));
{
  const parts = tidyMp4(chopped()), out = Buffer.concat(parts), T = tree(out);
  ok(!T.moof && !T.mvex && T.moov.length === 1 && T.mdat.length === 1 && out.indexOf('moov') < out.indexOf('mdat'), 'Ein Verzeichnis vorn, keine Häppchen mehr');
  const times = T.stts.map((b) => list(b)), dur = times.map((l) => l.reduce((s, x, i) => (i % 2 ? s + x * l[i - 1] : s), 0));
  ok(times[0].slice(-2).join() === '94,20', 'Geratene Dauer an der Naht ist berichtigt', times[0].join(' ')); // die ersten 6 gleichen den Ton aus
  ok(T.mdhd[0].readUInt32BE(16) === dur[0] && T.mdhd[1].readUInt32BE(16) === dur[1] && near(T.mvhd[0].readUInt32BE(28), 2000, 101) && T.tkhd[0].readUInt32BE(32) !== 77, 'Längen stehen richtig in den Köpfen', `${dur[0] / 1000} s Bild, ${dur[1] / 48000} s Ton`);
  // Jedes Bild und jedes Päckchen liegt dort, wo das Verzeichnis es sagt
  let good = 0;
  [0, 1].forEach((k) => { const sizes = list(T.stsz[k], 12), at = list(T.stco[k]), per = list(T.stsc[k]); let n = 0; at.forEach((p, c) => { let m = 0; for (let i = 0; i < per.length; i += 3) if (per[i] <= c + 1) m = per[i + 1]; for (let q = p; m--; n++) { if (out.subarray(q, q + sizes[n]).every((x) => x === (k ? 200 + n : n))) good++; q += sizes[n]; } }); });
  ok(good === 120, 'Alle Bilder und Töne sind da und stehen, wo sie sollen', good); ok(list(T.stss[0]).join() === '1,51' && T.stss.length === 1, 'Schlüsselbilder');
}
for (const late of [0, 0.2]) { // Hier begann der Ton später. Beide enden zusammen, also muss das Standbild am Anfang kürzer werden
  const T = tree(Buffer.concat(tidyMp4(chopped({ late })))), t = list(T.stts[0]), sec = t.reduce((s, x, i) => (i % 2 ? s + x * t[i - 1] : s), 0) / 1000;
  ok(near(sec, 1.9 - late, 0.002), `Ton ${late} s später: Bild und Ton enden zusammen`, `${sec} s`);
}
ok(tidyMp4(new Uint8Array(box('ftyp', Buffer.from('isom')))) === null && tidyMp4(new Uint8Array(Buffer.concat([box('ftyp', u32(0)), box('moov', box('mvhd', u32(0)))]))) === null, 'Eine Datei, die schon in Ordnung ist, bleibt, wie sie ist');

/* ---- Knopf und Aufnahme, mit gerade so viel Browser wie nötig */
class El { constructor() { this.style = {}; this.childNodes = ['alt']; } replaceChildren(...k) { this.childNodes = k; } getContext() { return new Proxy({}, { get: (o, k) => o[k] ?? (k === 'measureText' ? () => ({ width: 100 }) : () => {}), set: (o, k, v) => { o[k] = v; return true; } }); } captureStream() { return { list: [{ stop: () => { ends++; } }], addTrack(t) { this.list.push(t); }, getTracks() { return this.list; } }; } click() { clicks.push(this.download); } }
let ends = 0, clicks = [], recs = [];
const hint = new El();
class Rec { constructor(stream, o) { Object.assign(this, { stream, o, state: 'inactive' }); recs.push(this); } start() { this.state = 'recording'; } stop() { this.state = 'inactive'; this.ondataavailable?.({ data: new Blob([new Uint8Array(3e4)]) }); this.onstop?.(); } static isTypeSupported(t) { return Rec.can.test(t); } }
Rec.can = /webm/;
Object.assign(globalThis, { document: { createElement: () => new El(), querySelector: () => hint, addEventListener() {} }, HTMLCanvasElement: El, MediaRecorder: Rec });
URL.createObjectURL = () => 'blob:x'; URL.revokeObjectURL = () => {};
const tick = () => new Promise((r) => setTimeout(r, 5)), film = () => { const bus = createBus(), F = createFilm({ canvas: { width: 1920, height: 1080 }, sound: {}, bus }); F.bus = bus; return F; };
// Spielt wie js/main.js: Zeit abfragen, Wiederholung weiter, malen. Gibt die Sekunden zurück.
const roll = (F, show, sec = 20) => { let t = 0; for (; F.on && t < sec; t += 1 / 60) { const dt = F.pace(1 / 60, show.done); if (!F.on) break; show.update(dt); F.frame(); } return t; };
const words = { name: 'Ich', text: '' };
{
  const F = film(); let back = 0; F.onEnd = () => { back++; };
  await F.set(null); ok(F.state === null, 'Ohne Kill kein Knopf');
  await F.set(tape(4.4), words); ok(F.state === 'bereit', 'Mit Kill ist er da');
  const show = F.begin(stage); ok(F.on && show && hint.childNodes[0] !== 'alt', 'Aufnahme läuft, der Hinweis steht da');
  const sec = roll(F, show); await tick();
  ok(sec > LEAST && sec <= MOST + 0.05 && show.done, 'Länge zwischen 5 und 9 s', `${sec.toFixed(2)} s`);
  ok(back === 1 && F.state === 'fertig' && /^hops-kill-der-runde-\d{4}-\d\d-\d\d\.webm$/.test(clicks[0]) && hint.childNodes[0] === 'alt', 'Danach gespeichert und zurück zur Tafel', clicks[0]);
  await F.save(); ok(clicks.length === 2 && recs.length === 1, 'Noch ein Klick speichert dieselbe Datei');
  F.bus.emit('match', { phase: 'play' }); ok(F.state === null && F.file === null, 'Neue Runde, neuer Clip');
}
{
  const F = film(), n = clicks.length; await F.set(tape(0.8), words); const sec = roll(F, F.begin(stage)); ok(near(sec, LEAST, 0.1), 'Ein sehr kurzer Clip hält am Ende still, bis 5 s voll sind', `${sec.toFixed(2)} s`); await tick();
  await F.set(tape(4.4), words); roll(F, F.begin(stage), 2); const e = ends; F.stop(); await tick();
  ok(!F.on && ends > e && clicks.length === n + 1 && F.state === 'bereit' && recs.at(-1).state === 'inactive', 'Abbrechen: nichts gespeichert, alles angehalten');
  const show = F.begin(stage); let next = false; for (let i = 0; i < 900 && F.on; i++) show.update(F.pace(1 / 60, show.done)), F.frame(); F.set(null); next = F.state === null; await tick();
  ok(next && F.state === null && F.file === null, 'Fängt die nächste Runde an, während gespeichert wird, bleibt nichts hängen');
}
{ // Der Encoder steigt mitten in der Aufnahme aus: zurück zur Tafel, beim nächsten Klick ist das nächste Format dran
  const F = film(), n = clicks.length, warn = console.warn; let back = 0; F.onEnd = () => { back++; F.stop(); }; console.warn = () => {}; Rec.can = /webm/;
  await F.set(tape(4.4), words); roll(F, F.begin(stage), 1); const r = recs.at(-1), was = r.o.mimeType, err = r.onerror; err({ target: r }); await tick();
  F.begin(stage); ok(back === 1 && F.on && recs.at(-1).o.mimeType !== was && clicks.length === n, 'Fehler im Encoder: zurück zur Tafel, dann das nächste Format', `${was} -> ${recs.at(-1).o.mimeType}`);
  err({ target: r }); ok(back === 1, 'Ein später Fehler der alten Aufnahme stört die neue nicht'); F.stop(); console.warn = warn;
}
{ // Der Rekorder lässt sich anlegen, aber nicht starten: nicht im Standbild hängen, sondern zurück zur Tafel und das nächste Format nehmen
  const F = film(), warn = console.warn, start = Rec.prototype.start; let back = 0; F.onEnd = () => { back++; F.stop(); }; console.warn = () => {}; Rec.can = /webm/;
  Rec.prototype.start = () => { throw new Error('There was an error starting the MediaRecorder.'); };
  await F.set(tape(4.4), words); const show = F.begin(stage), was = recs.at(-1).o.mimeType; let threw = 0;
  for (let i = 0; i < 300 && F.on; i++) { F.pace(1 / 60, show.done); try { F.frame(); } catch { threw++; } }
  Rec.prototype.start = start; F.stop(); F.begin(stage);
  ok(back === 1 && !threw && recs.at(-1).o.mimeType !== was, 'Rekorder startet nicht: zurück zur Tafel, dann das nächste Format', `${threw} Ausnahmen, ${was} -> ${recs.at(-1).o.mimeType}`); F.stop(); console.warn = warn;
}
{ // Ohne laufenden Ton gibt es keine Tonspur. Dann darf auch keine im Format stehen, Firefox wartet sonst für immer auf sie und das Speichern hängt
  const node = () => ({ connect() {}, disconnect() {}, gain: { setValueAtTime() {}, linearRampToValueAtTime() {}, setTargetAtTime() {} } }), types = []; Rec.can = /vp8/;
  for (const state of ['running', 'suspended']) {
    const context = { state, currentTime: 0, createGain: node, createMediaStreamDestination: () => ({ stream: { getAudioTracks: () => [{ stop() {} }] } }) }, F = createFilm({ canvas: { width: 1920, height: 1080 }, sound: { mix: node(), context }, bus: createBus() });
    await F.set(tape(4.4), words); F.begin(stage); types.push(`${recs.at(-1).o.mimeType} ${recs.at(-1).stream.getTracks().length}`); F.stop();
  }
  ok(types[0] === 'video/webm;codecs=vp8,opus 2' && types[1] === 'video/webm;codecs=vp8 1', 'Format und Spuren passen zusammen, mit Ton und ohne', types.join(' | '));
}
{ // In Claude
  const asked = []; let fail = true; globalThis.claude = { use: async (n) => n === 'downloads' && { save: async (x) => { asked.push(x); if (fail) throw new Error('abgelehnt'); } } };
  const F = film(), n = clicks.length, warn = console.warn; console.warn = () => {}; await F.set(tape(4.4), words); roll(F, F.begin(stage)); await tick(); console.warn = warn;
  const r = recs.length; ok(F.state === 'bereit' && F.file && asked[0].filename.endsWith('.webm') && asked[0].data.size > 2e4, 'Abgelehnt: Die Datei bleibt da');
  fail = false; await F.save(); ok(F.state === 'fertig' && asked.length === 2 && recs.length === r && clicks.length === n, 'Der nächste Klick fragt noch mal, ohne neue Aufnahme und ohne Link');
  globalThis.claude = { use: async () => null }; await F.set(tape(4.4), words); ok(F.state === null, 'Ohne Freigabe kein Knopf'); delete globalThis.claude;
  Rec.can = /./; await F.set(tape(4.4), words); F.begin(stage); ok(/^video\/mp4;codecs=avc1.*mp4a/.test(recs.at(-1).o.mimeType), 'MP4 mit AAC zuerst', recs.at(-1).o.mimeType); F.stop();
  Rec.can = /nichts/; await F.set(tape(4.4), words); ok(F.state === null, 'Kein Format, kein Knopf'); delete globalThis.MediaRecorder; await F.set(tape(4.4), words); ok(F.state === null, 'Kein MediaRecorder, kein Knopf');
}
console.log(bad ? `\n${bad} Fehler` : '\nalles gut');
process.exit(bad ? 1 : 0);
