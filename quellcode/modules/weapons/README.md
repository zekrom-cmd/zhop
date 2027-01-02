# Waffen, Effekte und Sound (`modules/weapons`)

| Datei | Was |
|---|---|
| `logic.js`, `timing.js` | Waffenlogik ohne DOM, ohne three, ohne `lib.js`, kein Zustand auf Modulebene. Zeitplan von Nachladen und Anschauen |
| `index.js` | `createWeaponView`, `createSound`, `worldModel` und alles aus `logic.js`. `prepare(pause)` baut die Modelle vorab in Stücken, wenn man will |
| `hand.js`, `anims.js`, `models/`, `scope.js` | Waffe und Arme in der eigenen Hand, Zielfernrohr, Modelle (auch die der Gegner) |
| `fx/` | Mündungsfeuer, Tracer, Einschläge, Explosion, Feuerwerk, Movement-Effekte, Konfetti (`party.js`) |
| `sound/` | Klang-Maschine (`index.js`), Rezepte, echte Aufnahmen (`data/`, Herkunft in `AUFNAHMEN.md`), Räume (`raum.js`), Ansager (`voice.js`), Klangbild je Karte (`places.js`), Rezepte dazu in `ambient.js`, `stadt.js`, `natur.js`, `hafen.js` und `kai.js`, Silvester in `silvester.js` |
| `range/` | Schießstand (`index.html`) und Klangprobe zum Anhören und Bewerten aller Klänge (`klang.html`, Szenen in `szenen.js`). Beides als eigene Webseite: `node modules/weapons/range/paket.mjs <zielordner>` |
| `tools/`, `test/` | Werkzeuge und Prüfungen. **Gehören nicht ins veröffentlichte Paket** |

## Die fünf Waffen (`WEAPONS[slot]`, reine Zahlen)
| slot | id | Name | Schaden | Kopf | Abstand (s) | Magazin | Besonderes |
|---|---|---|---|---|---|---|---|
| 0 | `ar` | Niethammer (Sturmgewehr) | 21 | ×1,65 | 0,091 | 32 | Rückstoßmuster zum Lernen, erste Schüsse genau |
| 1 | `shotgun` | Kutter (Schrotflinte) | 10 × 12,5 | ×1,3 | 0,78 | 6 | lädt Patrone für Patrone, ein Klick bricht ab und schießt, schiebt dich mit 6 m/s nach hinten |
| 2 | `sniper` | Lotse (Scharfschützengewehr) | 100 | ×2 | 1,12 | 5 | nur im Zielfernrohr genau (`ads` > 0,88), aus der Hüfte 10,5° Streuung. Mit `f.exact` (Spielart „Nur Sniper“) immer genau, auch online und für Bots |
| 3 | `rocket` | Silvester (Raketenwerfer) | 100 direkt, 82 bis 14 im Radius 5 m | – | 0,82 | 4 | Feuerwerksrakete mit 46 m/s, Raketensprung mit 13 m/s, 28 % Eigenschaden |
| 4 | `melee` | Rohrzange (Nahkampf) | 55, von hinten 110 | – | 0,5 | – | Reichweite 2,7 m, 12 % schneller laufen |

Felder: `dmg, head, rays` (Kugeln pro Schuss)`, near, far, low` (Abfall: bis `near` voll, ab `far` nur noch Anteil `low`)`, range, rate, mag, reload, draw,
spread, spreadAds` (halber Winkel in Radiant)`, zoom, adsTime, speed, best` (gute Entfernung für Bots, Meter)`, rocket: { v, r, splash, edge, life, push, selfDmg }`.
`falloff(W, dist)` gibt den Faktor, `leadTime(slot, dist)` die Flugzeit für den Vorhalt.

## Logik einbauen
```js
import { WEAPONS, newWeapons, tick, refill, hudInfo } from './modules/weapons/logic.js';
f.w = newWeapons(); f.slot = 0; f.ads = 0;            // einmal beim Anlegen
tick(f, inp, dt, { world, fighters, emit, rng, time }); // jeden Tick, für mich und Bots, nach step()
refill(f);                                             // beim Respawn (nicht newWeapons, sonst verschwinden Raketen in der Luft)
```
- **Auch für tote Kämpfer aufrufen**, damit ihre Raketen weiterfliegen. Für `kind: 'net'` nicht aufrufen.
- `tick` setzt `f.slot`, `f.ads` (0..1) und `f.s.speedMul` (Waffe und Zielen machen etwas langsamer, die Rohrzange schneller).
- Alle fünf Waffen hat jeder immer dabei. Abklingzeiten laufen im Hintergrund weiter, also lohnen sich Kombos (Rakete, dann Sniper).
- **Klicks gehen nicht verloren.** Ein Klick bis 0,2 s zu früh wird gemerkt, beim Ziehen und beim Schrotladen gilt er, bis der Schuss raus ist.
  Klick und Zifferntaste im selben Bild: Erst schießt die alte Waffe. `inp.fire` gehalten reicht für alles außer dem Sniper, der braucht `fireTap`.
- `inspect` in der Eingabe zeigt die Waffe vor (Ereignis `inspect`), R bei vollem Magazin auch, solange `loadOnly` fehlt.
- Kugeln und Raketen enden auf dem Wasser (`world.water`). Die großzügigen Zonen von Rakete und Nahkampf ragen nicht durch dünne Wände, und nichts trifft hinter dem Rücken.
  Das macht `cast()` in `logic.js` mit `hitFighter` und `headOf` aus `js/hit.js`, `trace` wird hier nicht mehr benutzt.
- Geschossen wird genau in die Bildmitte, wenn die Kamera `yaw + w.ky` und `pitch + w.kp` benutzt (kommt als `view.viewKick`).
- Stöße auf den eigenen Körper (Schrotflinte, Raketensprung) macht `tick` direkt mit `push()`. Stöße auf andere kommen als Ereignis `push`.

## Ereignisse (`emit(type, data)`, reines JSON, gerundet)
| Typ | Daten |
|---|---|
| `shot` | `{ id, slot, ox,oy,oz, rays: [{ x,y,z, nx,ny,nz, foot }] }`, `foot` ist `body` bei Treffern, `water` im Wasser und `null` im Himmel. Rakete: `rays: []`, dazu `n, dx,dy,dz, v, life`, daraus zeichnet jeder die Rakete, bis `boom` mit derselben Nummer `n` kommt |
| `hit` | `{ from, to, dmg, head, slot, x,y,z, dx,dy,dz, dist, tags }`, ein Ereignis pro Gegner und Schuss. `tags`: `noscope, longshot, airshot, direct, backstab, self` |
| `push` | `{ from, to, x,y,z }`: Stoß in m/s auf den Getroffenen. Offline: `bus.on('push', e => push(fighterById(e.to).s, e.x, e.y, e.z))`, online macht das der Browser des Getroffenen |
| `boom` | `{ id, slot, n, x,y,z, r, nx,ny,nz, foot }`, `foot: 'water'` an der Wasseroberfläche, `n: -1`, wenn keine Rakete dahintersteckt (Heiße Kartoffel) |
| `swing` | `{ id, slot, t }`: Nahkampf holt aus. Trifft er etwas, folgt ein `shot` mit einem Strahl |
| `reload` | `{ id, slot, t, part }`, `part`: `mag`, oder bei der Schrotflinte `open`, `shell` (je Patrone), `close` |
| `switch`, `dry`, `inspect` | `{ id, slot, t }` |

## Für Menü und HUD
`hudInfo(me, time)` gibt alles auf einmal: `{ slot, id, name, kind, ammo, mag, reloading, load /* 0..1 */, spread /* Radiant, halber Winkel */, scope /* 0..1 */, cool /* 0..1 */, slots: [{ slot, id, name, ammo, mag, ready }] }`.
`ammo` und `mag` sind bei der Rohrzange `null`. Reserve gibt es nicht, Nachladen geht immer. Fadenkreuz-Radius in Pixeln: `tan(spread) / tan(fov / 2) * höhe / 2`.
Beim Lotsen aus der Hüfte sind das auf Full HD rund 140 Pixel, das Fadenkreuz darf also nicht früher abgeschnitten werden.
Hitmarker, Schadenszahlen und Trefferrichtung zeichnet `modules/ui`. Das **Zielfernrohr zeichnet dieses Modul selbst** (`view.scope` 0..1): Fadenkreuz ab 0,3 ausblenden.
Umrisse der Waffen für HUD und Killfeed: `icons.js` (erzeugt von `tools/icons.mjs`).

## Bild: `createWeaponView({ scene, camera, bus, me, world, map })`
`update(dt, m, fighters)` jedes Bild (`m = null` im Menü und in der Wiederholung, `dt = 0` in der Pause), `render(renderer)` nach der Szene, `setWorld({ world, map })` bei neuer Karte, `dispose()`.
`update` gehört **nach die Kamera und nach die Figuren**: Schüsse und Explosionen der anderen warten bis dahin, damit ihr Feuer an der Mündung von jetzt sitzt. Ein `dt` über 1 s heißt Sprung (neue Runde, Wiederholung), dann fällt weg, was noch wartet.
Wie dunkel es ist und welche Lampen leuchten, liest `airOf(scene)` in `kit.js` aus `map.light`, `map.lamps` und `map.glows`. Hand, Zielfernrohr und Effekte fragen dort, für Nachtkarten ist sonst nichts zu tun.
Auf Karten mit `mode: 'parkour'` hält man die Rohrzange tief in der rechten unteren Ecke. Ärmel und Handschuhe kommen aus `arm` der gewählten Figur.
`f.muzzle = {x,y,z}` (Mündung in der Welt) setzt das Figuren-Modul je Bild, dort starten Mündungsfeuer und Tracer der anderen.

`worldModel(slot)` für die Figuren:
```js
{ geometry /* BufferGeometry mit position, normal, color; unter 500 Dreiecke */, gripRight: [x,y,z], gripLeft: [x,y,z] | null, muzzle: [x,y,z],
  back /* Rückstoß nach hinten in m */, rise /* Hochschlagen in rad */, melee: bool, length }
```
Ursprung am Griff, Lauf nach -z, y oben, 1 = 1 m. Die Geometrie gibt es je Waffe nur einmal, also gut für Instancing.

## Klang: `createSound({ bus, me })`
```js
sound.unlock();                              // im ersten Klick (passiert auch von selbst)
sound.setWorld({ world, map });              // Wände dämpfen, jede Karte bekommt ihr Klangbild
sound.listener(x, y, z, yaw, pitch);         // jedes Bild, die Kamera
sound.update(dt, m, fighters, match);        // jedes Bild. m = null im Menü und in der Wiederholung, match = G.match
sound.setVolume(0.7);                        // alles
sound.setVolume(0.5, 'ansage');              // nur der Hafen-Ansager leiser, 0 schaltet ihn ganz aus
```
- Regler: `alles, waffen, schritte, treffer, umgebung, musik, ansage`, je 0 bis 1. Sie merken sich ihren Stand auch vor dem ersten Klick.
- Fast alles kommt von selbst über den Bus: `shot, boom, reload, switch, dry, swing, inspect, hit, hurt, kill` (mit `mult` 2 und 3 voller)`, move, splash, spawn, match,
  parcel, ladder, deed, flow, radar, course, bird, sticker` und `ui: { what: hover | click | back | start | count | stamp | license }`.
  Silvester: `sky { x, y, z, big, wait, form }` ist ein Knall am Himmel (kommt `wait` Sekunden später an, `knister` und `weide` knistern nach), `year { left }` zählt mit Ton und Ansager herunter. Bei 0 tuten alle Schiffe, am Kai wird gejubelt, eine Minute läuten die Glocken.
  Heiße Kartoffel: `potato { what: get | pass | tick | boom, from, to, x, y, z, left }`, `left` 1 bis 0 ist der Rest vom Zünder. Das Ticken klettert die Tonleiter hoch, dazu zischt beim Träger der Docht. Den Knall macht `boom`.
  Scheibenjagd, nur für mich: `target { what: hit | next | done, n, of, x, y, z, bull, air, medal, record }`. Fünf Treffer sind eine Tonleiter, `next` ruft von dort, wo die nächste Scheibe hängt.
  Der Klang zu `deed` kommt, wenn das Menü den Stempel mit `ui stamp` meldet. Meldet es ihn nicht, nach 0,7 s von selbst.
- `sound.context` (AudioContext), `sound.music` (eigener Eingang für `modules/music`) und `sound.mix` (Abgriff der fertigen Mischung, für `js/clip.js`), alle `null` vor dem ersten Klick.
- Nachladen, Repetieren und Hülsen warten auf einer Uhr, die mit dem Spiel stehen bleibt: In der Pause klickt nichts, danach geht es an derselben Stelle weiter. `sound.forget()` streicht, was noch wartet, und löscht den Docht der Kartoffel.
- `sound.load(name)` rechnet einen seltenen Klang auf Vorrat, ohne ihn zu spielen, `sound.has(name)` sagt, ob er da ist.
- Kartenwechsel ohne Ruckeln: `sound.prepare({ map })` rechnet die Hallräume, sobald die Karte steht, und zwar vor allen anderen Klängen. `await sound.settled()` baut sie ein, solange noch das Ladebild steht, und wartet dafür höchstens 400 ms.
  Beides darf fehlen, dann kommt je Raum ein Halt von 5 bis 50 ms in die ersten Bilder der Runde.
- Gerechnet wird in Modul-Workern aus eigenen Dateien, das Wichtigste zuerst. Seltenes (Spielarten, Parcours, Feuerwerk, Klangbild einer Karte) erst, wenn es gebraucht wird.
- **Ansager bei Tempo:** `radar` und „schneller als 100 km/h“ teilen sich eine Pause von 60 s, er sagt also nie beides.
- **Klangbild je Karte:** `sound/places.js`, Schlüssel ist `map.id`, `'*'` gilt für alle anderen. Neue Karte: eine Schleife und ein paar ferne Ereignisse eintragen. Bringt die Karte kein `map.sounds` mit, dürfen unter `spots` auch ihre Klänge an festen Orten stehen, so ist es beim Hafen (`kranplatz` und `nacht`).
- **Zeitlupe:** In der Wiederholung merkt es der Klang von selbst. Sonst `sound.setTime(0.3)` in jedem Bild rufen, dann werden Waffen und Schritte tiefer und dumpfer. 0,2 s nach dem letzten Mal läuft alles wieder normal.

### Räume und Orte
```js
map.echo   = [{ min: [x0, y0, z0], max: [x1, y1, z1], t60: 2.4, wet: 0.5 }]   // hier hallt es genau so. t60 = Nachhallzeit in s, wet 0,5 = so viel Hall wie Direktschall, 0 = hier keiner
map.sounds = [{ name: 'amb.neon', at: [x, y, z], gain: 1 }]                    // summt genau dort, gain darf fehlen
map.sounds = [{ name: 'amb.cat', at: [x, y, z], every: [25, 70] }]             // meldet sich nur alle 25 bis 70 s, und nur, wenn man in Hörweite ist
map.env.movers[i].sound = 'amb.train'                                          // fährt mit, der Ort kommt jedes Bild aus m.at (schreibt modules/maps/env.js)
sound.echo(1.2, 0.4)  // einen Raum erzwingen, zum Anhören.  sound.echo(null) = wieder selbst erkennen
sound.room            // { t60, wet, k }: was gerade gilt, k = wie geschlossen (0 draußen, 1 drinnen)
```
- **Hall kommt von selbst:** Strahlen tasten vom Ohr aus nach Dach und Wänden (`sound/raum.js`). Container hallen 0,6 s, Gänge und Unterführungen 1,2 s, Hallen 2,2 s. Unter Balken, Stegen und Vordächern bleibt es trocken.
  `map.echo` braucht nur, wer es anders will. Bei mehreren Kästen gilt der kleinste. Ein Gang um die Ecke: mehrere Kästen mit derselben `t60`.
- Es hallen Waffen, Schritte und alles Movement, Nachladen und die Klänge an Orten. Treffer, Menü, Musik und Ansage bleiben trocken. Drinnen wird die Umgebung von draußen dumpf und 6 dB leiser.
  Steigt man auf einer Karte fast überall drinnen ein (`map.spawns`), gilt ihre Schleife als Klang des Raums und bleibt, wie sie ist.
- **Namen für `map.sounds`**, in Klammern hörbar bis (m): `amb.neon` (14), `amb.fridge` (12), `amb.fan` (22), `amb.sizzle` (24), `amb.clock` (18), `amb.box` (30), `amb.brook` (24), `amb.fall` (60), `amb.drip` (22), `amb.motor` (40), `amb.fire` (20), `amb.flag` (25), `amb.organ` (60).
  Aus dem Hafen: `amb.party` (28), `amb.snore` (18), `amb.diesel` (45), `amb.lap` (20), `amb.flies` (9). Mit `every`: `amb.loo` (18), `amb.cat` (24), `amb.seal` (34).
  Für `movers[].sound`: `amb.train` (90), `amb.gondola` (35), `amb.car` (50), `amb.burner` (50). Jeder andere Klang geht auch und trägt 30 m.
- Es klingen höchstens acht zugleich, die lautesten am Ohr, von jedem Mover zwei Kopien. Hinter Wänden sind sie dumpfer und leiser. Geregelt werden sie mit `umgebung`.

### Klänge bauen
| Befehl | Wofür |
|---|---|
| `node modules/weapons/tools/hear.mjs bild.png 'ar.*'` | Klänge ausrechnen, als WAV ablegen, Wellenform und Spektrum zeichnen |
| `node modules/weapons/tools/mix.mjs --alle` | Mischpult: Wie laut kommt jeder Klang im Spiel an? Zeigt, was vom Ziel abweicht. `--szene` spielt zehn Sekunden Gefecht, `--szene kartoffel` und `--szene scheiben` die beiden Spielarten. `--karte kranplatz` geht alle Klangorte und Einstiege einer Karte ab und warnt, wenn die Umgebung lauter ist als eigene Schritte (`--sek 20` hört ganze Schleifen) |
| `node modules/weapons/tools/tape.mjs <liste>` | echte Aufnahmen (CC0) aus `tools/tape/<liste>.mjs` nach `sound/data/` packen, `--herkunft` schreibt `AUFNAHMEN.md` neu |
| `node modules/weapons/tools/voice/build.mjs` | Ansager neu sprechen lassen |

## Prüfen
`node modules/weapons/test/logic.test.mjs`, `sound.test.mjs`, `raum.test.mjs`, `tape.test.mjs` (laufen in `npm test` mit), `node modules/weapons/tools/voice/regie.test.mjs` und
`node modules/weapons/test/spiel.mjs` (ganzes Spiel in Chrome, dreizehn Teile, rund 125 s, einzeln mit Namen: `tod wechsel runde zeit mitte logik bild klang schleifen orte spielarten affe netz`), `node modules/weapons/test/feuer.mjs` (Mündungsfeuer der anderen, Bild für Bild, 10 s). `(js)` in einer Zeile heißt: Der Fehler steckt im Hauptcode.
