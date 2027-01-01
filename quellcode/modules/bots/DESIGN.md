# Bots: Bauplan für alle, die hier mitarbeiten

Game: FFA-Shooter im Browser, Krunker-artig, extrem bewegliches Movement (B-Hop, Air-Strafe, Slide, Walljump, Wallrun, Greifhaken, Raketensprung).
Das Spiel soll Spaß, Skill und Tempo haben. Die Bots sollen sich **anfühlen wie echte Spieler**: sie bewegen sich mit Schwung, nutzen die Map,
kämpfen glaubwürdig statt mit perfektem Aim, und auf jeder Stufe macht es Spaß, gegen sie zu spielen. Sie dürfen nie dumm aussehen (hängen bleiben,
gegen Wände laufen, zappeln, im Kreis drehen, ins Wasser laufen) und nie unfair wirken (durch Wände wissen, sofort umdrehen, nie danebenschießen).

## Feste Regeln
- Bots liefern nur `inp` (wie Tastatur und Maus) und laufen durch `step()` aus `js/move.js`. Kein Schummeln, keine Sonderphysik.
- Reines JS: kein DOM, kein three, kein `js/lib.js`, keine Pakete. Kein veränderlicher Zustand auf Modulebene (mehrere Matches in einem Prozess).
  Zufall nur aus `rng`, Zeit nur aus dt/`time`. Kein `Math.random`, `performance.now`, `setTimeout` (außer in `test/`, `tools/`, `demo/`).
- Von Gegnern nur `s.x,y,z,vx,vy,vz,h,ground,sliding`, `f.yaw,pitch,hp,alive,protect,id,slot` lesen (online fehlt der Rest). Vom eigenen Kämpfer alles.
- `f` und `r` sind digital (-1, 0, 1), der Blick dreht sich mit menschlichem Tempo.
- Rechenzeit: im Schnitt höchstens ~10 µs pro Bot-Tick, kein einzelner Tick über ~2 ms. Teures verteilen (128 Ticks pro Sekunde, 60 bis 144 Bilder).
- Code-Stil wie vorhanden: kompakt, wenige Dateien, deutsche Kommentare, die das Warum erklären, keine Floskeln, keine Emojis.
- Geschrieben wird nur in `modules/bots/`. `js/` und `modules/weapons/` gehören anderen Leuten und werden nur gelesen.

## Dateien und wer wofür zuständig ist
| Datei | Inhalt | Zuständig |
|---|---|---|
| `bot.js` | Klebstoff, gemeinsame Tafel | Leitung |
| `motor.js`, `route.js` | Beine auf Strecke: laufen, hoppen, strafen, klettern, springen | `beine` |
| `tricks.js`, `nav.js`, `tools/bake.mjs` | Walljump, Wallrun, Haken, Raketensprung; Wegenetz, Vorberechnung | `tricks` |
| `brain.js`, `fight.js` | Taktik und Beine im Kampf | `kampf` |
| `hands.js`, `aim.js`, `senses.js`, `skill.js` | Zielen, Schießen, Sehen, Hören, Schwierigkeit | `haende` |
| `index.js`, `names.js`, `test/fuzz.mjs`, `test/arena.mjs`, `test/travel.mjs` | Schnittstelle nach außen, Dauertests | `haerte` |
| `demo/` | Zuschauer-Seite im echten Renderer, Sichtprüfung | `auge` |

## Gemeinsame Tafel: Felder von `bot`
`me` (eigener Kämpfer), `time`, `fighters`, `tracks` (verzögerte Bewegungsgeschichte aller), `yaw`, `pitch` (aktueller Blick), `skill` (Zahlen aus `skill.js`),
`style` (Charakter aus `names.js`), `rng`, `nav`, `world`, `env.weapons` (= `WEAPONS`), `inp` (Ausgabe).
- `mode`: `'roam'` herumziehen, `'hunt'` letzter Hinweis (gehört, getroffen, aus den Augen verloren), `'push'` Gegner bekannt, aber zu weit oder verdeckt, `'fight'` Kampf-Beine aktiv. Neue Modi sind erlaubt.
- `target`: Kontakt aus `senses.list` oder null. `watch`: `{x,y,z}`, wohin der Blick geht, wenn gerade niemand im Visier ist. null = Blick gehört der Bewegung.
- Kontakt: `{ id, f, vis, head, body, spotted, reactT, since, lastT, x,y,z, vx,vy,vz (zuletzt gewusst), sure, err, hurtT, shotT, dist }`.
Ablauf pro Tick: `senses.update` → `brain.update` → Beine (`fight.move` oder `motor.travel`) → `hands.update` → `inp`.
`motor.travel(s, out, yaw, dt, free, turn)`: `free` = Blick gehört der Bewegung (nur dann gehen Air-Strafes), sonst werden W/A/S/D relativ zum Blick gedrückt.

## Wegenetz `nav`
Raster 0,5 m, Zelle = Fußpunkt, auf dem die Spielerbox stehen kann. `n`, `X(c)`, `y[c]`, `Z(c)`, `clear[c]` (Luft nach oben), `nb[c*8+k]` (Nachbar in Richtung `DX/DZ[k]`),
`wall[c]`, `drop[c]` (Abstand zu Wand und Kante in Zellen, 0 = direkt daran), `own[c]` (Knoten), `nodes[i]` (Zelle des Knotens), `edges[i]`, `home` (Knoten im Hauptteil),
`cellAt(x,y,z,slack,spread)`, `walkLine(c, x, z, wall, drop)` (geradeaus begehbar? letzte Zelle oder -1), `path(von, nach, allow)` (Kanten, Kosten in Sekunden).
Kante: `{ a, b, from, to, cost, own, kind, ... }`, `kind`: WALK, DROP, CLIMB (`dir`), JUMP (`v, dx, dz`), PAD (`pad, vx, vz`), TRICK (Inhalt bestimmt `tricks`).

## Physik in Kürze (aus `js/move.js`, bitte trotzdem lesen)
Tick 1/128 s. Laufen 9,6 m/s, Sprung 8,7 m/s hoch, Schwerkraft 25, also 0,7 s Flug, 1,5 m hoch. Hochziehen bis 1,25 m über den Füßen, zusammen 2,6 m.
Perfekter Hop: `jumpTap` höchstens 0,07 s neben der Landung, +0,8·(1 − v/24) m/s. Boden bremst erst 0,1 s nach der Landung.
Air-Strafe: nur A oder D (f = 0). Am meisten bringt es, wenn Geschwindigkeit · Wunschrichtung ≈ 0,47 ist, also Blick fast genau in Flugrichtung:
yaw = Flugrichtung ∓ asin(0,47 / v). Dann wächst v² um rund 110 pro Sekunde, und die Flugrichtung dreht sich mit 74 / v rad/s. Über 21 m/s wird es weniger.
Nur W in der Luft: Flugbahn folgt dem Blick (rund 115 / v rad/s) ohne Tempogewinn. S gegen die Flugrichtung bremst mit 25 m/s².
Slide in die Landung: +3,6 m/s bis 17,5, höchstens einmal pro Sekunde, geht auch im selben Tick wie der nächste Sprung.
Walljump: `jumpTap` an der Wand (0,42 m), bis 0,18 s nach dem Aufprall gibt er das alte Tempo zurück, 8,4 m/s hoch, zwei Wände im Wechsel beliebig hoch.
Wallrun: W an der Wand, mindestens 5,2 m/s entlang, bis 1,5 s. Haken: `hookTap` plus `hook` halten, 36 m, zieht mit bis 23 m/s, höchstens 2,4 s, danach 3 s Pause.
`step()` kostet rund 5 µs: Man kann also vorher ausprobieren, was passiert (0,7 s Flug ≈ 0,4 ms), wenn man es verteilt.

## Regeln im Match (`js/game.js`)
100 Leben, nach 4,5 s ohne Treffer kommen 24 pro Sekunde zurück, ein Kill heilt 30. Respawn 2,4 s, Schutz 1,3 s. Stilpunkte für Kopf, Luft, Wand, Haken, Tempo, Noscope.
Waffen: siehe `modules/weapons/README.md` und `logic.js`. Sturmgewehr tötet mit 5 Körpertreffern in 0,36 s, Sniper mit einem Treffer.

## Messen
- `node modules/bots/test/arena.mjs [sek] [stufen] [seed]`: Matches mit allem Drum und Dran.
- `node modules/bots/test/travel.mjs [strecken] [seed]`: nur Laufen, zufällige Strecken.
- `modules/bots/tools/draw.mjs`: Draufsichten als PNG (Bilder mit dem Read-Werkzeug anschauen).
Jeder schreibt sich für seinen Teil eigene Messungen in `test/`. Behauptet wird nur, was gemessen ist. Einzelne Läufe unter einer Minute halten, höchstens zwei gleichzeitig (vier Kerne für alle).
