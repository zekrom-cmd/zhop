// Einstellungen: fünf Reiter, jede Änderung gilt sofort und wird gespeichert.
import { h, button, text, on, css, num } from './dom.js';
import { RANGES, fit, resetSettings, cm360 } from './settings.js';
import { ACTIONS, codeOf, label, learn, layoutReady, bind, unbind, missing } from './keys.js';
import { drawCross } from './aim.js';

/* ------------------------------------------------------ Bausteine für Zeilen */
export function controls(cx) {
  const S = cx.settings, all = [];
  const at = (path) => { const k = path.split('.'), last = k.pop(); return [k.reduce((o, x) => o[x], S), last, k[0] ?? last]; };
  const range = (path) => path.split('.').reduce((o, x) => o[x], RANGES);
  let n = 0;
  const C = {
    all,
    sync() { for (const f of all) f(); },
    // Schieber. o.type = Zahl auch zum Eintippen (für Leute, die ihren Wert kennen)
    slide(name, path, fmt = (v) => num(v), o = {}) {
      const [obj, key, group] = at(path), r = o.range ?? range(path), id = 'hu-f' + ++n + key;
      const input = h('input'), out = o.type ? h('input', 'hu-zahl') : h('output');
      input.type = 'range'; input.id = id; input.min = r.min; input.max = r.max; input.step = r.step;
      const log = o.log; // feinere Schritte unten: aus 0..1000 wird der Wert
      if (log) { input.min = 0; input.max = 1000; input.step = 1; }
      const toPos = (v) => (log ? Math.round(1000 * Math.log(v / r.min) / Math.log(r.max / r.min)) : v);
      const toVal = (p) => (log ? r.min * (r.max / r.min) ** (p / 1000) : p);
      const note = o.note ? h('small') : null;
      const show = () => {
        const v = obj[key];
        input.value = toPos(v);
        css(input, '--v', `${((toPos(v) - input.min) / (input.max - input.min) * 100).toFixed(1)}%`);
        if (o.type) { if (document.activeElement !== out) out.value = num(v, 2); } else text(out, fmt(v));
        if (note) text(note, o.note(v));
      };
      const set = (v) => { obj[key] = fit(r, v); show(); cx.changed(group); };
      input.addEventListener('input', () => set(toVal(Number(input.value))));
      input.addEventListener('dblclick', () => { resetOne(path); show(); cx.changed(group); });
      if (o.type) {
        out.type = 'text'; out.inputMode = 'decimal'; out.setAttribute('aria-label', name);
        out.addEventListener('focus', () => out.select());
        out.addEventListener('change', () => { const v = Number(out.value.replace(',', '.')); if (v > 0) set(v); out.value = num(obj[key], 2); });
        out.addEventListener('keydown', (e) => { if (e.key === 'Enter') out.blur(); });
      }
      const lab = h('label', '', name); lab.htmlFor = id;
      all.push(show); show();
      return h('div', 'hu-zeile', lab, input, out, note);
    },
    toggle(name, path, info) {
      const [obj, key, group] = at(path), b = button('hu-schalter', ''), lab = h('span', 'hu-l', name);
      b.setAttribute('role', 'switch'); b.setAttribute('aria-label', name);
      const show = () => b.setAttribute('aria-checked', String(!!obj[key]));
      b.addEventListener('click', () => { obj[key] = !obj[key]; show(); cx.sound('click'); cx.changed(group); });
      all.push(show); show();
      return h('div', 'hu-zeile kurz', lab, b, info ? h('small', '', info) : null);
    },
    pick(name, path, items, done) {
      const [obj, key, group] = at(path), w = h('div', 'hu-wahl'), lab = h('span', 'hu-l', name);
      w.setAttribute('role', 'radiogroup'); w.setAttribute('aria-label', name);
      const bs = items.map(([v, t]) => { const b = button('', t, () => { obj[key] = v; show(); cx.sound('click'); cx.changed(group); done?.(v); }); b.setAttribute('role', 'radio'); return b; });
      const show = () => bs.forEach((b, i) => b.setAttribute('aria-checked', String(obj[key] === items[i][0])));
      w.append(...bs); arrows(w);
      all.push(show); show();
      return h('div', 'hu-zeile', lab, w);
    },
  };
  const resetOne = (path) => { const [obj, key, group] = at(path); const old = structuredClone(S); resetSettings(S, { sens: 'maus', adsSens: 'maus', fov: 'bild', shake: 'bild', volume: 'ton', hudSize: 'hud', crosshair: 'fadenkreuz' }[group]); const v = obj[key]; restore(S, old); at(path)[0][key] = v; };
  return C;
}
function restore(to, from) { for (const k in from) if (from[k] && typeof from[k] === 'object' && !Array.isArray(from[k])) restore(to[k], from[k]); else to[k] = from[k]; }

// Pfeiltasten wandern in einer Gruppe von Knöpfen
export function arrows(group) {
  group.addEventListener('keydown', (e) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!step) return;
    const list = [...group.querySelectorAll('button')], i = list.indexOf(document.activeElement);
    if (i < 0) return;
    e.preventDefault();
    list[(i + step + list.length) % list.length].focus();
  });
}

/* --------------------------------------------------------------- Seiten */
const TABS = [['maus', 'Maus'], ['tasten', 'Tasten'], ['bild', 'Bild und Ton'], ['fadenkreuz', 'Fadenkreuz'], ['hud', 'Anzeige']];
const COLORS = [['#ffffff', 'Weiß'], ['#f2ae1e', 'Gelb'], ['#35e0ff', 'Cyan'], ['#5dff6a', 'Grün'], ['#ff5a3c', 'Rot'], ['#ff6ad5', 'Pink'], ['#1a2229', 'Schwarz']];
const pct = (v) => `${Math.round(v * 100)} %`;

export function createOptions(cx) {
  const S = cx.settings, body = h('div'), tabs = h('div', 'hu-tabs'), page = h('div');
  tabs.setAttribute('role', 'tablist');
  const bs = TABS.map(([id, name]) => { const b = button('', name, () => { cx.sound('click'); open(id); }); b.setAttribute('role', 'tab'); return b; });
  tabs.append(...bs); arrows(tabs);
  body.append(tabs, page);
  let now = 'maus', stop = null;

  const reset = (group) => button('hu-knopf still', 'Zurücksetzen', () => {
    for (const k of new Set([group, ...(group === 'bild' ? ['ton'] : [])].flatMap((g) => resetSettings(S, g)))) cx.changed(k);
    cx.sound('back'); open(group);
  });
  const pages = {
    maus: (C) => [
      C.slide('Empfindlichkeit', 'sens', null, { type: true, log: true, note: (v) => `Gleicher Wert wie in CS2 und Valve-Spielen. Volle Drehung: ${num(cm360(v), 1)} cm bei 800 DPI` }),
      C.slide('Beim Zielen', 'adsSens', pct, { note: () => 'Faktor, wenn du durchs Visier schaust' }),
      C.toggle('Maus umkehren', 'invert', 'Maus nach vorn schaut nach unten'),
    ],
    bild: (C) => [
      C.slide('Lautstärke', 'volume', pct),
      C.slide('Sichtfeld', 'fov', (v) => `${v}°`, { note: () => 'Mehr Grad zeigen mehr Umgebung und fühlen sich schneller an' }),
      C.pick('Grafik', 'quality', [['niedrig', 'Niedrig'], ['mittel', 'Mittel'], ['hoch', 'Hoch']]),
      C.slide('Kamerawackeln', 'shake', pct),
      cx.features.fps ? C.toggle('Bildrate anzeigen', 'fps') : null,
      h('div', 'hu-zeile kurz', h('span', 'hu-l', 'Vollbild'), button('hu-knopf blau', 'Umschalten', () => cx.ui.onFullscreen?.()), h('small', '', 'Geht auch mit F. Im Vollbild schließt Strg+W nicht aus Versehen den Tab.')),
    ],
    hud: (C) => [
      C.slide('Größe der Anzeige', 'hudSize', pct),
      C.toggle('Killfeed', 'feed', 'Wer wen erwischt hat, oben rechts'),
      C.toggle('Schadenszahlen', 'numbers'),
      C.toggle('Rote Ränder bei Treffern', 'flashes', 'Aus: nur noch ein schwacher Rand bei wenig Leben'),
      C.toggle('Tipps fürs Movement', 'tips', 'Zeigt dir nach und nach jede Technik'),
      cx.tipsReset() ? h('div', 'hu-zeile kurz', h('span', 'hu-l', 'Tipps von vorn'), button('hu-knopf still', 'Neu anfangen', (e) => { cx.tipsReset()(); S.tips = true; C.sync(); cx.changed('tips'); text(e.target, 'Erledigt'); })) : null,
    ],
    fadenkreuz: (C) => {
      const view = h('canvas'), box = h('div', 'hu-probe', view), c = view.getContext('2d');
      const paint = () => {
        const d = Math.min(3, devicePixelRatio || 1), w = 260, H = 150;
        view.width = w * d; view.height = H * d; view.style.width = w + 'px'; view.style.height = H + 'px';
        c.setTransform(d, 0, 0, d, 0, 0);
        drawCross(c, w / 2, H / 2, S.crosshair, 5);
      };
      C.all.push(paint);
      const colors = h('div', 'hu-farben');
      colors.setAttribute('role', 'radiogroup'); colors.setAttribute('aria-label', 'Farbe');
      const cs = COLORS.map(([v, name]) => { const b = button('', '', () => { S.crosshair.color = v; cx.sound('click'); show(); cx.changed('crosshair'); }); b.style.setProperty('--f', v); b.setAttribute('role', 'radio'); b.setAttribute('aria-label', name); b.title = name; return b; });
      const show = () => cs.forEach((b, i) => b.setAttribute('aria-checked', String(S.crosshair.color.toLowerCase() === COLORS[i][0])));
      colors.append(...cs); arrows(colors); C.all.push(show); show();
      const rows = [
        C.pick('Form', 'crosshair.style', [['kreuz', 'Kreuz'], ['punkt', 'Punkt'], ['kreis', 'Kreis'], ['winkel', 'Winkel']]),
        h('div', 'hu-zeile', h('span', 'hu-l', 'Farbe'), colors),
        C.slide('Größe', 'crosshair.size'), C.slide('Lücke', 'crosshair.gap'), C.slide('Dicke', 'crosshair.width', (v) => num(v, v % 1 ? 1 : 0)),
        C.toggle('Punkt in der Mitte', 'crosshair.dot'), C.toggle('Dunkler Rand', 'crosshair.outline'), C.toggle('Zeigt die Streuung', 'crosshair.dynamic', 'Wird größer, wenn die Waffe streut'),
      ];
      cx.onCross = paint;
      setTimeout(paint);
      return [box, ...rows];
    },
    tasten: () => keyPage(),
  };

  /* ---- Tasten belegen ---- */
  function keyPage() {
    const msg = h('div', 'hu-meldung'), list = h('div'), cells = [];
    msg.setAttribute('role', 'status');
    let wait = null;
    const redraw = () => { for (const [b, id, i] of cells) { const code = S.keys[id][i]; text(b, code ? label(code) : ''); on(b, 'wartet', false); b.setAttribute('aria-label', `${ACTIONS.find((a) => a.id === id).name}, ${i ? 'zweite' : 'erste'} Taste: ${code ? label(code) : 'frei'}`); } };
    const say = (t, good) => { text(msg, t); on(msg, 'gut', good); };
    const end = () => { wait = null; cx.capture(null); redraw(); };
    function start(b, id, i) {
      if (wait) end();
      wait = { b, id, i };
      on(b, 'wartet', true); text(b, 'Taste drücken');
      say('Esc bricht ab, Entf macht das Feld leer.', true);
      cx.capture((e) => {
        if (e.type === 'keydown') {
          if (e.code === 'Escape') { say(''); end(); return true; }
          if (e.code === 'Delete' || e.code === 'Backspace') { unbind(S, id, i); say(''); end(); cx.changed('keys'); return true; }
          learn(e);
        }
        const code = codeOf(e);
        if (!code) return true;
        const r = bind(S, id, i, code);
        if (!r.ok) { say(r.error); return true; }
        end(); cx.changed('keys'); cx.sound('click');
        const free = missing(S).map((a) => ACTIONS.find((x) => x.id === a).name);
        say(r.taken ? `${label(code)} gehörte zu „${ACTIONS.find((a) => a.id === r.taken)?.name ?? r.taken}“ und ist jetzt umgezogen.${free.length ? ` Ohne Taste: ${free.join(', ')}.` : ''}` : free.length ? `Ohne Taste: ${free.join(', ')}.` : '', !free.length);
        return true;
      });
    }
    let group = '';
    for (const a of ACTIONS) {
      if (a.group !== group) { group = a.group; list.append(h('h3', '', group)); }
      const row = h('div', 'hu-taste', h('span', '', a.name));
      for (const i of [0, 1]) { const b = button('', '', () => start(b, a.id, i)); cells.push([b, a.id, i]); row.append(b); }
      list.append(row);
    }
    redraw();
    Promise.resolve(layoutReady).then(() => { if (list.isConnected && !wait) redraw(); });
    stop = () => { if (wait) end(); };
    return [h('p', '', 'Klick auf ein Feld und drück die neue Taste. Jede Aktion kann zwei haben.'), msg, list];
  }

  function open(id = now) {
    stop?.(); stop = null; cx.onCross = null; now = id;
    bs.forEach((b, i) => { b.setAttribute('aria-selected', String(TABS[i][0] === id)); b.tabIndex = TABS[i][0] === id ? 0 : -1; });
    const C = controls(cx), rows = pages[id](C).filter(Boolean);
    page.replaceChildren(...rows, h('div', 'hu-reihe', reset(id)));
    page.lastChild.style.marginTop = 'calc(var(--u)*22)';
    if (body.parentNode) body.parentNode.scrollTop = 0;
  }
  return { el: body, open, close() { stop?.(); stop = null; } };
}
