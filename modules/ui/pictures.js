// Vorschaubilder für Karten, Waffen und Figuren. Gerechnet wird in den Pausen des Browsers, eins nach dem anderen, und nur einmal.
import { h } from './dom.js';
import { mapModel, objectImage } from './model.js';

const idle = globalThis.requestIdleCallback ? (fn) => requestIdleCallback(fn, { timeout: 400 }) : (fn) => setTimeout(fn, 30);

export function createPictures(parts = {}) {
  const done = new Map(), finished = new Map(), queue = [];
  let busy = false, halt = false, held = 0;
  const dpr = () => Math.min(2, globalThis.devicePixelRatio || 1);
  const weapon = parts.worldModel ? async () => parts.worldModel : async () => (await import('../weapons/world-models.js')).worldModel;
  const figure = parts.skinModel ? async () => parts.skinModel : async () => (await import('../characters/portrait.js')).skinModel;

  async function work() {
    if (busy) return;
    busy = true;
    while (!halt && !held && queue.length) {
      await new Promise(idle);
      const job = halt || held ? null : queue.shift();
      if (!job) break;
      try { const c = await job.make(); finished.set(job.key, c); job.ok(c); } catch (e) { console.warn(`Vorschau ${job.key}:`, e?.message ?? e); job.ok(null); }
    }
    busy = false;
  }
  function get(key, make, first) {
    if (!done.has(key)) done.set(key, new Promise((ok) => { queue[first ? 'unshift' : 'push']({ key, make, ok }); work(); }));
    return done.get(key);
  }
  const P = {
    // Während der Runde wird nichts gerechnet, sonst ruckelt es
    pause(v) { halt = v; if (!v) work(); },
    // Kurz warten, bis eine Bewegung im Menü fertig ist
    hold(ms) { clearTimeout(held); held = setTimeout(() => { held = 0; work(); }, ms); },
    ready: (key) => finished.get(key) ?? null,
    map: (m) => get('map:' + m.id, async () => mapModel((await m.load()).buildMap(), { width: 400 * dpr(), height: 250 * dpr(), font: 'Saira Stencil One' }), true),
    gun: (slot) => get('gun:' + slot, async () => objectImage((await weapon())(slot), { width: 190 * dpr(), height: 74 * dpr(), pad: 0.04 }), true),
    mask: (slot) => get('mask:' + slot, async () => `url(${objectImage((await weapon())(slot), { width: 244, height: 96, mask: '#fff', pad: 0 }).toDataURL()})`),
    skin: (s, slot = 0) => get(`skin:${s.id}`, async () => objectImage((await figure())(s.id, { slot }), { width: 150 * dpr(), height: 200 * dpr(), yaw: Math.PI - 0.5, pitch: 0.12, pad: 0.04 })),
    // Platzhalter, der sich selbst gegen das fertige Bild tauscht
    frame(promise) {
      const e = h('span', 'hu-leer');
      promise.then((c) => { if (c) { const v = c.isConnected ? copy(c) : c; e.replaceWith(v); } });
      return e;
    },
  };
  const copy = (c) => { const v = document.createElement('canvas'); v.width = c.width; v.height = c.height; v.getContext('2d').drawImage(c, 0, 0); return v; };
  return P;
}
