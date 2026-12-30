// Rangliste auf Tab, Todesbild und Rundenende
import { RULES } from '../../js/game.js';
import { LEVELS } from '../../js/flow.js';
import { h, button, text, on, css, num, times, clock, fit } from './dom.js';
import { ICONS, gun, setGun } from './icons.js';
import { byRank, kmh, ticks } from './hud.js';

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
  return {
    el,
    fill(fighters, me, over) {
      const list = [...fighters].sort(byRank), net = list.some((f) => Number.isFinite(f.ping));
      heads[7].hidden = !net; on(el, 'net', net);
      list.forEach((f, i) => {
        const r = row(i), c = r.cells_;
        if (r.parentNode !== body || body.children[i] !== r) body.append(r);
        on(r, 'ich', f === me); on(r, 'tot', !f.alive && !over);
        text(c[0], String(i + 1)); text(r.name, f.name); css(r.tab, '--f', cx.colorOf(f));
        text(c[2], num(f.score)); text(c[3], String(f.kills)); text(c[4], String(f.deaths));
        text(c[5], String(f.best ?? 0)); text(c[6], String(kmh(f.top ?? 0))); text(c[7], Number.isFinite(f.ping) ? `${Math.round(f.ping)} ms` : f.kind === 'bot' || f.bot ? 'Bot' : '');
        c[7].hidden = !net;
      });
      for (let i = list.length; i < rows.length; i++) rows[i].remove();
      return list;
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
  cx.bus.on('match', (d) => { if (!d?.replay && d?.phase === 'play') { seen = new Map(); last = null; } });
  return {
    el,
    open() {
      const L = last, water = L && !(L.d.slot >= 0), self = L && !L.k && !water;
      text(head, water ? 'Baden gegangen' : self ? 'Selbst geliefert' : 'Hops gegangen');
      // Neu einhängen, damit der Stempel jedes Mal fällt
      card.replaceChildren(head, from, note);
      from.hidden = !L;
      if (!L) return;
      css(from, '--f', L.k ? cx.colorOf(L.k) : 'var(--blau)');
      text(who, L.k ? L.name : self ? 'Das war deine eigene Rakete' : 'Das Hafenbecken war schneller');
      arm.hidden = !L.k || water; wet.toggleAttribute('hidden', !L.k || !water);
      if (!arm.hidden) setGun(arm, L.d.slot);
      more.hidden = !L.k;
      const shot = L.k && cx.pics.ready(`skin:${cx.skinOf(L.k)?.id}`);
      face.hidden = !shot; from.classList.toggle('bild', !!shot);
      if (shot) { // Kopf und Schultern aus dem Bild der ganzen Figur
        const w = shot.width; face.width = face.height = Math.round(w * 0.62);
        face.getContext('2d').drawImage(shot, w * 0.19, 0, w * 0.62, w * 0.62, 0, 0, face.width, face.height);
      }
      if (L.k) text(more, `${water ? 'Hat dich baden geschickt' : `${L.d.head ? 'Kopftreffer aus' : 'Aus'} ${num(L.dist)} m`}, hatte noch ${L.hp} Leben`);
      text(note, L.times > 2 ? `Schon das ${L.times}. Mal von ${L.name}` : '');
    },
    update(dt, d) {
      const left = d.respawn ?? 0;
      css(bar, 'transform', `scaleX(${Math.min(1, Math.max(0, 1 - left / RULES.respawn)).toFixed(3)})`);
      text(tip, left < RULES.respawn - 0.7 ? 'Klick oder Leertaste: sofort weiter' : 'Gleich geht es weiter');
    },
  };
}

/* ------------------------------------------------------------ Rundenende */
// Was auf dem Lieferschein steht: Schlüssel für den Rekord, Name, Wert aus dem Kämpfer, Ausgabe
const NOTE = [
  ['speed', 'Spitze', (f) => kmh(f.top ?? 0), (v) => `${v} km/h`],
  ['chain', 'Perfekte Hops am Stück', (f) => f.stats?.chain ?? 0, String],
  ['streak', 'Kills am Stück', (f) => f.best ?? 0, String],
  ['walls', 'Walljumps am Stück', (f) => f.stats?.walls ?? 0, String],
  ['air', 'Längster Flug', (f) => f.stats?.air ?? 0, (v) => `${num(v, 1)} s`],
  ['surf', 'Längster Surf', (f) => f.stats?.surf ?? 0, (v) => `${num(v, 1)} s`],
];

// Oberste Zeile: der Goldbalken aus dem Spiel mit der besten Stufe der Runde. Wer ihn noch nicht ausgereizt hat, liest darunter, wofür er da ist.
function flowLine(level, record, best) {
  const bar = h('i'), L = LEVELS[level] ?? LEVELS[0];
  bar.style.transform = `scaleX(${level > 0 ? Math.min(1, level / (LEVELS.length - 1)) : 0})`;
  const line = h('div', 'ganz', h('dt', '', 'Bester Schwung'), h('span', 'hu-gold', bar, ticks()), record ? h('em', '', 'Rekord') : null, h('dd', '', level > 0 ? `${L.name}, Kills ${times(L.mult)}` : 'Noch keiner'));
  return best < 3 ? [line, h('p', '', `Tricks in Folge füllen den Balken, dann zählt jeder Kill mehr, bis ${times(LEVELS.at(-1).mult)}.`)] : [line];
}

export function createEnd(cx) {
  const T = table(cx), head = h('h1'), side = h('span'), list = h('dl'), note = h('section', 'hu-schein', h('h3', '', 'Dein Lieferschein'), list);
  const again = button('hu-knopf rot', 'Nochmal', () => { cx.sound('start'); cx.play(); }), menu = button('hu-knopf', 'Menü', () => { cx.sound('back'); cx.leave(); });
  const scroll = h('div', 'hu-scroll', T.el), tab = h('section', 'hu-tab', h('header', '', h('h2', '', 'Endstand'), side), scroll);
  const box = h('div', 'hu-ende', head, tab, note, h('div', 'hu-reihe', again, menu));
  const el = h('div', 'hu-layer', box);
  // Passen nicht alle Zeilen hin, hört die Tabelle an einer ganzen Zeile auf. Die eigene bleibt beim Scrollen stehen.
  function layout() {
    fit(head);
    tab.style.maxHeight = '';
    const row = T.el.tBodies[0].rows[0], over = scroll.scrollHeight - scroll.clientHeight;
    if (!row || over < 2) return;
    const top = T.el.tHead.offsetHeight, one = row.offsetHeight, n = Math.max(2, Math.floor((scroll.clientHeight - top) / one));
    tab.style.maxHeight = `${tab.offsetHeight - scroll.clientHeight + top + n * one}px`;
  }
  return {
    el, fit: layout,
    // Fläche, die die Endtafel frei lässt: daneben, im schmalen Fenster darüber
    area() {
      const r = cx.root.getBoundingClientRect(), b = box.getBoundingClientRect(), x = b.right - r.left + 20 * cx.u;
      return cx.narrow ? { x: 0, y: 0, w: r.width, h: Math.max(80, b.top - r.top) } : { x, y: 0, w: Math.max(80, r.width - x), h: r.height };
    },
    open(d) {
      if (!d) return;
      const order = T.fill(d.fighters, d.me, true), me = d.me, i = order.indexOf(me);
      text(head, i === 0 ? 'Du hast geliefert' : i > 0 && i < 3 ? 'Fast geliefert' : i === order.length - 1 ? 'Hops gegangen' : `Platz ${i + 1} von ${order.length}`);
      text(side, cx.mapName());
      note.hidden = !me;
      const best = cx.progress.best ??= {};
      if (me) {
        const beat = (id, v) => { const old = best[id] ?? 0; if (v > old) best[id] = v; return v > old && old > 0; };
        const flow = me.stats?.flow, record = beat('flow', flow ?? 0);
        list.replaceChildren(...(flow === undefined ? [] : flowLine(flow, record, best.flow ?? 0)), ...NOTE.map(([id, name, get, show]) => {
          const v = get(me);
          return h('div', '', h('dt', '', name), beat(id, v) ? h('em', '', 'Rekord') : null, h('dd', '', v > 0 ? show(v) : '–'));
        }));
        cx.saveProgress();
      }
      layout();
      // Online läuft die nächste Runde von allein los
      again.hidden = !!d.online;
      // Nicht sofort, sonst startet die Leertaste vom letzten Hop gleich die nächste Runde
      if (!again.hidden) setTimeout(() => { if (el.classList.contains('an')) again.focus({ preventScroll: true }); }, 600);
    },
  };
}
