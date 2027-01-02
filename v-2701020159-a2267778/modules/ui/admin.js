// Tafel „Admin“ in der Pause: Was der Gastgeber mitten in der Runde umstellt, und gegen Bots jeder selbst.
// Angezeigt wird immer, was ui.update in d.admin meldet. Ein Klick schickt nur einen Befehl an ui.onAdmin, das letzte Wort hat das Match.
import { h, button, text, on, css, clock } from './dom.js';
import { arrows, tabStop } from './options.js';
import { playsOnline } from './settings.js';
import { KNOBS, altered, cleanRules } from '../../js/admin.js';

const TABS = [['regeln', 'Regeln'], ['leute', 'Mitspieler'], ['runde', 'Runde'], ['karte', 'Karte']];
const SURE = 3000, TWICE = 300; // ms: So lange fragt „Sicher?“, und so schnell zählt ein zweiter Klick noch als Doppelklick
const CALM = 250, WAIT = 1500;  // ms: Steht der Regler so lange still, geht die Zahl raus, und so lange hat das Match Zeit für die Antwort
const SAY = 60;
const isBot = (f) => f.kind === 'bot' || !!f.bot;
const check = (b, v) => { if (b._on !== v) { b._on = v; b.setAttribute('aria-checked', String(v)); } };

// fights = alle Karten, auf denen man kämpft
export function createAdmin(cx, fights) {
  const el = h('div', 'hu-admin'), tabs = h('div', 'hu-tabs'), page = h('div');
  tabs.setAttribute('role', 'tablist');
  const bs = TABS.map(([id, name]) => { const b = button('', name, () => { cx.sound('click'); open(id); }); b.setAttribute('role', 'tab'); return b; });
  tabs.append(...bs); arrows(tabs);
  el.append(tabs, page);
  // A = der letzte Stand aus d.admin, shows = was sich auf der offenen Seite danach richtet, leave = was beim Verlassen der Seite noch zu tun ist
  let A = null, folk = [], match = null, was = '', now = 'regeln', shows = [], leave = null, live = false;
  const send = (cmd) => cx.ui.onAdmin?.(cmd);
  const focus = (e) => e?.focus({ preventScroll: true, focusVisible: cx.byKey });
  const act = (cls, name, cmd) => button('hu-knopf ' + cls, name, () => { cx.sound('click'); send(cmd); });
  const row = (name, ...kids) => h('div', 'hu-zeile', h('span', 'hu-l', name), ...kids);

  // Auswahl in einer Zeile. value() sagt, was gilt, pick(v) schickt oder merkt sich die Wahl
  function choice(name, items, value, pick, ...more) {
    const w = h('div', 'hu-wahl');
    w.setAttribute('role', 'radiogroup'); w.setAttribute('aria-label', name);
    on(w, 'viele', items.length > 5);
    const list = items.map(([v, t]) => { const b = button('', t, () => { cx.sound('click'); if (value() !== v) pick(v); }); b.setAttribute('role', 'radio'); return b; });
    w.append(...list); arrows(w);
    shows.push(() => { const v = value(); list.forEach((b, i) => check(b, items[i][0] === v)); tabStop(w); });
    return row(name, w, ...more);
  }

  const pages = {
    regeln() {
      const normal = button('hu-knopf still', 'Alles normal', () => { cx.sound('back'); send({ do: 'set', rules: null }); });
      const rules = () => cleanRules(A.rules);
      return [h('div', 'hu-oben', h('p', '', 'Gilt sofort. Solange etwas verstellt ist, gibt es keine Stempel.'), normal),
        ...KNOBS.map((k) => {
          const r = choice(k.name, k.items, () => rules()[k.id], (v) => send({ do: 'set', rules: { [k.id]: v } }));
          shows.push(() => on(r, 'anders', rules()[k.id] !== k.plain));
          return r;
        })];
    },
    leute() {
      const levels = cx.levels.filter((l) => !A.online || l.id !== 'auto'), info = h('small');
      shows.push(() => text(info, levels.find((l) => l.id === A.level)?.info ?? ''));
      return [...(A.most > 0 ? [amount(), choice('Wie gut', levels.map((l) => [l.id, l.name]), () => A.level, (level) => send({ do: 'bots', level }), info)] : []), people()];
    },
    runde() {
      const left = h('output'), time = row('Uhr', h('div', 'hu-reihe', act('', 'Eine Minute mehr', { do: 'time', add: 60 }), act('', 'Eine Minute weniger', { do: 'time', add: -60 })), left);
      tick = () => text(left, match?.phase === 'play' && match.left >= 0 ? clock(match.left) : '');
      shows.push(() => { time.hidden = !A.timed; });
      const round = row('Runde', h('div', 'hu-reihe', act('rot', 'Beenden', { do: 'end' }), act('', 'Von vorn', { do: 'again' })), h('small', '', 'Beenden wertet sofort aus. Von vorn setzt alle Punkte auf null.'));
      return [time, round, A.online ? speech() : null];
    },
    karte() {
      const maps = fights(), modes = cx.modes.filter((m) => (A.online ? playsOnline(m) : !m.solo)), first = (list, id) => (list.find((m) => m.id === id) ?? list[0])?.id;
      const map = () => picked.map ?? first(maps, A.mapId), rules = () => picked.rules ?? (modes.length ? first(modes, A.mode) : A.mode);
      const at = h('p'), keep = (key) => (v) => { picked[key] = v; draw(); };
      shows.push(() => text(at, `Gerade läuft ${[cx.maps.find((m) => m.id === A.mapId)?.name, cx.modes.find((m) => m.id === A.mode)?.name].filter(Boolean).join(', ')}. Mit „Los“ fängt für alle eine neue Runde an.`));
      return [at, choice('Karte', maps.map((m) => [m.id, m.name]), map, keep('map')), modes.length > 1 ? choice('Spielart', modes.map((m) => [m.id, m.name]), rules, keep('rules')) : null,
        row('', h('div', 'hu-reihe hu-los', button('hu-knopf rot', 'Los', () => { cx.sound('start'); send({ do: 'go', map: map(), rules: rules() }); })))];
    },
  };
  let tick = null, picked = {}; // picked: schon ausgesucht, aber noch nicht „Los“ gedrückt

  // Schieber für die Bots. Er schickt erst, wenn er still steht, sonst käme jede Zahl dazwischen als Befehl an.
  function amount() {
    const input = h('input'), out = h('output'), lab = h('label', '', 'Wie viele Bots');
    let want = null, timer = 0, waits = false; // want: eben eingestellt, das Match hat es noch nicht bestätigt. waits: noch nicht einmal geschickt
    input.type = 'range'; input.id = lab.htmlFor = 'hu-admin-bots'; input.min = 0; input.step = 1;
    const show = () => {
      const n = want ?? A.bots;
      input.max = A.most; input.value = n;
      css(input, '--v', `${(Math.min(1, n / A.most) * 100).toFixed(1)}%`); text(out, String(n)); input.setAttribute('aria-valuetext', String(n));
    };
    const go = () => { timer = setTimeout(() => { want = null; show(); }, WAIT); if (want !== A.bots) send({ do: 'bots', n: want }); };
    input.addEventListener('input', () => { want = Number(input.value); show(); clearTimeout(timer); waits = true; timer = setTimeout(() => { waits = false; go(); }, CALM); });
    leave = () => { clearTimeout(timer); if (waits) { waits = false; if (want !== A?.bots) send({ do: 'bots', n: want }); } };
    shows.push(() => { if (!waits && want === A.bots) { want = null; clearTimeout(timer); } show(); });
    return h('div', 'hu-zeile', lab, input, out);
  }

  // Alle Kämpfer. Jede Zeile bleibt dasselbe Element an derselben Stelle: ich, Menschen, Bots, jeweils wie sie kamen. So rutscht beim Aktualisieren
  // kein Knopf unter der Maus weg, und der Fokus bleibt, wo er ist.
  function people() {
    const list = h('ul', 'hu-leute'), rows = new Map();
    let armed = null; // { r, at, timer }: Bei wem „Sicher?“ steht
    list.setAttribute('aria-label', 'Alle in der Runde');
    const calm = () => { if (!armed) return; clearTimeout(armed.timer); const { r } = armed; armed = null; label(r); };
    const label = (r) => {
      const ask = armed?.r === r, { name } = r.f;
      r.here?.setAttribute('aria-label', `${name} herholen`); r.god.setAttribute('aria-label', `${name} unverwundbar`);
      if (!r.kick) return;
      text(r.kick, ask ? 'Sicher?' : 'Rauswerfen'); on(r.kick, 'rot', ask); on(r.kick, 'still', !ask);
      r.kick.setAttribute('aria-label', ask ? `${name} wirklich rauswerfen?` : `${name} rauswerfen`);
    };
    function make(f) {
      const { id } = f, me = id === 'me', bot = isBot(f), r = { f, bot, name: h('b'), note: h('small') };
      r.god = button('hu-schalter', '', () => { cx.sound('click'); send({ do: 'god', id, on: !A.god?.includes(id) }); });
      r.god.setAttribute('role', 'switch');
      r.here = me ? null : button('hu-knopf still hol', 'Herholen', () => { cx.sound('click'); send({ do: 'here', id }); });
      r.kick = me || bot || !A.online ? null : button('hu-knopf still raus', 'Rauswerfen', () => {
        if (armed?.r !== r) { calm(); cx.sound('click'); armed = { r, at: performance.now(), timer: setTimeout(calm, SURE) }; label(r); return; }
        if (performance.now() - armed.at < TWICE) return;
        calm(); cx.sound('back'); send({ do: 'kick', id });
      });
      r.kick?.addEventListener('keydown', (e) => { if (e.repeat && e.key !== 'Tab') e.preventDefault(); }); // wer die Eingabetaste hält, hat nicht zweimal gedrückt
      r.el = h('li', '', h('span', '', r.name, ' ', r.note), r.here, h('label', '', r.god, 'Unverwundbar'), r.kick);
      return r;
    }
    function drop(r) {
      const at = document.activeElement, next = r.el.contains(at) && (r.el.nextElementSibling ?? r.el.previousElementSibling), same = at === r.kick ? '.raus' : at === r.here ? '.hol' : '.hu-schalter';
      if (armed?.r === r) calm();
      rows.delete(r.f.id); r.el.remove();
      if (next) focus(next.querySelector(same) ?? next.querySelector('button')); // sonst stünde er nirgends
    }
    function put(f) {
      const r = make(f), all = [...rows.values()];
      const before = f.id === 'me' ? all[0] : r.bot ? null : all.find((o) => o.bot);
      rows.set(f.id, r); list.insertBefore(r.el, before?.el ?? null);
      return r;
    }
    shows.push(() => {
      const here = new Map(folk.map((f) => [f.id, f]));
      const fresh = folk.filter((f) => rows.get(f.id)?.bot !== isBot(f));
      for (const f of fresh) { const old = rows.get(f.id); if (old) drop(old); put(f); }
      for (const r of [...rows.values()]) if (!here.has(r.f.id)) drop(r);
      for (const [id, r] of rows) {
        const f = r.f = here.get(id);
        if (r.name._t !== f.name) { text(r.name, f.name); label(r); }
        text(r.note, [id === 'me' ? 'Du' : r.bot ? 'Bot' : '', A.online && !r.bot && f.ping > 0 ? `${Math.round(f.ping)} ms` : ''].filter(Boolean).join(', '));
        check(r.god, !!A.god?.includes(id));
      }
    });
    const old = leave;
    leave = () => { old?.(); calm(); };
    return list;
  }

  function speech() {
    const input = h('input', 'hu-feld'), say = () => { const t = input.value.trim().slice(0, SAY); if (!t) { input.focus(); return; } cx.sound('click'); send({ do: 'say', text: t }); input.value = ''; };
    input.maxLength = SAY; input.spellcheck = false; input.autocomplete = 'off'; input.placeholder = 'Was alle lesen sollen'; input.setAttribute('aria-label', 'Ansage an alle');
    // Getipptes bleibt hier. Nur Esc und Tab gehen weiter ans Menü.
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing && !e.repeat) say(); if (e.key !== 'Escape' && e.key !== 'Tab') e.stopPropagation(); });
    return row('Ansage an alle', h('div', 'hu-reihe hu-sagen', input, button('hu-knopf blau', 'Ansagen', say)));
  }

  function draw() {
    const mine = page.contains(document.activeElement);
    for (const f of shows) f();
    const at = document.activeElement;
    if (mine && !(page.contains(at) && at.getClientRects().length)) focus(bs.find((b) => b.tabIndex === 0)); // seine Zeile ist gerade verschwunden
  }
  function rest() { leave?.(); leave = tick = null; shows = []; }
  function open(id = now) {
    rest(); now = id;
    bs.forEach((b, i) => { const mine = TABS[i][0] === id; b.setAttribute('aria-selected', String(mine)); b.tabIndex = mine ? 0 : -1; });
    page.replaceChildren(...pages[id]().filter(Boolean));
    draw(); tick?.();
    if (el.parentNode) el.parentNode.scrollTop = 0;
  }

  return {
    fill(body) { live = true; picked = {}; body.append(el); open(); },
    close() { live = false; rest(); page.replaceChildren(); },
    // Jedes Bild in der Pause. true = es gilt etwas anderes als vorher
    sync(d) {
      const old = A;
      A = d.admin; folk = d.fighters ?? []; match = d.match;
      const key = JSON.stringify([A, folk.map((f) => [f.id, f.name, isBot(f), Math.round(f.ping ?? 0)])]);
      if (live) tick?.();
      if (key === was) return false;
      was = key;
      if (old && (old.mapId !== A.mapId || old.mode !== A.mode)) picked = {}; // der Wechsel ist durch
      if (live) { if (old && (old.online !== A.online || !old.most !== !A.most)) open(); else draw(); }
      return true;
    },
    // Steht klein auf dem Fach
    get note() { const n = A ? altered(cleanRules(A.rules)).length : 0; return n ? `${n} ${n === 1 ? 'Regel' : 'Regeln'} verstellt` : ''; },
  };
}
