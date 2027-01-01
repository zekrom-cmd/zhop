// Drehbücher der Klangprobe. Auf einer unsichtbaren Bühne stehen ich und drei andere, und jede Szene schickt dieselben Ereignisse über den Bus wie das Spiel.
// Schritte, Schleifen, Ortung und Mischung macht daraus die echte Klang-Maschine. Vorbild: script() in tools/mix.mjs. Vorn ist -z, rechts ist +x, 1 = 1 m.
import { newState } from '../../../js/move.js';
import { WEAPONS } from '../logic.js';

const AR = WEAPONS[0], FLUG = WEAPONS[3].rocket.v;

export function createBuehne(bus) {
  const kaempfer = (id) => ({ id, kind: id === 'me' ? 'me' : 'bot', alive: true, hp: 100, kills: 0, score: 0, slot: 0, ads: 0, yaw: 0, pitch: 0, s: newState(), w: { ammo: [], rockets: [] }, rx: 0, rz: 500 });
  const me = kaempfer('me'), andere = { b: kaempfer('b'), c: kaempfer('c'), d: kaempfer('d') }, alle = [me, ...Object.values(andere)], S = me.s;
  let A = null, liste = [], nr = 0; // A: was gerade läuft, { liste, i, t, sec, ende }

  // Jede Szene fängt sauber an: ich stehe auf Beton, alle anderen sind außer Hörweite. Nur die Uhr läuft weiter
  function aufstellen() {
    for (const f of alle) {
      Object.assign(f.s, newState(), { time: f.s.time, ground: f === me, brush: { foot: 'stone' }, run: null, hook: null });
      Object.assign(f, { alive: true, slot: 0, ads: 0, rx: 0, rz: 500 });
      f.w.rockets.length = 0; f.w.ammo = WEAPONS.map((W) => W.mag);
    }
  }
  const von = (x, y, z) => ({ x: S.x + x, y: S.y + y, z: S.z + z }); // Ort von mir aus gesehen
  const tun = (t, fn) => { liste.push([t, fn]); };
  const ruf = (t, type, d) => tun(t, () => bus.emit(type, typeof d === 'function' ? d() : d));

  /* ------------------------------------------------- Was eine Szene sagen kann */
  const b = {
    me, tun, ruf, von, wo: (id) => ({ x: andere[id].s.x, y: 1, z: andere[id].s.z }), // wo steht der andere gerade?
    text: (t, s) => tun(t, () => bus.emit('szene', { text: s })),
    ort: (id, x, z, laeuft = false) => tun(0, () => { const f = andere[id]; f.rx = x; f.rz = z; Object.assign(f.s, { x: S.x + x, z: S.z + z, ground: laeuft, brush: { foot: 'metal' } }); }), // laeuft: rennt neben mir her
    // Waffen. boden: was der Schuss trifft, auch mehrere im Wechsel
    schuss: (t, slot, boden = 'metal', weit = 14) => tun(t, () => {
      const o = von(0, 1.62, 0), n = WEAPONS[slot].rays || 1, art = [boden].flat();
      bus.emit('shot', { id: 'me', slot, ox: o.x, oy: o.y, oz: o.z, rays: Array.from({ length: n }, (_, i) => ({ ...von(n > 1 ? (i % 5 - 2) * 0.35 : 0.3, 1.3 + (i % 3) * 0.2, -weit), nx: 0, ny: 0, nz: 1, foot: art[i % art.length] })) });
    }),
    salve(t, n, boden = ['metal', 'stone', 'metal', 'metal', 'stone']) { for (let i = 0; i < n; i++) b.schuss(t + i * AR.rate, 0, boden[i % boden.length], 12 + i % 4); return t + n * AR.rate; },
    treffer(t, slot = 0, { head = false, dmg = 21 } = {}) { b.schuss(t, slot, slot === 1 ? ['body', 'body', 'metal'] : 'body', 11); ruf(t + 0.001, 'hit', { from: 'me', to: 'c', slot, head, dmg }); },
    kill(t, slot = 0, mult = 1, head = false) { b.treffer(t, slot, { head, dmg: 80 }); ruf(t + 0.002, 'kill', { from: 'me', to: 'c', slot, mult, head }); },
    ziehen: (t, slot) => tun(t, () => { me.slot = slot; me.ads = 0; bus.emit('switch', { id: 'me', slot, t: WEAPONS[slot].draw }); }),
    nachladen(t, slot) {
      const W = WEAPONS[slot], lade = (at, part, dauer) => ruf(at, 'reload', { id: 'me', slot, t: dauer, part });
      if (!W.shell) { lade(t, 'mag', W.reload); return t + W.reload; }
      lade(t, 'open', W.reload); t += W.reload;
      for (let n = 1; n < W.mag; n++, t += W.shell) { tun(t, () => { me.w.ammo[slot] = n; }); lade(t, 'shell', W.shell); } // jede Patrone klickt höher
      lade(t, 'close', W.close); return t + W.close;
    },
    zielen: (t, dauer = 0.19) => { for (let k = 1; k <= 6; k++) tun(t + dauer * k / 6, () => { me.ads = k / 6; }); },
    // Ein Gegner schießt. knapp: Die Kugel zischt an meinem Ohr vorbei
    gegner: (t, slot, id = 'c', knapp = 0) => tun(t, () => {
      const p = andere[id].s, ziel = von(knapp || 5, 1.6, 0), dx = ziel.x - p.x, dz = ziel.z - p.z, l = Math.hypot(dx, dz) || 1, k = 1 + 14 / l;
      bus.emit('shot', { id, slot, ox: p.x, oy: 1.5, oz: p.z, rays: [{ x: p.x + dx * k, y: 1.7, z: p.z + dz * k, nx: 0, ny: 0, nz: 1, foot: 'metal' }] });
    }),
    autsch: (t, dmg = 21) => ruf(t, 'hurt', { from: 'c', to: 'me', dmg }),
    // Rakete: meine fliegt geradeaus, seine auf einen Punkt neben mir zu
    rakete: (t, id = 'me', weit = 18, neben = 5) => tun(t, () => {
      const f = id === 'me' ? me : andere[id], o = id === 'me' ? von(0.2, 1.5, -0.6) : { x: f.s.x, y: 1.6, z: f.s.z }, z = id === 'me' ? von(1, 0.6, -weit) : von(neben, 0.4, -1), l = Math.hypot(z.x - o.x, z.y - o.y, z.z - o.z), n = ++nr;
      const r = { n, x: o.x, y: o.y, z: o.z, dx: (z.x - o.x) / l, dy: (z.y - o.y) / l, dz: (z.z - o.z) / l, rest: l / FLUG };
      f.w.rockets.push(r);
      bus.emit('shot', { id, slot: 3, n, ox: o.x, oy: o.y, oz: o.z, dx: r.dx, dy: r.dy, dz: r.dz, v: FLUG, life: 3.2, rays: [] });
    }),
    knall: (t, x, z, foot = 'stone') => ruf(t, 'boom', () => ({ id: 'c', slot: 3, n: ++nr, ...von(x, 0, z), r: 5, nx: 0, ny: 1, nz: 0, foot })),
    himmel: (t, art, x, y, z) => ruf(t, 'boom', () => ({ id: 'r:feuerwerk', slot: 3, n: art, sky: true, ...von(x, y, z), r: 5, nx: 0, ny: 1, nz: 0, foot: null, replay: true })),
    // Movement
    move: (t, what, v = 0, foot = null) => ruf(t, 'move', () => ({ id: 'me', what, v: typeof v === 'function' ? v() : v, x: S.x, y: S.y, z: S.z, foot: foot ?? S.brush.foot, speed: Math.hypot(S.vx, S.vz) })),
    lauf: (t, tempo, foot = null) => tun(t, () => { Object.assign(S, { y: 0, vx: 0, vy: 0, vz: -tempo, ground: true, sliding: false, run: null, hook: null, surf: 0 }); if (foot) S.brush = { foot }; }),
    luft: (t, vy = 8.7, tempo = null) => tun(t, () => { Object.assign(S, { ground: false, sliding: false, run: null, hook: null, surf: 0, vy }); if (tempo !== null) S.vz = -tempo; }),
    sprung(t, tempo) { b.luft(t, 8.7, tempo); b.move(t, 'jump'); },
    // Perfekter Hop: landen und im selben Moment wieder weg
    hop(t, kette, tempo) { b.move(t, 'land', 8.7); b.luft(t, 8.7, tempo); b.move(t + 0.012, 'perfect', kette); },
    landen(t, tempo, wucht = 8.7, foot = null) { b.lauf(t, tempo, foot); b.move(t, 'land', wucht); },
    zustand: (t, o) => tun(t, () => Object.assign(S, o)),
    // Spielarten
    paket: (t, what, wer, left = 12, x = 0, y = 1, z = 0) => ruf(t, 'parcel', () => ({ what, id: wer, left, ...von(x, y, z) })),
    kartoffel: (t, what, to, left = 1, from = null) => ruf(t, 'potato', () => { const p = to === 'me' ? S : andere[to].s; return { what, from, to, left, x: p.x, y: p.y + 1.05, z: p.z }; }),
    scheibe: (t, what, n, [x, y, z], mehr) => ruf(t, 'target', () => ({ what, n, of: 20, ...von(x, y, z), bull: false, air: false, ...mehr })),
    schwung: (t, level, up = true) => ruf(t, 'flow', { id: 'me', level, up }),
    leiter: (t, step, up = true) => ruf(t, 'ladder', { id: 'me', step, of: 5, up }),
    kurs: (t, what, mehr) => ruf(t, 'course', { what, ...mehr }),
    vogel: (t, what, x, y, z) => ruf(t, 'bird', () => ({ what, ...von(x, y, z) })),
    menue: (t, what) => ruf(t, 'ui', { what }),
    da: (t, klang, wo) => ruf(t, 'szene', () => ({ spruch: klang, wo: von(...wo) })), // ein Klang an seinem Ort
  };

  function halt() { if (!A) return; const { ende } = A; A = null; aufstellen(); ende?.(); }
  aufstellen();
  return {
    me, alle, halt, get laeuft() { return !!A; }, get weit() { return A ? Math.min(1, Math.max(0, A.t / A.sec)) : 0; },
    // szene(b) füllt die Liste und gibt ihre Dauer zurück. vor = so viele Sekunden Anlauf
    start(szene, ende, vor = 0) {
      halt(); aufstellen(); liste = [];
      const sec = szene(b);
      A = { liste: liste.sort((x, y) => x[0] - y[0]), i: 0, t: -vor, sec, ende };
      this.weiter(0); // der erste Schuss fällt noch im Klick
      return sec;
    },
    weiter(dt) {
      S.time += dt;
      if (!S.ground && !S.run && !S.surf) S.vy -= 25 * dt * (S.hook ? 0.1 : 1);
      S.x += S.vx * dt; S.y += S.vy * dt; S.z += S.vz * dt;
      for (const id in andere) { const { s, rx, rz } = andere[id]; s.time += dt; s.x = S.x + rx; s.z = S.z + rz; } // sie bleiben neben mir, egal wie schnell ich bin
      for (const f of alle) for (let i = f.w.rockets.length - 1; i >= 0; i--) {
        const r = f.w.rockets[i];
        r.x += r.dx * FLUG * dt; r.y += r.dy * FLUG * dt; r.z += r.dz * FLUG * dt;
        if ((r.rest -= dt) <= 0) { f.w.rockets.splice(i, 1); bus.emit('boom', { id: f.id, slot: 3, n: r.n, x: r.x, y: r.y, z: r.z, r: 5, nx: 0, ny: 1, nz: 0, foot: 'stone' }); }
      }
      if (!A) return;
      const jetzt = A; A.t += dt;
      while (A === jetzt && A.i < A.liste.length && A.liste[A.i][0] <= A.t) A.liste[A.i++][1]();
      if (A === jetzt && A.t >= A.sec) halt();
    },
  };
}

/* ------------------------------------------------------------------- Szenen */
// Eine Tafel: { id, name, info?, braucht: Klänge, die da sein müssen, flink?: wer schnell tippt, schießt schnell, laeufe: [Szene, ...] im Wechsel, jede mit eigener info }
const waffe = (slot, folge, folgeName, weit, weitName) => {
  const { id } = WEAPONS[slot], T = id === 'shotgun' ? ['roll', 'shell', 'rack'] : id === 'rocket' ? ['open', 'in', 'close'] : id === 'sniper' ? ['out', 'in', 'slam'] : ['out', 'in', 'bolt'];
  const knall = { ar: ['ar.shot', 'casing.brass', 'impact.stone', 'impact.metal'], shotgun: ['shotgun.shot', 'shotgun.pump', 'impact.metal'], sniper: ['sniper.shot', 'sniper.bolt', 'impact.metal'], rocket: ['rocket.shot', 'rocket.fly', 'boom'] }[id];
  return [
    { id: id + '.schuss', name: 'Ein Schuss', flink: true, braucht: knall, szene: (b) => { if (slot === 3) b.rakete(0, 'me', 18); else b.schuss(0, slot, slot ? 'metal' : 'stone'); return [0.8, 1.1, 1.2, 1.4][slot]; } },
    { id: id + '.folge', name: folgeName, braucht: knall, szene: folge },
    { id: id + '.laden', name: 'Nachladen', braucht: [`${id}.draw`, ...T.map((k) => `${id}.${k}`)], szene: (b) => { b.ziehen(0, slot); return b.nachladen(WEAPONS[slot].draw + 0.1, slot) + 0.25; } },
    { id: id + '.fern', name: weitName ?? 'Gegner von weitem', braucht: [`${id}.far`, ...(slot === 3 ? ['rocket.fly', 'boom'] : [])], szene: weit },
  ];
};

const WAFFEN = [
  waffe(0, (b) => b.salve(0, 24) + 0.4, 'Dauerfeuer', (b) => { b.ort('c', -20, -52); for (let i = 0; i < 12; i++) b.gegner(i * AR.rate + (i > 5 ? 0.5 : 0), 0); return 2.2; }),
  waffe(1, (b) => { for (let i = 0; i < 3; i++) b.schuss(i * 0.78, 1); return 2.7; }, 'Drei Schüsse', (b) => { b.ort('c', 18, -50); b.gegner(0, 1); b.gegner(0.78, 1); return 1.9; }),
  waffe(2, (b) => { b.zielen(0); b.schuss(0.4, 2); b.schuss(1.55, 2, 'stone'); return 2.9; }, 'Zielen, zwei Schüsse', (b) => { b.ort('c', -14, -56); b.gegner(0, 2); b.gegner(1.2, 2); return 2.4; }),
  waffe(3, (b) => { for (let i = 0; i < 4; i++) b.rakete(i * 0.82, 'me', 14 + i * 5); return 4; }, 'Alle vier Raketen', (b) => { b.ort('c', 12, -54); b.rakete(0, 'c', 0, -6); return 2.2; }, 'Rakete auf dich'),
  [{ id: 'melee.schlag', name: 'Zuhauen', info: 'Luft, Gegner, Blech, Holz', braucht: ['melee.swing', 'melee.body', 'melee.metal', 'melee.wood'], szene: (b) => {
    ['', 'body', 'metal', 'wood'].forEach((foot, i) => {
      b.ruf(i * 0.55, 'swing', { id: 'me', slot: 4, t: 0.5 });
      if (foot) { b.schuss(i * 0.55 + 0.09, 4, foot, 1.5); if (foot === 'body') b.ruf(i * 0.55 + 0.091, 'hit', { from: 'me', to: 'c', slot: 4, dmg: 55 }); }
    });
    return 2.3;
  } }],
];

const kills = (n) => (b) => { for (let i = 0; i < n; i++) { const t = i * 0.95; b.treffer(t); b.treffer(t + AR.rate); b.kill(t + AR.rate * 2, 0, i + 1); } return n * 0.95 + 0.5; };
const TREFFER = [
  { id: 'hit.body', name: 'Körpertreffer', braucht: ['ar.shot', 'hit.body', 'impact.body'], szene: (b) => { for (let i = 0; i < 4; i++) b.treffer(i * AR.rate); return 0.9; } },
  { id: 'hit.head', name: 'Kopftreffer', braucht: ['ar.shot', 'hit.head', 'impact.body'], szene: (b) => { b.treffer(0, 0, { head: true, dmg: 35 }); b.treffer(0.55, 0, { head: true, dmg: 35 }); return 1.2; } },
  { id: 'hit.kill', name: 'Kill', braucht: ['ar.shot', 'hit.kill', 'impact.body'], szene: kills(1) },
  { id: 'hit.kill2', name: 'Doppelkill', braucht: ['ar.shot', 'hit.kill', 'hit.kill2'], szene: kills(2) },
  { id: 'hit.kill3', name: 'Dreifachkill', braucht: ['ar.shot', 'hit.kill', 'hit.kill2', 'hit.kill3'], szene: kills(3) },
  { id: 'hurt', name: 'Du wirst umgelegt', info: 'zisch, autsch, weg, wieder da', braucht: ['ar.shot', 'whizz', 'hurt', 'die', 'spawn'], szene: (b) => {
    b.ort('c', -9, -13);
    for (let i = 0; i < 9; i++) b.gegner(i * AR.rate, 0, 'c', i % 2 ? 0.6 : -0.7);
    b.autsch(0.37); b.autsch(0.55); b.ruf(0.83, 'kill', { from: 'c', to: 'me', slot: 0 });
    b.tun(0.84, () => { b.me.alive = false; }); b.tun(2.3, () => { b.me.alive = true; }); b.ruf(2.3, 'spawn', () => ({ id: 'me', ...b.von(0, 0, 0) }));
    return 3.2;
  } },
];

const strecke = (erst, dann) => (b) => { b.lauf(0, 9.6, erst); b.lauf(1.75, 9.6, dann); b.lauf(3.5, 0); return 3.6; };
const MOVEMENT = [
  { id: 'step.hart', name: 'Schritte', info: 'Beton, dann Blech', lang: 'Schritte auf Beton und Blech', braucht: ['step.stone', 'step.metal'], szene: strecke('stone', 'metal') },
  { id: 'step.weich', name: 'Schritte', info: 'Holz, dann Sand', lang: 'Schritte auf Holz und Sand', braucht: ['step.wood', 'step.sand'], szene: strecke('wood', 'sand') },
  { id: 'hops', name: 'Perfekte Hops', info: 'jeder klingt höher', braucht: ['jump', 'perfect', 'land.stone'], szene: (b) => { b.sprung(0, 10); for (let i = 1; i < 6; i++) b.hop(i * 0.62, i, 10 + i); b.landen(3.72, 10); b.lauf(3.9, 0); return 4; } },
  { id: 'slide', name: 'Slide', info: 'Beton, dann Blech', braucht: ['slide.start', 'slide.stone', 'slide.metal', 'step.stone'], szene: (b) => {
    b.lauf(0, 11, 'stone'); b.zustand(0.45, { sliding: true, vz: -15, h: 1 }); b.move(0.45, 'slide', 3.6);
    b.zustand(1.3, { brush: { foot: 'metal' }, vz: -13 }); b.zustand(2.1, { h: 1.8 }); b.sprung(2.1, 13); b.landen(2.75, 9); b.lauf(2.9, 0); return 3;
  } },
  { id: 'wand', name: 'Wallrun, Walljump', braucht: ['wallrun.start', 'wallrun.loop', 'walljump', 'step.metal'], szene: (b) => {
    const wand = (t, side) => { b.zustand(t, { run: { side }, wall: { brush: { foot: 'metal' } }, vy: 0, vz: -12, ground: false }); b.move(t, 'wallrun', side); };
    b.sprung(0, 11); wand(0.25, 1); b.luft(1.45, 8.4, 13); b.move(1.45, 'walljump'); wand(1.85, -1); b.luft(2.7, 8.4, 14); b.move(2.7, 'walljump'); b.landen(3.35, 0, 8, 'metal'); return 3.6;
  } },
  { id: 'haken', name: 'Greifhaken', info: 'werfen, ziehen, loslassen', braucht: ['hook.fire', 'hook.hit', 'hook.loop', 'hook.off', 'wind.loop'], szene: (b) => {
    b.sprung(0, 10); b.move(0.2, 'hook', () => b.von(3, 12, -22)); b.zustand(0.22, { hook: {}, vy: 7 });
    for (let i = 1; i < 9; i++) b.zustand(0.22 + i * 0.13, { vz: -10 - i * 1.8 });
    b.move(1.4, 'unhook'); b.luft(1.4, 5, 24); b.landen(2.7, 14, 13, 'metal'); b.lauf(2.9, 0); return 3.1;
  } },
  { id: 'surf', name: 'Surfen', info: 'die Schräge runter', braucht: ['surf.start', 'surf.loop', 'wind.loop'], szene: (b) => {
    b.zustand(0, { ground: false, surf: 1, surfX: 0.8, surfY: 0.6, surfZ: 0, vy: -4, vz: -13, brush: { foot: 'metal' } }); b.move(0, 'surf', { x: 0.8, y: 0.6, z: 0 });
    for (let i = 1; i < 12; i++) b.zustand(i * 0.18, { vz: -13 - i, vy: -4 - i * 0.4 });
    b.luft(2.2, 3, 25); b.move(2.2, 'surfEnd', 2.2); b.landen(3.1, 12, 17); b.lauf(3.3, 0); return 3.6;
  } },
  { id: 'skim', name: 'Flitschen', info: 'übers Wasser, dann rein', braucht: ['skim', 'perfect', 'splash'], szene: (b) => {
    b.sprung(0, 14); [0, 1, 2, 3].forEach((v, i) => { b.luft(0.45 + i * 0.55, 7.4, 14); b.move(0.45 + i * 0.55, 'skim', v); });
    b.ruf(2.75, 'splash', () => ({ id: 'me', ...b.von(0, -1, 0) })); b.lauf(2.76, 0); return 3.7;
  } },
  { id: 'flow', name: 'Schwung steigt', info: 'bis zum Hopfenrausch', braucht: ['flow.1', 'flow.2', 'flow.3', 'flow.4'], szene: (b) => { for (let i = 0; i < 4; i++) b.schwung(i * 0.65, i + 1); b.schwung(3.5, 0, false); return 4; } },
];

const KRACH = [
  { id: 'boom', name: 'Explosion', info: 'neben dir, dann weit weg', braucht: ['boom', 'boom.far'], szene: (b) => { b.knall(0, 4, -5); b.knall(1.7, -32, -45); return 3.5; } },
  { id: 'himmel', name: 'Feuerwerk', info: 'Frohes Neues', braucht: ['sky.rise', 'sky.burst', 'sky.rain', 'sky.crackle'], szene: (b) => { b.himmel(0, 0, -12, 22, -22); b.himmel(0.7, 1, 11, 26, -26); b.himmel(1.35, 3, 0, 30, -20); b.himmel(2, 2, -6, 24, -28); return 4; } },
  { id: 'mitternacht', name: 'Mitternacht', info: 'Countdown, dann tutet alles', fest: true, braucht: ['eve.bang', 'eve.crackle', 'eve.tick', 'year.horn', 'year.cheer', 'year.bells', 'sag.n5', 'sag.neujahr'], szene: (b) => {
    const knall = (t, x, form = 'kugel', big = true) => b.ruf(t, 'sky', () => ({ ...b.von(x, 95, -Math.sqrt(9e4 - x * x)), big, wait: 0.95, form }));
    [5, 4, 3, 2, 1, 0].forEach((left, i) => b.ruf(0.9 + i, 'year', { left }));
    knall(0, -160, 'weide'); knall(2.3, 120, 'ring', false); knall(4.1, 40, 'knister');
    for (let i = 0; i < 26; i++) knall(5.8 + i * 0.34 + (i % 3) * 0.1, (i * 97) % 560 - 280, ['kugel', 'weide', 'ring', 'knister', 'herz'][i % 5], i % 2 === 0);
    return 17;
  } },
  { id: 'ansager', name: 'Hafen-Ansager', info: 'jeder Tipp ein anderer Spruch', ansager: true },
];

const flieg = (b, t) => [[4, 9, -9], [6, 10, -8], [2, 8, -11]].forEach(([x, y, z], i) => b.vogel(t + i * 0.05, 'flee', x, y, z));
// Heiße Kartoffel: Sie tickt bei wer, mit jedem Mal schneller. Von from bis to = Rest vom Zünder
const ticken = (b, wer, von, bis, zeiten) => zeiten.forEach((t, i) => b.kartoffel(t, 'tick', wer, von + (bis - von) * i / (zeiten.length - 1)));
const platzen = (b, t, wer) => { b.kartoffel(t, 'boom', wer, 0); b.ruf(t + 0.001, 'boom', () => ({ id: wer, slot: 3, n: -1, ...(wer === 'me' ? b.von(0, 1, 0) : b.wo(wer)), r: 5, nx: 0, ny: 1, nz: 0, foot: null })); };
// Scheibenjagd: Hier hängen sie der Reihe nach, und jeder Treffer braucht zwei Schuss
const PLAETZE = [[-6, 3, -13], [9, 4, -10], [2, 6, -19], [-13, 2, -4], [7, 3, -12], [-3, 5, -16]];
const jagen = (b, erste, n, dt) => { for (let i = 0; i < n; i++) { const t = 0.15 + i * dt, nr = erste + i; b.schuss(t - 0.1, 0); b.schuss(t, 0); b.scheibe(t + 0.002, 'hit', nr, PLAETZE[i], { bull: i % 3 === 1, air: i % 4 === 3 }); if (nr < 20) b.scheibe(t + 0.003, 'next', nr, PLAETZE[i + 1]); } return 0.15 + (n - 1) * dt; };
const SPIELARTEN = [
  { id: 'paket', name: 'Eilpaket', braucht: ['parcel.drop', 'parcel.land', 'parcel.grab', 'parcel.tick', 'parcel.hot', 'parcel.deliver', 'parcel.mine', 'parcel.burst'], laeufe: [
    { info: 'fangen, rennen, abliefern', szene: (b) => {
      b.paket(0, 'drop', null, 12, 6, 12, -10); b.paket(0.75, 'land', null, 12, 6, 0, -10); b.paket(1.1, 'grab', 'me');
      [[1.45, 9], [1.9, 7], [2.3, 5], [2.6, 4], [2.9, 3]].forEach(([t, left]) => b.paket(t, 'tick', 'me', left)); b.paket(3.2, 'deliver', 'me', 2); return 4.4;
    } },
    { info: 'zu langsam, geplatzt', szene: (b) => { b.paket(0, 'grab', 'me'); [[0.4, 9], [0.85, 7], [1.25, 5], [1.55, 4], [1.8, 3], [2, 2]].forEach(([t, left]) => b.paket(t, 'tick', 'me', left)); b.paket(2.2, 'burst', 'me', 0); return 3.6; } },
  ] },
  { id: 'leiter', name: 'Waffenleiter', braucht: ['ladder.up', 'ladder.last', 'ladder.down'], laeufe: [
    { info: 'Stufe für Stufe bis oben', szene: (b) => { [2, 3, 4, 5].forEach((n, i) => b.leiter(i * 0.75, n)); return 3.5; } },
    { info: 'eine Stufe zurück', szene: (b) => { b.leiter(0, 3, false); return 0.8; } },
  ] },
  { id: 'kartoffel', name: 'Heiße Kartoffel', braucht: ['light', 'pass', 'mine', 'free', 'tick', 'hot', 'fuse', 'boom'].map((n) => 'potato.' + n), laeufe: [
    { info: 'fangen, weitergeben, puh', szene: (b) => {
      b.ort('b', 6, -5); b.ort('c', -5, -4);
      b.kartoffel(0, 'get', 'b'); ticken(b, 'b', 0.95, 0.75, [0.55, 1.3, 1.95]);
      b.kartoffel(2.5, 'pass', 'me', 0.68, 'b'); ticken(b, 'me', 0.6, 0.42, [3.1, 3.65, 4.1]);
      b.kartoffel(4.5, 'pass', 'c', 0.38, 'me'); ticken(b, 'c', 0.34, 0.03, [4.9, 5.25, 5.55, 5.8, 6, 6.17, 6.3, 6.42, 6.54, 6.66]);
      platzen(b, 6.8, 'c'); return 8.6;
    } },
    { info: 'zu lange behalten', szene: (b) => {
      b.ort('b', 2, -2); b.kartoffel(0, 'pass', 'me', 0.5, 'b'); ticken(b, 'me', 0.45, 0.03, [0.5, 0.95, 1.33, 1.66, 1.95, 2.2, 2.4, 2.57, 2.71, 2.84, 2.96, 3.08]);
      platzen(b, 3.2, 'me'); b.ruf(3.202, 'kill', { from: 'b', to: 'me', slot: 3 }); b.tun(3.21, () => { b.me.alive = false; });
      b.tun(5, () => { b.me.alive = true; }); b.ruf(5, 'spawn', () => ({ id: 'me', ...b.von(0, 0, 0) })); return 5.8;
    } },
  ] },
  { id: 'scheiben', name: 'Scheibenjagd', braucht: ['ar.shot', ...['hit', 'bull', 'air', 'split', 'next', 'gold', 'silber', 'bronze', 'record'].map((n) => 'target.' + n)], laeufe: [
    { info: 'fünf Treffer, Zwischenzeit', szene: (b) => { jagen(b, 1, 5, 0.85); return 5; } },
    ...[['gold', 'im Ziel: Gold und Bestzeit', true], ['silber', 'im Ziel: Silber', false], ['bronze', 'im Ziel: Bronze', false]].map(([medal, info, record]) => ({ info, szene: (b) => { const t = jagen(b, 18, 3, 0.7); b.scheibe(t + 0.004, 'done', 20, PLAETZE[2], { medal, record, time: 41 }); return t + 2.8; } })),
  ] },
  { id: 'kurs', name: 'Parcours', braucht: ['course.start', 'course.checkpoint', 'course.finish', 'course.record', 'course.slow', 'course.fall'], laeufe: [
    { info: 'los, Checkpoints, Bestzeit', szene: (b) => { b.kurs(0, 'start'); b.kurs(0.9, 'checkpoint'); b.kurs(1.6, 'checkpoint'); b.kurs(2.3, 'finish', { record: true }); return 3.8; } },
    { info: 'zu langsam, dann gestürzt', szene: (b) => { b.kurs(0, 'slow'); b.kurs(1.1, 'fall'); return 1.9; } },
  ] },
  { id: 'stempel', name: 'Stempel', info: 'am Ende der Führerschein', braucht: ['ui.stamp', 'deed', 'ui.license'], szene: (b) => { b.menue(0, 'license'); b.menue(0, 'stamp'); b.menue(0.4, 'stamp'); b.ruf(0.94, 'deed', { id: 'x' }); b.menue(0.95, 'stamp'); return 3.2; } },
  { id: 'blitzer', name: 'Blitzer', info: 'du rennst, er blitzt', braucht: ['radar', 'step.stone'], szene: (b) => { b.lauf(0, 15, 'stone'); b.ruf(0.55, 'radar', () => ({ id: 'me', v: 15, limit: 12.8, ...b.von(3, 3, -2) })); b.lauf(1.1, 0); return 1.7; } },
  { id: 'vogel', name: 'Möwe', info: 'abgeschossen, dann Rache', braucht: ['ar.shot', 'bird.hit', 'bird.flee', 'bird.drop', 'bird.splat'], szene: (b) => { b.schuss(0, 0, null, 30); b.vogel(0.04, 'hit', 3, 8, -10); flieg(b, 0.2); b.vogel(1.5, 'drop', 0, 9, -1); b.vogel(2.3, 'splat', 0, 1.8, 0); return 3; } },
];

// Was im Hafen an seinem Ort wohnt (HAFEN in sound/places.js), hier zwei Schritte vor mir. wo = von mir aus, die Ohren sind auf 1,62 m. Ohne sec ist es eine Schleife und läuft, bis man nochmal tippt
const kai = (id, name, info, klang, wo, sec = 0) => ({ id: 'kai.' + id, name, info, farbe: ['#8f5c2e'], braucht: [klang], ...(sec ? { szene: (b) => { b.da(0, klang, wo); return sec; } } : { schleife: klang, wo }) });
const KAI = [
  kai('kneipe', 'Kneipe', 'Zum letzten Hops', 'amb.party', [2.2, 1.1, -2.6]),
  kai('kapitaen', 'Kapitän', 'schläft, und wie', 'amb.snore', [-1.4, 1.5, -2]),
  kai('diesel', 'Schiffsdiesel', 'tuckert vor sich hin', 'amb.diesel', [2.5, 5, -4]),
  kai('wellen', 'Wellen', 'klatschen an den Steg', 'amb.lap', [-1, 0, -2]),
  kai('fliegen', 'Fliegen', 'riechen Fisch', 'amb.flies', [0.6, 1.3, -1.2]),
  kai('klo', 'Klo', 'besetzt', 'amb.loo', [1.6, 1.5, -1.9], 4),
  kai('katze', 'Bürokatze', 'will rein', 'amb.cat', [-1.5, 2.6, -2.2], 1.7),
  kai('robbe', 'Robbe', 'öng, öng', 'amb.seal', [2, 0.2, -3], 1.4),
];

// Die Karten: id wie map.id, schleife = Name laut Vertrag, falls die Karte in places.js noch fehlt, farbe = Container und Schrift
export const ORTE = [
  { id: 'kranplatz', name: 'Hafen', schleife: 'amb.harbour', farbe: ['#1767ae'] }, { id: 'nacht', name: 'Hafen bei Nacht', schleife: 'amb.dock', farbe: ['#22305c'] },
  { id: 'freibad', name: 'Freibad', schleife: 'amb.pool', farbe: ['#147d9e'] }, { id: 'bahnhof', name: 'Bahnhof', schleife: 'amb.station', farbe: ['#8a4b34'] },
  { id: 'nachtschicht', name: 'Nachtschicht', schleife: 'amb.night', farbe: ['#3a2f52'] }, { id: 'kinderzimmer', name: 'Kinderzimmer', schleife: 'amb.nursery', farbe: ['#c9426c'] },
  { id: 'neonwelle', name: 'Neonwelle', schleife: 'amb.beach', farbe: ['#a8259b'] }, { id: 'gipfel', name: 'Gipfelstation', schleife: 'amb.peak', farbe: ['#e3edf4', '#1d4f86'] },
  { id: 'tempel', name: 'Tempelschlucht', schleife: 'amb.gorge', farbe: ['#c79a54', '#1a1f24'] }, { id: 'wolkenlauf', name: 'Wolkenlauf', schleife: 'amb.clouds', farbe: ['#8fc7ea', '#12344f'] },
];

export const GRUPPEN = [
  ...WAFFEN.map((tafeln, slot) => ({ id: WEAPONS[slot].id, name: WEAPONS[slot].name, slot, tafeln })),
  { id: 'treffer', name: 'Treffer', tafeln: TREFFER }, { id: 'movement', name: 'Movement', tafeln: MOVEMENT }, { id: 'krach', name: 'Krach', tafeln: KRACH }, { id: 'spielarten', name: 'Spielarten', tafeln: SPIELARTEN },
  { id: 'kai', name: 'Am Kai', info: 'Lauter als im Spiel. Mit Ring läuft es, bis du nochmal tippst.', tafeln: KAI },
];

/* ------------------------------------------------------------------ Gefecht */
// Zehn Sekunden mit allem auf einmal. Der Text sagt, was man gerade hört
export const GEFECHT = { id: 'gefecht', name: 'Zehn Sekunden Gefecht', braucht: ['ar.shot', 'shotgun.shot', 'sniper.shot', 'boom', 'hit.body', 'hit.kill', 'step.stone', 'step.metal', 'hurt'], szene: (b) => {
  b.ort('b', 7, 2, true); b.ort('c', -10, -15); b.ort('d', 14, -46); // b rennt auf Blech neben mir her, d steht mit dem Raketenwerfer weit hinten
  b.lauf(0, 9.6, 'stone');
  b.text(0, 'Rakete auf dich');
  for (let i = 0; i < 9; i++) b.gegner(i * AR.rate, 0, 'c', i % 3 === 1 ? -0.7 : 0);
  b.autsch(0.6);
  b.text(1, 'Du hältst drauf');
  for (let i = 0; i < 18; i++) { const t = 1 + i * AR.rate; if (i === 17) b.kill(t); else if (i % 3 === 2) b.treffer(t, 0, { head: i === 11 }); else b.schuss(t, 0, i % 2 ? 'metal' : 'stone', 13); }
  b.text(2.7, 'Perfekte Hops, er schießt mit dem Kutter');
  b.sprung(2.7, 11); b.hop(3.32, 1, 12); b.hop(3.94, 2, 13); b.gegner(3.1, 1, 'b', 0.8);
  b.ziehen(3.35, 1); b.kill(4.05, 1, 2);
  b.text(4.3, 'Doppelkill, dann kommt eine Rakete');
  b.landen(4.56, 9.6); b.rakete(4.2, 'd', 0, 4.5); b.autsch(5.27, 30);
  b.text(5.5, 'Greifhaken'); b.luft(5.5, 5, 12); b.move(5.5, 'hook', () => b.von(-4, 13, -20)); b.zustand(5.52, { hook: {}, vy: 7 }); for (let i = 1; i < 6; i++) b.zustand(5.52 + i * 0.14, { vz: -12 - i * 2.2 });
  b.ziehen(5.75, 2); b.move(6.3, 'unhook'); b.luft(6.3, 4, 23);
  b.text(6.4, 'Lotse, Kopftreffer, Dreifachkill'); b.zielen(6.3); b.kill(6.75, 2, 3, true);
  b.ruf(7.35, 'szene', { spruch: 'sag.dreierpack' });
  b.landen(7.3, 16, 12, 'metal'); b.zustand(7.32, { sliding: true, vz: -17, h: 1 }); b.move(7.32, 'slide', 3.6);
  b.text(7.5, 'Slide, Nachladen, das Paket tickt'); b.ziehen(7.5, 0); b.nachladen(7.85, 0);
  for (let i = 0; i < 6; i++) b.paket(6 + i * 0.6, 'tick', 'b', i > 3 ? 4 : 9, 7, 1, 2);
  b.zustand(8.4, { h: 1.8 }); b.sprung(8.4, 15); b.gegner(8.6, 2, 'c', 0.6); b.landen(9.05, 9.6, 8.7, 'stone');
  b.text(8.9, 'Zum Schluss noch eine Rakete'); b.ziehen(8.9, 3); b.rakete(9.3, 'me', 20); b.schwung(9.95, 4);
  b.lauf(10, 0); return 11;
} };
