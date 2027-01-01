// Ein Container im Menü: Knopf mit Beschriftung und Wert. Die Tiefe (Oberseite, Türseite) malt style.js.
import { h, button, text, fit } from './dom.js';

export function box(cls, label, value, fn) {
  const small = h('small', '', label), b = h('b', '', value), front = h('span', 'hu-front', small, b);
  const el = fn ? button('hu-box ' + cls, '', fn) : h('div', 'hu-box ' + cls);
  el.append(front);
  // Lange Werte werden kleiner statt abgeschnitten
  el.fit = () => fit(b);
  el.set = (v, title = label) => {
    if (b._t === v && small._t === title) return;
    text(b, v); text(small, title); small.hidden = !title;
    el.setAttribute('aria-label', title ? `${title}: ${v}` : v);
    if (b.isConnected) el.fit();
  };
  el.set(value ?? '');
  return el;
}

// Reihen von oben nach unten. Obere Container liegen über unteren, rechte über linken.
export function stack(rows) {
  const el = h('div', 'hu-stack');
  rows.forEach((row, i) => row.forEach((b, k) => {
    const fromBottom = rows.length - 1 - i;
    b.style.zIndex = fromBottom * 2 + k;
    b.style.setProperty('--r', fromBottom);
    if (row.length === 1) b.classList.add('ganz');
    el.append(b);
  }));
  el.fit = () => { for (const r of rows) for (const b of r) b.fit?.(); };
  el.enter = () => { el.classList.remove('neu'); void el.offsetWidth; el.classList.add('neu'); };
  return el;
}

// Tafel, die ein Kran ins Bild lässt
export function board({ title, color = 'var(--dunkel)', ink = 'var(--weiss)', close = 'Fertig', onClose }) {
  const h2 = h('h2', '', title), body = h('div', 'hu-body');
  const el = h('section', 'hu-board', h('header', '', h2, button('hu-zu', close, onClose)), body);
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', title);
  el.style.setProperty('--c', color);
  el.style.setProperty('--t', ink);
  el.body = body;
  return el;
}
