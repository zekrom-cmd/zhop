# Bots (`modules/bots`)

Bots bekommen keine Extras: Sie liefern pro Tick nur eine Eingabe (`inp`), genau wie Tastatur und Maus, und laufen durch `step()` und die echte
Waffenlogik. Sie wissen nur, was sie sehen, hören oder abkriegen. Reines JS ohne DOM, ohne three, ohne `lib.js`, ohne Zustand auf Modulebene
(`AIR` und `WAY` in `motor.js` sind nur Rechenplatz, der einen einzigen Aufruf lang gilt).
Zufall kommt nur aus `rng`, Zeit nur aus `dt` und `time`. Läuft also genauso auf dem Server (Node oder Worker), auch mit mehreren Matches nebeneinander.

## Einbauen
```js
import { createBots, DIFFICULTIES, navFor } from './modules/bots/index.js';
import { WEAPONS } from './modules/weapons/logic.js';

const bots = createBots({ map, world, rng: Math.random, weapons: WEAPONS, difficulty: 'normal' }).listen(bus);

const { added, removed } = bots.fill(7);                                // auf 7 Bots auffüllen oder kürzen
for (const p of added) addFighter({ id: p.id, name: p.name, kind: 'bot' });
for (const id of removed) dropFighter(id);

// jeder Tick (128 pro Sekunde), vor step()
const inputs = bots.update(dt, fighters, time);      // Map id -> inp (Format aus js/move.js)
```
- `createBots({ map, world, rng, weapons, difficulty, nav, level, onError })`. Pflicht sind `map` und `world`. `rng` ist eine Funktion wie `Math.random` oder eine Zahl als Seed
  (gleicher Seed und gleiche Eingaben geben dasselbe Match, dafür `nav` mitgeben oder `prepare()` rufen, sonst hängt es davon ab, wann die Datei ankommt). `nav` und `level`: siehe Wegenetz und Stufen.
- `listen(bus)` hört auf `shot`, `boom`, `move`, `reload`, `hurt`, `kill`, `match`. Ohne Bus geht es auch direkt: `onSound(pos, art, vonId)`, `onDamage(opferId, täterId, dmg)`,
  `onKill(opferId, täterId)`, `setPhase('end' | 'play')`. Lebt der Bus länger als diese Bots (neue Runde, neues `createBots`), vorher `bots.close()` rufen.
- `add({ id?, name?, difficulty?, style?, fighters? })` gibt `{ id, name, difficulty, style }` zurück, dazu `remove(id)`. Beides geht mitten im Match.
  Mit `fighters` (Liste aller Kämpfer) bekommt niemand den Namen eines Menschen. Ohne zählt die Liste vom letzten `update`, vor dem ersten Tick ist die leer.
  Kämpfer mit `kind: 'bot'`, die `createBots` noch nicht kennt, übernimmt es von selbst (`f.difficulty`, sonst die Vorgabe).
- `time` ist die Uhr, in der auch `f.protect` läuft. Fehlt sie, zählen die Bots `dt` zusammen. Springt sie (neue Runde), fangen alle sauber neu an.
- Von Gegnern liest es nur `id`, `alive`, `yaw`, `pitch`, `s.x,y,z,vx,vy,vz,h,ground,sliding` und, falls vorhanden, `protect`, `hp`, `slot`. Vom eigenen Kämpfer alles.
- Spielarten: Steht in `f.allow` eine Liste von Slots, nehmen die Bots nur diese Waffen. `f.errand = { x, y, z, must }` schickt sie irgendwohin, mit `must` geht das vor Kämpfen. Trifft der Sniper mit `f.exact` auch aus der Hüfte genau („Nur Sniper“), schießen gute Bots bis rund 40 m ohne Zielfernrohr, Anfänger fast nie (`reach` in `hands.js`). Alles drei darf fehlen.
- Rundenende: Meldet der Bus `match` mit `phase: 'end'`, hören alle auf zu kämpfen und hüpfen, drehen und ducken sich im Takt. Wer hinten liegt, schmollt. Mit `phase: 'play'` geht es weiter.

## Online: Plätze auffüllen
```js
// Mensch kommt oder geht: So viele Bots wie freie Plätze. fighters muss den neuen Menschen schon enthalten.
const { added, removed } = bots.fill(Math.max(0, 8 - humans), { fighters });
```
Zuerst geht ein Bot, der heißt wie ein Mensch, dann wer gerade tot ist, dann der mit den wenigsten Punkten (`f.score`), bei Gleichstand der jüngste.
Eine eigene Reihenfolge gibt `worst: (id) => zahl` vor, die kleinste Zahl geht zuerst. Namen sind nie doppelt, auch nicht zu den Namen in `fighters`.

## Wegenetz
Jede Karte braucht ein Wegenetz. Es gibt drei Wege:
- **Nichts tun (im Browser am besten):** Liegt für `map.id` eine Datei in `baked/`, wird sie nachgeladen und ist nach einer halben Sekunde drin. Sonst entsteht das Netz
  in Portionen über die ersten rund 3,5 Sekunden. Solange laufen die Bots mit einfachen Beinen (`start.js`), sehen, zielen und schießen aber schon. Danach zieht pro Tick
  ein Bot um, und `world` merkt sich das Netz: Die nächste Runde auf derselben Welt startet sofort damit.
- **Hinter dem Ladebildschirm:** `await navFor(map, world)`, sobald `world` steht. `world` merkt sich das Netz, `createBots` findet es dort von selbst, und die Bots können vom ersten Tick an alles.
  Kostet im Browser einmal 40 bis 90 ms am Stück, ohne passende Datei rund 0,3 s.
- **Server:** `const nav = await navFor(map, world)` einmal pro Karte und dann `createBots({ ..., nav })` in jedem Match. `buildNav(map, world)` geht auch, dann fehlen aber Wandsprünge, Wallruns und Haken.

`bots.ready` sagt, ob das Netz steht, `bots.prepare()` baut es sofort fertig.

Hat eine Karte genau dieselben Körper wie eine andere, steht in `map.nav` deren Id: „Kranplatz bei Nacht“ nimmt so das Netz vom Kranplatz.

Wer an der Kollision einer Karte etwas ändert, sollte neu backen: `node modules/bots/tools/bake.mjs [karte.js]` (drei bis zehn Minuten je Karte, `--alle` nimmt alle FFA-Karten).
Vergessen ist nicht schlimm: Eine Datei, die nicht mehr passt, wird erkannt, das Netz neu gebaut, und alle Tricks, deren Stelle noch so dasteht, ziehen um. Nur an neuen Stellen fehlen dann welche.

## Stufen
`DIFFICULTIES = [{ id, name, info }]`: `chillig`, `normal`, `schwitzer`, `gottlos` und `auto` („Passt sich an“). Auch `leicht`, `mittel`, `schwer`, `brutal` und Zahlen von 0 bis 1 gehen.
Unter 0,1 fallen Zielen und Sehen sechs- und fünfmal so steil (`under` in `skill.js`), die Beine nicht: Chillig (0,03) trifft wenig, springt und slidet aber weiter.
Bots einer Stufe sind leicht gemischt, im Schnitt stimmt sie. Dazu hat jeder einen Stil (rusher, hopper, jaeger, taktiker, feuerwerker, allrounder) und einen Namen aus `names.js`.
`bots.setDifficulty(d)` ändert die Stufe im laufenden Match, ohne Sprung.

`auto` zielt auf rund 1,2 Kills pro Tod für die Menschen: Jeder Kill eines Menschen macht die Bots etwas stärker, jeder Tod durch einen Bot etwas schwächer, am Anfang schnell, dann ruhig.
Die Bots sind dabei breiter gemischt, es gibt also immer Opfer und harte Gegner. Der Stand steht in `bots.level` (0 bis 1). Wer ihn speichert und der nächsten Runde als
`createBots({ level })` mitgibt, muss sich nicht neu einspielen. Tode ohne Zutun eines Bots und Menschen, die nur am Startpunkt stehen, zählen nicht.

## Wenn etwas schiefgeht
Ein Fehler in einem Bot trifft nur diesen: Er steht einen Augenblick und fängt neu an, der Rest spielt weiter. Kaputte Kämpfer (ohne `s`, mit NaN) werden übersprungen.
`bots.errors` sammelt jede Meldung einmal (`{ message, stack, id, time, n }`), `onError(e, id)` bekommt sie sofort (Vorgabe: `console.error`).
Wer unterwegs länger als 2,5 s nicht vom Fleck kommt, wird mit den einfachen Beinen befreit (`bots.rescues` zählt mit).

## Aufbau
| Datei | Aufgabe |
|---|---|
| `index.js` | Schnittstelle nach außen, Brandmauer, Netz laden, auffüllen |
| `bot.js` | Klebstoff: Augen, Kopf, Beine, Hände in dieser Reihenfolge |
| `nav.js`, `baked/`, `bytes.js` | Wegenetz aus den Kollisionskörpern jeder Karte, gespeichert und geladen. Wer Kanten ändert, setzt danach `nav._back = undefined`, sonst rechnen `nav.back` und `nav.flat` (Zahlenreihen für die Suchen) mit den alten |
| `route.js`, `motor.js` | Beine: Route ablaufen, B-Hop, Air-Strafe, Slide, Hochziehen, Sprünge, Sprungplatten |
| `tricks.js` | Walljump, Wallrun, Haken, Raketensprung, Surfen, auch mit Start über eine Sprungplatte |
| `senses.js` | Augen und Ohren, Reaktionszeit, Gedächtnis |
| `hands.js`, `aim.js` | Zielen, Schießen, Waffe wählen |
| `brain.js`, `tactics.js`, `fight.js` | Entscheidungen, Deckung und Sichtlinien, Beine im Kampf |
| `skill.js`, `auto.js` | alle Werte je Stufe, Stufe `auto` |
| `start.js`, `party.js` | einfache Beine ohne Netz, Rundenende |

Zum Veröffentlichen gehören alle `.js` im Ordner und `baked/` dazu. `test/`, `tools/` und `demo/` braucht das Spiel nicht. Fehlt eine Datei in `baked/`, läuft alles, nur ohne Wandsprünge, Wallruns und Haken.

## Testen
```
node modules/bots/test/fuzz.mjs          Dauertest: Zufallskarten, Kommen und Gehen, Net-Gegner, Teleports, krumme Uhren, echte Matches auf allen Karten (1 bis 2 min, muss mit „Alles sauber." enden)
node modules/bots/test/arena.mjs 60      Match mit echten Regeln, Physik und Waffen, misst alles
node modules/bots/test/travel.mjs 60     nur Laufen: Tempo, Wasser, Hänger
node modules/bots/test/haengt.mjs        dieselben Strecken, nennt zu jedem Hänger die Stelle (haengt.mjs 60 5 modules/maps/bahnhof.js)
node modules/bots/test/blick.mjs         unterwegs taucht immer wieder kurz ein Gegner auf: Wie oft fällt er dabei ins Wasser? (blick.mjs 250 1,2,3,4 js/map.js)
node modules/bots/test/ritte.mjs bahnhof wie oft und wo Bots surfen (Karte, Stufe, Bots, Sekunden, Seeds)
node modules/bots/test/travel.mjs kanten jede normale Kante im Wegenetz einzeln, nennt die, die auf fast allen Stufen haken (mit 1 dahinter alle, rund 30 s)
node modules/bots/test/perf.mjs 8,15     Rechenzeit je Tick, teuerste Stellen, Speichermüll (dazu --karte bahnhof und --spielart paket)
node modules/bots/test/auto.mjs 8 1      Stufe auto gegen Menschen-Ersatz verschiedener Stärke
node --test modules/bots/test/index.test.mjs    Schnittstelle
```
Einzelne Teile: `nav.test.mjs` (Wegenetz), `beine.mjs` (Laufen genau), `tricks.mjs` (jede Trick-Kante mit einem echten Bot), `rettung.mjs` (Sturz über die Wasserkante), `wasser.test.mjs` (stimmt der vorausgerechnete Flug, und springt er nach einem Rutscher zurück an Land?), `aimlab.mjs` (Zielen), `turnier.mjs` (Stufen gegeneinander), `taktik.mjs` (Kampf),
`wissen.mjs` (kein Bot weiß etwas, das er nicht sehen oder hören konnte). `tools/looks.mjs` misst, wie menschlich es aussieht (mit `merke=datei` und `gegen=datei` vergleicht es zwei Stände), `tools/film.mjs` macht Bilder davon.

Zuschauen: `node tools/serve.mjs`, dann http://localhost:8123/modules/bots/demo/ (nur Bots, echte Karte). Tasten 1 bis 4 Kamera, Pfeile links und rechts anderer Bot, X Röntgenblick mit Route und Ziel, H blendet alles aus.
`?seed=3&stufe=gottlos&bot=bot2&zeit=20&kamera=augen` springt direkt an eine Stelle. Mit `karte=` und `spielart=` geht auch alles andere, was der Hauptcode mitbringt, bei `looks`, `film` und `szenen` genauso.

Eigene Karten: `fuzz.mjs --fall fremd` nimmt alle Karten aus `modules/maps` auf dem Netzlaufwerk dazu. Jeder Fund kommt mit Seed und Befehl zum Nachspielen.
Hängt ein Tick länger als 8 Sekunden, beendet `wache.mjs` den Lauf und zeigt, wo er steckt.
