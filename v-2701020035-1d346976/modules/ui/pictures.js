// Vorschaubilder für Karten, Waffen und Figuren. Gerechnet wird in den Pausen des Browsers, eins nach dem anderen, und nur einmal.
// Karten bringt map-pictures.js fertig gemalt mit (tools/pictures.mjs), nur was dort fehlt, wird gerechnet.
import { h } from './dom.js';
import { mapModel, objectImage, skyFor } from './model.js';
import { paint } from './stickers.js';

const SOON = 60; // ms: So lange wartet ein Bild, das jemand gerade ansehen will, höchstens auf eine Pause. Auf langsamen Rechnern kommt sonst nie eine
const idle = globalThis.requestIdleCallback ? (fn) => requestIdleCallback(fn, { timeout: 400 }) : (fn) => setTimeout(fn, 30);
// Solange die Welt lädt (air in js/main.js), kommen weder Pausen noch gewöhnliche Zeitgeber dran, nur Dringendes
const urgent = globalThis.scheduler?.postTask ? (fn, delay) => { scheduler.postTask(fn, { priority: 'user-blocking', delay }); } : (fn, delay) => { setTimeout(fn, delay); };

export function createPictures(parts = {}) {
  const done = new Map(), finished = new Map(), queue = [];
  let busy = false, halt = false, held = false, holds = 0, front = 0, go = () => {}; // go beendet das Warten auf eine Pause
  const dpr = () => Math.min(2, globalThis.devicePixelRatio || 1);
  // Jedes import() braucht eine Runde im Browser, auch wenn die Datei längst da ist, und die gibt es erst wieder, wenn die Welt steht. Deshalb nur einmal und früh, siehe models
  const once = (fn) => { let p; return () => (p ??= fn().catch((e) => { p = null; throw e; })); };
  const weapon = parts.worldModel ? async () => parts.worldModel : once(async () => (await import('../weapons/world-models.js')).worldModel);
  const figure = parts.skinModel ? async () => parts.skinModel : once(async () => (await import('../characters/portrait.js')).skinModel);
  // Die Datei mit den fertigen Karten kommt, wenn das Menü eine Weile steht (pause), spätestens mit der Kartentafel
  const fetched = parts.mapPictures ?? (() => import('./map-pictures.js'));
  let shelf = null, soon = 0, shown = 0;
  const file = () => (shelf ??= fetched().then((m) => m.PICTURES ?? {}, () => ({})));

  async function run(job) {
    try { const c = await job.make(); finished.set(job.key, c); job.ok(c); } catch (e) { console.warn(`Vorschau ${job.key}:`, e?.message ?? e); job.ok(null); }
  }
  async function work() {
    if (busy) return;
    busy = true;
    while (!halt && !held && queue.length) {
      await new Promise((ok) => { go = ok; idle(ok); if (queue[0].first) urgent(ok, SOON); });
      const start = performance.now();
      do {
        const job = halt || held ? null : queue.shift();
        if (!job) break;
        await run(job);
      } while (queue[0]?.quick && performance.now() - start < 8); // Aufkleber sind schnell gemalt, davon gehen mehrere in eine Pause
    }
    busy = false;
  }
  // first: jemand sieht hin. Das kommt vor allem anderen dran, auch wenn es schon länger bestellt ist. Was auf einmal bestellt wird, bleibt unter sich in der Reihenfolge
  function get(key, make, first, quick) {
    if (!done.has(key)) done.set(key, new Promise((ok) => { queue.push({ key, make, ok, quick }); }));
    const i = first ? queue.findIndex((job) => job.key === key) : -1;
    if (i >= front) {
      if (!front) { queueMicrotask(() => { front = 0; }); urgent(() => go(), SOON); }
      const [job] = queue.splice(i, 1);
      job.first = true; queue.splice(front++, 0, job);
    }
    work();
    return done.get(key);
  }
  const backed = (c, sky) => { c.style.background = `linear-gradient(${sky.join()})`; return c; };
  async function painted({ src, sky }) {
    const img = new Image(), c = document.createElement('canvas'); img.src = src; await img.decode();
    c.width = img.naturalWidth; c.height = img.naturalHeight; c.getContext('2d').drawImage(img, 0, 0);
    return backed(c, sky);
  }
  // Laden, bauen und malen je in einer eigenen Pause, sonst stockt das Menü bei jeder Karte. Beginnt dazwischen eine Runde, geht es erst danach weiter
  const rest = async () => { await new Promise(idle); while (halt) await new Promise((ok) => setTimeout(ok, 500)); };
  const drawn = (m) => get('karte:' + m.id, async () => {
    const mod = await m.load(); await rest();
    const map = mod.buildMap(); await rest();
    return backed(mapModel(map, { width: 400 * dpr(), height: 250 * dpr(), font: 'Saira Stencil One' }), skyFor(map));
  }, true);
  const P = {
    // Während der Runde wird nichts gerechnet und nichts geholt, sonst ruckelt es. Beim ersten pause(false) legt createUI das Menü gerade erst an, da lädt das Spiel noch
    pause(v) { halt = v; clearTimeout(soon); if (!v) { work(); if (shown++) soon = setTimeout(() => idle(file), 5000); } },
    // Kurz warten, bis eine Bewegung im Menü fertig ist
    hold(ms) { const mine = ++holds; held = true; urgent(() => { if (mine === holds) { held = false; work(); } }, ms); },
    // Waffen und Figuren schon holen, solange der Browser dafür Zeit hat
    models() { for (const get of [weapon, figure]) get().catch(() => {}); }, // was fehlt, meldet das Bild
    ready: (key) => finished.get(key) ?? null,
    map(m) {
      const key = 'map:' + m.id;
      if (!done.has(key)) done.set(key, file().then((all) => (all[m.id] ? painted(all[m.id]).catch(() => drawn(m)) : drawn(m))));
      return done.get(key);
    },
    gun: (slot) => get('gun:' + slot, async () => objectImage((await weapon())(slot), { width: 190 * dpr(), height: 74 * dpr(), pad: 0.04 }), true),
    // now: gleich, ohne auf eine Pause zu warten
    mask(slot, now) {
      const key = 'mask:' + slot, made = get(key, async () => `url(${objectImage((await weapon())(slot), { width: 244, height: 96, mask: '#fff', pad: 0 }).toDataURL()})`), at = now ? queue.findIndex((job) => job.key === key) : -1;
      if (at >= 0) run(queue.splice(at, 1)[0]);
      return made;
    },
    skin: (s, slot = 0, first) => get(`skin:${s.id}`, async () => objectImage((await figure())(s.id, { slot }), { width: 150 * dpr(), height: 200 * dpr(), yaw: Math.PI - 0.5, pitch: 0.12, pad: 0.04 }), first),
    sticker: (m) => get('kleber:' + m.id, () => paint(m), true, true),
    blank: (m) => get('umriss:' + m.id, () => paint(m, true), true, true),
    // Platzhalter, der sich selbst gegen das fertige Bild tauscht
    frame(promise) {
      const e = h('span', 'hu-leer');
      promise.then((c) => { if (c) { const v = c.isConnected ? copy(c) : c; e.replaceWith(v); } });
      return e;
    },
  };
  const copy = (c) => { const v = document.createElement('canvas'); v.width = c.width; v.height = c.height; v.style.background = c.style.background; v.getContext('2d').drawImage(c, 0, 0); return v; };
  return P;
}
