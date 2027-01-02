// Einstellungen: sechs Reiter, jede Änderung gilt sofort und wird gespeichert.
import { h, button, text, on, css, num } from './dom.js';
import { RANGES, fit, resetSettings, cm360 } from './settings.js';
import { ACTIONS, codeOf, label, learn, layoutReady, bind, unbind, missing, bindPad, missingPad } from './keys.js';
import { createRange } from './range.js';
import { PAD, padName } from '../../js/pad.js';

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
        input.setAttribute('aria-valuetext', o.type ? num(v, 2) : fmt(v));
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
      const show = () => { bs.forEach((b, i) => b.setAttribute('aria-checked', String(obj[key] === items[i][0]))); tabStop(w); };
      w.append(...bs); arrows(w);
      all.push(show); show();
      return h('div', 'hu-zeile', lab, w);
    },
  };
  const resetOne = (path) => { const [obj, key, group] = at(path); const old = structuredClone(S); resetSettings(S, { sens: 'maus', adsSens: 'maus', scopeSens: 'maus', padScope: 'pad', padSens: 'pad', padInvert: 'pad', padAim: 'pad', padRumble: 'pad', padDead: 'pad', padKeys: 'pad', fov: 'bild', shake: 'bild', volume: 'ton', music: 'ton', voice: 'ton', hudSize: 'hud', crosshair: 'fadenkreuz' }[group]); const v = obj[key]; restore(S, old); at(path)[0][key] = v; };
  return C;
}
function restore(to, from) { for (const k in from) if (from[k] && typeof from[k] === 'object' && !Array.isArray(from[k])) restore(to[k], from[k]); else to[k] = from[k]; }

// Auswahlgruppen und Reiter, wie man sie von Radioknöpfen kennt: Pfeiltasten wandern und wählen gleich aus, Pos1 und Ende springen.
// In einem Raster gehen hoch und runter in die nächste Reihe. Bei Reitern rollen sie weiter die Seite. Mit pick = false wandern sie nur.
export function arrows(group, pick = true) {
  const tabs = group.getAttribute('role') === 'tablist';
  group.addEventListener('keydown', (e) => {
    const list = [...group.querySelectorAll('button')], n = list.length, i = list.indexOf(document.activeElement);
    const to = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: n - 1, ...(!tabs && { ArrowDown: i + 1, ArrowUp: i - 1 }) }[e.key];
    if (i < 0 || to === undefined || e.altKey || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    const b = (/Up|Down/.test(e.key) && nextRow(list, i, e.key === 'ArrowDown')) || list[(to + n) % n];
    if (b !== list[i]) { b.focus(); if (pick) b.click(); }
  });
}
// Der Knopf in der Reihe darunter oder darüber, dessen Mitte am nächsten liegt. Nach der letzten Reihe kommt die erste. Steht alles nebeneinander, gibt es keinen.
function nextRow(list, i, down) {
  const at = list.map((b) => { const q = b.getBoundingClientRect(); return { b, x: q.left + q.width / 2, y: q.top, h: q.height / 2 }; }), me = at[i];
  const other = at.filter((o) => Math.abs(o.y - me.y) > me.h), beyond = other.filter((o) => o.y > me.y === down), from = beyond.length ? beyond : other;
  const y = Math[down ? 'min' : 'max'](...from.map((o) => o.y));
  return from.filter((o) => Math.abs(o.y - y) < o.h).sort((a, b) => Math.abs(a.x - me.x) - Math.abs(b.x - me.x))[0]?.b;
}
// Mit Tab kommt man nur zur gewählten Option, ohne Wahl zur ersten
export function tabStop(group) {
  const all = [...group.querySelectorAll('[role=radio]')], at = all.find((o) => o.getAttribute('aria-checked') === 'true') ?? all[0];
  for (const o of all) o.tabIndex = o === at ? 0 : -1;
}

/* --------------------------------------------------------------- Seiten */
const TABS = [['maus', 'Maus'], ['tasten', 'Tasten'], ['pad', 'Controller'], ['bild', 'Bild und Ton'], ['fadenkreuz', 'Fadenkreuz'], ['hud', 'Anzeige']];
const COLORS = [['#ffffff', 'Weiß'], ['#f2ae1e', 'Gelb'], ['#35e0ff', 'Cyan'], ['#5dff6a', 'Grün'], ['#ff5a3c', 'Rot'], ['#ff6ad5', 'Pink'], ['#1a2229', 'Schwarz']];
const pct = (v) => `${Math.round(v * 100)} %`, loud = (v) => (v ? pct(v) : 'Aus');

export function createOptions(cx) {
  const S = cx.settings, body = h('div'), tabs = h('div', 'hu-tabs'), page = h('div');
  tabs.setAttribute('role', 'tablist');
  const bs = TABS.map(([id, name]) => { const b = button('', name, () => { cx.sound('click'); open(id); }); b.setAttribute('role', 'tab'); return b; });
  tabs.append(...bs); arrows(tabs);
  body.append(tabs, page);
  let now = 'maus', stop = null;

  const reset = (group) => button('hu-knopf still', 'Zurücksetzen', () => {
    for (const k of new Set([group, ...(group === 'bild' ? ['ton'] : [])].flatMap((g) => resetSettings(S, g)))) cx.changed(k);
    // Die Seite wird neu gebaut, für den Spieler soll sich aber nur ändern, was zurückspringt: gleiche Stelle, Fokus wieder auf dem Knopf
    const y = body.parentNode?.scrollTop ?? 0;
    cx.sound('back'); open(group);
    if (body.parentNode) body.parentNode.scrollTop = y;
    page.lastChild.firstChild.focus({ preventScroll: true, focusVisible: cx.byKey });
  });
  // Der Regler hier gilt nur für die Maus. Wer mit dem Controller spielt, sucht sonst an der falschen Stelle
  function padHint() {
    const b = button('hu-knopf blau', 'Zum Controller', () => { cx.sound('click'); open('pad'); bs[2].focus({ preventScroll: true, focusVisible: cx.byKey }); });
    const row = h('div', 'hu-zeile kurz', h('span', 'hu-l', 'Controller angeschlossen'), b, h('small', '', 'Diese Regler gelten nur für die Maus. Wie schnell der Stick dreht, stellst du beim Controller ein.'));
    const show = () => { row.hidden = !PAD.there; };
    cx.onDevice = show; show();
    return row;
  }
  const pages = {
    maus: (C) => [
      padHint(),
      C.slide('Empfindlichkeit', 'sens', null, { type: true, log: true, note: (v) => `Gleicher Wert wie in CS2 und Valve-Spielen. Volle Drehung: ${num(cm360(v), 1)} cm bei 800 DPI` }),
      C.slide('Beim Zielen', 'adsSens', pct, { note: () => 'Faktor, wenn du durchs Visier schaust' }),
      C.slide('Im Zielfernrohr', 'scopeSens', pct, { note: () => 'Nur mit dem Scharfschützengewehr. Niedriger heißt ruhiger' }),
      C.toggle('Maus umkehren', 'invert', 'Maus nach vorn schaut nach unten'),
    ],
    bild: (C) => [
      C.slide('Lautstärke', 'volume', pct),
      cx.features.music ? C.slide('Musik', 'music', loud) : null,
      cx.features.voice ? C.slide('Ansager', 'voice', loud, { note: () => 'Kommentiert aus dem Hafenlautsprecher, was du gerade anstellst' }) : null,
      C.slide('Sichtfeld', 'fov', (v) => `${v}°`, { note: () => 'Mehr Grad zeigen mehr Umgebung und fühlen sich schneller an' }),
      C.pick('Grafik', 'quality', [['niedrig', 'Niedrig'], ['mittel', 'Mittel'], ['hoch', 'Hoch']]),
      C.slide('Kamerawackeln', 'shake', pct),
      cx.features.fps ? C.toggle('Bildrate anzeigen', 'fps') : null,
      h('div', 'hu-zeile kurz', h('span', 'hu-l', 'Vollbild'), button('hu-knopf blau', 'Umschalten', () => cx.ui.onFullscreen?.()), h('small', '', `${Object.values(S.keys).flat().includes('KeyF') ? '' : 'Geht auch mit F. '}Im Vollbild schließt Strg+W nicht aus Versehen den Tab.`)),
    ],
    hud: (C) => [
      C.slide('Größe der Anzeige', 'hudSize', pct),
      C.toggle('Killfeed', 'feed', 'Wer wen erwischt hat, oben rechts'),
      C.toggle('Schadenszahlen', 'numbers'),
      C.toggle('Rote Ränder bei Treffern', 'flashes', 'Aus: nur noch ein schwacher Rand bei wenig Leben'),
      cx.features.strafe ? C.toggle('Strafe-Hilfe', 'strafe', 'Zeigt in der Luft, wohin du ziehen musst, um schneller zu werden') : null,
      C.toggle('Tipps fürs Movement', 'tips', 'Zeigt dir nach und nach jede Technik'),
      h('div', 'hu-zeile kurz', h('span', 'hu-l', 'Tipps von vorn'), button('hu-knopf still', 'Neu anfangen', (e) => { const reset = cx.tipsReset(); if (!reset) return; /* das Spiel lädt noch */ reset(); cx.progress.tips = {}; cx.saveProgress(); S.tips = true; C.sync(); cx.changed('tips'); text(e.target, 'Erledigt'); })),
    ],
    fadenkreuz: (C) => {
      const range = createRange(cx);
      C.all.push(range.paint);
      const colors = h('div', 'hu-farben');
      colors.setAttribute('role', 'radiogroup'); colors.setAttribute('aria-label', 'Farbe');
      const cs = COLORS.map(([v, name]) => { const b = button('', '', () => { S.crosshair.color = v; cx.sound('click'); show(); cx.changed('crosshair'); }); b.style.setProperty('--f', v); b.setAttribute('role', 'radio'); b.setAttribute('aria-label', name); b.title = name; return b; });
      const show = () => { cs.forEach((b, i) => b.setAttribute('aria-checked', String(S.crosshair.color.toLowerCase() === COLORS[i][0]))); tabStop(colors); };
      colors.append(...cs); arrows(colors); C.all.push(show); show();
      const rows = [
        C.pick('Form', 'crosshair.style', [['kreuz', 'Kreuz'], ['punkt', 'Punkt'], ['kreis', 'Kreis'], ['winkel', 'Winkel']]),
        h('div', 'hu-zeile', h('span', 'hu-l', 'Farbe'), colors),
        C.slide('Größe', 'crosshair.size'), C.slide('Lücke', 'crosshair.gap'), C.slide('Dicke', 'crosshair.width', (v) => num(v, v % 1 ? 1 : 0)),
        C.toggle('Punkt in der Mitte', 'crosshair.dot'), C.toggle('Dunkler Rand', 'crosshair.outline'), C.toggle('Zeigt die Streuung', 'crosshair.dynamic', 'Wird größer, wenn die Waffe streut'),
      ];
      cx.onCross = range.paint;
      setTimeout(range.paint);
      return [range.el, ...rows];
    },
    tasten: () => keyPage(),
    pad: padPage,
  };

  // Meldung über der Liste: Steht etwas drin, klebt sie unter den Reitern, sonst sieht weiter unten keiner, was umgezogen ist. Das Feld, um das es geht, darf sie nicht verdecken. clear = räumt das Feld leer, dafür kommt ein Knopf dazu
  function note(msg, t, good, cell = document.activeElement, clear = null) {
    const roll = body.parentNode;
    msg.querySelector('button')?.remove();
    text(msg, t); on(msg, 'gut', good); on(msg, 'klebt', !!t);
    if (t && clear) msg.append(button('hu-knopf still', 'Feld leeren'));
    if (!t || !roll) return;
    css(msg, 'top', `${tabs.offsetHeight - parseFloat(getComputedStyle(roll).paddingTop)}px`);
    const over = msg.contains(cell) || !page.contains(cell) ? 0 : msg.getBoundingClientRect().bottom - cell.getBoundingClientRect().top;
    if (over > 0 && roll.scrollTop > 0) roll.scrollTop -= over + 8 * cx.u;
  }

  /* ---- Controller ---- */
  // Die Namen richten sich nach dem, was angeschlossen ist. Nur die Sticks sind fest.
  const PADS = [['Bewegen', ['jump', 'slide', 'hook']], ['Kämpfen', ['fire', 'ads', 'reload']], ['Waffen', ['next', 'prev', 'last', 'slot1', 'slot2', 'slot3', 'slot4', 'slot5', 'inspect']], ['Sonstiges', ['pause', 'scores', 'sticker']]];
  const LOOK = 'Inspizieren geht ohne eigenen Platz mit Nachladen bei vollem Magazin. Belegst du es selbst, lädt Nachladen nur noch nach.';
  const nameOf = (id) => ACTIONS.find((a) => a.id === id)?.name ?? 'Pause';
  function padPage(C) {
    const state = h('p'), msg = h('div', 'hu-meldung'), list = h('div'), cells = [], fixed = h('p');
    state.setAttribute('role', 'status'); msg.setAttribute('role', 'status');
    let wait = null;
    const say = (t, good) => note(msg, t, good, wait?.b, wait && S.padKeys[wait.id][wait.i]);
    const show = () => {
      text(state, PAD.there ? `${PAD.kind === 'ps' ? 'PlayStation-Controller' : 'Controller'} ist da, du kannst sofort damit spielen. Jeden Knopf kannst du weiter unten umlegen.` : 'Kein Controller zu sehen. Schließ ihn an und drück irgendeinen Knopf, vorher meldet ihn der Browser nicht.');
      text(fixed, `${LOOK} Laufen und Umsehen liegen fest auf den Sticks. Im Menü bleibt ${padName('Pad0')} immer Auswählen und ${padName('Pad1')} Zurück. Paddles auf der Rückseite melden sich meistens als der Knopf, den sie im Profil des Controllers nachmachen.`);
      for (const [b, id, i] of cells) {
        if (wait?.b === b) continue;
        const code = S.padKeys[id][i];
        text(b, code ? padName(code) : ''); on(b, 'wartet', false); b.setAttribute('aria-label', `${nameOf(id)}, ${i ? 'zweiter' : 'erster'} Knopf: ${code ? padName(code) : 'frei'}`);
      }
    };
    const end = () => { clearTimeout(wait?.late); wait = null; cx.capture(null); PAD.grab = null; show(); };
    function clear() {
      const { id, i } = wait, was = S.padKeys[id][i];
      if (!was) { say(''); end(); return; }
      if (id === 'pause' && S.padKeys.pause.length < 2) { say('Die Pause braucht einen Knopf, sonst kommst du nicht mehr aus der Runde.'); return; }
      S.padKeys[id].splice(i, 1); end(); cx.changed('padKeys'); cx.sound('click');
      say(`${padName(was)} ist jetzt frei und macht im Spiel nichts.${S.padKeys[id].length ? '' : ` Ohne Knopf: ${nameOf(id)}.`}`, true);
    }
    function start(b, id, i) {
      if (wait) end();
      const was = S.padKeys[id][i];
      wait = { b, id, i, late: setTimeout(() => { say(''); end(); }, 10000) }; // wer nur den Controller in der Hand hat, kommt so ohne Esc wieder heraus
      on(b, 'wartet', true); text(b, 'Knopf drücken');
      say(`Drück den neuen Knopf für „${nameOf(id)}“.${was ? ` Noch mal ${padName(was)}, und das Feld ist leer.` : ''}`, true);
      PAD.grab = (code) => {
        if (code === was) { clear(); return; }
        const r = bindPad(S, id, i, code);
        if (!r.ok) { say(r.error); return; }
        end(); cx.changed('padKeys'); cx.sound('click');
        const free = missingPad(S).map(nameOf), gone = free.length ? `Ohne Knopf: ${free.join(', ')}.` : '';
        say([r.taken && (r.swapped ? `Getauscht: „${nameOf(r.taken)}“ liegt jetzt auf ${padName(r.swapped)}.` : `${padName(code)} gehörte zu „${nameOf(r.taken)}“${S.padKeys[r.taken].length ? `, das liegt jetzt nur noch auf ${padName(S.padKeys[r.taken][0])}.` : ' und ist jetzt umgezogen.'}`), gone].filter(Boolean).join(' '), !gone);
      };
      cx.capture((e) => {
        if (e.type === 'mousedown' && msg.contains(e.target) && e.target.closest('button')) { clear(); return true; }
        if (e.type === 'mousedown') { say(''); end(); return e.target === b; } // noch mal auf das Feld oder daneben: doch nicht
        if (e.type !== 'keydown') return false;
        if (e.code === 'Escape') { say(''); end(); } else if (e.code === 'Delete' || e.code === 'Backspace') clear(); else say('Das war die Tastatur. Hier zählt nur ein Knopf am Controller.');
        return true;
      });
    }
    for (const [group, ids] of PADS) {
      list.append(h('h3', '', group));
      for (const id of ids) {
        const row = h('div', 'hu-taste', h('span', '', nameOf(id)));
        for (const i of [0, 1]) { const b = button('', '', () => start(b, id, i)); cells.push([b, id, i]); row.append(b); }
        list.append(row);
      }
    }
    show(); cx.onDevice = show;
    stop = () => { if (wait) end(); };
    return [state,
      C.slide('Empfindlichkeit', 'padSens', (v) => num(v, 2), { note: (v) => `Stick ganz am Rand: ${num(220 * v)} Grad pro Sekunde` }),
      C.slide('Im Zielfernrohr', 'padScope', pct, { note: () => 'Nur mit dem Scharfschützengewehr. Niedriger heißt ruhiger' }),
      C.slide('Zielhilfe', 'padAim', loud, { note: () => 'Bremst den Blick am Gegner ab und zieht ein Stück mit. Gilt nur mit Controller' }),
      C.slide('Vibration', 'padRumble', loud),
      C.slide('Totzone', 'padDead', pct, { note: () => 'Höher stellen, wenn sich der Blick von selbst dreht' }),
      C.toggle('Blick umkehren', 'padInvert', 'Stick nach vorn schaut nach unten'),
      h('h3', '', 'Knöpfe belegen'), h('p', '', 'Wähl ein Feld und drück den neuen Knopf. Jede Aktion kann zwei haben. Soll ein Knopf gar nichts machen, wähl sein Feld und drück ihn noch mal, dann ist es leer.'), msg, list, fixed];
  }

  /* ---- Tasten belegen ---- */
  function keyPage() {
    const msg = h('div', 'hu-meldung'), list = h('div'), cells = [];
    msg.setAttribute('role', 'status');
    let wait = null;
    const redraw = () => { for (const [b, id, i] of cells) { const code = S.keys[id][i]; text(b, code ? label(code) : ''); on(b, 'wartet', false); b.setAttribute('aria-label', `${ACTIONS.find((a) => a.id === id).name}, ${i ? 'zweite' : 'erste'} Taste: ${code ? label(code) : 'frei'}`); } };
    const say = (t, good) => note(msg, t, good, wait?.b, wait && S.keys[wait.id][wait.i]);
    const end = () => { wait = null; cx.capture(null); PAD.grab = null; redraw(); };
    function start(b, id, i) {
      if (wait) end();
      wait = { b, id, i };
      on(b, 'wartet', true); text(b, 'Taste drücken');
      say('Esc bricht ab, Entf macht das Feld leer.', true);
      PAD.grab = () => { end(); say('Hier geht es um Tastatur und Maus. Die Knöpfe am Controller belegst du im Reiter „Controller“.'); };
      cx.capture((e) => {
        if (e.type === 'mousedown' && msg.contains(e.target) && e.target.closest('button')) { unbind(S, id, i); say(''); end(); cx.changed('keys'); return true; }
        if (e.type === 'mousedown' && e.button === 0 && e.target !== b) { say(''); end(); return false; } // daneben geklickt heißt: doch nicht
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
    return [h('p', '', 'Klick auf ein Feld und drück die neue Taste. Jede Aktion kann zwei haben.'), msg, list, h('p', '', LOOK)];
  }

  function open(id = now) {
    stop?.(); stop = null; cx.onCross = cx.onDevice = null; now = id;
    bs.forEach((b, i) => { b.setAttribute('aria-selected', String(TABS[i][0] === id)); b.tabIndex = TABS[i][0] === id ? 0 : -1; });
    const C = controls(cx), rows = pages[id](C).filter(Boolean);
    page.replaceChildren(...rows, h('div', 'hu-reihe', reset(id)));
    page.lastChild.style.marginTop = 'calc(var(--u)*22)';
    if (body.parentNode) body.parentNode.scrollTop = 0;
  }
  return { el: body, open, close() { stop?.(); stop = null; } };
}
