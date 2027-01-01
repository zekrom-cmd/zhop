// Aufnahmen für sound/stadt.js. Wellen, Rauschen der Ferne, Eisen und Vögel kommen dort aus den Paketen, die das Spiel ohnehin lädt, hier steht nur, was fehlt.
// esc50/ sind Einzelaufnahmen aus dem Datensatz ESC-50, nur solche, die dort als CC0 ausgewiesen sind (siehe sound/AUFNAHMEN-stadt.md).
// Packen: QUELLEN=<ordner mit esc50/, stimme/ und dem Katalog> node modules/weapons/tools/tape.mjs stadt
//
// stimme/ sind die Durchsagen im Bahnhof, gesprochen von SVOX Pico (Apache-2.0), siehe tools/voice/pico.mjs. Diese Datei baut sie selbst:
//   node modules/weapons/tools/tape/stadt.mjs <pico-ordner> <quellen-ordner>/stimme
// Schlicht und trocken wie bei der Bahn, der Witz steckt nur im Wort. Zweite Zeile = Aussprache für Pico, falls sie von der Schreibweise abweicht.
export const SAETZE = [
  ['Auf Gleis drei fährt ein: der Regionalzug nach Hopsingen. Vorsicht an der Bahnsteigkante.'],
  ['Der Eilzug nach Schubsdorf hat heute etwa fünf Minuten Verspätung. Grund dafür sind Personen im Raketenflug.', 'Der Eilzug nach Schubbsdorf hat heute etwa fünf Minuten Verspätung. Grund dafür sind Personen im Raketenflug.'],
  ['Die Rolltreppe ist heute außer Betrieb. Bitte benutzen Sie Ihren Greifhaken.'],
  ['Im Fundbüro wurden abgegeben: eine Rohrzange, drei Möwen und ein linker Schuh.'],
];
const STIMME = { hz: 10000, fade: 0.02 }; // bis 5 kHz, sonst versteht man die Zischlaute nicht mehr
export default {
  satz1: ['stimme/durchsage-1', 0, 99, STIMME], satz2: ['stimme/durchsage-2', 0, 99, STIMME], satz3: ['stimme/durchsage-3', 0, 99, STIMME], satz4: ['stimme/durchsage-4', 0, 99, STIMME],
  // Bahn: Gemurmel, Güterzug aus der Nähe, Schienenstöße eines langsamen Zugs, ein Zug fährt durch den Bahnhof (Brüssel-Schaerbeek)
  menge: ['opengameart/crowd-1', 3, 8.2, { hz: 8000, hp: 200 }],
  gueter: ['esc50/3-136451-A', 0.5, 4.6, { hz: 8000, hp: 50 }],
  stoss1: ['esc50/5-197121-B', 2.74, 3.36, { hz: 16000, hp: 60 }],
  stoss2: ['esc50/5-197121-B', 3.92, 4.36, { hz: 16000, hp: 60 }],
  stoss3: ['esc50/5-197121-A', 1.95, 2.6, { hz: 16000, hp: 60 }],
  stoss4: ['esc50/5-197121-A', 0.93, 1.4, { hz: 16000, hp: 60 }],
  durch: ['esc50/3-159445-A', 0, 4.9, { hz: 8000, hp: 60 }],
  // Stadt bei Nacht
  auto: ['freesound/traffic-2', 4.2, 9.2, { hz: 8000, hp: 50 }],
  hupe1: ['esc50/4-175845-A', 0.32, 1.08, { hz: 8000, hp: 350 }],
  hupe2: ['esc50/4-175846-A', 0.12, 1.72, { hz: 8000, hp: 350 }],
  katze1: ['esc50/5-214759-A', 0, 0.82, { hz: 11025, hp: 300 }],
  katze2: ['esc50/4-149940-A', 0.95, 1.9, { hz: 11025, hp: 350 }],
  katze3: ['esc50/4-120160-A', 1.28, 2.2, { hz: 11025, hp: 250 }],
  kuehl: ['freesound/fridge-2', 4, 6.4, { hz: 8000 }],
  brutzel: ['freesound/frying_sizzle-2', 3, 4.8, { hz: 22050, hp: 300 }],
  spritz: ['freesound/frying_sizzle-3', 4.28, 4.8, { hz: 22050, hp: 500 }],
  // Kinderzimmer: tick und tack einer alten Standuhr, Schritte auf einer Holztreppe
  uhr: ['esc50/4-198965-A', 0.69, 1.25, { hz: 16000, hp: 60 }],
  treppe: ['esc50/5-51149-A', 0.55, 2.75, { hz: 8000, lp: 900 }],
  // Strand
  grille: ['opengameart/crickets-1', 2.2, 4.3, { hz: 8000, hp: 1500 }],
};

// Bauen: sprechen, Ränder und Pausen kürzen, Mitlaute heben und den Pegel angleichen. Den Lautsprecher und die Halle rechnet stadt.js dazu
async function bauen(pico, out) {
  const { mkdirSync, writeFileSync } = await import('node:fs'), { createPico, RATE } = await import('../voice/pico.mjs'), { wav } = await import('../wav.mjs'), { filter, norm, SR } = await import('../../sound/dsp.js');
  const say = await createPico(pico), f = (hz) => hz * SR / RATE, W = Math.round(RATE * 0.005);
  mkdirSync(out, { recursive: true });
  SAETZE.forEach(([text, spoken = text], v) => {
    const x = say(`<volume level="60"><pitch level="106"><speed level="100">${spoken}</speed></pitch></volume>`);
    filter(filter(x, 'hp', f(170)), 'high', f(1900), 0.6, 7);
    // Halber Pegelumfang: langsame Hüllkurve, leise Laute kommen näher heran
    let e = 0, top = 0; const g = new Float32Array(x.length);
    for (let i = 0; i < x.length; i++) { const a = Math.abs(x[i]); e = a + (e - a) * (a > e ? 0.97 : 0.9985); g[i] = e; top = Math.max(top, e); }
    for (let i = 0; i < x.length; i++) x[i] *= Math.min(3.2, Math.sqrt(top / (g[i] + 1e-9)));
    // Stille: am Rand weg, dazwischen höchstens 0,26 s
    const loud = []; for (let i = 0; i + W <= x.length; i += W) { let s = 0; for (let j = 0; j < W; j++) s += x[i + j] ** 2; loud.push(Math.sqrt(s / W) > 0.004); }
    const a = Math.max(0, loud.indexOf(true) - 3), z = loud.lastIndexOf(true) + 4, y = []; let still = 0;
    for (let k = a; k < z; k++) { still = loud[k] ? 0 : still + 1; if (still * W < RATE * 0.26) y.push(...x.subarray(k * W, (k + 1) * W)); }
    writeFileSync(`${out}/durchsage-${v + 1}.wav`, wav([norm(Float32Array.from(y), 0.97)], RATE));
    console.log(`durchsage-${v + 1}`, (y.length / RATE).toFixed(2), 's ', text);
  });
}
if (process.argv[1]?.endsWith('tape/stadt.mjs')) await bauen(process.argv[2], process.argv[3]);
