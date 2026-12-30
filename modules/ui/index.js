// Menü und HUD. Schnittstelle und Beispiele: README.md in diesem Ordner.
import './fonts.js';
import { CSS } from './style.js';
import { h, text, hex } from './dom.js';
import { loadSettings, saveSettings, loadProgress, saveProgress, randomName, cleanRoom } from './settings.js';
import { gunVars } from './icons.js';
import { createPictures } from './pictures.js';
import { createHud } from './hud.js';
import { createScores, createDeath, createEnd } from './boards.js';
import { createMenu } from './menu.js';

export { loadSettings };

export function createUI({ root, bus, settings, maps = [], weapons = [], skins = [], levels, features = {}, parts, ...calls }) {
  if (!document.querySelector('style[data-hu]')) { const s = h('style'); s.dataset.hu = ''; s.textContent = CSS; document.head.append(s); }
  if (!settings.name) settings.name = randomName();
  if (!maps.some((m) => m.id === settings.map) && maps[0]) settings.map = maps[0].id;
  if (settings.skin >= skins.length) settings.skin = 0;

  const el = h('div', 'hu'), ui = { onPlay: null, onResume: null, onLeave: null, onRespawn: null, onSettings: null, onFullscreen: null, ...calls, free: null };
  let mode = '', dead = false, tab = false, last = null, saveT = 0, grab = null;
  const names = new Map();
  const cx = {
    ui, root: el, bus, settings, maps, weapons, skins, u: 1, narrow: false, mode, busy: false, net: null, room: '', byId: new Map(), progress: loadProgress(),
    features: { online: false, fps: false, ...features },
    levels: levels ?? DEFAULT_LEVELS,
    sound: (what) => bus.emit('ui', { what }),
    nameOf: (id) => cx.byId.get(id)?.name ?? names.get(id) ?? 'Jemand',
    // Bots nennen ihre Figur beim Namen, Menschen über die Stelle in der Liste
    skinOf: (f) => skins.find((s) => s.id === f?.skin) ?? skins[(Number(f?.skin) || 0) % (skins.length || 1)],
    colorOf: (f) => hex(cx.skinOf(f)?.color ?? cx.skinOf(f)?.vest),
    // Wer über einen Link mit Raumcode kommt, tritt diesem Raum bei, bis etwas anderes gewählt wird
    linked: false,
    readLink() { let c = ''; try { c = cleanRoom(decodeURIComponent((globalThis.location?.hash ?? '').slice(1))); } catch { /* kaputter Link */ } if (c) { cx.room = c; cx.linked = true; } },
    isOnline: () => cx.features.online && (cx.linked || settings.mode === 'online'),
    leave() { cx.linked = false; cx.room = ''; ui.onLeave?.(); },
    mapId: settings.map,
    mapName: () => maps.find((m) => m.id === cx.mapId)?.name ?? '',
    changed(key) {
      if (key === 'hudSize') measure();
      if (key === 'crosshair') { hud.restyle(); cx.onCross?.(); }
      clearTimeout(saveT); saveT = setTimeout(() => saveSettings(settings), 250);
      ui.onSettings?.(settings, key);
      menu.refresh();
    },
    saveProgress: () => saveProgress(cx.progress),
    // Solange eine neue Taste gesucht wird, geht alles hierhin statt ins Menü
    capture(fn) { grab = fn; },
    tipsReset: () => globalThis.HOPS?.tips?.reset ?? null,
    play() {
      const online = cx.isOnline();
      saveSettings(settings);
      menu.close(true);
      // Erst wenn das Laden spürbar dauert, sagt der Knopf Bescheid
      clearTimeout(waitT); waitT = setTimeout(() => wait(true), 200);
      ui.onPlay?.({ mode: online ? 'online' : 'solo', name: settings.name, map: settings.map, slot: settings.slot, skin: settings.skin, bots: settings.bots, difficulty: settings.difficulty, room: online ? cx.room : '' });
    },
  };
  let waitT = 0;
  function wait(v) {
    clearTimeout(waitT);
    if (mode !== 'menu') v = false;
    if (v) waitT = setTimeout(() => wait(false), 15000); // falls niemand mehr antwortet
    if (cx.busy !== v) { cx.busy = v; menu.refresh(); }
  }
  cx.readLink();
  cx.pics = createPictures(parts);
  weapons.forEach((_, i) => { gunVars(el, i); });

  const hud = createHud(cx), scores = createScores(cx), death = createDeath(cx), end = createEnd(cx), menu = createMenu(cx);
  const lost = h('div', 'hu-weg', 'Verbindung weg, wird neu aufgebaut'); lost.hidden = true;
  const error = h('div', 'hu-fehler'); error.hidden = true; error.setAttribute('role', 'alert');
  el.append(hud.el, death.el, scores.el, end.el, menu.el, menu.pause, menu.boards, lost, error);
  root.append(el);
  // Erst die Waffen-Silhouetten fürs HUD, dann in Ruhe die Porträts
  setTimeout(() => { weapons.forEach((_, i) => cx.pics.mask(i).then((m) => { if (m) gunVars(el, i, m); })); }, 900);
  setTimeout(() => skins.forEach((s, i) => cx.pics.skin(s, i % 5)), 4000);

  /* ------------------------------------------------------- Größe */
  function measure() {
    const w = el.clientWidth || innerWidth, H = el.clientHeight || innerHeight;
    cx.narrow = w / H < 1.15 || (w < 760 && w / H < 1.5);
    // Schmal: nach der Breite, damit Schrift lesbar bleibt. Sonst nach der knapperen Seite von 1600 × 900.
    cx.u = cx.narrow ? Math.max(0.68, Math.min(1.25, Math.min(w / 560, H / 860))) : Math.max(0.5, Math.min(2.4, Math.min(w / 1600, H / 900)));
    el.classList.toggle('narrow', cx.narrow);
    el.style.setProperty('--u', cx.u + 'px');
    el.style.setProperty('--h', cx.u * (settings.hudSize ?? 1) + 'px');
    hud.size(w, H, cx.u * (settings.hudSize ?? 1));
    menu.layout(); end.fit();
    if (mode === 'end') ui.free = end.area();
  }
  new ResizeObserver(measure).observe(el);

  /* ---------------------------------------------------- Eingaben */
  const swallow = (e) => { e.preventDefault(); e.stopImmediatePropagation(); };
  function catcher(e) {
    if (!grab) return;
    // Der Klick auf ein Feld soll weiter gehen, alles andere ist die neue Taste
    if (grab(e)) { swallow(e); blockUp = e.type === 'mousedown'; }
  }
  let blockUp = false;
  for (const t of ['keydown', 'mousedown', 'wheel']) addEventListener(t, catcher, { capture: true, passive: false });
  for (const t of ['mouseup', 'click', 'auxclick', 'contextmenu']) addEventListener(t, (e) => { if (blockUp || grab) { swallow(e); if (t !== 'mouseup') blockUp = false; else setTimeout(() => { blockUp = false; }, 60); } }, { capture: true });
  addEventListener('keydown', (e) => {
    if (e.code !== 'Escape' || !['menu', 'pause'].includes(mode)) return;
    if (menu.open) { cx.sound('back'); menu.close(); } else if (mode === 'pause' && !e.repeat) ui.onResume?.();
  });
  el.addEventListener('pointerover', (e) => { const b = e.target.closest?.('.hu-box, .hu-karte, .hu-waffe'); if (b && b !== el.over && b.tagName === 'BUTTON') cx.sound('hover'); el.over = b; });

  /* ----------------------------------------------------- Zustand */
  function paint() {
    const game = mode === 'game' || mode === 'pause';
    hud.el.classList.toggle('an', game);
    hud.el.classList.toggle('tot', dead);
    death.el.classList.toggle('an', mode === 'game' && dead);
    scores.el.classList.toggle('an', mode === 'game' && tab);
    end.el.classList.toggle('an', mode === 'end');
    menu.el.classList.toggle('an', mode === 'menu');
    menu.pause.classList.toggle('an', mode === 'pause');
  }
  ui.show = (m) => {
    const was = mode;
    if (m === 'dead') m = 'game';
    mode = cx.mode = m;
    wait(false);
    cx.pics.pause(m === 'game' || m === 'replay');
    if (m !== 'menu' && m !== 'pause') menu.close(true);
    if (was !== m && (m === 'menu' || m === 'pause')) menu.close(true);
    if (m !== 'menu') error.hidden = true;
    dead = m === 'game' && !!last?.me && !last.me.alive;
    tab = false;
    if (dead) death.open();
    if (m === 'end') end.open(last);
    menu.refresh(); paint(); menu.layout();
    if (m === 'end') { end.fit(); ui.free = end.area(); }
    if (m === 'menu' && was !== 'menu') { if (!was) menu.enter(); menu.focus(); }
    if (m === 'pause') menu.focusPause();
  };
  ui.error = (msg) => { text(error, `Online hat nicht geklappt: ${msg}`); error.hidden = false; };
  bus.on('net', (d) => {
    cx.net = d.state === 'off' ? null : d;
    cx.features.online = true; // wer meldet, ist auch da
    wait(d.state === 'connecting');
    lost.hidden = d.state !== 'lost';
    if (d.error && mode === 'menu') ui.error(d.error);
    menu.refresh();
  });

  ui.update = (dt, d) => {
    last = d;
    d.hud ??= d.w && d.w.spread !== undefined ? d.w : null;
    cx.mapId = d.map?.id ?? settings.map;
    cx.byId.clear();
    for (const f of d.fighters ?? []) { cx.byId.set(f.id, f); names.set(f.id, f.name); }
    if (mode !== 'game' && mode !== 'pause') return;
    const now = !!d.me && !d.me.alive && mode === 'game', held = d.input?.held, wants = typeof held === 'function' ? !!held('scores') : !!held?.scores;
    if (now !== dead) { dead = now; if (dead) death.open(); paint(); }
    if (wants !== tab) { tab = wants; if (tab) scores.open(); paint(); }
    hud.update(dt, d);
    if (dead) death.update(dt, d);
    if (tab) scores.update(dt, d);
  };
  measure();
  ui.show('menu');
  return ui;
}

// Falls die Bots ihre eigene Liste nicht mitgeben
const DEFAULT_LEVELS = [
  { id: 'chillig', name: 'Chillig', info: 'Läuft viel, hoppt wenig, trifft selten' },
  { id: 'normal', name: 'Normal', info: 'Kann hoppen und zielen, macht aber Fehler' },
  { id: 'schwitzer', name: 'Schwitzer', info: 'Schnell, treffsicher und immer in Bewegung' },
  { id: 'gottlos', name: 'Gottlos', info: 'Air-Strafes, Haken, Walljumps. Viel Glück, Bruder' },
];
