// Alle Klänge des Spiels an einer Stelle.
import { GUNS } from './guns.js';
import { MECH } from './mech.js';
import { MOVES } from './moves.js';
import { HITS } from './hits.js';
import { AMBIENT } from './ambient.js';
export const SOUNDS = { ...GUNS, ...MECH, ...MOVES, ...HITS, ...AMBIENT };
