// Bedienfeld der Zuschauer-Seite: Bot-Liste als Containerstapel (oben steht der Beste), Karte zum verfolgten Bot,
// Kameras, Zeit, neues Match. Alles geht auch per Taste. Die Technik dahinter steckt in demo.js.
import { DIFFICULTIES, KARTEN, SPIELARTEN, logic, speedOf, thought } from './match.js';

const CAMS = [['verfolger', 'Verfolger'], ['augen', 'Augen'], ['oben', 'Von oben'], ['frei', 'Frei']];
const SPEEDS = [0.1, 0.25, 0.5, 1, 2];
const STYLE = { allrounder: 'Allrounder', rusher: 'Rusher', hopper: 'Hopper', jaeger: 'Jäger', taktiker: 'Taktiker', feuerwerker: 'Feuerwerker' };
const PAINT = [['#d9432a', 0], ['#2467a8', 0], ['#1c8f83', 0], ['#f4a81d', 1], ['#83355c', 0], ['#e9ebe4', 1], ['#c9641f', 0], ['#3d7a4b', 0]]; // Farbe, dunkle Schrift
const KEYS = [
  ['1 2 3 4', 'Kamera wechseln'], ['Pfeil links, rechts', 'Anderen Bot verfolgen'], ['Leertaste', 'Pause'], ['Pfeil hoch, runter', 'Schneller, langsamer'],
  ['R', '10 Sekunden zurück'], ['N', 'Ein Bild weiter (in der Pause)'], ['X', 'Röntgenblick'], ['G', 'Regie: Kamera sucht sich die Action'], ['M', 'Neues Match'], ['L', 'Link zu dieser Stelle'],
  ['T', 'Ton'], ['H', 'Alles ausblenden'], ['Maus ziehen', 'Umsehen'], ['Mausrad', 'Näher ran, weiter weg'], ['W A S D, E, Q', 'Fliegen (freie Kamera), Umschalt = schneller'],
];
const LEVEL = Object.fromEntries(DIFFICULTIES.map((d) => [d.id, d]));
const de = (n) => String(n).replace('.', ',');

function el(tag, cls, ...kids) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  for (const k of kids) if (k !== null && k !== undefined) e.append(k);
  return e;
}
const put = (e, text) => { if (e.textContent !== text) e.textContent = text; };
const flag = (e, cls, on) => { if (e.classList.contains(cls) !== on) e.classList.toggle(cls, on); };

export function createPult(D, root) {
  const btn = (label, key, fn, cls = '') => {
    const b = el('button', cls, key ? el('kbd', '', key) : null, el('span', '', label));
    b.type = 'button';
    b.addEventListener('click', (e) => { fn(e); if (e.detail) b.blur(); }); // nach Mausklick gehört die Leertaste wieder der Pause
    return b;
  };
  const press = (b, on) => { if (b.getAttribute('aria-pressed') !== String(on)) b.setAttribute('aria-pressed', on); };
  const group = (name, ...kids) => { const g = el('div', 'gruppe', ...kids); g.setAttribute('role', 'group'); g.setAttribute('aria-label', name); return g; };

  /* ----------------------------------------------------- Containerstapel */
  const stack = el('div', 'stapel'), clock = el('p', 'uhr');
  let rows = new Map(), mixed = false;
  function fill() {
    stack.replaceChildren(); rows = new Map();
    mixed = new Set(D.match.fighters.map((f) => f.level)).size > 1;
    D.match.fighters.forEach((f, i) => {
      const [col, dark] = PAINT[i % PAINT.length], kills = el('b', 'zahl', '0');
      const b = btn(f.name, null, () => { D.regie = false; D.select(f); }, 'kiste' + (dark ? ' hell' : ''));
      if (mixed) b.append(el('small', '', LEVEL[f.level]?.name ?? f.level));
      b.append(kills); b.style.setProperty('--farbe', col); b.title = `${f.name} verfolgen`;
      rows.set(f.id, { b, kills, f, i }); stack.append(b);
    });
    show(); fit(); order(); feed.replaceChildren();
  }
  // Bei vielen Bots oder kleinem Fenster werden die Kisten flacher, damit der Stapel nicht auf die Karte darunter rutscht
  let high = 33;
  const fit = () => { high = Math.max(17, Math.min(33, (innerHeight - card.offsetHeight - 124) / D.match.fighters.length)); stack.style.setProperty('--hoch', high + 'px'); };
  addEventListener('resize', () => { fit(); order(); });
  function order() {
    const list = D.match.game.ranking();
    list.forEach((f, i) => { const r = rows.get(f.id); if (!r) return; r.b.style.transform = `translateY(${i * high}px)`; r.b.style.zIndex = 50 - i; put(r.kills, String(f.kills)); flag(r.b, 'tot', !f.alive); flag(r.b, 'wahl', f === D.bot); press(r.b, f === D.bot); });
    stack.style.height = list.length * high + 'px';
    const s = Math.floor(D.match.time), o = D.opt.stufe;
    put(clock, `Match ${D.opt.seed}, ${o === 'gemischt' ? 'gemischt' : LEVEL[o]?.name ?? o}, ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`);
  }

  /* ------------------------------------------------ Karte zum Bot */
  const name = el('h2'), kind = el('p', 'art'), mind = el('p', 'kopf'), life = el('i'), hp = el('span'), gun = el('span'), pace = el('span', 'tempo');
  const cap = (t) => el('kbd', '', t), W = cap('W'), A = cap('A'), S = cap('S'), Dd = cap('D'), jump = cap('Sprung'), slide = cap('Slide'), hook = cap('Haken'), fire = cap('Schuss');
  const pads = [[W, (i) => i.f > 0], [A, (i) => i.r < 0], [S, (i) => i.f < 0], [Dd, (i) => i.r > 0], [jump, (i) => i.jump], [slide, (i) => i.slide], [hook, (i) => i.hook], [fire, (i) => i.fire]];
  const held = new Map(), brief = new Set([jump, slide, hook]); // getippte Tasten etwas länger zeigen, sonst sieht man den Sprung nie
  const card = el('section', 'karte',
    el('div', 'titel', btn('‹', null, () => D.next(-1)), name, btn('›', null, () => D.next(1))), kind, mind,
    el('div', 'leben', el('div', 'balken', life), hp), el('div', 'zeile', gun, pace),
    el('div', 'tasten', el('div', 'wasd', W, A, S, Dd), el('div', 'rest', jump, hook, slide, fire)));
  card.setAttribute('aria-label', 'Verfolgter Bot');
  const [back, , forth] = card.firstChild.children; back.setAttribute('aria-label', 'Vorheriger Bot'); forth.setAttribute('aria-label', 'Nächster Bot');
  function show() {
    const f = D.bot, b = D.match.bot(f.id), g = logic.WEAPONS[f.slot], rel = f.w?.rel, now = performance.now();
    put(name, f.name); put(kind, `${LEVEL[f.level]?.name ?? f.level}, ${STYLE[f.style] ?? f.style}`);
    put(mind, f.alive ? thought(b) : 'liegt in Einzelteilen');
    const h = Math.max(0, Math.ceil(f.hp)); life.style.transform = `scaleX(${h / 100})`; flag(life, 'wenig', h < 35); put(hp, String(h));
    put(gun, g?.mag ? `${g.name} ${rel ? 'lädt nach' : (f.w?.ammo?.[f.slot] ?? g.mag) + '/' + g.mag}` : g?.name ?? '');
    put(pace, `${Math.round(f.alive ? speedOf(f.s) * 3.6 : 0)} km/h`);
    for (const [e, test] of pads) { const on = f.alive && !!test(b.inp); if (on && brief.has(e)) held.set(e, now + 110); flag(e, 'an', on || (held.get(e) ?? 0) > now); }
  }

  /* ---------------------------------------------------------- Meldungen */
  const feed = el('div', 'meldungen'), toast = el('p', 'ansage'); toast.setAttribute('role', 'status');
  const say = (text) => { put(toast, text); flag(toast, 'an', true); clearTimeout(say.t); say.t = setTimeout(() => flag(toast, 'an', false), 3200); };
  D.bus.on('kill', (d) => {
    if (D.busy) return;
    const a = D.match.game.byId.get(d.from), b = D.match.game.byId.get(d.to), who = (f) => { const e = el('b', '', f.name); e.style.setProperty('--farbe', PAINT[(rows.get(f.id)?.i ?? 0) % PAINT.length][0]); return e; };
    const line = el('p', a === D.bot || b === D.bot ? 'mein' : '', ...(a && a !== b ? [who(a), el('span', '', 'erwischt'), who(b), d.head ? el('span', '', 'am Kopf') : null] : [who(b), el('span', '', a ? 'sprengt sich weg' : 'geht baden')]));
    feed.append(line); while (feed.children.length > 5) feed.firstChild.remove();
    setTimeout(() => line.remove(), 6500);
  });

  /* ------------------------------------------------------------- Leiste */
  const cams = CAMS.map(([id, text], i) => [id, btn(text, String(i + 1), () => D.setCam(id))]);
  const pause = btn('Pause', null, () => { D.pause = !D.pause; }), rates = SPEEDS.map((v) => [v, btn(de(v) + '×', null, () => { D.tempo = v; D.pause = false; })]);
  const rewind = btn('10 s zurück', 'R', () => jumpBack(10));
  const xray = btn('Röntgenblick', 'X', () => { D.info = !D.info; }), auto = btn('Regie', 'G', () => { D.regie = !D.regie; if (D.regie) say('Die Kamera sucht sich jetzt selbst die Action.'); });
  const snd = btn('Ton', 'T', () => { D.setSound(!D.sound); }), fresh = btn('Neues Match', 'M', () => openNew(), 'gelb'), help = btn('?', null, () => { sheet.hidden = !sheet.hidden; });
  xray.title = 'Zeigt, wohin er will, wen er sieht und wen er nur hört'; auto.title = 'Kamera springt von selbst zum spannendsten Bot'; help.setAttribute('aria-label', 'Alle Tasten zeigen');
  const bar = el('div', 'leiste', group('Kamera', ...cams.map((c) => c[1])), group('Zeit', rewind, pause, ...rates.map((r) => r[1])), group('Anzeige', xray, auto, snd, help));
  async function jumpBack(s) {
    if (D.busy) return;
    const label = rewind.lastChild, was = D.pause;
    await D.seek(Math.max(0, D.match.time - s), (k) => put(label, `spult ${Math.round(k * 100)} %`));
    put(label, '10 s zurück'); D.pause = was;
  }

  /* -------------------------------------------------------- Neues Match */
  const dlg = el('form', 'zettel neu'), pick = el('div', 'stufen'), info = el('p', 'hinweis'), num = el('input'), numText = el('b'), seed = el('input');
  let choice = D.opt.stufe;
  const levels = [...DIFFICULTIES.filter((d) => d.id !== 'auto'), { id: 'gemischt', name: 'Gemischt', info: 'Von allem etwas, von chillig bis gottlos' }];
  const chips = levels.map((d) => [d.id, btn(d.name, null, () => { choice = d.id; chosen(); })]);
  const chosen = () => { for (const [id, b] of chips) press(b, id === choice); put(info, levels.find((d) => d.id === choice)?.info ?? 'Eigene Mischung'); };
  num.type = 'range'; num.min = 2; num.max = 16; num.addEventListener('input', () => put(numText, `${num.value} Bots`));
  seed.type = 'number'; seed.min = 0; seed.max = 999999; seed.inputMode = 'numeric';
  const go = btn('Los', null, () => {}, 'gelb'); go.type = 'submit';
  pick.append(...chips.map((c) => c[1]));
  // Karte und Spielart nur anbieten, wenn der Hauptcode eine Auswahl mitbringt
  const pool = [['karte', 'Karte', KARTEN], ['spielart', 'Spielart', SPIELARTEN]].filter((p) => p[2].length > 1).map(([key, name, list]) => {
    const p = { key, id: null, tips: el('p', 'hinweis') };
    p.chips = list.map((d) => [d, btn(d.name, null, () => p.set(d.id))]);
    p.set = (id) => { p.id = id; for (const [d, b] of p.chips) { press(b, d.id === id); if (d.id === id) put(p.tips, d.text ?? d.info ?? 'Container, Kran und viel Wasser drumherum'); } };
    p.box = el('div', 'feld', el('b', '', name), el('div', 'stufen', ...p.chips.map((c) => c[1])), p.tips);
    return p;
  });
  dlg.append(el('h2', '', 'Neues Match'), el('div', 'feld', pool.length ? el('b', '', 'Stufe') : null, pick, info), ...pool.map((p) => p.box), el('label', '', numText, num),
    el('div', 'feld', el('label', '', el('b', '', 'Match-Nummer'), el('span', 'reihe', seed, btn('Würfeln', null, () => { seed.value = 1 + Math.floor(Math.random() * 9999); }))),
      el('p', 'hinweis', 'Gleiche Nummer und gleiche Bots ergeben immer dasselbe Match.')), go);
  dlg.hidden = true;
  dlg.addEventListener('submit', async (e) => {
    e.preventDefault(); dlg.hidden = true;
    const o = { stufe: choice, anzahl: Number(num.value), seed: Math.max(0, Math.round(Number(seed.value) || 0)), ...Object.fromEntries(pool.map((p) => [p.key, p.id])) };
    if (o.karte && o.karte !== D.opt.karte) { say('Die Karte wird umgebaut.'); await new Promise((r) => setTimeout(r, 60)); }
    await D.start(o); D.pause = false;
  });
  function openNew() {
    if (!dlg.hidden) { dlg.hidden = true; return; }
    sheet.hidden = true; choice = D.opt.stufe; chosen(); for (const p of pool) p.set(D.opt[p.key]); num.value = D.opt.anzahl; put(numText, `${num.value} Bots`); seed.value = 1 + Math.floor(Math.random() * 9999); dlg.hidden = false; go.focus();
  }
  const sheet = el('div', 'zettel hilfe', el('h2', '', 'Tasten'), el('dl', '', ...KEYS.flatMap(([k, t]) => [el('dt', '', k), el('dd', '', t)])));
  sheet.hidden = true;

  // Adresse, die genau hier wieder anfängt
  async function link() {
    const u = new URL(location.href), o = { ...D.opt, bot: D.bot.id, kamera: D.cam, zeit: D.match.time.toFixed(1), ...(D.info ? { info: 1 } : {}) };
    if (o.karte === KARTEN[0].id) delete o.karte; if (!o.spielart || o.spielart === SPIELARTEN[0]?.id) delete o.spielart;
    u.search = new URLSearchParams(o).toString();
    try { await navigator.clipboard.writeText(u.href); say('Link kopiert. Er startet genau an dieser Stelle.'); } catch { say(u.search); }
  }

  root.append(el('div', 'links', stack, el('div', 'fuss', clock, fresh)), feed, toast, dlg, sheet, el('div', 'unten', card, bar));

  /* ------------------------------------------------- Tasten und Maus */
  const free = D.free.keys, speedStep = (d) => { const i = SPEEDS.indexOf(D.tempo); D.tempo = SPEEDS[Math.max(0, Math.min(SPEEDS.length - 1, (i < 0 ? 3 : i) + d))]; D.pause = false; };
  const act = {
    Digit1: () => D.setCam('verfolger'), Digit2: () => D.setCam('augen'), Digit3: () => D.setCam('oben'), Digit4: () => D.setCam('frei'),
    ArrowLeft: () => { D.regie = false; D.next(-1); }, ArrowRight: () => { D.regie = false; D.next(1); }, ArrowUp: () => speedStep(1), ArrowDown: () => speedStep(-1),
    Space: () => pause.click(), KeyR: () => rewind.click(), KeyN: () => { D.pause = true; D.step(1 / 60); }, KeyX: () => xray.click(), KeyG: () => auto.click(), KeyM: () => openNew(), KeyL: link, KeyT: () => snd.click(),
    KeyH: () => root.classList.toggle('weg'), Escape: () => { dlg.hidden = sheet.hidden = true; root.classList.remove('weg'); },
  };
  const fly = { KeyW: ['f', 1], KeyS: ['f', -1], KeyD: ['r', 1], KeyA: ['r', -1], KeyE: ['u', 1], KeyQ: ['u', -1] }, down = new Set();
  const steer = () => { free.f = free.r = free.u = 0; for (const c of down) if (fly[c]) free[fly[c][0]] += fly[c][1]; };
  addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target.closest?.('input')) { if (e.code === 'Escape') dlg.hidden = true; return; }
    if ((e.code === 'Space' || e.code === 'Enter') && e.target.closest?.('button')) return;
    free.fast = e.shiftKey;
    if (fly[e.code] && D.cam === 'frei') { down.add(e.code); steer(); e.preventDefault(); return; }
    const fn = act[e.code]; if (!fn) return;
    e.preventDefault(); if (!e.repeat || e.code === 'KeyN') fn();
  });
  addEventListener('keyup', (e) => { free.fast = e.shiftKey; down.delete(e.code); steer(); });
  addEventListener('blur', () => { down.clear(); steer(); });
  const pic = D.renderer.domElement;
  pic.addEventListener('pointerdown', (e) => { dlg.hidden = sheet.hidden = true; pic.setPointerCapture(e.pointerId); pic.dataset.zieht = '1'; });
  pic.addEventListener('pointermove', (e) => { if (pic.hasPointerCapture(e.pointerId)) D.drag(e.movementX, e.movementY); });
  for (const t of ['pointerup', 'pointercancel']) pic.addEventListener(t, () => { delete pic.dataset.zieht; });
  pic.addEventListener('wheel', (e) => { e.preventDefault(); D.zoom(Math.sign(e.deltaY)); }, { passive: false });

  let slow = 0;
  const old = D.onChange;
  D.onChange = (what) => { old?.(what); if (what === 'match') fill(); else if (what === 'bot') { held.clear(); slow = 0; } };
  fill();
  return {
    say,
    update(dt) {
      if ((slow -= dt) <= 0) { slow = 0.2; order(); }
      show();
      for (const [id, b] of cams) press(b, id === D.cam);
      for (const [v, b] of rates) press(b, !D.pause && v === D.tempo);
      press(pause, D.pause); put(pause.lastChild, D.pause ? 'Weiter' : 'Pause'); press(xray, D.info); press(auto, D.regie); press(snd, !!D.sound);
    },
  };
}
