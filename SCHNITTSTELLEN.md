# HOPS (Arbeitstitel): Schnittstellen

Browser-FFA im Containerhafen. Alles auf Deutsch, Look: Low-Poly wie lackiertes Spielzeug, warmes Nachmittagslicht.
Wenn ein Vorschlag hier nicht passt, bau ihn sinnvoll um und schreib es in die README des Moduls.

## Technik
- Reine ES-Module, **kein Bundler, nicht minifiziert**. three **0.170.0** kommt über `js/lib.js` vom CDN:
  `import { THREE, clamp, damp, lin, rand } from '../../js/lib.js'` (in Modulen nie direkt `three` importieren).
- Veröffentlicht wird als Claude-Artifact mit mehreren Dateien. Deshalb gilt: keine externen Bilder oder Sounds (alles prozedural
  oder `data:`), kein `fetch`/WebSocket/WebRTC nach außen, kein `alert`, `localStorage` nur in `try/catch`.
  Google Fonts gehen. Pointer Lock, Vollbild und Audio nur aus einem Klick heraus.
- Logik (Bots, Waffenlogik, Maps, Netz-Protokoll) ohne DOM und ohne three, damit sie in Node testbar ist.
- **Starten:** `npm start` (oder `node tools/serve.mjs`), dann `http://localhost:8123/` in Chrome oder Edge. Ein Build ist nicht nötig, Abhängigkeiten auch nicht.
- **Testen:** `npm test` lässt alle Testdateien aus `test/` und `modules/*/test/` gleichzeitig laufen (rund 5 Sekunden, ohne Browser), `node tools/test.mjs ui` nur die mit „ui“ im Pfad.
  `node tools/shot.mjs <url> <bild.png>` macht ein Bild in Chrome (three kommt dabei aus `js/vendor`). Die Werkzeuge mit Browser brauchen Playwright: `npm i`.
  Das ganze Spiel läuft über `index.html`. `tools/play.mjs` steuert es per Skript: `const g = await start(); await g.play({ bots: 7 }); await g.run(5);
  await g.shot('/tmp/x.png')`. In der Seite hängt alles an `HOPS` (`HOPS.G`, `HOPS.me`, `HOPS.input`, `HOPS.bus`, `HOPS.world`). F2 zeigt Bilder pro Sekunde.
- **Abnahme in rund 35 Sekunden:** `node tools/check.mjs [karte]` (oder `npm run check`) spielt alles einmal durch (Menü, fünf Waffen, Kampf, Rundenende, nochmal, Pause), meldet Fehler
  und legt eine Bildübersicht nach `/tmp/check.png`. Bitte vor jedem neuen Stand eures Moduls laufen lassen.
- Fehlt ein Modul oder wirft es beim Laden einen Fehler, springt `js/basic.js` ein (einfache Bots, Figuren, Waffe, Menü). `js/main.js` lädt
  `modules/<name>/index.js` und bei den Waffen zusätzlich `modules/weapons/logic.js`.
- Reine Helfer (`clamp`, `damp`, `rand`, `lin`, ...) liegen in `js/math.js`. Logik importiert nur von dort, nie `js/lib.js` (lädt three vom CDN).

## Einheiten
1 = 1 Meter, Sekunden, y ist oben. `yaw = 0` schaut nach **-z**, yaw wächst nach links, pitch wächst nach oben (Radiant).
Vorwärts = `(-sin(yaw)cos(pitch), sin(pitch), -cos(yaw)cos(pitch))`, rechts = `(cos(yaw), 0, -sin(yaw))`.
Spieler: Box 0,8 × 0,8 m, 1,8 m hoch (Slide 1,0 m), Augen 1,62 m (Slide 0,86 m). Position ist immer der **Fußpunkt**.
Tempo: Laufen 9,6 m/s, guter B-Hop 14 bis 18, sehr gut 22 bis 26, Maximum um 35. Sprunghöhe 1,5 m, Flugzeit 0,7 s.
Mit Hochziehen kommt man aus dem Lauf auf 2,6 m (ein Container).

## Movement: `js/move.js`
`M` = alle Konstanten, `newState(x,y,z)`, `step(state, inp, dt, world, ev)`, `push(state, x,y,z)` (Rückstoß, Explosion), `speedOf(state)`.
Fester Tick `M.tick` = 1/128 s. Menschen und Bots laufen durch denselben Code.

```js
inp = { f, r,            // -1..1 vor/zurück, rechts/links
        yaw, pitch,
        jump, jumpTap,   // gehalten / in diesem Tick neu gedrückt (Walljump und perfekter Hop brauchen jumpTap)
        slide, hook, hookTap,
        fire, fireTap, ads, reload, slot }   // slot 0..4 oder -1 = nicht wechseln
state = { x,y,z, vx,vy,vz, h, ground, sliding, run: {x,z,side}|null, hook: {x,y,z}|null, chain, time, hookReady, stepOff, ... }
ev(what, v)  // what:
```
`jump`, `perfect` (v = Kette), `land` (v = Aufprall in m/s), `slide`, `walljump` (v = Wandnormale), `skim` (Aufsetzer auf dem Wasser, v = Kette, 0 = nicht perfekt), `wallrun` (v = Seite, 1 = Wand ist links),
`wallrunEnd`, `hook` (v = Ankerpunkt), `unhook`, `hookMiss`, `hookNo` (lädt noch), `mantle`, `surf` (v = Normale der Schräge), `surfEnd` (v = Dauer in s). Die Sprungplatte meldet der Hauptcode als `pad`.

So wird man schnell: Leertaste höchstens 0,07 s neben der Landung = perfekter Hop. In der Luft nur A **oder** D und die Maus in dieselbe
Richtung ziehen (60 bis 170 Grad/s) = Air-Strafe. Nur W in der Luft: Flugbahn folgt dem Blick ohne Tempogewinn. Slide beim Landen gibt Schub
(höchstens einmal pro Sekunde), bergab noch mehr. Walljump bis 0,18 s nach dem Aufprall gibt das alte Tempo zurück.

Surfen wie in CS: Jede Fläche zwischen 45 und 72 Grad trägt dich, solange du A **oder** D zu ihr hin hältst und an ihr entlang schaust.
Blick 9 bis 15 Grad weg davon = runter und schneller, zu ihr hin = hoch und langsamer, frische Leertaste = Absprung. `s.surf` ist die Zeit an der
Schräge in Sekunden (0 = nein), `s.surfX/Y/Z` ihre Normale. Für Karten: 48 bis 56 Grad surfen sich am besten, Ankommen mit mindestens 12 m/s,
lange Rampen aus einem Stück bauen (`X('z', z0, z1, [[x - 7, y], [x + 7, y], [x, y + 8.96]])` sind 52 Grad). Vorbild: die Schute in `js/map.js`.

## Schwung: `js/flow.js`

Wer Tricks aneinanderreiht und schnell bleibt, füllt `f.flow.v` (0 bis 1). Daraus wird die Stufe `f.flow.level` (0 bis 4), Namen und Faktoren stehen
in `LEVELS`: Läuft ×1,25, Läuft gut ×1,5, Läuft bei dir ×2, Hopfenrausch ×3. Der Faktor gilt für die Punkte pro Kill und steht als `mult` im Ereignis `kill`.
Derselbe Trick mehrmals hintereinander bringt immer weniger, Abwechslung lohnt sich. Stehen kostet am meisten, Tod setzt auf 0. Reine Rechnung ohne Grafik,
also auch für den Server geeignet. Farbe in Effekten und HUD ist Gold (`0xffc02e`), Neongelb bleibt für perfekte Hops. Ein Kill an jemandem ab Stufe 3 bringt den Tag `joy`.
Neue Tricks bekommen einen Wert in `GAIN`, Test: `node test/flow.test.mjs`.

## Stempelkarte: `js/deeds.js`
27 Kunststücke zum Sammeln (`DEEDS`: `{ id, group: 'Movement' | 'Kills' | 'Runden', name, text, need, unit? }`), gespeichert unter `hops-stempel`.
`createDeeds({ bus, store, info })` hört auf die Ereignisse und zählt nur dich. `deeds.list`, `value(id)` = Fortschritt bis `need`, `done(id)`, `count`, `fresh` (gerade geholt,
noch nicht angesehen), `reset()`. Neues Kunststück: Zeile in `DEEDS` mit genau einem Zähler `move`, `tick`, `flow`, `kill` oder `end`, dazu ein Fall in `test/deeds.test.mjs`.

## Kollision: `js/world.js`
Nur konvexe Körper (`makeBrush(verts, faces, props)`), beliebig gedreht, dazu Keile, Vielecke, Kegel. Keine losen Dreiecke. 600 Körper sind kein Problem (BVH).
```js
world = new World(map.solids, map.water?.y)   // zweite Zahl: Wasserhöhe, darüber flitscht man wie ein Stein
world.ray(ox,oy,oz, dx,dy,dz, max)  // d normiert -> { t: Meter oder Infinity, nx,ny,nz, brush }
world.box(x,y,z, dx,dy,dz, r, h)    // Spielerbox schieben -> { t: 0..1, nx,ny,nz, brush }
world.solid(x,y,z, r, h)            // steckt die Box irgendwo drin?
world.sees(ax,ay,az, bx,by,bz)      // freie Sicht?
```
Achtung: `ray` und `box` geben immer **dasselbe** Objekt zurück, Werte also sofort auslesen. `brush.foot` ist der Untergrund für Sounds und
Einschläge: `stone`, `metal`, `wood`, `sand`. Wallrun und Haken gehen an jeder Fläche (Wände mit |ny| < 0,3).

## Treffer: `js/hit.js`
`trace(world, fighters, shooterId, ox,oy,oz, dx,dy,dz, max, grow)` -> `{ t, x,y,z, nx,ny,nz, fighter, head, brush, foot }`, `hitFighter`, `headOf`.

## Kämpfer
```js
f = { id, name, kind: 'me' | 'bot' | 'net', skin, s: state, yaw, pitch, hp /* 0..100 */, alive,
      slot, ads /* 0..1 */, w /* gehört dem Waffenmodul */, score, kills, deaths, streak, protect /* Spawnschutz bis */,
      view: { x,y,z, h, eye, vx,vy,vz } }   // für Bilder: zwischen zwei Ticks geglättet
```
`fighters` ist ein Array. Schaden, Tod, Punkte und Respawn macht nur der Hauptcode (`js/game.js`). Ein Kill heilt 30 Leben
und lädt den Greifhaken sofort (`s.hookReady`), damit der Schwung weitergeht. Der Online-Server macht es bitte genauso.

## Ereignisse: `bus.on(type, fn)`, `bus.emit(type, data)`, nur reines JSON
| Typ | Daten |
|---|---|
| `move` | `{ id, what, v, x,y,z, foot, speed }` |
| `hop` | `{ id, gain, speed, sync, chain }` nach jedem Hop: Tempogewinn in m/s, Anteil der Flugzeit mit Gewinn (0..1). Dazu `f.stats = { hops, chain, walls, skims, air, surf /* längster Surf in s */, flow /* höchste Schwung-Stufe 0..4 */ }`, Bestwerte der Runde |
| `shot` | `{ id, slot, ox,oy,oz, rays: [{ x,y,z, nx,ny,nz, foot }] }` |
| `hit` | `{ from, to, dmg, head, slot, x,y,z, dist }` (kommt aus der Waffenlogik, Hauptcode zieht hp ab) |
| `boom` | `{ id, slot, x,y,z, r }` |
| `reload`, `switch`, `dry` | `{ id, slot, t }` |
| `hurt` | `{ from, to, dmg, hp }` |
| `kill` | `{ from /* null = Unfall */, to, slot, head, tags /* Schlüssel aus TAGS in js/game.js */, points /* schon mit mult gerechnet */, mult /* Schwung: 1 bis 3 */, streak, x,y,z, vx,vy,vz, dx,dy,dz }` |
| `flow` | `{ id, level /* 0..4 */, up }`, wenn sich die Schwung-Stufe eines Kämpfers ändert |
| `push` | `{ from, to, x,y,z }` (Stoß auf andere, macht `js/game.js`) |
| `spawn` | `{ id, x,y,z }` |
| `splash` | `{ id, x,y,z }` (ins Wasser gefallen) |
| `course` | `{ what: 'start' \| 'checkpoint' \| 'finish' \| 'fall' \| 'restart', n, of, time, best, record, delta /* Vorsprung (minus) oder Rückstand auf die Bestzeit in s, sonst null */ }` (nur Parcours) |
| `deed` | `{ id, name, text, n, of }`, wenn du ein Kunststück der Stempelkarte geschafft hast |
| `match` | `{ phase: 'play' \| 'end', left }` |

**Wiederholungen** (`js/show.js`): Nach der Runde läuft der „Kill der Runde“. Dafür gehen die aufgenommenen Ereignisse noch einmal über den Bus,
mit `replay: true` und Ids, die mit `'r:'` anfangen (auch deine: `'r:me'`). Bilder, Effekte und Töne dürfen darauf ganz normal reagieren,
Killfeed, Punkte, Statistik und Netz müssen sie ignorieren. Bei der Siegerehrung kommen so auch `boom` hoch am Himmel (`slot: 3, foot: null`) als Feuerwerk.

## Ablauf pro Bild (`js/main.js`)
1. Maus sofort auf `me.yaw/pitch`.
2. So viele Ticks wie nötig (128 pro Sekunde): `bots.update(dt, fighters)` -> `step()` für dich und Bots -> `logic.tick()` je Kämpfer -> Regeln.
3. `view` glätten, `characters.update`, `weapons.update`, `fx`, `ui.update`, Sound.
4. `renderer.render(scene, camera)`, danach `weapons.render(renderer)` für die Waffe in der Hand.

## Was ich von jedem Modul erwarte
- **weapons** (`modules/weapons/index.js`): `logic.js` ohne DOM: `WEAPONS` (5 Stück: Sturmgewehr, Shotgun, Sniper, Raketenwerfer, Nahkampf),
  `newWeapons()` -> `f.w`, `tick(f, inp, dt, { world, fighters, emit, rng, time })`. Schaden nicht selbst abziehen, sondern `emit('hit', ...)`. Rückstoß auf den
  Körper mit `push(f.s, ...)` (Shotgun und Rakete sollen als Movement taugen, etwa 6 und 13 m/s). Dazu
  `createWeaponView({ THREE, scene, camera, bus, me })` mit `update(dt, me, fighters)`, `render(renderer)`, `viewKick {pitch,yaw}`, `scope` 0..1, `fov`,
  und `createSound({ bus })` mit `unlock()`, `listener(x,y,z,yaw)`, `setVolume(v)`, `loops({ speed, sliding, wallrun, hook })`. Für die Figuren: `worldModel(slot)`.
- **bots**: `createBots({ map, world, rng })`: `add({ name, difficulty })`, `fill(n)`, `remove(id)`, `update(dt, fighters)` -> `Map<id, inp>` (Format oben), `onSound`, `onDamage`.
- **characters**: `createCharacters({ THREE, scene })`: `update(dt, fighters, myId, camera)` legt an, animiert und entfernt selbst, `die(id, { dx,dy,dz })`, `SKINS`.
  Bitte Instancing nutzen, 8 bis 16 Figuren dürfen kaum Draw Calls kosten. Gegner müssen vor bunten Containern sofort auffallen (Warnwesten, Helme).
- **ui**: `createUI({ root, bus, settings })`: `update(dt, { me, fighters, match, speed, topSpeed })`, `show('menu' | 'game' | 'replay' | 'end' | 'pause')`, Callbacks `onPlay(opts)`, `onSettings`,
  dazu ruft ihr `ui.onFullscreen()` für einen Vollbild-Knopf auf (Taste F geht auch, im Vollbild sind Esc und Strg+W abgefangen).
  Bei `'replay'` bitte alles ausblenden, Titel und Text macht `js/show.js`. Bei `'end'` steht die Siegerehrung in der rechten Bildhälfte, die Endtafel gehört nach links.
  Tempo in km/h anzeigen. Einstellungen: Maus-Empfindlichkeit wie in CS (0,022 Grad pro Punkt), Sichtfeld, Lautstärke, Grafik, Bots und Schwierigkeit.
- **net**: `createNet({ bus })`. Im Artifact ist die Fähigkeit `room` der einzige Weg für Echtzeit: `presence` mit rund 30 Updates pro Sekunde (bis 4 KiB) und `emit`,
  zusammen höchstens etwa 40 Nachrichten pro Sekunde. Doku: Tool `describe_capabilities` mit `room`. Bitte die Verbindung austauschbar bauen, damit später auch ein eigener Server geht.
- **maps** (`modules/maps/index.js`): `MAPS = [{ id, name, mode: 'ffa' | 'parkour', load: () => import('./x.js'), light: () => import('./x.bake.js') }]`.

## Kartenformat: `js/map.js`, Baukasten `js/mapkit.js`
`buildMap()` gibt reine Daten zurück:
```js
{ id, name, mode, solids, decor /* sichtbar ohne Kollision */, labels: [{ text, x,y,z, yaw, tilt /* optional: nach hinten geneigt, Grad */, w, h, ink, big }], pads: [{ x,y,z, r, vx,vy,vz }],
  spawns: [{ x,y,z, yaw }] /* die Blickrichtung sucht sich das Spiel selbst, wo Platz ist */, killY,
  boosts: [{ x0,z0, x1,z1, y, vx,vy,vz }] /* optional: Fläche, die dich anschiebt */,
  lamps: [{ x,y,z, col, power, reach }] /* optional: warmes Licht in Innenräumen, nur im Bake. Im Baukasten: lamp(x, y, z) */,
  menu: { at: [x,y,z], r, up } /* optional: worum die Menü-Kamera kreist */,
  podium: { yaw, at: [[x,y,z] /* 1. */, [x,y,z] /* 2. */, [x,y,z] /* 3. */], far, low, look } /* optional: Treppchen der Siegerehrung, yaw = Blick zur Kamera, Höhen über dem Sieger */, fog: [nah, fern] /* optional */, min, max /* alles Begehbare: Wege der Bots und Schatten reichen genau so weit */, sun: [x,y,z] /* Richtung zur Sonne */,
  light: { sun, zenith, horizon, sea } /* optional, linear, siehe js/light.js */,
  water: { y, shore: [[x0,z0,x1,z1], ...] } | null, far: 'harbour' | 'none',
  course: { start: Z, checkpoints: [Z, ...], finish: Z } /* nur Parcours, Z = { x,y,z, r, h = 3, yaw, low } ist eine runde Zone, x,y,z auf dem Boden, low = Sturzhöhe bis zum nächsten Checkpoint (optional) */ }
```
Körper-Eigenschaften: `col` (0xRRGGBB), `mat` (Muster aus `MAT`), `mats` je Fläche, `dir` (Musterrichtung), `cell` (Unterteilung fürs Licht), `foot`, `decor`, `thin`.
Licht wird vorberechnet: `node tools/bake.mjs <map.js> <ausgabe.bake.js>`, nach jeder Änderung neu. Höchstens etwa 80.000 Ecken pro Karte. Bewegte Plattformen gehen noch nicht.
Parcours: Die Uhr startet beim Verlassen der Startzone. Wer fällt, steht wieder am letzten Checkpoint, die Uhr läuft weiter. R setzt an den Start zurück.

Geist (`js/ghost.js`): Die eigene Bestzeit wird aufgenommen, im Browser gespeichert und läuft beim nächsten Versuch als durchsichtige Figur mit
(`kind: 'replay'`, `f.ghost` = Deckkraft 0 bis 1, `f.ghostColor`). Eine Map kann einen Vorläufer mitbringen, der den Weg zeigt, bis man ihn schlägt:
in `MAPS` ein Feld `ghost: () => import('./x.ghost.js')`, die Datei exportiert `GHOST`. So entsteht er aus einem berechneten Lauf:
```js
import { newTape, pack } from '../../js/ghost.js';
const T = newTape();
// jeden Tick, t = Sekunden seit Verlassen der Startzone:  T.put(t, s, yaw, pitch)
// an jedem Checkpoint:                                   T.marks.push(t)
const GHOST = pack(T.done(zeit, { skin: 0, name: 'Vorläufer' })); // als JSON in die Datei schreiben
```
Test: `node test/ghost.test.mjs`.
