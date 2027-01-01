// Namen und Raumcodes. Ohne DOM und ohne Node.
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // ohne 0/O und 1/I, damit man Codes vorlesen kann

export const PRIVATE = 5;                  // Länge eines privaten Codes
export const OPEN = /^OPEN(\d{1,3})$/;     // öffentliche Räume heißen OPEN1, OPEN2, ...

export function newCode(rng = Math.random) {
  let c = '';
  for (let i = 0; i < PRIVATE; i++) c += LETTERS[Math.floor(rng() * LETTERS.length)];
  return c;
}

// Nur Text und Zahlen zählen. An fremden Objekten wie { toString: 1 } würde String() einen Fehler werfen.
const text = (x) => (typeof x === 'string' || typeof x === 'number' ? String(x) : '');

// Macht aus jeder Eingabe einen gültigen Code oder ''
export const cleanCode = (x) => text(x).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);

export const isOpen = (code) => OPEN.test(code);

// Sichtbarer Name: höchstens 16 Zeichen, nichts Unsichtbares, keine Zeichen, die Text umdrehen oder stapeln
export function cleanName(x, fallback = 'Gast') {
  const n = text(x).slice(0, 1000) // lange Akzentketten bremsen normalize() quadratisch
    // Unsichtbares weg, auch leeres Braille. FE0F (Emoji in Farbe) bleibt nur hinter einem Emoji und 200D (macht aus mehreren eins) nur zwischen zweien.
    .replace(/((?!\p{C})\p{Extended_Pictographic}[\uFE0F\p{EMod}]?(?:\u200D(?!\p{C})\p{Extended_Pictographic}[\uFE0F\p{EMod}]?)*)|[\p{C}\p{DI}\p{Zl}\p{Zp}\u2800]/gu, '$1')
    .normalize('NFC')
    .replace(/(^|\s)\p{M}+/gu, '$1').replace(/(\p{M}{2})\p{M}+/gu, '$1') // Akzente ohne Buchstaben, dann Stapel
    .replace(/\s+/gu, ' ').trim();
  return cut(n, 16) || fallback;
}
const cut = (s, n) => [...s].slice(0, n).join('').replace(/\u200D$/, '').trim();

// Hängt eine Zahl an, bis der Name frei ist
export function freeName(name, taken) {
  const low = new Set([...taken].map((t) => t.toLowerCase()));
  if (!low.has(name.toLowerCase())) return name;
  for (let i = 2; ; i++) {
    const tail = ' ' + i, n = cut(name, 16 - tail.length) + tail;
    if (!low.has(n.toLowerCase())) return n;
  }
}
