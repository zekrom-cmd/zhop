// Tastatur und Maus. Ein Tastendruck geht nie verloren, auch wenn er zwischen zwei Ticks liegt.
import { clamp } from './math.js';

export const KEYS = {
  forward: ['KeyW', 'ArrowUp'], back: ['KeyS', 'ArrowDown'], left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'],
  jump: ['Space'], slide: ['ShiftLeft', 'KeyC'], hook: ['KeyE', 'Mouse3'], fire: ['Mouse0'], ads: ['Mouse2'], reload: ['KeyR'],
  slot1: ['Digit1'], slot2: ['Digit2'], slot3: ['Digit3'], slot4: ['Digit4'], slot5: ['Digit5'],
  last: ['KeyQ'], next: ['WheelDown'], prev: ['WheelUp'], scores: ['Tab'],
};

export function createInput(target, { settings = {}, onLock, onKey, onSticky } = {}) {
  const down = new Set(), taps = {};       // gedrückte Tasten, neu gedrückte Aktionen
  const I = { yaw: 0, pitch: 0, locked: false, soft: false, denied: false, everLocked: false, active: false, zoom: 1, moved: 0, shifts: 0, down };
  let map = new Map(), seen = null;

  // Belegung kann sich im Menü jederzeit ändern
  const bind = () => {
    const keys = { ...KEYS, ...settings.keys }, sig = JSON.stringify(keys);
    if (sig === seen) return;
    seen = sig; map = new Map();
    for (const [act, list] of Object.entries(keys)) for (const code of [list].flat()) if (code) map.set(code, [...(map.get(code) ?? []), act]);
  };
  bind();
  const held = (act) => { for (const c of down) if (map.get(c)?.includes(act)) return true; return false; };
  const press = (code) => {
    if (down.has(code)) return;
    down.add(code);
    for (const act of map.get(code) ?? []) { taps[act] = (taps[act] ?? 0) + 1; if (act === 'fire') { I.tapYaw = I.yaw; I.tapPitch = I.pitch; } }
  };
  I.held = held; I.bind = bind; I.uses = (code) => map.has(code);
  I.clear = () => { down.clear(); for (const k in taps) taps[k] = 0; };

  const typing = (e) => e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement || e.target?.isContentEditable;
  addEventListener('keydown', (e) => {
    if (typing(e) && !I.active) return;
    if (I.active) {
      if (map.has(e.code) || (!e.metaKey && !/^F\d+$/.test(e.code) && e.code !== 'Escape')) e.preventDefault();
      if (!e.repeat) { press(e.code); I.shifts = e.key === 'Shift' ? I.shifts + 1 : 0; }
    }
    if (!e.repeat) onKey?.(e);
  });
  addEventListener('keyup', (e) => down.delete(e.code));
  addEventListener('blur', () => {
    // Fünfmal Shift hintereinander: Da fragt Windows nach der Einrastfunktion und klaut das Fenster
    if (I.active && I.shifts >= 5) onSticky?.();
    I.shifts = 0;
    I.clear();
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) I.clear(); });
  addEventListener('mousedown', (e) => { if (I.active && (I.locked || I.soft)) { e.preventDefault(); press('Mouse' + e.button); } });
  addEventListener('mouseup', (e) => { down.delete('Mouse' + e.button); if (I.active && e.button > 2) e.preventDefault(); });
  addEventListener('contextmenu', (e) => { if (I.active) e.preventDefault(); });
  addEventListener('auxclick', (e) => { if (I.active) e.preventDefault(); });
  addEventListener('wheel', (e) => {
    if (!I.active) return;
    e.preventDefault();
    const c = e.deltaY > 0 ? 'WheelDown' : 'WheelUp';
    if (e.deltaY) { press(c); down.delete(c); }
  }, { passive: false });
  addEventListener('mousemove', (e) => {
    if (!I.active || !(I.locked || I.soft)) return;
    const x = e.movementX || 0, y = e.movementY || 0;
    if (Math.abs(x) > 2500 || Math.abs(y) > 2500) return; // Chrome meldet unter Windows selten Riesensprünge
    const k = 0.022 * Math.PI / 180 * (settings.sens ?? 1.6) * I.zoom;
    I.yaw -= x * k;
    I.pitch = clamp(I.pitch - y * k * (settings.invert ? -1 : 1), -1.553, 1.553);
    I.moved += Math.abs(x) + Math.abs(y);
  });

  document.addEventListener('pointerlockchange', () => {
    I.locked = document.pointerLockElement === target;
    if (I.locked) { I.soft = I.denied = false; I.everLocked = true; } else I.clear();
    onLock?.(I.locked);
  });

  // Maus einfangen. Chrome lehnt das bis gut eine Sekunde nach Esc ab, dann versuchen wir es noch ein paarmal.
  // denied: Es geht hier gar nicht, zum Beispiel in älteren Claude-Apps. Dann hilft nur ein richtiger Browser oder Vollbild.
  let wanting = 0;
  I.lock = async () => {
    const id = ++wanting;
    let no = 0;
    for (let i = 0; i < 8 && id === wanting; i++) {
      for (const opt of [{ unadjustedMovement: true }, undefined]) {
        try { const p = target.requestPointerLock?.(opt); if (p?.then) await p; else await new Promise((r) => setTimeout(r, 60)); } catch (e) {
          if (/sandbox/i.test(e?.message)) no = 9;
          else if (e?.name === 'SecurityError' && !I.everLocked) no++;
          if (e?.name !== 'NotSupportedError') break;
        }
        if (document.pointerLockElement === target) return true;
      }
      if (no > 2) break;
      await new Promise((r) => setTimeout(r, 230));
      if (document.pointerLockElement === target) return true;
    }
    if (id === wanting) { I.soft = true; I.denied = !I.everLocked; }
    return false;
  };
  // Ohne Mausfang: Am Rand dreht sich der Blick von selbst weiter, sonst käme man nie ganz herum
  let ex = 0, ey = 0, out = 0;
  const pull = (v, size) => { const m = Math.min(70, size * 0.08); return v < m ? Math.max(-1, (v - m) / m) : v > size - m ? Math.min(1, (v - size + m) / m) : 0; };
  addEventListener('mousemove', (e) => { out = 0; ex = pull(e.clientX, innerWidth); ey = pull(e.clientY, innerHeight); });
  document.documentElement.addEventListener('mouseleave', () => { out = 1e-3; });
  I.drift = (dt) => {
    if (!I.soft || !I.active) return;
    if (out && (out += dt) > 1.5) return;
    I.yaw -= ex * Math.abs(ex) * 3.6 * dt * I.zoom;
    I.pitch = clamp(I.pitch - ey * Math.abs(ey) * 1.8 * dt * I.zoom * (settings.invert ? -1 : 1), -1.553, 1.553);
  };
  I.unlock = () => { wanting++; I.soft = false; if (document.pointerLockElement) document.exitPointerLock(); };

  // Eingabe für einen Tick
  let lastSlot = 0, prevSlot = 0;
  I.take = (slot = 0, slots = 5) => {
    const tap = (n) => { if (!taps[n]) return 0; const k = taps[n]; taps[n] = 0; return k; };
    if (slot !== lastSlot) { prevSlot = lastSlot; lastSlot = slot; }
    let want = -1;
    for (let i = 0; i < slots; i++) if (tap('slot' + (i + 1))) want = i;
    const roll = tap('next') - tap('prev');
    if (roll) want = (((want >= 0 ? want : slot) + roll) % slots + slots) % slots;
    if (tap('last')) want = prevSlot;
    const fireTap = tap('fire') > 0;
    return {
      f: (held('forward') ? 1 : 0) - (held('back') ? 1 : 0), r: (held('right') ? 1 : 0) - (held('left') ? 1 : 0),
      yaw: fireTap ? I.tapYaw : I.yaw, pitch: fireTap ? I.tapPitch : I.pitch,
      jump: held('jump'), jumpTap: tap('jump') > 0, slide: held('slide'), hook: held('hook'), hookTap: tap('hook') > 0,
      fire: held('fire') || fireTap, fireTap, ads: held('ads'), reload: held('reload') || tap('reload') > 0, slot: want,
    };
  };
  return I;
}
