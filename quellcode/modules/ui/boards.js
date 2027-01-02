// Rangliste auf Tab, Todesbild und Rundenende
import { RULES } from '../../js/game.js';
import { LEVELS } from '../../js/flow.js';
import { LADDER } from '../../js/modes.js';
import { h, button, text, on, css, num, times, clock, still, fit } from './dom.js';
import { kind, nameField, SCHOOL } from './menu.js';
import { cleanName, randomName } from './settings.js';
import { ICONS, gun, setGun } from './icons.js';
import { createVotes } from './votes.js';
import { byRank, kmh, ticks } from './hud.js';
import { capOf } from './keys.js';
import { PAD } from '../../js/pad.js';

// Was in manchen Spielarten mehr zählt als Kills und deshalb in der Tabelle an ihrer Stelle steht
const COUNTS = { leiter: ['Stufe', (f) => `${(f.step ?? 0) + 1} von ${LADDER.steps.length}`], paket: ['Pakete', (f) => String(f.parcels ?? 0)], kartoffel: ['Untergejubelt', (f) => String(f.kills)] };

/* ------------------------------------------------------ Tabelle aller Spieler */
function table(cx) {
  const names = ['', 'Name', 'Punkte', 'Kills', 'Tode', 'Beste Serie', 'Top km/h', 'Ping'];
  const heads = names.map((n, i) => h('th', i > 4 ? 'weg' : '', n)), body = h('tbody');
  const el = h('table', 'hu-liste', h('thead', '', h('tr', '', heads)), body), rows = [];
  heads.forEach((t) => { t.scope = 'col'; });
  function row(i) {
    if (rows[i]) return rows[i];
    const tab = h('i'), name = h('span'), cells = names.map((_, k) => h('td', k > 4 ? 'weg' : k === 2 ? 'punkte' : '', k === 1 ? h('div', 'hu-wer', tab, name) : null));
    const tr = h('tr', '', cells);
    return (rows[i] = Object.assign(tr, { tab, name: name, cells_: cells }));
  }
  let shown = [];
  return {
    el,
    names() { shown.forEach((f, i) => text(rows[i].name, f.name)); }, // jemand heißt jetzt anders, sonst bleibt alles stehen
    fill(fighters, me, over) {
      const list = [...fighters].sort(byRank), net = list.some((f) => Number.isFinite(f.ping));
      const [head, count] = COUNTS[cx.rules] ?? ['Kills', (f) => String(f.kills)];
      heads[7].hidden = !net; on(el, 'net', net); text(heads[3], head);
      list.forEach((f, i) => {
        const r = row(i), c = r.cells_;
        if (r.parentNode !== body || body.children[i] !== r) body.append(r);
        on(r, 'ich', f === me); on(r, 'tot', !f.alive && !over);
        text(c[0], String(i + 1)); text(r.name, f.name); css(r.tab, '--f', cx.colorOf(f));
        text(c[2], num(f.score)); text(c[3], count(f)); text(c[4], String(f.deaths));
        text(c[5], String(f.best ?? 0)); text(c[6], String(kmh(f.top ?? 0))); text(c[7], Number.isFinite(f.ping) ? `${Math.round(f.ping)} ms` : f.kind === 'bot' || f.bot ? 'Bot' : '');
        c[7].hidden = !net;
      });
      for (let i = list.length; i < rows.length; i++) rows[i].remove();
      return (shown = list);
    },
  };
}

export function createScores(cx) {
  const T = table(cx), title = h('h2', '', 'Rangliste'), side = h('span');
  const el = h('div', 'hu-layer', h('section', 'hu-tab', h('header', '', title, side), h('div', 'hu-scroll', T.el)));
  let t = 0;
  return {
    el,
    open() { t = 0; },
    update(dt, d) {
      if ((t -= dt) > 0) return;
      t = 0.2;
      T.fill(d.fighters, d.me);
      text(title, cx.ruleName() || 'Rangliste');
      const map = cx.mapName(), left = d.match?.timed === false ? '' : clock(d.match?.left ?? 0), room = cx.net?.state === 'online' && cx.net.room ? `Raum ${cx.net.room}` : '';
      text(side, [room || map, left].filter(Boolean).join(', noch '));
    },
  };
}

/* ------------------------------------------------------------------- Tod */
export function createDeath(cx) {
  const head = h('h2'), who = h('b'), arm = gun(0), wet = ICONS.water(), more = h('span'), face = h('canvas'), from = h('div', 'hu-von', face, who, arm, wet, more), note = h('div', 'hu-k');
  const card = h('div', 'hu-tot', head, from, note), bar = h('i'), tip = h('div', 'hu-k'), next = h('div', 'hu-weiter', tip, h('div', 'hu-bar', bar));
  const el = h('div', 'hu-layer', card, next);
  let last = null, seen = new Map();
  cx.bus.on('kill', (d) => {
    if (d?.replay || d?.to !== 'me') return;
    const k = d.from && d.from !== 'me' ? cx.byId.get(d.from) : null, me = cx.byId.get('me');
    if (k) seen.set(k.id, (seen.get(k.id) ?? 0) + 1);
    last = { d, k, name: k?.name ?? '', hp: k ? Math.max(0, Math.ceil(k.hp)) : 0, dist: k && me ? Math.hypot(k.s.x - me.s.x, k.s.y - me.s.y, k.s.z - me.s.z) : 0, times: k ? seen.get(k.id) : 0 };
  });
  // Die Zange nimmt einem in der Waffenleiter Punkte weg. Kostet das eine Stufe, kommt es gleich nach dem Kill, slot = die Waffe von jetzt.
  cx.bus.on('ladder', (d) => { if (last && !d?.replay && d?.id === 'me' && !d.up) last.down = cx.weapons[d.slot]?.name ?? ''; });
  cx.bus.on('match', (d) => { if (!d?.replay && d?.phase === 'play') { seen = new Map(); last = null; } });
  return {
    el,
    open() {
      const L = last, water = L && !(L.d.slot >= 0), hot = cx.rules === 'kartoffel' && !water, self = L && !L.k && !water;
      text(head, water ? 'Baden gegangen' : self && !hot ? 'Selbst geliefert' : 'Hops gegangen');
      // Neu einhängen, damit der Stempel jedes Mal fällt
      card.replaceChildren(head, from, note);
      from.hidden = !L;
      if (!L) return;
      css(from, '--f', L.k ? cx.colorOf(L.k) : 'var(--blau)');
      text(who, L.k ? L.name : hot ? 'Die Kartoffel war schneller' : self ? 'Das war deine eigene Rakete' : 'Das Hafenbecken war schneller');
      arm.hidden = !L.k || water || hot; wet.toggleAttribute('hidden', !L.k || !water);
      if (!arm.hidden) setGun(arm, L.d.slot);
      more.hidden = !L.k;
      const shot = L.k && cx.pics.ready(`skin:${cx.skinOf(L.k)?.id}`);
      face.hidden = !shot; from.classList.toggle('bild', !!shot);
      if (shot) { // Kopf und Schultern aus dem Bild der ganzen Figur
        const w = shot.width; face.width = face.height = Math.round(w * 0.62);
        face.getContext('2d').drawImage(shot, w * 0.19, 0, w * 0.62, w * 0.62, 0, 0, face.width, face.height);
      }
      if (L.k) text(more, hot ? 'Hat sie dir untergejubelt' : `${water ? 'Hat dich baden geschickt' : `${L.d.head ? 'Kopftreffer aus' : 'Aus'} ${num(L.dist)} m`}, ${L.hp ? `hatte noch ${L.hp} Leben` : 'ist aber selbst hops'}`);
      text(note, L.down ? `Zurückgestuft, jetzt wieder ${L.down}` : L.times > 2 ? `Schon das ${L.times}. Mal von ${L.name}` : ''); on(note, 'nach', !!L.down);
    },
    update(dt, d) {
      const left = d.respawn ?? 0;
      css(bar, 'transform', `scaleX(${Math.min(1, Math.max(0, 1 - left / RULES.respawn)).toFixed(3)})`);
      const caps = ['fire', 'jump'].map((a) => (!PAD.on && cx.settings.keys[a]?.[0] === 'Mouse0' ? 'Klick' : capOf(cx.settings, a, true))).filter(Boolean);
      text(tip, caps.length && left < RULES.respawn - 0.7 ? `${caps.join(' oder ')}: sofort weiter` : 'Gleich geht es weiter');
    },
  };
}

/* ------------------------------------------------------------ Rundenende */
// Was auf dem Lieferschein steht: Schlüssel für den Rekord, Name, Wert aus dem Kämpfer, Ausgabe
// Zeiten zählen auf Zehntel gerundet, so wie sie dastehen: Was als 0,0 s dastünde, ist keine, und Rekord ist nur, was man als mehr liest.
const tenths = (v = 0) => Math.round(v * 10) / 10;
export const NOTE = [
  ['speed', 'Spitze', (f) => kmh(f.top ?? 0), (v) => `${v} km/h`],
  ['chain', 'Perfekte Hops am Stück', (f) => f.stats?.chain ?? 0, String],
  ['streak', 'Kills am Stück', (f) => f.best ?? 0, String],
  ['walls', 'Walljumps am Stück', (f) => f.stats?.walls ?? 0, String],
  ['air', 'Längster Flug', (f) => tenths(f.stats?.air), (v) => `${num(v, 1)} s`],
  ['surf', 'Längster Surf', (f) => tenths(f.stats?.surf), (v) => `${num(v, 1)} s`],
];
export const PARCELS = ['parcels', 'Pakete abgeliefert', (f) => f.parcels ?? 0, String];

// Oberste Zeile: der Goldbalken aus dem Spiel mit der besten Stufe der Runde. Wer ihn noch nicht ausgereizt hat, liest darunter, wofür er da ist.
function flowLine(level, record, best) {
  const bar = h('i'), L = LEVELS[level] ?? LEVELS[0];
  bar.style.transform = `scaleX(${level > 0 ? Math.min(1, level / (LEVELS.length - 1)) : 0})`;
  const line = h('div', 'ganz', h('dt', '', 'Bester Schwung'), h('span', 'hu-gold', bar, ticks()), record ? h('em', '', 'Rekord') : null, h('dd', '', level > 0 ? `${L.name}, Kills ${times(L.mult)}` : 'Noch keiner'));
  return best < 3 ? [line, h('p', '', `Tricks in Folge füllen den Balken, dann zählt jeder Kill mehr, bis ${times(LEVELS.at(-1).mult)}.`)] : [line];
}

// Blitzerfoto an der Rangliste. Gezeigt wird eine eigene Kopie, denn das übergebene canvas darf für das nächste Foto weiterleben.
function createPhoto(cx) {
  const pic = h('canvas'), info = h('span'), speed = h('b'), name = h('span', 'hu-raser');
  const el = h('figure', 'hu-blitz', h('i'), h('div', 'hu-mess', info, speed), pic, h('strong', '', 'Raser der Runde'), name);
  el.hidden = true; el.setAttribute('role', 'img');
  let old = {};
  function copy(c) {
    if (!(c?.width > 0 && c.height > 0)) return false;
    const k = Math.min(1, 640 / Math.max(c.width, c.height));
    pic.width = Math.max(1, Math.round(c.width * k)); pic.height = Math.max(1, Math.round(c.height * k));
    try { pic.getContext('2d').drawImage(c, 0, 0, pic.width, pic.height); return true; } catch { return false; }
  }
  return {
    el,
    rename(d) { if (old.p?.id === d.id) text(name, d.name); },
    // Läuft in jedem Bild der Endtafel mit und tut nur etwas, wenn ein anderes Foto kommt. Dann true
    set(p, me, again) {
      p ??= null;
      if (!again && p === old.p && p?.kmh === old.kmh && p?.name === old.name) return false;
      old = { p, kmh: p?.kmh, name: p?.name };
      el.hidden = !p || !copy(p.canvas);
      if (el.hidden) return true;
      const who = String(p.name ?? '') || 'Jemand', v = Math.round(p.kmh) || 0, max = Math.round(p.limit) || 0;
      text(info, max ? `erlaubt ${max}` : cx.mapName()); text(speed, `${v} km/h`); text(name, who);
      el.classList.toggle('ich', !!me && (p.id === undefined ? p.name === me.name : p.id === me.id));
      el.setAttribute('aria-label', `Blitzerfoto: ${who} mit ${v} km/h${max ? `, erlaubt sind ${max}` : ''}`);
      el.classList.remove('neu'); void el.offsetWidth; el.classList.add('neu'); // blitzt noch einmal auf
      return true;
    },
  };
}

// Was gerade gedrückt ist und wie lange schon nichts mehr passiert ist. Hört immer mit, denn wer hüpft, hält manche Taste schon vor der Endtafel.
const QUIET = 0.7, STUCK = 4; // Sekunden. Eine Taste ohne jedes Lebenszeichen gilt nach STUCK als hängengeblieben.
function createHands() {
  // early: Was hier noch gedrückt ist, war es schon, als die Knöpfe scharf wurden. Loslassen darf dann nichts auslösen.
  // key: Sekunden seit dem letzten Lebenszeichen der Tastatur. playing: Jemand läuft noch.
  const down = new Set(), H = { down, idle: 0, key: 0, early: false, playing: () => H.key < STUCK && [...down].some((c) => c !== 'Mouse') };
  const hear = (type, fn) => addEventListener(type, (e) => { if (fn(e) !== false) H.idle = 0; }, true);
  const press = (code) => { down.add(code); H.early = false; };
  hear('keydown', (e) => { H.key = 0; if (!e.repeat) press(e.code); });
  hear('keyup', (e) => { H.key = 0; if (e.key === 'Meta') down.clear(); else down.delete(e.code); }); // neben Cmd meldet macOS das Loslassen anderer Tasten nicht
  hear('mousedown', () => press('Mouse'));
  hear('mouseup', (e) => { if (!e.buttons) down.delete('Mouse'); });
  hear('mousemove', (e) => (e.buttons ? down.has('Mouse') : down.delete('Mouse'))); // nach einem Rechtsklickmenü kommt kein mouseup
  hear('blur', (e) => { if (e.target !== globalThis) return false; down.clear(); });
  return H;
}

// Der eigene Name unten auf dem Lieferschein. Gemeldet wird er erst, wenn er fertig ist, denn online geht jede Änderung an alle: done nach dem Melden, enter bei der Eingabetaste.
function createName(cx, done, enter) {
  const { input, dice } = nameField(() => { cx.sound('click'); set(randomName(shown)); }), mine = new Set();
  const el = h('div', 'hu-namen', h('label', '', h('span', '', 'Dein Name'), input, ICONS.pen()), dice);
  let shown = '';
  function set(v) {
    const name = cleanName(v);
    if (name && name !== shown) { shown = cx.settings.name = name; cx.changed('name'); done(); }
    input.value = shown;
  }
  input.addEventListener('focus', () => mine.clear());
  input.addEventListener('blur', () => { if (document.activeElement !== input) set(input.value); }); // ein anderes Fenster ist nicht „fertig“
  input.addEventListener('keydown', (e) => {
    if (!e.repeat) mine.add(e.code); else if (!mine.has(e.code)) e.preventDefault(); // W war schon gedrückt, bevor es hier hineinging
    if (e.isComposing || (e.key !== 'Enter' && e.key !== 'Escape')) return;
    e.preventDefault(); // sonst drückt dieselbe Eingabetaste gleich noch den Knopf, der danach den Fokus hat
    if (e.key === 'Escape') input.value = shown;
    input.blur();
    if (e.key === 'Enter') enter();
  });
  return {
    el, input,
    show(name) { shown = name; if (document.activeElement !== input) input.value = name; },
    finish() { if (document.activeElement === input) { set(input.value); input.blur(); } },
    tab(v) { input.tabIndex = dice.tabIndex = v ? 0 : -1; },
  };
}

// Wohin es nach einem Kampf weitergeht: reihum zur nächsten Kampf-Karte, zuerst zu einer, die man noch nie gestartet hat
function nextMap({ maps, mapId, progress }) {
  const list = maps.filter((m) => kind(m) === 'kampf'), i = list.findIndex((m) => m.id === mapId), rest = i < 0 ? [] : [...list.slice(i + 1), ...list.slice(0, i)];
  return rest.find((m) => !progress.played.maps[m.id]) ?? rest[0] ?? null;
}
const CLIP = { bereit: 'Clip speichern', sichert: 'Wird gespeichert', fertig: 'Gespeichert' };

export function createEnd(cx) {
  const T = table(cx), head = h('h1'), side = h('span'), list = h('dl'), fresh = h('div', 'hu-frisch'), title = h('h3', '', 'Dein Lieferschein');
  const sign = createName(cx, T.names, () => { hands.early = true; if (!again.hidden) again.focus({ preventScroll: true }); }), note = h('section', 'hu-schein', title, fresh, list, sign.el);
  // Wer am Rundenende noch hüpft oder schießt, soll nichts auslösen: Die Knöpfe zünden erst, wenn QUIET lang nichts gedrückt war. So lange füllen sie sich mit Farbe.
  const hands = createHands(), key = (cls, name, fn) => button('hu-knopf ' + cls, name, () => { if (armed && !hands.early) fn(); });
  // Diese drei gibt es nur gegen Bots. Dabei bleibt es, auch wenn im Menü noch Online gewählt ist.
  const again = key('rot', 'Nochmal', () => { cx.sound('start'); cx.play({ mode: 'solo' }); }), menu = key('', 'Menü', () => { cx.sound('back'); cx.leave(); });
  const other = key('blau', '', () => { if (!level) { cx.sound('start'); cx.play({ map: SCHOOL, mode: 'solo' }); return; } cx.settings.difficulty = level.id; cx.changed('difficulty'); cx.sound('start'); cx.play({ mode: 'solo' }); });
  const onward = key('gelb', '', () => { cx.settings.map = there.id; cx.changed('map'); cx.sound('start'); cx.play({ mode: 'solo' }); });
  const clip = key('', '', () => { cx.sound('click'); cx.ui.onClip?.(); }); // nur zu sehen, wenn es etwas aufzunehmen gibt, siehe js/clip.js
  let shot;
  const offer = (d) => { if (d.clip !== shot) { shot = d.clip; clip.hidden = !CLIP[shot]; text(clip, CLIP[shot] ?? ''); } };
  // Online geht es von allein weiter. Wann, steht da, wo gegen Bots „Nochmal“ steht. Gezählt wird mit der echten Uhr, denn die Spielzeit bleibt bei Rucklern und beim Aufnehmen des Clips zurück.
  const soon = h('p', 'hu-gleich'); let over = 0;
  cx.bus.on('match', (d) => { if (d.phase === 'end' && !d.replay) over = cx.live ? Date.now() : 0; }); // Wer erst in der Pause dazukommt, hört das Ende zu spät
  const count = () => { const left = RULES.endTime - (Date.now() - over) / 1000; text(soon, left >= 1 ? `Nächste Runde in ${Math.ceil(left)} s` : 'Gleich geht es weiter'); };
  const row = h('div', 'hu-reihe', soon, again, onward, other, clip, menu); clip.hidden = true;
  row.addEventListener('mousedown', (e) => { if (!armed) e.preventDefault(); }); // sonst läge danach der Fokus auf „Menü“
  let armed = false, calm = false, age = 0, level = null, there = null, net = false;
  function arm(v) {
    armed = v; on(row, 'scharf', v); sign.tab(v); votes.tab(v);
    for (const b of row.querySelectorAll('button')) b.setAttribute('aria-disabled', String(!v));
    hands.early = v && hands.down.size > 0;
    if (v && !again.hidden && !el.contains(document.activeElement)) again.focus({ preventScroll: true }); // wer schon mit Tab auf „Menü“ steht oder seinen Namen tippt, bleibt dort
  }
  // Den Namen ändern geht sofort. Ein Klick gilt nur dann nicht, wenn die Tafel gerade erst aufgeht oder jemand noch läuft: Dann war er für den Gegner gedacht. Ohne Maus (detail 0) zählt, ob die Knöpfe scharf sind.
  const mind = (e) => { for (const t of ['mousedown', 'click']) e.addEventListener(t, (ev) => { if (ev.detail ? age < 0.5 || hands.playing() : !armed) { ev.preventDefault(); ev.stopImmediatePropagation(); } }, true); };
  const votes = createVotes(cx, () => { if (cx.mode === 'end') { layout(); cx.ui.free = area(); } });
  mind(sign.el); mind(T.el); mind(votes.el);
  sign.input.addEventListener('focus', () => { if (!armed) arm(true); });
  T.el.addEventListener('click', (e) => { if (e.target.closest('.ich')) sign.input.focus({ preventScroll: true }); });
  cx.bus.on('rename', (d) => { T.names(); photo.rename(d); if (d.id === 'me') sign.show(d.name); });
  const photo = createPhoto(cx);
  const scroll = h('div', 'hu-scroll', T.el), tab = h('section', 'hu-tab', h('header', '', h('h2', '', 'Endstand'), side), scroll);
  const box = h('div', 'hu-ende', head, tab, note, row);
  const el = h('div', 'hu-layer', box, photo.el);
  // Passen nicht alle Zeilen hin, hört die Tabelle an einer ganzen Zeile auf. Die eigene bleibt beim Scrollen stehen.
  function layout() {
    // Der Stimmzettel liegt rechts unten neben der Tafel, im schmalen Fenster mitten darin
    on(el, 'wahl', votes.on); soon.hidden = !net || votes.on;
    if (votes.el.parentNode !== (cx.narrow ? box : el)) {
      const at = document.activeElement;
      if (cx.narrow) row.before(votes.el); else el.append(votes.el);
      if (votes.el.contains(at)) at.focus({ preventScroll: true }); // beim Umhängen geht er sonst verloren
    }
    fit(head);
    cx.stamps?.place(fresh, note.clientWidth - title.offsetWidth - 60 * cx.u);
    tab.style.maxHeight = '';
    const line = T.el.tBodies[0].rows[0], over = scroll.scrollHeight - scroll.clientHeight;
    if (line && over >= 2) {
      const top = T.el.tHead.offsetHeight, one = line.offsetHeight, n = Math.max(2, Math.floor((scroll.clientHeight - top) / one));
      tab.style.maxHeight = `${tab.offsetHeight - scroll.clientHeight + top + n * one}px`;
    }
  }
  // Fläche, die die Endtafel frei lässt: daneben, im schmalen Fenster darüber. Bei einer Abstimmung ist es die Ecke zwischen Tafel, Blitzerfoto und Stimmzettel
  function area() {
    const r = cx.root.getBoundingClientRect(), b = box.getBoundingClientRect(), x = b.right - r.left + 20 * cx.u;
    if (cx.narrow) return { x: 0, y: 0, w: r.width, h: Math.max(80, b.top - r.top) };
    const end = votes.on && photo.el.getClientRects().length ? photo.el.getBoundingClientRect().left - r.left - 10 * cx.u : r.width;
    return { x, y: 0, w: Math.max(80, end - x), h: votes.on ? Math.max(80, votes.el.getBoundingClientRect().top - r.top) : r.height };
  }
  return {
    el, fit: layout,
    steer() { if (!armed && age >= 0.5) arm(true); }, // wer mit dem Controller wandert, spielt nicht mehr
    main: () => votes.main() ?? [...row.querySelectorAll('button')].find((b) => !b.hidden),
    update(dt, d) {
      age += dt; hands.key += dt;
      if (photo.set(d.photo, d.me) && votes.on) cx.ui.free = area(); // darf auch erst kommen, wenn die Tafel schon steht
      offer(d);
      if (votes.on) votes.clock(); else if (!soon.hidden) count();
      if (armed) { if (!hands.down.size) hands.early = false; return; }
      hands.idle = PAD.held ? 0 : hands.idle + dt; // der Controller meldet keine Ereignisse, dafür stimmt PAD.held immer
      const held = PAD.held || (hands.down.size > 0 && hands.idle < STUCK);
      css(row, '--q', held || calm ? '0' : Math.min(1, hands.idle / QUIET).toFixed(2));
      if (!held && hands.idle >= QUIET) arm(true);
    },
    area,
    close() { sign.finish(); if (el.contains(document.activeElement)) document.activeElement.blur(); }, // sonst landet WASD im Namen
    open(d) {
      if (!d) return;
      offer(d);
      const order = T.fill(d.fighters, d.me, true), me = d.me, i = order.indexOf(me);
      text(head, i === 0 ? 'Du hast geliefert' : i > 0 && i < 3 ? 'Fast geliefert' : i === order.length - 1 ? 'Hops gegangen' : `Platz ${i + 1} von ${order.length}`);
      text(side, [cx.ruleName(), cx.mapName()].filter(Boolean).join(', '));
      note.hidden = !me; if (me) sign.show(me.name);
      const best = cx.progress.best ??= {};
      if (me) {
        const beat = (id, v) => { if (me.twist?.stamps === false) return false; const old = best[id] ?? 0; if (v > old) best[id] = v; return v > old && old > 0; };
        const flow = me.stats?.flow, record = beat('flow', flow ?? 0);
        list.replaceChildren(...(flow === undefined ? [] : flowLine(flow, record, best.flow ?? 0)), ...(cx.rules === 'paket' ? [PARCELS, ...NOTE.slice(0, 5)] : NOTE).filter(([, , get]) => get(me) > 0).map(([id, name, get, show]) => {
          const v = get(me);
          return h('div', '', h('dt', '', name), beat(id, v) ? h('em', '', 'Rekord') : null, h('dd', '', show(v)));
        }));
        cx.saveProgress();
      }
      cx.stamps?.row(fresh);
      photo.set(d.photo, me, true);
      net = !!d.online || cx.net?.state === 'online';
      again.hidden = net;
      if (net) count();
      // Gegen Bots: Wer gewinnt, darf eine Stufe hoch, wer Letzter wird, eine runter
      const up = i === 0 ? 1 : i === order.length - 1 ? -1 : 0, steps = cx.levels.filter((l) => l.id !== 'auto'), at = steps.findIndex((l) => l.id === cx.settings.difficulty), solo = !net && order.some((f) => f.kind === 'bot');
      level = up && at >= 0 && solo ? steps[at + up] ?? null : null;
      const learn = !level && solo && at === 0 && i >= order.length / 2 && !(cx.progress.times[SCHOOL] > 0) && cx.maps.some((m) => m.id === SCHOOL); // leichter als Chillig geht nicht, aber hüpfen kann man lernen
      other.hidden = !level && !learn;
      if (learn) text(other, 'Zur Fahrschule');
      if (level) text(other, `${up > 0 ? 'Härter' : 'Leichter'}: ${level.name}`);
      there = solo ? nextMap(cx) : null;
      onward.hidden = !there;
      if (there) text(onward, `Weiter: ${there.name}`);
      if (el.contains(document.activeElement)) document.activeElement.blur(); // noch von der letzten Runde
      hands.idle = hands.key = age = 0; calm = still(); css(row, '--q', '0'); arm(false);
      layout();
    },
  };
}
