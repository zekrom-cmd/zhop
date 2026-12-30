// Anzeige im Spiel. Liest nur, ändert nichts am Spiel, und schreibt nur dann ins Bild, wenn sich ein Wert geändert hat.
import { M } from '../../js/move.js';
import { TAGS } from '../../js/game.js';
import { LEVELS } from '../../js/flow.js';
import { h, text, on, css, num, times, clock, lap } from './dom.js';
import { ICONS, gun } from './icons.js';
import { label } from './keys.js';
import { createAim } from './aim.js';

const MULTI = ['', '', 'Doppelkill', 'Dreifachkill', 'Vierfachkill', 'Fünffachkill'];
// Die Schwellen der Schwung-Stufen als Striche im Goldbalken
export const ticks = () => LEVELS.filter((l) => l.at > 0 && l.at < 0.9).map((l) => { const u = h('u'); u.style.left = `${l.at * 100}%`; return u; });
export const byRank = (a, b) => b.score - a.score || b.kills - a.kills || a.deaths - b.deaths;
export const kmh = (v) => Math.round(v * 3.6);

export function createHud(cx) {
  const { bus, settings, weapons } = cx, el = h('div', 'hu-layer hu-game');
  const put = (cls, ...kids) => { const e = h('div', cls, ...kids); el.append(e); return e; };

  /* ---------------------------------------------------------- Aufbau */
  const rim = put('hu-rand');
  const marks = Array.from({ length: 5 }, () => {
    const e = put('hu-richtung');
    e.innerHTML = '<svg viewBox="-100 -190 200 60" fill="#ff4a2b" stroke="#1a2229" stroke-width="6" paint-order="stroke"><path d="M-67-150.700A165 165 0 0 1-14-164.400L0-184 14-164.400A165 165 0 0 1 67-150.700L62-139.800A153 153 0 0 0-62-139.800z"/></svg>';
    return Object.assign(e, { left: 0, x: 0, z: 0 });
  });
  const cross = h('canvas', 'hu-aim'); el.append(cross);
  const aim = createAim(cross);
  const floats = Array.from({ length: 10 }, () => Object.assign(put('hu-dmg hu-z'), { t: 9, sum: 0, id: null }));

  const hpNum = h('b', '', '100'), hpGone = h('i', 'weg'), hpNow = h('i', 'da');
  const hp = put('hu-hp', h('div', 'hu-z', ICONS.aid(), hpNum), h('div', 'hu-bar', hpGone, hpNow));

  const gunName = h('div', 'hu-k'), ammoNow = h('b'), ammoMax = h('span'), ammoRow = h('div', 'hu-z', ammoNow, ammoMax);
  const slots = weapons.map((w, i) => h('div', 'hu-slot', h('em', '', String(i + 1)), gun(i)));
  const ammo = put('hu-ammo', gunName, ammoRow, h('div', 'hu-slots', slots));

  const chain = h('div', 'hu-kette hu-z'), speedNum = h('b', '', '0'), gain = h('span', 'hu-plus');
  const trail = h('div', 'hu-spur', Array.from({ length: 8 }, () => h('i')));
  const flowBar = h('i'), flowName = h('span'), flowMul = h('span'), flowGold = h('div', 'hu-gold', flowBar), flow = h('div', 'hu-schwung', flowGold, h('div', 'hu-k', flowName, flowMul));
  put('hu-tempo', h('div', 'hu-z hu-zahlen', chain, trail, speedNum, h('span', 'hu-kmh hu-k', 'km/h'), gain), flow);
  flowGold.append(...ticks());

  const timeNum = h('div', 'hu-z'), timeSub = h('div', 'hu-k'), timer = put('hu-zeit', timeNum, timeSub);
  const rows = Array.from({ length: 4 }, () => {
    const p = h('b'), n = h('span'), s = h('b'), e = h('div', 'hu-platz', p, n, s);
    return Object.assign(e, { p, n, s });
  });
  const netLine = h('div', 'hu-netz hu-k'), ranks = put('hu-rang', rows, netLine);
  const feed = put('hu-feed');

  const bigLine = h('div', 'hu-z'), pointLine = h('div', 'hu-k'), tagLine = h('div', 'hu-k zusatz'), win = put('hu-erfolg', bigLine, pointLine, tagLine);
  const hint = put('hu-nach hu-k');

  /* ------------------------------------------------------- Zustand */
  let level = -1, me = null, now = 0, W = 1600, H = 900;
  let tight = false, sec = 0, noteT = 0, first = false, flash = 0, gainT = 0, winT = 0, rankT = 0, speedT = 0, multi = 0, multiAt = -9, count = 99, cam = null, bars = [], barsAt = 0;
  const live = (d) => d && !d.replay;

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
    if (!settings.numbers) return;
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
    say(big || did, `${big ? did + ' ' : ''}+${num(d.points)}${more}`, (d.tags ?? []).map((t) => TAGS[t]?.[0]).filter(Boolean).slice(0, 4).join(', '), big ? 2.4 : 1.7);
  });
  bus.on('hop', (d) => {
    if (!live(d) || d.id !== 'me') return;
    const k = kmh(d.gain);
    if (k) { text(gain, (k > 0 ? '+' : '−') + Math.abs(k)); on(gain, 'neg', k < 0); gainT = 0.9; }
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
    const laps = cx.progress.times, old = d.what !== 'finish' && d.best > 0 && !(laps[cx.mapId] <= d.best) ? (laps[cx.mapId] = d.best) : laps[cx.mapId];
    if (d.what === 'checkpoint') { // Vorsprung groß in Türkis, Rückstand in Rot
      const off = Number.isFinite(d.delta) ? d.delta : null, n = `Checkpoint ${d.n} von ${d.of}`;
      if (off === null) say(n, lap(d.time), '', 1.6); else say(`${off > 0 ? '+' : '−'}${num(Math.abs(off), 2)}`, n, '', 1.6, off > 0 ? 'nach' : 'vor');
      return;
    }
    if (d.what !== 'finish') return;
    const better = !old || d.time < old, off = Math.abs(Number.isFinite(d.delta) ? d.delta : old ? d.time - old : 0);
    if (better) { laps[cx.mapId] = d.time; cx.saveProgress(); }
    const par = cx.maps.find((m) => m.id === cx.mapId)?.par, goal = par && d.time <= par && !(old <= par);
    say(goal ? 'Zielzeit geschafft' : better && old ? 'Neue Bestzeit' : 'Im Ziel', lap(d.time), old ? `${num(off, 2)} Sekunden ${better ? 'schneller' : 'über deiner Bestzeit'}` : par && !goal ? `Die Zielzeit ist ${clock(par)}` : 'Das ist jetzt deine Bestzeit', 5, better ? 'vor' : '');
  });
  function say(big, mid, small, sec, tone = '') { text(bigLine, big); text(pointLine, mid); text(tagLine, small); on(win, 'vor', tone === 'vor'); on(win, 'nach', tone === 'nach'); winT = sec; }
  function note(t) { text(timeSub, t); noteT = 2.6; }
  bus.on('match', (d) => { if (live(d) && d.phase === 'play') HUD.reset(); });
  bus.on('spawn', (d) => { if (live(d) && d.id === 'me') { flash = 0; for (const m of marks) m.left = 0; } });

  function addKill(d) {
    const self = !d.from || d.from === d.to, row = h('div', 'hu-kill');
    if (d.from === 'me' && !self) row.classList.add('mein');
    if (d.to === 'me') row.classList.add('mich');
    if (!self) row.append(h('span', '', cx.nameOf(d.from)));
    row.append(h('em', '', d.slot >= 0 ? gun(d.slot) : ICONS.water())); // -1 = ins Wasser, auch wenn jemand nachgeholfen hat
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
    restyle() { state.version++; },
    reset() {
      feed.replaceChildren(); bars = []; drawBars(); flash = winT = gainT = noteT = 0; first = false; multi = 0; multiAt = -9; count = 99; aim.clear();
      for (const m of marks) { m.left = 0; css(m, 'opacity', '0'); }
      for (const f of floats) { f.t = 9; css(f, 'visibility', 'hidden'); }
      on(win, 'an', false);
    },
    size(w, height, scale) {
      W = w; H = height; state.scale = Math.max(0.8, scale); state.version++;
      // Unten in der Mitte stehen Tempo, darüber die Tipps des Hauptspiels, darüber die Kill-Meldung. Hier wird der Platz verteilt.
      const low = H - (chain.getBoundingClientRect().top - el.getBoundingClientRect().top) + 8 * scale, tip = cx.narrow ? 52 : 48;
      const room = H / 2 - low - tip, k = Math.max(0.6 * scale, Math.min(scale, (room - 38 * scale) / 94));
      document.documentElement.style.setProperty('--hu-tipps', `${Math.round(low)}px`);
      win.style.setProperty('--e', `${k.toFixed(3)}px`);
      win.style.marginTop = `${Math.max(38 * scale, Math.min(84 * scale, room - 94 * k)).toFixed(0)}px`;
      tight = room < 94 * k + 72 * scale;
    },
    update(dt, d) {
      me = d.me; now = d.time ?? now + dt; cam = d.camera;
      const s = me?.s, hud = d.hud, alive = !!me?.alive, timed = d.match?.timed !== false;

      /* Leben */
      const left = me ? Math.max(0, Math.ceil(me.hp)) : 0;
      text(hpNum, String(left)); on(hp, 'knapp', left <= 30); on(hp, 'schutz', alive && me.protect > now);
      const k = `scaleX(${(left / 100).toFixed(3)})`;
      css(hpNow, 'transform', k); css(hpGone, 'transform', k);

      /* Waffe */
      if (hud) {
        const melee = hud.ammo === null || hud.ammo === undefined;
        text(gunName, hud.name ?? '');
        css(ammoRow, 'visibility', melee ? 'hidden' : 'inherit');
        if (!melee) { text(ammoNow, String(hud.ammo)); text(ammoMax, '/ ' + hud.mag); }
        on(ammo, 'leer', !melee && hud.ammo <= Math.floor(hud.mag * 0.2));
        slots.forEach((e, i) => { const x = hud.slots?.[i]; on(e, 'an', i === hud.slot); on(e, 'leer', x?.ammo === 0); on(e, 'kalt', x?.ready === false); });
        const empty = alive && !melee && hud.ammo === 0 && !hud.reloading && !(tight && winT > 0);
        css(hint, 'visibility', empty ? 'inherit' : 'hidden');
        if (empty) text(hint, `Leer, ${label(settings.keys?.reload?.[0] ?? 'KeyR', true)} lädt nach`);
      }

      /* Tempo und Hops */
      if ((speedT -= dt) <= 0) { speedT = 0.06; text(speedNum, String(kmh(d.speed ?? 0))); }
      gainT -= dt; css(gain, 'opacity', gainT > 0 ? '1' : '0');
      const c = s?.chain ?? 0;
      css(chain, 'opacity', c > 0 && alive ? '1' : '0');
      if (c > 0) text(chain, c > 1 ? `Perfekt ×${c}` : 'Perfekt');
      if (bars.length && now - barsAt > 2.2) { bars = []; drawBars(); }

      /* Schwung */
      const F = me?.flow;
      css(flow, 'opacity', F && (F.v > 0.02 || F.level > 0) ? '1' : '0');
      if (F) {
        css(flowBar, 'transform', `scaleX(${Math.min(1, F.v).toFixed(3)})`);
        if (F.level !== level) { level = F.level; const L = LEVELS[level]; text(flowName, L?.name ?? ''); text(flowMul, level > 0 && L ? times(L.mult) : ''); }
      }

      /* Zeit oder Stoppuhr */
      if (timed) {
        const t = d.match?.left ?? 0;
        text(timeNum, clock(t)); on(timer, 'knapp', t <= 10.02);
        const n = Math.ceil(t);
        if (n !== count && n <= 10 && n > 0 && n < count && cx.mode === 'game') { bus.emit('ui', { what: 'count' }); on(timeNum, 'tick', !(sec ^= 1)); on(timeNum, 'tack', !!sec); }
        if (n === 60 && count !== 60) note('Noch eine Minute');
        if ((noteT -= dt) <= 0) text(timeSub, '');
        count = n;
      } else {
        const r = me?.course, best = cx.progress.times[cx.mapId] ?? r?.best, runs = r?.t0 !== null && r?.t0 !== undefined;
        text(timeNum, lap(runs ? now - r.t0 : 0)); on(timer, 'knapp', false);
        const done = r && !runs && r.home === false; // im Ziel
        text(timeSub, done ? `${label(settings.keys?.reload?.[0] ?? 'KeyR', true)} bringt dich zurück zum Start` : best ? `Bestzeit ${lap(best)}` : runs ? '' : 'Lauf los, dann läuft die Zeit');
      }

      /* Rangliste */
      css(ranks, 'visibility', timed ? 'inherit' : 'hidden');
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
      winT -= dt; on(win, 'an', winT > 0);

      /* Rand und Trefferrichtung */
      flash = Math.max(0, flash - dt * 2.4);
      const low = alive && left <= 30 ? 0.34 : 0;
      css(rim, 'opacity', (settings.flashes === false ? low * 0.6 : Math.max(flash, low)).toFixed(2));
      for (const m of marks) {
        if (m.left <= 0) continue;
        m.left -= dt;
        css(m, 'opacity', Math.max(0, Math.min(1, m.left / 0.4)).toFixed(2));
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
      state.show = alive && !(hud?.scope > 0.3);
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
