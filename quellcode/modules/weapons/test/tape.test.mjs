// node modules/weapons/test/tape.test.mjs: Aufnahmen packen, auspacken, schneller und langsamer abspielen
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { SR } from '../sound/dsp.js';
import { tape, unpack, respeed } from '../sound/tape.js';
import { encode } from '../tools/tape.mjs';

const HZ = 32000, tone = (f, n = HZ / 2, hz = HZ) => Float32Array.from({ length: n }, (_, i) => 0.7 * Math.sin(2 * Math.PI * f * i / hz)), pack = (x) => Buffer.from(encode(x)).toString('base64');
const pitch = (x) => { let n = 0, a = -1, b = 0; for (let i = 1; i < x.length; i++) if (x[i - 1] < 0 && x[i] >= 0) { if (a < 0) a = i; else n++; b = i; } return n / (b - a) * SR; }; // Nulldurchgänge
const near = (a, b, e, m) => assert.ok(Math.abs(a - b) <= e, `${m ?? ''} ${a} statt ${b}`);

test('Packen und Auspacken: das Rauschen liegt weit unter dem Ton', () => {
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647 * 2 - 1;
  const bang = Float32Array.from({ length: HZ / 2 }, (_, i) => rnd() * Math.exp(-i / 3000) * 0.9 + 0.3 * Math.sin(i / 40) * Math.exp(-i / 6000));
  for (const [x, min] of [[tone(440), 35], [tone(3000), 25], [bang, 17]]) {
    const y = unpack(pack(x), x.length); let s = 0, e = 0; for (let i = 0; i < x.length; i++) { s += x[i] ** 2; e += (x[i] - y[i]) ** 2; }
    assert.ok(10 * Math.log10(s / e) > min, `nur ${(10 * Math.log10(s / e)).toFixed(1)} dB`);
  }
});
test('Abspielen: richtige Tonhöhe und Länge bei jedem Tempo, Spitze 1', () => {
  const x = tone(500), play = tape({ ton: [HZ, x.length, pack(x)], paar: [HZ, x.length, pack(x), pack(x.map((v) => v / 2))] });
  for (const rate of [0.5, 0.93, 1, 1.4, 2]) { const y = play('ton', { rate }); near(pitch(y), 500 * rate, 1.5, `rate ${rate}:`); near(y.length / SR, 0.5 / rate, 0.002); near(Math.max(...y), 1, 0.03); assert.ok(Math.abs(y.at(-1)) < 1e-6); }
  near(play('ton', { from: 0.1, sec: 0.2 }).length, 0.2 * SR, 1); near(play('ton', { from: 0.4, sec: 2 }).length, 0.1 * SR, 3, 'nicht länger als das Band');
  const g = play('ton', { rate: (t) => 1 + t, sec: 0.3 }); near(g.length, 0.3 * SR, 1); near(pitch(g.subarray(0, 4410)), 525, 12); near(pitch(g.subarray(-4410)), 625, 12, 'gleitet');
  const [l, r] = play('paar'); near(Math.max(...l), 1, 0.03); near(Math.max(...r), 0.5, 0.03, 'Stereobild bleibt'); assert.throws(() => play('gibtsnicht'), /fehlt/);
});
test('Schneller spielen macht kein Fiepen', () => {
  const y = respeed(tone(12000), HZ, 2.2); let top = 0; for (let i = 500; i < y.length - 500; i++) top = Math.max(top, Math.abs(y[i])); assert.ok(top < 0.03, `Rest ${top.toFixed(3)}`); // läge bei 26 kHz
});
test('Pakete: heil, nicht zu groß, Herkunft notiert', async () => {
  const dir = new URL('../sound/data/', import.meta.url), files = readdirSync(dir).filter((f) => f.endsWith('.js')); let all = 0;
  const credits = readFileSync(new URL('../sound/AUFNAHMEN.md', import.meta.url), 'utf8');
  for (const f of files) {
    all += statSync(new URL(f, dir)).size; const { TAPES } = await import(new URL(f, dir)), text = readFileSync(new URL(f, dir), 'utf8');
    for (const [n, [hz, len, ...ch]] of Object.entries(TAPES)) { assert.ok(hz >= 8000 && hz <= 48000 && ch.length >= 1 && ch.length <= 2, n); for (const c of ch) assert.equal(atob(c).length, Math.ceil(len / 2), `${f} ${n}`); }
    for (const [, src] of text.matchAll(/\], \/\/ (.+)$/gm)) assert.ok(credits.includes(src), `Herkunft fehlt: ${src}`);
  }
  assert.ok(all < 3.7e6, `${(all / 1e6).toFixed(2)} MB Aufnahmen`);
});
