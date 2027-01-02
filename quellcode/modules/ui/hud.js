// Anzeige im Spiel. Liest nur, ändert nichts am Spiel, und schreibt nur dann ins Bild, wenn sich ein Wert geändert hat.
import { M } from '../../js/move.js';
import { RULES, TAGS } from '../../js/game.js';
import { LEVELS } from '../../js/flow.js';
import { h, text, on, css, fit, num, times, clock, lap } from './dom.js';
import { ICONS, gun } from './icons.js';
import { label, capOf } from './keys.js';
import { PAD, padCap } from '../../js/pad.js';
import { createAim } from './aim.js';
import { createGoal } from './goal.js';

const MULTI = ['', '', 'Doppelkill', 'Dreifachkill', 'Vierfachkill', 'Fünffachkill'];
// Die Schwellen der Schwung-Stufen als Striche im Goldbalken
export const ticks = () => LEVELS.filter((l) => l.at > 0 && l.at < 0.9).map((l) => { const u = h('u'); u.style.left = `${l.at * 100}%`; return u; });
export const byRank = (a, b) => b.score - a.score || b.kills - a.kills || a.deaths - b.deaths;
export const kmh = (v) => Math.round(v * 3.6);

export function createHud(cx) {
  const { bus, settings, weapons } = cx, el = h('div', 'hu-layer hu-game');
  const put = (cls, ...kids) => { const e = h('div', cls, ...kids); el.append(e); return e; };

  /* ---------------------------------------------------------- Aufbau */
  const rim = put('hu-rand'), pulse = put('hu-rand puls');
  const marks = Array.from({ length: 5 }, () => {
    const e = put('hu-richtung');
    e.innerHTML = '<svg viewBox="-100 -190 200 60" fill="#ff4a2b" stroke="#1a2229" stroke-width="6" paint-order="stroke"><path d="M-67-150.700A165 165 0 0 1-14-164.400L0-184 14-164.400A165 165 0 0 1 67-150.700L62-139.800A153 153 0 0 0-62-139.800z"/></svg>';
    return Object.assign(e, { left: 0, x: 0, z: 0 });
  });
  const cross = h('canvas', 'hu-aim'); el.append(cross);
  const aim = createAim(cross);
  const floats = Array.from({ length: 10 }, () => Object.assign(put('hu-dmg hu-z'), { t: 9, sum: 0, id: null }));

  const hpNum = h('b', '', '100'), hpMore = h('em', 'hu-heil'), hpGone = h('i', 'weg'), hpNow = h('i', 'da');
  const hp = put('hu-hp', h('div', 'hu-z', ICONS.aid(), hpNum, hpMore), h('div', 'hu-bar', hpGone, hpNow));

  const gunName = h('div', 'hu-k'), ammoNow = h('b'), ammoMax = h('span'), ammoRow = h('div', 'hu-z', ammoNow, ammoMax);
  const slots = weapons.map((w, i) => h('div', 'hu-slot', h('em', '', String(i + 1)), gun(i)));
  const ammo = put('hu-ammo', gunName, ammoRow, h('div', 'hu-slots', slots));

  const chain = h('div', 'hu-kette hu-z'), speedNum = h('b', '', '0'), gainNum = h('b'), gain = h('span', 'hu-plus hu-k', 'Hop ', gainNum);
  const trail = h('div', 'hu-spur', Array.from({ length: 8 }, () => h('i')));
  const flowBar = h('i'), flowName = h('span'), flowMul = h('span'), flowGold = h('div', 'hu-gold', flowBar), flow = h('div', 'hu-schwung', flowGold, h('div', 'hu-k', flowName, flowMul));
  put('hu-tempo', h('div', 'hu-z hu-zahlen', chain, trail, speedNum, h('span', 'hu-kmh hu-k', 'km/h'), gain), flow);
  flowGold.append(...ticks());

  const timeNum = h('div', 'hu-z'), timeSub = h('div', 'hu-k'), goal = createGoal(cx), timer = put('hu-zeit', timeNum, goal.line, timeSub);
  const rows = Array.from({ length: 4 }, () => {
    const p = h('b'), n = h('span'), s = h('b'), e = h('div', 'hu-platz', p, n, s);
    return Object.assign(e, { p, n, s });
  });
  const netLine = h('div', 'hu-netz hu-k'), ranks = put('hu-rang', rows, netLine);
  const feed = put('hu-feed');
  goal.under(timer, ranks, feed);

  const bigLine = h('div', 'hu-z'), pointLine = h('div', 'hu-k'), tagLine = h('div', 'hu-k zusatz'), win = put('hu-erfolg', bigLine, pointLine, tagLine);
  const hintLine = h('span'), haltBar = h('i'), halt = h('div', 'hu-halt', haltBar), hint = put('hu-nach hu-k', hintLine, halt);
  el.append(goal.mark);
  if (cx.stamps) el.append(cx.stamps.note);

  /* ------------------------------------------------------- Zustand */
  let level = -1, me = null, now = 0, W = 1600, H = 900, full = 1, barred = false, solo = false;
  let tight = false, sec = 0, noteT = 0, killT = -9, killLine = '', mineT = -9, lapped = false, first = false, flash = 0, hpWas = 0, moreT = 0, gainT = 0, winT = 0, rankT = 0, speedT = 0, multi = 0, multiAt = -9, count = 99, cam = null, bars = [], barsAt = 0;
  let held = 0, hintT = 0, wet = false, asks = false; // R im Parcours: so weit gehalten, Rest vom Satz nach einem Sturz, gerade wirklich gestürzt, Satz oder Balken steht da
  let goalT = 0, hunted = false, mapWas = null, school = false; // die Fahrschule hat Tafel und Balken des Fahrlehrers
  let there = false, lineT = 0, fresh = false, over = false, spot = { top: 0, room: 0, e: 1 }; // im Ziel, Rest der Duell-Zeile, Meldung noch nicht vermessen, liegt sie auf dem Fadenkreuz, ihr Platz
  const live = (d) => d && !d.replay;
  // Die Taste fürs Nachladen, leer ohne Belegung. hold: nur eine, die man halten kann, das Mausrad kennt kein Loslassen.
  const key = (hold) => (PAD.on ? padCap('reload') : label((settings.keys?.reload ?? ['KeyR']).find((c) => !hold || !c.startsWith('Wheel')), true));

  const shot = { x: 0, y: 0 };
  function project(x, y, z) {
    const v = cam.matrixWorldInverse.elements, p = cam.projectionMatrix.elements;
    const X = v[0] * x + v[4] * y + v[8] * z + v[12], Y = v[1] * x + v[5] * y + v[9] * z + v[13], Z = v[2] * x + v[6] * y + v[10] * z + v[14];
    const w = p[3] * X + p[7] * Y + p[11] * Z + p[15];
    if (w < 0.05) return null;
    shot.x = ((p[0] * X + p[4] * Y + p[8] * Z + p[12]) / w * 0.5 + 0.5) * W;
    shot.y = (0.5 - (p[1] * X + p[5] * Y + p[9] * Z + p[13]) / w * 0.5) * H;
    return shot;
  }

  /* ----------------------------------------------------- Ereignisse */
  bus.on('hit', (d) => {
    if (!live(d) || d.from !== 'me' || d.to === 'me' || !(d.dmg > 0)) return;
    aim.hit(d.head ? 'head' : 'body');
    if (!settings.numbers || cx.rules === 'kartoffel') return; // dort tut die Zange nicht weh
    // Treffer auf denselben Gegner zählen zusammen, sonst steht das Bild voller Zahlen
    const f = floats.find((o) => o.id === d.to && o.t < 0.8) ?? floats.reduce((a, b) => (b.t > a.t ? b : a));
    if (f.id !== d.to || f.t >= 0.8) { f.sum = 0; f.head = false; }
    f.id = d.to; f.sum += d.dmg; f.head ||= !!d.head; f.t = 0; f.x = d.x; f.y = d.y; f.z = d.z;
    text(f, String(Math.round(f.sum))); on(f, 'kopf', f.head);
  });
  bus.on('hurt', (d) => {
    if (!live(d) || d.to !== 'me') return;
    flash = Math.min(1, Math.max(flash, 0.35 + d.dmg / 70));
    const a = d.from && d.from !== 'me' ? cx.byId.get(d.from) : null, p = a?.view ?? a?.s;
    if (!p) return;
    const m = marks.find((o) => o.id === d.from && o.left > 0) ?? marks.reduce((x, y) => (y.left < x.left ? y : x));
    m.id = d.from; m.left = 1.1; m.x = p.x; m.z = p.z;
  });
  bus.on('kill', (d) => {
    if (!live(d)) return;
    rankT = 0;
    if (settings.feed) addKill(d);
    if (d.from !== 'me' || d.to === 'me') return;
    aim.hit('kill');
    multi = now - multiAt < 4 ? multi + 1 : 1; multiAt = now;
    const name = cx.nameOf(d.to), big = multi > 5 ? 'Massenkarambolage' : MULTI[multi] || (d.streak >= 5 && d.streak % 5 === 0 ? `${d.streak} am Stück` : '');
    const more = d.mult > 1 ? ` (${times(d.mult)})` : '', did = `${name} ${d.slot < 0 ? 'baden geschickt' : 'geliefert'}`;
    killT = now; killLine = `${did} +${num(d.points)}${more}`;
    say(big || did, `${big ? did + ' ' : ''}+${num(d.points)}${more}`, (d.tags ?? []).map((t) => TAGS[t]?.[0]).filter(Boolean).slice(0, 4).join(', '), big ? 2.4 : 1.7);
  });
  bus.on('hop', (d) => {
    if (!live(d) || d.id !== 'me') return;
    const k = kmh(d.gain);
    if (k > 0 || k < -2) { text(gainNum, (k > 0 ? '+' : '−') + Math.abs(k)); on(gain, 'neg', k < 0); gainT = 0.9; }
    const last = bars.at(-1);
    if (last && k < -1 && last.k === 'voll') { last.k = 'schlecht'; drawBars(); }
  });
  bus.on('move', (d) => {
    if (!live(d) || d.id !== 'me' || (d.what !== 'jump' && d.what !== 'perfect' && d.what !== 'skim')) return;
    bars.push({ k: d.what === 'jump' ? 'voll' : 'perfekt', v: d.speed });
    if (bars.length > trail.children.length) bars.shift();
    barsAt = now;
    drawBars();
  });
  function drawBars() {
    const n = trail.children.length;
    for (let i = 0; i < n; i++) {
      const e = trail.children[i], b = bars[i - (n - bars.length)];
      on(e, 'voll', !!b); on(e, 'perfekt', b?.k === 'perfekt'); on(e, 'schlecht', b?.k === 'schlecht');
      css(e, 'transform', `scaleY(${b ? Math.min(1, Math.max(0.12, (b.v - 5) / 20)).toFixed(2) : 0.08})`);
    }
  }
  bus.on('flow', (d) => {
    if (!live(d) || d.id !== 'me' || !d.up) return;
    flow.classList.remove('auf'); void flow.offsetWidth; flow.classList.add('auf');
  });
  // Parkour: Checkpoints und Ziel. Die beste Zeit je Karte bleibt gespeichert.
  bus.on('course', (d) => {
    if (!live(d) || (d.id && d.id !== 'me')) return;
    falling(d);
    if (d.what === 'start' || d.what === 'restart') { if (lapped) winT = 0; lapped = there = false; lineT = 0; return; } // neuer Anlauf, das alte Ergebnis verschwindet
    lapped = true;
    const laps = cx.laps ?? cx.progress.times, old = d.what !== 'finish' && d.best > 0 && !(laps[cx.mapId] <= d.best) ? (laps[cx.mapId] = d.best) : laps[cx.mapId];
    if (d.what === 'checkpoint') { // Vorsprung groß in Türkis, Rückstand in Rot
      const off = Number.isFinite(d.delta) ? d.delta : null, n = `Checkpoint ${d.n} von ${d.of}`;
      if (off === null) say(n, lap(d.time), '', 1.6); else say(`${off > 0 ? '+' : '−'}${num(Math.abs(off), 2)}`, n, '', 1.6, off > 0 ? 'nach' : 'vor');
      return;
    }
    if (d.what !== 'finish') return;
    goalT = d.time; there = cx.mapId !== 'tour'; lineT = there ? 8.2 : 0; // unter dem Ergebnis steht dann die Zeile aus js/duell.js. Bei der Tagestour steht sie auf der Tafel rechts
    const better = !old || d.time < old, off = Math.abs(Number.isFinite(d.delta) ? d.delta : old ? d.time - old : 0);
    if (better) { laps[cx.mapId] = d.time; cx.saveProgress(); }
    const par = cx.maps.find((m) => m.id === cx.mapId)?.par, goal = par && d.time <= par && !(old <= par);
    say(goal ? 'Zielzeit geschafft' : better && old ? 'Neue Bestzeit' : 'Im Ziel', lap(d.time), old ? `${num(off, 2)} Sekunden ${better ? 'schneller' : 'über deiner Bestzeit'}` : par && !goal ? `Die Zielzeit ist ${clock(par)}` : 'Das ist jetzt deine Bestzeit', 5, better ? 'vor' : '');
  });
  // Kurz R führt an den letzten Checkpoint und meldet dabei auch 'fall'. Ein echter Sturz kommt nach 'splash' oder 'slow'.
  bus.on('splash', (d) => { if (live(d) && d.id === 'me') wet = true; });
  function falling(d) {
    if (d.what === 'slow') { wet = true; return; }
    // tips.again = so oft stand der Satz schon da. Nach zwei Malen reicht es, und wer einmal so neu gestartet hat, kann es.
    const n = cx.progress.tips.again ?? 0, tell = d.what === 'fall' && wet && d.n > 0 && d.time > 0 && n < 2 && settings.tips !== false && !!key(true);
    if (tell || (d.what === 'restart' && held && n < 2)) { cx.progress.tips.again = tell ? n + 1 : 2; cx.saveProgress(); }
    hintT = tell ? 3.5 : 0; wet = false;
  }
  function say(big, mid, small, sec, tone = '') { text(bigLine, big); text(pointLine, mid); text(tagLine, small); on(win, 'vor', tone === 'vor'); on(win, 'nach', tone === 'nach'); winT = sec; fresh = true; }
  // Eine zu lange große Zeile wird kleiner, erst unter 62 % bricht sie um. Reicht die Meldung im Ziel trotzdem bis auf die Duell-Zeile, rückt sie hinauf
  // und das Fadenkreuz macht so lange Pause, denn dort zielt keiner. Dafür schrumpft sie im Ziel nicht.
  function place() {
    if (!win.offsetHeight) return; // gerade ist das HUD weg, dann beim nächsten Mal
    fresh = false;
    // Nach der Tagestour hängt rechts deren Tafel (#tour im Hauptspiel). Breit hält die Meldung seitlich Abstand, schmal steht sie darunter, mit etwas mehr Luft, denn die Tafel hängt schief.
    const card = document.getElementById('tour'), hangs = card?.classList.contains('an'), side = hangs ? card.offsetLeft - W / 2 - 6 : W, roof = hangs && side < 120 ? card.offsetTop + card.offsetHeight + (cx.narrow ? 10 : 4) - H / 2 : 0;
    css(win, 'max-width', side < 120 ? '98%' : `min(98%,${Math.round(side * 2)}px)`); css(win, '--e', there ? 'var(--rand)' : `${spot.e.toFixed(3)}px`);
    bigLine.style.whiteSpace = 'nowrap'; fit(bigLine, 0.62); bigLine.style.whiteSpace = '';
    const most = spot.room - win.offsetHeight, y = Math.max(spot.top, roof, Math.min(84 * full, most));
    over = there && most < spot.top;
    css(win, 'margin-top', `${(over ? most : y).toFixed(0)}px`); covered();
  }
  // Liegt das Ergebnis gerade dort, wo sonst Fadenkreuz und Strafe-Balken (#strafe im Hauptspiel) stehen?
  function covered() { const v = over && winT > 0 && !asks; on(document.documentElement, 'hu-angekommen', v); return v; }
  function note(t) { text(timeSub, t); noteT = 2.6; }
  // Ansagen der Spielart: für mich groß in der Mitte, für alle als Zeile unter der Uhr. Kommt sie mit einem Kill, steht der Kill klein darunter.
  bus.on('call', (d) => {
    if (!live(d)) return;
    if (d.to === 'me') { mineT = now; say(d.big, d.mid ?? '', d.small || (now - killT < 0.3 ? killLine : ''), d.sec ?? 2.4, d.tone); } else if ((d.to ?? null) === null && now !== mineT) note(d.big);
  });
  bus.on('match', (d) => { if (live(d) && d.phase === 'play') HUD.reset(); });
  // Scheibenjagd: Alle getroffen. Der nächste Anlauf nimmt das Ergebnis weg, wie im Parcours.
  bus.on('target', (d) => { if (live(d) && d.what === 'done') hunted = true; });
  bus.on('spawn', (d) => { if (live(d) && d.id === 'me') { if (hunted) { hunted = false; winT = 0; } flash = hpWas = moreT = 0; for (const m of marks) { m.left = 0; css(m, 'visibility', 'hidden'); } } });

  function addKill(d) {
    const self = !d.from || d.from === d.to, row = h('div', 'hu-kill');
    if (d.from === 'me' && !self) row.classList.add('mein');
    if (d.to === 'me') row.classList.add('mich');
    if (!self) row.append(h('span', '', cx.nameOf(d.from)));
    row.append(h('em', '', d.slot < 0 ? ICONS.water() : cx.rules === 'kartoffel' ? ICONS.potato() : gun(d.slot))); // -1 = ins Wasser, auch wenn jemand nachgeholfen hat
    if (d.head) row.append(h('em', 'kopf', ICONS.skull()));
    row.append(h('span', '', cx.nameOf(d.to)));
    row.at = now;
    feed.prepend(row);
    while (feed.children.length > 5) feed.lastChild.remove();
  }

  /* --------------------------------------------------- Einmal pro Bild */
  const state = { show: true, spread: 0, cross: settings.crosshair, version: 0, reload: -1, hook: -1, hooked: false, scale: 1 };
  const HUD = {
    el, aim,
    get busy() { return winT > 0 || asks || (school && lineT > 0); }, // steht gerade eine Meldung in der Mitte, Satz und Balken zu R, oder in der Fahrschule die Duell-Zeile auf dem Platz vom Zettel?
    restyle() { state.version++; },
    reset() {
      feed.replaceChildren(); bars = []; drawBars(); flash = hpWas = moreT = winT = gainT = noteT = rankT = hintT = 0; lineT = 0; wet = false; killT = mineT = -9; lapped = there = false; first = false; multi = 0; multiAt = -9; count = 99; aim.clear();
      for (const m of marks) { m.left = 0; css(m, 'visibility', 'hidden'); }
      for (const f of floats) { f.t = 9; css(f, 'visibility', 'hidden'); }
      on(win, 'an', false);
    },
    size(w = W, height = H, scale = full) {
      W = w; H = height; full = scale; goal.size(w, height, scale); state.scale = Math.max(0.8, scale); state.version++;
      // Unten in der Mitte stehen Tempo, darüber die Tipps des Hauptspiels, darüber die Meldung. Hier wird der Platz verteilt.
      // In der Runde blendet js/tips.js den Tipp für eine Meldung aus, dann hat sie den ganzen Platz. Auf Kursen stehen beide zugleich da, Schrift und Zeile wie bei #tips.
      // Schmal bleibt der Platz immer frei, denn dort brechen lange Meldungen um.
      const low = H - (chain.getBoundingClientRect().top - el.getBoundingClientRect().top) + 8 * scale, tip = cx.narrow ? 52 : solo ? Math.max(15, Math.min(42, Math.min(W, H) * 0.0265)) * 2.14 + 6 : 0;
      // Mit Strafe-Hilfe und in der Fahrschule liegt unter dem Fadenkreuz deren Balken (#strafe bei 54,6 %), dann fängt die Meldung erst darunter an.
      const top = Math.max(38 * scale, barred ? H * 0.046 + Math.min(W, H) * 0.022 + 2 : 0);
      const room = H / 2 - low - tip, tall = cx.narrow ? 94 : 112 /* drei Zeilen, die erste groß */, k = Math.max(0.6 * scale, Math.min(scale, (room - top) / tall));
      document.documentElement.style.setProperty('--hu-tipps', `${Math.round(low)}px`);
      spot = { top, room, e: k }; fresh = true; place();
      tight = room < tall * k + 72 * scale;
    },
    update(dt, d) {
      me = d.me; now = d.time ?? now + dt; cam = d.camera;
      const s = me?.s, hud = d.hud, alive = !!me?.alive, timed = d.match?.timed !== false;

      /* Leben */
      const left = me ? Math.max(0, Math.ceil(me.hp)) : 0, full = d.hpMax ?? 100;
      text(hpNum, String(left)); on(hp, 'knapp', left <= 0.3 * full); on(hp, 'schutz', alive && me.protect > now);
      const k = `scaleX(${Math.min(1, left / full).toFixed(3)})`;
      css(hpNow, 'transform', k); css(hpGone, 'transform', k);
      // Was ein Kill auf einen Schlag bringt, steht kurz grün daneben. Die langsame Heilung schafft in einem Bild viel weniger.
      const more = alive && hpWas > 0 ? me.hp - hpWas : 0;
      hpWas = alive ? me.hp : 0; moreT -= dt;
      if (more > (now - killT < 0.5 ? RULES.regen * dt + 1 : 10)) { text(hpMore, `+${Math.floor(more)}`); moreT = 1.1; on(hpMore, 'tick', !hpMore._tick); on(hpMore, 'tack', !hpMore._tick); }
      on(hpMore, 'an', moreT > 0);

      /* Waffe */
      if (hud) {
        const melee = hud.ammo === null || hud.ammo === undefined;
        text(gunName, hud.name ?? '');
        css(ammoRow, 'visibility', melee ? 'hidden' : 'inherit');
        if (!melee) { text(ammoNow, String(hud.ammo)); text(ammoMax, '/ ' + hud.mag); }
        on(ammo, 'leer', !melee && hud.ammo <= Math.floor(hud.mag * 0.2));
        slots.forEach((e, i) => { const x = hud.slots?.[i]; text(e.firstChild, capOf(settings, 'slot' + (i + 1), true)); css(e, 'display', !me?.allow || me.allow.includes(i) ? 'block' : 'none'); on(e, 'an', i === hud.slot); on(e, 'leer', x?.ammo === 0); on(e, 'kalt', x?.ready === false); });
        // Unter dem Fadenkreuz: In der Runde lädt R nach. Im Parcours führt es gehalten an den Start, ein kurzer Druck bleibt unter dem Viertel.
        // Dort teilen sich Satz und Ansagen den Platz: Der Balken geht vor, der Satz nach einem Sturz wartet.
        const course = !timed && alive && cx.mode === 'game', empty = timed && alive && !melee && hud.ammo === 0 && !hud.reloading && !((tight || barred) && winT > 0);
        held = course && d.again >= 0.25 && d.again < 1 && key(true) ? d.again : 0;
        const again = held > 0 || (course && hintT > 0 && winT <= 0);
        if (again) hintT -= dt;
        asks = again;
        css(hint, 'visibility', empty || again ? 'inherit' : 'hidden'); css(halt, 'visibility', held ? 'inherit' : 'hidden'); css(win, 'visibility', again ? 'hidden' : 'inherit');
        if (empty) text(hintLine, key() ? `Leer, ${key()} lädt nach` : 'Leer, Nachladen hat keine Taste');
        else if (again) text(hintLine, `${key(true)} halten: neu\u00a0starten`); // schmal in zwei Zeilen
        if (held) css(haltBar, 'transform', `scaleX(${held.toFixed(3)})`);
      }

      /* Tempo und Hops */
      if ((speedT -= dt) <= 0) { speedT = 0.075; text(speedNum, String(kmh(d.speed ?? 0))); }
      gainT -= dt; css(gain, 'opacity', gainT > 0 ? '1' : '0');
      const c = s?.chain ?? 0;
      css(chain, 'opacity', c > 0 && alive ? '1' : '0');
      if (c > 0) text(chain, c > 1 ? `Perfekt ×${c}` : 'Perfekt');
      if (bars.length && now - barsAt > 2.2) { bars = []; drawBars(); }

      /* Schwung */
      const F = me?.flow;
      css(flow, 'opacity', F && (F.v > 0.02 || F.level > 0) ? '1' : '0');
      if (F) {
        css(flowBar, 'transform', `scaleX(${Math.round(Math.min(1, F.v) * 200) / 200})`); // grobe Stufen, damit nicht jedes Bild neu gemalt wird
        if (F.level !== level) { level = F.level; const L = LEVELS[level]; text(flowName, L?.name ?? ''); text(flowMul, level > 0 && L ? times(L.mult) : ''); }
      }

      /* Zeit oder Stoppuhr */
      if (timed) {
        const t = d.match?.left ?? 0;
        text(timeNum, clock(t)); on(timer, 'knapp', t <= 10.02);
        const n = Math.ceil(t);
        if (n !== count && n <= 10 && n > 0 && n < count && cx.mode === 'game') { bus.emit('ui', { what: 'count' }); on(timeNum, 'tick', !(sec ^= 1)); on(timeNum, 'tack', !!sec); }
        if (n === 60 && count !== 60) note('Noch eine Minute');
        if ((noteT -= dt) <= 0 || timeSub._t === d.goal?.title) text(timeSub, '');
        count = n;
      } else {
        const r = me?.course, best = (cx.laps ?? cx.progress.times)[cx.mapId] ?? r?.best, runs = r?.t0 !== null && r?.t0 !== undefined;
        const done = r && !runs && r.home === false; // im Ziel, die Uhr zeigt dort die gelaufene Zeit
        text(timeNum, lap(runs ? now - r.t0 : done ? r.time ?? goalT : 0)); // die Scheibenjagd legt sie dort ab, im Parcours kommt sie mit 'finish'
        on(timer, 'knapp', false);
        // Schmal liegt nach der Scheibenjagd die Ergebnistafel des Hauptspiels auf dieser Zeile, und auf der steht R schon
        text(timeSub, done ? (cx.narrow && cx.rules === 'scheiben' ? '' : key() ? `${key()} bringt dich zurück zum Start` : 'Im Ziel') : best ? `Bestzeit ${lap(best)}` : runs ? '' : 'Lauf los, dann läuft die Zeit');
      }

      goal.update(dt, d);

      /* Rangliste */
      css(ranks, 'visibility', timed ? 'inherit' : 'hidden'); on(el, 'kurs', !timed);
      if (mapWas !== cx.mapId) { mapWas = cx.mapId; school = cx.maps.find((m) => m.id === mapWas)?.group === 'ueben'; on(el, 'schule', school); }
      if (barred !== (school || !!settings.strafe) || solo === timed) { barred = school || !!settings.strafe; solo = !timed; on(el, 'strafe', barred); HUD.size(); }
      if (timed && (rankT -= dt) <= 0) {
        rankT = 0.25;
        const list = [...d.fighters].sort(byRank), mine = list.indexOf(me);
        // Führungswechsel kurz unter der Uhr melden
        const lead = mine === 0 && me.score > 0 && list.length > 1;
        if (lead !== first) { first = lead; if (lead) note('Du führst'); else if (list[0]?.score > 0) note(`${list[0].name} führt jetzt`); }
        const show = mine > 2 ? [0, 1, 2, mine] : [0, 1, 2, 3];
        rows.forEach((e, i) => {
          const f = list[show[i]];
          css(e, 'display', f && (i < 3 || mine > 2) ? 'grid' : 'none');
          if (!f) return;
          text(e.p, String(show[i] + 1)); text(e.n, f.name); text(e.s, num(f.score)); on(e, 'ich', f === me);
          css(e, '--f', cx.colorOf(f));
        });
        const net = cx.net;
        text(netLine, net?.state === 'online' ? `Raum ${net.room ?? ''}${net.ping ? `, ${Math.round(net.ping)} ms` : ''}` : '');
      }

      /* Killfeed und Bestätigung */
      for (const e of [...feed.children]) { const t = now - e.at; if (t > 6.5 || t < -1) e.remove(); else on(e, 'alt', t > 6); }
      winT -= dt; lineT -= dt; on(win, 'an', winT > 0);
      if (fresh && winT > 0) place();

      /* Rand und Trefferrichtung. Treffer blitzen kurz, ab 30 Leben schlägt der Rand wie ein Herz (style.js). */
      flash = settings.flashes === false ? 0 : Math.max(0, flash - dt * 2.4);
      css(rim, 'visibility', flash > 0.01 ? 'inherit' : 'hidden'); css(rim, 'opacity', flash.toFixed(2));
      on(pulse, 'an', alive && left <= 0.3 * full); on(pulse, 'ruhig', settings.flashes === false);
      for (const m of marks) {
        if (m.left <= 0) continue;
        m.left -= dt;
        css(m, 'visibility', m.left > 0 ? 'inherit' : 'hidden'); css(m, 'opacity', Math.max(0, Math.min(1, m.left / 0.4)).toFixed(2));
        if (s) css(m, 'transform', `rotate(${(me.yaw - Math.atan2(s.x - m.x, s.z - m.z)).toFixed(3)}rad)`);
      }

      /* Schadenszahlen */
      for (const f of floats) {
        if (f.t > 1) continue;
        f.t += dt;
        const p = cam && f.t < 0.95 ? project(f.x, f.y + 0.25, f.z) : null;
        css(f, 'visibility', p ? 'inherit' : 'hidden');
        if (!p) continue;
        const up = 26 * state.scale + 34 * state.scale * f.t, z = 1 + 0.35 * Math.max(0, 1 - f.t / 0.1);
        f.style.transform = `translate(${p.x.toFixed(1)}px,${(p.y - up).toFixed(1)}px) translate(-50%,-50%) scale(${z.toFixed(2)})`;
        css(f, 'opacity', Math.min(1, (0.95 - f.t) / 0.3).toFixed(2));
      }

      /* Fadenkreuz */
      const fov = (cam?.fov ?? 75) * Math.PI / 360;
      state.show = alive && !(hud?.scope > 0.3) && !covered();
      state.spread = hud ? Math.tan(hud.spread ?? 0) / Math.tan(fov) * H / 2 : 0;
      state.reload = alive && hud?.reloading ? hud.load ?? 0 : -1;
      const wait = s ? s.hookReady - s.time : 0;
      state.hook = alive && !s.hook && wait > 0 && wait <= M.hookCd ? 1 - wait / M.hookCd : -1;
      state.hooked = alive && !!s.hook;
      aim.draw(dt, state);
    },
  };
  return HUD;
}
