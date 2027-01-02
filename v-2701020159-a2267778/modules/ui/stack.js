// Die Menüliste: Zeilen mit Zeichen, Name und Wert, dazu die Tafel, die daneben aufgeht. Das Aussehen steht in style.js.
import { h, button, text, fit } from './dom.js';

export function box(cls, label, value, fn, icon) {
  const small = h('small'), b = h('b', '', value), front = h('span', 'hu-front', small, b);
  const el = fn ? button('hu-box ' + cls, '', fn) : h('div', 'hu-box ' + cls);
  el.append(...[icon?.(), front].filter(Boolean));
  // Lange Werte werden kleiner statt abgeschnitten
  el.fit = () => fit(b);
  let was = null;
  el.set = (v, title = label) => {
    if (b._t === v && was === title) return;
    was = title; text(b, v); small.hidden = !title;
    // „Karte, 3 neu“: Das Neue steht als Schildchen daneben. Der Text bleibt ganz, nur das Komma sieht man nicht.
    const [, name, news] = /^(.*), (\d+ neu)$/.exec(title) ?? [];
    small.replaceChildren(...(news ? [name, h('i', '', ', '), h('em', '', news)] : [title]));
    el.setAttribute('aria-label', title ? `${title}: ${v}` : v);
    if (b.isConnected) el.fit();
  };
  el.set(value ?? '');
  return el;
}

// Gruppen von oben nach unten, mit einer Linie dazwischen. Vor der ersten, die mit einem Namen oder einem großen Knopf beginnt, steht keine.
export function stack(groups) {
  const el = h('div', 'hu-stack', groups.map((g) => h('div', g.some((b) => b.matches('.hoch, .hu-namebox')) ? 'hu-gruppe vorn' : 'hu-gruppe', g)));
  el.fit = () => { for (const g of groups) for (const b of g) b.fit?.(); };
  el.enter = () => { el.classList.remove('neu'); void el.offsetWidth; el.classList.add('neu'); };
  return el;
}

// Tafel neben der Liste
export function board({ title, icon, close = 'Fertig', onClose }) {
  const body = h('div', 'hu-body'), el = h('section', 'hu-board', h('header', '', icon?.(), h('h2', '', title), button('hu-zu', close, onClose)), body);
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', title);
  el.body = body;
  return el;
}
