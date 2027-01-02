// Tastatur und Maus. Ein Tastendruck geht nie verloren, auch wenn er zwischen zwei Ticks liegt.
import { clamp } from './math.js';
import { PAD, PAD_KEYS, steer } from './pad.js';

export const KEYS = {
  forward: ['KeyW', 'ArrowUp'], back: ['KeyS', 'ArrowDown'], left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'],
  jump: ['Space'], slide: ['ShiftLeft', 'KeyC'], hook: ['KeyE', 'Mouse3'], fire: ['Mouse0'], ads: ['Mouse2'], reload: ['KeyR'],
  slot1: ['Digit1'], slot2: ['Digit2'], slot3: ['Digit3'], slot4: ['Digit4'], slot5: ['Digit5'],
  last: ['KeyQ'], next: ['WheelDown'], prev: ['WheelUp'], scores: ['Tab'], sticker: ['KeyT'], inspect: [],
};

export function createInput(target, { settings = {}, onLock, onKey, onSticky, onAway } = {}) {
  const down = new Set(), taps = {};       // gedrückte Tasten, neu gedrückte Aktionen
  const keys = new Set(); let active = false; // keys = was die Finger halten, auch in der Pause: Wer W drückt und dann „Weiter“ klickt, läuft sofort los
  const early = document.pointerLockElement === target; // Beim frühen Klick im Menü hat js/main.js die Maus schon geholt, die Meldung dazu kam vor uns
  const I = { yaw: 0, pitch: 0, locked: early, soft: false, denied: false, everLocked: early, trying: false, zoom: 1, moved: 0, shifts: 0, down,
    free: false, stick: null, // Controller: free = spielt ohne Mausfang, stick = linker Stick aus js/pad.js
    get active() { return active; }, set active(on) { if (on && !active) for (const c of keys) down.add(c); active = on; } };
  let map = new Map(), own = { keys: false, pad: false }, seen = null, mute = false; // mute = gehaltene Feuertaste zählt erst wieder, wenn sie neu gedrückt wird

  // Belegung kann sich im Menü jederzeit ändern
  const bind = () => {
    const keys = { ...KEYS, ...settings.keys }, pad = { ...PAD_KEYS, ...settings.padKeys }, sig = JSON.stringify([keys, pad]);
    if (sig === seen) return;
    seen = sig; map = new Map(); own = { keys: [keys.inspect].flat().some(Boolean), pad: pad.inspect.length > 0 };
    for (const [act, list] of Object.entries(keys)) for (const code of [list].flat()) if (code) map.set(code, [...(map.get(code) ?? []), act]);
    for (const [act, list] of Object.entries(pad)) for (const code of list) map.set(code, [act]);
  };
  bind();
  const held = (act) => { for (const c of down) if (map.get(c)?.includes(act)) return true; return false; };
  const aim = { fire: { yaw: 0, pitch: 0 }, hook: { yaw: 0, pitch: 0 } }; // Blick in dem Moment, in dem geschossen oder gehakt wurde
  const press = (code) => {
    if (down.has(code)) return;
    down.add(code);
    for (const act of map.get(code) ?? []) { taps[act] = (taps[act] ?? 0) + 1; if (aim[act]) { aim[act].yaw = I.yaw; aim[act].pitch = I.pitch; } }
  };
  I.mute = () => { mute = true; taps.fire = 0; aim.hook.yaw = I.yaw; aim.hook.pitch = I.pitch; }; // E noch vor dem Einstieg gedrückt: Der Haken fliegt in die neue Blickrichtung
  I.held = held; I.bind = bind; I.uses = (code) => map.has(code);
  I.clear = () => { down.clear(); for (const k in taps) taps[k] = 0; };

  // Vom Controller, siehe js/pad.js. Was beim Drücken von „Weiter“ noch gehalten wird, zählt erst beim nächsten Druck
  I.padDown = (code) => { if (active) press(code); };
  I.padUp = (code) => { down.delete(code); };
  I.look = (yaw, pitch) => { I.yaw += yaw; I.pitch = clamp(I.pitch + pitch, -1.553, 1.553); I.moved += Math.hypot(yaw, pitch) * 500; };

  const typing = (e) => (e.target instanceof HTMLInputElement && e.target.type !== 'range') || e.target instanceof HTMLSelectElement || e.target?.isContentEditable;
  addEventListener('keydown', (e) => {
    if (!e.metaKey) keys.add(e.code); // solange Cmd gedrückt ist, verschweigt der Mac das Loslassen: Nach Cmd+A im Namensfeld liefest du sonst von selbst los
    if (typing(e) && !I.active) return;
    if (I.active) {
      if (map.has(e.code) || (!e.metaKey && !/^F(5|11|12)$/.test(e.code) && e.code !== 'Escape')) e.preventDefault(); // Neuladen, Vollbild und Werkzeuge gehören dem Browser. Suche (F3), Adresszeile (F6), Rückfrage (F7) und Menü (F10) ließen nur die Maus los
      if (!e.repeat) { press(e.code); I.shifts = e.key === 'Shift' ? I.shifts + 1 : 0; } else down.add(e.code);
    }
    if (!e.repeat) onKey?.(e);
    if (I.active && I.free && !I.locked && !I.soft && !I.trying && !e.repeat && map.has(e.code)) I.lock(); // auch wer zu den Tasten wechselt, bekommt die Maus gefangen. Ein Tastendruck erlaubt das wie ein Klick
  });
  addEventListener('keyup', (e) => {
    down.delete(e.code); keys.delete(e.code);
    if (I.active && e.key === 'Alt') e.preventDefault(); // Daumen von der Leertaste gerutscht: Sonst klappt Firefox beim Loslassen seine Menüleiste auf, und die schluckt ab da jede Taste
    if (e.key === 'Meta') { for (const c of down) if (!c.startsWith('Mouse')) down.delete(c); keys.clear(); } // neben Cmd meldet macOS das Loslassen anderer Tasten nicht
  });
  addEventListener('blur', () => {
    // Fünfmal Shift hintereinander: Da fragt Windows nach der Einrastfunktion und klaut das Fenster
    if (I.active && I.shifts >= 5) onSticky?.();
    I.shifts = 0;
    I.clear(); keys.clear();
    if (I.active && !I.locked) onAway?.(); // mit gefangener Maus lässt der Browser sie los, das pausiert schon
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) { I.clear(); keys.clear(); } });
  // Ohne Fang beendet Esc nur das Vollbild, die Seite bekommt keine Taste davon mit
  document.addEventListener('fullscreenchange', () => { if (I.soft && !document.fullscreenElement) { I.clear(); keys.clear(); onAway?.(); } });
  addEventListener('mousedown', (e) => {
    if (I.active && I.free && !I.locked && !I.soft && !I.trying) { e.preventDefault(); I.lock(); return; } // Runde mit dem Controller begonnen, jetzt kommt die Maus dazu
    if (!I.active || !(I.locked || I.soft)) return;
    e.preventDefault(); // nimmt dem Rahmen auch den Fokus, ohne den hier keine Taste mehr ankommt
    if (!document.hasFocus()) focus();
    press('Mouse' + e.button);
  });
  addEventListener('pointerdown', (e) => { if (I.active && I.soft) target.setPointerCapture?.(e.pointerId); }); // so kommt das Loslassen auch neben dem Rahmen an
  // Die Daumentaste blättert beim Loslassen eine Seite zurück, auch wenn die Runde inzwischen vorbei ist: deshalb immer abfangen
  addEventListener('mouseup', (e) => { down.delete('Mouse' + e.button); if (e.button > 2) e.preventDefault(); });
  addEventListener('contextmenu', (e) => { if (I.active || !typing(e)) e.preventDefault(); });
  addEventListener('auxclick', (e) => { if (I.active || e.button > 2) e.preventDefault(); });
  // Eine Waffe je Raste (100). Trackpads und feine Räder melden viele kleine Stücke, das erste nach einer Pause schaltet sofort.
  // Wie weit eine Raste scrollt, stellt man in Windows ein. wheelDeltaY ist trotzdem immer 120.
  let roll = 0, rollT = -1e9, way = 0;
  addEventListener('wheel', (e) => {
    if (!I.active) return;
    e.preventDefault();
    const d = e.wheelDeltaY && e.wheelDeltaY % 120 === 0 ? 100 : Math.abs(e.deltaY), to = Math.sign(e.deltaY);
    if (!d) return;
    roll = e.timeStamp - rollT > 200 || to !== way ? 100 : roll + d;
    rollT = e.timeStamp; way = to;
    if (roll < 100) return;
    roll = Math.min(roll - 100, 99);
    const c = to > 0 ? 'WheelDown' : 'WheelUp';
    press(c); down.delete(c);
  }, { passive: false });
  // Chrome fasst alles seit dem letzten Bild zu einer Bewegung zusammen. Ist die riesig, war es ein schneller Schwenk oder einer der seltenen
  // Riesensprünge, die Chrome unter Windows meldet: Die Teile verraten es, und nur ein riesiges Teil fliegt raus.
  const over = (e, n) => Math.abs(e.movementX) > n || Math.abs(e.movementY) > n, leap = (e) => over(e, 2500);
  const BUTTONS = [['Mouse0', 1], ['Mouse2', 2], ['Mouse1', 4], ['Mouse3', 8], ['Mouse4', 16]];
  const SUM = globalThis.navigator?.vendor === 'Apple Computer, Inc.'; // Safari zählt nicht zusammen: movementX ist dort nur das letzte Teil. Bei 125 Meldungen je Sekunde fehlte so die Hälfte, bei 1000 fast alles, und je niedriger die Bildrate, desto mehr
  let parts = []; // Teile der letzten großen Bewegung. pointermove kommt immer direkt vor seinem mousemove
  addEventListener('pointermove', (e) => { parts = I.active && (SUM || over(e, 400)) ? e.getCoalescedEvents?.() ?? [] : []; });
  addEventListener('mousemove', (e) => {
    if (!I.active || !(I.locked || I.soft || (I.free && !PAD.on))) return; // free: Runde mit dem Controller begonnen, jetzt schaut sich die Maus um, noch bevor sie gefangen ist
    // Daneben losgelassen, davon erfährt der Rahmen nichts. Nur ohne Fang: Mit Rohdaten der Maus steht unter Windows in buttons nicht, was gehalten wird.
    if (!I.locked) for (const [c, bit] of BUTTONS) if (!(e.buttons & bit)) down.delete(c);
    let x = e.movementX || 0, y = e.movementY || 0;
    if (leap(e) || parts.some(leap) || (SUM && parts.length)) { x = y = 0; for (const p of parts) if (!leap(p)) { x += p.movementX; y += p.movementY; } }
    parts = [];
    const k = 0.022 * Math.PI / 180 * (settings.sens ?? 1.6) * I.zoom;
    I.yaw -= x * k;
    I.pitch = clamp(I.pitch - y * k * (settings.invert ? -1 : 1), -1.553, 1.553);
    I.moved += Math.abs(x) + Math.abs(y);
  });

  document.addEventListener('pointerlockchange', () => {
    I.locked = document.pointerLockElement === target;
    if (!I.locked && keeping) return; // kommt gleich wieder
    if (I.locked) { I.free = I.soft = I.denied = I.trying = leaving = false; I.everLocked = true; } else {
      I.clear();
      if (!leaving) { stop(); keys.clear(); } // Nach so einem Esc meldet Chrome das Loslassen der übrigen Tasten nicht mehr, W würde ewig weiterlaufen
      leaving = false;
    }
    onLock?.(I.locked);
  });

  // Maus einfangen. Chrome lehnt das bis gut eine Sekunde nach Esc ab, dann versuchen wir es zwei Sekunden lang immer wieder.
  // denied: Es geht hier gar nicht, zum Beispiel in älteren Claude-Apps. Dann hilft nur ein richtiger Browser oder Vollbild.
  let wanting = 0, want = false, raw = true; // raw: Rohe Mausdaten gibt es unter Linux nicht. Der Fehlversuch kostet dort die Erlaubnis, ohne Klick wieder zu fangen.
  let leaving = false; // Wir lassen selbst los, die Meldung dazu kommt etwas später
  let keeping = false; // Das Vollbild geht gerade aus, der Fang soll bleiben
  const stop = () => { wanting++; want = I.soft = I.trying = I.free = false; }; // auch wenn Esc nur bei Chrome ankam: dann nicht gleich wieder fangen
  const free = () => { if (document.pointerLockElement) { leaving = true; document.exitPointerLock(); } };
  // Der Fang kann erst durchgehen, wenn schon jemand Esc gedrückt hat: dann sofort wieder loslassen
  const got = () => { if (document.pointerLockElement !== target) return false; if (!want) free(); else if (I.locked) I.trying = false; return true; }; // war sie schon gefangen, meldet Chrome nichts mehr
  I.lock = async () => {
    if (PAD.on) { I.free = true; return true; } // Er braucht den Fang nicht, und in Safari ginge er schief: Dort zählt ein Knopf am Controller nicht als Klick
    const id = ++wanting; want = I.trying = true;
    const click = I.denied || navigator.userActivation?.isActive !== false; // Ohne Klick (Firefox zählt das Ablegen einer Datei nicht) sagt ein Nein nichts darüber, ob der Fang hier geht
    const gap = I.everLocked ? 60 : 230; // ging es schon einmal, liegt es nur an dieser Sperre: dicht nachfragen, die Welt steht so lange still
    let no = 0;
    for (let t = 0; t < 1800 && id === wanting; t += gap) {
      for (const opt of raw ? [{ unadjustedMovement: true }, undefined] : [undefined]) {
        try { const p = target.requestPointerLock?.(opt); if (p?.then) await p; else await new Promise((r) => setTimeout(r, 60)); } catch (e) {
          if (/sandbox/i.test(e?.message)) no = 9;
          else if (e?.name === 'SecurityError' && !I.everLocked) no++;
          if (e?.name !== 'NotSupportedError') break;
          raw = false;
        }
        if (got() || !want) return want;
      }
      if (no > 2 || !(click || I.everLocked)) break;
      await new Promise((r) => setTimeout(r, gap));
      if (got()) return want;
    }
    if (id !== wanting) return false;
    I.trying = false;
    // Ohne Fang spielen wir nur, wo er noch nie ging. Ist das Fenster weg (Alt+Tab) oder hakt es nur gerade, hilft Pause und noch ein Klick.
    if (!I.everLocked && (no > 2 || (click && document.hasFocus()))) I.soft = I.denied = true;
    return false;
  };
  // Ohne Mausfang: Am Rand dreht sich der Blick von selbst weiter, sonst käme man nie ganz herum
  let ex = 0, ey = 0, out = 0;
  const pull = (v, size) => { const m = Math.min(70, size * 0.08); return v < m ? Math.max(-1, (v - m) / m) : v > size - m ? Math.min(1, (v - size + m) / m) : 0; };
  addEventListener('mousemove', (e) => { out = 0; ex = pull(e.clientX, innerWidth); ey = pull(e.clientY, innerHeight); });
  document.documentElement.addEventListener('mouseleave', () => { out = 1e-3; });
  I.drift = (dt) => {
    if (!I.soft || !I.active || PAD.on) return;
    if (out && (out += dt) > 1.5) return;
    I.yaw -= ex * Math.abs(ex) * 3.6 * dt * I.zoom;
    I.pitch = clamp(I.pitch - ey * Math.abs(ey) * 1.8 * dt * I.zoom * (settings.invert ? -1 : 1), -1.553, 1.553);
  };
  I.unlock = () => { stop(); free(); };
  // Firefox lässt die Maus los, sobald die Seite ihr Vollbild beendet. Drückt jemand mitten in der Runde F, fangen wir sie gleich wieder, statt in die Pause zu gehen. Der Tastendruck erlaubt das noch.
  I.keep = async (step) => {
    keeping = I.trying = I.locked;
    try {
      await step();
      if (keeping && document.pointerLockElement !== target && !await I.lock() && active) { I.clear(); keys.clear(); onLock?.(false); }
    } finally { keeping = I.trying = false; } // die Meldung vom Loslassen kommt manchmal erst nach dem Vollbild, deshalb nicht früher
  };

  // Eingabe für einen Tick
  let lastSlot = 0, prevSlot = 0;
  I.take = (slot = 0, slots = 5, air = false) => {
    const tap = (n) => { if (!taps[n]) return 0; const k = taps[n]; taps[n] = 0; return k; };
    if (slot !== lastSlot) { prevSlot = lastSlot; lastSlot = slot; }
    let want = -1;
    for (let i = 0; i < slots; i++) if (tap('slot' + (i + 1))) want = i;
    const roll = tap('next') - tap('prev');
    if (roll) want = (((want >= 0 ? want : slot) + roll) % slots + slots) % slots;
    if (tap('last')) want = prevSlot;
    if (mute && (taps.fire || !held('fire'))) mute = false;
    const fireTap = tap('fire') > 0, hookTap = tap('hook') > 0, at = fireTap ? aim.fire : hookTap ? aim.hook : I;
    let f = (held('forward') ? 1 : 0) - (held('back') ? 1 : 0), r = (held('right') ? 1 : 0) - (held('left') ? 1 : 0);
    if (!f && !r && I.stick?.m) ({ f, r } = steer(I.stick, air));
    return {
      f, r,
      yaw: at.yaw, pitch: at.pitch, exact: at !== I,
      jump: held('jump'), jumpTap: tap('jump') > 0, slide: held('slide'), hook: held('hook'), hookTap,
      fire: (held('fire') && !mute) || fireTap, fireTap, ads: held('ads'), reload: held('reload') || tap('reload') > 0, sticker: tap('sticker') > 0, slot: want,
      inspect: tap('inspect') > 0, loadOnly: PAD.on ? own.pad : own.keys, // wer fürs Inspizieren etwas Eigenes belegt hat, lädt mit Nachladen nur noch nach
    };
  };
  return I;
}
