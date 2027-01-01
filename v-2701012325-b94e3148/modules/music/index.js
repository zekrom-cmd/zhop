// Musik für Hops Arena. Alles ist gerechnet, nichts wird geladen: worker.js macht aus Rezepten fertige Clips, hier werden sie im Takt gestartet.
// Je mehr Schwung ich habe, desto mehr Spuren laufen und desto weiter geht die Containertür auf (Tiefpass). Beim Tod fällt alles weich auf den Grundbeat zurück.
//
// createMusic({ sound, bus, settings, G }) -> { update(dt, d), setScene(name), dispose(), title }
//   sound     modules/weapons/sound: context (AudioContext oder null), music (Eingang für Musik), voices (für die Durchsage, darf fehlen)
//   bus       js/bus.js. Gehört werden match, shot, boom, hit, hurt, kill
//   settings  music 0..1, 0 = aus. Wird jedes Bild gelesen, ein Regler wirkt also sofort
//   G         das Spiel oder () => Spiel, nur als Reserve, falls update() kein d bekommt
//   setScene  'menu' | 'match' | 'pause' | 'replay' | 'podium'
//   update    jedes Bild, in jeder Szene. d = { me, fighters, left }: ich, alle sichtbaren Kämpfer (in der Wiederholung die der Wiederholung), Restzeit in s
// Ohne Web Audio, ohne Arbeiter oder ohne Klick tut alles einfach nichts. Nichts hier wirft Fehler nach außen.
import { BAR, BEAT, STEP, SLOT, SLOTS, PARTS, ORDER, STEMS, DOOR, TOP, slot } from './score.js';
import { LEVELS } from '../../js/flow.js';

const clamp = (x, a, b) => (x > a ? (x < b ? x : b) : a), db = (x) => 10 ** (x / 20);
const AHEAD = SLOT;      // so weit im Voraus ist alles gebucht. Hängt das Bild kurz, spielt die Musik trotzdem weiter
const LOUD = 0.5;        // Pegel bei Regler 0,5. Ganz aufgedreht sind es 6 dB mehr, darüber stieße sie an die Begrenzung des Spiels
const GAP = [0, 6, 10, 14, 15]; // so viele dB macht die Musik je Stufe um 800 Hz Platz, wenn jemand in der Nähe läuft. Gemessen mit tools/audible.mjs
const OPEN = 20000;
const SCENE = { menu: 1.1, match: 1, pause: 0.45, replay: 1.05, podium: 1 };
const NEXT = { kai: 'kai', tusch: 'ehre', ehre: 'ehre', lauer: 'lauer', rollen: 'lied', lied: 'rollen' };
const TITLES = { kai: 'Feierabend am Kai', rollen: 'Nachtschicht am Kran', lied: 'Möwe mit Vorfahrt', tusch: 'Tusch', ehre: 'Schunkeln nach Vorschrift', lauer: 'Spannungsmusik, klein' };

export function createMusic({ sound, bus, settings = {}, G = null, rnd = Math.random, worker = null } = {}) {
  const bank = new Map(), wait = new Set(), off = [];
  let ctx = null, N = null, deck = null, old = [], calls = [], scene = 'menu', gone = false, crew = null, due = true, silent = false; // due: es kommen noch Clips
  let fresh = false, alive = true, level = 0, door = 0, floorTill = 0, rush = false, lastDrop = -99, dead = 0, endT = -99, lag = 0, tapeT = 0, tap = 0, then = 0, speed = 1, near = 0, talk = false, slotN = 0;
  const told = {}; // wann welcher Einwurf zuletzt kam

  /* ----------------------------------------------------------- Clips rechnen */
  function hire(blob = false) {
    if (gone) return;
    let ok = false, late = 0, w = null;
    const fail = () => { clearTimeout(late); if (ok || gone) return; ok = true; w?.terminate?.(); if (!blob && !worker) hire(true); else { due = false; if (deck) deck.late = []; console.info('Musik bleibt aus: kein Arbeiter erlaubt.'); } };
    try {
      const url = new URL('./worker.js', import.meta.url);
      w = worker ? worker() : new Worker(blob ? URL.createObjectURL(new Blob([`import ${JSON.stringify(url.href)};`], { type: 'text/javascript' })) : url, { type: 'module' });
      w.onmessage = ({ data }) => {
        if (gone) return;
        if (data.list) { ok = true; clearTimeout(late); crew = w; for (const n of data.list) wait.add(n); w.postMessage({ want: data.list }); if (deck) hurry(deck.late.map(([e]) => e)); return; }
        wait.delete(data.name);
        if (data.ch) { bank.set(data.name, pack(data)); arrive(data.name); }
        if (!wait.size) { w.terminate?.(); crew = null; due = false; }
      };
      w.onerror = (e) => { e.preventDefault?.(); if (ok) console.warn('Musik:', e.message); fail(); };
      late = setTimeout(fail, 15000);
    } catch { fail(); }
  }
  // Was im nächsten Fach fehlt, kommt als Nächstes dran, in der Reihenfolge der Spuren: Trommeln und Bass zuerst
  const hurry = (list) => { const now = [...new Set(list.map((e) => e.name))].filter((n) => wait.has(n)); if (now.length) crew?.postMessage({ now }); };
  // Gleich in den Puffer kopieren, wenn der Clip ankommt. So kostet das Abspielen im Spiel nichts mehr
  function pack({ ch, rate }) {
    const o = { length: ch[0].length, numberOfChannels: ch.length, sampleRate: rate };
    const b = globalThis.AudioBuffer ? new AudioBuffer(o) : ctx?.createBuffer(o.numberOfChannels, o.length, rate);
    if (!b) return { ch, rate }; // sehr alter Browser: warten, bis es den AudioContext gibt
    ch.forEach((c, i) => b.copyToChannel(c, i));
    return b;
  }

  /* ------------------------------------------------------------------ Kette */
  // Spur -> Gruppe -> (Platz für Schritte) -> Containertür -> Vorhang (Pause) -> Band (Zeitlupe) -> Wegducken -> Szene -> Regler -> sound.music
  const amp = (v, to) => { const g = ctx.createGain(); g.gain.value = v; if (to) g.connect(to); return g; };
  const two = (n) => { n.channelCount = 2; n.channelCountMode = 'explicit'; return n; }; // immer stereo. Wechselt die Zahl der Kanäle, vergessen Filter und Band in Chrome ihren Inhalt, und es knackst
  const low = (hz, to, q = 0) => { const f = two(ctx.createBiquadFilter()); f.type = 'lowpass'; f.frequency.value = Math.min(hz, ctx.sampleRate * 0.49); f.Q.value = q; f.connect(to); return f; };
  const to = (param, v, t, soft) => param.setTargetAtTime(v, Math.max(t, ctx.currentTime), soft);
  function build() {
    // Ein neuer Kontext zählt wieder ab null und seine Regler stehen auf Anfang. Alte Uhrzeiten würden sonst minutenlang alles sperren
    deck = null; old = []; calls = []; lastDrop = endT = -99; rift = -1; floorTill = hold = depth = lag = tapeT = tap = near = doorHz = 0; talk = false; for (const k in told) delete told[k];
    N = { vol: amp(0, sound.music) };
    N.scene = amp(SCENE[scene], N.vol); N.duck = amp(1, N.scene);
    N.taps = [0, 1].map((i) => { const g = amp(i ? 0 : 1, N.duck), d = two(ctx.createDelay(BAR * 1.5)); d.delayTime.value = 0; d.connect(g); return { d, g }; });
    N.veil = low(OPEN, N.taps[0].d, -3); N.veil.connect(N.taps[1].d);
    N.fx = amp(1, N.veil);
    N.door2 = low(OPEN, N.veil, 2.3); N.door = low(OPEN, N.door2, -5.3); // zwei hintereinander: 24 dB je Oktave ohne Buckel
    N.space = two(ctx.createBiquadFilter()); N.space.type = 'peaking'; N.space.frequency.value = 800; N.space.Q.value = 0.5; N.space.connect(N.door);
    N.drums = amp(1, N.space); N.keys = amp(1, N.space); N.bass = amp(1, N.space); N.air = amp(1, N.veil); // air: steht draußen vor der Tür
  }

  /* --------------------------------------------------------------- Abspielen */
  function start(b, t, gain, dest, { offset = 0, rate = 1, pan = 0 } = {}) {
    const now = ctx.currentTime, s = ctx.createBufferSource(), g = ctx.createGain();
    if (t < now + 0.003) { offset += now + 0.003 - t; t = now + 0.003; }
    if (offset * rate >= b.duration - 0.01) return null;
    s.buffer = b; s.playbackRate.value = rate; s.connect(g);
    if (offset > 0.002) { g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + 0.02); } else g.gain.value = gain; // mitten hinein nur mit weichem Einstieg
    let end = g;
    if (pan && ctx.createStereoPanner) { end = ctx.createStereoPanner(); end.pan.value = clamp(pan, -1, 1); g.connect(end); }
    end.connect(dest);
    s.start(t, offset * rate);
    const v = { s, t0: t, t1: t + (b.duration - offset * rate) / rate, free() { if (v.off) return; v.off = true; s.onended = null; s.stop(); s.disconnect(); g.disconnect(); if (end !== g) end.disconnect(); } };
    s.onended = v.free;
    return v;
  }
  // Ein Einwurf außerhalb der Spuren. Fehlt der Clip noch, passiert nichts
  const shout = (name, t, gain = 1, o) => { const b = bank.get(name), v = b && start(b, t, gain, N.fx, o); if (v) { calls = calls.filter((c) => !c.off); calls.push(v); } };
  // Einwürfe gehören zu ihrer Szene, auch die schon gebuchten. Sonst rumst der Auftakt noch im Menü
  function hush(soft = 0.08) {
    old.push({ live: calls, stems: {}, lanes: { fx: N.fx }, out: Infinity }); calls = [];
    fade(old.at(-1), ctx.currentTime, soft); N.fx = amp(1, N.veil);
  }
  const often = (key, sec) => { const t = ctx.currentTime; if (t - (told[key] ?? -1e3) < sec) return false; told[key] = t; return true; };

  // Ein Deck spielt einen Teil nach dem anderen. Beim Wechsel mittendrin übernimmt ein neues Deck, das alte wird ausgeblendet.
  function newDeck(part, t, soft = 0) {
    const stems = {}, lanes = {}; // eigene Ausgänge, denn die Gruppen dahinter teilen sich alle Decks
    for (const k of ['drums', 'bass', 'keys', 'air']) { lanes[k] = amp(soft ? 0 : 1, N[k]); if (soft) lanes[k].gain.setTargetAtTime(1, t, soft); }
    for (const [k, s] of Object.entries(STEMS)) stems[k] = amp(s.db ? 0 : 1, lanes[s.bus]);
    return { part, i: 0, t0: t, next: t, out: Infinity, stems, lanes, live: [], late: [], long: new Map(), level: -1 };
  }
  // Blendet ein Deck ab t aus. Was erst danach käme, fällt weg
  function fade(D, t, soft) {
    if (D.out <= t) return; // geht schon früher
    D.out = t; D.end = t + soft * 6 + 0.2;
    for (const k in D.lanes) { const g = D.lanes[k].gain; g.cancelScheduledValues(ctx.currentTime); g.setTargetAtTime(0, t, soft); }
    for (const v of D.live) if (!v.off) { if (v.t0 >= t - 0.001) v.free(); else if (v.t1 > D.end) v.s.stop(D.end); }
    if (D.late) D.late = [];
  }
  // out = ab wann das alte Deck leiser wird. Auch ältere Decks, die noch auf ihren Wechsel warten, müssen dann gehen
  function jump(part, t, { soft = 0, end = 0.02, out = t } = {}) {
    if (deck) { book(); old.push(deck); } // nach einem Hänger ist das alte Deck leer, es muss aber noch bis zum Wechsel spielen
    for (const D of old) fade(D, out, end);
    deck = newDeck(part, t, soft); slotN = 0;
    mixdown(t, true);
    book();
  }
  function stopAll(soft = 0.15) {
    if (deck) old.push(deck);
    deck = null; hush(soft);
    for (const D of old) fade(D, ctx.currentTime, soft);
  }
  function clean(t) {
    old = old.filter((D) => { if (t < D.end + 0.2) return true; for (const v of D.live) v.free(); for (const o of [D.stems, D.lanes]) for (const k in o) o[k].disconnect(); return false; });
  }
  // Bucht Fächer, bis genug Vorrat da ist. War das Bild lange weg, steigt sie im laufenden Fach wieder ein.
  function book() {
    const D = deck, now = ctx.currentTime;
    while (D.next < now + AHEAD) {
      const len = PARTS[D.part].chords.length;
      if (D.i >= len) { D.part = NEXT[D.part]; D.i = 0; }
      D.live = D.live.filter((v) => !v.off); D.late = D.late.filter(([, t]) => t + SLOT > now);
      if (D.next + SLOT > now) { const all = slot(D.part, D.i, slotN, rnd); hurry(all); for (const e of all) place(D, e, D.next); }
      D.next += SLOT; D.i++; slotN++;
    }
  }
  function place(D, e, t) {
    const b = bank.get(e.name), at = t + e.t;
    if (!b) { if (e.clip && due) D.late.push([e, t]); return; }
    // Lange Clips (Melodie über zwei Fächer) laufen schon, dann nicht noch einmal starten
    if (e.clip && e.t < 0) { const run = D.long.get(e.stem); if (run && !run.off && Math.abs(run.at - at) < 0.05) return; }
    const v = start(b, at, e.gain ?? 1, D.stems[e.stem], { pan: e.pan, rate: e.rate });
    if (!v) return;
    v.at = at; D.live.push(v);
    if (e.clip && b.duration > SLOT * 1.5) D.long.set(e.stem, v);
  }
  // Ein Clip ist fertig gerechnet: Wer schon auf ihn wartet, steigt mittendrin ein
  function arrive(name) {
    if (!ctx || !deck) return;
    const D = deck, now = ctx.currentTime;
    D.late = D.late.filter(([e, t]) => { if (e.name !== name) return t + SLOT > now; if (t + SLOT > now + 0.1) place(D, e, t); return false; });
  }
  // Nächster Schlag, halbe Takt oder Takt ab jetzt
  const grid = (unit, gap = 0.02) => { const t = ctx.currentTime + gap; return deck ? deck.t0 + Math.ceil((t - deck.t0) / unit) * unit : t; };

  /* ------------------------------------------------------------------ Regie */
  // Lautstärke der Spuren zur Stufe. Dazu geht es auf den Schlag, herunter weich.
  function mixdown(t, hard = false, D = deck) {
    if (!D || D.level === level) return;
    const up = level > D.level;
    for (const k in D.stems) {
      const s = STEMS[k]; if (!s.db) continue;
      const was = D.level < 0 ? null : s.db[D.level], is = s.db[level], g = D.stems[k].gain;
      if (!hard && was === is) continue;
      g.cancelScheduledValues(t); g.setTargetAtTime(is === null ? 0 : db(is), t, hard || (up && is !== null) ? 0.012 : dead ? 0.12 : 0.2);
    }
    D.level = level;
  }
  function setLevel(want) {
    if (want === level) return;
    const up = want > level, was = level, t = grid(up ? BEAT : BAR); // hinauf auf den nächsten Schlag, hinunter erst am Taktende, so klingt es nach Absicht
    level = want;
    if (up && want === TOP && deck.part in { rollen: 1, lied: 1 } && t - lastDrop > 24 && !(deck.part === 'lied' && deck.i <= 5)) return drop('lied', grid(BAR, 0.32));
    mixdown(t);
    if (up && scene === 'match' && ctx.currentTime > floorTill) {
      const [name, gain, clash] = [null, ['tuer.' + (rnd() < 0.5 ? 0 : 1), 0.9], ['juchz', 0.9], ['moep', 1], [`hey.${Math.floor(rnd() * 4)}`, 1]][want] ?? [];
      if (name && !clash && often('stufe' + want, 14)) shout(name, t, gain);
    } else if (!up && was >= 3 && want < was && !dead && often('luft', 20)) shout('luft', t, 0.8);
  }
  // Neuer Teil mit Anlauf: Der Wirbel füllt genau die Zeit bis zum nächsten Takt
  function drop(part, t) {
    const now = ctx.currentTime; lastDrop = t;
    if (deck && t - now > 0.25) { shout('anlauf', t - BAR, 0.8, {}); mixdown(grid(STEP * 2)); }
    jump(part, t); shout(`wumms.${rnd() < 0.5 ? 0 : 1}`, t, 0.8); if (part === 'lied') shout(`hey.${Math.floor(rnd() * 4)}`, t - 0.02, 0.9);
  }
  function begin() {
    const t = ctx.currentTime + 0.06;
    fresh = rush = false; dead = 0; alive = true; level = 2; lastDrop = t + SLOT; floorTill = t + SLOT * 3;
    hush();
    if (bank.has('auftakt')) { shout('auftakt', t, 0.9); jump('rollen', t + SLOT, { end: 0.12, out: t }); shout('wumms.0', t + SLOT, 0.85); }
    else jump('rollen', t, { end: 0.1, soft: 0.2 });
  }
  function enter(was) {
    const t = ctx.currentTime;
    if (scene !== 'replay') { speed = 1; rewind(); }
    if (scene === 'match' && (fresh || (was && was !== 'pause'))) begin();
    else if (scene === 'match' || scene === 'pause') { if (!deck) { level = 0; jump('rollen', t + 0.05, { soft: 0.4 }); } } // Regler gerade wieder an: ohne Auftakt mitten hinein
    else {
      level = dead = 0; alive = true; hush(); // sonst bleibt die Tür zu, wenn die Runde endet, während ich tot bin
      if (scene === 'menu') jump('kai', t + 0.05, { end: 0.25, soft: deck ? 0.3 : 0.8 });
      else if (scene === 'replay') jump('lauer', t + 0.05, { end: 0.03 });
      else jump('tusch', Math.max(t + 0.05, endT + 1.75), { end: 0.12 }); // erst den Schlusston des Spiels ausreden lassen
    }
    curtain(scene === 'pause' ? 0.12 : 0.08);
  }
  const curtain = (soft) => { const t = ctx.currentTime; to(N.scene.gain, SCENE[scene], t, soft); to(N.veil.frequency, scene === 'pause' ? 420 : Math.min(OPEN, ctx.sampleRate * 0.49), t, soft); };

  /* --------------------------------------------------------------- Zeitlupe */
  // Wie eine Bandmaschine, der man den Finger an die Spule hält: Die Verzögerung wächst, dadurch sinken Tempo und Tonhöhe zusammen.
  // Nach genau einem Takt springt sie unhörbar auf null zurück, denn dort steht dieselbe Stelle im Beat.
  function rewind(l = 0, at = ctx.currentTime) {
    if (!N || (!lag && !l)) return;
    const a = N.taps[tap], b = N.taps[tap ^= 1]; lag = l; tapeT = at;
    b.d.delayTime.cancelScheduledValues(ctx.currentTime); b.d.delayTime.setValueAtTime(l, at);
    for (const [q, v] of [[a, 0], [b, 1]]) { q.g.gain.cancelScheduledValues(at); q.g.gain.setTargetAtTime(v, at, 0.02); }
  }
  // Das Band fährt in geraden Rampen, die immer 50 ms voraus enden. So steht genau fest, wo es beim Umschalten ist, und der Takt stolpert nicht.
  // setTargetAtTime geht hier nicht: Chrome rechnet damit jeden Kanal einzeln weiter, ein Band in Stereo springt dann alle 3 ms und schnarrt.
  function tape(dt, fighters) {
    const t = ctx.currentTime, end = t + 0.05; let now = 0, k = 1;
    if (scene === 'replay') { for (const f of fighters ?? []) if (f.s?.time > now) now = f.s.time; k = (now - then) / dt; then = now; k = k > 0.05 && k < 1.5 ? Math.min(1, k) : speed; }
    speed += (k - speed) * (1 - Math.exp(-dt / 0.08));
    if (scene === 'replay') to(N.veil.frequency, clamp(OPEN * speed ** 2.2, 700, ctx.sampleRate * 0.49), t, 0.05);
    if (speed > 0.985) return;
    const p = N.taps[tap].d.delayTime, by = 1 - speed;
    if (tapeT < t) p.setValueAtTime(lag, t); // nach einer Lücke neu ansetzen, sonst fängt die Rampe in der Vergangenheit an
    p.linearRampToValueAtTime(lag += by * dt, tapeT = end);
    if (lag > BAR) { p.linearRampToValueAtTime(lag + by * 0.1, end + 0.1); rewind(lag - BAR, end); } // das alte Band läuft beim Überblenden weiter mit
  }

  /* -------------------------------------------------------------- Wegducken */
  // Spielklänge gehen vor: kurz leiser, sobald es knallt
  let hold = 0, depth = 0, rift = -1; // rift: bis dahin hält ein fremder Schuss die Lücke halb offen
  function duck(deep, sec, back) {
    if (!N || silent) return;
    const t = ctx.currentTime, g = N.duck.gain, rest = talk ? 0.42 : 1, less = t < hold && deep <= depth;
    if (less && t + sec <= hold) return; // ein größerer Knall läuft noch
    hold = t + sec; depth = deep;
    g.cancelScheduledValues(t); g.setTargetAtTime(rest * (1 - deep), t, less ? back : 0.008); g.setTargetAtTime(rest, hold, back);
  }
  const me = () => now.me, now = { me: null, fighters: [], left: Infinity };
  const dist = (p) => { const s = me()?.s; return s && p ? Math.hypot(p.x - s.x, (p.y ?? s.y) - s.y, p.z - s.z) : 99; };
  const on = (type, fn) => { const f = (e) => { if (!ctx || gone || !e) return; try { fn(e); } catch (x) { console.warn(`Musik bei ${type}:`, x?.message ?? x); } }, r = bus?.on?.(type, f); off.push(typeof r === 'function' ? r : () => bus?.off?.(type, f)); };
  const mine = (id) => id === (me()?.id ?? 'me');
  if (bus?.on) {
    const r = bus.on('match', (e) => { if (e?.phase === 'play') fresh = true; if (e?.phase === 'end' && ctx) { endT = ctx.currentTime; } });
    off.push(typeof r === 'function' ? r : () => {});
    on('shot', (e) => { if (scene === 'menu') return; if (mine(e.id)) duck(e.slot === 0 ? 0.3 : 0.5, 0.12, e.slot === 0 ? 0.12 : 0.22); else { const d = dist({ x: e.ox, y: e.oy, z: e.oz }); if (d < 30) duck(0.3 * (1 - d / 40), 0.12, 0.12); if (d < 45) rift = ctx.currentTime + d / 343 + 0.3; } }); // 0,12 s: länger als der Takt der Dauerfeuerwaffe, sonst pumpt es
    on('boom', (e) => { if (scene === 'menu' || !(e.r > 0 || e.id)) return; const d = dist(e); if (d < 26) duck(0.55 * (1 - d / 40), 0.2, 0.3); });
    on('hit', (e) => { if (mine(e.from)) duck(0.25, 0.05, 0.12); });
    on('hurt', (e) => { if (mine(e.to)) duck(0.35, 0.15, 0.25); });
    on('kill', (e) => { if (mine(e.from) || mine(e.to)) duck(0.45, 0.3, 0.35); });
  }

  /* ------------------------------------------------------------- jedes Bild */
  function step(dt, d) {
    const g = typeof G === 'function' ? G() : G;
    now.me = d?.me !== undefined ? d.me : g?.byId?.get?.('me') ?? null;
    now.fighters = d?.fighters ?? g?.fighters ?? []; now.left = d?.left ?? g?.match?.left ?? Infinity;
    const c = sound?.context, v = clamp(settings.music ?? 0.5, 0, 1);
    if (!c || !sound.music || c.state === 'closed') return;
    if (c !== ctx) { ctx = c; for (const [k, b] of bank) if (b.ch) bank.set(k, pack(b)); build(); silent = true; }
    const t = ctx.currentTime;
    // Regler auf null: alles anhalten, das spart auch Rechenzeit
    if (!v) { if (!silent) { silent = true; to(N.vol.gain, 0, t, 0.05); stopAll(); } clean(t); return; }
    if (silent) { silent = false; now.vol = -1; if (scene === 'pause') fresh = false; enter(null); }
    if (v !== now.vol) { now.vol = v; to(N.vol.gain, LOUD * (v / 0.5) ** (v > 0.5 ? 1 : 2), t, 0.06); }
    if (scene === 'match' && fresh) begin(); // online beginnt die nächste Runde, ohne dass die Szene wechselt
    if (scene === 'match') play(dt, t);
    else if (scene === 'pause') { /* läuft hinter dem Vorhang weiter */ }
    openDoor(scene === 'match' || scene === 'pause' ? door : TOP, t);
    tape(dt, now.fighters);
    const said = !!sound.voices?.some?.((q) => q.kind?.bus === 'ansage');
    if (said !== talk) { talk = said; hold = 0; N.duck.gain.cancelScheduledValues(t); to(N.duck.gain, talk ? 0.42 : 1, t, talk ? 0.06 : 0.25); }
    if (deck) book();
    clean(t);
  }
  let doorHz = 0;
  function openDoor(x, t) {
    const i = Math.min(TOP - 1, Math.floor(x)), hz = Math.min(ctx.sampleRate * 0.49, dead ? 480 : DOOR[i] * (DOOR[i + 1] / DOOR[i]) ** (x - i));
    if (Math.abs(hz / doorHz - 1) < 0.015) return;
    const soft = dead ? 0.18 : hz > doorHz ? 0.1 : 0.35; doorHz = hz;
    to(N.door.frequency, hz, t, soft); to(N.door2.frequency, hz, t, soft);
  }
  function play(dt, t) {
    const m = me(), F = m?.flow, lives = m ? m.alive !== false : true, left = now.left;
    // Tod: alles fällt zurück, dumpf, bis ich wieder stehe. Auch ein angekündigter Teil und das Deck, das noch bis dahin spielt. Nur der Auftakt redet aus, sonst wäre es still
    if (alive && !lives) { alive = false; dead = 1; if (t > floorTill - SLOT * 2) hush(); if (often('aus', 1.5)) shout('aus', t + 0.02, 0.75); level = 0; for (const D of old) mixdown(t, false, D); mixdown(t); if (rnd() < 0.18 && often('laugh', 45)) shout(`laugh.${rnd() < 0.5 ? 0 : 1}`, t + 1.1, 0.5, { pan: 0.4 }); }
    else if (!alive && lives) { alive = true; dead = 0; doorHz = 0; }
    if (left < 30 && left > 0 && !rush) { rush = true; shout('glasen', grid(BEAT), 0.7); }
    if (rush && left > 31) rush = false;
    const base = t < floorTill ? 2 : rush ? 2 : 0, L = dead ? 0 : Math.max(base, Math.min(TOP, F?.level ?? 0));
    setLevel(L);
    // Die Tür folgt dem Schwung stufenlos, damit man jeden Trick schon hört, bevor die nächste Stufe da ist
    const at = (i) => LEVELS[i]?.at ?? 1, own = F ? Math.min(TOP, F.level ?? 0) : 0, frac = F && own < TOP ? clamp((F.v - at(own)) / (at(own + 1) - at(own) || 1), 0, 1) : 0;
    door += (Math.max(L, base, dead ? 0 : Math.min(TOP, own + frac * 0.7)) - door) * (1 - Math.exp(-dt / 0.12));
    if (!deck || deck.level !== level) mixdown(t);
    // Läuft jemand in der Nähe, macht die Musik Platz, wo seine Schritte liegen: bis 12 m ganz, ab 22 m nicht mehr. Wen ich vor mir habe, den sehe ich, da reicht weniger.
    let k = t < rift ? 0.5 : 0;
    if (m?.s && lives) for (const f of now.fighters) {
      if (f === m || f.id === m.id || !f.alive || !f.s?.ground || Math.hypot(f.s.vx, f.s.vz) < 2) continue;
      const x = f.s.x - m.s.x, z = f.s.z - m.s.z, far = Math.hypot(x, (f.s.y - m.s.y) * 1.5, z), front = -(x * Math.sin(m.yaw) + z * Math.cos(m.yaw)) / (Math.hypot(x, z) || 1);
      k = Math.max(k, clamp((22 - far) / 10, 0, 1) * (front > 0.3 ? 1 - 0.55 * clamp((front - 0.3) / 0.5, 0, 1) : 1));
    }
    k *= lives && level ? GAP[level] + 6 * clamp(now.vol * 2 - 1, 0, 1) : 0; // wer die Musik lauter dreht, braucht eine tiefere Lücke
    if (Math.abs(k - near) > 0.6 || (!k && near)) { const soft = k > near ? 0.04 : 0.4; near = k; to(N.space.gain, -k, t, soft); }
  }

  let slips = 0;
  const music = {
    update(dt, d) { if (gone || slips > 5) return; try { step(Math.max(1e-4, dt || 0), d); } catch (e) { console.warn('Musik:', e?.message ?? e); if (++slips > 5) { console.warn('Musik ist aus.'); try { stopAll(0.05); } catch { /* egal */ } } } },
    setScene(name) {
      if (gone || !(name in SCENE) || name === scene) return;
      const was = scene; scene = name; near = 0; doorHz = 0;
      if (!ctx || silent || slips > 5) return;
      try { to(N.space.gain, 0, ctx.currentTime, 0.2); enter(was); } catch (e) { console.warn('Musik:', e?.message ?? e); }
    },
    dispose() {
      if (gone) return; gone = true;
      for (const f of off) f();
      crew?.terminate?.(); crew = null;
      if (N) { const v = N.vol; try { stopAll(0.02); v.gain.setTargetAtTime(0, ctx.currentTime, 0.02); setTimeout(() => v.disconnect(), 200); } catch { v.disconnect(); } }
      bank.clear(); wait.clear();
    },
    // Was gerade läuft, zum Anzeigen
    get title() { return deck && !silent ? TITLES[deck.part] ?? '' : ''; },
    get state() { return { scene, level, part: deck?.part ?? null, slot: deck?.i ?? 0, ready: bank.size, open: wait.size, lag, speed, dead: !!dead, door }; },
    bank,
  };
  hire();
  return music;
}
