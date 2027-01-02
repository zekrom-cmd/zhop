// Menü und HUD. Schnittstelle und Beispiele: README.md in diesem Ordner.
import './fonts.js';
import { CSS } from './style.js';
import { h, text, on, hex, copyText } from './dom.js';
import { loadSettings, saveSettings, loadProgress, saveProgress, notePlayed, randomName, cleanRoom, isCode, today } from './settings.js';
import { gunVars } from './icons.js';
import { createPictures } from './pictures.js';
import { createHud } from './hud.js';
import { createScores, createDeath, createEnd } from './boards.js';
import { createMenu, kind } from './menu.js';
import { createStamps, stamp } from './stamps.js';
import { createStickers } from './stickers.js';
import { createNav } from './nav.js';
import { PAD } from '../../js/pad.js';

export { loadSettings };
export { label } from './keys.js';

export function createUI({ root, bus, settings, maps = [], weapons = [], skins = [], levels, features = {}, parts, deeds = null, modes = [], stickers, home = '', ...calls }) {
  if (!document.querySelector('style[data-hu]')) { const s = h('style'); s.dataset.hu = ''; s.textContent = CSS; document.head.append(s); }
  if (!settings.name) settings.name = randomName();
  if (!maps.some((m) => m.id === settings.map) && maps[0]) settings.map = maps[0].id;
  if (settings.skin >= skins.length) settings.skin = 0;
  if (modes.length && !modes.some((m) => m.id === settings.rules)) settings.rules = modes[0].id;

  const el = h('div', 'hu'), ui = { onPlay: null, onResume: null, onLeave: null, onRespawn: null, onSettings: null, onFullscreen: null, ...calls, free: null };
  let mode = '', dead = false, tab = false, last = null, saveT = 0, grab = null;
  const names = new Map(), days = {}; // days: Bestzeiten der Tagestour von anderen Tagen, nur für diese Sitzung
  // Dieselbe Abfrage wie für den Balken #touch der Hauptseite: ohne Maus gibt es nur das Menü, gezockt wird am Rechner
  const touch = matchMedia('(hover: none) and (pointer: coarse)'), bar = document.getElementById('touch');
  const cx = {
    ui, root: el, bus, settings, maps, weapons, skins, deeds, modes, u: 1, narrow: false, mode, busy: '' /* was solange auf dem Knopf steht */, stuck: false /* das Spiel kann das Verbinden nicht abbrechen */, byKey: false, net: null, room: '', byId: new Map(), progress: loadProgress(),
    features: { online: false, fps: false, ...features },
    levels: levels ?? DEFAULT_LEVELS,
    sound: (what) => bus.emit('ui', { what }),
    nameOf: (id) => cx.byId.get(id)?.name ?? names.get(id) ?? 'Jemand',
    // Bots nennen ihre Figur beim Namen, Menschen über die Stelle in der Liste
    skinOf: (f) => skins.find((s) => s.id === f?.skin) ?? skins[(Number(f?.skin) || 0) % (skins.length || 1)],
    colorOf: (f) => hex(cx.skinOf(f)?.color ?? cx.skinOf(f)?.vest),
    // Wer über einen Link mit Raumcode kommt, tritt diesem Raum bei, bis etwas anderes gewählt wird
    linked: false,
    // Der Raum aus dem Link, wenn Online dafür fehlt. Gleich nach dem Start sucht das Spiel noch danach. Fremde Seiten um das Spiel herum haben eigene Anker, deshalb zählen nur Codes vom Spiel.
    get missing() { return late && cx.linked && sure && !cx.features.online ? cx.room : ''; },
    readLink() {
      let at = ''; try { at = decodeURIComponent((globalThis.location?.hash ?? '').slice(1)); } catch { /* kaputter Link */ }
      const code = cleanRoom(at);
      if (code) { cx.room = code; cx.linked = true; sure = isCode(at); }
    },
    isOnline: () => cx.features.online && (cx.linked || settings.mode === 'online'),
    // Macht „Spielen“ einen eigenen Raum auf? Ohne Server gibt es keine offenen Runden, da ist es ohne Code immer so.
    isOwn: () => cx.isOnline() && !cx.room && !!cx.net?.direct,
    // Ein Raumlink ist erledigt, wenn man aus diesem Raum geht. Führt er woanders hin, ist er erst mitten in der Runde aufgegangen oder war noch nicht zu erreichen, also gilt er weiter.
    // Bestzeit einer Karte fürs Menü. Bei der Tagestour zählt nur, was von heute ist
    bestOf(id) { const day = cx.progress.played.maps[id]; return typeof day !== 'string' || day === today() ? cx.progress.times[id] : undefined; },
    leave() { if (!cx.linked || cx.room === cx.net?.room) { cx.linked = false; cx.room = ''; } ui.onLeave?.(); },
    get phone() { return touch.matches; },
    // Zum Verschicken: wo es das Spiel gibt, mit dem Raum, falls einer gewählt ist
    link() { const url = home || location.href, room = cx.isOnline() || (cx.linked && sure) ? cx.room : ''; return room ? `${url.split('#')[0]}#${room}` : url; },
    mapId: settings.map,
    rules: 'ffa', // Spielart der laufenden Runde
    ruleName: () => (cx.rules === 'ffa' ? '' : modes.find((m) => m.id === cx.rules)?.name ?? ''),
    mapName: () => maps.find((m) => m.id === cx.mapId)?.name ?? '',
    changed(key) {
      if (key === 'hudSize') measure();
      if (key === 'crosshair') { hud.restyle(); cx.onCross?.(); }
      clearTimeout(saveT); saveT = setTimeout(save, 250);
      ui.onSettings?.(settings, key);
      menu.refresh();
    },
    saveProgress: () => saveProgress(cx.progress),
    // Solange eine neue Taste gesucht wird, geht alles hierhin statt ins Menü
    capture(fn) { grab = fn; },
    tipsReset: () => globalThis.HOPS?.tips?.reset ?? null,
    // Was gerade läuft, für die Pause. Leer, wenn man nichts davon hört.
    tune: () => (cx.features.music && settings.music > 0 && settings.volume > 0 && globalThis.HOPS?.music?.title) || '',
    // Etwas nur vorerst umstellen: Gespeichert bleibt, was vorher gewählt war, und zurück im Menü gilt es wieder. Mit keep ist es richtig gewählt.
    lend(key, now) { if (now !== settings[key]) { lent[key] = { now, was: settings[key] }; settings[key] = now; } },
    keep(key) { delete lent[key]; },
    // over = { map, mode, room }: nur für diese eine Runde, danach gilt wieder die Wahl von vorher
    play(over = {}) {
      if (cx.phone) { menu.share(); return; }
      if (gone) { wait('Moment'); gone.finally(() => cx.play(over)); return; } // der abgebrochene Start räumt noch auf
      const online = over.mode ? over.mode === 'online' : cx.isOnline(), room = online ? over.room ?? (cx.isOwn() ? 'NEU' : cx.room) : cx.linked && sure && !late && !over.mode ? cx.room : ''; // Raum vom Link auch dann, wenn noch kein Server geantwortet hat, aber nicht mehr, sobald „nicht erreichbar“ dasteht
      cx.lend('map', over.map ?? (online ? menu.arena().id : settings.map)); // online gibt es nur Kampf
      if (online) cx.lend('rules', menu.shared()?.id ?? settings.rules); // und nur, was dort läuft
      save();
      menu.close(true);
      error.hidden = true; // der vom letzten Versuch
      opening = room === 'NEU'; hush = false;
      // Erst wenn das Laden spürbar dauert, sagt der Knopf Bescheid
      clearTimeout(waitT); waitT = setTimeout(() => wait(online ? 'Verbinde' : 'Moment'), 200);
      const run = ui.onPlay?.({ mode: online ? 'online' : 'solo', name: settings.name, map: settings.map, rules: settings.rules, slot: settings.slot, skin: settings.skin, bots: settings.bots, difficulty: settings.difficulty, room });
      if (run?.finally) { running = run; run.finally(() => { if (running === run) { running = gone = null; hush = false; } }); }
    },
  };
  // lent = { map: { now, was } }: nur geliehen, siehe cx.lend. opening: Wir machen gerade selbst einen Raum auf. sure: Der Code im Link sieht aus wie einer vom Spiel. late: Die Welt steht schon 2 s.
  let waitT = 0, lent = {}, opening = false, sure = false, late = false;
  // running: Versprechen des laufenden Starts, falls onPlay eins gibt. gone: Er ist abgebrochen und räumt noch auf. hush: Der nächste Fehler gehört zum Abbruch.
  let running = null, gone = null, hush = false;
  const own = () => Object.fromEntries(Object.entries(lent).filter(([k, v]) => settings[k] === v.now).map(([k, v]) => [k, v.was]));
  const save = () => { clearTimeout(saveT); saveT = 0; saveSettings({ ...settings, ...own() }); };
  addEventListener('pagehide', () => { if (saveT) save(); }); // wer gleich nach einer Änderung neu lädt, behält sie
  function wait(v, sec = 15) {
    clearTimeout(waitT);
    if (mode !== 'menu') v = '';
    if (v) waitT = setTimeout(() => wait(''), sec * 1000); // falls niemand mehr antwortet
    if (cx.busy !== v) { cx.busy = v; menu.refresh(); }
  }
  // Esc, solange verbunden wird. onLeave bricht dann das Verbinden ab. Kann der Hauptcode das nicht, steht net danach noch auf connecting: Dann geht es weiter wie ohne Esc.
  function cancel() {
    if (mode !== 'menu' || cx.busy !== 'Verbinde' || cx.stuck) return;
    cx.sound('back'); hush = true; gone = running;
    ui.onLeave?.();
    if (cx.net?.state !== 'connecting') { wait(''); return; }
    hush = false; gone = null; cx.stuck = true; wait('Verbinde', 45); menu.refresh();
  }
  cx.readLink();
  cx.pics = createPictures(parts);
  weapons.forEach((_, i) => { gunVars(el, i); });

  cx.stickers = createStickers(cx, stickers); cx.stamps = deeds ? createStamps(cx) : null;
  const hud = createHud(cx), scores = createScores(cx), death = createDeath(cx), end = createEnd(cx), menu = createMenu(cx);
  const lost = h('div', 'hu-weg', 'Verbindung weg, wird neu aufgebaut'); lost.hidden = true;
  const error = h('div', 'hu-fehler'); error.hidden = true; error.setAttribute('role', 'alert');
  // Der eigene Raum ist offen: ein Zettel mit dem Link, da, wo sonst die Stempel hängen. Er geht nach 6 s, in der Pause oder sobald der erste Mitspieler da ist.
  const post = h('div', 'hu-marke hu-post'); let postT = 0;
  post.setAttribute('role', 'status');
  async function invite(link) {
    const done = await copyText(link);
    post.replaceChildren(stamp({ id: 'link', name: done ? 'Link kopiert' : 'Raum offen' }), h('span', '', done ? 'Schick ihn deinen Leuten.' : 'Esc, dann „Link kopieren“.'));
    hud.el.append(post); void post.offsetWidth; // erst hinhängen, dann rutscht er herein
    postT = 6;
  }
  el.append(hud.el, death.el, scores.el, end.el, menu.el, menu.pause, menu.boards, lost, error);
  root.append(el);
  // Umrisse fürs HUD aus den echten Modellen, in Ruhe im Menü. Mit now sofort, zusammen rund 15 ms: Wer gleich losspielt, sähe sonst die ganze Runde nur die gezeichneten.
  // Die Rohrzange behält ihren gezeichneten, denn ihr Modell steht senkrecht und wäre in der flachen Leiste nur ein Strich.
  let traced = false;
  function outlines(now = false) {
    if (traced) return;
    traced = now;
    weapons.forEach((w, i) => { if (!w.melee) cx.pics.mask(i, now).then((m) => { if (m) gunVars(el, i, m); }); });
  }
  // Das Menü ist zu sehen, bevor die Welt dahinter steht. Alles Weitere fängt mit dem ersten ui.update() an, denn vorher ist jede Pause des Browsers für die Karte da.
  let fresh = true;
  setTimeout(() => cx.pics.models(), 30);
  function settle() {
    fresh = false;
    cx.pics.pause(mode === 'game' || mode === 'replay');
    setTimeout(() => { late = true; menu.refresh(); }, 2000);
    setTimeout(outlines, 900);
    setTimeout(() => skins.forEach((s, i) => cx.pics.skin(s, i % 5)), 4000); // die Porträts
  }

  /* ------------------------------------------------------- Größe */
  function measure() {
    const foot = cx.phone ? bar?.offsetHeight ?? 0 : 0, w = el.clientWidth || innerWidth, H = (el.clientHeight || innerHeight) - foot; // über dem Balken ist Schluss
    el.classList.toggle('handy', cx.phone);
    el.style.setProperty('--fuss', foot + 'px');
    cx.narrow = w / H < 1.15 || (w < 760 && w / H < 1.5);
    // Schmal: nach der Breite, damit Schrift lesbar bleibt. Sonst nach der knapperen Seite von 1600 × 900.
    cx.u = cx.narrow ? Math.max(0.68, Math.min(1.25, Math.min(w / 560, H / 860))) : Math.max(0.5, Math.min(2.4, Math.min(w / 1600, H / 900)));
    el.classList.toggle('narrow', cx.narrow); el.classList.toggle('flach', !cx.narrow && cx.u < 0.75);
    el.style.setProperty('--u', cx.u + 'px');
    const scale = cx.u * (settings.hudSize ?? 1);
    el.style.setProperty('--h', scale + 'px');
    // Schmal stehen Rangliste und Uhr nebeneinander, und zwischen Fadenkreuz und Tempo müssen Meldung und Tipp passen. Was dort steht, wächst nur so weit.
    el.style.setProperty('--rand', (cx.narrow ? Math.min(scale, w / 552, H / 800) : scale) + 'px');
    hud.size(w, H, scale);
    menu.layout(); end.fit();
    if (mode === 'end') ui.free = end.area();
  }
  // Unterkante der Tafel des Fahrlehrers (#coach der Hauptseite). Sie klappt beim Kommen auf, deshalb die Maße ohne Drehung.
  const teacher = () => { const e = document.getElementById('coach'); return e?.classList.contains('an') ? e.offsetTop + e.offsetHeight + 4 : 0; };
  const watch = new ResizeObserver(measure);
  watch.observe(el); if (bar) watch.observe(bar);
  touch.addEventListener('change', () => { menu.refresh(); measure(); });

  /* ---------------------------------------------------- Eingaben */
  const swallow = (e) => { e.preventDefault(); e.stopImmediatePropagation(); };
  function catcher(e) {
    if (!grab) return;
    // Der Klick auf ein Feld soll weiter gehen, alles andere ist die neue Taste
    if (grab(e)) { swallow(e); clearTimeout(upT); blockUp = e.type === 'mousedown'; }
  }
  let blockUp = false, upT = 0;
  for (const t of ['keydown', 'mousedown', 'wheel']) addEventListener(t, catcher, { capture: true, passive: false });
  // Wer zuletzt getippt hat, bekommt den Rahmen um das zu sehen, was den Fokus hat. Der Browser allein rät dabei manchmal daneben.
  for (const t of ['keydown', 'pointerdown']) addEventListener(t, () => { cx.byKey = t === 'keydown'; }, true);
  for (const t of ['mouseup', 'click', 'auxclick', 'contextmenu']) addEventListener(t, (e) => { if (blockUp || grab) { swallow(e); clearTimeout(upT); if (t !== 'mouseup') blockUp = false; else upT = setTimeout(() => { blockUp = false; }, 60); } }, { capture: true });
  addEventListener('keydown', (e) => {
    if (e.code !== 'Escape' || !['menu', 'pause'].includes(mode)) return;
    // Mehr als die Tafel schließt Esc nicht: Direkt danach rückt der Browser die Maus oft nicht wieder raus, zurück geht es mit „Weiter“
    if (menu.open) { cx.sound('back'); menu.close(); } else cancel();
  });
  // Hat der Browser die Maus schon gefangen, behält er dieses Esc für sich und lässt sie nur los. Beim Wechsel in ein anderes Fenster tut er das auch, aber dann ist der Fokus weg.
  document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement && cx.busy === 'Verbinde') setTimeout(() => { if (document.hasFocus()) cancel(); }, 60); });
  el.addEventListener('pointerover', (e) => { const b = e.target.closest?.('.hu-box, .hu-karte, .hu-waffe, .hu-schild'); if (b && b !== el.over && b.tagName === 'BUTTON') cx.sound('hover'); el.over = b; });

  /* ----------------------------------------------------- Zustand */
  function paint() {
    const game = mode === 'game' || mode === 'pause';
    hud.el.classList.toggle('an', game);
    hud.el.classList.toggle('tot', dead);
    death.el.classList.toggle('an', mode === 'game' && dead && !tab);
    scores.el.classList.toggle('an', mode === 'game' && tab && last?.match?.timed !== false);
    end.el.classList.toggle('an', mode === 'end');
    menu.el.classList.toggle('an', mode === 'menu');
    menu.pause.classList.toggle('an', mode === 'pause');
  }
  ui.show = (m) => {
    const was = mode;
    if (m === 'dead') m = 'game';
    if (was === 'end' && m !== 'end') end.close();
    mode = cx.mode = m;
    wait('');
    if (!was || !fresh) cx.pics.pause(m === 'game' || m === 'replay');
    if (m !== 'menu' && m !== 'pause') menu.close(true);
    if (was !== m && (m === 'menu' || m === 'pause')) menu.close(true);
    if (m !== 'menu') error.hidden = true;
    else { Object.assign(settings, own()); lent = {}; }
    dead = m === 'game' && !!last?.me && !last.me.alive;
    tab = false;
    if (m !== 'game') { postT = 0; on(post, 'an', false); } else outlines(true);
    if (dead) death.open();
    if (m === 'end') end.open(last);
    menu.refresh(); paint(); menu.layout();
    if (m === 'end') { end.fit(); ui.free = end.area(); }
    // Auch wenn der Beitritt von der Tafel aus scheitert: Die ist dann zu, und der Fokus stünde sonst nirgends
    if (m === 'menu' && (was !== 'menu' || document.activeElement === document.body)) { if (!was) menu.enter(); menu.focus(was === 'menu'); }
    if (m === 'pause') menu.focusPause();
  };
  ui.error = (msg, vor = 'Online hat nicht geklappt: ') => { if (hush) hush = false; else { text(error, vor + msg); error.hidden = false; } };
  bus.on('net', (d) => {
    const was = `${cx.features.online} ${!!cx.net?.direct}`;
    cx.net = d.state === 'off' ? null : d; cx.features.online = !!cx.net; // wer meldet, ist auch da
    wait(d.state === 'connecting' ? 'Verbinde' : '', 45); // ohne Server suchen sich die Browser eine Weile
    lost.hidden = d.state !== 'lost';
    if (d.error && mode === 'menu') ui.error(d.error);
    if (opening && d.state === 'online') invite(d.link || cx.link()); // der Klick ist erst ein paar Sekunden her, so lange erlaubt der Browser das Kopieren
    if (d.state !== 'connecting') opening = false;
    if (was === `${cx.features.online} ${!!cx.net?.direct}`) menu.refresh(); else menu.renew();
  });

  /* -------------------------------------------------- Controller */
  // Bedient wird die offene Tafel, sonst der Stapel, die Pause oder die Endtafel
  const nav = createNav(cx, () => {
    if (menu.open) { const { body } = menu.open.el; return { root: menu.open.el, body, main: () => body.querySelector('[aria-checked=true], [aria-selected=true]') ?? body.querySelector('button, input') }; }
    if (mode === 'menu') return { root: menu.el, main: () => menu.main() };
    if (mode === 'pause') return { root: menu.pause, main: () => menu.pause.querySelector('.hu-box') };
    if (mode === 'end') return { root: end.el, body: end.el.querySelector('.hu-scroll'), main: end.main };
    return {};
  });
  const resume = () => { if (mode !== 'pause') return false; cx.sound('start'); ui.onResume?.(); return true; };
  const play = () => { if (mode !== 'menu' || cx.busy) return false; menu.main().click(); return true; };
  // what: up, down, left, right, ok, back, tabL, tabR, start. true = es ist etwas passiert
  ui.nav = (what) => {
    if (grab) { grab({ type: 'keydown', code: 'Escape' }); return true; } // es wird gerade auf eine neue Taste gewartet
    if (what === 'ok') return nav.ok();
    if (what === 'start') return resume() || play();
    if (what === 'tabL' || what === 'tabR') return nav.tab(what === 'tabL' ? -1 : 1);
    if (what !== 'back') { const moved = nav.move(what); if (mode === 'end') end.steer(); return moved; }
    if (menu.open) { cx.byKey = true; cx.sound('back'); menu.close(); return true; }
    if (mode === 'menu' && cx.busy === 'Verbinde' && !cx.stuck) { cancel(); return true; }
    return resume();
  };
  ui.scroll = (px) => nav.scroll(px);
  // Macht in der Pause die Tafel „Admin“ auf und zu und sagt, was sie jetzt ist: 'auf' oder 'zu'. false = kein Recht (d.admin vom letzten ui.update) oder keine Pause
  ui.admin = () => { if (mode !== 'pause' || !cx.admin) return false; menu.admin(); return menu.open?.id === 'admin' ? 'auf' : 'zu'; };
  PAD.keys = settings.padKeys;
  const device = () => { el.classList.toggle('pad', PAD.on); cx.onDevice?.(); menu.refresh(); };
  bus.on('device', device); device();

  let date = today();
  ui.update = (dt, d) => {
    if (fresh) settle();
    last = d;
    d.hud ??= d.w && d.w.spread !== undefined ? d.w : null;
    cx.mapId = d.map?.id ?? settings.map; cx.rules = d.rules ?? 'ffa';
    const other = d.map?.day && d.map.day !== today(); cx.laps = other ? (days[d.map.day] ??= {}) : cx.progress.times; // Tagestour von einem anderen Tag (Duell): zählt nicht für heute
    cx.byId.clear();
    for (const f of d.fighters ?? []) { cx.byId.set(f.id, f); names.set(f.id, f.name); }
    if (d.match?.phase === 'play') cx.live = cx.net?.state === 'online'; // für die Endtafel: Wir waren dabei, als die Runde zu Ende ging
    menu.power(d);
    if (mode === 'end') end.update(dt, d);
    // Was hier läuft, ist im Menü nicht mehr neu. Kurse haben keine Spielart.
    if (mode === 'game' && d.me && !other && notePlayed(cx.progress, cx.mapId, kind(maps.find((m) => m.id === cx.mapId)) === 'kampf' ? cx.rules : '', d.map?.day)) cx.saveProgress();
    if (mode === 'menu') { const t = today(); if (t !== date) { date = t; menu.refresh(); } } // Menü über Mitternacht offen: neue Tagestour, noch ohne Bestzeit
    if (mode !== 'game' && mode !== 'pause') return;
    const now = !!d.me && !d.me.alive && mode === 'game' && !modes.find((m) => m.id === cx.rules)?.solo, // wer allein spielt, steht sofort wieder
      held = d.input?.held, wants = typeof held === 'function' ? !!held('scores') : !!held?.scores;
    if (now !== dead) { dead = now; if (dead) death.open(); paint(); }
    if (wants !== tab) { tab = wants; if (tab) scores.open(); paint(); }
    hud.update(dt, d);
    // Im schmalen Fenster geht auf Kursen vor, was in der Mitte steht, und in der Fahrschule die Tafel des Fahrlehrers
    const tight = cx.narrow && d.match?.timed === false;
    if (mode === 'game' && !dead) {
      if (postT > 0) postT = d.fighters?.some((f) => f.kind === 'net' && !f.bot) ? 0 : postT - dt;
      on(post, 'an', postT > 0);
      cx.stamps?.update(dt, postT > 0 || (tight && hud.busy), tight ? teacher : null);
    } else cx.stamps?.rest();
    if (mode === 'pause') menu.tune();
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
