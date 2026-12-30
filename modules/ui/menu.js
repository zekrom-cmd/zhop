// Startmenü und Pause: ein Containerstapel links, die Auswahl kommt auf einer Tafel am Kran dazu.
import { h, button, text, lap, clock } from './dom.js';
import { box, stack, board } from './stack.js';
import { ICONS } from './icons.js';
import { createOptions, controls, arrows } from './options.js';
import { randomName, isRandomName, cleanName, cleanRoom } from './settings.js';

const MODES = { ffa: 'Jeder gegen jeden', parkour: 'Parkour auf Zeit' };

export function createMenu(cx) {
  const { settings: S, maps, weapons, skins, pics } = cx, ui = cx.ui;
  const el = h('div', 'hu-layer'), pause = h('div', 'hu-layer hu-pause'), boards = h('div', 'hu-layer an');
  boards.style.pointerEvents = 'none';
  let open = null, opener = null, C = null;

  /* -------------------------------------------------------- Stapel */
  const name = h('input'), dice = button('hu-dice', '', () => { S.name = randomName(S.name); name.value = S.name; cx.sound('click'); cx.changed('name'); });
  dice.append(ICONS.dice()); dice.title = 'Anderer Name'; dice.setAttribute('aria-label', 'Zufälligen Namen würfeln');
  name.maxLength = 16; name.spellcheck = false; name.autocomplete = 'off'; name.setAttribute('aria-label', 'Dein Name'); name.placeholder = 'Dein Name';
  name.value = S.name;
  name.addEventListener('input', () => { S.name = cleanName(name.value); cx.changed('name'); });
  name.addEventListener('focus', () => { if (isRandomName(name.value)) name.select(); });
  name.addEventListener('blur', () => { S.name = cleanName(name.value) || randomName(); name.value = S.name; cx.changed('name'); });
  name.addEventListener('keydown', (e) => { if (e.key === 'Enter') start(); });
  const plate = h('div', 'hu-box weiss ganz hu-namebox', h('span', 'hu-front', h('small', '', 'Dein Name'), name), dice);

  const go = box('rot hoch', '', 'Spielen', () => start());
  const bMap = box('gelb', 'Karte', '', () => toggle('map', bMap)), bFoe = box('blau', 'Gegner', '', () => toggle('foes', bFoe));
  const bGun = box('petrol', 'Waffe', '', () => toggle('gun', bGun)), bSkin = box('pflaume', 'Figur', '', () => toggle('skin', bSkin));
  const bOpt = box('stahl', '', 'Einstellungen', () => toggle('options', bOpt));
  const tower = stack([[plate], [go], [bMap, bFoe], [bGun, bSkin], [bOpt]]);
  const full = button('hu-fs', '', () => ui.onFullscreen?.()); full.append(ICONS.full()); full.title = 'Vollbild (F)'; full.setAttribute('aria-label', 'Vollbild');
  el.append(tower, full);

  const pOpt = box('stahl', '', 'Einstellungen', () => toggle('options', pOpt));
  const pTower = stack([[box('rot hoch', '', 'Weiter', () => { cx.sound('start'); ui.onResume?.(); })], [pOpt], [box('blau', '', 'Runde verlassen', () => { cx.sound('back'); cx.leave(); })]]);
  const roomCode = h('b'), copy = button('hu-knopf blau', 'Link kopieren', async () => {
    const link = cx.net?.link || location.href;
    try { await navigator.clipboard.writeText(link); text(copy, 'Link kopiert'); } catch { text(copy, link); }
    setTimeout(() => text(copy, 'Link kopieren'), 2500);
  });
  const roomBox = h('div', 'hu-raum', 'Raum', roomCode, h('p', '', 'Schick den Link deinen Leuten, dann landen sie hier in der Runde.'), copy);
  roomBox.hidden = true;
  pause.append(pTower, roomBox);

  function refresh() {
    const map = maps.find((m) => m.id === S.map) ?? maps[0], online = cx.isOnline(), room = online ? cx.room : '';
    const where = room === 'NEU' ? 'Eigener Raum' : room ? `Raum ${room}` : 'Online';
    go.set(cx.busy ? 'Moment' : room && room !== 'NEU' ? 'Beitreten' : 'Spielen', online ? (room ? where : 'Online, nächste offene Runde') : '');
    bMap.set(map?.name ?? S.map);
    bFoe.set(online ? where : map?.mode === 'parkour' ? 'Allein' : S.bots ? `${S.bots} ${S.bots === 1 ? 'Bot' : 'Bots'}` : 'Keine');
    bGun.set(weapons[S.slot]?.name ?? ''); bSkin.set((skins[S.skin] ?? skins[0])?.name ?? '');
    if (document.activeElement !== name) name.value = S.name;
    const net = cx.net; roomBox.hidden = !(net?.state === 'online' && net.room); if (net?.room) text(roomCode, net.room);
  }
  function start() {
    if (cx.busy) return;
    S.name = cleanName(name.value) || randomName();
    if (document.activeElement === name) name.blur();
    cx.sound('start');
    cx.play();
  }

  /* -------------------------------------------------------- Tafeln */
  const radio = (cls, checked, fn, ...kids) => { const b = button(cls, '', fn); b.append(...kids); b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', String(checked)); return b; };
  const mark = (group, b) => { for (const o of group.querySelectorAll('[role=radio]')) o.setAttribute('aria-checked', String(o === b)); };
  const group = (cls, title) => { const g = h('div', cls); g.setAttribute('role', 'radiogroup'); g.setAttribute('aria-label', title); arrows(g); return g; };
  const about = (m) => {
    const best = cx.progress.times[m.id], end = (t) => (/[.!?]$/.test(t) ? t : t + '.');
    return [end(m.info || MODES[m.mode] || MODES.ffa), best ? `Bestzeit ${lap(best)}` : m.par ? `Zielzeit ${clock(m.par)}` : ''].filter(Boolean).join(' ');
  };
  const PAGES = {
    map: { title: 'Karte', color: 'var(--gelb)', ink: 'var(--dunkel)', fill(body) {
      const g = group('hu-grid', 'Karte'); g.style.setProperty('--c', 'var(--gelb)'); g.style.setProperty('--t', 'var(--dunkel)');
      for (const m of maps) {
        const b = radio('hu-karte', m.id === S.map, () => { S.map = m.id; mark(g, b); cx.sound('click'); cx.changed('map'); refresh(); }, pics.frame(pics.map(m)), h('b', '', m.name), h('span', '', about(m)));
        g.append(b);
      }
      body.append(g);
    } },
    gun: { title: 'Waffe', color: 'var(--petrol)', fill(body) {
      body.append(h('p', '', 'Damit startest du. Dabei hast du immer alle fünf.'));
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
        const b = radio('hu-karte', i === S.skin, () => { S.skin = i; mark(g, b); text(say, s.text ?? ''); cx.sound('click'); cx.changed('skin'); refresh(); }, pics.frame(pics.skin(s, i % 5)), h('b', '', s.name));
        b.addEventListener('pointerenter', () => text(say, s.text ?? ''));
        g.append(b);
      });
      g.addEventListener('pointerleave', () => text(say, skins[S.skin]?.text ?? ''));
      body.append(say, g);
    } },
    foes: { title: 'Gegner', color: 'var(--blau)', fill(body) {
      const solo = h('div'), net = h('div'), draw = () => { solo.hidden = cx.isOnline(); net.hidden = !solo.hidden; };
      if (cx.isOnline()) S.mode = 'online';
      C = controls(cx);
      if (cx.features.online) body.append(C.pick('Spielen', 'mode', [['solo', 'Gegen Bots'], ['online', 'Online']], () => { cx.linked = false; draw(); refresh(); }));
      const info = h('p'), level = () => cx.levels.find((l) => l.id === S.difficulty) ?? cx.levels[1];
      solo.append(C.slide('Wie viele Bots', 'bots', (v) => String(v)), C.pick('Wie gut', 'difficulty', cx.levels.map((l) => [l.id, l.name]), () => text(info, level().info ?? '')), info);
      text(info, level().info ?? ''); info.style.marginTop = 'calc(var(--u)*12)';
      const code = h('input', 'hu-feld'); code.placeholder = 'Code oder Link'; code.setAttribute('aria-label', 'Raumcode'); code.spellcheck = false; code.autocomplete = 'off';
      if (cx.room !== 'NEU') code.value = cx.room;
      code.addEventListener('input', () => { cx.room = cleanRoom(code.value); refresh(); });
      code.addEventListener('keydown', (e) => { if (e.key === 'Enter' && cx.room) start(); });
      net.append(
        h('h3', '', 'Offene Runde'), h('p', '', 'Du kommst in die nächste Runde, in der noch Platz ist. Bots füllen auf.'), button('hu-knopf rot', 'Online zocken', () => { cx.room = ''; start(); }),
        h('h3', '', 'Mit deinen Leuten'), h('p', '', 'Mach einen eigenen Raum auf und schick den Link rum, oder tritt mit einem Code bei.'),
        h('div', 'hu-reihe', button('hu-knopf blau', 'Eigenen Raum aufmachen', () => { cx.room = 'NEU'; start(); }), code, button('hu-knopf', 'Beitreten', () => { if (cx.room && cx.room !== 'NEU') start(); else code.focus(); })));
      net.style.marginTop = 'calc(var(--u)*14)';
      draw(); body.append(solo, net);
    } },
    options: { title: 'Einstellungen', color: 'var(--dunkel)', fill(body) { options ??= createOptions(cx); body.append(options.el); options.open(); } },
  };
  let options = null;

  function toggle(id, from) { cx.sound(open?.id === id ? 'back' : 'click'); if (open?.id === id) close(); else show(id, from); }
  function show(id, from) {
    const moving = !!open;
    close(true);
    const P = PAGES[id], b = board({ title: P.title, color: P.color, ink: P.ink, onClose: () => { cx.sound('back'); close(); } });
    open = { id, el: b }; opener = from;
    from?.classList.add('offen');
    P.fill(b.body);
    boards.append(b);
    if (!moving) { b.classList.add('neu'); pics.hold(340); } // erst fällt die Tafel, dann werden Bilder gerechnet
    (b.querySelector('[aria-checked=true],[aria-selected=true]') ?? b.querySelector('button'))?.focus({ preventScroll: true, focusVisible: false });
    layout();
  }
  function close(quiet) {
    if (!open) return false;
    if (open.id === 'options') options?.close();
    open.el.remove(); C = null; open = null;
    opener?.classList.remove('offen');
    if (!quiet) opener?.focus({ preventScroll: true, focusVisible: false });
    opener = null; layout();
    return true;
  }
  // Freie Fläche rechts vom Stapel, damit die Kamera das Logo dorthin rücken kann
  function layout() {
    if (cx.mode === 'end') return;
    const r = cx.root.getBoundingClientRect(), t = tower.getBoundingClientRect();
    ui.free = cx.narrow ? { x: 0, y: 0, w: r.width, h: Math.max(80, t.top - r.top) } : { x: t.right - r.left + 30 * cx.u, y: 0, w: Math.max(80, r.right - t.right - 30 * cx.u), h: r.height };
  }
  const fitAll = () => { tower.fit(); pTower.fit(); };
  document.fonts?.load?.('40px "Saira Stencil One"').then(fitAll, () => {});
  addEventListener('hashchange', () => { cx.readLink(); refresh(); });
  return { el, pause, boards, refresh, close, layout: () => { fitAll(); layout(); }, enter: () => tower.enter(), get open() { return open; }, focus: () => go.focus({ preventScroll: true, focusVisible: false }), focusPause: () => pTower.querySelector('button').focus({ preventScroll: true, focusVisible: false }) };
}

// Balken für den Vergleich, aus den echten Werten der Waffen: Schaden pro Schuss, Schüsse pro Sekunde, beste Entfernung
function stats(w) {
  const far = w.best?.[1] ?? w.far ?? 60;
  return { dmg: Math.min(1, (w.dmg ?? 30) * (w.rays || 1) / 110), rate: Math.sqrt(1 / (w.rate || 1) / 11), far: Math.min(1, Math.sqrt(far / 120)) };
}
