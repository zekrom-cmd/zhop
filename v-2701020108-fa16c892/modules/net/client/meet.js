// Treffpunkt für alle mit demselben Raumcode: ein Kanal auf öffentlichen MQTT-Brokern und beim Vermittler von PeerJS (Adresse endet auf /peerjs),
// auf allen zugleich. Es reicht, wenn einer geht.
// Dort kann jeder mitlesen und dazwischenreden. Deshalb kommen Schlüssel und Name des Kanals per PBKDF2 aus dem Code, der selbst nirgends steht,
// und was sich nicht entschlüsseln lässt, fällt weg.
//   const m = meet(code, brokers);  m.onup(), m.onmessage(nachricht), m.ondark() (keiner erreichbar) setzt man direkt danach
//   m.up (so viele Broker stehen); m.say(nachricht); m.close(letzte nachricht);
import { mqtt } from './mqtt.js';
import { peer } from './peer.js';

const SALT = 'hops direkt 1'; // die Zahl zählt hoch, wenn sich an den Nachrichten etwas ändert
const ROUNDS = 2e5;           // so viel Arbeit macht jeder Code, den jemand durchprobiert
const IV = 12, LONG = 12e3;   // Bytes: Vorspann jeder Nachricht, und länger ist kein Angebot
const SEEN = 500;             // so viele Nachrichten merken wir uns, um doppelte zu erkennen

const enc = new TextEncoder(), dec = new TextDecoder();

async function secrets(code) {
  const { subtle } = globalThis.crypto, base = await subtle.importKey('raw', enc.encode(code), 'PBKDF2', false, ['deriveBits']);
  const bits = new Uint8Array(await subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(SALT), iterations: ROUNDS }, base, 384));
  return {
    key: await subtle.importKey('raw', bits.subarray(0, 32), 'AES-GCM', false, ['encrypt', 'decrypt']),
    topic: 'hops/' + Array.from(bits.subarray(32), (b) => b.toString(16).padStart(2, '0')).join(''),
  };
}

export function meet(code, brokers, WS = globalThis.WebSocket) {
  const { crypto } = globalThis, seen = new Set(), failed = new Set();
  let key = null, lines = [], over = false;
  const M = { onup: null, onmessage: null, ondark: null, get up() { return lines.filter((l) => l.up).length; }, say, close };

  // Über jeden Broker kommt dieselbe Nachricht noch einmal, und unsere eigenen kommen auch zurück. true = kennen wir noch nicht
  function fresh(iv) {
    const id = iv.join();
    if (seen.has(id)) return false;
    seen.add(id);
    if (seen.size > SEEN) seen.delete(seen.values().next().value);
    return true;
  }
  async function hear(bytes) {
    if (over || bytes.length <= IV || bytes.length > LONG || !fresh(bytes.subarray(0, IV))) return;
    let m;
    try { m = JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.subarray(0, IV) }, key, bytes.subarray(IV)))); } catch { return; }
    if (!over && m && typeof m === 'object') M.onmessage?.(m);
  }
  async function say(m) {
    if (!key) return;
    const iv = crypto.getRandomValues(new Uint8Array(IV)), body = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(JSON.stringify(m)))), all = new Uint8Array(IV + body.length);
    all.set(iv); all.set(body, IV);
    fresh(iv);
    for (const l of lines) l.send(all);
  }
  async function close(last) { over = true; if (last) await say(last); for (const l of lines) l.close(); lines = []; }

  secrets(code).then((s) => {
    if (over) return;
    key = s.key;
    lines = brokers.map((url) => (/\/peerjs(\?|$)/.test(url) ? peer : mqtt)(url, s.topic, { onmessage: hear, onup: () => M.onup?.(), onfail: () => { failed.add(url); if (failed.size === brokers.length && !M.up) M.ondark?.(); } }, WS));
  });
  return M;
}
