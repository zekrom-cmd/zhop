// Regeln des Ansagers: node --test modules/weapons/tools/voice/regie.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { statSync } from 'node:fs';
import { VOICE, createAnnouncer } from '../../sound/voice.js';

// Kleine Bühne: ich, ein Gegner, eine Uhr. mal = Zufall, 0 heißt: jeder Zufall sagt ja
function stage({ mal = () => 0, kann = () => 1 } = {}) {
  const f = (id) => ({ id, score: 0, kills: 0, deaths: 0, yaw: 0, s: { x: 0, z: 0, vx: 0, vz: 0 } }), me = f('me'), foe = f('b');
  const S = { t: 0, said: [], me, foe, ctx: { me, fighters: [me, foe], left: 300, scene: 'spiel' } };
  const A = createAnnouncer({ rnd: mal, say: (name, o) => { const k = kann(name); if (k) S.said.push({ t: S.t, name: name.slice(4), prio: o.prio }); return k; } });
  S.run = (sec) => { for (let i = Math.round(sec * 60); i > 0; i--) { S.t += 1 / 60; if (S.ctx.left > 0) S.ctx.left = Math.max(0, S.ctx.left - 1 / 60); A.update(1 / 60, S.ctx); } return S; };
  S.emit = (type, e) => { A.event(type, e, S.ctx); return S; };
  S.kill = (o) => S.emit('kill', { from: 'me', to: 'b', slot: 0, tags: [], streak: 1, vy: 0, ...o });
  S.raw = (dt, ctx) => A.update(dt, ctx);
  S.names = () => S.said.map((s) => s.name).join(' ');
  return S;
}
const quiet = () => { const S = stage(); S.emit('match', { phase: 'play' }).run(10); S.said.length = 0; return S; };

test('Rundenstart einmal, im Menü nie', () => {
  assert.equal(stage().emit('match', { phase: 'play' }).run(20).names(), 'start');
  const menu = stage(); Object.assign(menu.ctx, { me: null, scene: 'menu' }); menu.emit('match', { phase: 'play' }).kill().run(20);
  assert.equal(menu.names(), '');
});
test('Zweier bis Fünfer innerhalb von vier Sekunden', () => {
  const S = quiet(); for (let i = 0; i < 5; i++) S.kill().run(3.5);
  assert.equal(S.names(), 'doppelpack dreierpack viererpack palette');
  const L = quiet(); L.kill().run(4.2).kill().run(5); assert.equal(L.names(), '');
  const Z = quiet(); for (let i = 0; i < 5; i++) Z.kill().run(0.05); Z.run(3); assert.equal(Z.names(), 'palette'); // alle auf einmal: nur das Beste
});
test('Nur was mich betrifft', () => {
  const S = quiet(); S.kill({ from: 'b', to: 'c', tags: ['first', 'hook'], streak: 10 }).run(5).kill({ from: 'b', to: 'me', tags: ['head'] }).run(5);
  S.emit('splash', { id: 'b' }).run(5).kill({ tags: ['hook'], replay: true }).run(5); assert.equal(S.names(), '');
});
test('Im Tod keine Witze über andere, und die Kette reißt', () => {
  const S = quiet(); S.kill({ tags: ['hook'] }).run(0.1).kill({ from: 'b', to: 'me' }).run(3).kill().run(3); assert.equal(S.names(), '');
});
test('Wasser, eigene Rakete, Blitzer, Bestzeit', () => {
  assert.equal(quiet().emit('splash', { id: 'me' }).kill({ from: null, to: 'me', slot: -1 }).run(4).names(), 'nass');
  assert.equal(quiet().kill({ from: null, to: 'me', slot: 3 }).run(4).names(), 'unfall');
  assert.equal(quiet().emit('course', { what: 'finish', record: true }).run(4).names(), 'rekord');
  const S = quiet(); S.me.s.vx = 29; S.run(30); S.me.s.vx = 10; S.run(1); S.me.s.vx = 29; S.run(10); assert.equal(S.names(), 'tempo'); // steht nur einmal da
});
test('Blitzer: nur bei mir, und je schneller, desto teurer', () => {
  assert.equal(quiet().emit('radar', { id: 'b', v: 30, limit: 60 / 3.6 }).run(4).names(), '');
  const S = quiet().run(60); S.emit('radar', { id: 'me', v: 20, limit: 60 / 3.6 }).run(6).emit('radar', { id: 'me', v: 21, limit: 60 / 3.6 }).run(6).emit('radar', { id: 'me', v: 30, limit: 60 / 3.6 }).run(6);
  assert.equal(S.names(), 'blitz raser'); S.me.s.vx = 29; S.run(6); assert.equal(S.names(), 'blitz raser'); // das Thema ist durch
});
test('Eilpaket: kommt, geliefert von mir oder nicht, geplatzt', () => {
  const eins = (e) => quiet().emit('parcel', e).run(5).names();
  assert.equal(eins({ what: 'drop', id: null }), 'paket'); assert.equal(eins({ what: 'deliver', id: 'me', points: 400, mult: 1, took: 9 }), 'geliefert');
  assert.equal(eins({ what: 'deliver', id: 'b' }), 'nachbar'); assert.equal(eins({ what: 'burst', id: 'b' }), 'geplatzt');
  for (const what of ['land', 'grab', 'tick', 'lose', 'wet', 'gone']) assert.equal(eins({ what, id: 'me' }), '');
  assert.equal(quiet().kill({ tags: ['parcel'] }).run(4).names(), 'postraub');
});
test('Waffenleiter: nur meine letzte Stufe, und der Sieg gehört zur Leiter', () => {
  const S = quiet(); S.emit('ladder', { id: 'me', step: 4, of: 5, up: true }).emit('ladder', { id: 'b', step: 5, of: 5, up: true }).emit('ladder', { id: 'me', step: 4, of: 5, up: false }).run(5); assert.equal(S.names(), '');
  S.emit('ladder', { id: 'me', step: 5, of: 5, up: true }).run(5); assert.equal(S.names(), 'sprosse');
  S.me.score = 2100; S.foe.score = 1500; S.kill({ slot: 4, tags: ['melee'] }).emit('match', { phase: 'end' }).run(5); assert.equal(S.names(), 'sprosse leiter');
  S.emit('match', { phase: 'play' }).run(5).emit('match', { phase: 'end' }).run(5); assert.equal(S.names(), 'sprosse leiter start sieg');
});
test('Möwe, Hopfenrausch, Führerschein', () => {
  const M = quiet(); for (const what of ['flee', 'hit', 'drop', 'miss']) M.emit('bird', { what, id: 'me' }).run(3); assert.equal(M.names(), ''); assert.equal(M.emit('bird', { what: 'splat' }).run(4).names(), 'klecks');
  const S = quiet(); S.emit('flow', { id: 'me', level: 3, up: true }).emit('flow', { id: 'b', level: 4, up: true }).run(4); assert.equal(S.names(), ''); S.emit('flow', { id: 'me', level: 4, up: true }).run(4); assert.equal(S.names(), 'rausch');
  assert.equal(quiet().emit('course', { what: 'finish', record: true }).emit('ui', { what: 'license' }).run(9).names(), 'schein');
});
test('Uhr springt oder ein Rundenereignis ist halb: keine falsche Ansage', () => {
  const S = quiet(); S.foe.score = 5; S.emit('match', {}).emit('match', { phase: 'pause' }).run(4); S.ctx.left = 0; S.run(4); S.ctx.left = 200; S.run(1); S.ctx.left = undefined; S.run(4); assert.equal(S.names(), '');
});
test('Halbe und kaputte Ereignisse: er bleibt heil und sagt danach noch das Richtige', () => {
  let q = 11; const mal = () => (q = (q * 16807) % 2147483647) / 2147483647, eins = (l) => l[Math.floor(mal() * l.length)], S = stage({ mal, kann: (name) => { assert.ok(VOICE[name], name); return 1; } });
  const wert = [undefined, null, NaN, Infinity, -1, 0, 1, 4, 5, 25, '', 'me', 'b', 'constructor', '__proto__', true, false, [], [null, 'head', 7, {}], {}], feld = ['id', 'from', 'to', 'slot', 'tags', 'streak', 'vy', 'what', 'phase', 'v', 'limit', 'level', 'up', 'step', 'of', 'record'];
  const was = { what: ['drop', 'deliver', 'burst', 'splat', 'finish', 'license'], phase: ['play', 'end'], id: ['me', 'b'], from: ['me'], to: ['b', 'b', 'me'], slot: [-1, 0, 1, 3], tags: [['head'], ['hook', 'back']] }, typ = ['match', 'kill', 'splash', 'course', 'parcel', 'ladder', 'radar', 'flow', 'bird', 'ui', 'constructor', '__proto__', 'move'];
  const heil = { ...S.ctx }, wirr = [{}, null, undefined, { me: {}, scene: 'spiel' }, { me: S.me, fighters: [null, {}, S.me, { id: 'b' }], left: NaN, scene: 'spiel' }, { me: S.me, scene: 'spiel', left: '7', speed: 'schnell' }];
  for (let i = 0; i < 20000; i++) {
    const e = eins([null, undefined, 5, 'x', {}]) ?? {}; if (typeof e === 'object') for (const f of feld) if (mal() < 0.7) e[f] = was[f] && mal() < 0.6 ? eins(was[f]) : eins(wert);
    const ctx = mal() < 0.7 ? S.ctx : eins(wirr); S.ctx = ctx; S.emit(eins(typ), e); S.ctx = heil; if (mal() < 0.3) S.run(0.1);
    if (mal() < 0.02) for (const c of [NaN, undefined, 0, -1]) S.raw(c, eins(wirr)); if (mal() < 0.05) S.raw(1 / 60, eins(wirr));
  }
  assert.ok(S.said.length > 50); S.ctx = heil; heil.left = 300; S.emit('match', { phase: 'play' }).run(100); S.said.length = 0; S.kill({ tags: ['hook'] }).run(4); assert.equal(S.names(), 'haken');
});
test('Von achtern nur, wenn er mir den Rücken zudreht', () => {
  const S = quiet(); S.foe.s.z = -20; S.foe.yaw = Math.PI; S.kill().run(4); assert.equal(S.names(), '');
  S.foe.yaw = 0; S.kill().run(4); assert.equal(S.names(), 'achtern');
});
test('Minute und zehn Sekunden pünktlich, auch mitten im Gefecht', () => {
  const S = stage({ mal: Math.random }); S.emit('match', { phase: 'play' });
  while (S.ctx.left > 0) { S.kill({ tags: ['slide', 'far', 'direct', 'revenge'], streak: 1 + Math.floor(S.t) % 20 }).run(0.7); }
  const at = (n) => S.said.filter((s) => s.name === n).map((s) => 300 - s.t);
  assert.equal(at('minute').length, 1); assert.equal(at('zehn').length, 1);
  assert.ok(at('minute')[0] > 58 && at('zehn')[0] > 9.5, `${at('minute')} ${at('zehn')}`);
  const kurz = stage(); kurz.ctx.left = 0; kurz.emit('match', { phase: 'play' }).run(60); assert.equal(kurz.names(), 'start'); // Parkour hat keine Uhr
});
test('Rundenende: gewonnen oder nicht, auch wenn die Wiederholung schon läuft, danach Ruhe', () => {
  for (const [mein, sein, soll] of [[500, 300, 'sieg'], [300, 500, 'verloren']]) {
    const S = quiet(); S.me.score = mein; S.foe.score = sein; S.run(1); S.kill({ tags: ['hook'] });
    Object.assign(S.ctx, { me: null, scene: 'wiederholung' }); S.emit('match', { phase: 'end' }).run(3).kill({ tags: ['hook'] }).run(10);
    assert.equal(S.names(), soll);
  }
  const S = quiet(); S.run(1).emit('match', { phase: 'end' }); Object.assign(S.ctx, { me: null, scene: 'menu' }); S.run(5); assert.equal(S.names(), ''); // gleich ins Menü
});
test('Führung: Zappeln bleibt still, echte Wechsel nicht', () => {
  const S = quiet(); S.run(30); S.said.length = 0; S.me.score = 100;
  for (let i = 0; i < 10; i++) { S.foe.score = i % 2 ? 0 : 200; S.run(3); } assert.equal(S.names(), '');
  S.foe.score = 300; S.run(12); S.me.score = 400; S.run(4); assert.equal(S.names(), 'vorn');
  S.run(10); S.foe.score = 500; S.run(4); assert.equal(S.names(), 'vorn hinten');
});
test('Dauerfeuer aus Ereignissen: Abstand, Deckel, keine Wiederholung', () => {
  let q = 7; const mal = () => (q = (q * 16807) % 2147483647) / 2147483647, S = stage({ mal }), tags = ['head', 'slide', 'wall', 'hook', 'surf', 'water', 'far', 'noscope', 'bird', 'direct', 'revenge', 'melee'];
  for (let k = 0; k < 4; k++) { S.ctx.left = 300; S.emit('match', { phase: 'play' }); for (let i = 0; i < 300; i++) { if (mal() < 0.5) S.kill({ tags: tags.filter(() => mal() < 0.15), streak: Math.floor(mal() * 20) }); if (mal() < 0.05) S.emit('splash', { id: 'me' }); S.run(1); } }
  const L = S.said; assert.ok(L.length > 80, 'fast stumm');
  for (let i = 1; i < L.length; i++) {
    const a = L[i - 1], b = L[i], ruhe = b.t - a.t - VOICE['sag.' + a.name].sec;
    assert.notEqual(a.name, b.name); if (b.prio <= a.prio) assert.ok(ruhe > 2.45, `${a.name} ${b.name} ${ruhe}`); else assert.ok(b.t - a.t > 0.5);
    assert.ok(L.filter((s) => s.t > b.t - 60 && s.t <= b.t).length <= 9);
  }
});
test('Witze nutzen sich ab: derselbe kommt in einer Runde immer seltener, die nächste Runde fängt frisch an', () => {
  const S = quiet(), wann = () => S.said.filter((s) => s.name === 'fern').map((s) => s.t);
  for (let i = 0; i < 29; i++) S.kill({ tags: [i % 2 ? 'far' : 'wall'] }).run(10);
  const L = wann(), ruhe = L.slice(1).map((t, i) => t - L[i]); assert.ok(L.length === 3 && ruhe[0] >= 60 && ruhe[1] >= 120, `${L}`);
  S.emit('match', { phase: 'play' }).run(Math.max(10, L.at(-1) + 31 - S.t)).kill({ tags: ['far'] }).run(3); assert.equal(wann().length, 4);
});
test('Was die Klang-Maschine nicht spielen kann, zählt nicht', () => {
  let geht = 0; const S = stage({ kann: () => geht }); S.emit('match', { phase: 'play' }).run(10); assert.equal(S.said.length, 0);
  geht = 1.2; S.kill({ tags: ['hook'] }).run(3); assert.equal(S.names(), 'haken');
});
test('Klang-Vertrag für jede Aufnahme, zusammen unter 500 kB', () => {
  let n = 0;
  for (const [name, r] of Object.entries(VOICE)) for (let v = 0; v < r.n; v++, n++) {
    const x = r.make(v), y = r.make(v); let peak = 0, first = -1;
    for (let i = 0; i < x.length; i++) { const a = Math.abs(x[i]); if (!(a <= 1)) assert.fail(`${name}#${v}: ${x[i]}`); if (a > peak) peak = a; if (first < 0 && a > 0.1) first = i; }
    assert.deepEqual(x, y); assert.ok(peak >= 0.9 && first < 88 && Math.abs(x.at(-1)) < 1e-3, `${name}#${v} Spitze ${peak}, Anschlag nach ${first}`);
    assert.ok(r.text[v].length > 3 && r.sec > 0.4 && r.sec < 2.5, `${name} ${r.sec} s`);
  }
  assert.ok(n >= 35, `${n} Aufnahmen`);
  assert.ok(statSync(new URL('../../sound/voice-data.js', import.meta.url)).size < 500e3);
});
