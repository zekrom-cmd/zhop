// Prüft im Labor (künstliches Netz, künstliche Zeit), wie glatt und wie ehrlich alles läuft. Start: node --test modules/net/test/lang/labor.test.mjs
// Dauert zu lange für npm test, deshalb ein eigener Ordner.
import test from 'node:test';
import assert from 'node:assert/strict';
import { SCENES } from '../lab/stunts.mjs';
import { scene } from '../lab/run.mjs';
import { Meter, quant } from '../lab/meter.mjs';

/* ------------------------------------------------------------------------ Labor */
const tame = Object.keys(SCENES).filter((s) => s !== 'surfen' && s !== 'kanten'); // da macht schon der echte Körper Sprünge, siehe track.test.mjs
const runs = new Map();
const lab = (net, what, coarse = false) => { const k = net + what + coarse; if (!runs.has(k)) { const S = scene({ net, what, coarse, secs: 26, seed: 2, ...(what === 'strecke' && { scenes: tame }) }); S.run(); runs.set(k, S); } return runs.get(k); };
const show = (r) => `<5 cm ${r.in5.toFixed(1)} %, <10 cm ${r.in10.toFixed(1)} %, Sprünge ${r.hop.toFixed(2)}/s, zurück ${r.back.toFixed(2)}/s, Zittern ${r.shake.toFixed(1)} m/s, Verzug ${r.delay.toFixed(0)} = ${r.line.toFixed(0)} + ${r.buffer.toFixed(0)} ms, lange geraten ${r.far.toFixed(1)} %`;

test('Labor, Glasfaser und normales Netz: 99 % der Bilder auf 5 cm genau, keine sichtbaren Sprünge', (t) => {
  for (const [net, what, coarse] of [['glasfaser', 'kampf'], ['glasfaser', 'strecke'], ['normal', 'kampf'], ['normal', 'strecke'], ['normal', 'kampf', true]]) { // true: Uhr des Servers springt in 5-ms-Schritten
    const r = Meter.report(lab(net, what, coarse).meter.sum()), say = `${net} ${what}${coarse ? ' grobe Uhr' : ''}: ${show(r)}`;
    t.diagnostic(say);
    assert.ok(r.n > 20000 && r.in5 > 98 && r.in10 > 99 && r.hop < 0.25 && r.back < 0.05 && r.far < 1 && r.still < 0.05, say); // üblich sind 0,01 Sprünge pro Sekunde, mehr nur, wo der Körper selbst hakt (Schrägen, world.js)
    assert.ok(r.shake99 < 4 && r.shake < 3 && r.yawHop < 1 && r.buffer < 30, say);
  }
});

test('Labor, WLAN: 95 % auf 10 cm und keine Rückwärtsruckler', (t) => {
  const r = Meter.report(lab('wlan', 'kampf').meter.sum());
  t.diagnostic(show(r));
  assert.ok(r.in10 > 98 && r.back < 0.05 && r.hop < 0.25 && r.far < 1 && r.buffer < 40, show(r));
});

test('Labor, schlechtes Netz: läuft aus, aber zappelt nicht', (t) => {
  for (const net of ['hotspot', 'mies']) {
    const r = Meter.report(lab(net, 'kampf').meter.sum());
    t.diagnostic(`${net}: ${show(r)}`);
    assert.ok(r.in10 > 90 && r.back < 0.1 && r.shake99 < 4 && r.shake < 5 && r.buffer < 170, `${net}: ${show(r)}`);
  }
});

test('Labor: Wer 600 ms Ping hat, läuft für die anderen trotzdem glatt', (t) => {
  const { groups } = scene({ net: 'normal', secs: 16, seed: 4, cast: [['mensch144', 144], ['weit weg', 144, null, { ms: 300, jitter: 15 }]] }).run(), r = Meter.report(groups.get('weit weg'));
  t.diagnostic(show(r));
  assert.ok(r.in5 > 96 && r.hop < 0.2 && r.back < 0.2 && r.far < 1 && r.buffer < 50, show(r));
});

test('Labor: 30 Proben von Menschen sehen so glatt aus wie 60 von Bots, auch wenn der Mensch ruckelt', () => {
  const { groups } = lab('normal', 'kampf').meter, r = (name) => Meter.report(groups.get(name));
  const bot = r('bot');
  for (const name of ['mensch60', 'mensch144', 'mensch240']) assert.ok(r(name).in5 > 97 && r(name).in10 > 98.5 && r(name).hop < 0.15 && r(name).shake < bot.shake + 1, `${name}: ${show(r(name))} gegen ${show(bot)}`);
  assert.ok(r('ruckler').back < 0.1 && r('ruckler').in5 > 95 && r('ruckler').shake < 2, show(r('ruckler')));
});

test('Labor: Was auf dem Schirm ein Treffer war, zählt, außer das Ziel war schon tot oder geschützt', () => {
  for (const net of ['glasfaser', 'normal', 'wlan', 'hotspot', 'mies']) {
    const { shots } = lab(net, 'kampf').meter, fair = shots.sent - (shots.why['Ziel schon tot'] ?? 0) - (shots.why.Spawnschutz ?? 0) - (shots.why['Schütze tot'] ?? 0) - (shots.why['Runde vorbei'] ?? 0);
    assert.ok(shots.sent > 15 && shots.counted / fair >= 0.99, `${net}: ${shots.counted} von ${shots.sent} ${JSON.stringify(shots.why)}`);
  }
});

test('Labor: Schüsse, Sprünge und Explosionen der anderen kommen vollständig an, einmal und in der richtigen Reihenfolge', () => {
  const TYPES = new Set(['move', 'shot', 'boom', 'swing', 'reload', 'switch', 'dry']);
  for (const net of ['normal', 'hotspot']) {
    const S = scene({ net, secs: 14, seed: 5 }), list = new Map(); // wer -> was er laut Match getan hat
    const key = (type, d) => JSON.stringify([type, d.slot, d.what, d.n, d.x, d.ox, d.oy, d.t], (k, v) => (typeof v === 'number' ? Math.round(v * 1000) / 1000 : v));
    S.match.bus.on('*', (d, type) => { if (TYPES.has(type) && d.id) { if (!list.has(d.id)) list.set(d.id, []); list.get(d.id).push(key(type, d)); } });
    S.run();
    let total = 0;
    for (const p of S.players) for (const f of p.G.fighters) {
      if (f.kind !== 'net') continue;
      const got = p.log.filter(([, type, d]) => TYPES.has(type) && d.id === f.id).map(([, type, d]) => key(type, d)), all = list.get(f.id) ?? [];
      if (got.length < 5) continue;
      const from = all.indexOf(got[0]); // davor war der Zuschauer noch nicht da
      assert.ok(from >= 0);
      assert.deepEqual(got, all.slice(from, from + got.length), `${p.name} sieht ${f.id}`);
      assert.ok(all.length - from - got.length < 25, `${all.length - from - got.length} fehlen am Ende`); // was noch unterwegs ist
      total += got.length;
    }
    assert.ok(total > 800, `${total} Ereignisse`);
  }
});

test('Labor: Zeitlupe und Zeitraffer bleiben unsichtbar, auch wenn der Gegner Bilder verliert', (t) => {
  const { sim, players, run } = scene({ net: 'normal', secs: 20, seed: 3 }), pace = [], from = new Map(); // Gang der gezeigten Zeit, über je 100 ms
  sim.at(6000, () => { for (const p of players) {
    const old = p.onframe;
    p.onframe = () => {
      old();
      for (const f of p.G.fighters) {
        const key = p.name + f.id, z = from.get(key);
        if (f.kind !== 'net') continue;
        if (!f.alive) { from.delete(key); continue; }
        if (z && sim.t - z.t < 100) continue;
        if (z) pace.push((f.nt - z.nt) / (sim.t - z.t));
        from.set(key, { t: sim.t, nt: f.nt });
      }
    };
  } });
  run();
  const [low, high] = [quant(pace, 0.005), quant(pace, 0.995)];
  t.diagnostic(`Gang ${low.toFixed(2)} bis ${high.toFixed(2)} (99 % von ${pace.length})`);
  assert.ok(pace.length > 1000 && low > 0.8 && high < 1.16);
});
