// Alle Klänge des Spiels an einer Stelle.
import { GUNS } from './guns.js';
import { MECH } from './mech.js';
import { MOVES } from './moves.js';
import { HITS } from './hits.js';
import { AMBIENT } from './ambient.js';
import { SPIEL } from './spiel.js';
import { HIMMEL } from './himmel.js';
export const SOUNDS = { ...GUNS, ...MECH, ...MOVES, ...HITS, ...AMBIENT, ...SPIEL, ...HIMMEL };
export const BUS = {}; // Name -> 'ansage', die hat ihren eigenen Regler. Musik kommt aus modules/music und hängt sich an sound.music

// Die Ansage und die Klangbilder der weiteren Karten liegen in eigenen Dateien und kommen nach. Fehlt eine oder ist sie kaputt, klingt der Rest trotzdem.
// Im Browser wartet niemand darauf, damit der erste Schuss sofort gerechnet wird. Werkzeuge in Node bekommen gleich alles.
const extra = async (load, name) => { try { return (await load())[name] ?? {}; } catch (e) { console.warn(`Modul ${name} nicht geladen:`, e?.message ?? e); return {}; } };
export const more = Promise.all([
  extra(() => import('./voice.js'), 'VOICE').then((ansage) => { Object.assign(SOUNDS, ansage); for (const n in ansage) BUS[n] = 'ansage'; }),
  extra(() => import('./stadt.js'), 'STADT').then((s) => Object.assign(SOUNDS, s)), // Bahnhof, Nachtschicht, Kinderzimmer, Neonwelle
  extra(() => import('./natur.js'), 'NATUR').then((s) => Object.assign(SOUNDS, s)), // Gipfelstation, Tempelschlucht, Wolkenlauf
  extra(() => import('./hafen.js'), 'HAFEN').then((s) => Object.assign(SOUNDS, s)), // Kranplatz: Kneipe im Container, einer pfeift auf dem Klo
  extra(() => import('./kai.js'), 'KAI').then((s) => Object.assign(SOUNDS, s)), // Kranplatz: Kapitän, Schiffsdiesel, Wellen, Fliegen, Katze, Robbe
  extra(() => import('./silvester.js'), 'SILVESTER').then((s) => Object.assign(SOUNDS, s)), // Feuerwerk und Mitternacht im Nachthafen
]);
if (typeof process !== 'undefined' && process.versions?.node) await more;
