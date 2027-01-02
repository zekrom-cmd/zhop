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
  `node tools/shot.mjs <url> <bild.png> [sekunden]` macht ein Bild in Chrome (three kommt dabei aus `js/vendor`). Die Werkzeuge mit Browser brauchen Playwright: `npm i`.
  Das ganze Spiel läuft über `index.html`. `tools/play.mjs` steuert es per Skript: `const g = await start(); await g.play({ map: 'kranplatz', bots: 7 }); await g.run(5);
  await g.shot('/tmp/x.png'); await g.end()`. `g.ev(fn)` führt eine Funktion in der Seite aus, `tools/autoplay.mjs` lässt einen Bot in deiner Haut spielen.
  In der Seite hängt alles an `HOPS` (`HOPS.G`, `HOPS.me`, `HOPS.map`, `HOPS.world`, `HOPS.input`, `HOPS.bus`, `HOPS.settings`, `HOPS.stage`, `HOPS.coach`, `HOPS.radar`, die ganze Liste steht am Ende von `js/main.js`).
  F2 zeigt Bilder pro Sekunde.
- **Abnahme in rund 35 Sekunden:** `node tools/check.mjs [karte]` (oder `npm run check`) spielt alles einmal durch (Menü, fünf Waffen, Kampf, Rundenende, nochmal, Pause), meldet Fehler
  und legt eine Bildübersicht nach `/tmp/check.png` (braucht `python3` mit Pillow), die Einzelbilder nach `/tmp/check-0.png`, `/tmp/check-1.png` und so weiter. Bitte vor jedem neuen Stand eures Moduls laufen lassen.
  Prüfen mehrere gleichzeitig, gibt jeder mit der Umgebungsvariable `OUT` einen eigenen Ablageort an, und zwar den Anfang des Dateinamens ohne Endung:
  `OUT=/tmp/waffen node tools/check.mjs` schreibt `/tmp/waffen.png`, `/tmp/waffen-0.png` und so weiter.
  Auf Parcourskarten fällt alles weg, was Gegner braucht. Die Strecke der Fahrschule prüft `node test/school.test.mjs`, die Tagestour `node test/tour.test.mjs`.
- Nach neuen oder gelöschten Skripten `node tools/preload.mjs` laufen lassen. Es trägt in `index.html` ein, was der Browser vorab holen soll.
- Fehlt ein Modul oder wirft es beim Laden einen Fehler, springt `js/basic.js` ein (einfache Bots, Figuren, Waffe, Sound, Menü). `js/main.js` lädt
  `modules/<name>/index.js` und bei den Waffen zusätzlich `modules/weapons/logic.js`.
- Reine Helfer (`clamp`, `damp`, `rand`, `lin`, ...) liegen in `js/math.js`. Logik importiert nur von dort, nie `js/lib.js` (lädt three vom CDN).

## Dateien in `js/`
| Datei | Aufgabe |
|---|---|
| `main.js` | Einstieg: lädt Module und Karten (`MAPS`), baut die Runde, treibt die Bildschleife, stellt `HOPS` bereit |
| `game.js` | Regeln: Kämpfer, Schaden, Tod, Punkte, Respawn, Rundenzeit, Parcours. Ohne DOM und three |
| `move.js`, `world.js`, `hit.js` | Movement, Kollision, Treffer. Ohne DOM und three |
| `flow.js`, `modes.js`, `deeds.js` | Schwung, Spielarten, Stempelkarte. Ohne DOM und three |
| `bus.js`, `math.js`, `lib.js` | Ereignisse, kleine Helfer, three vom CDN samt den Helfern (nur für Bild-Code) |
| `steady.js` | Muss der erste Import sein, auch in Workern, die Karten bauen. Rechnet `sin`, `cos`, `tan`, `atan`, `atan2` und `hypot` in jedem Browser wie Node. Ohne die Datei weichen sie in der letzten Stelle ab, und dann passen gebackenes Licht, Wegenetze der Bots und die Prüfsumme im Duell nicht zur Karte |
| `input.js`, `view.js` | Tastatur und Maus (`KEYS` = Vorgabe der Tasten), Kameragefühl |
| `stage.js`, `scenery.js`, `shadow.js`, `warm.js` | Renderer, Schatten, Shader vorab und Qualität. Material der Karte, Schilder, Himmel, Meer, Skyline |
| `meshgen.js`, `light.js` | Netz aus den Kartenkörpern, Lichtfarben. Beide braucht auch `tools/bake.mjs`, deshalb ohne DOM und three |
| `mapkit.js` | Baukasten für Karten |
| `map.js`, `bake.js` | Karte Kranplatz und ihr Licht. Die Einrichtung steht in `hafen-kai.js` (Wasserkante, Schiff, Schute), `hafen-halle.js` (Halle, Kran, Platz) und `hafen-lager.js` (Container, Baubüro, Sandberg) |
| `school.js`, `school.bake.js`, `school.ghost.js` | Übungskarte Fahrschule, ihr Licht und die Vorführung des Fahrlehrers |
| `pad.js`, `pad-aim.js` | Controller: Belegung und Knopfnamen, Sticks, Vibration, Zielhilfe |
| `coach.js`, `tips.js`, `strafe.js` | Fahrlehrer mit Tafel und Führerschein, Tipps fürs Movement, Strafe-Hilfe |
| `ghost.js`, `show.js` | Geist im Parcours, „Kill der Runde“ und Siegerehrung |
| `admin.js`, `desk.js` | Admin-Panel: Regeln, die sich mitten in der Runde verstellen lassen, und was die Tafel gegen Bots selbst macht |
| `chef.js` | Schlüssel fürs Admin-Panel: Nur wer ihn hat, bekommt es. Im Code steht nur der öffentliche Teil |
| `duell.js` | Deine Bestzeit als Datei für Freunde, die dann gegen deinen Geist laufen |
| `night.js`, `night.bake.js` | „Kranplatz bei Nacht“: dieselben Körper wie `map.js`, eigenes Licht. Wer `map.js` ändert, rechnet beide neu |
| `tour.js`, `tour-*.js` | Tagestour: jeden Tag ein erzeugter Parcours samt Licht, Vorläufer und Lieferschein. `node tools/tour.mjs` baut Tage zur Probe, `?tag=2026-12-31` öffnet einen bestimmten |
| `clip.js` | „Clip speichern“ auf der Endtafel: nimmt den Kill der Runde als Video auf. Ton über `sound.mix` |
| `radar.js`, `life.js`, `parcel.js`, `potato.js`, `fx.js` | Blitzer, Möwen, Bild von Eilpaket und heißer Kartoffel, Effekte rund ums Movement |
| `basic.js` | Ersatzteile, falls ein Modul fehlt |
| `vendor/three.module.min.js` | Kopie von three, falls beide CDNs ausfallen, und für die Werkzeuge mit Browser |

`bake.js`, `school.bake.js` und `school.ghost.js` schreiben die Werkzeuge, bitte nicht von Hand ändern. Das CSS für Tafel, Führerschein, Blitzerfoto, Tipps und Strafe-Hilfe steht in `index.html`.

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
`jump`, `perfect` (v = Kette), `land` (v = Aufprall in m/s), `slide` (v = Zusatztempo in m/s), `walljump` (v = Wandnormale), `skim` (Aufsetzer auf dem Wasser, v = Kette, 0 = nicht perfekt), `wallrun` (v = Seite, 1 = Wand ist links),
`wallrunEnd`, `hook` (v = Ankerpunkt), `unhook`, `hookMiss`, `hookNo` (lädt noch oder ist gesperrt), `mantle` (v = Höhe in m), `surf` (v = Normale der Schräge), `surfEnd` (v = Dauer in s).
Dazu meldet `js/game.js` noch `pad` (v = 0 Sprungplatte aus `pads`, 1 = Schubfläche aus `boosts`).

So wird man schnell: Leertaste höchstens 0,07 s neben der Landung = perfekter Hop. In der Luft nur A **oder** D und die Maus in dieselbe
Richtung ziehen (60 bis 170 Grad/s) = Air-Strafe. Nur W in der Luft: Flugbahn folgt dem Blick ohne Tempogewinn. Slide beim Landen gibt Schub
(höchstens einmal pro Sekunde), bergab noch mehr. Walljump bis 0,18 s nach dem Aufprall gibt das alte Tempo zurück.

Surfen wie in CS: Jede Fläche zwischen 45 und 72 Grad trägt dich, solange du A **oder** D zu ihr hin hältst und an ihr entlang schaust.
Blick 9 bis 15 Grad weg davon = runter und schneller, zu ihr hin = hoch und langsamer, frische Leertaste = Absprung. `s.surf` ist die Zeit an der
Schräge in Sekunden (0 = nein), `s.surfX/Y/Z` ihre Normale. Für Karten: 48 bis 56 Grad surfen sich am besten, Ankommen mit mindestens 12 m/s,
lange Rampen aus einem Stück bauen (`X('z', z0, z1, [[x - 7, y], [x + 7, y], [x, y + 8.96]])` sind 52 Grad). Vorbild: die Schute in `js/map.js`.

**Strafe-Hilfe** (`js/strafe.js`, Option `settings.strafe`): Balken unter dem Fadenkreuz. `strafeAt(s, inp)` sagt vor einem Tick, wie viel Tempo der gerade bringt und wie viel möglich wäre,
`createMeter()` macht daraus eine Note je Sprung. Beides ist reine Rechnung und wird in `test/strafe.test.mjs` gegen die echte Physik geprüft.
An Stationen mit `strafe: true` ist der Balken auch ohne die Option da, solange der Fahrlehrer sich zeigt (siehe Übungskarten).

## Controller: `js/pad.js`, `js/pad-aim.js`

Xbox, PlayStation und alles andere, was der Browser als `standard` meldet. `createPad()` liest ihn am Anfang von `advance(dt)` (`HOPS.pad.tick(dt)`), beim Laden in einer eigenen kleinen Schleife, damit das Menü schon geht.
- **Knöpfe** werden zu Tasten `Pad0`, `Pad1` ... und gehen durch dieselbe Tabelle wie Tastatur und Maus. Vorgabe ist `PAD_KEYS`, umgelegt wird in den Optionen (`settings.padKeys`, je Aktion höchstens zwei). Auch die Pause (`pause`), nur leer werden darf sie nicht. Fest bleiben die Sticks und die Bedienung im Menü (`NAV`). Danach weiß das Spiel nicht mehr, woher sie kamen. Der allererste Druck weckt den Controller nur.
- **Maus in Safari:** `movementX` ist dort nur das letzte Teil der Bewegung seit dem letzten Bild. `js/input.js` zählt deshalb `getCoalescedEvents()` zusammen (Safari ab 18.2). Gemessen mit WebKitGTK 2.52: vorher 6 bis 9 % der Drehung, danach 100 %.
- **Hängende Sticks:** Ein Stick zählt erst, wenn er seit dem Anstecken einmal losgelassen war.
- **Linker Stick** wird in `input.take()` zu `f` und `r`: am Boden stufenlos, in der Luft wie Tasten (`steer`), weil `js/move.js` dort W, W+D und nur D unterscheidet. **Rechter Stick** dreht `input.yaw` und `input.pitch` wie die Maus.
- **Neu belegen:** Solange `PAD.grab` eine Funktion ist, bekommt sie den nächsten Knopf und das Menü hört weg. Gelesen werden alle Knöpfe, die der Browser meldet. Die Paddles vom DualSense Edge gehören nicht dazu: Chrome und Firefox melden 18 Knöpfe ohne sie, ein Paddle kommt als der Knopf an, den das Profil im Controller ihm gibt.
- **Mausfang:** Mit dem Controller spielt man ohne (`input.free`), ein Klick oder eine Spieltaste mitten in der Runde holt die Maus dazu, umsehen kann sie sich schon davor. Messen: `node test/maus-pad.mjs`. Chrome, Edge und Firefox ab 155 zählen einen Knopf laut ihren Quellen wie einen Klick, Ton und Vollbild sollten dort also gehen. Safari nicht. Mit einem echten Controller ist das noch nicht ausprobiert.
- **Nach dem Abpfiff** zählt ein Stick im Menü erst, wenn er einmal los war. Sonst rutscht, wer noch läuft, auf der Endtafel von „Nochmal“ auf „Menü“.
- **`PAD.on`** = zuletzt kam etwas vom Controller. Danach richten sich Knopfnamen, Zielhilfe und Vibration, jeder Wechsel kommt als Ereignis `device` `{ pad, there, kind }`. Eine Taste, ein Klick oder eine deutliche Mausbewegung schaltet zurück.
- **Zielhilfe** (`createAssist`): Bremst den Blick an einem sichtbaren Gegner auf gut die Hälfte und geht ein Stück mit ihm mit, solange ein Stick bewegt wird. Springt nie auf ein Ziel. Für Maus und Tastatur ist sie immer aus.
- **Menü:** `ui.nav(was)` und `ui.scroll(px)`, siehe `modules/ui/README.md`. Einstellungen: `padSens`, `padScope` (Faktor im Zielfernrohr, für die Maus `scopeSens`), `padAim`, `padRumble`, `padDead`, `padInvert`, `padKeys`.
- Tests: `node test/pad.test.mjs` (ohne Browser), `node test/pad.mjs menue` und `node test/pad.mjs hand` (ganzes Spiel mit nachgemachtem Controller, je rund 80 s).

## Schwung: `js/flow.js`

Wer Tricks aneinanderreiht und schnell bleibt, füllt `f.flow.v` (0 bis 1). Daraus wird die Stufe `f.flow.level` (0 bis 4), Namen und Faktoren stehen
in `LEVELS`: Läuft ×1,25, Läuft gut ×1,5, Läuft bei dir ×2, Hopfenrausch ×3. Der Faktor gilt für die Punkte pro Kill und steht als `mult` im Ereignis `kill`.
Derselbe Trick mehrmals hintereinander bringt immer weniger, Abwechslung lohnt sich. Stehen kostet am meisten, Tod setzt auf 0. Reine Rechnung ohne Grafik,
also auch für den Server geeignet. Farbe in Effekten und HUD ist Gold (`0xffc02e`), Neongelb bleibt für perfekte Hops. Ein Kill an jemandem ab Stufe 3 bringt den Tag `joy`.
Neue Tricks bekommen einen Wert in `GAIN`, Test: `node test/flow.test.mjs`.

## Spielarten: `js/modes.js`
`MODES` = `ffa` Frei für alle, `leiter` Waffenleiter, `paket` Eilpaket, `lotse` Nur Sniper (`f.exact`: trifft auch aus der Hüfte genau), `kartoffel` Heiße Kartoffel, `sonder` Sonderschicht, `scheiben` Scheibenjagd. Starten: `ui.onPlay({ rules: 'paket', ... })`, im Test `HOPS.play({ rules: 'paket' })`.
Reine Regeln, laufen in `createGame({ ..., rules })` mit und damit auch auf dem Server. In Parcours-Maps gilt immer `ffa`. Test: `node test/modes.test.mjs`.
- `f.exact` = das Scharfschützengewehr trifft auch aus der Hüfte genau (nur in `lotse`). Setzt jede Seite selbst in `join`, online geht dafür nichts über die Leitung.
- `f.allow` = erlaubte Waffen als Liste von Slots (`null` = alle). Der Hauptcode filtert `inp.slot` selbst, HUD und Bots sollen sich danach richten. Auf Übungskarten setzt `js/game.js` die Liste je Station.
- `f.errand` = `{ x, y, z, must }` oder `null`: dorthin soll ein Bot laufen. `must: true` heißt, das geht vor Kämpfen (er trägt das Paket zum Ring), sonst ist es ein Vorschlag.
- `ui.update(dt, d)` bekommt `d.rules` und `d.goal` = `{ title, text, left? /* s */, part? /* 0..1 */, at? /* {x,y,z} in der Welt */, hot? }` oder `null` für die Zeile unter der Uhr und die Zielmarke.
- Waffenleiter: `f.step` 0 bis 4, Punkte füllen die Stufen (je 800, auf Chillig 500), Reihenfolge in `LADDER.steps`. Eilpaket: `G.mode.parcel` (`state: 'wait' | 'free' | 'held'`, Ort, `by`, `left`), `G.mode.goal` (Ring). Wer allein auf Chillig spielt, bekommt es öfter in seiner Nähe (`PARCEL.near`).
- Heiße Kartoffel: Alle haben nur die Zange, und die tut nicht weh. Wer die Kartoffel hat, gibt sie mit Zange oder Rempler weiter, sonst geht sie nach 14 bis 22 s hoch. Bekommt sie jemand mit weniger als 2 s Rest, brennt sie noch 3 s, aber nur einmal (`POTATO.late`, `POTATO.spare`). `G.mode.potatoes` = Liste aus `{ by, from, left, total, x,y,z }` (ab sieben Kämpfern zwei), alle Werte in `POTATO`.
  Ereignis `potato` = `{ what: 'get' | 'pass' | 'tick' | 'boom', from, to, x,y,z, left /* 0..1 */ }`. Beim Knall kommen dazu die normalen `boom` und `kill` (`slot: 3`). Der Träger bekommt sein Opfer als `errand` mit `must: true`, alle anderen einen Startpunkt weg vom Träger.
- Sonderschicht (`js/sonder.js`): Jede Runde gilt eine andere Regel, jede achte Runde zwei. `G.twist` = alles, was gerade gilt (`ids, name, text, head, size, push, hook, self, single, allow, thirst, damage(k, f, dmg), stamps`), dasselbe Objekt hängt als `f.twist` an jedem Kämpfer. Kennungen: `tempo, dick, glas, haken, flipper, raketen, durst, zwerge`. Zum Testen: `HOPS.G.mode.apply(['dick'])`. `head` und `size` rechnen `js/hit.js` und `modules/characters/rig.js` gleich. Bei `stamps: false` gibt es keine Stempel. Test: `node test/sonder.test.mjs`.
- Admin-Panel (`js/admin.js`, Tafel in `modules/ui/admin.js`, Taste P oder Fach „Admin“ in der Pause): `G.law.set({ pace: 1.4 })` gilt sofort, `null` stellt alles zurück. Was es gibt, steht in `KNOBS`. Tempo, Schwerkraft und Sprung hängen als Faktoren `pace`, `pull`, `leap` an der `World` (Vorgabe 1, dann rechnet `js/move.js` genau wie ohne Panel), nicht an `M`, weil auf einem Server mehrere Räume laufen. Köpfe, Größe und Schaden laufen über `f.twist` (`G.law.twist` legt sich über die Sonderschicht). `f.god` = unverwundbar. Solange etwas verstellt ist, gibt es keine Stempel. Gegen Bots führt `js/desk.js` die Befehle aus, online das Match (`modules/net/server/admin.js`). Auf Strecken, bei Scheiben und im Duell gibt es kein Panel. Test: `node test/admin.test.mjs`. Das Panel bekommt nur, wer den geheimen Schlüssel hat (`js/chef.js`): einmal `#admin=<Schlüssel>` an die Adresse, danach merkt es sich der Browser, `#admin=aus` nimmt ihn weg. Der private Schlüssel darf nie in Code, Repo oder Paket. Test: `node test/chef.test.mjs`.
- Scheibenjagd (`js/scheiben.js`, Bild `js/scheiben-bild.js`): `solo: true`, also ohne Bots und ohne Rundenuhr. 20 Scheiben der Reihe nach, die Uhr startet mit dem ersten Schritt. Die Plätze sucht `findDiscs(map, world)` selbst aus dem Wegenetz der Bots, auf jeder Kampfkarte immer dieselben. Eine Karte darf sie als `map.discs` mitbringen. Zustand in `G.mode.discs`, Bestzeit unter `hops-scheiben:<Karte>`.
  Ereignis `target` = `{ what: 'hit' | 'next' | 'done', n, of, x,y,z, bull, air }`, bei `done` dazu `time, medal, record`. Test: `node test/scheiben.test.mjs`.

## Silvester: `js/silvester.js`
Karten mit `silvester: { sign, from, to, far, y }` (Blickrichtung der Zahlen, Bogen und Abstand des Feuerwerks) bekommen vom 31.12., 17 Uhr, bis zum 1.1., 23 Uhr, Feuerwerk am Himmel, um Mitternacht einen Countdown und die Jahreszahl. Es zählt die Uhr des Rechners, zum Ausprobieren `?map=nacht&jetzt=2026-12-31T23:59:30`.
**Neujahrsgruß:** Auf allen anderen Karten sagt `js/main.js` einmal im Jahr „Frohes neues Jahr!“, zweieinhalb Sekunden nach dem ersten Start am 1. Januar oder um Mitternacht mitten in der Runde (gemerkt in `hops.gruss`). Beim ersten Start an Silvester wird die Nachtkarte vorgewählt, die Karte von vorher steht so lange in `hops.vorher` und kommt danach zurück.
**Neujahrslauf:** Am 1. Januar heißt die Tagestour so, und eine Karte mit `salute: 2027` lässt im Ziel sechs Sekunden lang Raketen steigen. Körper, Platten und Checkpoints bleiben, wie das Datum sie würfelt.
Ereignisse: `sky` = `{ x,y,z, big, n, wait, form }` je Knall (`wait` = Sekunden, bis der Schall da ist), `year` = `{ left: 10..0 }`. Test: `node test/silvester.test.mjs`.

## Stempelkarte: `js/deeds.js`
39 Kunststücke zum Sammeln (`DEEDS`: `{ id, group: 'Movement' | 'Kills' | 'Spielarten' | 'Parcours' | 'Unterwegs' | 'Runden', name, text, need, unit? }`), gespeichert unter `hops-stempel`.
`createDeeds({ bus, store, info, skip })` hört auf die Ereignisse und zählt nur dich. `deeds.list`, `value(id)` = Fortschritt bis `need`, `done(id)`, `count`, `fresh` (Ids aller Stempel,
die seit dem Laden der Seite dazukamen), `reset()`. Neues Kunststück: Zeile in `DEEDS` mit einem Zähler (`move`, `tick`, `flow`, `kill`, `lost`, `parcel`, `course`, `bird` oder `end`), dazu ein Fall in `test/deeds.test.mjs`. `skip` blendet Gruppen aus, solange es keine passende Karte gibt.

## Kollision: `js/world.js`
Nur konvexe Körper (`makeBrush(verts, faces, props)`), beliebig gedreht, dazu Keile, Vielecke, Kegel. Keine losen Dreiecke. 600 Körper sind kein Problem (BVH).
```js
world = new World(map.solids, map.water?.y)   // zweite Zahl: Wasserhöhe, darüber flitscht man wie ein Stein
world.ray(ox,oy,oz, dx,dy,dz, max, walls)  // d normiert -> { t: Meter oder Infinity, nx,ny,nz, brush }. Randwände (brush.sky) halten nur Spieler auf, mit walls = true auch den Strahl
world.box(x,y,z, dx,dy,dz, r, h)    // Spielerbox schieben -> { t: 0..1, nx,ny,nz, brush }
world.solid(x,y,z, r, h)            // steckt die Box irgendwo drin?
world.sees(ax,ay,az, bx,by,bz, walls)  // freie Sicht? walls wie oben: Wer wissen will, wie viel Platz ist, braucht true. Wer schießt oder schaut, nicht
```
Achtung: `ray` und `box` geben immer **dasselbe** Objekt zurück, Werte also sofort auslesen. `brush.foot` ist der Untergrund für Sounds und
Einschläge: `stone`, `metal`, `wood`, `sand`. Wallrun und Haken gehen an jeder Fläche (Wände mit |ny| < 0,3).
Ein Körper mit `air: true` hält nur Strahlen auf: `ray` trifft ihn, also auch `sees`, `trace`, Haken, Kugeln, Raketen und der Blick der Bots. `box` und `solid` lassen Spieler durch.
Gedacht ist das für Hakenziele, durch die man hindurchfliegt, zum Beispiel die rote Boje in `js/school.js`.

## Treffer: `js/hit.js`
`trace(world, fighters, shooterId, ox,oy,oz, dx,dy,dz, max, grow)` -> `{ t, x,y,z, nx,ny,nz, fighter, head, brush, foot }`, `hitFighter`, `headOf`.
Kopf = Kugel, Körper = runder Pfosten, im Slide dazu die Beine = Kapsel dorthin, wo er hinrutscht. Die Maße stehen in `HIT`, Test: `node test/hit.test.mjs`.
`settle(s, dt, world, look)` läuft in jedem Tick nach `step` und schreibt die weichen Werte in den Zustand, mit denen Trefferzone **und** Figur stehen:
`s.duck`, `s.slip` (geduckt, Slide, 0 bis 1 in 0,1 s) und `s.sag` (so viele Meter steht der Körper auf Schrägen tiefer als die Kollisionsbox).
Wer auf den Kopf zielt, nimmt `headOf(f)`, nicht `s.y + M.eye`. `look: true` für Kämpfer ohne `step` (Netz), dann wird die Neigung an der Karte nachgesehen.

## Kämpfer
```js
f = { id, name, kind: 'me' | 'bot' | 'net', skin, s: state, yaw, pitch, hp /* 0..100 */, alive,
      slot, ads /* 0..1 */, w /* gehört dem Waffenmodul */, score, kills, deaths, streak, protect /* Spawnschutz bis */,
      view: { x,y,z, h, eye, vx,vy,vz } }   // für Bilder: zwischen zwei Ticks geglättet
```
`fighters` ist ein Array. Schaden, Tod, Punkte und Respawn macht nur der Hauptcode (`js/game.js`). Ein Kill heilt 30 Leben
und lädt den Greifhaken sofort (`s.hookReady`), damit der Schwung weitergeht. Der Online-Server macht es bitte genauso.
Auf Parcourskarten hast du (`kind: 'me'`) dazu `f.course = { n /* erreichte Checkpoints */, t0 /* G.time beim Start, null = die Uhr steht */, best /* s oder null */, home /* noch in der Startzone */, at /* Zone, in der du nach einem Sturz stehst */, locked /* Haken gesperrt, nur auf Übungskarten */ }`.

## Ereignisse: `bus.on(type, fn)`, `bus.emit(type, data)`, nur reines JSON
`bus.on` gibt eine Funktion zum Abmelden zurück. `bus.on('*', (data, type) => ...)` hört alles.

| Typ | Daten |
|---|---|
| `move` | `{ id, what, v, x,y,z, foot, speed }`, `what` und `v` stehen unter Movement |
| `hop` | `{ id, gain, speed, sync, chain }` nach jedem Hop: Tempogewinn in m/s, Anteil der Flugzeit mit Gewinn (0..1). Dazu `f.stats = { hops, chain, walls, skims, air, surf /* längster Surf in s */, flow /* höchste Schwung-Stufe 0..4 */ }`, Bestwerte der Runde |
| `shot` | `{ id, slot, ox,oy,oz, rays: [{ x,y,z, nx,ny,nz, foot /* 'body' = Treffer, 'water' = Wasser, null = Himmel */ }] }`. Rakete: `rays: []`, dazu `n, dx,dy,dz, v, life`, sie fliegt, bis `boom` mit derselben Nummer `n` kommt |
| `swing` | `{ id, slot, t }`, der Nahkampf holt aus. Trifft er etwas, folgt ein `shot` mit einem Strahl |
| `hit` | `{ from, to, dmg, head, slot, x,y,z, dx,dy,dz /* wohin der Treffer drückt, Länge 1 */, dist, tags /* noscope, longshot, airshot, direct, backstab, self */ }`, eins pro Gegner und Schuss (kommt aus der Waffenlogik, Hauptcode zieht hp ab). Auf Startschutz gibt es keinen Treffer |
| `sticker` | `{ id, motif /* Kennung aus js/sticker-art.js */, x,y,z, nx,ny,nz /* Wand */, a /* Drehung */ }`, jemand hat einen Aufkleber geklebt. Gezeichnet wird nur, was über den Bus kommt |
| `boom` | `{ id, slot, n /* Nummer der Rakete */, x,y,z, r, nx,ny,nz, foot }` |
| `reload`, `switch`, `dry` | `{ id, slot, t /* Dauer in s, bei dry 0 */ }`, bei `reload` dazu `part`: `'mag'`, bei der Schrotflinte `'open'`, `'shell'` (je Patrone) und `'close'` |
| `hurt` | `{ from, to, dmg, hp /* danach */, x,y,z }` |
| `kill` | `{ from /* null = Unfall */, to, slot /* -1 = ins Wasser gefallen */, head, tags /* Schlüssel aus TAGS in js/game.js */, points /* schon mit mult gerechnet */, mult /* Schwung: 1 bis 3 */, streak, x,y,z, vx,vy,vz, dx,dy,dz /* Trefferrichtung, bisher immer 0, weil hit keine mitbringt */ }`. Bei `slot: -1` ist `from`, wer `to` zuletzt getroffen hat, wenn das höchstens 5 s her ist |
| `flow` | `{ id, level /* 0..4 */, up }`, wenn sich die Schwung-Stufe eines Kämpfers ändert |
| `push` | `{ from, to, x,y,z }`, Stoß auf andere in m/s (kommt aus der Waffenlogik, `js/game.js` führt ihn aus) |
| `spawn` | `{ id, x,y,z }`, im Parcours auch nach jedem Sturz |
| `splash` | `{ id /* null = das Eilpaket */, x,y,z }` (ins Wasser gefallen) |
| `course` | `{ what: 'start' \| 'checkpoint' \| 'slow' \| 'finish' \| 'through' \| 'fall' \| 'restart', n /* erreichte Checkpoints */, of, time /* s seit dem Start */, best /* s oder null */, delta, record, v, min }`, nur im Parcours und nur für dich. `delta` (bei `checkpoint` und `finish`) = Vorsprung (minus) oder Rückstand auf die Bestzeit in s, ohne Bestzeit `null`. An Checkpoints zählt dafür die Bestzeit vom Beginn der Runde. `record` gibt es nur bei `finish`, `v` und `min` (m/s) nur bei `slow`: zu langsam durch einen Checkpoint mit Mindesttempo, direkt danach kommt `fall`. `through` kommt statt `finish`, wenn du unterwegs eine Station ausgelassen hast: Der Lauf zählt nicht |
| `radar` | `{ id, v, limit, x,y,z }`, jemand wurde geblitzt, auch Bots. `v` und `limit` in m/s, `x,y,z` = Linse des Blitzers |
| `call` | `{ to, big, mid, small, sec /* optional: so lange steht sie */, tone /* '' \| 'vor' \| 'nach' */ }`, Ansage der Spielart oder des Fahrlehrers: mit `to` groß in der Mitte und nur für diesen Kämpfer, mit `to: null` eine kurze Zeile für alle (nur `big`) |
| `ladder` | `{ id, step /* 1..5 */, of, slot, up }`, neue Stufe in der Waffenleiter |
| `parcel` | `{ what: 'drop' \| 'land' \| 'grab' \| 'tick' \| 'lose' \| 'deliver' \| 'burst' \| 'wet' \| 'gone', id /* wer */, x,y,z, left /* s */, points?, mult?, took? }`, `tick` kommt immer schneller, je weniger Zeit bleibt |
| `deed` | `{ id, name, text, n, of }`, wenn du ein Kunststück der Stempelkarte geschafft hast |
| `bird` | `{ what: 'flee' \| 'hit' \| 'drop' \| 'splat' \| 'miss', x,y,z, id? }`, Möwen aus `js/life.js`: fliegt auf, getroffen (lässt Federn, wird sauer), lässt etwas fallen, trifft dich, daneben |
| `match` | `{ phase: 'play' \| 'end', left }`, im Parcours ist `left` 0 und die Runde endet nie |
| `ui` | `{ what: 'hover' \| 'click' \| 'back' \| 'start' \| 'count' \| 'stamp' }`, das Menü bittet um einen Ton |
| `net` | `{ state: 'off' \| 'connecting' \| 'online' \| 'lost', room?, link?, ping?, error? }`, Stand der Verbindung. Das Menü hört zu, melden soll es das Netzmodul |
| `rename` | `{ id, name, was }`, jemand heißt jetzt anders, `f.name` stimmt dann schon |
| `votes` | `{ maps, modes, map: { bahnhof: [ids] }, rules: { leiter: [ids] }, voters, left, next /* null \| { map, rules } */ }`, Abstimmung über die nächste Runde, nur online im eigenen Raum: der ganze Stand gleich nach `match` mit `phase: 'end'`, dann bei jeder Änderung. `left` zählt ihr selbst herunter. Steht `next` drin, ist entschieden |
| `next` | `{ map, rules }`, online zieht der ganze Raum um, meistens nach der Abstimmung, aber auch mitten in der Runde. `js/main.js` lädt dann die Karte und steigt neu ein. Bis dahin steht das alte Bild da |

**Wiederholungen** (`js/show.js`): Nach der Runde läuft der „Kill der Runde“. Dafür gehen die aufgenommenen Ereignisse noch einmal über den Bus,
mit `replay: true` und Ids, die mit `'r:'` anfangen (auch deine: `'r:me'`). Bilder, Effekte und Töne dürfen darauf ganz normal reagieren,
Killfeed, Punkte, Statistik und Netz müssen sie ignorieren. Bei der Siegerehrung kommen so auch `boom` hoch am Himmel (`slot: 3, foot: null`) als Feuerwerk.

## Ablauf pro Bild (`advance(dt)` in `js/main.js`)
1. Die Maus geht sofort auf `input.yaw/pitch` und damit auf die Kamera. `me.yaw/pitch` folgt mit den Ticks, eine Drehung verteilt sich auf alle Ticks des Bildes.
2. So viele Ticks wie nötig (128 pro Sekunde, höchstens 16 pro Bild): `bots.update(dt, fighters, time)` -> `G.tick(dt, inputs)`, darin je Kämpfer `step()`, Sprungplatten, Parcoursregeln und `logic.tick()`,
   zum Schluss die Spielart. In der Pause gibt es keine Ticks, online laufen sie weiter.
3. `view` glätten, Kamera, Fahrlehrer und Geist, `characters.update`, `weapons.update`, `fx`, Möwen, Paket, Stempel, Tipps, Strafe-Hilfe, Sound, `ui.update`, Blitzer.
4. `stage.render(dt)`, danach `weapons.render(renderer)` für die Waffe in der Hand.

## Ablauf beim Laden (`js/main.js`)
Das Menü steht zuerst (`performance.mark('menue')`), es braucht weder Karte noch Modelle. Dahinter entstehen Waffen, Karte, Wegenetz und Figuren in Stücken, dazwischen darf der
Browser zeichnen und Klicks annehmen (`await air()`). `HOPS` gibt es erst, wenn alles steht. Wer vorher auf „Spielen“ klickt, landet im Spiel, sobald die Karte da ist: `play()` wartet
auf `first`. **weapons** darf seine Modelle dafür mit `prepare(air)` vorab in Stücken bauen, ohne das entstehen sie am Stück.

## Shader vorab: `js/warm.js`
three übersetzt einen Shader erst, wenn sein Netz zum ersten Mal gezeichnet wird, und so lange steht das Spiel (Windows: 20 bis einige 100 ms je Shader).
Deshalb bestellt `stage.warm.start()` beim Laden und nach jedem Kartenwechsel alle auf einmal, und `await stage.warm.ready()` wartet auf sie, ohne die Seite anzuhalten.
Dafür muss alles, was je zu sehen ist, beim Laden schon in der Szene liegen, gern mit `visible = false` oder `count = 0`. Fünf Dinge erzwingen sonst neue Shader mitten im Spiel:
- **Lampen** nie dazutun, entfernen oder unsichtbar schalten, sondern `intensity = 0`. Ihre Anzahl steckt in jedem beleuchteten Shader.
- **Farben und Zahlen** als Uniform übergeben, nicht in den Shadertext schreiben. Jeder andere Text ist ein neuer Shader.
- Beim Kartenwechsel nicht das letzte Material einer Sorte wegwerfen (`dispose`): Damit verschwindet auch der Shader. Überzählige räumt `stage.setMap` selbst weg.
- `material.needsUpdate = true` und Schalter wie `flatShading`, `side`, `vertexColors` nach dem Laden nicht mehr anfassen.
- **Eigene Szene** (wie die Waffe in der Hand): `warm(renderer, all, probe)` anbieten und darin `all(szene, () => renderer.render(szene, kamera))` rufen. Bei `probe` wird nur bestellt, nicht gezeichnet.

Durchsichtige Materialien mit `side: DoubleSide` brauchen `forceSinglePass: true`. Sonst malt three sie in jedem Bild zweimal, mit zwei Shadern.

Test: `node tools/shaders.mjs` (unter einer Minute) spielt alles einmal durch, auch jede Karte, und nennt jeden Shader, der erst mitten im Zeichnen entsteht.

**Schatten** (`js/shadow.js`): Die Karte wird nur einmal in ihre eigene Schattenkarte gemalt, Figuren und alles Bewegliche in jedem Bild in eine zweite. Beim Laden prüft das Spiel, ob die Grafikkarte beide richtig abfragt und alle Shader übersetzt.
Wenn nicht, steht `sun.castShadow` auf `false`, das Spiel läuft ohne Schatten weiter, und in der Konsole steht „Schatten aus“ mit dem Grund.

## Was ich von jedem Modul erwarte
Waffenbild, Sound und Figuren bekommen bei jeder neuen Karte `setWorld({ world, map })`, wenn sie die Funktion haben.
- **weapons** (`modules/weapons/index.js`): `logic.js` ohne DOM: `WEAPONS` (5 Stück: Sturmgewehr, Shotgun, Sniper, Raketenwerfer, Nahkampf),
  `newWeapons()` -> `f.w`, `refill(f)` beim Respawn, `tick(f, inp, dt, { world, fighters, emit, rng, time })`, `hudInfo(f, time)` fürs HUD. Schaden nicht selbst abziehen, sondern `emit('hit', ...)`. Rückstoß auf den
  Körper mit `push(f.s, ...)` (Shotgun und Rakete sollen als Movement taugen, etwa 6 und 13 m/s). Dazu
  `createWeaponView({ THREE, scene, camera, bus, me })` mit `update(dt, me, fighters)`, `render(renderer)`, `viewKick {pitch,yaw}`, `scope` 0..1, `zoom` (1 = normal, kleiner = näher dran), `warm(renderer, all, probe)` (siehe „Shader vorab“),
  und `createSound({ bus, me })` mit `unlock()`, `listener(x,y,z,yaw)`, `setVolume(v)`, `update(dt, me, fighters)`, `loops({ speed, sliding, wallrun, hook, ground })`. `me` ist beim Anlegen eine Funktion, die dich oder `null` liefert.
  Für die Figuren: `worldModel(slot)`.
- **bots**: `createBots({ map, world, rng, bus, weapons, difficulty })`: `add({ name, difficulty })` -> `{ id, name }`, `fill(n)`, `remove(id)`, `update(dt, fighters, time)` -> `Map<id, inp>` (Format oben),
  `listen(bus)` für alles, was sie hören und abkriegen (`onSound`, `onDamage`), `DIFFICULTIES` für die Auswahl im Menü.
- **characters**: `createCharacters({ THREE, scene, bus, worldModel })`: `update(dt, fighters, myId, camera)` legt an, animiert und entfernt selbst, `die(id, { dx,dy,dz, head })`, `SKINS`.
  Bitte Instancing nutzen, 8 bis 16 Figuren dürfen kaum Draw Calls kosten. Gegner müssen vor bunten Containern sofort auffallen (Warnwesten, Helme).
- **ui**: `createUI({ root, bus, settings, maps, weapons, skins, levels, modes, deeds, features })`: `update(dt, { me, map, fighters, match, speed, topSpeed, camera, time, w, respawn, hud, input, rules, goal })`,
  `show('menu' | 'game' | 'replay' | 'end' | 'pause')`, `error(text)`, `free` = `{ x, y, w, h }` in Pixeln (die Fläche, die Menü oder Endtafel frei lassen, dorthin rückt die Kamera ihr Motiv),
  Callbacks `onPlay(opts)`, `onSettings(settings, key)` (bei `'name'` mitten im Spiel bekommt der Kämpfer den neuen Namen gleich), `onResume`, `onLeave`, `onRespawn`, `onVote({ map, rules })`,
  dazu ruft ihr `ui.onFullscreen()` für einen Vollbild-Knopf auf (Taste F geht auch, im Vollbild sind Esc und Strg+W abgefangen). Einzelheiten stehen in `modules/ui/README.md`.
  Bei `'replay'` bitte alles ausblenden, Titel und Text macht `js/show.js`. Bei `'end'` steht die Siegerehrung in der rechten Bildhälfte, die Endtafel gehört nach links.
  Tempo in km/h anzeigen. Einstellungen: Maus-Empfindlichkeit wie in CS (0,022 Grad pro Punkt), Sichtfeld, Lautstärke, Grafik, Bots und Schwierigkeit.
  Für Musik ist `settings.music` da (0 bis 1, Vorgabe 0,5, 0 = aus). Der Regler erscheint in den Optionen, sobald `js/main.js` `features.music` mitgibt.
- **net**: `createNet({ bus, settings })` mit `await join({ name, skin, room })` -> `{ map }`, `game({ map, world, weapons })` -> dasselbe wie `createGame()` samt `online: true`, `rename(name)`, `vote({ map, rules })`, `leave()`, `at` = `{ map, rules }`, was im Raum gerade läuft. Aufbau und Regeln: `modules/net/README.md` und `DESIGN.md`.
  Die Adresse des Servers steht in `globalThis.HOPS_SERVER`. Ohne sie meldet das Modul `off`, und im Menü taucht online gar nicht auf. Zweiter Weg ohne Server: `globalThis.HOPS_DIRECT = true` verbindet die Browser direkt, Einzelheiten in `modules/net/README.md`. Neue Spielarten, die online nicht gehen, bekommen in `js/modes.js` `online: false`. Zum Ausprobieren: `node modules/net/server/node.mjs 8080`. Der Server gehört nie mit in den Link.
- **music** (`modules/music/index.js`): `createMusic({ sound, bus, settings, G })` mit `update(dt, d)`, `setScene('menu' | 'match' | 'pause' | 'replay' | 'podium')`, `dispose()`.
- **maps** (`modules/maps/index.js`): `MAPS`, siehe nächster Abschnitt.

## Karten eintragen: `MAPS`
Kranplatz und Fahrschule stehen in `js/main.js`, alle anderen in `modules/maps/index.js`. Eine Karte ist ein Eintrag mit diesen Feldern:

| Feld | Bedeutung |
|---|---|
| `id` | Kennung, steht auch in `settings.map` und in `HOPS.play({ map: id })`. Eine unbekannte Kennung öffnet die erste Karte. `?map=<id>` in der Adresse gilt nur für die Karte hinter dem Menü |
| `name` | Name im Menü |
| `mode` | `'ffa'` oder `'parkour'` (keine Bots, keine Rundenzeit). Das Menü liest den Eintrag, das Spiel liest `mode` aus `buildMap()`, also bitte beide gleich setzen |
| `load` | `() => import('./x.js')`, die Datei exportiert `buildMap()` |
| `light` | `() => import('./x.bake.js')`, die Datei exportiert `BAKE` und `COUNT`. Pflicht |
| `ghost` | optional, nur Parcours: `() => import('./x.ghost.js')`, die Datei exportiert `GHOST`. Das Spiel legt ihn als `map.guide` ab |
| `info` | optional: ein Satz fürs Menü |
| `par` | optional, nur Parcours: Zielzeit in Sekunden |
| `group` | `'kampf'`, `'parcours'` oder `'ueben'`: die Gruppe in der Kartenwahl |

## Kartenformat: `js/map.js`, Baukasten `js/mapkit.js`
`buildMap()` gibt reine Daten zurück:
```js
{ id, name, mode, solids, decor /* sichtbar ohne Kollision */, labels: [{ text, x,y,z, yaw, tilt /* optional: nach hinten geneigt, Grad */, w, h, ink, big }], pads: [{ x,y,z, r, vx,vy,vz, t /* optional: Flugzeit in s, alle landen am selben Fleck, W und S zählen bis dahin nicht */ }],
  spawns: [{ x,y,z, yaw }] /* die Blickrichtung sucht sich das Spiel selbst, wo Platz ist */, killY /* darunter gilt man als gefallen */,
  boosts: [{ x0,z0, x1,z1, y, vx,vy,vz }] /* optional: Fläche, die dich anschiebt */,
  lamps: [{ x,y,z, col, power, reach, spot /* optional: [innen, außen] als Kosinus, dann strahlt sie nur nach unten */ }] /* optional: warmes Licht in Innenräumen, nur im Bake. Im Baukasten: lamp(x, y, z) */,
  glows: [{ x,y,z, size, col, cone /* Höhe des Lichtkegels */, wet /* spiegelt sich im Wasser */ }] /* optional, nur bei Nacht: der sichtbare Schein der Lampen */,
  nav /* optional: id einer anderen Karte mit genau denselben Körpern, deren Wegenetz die Bots nehmen */,
  radars /* optional: Blitzer, kommen fertig aus dem Baukasten, siehe Blitzer */,
  menu: { at: [x,y,z], r, up } /* optional: worum die Menü-Kamera kreist */,
  podium: { yaw, at: [[x,y,z] /* 1. */, [x,y,z] /* 2. */, [x,y,z] /* 3. */], far, low, look } /* optional: Treppchen der Siegerehrung, yaw = Blick zur Kamera, Höhen über dem Sieger */, fog: [nah, fern] /* optional */, min, max /* alles Begehbare: Wege der Bots und Schatten reichen genau so weit, mehr als 90 m außerhalb gilt man als gefallen */, sun: [x,y,z] /* Richtung zur Sonne */,
  light: { sun, zenith, horizon, sea, night, air, bounce } /* optional, linear, siehe js/light.js. night: true = Sterne, Lampenschein und dunkles Meer. Dann beleuchten zenith und horizon nur Figuren und Schilder, die Karte bekommt air und bounce */,
  life: { birds: { n, size, body, wing, tip, beak } } /* optional: Vögel, die sich Kanten zum Sitzen selbst suchen. Farben und size mit Vorgaben (Möwe), n = Anzahl */,
  water: { y, shore: [[x0,z0,x1,z1], ...] } | null, far: 'harbour' | 'none',
  low /* optional: so tief ist die Karte zu sehen, sonst bis y = -3,2 und Unterseiten nur bis -1 */,
  env /* optional: eigener Himmel und eigene Ferne statt Meer und Hafen, siehe modules/maps/env.js */,
  course: { start: Z, checkpoints: [Z, ...], finish: Z, lessons /* optional */ } /* nur Parcours, siehe Parcours und Übungskarten */ }
```
Körper-Eigenschaften: `col` (0xRRGGBB), `mat` (Muster aus `MAT`), `mats` je Fläche, `dir` (Musterrichtung), `cell` (Unterteilung fürs Licht), `foot`, `decor`, `thin` (verdeckt nichts und zählt beim Licht nicht), `air` (nur Strahlen treffen ihn, siehe Kollision), `slick: true` (der Haken findet dort keinen Halt und meldet `hookMiss`).
`createKit()` liefert die Listen `solids`, `decor`, `labels`, `pads`, `spawns`, `lamps`, `radars` und die Helfer, die sie füllen: `B` Quader, `R` gedrehter Quader, `X` ausgezogenes Vieleck, `O` runder Körper, `beam` Balken, `C` Container,
`plank` Bohle, `crate` Kiste, `lamp` Hängelampe, `disc` Scheibe, `radar` Blitzer, `spawn` Startpunkt, `put` beliebiger konvexer Körper (`CONTAINER_H` = 2,6 m, Höhe eines Containers). `createMapKit()` aus `modules/maps/kit.js` kann das alles auch, dazu Rampen, Treppen, Bäume und `clip` (unsichtbare Begrenzung).
Beim `yaw` aufpassen: `labels`, `disc()` und `radar()` nehmen Grad, 0 = Blick nach Süden (+z), 90 = Osten (+x). `spawns`, Zonen und `podium` nehmen Radiant wie die Kämpfer, 0 = Blick nach Norden (-z), π/2 = Westen (-x).
Licht wird vorberechnet: `node tools/bake.mjs <map.js> <ausgabe.bake.js>`, nach jeder Änderung neu. Karten in `modules/maps` nehmen `node modules/maps/tools/bake.mjs modules/maps/<id>.js`, das lässt auch Neonflächen leuchten.
Stimmt die Zahl der Ecken nicht mehr, warnt die Konsole und die Karte ist überall gleich hell. Höchstens etwa 80.000 Ecken pro Karte. Bewegte Plattformen gehen noch nicht.

## Parcours: `map.course`
Die Karte braucht `mode: 'parkour'` und `course`. Die Uhr startet beim Verlassen der Startzone. Wer fällt, steht wieder am letzten Checkpoint, die Uhr läuft weiter. R kurz gedrückt führt an den letzten Checkpoint, R halten (0,6 s) an den Start. Steht die Uhr noch oder schon, reicht kurz.
Eine Zone `Z` ist ein Kreis am Boden mit einer Höhe:

| Feld | Bedeutung |
|---|---|
| `x`, `y`, `z`, `r` | Mitte auf dem Boden und Radius |
| `h` | Höhe in m, Vorgabe 3. Drin bist du, solange deine Füße zwischen `y - 0,7` und `y + h` sind |
| `yaw` | Blickrichtung nach einem Sturz, in Radiant |
| `low` | optional: Höhe (`y`), unter der du schon als gefallen giltst, solange du nach einem Sturz an dieser Zone landen würdest. Sonst gilt nur `killY` |
| `min` | optional, nur Checkpoints: Mindesttempo in m/s. Wer langsamer hineinkommt, steht wieder am Checkpoint davor (Ereignis `course` mit `slow`, dann `fall`) |
| `surf` | optional, nur Checkpoints: So viele Sekunden muss man seit dem letzten Checkpoint mit A oder D gesurft sein, sonst geht es zurück (Ereignis `course` mit `slow`, aber ohne `min`) |
| `back` | optional, nur Checkpoints: eine andere Zone, an der du nach einem Sturz landest. Ein `low` gehört dann an diese Zone |

So sieht der Checkpoint am Blitzer der Fahrschule aus, nach einem Sturz geht es hinter der Lücke weiter:
`{ x: 83, y: 0, z: 34, r: 3.8, yaw: -Math.PI / 2, h: 6, min: 46 / 3.6, back: { x: 97, y: 0, z: 34, r: 4, yaw: -Math.PI / 2 } }`.
`zone()` aus `modules/maps/kit.js` baut Leuchtring und Torbogen dazu und gibt die Zone zurück. Die Blickrichtung steht dort in Grad mit 0 = Norden und 90 = Westen, `min` und `back` hängt man selbst an.

## Übungskarten: `course.lessons`
Mit `lessons` wird ein Parcours zum Übungskurs, Vorbild ist die Fahrschule (`LESSONS` in `js/school.js`). Eine Station reicht von einem Checkpoint zum nächsten, die letzte endet im Ziel. Es gibt also immer eine Station mehr als Checkpoints.

| Feld | Bedeutung |
|---|---|
| `id`, `title`, `text` | Kennung, Überschrift und Erklärung auf der Tafel. Pflicht |
| `help` | Extratipp, der nach zwei Stürzen oder 20 Sekunden an derselben Station dazukommt |
| `tip` | id aus `js/tips.js` (`hop`, `strafe`, `slide`, `walljump`, `wallrun`, `hook`, `perfect`, `surf`, `flow`). Der Tipp gilt nach der Station als gelernt |
| `allow` | erlaubte Waffen als Liste von Slots, ohne Angabe `[4]` (nur die Rohrzange) |
| `hook: true` | gibt den Greifhaken frei. Ohne das Feld ist er gesperrt |
| `strafe: true` | zeigt die Strafe-Hilfe, solange der Fahrlehrer da ist |

In `text` und `help` wird ein Platzhalter wie `{jump}` zur Taste, die gerade eingestellt ist. Es gehen alle Aktionen aus `KEYS` in `js/input.js`: `{forward}`, `{back}`, `{left}`, `{right}`, `{jump}`, `{slide}`, `{hook}`, `{fire}`,
`{ads}`, `{reload}`, `{slot1}` bis `{slot5}`, `{last}`, `{next}`, `{prev}`, `{scores}`. Alles andere wird zu „?“.

Die Regeln der Station setzt `course()` in `js/game.js` in jedem Tick durch, auch wenn der Fahrlehrer nicht zu sehen ist, aber nur für dich:
- **Waffen:** `f.allow` ist die Liste der Station. Hast du eine andere Waffe in der Hand, wechselt sie sofort zur ersten erlaubten.
- **Haken gesperrt:** Die Taste meldet `hookNo`, der Ladering am Fadenkreuz bleibt weg. Ein Haken, der schon hängt, läuft zu Ende.
- **Haken frei:** Am Anfang der Station ist er sofort geladen, danach lädt er wie immer.
- In der Startzone gilt immer die erste Station. Nach dem Ziel zählt nichts mehr, bis du in die Startzone zurückkommst oder R drückst.

## Fahrlehrer: `js/coach.js`
Er macht auf Übungskarten die Station vor, an der du gerade bist. Dafür braucht die Karte `course.lessons` und einen `GHOST` mit der Tastenspur `keys`. Fehlt eins davon, bleibt er aus, ein `GHOST` läuft dann als normaler Vorläufer mit.
- **Wann er da ist:** solange du noch nie im Ziel warst. Danach nur noch, wenn du an derselben Station zweimal gestürzt bist (`slow` zählt mit), bis zum nächsten Checkpoint oder R. Sind die Tipps in den Optionen aus (`settings.tips`), kommt er nie.
- **Figur:** türkis, Id `'r:lehrer'`. Sie wiederholt den Abschnitt zwischen den Marken der Station. Der Vorläufer ist dann ausgeblendet, der Geist deiner Bestzeit läuft weiter mit.
- **Tafel** (`#coach`, links): Nummer, Titel, Text und nach zwei Stürzen oder 20 Sekunden `help`. Darunter stehen die Tasten der Station und leuchten auf, wenn die Figur sie drückt. Muss man die Maus viel bewegen, kommt eine Maus mit Richtungspfeilen dazu.
- **Station auslassen:** Nach fünf Stürzen oder einer Minute an derselben Station steht statt „Fahrlehrer“ dort „Enter Station auslassen“ (N oder M, wenn Enter belegt ist), nur nicht an der letzten. `coach.skip()` ruft `G.skip(f)`: Du stehst an der nächsten Station, der Lauf zählt danach nicht mehr (keine Bestzeit, kein Führerschein, kein Stempel), bis du neu startest.
- **Tastenspur** `guide.keys` (`guide` ist der `GHOST` der Karte): Base64, ein Byte je Zeile des Bandes (`STEP` = 1/30 s). Das Byte ist die Summe aus 1 vor, 2 links, 4 zurück, 8 rechts, 16 Sprung, 32 Slide, 64 Haken, 128 Schuss.
- **Tipps:** Auf Karten mit Fahrlehrer zeigt `js/tips.js` keine eigenen Tipps.
- **Führerschein** (`#schein`, links): kommt, wenn du zum ersten Mal ins Ziel kommst, mit Name, Datum, Fahrzeit, deinem letzten Foto vom Blitzer und der Zahl der Stürze. Im Browser gespeichert unter `hops-schein` als `{ time, falls, at }`.
  Er bleibt bis zum nächsten Start, bis R oder bis zur nächsten Karte stehen.
- **Von außen lesbar:** `HOPS.coach.has()` (Karte mit Fahrlehrer), `on` (gerade zu sehen), `lesson` (Station, an der du bist), `falls` (Stürze seit dem Start).

**Autopilot** (`tools/school.mjs`): `node tools/school.mjs` fährt die Fahrschule mit echter Physik, echten Regeln und echten Waffen ab und schreibt den Lauf samt Tasten nach `js/school.ghost.js`. Er ist auch der Beweis, dass der Kurs zu schaffen ist:
Kommt er nicht ohne Sturz ins Ziel, schreibt er nichts und endet mit Code 1. `--nur-testen` schreibt nie, `--laut` nennt jeden Trick mit Ort und Tempo.
- Neu laufen lassen nach Änderungen an `js/school.js`, am Movement (`js/move.js`, `js/world.js`), an den Parcoursregeln in `js/game.js` und an Raketenwerfer oder Rohrzange in `modules/weapons/logic.js` (von ihnen hängen Raketensprung und Lauftempo ab).
  Wer eine Station umbaut, muss meist auch ihre Steuerung in der Liste `stations` anpassen.
- Nach jeder Änderung an `js/school.js` außerdem das Licht: `node tools/bake.mjs js/school.js js/school.bake.js` (rund 3 Sekunden).
- `test/school.test.mjs` läuft mit `npm test`. Er fährt den ganzen Kurs und jede Station aus dem Stand und prüft das gespeicherte Band gegen die Karte. Ob das Band noch zum Movement passt, merkt er nicht.

## Blitzer: `js/radar.js`
Baukasten: `radar(x, y, z, yaw, box, limit, { h = 1.6 })` stellt einen Kasten auf einen Pfosten, `x, y, z` ist der Fuß, `h` die Höhe des Pfostens. `box = [x0, z0, x1, z1]` ist das Messfeld (`x0 < x1`, `z0 < z1`), `limit` steht in **km/h**.
Die Karte muss `radars` aus dem Baukasten mit zurückgeben: `[{ x,y,z /* Linse */, box, y0, y1 /* 0,6 m unter bis 6 m über dem Fuß */, limit /* m/s */ }]`.
`disc(x, y, z, yaw, r, d0, d1, o)` ist eine runde, senkrechte Scheibe, zum Beispiel für ein Verkehrsschild: Mitte, Blickrichtung, Radius, dann Rück- und Vorderseite als Abstand von der Mitte (nach vorn positiv).
Ohne Angaben in `o` ist sie `decor` und `thin` mit dem Muster `paint`.
- Geblitzt wird jeder lebende Kämpfer im Messfeld, der mindestens `limit` schnell ist, auch Bots. Danach ruht der Blitzer 3,5 s, und wer im Feld stehen bleibt, wird nicht noch mal geblitzt. Jedes Mal kommt das Ereignis `radar`.
- Dein Foto erscheint rechts als Karte (`#blitz`): im Parcours jedes Mal, sonst nur, wenn du schneller warst als auf deinen anderen Fotos der Runde. Ist die Option „Rote Ränder bei Treffern“ aus (`settings.flashes`), leuchtet der Bildschirm dabei nicht auf.
- `HOPS.radar.best` = schnellstes Foto der Runde, egal von wem: `{ picture /* Canvas mit 520 × 340 Punkten, null nur in Tests ohne Bild */, canvas /* dasselbe */, kmh, name, id }` oder `null`. Es bleibt über das Rundenende stehen, bis die nächste Runde beginnt.
  `HOPS.radar.last` = dein letztes Foto auf dieser Karte, im selben Format.

**Fotos** (`js/stage.js`): `stage.photo(cam, w, h)` zeichnet die Szene aus einer eigenen `PerspectiveCamera` und gibt ein neues Canvas mit w × h Punkten zurück, höchstens so groß wie das Spielbild. Ort, Blick und `fov` stellt ihr vorher ein, das Seitenverhältnis setzt die Funktion.
Sie malt dafür kurz in eine Ecke des Spielbilds, also im selben Bild vor `stage.render(dt)` aufrufen. Deine eigene Figur ist sonst unsichtbar, `snap()` in `js/main.js` zeigt, wie sie mit aufs Foto kommt.

## Geist: `js/ghost.js`
Die eigene Bestzeit wird aufgenommen, im Browser gespeichert und läuft beim nächsten Versuch als durchsichtige Figur mit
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

## Duell: `js/duell.js`
Im Ziel speichert `G` deine Bestzeit als Datei (`hops-neonwelle-0-58-31.duell`, in Claude mit `.json` dahinter). Wer sie ins Fenster zieht, läuft auf derselben Strecke gegen deinen Geist, bei der Tagestour auch an einem anderen Tag.
Im Duell liefert `ghost.versus` die Checkpointzeiten des Gegners, deine eigene Bestzeit zählt weiter, und jeder andere Start beendet das Duell. Der Gegner ist rot, Vorläufer und eigener Geist bleiben weg.
Die Datei kommt von Fremden: `readDuell` und `fits` prüfen jedes Feld (höchstens 400 KB), der Name geht nur als Text ins Bild. `trackSum` ist die Prüfsumme der Strecke, damit auffällt, wenn sie sich seit dem Lauf geändert hat.
Test: `node test/duell.test.mjs`.
