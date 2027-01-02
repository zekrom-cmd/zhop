// Menü mit dem Controller: springt zum nächsten Knopf in der gedrückten Richtung. Knöpfe und Stick liest js/pad.js, hier kommt nur an, was gemeint ist.
const SHOW = 'button, input:not(.hu-zahl)'; // die Zahl neben dem Schieber ist zum Tippen da, der Schieber selbst reicht
const BAR = '.hu-tabs, .hu-register', ON = '[aria-checked=true], [aria-selected=true], .hu-register .an'; // was oben kleben bleibt, wenn die Tafel rollt, und was gerade gilt
const PART = '.hu-stimmen, .hu-ende'; // liegen nebeneinander, mit Zeilen auf verschiedener Höhe
const WAY = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };

// Der nächste Kasten in Richtung way. Zur Seite nur, was auf gleicher Höhe liegt. Hoch und runter zählt erst die nächste Reihe, damit keine Zeile übersprungen wird,
// und darin, was am wenigsten danebenliegt, bei Gleichstand der linke. list = [{ x, y, w, h }], Ergebnis = Stelle darin oder -1
export function nearest(me, list, way) {
  const [dx, dy] = WAY[way], side = dx !== 0, s = dx + dy;
  const span = (r, along) => (along === side ? [r.x, r.x + r.w] : [r.y, r.y + r.h]), mid = ([a, b]) => (a + b) / 2;
  const A = span(me, true), B = span(me, false);
  const ahead = list.map((r, i) => {
    const a = span(r, true), b = span(r, false);
    return { i, a, b, gap: Math.max(0, s > 0 ? a[0] - A[1] : A[0] - a[1]), off: Math.max(0, b[0] - B[1], B[0] - b[1]), skew: Math.abs(mid(b) - mid(B)) };
  }).filter(({ a, off }) => (mid(a) - mid(A)) * s >= 3 && (s > 0 ? a[0] > mid(A) : a[1] < mid(A)) && !(side && off));
  const first = ahead.sort((p, q) => p.gap - q.gap)[0];
  if (!first) return -1;
  const row = side ? [first] : ahead.filter(({ a }) => Math.min(a[1], first.a[1]) - Math.max(a[0], first.a[0]) > Math.min(a[1] - a[0], first.a[1] - first.a[0]) / 2);
  const score = (o) => o.off * 3 + o.skew, best = Math.min(...row.map(score));
  return row.filter((o) => score(o) < best + 3).sort((p, q) => p.b[0] - q.b[0])[0].i;
}

// place() = { root, body?, main() }: worin gesprungen wird, was davon rollt und was zuerst dran ist. Ohne root gibt es hier nichts zu bedienen.
export function createNav(cx, place) {
  const list = (root) => [...root.querySelectorAll(SHOW)].filter((e) => !e.disabled && e.getClientRects().length && getComputedStyle(e).visibility === 'visible');
  // Gerechnet wird, als wäre die Tafel ganz ausgerollt. Sonst lägen die Reiter, die oben kleben, mitten zwischen den Zeilen.
  const rect = (e) => { const r = e.getBoundingClientRect(), { body } = place(); return { x: r.left, y: r.top + (body?.contains(e) && !e.closest(BAR) ? body.scrollTop : 0), w: r.width, h: r.height }; };
  const N = {
    focus(e) {
      if (!e) return false;
      cx.byKey = true; // der Rahmen soll auch danach zu sehen sein
      e.focus({ preventScroll: true, focusVisible: true });
      const { body } = place();
      if (!body?.contains(e)) e.closest('.hu-stack')?.contains(e) && e.scrollIntoView({ block: 'nearest' }); // in sehr flachen Fenstern rollt die Liste
      if (body?.contains(e) && !e.closest(BAR)) {
        const r = e.getBoundingClientRect(), b = body.getBoundingClientRect(), bar = (body.querySelector(BAR)?.offsetHeight ?? 0) + (body.querySelector('.hu-meldung.klebt')?.offsetHeight ?? 0), top = b.top + Math.max(76 * cx.u, bar + 24 * cx.u), low = b.bottom - 50 * cx.u; // unten läuft die Seite in einen Verlauf aus
        if (rect(e).y < rect(list(body).find((x) => !x.closest(BAR))).y + 3) body.scrollTop = 0; // oberste Reihe: Was darüber steht, gehört dazu
        else if (r.top < top) body.scrollTop -= top - r.top;
        else if (r.bottom > low) body.scrollTop += Math.min(r.bottom - low, r.top - top);
      }
      return true;
    },
    scroll(px) {
      const { body } = place();
      if (!body) return false;
      const was = body.scrollTop; body.scrollTop += px;
      return body.scrollTop !== was;
    },
    move(way) {
      const { root, main } = place();
      if (!root) return false;
      const all = list(root), at = document.activeElement;
      if (!all.includes(at)) return N.focus(main() ?? all[0]);
      const side = way === 'left' || way === 'right', bar = at.closest(BAR);
      if (side && at.type === 'range') {
        const min = Number(at.min), max = Number(at.max), step = Number(at.step) || 1, jump = Math.max(1, Math.round((max - min) / 20 / step)) * step, was = at.value;
        at.value = Number(was) + (way === 'right' ? jump : -jump);
        if (at.value !== was) at.dispatchEvent(new Event('input', { bubbles: true }));
        return at.value !== was;
      }
      if (side && bar) return N.tab(way === 'right' ? 1 : -1); // Reiter blättern gleich um
      if (way === 'up' && bar && N.scroll(-120 * cx.u)) return true; // wer die Stempelkarte hinuntergerollt ist, rollt erst wieder hoch
      const rest = all.filter((e) => e !== at && !bar?.contains(e)), near = (l) => l[nearest(rect(at), l.map(rect), way)], part = !side && at.closest(PART);
      const to = (part && near(rest.filter((e) => part.contains(e)))) || near(rest); // hoch und runter erst im eigenen Kasten
      if (!to) return way === 'up' ? N.scroll(-120 * cx.u) : way === 'down' ? N.scroll(120 * cx.u) : false;
      cx.sound('hover');
      const group = to.closest('[role=radiogroup], .hu-tabs, .hu-register');
      return N.focus((!group?.contains(at) && group?.querySelector(ON)) || to); // in eine Auswahl kommt man auf dem, was gilt
    },
    ok() {
      const { root, main } = place();
      if (!root) return false;
      const at = document.activeElement;
      if (!list(root).includes(at)) return N.focus(main() ?? list(root)[0]);
      if (at.tagName !== 'BUTTON') return false;
      cx.byKey = true; at.click();
      return true;
    },
    tab(by) {
      const { root } = place(), tabs = [...root?.querySelectorAll('[role=tab], .hu-register button') ?? []], me = document.activeElement, at = tabs.includes(me) ? me : tabs.find((t) => t.matches(ON));
      if (!at) return false;
      const to = tabs[(tabs.indexOf(at) + by + tabs.length) % tabs.length];
      to.click();
      return N.focus(to);
    },
  };
  return N;
}
