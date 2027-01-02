// Alles, was über die Leitung geht. Zustände binär, Ereignisse als JSON. Ohne DOM, ohne Node, ohne Zustand auf Modulebene.
//
// Frame: [u16 Länge des Zustands][Zustand][JSON-Text der Ereignisse]
// Zustand vom Client: ein eigener Kämpfer (packMe). Zustand vom Match: alle Kämpfer (packAll).
// Zeiten sind Millisekunden auf der Uhr des Matches (float64), damit nichts überläuft und nichts ruckelt.

import { LEVELS } from '../../../js/flow.js';
import { M } from '../../../js/move.js';

export const PROTO = 3; // 2: welcome kann noch einmal kommen, wenn der Raum umzieht, 3: Admin-Panel
// Fassung des Spiels. Im Paket für die Webseite (tools/pages.sh) liegen alle Skripte in einem Ordner v-<Zeit>-<Prüfsumme>, den lesen Seite und Raum aus ihrer eigenen Adresse. Sonst ist sie leer.
export const BUILD = /\/v-([^/]+)\//.exec(import.meta.url)?.[1] ?? '';
// PROTO ändert sich nur mit der Übertragung. Hat einer eine umgebaute Karte oder andere Waffenwerte, spielten beide still aneinander vorbei, deshalb muss auch die Fassung stimmen.
// -> null = passt oder eine ist unbekannt, 'old' = theirs ist älter, 'ahead' = theirs ist neuer, 'version' = verschieden, aber die Zeit verrät nicht, wer weiter ist
export function against(theirs, ours) {
  if (!theirs || !ours) return null;
  const [[, t, a], [, o, b]] = [theirs, ours].map((s) => /^(?:(\d+)-)?(.*)$/s.exec(s));
  return a === b ? null : !t || !o || t === o ? 'version' : t < o ? 'old' : 'ahead';
}
export const MAX_IN = 6000;      // größter Frame, den das Match von einem Client annimmt
export const LOW = M.low, HIGH = M.tall; // Körperhöhe geduckt und aufrecht

export const FLAG = {
  ground: 1, slide: 2, low: 4, run: 8, left: 16, hook: 32, fire: 64, reload: 128, // left: Wand ist links vom Lauf (run.side = 1)
  alive: 256, safe: 512, mantle: 1024, away: 2048, surf: 4096,
};
const FLOW = 13;                 // ab diesem Bit steht die Stufe des Schwungs, 0 bis 7

const enc = new TextEncoder(), dec = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
const TURN = 65536 / (Math.PI * 2), TILT = 32767 / (Math.PI / 2);
const i16 = (x) => (x < -32768 ? -32768 : x > 32767 ? 32767 : Math.round(x)) || 0;
const i8 = (x) => (x < -1 ? -127 : x > 1 ? 127 : Math.round(x * 127)) || 0; // -1..1
const u8 = (x) => (x < 0 ? 0 : x > 255 ? 255 : Math.round(x)) || 0;
const u16 = (x) => (x < 0 ? 0 : x > 65535 ? 65535 : Math.round(x)) || 0;

/* ------------------------------------------------------------------ Frame */
export function pack(state, events) {
  const n = state ? state.length : 0, e = events ? enc.encode(events) : null;
  if (n > 65535) throw new Error('Zustand zu groß');
  const out = new Uint8Array(2 + n + (e ? e.length : 0));
  out[0] = n & 255; out[1] = n >> 8;
  if (n) out.set(state, 2);
  if (e) out.set(e, 2 + n);
  return out;
}

// -> [Uint8Array | null, string | null], wirft bei Müll
export function unpack(bytes) {
  // Textframes kommen auf Cloudflare als String an, und new Uint8Array('2000000000') wären 2 GB
  if (typeof bytes !== 'object') throw new Error('kein Binär-Frame');
  if (!(bytes instanceof Uint8Array)) bytes = new Uint8Array(bytes);
  if (bytes.length < 2) throw new Error('zu kurz');
  const n = bytes[0] | (bytes[1] << 8);
  if (2 + n > bytes.length) throw new Error('abgeschnitten');
  return [n ? bytes.subarray(2, 2 + n) : null, bytes.length > 2 + n ? dec.decode(bytes.subarray(2 + n)) : null];
}

const view = (b) => new DataView(b.buffer, b.byteOffset, b.byteLength);
const fits = (n, b) => { if (n !== b.byteLength) throw new Error('falsche Länge'); };

/* -------------------------------------------------- ein Kämpfer im Bild
   { t, life, x,y,z, vx,vy,vz, yaw, pitch, flags, slot, ads, hx,hy,hz (Haken), nx,ny,nz (Schräge beim Surfen) } */
const BODY = 26; // ohne Haken und Schräge
const extra = (flags) => (flags & FLAG.hook ? 12 : 0) + (flags & FLAG.surf ? 3 : 0);

function putBody(d, o, p) {
  d.setFloat32(o, p.x, true); d.setFloat32(o + 4, p.y, true); d.setFloat32(o + 8, p.z, true);
  d.setInt16(o + 12, i16(p.vx * 256), true); d.setInt16(o + 14, i16(p.vy * 256), true); d.setInt16(o + 16, i16(p.vz * 256), true);
  d.setUint16(o + 18, Math.round(p.yaw * TURN) & 65535, true);
  d.setInt16(o + 20, i16(p.pitch * TILT), true);
  d.setUint16(o + 22, p.flags & 65535, true);
  d.setUint8(o + 24, u8(p.slot)); d.setUint8(o + 25, u8(p.ads * 255));
  o += BODY;
  if (p.flags & FLAG.hook) { d.setFloat32(o, p.hx, true); d.setFloat32(o + 4, p.hy, true); d.setFloat32(o + 8, p.hz, true); o += 12; }
  if (p.flags & FLAG.surf) { d.setInt8(o, i8(p.nx)); d.setInt8(o + 1, i8(p.ny)); d.setInt8(o + 2, i8(p.nz)); o += 3; }
  return o;
}

function getBody(d, o, p) {
  p.x = d.getFloat32(o, true); p.y = d.getFloat32(o + 4, true); p.z = d.getFloat32(o + 8, true);
  p.vx = d.getInt16(o + 12, true) / 256; p.vy = d.getInt16(o + 14, true) / 256; p.vz = d.getInt16(o + 16, true) / 256;
  p.yaw = d.getUint16(o + 18, true) / TURN; if (p.yaw > Math.PI) p.yaw -= Math.PI * 2;
  p.pitch = d.getInt16(o + 20, true) / TILT;
  p.flags = d.getUint16(o + 22, true);
  p.slot = d.getUint8(o + 24); p.ads = d.getUint8(o + 25) / 255;
  p.hx = p.hy = p.hz = p.nx = p.ny = p.nz = 0;
  o += BODY;
  if (p.flags & FLAG.hook) { p.hx = d.getFloat32(o, true); p.hy = d.getFloat32(o + 4, true); p.hz = d.getFloat32(o + 8, true); o += 12; }
  if (p.flags & FLAG.surf) { p.nx = d.getInt8(o) / 127; p.ny = d.getInt8(o + 1) / 127; p.nz = d.getInt8(o + 2) / 127; o += 3; }
  return o;
}

/* ------------------------------------------------- Client -> Match
   head = { seq, ack, ackAge }: eigene laufende Nummer, letzte Nummer vom Match und wie lange (ms) die schon hier liegt.
   p = Kämpfer oder null (tot oder noch nicht im Spiel, dann nur Lebenszeichen) */
export function packMe(head, p) {
  const b = new Uint8Array(16 + (p ? BODY + extra(p.flags) : 0)), d = view(b);
  d.setUint8(0, p ? 1 : 2); d.setUint8(1, p ? p.life & 255 : 0);
  d.setUint16(2, head.seq & 65535, true); d.setUint16(4, head.ack & 65535, true); d.setUint16(6, u16(head.ackAge * 8), true);
  d.setFloat64(8, p ? p.t : 0, true);
  if (p) putBody(d, 16, p);
  return b;
}

export function readMe(b) {
  const d = view(b), kind = d.getUint8(0);
  if (kind !== 1 && kind !== 2) throw new Error('unbekannter Zustand');
  const head = { seq: d.getUint16(2, true), ack: d.getUint16(4, true), ackAge: d.getUint16(6, true) / 8 };
  if (kind === 2) { fits(16, b); return { head, p: null }; }
  const p = { t: d.getFloat64(8, true), life: d.getUint8(1) };
  fits(getBody(d, 16, p), b);
  for (const k of ['t', 'x', 'y', 'z', 'hx', 'hy', 'hz']) if (!Number.isFinite(p[k])) throw new Error('keine Zahl');
  return { head, p };
}

/* ------------------------------------------------- Match -> Client
   head = { seq, time, ack, ackAge }, list = [{ idx, hp, ...Kämpfer }]. ack und ackAge sind je Client anders, dafür gibt es stamp(). */
export function packAll(head, list) {
  let n = 18;
  for (const p of list) n += 7 + BODY + extra(p.flags);
  const b = new Uint8Array(n), d = view(b);
  d.setUint8(0, 3); d.setUint8(1, list.length);
  d.setUint16(2, head.seq & 65535, true); d.setUint16(4, head.ack & 65535, true); d.setUint16(6, u16(head.ackAge * 8), true);
  d.setFloat64(8, head.time, true); d.setUint16(16, 0, true);
  let o = 18;
  for (const p of list) {
    d.setUint8(o, p.idx); d.setUint8(o + 1, p.life & 255); d.setUint8(o + 2, u8(Math.ceil(p.hp)));
    d.setFloat32(o + 3, head.time - p.t, true); // Alter der Probe
    o = putBody(d, o + 7, p);
  }
  return b;
}

// Trägt Quittung und Laufzeit für einen Client in eine Kopie ein
export function stamp(b, ack, ackAge) {
  const c = new Uint8Array(b), d = view(c); // slice() wäre bei einem Buffer keine Kopie
  d.setUint16(4, ack & 65535, true); d.setUint16(6, u16(ackAge * 8), true);
  return c;
}

export function readAll(b) {
  const d = view(b);
  if (d.getUint8(0) !== 3) throw new Error('unbekannter Zustand');
  const n = d.getUint8(1);
  const head = { seq: d.getUint16(2, true), ack: d.getUint16(4, true), ackAge: d.getUint16(6, true) / 8, time: d.getFloat64(8, true) };
  const list = [];
  let o = 18;
  for (let i = 0; i < n; i++) {
    const p = { idx: d.getUint8(o), life: d.getUint8(o + 1), hp: d.getUint8(o + 2), t: head.time - d.getFloat32(o + 3, true) };
    o = getBody(d, o + 7, p);
    list.push(p);
  }
  fits(o, b);
  return { head, list };
}

// Abstand zweier u16-Nummern mit Überlauf: newer(5, 65535) = 6
export const newer = (a, b) => ((a - b + 32768) & 65535) - 32768;

/* ------------------------------------------------- fighter <-> Kämpfer im Bild */
const SLOW = 3; // darunter verrät das Tempo nicht mehr, wo die Wand ist (ein Wandlauf endet bei 3,5 m/s)

export function fromFighter(f, t, life, out = {}) {
  const s = f.s;
  let flags = f.alive === false ? 0 : FLAG.alive;
  if (s.ground) flags |= FLAG.ground;
  if (s.sliding) flags |= FLAG.slide;
  if (s.h < HIGH - 0.01) flags |= FLAG.low;
  if (s.run) {
    // Seite vom Lauf aus gesehen: Ein Raketentreffer kann ihn umdrehen, s.run.side bleibt dann stehen
    const side = s.run.z * s.vx - s.run.x * s.vz;
    flags |= FLAG.run | ((Math.abs(side) > SLOW ? side : s.run.side) > 0 ? FLAG.left : 0);
  }
  if (s.hook) flags |= FLAG.hook;
  if (s.mantle) flags |= FLAG.mantle;
  if (s.surf > M.surfMin) flags |= FLAG.surf;
  if (f.inp?.fire) flags |= FLAG.fire;
  if (f.w?.rel) flags |= FLAG.reload;
  if (f.flow) flags |= f.flow.level << FLOW;
  out.t = t; out.life = life;
  out.x = s.x; out.y = s.y; out.z = s.z; out.vx = s.vx; out.vy = s.vy; out.vz = s.vz;
  out.yaw = f.yaw; out.pitch = f.pitch; out.flags = flags; out.slot = f.slot ?? 0; out.ads = f.ads ?? 0;
  out.hx = s.hook ? s.hook.x : 0; out.hy = s.hook ? s.hook.y : 0; out.hz = s.hook ? s.hook.z : 0;
  out.nx = s.surfX ?? 0; out.ny = s.surfY ?? 0; out.nz = s.surfZ ?? 0;
  return out;
}

// Schreibt ein Bild in f.s, f.yaw, f.pitch, f.slot, f.ads. time ist f.s.time in Sekunden.
export function toFighter(f, p, time) {
  const s = f.s, air = !(p.flags & FLAG.ground), dt = Math.max(0, time - s.time);
  s.time = time;
  if (air && s.ground) s.leftT = time;
  if (!air && !s.ground) { s.landT = time; s.airBefore = time - s.leftT; }
  s.x = p.x; s.y = p.y; s.z = p.z; s.vx = p.vx; s.vy = p.vy; s.vz = p.vz;
  s.ground = !air;
  if (!air) s.groundY = p.y;
  s.sliding = !!(p.flags & FLAG.slide);
  s.h = p.flags & FLAG.low ? LOW : HIGH;
  if (p.flags & FLAG.run) {
    // Wandnormale: quer zur Laufrichtung, von der Wand weg. Steht er, bleibt die alte, ganz am Anfang hilft der Blick.
    const v = Math.hypot(p.vx, p.vz), side = p.flags & FLAG.left ? 1 : -1;
    s.run ??= { x: Math.cos(p.yaw) * side, z: -Math.sin(p.yaw) * side, side, t: time };
    s.run.side = side;
    if (v > SLOW) { s.run.x = -p.vz / v * side; s.run.z = p.vx / v * side; }
  } else s.run = null;
  if (p.flags & FLAG.hook) {
    s.hook ??= { x: 0, y: 0, z: 0, t: time, len: 0 };
    s.hook.x = p.hx; s.hook.y = p.hy; s.hook.z = p.hz;
  } else s.hook = null;
  if (p.flags & FLAG.surf) {
    s.surf = Math.max(M.surfMin + 0.01, s.surf + (dt < 0.5 ? dt : 0)); s.surfT = time;
    s.surfX = p.nx; s.surfY = p.ny; s.surfZ = p.nz;
  } else s.surf = 0;
  s.mantle = p.flags & FLAG.mantle ? (s.mantle ?? { y: p.y, vx: p.vx, vz: p.vz, end: time + 0.5 }) : null;
  f.yaw = p.yaw; f.pitch = p.pitch; f.slot = p.slot; f.ads = p.ads;
  if (f.flow) f.flow.level = Math.min(LEVELS.length - 1, (p.flags >> FLOW) & 7);
}
