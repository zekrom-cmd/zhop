// Adapter für den Browser: Beim Gastgeber läuft der Raum in einem Modul-Worker. Den drosselt der Browser auch in einem versteckten Tab nicht,
// und das Bild des Gastgebers ruckelt nicht, wenn die Bots rechnen. Leitungen zu den Mitspielern hat nur die Seite, siehe client/direct.js.
// Von der Seite: ['start', code, wünsche] zuerst, dann ['open', id], ['data', id, bytes], ['shut', id].
// Zurück: ['ready'] oder ['fail'], dann ['data', id, bytes], ['shut', id, why].
import '../../../js/steady.js'; // zuerst: Damit rechnet der Raum in jedem Browser gleich
import { Room } from './room.js';

export function serve(port, now) {
  const lines = new Map(), early = []; // early: kam, bevor der Raum fertig war
  let room = null, own = null; // own: der Gastgeber, er kommt immer zuerst
  const on = {
    open(id) {
      lines.set(id, room.open({ send: (b) => port.postMessage(['data', id, b], [b.buffer]), close: (code, why) => { lines.delete(id); port.postMessage(['shut', id, why]); } }));
      own ??= [...room.match.peers.values()][0];
    },
    // Wer sich fünf Minuten nicht rührt, fliegt raus. Beim Gastgeber wäre damit die Runde für alle vorbei, also gilt er als wach, solange noch jemand mitspielt.
    data(id, bytes) { if (room.match?.humans > 1) own.moved = room.match.time; lines.get(id)?.message(bytes); },
    shut(id) { lines.get(id)?.closed(); lines.delete(id); },
  };
  async function start(code, query) {
    const r = new Room({ code: '', now });
    try { await r.prepare(new URLSearchParams(query)); } catch (e) { console.error('Raum geht nicht auf:', e); return port.postMessage(['fail']); }
    r.code = r.match.code = code; // erst jetzt, sonst hielte er OPEN1 für öffentlich. Hier ist das ein Code wie jeder andere.
    port.room = room = r;         // zum Nachschauen
    port.postMessage(['ready']);
    for (const [what, ...more] of early) on[what](...more);
  }
  port.onmessage = ({ data: [what, ...more] }) => { if (what === 'start') start(...more); else if (room) on[what](...more); else early.push([what, ...more]); };
}

if (globalThis.WorkerGlobalScope) serve(globalThis);
