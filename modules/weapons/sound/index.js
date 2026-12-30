// Klang-Maschine: spielt die Rezepte aus list.js über Web Audio ab. Gerechnet wird vorher in worker.js, das Wichtigste zuerst.
// Kette: Stimme -> Bus -> Kompressor -> Begrenzung -> Lautstärke. Treffer gehen am Kompressor vorbei, damit Dauerfeuer sie nie wegdrückt.
// Ohne Web Audio (Node, gesperrter Ton) tut hier alles einfach nichts.
import { clamp } from '../../../js/math.js';
import { WEAPONS } from '../logic.js';
import { TIMING } from '../timing.js';
import { SR, pitch } from './dsp.js';

const ID = WEAPONS.map((w) => w.id), SPEED = 343, VOICES = 40, PRECISE = 10, HALL = '#hall';
const EXACT = 0.75; // HRTF klingt im Mittel 2,5 dB lauter als Links/Rechts (gemessen)
const BUSES = ['waffen', 'schritte', 'treffer', 'umgebung'], FEET = ['stone', 'metal', 'wood', 'sand'];
const PENTA = [0, 2, 4, 7, 9, 12, 14, 16, 19], semi = (n) => 2 ** (n / 12);

// Klangarten. n = so viele zugleich (eigene und fremde getrennt), prio = wer bei Gedränge bleibt, own/loud = Mischung für eigene und fremde,
// ref = volle Lautstärke bis (m), max = hörbar bis (m), fall = wie schnell es leiser wird, air = ab etwa hier fehlen die Höhen (m), wet = Hall,
// wob = Zufallsverstimmung, late = Schall braucht Zeit, near = unter 35 m genau geortet (HRTF)
const kind = (o) => ({ bus: 'waffen', n: 8, prio: 2, own: 1, loud: 1, ref: 3, max: 40, fall: 0.8, air: 30, wet: 0.1, wob: 0.03, late: false, near: false, ...o });
const KINDS = [
  [/\.shot$/, kind({ n: 6, prio: 5, loud: 1.1, ref: 4, max: 120, fall: 0.85, air: 45, wet: 0.12, late: true, near: true })],
  [/^(ar|shotgun|sniper|rocket)\.far$/, kind({ prio: 4, loud: 0.13, ref: 40, max: 120, air: 110, wet: 0.2, late: true })],
  [/^boom$/, kind({ n: 4, prio: 6, loud: 2, ref: 6, max: 120, fall: 1.2, air: 60, wet: 0.25, late: true, near: true })],
  [/^boom\.far/, kind({ n: 4, prio: 5, loud: 0.2, ref: 26, max: 120, air: 90, wet: 0.25, late: true })],
  [/^rocket\.fly/, kind({ prio: 4, loud: 1.1, ref: 5, max: 70, air: 45, near: true })],
  [/^(impact|ricochet|melee\.(body|metal|stone|wood))/, kind({ own: 0.5, loud: 0.7, late: true })],
  [/^whizz/, kind({ n: 3, prio: 5, loud: 3, ref: 2, max: 6, near: true, wob: 0.06 })],
  [/^casing/, kind({ n: 5, prio: 0, own: 0.4, max: 10, wob: 0.06 })],
  [/^melee\.swing/, kind({ prio: 3, own: 0.2, loud: 0.3, max: 18, wet: 0.05 })],
  [/^(ar|shotgun|sniper|rocket|gun|scope|melee)\./, kind({ prio: 3, own: 0.3, loud: 0.35, max: 18, air: 22, wet: 0.05, wob: 0.015 })],
  [/^step/, kind({ bus: 'schritte', n: 10, prio: 3, loud: 2.8, max: 28, fall: 0.65, air: 24, near: true })],
  [/^perfect/, kind({ bus: 'schritte', n: 3, prio: 5, own: 0.75, wob: 0 })],
  [/^hit\.kill/, kind({ bus: 'treffer', n: 3, prio: 8, own: 0.9, wet: 0, wob: 0 })], // trägt eine Melodie
  [/^hit\.head/, kind({ bus: 'treffer', n: 4, prio: 8, own: 1.1, wet: 0, wob: 0.01 })],
  [/^hit/, kind({ bus: 'treffer', n: 4, prio: 8, own: 1.45, wet: 0, wob: 0.01 })],
  [/^(hurt|die)/, kind({ bus: 'treffer', n: 4, prio: 8, own: 0.62, wet: 0 })],
  [/^ui\.(hover|click|back|count)/, kind({ bus: 'treffer', n: 4, prio: 7, wet: 0, wob: 0 })],
  [/^(ui|match|spawn)/, kind({ bus: 'treffer', n: 4, prio: 7, own: 0.52, wet: 0, wob: 0 })],
  [/^amb/, kind({ bus: 'umgebung', n: 3, prio: 1, loud: 1.5, ref: 1e3, max: 1e4, air: 90, wet: 0.5 })],
  [/^/, kind({ bus: 'schritte', n: 10, prio: 3, loud: 2, max: 32, near: true })], // alles übrige ist Movement
];
const TRIM = { waffen: 1, schritte: 0.32, treffer: 1, umgebung: 0.21 };
// Was zuerst gerechnet wird. Von allem erst eine Variante, dann der Rest.
const ORDER = [/\.shot$|^hit|^step|^ui|^hurt/, /^boom|^jump|^land|^perfect|^die|^match|^impact|^spawn|^slide|^walljump/, /^(ar|shotgun|sniper|rocket|melee|gun|scope)\.|^whizz|^hook|^wind|^wallrun|^pad/, /^(?!amb)/, /^/];

const LOAD = { 'sniper.bolt': 'sniper.slam', 'shotgun.in': 'shotgun.shell' }; // Name im Zeitplan -> Klang, wo es nicht dasselbe Wort ist
const CASING = { ar: ['casing.brass', 0.5, 1], shotgun: ['casing.shell', 0.8, 1], sniper: ['casing.brass', 0.95, 0.8] }; // Klang, Sekunden bis zum Boden, Tonhöhe

const fall = (K, d) => (d >= K.max ? 0 : Math.min(1, K.ref / d) ** K.fall * Math.min(1, (K.max - d) / (K.max * 0.2)));
const foot = (x) => (FEET.includes(x) ? x : 'stone');
// Weiche Begrenzung: bis 0,75 unverändert, darüber biegt sie ab und erreicht nie 1. Die Kennlinie reicht bis zur vierfachen Aussteuerung.
const LIMIT = Float32Array.from({ length: 8193 }, (_, i) => { const x = (i / 4096 - 1) * 4, a = Math.abs(x); return Math.sign(x) * (a < 0.75 ? a : 0.75 + 0.23 * Math.tanh((a - 0.75) / 0.23)); });

// { bus, me: Kämpfer oder () => Kämpfer, occluded?: (x,y,z) => true oder 0..1, wenn etwas zwischen mir und dem Ort steht }
// Für Tests: context (eigener AudioContext), recipes ({ list, render } wie worker.js), rnd
export function createSound({ bus, me, occluded = null, context = null, recipes = null, rnd = Math.random } = {}) {
  const AC = globalThis.AudioContext ?? globalThis.webkitAudioContext, clock = () => performance.now();
  const my = () => (typeof me === 'function' ? me() : me);
  const vol = { alles: 0.7, waffen: 1, schritte: 1, treffer: 1, umgebung: 1 }, ear = { x: 0, y: 1.6, z: 0, rx: 1, rz: 0, given: false };
  const sounds = new Map(), voices = [], todo = [], crew = [], lanes = {};
  let ctx = null, out = null, room = null, conv = null, hall = null, able = !!(context || AC), gone = false, asked = -1e9;
  let list = [], myself, total = 0, done = 0;
  const mine = (id) => id === (myself?.id ?? my()?.id ?? 'me');
  const find = (id) => { for (const f of list) if (f.id === id) return f; return null; };
  const hidden = () => !context && globalThis.document?.hidden;
  const live = () => !!out && !gone && (!!context || (!hidden() && (ctx.state === 'running' || clock() - asked < 1500))); // kurz nach dem Klick läuft er gleich an

  /* ------------------------------------------------------------ Rechnen */
  function learn(all) {
    if (total) return;
    for (const s of all) {
      const rank = ORDER.findIndex((re) => re.test(s.name));
      sounds.set(s.name, { ...s, kind: KINDS.find(([re]) => re.test(s.name))[1], buf: [], last: -1 });
      for (let v = 0; v < s.n; v++) todo.push([s.name, v, rank + Math.min(v, 2) * 0.8]);
    }
    todo.push([HALL, 0, 0.9]);
    todo.sort((a, b) => a[2] - b[2]);
    total = todo.length;
  }
  const fill = (b, ch) => { ch.forEach((c, i) => b.copyToChannel(c, i)); return b; };
  function take(name, v, ch) {
    done++;
    if (!ch?.[0]?.length) return;
    if (name === HALL) { hall = ch; hang(); return; }
    sounds.get(name).buf[v] = globalThis.AudioBuffer ? fill(new AudioBuffer({ length: ch[0].length, numberOfChannels: ch.length, sampleRate: SR }), ch) : ch;
  }
  // Fehlt ein Klang, der gerade gebraucht wird, kommt er als Nächstes dran
  const hurry = (name) => { const i = todo.findIndex((j) => j[0] === name); if (i > 0) todo.unshift(...todo.splice(i, 1)); };

  // Erst ein richtiger Worker, dann einer über eine Blob-Adresse (manche Seiten erlauben nur das), sonst in Häppchen hier.
  function hire(blob = false) {
    const team = [];
    let known = false;
    const fail = () => { if (known || gone) return; known = true; for (const w of team) w.terminate(); if (blob) local(); else hire(true); };
    const feed = (w) => { const j = todo.shift(); if (j) { w.open.push(j); w.postMessage([j[0], j[1]]); } };
    const make = blob
      ? () => new Worker(URL.createObjectURL(new Blob([`import ${JSON.stringify(new URL('./worker.js', import.meta.url).href)};`], { type: 'text/javascript' })), { type: 'module' })
      : () => new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
    try {
      for (let i = (navigator.hardwareConcurrency ?? 2) > 5 ? 2 : 1; i > 0; i--) {
        const w = make();
        w.open = [];
        w.onmessage = ({ data }) => {
          if (gone) return;
          if (data.list) { known = true; crew.push(w); learn(data.list); for (let k = 0; k < 4; k++) feed(w); return; }
          w.open.shift(); take(data.name, data.v, data.ch); feed(w);
          if (done === total) for (const q of crew.splice(0)) q.terminate();
        };
        w.onerror = (e) => {
          e.preventDefault?.();
          if (!known) return fail();
          w.terminate(); todo.unshift(...w.open.splice(0)); crew.splice(crew.indexOf(w), 1); // mitten drin gestorben: Rest übernehmen
          if (!crew.length) local();
        };
        team.push(w);
      }
      setTimeout(fail, 12000);
    } catch { fail(); }
  }
  async function local() {
    let kit = recipes;
    try { kit ??= await import('./worker.js'); learn(kit.list()); } catch (e) { console.warn('Klänge fehlen:', e?.message ?? e); }
    const go = () => {
      const t = clock();
      while (todo.length && !gone && clock() - t < 6) {
        const [name, v] = todo.shift();
        let ch = null;
        try { ch = kit.render(name, v); } catch (e) { console.warn(`Klang ${name}#${v}:`, e?.message ?? e); }
        take(name, v, ch);
      }
      if (!todo.length || gone) return;
      const rest = Math.max(12, (clock() - t) * 3); // drei Viertel der Zeit gehören dem Spiel
      setTimeout(() => (globalThis.requestIdleCallback ? requestIdleCallback(go, { timeout: 300 }) : go()), rest);
    };
    go();
  }

  /* --------------------------------------------------------------- Kette */
  const amp = (g, to) => { const n = ctx.createGain(); n.gain.value = g; if (to) n.connect(to); return n; };
  const loud = (k) => vol[k] ** 2 * (TRIM[k] ?? 1);
  function build() {
    out = amp(0, ctx.destination);
    const lim = ctx.createWaveShaper(), pre = amp(0.25, lim), comp = ctx.createDynamicsCompressor();
    lim.curve = LIMIT; lim.connect(out);
    comp.threshold.value = -16; comp.knee.value = 10; comp.ratio.value = 4; comp.attack.value = 0.003; comp.release.value = 0.14;
    comp.connect(amp(1.15, pre)); // der Kompressor hebt Leises von selbst um 5 dB an
    for (const k of BUSES) { const duck = amp(1, k === 'treffer' ? pre : comp); lanes[k] = { in: amp(loud(k), duck), duck: duck.gain }; }
    room = amp(1); conv = ctx.createConvolver(); room.connect(conv); conv.connect(amp(1.6, comp));
    hang();
  }
  function hang() {
    if (!conv || !hall) return;
    const q = SR / ctx.sampleRate, ch = q === 1 ? hall : hall.map((c) => pitch(c, q)); // der Hall muss exakt die Rate des Kontexts haben
    conv.buffer = fill(ctx.createBuffer(2, ch[0].length, ctx.sampleRate), ch);
    hall = null;
  }
  function unlock() {
    if (!able || gone) return;
    asked = clock();
    if (!ctx) {
      try { ctx = context; if (!ctx) try { ctx = new AC({ latencyHint: 'interactive', sampleRate: SR }); } catch { ctx = new AC(); } build(); }
      catch (e) { console.warn('Kein Ton:', e?.message ?? e); able = false; ctx = out = null; return; }
      const p = ctx.createPanner(); p.panningModel = 'HRTF'; // lädt die Ohrdaten jetzt statt beim ersten Schritt
    }
    if (!context && ctx.state !== 'running') ctx.resume()?.catch?.(() => {});
    out.gain.setTargetAtTime(loud('alles'), ctx.currentTime, 0.03);
  }
  function sleep() {
    if (!out || context) return;
    out.gain.setTargetAtTime(0, ctx.currentTime, 0.012);
    setTimeout(() => { if (hidden() || gone) ctx?.suspend?.()?.catch?.(() => {}); }, 80);
  }
  const wake = () => { if (hidden()) sleep(); else if (out) unlock(); };
  function setVolume(v, name = 'alles') {
    if (!(name in vol) || !Number.isFinite(v)) return;
    vol[name] = clamp(v, 0, 1);
    if (out) (name === 'alles' ? out : lanes[name].in).gain.setTargetAtTime(loud(name), ctx.currentTime, 0.03);
  }
  // Der Trefferton rückt in die Lücke nach dem Knall und drückt dort die Waffen kurz weg. Der nächste Schuss ist wieder voll da.
  function gap(t, slot) {
    const at = Math.max(t, fired) + (slot ? 0.05 : 0.035), g = lanes.waffen.duck; // die großen Kaliber klingen länger nach
    g.cancelScheduledValues(t); g.setTargetAtTime(0.55, at - 0.006, 0.005); g.setTargetAtTime(1, at + 0.028, 0.012);
    return at - t;
  }
  // Eigene Schüsse und nahe Explosionen drücken Umgebung und Schritte kurz weg
  function duck(k, hold = 0.06, back = 0.15) {
    const t = ctx.currentTime;
    for (const [name, deep] of [['umgebung', 0.6], ['schritte', 0.42]]) { const g = lanes[name].duck; g.cancelScheduledValues(t); g.setTargetAtTime(1 - deep * k, t, 0.006); g.setTargetAtTime(1, t + hold, back); }
  }

  /* ------------------------------------------------------------- Stimmen */
  // Nie zweimal dieselbe Variante hintereinander
  function pick(S) {
    let n = 0;
    for (let v = 0; v < S.n; v++) if (S.buf[v] && v !== S.last) n++;
    if (n) {
      let k = Math.floor(rnd() * n);
      for (let v = 0; v < S.n; v++) if (S.buf[v] && v !== S.last && k-- === 0) { S.last = v; break; }
    } else if (!S.buf[S.last]) { hurry(S.name); return null; }
    const b = S.buf[S.last];
    return Array.isArray(b) ? (S.buf[S.last] = fill(ctx.createBuffer(b.length, b[0].length, SR), b)) : b;
  }
  // Seite von links (-1) nach rechts (1), wie equalpower, aber ein Ohr ist nie ganz taub
  const side = (x, y, z) => { const dx = x - ear.x, dz = z - ear.z, d = Math.hypot(dx, y - ear.y, dz); return d < 0.05 ? 0 : 0.88 * Math.asin(clamp((dx * ear.rx + dz * ear.rz) / d, -1, 1)) / (Math.PI / 2) * Math.min(1, d); };
  const dist = (p, up = 0) => Math.hypot(p.x - ear.x, p.y + up - ear.y, p.z - ear.z);
  function spot(p, x, y, z) { if (p.positionX) { p.positionX.value = x; p.positionY.value = y; p.positionZ.value = z; } else p.setPosition(x, y, z); }

  // Quelle -> (Tiefpass) -> Lautstärke -> (Ortung) -> Bus, dazu ein Abzweig in den Hall
  function wire(S, b, { level, rate = 1, hz = 0, wet = 0, pos = null, up = 0, pan = 0, loop = false, exact = false }) {
    const src = ctx.createBufferSource(), gain = amp(level), v = { name: S.name, kind: S.kind, src, gain: gain.gain, level, pos, up, pan, flat: null, exact: null, nodes: [src, gain], who: null };
    let head = src, end = gain;
    src.buffer = b; src.loop = loop; src.playbackRate.value = rate;
    if (hz) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = hz; f.Q.value = -3; src.connect(f); v.nodes.push(head = f); }
    head.connect(gain);
    if (pos) { const m = hz ? head : gain; m.channelCount = 1; m.channelCountMode = 'explicit'; } // was von einem Ort kommt, ist Mono
    if (exact) { v.exact = end = ctx.createPanner(); end.panningModel = 'HRTF'; end.rolloffFactor = 0; spot(end, pos.x, pos.y + up, pos.z); }
    else if ((pos || pan) && ctx.createStereoPanner) { end = ctx.createStereoPanner(); v.flat = end.pan; v.flat.value = v.pan = pos ? side(pos.x, pos.y + up, pos.z) : pan; }
    if (end !== gain) { gain.connect(end); v.nodes.push(end); }
    end.connect(lanes[S.kind.bus].in);
    if (wet > 0.01) { const send = amp(wet * loud(S.kind.bus), room); gain.connect(send); v.nodes.push(send); }
    src.onended = () => free(v);
    return v;
  }
  function free(v) {
    const i = voices.indexOf(v);
    if (i >= 0) voices.splice(i, 1);
    v.src.onended = null;
    for (const n of v.nodes) n.disconnect();
  }
  function drop(v, sec = 0.03) {
    const t = ctx.currentTime, i = voices.indexOf(v);
    if (i >= 0) voices.splice(i, 1);
    if (v.t0 > t + 0.002) { free(v); v.src.stop(); return; } // noch gar nicht dran
    v.gain.cancelScheduledValues(t); v.gain.setTargetAtTime(0, t, sec / 3); v.src.stop(t + sec * 1.6);
  }
  // Wert einer Stimme: Vorrang zählt zuerst, danach was sie noch zu sagen hat
  const worth = (v, t) => v.prio + Math.min(0.99, v.level) * clamp(1 - (t - v.t0) / v.dur, 0, 1);
  function fits(K, own, w, t) {
    let n = 0, a = null, b = null, wa = 1e9, wb = 1e9;
    for (const v of voices) {
      const q = worth(v, t);
      if (q < wb) { wb = q; b = v; }
      if (v.kind === K && v.own === own) { n++; if (q < wa) { wa = q; a = v; } }
    }
    const v = n >= K.n ? a : voices.length >= VOICES ? b : null;
    if (v && worth(v, t) > w) return false;
    if (v) drop(v);
    return true;
  }

  // Spielt einen Klang. Ohne pos gehört er mir (Stereo, ohne Ortung), mit pos kommt er von dort. moves: pos ist ein lebendes Objekt.
  function start(name, { gain = 1, rate = 1, pos = null, up = 0, pan = 0, delay = 0, who = null, moves = false } = {}) {
    const S = sounds.get(name);
    if (!S || !live()) return null;
    const K = S.kind, own = !pos, t = ctx.currentTime, base = S.gain * gain * (own ? K.own : K.loud);
    let level = base, hz = 0, wet = K.wet, t0 = t + Math.max(0, delay), exact = false;
    if (pos) {
      const d = dist(pos, up);
      level *= fall(K, d);
      if (!(level > 0.002)) return null; // zu leise oder ein kaputter Ort
      hz = 19000 / (1 + (d / K.air) ** 1.6); wet *= Math.max(1, d / K.ref) ** 0.4;
      const q = occluded && d > 2 ? +occluded(pos.x, pos.y + up, pos.z) : 0;
      if (q > 0) { level *= 1 - 0.3 * q; hz *= 1 - 0.75 * q; wet *= 1 + q; }
      if (K.late && d > 15) t0 += d / SPEED;
      if (K.near && d > 0.6 && d < 35) { let n = 0; for (const v of voices) if (v.exact) n++; exact = n < PRECISE; }
    }
    if (!(level > 0.002)) return null;
    const prio = K.prio + (own ? 1 : 0), b = pick(S);
    if (!b || !fits(K, own, prio + Math.min(0.99, level), t)) return null;
    rate = clamp(rate * (1 + (rnd() * 2 - 1) * K.wob) || 1, 0.25, 4);
    const v = wire(S, b, { level: level * (exact ? EXACT : 1), rate, hz: hz < 13000 ? hz : 0, wet, pos, up, pan, exact });
    Object.assign(v, { own, prio, base, t0, dur: b.duration / rate, who, moves });
    v.src.start(t0);
    voices.push(v);
    return v;
  }
  // Links und rechts nachführen, wenn ich mich drehe. Mitlaufende Klänge auch in Ort und Lautstärke.
  function trail(v, t) {
    const p = v.pos;
    if (v.flat) { const q = side(p.x, p.y + v.up, p.z); if (Math.abs(q - v.pan) > 0.02) { v.pan = q; v.flat.setTargetAtTime(q, t, 0.012); } }
    else if (v.moves) spot(v.exact, p.x, p.y + v.up, p.z);
    if (!v.moves) return;
    const g = v.base * fall(v.kind, dist(p, v.up)) * (v.exact ? EXACT : 1);
    if (Math.abs(g - v.level) > 0.03 * v.base) { v.level = g; v.gain.setTargetAtTime(g, t, 0.03); }
  }

  // Schleife: jedes Bild mit der gewünschten Stärke aufrufen, 0 blendet sie aus
  function createLoop(name, { pos = null, up = 0, soft = 0.07 } = {}) {
    let v = null, rate0 = 1;
    return (k, rate = 1, pan = 0) => {
      const S = sounds.get(name);
      if (!S || !out || (!v && !(k > 0.01 && live()))) return;
      const t = ctx.currentTime;
      if (!v) {
        const b = pick(S);
        if (!b) return;
        const exact = !!pos && S.kind.near && dist(pos, up) < 35;
        v = wire(S, b, { level: 0, rate, pos, up, pan, wet: pos ? S.kind.wet : 0, loop: true, exact });
        v.moves = true; v.src.start(t, rnd() * b.duration * 0.9); rate0 = rate;
      }
      if (!(k > 0.01)) { v.gain.setTargetAtTime(0, t, soft); v.src.stop(t + soft * 6); v = null; return; }
      v.base = S.gain * k * (pos ? S.kind.loud : S.kind.own);
      if (Math.abs(rate - rate0) > 0.004) { rate0 = rate; v.src.playbackRate.setTargetAtTime(clamp(rate, 0.25, 4), t, 0.05); }
      if (pos) trail(v, t);
      else {
        if (v.flat && Math.abs(pan - v.pan) > 0.02) { v.pan = pan; v.flat.setTargetAtTime(pan, t, 0.05); }
        if (Math.abs(v.base - v.level) > 0.02 * S.gain) { v.level = v.base; v.gain.setTargetAtTime(v.base, t, soft); }
      }
    };
  }

  /* -------------------------------------------------------- Waffen, Treffer */
  // Nachladen und Repetieren sind im Voraus geplant. Abbrechen nimmt heraus, was noch nicht klingt, hard blendet auch den Rest aus.
  function cancel(who, hard = false) {
    const t = ctx.currentTime;
    for (let i = voices.length - 1; i >= 0; i--) { const v = voices[i]; if (v?.who === who && (hard || v.t0 > t + 0.005)) drop(v, 0.05); }
  }
  function plan(who, name, delay) {
    const own = mine(who), f = own ? null : find(who);
    if (own || f?.s) start(name, { who, delay, pos: own ? null : f.s, up: 1.2, moves: true });
  }
  // Dauerfeuer kommt im Takt der Bilder an und eiert. Hier bekommt es seinen gleichmäßigen Takt zurück, höchstens ein Bild später.
  const beats = new Map();
  function beat(e, t) {
    const W = WEAPONS[e.slot], old = beats.get(e.id) ?? -9;
    const at = W.auto && W.rate < 0.2 && t - old < W.rate * 1.6 ? clamp(old + W.rate, t, t + 0.04) : t;
    beats.set(e.id, at);
    return at - t;
  }
  function impacts(e, own) {
    const n = e.rays.length;
    let k = Math.floor(rnd() * n), hits = 0, ping = false;
    for (let i = 0; i < n && hits < 3; i++, k = (k + 1) % n) {
      const r = e.rays[k];
      if (!r.foot || (!own && r.foot === 'body' && dist(r, 0.6) < 1.5)) continue; // Himmel, oder ich selbst: das macht hurt
      const delay = hits++ * 0.011;
      start(`impact.${r.foot}`, { pos: r, delay, gain: n > 1 ? 0.7 : 1 });
      if (!ping && (r.foot === 'metal' || r.foot === 'stone') && rnd() < 0.15) { ping = true; start('ricochet', { pos: r, delay }); }
    }
  }
  // Knapp vorbei: der Punkt der Schussbahn, der meinem Kopf am nächsten kommt
  function whizz(e) {
    let best = 1.6, at = null;
    for (const r of e.rays) {
      const dx = r.x - e.ox, dy = r.y - e.oy, dz = r.z - e.oz, l = Math.hypot(dx, dy, dz) || 1;
      const u = ((ear.x - e.ox) * dx + (ear.y - e.oy) * dy + (ear.z - e.oz) * dz) / l;
      if (u < 2 || u > l - 0.3) continue;
      const x = e.ox + dx * u / l, y = e.oy + dy * u / l, z = e.oz + dz * u / l, q = Math.hypot(x - ear.x, y - ear.y, z - ear.z);
      if (q < best) { best = q; at = { x, y, z }; }
    }
    if (at) start('whizz', { pos: at, gain: 1 - 0.3 * best });
  }
  // Rakete im Flug: Bots und ich kennen den echten Ort, bei Netz-Kämpfern wird er aus dem Schuss gerechnet
  const rockets = new Map();
  function launch(e) {
    const r = { e, x: e.ox, y: e.oy, z: e.oz, age: 0, still: 0, loop: null };
    r.loop = createLoop('rocket.fly', { pos: r, soft: 0.04 });
    rockets.set(`${e.id}/${e.n}`, r);
  }
  function fly(dt) {
    for (const [key, r] of rockets) {
      const e = r.e, f = find(e.id), real = f && f.kind !== 'net' ? f.w?.rockets : null, x = r.x, y = r.y, z = r.z;
      r.age += dt;
      let end = r.age > (e.life ?? 3) + 0.2;
      if (real) { let p = null; for (const q of real) if (q.n === e.n) p = q; if (p) { r.x = p.x; r.y = p.y; r.z = p.z; } else end = true; }
      else { r.x = e.ox + e.dx * e.v * r.age; r.y = e.oy + e.dy * e.v * r.age; r.z = e.oz + e.dz * e.v * r.age; }
      if (end) { r.loop(0); rockets.delete(key); continue; }
      r.still = x === r.x && y === r.y && z === r.z ? r.still + dt : 0; // in der Pause steht sie in der Luft und schweigt
      const d = dist(r) || 1, away = (e.dx * (r.x - ear.x) + e.dy * (r.y - ear.y) + e.dz * (r.z - ear.z)) / d * e.v;
      r.loop(r.still > 0.1 ? 0 : 1, SPEED / (SPEED + away));
    }
  }

  let fired = -9, hitT = -9, hitHead = false, hitVoice = null, hurtT = -9, killT = -9, combo = 0, spawnT = -9;
  const on = {
    shot(e) {
      const id = ID[e.slot], own = mine(e.id), t = ctx.currentTime, at = { x: e.ox, y: e.oy, z: e.oz };
      if (!id) return;
      if (id === 'melee') { const r = e.rays?.[0]; if (r?.foot) start(r.foot === 'sand' ? 'impact.sand' : `melee.${r.foot}`, { pos: own ? null : r }); return; }
      cancel(e.id);
      const delay = beat(e, t), cycle = TIMING[id].cycle;
      if (own) {
        fired = t + delay;
        start(`${id}.shot`, { delay }); duck(id === 'ar' ? 0.7 : 1, id === 'ar' ? 0.05 : 0.12);
        const c = CASING[id], s = myself?.s;
        if (c) start(c[0], { delay: c[1] + rnd() * 0.1, rate: c[2], pan: 0.2 + rnd() * 0.4, gain: (s && !s.ground ? 0.5 : 1) / (1 + (s ? Math.hypot(s.vx, s.vz) : 0) / 12) });
      } else { // nah der volle Klang, fern der aus den Gassen, dazwischen überblendet
        const k = clamp((dist(at) - 18) / 32, 0, 1) * Math.PI / 2;
        start(`${id}.shot`, { pos: at, delay, gain: Math.cos(k) }); start(`${id}.far`, { pos: at, delay, gain: Math.sin(k) });
      }
      if (cycle) plan(e.id, id === 'sniper' ? 'sniper.bolt' : 'shotgun.pump', cycle.at + delay);
      if (e.v) launch(e);
      if (!e.rays?.length) return;
      impacts(e, own);
      if (!own && myself?.alive !== false) whizz(e);
    },
    swing(e) { const own = mine(e.id), f = find(e.id); if (own || f?.s) start('melee.swing', { pos: own ? null : f.s, up: 1.2, moves: true }); },
    boom(e) {
      const key = `${e.id}/${e.n}`, d = dist(e), k = clamp((d - 18) / 32, 0, 1) * Math.PI / 2;
      rockets.get(key)?.loop(0); rockets.delete(key);
      start('boom', { pos: d < 4 ? null : e, gain: Math.cos(k) }); start('boom.far', { pos: e, gain: Math.sin(k) }); // ganz nah umgibt sie einen
      if (d < 26) duck(1 - d / 40, 0.2, 0.3);
    },
    reload(e) {
      const id = ID[e.slot], T = TIMING[id]?.[e.part ?? 'mag'];
      cancel(e.id); // z. B. Patrone, die nicht mehr hineinkommt
      for (const k in T) plan(e.id, LOAD[`${id}.${k}`] ?? `${id}.${k}`, T[k] * e.t);
    },
    switch(e) { cancel(e.id, true); if (ID[e.slot]) plan(e.id, `${ID[e.slot]}.draw`, 0); },
    dry(e) { plan(e.id, 'gun.dry', 0); },
    hit(e) {
      if (!mine(e.from) || mine(e.to)) return;
      const t = ctx.currentTime;
      if (t - hitT < 0.012) { if (hitHead || !e.head) return; if (hitVoice && voices.includes(hitVoice)) drop(hitVoice); } // pro Bild ein Ton, Kopf sticht
      hitT = t; hitHead = !!e.head;
      hitVoice = start(e.head ? 'hit.head' : 'hit.body', { delay: gap(t, e.slot), gain: 0.8 + 0.2 * Math.min(1, (e.dmg ?? 0) / 60) });
    },
    hurt(e) {
      const t = ctx.currentTime, f = find(e.from);
      if (!mine(e.to) || t - hurtT < 0.07) return;
      hurtT = t;
      start('hurt', { gain: clamp(0.5 + (e.dmg ?? 20) / 80, 0.5, 1), pan: f?.s && !mine(e.from) ? side(f.s.x, f.s.y + 1.2, f.s.z) * 0.6 : 0 });
    },
    kill(e) {
      const t = ctx.currentTime;
      cancel(e.to, true);
      if (mine(e.to)) { combo = 0; killT = -9; start('die'); duck(1, 0.5, 0.5); return; }
      if (!mine(e.from)) return;
      combo = t - killT < 4 ? combo + 1 : 0; killT = t;
      start('hit.kill', { delay: gap(t, e.slot) + 0.05, rate: semi(PENTA[Math.min(combo, 7)]) });
    },
    move(e) {
      const own = mine(e.id), at = own ? null : { x: e.x, y: e.y + 0.3, z: e.z }, ground = foot(e.foot), v = +e.v || 0, track = tracks.get(e.id);
      const say = (name, o) => start(name, { pos: at, ...o });
      if (track && e.what !== 'hookNo') track.way = 0;
      switch (e.what) {
        case 'jump': say('jump'); break;
        case 'perfect': say('jump', { gain: 0.7 }); if (own) start('perfect', { rate: semi(PENTA[v <= 9 ? Math.max(0, v - 1) : 7 + v % 2]) }); break;
        case 'land':
          if (v < 2.5) { say(`step.${ground}`, { gain: 0.8 }); break; }
          say(`land.${ground}`, { gain: clamp(0.3 + v / 16, 0.3, 1) }); if (v > 15) say('land.hard', { gain: clamp((v - 8) / 24, 0.3, 0.7) }); break;
        case 'slide': say('slide.start', { gain: 0.6 + Math.min(0.4, v / 9) }); break;
        case 'walljump': say('walljump'); break;
        case 'wallrun': say('wallrun.start', { pan: -v * 0.35 }); break;
        case 'hook': { // die Winde bei mir, der Einschlag dort oben kurz darauf
          say('hook.fire'); if (!Number.isFinite(e.v?.x)) break;
          start('hook.hit', { pos: e.v, gain: own ? 1.8 : 1, delay: Math.min(0.12, dist(e.v) / 260) }); break;
        }
        case 'unhook': say('hook.off'); break;
        case 'hookMiss': say('hook.miss'); break;
        case 'hookNo': if (own) start('hook.no', { gain: 1.4 }); break;
        case 'mantle': say('mantle'); break;
        case 'pad': say('pad', { gain: 0.65 }); break;
      }
    },
    splash(e) { start('splash', { pos: mine(e.id) ? null : e }); },
    spawn(e) { if (!mine(e.id)) return; spawnT = ctx.currentTime; start('spawn'); },
    ui(e) { start(`ui.${e.what}`); },
    match(e) {
      if (e.phase === 'end') { for (const f of list) cancel(f.id); start('match.end'); }
      else if (myself !== null || ctx.currentTime - spawnT < 0.5) start('match.start'); // nicht, wenn im Menü nur Bots spielen
    },
  };

  /* ----------------------------------------------------- Schritte, Schleifen */
  const tracks = new Map(), ride = { wind: createLoop('wind.loop', { soft: 0.15 }), stone: createLoop('slide.stone'), metal: createLoop('slide.metal'), wall: createLoop('wallrun.loop'), hook: createLoop('hook.loop') };
  // Meine Schleifen. v = Tempo in m/s
  function glide(v, sliding, run, hook, ground = 'stone') {
    const k = sliding ? clamp(v / 15, 0.35, 1) * 0.6 : 0, metal = ground === 'metal';
    ride.wind(v > 12 ? Math.min(1, ((v - 12) / 20) ** 1.1 + 0.04) : 0, 0.85 + clamp((v - 12) / 45, 0, 0.6));
    ride.stone(metal ? 0 : k, 0.8 + v / 70); ride.metal(metal ? k : 0, 0.8 + v / 70);
    ride.wall(run ? clamp(v / 14, 0.4, 1) : 0, 0.8 + v / 60, -(run?.side ?? 0) * 0.35);
    ride.hook(hook ? 0.6 + clamp(v / 60, 0, 0.4) : 0, 0.85 + v / 80);
  }
  function walk(f, isMe, dt, t) {
    const s = f.s ?? f.view;
    if (!s || !Number.isFinite(s.x + s.y + s.z)) return;
    let k = tracks.get(f.id);
    if (!k) { k = { x: s.x, y: s.y, z: s.z, way: 0, foot: 1, vs: 0, calm: 0, still: 0, ads: 0, t, slide: null, at: null }; tracks.set(f.id, k); }
    const dy = s.y - k.y, way = Math.hypot(s.x - k.x, s.z - k.z), jumped = way + Math.abs(dy) > 2 + 60 * dt;
    k.x = s.x; k.y = s.y; k.z = s.z; k.t = t;
    const v = Math.hypot(s.vx ?? 0, s.vz ?? 0) || way / dt, vy = f.kind === 'net' ? dy / dt : s.vy ?? 0, dead = f.alive === false;
    k.still = way === 0 && v > 1 ? k.still + dt : 0;
    if (isMe) {
      const a = f.ads ?? 0, stop = dead || k.still > 0.1; // Pause: Tempo steht da, aber nichts bewegt sich
      if (a > 0.1 && k.ads <= 0.1) start('gun.ads');
      if (a > 0.9 && k.ads <= 0.9 && WEAPONS[f.slot]?.scope) start('scope.in');
      k.ads = a;
      glide(stop ? 0 : Math.hypot(v, vy * 0.7), !stop && s.sliding, stop ? null : s.run, !stop && s.hook, s.brush?.foot);
    }
    // Netz-Kämpfer melden den Boden vielleicht nicht. In der Luft fällt vy stetig, am Boden bleibt es gleich, auch auf Rampen.
    k.vs += (vy - k.vs) * (1 - Math.exp(-12 * dt));
    k.calm = Math.abs(vy - k.vs) < 1 ? k.calm + dt : 0;
    const grounded = s.ground || (f.kind === 'net' && k.calm > 0.06), wall = !!s.run, slide = s.sliding || (s.h < 1.5 && v > 6), d = isMe ? 0 : dist(s, 1);
    if (!isMe) {
      if (slide && grounded && d < 22 && !dead) { k.at ??= { x: 0, y: 0, z: 0 }; k.slide ??= createLoop('slide.stone', { pos: k.at, up: 0.2 }); k.at.x = s.x; k.at.y = s.y; k.at.z = s.z; k.slide(0.8, 0.8 + v / 70); }
      else k.slide?.(0);
    }
    if (dead || jumped) { k.way = 0; return; }
    if (!(grounded || wall) || slide) return;
    if (v < 1) { k.way = 1.4; return; } // der erste Schritt kommt gleich beim Loslaufen
    k.way += way;
    const stride = wall ? 1.5 + v * 0.03 : 2.3 + Math.max(0, v - 9.6) * 0.1;
    if (k.way < stride) return;
    k.way = Math.min(k.way - stride, stride * 0.5); k.foot = -k.foot;
    if (d > 28) return;
    const gain = (0.5 + 0.5 * Math.min(1, v / 9.6)) * (s.h < 1.5 ? 0.5 : 1) * (0.88 + rnd() * 0.24);
    start(`step.${foot(wall ? s.wall?.brush?.foot ?? 'metal' : s.brush?.foot)}`, isMe ? { gain, pan: wall ? -s.run.side * 0.3 : k.foot * 0.1 } : { gain, pos: { x: s.x, y: s.y, z: s.z }, up: 0.4 });
  }

  // Hafen: Grundrauschen, dazu ab und zu etwas in der Ferne
  const harbour = createLoop('amb.harbour', { soft: 0.6 }), FAR = [
    { name: 'amb.gull', every: [7, 22], r: [20, 60], y: [10, 26], next: 0 },
    { name: 'amb.creak', every: [16, 45], r: [18, 40], y: [4, 13], next: 0 },
    { name: 'amb.horn', every: [45, 120], r: [90, 160], y: [3, 8], next: 0 },
  ];
  const between = ([a, b]) => a + (b - a) * rnd();
  let last = 0, fresh = -9;
  function frame() {
    const t = ctx.currentTime, dt = clamp(t - last, 0, 0.1);
    last = t;
    for (const v of voices) if (v.pos && (v.flat || v.moves)) trail(v, t);
    fly(dt);
    harbour(1);
    for (const a of FAR) {
      if (!a.next) a.next = t + between(a.every) * 0.5;
      if (t < a.next) continue;
      a.next = t + between(a.every);
      const w = rnd() * Math.PI * 2, r = between(a.r);
      start(a.name, { pos: { x: ear.x + Math.cos(w) * r, y: between(a.y), z: ear.z + Math.sin(w) * r }, gain: 0.5 + rnd() * 0.5 });
    }
  }
  function place(x, y, z, yaw = 0, pitch = 0) {
    if (!Number.isFinite(x + y + z + yaw + pitch)) return;
    const sy = Math.sin(yaw), cy = Math.cos(yaw), sp = Math.sin(pitch), cp = Math.cos(pitch), l = ctx?.listener;
    ear.x = x; ear.y = y; ear.z = z; ear.rx = cy; ear.rz = -sy;
    if (!l) return;
    if (l.positionX) {
      l.positionX.value = x; l.positionY.value = y; l.positionZ.value = z;
      l.forwardX.value = -sy * cp; l.forwardY.value = sp; l.forwardZ.value = -cy * cp;
      l.upX.value = sy * sp; l.upY.value = cp; l.upZ.value = cy * sp;
    } else { l.setPosition(x, y, z); l.setOrientation(-sy * cp, sp, -cy * cp, sy * sp, cp, cy * sp); }
  }

  const off = able && bus ? Object.entries(on).map(([type, fn]) => bus.on(type, (e) => { if (e && live()) fn(e); })) : [];
  if (able) {
    globalThis.document?.addEventListener?.('visibilitychange', wake);
    for (const type of ['pointerdown', 'keydown']) globalThis.addEventListener?.(type, unlock, { capture: true, once: true }); // schon das Menü soll klingen
    if (recipes || typeof Worker === 'undefined') local(); else hire();
  }

  return {
    unlock, setVolume, voices,
    get ready() { return able ? (total ? done / total : 0) : 1; },
    play(name, o) { start(name, o); },
    listener(x, y, z, yaw, pitch) { ear.given = true; place(x, y, z, yaw, pitch); },
    // Einmal pro Bild. Ohne listener() davor höre ich mit den Ohren von m.
    update(dt, m = my(), fighters = list) {
      myself = m; list = fighters;
      if (!live()) return;
      const t = fresh = ctx.currentTime, p = m?.view ?? m?.s;
      if (!ear.given && p && m.alive !== false) place(p.x, p.y + (p.eye ?? (m.s?.h < 1.5 ? 0.86 : 1.62)), p.z, m.yaw, m.pitch);
      ear.given = false;
      dt = clamp(dt || 0.016, 0.001, 0.2);
      let seen = false;
      for (const f of fighters) { const isMe = f === m; seen ||= isMe; walk(f, isMe, dt, t); }
      if (m?.s && !seen) walk(m, true, dt, t); else if (!m) glide(0, false, null, false);
      if (tracks.size > fighters.length + 6) for (const [id, k] of tracks) if (t - k.t > 2) { k.slide?.(0); tracks.delete(id); }
      frame();
    },
    // Alte Schnittstelle: nur meine Schleifen, wenn niemand update() ruft
    loops({ speed = 0, sliding = false, wallrun = false, hook = false } = {}) {
      if (!live() || ctx.currentTime - fresh < 0.5) return;
      glide(speed, sliding, wallrun ? { side: 0 } : null, hook);
      frame();
    },
    dispose() {
      gone = true;
      for (const fn of off) fn();
      for (const w of crew.splice(0)) w.terminate();
      globalThis.document?.removeEventListener?.('visibilitychange', wake);
      for (const type of ['pointerdown', 'keydown']) globalThis.removeEventListener?.(type, unlock, { capture: true });
      for (const v of voices.splice(0)) free(v);
      if (out && !context) ctx.close?.()?.catch?.(() => {});
      out = null;
    },
  };
}
