// Startet ein Modul als Arbeiter. Manche Rahmen erlauben nur Blobs, darum der zweite Versuch. Geht beides nicht, kommt fail
export function hire(url, hear, fail) {
  let w = null, ok = false, gone = false;
  const lost = (blob) => { if (ok || gone) return; w?.terminate(); if (!blob) go(true); else { gone = true; fail?.(); } };
  function go(blob) {
    const from = blob ? URL.createObjectURL(new Blob([`import ${JSON.stringify(String(url))};`], { type: 'text/javascript' })) : url;
    try { w = new Worker(from, { type: 'module' }); } catch { return lost(blob); }
    w.onerror = () => lost(blob);
    w.onmessage = (e) => { if (blob && !ok) URL.revokeObjectURL(from); ok = true; if (!gone) hear(e.data, R); }; // er läuft, die Adresse braucht keiner mehr
  }
  const R = { send: (d) => w.postMessage(d), end: () => { gone = true; w?.terminate(); } };
  go(false);
  return R;
}
export const inWorker = typeof WorkerGlobalScope !== 'undefined' && globalThis instanceof WorkerGlobalScope;
