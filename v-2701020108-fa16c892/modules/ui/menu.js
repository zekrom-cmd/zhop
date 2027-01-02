// Startmenü und Pause: ein Containerstapel links, die Auswahl kommt auf einer Tafel am Kran dazu.
import { h, button, text, on, lap, clock, copyText, fit } from './dom.js';
import { box, stack, board } from './stack.js';
import { ICONS } from './icons.js';
import { createOptions, controls, arrows, tabStop } from './options.js';
import { hints, layoutReady } from './keys.js';
import { LADDER } from '../../js/modes.js';
import { randomName, isRandomName, cleanName, cleanRoom, playsOnline, unplayed, isNew } from './settings.js';
import { stamp } from './stamps.js';

// Abschnitte der Kartenwahl: Überschrift, was einen dort erwartet und wie das Fach „Karte“ dann heißt
const SECTIONS = {
  kampf: ['Kampf', 'Für jede Spielart.', 'Karte'],
  parcours: ['Parcours', 'Gegen die Uhr. Zielzeit geknackt, Stempel drauf.', 'Karte, Parcours'],
  ueben: ['Üben', 'Alle Tricks, einer nach dem anderen.', 'Karte, Üben'],
};
// Bots, Stärke und Spielart gibt es nur beim Kampf
export const kind = (m) => (SECTIONS[m?.group] ? m.group : m?.mode === 'parkour' ? 'parcours' : 'kampf');
export const SCHOOL = 'fahrschule';
// „Karte, 3 neu“: So viele davon hat man noch nie gestartet
const counted = (label, list, played) => { const n = list.filter((m) => unplayed(played, m.id)).length; return n ? `${label}, ${n} neu` : label; };
export const SIGNS = { ffa: ICONS.skull, leiter: ICONS.ladder, paket: ICONS.parcel, lotse: ICONS.scope, kartoffel: ICONS.potato, sonder: ICONS.dice, scheiben: ICONS.target };

// Feld und Würfel für den eigenen Namen, hier und auf der Endtafel. Einen gewürfelten Namen überschreibt man gleich.
export function nameField(roll) {
  const input = h('input'), dice = button('hu-dice', '', roll);
  dice.append(ICONS.dice()); dice.title = 'Anderer Name'; dice.setAttribute('aria-label', 'Zufälligen Namen würfeln');
  input.maxLength = 16; input.spellcheck = false; input.autocomplete = 'off'; input.setAttribute('aria-label', 'Dein Name'); input.placeholder = 'Dein Name';
  input.addEventListener('focus', () => { if (isRandomName(input.value)) input.select(); });
  return { input, dice };
}

export function createMenu(cx) {
  const { settings: S, maps, weapons, skins, pics } = cx, ui = cx.ui;
  const el = h('div', 'hu-layer'), pause = h('div', 'hu-layer hu-pause'), boards = h('div', 'hu-layer an');
  boards.style.pointerEvents = 'none';
  let open = null, opener = null, C = null;

  /* -------------------------------------------------------- Stapel */
  const { input: name, dice } = nameField(() => { S.name = randomName(S.name); name.value = S.name; cx.sound('click'); cx.changed('name'); });
  name.value = S.name;
  name.addEventListener('input', () => { S.name = cleanName(name.value); cx.changed('name'); });
  name.addEventListener('blur', () => { S.name = cleanName(name.value) || randomName(); name.value = S.name; cx.changed('name'); });
  name.addEventListener('keydown', (e) => { if (e.key === 'Enter') { if (cx.phone) name.blur(); else start(); } });
  const plate = h('div', 'hu-box weiss ganz hu-namebox', h('span', 'hu-front', h('small', '', 'Dein Name'), name), dice);
  plate.fit = () => fit(name);

  const go = box('rot hoch', '', 'Spielen', () => start()), bPal = box('blau hoch freunde', '', 'Mit Freunden', () => start({ mode: 'online', room: 'NEU' }, bPal));
  const bMap = box('gelb', 'Karte', '', () => toggle('map', bMap)), bFoe = box('blau', 'Gegner', '', () => toggle('foes', bFoe));
  const bRule = cx.modes.length > 1 && box('himmel', 'Spielart', '', () => toggle('rules', bRule));
  const bGun = box('petrol', 'Waffe', '', () => toggle('gun', bGun)), bSkin = box('pflaume', 'Figur', '', () => toggle('skin', bSkin));
  const bOpt = box('stahl', '', 'Optionen', () => toggle('options', bOpt)), bCard = cx.stamps && box('gruen', 'Stempelkarte', '', () => toggle('card', bCard));
  const bStick = cx.stickers && box('klebt', 'Aufkleber', '', () => toggle('stickers', bStick));
  // Immer zwei nebeneinander, was allein bleibt, geht über die ganze Breite
  const pairs = (list) => list.flatMap((b, i) => (i % 2 ? [] : [list.slice(i, i + 2)])), rest = [bSkin, bStick, bCard, bOpt].filter(Boolean);
  if (rest.length % 2) bOpt.classList.add('flach');
  const tower = stack([[plate], [go, bPal], [bMap, bRule].filter(Boolean), [bFoe, bGun], ...pairs(rest)]);
  // Für alle, die noch nie im Ziel der Fahrschule waren: ein Dachschild wie auf dem Fahrschulauto. Ein Klick fährt los.
  const sign = button('hu-schild', '', () => start({ map: SCHOOL, mode: 'solo' }));
  sign.append(h('span', '', h('i'), h('span', '', h('small', '', 'Neu hier? Erst mal in die'), h('b', '', 'Fahrschule')), h('i')));
  tower.prepend(sign);
  const full = button('hu-fs', '', () => ui.onFullscreen?.()); full.append(ICONS.full()); full.title = 'Vollbild (F)'; full.setAttribute('aria-label', 'Vollbild');
  el.append(tower, full);

  const pOpt = box('stahl', '', 'Optionen', () => toggle('options', pOpt)), pCard = cx.stamps && box('gruen', 'Stempelkarte', '', () => toggle('card', pCard));
  const pStick = cx.stickers && box('klebt', 'Aufkleber', '', () => toggle('stickers', pStick));
  const pTower = stack([[box('rot hoch', '', 'Weiter', () => { cx.sound('start'); ui.onResume?.(); })], ...pairs([pCard, pStick, pOpt].filter(Boolean)), [box('blau', '', 'Runde verlassen', () => { cx.sound('back'); cx.leave(); })]]);
  // Sperrt der Browser die Zwischenablage, steht der Link ab dann zum Markieren auf der Karte
  const SEND = 'Schick den Link deinen Leuten, dann landen sie hier in der Runde.', invite = () => cx.net?.link || cx.link();
  const roomCode = h('b'), how = h('p', '', SEND), plain = h('p', 'hu-link'), copy = button('hu-knopf blau', 'Link kopieren', async () => {
    const done = await copyText(invite());
    plain.hidden = done; text(how, done ? SEND : 'Dein Browser sperrt das Kopieren. Klick den Link an und kopier ihn von Hand.');
    if (done) { text(copy, 'Link kopiert'); setTimeout(() => text(copy, 'Link kopieren'), 2500); }
    refresh(); layout();
    if (!done) getSelection()?.selectAllChildren(plain); // dann reicht Strg+C
  });
  const roomBox = h('div', 'hu-raum', 'Raum', roomCode, how, plain, copy); plain.hidden = true;
  roomBox.hidden = true;
  pause.append(pTower, roomBox);
  // Die Tasten, wie sie gerade belegt sind. Startmenü und Pause teilen sich das Schild, layout() hängt es auf.
  const help = h('ul', 'hu-hilfe'); help.setAttribute('aria-label', 'Tasten');
  let lines = []; // [Zeile, true = macht zuerst Platz]
  layoutReady.then((changed) => { if (changed) refresh(); });
  // In der Pause steht darunter, welches Stück gerade läuft. true = die Zeile kommt dazu oder fällt weg.
  const song = h('li', 'hu-lied', ICONS.note(), h('b'));
  let title = '';
  function tune() {
    const was = title;
    title = cx.mode === 'pause' ? cx.tune() : '';
    if (title !== was) { text(song.lastChild, title); song.setAttribute('aria-label', `Musik: ${title}`); }
    return !title !== !was;
  }

  // Parcours, Fahrschule und Spielarten mit solo spielt man allein. Online gilt statt einer Spielart, die es dort nicht gibt, die erste.
  const mode = () => cx.modes.find((m) => m.id === S.rules), shared = () => (playsOnline(mode()) ? mode() : cx.modes.find(playsOnline)), valid = () => (cx.isOwn() ? shared() : mode());
  const alone = () => kind(chosen()) !== 'kampf' || !!mode()?.solo;
  function refresh() {
    const map = chosen(), fight = kind(map) === 'kampf', online = cx.isOnline(), own = cx.isOwn(), room = online ? cx.room : '', joins = !!room;
    if (fight) fought = map;
    const where = room ? `Raum ${room}` : cx.net?.direct ? 'Mit Freunden' : 'Online';
    // Bots, Stärke und Spielart gibt es, wo man sie bestimmt: Offene Runden, fremde Räume, Parcours und Üben haben ihre eigenen Regeln
    const choice = own || (!online && fight), here = shared(), odd = bRule && here && (choice ? here !== mode() : here !== cx.modes[0]); // odd: Was im eigenen Raum gespielt wird, steht sonst nirgends
    // Solange er verbindet, steht das auf dem Knopf, der gedrückt wurde, und klein, wie man es lässt
    const label = (b, main, small) => { const v = pressed === b && cx.busy; b.set(v || main, v === 'Verbinde' && !cx.stuck ? 'Esc bricht ab' : small); };
    label(bPal, 'Mit Freunden', !fight ? `Auf ${arena().name}` : odd ? here.name : 'Eigener Raum');
    if (cx.phone) go.set(copied ? 'Link kopiert' : 'Link schicken', copied ? 'Ab damit auf den Rechner' : 'Gezockt wird am Rechner');
    else label(go, joins ? 'Beitreten' : 'Spielen', joins ? where : own ? `Eigener Raum${fight ? '' : ` auf ${arena().name}`}` : online ? 'Nächste offene Runde' : cx.missing ? `Raum ${cx.missing} nicht erreichbar` : fight ? '' : goal(map));
    on(bMap, 'lang', (map?.name ?? S.map).length > 13); // dann zwei Zeilen statt winziger Schrift
    const { played } = cx.progress;
    bMap.set(map?.name ?? S.map, counted(SECTIONS[kind(map)][2], maps, played.maps));
    const level = !online && !alone() && S.bots && cx.levels.find((l) => l.id === S.difficulty)?.name;
    bFoe.set(online ? where : alone() ? 'Allein' : S.bots ? `${S.bots} ${S.bots === 1 ? 'Bot' : 'Bots'}` : 'Keine', level ? `Gegner, ${level}` : 'Gegner');
    const rules = bRule && choice ? valid()?.id : 'ffa';
    if (bRule) bRule.set(valid()?.name ?? '', counted('Spielart', own ? cx.modes.filter(playsOnline) : cx.modes, played.rules));
    // Allein unterwegs braucht keiner Gegner, außer um auf Online umzuschalten
    const moved = [wide(bPal, go, cx.features.online && !cx.phone && !joins), wide(bRule, bMap, choice), wide(bFoe, bGun, fight || cx.features.online)], passed = !maps.some((m) => m.id === SCHOOL) || cx.progress.times[SCHOOL] > 0;
    if (moved.some(Boolean)) tower.fit();
    const net = cx.net, turned = [toggled(sign, !(passed || cx.phone || (cx.linked && online))), toggled(roomBox, net?.state === 'online' && net.room), !plain.hidden && plain.textContent !== invite(), keyCaps()];
    if (net?.room) text(roomCode, net.room);
    if (!plain.hidden) text(plain, invite());
    bGun.set(rules === 'leiter' ? 'Der Reihe nach' : rules === 'lotse' ? weapons[2]?.name ?? '' : rules === 'kartoffel' ? weapons[4]?.name ?? '' : weapons[S.slot]?.name ?? ''); bSkin.set((skins[S.skin] ?? skins[0])?.name ?? '');
    if (document.activeElement !== name) name.value = S.name;
    plate.fit();
    for (const b of [bCard, pCard]) b?.set(`${cx.deeds.count} von ${cx.deeds.list.length}`, cx.stamps.news ? `Stempelkarte, ${cx.stamps.news} neu` : 'Stempelkarte');
    for (const b of [bStick, pStick]) if (b) { b.set(cx.stickers.name(), cx.stickers.news ? `Aufkleber, ${cx.stickers.news} neu` : 'Aufkleber'); cx.stickers.dress(b); }
    if (turned.some(Boolean)) layout();
  }
  // true = war vorher anders
  function toggled(e, show) { const was = e.hidden; e.hidden = !show; return was !== e.hidden; }
  function keyCaps() {
    const rows = hints(S).filter(([what]) => what !== 'Aufkleber' || cx.stickers), now = rows.join('|');
    if (help.now === now) return false;
    help.now = now;
    lines = rows.map(([what, caps, spare]) => [h('li', '', h('span', '', caps.flatMap((c) => [c === 'bis' ? c : h('kbd', '', c), ' '])), what), spare]);
    help.replaceChildren(...lines.map(([li]) => li));
    return true;
  }
  const chosen = () => maps.find((m) => m.id === S.map) ?? maps[0];
  // Online gibt es nur Kampf. Steht etwas anderes da, wird es die Kampf-Karte, die zuletzt gewählt war, sonst die erste.
  let fought = null, pressed = go; // pressed: Der Knopf, der gerade verbindet
  const arena = () => (kind(chosen()) === 'kampf' ? chosen() : fought ?? maps.find((m) => kind(m) === 'kampf') ?? maps[0]);
  // Verschwindet das eine Fach, wird das daneben so breit wie der Stapel. Lag der Fokus darauf, stünde er sonst nirgends.
  function wide(one, next, show) {
    if (!one || one.hidden === !show) return false;
    const lost = !show && document.activeElement === one;
    one.hidden = !show; next.classList.toggle('ganz', !show);
    if (lost) focus(go);
    return true;
  }
  const focus = (e) => e?.focus({ preventScroll: true, focusVisible: cx.byKey });
  // Die Zeit, um die es geht: erst die Zielzeit, danach nur noch die eigene
  function goal(m) {
    const best = cx.bestOf(m?.id), par = m?.par;
    return [par && !(best <= par) ? `Zielzeit ${clock(par)}` : '', best ? `Bestzeit ${lap(best)}` : ''].filter(Boolean).join(', ');
  }
  function start(over, by = go) {
    if (cx.busy) return;
    pressed = by.hidden ? go : by;
    S.name = cleanName(name.value) || randomName();
    if (document.activeElement === name) name.blur();
    cx.sound(cx.phone ? 'click' : 'start');
    cx.play(over);
  }
  // Am Handy geht statt der Runde der Link raus: übers Teilen-Menü, sonst in die Zwischenablage, sonst zum Markieren auf eine Tafel
  let copied = false;
  async function share() {
    const url = cx.link();
    try { await navigator.share({ title: 'HOPS', url }); return; } catch (e) { if (e?.name === 'AbortError') return; }
    if (!await copyText(url)) { show('link', go); getSelection()?.selectAllChildren(boards.querySelector('.hu-link')); return; }
    copied = true; refresh();
    setTimeout(() => { copied = false; refresh(); }, 2500);
  }

  /* -------------------------------------------------------- Tafeln */
  const radio = (cls, checked, fn, ...kids) => { const b = button(cls, '', fn); b.append(...kids); b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', String(checked)); return b; };
  const mark = (group, b) => { for (const o of group.querySelectorAll('[role=radio]')) o.setAttribute('aria-checked', String(o === b)); tabStop(group); };
  const group = (cls, title) => { const g = h('div', cls); g.setAttribute('role', 'radiogroup'); g.setAttribute('aria-label', title); arrows(g); return g; };
  const fresh = (what, m) => (isNew(cx.progress.played[what], m.id) ? [' ', h('em', 'hu-neu', 'Neu')] : []);
  // Karte zum Auswählen. Wo die Uhr läuft, stehen die Zeiten gleich dabei, und was geschafft ist, trägt einen Stempel.
  function card(m, k, pick) {
    const best = cx.bestOf(m.id), cell = (n, v) => h('span', '', h('small', '', n), v), kids = [pics.frame(pics.map(m)), h('b', '', m.name), ...fresh('maps', m)];
    const done = k === 'ueben' ? best && 'Bestanden' : k === 'parcours' && best <= m.par && 'Geschafft';
    if (k === 'ueben' && !best) kids.push(h('span', 'hu-zeiten', cell('Prüfung', 'noch offen')));
    else if (k !== 'kampf') kids.push(h('span', 'hu-zeiten', m.par ? cell('Zielzeit', clock(m.par)) : null, cell('Bestzeit', best ? lap(best) : 'noch keine')));
    if (done) kids.push(h('span', 'hu-fertig', stamp({ id: m.id, name: done, group: 'Parcours' })));
    return radio('hu-karte', m.id === S.map, pick, ...kids);
  }
  const PAGES = {
    map: { title: 'Karte', color: 'var(--gelb)', ink: 'var(--dunkel)', fill(body) {
      const g = group('hu-karten', 'Karte'), all = [], down = kind(chosen()) !== 'kampf'; g.style.setProperty('--c', 'var(--gelb)'); g.style.setProperty('--t', 'var(--dunkel)');
      if (down) for (const m of maps) if (kind(m) !== 'kampf') pics.map(m); // dorthin rollt die Tafel, also diese Bilder zuerst
      let before = 0; // so viele Spalten nimmt der Abschnitt davor, der letzte bekommt den Rest der Reihe
      for (const [k, [title, what]] of Object.entries(SECTIONS)) {
        const list = maps.filter((m) => kind(m) === k);
        if (!list.length) continue;
        // Unter der Überschrift: die Karte, auf die man zeigt, sonst die gewählte, sonst was einen hier erwartet.
        // Alle Sätze liegen aufeinander, damit die Karten nicht rutschen, wenn ein längerer dran ist.
        const says = [...new Set([what, ...list.map((m) => m.info).filter(Boolean)])].map((t) => h('span', '', t)), grid = h('div', 'hu-grid');
        const show = (m) => { const t = (m ?? list.find((x) => x.id === S.map))?.info || what; for (const e of says) on(e, 'an', e.textContent === t); };
        for (const m of list) {
          const b = card(m, k, () => { S.map = m.id; mark(g, b); all.forEach((f) => f()); cx.sound('click'); cx.changed('map'); refresh(); });
          b.addEventListener('pointerenter', () => show(m)); b.addEventListener('focus', () => show(m)); b.addEventListener('blur', () => show());
          grid.append(b);
        }
        grid.addEventListener('pointerleave', () => show());
        show(); all.push(show);
        const part = h('section', k, h('div', 'hu-kopf', h('h3', '', title), h('p', '', says)), grid);
        part.style.setProperty('--z', list.length); part.style.setProperty('--v', before);
        before = k === 'parcours' ? Math.max(2, list.length) : list.length;
        g.append(part);
      }
      if (all.length < 2) g.classList.add('eins');
      body.append(g);
    } },
    rules: { title: 'Spielart', color: 'var(--himmel)', ink: 'var(--dunkel)', fill(body) {
      const g = group('hu-arten', 'Spielart');
      for (const m of cx.modes) {
        if (cx.isOwn() && !playsOnline(m)) continue;
        const b = radio('hu-art', m === valid(), () => { S.rules = m.id; mark(g, b); cx.sound('click'); cx.changed('rules'); refresh(); }, SIGNS[m.id]?.() ?? h('span'), h('div', '', h('b', '', m.name), h('i', '', m.text ?? '')), ...fresh('rules', m));
        g.append(b);
      }
      body.append(g);
    } },
    gun: { title: 'Waffe', color: 'var(--petrol)', fill(body) {
      const rules = bRule && !bRule.hidden ? S.rules : 'ffa', later = 'Deine Wahl hier gilt für die anderen Spielarten.';
      body.append(h('p', '', S.map === SCHOOL ? `In der Fahrschule bekommst du an jeder Station die Waffe, die du brauchst. ${later.replace('Spielarten', 'Karten')}` : rules === 'leiter' ? `In der Waffenleiter fangen alle mit ${weapons[LADDER.steps[0]]?.name} an, danach bringt jede Stufe eine neue. ${later}`
        : rules === 'kartoffel' ? `Hier haben alle nur ${weapons[4]?.name}, und die tut nicht weh. ${later}` : rules === 'lotse' ? `Hier haben alle nur ${weapons[2]?.name} und ${weapons[4]?.name}. ${later}` : 'Damit startest du. Dabei hast du immer alle fünf.'));
      const g = group('', 'Startwaffe');
      weapons.forEach((w, i) => {
        const bar = (n, v) => { const u = h('u'); u.style.setProperty('--v', `${Math.round(Math.min(1, Math.max(0.06, v)) * 100)}%`); return h('div', 'hu-wert', h('span', '', n), u); };
        const st = stats(w);
        const b = radio('hu-waffe', i === S.slot, () => { S.slot = i; mark(g, b); cx.sound('click'); cx.changed('slot'); refresh(); },
          pics.frame(pics.gun(i)), h('div', '', h('b', '', w.name), ' ', h('em', '', w.kind ?? ''), h('i', '', w.text ?? '')), h('div', '', bar('Schaden', st.dmg), bar('Feuerrate', st.rate), bar('Reichweite', st.far)));
        g.append(b);
      });
      body.append(g);
    } },
    skin: { title: 'Figur', color: 'var(--pflaume)', fill(body) {
      const say = h('p', '', skins[S.skin]?.text ?? ''), g = group('hu-grid hu-skins', 'Figur'); g.style.setProperty('--c', 'var(--pflaume)');
      skins.forEach((s, i) => {
        const b = radio('hu-karte', i === S.skin, () => { S.skin = i; mark(g, b); text(say, s.text ?? ''); cx.sound('click'); cx.changed('skin'); refresh(); }, pics.frame(pics.skin(s, i % 5, true)), h('b', '', s.name));
        b.addEventListener('pointerenter', () => text(say, s.text ?? '')); b.addEventListener('focus', () => text(say, s.text ?? ''));
        g.append(b);
      });
      for (const t of ['pointerleave', 'focusout']) g.addEventListener(t, () => text(say, skins[S.skin]?.text ?? ''));
      body.append(say, g);
    } },
    foes: { title: 'Gegner', color: 'var(--blau)', fill(body) {
      const fight = kind(chosen()) === 'kampf', bots = !alone(), direct = !!cx.net?.direct, solo = h('div'), net = h('div', 'hu-online'), own = h('div'), info = h('p'), lone = h('p', '', fight ? `${mode()?.name} spielst du allein. Für Bots nimm eine andere Spielart.` : 'Hier bist du allein unterwegs. Bots gibt es nur beim Kampf.');
      if (cx.isOnline()) cx.lend('mode', 'online'); // wer über einen Raumlink kommt, hat das nicht selbst gewählt
      C = controls(cx);
      const level = () => cx.levels.find((l) => l.id === S.difficulty) ?? cx.levels[1];
      const crew = [C.slide('Wie viele Bots', 'bots', (v) => String(v)), C.pick('Wie gut', 'difficulty', cx.levels.map((l) => [l.id, l.name]), () => text(info, level().info ?? '')), info];
      text(info, level().info ?? ''); info.style.marginTop = lone.style.marginTop = 'calc(var(--u)*12)';
      // Im eigenen Raum bestimmt man die Bots wie gegen sie, also sind es dieselben Regler. Sie wandern dorthin, wo sie gerade gelten.
      const draw = () => { const online = cx.isOnline(); solo.hidden = online; net.hidden = !online; if (online) own.replaceChildren(...crew); else if (bots) solo.replaceChildren(...crew); else solo.replaceChildren(lone); };
      if (cx.features.online) body.append(C.pick('Spielen', 'mode', [['solo', bots ? 'Gegen Bots' : 'Allein'], ['online', direct ? 'Mit Freunden' : 'Online']], () => { cx.linked = false; cx.keep('mode'); draw(); refresh(); }));
      const code = h('input', 'hu-feld'); code.placeholder = 'Code oder Link'; code.setAttribute('aria-label', 'Raumcode'); code.spellcheck = false; code.autocomplete = 'off';
      code.value = cx.room;
      const enter = () => { if (cx.room) start(); else code.focus(); };
      code.addEventListener('input', () => { const c = cleanRoom(code.value); cx.room = c === 'NEU' ? '' : c; refresh(); }); // NEU heißt in onPlay: eigener Raum
      code.addEventListener('keydown', (e) => { if (e.key === 'Enter') enter(); });
      // Ohne Server gibt es keine offenen Runden
      if (!direct) net.append(h('h3', '', 'Offene Runde'), h('p', '', 'Du kommst in die nächste Runde, in der noch Platz ist. Bots füllen auf.'), button('hu-knopf rot', 'Online zocken', () => { cx.linked = false; cx.room = ''; start({ mode: 'online' }); }));
      const rules = shared()?.name;
      net.append(
        h('h3', '', 'Eigener Raum'), h('p', '', `Du machst auf und bestimmst, deine Leute kommen über den Link dazu. Gespielt wird ${rules ? `${rules} ` : ''}auf ${arena().name}${fight ? '' : ', denn online gibt es nur Kampf'}.`),
        own, button('hu-knopf blau', 'Eigenen Raum aufmachen', () => start({ mode: 'online', room: 'NEU' }, bPal)),
        h('h3', '', 'Code bekommen?'), h('div', 'hu-reihe', code, button('hu-knopf', 'Beitreten', enter)));
      net.style.marginTop = 'calc(var(--u)*14)';
      draw(); body.append(solo, net);
    } },
    card: { title: 'Stempelkarte', color: 'var(--gruen)', fill(body) { cx.stamps.fill(body); refresh(); } },
    stickers: { title: 'Aufkleber', color: 'var(--kleber)', ink: 'var(--dunkel)', fill(body) { cx.stickers.fill(body, () => { cx.sound('click'); cx.changed('sticker'); }); refresh(); } },
    link: { title: 'Link schicken', color: 'var(--rot)', fill(body) {
      body.append(h('p', '', 'Teilen und Kopieren sperrt dein Browser hier. Halt den Link gedrückt, kopier ihn und schick ihn dir auf den Rechner.'), h('p', 'hu-link', cx.link()));
    } },
    options: { title: 'Optionen', color: 'var(--dunkel)', fill(body) { options ??= createOptions(cx); body.append(options.el); options.open(); } },
  };
  let options = null;

  function toggle(id, from) { cx.sound(open?.id === id ? 'back' : 'click'); if (open?.id === id) close(); else show(id, from); }
  function show(id, from) {
    const moving = !!open;
    close(true);
    const P = PAGES[id], b = board({ title: P.title, color: P.color, ink: P.ink, onClose: () => { cx.sound('back'); close(); } });
    open = { id, el: b }; opener = from;
    from?.classList.add('offen');
    P.fill(b.body); b.querySelectorAll('[role=radiogroup]').forEach(tabStop);
    boards.append(b);
    if (!moving) { b.classList.add('neu'); pics.hold(340); } // erst fällt die Tafel, dann werden Bilder gerechnet
    const at = b.querySelector('[aria-checked=true],[aria-selected=true]');
    focus(at ?? b.querySelector('button'));
    // Liegt die gewählte Karte weiter unten, rollt die Tafel gleich dorthin
    const low = at ? at.getBoundingClientRect().bottom - b.body.getBoundingClientRect().bottom + 48 * cx.u : 0;
    if (low > 0) b.body.scrollTop = low;
    layout();
  }
  function close(quiet) {
    if (!open) return false;
    if (open.id === 'options') options?.close();
    open.el.remove(); C = null; open = null;
    opener?.classList.remove('offen');
    if (!quiet) focus(opener?.hidden ? go : opener);
    opener = null; layout();
    return true;
  }
  // Online kam dazu oder fiel weg: Was davon abhängt, zeichnet sich auch auf der offenen Tafel neu. Fokus, Schreibmarke und Getipptes bleiben, wo es das noch gibt.
  function renew() {
    if (['foes', 'rules'].includes(open?.id)) {
      const { body } = open.el, at = document.activeElement, who = (e) => e.getAttribute('aria-label') || e.textContent || e.id, mine = body.contains(at) && who(at), top = body.scrollTop;
      const field = () => body.querySelector('.hu-feld'), old = field(), mark = [old?.selectionStart, old?.selectionEnd];
      body.replaceChildren(); PAGES[open.id].fill(body); body.querySelectorAll('[role=radiogroup]').forEach(tabStop);
      const code = field();
      if (old && code) code.value = old.value;
      if (mine !== false) focus([...body.querySelectorAll('button, input')].find((e) => who(e) === mine && e.getClientRects().length) ?? body.querySelector('[aria-checked=true]') ?? body.querySelector('button'));
      if (old && code && document.activeElement === code) code.setSelectionRange(...mark);
      body.scrollTop = top;
    }
    refresh();
    if (opener?.hidden) close(); // das Fach zur Tafel gibt es nicht mehr
  }
  // Freie Fläche rechts vom Stapel, damit die Kamera das Logo dorthin rücken kann
  function layout() {
    if (cx.mode === 'end') return;
    const r = el.getBoundingClientRect(), t = tower.getBoundingClientRect(), roof = t.top + (sign.hidden ? 0 : sign.offsetTop), top = hang(r, roof);
    ui.free = cx.narrow ? { x: 0, y: 0, w: r.width, h: Math.max(80, top - r.top) } : { x: t.right - r.left + 30 * cx.u, y: 0, w: Math.max(80, r.right - t.right - 30 * cx.u), h: r.height };
  }
  // Hängt die Tastenhilfe auf: breit unten rechts über der Raumkarte, schmal auf den Stapel. Jeder Tafel macht sie Platz, und ohne
  // Tastatur braucht sie keiner. Gibt zurück, wo im Startmenü oben alles anfängt.
  function hang(r, roof) {
    const paused = cx.mode === 'pause', layer = paused ? pause : el, room = paused && !roomBox.hidden, u = cx.u;
    help.hidden = cx.phone || !!open;
    if (help.hidden) return roof;
    if (help.parentNode !== layer) layer.append(help);
    tune();
    // Reicht der Platz nicht, fällt erst der Titel weg, dann Schießen, Zielen und Aufkleber, dann alles
    for (const rest of title ? [2, 1, 0] : [1, 0]) {
      help.hidden = false;
      help.replaceChildren(...lines.filter(([, spare]) => rest || !spare).map(([li]) => li), ...(rest > 1 ? [song] : []));
      // Drei Spalten. Mit langen Namen werden es zwei, und zur Not fließt alles um.
      for (const cols of ['drei', 'zwei', 'frei']) {
        help.className = `hu-hilfe ${cols}`;
        const edge = help.getBoundingClientRect().right - parseFloat(getComputedStyle(help).paddingRight) + 1;
        if ([...help.children].every((e) => e.getBoundingClientRect().right < edge)) break;
      }
      // Untereinander gleich breit. Erst die Breite, dann messen: Der Satz auf der Karte bricht danach anders um.
      if (room) roomBox.style.minWidth = cx.narrow ? '' : `${Math.min(760 * u, help.offsetWidth)}px`;
      const code = room ? roomBox.getBoundingClientRect() : null;
      help.style.bottom = `${cx.narrow ? r.bottom - (paused ? pTower.getBoundingClientRect().top : roof) + (paused || sign.hidden ? 30 : 16) * u : code ? r.bottom - code.top + 16 * u : 64 * u}px`;
      // Im Startmenü bleibt das Logo frei, in der schmalen Pause oben Uhr, Rangliste und Raumkarte
      const need = !paused ? (cx.narrow ? r.width * 0.6 : r.height * 0.6) : !cx.narrow ? 0 : code ? code.bottom - r.top + 16 * u : 110 * u;
      help.hidden = help.getBoundingClientRect().top - r.top < need;
      if (!help.hidden) break;
    }
    return cx.narrow && !paused && !help.hidden ? help.getBoundingClientRect().top : roof;
  }
  // Bei offener Tafel läuft Tab im Kreis durch Stapel und Tafel. Hinter dem letzten Knopf läge der Fokus sonst neben dem Spiel, im Chat oder nirgends.
  // Ohne Tafel führt Tab hinaus wie auf jeder Seite, und Esc macht sie zu: So sitzt niemand fest.
  const stops = (root) => [...root.querySelectorAll('button, input')].filter((e) => e.tabIndex >= 0 && !e.disabled && e.getClientRects().length && getComputedStyle(e).visibility === 'visible');
  addEventListener('keydown', (e) => {
    if (e.key !== 'Tab' || !open || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
    const first = stops(cx.mode === 'pause' ? pause : el)[0], last = stops(open.el).at(-1), [from, to] = e.shiftKey ? [first, last] : [last, first];
    if (to && document.activeElement === from) { e.preventDefault(); to.focus(); }
  });
  const fitAll = () => { tower.fit(); pTower.fit(); };
  document.fonts?.load?.('40px "Saira Stencil One"').then(fitAll, () => {});
  addEventListener('hashchange', () => { cx.readLink(); refresh(); });
  const main = () => (pressed.hidden ? go : pressed);
  return { el, pause, boards, main, refresh, renew, close, share, arena, shared, tune: () => { if (tune()) layout(); }, layout: () => { fitAll(); layout(); }, enter: () => { tower.enter(); el.classList.add('erst'); setTimeout(() => el.classList.remove('erst'), 800); }, get open() { return open; }, focus: (again) => (again && !pressed.hidden ? pressed : go).focus({ preventScroll: true, focusVisible: false }), focusPause: () => pTower.querySelector('button').focus({ preventScroll: true, focusVisible: false }) };
}

// Balken für den Vergleich, aus den echten Werten der Waffen: Schaden pro Schuss, Schüsse pro Sekunde, beste Entfernung
function stats(w) {
  const far = w.best?.[1] ?? w.far ?? 60;
  return { dmg: Math.min(1, (w.dmg ?? 30) * (w.rays || 1) / 110), rate: Math.sqrt(1 / (w.rate || 1) / 11), far: Math.min(1, Math.sqrt(far / 120)) };
}
