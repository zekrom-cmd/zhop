// Prüft shared/proto.js. Start: node --test modules/net/test/proto.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { PROTO, LOW, HIGH, FLAG, pack, unpack, packMe, readMe, packAll, stamp, readAll, newer, fromFighter, toFighter } from '../shared/proto.js';
import { LEVELS, newFlow } from '../../../js/flow.js';
import { M, newState, step, push } from '../../../js/move.js';
import { World, makeBrush } from '../../../js/world.js';
import { wrap } from '../../../js/math.js';

const PI = Math.PI, DAY = 86400e3;

// Zufall mit festem Startwert: jeder Lauf ist gleich
const dice = (a) => () => {
  a = (a + 0x6D2B79F5) | 0;
  let t = Math.imul(a ^ (a >>> 15), a | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
};
const near = (a, b, eps, what) => { if (!(Math.abs(a - b) <= eps)) assert.fail(`${what}: ${a} statt ${b}`); };

// Dieselben Bytes mitten in einem größeren Puffer, ringsum Müll
const inside = (b) => { const big = new Uint8Array(b.length + 60).fill(0xAB); big.set(b, 7); return big.subarray(7, 7 + b.length); };
const FORMS = { Uint8Array: (b) => b, ArrayBuffer: (b) => b.slice().buffer, 'mit byteOffset': inside, Buffer: (b) => Buffer.from(b) };

/* ------------------------------------------------------------------ Frame */
function proper(r) {
  assert.ok(Array.isArray(r) && r.length === 2);
  assert.ok(r[0] === null || (r[0] instanceof Uint8Array && r[0].length > 0), 'Zustand');
  assert.ok(r[1] === null || (typeof r[1] === 'string' && r[1].length > 0), 'Ereignisse');
}

test('Frame: hin und zurück in jeder Kombination und Eingabeform', () => {
  const states = [null, Uint8Array.of(0), Uint8Array.of(255, 0, 128), new Uint8Array(738).fill(9), new Uint8Array(65535).fill(7)];
  const texts = [null, '[]', '[["hello",{"name":"Jörg ß € Ωмега 日本"}]]', '["👩‍🚀🏴‍☠️😀"]', '\uFEFF[1]', '\0', 'ä'.repeat(30000)];
  for (const s of states) for (const e of texts) {
    const b = pack(s, e);
    assert.equal(b.length, 2 + (s?.length ?? 0) + (e ? Buffer.byteLength(e) : 0));
    for (const [name, form] of Object.entries(FORMS)) {
      const r = unpack(form(b));
      proper(r);
      // nicht deepEqual: Bei so langen Feldern frisst dessen Fehlermeldung den ganzen Speicher
      assert.ok(s ? Buffer.from(s).equals(r[0]) : r[0] === null, `Zustand mit ${s?.length} Byte, ${name}`);
      assert.ok(r[1] === e, `Ereignisse mit ${e?.length} Zeichen, ${name}`);
    }
  }
});

test('Frame: leer bleibt leer', () => {
  for (const [s, e] of [[null, null], [undefined, undefined], [new Uint8Array(0), '']]) {
    assert.deepEqual(pack(s, e), Uint8Array.of(0, 0));
    assert.deepEqual(unpack(pack(s, e)), [null, null]);
  }
});

test('Frame: abgeschnitten wirft oder liefert den Anfang', () => {
  const text = '["ä€😀"]', b = inside(pack(Uint8Array.of(1, 2, 3, 4, 5), text)), ok = [];
  for (let n = 0; n < b.length; n++) {
    let r;
    try { r = unpack(b.subarray(0, n)); } catch { continue; }
    proper(r); ok.push(n);
    assert.deepEqual([...r[0]], [1, 2, 3, 4, 5]);
    assert.ok(text.startsWith(r[1] ?? ''));
  }
  assert.deepEqual(ok, [7, 8, 9, 11, 14, 18, 19]); // nie im Zustand, nie mitten in ä, € oder 😀
});

test('Frame: ein zu großer Zustand fällt beim Packen auf, nicht erst beim Empfänger', () => {
  assert.throws(() => pack(new Uint8Array(65536), null));
});

test('Frame: Text und anderes, das keine Bytes sind, wird abgelehnt', () => {
  // Cloudflare reicht Textframes als String weiter. new Uint8Array('64') wären 64 leere Bytes, bei '2000000000' 2 GB.
  for (const x of ['', '64', '2000000000', '[["hello",{}]]', 64, 2e9, true, null, undefined, {}, []]) assert.throws(() => unpack(x), Error, String(x));
});

test('Frame: Müll wirft und verdirbt den nächsten Frame nicht', () => {
  for (const bad of [[0], [1, 0], [255, 255, 1], [0, 0, 0xE2, 0x82], [0, 0, 0xC0, 0x80], [0, 0, 0xED, 0xA0, 0x80], [1, 0, 9, 0xFF]]) {
    assert.throws(() => unpack(Uint8Array.from(bad)), Error, String(bad));
    assert.deepEqual(unpack(pack(null, '€')), [null, '€']);
  }
});

/* ------------------------------------------------- ein Kämpfer im Bild */
// Zufällig, aber im Rahmen des Spiels. Eingefroren: packen darf nichts verändern.
const body = (r, more) => {
  const c = () => (r() - 0.5) * 600, v = () => (r() - 0.5) * 240, u = () => r() * 2 - 1;
  return Object.freeze({
    t: r() * 3 * DAY, life: r() * 256 | 0, x: c(), y: c(), z: c(), vx: v(), vy: v(), vz: v(), yaw: (r() - 0.5) * 100, pitch: (r() - 0.5) * PI,
    flags: r() * 8192 | 0, slot: r() * 5 | 0, ads: r(), hx: c(), hy: c(), hz: c(), nx: u(), ny: u(), nz: u(), ...more,
  });
};
const HEAD = { seq: 1, ack: 2, ackAge: 3, time: 1000 };
const FIELDS = ['life', 'x', 'y', 'z', 'vx', 'vy', 'vz', 'yaw', 'pitch', 'flags', 'slot', 'ads', 'hx', 'hy', 'hz', 'nx', 'ny', 'nz'];
const POS = 2e-5, VEL = 1 / 512; // halbe Stufe von float32 bei 300 m, halbe Stufe beim Tempo

function same(q, p) {
  for (const k of ['x', 'y', 'z']) near(q[k], p[k], POS, k);
  for (const k of ['vx', 'vy', 'vz']) near(q[k], p[k], VEL, k);
  near(wrap(q.yaw - p.yaw), 0, PI / 65536 + 1e-9, 'yaw');
  assert.ok(Math.abs(q.yaw) <= PI + 1e-9, 'yaw kommt gefaltet an');
  near(q.pitch, p.pitch, PI / 4 / 32767 + 1e-9, 'pitch');
  near(q.ads, p.ads, 1 / 510 + 1e-9, 'ads');
  for (const k of ['life', 'flags', 'slot']) assert.equal(q[k], p[k], k);
  for (const k of ['hx', 'hy', 'hz']) near(q[k], p.flags & FLAG.hook ? p[k] : 0, POS, k);
  for (const k of ['nx', 'ny', 'nz']) near(q[k], p.flags & FLAG.surf ? p[k] : 0, 1 / 254 + 1e-9, k);
}
const me = (p, head = HEAD) => readMe(packMe(head, p));
const all = (list, head = HEAD) => readAll(packAll(head, list));

test('Format: Diese Bytes liest PROTO 2. Kommt etwas anderes heraus, muss PROTO hoch', () => {
  const p = { t: 990.5, life: 7, x: -12.5, y: 3.25, z: 80, vx: 9.5, vy: -1, vz: 0.25, yaw: -PI / 2, pitch: PI / 4, flags: 0x128, slot: 3, ads: 1, hx: 1, hy: 2, hz: -3 };
  const hex = (b) => Buffer.from(b).toString('hex'), at = '000048c1000050400000a042800900ff400000c00040', hook = '0000803f00000040000040c0';
  assert.equal(PROTO, 2);
  assert.equal(hex(packMe(HEAD, null)), '0200010002001800' + '0000000000000000');
  assert.equal(hex(packMe(HEAD, p)), '0107010002001800' + '0000000000f48e40' + at + '280103ff' + hook);
  assert.equal(hex(packAll(HEAD, [{ idx: 4, hp: 100, ...p }, { idx: 5, hp: 33.3, ...p, flags: 0x101 }])),
    '0302010002001800' + '0000000000408f40' + '0000' + '04076400001841' + at + '280103ff' + hook + '05072200001841' + at + '010103ff');
  assert.equal(hex(pack(Uint8Array.of(1, 2, 3), 'ä')), '0300' + '010203' + 'c3a4');
});

test('Genauigkeit: Zufallswerte, und beim Weiterreichen geht nichts mehr verloren', () => {
  const r = dice(1);
  for (let i = 0; i < 4000; i++) {
    const p = body(r), q = me(p).p, w = all([{ idx: 0, hp: 1, ...q }], { ...HEAD, time: q.t }).list[0];
    assert.equal(q.t, p.t);
    same(q, p);
    for (const k of FIELDS) assert.equal(w[k], q[k], k);
  }
});

test('Genauigkeit: Grenzwerte', () => {
  const r = dice(2), go = (more) => { const p = body(r, more); same(me(p).p, p); same(all([{ idx: 0, hp: 1, ...p }]).list[0], p); };
  for (const x of [0, 0.001, -0.001, 299.9995, 300, -300]) go({ x, y: -x, z: x, hx: x, hy: x, hz: -x });
  for (const v of [0, 1 / 256, -1 / 256, 9.6, -38, 127.994, -127.9975, -128]) go({ vx: v, vy: v, vz: v });
  for (const yaw of [0, -0, 1e-5, -1e-5, PI, -PI, 2 * PI, 3 * PI, -7.5 * PI, 40 * PI + 1, -1234.567, 1e5]) go({ yaw });
  for (const pitch of [0, PI / 2, -PI / 2, 1.553, -1.565]) go({ pitch });
  for (const ads of [0, 0.5, 1]) go({ ads });
  for (const slot of [0, 4, 255]) go({ slot });
  // Darüber wird geklemmt, auch ganz knapp. Nichts springt ins Gegenteil.
  for (const k of [1.00002, 1.005, 1.5, 1e6]) {
    const q = all([{ idx: 0, hp: 255 * k, ...body(r, { vx: 128 * k, vy: -128 * k, vz: 127.9999, pitch: PI / 2 * k, ads: k }) }]).list[0];
    assert.deepEqual([q.vx, q.vy, q.vz, q.hp, q.ads], [32767 / 256, -128, 32767 / 256, 255, 1]);
    near(q.pitch, PI / 2, 1e-4, 'pitch');
  }
});

test('Jedes FLAG-Bit kommt einzeln und zusammen an', () => {
  const r = dice(3), bits = Object.values(FLAG);
  assert.equal(bits.reduce((a, b) => a + b), 2 ** bits.length - 1, 'lauter eigene Bits ohne Lücke');
  for (const flags of [0, ...bits, 2 ** bits.length - 1, 65535]) {
    const p = body(r, { flags });
    same(me(p).p, p);
    same(all([{ idx: 0, hp: 1, ...p }]).list[0], p);
  }
});

test('Kopf: life, seq, ack und ackAge an den Grenzen', () => {
  const r = dice(4), p = body(r);
  for (const [life, want] of [[0, 0], [255, 255], [256, 0], [257, 1], [1023, 255]]) {
    assert.equal(me({ ...p, life }).p.life, want);
    assert.equal(all([{ idx: 0, hp: 1, ...p, life }]).list[0].life, want);
  }
  const heads = (h) => [me(p, h).head, me(null, h).head, all([], h).head, readAll(stamp(packAll({ ...h, ack: 9, ackAge: 9 }, []), h.ack, h.ackAge)).head];
  for (const [n, want] of [[0, 0], [65535, 65535], [65536, 0], [65537, 1], [2 ** 31 + 5, 5], [2 ** 32 + 7, 7]]) {
    for (const h of heads({ ...HEAD, seq: n, ack: n + 1 })) { assert.equal(h.seq, want); assert.equal(h.ack, (want + 1) % 65536); }
  }
  for (const [ms, want] of [[0, 0], [0.05, 0], [0.1, 0.125], [0.125, 0.125], [16.7, 16.75], [8191.8, 8191.75], [8191.875, 8191.875], [8192, 8191.875], [1e12, 8191.875], [Infinity, 8191.875], [-5, 0], [NaN, 0], [undefined, 0]]) {
    for (const h of heads({ ...HEAD, ackAge: ms })) assert.equal(h.ackAge, want);
  }
});

test('Zeiten: Start, drei Tage Laufzeit, Nachkommastellen', () => {
  const r = dice(5);
  for (const time of [0, 7.8125, 1 / 3, 3 * DAY, 3 * DAY + 0.123]) {
    assert.equal(me(body(r, { t: time })).p.t, time);
    assert.equal(all([], { ...HEAD, time }).head.time, time);
    const ages = [0, 0.1, 7.8125, 33.3, 150, 5000, -12.5]; // eine Probe darf auch etwas vorausgehen
    const list = all(ages.map((age, idx) => ({ idx, hp: 1, ...body(r, { t: time - age }) })), { ...HEAD, time }).list;
    ages.forEach((age, i) => near(list[i].t, time - age, 0.001, `t bei ${time}, Alter ${age}`));
  }
});

test('packMe ohne Kämpfer ist nur ein Lebenszeichen', () => {
  const q = me(null, { seq: 3, ack: 4, ackAge: 5.5 });
  assert.deepEqual(q, { head: { seq: 3, ack: 4, ackAge: 5.5 }, p: null });
});

test('packAll: 0 bis 16 Kämpfer, Haken an und aus gemischt', () => {
  const r = dice(6);
  for (let i = 0; i < 200; i++) {
    const n = i < 17 ? i : r() * 17 | 0, time = r() * 3 * DAY;
    const list = Array.from({ length: n }, () => body(r, { idx: r() * 256 | 0, hp: r() * 100, t: time - r() * 300 }));
    const q = readAll(inside(packAll({ ...HEAD, time }, list)));
    assert.equal(q.head.time, time);
    assert.equal(q.list.length, n);
    q.list.forEach((a, k) => { same(a, list[k]); assert.equal(a.idx, list[k].idx); assert.equal(a.hp, Math.ceil(list[k].hp)); near(a.t, list[k].t, 0.001, 't'); });
  }
});

test('packAll: wer noch einen Hauch Leben hat, hat 1 und nicht 0', () => {
  const r = dice(7), hp = [0, 0.01, 1, 33.2, 99.01, 100, -4];
  assert.deepEqual(all(hp.map((v, idx) => body(r, { idx, hp: v }))).list.map((q) => q.hp), [0, 1, 1, 34, 100, 100, 0]);
});

test('stamp ändert nur Quittung und Laufzeit, und nur in der Kopie', () => {
  const r = dice(8), b = packAll({ seq: 7, time: 1234.5, ack: 0, ackAge: 0 }, [body(r, { idx: 1, hp: 50 }), body(r, { idx: 2, hp: 60 })]);
  for (const form of [FORMS.Uint8Array, inside, FORMS.Buffer]) {
    const from = form(b), q = readAll(stamp(from, 65536 + 70, 12.5));
    assert.deepEqual(new Uint8Array(from), b.slice(), 'Vorlage bleibt');
    assert.deepEqual(q, { head: { seq: 7, time: 1234.5, ack: 70, ackAge: 12.5 }, list: readAll(b).list });
  }
});

test('Falsche Länge oder falsche Art wirft, auch mit Bytes dahinter im selben Puffer', () => {
  const r = dice(9), on = body(r, { idx: 1, hp: 9, flags: FLAG.hook }), off = body(r, { idx: 2, hp: 9, flags: 0 });
  const mine = [packMe(HEAD, null), packMe(HEAD, on), packMe(HEAD, off)], theirs = [[], [on], [off], [off, on], [on, off]].map((l) => packAll(HEAD, l));
  for (const [read, list] of [[readMe, mine], [readAll, theirs]]) for (const b of list) {
    read(inside(b));
    for (let n = 0; n < b.length; n++) assert.throws(() => read(inside(b).subarray(0, n)), Error, `${n} von ${b.length} Byte`);
    assert.throws(() => read(Uint8Array.of(...b, 0)), Error, 'ein Byte zu viel');
  }
  for (const b of mine) assert.throws(() => readAll(b));
  for (const b of theirs) assert.throws(() => readMe(b));
  for (const kind of [0, 4, 255]) for (const read of [readMe, readAll]) assert.throws(() => read(new Uint8Array(54).fill(kind)));
});

test('readMe lehnt NaN und Unendlich ab', () => {
  const p = body(dice(10), { flags: FLAG.hook });
  me(p);
  for (const k of ['t', 'x', 'y', 'z', 'hx', 'hy', 'hz']) for (const v of [NaN, Infinity, -Infinity]) assert.throws(() => me({ ...p, [k]: v }), Error, `${k} = ${v}`);
  for (const k of ['x', 'y', 'z']) assert.throws(() => me({ ...p, [k]: 1e39 }), Error, 'zu groß für float32');
  // Was als ganze Zahl reist, wird nie NaN
  const q = me({ ...p, vx: NaN, yaw: NaN, pitch: NaN, ads: NaN, slot: NaN }).p;
  assert.deepEqual([q.vx, q.yaw, q.pitch, q.ads, q.slot], [0, 0, 0, 0, 0]);
});

test('newer: Abstand mit Überlauf in beide Richtungen', () => {
  for (const [a, b, d] of [[5, 65535, 6], [65535, 5, -6], [0, 65535, 1], [65535, 0, -1], [7, 7, 0], [32767, 0, 32767], [0, 32767, -32767]]) assert.equal(newer(a, b), d, `${a} gegen ${b}`);
  // Zähler laufen weiter, über die Leitung gehen nur 16 Bit
  for (let a = 65000; a < 140000; a += 97) for (const d of [-32767, -300, -1, 0, 1, 300, 32767]) assert.equal(newer((a + d) & 65535, a & 65535), d);
});

/* ------------------------------------------------- Kämpfer aus echter Physik */
// Quader, um die Hochachse gedreht: x zeigt für jemanden mit yaw = a nach rechts, z nach hinten
const box = (x0, y0, z0, x1, y1, z1, a = 0) => {
  const c = Math.cos(a), s = Math.sin(a);
  const v = [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]].map(([x, y, z]) => [x * c + z * s, y, z * c - x * s]);
  return makeBrush(v, [[0, 1, 2, 3], [7, 6, 5, 4], [0, 4, 5, 1], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 4, 0]]);
};
const STILL = { f: 0, r: 0, yaw: 0, pitch: 0, jump: false, jumpTap: false, slide: false, hook: false, hookTap: false };

// Rechnet das echte Movement, bis ready stimmt
function play(solids, s, keys, ready) {
  const W = new World([box(-90, -1, -90, 90, 0, 90), ...solids]);
  for (let i = 0; i < 640; i++) {
    const inp = { ...STILL, ...keys(i, s) };
    step(s, inp, M.tick, W);
    if (ready(s, i)) return { s, yaw: inp.yaw, pitch: inp.pitch, slot: 2, ads: 0.6, alive: true };
  }
  assert.fail('Zustand nie erreicht');
}

// Ganzer Weg: Spieler -> Match -> anderer Spieler
function trip(f, g = { s: newState() }, time = 50) {
  const { p } = readMe(unpack(pack(packMe(HEAD, fromFighter(f, 990, 9)), null))[0]);
  toFighter(g, readAll(unpack(pack(stamp(packAll(HEAD, [{ idx: 3, hp: 80, ...p }]), 5, 1), '[]'))[0]).list[0], time);
  return g;
}

// Alles, was andere von f sehen, stimmt auch bei g. back: Er wurde an der Wand umgedreht, dann zählt nur die Normale.
function seen(g, f, back = false) {
  const a = f.s, b = g.s;
  for (const k of ['x', 'y', 'z']) near(b[k], a[k], POS, k);
  for (const k of ['vx', 'vy', 'vz']) near(b[k], a[k], VEL + 1e-9, k);
  for (const k of ['h', 'ground', 'sliding']) assert.equal(b[k], a[k], k);
  for (const k of ['run', 'hook', 'mantle']) assert.equal(!!b[k], !!a[k], k);
  if (a.run) {
    const { x, z, side } = b.run;
    near(Math.hypot(x, z), 1, 1e-6, 'Länge der Normale');
    near(x * a.run.x + z * a.run.z, 1, 0.03, 'Normale gegen Normale'); // höchstens 14 Grad daneben
    if (!back) assert.equal(side, a.run.side, 'Seite');
  }
  if (a.hook) for (const k of ['x', 'y', 'z']) near(b.hook[k], a.hook[k], POS, 'Haken ' + k);
  near(wrap(g.yaw - f.yaw), 0, PI / 65536 + 1e-9, 'yaw');
  near(g.pitch, f.pitch, PI / 4 / 32767 + 1e-9, 'pitch');
  near(g.ads, f.ads, 1 / 510 + 1e-9, 'ads');
  assert.equal(g.slot, f.slot);
  assert.equal(fromFighter(g, 0, 0).flags, fromFighter(f, 0, 0).flags, 'noch einmal verpackt');
}

test('LOW und HIGH sind die Körperhöhen aus dem Movement', () => { assert.equal(LOW, M.low); assert.equal(HIGH, M.tall); });

const cube = box(-4, 0, -9, 4, 2.4, -6), tower = box(-4, 0, -30, 4, 30, -28), left = box(-3, 0, -80, -1, 12, 80), right = box(1, 0, -80, 3, 12, 80);
const STATES = {
  Boden: [[], (i) => ({ f: 1, yaw: -8 }), (s, i) => i > 60 && s.ground && !s.sliding && s.h === M.tall],
  Luft: [[], (i) => ({ f: 1, r: 1, yaw: 21, pitch: 0.7, jumpTap: i === 60 }), (s, i) => i > 90 && !s.ground && s.h === M.tall],
  Slide: [[], (i) => ({ f: 1, yaw: 2, slide: i > 60 }), (s, i) => i > 80 && s.ground && s.sliding && s.h === M.low],
  'Geduckt in der Luft': [[], (i) => ({ f: 1, jumpTap: i === 60, slide: i > 70 }), (s, i) => i > 90 && !s.ground && !s.sliding && s.h === M.low],
  Haken: [[tower], (i) => ({ f: 1, yaw: 0.1, pitch: 0.3, hook: true, hookTap: i === 60 }), (s, i) => i > 90 && s.hook && !s.ground],
  Hochziehen: [[cube], (i) => ({ f: 1, jumpTap: i === 60 }), (s) => s.mantle],
  'Wandlauf links': [[left], (i) => ({ f: 1, yaw: 0.25, jumpTap: i === 60 }), (s) => s.run?.side === 1 && s.time - s.run.t > 0.3],
  'Wandlauf rechts': [[right], (i) => ({ f: 1, yaw: -0.25, jumpTap: i === 60 }), (s) => s.run?.side === -1 && s.time - s.run.t > 0.3],
};
for (const [name, [solids, keys, ready]] of Object.entries(STATES)) test(`Kämpfer hin und zurück: ${name}`, () => {
  const f = play(solids, newState(0, 0.02, 0), keys, ready);
  seen(trip(f), f);
  // Auch wenn der Empfänger vorher in jedem anderen Zustand war, bleibt nichts davon hängen
  for (const [w, k, r] of Object.values(STATES)) seen(trip(f, trip(play(w, newState(0, 0.02, 0), k, r))), f);
});

test('Wandlauf in jede Richtung, jeden Tick', () => {
  for (let k = 0; k < 9; k++) for (const side of [1, -1]) {
    const a = k / 9 * 2 * PI, g = { s: newState() };
    const wall = side > 0 ? box(-3, 0, -80, -1, 12, 80, a) : box(1, 0, -80, 3, 12, 80, a);
    let n = 0;
    // Blick erst zur Wand, dann nach hinten: Die Seite gehört zum Lauf, nicht zum Blick
    play([wall], newState(0, 0.02, 0), (i, s) => ({ f: 1, yaw: a + side * (s.run && s.time - s.run.t > 0.6 ? 2.5 : 0.25), jumpTap: i === 60 }), (s, i) => {
      if (s.run) { n++; assert.equal(s.run.side, side); const f = { s, yaw: 0, pitch: 0, slot: 0, ads: 0 }; seen(trip(f, g), f); }
      return n && !s.run;
    });
    assert.ok(n > 100, `nur ${n} Ticks an der Wand`);
  }
});

test('Wandlauf in eine Ecke und nach einem Raketentreffer: Die Normale zeigt immer von der Wand weg', () => {
  for (const hit of [false, true]) for (const side of [1, -1]) {
    const s = newState(-0.55 * side, 3, 0), g = { s: newState() };
    let stop = 0, back = 0;
    s.vz = -6;
    play([side > 0 ? left : right, box(-30, 0, -20, 30, 12, -18)], s, () => ({ f: 1, yaw: 0.25 * side }), () => {
      if (hit && s.run && !back && s.time - s.run.t > 0.05) push(s, 0, 1.5, 13);
      if (s.run) { const f = { s, yaw: 0.25 * side, pitch: 0, slot: 0, ads: 0 }; stop += Math.hypot(s.vx, s.vz) < 0.1; back += s.vz > 1; seen(trip(f, g), f, s.vz > 1); }
      return s.time > 0.5 && !s.run;
    });
    assert.ok(hit ? back > 50 : stop > 0, `Fall nicht getroffen: ${stop} Ticks Stillstand, ${back} rückwärts`);
  }
});

test('toFighter: Wandlauf ohne Tempo gleich beim ersten Bild nimmt den Blick', () => {
  for (const [yaw, flags, x, z] of [[0, FLAG.run | FLAG.left, 1, 0], [0, FLAG.run, -1, 0], [PI / 2, FLAG.run | FLAG.left, 0, -1]]) {
    const g = { s: newState() };
    toFighter(g, { ...body(dice(1)), vx: 0, vz: 0, yaw, flags }, 1);
    near(g.s.run.x, x, 1e-9, 'x'); near(g.s.run.z, z, 1e-9, 'z');
  }
});

test('toFighter: leftT und landT nur beim Wechsel', () => {
  const g = { s: newState() }, p = body(dice(11)), G = FLAG.ground;
  const log = [0, 0, G, G, G, 0, 0, G].map((flags, i) => { toFighter(g, { ...p, y: i, flags }, i + 1); return [g.s.time, g.s.leftT, g.s.landT, g.s.airBefore, g.s.groundY]; });
  assert.deepEqual(log, [[1, -9, -9, 0, undefined], [2, -9, -9, 0, undefined], [3, -9, 3, 12, 2], [4, -9, 3, 12, 3], [5, -9, 3, 12, 4], [6, 6, 3, 12, 4], [7, 6, 3, 12, 4], [8, 6, 8, 2, 7]]);
});

test('toFighter: Haken, Wandlauf und Hochziehen merken sich ihren Beginn', () => {
  const g = { s: newState() }, p = body(dice(12));
  for (const [flag, begin] of [[FLAG.hook, () => g.s.hook?.t], [FLAG.run, () => g.s.run?.t], [FLAG.mantle, () => g.s.mantle?.end]]) {
    const log = [flag, flag, flag, 0, flag].map((flags, i) => { toFighter(g, { ...p, flags }, i + 1); return begin(); });
    assert.equal(log[1], log[0]); assert.equal(log[2], log[0]); assert.equal(log[3], undefined); assert.equal(log[4], log[0] + 4);
  }
});

test('fromFighter: genau die passenden Bits, auch bei fehlenden Angaben', () => {
  const f = Object.freeze({ s: Object.freeze(newState(1, 2, 3)), yaw: 0, pitch: 0 }), flags = (s, more) => fromFighter({ ...f, s: { ...f.s, ...s }, ...more }, 0, 0).flags;
  const { alive, ground, slide, low, run, left, hook, mantle, fire, reload } = FLAG, at = { x: 1, y: 1, z: 1 };
  assert.equal(flags(), alive);
  assert.equal(flags({}, { inp: null, w: null, alive: true }), alive);
  assert.equal(flags({}, { alive: false }), 0);
  assert.equal(flags({}, { inp: { fire: true }, w: { rel: null } }), alive | fire);
  assert.equal(flags({}, { inp: { fire: false }, w: { rel: { part: 'mag' } } }), alive | reload);
  assert.equal(flags({ ground: true, sliding: true, h: M.low }), alive | ground | slide | low);
  assert.equal(flags({ run: { x: 1, z: 0, side: 1 } }), alive | run | left);
  assert.equal(flags({ run: { x: -1, z: 0, side: -1 } }), alive | run);
  assert.equal(flags({ hook: at }), alive | hook);
  assert.equal(flags({ mantle: at }), alive | mantle);
  assert.equal(flags({ ground: true, sliding: true, h: M.low, run: { x: 1, z: 0, side: 1 }, hook: at, mantle: at }, { inp: { fire: true }, w: { rel: at } }), alive | ground | slide | low | run | left | hook | mantle | fire | reload);
  const out = { idx: 4 }, hooked = { ...f, s: { ...f.s, hook: { x: 7, y: 8, z: 9 } } };
  assert.equal(fromFighter(hooked, 5, 6, out), out);
  assert.deepEqual([out.idx, out.t, out.life, out.hx, out.hy, out.hz], [4, 5, 6, 7, 8, 9]);
  fromFighter(f, 6, 6, out);
  assert.deepEqual([out.hx, out.hy, out.hz, out.slot, out.ads, out.flags], [0, 0, 0, 0, 0, alive]);
});

test('Schwung: Jede Stufe kommt an, neben allen anderen Bits', () => {
  for (let level = 0; level < LEVELS.length; level++) {
    const f = { s: { ...newState(1, 2, 3), ground: true }, yaw: 0, pitch: 0, flow: { ...newFlow(), level } }, g = { s: newState(), flow: newFlow() };
    const { p } = readMe(packMe(HEAD, fromFighter(f, 5, 1)));
    toFighter(g, p, 1);
    assert.equal(g.flow.level, level); assert.equal(p.flags & 8191, FLAG.alive | FLAG.ground);
  }
  const g = { s: newState(), flow: newFlow() };
  toFighter(g, { ...body(dice(13)), flags: 65535 }, 1); assert.equal(g.flow.level, LEVELS.length - 1, 'höher als die letzte Stufe geht es nicht');
  toFighter({ s: newState() }, { ...body(dice(13)), flags: 65535 }, 1);
});

/* ------------------------------------------------------------------ Fuzz */
test('Fuzz: kaputte Bytes werfen oder liefern Gültiges', () => {
  const r = dice(99), n = { ok: 0, bad: 0 };
  const attempt = (fn, check) => { let q; try { q = fn(); } catch (e) { assert.ok(e instanceof Error); n.bad++; return; } check(q); n.ok++; };
  const numbers = (o) => { for (const k in o) assert.equal(typeof o[k], 'number', k); };
  const whole = (p) => { numbers(p); for (const k of FIELDS) assert.ok(k in p, k); };
  const checkMe = (q) => { numbers(q.head); if (q.p) { whole(q.p); for (const k in q.p) assert.ok(Number.isFinite(q.p[k]), k); } else assert.equal(q.p, null); };
  const checkAll = (q) => { numbers(q.head); q.list.forEach(whole); };
  for (let i = 0; i < 7000; i++) {
    const p = body(r, { idx: 1, hp: 50 });
    let b = i % 3 === 0 ? Uint8Array.from({ length: r() * 80 | 0 }, () => r() * 256) : i % 3 === 1 ? packMe(HEAD, r() < 0.2 ? null : p) : packAll(HEAD, [p, body(r, { idx: 2, hp: 1 })].slice(r() * 3));
    if (i % 3) for (let k = r() * 4 | 0; k > 0; k--) b[r() * b.length | 0] = r() * 256; // ein paar Bytes verdrehen
    if (r() < 0.2) b = b.subarray(0, r() * b.length | 0);
    b = inside(b);
    attempt(() => readMe(b), checkMe);
    attempt(() => readAll(b), checkAll);
    attempt(() => unpack(b), proper);
    const frame = pack(b, '[["é😀",{}]]');
    if (r() < 0.5) frame[r() * frame.length | 0] = r() * 256;
    attempt(() => unpack(frame.subarray(0, r() < 0.5 ? frame.length : r() * frame.length | 0)), proper);
  }
  assert.ok(n.ok > 3000 && n.bad > 3000, `beides kam vor: ${n.ok} gültig, ${n.bad} geworfen`);
});

test('Fuzz: beliebige Ereignisse überleben die Leitung', () => {
  const r = dice(100);
  for (let i = 0; i < 1500; i++) {
    const text = String.fromCharCode(...Array.from({ length: r() * 40 | 0 }, () => r() * (r() < 0.5 ? 128 : 65536))); // auch halbe Zeichen
    const events = [['move', { id: 'p1', what: text, t: r() * 3 * DAY }]], state = r() < 0.5 ? packMe(HEAD, null) : null;
    const [s, e] = unpack(inside(pack(state, JSON.stringify(events))));
    assert.deepEqual(s && s.slice(), state);
    assert.deepEqual(JSON.parse(e), events);
  }
});
