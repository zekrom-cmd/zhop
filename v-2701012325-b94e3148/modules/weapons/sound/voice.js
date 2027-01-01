// Der Hafen-Ansager: ein alter Trichterlautsprecher über den Containern, der trocken kommentiert, was dir gerade passiert.
// VOICE = Rezepte nach dem Klang-Vertrag, Namen 'sag.*'. createAnnouncer = Regie: entscheidet, wann was gesagt wird (ohne Web Audio, testbar).
// Sätze und Aufnahmen entstehen in tools/voice/, hier wird nur ausgepackt und der Lautsprecher drumherum gebaut.
import { SR, rng, range, buf, noise, blast, modal, fade, filter, mix, norm } from './dsp.js';
import { unpack, respeed } from './tape.js';
import { HZ, TAKES } from './voice-data.js';

// Gepackt wie alle Aufnahmen (tape.js). gaps = Stille zwischen den Lauten als Stelle und Länge im Wechsel, die liegt nicht in den Daten
export function speech([, n, code, gaps]) {
  const x = unpack(code, n), o = new Float32Array(gaps.reduce((a, g, i) => a + (i & 1 ? g : 0), n));
  for (let q = 0, i = 0, at = 0; i < n; q += 2) { const to = gaps[q] ?? n; o.set(x.subarray(i, to), at); at += to - i + gaps[q + 1]; i = to; }
  return respeed(o, HZ);
}

/* ----------------------------------------------------------- Lautsprecher */
const horn = (x) => filter(filter(filter(filter(x, 'hp', 480), 'peak', 1080, 3.2, 5), 'peak', 1920, 3.6, 5), 'lp', 3900);
const PRE = 0.075, POST = 0.045, TAIL = 0.6;
// Sprechtaste runter: Schalter schnappt, der Verstärker ploppt und der Kanal rauscht. Danach der Satz, Taste los, Ruhe.
function announce(v, take) {
  const r = rng(v * 13 + take[1]), voice = speech(take), off = PRE + voice.length / SR + POST, x = buf(off + 0.06), o = buf(off + TAIL);
  const snap = (t, g, f) => { mix(x, blast(0.004, 0.00012), g, t); mix(x, modal(0.04, [[f, 0.004, 0.7], [f * 2.3, 0.0025, 0.5]], { r, strike: 0.0001 }), g, t); };
  mix(x, fade(noise(off, r), 0.012, 0.001), 0.035);
  snap(0, 0.8, range(r, 780, 900)); mix(x, modal(0.08, [[430, 0.011, 1]], { strike: 0.002 }), 0.35, 0.004);
  snap(off, 0.6, range(r, 950, 1100)); snap(off + range(r, 0.011, 0.017), 0.35, 1300);
  // Die nächsten Lautsprecher stehen ein paar Reihen weiter und kommen später und dumpfer an. Unter den Wörtern würden sie nur nuscheln,
  // deshalb hört man sie erst in den Pausen und am Schluss. Den Hall darum macht die Klang-Maschine.
  for (const [t, g, f] of [[0.17, 0.28, 1900], [0.31, 0.16, 1400], [0.47, 0.08, 1100]]) mix(o, filter(voice.slice(), 'lp', f), g, PRE + t);
  for (let i = 0, d = Math.round(PRE * SR), e = 0; i < o.length; i++) { e = Math.max(Math.abs(voice[i - d] ?? 0), e * 0.9998); o[i] *= Math.max(0, 1 - 4 * e); }
  return norm(fade(mix(mix(o, horn(x)), voice, 0.9, PRE), 0, 0.12), 0.95);
}
// text = alle Sätze (für Untertitel), sec = so lange wird höchstens gesprochen
const length = ([, n, , gaps]) => PRE + POST + gaps.reduce((a, g, i) => a + (i & 1 ? g : 0), n) / HZ;
export const VOICE = Object.fromEntries(Object.entries(TAKES).map(([name, takes]) => ['sag.' + name, { n: takes.length, gain: 0.6, make: (v) => announce(v, takes[v]), text: takes.map(([t]) => t), sec: Math.max(...takes.map(length)) }]));

/* ------------------------------------------------------------------ Regie */
// rank: 1 Beiwerk bis 5 Runde. wait = erst den Klang davor ausreden lassen, keep = danach ist der Witz vorbei, p = wie oft überhaupt.
// rest = so lange nicht noch einmal. Verdoppelt sich mit jedem Mal in der Runde, denn Witze nutzen sich ab. Unwichtigeres zum selben Thema (kin) ruht mit.
const cue = (rank, o) => ({ rank, wait: 0.35, keep: 1.6, rest: 30, p: 1, kin: '', ...o }), round = { wait: 0, rest: 0 }, bye = { ...round, wait: 1, keep: 3, bye: true }, speed = { rest: 60, kin: 'tempo' };
const CUES = {
  start: cue(5, { ...round, wait: 1.1, keep: 3 }), zehn: cue(5, round), sieg: cue(5, bye), leiter: cue(5, bye), verloren: cue(5, bye), schein: cue(5, { ...round, wait: 1.4, keep: 4 }),
  palette: cue(5), viererpack: cue(4, { rest: 10 }), serie15: cue(4), serie10: cue(4), minute: cue(4, { ...round, keep: 4 }), surf: cue(4), sprosse: cue(4, { wait: 0.9, keep: 3 }),
  dreierpack: cue(3, { rest: 15 }), serie5: cue(3), erster: cue(3), haken: cue(3), luft: cue(3), unfall: cue(3, { wait: 0.9 }), nass: cue(3, { wait: 0.7 }), rekord: cue(3, { wait: 0.8, keep: 3 }),
  vorn: cue(3, { wait: 0.9, keep: 6, rest: 45 }), hinten: cue(3, { wait: 0.9, keep: 6, rest: 45 }), geliefert: cue(3, { wait: 0.9, keep: 3 }), rausch: cue(3, { wait: 0.7, keep: 2.5, rest: 60 }), klecks: cue(3, { wait: 0.5, keep: 2.5 }), raser: cue(3, speed),
  doppelpack: cue(2, { rest: 15 }), blind: cue(2), direkt: cue(2), fern: cue(2), achtern: cue(2, { p: 0.6, rest: 60 }), zange: cue(2), wand: cue(2), slide: cue(2), rache: cue(2, { p: 0.7 }), postraub: cue(2), blitz: cue(2, speed),
  paket: cue(2, { wait: 0.5, keep: 3, rest: 60 }), geplatzt: cue(2, { wait: 0.7, keep: 2.5, rest: 45 }),
  tempo: cue(1, { ...speed, wait: 0 }), nachbar: cue(1, { wait: 0.9, keep: 2.5, rest: 60, p: 0.6 }), kopf: cue(1, { p: 0.4, rest: 45 }),
};
const PACK = ['doppelpack', 'dreierpack', 'viererpack', 'palette'];
const TRICK = { surf: 'surf', water: 'surf', hook: 'haken', bird: 'luft', noscope: 'blind', direct: 'direkt', far: 'fern', back: 'achtern', melee: 'zange', wall: 'wand', slide: 'slide', revenge: 'rache', first: 'erster', parcel: 'postraub', head: 'kopf' };
const CAP = [0, 3, 5, 6, 7, 99], GAP = 2.5, FAST = 100 / 3.6; // so viele in der letzten Minute, dann schweigt dieser Rang. Pause dazwischen in Sekunden. Was hier schnell heißt (m/s)
const ahead = (a, b) => a.score > b.score || (a.score === b.score && (a.kills > b.kills || (a.kills === b.kills && a.deaths < b.deaths))); // wie G.ranking()
// Hat er mir den Rücken zugedreht? Seine Blickrichtung gegen den Weg von mir zu ihm
const turned = (f, me) => { const x = f.s?.x - me.s?.x, z = f.s?.z - me.s?.z; return (-Math.sin(f.yaw) * x - Math.cos(f.yaw) * z) / (Math.hypot(x, z) || 1) > 0.7; };
const muted = (c) => !c.me || !!c.replay || (!!c.scene && c.scene !== 'spiel');

// say(name, { prio }) spielt ab und gibt 0 zurück, wenn es nicht ging. ctx = { me, fighters, left: Restzeit der Runde, scene: 'spiel' oder anderes, replay }.
// event() merkt nur vor, update() sagt höchstens eine Sache: das Seltenste, das gerade ansteht. Hier zählt nur, was mich oder die Runde betrifft.
// Den Ereignissen darf alles fehlen, dann bleibt er still.
export function createAnnouncer({ say, rnd = Math.random }) {
  const Q = Object.fromEntries(Object.entries(CUES).map(([name, c]) => [name, { ...c, name: 'sag.' + name, sec: VOICE['sag.' + name]?.sec ?? 1, from: 0, until: -1, said: -1e9, worn: 0 }])), all = Object.values(Q);
  const log = new Float64Array(8).fill(-1e9); // wann die letzten acht kamen
  let now = 0, begin = -9, end = -9, last = null, n = 0; // eigene Uhr, letzte Durchsage
  let combo = 0, killT = -9, played = 0, front = 0, behind = 0, fast = 0, left = 0, steps = false; // Kills am Stück, Sekunden seit Rundenstart, vorn, dahinter und über 100 km/h, Restzeit, Waffenleiter
  let mine = null, field = []; // ich und alle, wie sie zuletzt im Spiel standen. Am Rundenende läuft oft schon die Wiederholung

  function ask(name) {
    const q = Q[name];
    let lately = 0;
    for (const t of log) if (now - t < 60) lately++;
    if (!q || q === last || now - q.said < q.rest * 2 ** q.worn || lately >= CAP[q.rank] || rnd() >= q.p) return;
    q.from = now + q.wait; q.until = q.from + q.keep;
  }
  const hush = (rank) => { for (const q of all) if (q.rank < rank) q.until = -1; };
  function beaten() { for (let i = 0; i < field.length; i++) if (field[i] && field[i] !== mine && ahead(field[i], mine)) return true; return false; }

  const on = {
    __proto__: null,
    match({ phase }) {
      if (phase === 'play') { hush(9); combo = played = front = behind = fast = left = 0; steps = false; killT = -9; mine = null; for (const q of all) q.worn = 0; ask('start'); }
      if (phase === 'end') { hush(9); if (mine && field.length > 1) ask(beaten() ? 'verloren' : steps ? 'leiter' : 'sieg'); }
    },
    kill(e, { me, fighters }) {
      if (e.to === me.id) { hush(4); killT = -9; if (e.slot === -1) ask('nass'); else if (e.slot === 3 && !e.from) ask('unfall'); return; } // im Tod keine Witze über andere
      if (e.from !== me.id) return;
      combo = now - killT < 4 ? combo + 1 : 1; killT = now;
      if (combo > 1) ask(PACK[Math.min(combo, 5) - 2]);
      if (e.streak % 5 === 0) ask('serie' + Math.min(e.streak, 15));
      if (e.slot === -1) ask('nass');
      if (Math.abs(e.vy) > 9) ask('luft');
      for (const t of [e.tags ?? []].flat()) ask(TRICK[t]);
      if (e.slot >= 0 && e.slot < 3) for (const f of fighters ?? []) if (f && f.id === e.to && turned(f, me)) ask('achtern');
    },
    splash({ id }, { me }) { if (id === me.id) ask('nass'); },
    course({ what, record }) { if (what === 'finish' && record) ask('rekord'); },
    parcel({ what, id }, { me }) { if (what === 'drop') ask('paket'); else if (what === 'deliver') ask(id === me.id ? 'geliefert' : 'nachbar'); else if (what === 'burst') ask('geplatzt'); },
    ladder({ id, step, of, up }, { me }) { steps = true; if (id === me.id && up && step >= of) ask('sprosse'); },
    radar({ id, v, limit }, { me }) { if (id === me.id) ask(v > limit * 1.6 ? 'raser' : 'blitz'); },
    flow({ id, level, up }, { me }) { if (id === me.id && up && level === 4) ask('rausch'); },
    bird({ what }) { if (what === 'splat') ask('klecks'); },
    ui({ what }) { if (what === 'license') ask('schein'); },
  };

  function watch(dt, ctx) {
    const me = mine = ctx.me, t = ctx.left ?? 0, v = ctx.speed ?? Math.hypot(me.s?.vx, me.s?.vz);
    field = ctx.fighters ?? [];
    if (left > 60 && t <= 60 && t > 57) ask('minute'); // nur wenn die Uhr läuft, nicht wenn sie springt
    if (left > 10 && t <= 10 && t > 8) ask('zehn');
    left = t;
    if (v < 20) fast = 0; else if (v > FAST && fast < 9 && (fast += dt) > 0.15) { fast = 9; ask('tempo'); }
    // Führung erst, wenn das Feld sich sortiert hat, und nur, wenn es vorher acht Sekunden lang anders war. Sonst zappelt sie
    if ((played += dt) < 30) return;
    if (beaten()) { if (front > 8) { Q.vorn.until = -1; ask('hinten'); } front = 0; behind += dt; } else if (me.score > 0) { if (behind > 8) { Q.hinten.until = -1; ask('vorn'); } behind = 0; front += dt; }
  }

  return {
    event(type, e, ctx) { if (e && ctx && on[type] && !e.replay && (type === 'match' || !muted(ctx))) on[type](e, ctx); },
    update(dt, ctx) {
      if (!(dt > 0) || !ctx) return;
      now += dt;
      const still = muted(ctx);
      if (!still) watch(dt, ctx);
      let q = null;
      for (const c of all) if (c.until >= now && (!still || (c.bye && ctx.scene !== 'menu')) && (!q || c.rank > q.rank || (c.rank === q.rank && c.said < q.said))) q = c;
      if (!q || now < q.from) return;
      if (q.rank < 5 && ((left > 10 && left < 11.6) || (left > 60 && left < 61.6))) return; // gleich kommt die Zeitansage
      const over = q.rank > (last?.rank ?? 0); // Selteneres muss nicht so lange warten, ab Rang 4 fällt es ins Wort
      if (now < end + (over ? 0.4 : GAP) && !(over && q.rank > 3 && now > begin + 0.5)) return;
      q.until = -1;
      if (say(q.name, { prio: q.rank }) === 0) return;
      for (const c of all) if (c === q || (c.kin && c.kin === q.kin && c.rank <= q.rank)) { c.said = now; c.worn++; }
      last = q; begin = now; end = now + q.sec; log[n++ % 8] = now;
    },
  };
}
