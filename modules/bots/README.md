# Bots (`modules/bots`)

Bots bekommen keine Extras: Sie liefern pro Tick nur eine Eingabe (`inp`), genau wie Tastatur und Maus, und laufen durch `step()` und die echte
Waffenlogik. Sie wissen nur, was sie sehen, hören oder abkriegen. Reines JS ohne DOM, ohne three, ohne `lib.js`, ohne Zustand auf Modulebene.
Zufall kommt nur aus `rng`, Zeit nur aus `dt`. Läuft also genauso auf dem Server.

## Einbauen
```js
import { createBots, DIFFICULTIES } from './modules/bots/index.js';
import { WEAPONS } from './modules/weapons/logic.js';

const bots = createBots({ map, world, rng: Math.random, weapons: WEAPONS, difficulty: 'normal' }).listen(bus);

const { added, removed } = bots.fill(7, { difficulty: 'schwitzer' });   // auf 7 Bots auffüllen oder kürzen
for (const p of added) addFighter({ id: p.id, name: p.name, kind: 'bot' });
for (const id of removed) dropFighter(id);

// jeder Tick (128 pro Sekunde), vor step()
const inputs = bots.update(dt, fighters);      // Map id -> inp (Format aus js/move.js)
for (const f of fighters) if (f.kind === 'bot') { const inp = inputs.get(f.id); f.yaw = inp.yaw; f.pitch = inp.pitch; step(f.s, inp, dt, world, ev); tick(f, inp, dt, ctx); }
```
- `listen(bus)` hört auf `shot`, `boom`, `move`, `reload`, `hurt`. Ohne Bus geht es auch direkt: `bots.onSound(pos, art, vonId)`, `bots.onDamage(opferId, täterId, dmg)`.
- `add({ id?, name?, difficulty?, style? })` gibt `{ id, name, difficulty, style }` zurück, `remove(id)`, `fill(n, { difficulty, worst })`. Alles geht mitten im Match.
  `worst(id)` gibt eine Zahl zurück, der Bot mit der kleinsten fliegt zuerst (z. B. `id => scoreOf(id)`).
- Kämpfer mit `kind: 'bot'`, die der Bot-Manager noch nicht kennt, übernimmt er von selbst (`f.difficulty`, sonst die Vorgabe).
- Von Gegnern benutzt er nur `s.x,y,z,vx,vy,vz,h,ground`, `hp`, `alive`, `protect`, `id`. Vom eigenen Kämpfer zusätzlich den ganzen `s`, `slot`, `ads`, `w`.
- `f.protect` ist dieselbe Uhr wie die Summe aller `dt`. Falls eure Uhr anders läuft: `bots.update(dt, fighters, time)`.

## Stufen
`DIFFICULTIES = [{ id, name, info }]`: `chillig`, `normal`, `schwitzer`, `gottlos`. Auch `leicht`, `mittel`, `schwer`, `brutal` und Zahlen von 0 bis 1 gehen.
Dazu hat jeder Bot einen Stil (rusher, hopper, jaeger, taktiker, feuerwerker, allrounder) und einen Namen aus `names.js`.

## Aufbau
| Datei | Aufgabe |
|---|---|
| `nav.js` | Wegenetz, entsteht in rund 0,3 s automatisch aus den Kollisionskörpern jeder Karte |
| `route.js`, `motor.js` | Beine: Route ablaufen, B-Hop, Air-Strafe, Slide, Hochziehen, Sprünge, Sprungplatten |
| `senses.js` | Augen und Ohren, Reaktionszeit, Gedächtnis |
| `aim.js` | Hände: Flick, Nachführen, Zittern. Je schneller ein Ziel quer läuft, desto schlechter treffen sie |
| `bot.js` | Kopf: Ziel wählen, kämpfen, jagen, herumziehen, Waffe wählen |
| `skill.js` | alle Werte je Schwierigkeit |

## Testen
`node modules/bots/test/arena.mjs [sekunden] [stufen] [seed]` lässt Bots mit echter Physik und echten Waffen gegeneinander kämpfen und misst alles.
Rechenzeit: rund 0,8 % eines Kerns für 10 Bots bei 128 Ticks.

## Stand
Fertig: Laufen, B-Hop, Air-Strafe, Slide, Hochziehen, Sprünge, Sprungplatten, Kämpfen mit allen fünf Waffen, vier Stufen.
Kommt noch: Walljump, Wallrun, Haken, Raketensprung, Rückzug und Flankieren, vorberechnetes Wegenetz.
