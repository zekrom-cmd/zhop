// Rechnet die Clips aus, damit das Spiel dabei nicht ruckelt. Läuft als Modul-Worker.
// Rein: { want: [Namen] } (hinten anstellen) oder { now: [Namen] } (als Nächstes, in dieser Reihenfolge). Raus: { list } zum Start, dann je Clip { name, ch, rate }, ch = null bei einem Fehler.
import { list, render } from './clips.js';

const queue = [], next = new MessageChannel();
let busy = false;
next.port1.onmessage = () => {
  const name = queue.shift();
  if (name === undefined) { busy = false; return; }
  let c = null;
  try { c = render(name); } catch (e) { console.warn(`Musik ${name}:`, e?.message ?? e); }
  postMessage({ name, ch: c?.ch ?? null, rate: c?.rate ?? 0 }, c ? c.ch.map((x) => x.buffer) : []);
  next.port2.postMessage(0); // zwischen zwei Clips kurz Luft holen, damit ein eiliger dazwischenkommt
};
onmessage = ({ data }) => {
  if (data.want) queue.push(...data.want);
  for (const n of (data.now ?? []).reverse()) { const i = queue.indexOf(n); if (i > 0) queue.unshift(...queue.splice(i, 1)); }
  if (!busy) { busy = true; next.port2.postMessage(0); }
};
postMessage({ list: list() });
