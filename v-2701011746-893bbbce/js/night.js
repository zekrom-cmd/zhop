// „Kranplatz bei Nacht“: dieselbe Karte wie js/map.js, dieselben Körper und Wege, nur mit Mond, Lampen und Lichterketten.
// Das Licht dazu: node tools/bake.mjs js/night.js js/night.bake.js
import { buildMap as harbour } from './map.js';

// silvester: wo in der Nacht zum 1. Januar Feuerwerk steht, siehe js/silvester.js. Zahlen im Norden über der Skyline und genau gegenüber, dort ist der Blick am freiesten
export const buildMap = () => ({ ...harbour({ night: true }), silvester: { sign: -1.45, from: 2.85, to: 6.1, far: 258, y: 102, menu: { at: [0, 19, -4], r: 42, up: 3 } } });
