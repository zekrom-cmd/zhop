// Geist für Parcours-Maps: nimmt deinen Lauf auf und lässt die beste Runde beim nächsten Versuch als durchsichtige Figur mitlaufen.
// Gibt es noch keine eigene, läuft der Vorläufer der Map mit (entry.ghost in modules/maps) und zeigt den Weg.
// tape = { time, marks: [Sekunden je Checkpoint], skin, name, sum: Prüfsumme der Strecke (js/duell.js), D: Int16Array }, eine Zeile alle STEP Sekunden.
import { M } from './move.js';
import { clamp, lerp, wrap } from './math.js';

export const STEP = 1 / 30, W = 9, LONGEST = 420;
const CM = 100, ANG = 5000, VEL = 100, KEY = 'hops-geist:';
const i16 = (v) => clamp(Math.round(v), -32767, 32767);

/* ------------------------------------------------ Band schreiben und lesen */
export function newTape() {
  const T = { rows: [], marks: [], n: 0 }, was = { t: 0, x: 1e9, y: 0, z: 0 };
  // t = Zeit seit dem Start. Fehlende Zeilen (Ruckler) werden mit dem jetzigen Stand gefüllt.
  T.put = (t, s, yaw, pitch) => {
    if (t > LONGEST) return;
    const surf = !s.run && s.surf > M.surfMin, jump = Math.hypot(s.x - was.x, s.y - was.y, s.z - was.z) > 1;
    while (T.n * STEP <= t + 1e-6) {
      // Die Zeile liegt meist zwischen zwei Ticks
      const k = jump || t - was.t < 1e-6 ? 1 : clamp((T.n * STEP - was.t) / (t - was.t), 0, 1), x = lerp(was.x, s.x, k), y = lerp(was.y, s.y, k), z = lerp(was.z, s.z, k);
      T.n++;
      T.rows.push(i16(x * CM), i16(y * CM), i16(z * CM), i16(wrap(yaw) * ANG), i16(pitch * ANG), i16(s.vx * VEL), i16(s.vy * VEL), i16(s.vz * VEL),
        (s.ground ? 1 : 0) | (s.sliding ? 2 : 0) | (s.run ? 4 : 0) | (s.hook ? 8 : 0) | (surf ? 16 : 0) | (s.mantle ? 32 : 0) | (s.h < M.tall - 0.1 ? 64 : 0) | wallSide(s) << 7);
    }
    was.t = t; was.x = s.x; was.y = s.y; was.z = s.z;
  };
  T.done = (time, more = {}) => ({ time, marks: T.marks.slice(), D: Int16Array.from(T.rows), ...more });
  return T;
}
// Richtung der Wand beim Wandlauf, der Schräge beim Surfen: 32 Himmelsrichtungen reichen
const wallSide = (s) => { const n = s.run ? s.run : s.surf > M.surfMin ? { x: s.surfX, z: s.surfZ } : null; return n ? Math.round((Math.atan2(n.x, n.z) / Math.PI + 1) * 16) % 32 : 0; };

export function pack(tape) {
  const b = new Uint8Array(tape.D.buffer, tape.D.byteOffset, tape.D.byteLength);
  let s = '';
  for (let i = 0; i < b.length; i += 8190) s += String.fromCharCode(...b.subarray(i, i + 8190));
  return { v: 1, time: tape.time, marks: tape.marks, skin: tape.skin, name: tape.name, sum: tape.sum, data: btoa(s) };
}
export function unpack(o) {
  if (o?.v !== 1 || !(o.time > 0) || typeof o.data !== 'string') return null;
  const s = atob(o.data), b = Uint8Array.from(s, (c) => c.charCodeAt(0));
  if (b.length < W * 2 * 10 || b.length % (W * 2)) return null;
  return { time: o.time, marks: Array.isArray(o.marks) ? o.marks : [], skin: o.skin ?? 0, name: o.name ?? '', sum: o.sum, D: new Int16Array(b.buffer) };
}

export const newGhost = (tape, id, color) => ({
  id, name: tape.name, skin: tape.skin, kind: 'replay', ghost: 0, ghostColor: color, alive: true, slot: 4, ads: 0, yaw: 0, pitch: 0, hp: 100, protect: 0, w: null,
  view: { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, h: M.tall, eye: M.eye },
  s: { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, h: M.tall, ground: true, sliding: false, run: null, hook: null, mantle: null, surf: 0, surfX: 0, surfY: 1, surfZ: 0, jumpWallT: -9, lastWall: null, time: 0 },
});

// Kämpfer f auf den Stand zur Zeit t setzen
export function pose(tape, t, f) {
  const D = tape.D, n = D.length / W, k = clamp(t / STEP, 0, n - 1), a = Math.min(n - 2, Math.floor(k)), p = a * W, q = p + W, s = f.s, v = f.view;
  const far = Math.hypot(D[q] - D[p], D[q + 1] - D[p + 1], D[q + 2] - D[p + 2]) > 3 * CM, u = far ? 0 : k - a; // nach einem Sturz springt er zum Checkpoint
  const L = (i, m) => lerp(D[p + i], D[q + i], u) / m;
  v.x = s.x = L(0, CM); v.y = s.y = L(1, CM); v.z = s.z = L(2, CM);
  f.yaw = D[p + 3] / ANG + wrap((D[q + 3] - D[p + 3]) / ANG) * u; f.pitch = L(4, ANG);
  v.vx = s.vx = L(5, VEL); v.vy = s.vy = L(6, VEL); v.vz = s.vz = L(7, VEL);
  const bits = D[p + 8], was = s.run, dir = ((bits >> 7) / 16 - 1) * Math.PI, nx = Math.sin(dir), nz = Math.cos(dir);
  s.ground = !!(bits & 1); s.sliding = !!(bits & 2); s.time = t;
  s.run = bits & 4 ? { x: nx, z: nz } : null;
  if (was && !s.run && !s.ground) { s.jumpWallT = t; s.lastWall = { x: was.x, z: was.z }; }
  s.surf = bits & 16 ? 1 : 0; s.surfX = nx * 0.79; s.surfY = 0.61; s.surfZ = nz * 0.79;
  s.mantle = bits & 32 ? { y: s.y, vx: s.vx, vz: s.vz } : null;
  v.h = s.h = bits & 64 ? M.low ?? 1.1 : M.tall;
}

/* ----------------------------------------------------------- Im Spiel */
// Speicher, auf den Verlass ist: Ist er gesperrt, voll oder gar nicht da, gilt alles wenigstens bis zum Neuladen
export function keep(open) {
  const here = new Map(); let real = null;
  try { real = open(); } catch { /* in manchen Rahmen gesperrt */ }
  return {
    getItem: (k) => here.get(k) ?? real?.getItem(k) ?? null,
    setItem: (k, v) => { try { real.setItem(k, v); here.delete(k); } catch { here.set(k, v); } },
    removeItem: (k) => { here.delete(k); try { real?.removeItem(k); } catch { /* gesperrt */ } },
  };
}

// store = localStorage oder etwas mit getItem/setItem. guide = fertiges Band der Map oder null. rival = Band des Gegners im Duell oder null
export function createGhost({ bus, mapId, store, guide = null, rival = null, sum, colors = { best: 0xffc02e, guide: 0x2fd0c0, rival: 0xff3b30 } }) {
  const R = {
    fighters: [], best: null, guide: guide && unpack(guide), rival, t: null,
    // Woran die Checkpoints gemessen werden. time bleibt auch im Duell die eigene Bestzeit, sonst gälte nur noch als Rekord, was den Gegner schlägt
    get versus() { return rival ? { time: R.best?.time ?? null, marks: rival.marks } : R.best; },
  };
  try { R.best = unpack(JSON.parse(store?.getItem(KEY + mapId) ?? 'null')); } catch { /* kaputt oder gesperrt: dann eben ohne */ }
  let tape = null, runs = [];
  function line() { // Wer läuft mit? Im Duell nur der Gegner, sonst die eigene Bestzeit, und der Vorläufer, bis du ihn geschlagen hast
    runs = rival ? [[rival, newGhost(rival, 'r:rival', colors.rival)]] : [];
    if (rival) return;
    if (R.best) runs.push([R.best, newGhost(R.best, 'r:best', colors.best)]);
    if (R.guide && !(R.best?.time <= R.guide.time)) runs.push([R.guide, newGhost(R.guide, 'r:guide', colors.guide)]);
  }
  line();
  const off = bus.on('course', (d) => {
    if (d.what === 'start') { tape = newTape(); R.t = 0; }
    else if (d.what === 'checkpoint') tape?.marks.push(d.time);
    else if (d.what === 'restart') { tape = null; R.t = null; }
    else if (d.what === 'finish') {
      if (tape && d.record && (!R.best || d.time < R.best.time)) {
        R.best = tape.done(d.time, { skin: R.skin ?? 0, name: 'Deine Bestzeit', sum });
        try { store?.setItem(KEY + mapId, JSON.stringify(pack(R.best))); } catch { /* kein Platz: gilt dann nur für heute */ }
        R.fresh = true; // erst beim nächsten Start gegen das neue Band laufen
      }
      tape = null;
    }
  });
  // Pro Tick, solange der Lauf läuft
  R.record = (time, f) => { if (tape && f.alive) { R.skin = f.skin; tape.put(time, f.s, f.yaw, f.pitch); } };
  // Pro Bild. time = Laufzeit oder null, solange du noch in der Startzone stehst
  // alone = der Fahrlehrer steht schon da (js/coach.js), dann läuft der Vorläufer nicht auch noch mit
  R.update = (dt, time, eye, alone = false) => {
    if (time === null && R.fresh) { R.fresh = false; line(); }
    R.fighters.length = 0;
    for (const [band, f] of runs) {
      const t = time ?? 0, over = t - Math.min(band.time, band.D.length / W * STEP);
      pose(band, t, f);
      const near = eye ? Math.hypot(f.view.x - eye.x, f.view.z - eye.z) : 9;
      const want = over > 0 || (alone && band === R.guide) ? 0 : clamp((near - 0.7) / 2.2, 0.12, 1) * (time === null ? 0.55 : 0.8);
      f.ghost += (want - f.ghost) * Math.min(1, dt * 7);
      if (f.ghost > 0.02) R.fighters.push(f);
    }
  };
  R.dispose = () => off?.();
  return R;
}
