// Ein Match nur mit Bots: echte Regeln, echte Physik, echte Waffen, ohne Grafik.
// Gleicher Seed = gleiches Match, in Node und im Browser. Zuschauer-Seite, Bildfolgen (tools/film.mjs) und die Messung
// (tools/looks.mjs) bauen alle hierauf auf. "Seed 3, gottlos, bot5 bei 12,4 s" zeigt also überall dieselbe Szene.
import { World } from '../../../js/world.js';
import { M, speedOf } from '../../../js/move.js';
import { HIT } from '../../../js/hit.js';
import { createGame } from '../../../js/game.js';
import { createBus } from '../../../js/bus.js';
import * as logic from '../../weapons/logic.js';
import { createBots, DIFFICULTIES } from '../index.js';
import { openNav } from '../nav.js';
import { NAVS } from '../baked/index.js';
import { STYLE } from '../tricks.js';
import { createRng, wrap } from '../core.js';

export { DIFFICULTIES, logic };
export const LEVELS = DIFFICULTIES.map((d) => d.id).filter((id) => id !== 'auto'); // auto richtet sich nach Menschen, hier spielt keiner mit

// Weitere Karten und Spielarten bringt der Hauptcode mit. Fehlen sie dort noch, bleibt es beim Hafen und bei jeder gegen jeden.
const extra = async (path, key) => { try { return (await import(path))[key] ?? []; } catch { return []; } };
export const KARTEN = [{ id: 'kranplatz', name: 'Kranplatz', load: () => import('../../../js/map.js'), light: () => import('../../../js/bake.js') }, ...(await extra('../../maps/index.js', 'MAPS')).filter((m) => m.id !== 'kranplatz' && m.mode !== 'parkour')];
export const SPIELARTEN = await extra('../../../js/modes.js', 'MODES');
// name: id aus KARTEN oder in Node auch der Pfad zu einer Datei mit buildMap()
export async function openMap(name = 'kranplatz') {
  const e = KARTEN.find((k) => k.id === name);
  if (!e && !name.endsWith('.js')) throw new Error(`Die Karte "${name}" gibt es nicht. Vorhanden: ${KARTEN.map((k) => k.id).join(', ')}`);
  const map = (await (e ? e.load() : import(name))).buildMap(), world = new World(map.solids, map.water?.y);
  return { map, world, nav: await navOf(map, world), light: e?.light };
}

// Wegenetz wie im Spiel: aus der vorberechneten Datei, denn nur darin stecken die Tricks. Passt sie nicht zur Karte, wird es frisch gebaut.
export const navOf = async (map, world) => openNav(map, world, await NAVS[map.id]?.().catch(() => null));

// 'gottlos' -> alle gleich, 'gemischt' -> reihum, 'normal,gottlos' -> reihum aus der Liste
export function levelsFor(text, n) {
  const list = !text || text === 'gemischt' ? LEVELS : String(text).split(',').map((s) => s.trim());
  return Array.from({ length: n }, (_, i) => list[i % list.length]);
}

export function createMatch({ map, world, nav, seed = 1, levels = levelsFor('gemischt', 8), styles, rules, bus = createBus(), timed = false }) {
  world ??= new World(map.solids, map.water?.y);
  // Das Netz merkt sich über Matches hinweg, welche Sprünge klappen. Vergessen, sonst läuft derselbe Seed als zweites Match anders als als erstes.
  for (const l of nav?.edges ?? []) for (const e of l) if (e.can !== undefined) e.can = undefined;
  const rng = createRng(seed ^ 0x5bd1e995), off = [];
  const game = createGame({ map, world, bus, weapons: logic, rules, rng: rng.next });
  game.match.timed = timed;
  const bots = createBots({ map, world, rng: seed, weapons: logic.WEAPONS, nav });
  if (!nav) bots.prepare(); // sonst entsteht das Wegenetz nebenbei, und die ersten Sekunden laufen anders als in der Arena
  bots.listen({ on: (type, fn) => { off.push(bus.on(type, fn)); } });
  const A = {
    map, world, seed, bots, bus, game, fighters: game.fighters,
    get time() { return game.time; },
    bot: (id) => bots.bots.get(id),
    join(level, style) {
      const p = bots.add({ difficulty: level, style });
      const f = game.add({ id: p.id, name: p.name, kind: 'bot', level, skin: game.fighters.length });
      f.style = bots.bots.get(p.id).style.id;
      game.spawn(f);
      return f;
    },
    // smooth(1) gehört dazu: Daraus kommt die Augenhöhe, und aus der wird geschossen (im Slide also von unten)
    tick() { game.tick(M.tick, bots.update(M.tick, game.fighters, game.time + M.tick)); game.smooth(1); },
    dispose() { game.dispose(); for (const fn of off) fn?.(); },
  };
  levels.forEach((l, i) => A.join(l, styles?.[i]));
  return A;
}

/* ---------------------------------------------------------------- Mitschrift */
// Schreibt pro Tick alles mit, was man zum Beurteilen braucht. Eine Spur je Bot, Spalten als Float32Array.
export const COLS = ['t', 'x', 'y', 'z', 'vx', 'vy', 'vz', 'yaw', 'pitch', 'f', 'r', 'mode', 'hp', 'slot', 'off', 'dist', 'rate', 'wall', 'bits', 'gx', 'gz', 'way', 'trick', 'mind']; // gx, gz: Ziel der Route, way: Richtung ihres nächsten Stücks, trick: Art des laufenden Tricks oder -1, mind: Nummer in T.minds
export const BIT = { ground: 1, sliding: 2, run: 4, hook: 8, alive: 16, fire: 32, tap: 64, jump: 128, slide: 256, pull: 512, ads: 1024, reload: 2048, target: 4096, see: 8192, watch: 16384, link: 32768, mantle: 65536, bump: 131072, trick: 262144 };
export const MODES = ['roam', 'hunt', 'push', 'fight'];

// Was er gerade vorhat, in Worten. Steht auf der Karte, über den Köpfen und unter dem Diagramm. Eine Aufnahme bringt den Text fertig mit (say).
const TEXT = { roam: 'zieht herum', hunt: 'geht einer Spur nach', push: 'rückt vor', fight: 'kämpft', flee: 'haut ab', heal: 'sucht Ruhe zum Heilen' };
export function thought(b) {
  if (b.say) return b.say;
  if (b.motor?.tricks?.busy && !b.me?.s.ground && b.motor.tricks.e) return STYLE[b.motor.tricks.e.style];
  if (b.brain?.why === 'auftrag' && b.me?.errand) return b.me.errand.must ? 'bringt das Paket weg' : 'jagt das Paket';
  if (b.brain?.why === 'jubel' && !b.target) return 'jubelt';
  if (b.mode === 'fight') return b.target ? (b.fight?.peeking ? 'lauert an der Ecke' : 'kämpft') : 'wartet in Deckung';
  if (b.mode === 'hunt' && b.brain?.search) return 'sucht den Gegner';
  return TEXT[b.mode] ?? b.mode;
}

// Alles, was man auf der Karte sieht: ohne die unsichtbaren Begrenzungen (clip), dafür mit der Deko. Einzelne Flächen fehlen, für den Strahl wären sie ein halber Raum.
const views = new WeakMap();
const viewOf = (map) => views.get(map) ?? views.set(map, new World([...map.solids, ...(map.decor ?? [])].filter((b) => !b.clip && b.planes.length > 12))).get(map);
const eyeOf = (s) => s.y + (s.h < M.tall ? M.eyeLow : M.eye);
// Hängt der Haken an etwas Sichtbarem? Nicht, wenn das Seil im Himmel endet oder vorher durch Deko geht
function holds(map, s) {
  const y = eyeOf(s), dx = s.hook.x - s.x, dy = s.hook.y - y, dz = s.hook.z - s.z, d = Math.hypot(dx, dy, dz) || 1, H = viewOf(map).ray(s.x, y, s.z, dx / d, dy / d, dz / d, d + 1);
  return !!H.brush && Math.abs(H.t - d) < 0.8;
}
// Wer steht ihm keine 7 m vor der Nase und ist zu sehen?
function closeBy(match, f) {
  const s = f.s; let best = null, top = 7;
  for (const o of match.fighters) {
    if (o === f || !o.alive || o.protect > match.time) continue;
    const dx = o.s.x - s.x, dz = o.s.z - s.z, d = Math.hypot(dx, o.s.y - s.y, dz);
    if (d < top && Math.abs(wrap(Math.atan2(-dx, -dz) - f.yaw)) < 0.7 && match.world.sees(s.x, eyeOf(s), s.z, o.s.x, o.s.y + 1, o.s.z)) { top = d; best = o; }
  }
  return best && { f: best, d: top };
}

export function createTrace(match, secs) {
  const cap = Math.ceil(secs / M.tick) + 8, tracks = new Map(), W = match.world;
  const T = { match, tracks, n: 0, cap, events: [], modes: MODES.slice(), minds: [] };
  for (const f of match.fighters) {
    const c = {};
    for (const k of COLS) c[k] = k === 'bits' ? new Int32Array(cap) : k === 't' ? new Float64Array(cap) : new Float32Array(cap);
    c.f1 = f; c.id = f.id; c.level = f.level; c.name = f.name; c.style = f.style;
    c.foe = new Array(cap); c.hold = 0; c.gaze = 99; c.hook = c.deafT = null; c.deafD = 9;
    tracks.set(f.id, c);
  }
  const off = ['shot', 'hit', 'hurt', 'kill', 'spawn', 'move', 'switch', 'reload', 'boom', 'splash'].map((type) => match.bus.on(type, (d) => T.events.push({ t: match.time, type, ...d })));
  T.dispose = () => off.forEach((fn) => fn());
  T.push = () => {
    const i = T.n++;
    if (i >= cap) throw new Error('Spur voll');
    for (const c of tracks.values()) {
      const f = c.f1, s = f.s, b = match.bot(f.id), inp = b.inp;
      c.t[i] = match.time; c.x[i] = s.x; c.y[i] = s.y; c.z[i] = s.z; c.vx[i] = s.vx; c.vy[i] = s.vy; c.vz[i] = s.vz;
      // Blick fortlaufend, ohne Sprung bei ±180 Grad. Nach dem Respawn beginnt er neu.
      const old = i && (c.bits[i - 1] & BIT.alive) && Number.isFinite(c.yaw[i - 1]) ? c.yaw[i - 1] : null;
      c.yaw[i] = old === null ? f.yaw : old + wrap(f.yaw - old);
      c.pitch[i] = f.pitch; c.hp[i] = f.hp; c.slot[i] = f.slot;
      let bits = 0;
      if (match.map && s.hook && f.alive && s.hook !== c.hook) T.events.push({ t: match.time, type: 'haken', id: f.id, held: holds(match.map, s) });
      c.hook = s.hook;
      if (match.map && i % 4 === 0) { // eine Aufnahme (mitschnitt.js) bringt keine Karte mit
        const near = f.alive ? closeBy(match, f) : null;
        if (near && b.target?.f !== near.f && b.brain?.why !== 'auftrag') { c.deafT ??= match.time; c.deafD = Math.min(c.deafD, near.d); } else {
          if (c.deafT !== null && match.time - c.deafT > 0.45) T.events.push({ t: c.deafT, type: 'ignoriert', id: f.id, len: match.time - c.deafT, d: c.deafD });
          c.deafT = null; c.deafD = 9;
        }
      }
      if (f.alive) {
        c.f[i] = inp.f; c.r[i] = inp.r;
        let m = T.modes.indexOf(b.mode);
        if (m < 0) m = T.modes.push(b.mode) - 1;
        c.mode[i] = m;
        const say = thought(b); let k = T.minds.indexOf(say);
        if (k < 0) k = T.minds.push(say) - 1;
        c.mind[i] = k;
        bits = BIT.alive | (s.ground && BIT.ground) | (s.sliding && BIT.sliding) | (s.run && BIT.run) | (s.hook && BIT.hook) | (s.mantle && BIT.mantle) | (s.bumpT === s.time && !s.mantle && BIT.bump)
          | (inp.fire && BIT.fire) | (inp.jumpTap && BIT.tap) | (inp.jump && BIT.jump) | (inp.slide && BIT.slide) | (inp.hook && BIT.pull) | (inp.ads && BIT.ads)
          | (f.w?.rel && BIT.reload) | (b.watch && BIT.watch) | (b.motor?.link && BIT.link) | (b.motor?.tricks?.busy && BIT.trick);
        c.trick[i] = b.motor?.tricks?.busy ? b.motor.tricks.e?.style ?? -1 : -1;
        const R = b.motor?.route, G = R?.goal >= 0 && R.pts.length > R.i ? R.goal : -1;
        c.gx[i] = c.gz[i] = c.way[i] = NaN;
        if (G >= 0) {
          c.gx[i] = b.motor.nav.X(G); c.gz[i] = b.motor.nav.Z(G);
          for (let k = R.i; k < R.pts.length; k++) { const p = R.pts[k]; if (Math.hypot(p.x - s.x, p.z - s.z) > 2 || k === R.pts.length - 1) { c.way[i] = Math.atan2(p.x - s.x, p.z - s.z); break; } }
        }
        const o = b.target?.f;
        c.off[i] = c.dist[i] = c.rate[i] = NaN; c.foe[i] = null;
        if (o?.alive) {
          bits |= BIT.target | (b.target.vis && b.target.spotted ? BIT.see : 0);
          c.foe[i] = o.id;
          const e = aimError(f, o);
          c.off[i] = e.off; c.dist[i] = e.dist; c.rate[i] = e.rate;
        }
        // Worauf schaut er? Strahl in Blickrichtung, alle 4 Ticks genügt
        if (i % 4 === 0) {
          const cp = Math.cos(f.pitch), H = W.ray(s.x, s.y + (s.h < M.tall ? M.eyeLow : M.eye), s.z, -Math.sin(f.yaw) * cp, Math.sin(f.pitch), -Math.cos(f.yaw) * cp, 60);
          c.gaze = H.brush && Math.abs(H.ny) < 0.5 ? H.t : 99;
        }
        c.wall[i] = c.gaze;
      } else { c.mode[i] = -1; c.off[i] = c.dist[i] = c.rate[i] = NaN; c.wall[i] = 99; c.foe[i] = null; c.gx[i] = c.gz[i] = c.way[i] = NaN; c.trick[i] = -1; }
      c.bits[i] = bits;
    }
  };
  T.run = (secs) => { const end = match.time + secs - 1e-9; while (match.time < end && T.n < cap) { match.tick(); T.push(); } return T; };
  return T;
}

// Echter Winkel zwischen Schussrichtung (mit Rückstoß) und Gegner, dazu das Winkeltempo des Gegners im Bild (rad, rad/s)
export function aimError(f, o) {
  const s = f.s, q = o.s, eye = s.y + (s.h < M.tall ? M.eyeLow : M.eye), low = q.h < M.tall;
  const yaw = f.yaw + (f.w?.ky ?? 0), pitch = f.pitch + (f.w?.kp ?? 0), cp = Math.cos(pitch);
  const gx = -Math.sin(yaw) * cp, gy = Math.sin(pitch), gz = -Math.cos(yaw) * cp;
  let off = 9;
  const dx = q.x - s.x, dz = q.z - s.z;
  for (const h of low ? [0.3, 0.6, HIT.headLow] : [0.5, 1.02, HIT.headY]) {
    const dy = q.y + h - eye, l = Math.hypot(dx, dy, dz) || 1;
    off = Math.min(off, Math.acos(Math.min(1, (dx * gx + dy * gy + dz * gz) / l)));
  }
  const flat = Math.hypot(dx, dz) || 0.1, rvx = q.vx - s.vx, rvz = q.vz - s.vz;
  return { off, dist: Math.hypot(dx, q.y - s.y, dz), rate: (dz * rvx - dx * rvz) / (flat * flat) };
}

export { M, speedOf, World };
