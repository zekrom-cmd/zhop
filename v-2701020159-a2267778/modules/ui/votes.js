// Stimmzettel auf der Endtafel: Im eigenen Raum wählen nach der Runde alle zusammen, welche Spielart und welche Karte als Nächstes kommt.
// Der Raum schickt nach jeder Stimme den ganzen Stand als Ereignis 'votes' (README.md). Gezählt und entschieden wird nur dort. Hier steht nichts, was er noch nicht gesagt hat, auch nicht die eigene Stimme.
import { h, button, text, on, css } from './dom.js';
import { SIGNS } from './menu.js';
import { arrows, tabStop } from './options.js';
import { stamp } from './stamps.js';

const SLAM = [0, 380]; // ms: Erst fällt der Stempel auf die Spielart, dann auf die Karte

// moved: Der Zettel ist gekommen oder gegangen, die Endtafel muss Platz machen
export function createVotes(cx, moved) {
  const first = h('i'), rest = h('b'), side = h('span', '', first, rest), same = button('hu-knopf', 'Nochmal dasselbe', again);
  const head = h('header', '', h('h2', '', 'Nächste Runde'), side, same);
  const lists = [ballot('rules', 'Spielart', (m) => SIGNS[m.id]?.()), ballot('map', 'Karte', (m) => cx.pics.frame(cx.pics.map(m)))];
  const el = h('section', 'hu-stimmen', head, lists.map((l) => l.el));
  el.hidden = true; el.setAttribute('aria-label', 'Abstimmung über die nächste Runde');
  // V = letzter Stand aus dem Raum, at = wann er kam. moving: Nach der Abstimmung lädt eine andere Karte. open: Mit Tab kommt man hinein.
  let V = null, at = 0, moving = '', open = false;
  const own = (key) => Object.keys(V[key]).find((id) => V[key][id].includes('me')), name = (id) => (id === 'me' ? 'du' : cx.nameOf(id));

  function send(d) { cx.sound('click'); cx.ui.onVote?.(d); }
  function again() { if (V && !V.next && !isSame()) send({ map: cx.mapId, rules: cx.rules }); }
  function isSame() { return own('map') === cx.mapId && own('rules') === cx.rules; }

  // Eine der beiden Fragen. Pfeiltasten wandern nur, sonst ginge jeder Schritt an alle.
  function ballot(key, title, picture) {
    const el = h('div', 'hu-zettel ' + key), tiles = new Map();
    el.setAttribute('role', 'radiogroup'); el.setAttribute('aria-label', title); arrows(el, false);
    let ids = '';
    function tile(m) {
      const pile = h('span', 'hu-stapel'), n = h('u'), box = h('span', 'hu-zahlt', pile, n), b = button('hu-stimme', '', () => { if (V && !V.next && own(key) !== m.id) send({ [key]: m.id }); });
      b.append(picture(m) ?? '', h('b', '', m.name), box);
      b.setAttribute('role', 'radio'); if (m.text || m.info) b.title = m.text ?? m.info;
      return { b, m, pile, n, box, mark: null };
    }
    return {
      el, key, title, get size() { return tiles.size; }, has: (id) => tiles.has(id),
      // Neu gebaut wird nur, wenn etwas anderes zur Wahl steht. Sonst wäre bei jeder Stimme der Fokus weg.
      offer(list, all) {
        if (ids === list.join()) return;
        ids = list.join(); tiles.clear();
        for (const id of list) { const m = all.find((m) => m.id === id); if (m) tiles.set(id, tile(m)); }
        el.replaceChildren(...[...tiles.values()].map((t) => t.b));
      },
      paint(fresh, delay) {
        const won = V.next?.[key], most = V[key][won]?.length ?? 0, why = !most ? 'Bleibt so' : Object.values(V[key]).filter((l) => l.length === most).length > 1 ? 'Ausgelost' : 'Gewählt';
        for (const [id, t] of tiles) {
          const { b, m, pile, n, box } = t;
          const who = V[key][id] ?? [], mine = who.includes('me');
          b.setAttribute('aria-checked', String(mine)); b.setAttribute('aria-disabled', String(!!V.next));
          b.setAttribute('aria-label', who.length ? `${m.name}, ${who.length === 1 ? '1 Stimme' : `${who.length} Stimmen`}: ${who.map(name).join(', ')}` : m.name);
          while (pile.childElementCount > who.length) pile.lastChild.remove();
          who.forEach((id, i) => css(pile.children[i] ?? pile.appendChild(h('i')), '--f', cx.colorOf(cx.byId.get(id))));
          css(pile, '--n', String(Math.max(3, Math.ceil(who.length / 3)))); text(n, who.length ? String(who.length) : ''); on(box, 'leer', !who.length);
          on(b, 'sieg', won === id); on(b, 'raus', won !== undefined && won !== id);
          if (won !== id) { t.mark?.remove(); t.mark = null; } else if (!t.mark) { t.mark = stamp({ id: 'wahl' + key, name: why }, fresh); t.mark.style.animationDelay = `${170 + delay}ms`; b.append(t.mark); }
        }
        tabs();
      },
    };
  }
  function tabs() { for (const { el } of lists) if (open) tabStop(el); else for (const b of el.children) b.tabIndex = -1; same.tabIndex = open ? 0 : -1; }

  function clock() {
    if (V.next) { text(first, ''); text(rest, moving ? `${moving} lädt` : 'Gleich geht es weiter'); return; }
    const left = V.left - (Date.now() - at) / 1000, asked = lists.filter((l) => !l.el.hidden), open = asked.filter((l) => !own(l.key));
    const done = Object.values(V[asked[0].key]).flat().filter((id) => asked.every((l) => Object.values(V[l.key]).flat().includes(id))).length, all = V.voters ?? done;
    text(rest, left > 0 ? `noch ${Math.ceil(left)} s` : 'Wird ausgezählt');
    text(first, !(left > 0) ? '' : open.length === asked.length ? 'Stimm ab, ' : open.length ? `Jetzt die ${open[0].title}, ` : done < all ? `${done} von ${all} fertig, ` : 'Alle fertig, ');
  }
  const P = {
    el, clock,
    get on() { return !el.hidden; },
    tab(v) { open = v; tabs(); },
    // Worauf der Controller zuerst steht
    main: () => (el.hidden || V.next ? null : el.querySelector('[aria-checked=true]') ?? el.querySelector('[role=radio]')),
  };
  function drop() { V = null; if (!el.hidden) { el.hidden = true; moved(); } }
  cx.bus.on('votes', (d) => {
    if (d.replay) return;
    const seen = V && !V.next && !el.hidden, was = el.hidden;
    if (d.next && d.next.map !== V?.next?.map) moving = d.next.map === cx.mapId ? '' : cx.maps.find((m) => m.id === d.next.map)?.name ?? '';
    V = { ...d, map: d.map ?? {}, rules: d.rules ?? {} }; at = Date.now();
    lists[0].offer(d.modes ?? [], cx.modes); lists[1].offer(d.maps ?? [], cx.maps);
    for (const l of lists) l.el.hidden = l.size < 2;
    el.hidden = lists.every((l) => l.el.hidden);
    if (el.hidden) { if (!was) moved(); return; }
    const fresh = !!d.next && !!seen;
    lists.forEach((l, i) => l.paint(fresh, SLAM[i]));
    same.hidden = !!d.next || !lists[0].has(cx.rules) || !lists[1].has(cx.mapId); same.setAttribute('aria-pressed', String(isSame()));
    if (fresh && cx.mode === 'end') for (const ms of SLAM) setTimeout(() => cx.sound('stamp'), ms + 300);
    clock();
    if (was) moved();
  });
  cx.bus.on('match', (d) => { if (!d.replay && d.phase === 'play') drop(); });
  cx.bus.on('net', (d) => { if (d.state !== 'online' && d.state !== 'lost') drop(); });
  return P;
}
