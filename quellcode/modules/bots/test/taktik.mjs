// Messung für Kopf und Kampf-Beine: Matches mit echten Regeln, dazu Kennzahlen, die man der Tabelle der Arena nicht ansieht.
// node modules/bots/test/taktik.mjs [sekunden] [stufe oder Mischung] [seeds] [ab]
//   ab = die Hälfte der Bots spielt mit der alten Version aus test/alt/ (Vergleich bei gleicher Stufe)
import { M, speedOf } from '../../../js/move.js';
import { createArena, loadMap, navOf } from './arena.mjs';
import { equip } from './duell.mjs';

const wrap = (a) => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));

// Hängt Zähler an eine Arena. Liefert Summen je Gruppe (f.gruppe).
export function watchArena(A, { bucket = (f) => f.gruppe } = {}) {
  const S = new Map(), sum = (f) => {
    const k = bucket(f);
    let s = S.get(k);
    if (!s) S.set(k, s = { n: 0, live: 0, kills: 0, tode: 0, wasser: 0, still: 0, laengste: 0, stillN: 0, wehrlos: 0, vonHinten: 0, dmg: 0, dmgHinten: 0, flucht: 0, fluchtOk: 0, kampf: 0, kampfN: 0, dist: 0, air: 0, fast: 0, oben: 0, kampfT: 0, kampfV: 0, modes: {}, killDist: 0, slots: [0, 0, 0, 0, 0], sicht: 0, tick: 0, tickMs: 0, worst: 0, heil: 0 });
    return s;
  };
  const Q = new Map(), of = (f) => {
    let q = Q.get(f.id);
    if (!q) Q.set(f.id, q = { stillT: 0, stillWhy: '', shotT: -99, firstHurt: -99, mode: '', fleeT: -1, fleeHp: 0, fightT: -1, x: 0, z: 0, alive: false });
    return q;
  };
  for (const f of A.fighters) sum(f).n++;
  const by = (id) => A.game.byId.get(id), log = [];
  A.bus.on('shot', (e) => { of(by(e.id)).shotT = A.time; });
  A.bus.on('hit', (e) => {
    if (e.from === e.to) return;
    const v = by(e.to), k = by(e.from), s = sum(v), q = of(v);
    if (!v.alive || v.protect > A.time) return;
    s.dmg += e.dmg;
    const off = Math.abs(wrap(Math.atan2(-(k.s.x - v.s.x), -(k.s.z - v.s.z)) - v.yaw));
    if (off > Math.PI * 0.6) s.dmgHinten += e.dmg;
    if (A.time - q.firstHurt > 4) q.firstHurt = A.time;
  });
  A.bus.on('kill', (e) => {
    const v = by(e.to), k = by(e.from), s = sum(v), q = of(v);
    s.tode++;
    if (e.slot < 0) s.wasser++;
    if (k) {
      const t = sum(k); t.kills++; if (e.slot >= 0) t.slots[e.slot]++;
      t.killDist += Math.hypot(k.s.x - v.s.x, k.s.y - v.s.y, k.s.z - v.s.z);
      if (q.shotT < q.firstHurt - 0.3) s.wehrlos++;
      const off = Math.abs(wrap(Math.atan2(-(k.s.x - v.s.x), -(k.s.z - v.s.z)) - v.yaw));
      if (off > Math.PI * 0.6) s.vonHinten++;
    }
    if (q.fleeT >= 0) { s.flucht++; q.fleeT = -1; }
    if (q.fightT >= 0) { s.kampf += (q.seeT ?? A.time) - q.fightT; }
    q.fightT = -1; q.firstHurt = -99; q.stillT = 0;
  });
  const heat = { cs: 2, x0: A.map.min[0], z0: A.map.min[2], w: Math.ceil((A.map.max[0] - A.map.min[0]) / 2) + 1, h: Math.ceil((A.map.max[2] - A.map.min[2]) / 2) + 1, d: null };
  heat.d = new Float64Array(heat.w * heat.h);
  let n = 0;
  return {
    S, heat, log,
    step() {
      n++;
      for (const f of A.fighters) {
        const q = of(f), b = A.bots.bots.get(f.id), s = sum(f), v = speedOf(f.s);
        if (!f.alive) { q.stillT = 0; q.fleeT = -1; q.fightT = -1; continue; }
        s.live += M.tick; s.dist += v * M.tick;
        if (!f.s.ground) s.air += M.tick;
        if (v > 12) s.fast += M.tick;
        if (f.s.y > (b.brain.sight?.base ?? 0) + 4) s.oben += M.tick; // auf Dächern, Containerstapeln, dem Schiffsaufbau
        s.modes[b.mode] = (s.modes[b.mode] ?? 0) + M.tick;
        if (n % 16 === 0) { const i = Math.floor((f.s.x - heat.x0) / heat.cs), j = Math.floor((f.s.z - heat.z0) / heat.cs); if (i >= 0 && j >= 0 && i < heat.w && j < heat.h) heat.d[j * heat.w + i]++; }
        // Stehen
        if (v < 1) {
          if (!q.stillT) q.stillT = A.time;
          s.still += M.tick; q.stillWhy = `${b.mode}/${b.brain.why ?? ''}/${b.fight.kind ?? ''}`;
          const t = A.time - q.stillT; if (t > s.laengste) { s.laengste = t; s.laengsteWarum = `${f.name} ${q.stillWhy} bei ${f.s.x.toFixed(1)}/${f.s.y.toFixed(1)}/${f.s.z.toFixed(1)} t=${A.time.toFixed(1)}`; }
          if (t > 1 && !q.stillLog) { q.stillLog = true; s.stillN++; log.push(`${A.time.toFixed(1)} ${f.name} ${q.stillWhy} ${f.s.x.toFixed(1)}/${f.s.y.toFixed(1)}/${f.s.z.toFixed(1)}`); }
        } else { q.stillT = 0; q.stillLog = false; }
        // Kampf: Ziel sichtbar
        const see = b.target && b.target.vis;
        if (see) { s.kampfT += M.tick; s.kampfV += v * M.tick; if (q.fightT < 0) { q.fightT = A.time; s.kampfN++; } q.seeT = A.time; } else if (q.fightT >= 0 && A.time - q.seeT > 1.5) { s.kampf += q.seeT - q.fightT; q.fightT = -1; }
        // Rückzug: gelungen, wenn der Bot danach wieder über 70 Leben hat
        const flee = b.mode === 'flee' || b.mode === 'heal' || b.brain.why === 'heilen';
        if (flee && q.fleeT < 0 && f.hp < 70) { q.fleeT = A.time; q.fleeHp = f.hp; }
        if (q.fleeT >= 0 && f.hp > 85) { s.flucht++; s.fluchtOk++; q.fleeT = -1; }
        if (q.fleeT >= 0 && !flee && A.time - q.fleeT > 12) { s.flucht++; q.fleeT = -1; }
      }
    },
  };
}

// Wie gleichmäßig verteilen sich die Bots? 1 = überall gleich viel, 0 = alle auf einem Fleck (Entropie über begehbare 4-m-Felder)
export function spread(heat, nav) {
  const big = new Map(), all = new Set();
  const key = (x, z) => `${Math.floor(x / 6)},${Math.floor(z / 6)}`;
  for (const i of nav.home) { const c = nav.nodes[i]; all.add(key(nav.X(c), nav.Z(c))); }
  let sum = 0;
  for (let j = 0; j < heat.h; j++) for (let i = 0; i < heat.w; i++) { const v = heat.d[j * heat.w + i]; if (!v) continue; const k = key(heat.x0 + (i + 0.5) * heat.cs, heat.z0 + (j + 0.5) * heat.cs); big.set(k, (big.get(k) ?? 0) + v); sum += v; }
  let H = 0, top = 0;
  for (const v of big.values()) { const p = v / sum; H -= p * Math.log(p); top = Math.max(top, p); }
  return { gleich: H / Math.log(all.size), top };
}

export function rows(S) {
  const out = {};
  for (const [k, s] of [...S].sort((a, b) => (a[0] > b[0] ? 1 : -1))) {
    const pct = (a, b) => `${(100 * a / Math.max(1e-9, b)).toFixed(0)}%`;
    out[k] = {
      bots: s.n, 'K/D': (s.kills / Math.max(1, s.tode)).toFixed(2), kills: s.kills, tode: s.tode, wasser: s.wasser, 'm/s': (s.dist / s.live).toFixed(1), 'm/s Kampf': (s.kampfV / Math.max(1e-9, s.kampfT)).toFixed(1), luft: pct(s.air, s.live), 'v>12': pct(s.fast, s.live), oben: pct(s.oben, s.live),
      steht: pct(s.still, s.live), 'steht>1s': s.stillN, längste: s.laengste.toFixed(1), wehrlos: pct(s.wehrlos, s.tode), 'v. hinten': pct(s.vonHinten, s.tode), 'Kampf s': (s.kampf / Math.max(1, s.kampfN)).toFixed(2), flucht: `${s.fluchtOk}/${s.flucht}`, 'Kill m': (s.killDist / Math.max(1, s.kills)).toFixed(0), waffen: s.slots.join('/'),
    };
  }
  return out;
}

if (process.argv[1]?.endsWith('taktik.mjs')) {
  const secs = Number(process.argv[2] ?? 120), mix = process.argv[3] ?? 'mix', seeds = Number(process.argv[4] ?? 4), ab = process.argv[5] === 'ab', first = Number(process.argv[6] ?? 1);
  const map = await loadMap(), nav = await navOf(map);
  const levels = mix === 'mix' ? 'chillig,chillig,normal,normal,schwitzer,schwitzer,gottlos,gottlos'.split(',') : Array(8).fill(mix);
  const groups = ab && mix === 'alle' ? ['chillig', 'normal', 'schwitzer', 'gottlos'] : [mix];
  for (const g of groups) {
    const S = new Map(), lv = g === 'mix' ? levels : Array(8).fill(g);
    let time = 0, busy = 0, ticks = 0, worst = 0, heat = null, log = [], km = 0;
    // Beim Vergleich läuft jeder Seed zweimal mit vertauschten Rollen, sonst entscheiden Charaktere und gewürfeltes Können
    for (let sd = first, turn = 0; sd < first + seeds; ab && !turn ? turn = 1 : (turn = 0, sd++)) {
      const A = createArena({ map, nav, seed: sd, levels: lv });
      A.fighters.forEach((f, i) => {
        const b = A.bots.bots.get(f.id), alt = ab && (i + turn) % 2 === 0;
        if (alt) equip(b, 'alt:alt');
        f.gruppe = ab ? (alt ? 'alt' : 'neu') : g === 'mix' ? f.level : b.style.id;
      });
      const W = watchArena(A);
      while (A.time < secs) { A.step(); W.step(); }
      for (const [k, s] of W.S) { const t = S.get(k); if (!t) S.set(k, s); else for (const q of Object.keys(s)) if (typeof s[q] === 'number') { if (q === 'laengste') { if (s[q] > t[q]) { t[q] = s[q]; t.laengsteWarum = s.laengsteWarum; } } else t[q] += s[q]; } else if (q === 'slots') s[q].forEach((v, i) => { t[q][i] += v; }); else if (q === 'modes') for (const m of Object.keys(s[q])) t[q][m] = (t[q][m] ?? 0) + s[q][m]; }
      if (!heat) heat = W.heat; else W.heat.d.forEach((v, i) => { heat.d[i] += v; });
      log.push(...W.log.map((l) => `Seed ${sd}: ${l}`)); time += A.time; busy += A.busy; ticks += A.time / M.tick * lv.length; worst = Math.max(worst, A.worst); km += A.fighters.reduce((a, f) => a + f.kills, 0);
    }
    console.log(`\n${g}: ${ab ? seeds * 2 : seeds} Matches à ${secs} s, ${(km / time * 60).toFixed(1)} Kills/min, ${(busy / ticks * 1000).toFixed(1)} µs pro Bot-Tick, längster Tick ${worst.toFixed(1)} ms, Verteilung ${JSON.stringify(spread(heat, nav))}`);
    console.table(rows(S));
    for (const [k, s] of S) { const l = Object.values(s.modes).reduce((a, b) => a + b, 0); console.log(k.padEnd(12), Object.entries(s.modes).sort((a, b) => b[1] - a[1]).map(([m, v]) => `${m} ${(100 * v / l).toFixed(0)}%`).join('  '), s.laengsteWarum ? `| am längsten: ${s.laengsteWarum}` : ''); }
    if (process.env.LOG) console.log(log.slice(0, Number(process.env.LOG)).join('\n'));
  }
}
