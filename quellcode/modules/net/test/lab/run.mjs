// Misst, wie glatt und wie ehrlich der Online-Modus ist. Start: node modules/net/test/lab/run.mjs [profil,profil | alle] [kampf,strecke] [Sekunden] ...
// Danach beliebig: grob (Serveruhr springt in 5-ms-Schritten), genau (jede Gruppe einzeln), schlimm (die Sprünge einzeln), s7 (anderer Zufall), zeit, json
// kampf: echte Karte, Menschen mit Bot-KI und Bots. strecke: Kunststücke mit bis zu 40 m/s, ohne Schießerei.
import { Sim, NETS, wire, drive, serverClock } from './net.mjs';
import { Player } from './player.mjs';
import { Meter } from './meter.mjs';
import { testTrack, stuntPilot, SCENES } from './stunts.mjs';
import { Match } from '../../server/match.js';
import { buildMap } from '../../../../js/map.js';
import { World } from '../../../../js/world.js';
import { buildNav } from '../../../bots/index.js';

let real = null;
export function realMap() {
  if (!real) { const map = buildMap(), world = new World(map.solids, map.water?.y); real = { map, world, nav: buildNav(map, world) }; }
  return real;
}

// Wer mitspielt: [Gruppe, Bilder pro Sekunde, Ruckler]
const CAST = [['mensch60', 60], ['mensch144', 144], ['mensch240', 240], ['ruckler', 144, [2, 80]]];

export function scene({ net = 'normal', what = 'kampf', secs = 60, seed = 1, coarse = false, bots = 4, cast = CAST, scenes, kind } = {}) {
  const sim = new Sim(seed), place = what === 'kampf' ? realMap() : testTrack(), names = new Map();
  const match = new Match({ map: place.map, code: 'LABOR', rng: sim.rng, options: { fill: what === 'kampf' ? cast.length + bots : 0, time: 3600, level: 'normal' }, world: place.world, nav: place.nav });
  if (what === 'strecke') { // Jedes Kunststück fängt woanders an. So weit auf einmal lässt das Match sonst niemanden kommen (FAST in match.js), hier schon.
    const { onState } = match;
    match.onState = (P, m, time) => { if (P.W?.last && m.p) P.W.last = { ...P.W.last, x: m.p.x, y: m.p.y, z: m.p.z }; return onState.call(match, P, m, time); };
  }
  const now = serverClock(sim, coarse), line = typeof net === 'string' ? NETS[net] : net, players = [];
  const meter = new Meter(sim, match, { kind: kind ?? ((id) => names.get(id) ?? 'bot') });
  drive(sim, match, { now });
  cast.forEach(([group, fps, hiccup = null, over = null], i) => sim.after(100 + i * 330, () => {
    const p = new Player(sim, wire(sim, () => match, over ?? line, over ?? line, now), {
      ...place, name: group, fps, hiccup, cpu: 3, off: 7000 * i - 9000, drift: (i - 1.5) * 4e-5,
      pilot: what === 'kampf' ? null : stuntPilot({ rng: sim.rng, lane: 0, scenes: scenes ?? shuffle(Object.keys(SCENES), sim.rng) }),
    });
    p.onstart = () => { names.set(p.client.welcome.id, group); meter.attach(p); };
    players.push(p);
  }));
  meter.scene = (id) => players.find((p) => p.client.welcome?.id === id)?.scene;
  return { sim, match, meter, players, place, run: () => { sim.run(secs * 1000 + 4000); return meter; } };
}
const shuffle = (L, rng) => { for (let i = L.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [L[i], L[j]] = [L[j], L[i]]; } return L; };

const f1 = (x) => x.toFixed(1), f2 = (x) => x.toFixed(2);
const COLS = [
  ['Fehler cm 50/95/99/max', (r) => `${f1(r.e50)} ${f1(r.e95)} ${f1(r.e99)} ${r.max.toFixed(0)}`], ['<5cm', (r) => f1(r.in5)], ['<10cm', (r) => f1(r.in10)],
  ['Sprung/s', (r) => f2(r.hop)], ['zurück/s', (r) => f2(r.back)], ['Zittern m/s rms/99', (r) => `${f2(r.shake)} ${f1(r.shake99)}`], ['Verzug = Leitung + Puffer', (r) => `${r.delay.toFixed(0)} = ${r.line.toFixed(0)} + ${r.buffer.toFixed(0)}`],
  ['geraten %/>50ms/steht', (r) => `${r.ahead.toFixed(0)} ${f2(r.far)} ${f2(r.still)}`], ['Blick ° 95/99', (r) => `${f1(r.yaw95)} ${f1(r.yaw99)}`], ['Blicksprung/s', (r) => f2(r.yawHop)], ['Blickzittern °/s', (r) => r.yawShake.toFixed(0)],
  ['falscher Zust. %', (r) => f1(r.wrong)], ['Flackern/s echt', (r) => `${f2(r.flips)} ${f2(r.trueFlips)}`], ['Schuss neben Figur cm', (r) => (r.shots ? r.shot95.toFixed(0) : '-')],
];
export function table(rows) {
  const all = [['', ...COLS.map((c) => c[0])], ...rows.map(([name, r]) => [name, ...COLS.map((c) => c[1](r))])], w = all[0].map((_, i) => Math.max(...all.map((r) => r[i].length)));
  return all.map((r) => r.map((c, i) => (i ? c.padStart(w[i]) : c.padEnd(w[i]))).join('  ')).join('\n');
}

if (process.argv[1]?.endsWith('run.mjs')) {
  const [, , nets = 'alle', kinds = 'kampf,strecke', secs = '60', ...more] = process.argv, coarse = more.includes('grob'), out = {};
  for (const what of kinds.split(',')) {
    const rows = [], hits = [];
    for (const net of nets === 'alle' ? Object.keys(NETS) : nets.split(',')) {
      const t0 = performance.now(), m = scene({ net, what, secs: +secs, coarse, seed: +(more.find((x) => /^s\d+$/.test(x))?.slice(1) ?? 1) }).run(), took = performance.now() - t0;
      if (more.includes('genau')) for (const g of [...m.groups.keys()].sort()) rows.push([`${net} ${g}`, Meter.report(m.groups.get(g))]);
      rows.push([net, Meter.report(m.sum())]);
      (out[what] ??= {})[net] = Meter.report(m.sum());
      const S = m.shots;
      if (what === 'kampf') hits.push(`${net.padEnd(10)} ${S.sent} Treffer auf dem Schirm, ${S.counted} gezählt (${f1(100 * S.counted / (S.sent || 1))} %)  ${JSON.stringify(S.why)}  bis hurt beim Opfer ${quant2(S.hurt)} ms`);
      if (more.includes('schlimm')) console.log(net, m.sum().worst.slice(0, 40).map((w) => w.join(' ')).join('\n'));
      if (more.includes('zeit')) console.log(net, what, took.toFixed(0), 'ms');
    }
    if (!more.includes('json')) console.log(`\n${what}, ${secs} s${coarse ? ', grobe Serveruhr' : ''}\n${table(rows)}\n${hits.join('\n')}`);
  }
  if (more.includes('json')) console.log(JSON.stringify(out));
}
function quant2(L) { const s = [...L].sort((a, b) => a - b); return s.length ? `${s[s.length >> 1].toFixed(0)} / ${s[Math.floor(s.length * 0.95)].toFixed(0)}` : '-'; }
