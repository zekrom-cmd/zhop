// Prüft Noten, Clips und Regie ohne Browser. Der AudioContext ist eine Attrappe: Sie spielt nichts, rechnet aber alle Regler aus und weiß, was gerade wie laut zu hören ist.
import test from 'node:test';
import assert from 'node:assert/strict';
import { BAR, SLOT, PARTS, STEMS, THEME, RIFF, PODIUM, SECOND, CHORDS, DOOR, slot, deg, at } from '../score.js';
import { render, list, names } from '../clips.js';
import { createMusic } from '../index.js';
import { createBus } from '../../../js/bus.js';

const SCALE = new Set([4, 6, 7, 9, 11, 1, 2]); // E-Dorisch = D-Dur
test('Alle Noten liegen in der Tonart und keine Melodie überlappt sich', () => {
  for (const [name, L] of Object.entries({ THEME, RIFF, PODIUM, SECOND })) L.forEach(([s, l, m], i) => {
    assert.ok(SCALE.has(m % 12), `${name}: Note ${m} bei Schritt ${s}`);
    if (L[i + 1]) assert.ok(s + l <= L[i + 1][0] + 0.05, `${name}: Schritt ${s} ragt in den nächsten`);
  });
  for (const c of Object.values(CHORDS)) for (const m of [c.bass, ...c.keys, ...c.pad, ...c.hum, ...c.bells]) assert.ok(SCALE.has(m % 12), `Akkordton ${m}`);
  for (let k = -8; k < 9; k++) assert.ok(SCALE.has(deg(45, k) % 12)); assert.equal(deg(40, 7), 52); assert.equal(deg(47, -1), 45);
});
test('Jeder Teil nennt nur Clips, die es gibt, und Spuren, die es gibt', () => {
  const all = new Set(list());
  for (const p of Object.keys(PARTS)) {
    for (const n of names(p)) assert.ok(all.has(n), `${p} braucht ${n}`);
    for (let i = 0; i < PARTS[p].chords.length; i++) for (const e of slot(p, i, i, () => 0.99)) { assert.ok(STEMS[e.stem], e.stem); assert.ok(e.t < SLOT && e.t > -SLOT * 4, `${e.name} ${e.t}`); assert.ok(e.gain > 0 && e.gain <= 1.2); }
  }
  for (const s of Object.values(STEMS)) if (s.db) assert.equal(s.db.length, DOOR.length);
});
test('Clips: endlich, nicht zu laut, ohne Knacken am Ende', () => {
  for (const n of ['beat.2', 'tick.0', 'hats.1', 'bass.lang.em', 'bass.roll.bm', 'bass.ruf.g', 'bass.antwort.em', 'stab.a.1', 'bell.78', 'lead.riff.0', 'hey.2', 'pad.d', 'mbeat.1', 'tuer.0', 'juchz', 'aus']) {
    const { ch, rate } = render(n); let top = 0, end = 0;
    for (const c of ch) { for (const v of c) { assert.ok(Number.isFinite(v), n); top = Math.max(top, Math.abs(v)); } end = Math.max(end, Math.abs(c.at(-1))); }
    assert.ok(top > 0.03 && top < 1.3, `${n}: Spitze ${top}`); assert.ok(end < 0.02, `${n}: Ende ${end}`); assert.ok([44100, 22050, 11025].includes(rate));
  }
});

/* ------------------------------------------------------------- Attrappe */
// Ein Regler nach den Regeln von Web Audio: Sprung, gerade Rampe und Annäherung (setTargetAtTime). Vergangenes wird zusammengefasst
function dial(C, v) {
  let base = v, ev = [];
  const run = (e, x, t) => (e.kind === 'target' ? e.x + (x - e.x) * Math.exp(-(t - e.t) / e.soft) : e.x);
  const add = (kind, x, t, soft) => {
    assert.ok(Number.isFinite(x) && Number.isFinite(t) && t >= 0, `${kind}(${x}, ${t})`);
    let i = ev.length; t = Math.max(t, kind === 'ramp' ? 0 : C.currentTime); while (i && ev[i - 1].t > t) i--; ev.splice(i, 0, { kind, x, t, soft });
    while (ev.length > 1 && ev[1].t <= C.currentTime) { base = run(ev[0], base, ev[1].t); ev.shift(); }
  };
  return {
    get value() { const t = C.currentTime; let x = base, last = null; for (const e of ev) { if (e.t > t) { if (e.kind === 'ramp' && last) x += (e.x - x) * (t - last.t) / (e.t - last.t); break; } if (last) x = run(last, x, e.t); last = e; } return last ? run(last, x, t) : x; },
    set value(x) { ev = []; base = x; },
    setValueAtTime: (x, t) => add('set', x, t), linearRampToValueAtTime: (x, t) => add('ramp', x, t), setTargetAtTime: (x, t, soft) => { assert.ok(soft > 0); add('target', x, t, soft); },
    cancelScheduledValues(t) { ev = ev.filter((e) => e.t < t); }, get size() { return ev.length; },
  };
}
function fake() {
  const C = { currentTime: 0, sampleRate: 44100, state: 'running', live: new Set(), linked: new Set(), started: 0, filters: [], delays: [] };
  const node = (o = {}) => { const n = { to: new Set(), connect(x) { assert.ok(x); n.to.add(x); C.linked.add(n); return x; }, disconnect() { n.to.clear(); C.linked.delete(n); }, ...o }; return n; };
  const keep = (list, n) => { list.push(n); return n; };
  C.createGain = () => node({ gain: dial(C, 1) });
  C.createBiquadFilter = () => keep(C.filters, node({ type: '', frequency: dial(C, 350), Q: dial(C, 1), gain: dial(C, 0), filter: true }));
  C.createDelay = () => keep(C.delays, node({ delayTime: dial(C, 0) }));
  C.createStereoPanner = () => node({ pan: dial(C, 0) });
  C.createBuffer = (n, l, r) => ({ duration: l / r, copyToChannel() {} });
  C.createBufferSource = () => { const s = node({ playbackRate: dial(C, 1), start(t, o = 0) { assert.ok(t >= C.currentTime - 1e-9 && o >= 0, `Start ${t} Versatz ${o}`); s.t = t; s.at = t - o; s.end = t + s.buffer.duration - o; C.live.add(s); C.started++; }, stop(t = 0) { assert.ok(s.t !== undefined, 'stop vor start'); s.end = Math.min(s.end, Math.max(t, C.currentTime)); } }); return s; };
  C.pass = (dt) => { C.currentTime += dt; for (const s of C.live) if (s.end <= C.currentTime) { C.live.delete(s); s.onended?.(); } };
  // Wie laut kommt ein Knoten hinten an? Filter und Band zählen als offen
  C.loud = (n) => { if (n === C.out) return 1; let g = 0; for (const x of n.to) g += C.loud(x); return g * (n.gain && !n.filter ? n.gain.value : 1); };
  return C;
}
// Attrappe eines Arbeiters: liefert für jeden Namen einen leeren Clip in echter Länge
const LENGTH = (n) => (/^lead/.test(n) ? SLOT * 2 : n === 'ehre' ? SLOT * 4 : n === 'tusch' ? SLOT * 2 : /^(beat|hats|brk|bass|ride|tick|pad|hum|mbeat|lauer|auftakt)/.test(n) ? SLOT : 0.8);
const helper = (hold = null, slow = false) => () => { const w = { terminate() {}, postMessage({ want }) { for (const name of want ?? []) if (!hold?.has(name)) w.onmessage({ data: { name, ch: [new Float32Array(Math.round(LENGTH(name) * 1000))], rate: 1000 } }); } }; w.open = () => w.onmessage({ data: { list: list() } }); if (!slow) queueMicrotask(w.open); w.give = (n) => w.onmessage({ data: { name: n, ch: [new Float32Array(LENGTH(n) * 1000)], rate: 1000 } }); helper.last = w; return w; };
async function rig(o = {}) {
  const C = fake(), bus = createBus(), sound = { context: null, music: null, voices: [] }, settings = { music: 0.5 };
  const me = { id: 'me', alive: true, flow: { v: 0, level: 0 }, s: { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, ground: true, time: 0 } }, d = { me, fighters: [me], left: 200 };
  let z = 5; const music = createMusic({ sound, bus, settings, rnd: () => (z = (z * 16807) % 2147483647) / 2147483647, worker: helper(o.hold, o.slow) }); await null;
  const warn = console.warn; const said = []; console.warn = (...a) => said.push(a.join(' '));
  const run = (sec, dt = 1 / 60) => { for (let t = 0; t < sec; t += dt) { music.update(dt, d); C.pass(dt); } };
  const click = (c = C) => { sound.context = c; sound.music = c.out = c.createGain(); };
  // Was ist gerade zu hören? { Clip: Pegel }
  const heard = (c = C) => { const names = new Map([...music.bank].map(([k, b]) => [b, k])), o = {}; for (const s of c.live) if (s.t <= c.currentTime) { const g = c.loud(s); if (g > 0.004) o[names.get(s.buffer)] = g; } return o; };
  const level = (re) => Object.entries(heard()).filter(([k]) => re.test(k)).reduce((a, [, g]) => a + g, 0);
  const go = () => { bus.emit('match', { phase: 'play' }); music.setScene('match'); };
  const flow = (l, v = [0, 0.3, 0.55, 0.8, 0.98][l]) => { me.flow.level = l; me.flow.v = v; };
  return { C, bus, sound, settings, me, d, music, run, click, flow, heard, level, go, clean: () => { console.warn = warn; assert.deepEqual(said, []); } };
}

test('Vor dem ersten Klick und ohne Web Audio passiert nichts', async () => {
  const R = await rig(); R.run(0.2); R.music.setScene('match'); R.run(0.2); assert.equal(R.music.state.part, null); R.clean(); R.music.dispose(); R.music.dispose(); R.music.update(0.1, null);
  const M = createMusic({}); M.update(0.016, null); M.setScene('podium'); M.setScene('quatsch'); M.dispose();
});
test('Eine ganze Runde: Menü, Auftakt, Stufen, Tod, Pause, Wiederholung, Siegerehrung', async () => {
  const R = await rig(), { music, bus, me, d } = R; R.click(); R.run(3); assert.equal(music.state.part, 'kai');
  bus.emit('match', { phase: 'play' }); music.setScene('match'); R.run(4); assert.equal(music.state.part, 'rollen'); assert.equal(music.state.level, 2, 'nach dem Auftakt kurz volle Kapelle');
  R.run(12); assert.equal(music.state.level, 0);
  for (const l of [1, 2, 3]) { R.flow(l); R.run(1); assert.equal(music.state.level, l); }
  R.run(15); R.flow(4); R.run(2.5); assert.equal(music.state.level, 4); assert.equal(music.state.part, 'lied', 'auf der höchsten Stufe kommt die Melodie');
  me.alive = false; bus.emit('kill', { from: 'b1', to: 'me' }); R.run(0.5); assert.equal(music.state.level, 0); assert.ok(music.state.dead);
  me.alive = true; R.flow(0); bus.emit('spawn', { id: 'me' }); R.run(1); assert.ok(!music.state.dead);
  const part = music.state.part, i = music.state.slot; music.setScene('pause'); R.run(0.5); music.setScene('match'); R.run(0.2); assert.equal(music.state.part, part); assert.ok(music.state.slot - i <= 1, 'nach der Pause geht es weiter, nicht von vorn');
  bus.emit('match', { phase: 'end' }); music.setScene('replay'); d.fighters = [{ id: 'r:me', kind: 'replay', alive: true, s: { x: 0, y: 0, z: 0, vx: 0, vz: 0, time: 0 } }];
  for (let k = 0; k < 240; k++) { d.fighters[0].s.time += (k > 60 ? 0.3 : 1) / 60; R.run(1 / 60); } assert.ok(music.state.lag > 0.4, 'Zeitlupe bremst das Band'); assert.ok(music.state.lag <= BAR);
  music.setScene('podium'); R.run(1); assert.equal(music.state.part, 'tusch'); assert.equal(music.state.lag, 0); R.run(7); assert.equal(music.state.part, 'ehre'); assert.ok(music.title);
  assert.ok(R.C.live.size < 160, `zu viele Stimmen: ${R.C.live.size}`); R.clean(); music.dispose();
});
test('Regler auf null hält alles an, danach geht es weiter', async () => {
  const R = await rig(); R.click(); R.run(1); R.settings.music = 0; R.run(5); assert.equal(R.C.live.size, 0); const n = R.C.started; R.run(5); assert.equal(R.C.started, n);
  R.settings.music = 1; R.run(1); assert.ok(R.C.live.size > 3); R.clean(); R.music.dispose();
});
test('Lange Hänger und späte Clips bringen nichts aus dem Tritt', async () => {
  const hold = new Set(['beat.0', 'lead.lied.0']), R = await rig({ hold }); R.click(); R.run(1); R.bus.emit('match', { phase: 'play' }); R.music.setScene('match'); R.run(3); R.C.pass(9); R.run(1); R.C.pass(40); R.run(1);
  const n = R.C.started; helper.last.give('beat.0'); assert.ok(R.C.started >= n); R.run(5); assert.ok(R.C.live.size < 160); R.clean(); R.music.dispose();
});
test('Online beginnt die nächste Runde ohne Szenenwechsel', async () => {
  const R = await rig(); R.click(); R.bus.emit('match', { phase: 'play' }); R.music.setScene('match'); R.run(30); R.bus.emit('match', { phase: 'play' }); R.run(3.2); assert.equal(R.music.state.part, 'rollen'); assert.ok(R.music.state.slot <= 2); R.clean(); R.music.dispose();
});

/* ------------------------------------------------- Fehler, die es schon gab */
test('Runde endet, während ich tot bin: Die Containertür geht für Wiederholung, Siegerehrung und Menü wieder auf', async () => {
  for (const next of ['replay', 'podium', 'menu']) {
    const R = await rig(); R.click(); R.run(1); R.go(); R.run(6); R.me.alive = false; R.run(1); assert.ok(Math.min(...R.C.filters.filter((f) => f.type === 'lowpass').map((f) => f.frequency.value)) < 600);
    R.music.setScene(next); R.run(2); for (const f of R.C.filters) if (f.type === 'lowpass') assert.ok(f.frequency.value > 15000, `${next}: ${f.frequency.value} Hz`); R.clean(); R.music.dispose();
  }
});
test('Durchsage: Musik bleibt unten, solange sie läuft, und kommt danach zurück, auch wenn es dabei knallt', async () => {
  const R = await rig(); R.click(); R.go(); R.run(14); const full = R.level(/^beat/), voice = { kind: { bus: 'ansage' } };
  R.bus.emit('kill', { from: 'me', to: 'b1' }); R.run(1 / 30); R.sound.voices.push(voice); R.run(1); assert.ok(R.level(/^beat/) < full * 0.5, 'der Rückweg des Knalls darf die Durchsage nicht aufheben');
  R.bus.emit('kill', { from: 'me', to: 'b1' }); R.run(1 / 30); R.sound.voices.length = 0; R.run(2.5); assert.ok(R.level(/^beat/) > full * 0.95, 'danach wieder voll da'); R.clean(); R.music.dispose();
});
test('Dauerfeuer drückt die Musik gleichmäßig weg, statt zu pumpen', async () => {
  const R = await rig(); R.click(); R.go(); R.run(14); const full = R.level(/^beat/); let next = 0, lo = 9, hi = 0;
  for (let t = 0; t < 2.5; t += 1 / 60) { if (t >= next) { next += 0.091; R.bus.emit('shot', { id: 'me', slot: 0 }); R.bus.emit('hit', { from: 'me' }); } R.run(1 / 120, 1 / 60); if (t > 0.3) { const g = R.level(/^beat/) / full; lo = Math.min(lo, g); hi = Math.max(hi, g); } }
  assert.ok(hi / lo < 1.05 && hi < 0.75, `zwischen ${lo.toFixed(2)} und ${hi.toFixed(2)}`); R.run(1); assert.ok(R.level(/^beat/) > full * 0.95); R.clean(); R.music.dispose();
});
test('Einwürfe bleiben in ihrer Szene: Verlassen im Auftakt, Neustart im Auftakt', async () => {
  const R = await rig(); R.click(); R.run(1); R.go(); R.run(1); assert.ok(R.level(/^auftakt/) > 0.1); R.music.setScene('menu');
  for (let i = 0; i < 40; i++) { R.run(0.1); if (i > 4) assert.equal(R.level(/^auftakt|^wumms/), 0); }
  R.go(); R.run(1.5); R.bus.emit('match', { phase: 'play' }); R.run(0.6); assert.equal([...R.C.live].filter((s) => R.C.loud(s) > 0.004 && R.music.bank.get('auftakt') === s.buffer).length, 1, 'nur ein Auftakt'); R.clean(); R.music.dispose();
});
test('Tod kurz vor einem angekündigten Teil: sofort leise, kein Tusch ins Leere, aber auch kein Loch', async () => {
  const R = await rig(); R.click(); R.go(); R.flow(3); R.run(34); while (R.music.state.slot % 8 !== 3) R.run(0.1); R.flow(4); while (R.music.state.part !== 'lied' || R.music.state.slot > 2) R.run(1 / 60); R.run(0.1); assert.ok(R.level(/^anlauf/) > 0);
  R.me.alive = false; R.run(0.7); assert.equal(R.level(/^anlauf|^wumms|^hey|^stab/), 0); assert.ok(R.level(/^lead/) < 0.25, 'die Melodie ist wieder weit weg'); for (let i = 0; i < 20; i++) { R.run(0.1); assert.ok(R.level(/^beat/) > 0.02, 'der Grundbeat läuft durch'); assert.equal(R.level(/^wumms|^hey/), 0); } R.clean(); R.music.dispose();
});
test('Regler in der Pause wieder an: Man hört sofort etwas, und danach kommt kein Auftakt mitten in der Runde', async () => {
  const R = await rig(); R.click(); R.settings.music = 0; R.go(); R.run(5); R.music.setScene('pause'); R.run(1); R.settings.music = 0.5; R.run(1.5); assert.ok(R.level(/^beat/) > 0.01);
  R.music.setScene('match'); R.run(0.5); assert.equal(R.level(/^auftakt/), 0); assert.ok(R.level(/^beat/) > 0.01); R.clean(); R.music.dispose();
});
test('Zeitlupe: Das Band springt genau um einen Takt, und der Regler nimmt keinen Rest davon mit', async () => {
  const R = await rig(); R.click(); R.run(1); R.music.setScene('replay'); R.d.fighters = [{ id: 'r:me', alive: true, s: { x: 0, y: 0, z: 0, vx: 0, vz: 0, time: 0 } }]; const f = R.d.fighters[0].s; let was = 0, jumps = 0;
  for (let k = 0; k < 60 * 9; k++) { f.time += (k > 60 ? 0.3 : 1) / 60; R.run(1 / 120, 1 / 60); const [a, b] = R.C.delays, d = (a.to.values().next().value.gain.value > 0.5 ? a : b).delayTime.value; if (d < was - 0.5) { jumps++; was -= BAR; } assert.ok(d - was < 0.03 && d - was > -0.03, `Bild ${k}: ${was} auf ${d}`); was = d; }
  assert.ok(jumps >= 2, `${jumps} Sprünge`); R.settings.music = 0; R.run(1); R.go(); R.settings.music = 0.5; R.run(1); assert.equal(R.music.state.lag, 0); R.clean(); R.music.dispose();
});
test('Neuer AudioContext: Alte Uhrzeiten sperren nichts', async () => {
  const R = await rig(); R.click(); R.go(); R.run(20); R.C.pass(600); R.me.alive = false; R.run(1); R.bus.emit('match', { phase: 'end' }); R.C.state = 'closed'; R.run(0.1);
  const C = fake(); R.click(C); R.me.alive = true; for (let t = 0; t < 1; t += 1 / 60) { R.music.update(1 / 60, R.d); C.pass(1 / 60); } R.music.setScene('podium'); for (let t = 0; t < 3; t += 1 / 60) { R.music.update(1 / 60, R.d); C.pass(1 / 60); }
  assert.ok(R.heard(C).tusch > 0.1); R.clean(); R.music.dispose();
});
test('Hänger genau am Rundenende: Bis zum Tusch läuft die Musik weiter', async () => {
  const R = await rig(); R.click(); R.go(); R.run(14); R.C.pass(7); R.bus.emit('match', { phase: 'end' }); R.music.setScene('podium'); R.run(0.5); assert.ok(R.level(/^beat/) > 0.01); R.run(2); assert.ok(R.level(/^tusch/) > 0.1); assert.equal(R.level(/^beat/), 0); R.clean(); R.music.dispose();
});
test('Klick vor dem Arbeiter: Sobald ein Clip da ist, spielt er, und das Nächste wird zuerst gerechnet', async () => {
  const R = await rig({ slow: true, hold: new Set(['pad.em', 'mbeat.0']) }); R.click(); R.run(1); const w = helper.last, asked = [], post = w.postMessage; w.postMessage = (m) => { if (m.now) asked.push(m.now); post(m); };
  w.open(); assert.deepEqual(asked, [['pad.em', 'mbeat.0']], 'was gleich gebraucht wird, zuerst'); w.give('mbeat.0'); R.run(0.2); assert.ok(R.level(/^mbeat/) > 0.01, 'steigt mitten im Fach ein'); R.clean(); R.music.dispose();
  const out = [], pipes = [], Pipe = MessageChannel; globalThis.MessageChannel = class extends Pipe { constructor() { super(); pipes.push(this); } }; globalThis.onmessage = null; globalThis.postMessage = (m) => { out.push(m.name); }; await import('../worker.js'); onmessage({ data: { want: ['tick.0', 'moep', 'luft', 'drip.88'] } }); onmessage({ data: { now: ['luft', 'drip.88'] } });
  while (out.length < 5) await new Promise((r) => setTimeout(r, 5)); assert.deepEqual(out.slice(1), ['luft', 'drip.88', 'tick.0', 'moep']); for (const c of pipes) c.port1.close(); globalThis.MessageChannel = Pipe; delete globalThis.onmessage; delete globalThis.postMessage;
});
test('30 Minuten mit Runden, Toden, Pausen und Hängern: nichts sammelt sich an, alle Spuren sitzen auf dem Takt', async () => {
  const R = await rig(), { C, me, music, bus } = R; let z = 3, most = 0, links = 0; const dice = () => (z = (z * 48271) % 2147483647) / 2147483647; R.click(); R.run(3);
  for (let n = 0; n < 9; n++) {
    R.go(); me.alive = true;
    for (let k = 0; k < 90; k++) {
      R.flow(Math.floor(dice() * 5)); me.alive = dice() > 0.12; if (dice() < 0.05) { music.setScene('pause'); R.run(1, 1 / 20); music.setScene('match'); } if (dice() < 0.03) C.pass(dice() * 8); if (dice() < 0.3) bus.emit('kill', { from: 'me', to: 'b' }); R.run(2, 1 / 20);
      const on = Object.fromEntries([...C.live].filter((s) => s.buffer.duration === SLOT && s.t <= C.currentTime && C.loud(s) > 0.02).map((s) => [s.at, 1])); const t = Object.keys(on).map(Number); for (const a of t) { const q = (a - t[0]) / BAR; assert.ok(Math.abs(q - Math.round(q)) < 1e-3, `Spuren ${(q % 1).toFixed(3)} Takte auseinander`); }
      most = Math.max(most, C.live.size); links = Math.max(links, C.linked.size);
    }
    bus.emit('match', { phase: 'end' }); music.setScene('replay'); R.run(4, 1 / 20); music.setScene('podium'); R.run(6, 1 / 20); if (n % 2) { music.setScene('menu'); R.run(3, 1 / 20); }
  }
  assert.ok(most < 180, `${most} Quellen`); assert.ok(links < 520, `${links} Knoten`); R.settings.music = 0; R.run(3); assert.equal(C.live.size, 0); assert.ok(C.linked.size < 20, `${C.linked.size} Knoten bleiben übrig`); R.clean(); music.dispose();
});
