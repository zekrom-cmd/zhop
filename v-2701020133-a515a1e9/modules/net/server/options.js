// Was in der Adresse eines Raums steht, sauber gemacht: /ws/<CODE>?map=&fill=&level=&rules=
import { DIFFICULTIES } from '../../bots/index.js';
import { cleanCode, isOpen } from '../shared/names.js';

const LEVELS = new Set(DIFFICULTIES.map((d) => d.id)), LEVEL = 'normal', FILL = 8, MOST = 16;
// Jede Spielart braucht online eigene Nachrichten, deshalb steht hier jede einzeln. Alles andere wird Frei für alle, auch die Scheibenjagd: Die spielt man allein.
export const KINDS = ['ffa', 'leiter', 'paket', 'lotse', 'kartoffel', 'sonder'];

// '/ws/abc-12' -> 'ABC12', '' = kein brauchbarer Code
export function codeOf(path) {
  try { return cleanCode(decodeURIComponent(path.slice(4))); } catch { return ''; }
}

// Wünsche zählen nur für den, der den Raum aufmacht. In öffentlichen Räumen darf er nur die Karte wählen.
// null = gar keine Angaben (so meldet sich, wer nach einem Abriss zurückkommt)
export function wishes(code, query) {
  const map = query.get('map'), fill = query.get('fill'), level = query.get('level'), rules = query.get('rules');
  if (map === null && fill === null && level === null && rules === null) return null;
  const free = !isOpen(code);
  return {
    map: map ?? '',
    fill: free && /^\d{1,3}$/.test(fill ?? '') ? Math.min(MOST, +fill) : FILL,
    level: free && LEVELS.has(level) ? level : LEVEL,
    rules: free && KINDS.includes(rules) ? rules : 'ffa',
  };
}
