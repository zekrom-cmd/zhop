// Sehen die Bots aus wie Menschen? Misst über viele Matches, was beim Zuschauen auffällt, als Tabelle je Stufe,
// und nennt zu jedem Punkt die schlimmsten Stellen mit Seed, Bot und Uhrzeit. Die kann man mit tools/film.mjs anschauen.
//
//   node modules/bots/tools/looks.mjs                                  alle Stufen, je 4 Matches zu 45 s
//   node modules/bots/tools/looks.mjs stufen=gottlos matches=8 sek=60  gezielter
//   node modules/bots/tools/looks.mjs funde=5 was=zittern              nur bestimmte Stellen auflisten, dafür mehr
//
//   node modules/bots/tools/looks.mjs karte=freibad spielart=paket     andere Karte (id oder Pfad zur Datei), andere Spielart (js/modes.js)
//
//   node modules/bots/tools/looks.mjs matches=6 merke=/tmp/vorher.json      Werte ablegen,
//   node modules/bots/tools/looks.mjs matches=6 gegen=/tmp/vorher.json      nach der Änderung vergleichen: nennt nur, was über dem Rauschen liegt
//
// Die Spalte "Richtwert" ist geschätzt, nicht an echten Spielern gemessen, und nach dem Anschauen vieler Bildfolgen nachgezogen:
// Was dort nach Mensch aussah, liegt innerhalb. "!" = liegt daneben, also anschauen.
import fs from 'node:fs';
import { wrap } from '../core.js';
import { BIT, LEVELS, openMap, createMatch, createTrace, levelsFor, M } from '../demo/match.js';

const DEG = 180 / Math.PI, HZ = 1 / M.tick;
const pct = (list, p) => { if (!list.length) return NaN; const a = Float64Array.from(list).sort(); return a[Math.min(a.length - 1, Math.floor(p * a.length))]; };

/* ------------------------------------------------------------- Auswertung */
// Sammelt alles einer Stufe. Rohsummen erst am Ende teilen, damit lange und kurze Matches gleich zählen.
export function newStats() {
  return {
    live: 0, free: 0, fight: 0, noTarget: 0, match: 0, turnFree: [], turnFight: [], max100: [], ruck: 0, zitter: 0, zitterP: 0, pendel: 0,
    wall: 0, floor: 0, side: 0, sideOf: 0, stand: 0, push: 0, bump: 0, tapShort: 0, keyFree: 0, keyFight: 0, circle: 0, spin: 0, back: 0,
    air: 0, airFight: 0, speed: 0, fast: 0, standFight: 0, fastFight: 0, kills: 0, shots: 0, hits: 0, fights: [], off: [], glued: 0, gluedOf: 0,
    react: [], lonely: [], start: [], sync: { seen: 0, chance: 0 }, near: 0, mid: 0, far: 0, water: 0, finds: [], guns: [0, 0, 0, 0, 0],
    flights: 0, flips: 0, goals: 0, against: 0, rigid: 0, rigidOf: 0, glance: 0, brake: 0, brakeFight: 0, modes: 0, blink: 0, blind: 0, move: 0, sky: 0, whirl: 0, orbit: 0, jitter: 0, hang: 0, hooks: 0, hooksLoose: 0, deaf: 0,
  };
}

// Umkehrpunkte einer Kurve (Grad), kleinere Ausschläge als h zählen nicht. fn(iStart, iEnde, Ausschlag)
function swings(v, a, b, h, fn) {
  let lo = v[a], hi = v[a], li = a, hj = a, dir = 0, from = a;
  for (let i = a + 1; i < b; i++) {
    const x = v[i];
    if (x > hi) { hi = x; hj = i; if (dir < 0 && hi - lo >= h) { fn(from, li, vAbs(v, from, li)); from = li; dir = 1; lo = x; li = i; } }
    if (x < lo) { lo = x; li = i; if (dir > 0 && hi - lo >= h) { fn(from, hj, vAbs(v, from, hj)); from = hj; dir = -1; hi = x; hj = i; } }
    if (!dir && hi - lo >= h) { dir = hj > li ? 1 : -1; from = dir > 0 ? li : hj; if (dir > 0) { lo = x; li = i; } else { hi = x; hj = i; } }
    if (dir > 0 && x >= hi) { lo = x; li = i; }
    if (dir < 0 && x <= lo) { hi = x; hj = i; }
  }
}
const vAbs = (v, a, b) => Math.abs(v[b] - v[a]);
// Modi, in denen er unterwegs ist. Nur hier fallen neue Ziele und Vollbremsungen auf: Wer kämpft, flieht oder in Deckung wartet, darf das.
const ROAD = new Set(['roam', 'hunt', 'push']);

export function analyse(T, S, { seed, level }) {
  const dt = M.tick, m = T.match, find = (what, c, i, len, value, note = '') => S.finds.push({ what, level, seed, bot: c.id, name: c.name, style: c.style, t: c.t[Math.max(0, i)], len: len * dt, value, note });
  S.match += T.n * dt;
  const taps = [];
  for (const c of T.tracks.values()) {
    const n = T.n, yaw = new Float64Array(n), pit = new Float64Array(n);
    for (let i = 0; i < n; i++) { yaw[i] = c.yaw[i] * DEG; pit[i] = c.pitch[i] * DEG; }
    const v = (i) => Math.hypot(c.vx[i], c.vz[i]), has = (i, b) => (c.bits[i] & b) !== 0;
    const seeing = (i) => (c.bits[i] & BIT.see) !== 0, noFoe = (i) => (c.bits[i] & BIT.target) === 0;

    // Abschnitte zwischen Spawn und Tod
    for (let a = 0; a < n;) {
      if (!has(a, BIT.alive)) { a++; continue; }
      let b = a; while (b < n && has(b, BIT.alive)) b++;
      const spawned = a > 0;
      let ruckT = -99, spinT = -999, circT = -999, backT = -999, lonely = 0, moved = -1;
      // laufende Serien: { von, zählt }
      let gx = NaN, gz = NaN, lookT = -1, brakeT = -99, seenT = -999, modeT = a, road = false, whirlT = -999, flyT = a, dir = NaN, orbT = -999, orb0 = 0, arc = 0, aimT = a;
      const run = { wall: -1, stand: -1, push: -1, side: -1, glue: -1, blind: -1, sky: -1, jit: -1, hang: -1 }, arcs = new Float64Array(b - a), keys = [];
      const close = (k, i, min, fn) => { if (run[k] >= 0) { const len = i - run[k]; if (len * dt >= min) fn(run[k], len); run[k] = -1; } };
      for (let i = a; i < b; i++) {
        S.live += dt;
        const sp = v(i), see = seeing(i), foe = !noFoe(i), gr = has(i, BIT.ground), busy = has(i, BIT.link | BIT.mantle | BIT.run | BIT.hook), way = ROAD.has(T.modes[c.mode[i]]), cheer = T.minds[c.mind[i]] === 'jubelt';
        if (see) S.fight += dt; else S.free += dt;
        if (way && !see) S.move += dt;
        // Kopf: Wie oft überlegt er es sich anders, und wie oft gleich wieder?
        if (i > a && c.mode[i] !== c.mode[i - 1]) { S.modes++; if (i - modeT < 0.3 * HZ && modeT > a) S.blink++; modeT = i; }
        if (!foe) { S.noTarget += dt; lonely += dt; } else { if (lonely > 0) S.lonely.push(lonely); if (lonely > 14) find('ohne Ziel', c, i - lonely / dt, lonely / dt, lonely); lonely = 0; }
        S.speed += sp * dt; if (sp > 12) S.fast += dt; if (!gr) S.air += dt;
        if (see) { if (!gr) S.airFight += dt; if (sp < 3) S.standFight += dt; if (sp > 8) S.fastFight += dt; }
        if (moved < 0 && sp > 4) { moved = i; if (spawned) { S.start.push((i - a) * dt); if ((i - a) * dt > 0.8) find('träger Start', c, a, i - a, (i - a) * dt); } }

        // Blick
        if (i > a + 2) {
          const w = (yaw[i] - yaw[i - 1]) * HZ, wp = (pit[i] - pit[i - 1]) * HZ, turn = Math.hypot(w * Math.cos(c.pitch[i]), wp);
          if (i % 3 === 0) (see ? S.turnFight : S.turnFree).push(turn);
          const w2 = (yaw[i - 2] - yaw[i - 3]) * HZ;
          if (!see && Math.abs(w - w2) > 250 && i - ruckT > 8) { S.ruck++; ruckT = i; find('ruckt', c, i, 1, Math.abs(w - w2)); }
        }
        if (i - a > 13 && i % 3 === 0) { const q = Math.abs(yaw[i] - yaw[i - 13]); S.max100.push(q); if (q > 110) find('Blitzdrehung', c, i - 13, 13, q); }
        if (i - a > 256 && i - spinT > 256) { const q = Math.abs(yaw[i] - yaw[i - 256]); if (q > 450) { S.spin++; spinT = i; find('dreht sich im Kreis', c, i - 256, 256, q); } }
        if (Math.abs(pit[i]) > 40 && !foe && !busy) S.floor += dt;
        // Schaut in den Himmel, ohne dass dort jemand ist (meist hängt da die Erinnerung an einen Fliegenden)
        if (pit[i] > 20 && !see && !busy && !has(i, BIT.trick)) { S.sky += dt; if (run.sky < 0) run.sky = i; } else close('sky', i, 0.5, (s, l) => find('starrt in den Himmel', c, s, l, l * dt, T.modes[c.mode[s]]));
        // Einmal ganz herum in einer halben Sekunde: dreht zum neuen Ziel den langen Weg
        if (i - a > 64 && i - whirlT > 128 && !has(i, BIT.trick) && Math.abs(yaw[i] - yaw[i - 64]) > 270) { S.whirl++; whirlT = i; find('einmal ganz herum', c, i - 64, 64, Math.abs(yaw[i] - yaw[i - 64])); }

        // Nase an der Wand
        if (c.wall[i] < 2 && !busy && !see) { if (run.wall < 0) run.wall = i; } else close('wall', i, 0.35, (s, l) => { S.wall += l * dt; find('starrt auf Wand', c, s, l, l * dt); });
        // Schaut durch eine nahe Wand auf jemanden, den er seit über 0,6 s nicht mehr sieht. Kurz auf der Ecke bleiben ist menschlich, länger nicht.
        if (see) seenT = i;
        if (!see && !busy && !has(i, BIT.trick) && has(i, BIT.target | BIT.watch) && c.wall[i] < 5 && i - seenT > 0.6 * HZ) { S.blind += dt; if (run.blind < 0) run.blind = i; } else close('blind', i, 0.6, (s, l) => find('starrt durch eine Wand', c, s, l, l * dt, T.modes[c.mode[s]]));
        // Steht herum (Jubeln nach einem Kill darf er)
        if (sp < 1.2 && gr && i - a > 20 && !cheer) { if (run.stand < 0) run.stand = i; } else close('stand', i, 0.3, (s, l) => { S.stand += l * dt; find('steht herum', c, s, l, l * dt); });
        // Drückt gegen die Wand: Tasten sagen vorwärts, es passiert nichts
        const f = c.f[i], r = c.r[i];
        let stuck = false;
        if ((f || r) && gr && !has(i, BIT.mantle)) {
          const y = c.yaw[i], wx = -Math.sin(y) * f + Math.cos(y) * r, wz = -Math.cos(y) * f - Math.sin(y) * r, l = Math.hypot(wx, wz);
          stuck = (c.vx[i] * wx + c.vz[i] * wz) / l < 2 && sp < 4;
        }
        if (stuck) { if (run.push < 0) run.push = i; } else close('push', i, 0.25, (s, l) => { S.push += l * dt; find('rennt gegen Wand', c, s, l, l * dt); });
        // Kreiselt: Die Laufrichtung dreht am Boden in höchstens 1 s um über 270 Grad, ohne dass er anhält oder vom Fleck kommt. Entsteht, wenn er mit Tempo quer an seinem Punkt vorbeikommt.
        if (!gr || sp < 2) flyT = i; // Kleine Schritte beim Lauern zählen nicht, dazwischen steht er
        if (sp > 1.5 && gr) { const q = Math.atan2(c.vx[i], c.vz[i]); if (dir === dir) arc += wrap(q - dir) * DEG; dir = q; }
        arcs[i - a] = arc;
        const w0 = Math.max(i - 128, flyT + 1);
        if (i % 4 === 0 && i - w0 > 40 && Math.abs(arc - arcs[w0 - a]) > 270) {
          let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (let k = w0; k <= i; k += 4) { x0 = Math.min(x0, c.x[k]); x1 = Math.max(x1, c.x[k]); z0 = Math.min(z0, c.z[k]); z1 = Math.max(z1, c.z[k]); }
          if (Math.max(x1 - x0, z1 - z0) < 3.2) { if (i - orbT > 32) { S.orbit++; orb0 = w0; find('kreiselt', c, orb0, i - w0, 1, T.modes[c.mode[i]]); } orbT = i; const F = S.finds[S.finds.length - 1]; if (F.what === 'kreiselt') { F.len = F.value = (i - orb0) * dt; } }
        }
        // Zappelt: sechs und mehr Tastenwechsel in 0,6 s, ohne vom Fleck zu kommen
        if (i > a && (c.f[i] !== c.f[i - 1] || c.r[i] !== c.r[i - 1])) keys.push(i);
        while (keys.length && keys[0] < i - 77) keys.shift();
        if (gr && !cheer && keys.length >= 6 && Math.hypot(c.x[i] - c.x[keys[0]], c.z[i] - c.z[keys[0]]) < 0.8) { S.jitter += dt; if (run.jit < 0) run.jit = i; } else close('jit', i, 0.2, (s, l) => find('zappelt auf der Stelle', c, s - 50, l + 50, l * dt, T.modes[c.mode[s]]));
        // Hängt fest: Er will seit mindestens 0,6 s ungestört an dieselbe Stelle, ist aber noch fast am selben Fleck
        if (see || T.modes[c.mode[i]] === 'fight' || !(Math.hypot(c.gx[i] - c.x[i], c.gz[i] - c.z[i]) > 2) || c.gx[i] !== c.gx[i - 1] || c.gz[i] !== c.gz[i - 1]) aimT = i;
        if (i - aimT > 77 && Math.hypot(c.x[i] - c.x[i - 77], c.z[i] - c.z[i - 77]) < 0.9 && Math.abs(c.y[i] - c.y[i - 77]) < 0.6) { if (run.hang < 0) { run.hang = i; S.hang++; } }
        else close('hang', i, 0, (s, l) => find('hängt fest', c, s - 77, l + 77, l * dt + 0.6, `${T.modes[c.mode[s]]} bei ${c.x[s].toFixed(1)} ${c.y[s].toFixed(1)} ${c.z[s].toFixed(1)}`));
        // Läuft seitwärts oder rückwärts, obwohl niemand da ist
        if (!foe && sp > 5) {
          S.sideOf += dt;
          const q = Math.abs(wrap(Math.atan2(-c.vx[i], -c.vz[i]) - c.yaw[i])) * DEG;
          if (q > 60) { S.side += dt; if (run.side < 0) run.side = i; } else close('side', i, 0.5, (s, l) => find('Blick weg vom Weg', c, s, l, l * dt));
        } else close('side', i, 0.5, (s, l) => find('Blick weg vom Weg', c, s, l, l * dt));
        // Kehrtwende ohne Gegner und ohne Anlass (kein neuer Modus, also nichts gehört oder verloren)
        if (!foe && i - modeT > 90 && i - a > 90 && i - backT > 128 && !(c.bits[i - 90] & BIT.target) && sp > 4 && v(i - 90) > 4) {
          const q = Math.abs(wrap(Math.atan2(c.vx[i], c.vz[i]) - Math.atan2(c.vx[i - 90], c.vz[i - 90]))) * DEG;
          if (q > 140) { S.back++; backT = i; find('Kehrtwende', c, i - 90, 90, q); }
        }
        // Läuft im Kreis: viel Strecke, kaum vom Fleck, und kein Kampf, der das erklärt
        if (i - a > 512 && i % 16 === 0 && i - circT > 512) {
          const d = Math.hypot(c.x[i] - c.x[i - 512], c.z[i] - c.z[i - 512]);
          if (d < 4) { let L = 0, fightT = 0; for (let k = i - 512; k < i; k += 8) { L += Math.hypot(c.x[k + 8] - c.x[k], c.z[k + 8] - c.z[k]); if (seeing(k) || !ROAD.has(T.modes[c.mode[k]])) fightT++; } if (L > 20 && fightT < 8) { S.circle++; circT = i; find('läuft im Kreis', c, i - 512, 512, L); } }
        }
        // Neues Laufziel mitten im Lauf, und zeigt der neue Weg dahin, wo er gerade herkommt?
        if (!see && way && c.gx[i] === c.gx[i]) {
          if (road && Math.hypot(c.gx[i] - gx, c.gz[i] - gz) > 6) {
            S.goals++;
            if (sp > 7 && Math.cos(Math.atan2(c.vx[i], c.vz[i]) - c.way[i]) < -0.17) { S.against++; find('kehrt für neues Ziel um', c, i, 60, sp); }
          }
          gx = c.gx[i]; gz = c.gz[i]; road = true;
        } else if (see || !way) road = false;
        // Blick beim Laufen: wie eingefroren, oder schaut er sich auch mal um?
        if (!foe && sp > 5 && i > a) {
          S.rigidOf += dt; if (yaw[i] === yaw[i - 1]) S.rigid += dt;
          const q = Math.abs(wrap(Math.atan2(-c.vx[i], -c.vz[i]) - c.yaw[i])) * DEG;
          if (q > 35) { if (lookT < 0) lookT = i; } else if (q < 20 && lookT >= 0) { const t = (i - lookT) * dt; if (t > 0.12 && t < 1.4) S.glance++; lookT = -1; }
        } else lookT = -1;
        // Zu perfekt: klebt auf einem schnell wandernden Gegner
        if (see && Math.abs(c.rate[i]) * DEG > 45 && c.dist[i] > 5) {
          S.gluedOf += dt;
          if (c.off[i] * DEG < 0.6) { S.glued += dt; if (run.glue < 0) run.glue = i; } else close('glue', i, 0.4, (s, l) => find('klebt am Gegner', c, s, l, l * dt));
        } else close('glue', i, 0.4, (s, l) => find('klebt am Gegner', c, s, l, l * dt));
        if (has(i, BIT.fire) && see) S.off.push(c.off[i] * DEG);
        if (has(i, BIT.tap)) taps.push([i, c.id]);
        // Bremst auf der Stelle: von über 8 auf unter 2 m/s in 0,4 s, ohne Wand im Spiel
        if (sp < 2 && i - a > 52 && i - brakeT > 52 && v(i - 51) > 8) {
          let hit = false; for (let k = i - 51; k <= i; k++) if (has(k, BIT.bump | BIT.mantle | BIT.hook) || v(k - 1) - v(k) > 5) hit = true;
          // Unterwegs zählt es nur ohne Anlass: Wer gerade noch einen Gegner sah oder sich neu entschieden hat, darf umkehren
          const idle = way && i - modeT > 64 && i - seenT > 64;
          if (!hit && (see || idle)) { brakeT = i; if (see) S.brakeFight++; else S.brake++; find(see ? 'bremst im Kampf' : 'bremst ohne Anlass', c, i - 51, 51, v(i - 51), T.modes[c.mode[i]]); }
        }
        // Knall: verliert an einer Wand auf einen Schlag über 5 m/s und hat sie nach 0,3 s nicht zurück. Streifen, Hochziehen, Wandlauf und Walljump zählen nicht.
        if (i > a && v(i - 1) - sp > 5 && i + 38 < b) {
          let saved = v(i + 38) > 0.7 * v(i - 1); for (let k = i; k < i + 45 && k < b; k++) if (has(k, BIT.mantle | BIT.run)) saved = true;
          if (!saved) { S.bump++; find('knallt an Wand', c, i, 1, v(i - 1) - sp); }
        }
      }
      close('wall', b, 0.35, (s, l) => { S.wall += l * dt; find('starrt auf Wand', c, s, l, l * dt); });
      close('stand', b, 0.3, (s, l) => { S.stand += l * dt; find('steht herum', c, s, l, l * dt); });
      close('push', b, 0.25, (s, l) => { S.push += l * dt; find('rennt gegen Wand', c, s, l, l * dt); });
      if (lonely > 0) S.lonely.push(lonely);

      // Zittern: kleine, schnelle Umkehr. Pendeln: große Umkehr ohne Gegner.
      let last = [];
      swings(yaw, a, b, 0.25, (p, q, amp) => {
        const len = (q - p) * dt;
        if (len < 0.09 && amp < 4) { S.zitter++; last.push(p); last = last.filter((x) => p - x < 64); if (last.length >= 5) { find('zittert', c, last[0], 64, last.length * 2); last = []; } }
      });
      swings(pit, a, b, 0.25, (p, q, amp) => { if ((q - p) * dt < 0.09 && amp < 4) S.zitterP++; });
      swings(yaw, a, b, 6, (p, q) => { if (!seeing(p) && !seeing(q)) S.pendel++; });

      // Wie oft wechselt er im Flug zwischen A und D? Gezählt werden Flüge ab 0,47 s ohne Gegner.
      for (let i = a; i < b;) {
        if (has(i, BIT.ground) || !noFoe(i)) { i++; continue; }
        let k = i, turns = 0, lastSide = 0;
        while (k < b && !has(k, BIT.ground) && noFoe(k)) { const side = c.f[k] === 0 ? c.r[k] : 0; if (side && side !== lastSide) { if (lastSide) turns++; lastSide = side; } k++; }
        if (k - i > 60 && lastSide) { S.flights++; S.flips += turns; }
        i = k;
      }

      // Tasten: Wechsel, und je Taste Drücker und Lücken, die kein Finger so kurz schafft. Beim Umgreifen von W+A auf W+D überlappen
      // sich die Finger kurz, deshalb zählt jede Taste für sich und nicht die Stellung aller vier.
      for (let i = a + 1; i < b; i++) if (c.f[i] !== c.f[i - 1] || c.r[i] !== c.r[i - 1]) { if (seeing(i)) S.keyFight++; else S.keyFree++; }
      let quick = [];
      for (const [axis, s] of [[c.f, 1], [c.f, -1], [c.r, 1], [c.r, -1]]) {
        for (let i = a + 1, from = -1; i < b; i++) if ((axis[i] === s) !== (axis[i - 1] === s)) { if (from >= 0 && i - from <= 5) { S.tapShort++; quick.push(i); } from = i; }
      }
      quick.sort((x, y) => x - y);
      for (let k = 4; k < quick.length; k++) if (quick[k] - quick[k - 4] < 64) { find('flattert mit den Tasten', c, quick[k - 4] - 8, 64, 5); k += 4; }
      a = b;
    }
  }

  // Gleichtakt: Springen verschiedene Bots öfter im selben Augenblick als Zufall?
  const N = T.n, hit = new Map();
  for (const [i, id] of taps) for (let k = -2; k <= 2; k++) { const l = hit.get(i + k) ?? hit.set(i + k, []).get(i + k); l.push(id); }
  const pairs = (shift) => { let p = 0; for (const [i, id] of taps) for (const o of hit.get((i + shift) % N) ?? []) if (o !== id) p++; return p; };
  S.sync.seen += pairs(0); let q = 0; for (let k = 1; k <= 12; k++) q += pairs(k * 97 + 60); S.sync.chance += q / 12;

  // Kämpfe: vom ersten Treffer bis zum Kill
  const first = new Map();
  for (const e of T.events) {
    if (e.type === 'shot' && e.slot !== 4) S.shots++;
    if (e.type === 'hit' && e.from !== e.to) S.hits++;
    if (e.type === 'haken') { S.hooks++; if (!e.held) { S.hooksLoose++; find('Haken hängt an nichts Sichtbarem', T.tracks.get(e.id), Math.round(e.t * HZ) - 30, 120, 1); } }
    if (e.type === 'ignoriert') { S.deaf++; find('ignoriert einen nahen Gegner', T.tracks.get(e.id), Math.round(e.t * HZ), e.len * HZ, e.len, `ab ${e.d.toFixed(1)} m`); }
    if (e.type === 'splash') {
      if (!T.tracks.has(e.id)) continue; // das Paket kann auch hineinfallen
      S.water++;
      // Der Film soll vor dem Absprung anfangen: zurück bis zum letzten Bodenkontakt, dann noch 0,6 s
      const c = T.tracks.get(e.id); let i = Math.min(T.n - 1, Math.round(e.t * HZ) - 1), g = i; while (g > 0 && !(c.bits[g] & BIT.ground)) g--;
      find('fällt ins Wasser', c, g - Math.round(0.6 * HZ), i - g, Math.hypot(c.vx[g], c.vz[g]), `${T.modes[c.mode[g]]}, Absprung (${c.x[g].toFixed(1)}, ${c.y[g].toFixed(1)}, ${c.z[g].toFixed(1)})`);
    }
    if (e.type === 'hurt' && e.from !== e.to) { const k = e.from + e.to, o = first.get(k); if (!o || e.t - o.last > 3) first.set(k, { t: e.t, last: e.t }); else o.last = e.t; }
    if (e.type === 'kill' && e.from) {
      const o = first.get(e.from + e.to); if (o) S.fights.push(e.t - o.t); first.delete(e.from + e.to);
      S.kills++; if (e.slot >= 0 && e.slot < 5) S.guns[e.slot]++;
      const A = T.tracks.get(e.from), i = Math.min(T.n - 1, Math.round(e.t * HZ) - 1), d = Math.hypot(A.x[i] - e.x, A.z[i] - e.z);
      if (d < 10) S.near++; else if (d < 28) S.mid++; else S.far++;
    }
  }
  // Reaktion: vom ersten Sichtkontakt bis zum ersten Schuss
  for (const c of T.tracks.values()) {
    for (let i = 1; i < T.n; i++) {
      if (!(c.bits[i] & BIT.see) || (c.bits[i - 1] & BIT.see) || !c.foe[i]) continue;
      let k = i; while (k < T.n && c.foe[k] === c.foe[i] && (c.bits[k] & BIT.see) && !(c.bits[k] & BIT.fire)) k++;
      let far = 0; for (let q = Math.max(0, i - 128); q < i; q++) if (c.bits[q] & BIT.target) far++;
      if (k < T.n && (c.bits[k] & BIT.fire) && !far) { const t = (k - i) * dt; S.react.push(t); if (t < 0.12) find('schießt sofort', c, i, k - i, t); }
    }
  }
  return S;
}

/* ---------------------------------------------------------------- Tabelle */
// name, Wert, [unten, oben] Richtwert, Nachkommastellen
const min = (S) => S.live / 60;
export const ROWS = [
  ['BLICK'],
  ['Drehtempo unterwegs, 95 % (°/s)', (S) => pct(S.turnFree, 0.95), [60, 480], 0],
  ['Drehtempo im Kampf, 95 % (°/s)', (S) => pct(S.turnFight, 0.95), [80, 450], 0],
  ['Weiteste Drehung in 0,1 s (°)', (S) => pct(S.max100, 0.9995), [0, 110], 0],
  ['Ruckartig angedreht, ohne Gegner (/min)', (S) => S.ruck / min(S), [0, 12], 0],
  ['Zittern waagerecht (/s)', (S) => S.zitter / S.live, [0, 0.6], 2],
  ['Zittern senkrecht (/s)', (S) => S.zitterP / S.live, [0, 0.6], 2],
  ['Pendeln ohne Gegner (/s)', (S) => S.pendel / S.free, [0, 1.6], 2],
  ['Nase vor der Wand (% der Zeit)', (S) => 100 * S.wall / S.live, [0, 1.5], 1],
  ['Blick wie eingefroren beim Laufen (%)', (S) => 100 * S.rigid / S.rigidOf, [0, 5], 1],
  ['Schaut beim Laufen zur Seite (/min)', (S) => S.glance / (S.rigidOf / 60), [3, 35], 1],
  ['Boden oder Himmel im Blick (%)', (S) => 100 * S.floor / S.live, [0, 2], 1],
  ['Starrt in den leeren Himmel (%)', (S) => 100 * S.sky / S.live, [0, 0.5], 2],
  ['Einmal ganz herum in 0,5 s (/min)', (S) => S.whirl / min(S), [0, 0.1], 2],
  ['Blick weg vom Weg, ohne Gegner (%)', (S) => 100 * S.side / S.sideOf, [0, 15], 1],
  ['BEINE'],
  ['Tempo (m/s)', (S) => S.speed / S.live, [7.5, 16], 1],
  ['Schneller als 12 m/s (%)', (S) => 100 * S.fast / S.live, null, 0],
  ['In der Luft (%)', (S) => 100 * S.air / S.live, [15, 80], 0],
  ['Steht herum (%)', (S) => 100 * S.stand / S.live, [0, 3], 1],
  ['Rennt gegen Wand (%)', (S) => 100 * S.push / S.live, [0, 0.5], 2],
  ['Hängt fest, obwohl er weiterwill (/min)', (S) => S.hang / min(S), [0, 0.2], 2],
  ['Kreiselt auf der Stelle (/min)', (S) => S.orbit / min(S), [0, 0.4], 2],
  ['Zappelt auf der Stelle (%)', (S) => 100 * S.jitter / S.live, [0, 0.3], 2],
  ['Knallt an Wand (/min)', (S) => S.bump / min(S), [0, 3], 1],
  ['Bremst ohne Anlass auf null (/min)', (S) => S.brake / (S.move / 60), [0, 2], 1],
  ['Bremst auf null, im Kampf (/min)', (S) => S.brakeFight / (S.fight / 60), [0, 15], 1],
  ['Kehrtwenden ohne Anlass (/min)', (S) => S.back / min(S), [0, 1.5], 1],
  ['Neues Laufziel ohne Kampf (/min)', (S) => S.goals / (S.move / 60), [0, 25], 1],
  ['  davon gegen die Laufrichtung (/min)', (S) => S.against / (S.move / 60), [0, 2], 1],
  ['Läuft im Kreis (/min)', (S) => S.circle / min(S), [0, 0.1], 2],
  ['Dreht sich im Kreis (/min)', (S) => S.spin / min(S), [0, 0.3], 2],
  ['Tastenwechsel unterwegs (/s)', (S) => S.keyFree / S.free, [0, 8], 1],
  ['Tastenwechsel im Kampf (/s)', (S) => S.keyFight / S.fight, [1, 7], 1],
  ['A/D-Wechsel je Flug, ohne Gegner', (S) => S.flips / S.flights, [0, 2], 1],
  ['Tastendruck unter 40 ms (/s)', (S) => S.tapShort / S.live, [0, 0.5], 2],
  ['Start nach Respawn, 95 % (s)', (S) => pct(S.start, 0.95), [0, 0.7], 2],
  ['Springen im Gleichtakt (1 = Zufall)', (S) => S.sync.seen / (S.sync.chance || 1), [0.7, 1.4], 2],
  ['Haken ohne sichtbaren Halt (%)', (S) => 100 * S.hooksLoose / S.hooks, [0, 5], 0],
  ['Ins Wasser gefallen (/min)', (S) => S.water / min(S), [0, 0.1], 2],
  ['KOPF'],
  ['Moduswechsel (/min)', (S) => S.modes / min(S), [0, 80], 0],
  ['  davon nach unter 0,3 s (/min)', (S) => S.blink / min(S), [0, 15], 0],
  ['Schaut durch nahe Wand auf Verdeckte (%)', (S) => 100 * S.blind / S.live, [0, 1.5], 1],
  ['KAMPF'],
  ['Kills pro Minute im Match', (S) => S.kills / (S.match / 60), [8, 60], 0],
  ['Zeit ohne Ziel (%)', (S) => 100 * S.noTarget / S.live, [20, 65], 0],
  ['Längste Durststrecke, 95 % (s)', (S) => pct(S.lonely, 0.95), [0, 12], 1],
  ['Ignoriert Gegner unter 7 m (/min)', (S) => S.deaf / min(S), [0, 0.3], 2],
  ['Erster Treffer bis Kill, Mitte (s)', (S) => pct(S.fights, 0.5), [0.2, 2.5], 2],
  ['Sicht bis Schuss, Mitte (s)', (S) => pct(S.react, 0.5), [0.2, 0.9], 2],
  ['Sicht bis Schuss, schnellste 5 % (s)', (S) => pct(S.react, 0.05), [0.12, 0.5], 2],
  ['Daneben beim Schießen, Mitte (°)', (S) => pct(S.off, 0.5), [0.5, 6], 1],
  ['Klebt am schnellen Gegner (%)', (S) => 100 * S.glued / S.gluedOf, [0, 35], 0],
  ['Treffer (%)', (S) => 100 * S.hits / S.shots, [10, 55], 0],
  ['Steht im Kampf (%)', (S) => 100 * S.standFight / S.fight, [0, 15], 0],
  ['Über 8 m/s im Kampf (%)', (S) => 100 * S.fastFight / S.fight, [35, 100], 0],
  ['In der Luft im Kampf (%)', (S) => 100 * S.airFight / S.fight, [15, 80], 0],
  ['Kills Sturm Schrot Sniper Rakete Zange', (S) => S.guns.map((x) => Math.round(100 * x / (S.guns.reduce((a, b) => a + b, 0) || 1))).join('/'), null, 0],
  ['Kills nah / mittel / fern (%)', (S) => { const k = S.near + S.mid + S.far || 1; return [S.near, S.mid, S.far].map((x) => Math.round(100 * x / k)).join(' / '); }, null, 0],
];

export function table(all) {
  const names = Object.keys(all), w = 41, de = (x, d) => (Number.isFinite(x) ? x.toFixed(d).replace('.', ',') : '–');
  const line = [''.padEnd(w), ...names.map((n) => n.padStart(14)), '   Richtwert'].join('');
  console.log(line);
  for (const [name, fn, ok, d] of ROWS) {
    if (!fn) { console.log(`\n${name}`); continue; }
    const cells = names.map((n) => { const x = fn(all[n]); return typeof x === 'string' ? x.padStart(14) : (de(x, d) + (ok && (x < ok[0] || x > ok[1]) ? ' !' : '  ')).padStart(14); });
    console.log(name.padEnd(w) + cells.join('') + (ok ? `   ${ok[0] ? `${ok[0]} ` : ''}bis ${ok[1]}`.replaceAll('.', ',') : ''));
  }
}

/* -------------------------------------------------------------- Vergleich */
// Die Matches sind chaotisch: Eine Zeile Code, und kein Kampf läuft mehr wie vorher. Deshalb gibt es zu jedem Wert die Streuung
// zwischen den Matches. Was sich weniger ändert als das Dreieinhalbfache davon, ist Zufall.
const add = (A, B) => { for (const k in B) { const x = B[k]; if (k === 'guns') x.forEach((v, i) => { A.guns[i] += v; }); else if (Array.isArray(x)) for (const v of x) A[k].push(v); else if (typeof x === 'object') for (const j in x) A[k][j] += x[j]; else A[k] += x; } };
export function values(all) {
  const out = {};
  for (const [level, S] of Object.entries(all)) {
    const o = out[level] = {};
    for (const [name, fn] of ROWS) {
      const x = fn?.(S); if (!Number.isFinite(x)) continue;
      const l = S.parts.map(fn).filter(Number.isFinite), m = l.reduce((a, b) => a + b, 0) / l.length;
      o[name.trim()] = [x, l.length > 1 ? Math.sqrt(l.reduce((a, b) => a + (b - m) ** 2, 0) / (l.length - 1) / l.length) : Infinity];
    }
  }
  return out;
}
export function compare(old, now) {
  let any = false;
  for (const [name, fn, , d] of ROWS) {
    const k = name.trim(), hits = !fn ? [] : Object.keys(now).filter((l) => old[l]?.[k] && now[l][k] && Math.abs(now[l][k][0] - old[l][k][0]) > 3.5 * Math.hypot(now[l][k][1], old[l][k][1]) && Math.abs(now[l][k][0] - old[l][k][0]) >= 0.5 * 10 ** -d);
    if (!hits.length) continue;
    any = true; console.log(`  ${k.padEnd(41)}${hits.map((l) => `${l} ${old[l][k][0].toFixed(d)} -> ${now[l][k][0].toFixed(d)}`).join(',  ').replaceAll('.', ',')}`);
  }
  if (!any) console.log('  nichts, was über dem Rauschen liegt');
}

/* ------------------------------------------------------------------ Start */
export async function measure({ stufen = LEVELS, matches = 4, sek = 45, seed = 1, bots = 8, karte, spielart, onMatch } = {}) {
  const { map, world, nav } = await openMap(karte), all = {};
  for (const level of stufen) {
    const S = all[level] = newStats(), parts = [];
    for (let k = 0; k < matches; k++) {
      const m = createMatch({ map, world, nav, rules: spielart, seed: seed + k, levels: levelsFor(level, bots) }), T = createTrace(m, sek);
      T.run(sek);
      const P = analyse(T, newStats(), { seed: seed + k, level });
      add(S, P); P.finds = []; parts.push(P);
      onMatch?.(T, level, seed + k);
      m.dispose();
    }
    S.parts = parts;
  }
  return all;
}

if (process.argv[1]?.endsWith('looks.mjs')) {
  const q = Object.fromEntries(process.argv.slice(2).map((a) => a.split('=')));
  const t0 = performance.now(), sek = Number(q.sek ?? 45), matches = Number(q.matches ?? 4), funde = Number(q.funde ?? 2);
  const stufen = (q.stufen ?? LEVELS.join(',')).split(',');
  const all = await measure({ stufen, matches, sek, seed: Number(q.seed ?? 1), bots: Number(q.bots ?? 8), karte: q.karte, spielart: q.spielart });
  console.log(`${matches} Matches zu ${sek} s je Stufe, ${q.bots ?? 8} Bots, Seeds ab ${q.seed ?? 1}${q.karte ? `, Karte ${q.karte}` : ''}${q.spielart ? `, Spielart ${q.spielart}` : ''}\n`);
  table(all);
  if (q.merke) fs.writeFileSync(q.merke, JSON.stringify(values(all)));
  if (q.gegen) { console.log(`\nGEÄNDERT GEGEN ${q.gegen}`); compare(JSON.parse(fs.readFileSync(q.gegen, 'utf8')), values(all)); }
  if (funde) {
    const kinds = new Map();
    for (const S of Object.values(all)) for (const f of S.finds) (kinds.get(f.what) ?? kinds.set(f.what, []).get(f.what)).push(f);
    console.log('\nSTELLEN ZUM ANSCHAUEN   node modules/bots/tools/film.mjs seed=… stufe=… bot=… zeit=…');
    for (const [what, list] of kinds) {
      if (q.was && !what.toLowerCase().includes(q.was.toLowerCase())) continue;
      const score = (f) => (what === 'schießt sofort' ? -f.value : f.value);
      list.sort((a, b) => score(b) - score(a));
      console.log(`${what} (${list.length}×)`);
      for (const f of list.slice(0, funde)) console.log(`   seed=${f.seed} stufe=${f.level} bot=${f.bot} zeit=${f.t.toFixed(1)}   ${f.len.toFixed(2)} s, Wert ${f.value.toFixed(1)}, ${f.name} (${f.style})${f.note && `, ${f.note}`}`);
    }
  }
  console.log(`\ngerechnet in ${((performance.now() - t0) / 1000).toFixed(0)} s`);
}
