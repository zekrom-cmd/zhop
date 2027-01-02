# Online-Modus: Bauplan (Vertrag für alle, die an modules/net arbeiten)

## Idee
Ein **Match** ist eine reine JS-Klasse ohne DOM, ohne Node, ohne Cloudflare. Sie ist der Schiedsrichter: Leben, Tod, Punkte, Respawn,
Bots, Rundenzeit. Innen läuft das echte `createGame` aus `js/game.js`, damit online dieselben Regeln gelten wie offline. Dieselbe Klasse läuft
im Cloudflare Worker (ein Durable Object pro Raum), in Node (lokale Tests), direkt im Test ohne Netz und, wenn es keinen Server gibt, in einem Web Worker
beim Gastgeber (siehe „Direkt, ohne Server“). Client und Match merken davon nichts, nur der Link ist ein anderer.

Bewegung rechnet **jeder Spieler selbst** (kein Warten auf den Server, fühlt sich an wie offline). Der Client schickt seinen Zustand,
das Match prüft grob und verteilt ihn. Treffer meldet der Schütze, das Match spult das Ziel auf den Moment zurück, den der Schütze gesehen
hat, prüft und entscheidet. Der Client schreibt alles in die `fighters` des Hauptspiels und schickt dieselben `bus`-Ereignisse wie offline.

## Dateien
| Datei | Inhalt |
|---|---|
| `index.js` | `createNet({ bus, settings })`: Raum suchen, beitreten, neu verbinden, Ereignis `net` |
| `client/client.js` | `class Client`: vorstellen, Uhr, Senderate, Quittungen. Kennt keine Spielregeln |
| `client/game.js` | `createNetGame`: das Spiel aus Sicht eines Mitspielers, gleiche Oberfläche wie `createGame` |
| `client/clock.js`, `client/links.js` | Uhr des Matches im Client; `wsLink(url)`, `localLink(match)` |
| `client/direct.js` | Link ohne Server: Gastgeber suchen oder selbst einer werden. Wird erst geladen, wenn es eingeschaltet ist |
| `client/meet.js`, `client/mqtt.js`, `client/peer.js` | Treffpunkt für alle mit demselben Raumcode, verschlüsselt über öffentliche Vermittler: MQTT-Broker und PeerJS |
| `client/wire.js` | eine direkte Leitung zu einem anderen Browser (WebRTC) |
| `shared/proto.js` | Binärformat, `pack(state, events)`, `unpack(bytes)`, Konstanten |
| `shared/track.js` | Verlauf eines Kämpfers, Zwischenwerte (Client fürs Bild, Match fürs Zurückspulen) |
| `shared/names.js` | `cleanName`, `freeName`, `newCode`, `cleanCode` |
| `server/match.js` | `class Match` |
| `server/clean.js`, `server/judge.js` | Ereignisse säubern; Treffer prüfen, Feuerrate |
| `server/room.js`, `server/options.js`, `server/maps.js` | Raum mit Takt; Wünsche aus der Adresse; Karten für den Server |
| `server/worker.js`, `server/node.mjs`, `server/ws.mjs` | Adapter für Cloudflare und für Node (WebSocket ohne npm) |
| `server/tab.js` | Adapter für den Web Worker beim Gastgeber |
| `test/*.test.mjs` | schnelle Tests, laufen bei `npm test` mit |
| `test/lang/`, `test/server/`, `test/browser/`, `test/lab/` | lange Läufe, echte Server, echte Chrome-Fenster, Labor mit künstlichem Netz. Von Hand zu starten, siehe `README.md` |

## Frames
Alles, was über die Leitung geht, ist ein Paar `(state, events)`:
- `state`: `Uint8Array` oder `null`. Nur der neueste zählt.
- `events`: JSON-Text eines Arrays `[["typ", {...}], ...]` oder `null`. Muss ankommen, in Reihenfolge, genau einmal.

`pack(state, events)` macht daraus **einen** Binär-Frame (`Uint8Array`), `unpack(bytes)` gibt `[state, events]` zurück (wirft bei Müll, auch bei Text).
Über WebSocket geht immer genau ein gepackter Frame pro Nachricht. Größer als `MAX_IN` nimmt das Match nichts an.
Der Client schickt 30 Frames pro Sekunde (`rate` in `welcome`), Schüsse, Treffer und eigene Knicke (Absprung, Landung, Stoß) sofort. Das Match schickt
mit jedem Takt einen Frame (60/s) und nach einem gezählten Treffer sofort einen dazwischen.
`flags` im Zustand ist ein u16: Bits 0 bis 12 siehe `FLAG` in `shared/proto.js`, Bits 13 bis 15 sind die Schwungstufe.

## Link (Client-Seite) und Conn (Match-Seite)
```js
link = { send(state, events), close(), onopen: null, onframe: null /* (state, events) */, onclose: null /* (why), genau einmal */ }
conn = { send(state, events), close(why) }
```
Die drei Callbacks setzt der Client direkt nach dem Erzeugen, der Link darf sie also erst im nächsten Microtask rufen.
```js
const match = new Match({ map, mapId, code, rng?, world?, nav?, options? })   // options: { fill, level, rules, time, end, max, polls }
match.open(conn, now)                    // Verbindung steht
match.receive(conn, state, events, now)  // Frame kam an, schon ausgepackt. Wirft nie, schließt conn selbst bei Unsinn.
match.closed(conn, now)                  // Verbindung weg
match.tick(now)                          // now = Uhr in ms, die nie rückwärts läuft; etwa 60 mal pro Sekunde rufen, rechnet innen feste Schritte
match.humans, match.peers.size           // vorgestellte Menschen, alle offenen Verbindungen
match.info()                             // { code, map, rules, players, max, bots, phase, left }
match.onmove = (next) => {}              // Die Mehrheit will auf eine andere Karte oder Spielart: laden, dann match.move(next, { mapId, map, world, nav }), siehe „Abstimmung und Umzug“
match.verdicts, match.far                // gemeldete Treffer: { ok: 12, late: 1, ... }, Gründe siehe judge.js; Zustände, die zu weit vom letzten weg waren. Nur zum Nachschauen
```
Mehrere Matches laufen im selben Programm: **kein veränderlicher Zustand auf Modulebene.** Ist niemand verbunden, muss auch nicht getickt werden.

## Uhren
- **Matchzeit** in Millisekunden (float64). Alles, was `t`, `at` oder `time` heißt, ist Matchzeit. Ausnahme: `t` in `reload`, `switch`, `swing`, `dry` ist eine Dauer.
- Der Client schätzt sie aus Quittungen (`ack`, `ackAge`), kleinster Umlauf der letzten Sekunden gewinnt, Korrektur gleitend.
- Der eigene Zustand trägt die Zeit der **Physik** (Anzahl Ticks mal 7,8125 ms, sanft an die Matchzeit gezogen), nicht die des Absendens.
  Dadurch passt Ort zu Zeit und Gegner laufen auch dann glatt, wenn der Absender ruckelt.
- Messung auf Cloudflare (29.12.): `Date.now()` stimmt dort auf etwa 5 ms, bleibt in Timern aber beim nächsten fälligen Timer stehen. Deshalb
  darf sich nichts auf ein paar Millisekunden Serverzeit verlassen. Echtes Absenden kommt alle 16,7 ms, auch mit 10 Verbindungen.

## Bild der Gegner
Pro Gegner ein `Track` (Verlauf mit Matchzeit). Gezeigt wird die Zeit `Matchzeit minus D`, D passt sich je Gegner an: typisch 30 bis 100 ms,
höchstens 200 ms über der Leitung. Fehlt Nachschub, wird bis 100 ms weitergeraten, dann bremst seine Zeit und steht nach etwa 150 ms. Bis 400 ms Rückstand
holt sie auf, darüber springt sie. Der Blick kommt 20 ms später, damit er nicht zittert. `f.nt` ist die Zeit, die gerade zu sehen ist.
Genau die geht mit jedem Treffer an den Server, der spult das Ziel dorthin zurück.
Was andere tun (`shot`, `boom`, `move`, `sticker` ...), trägt `at` und wird gespielt, wenn der Gegner im Bild so weit ist.
Alles, was dich selbst betrifft (`hurt`, `kill`, `push`), kommt sofort, ebenso die Ansagen der Spielarten.

## Spielarten
Auf dem Match läuft `js/modes.js` komplett: Punkte, Stufen, Paket, Kartoffeln, Rundenende. Der Client legt sein Spiel mit derselben Spielart an, nimmt aus `G.mode` aber
`tick`, `tags`, `scored` und `died` heraus. Er entscheidet nichts, HUD und Zeichnung lesen `G.mode` wie offline.
- **Stufe:** Die letzte Zahl im Punktestand setzt `step` und `allow`. Wer lebt, bekommt die neue Waffe mit dem nächsten Tick in die Hand.
- **Verbotene Waffe:** Ein Treffer damit zählt nicht (`slot`). Bis der Schütze von seiner neuen Stufe wissen kann, gilt die alte Waffe noch, eine Rakete darf 4 s lang einschlagen.
- **Paket und Ring:** `post` schreibt in dieselben Objekte `G.mode.parcel` und `G.mode.goal`, andere halten sie fest. Es kommt bei jeder Änderung, in `roster` und `sync` und
  beim Fallen 20-mal pro Sekunde. Dazwischen rechnet der Client weiter: Er zählt `left` herunter, setzt ein getragenes Paket an den Träger, so wie der im Bild ist, und lässt
  ein loses fallen. Diese Rechnung steht zweimal da (`fall` in `js/modes.js` und `client/game.js`), `arten.test.mjs` vergleicht beide.
- **Kartoffeln:** `potatoes` schreibt in dasselbe Array `G.mode.potatoes`, bei jeder Änderung und immer vor dem Ereignis `potato` dazu, sonst wie `post`. Wo sie sind, steht nicht dabei:
  Sie sitzen am Träger, so wie der im Bild ist, und `left` zählt der Client herunter.
- **Schneller mit Kartoffel:** Das rechnet der Träger selbst mit `G.mode.boost`, an derselben Stelle im Tick wie offline.
- **Weitergeben:** Mit der Zange über `hit`, also zurückgespult. Das tut nicht weh und gibt kein `hurt`, deshalb schickt das Match hier den `hit` selbst an die anderen weiter.
  Eine Berührung zählt nach den Orten auf dem Match. Dort hängt, wer von hinten kommt, um den Ping und noch etwa 50 ms weiter zurück als bei sich im Bild.
  Bei Menschen zählt deshalb auch, wen sie in dem Bild berührt haben, das sie zuletzt bestätigt haben (`touch` in `match.js`).
- **Platzen und Hochgehen:** `js/modes.js` wirft nur Bots. Menschen rechnen ihre Bewegung selbst und bekommen denselben Stoß als `push` mit `from: null`.
  Den Knall der Kartoffel (`boom` mit `n: -1`) bekommt auch der Träger vom Match, und sein Client schickt ihn nicht zurück.
- Wer geht oder vom Feld genommen wird, lässt das Paket fallen. Seine Kartoffel geht nicht hoch, sie bekommt nach einer Sekunde jemand anderes.
  Wer zurückkommt, hat mit seinen Punkten auch Stufe und Pakete wieder.

- **Sonderschicht:** Die Regeln der Runde zieht das Match, sie stehen als `twist` (Kennungen aus `js/sonder.js`) in `roster` und `match`. Beim Client läuft diese eine Spielart
  weiter, mit genau diesen Regeln: Er rechnet Schaden und Stöße der eigenen Treffer um, bevor er sie meldet, und Haken, Munition, Durst und Trefferzonen gelten sofort.
  Geheilt wird nur auf dem Match, und `judge.js` lässt den höheren Schaden durch. Angesagt wird sie vom Client selbst, das Match schickt hier kein `call`.
- **Ansage:** `js/modes.js` sagt nur im ersten Tick der Runde, worum es geht. Wer später einsteigt, und das ist auch der Erste im Raum, bekommt das `call` dafür gleich nach `spawn`.
- **Neue Spielart:** erst wenn sie hier läuft, gehört sie in die Liste in `server/options.js`. Bis dahin wird aus dem Wunsch Frei für alle.

## Abstimmung und Umzug
Nach jeder Runde stimmen in einem privaten Raum alle über Karte und Spielart der nächsten ab, der Raum bleibt dabei zusammen. Das macht `match.js` in der Pause, wenn `options.polls = { maps, modes }` da ist. `room.js` setzt es für alle Räume außer `OPEN…`.
- Mit dem Abpfiff läuft die Abstimmung 20 s (`POLL`). Haben alle beides gewählt, sind es noch 3 s. Wer noch lädt oder den Tab nicht sieht, hält niemanden auf. Jeder hat je eine Stimme, die letzte zählt, und wer geht, nimmt seine mit.
- Danach steht das Ergebnis (`next`) mindestens 2 s da. Die meisten Stimmen gewinnen, bei Gleichstand das Los unter den Besten. Ohne Stimmen bleibt alles, wie es ist.
- Ändert sich nichts, geht es in derselben Runde weiter wie sonst auch. Sonst ruft das Match `onmove(next)`, `room.js` lädt die Karte und gibt sie mit `move(next, set)` zurück. Kommt sie nach 20 s nicht oder ist sie kaputt (`set = null`), geht es auf der alten weiter.
- **Umzug:** Das Match legt Welt, Spiel und Bots neu an (`lay`), die Leute behalten Leitung, `id`, `token`, Name und Figur und fangen bei null an. Jeder bekommt noch einmal `welcome`, diesmal mit der neuen Karte, und gilt wie beim Beitreten
  als ladend, bis sein `ready` kommt. Uhr, Framenummern und Rundennummer laufen einfach weiter.
- **Beim Client** wirft `index.js` das alte Spiel weg und meldet `next { map, rules }`. Das Bild bleibt stehen, bis das Hauptspiel die Karte geladen hat und noch einmal `net.game()` ruft. Reißt solange die Leitung, merkt es `game()`.
  Wer beim Umzug gar keine Leitung hatte, sieht an `welcome`, dass etwas anderes läuft, und geht denselben Weg. `net.at` sagt immer, was im Raum gerade läuft, und genauso machen wir ihn nach einem Neustart wieder auf.

## Admin
- `server/admin.js` führt aus, was der Admin schickt: `set { rules }` (nur das Geänderte, `null` = alles normal), `bots { n?, level? }`, `time { add }` (±60 s), `end`, `again`, `go { map?, rules? }`, `kick { id }`, `here { id }` (herholen), `god { id, on }`, `say { text }` (60 Zeichen). Jeder Befehl wird auf erlaubte Werte geprüft, das meiste bekommen alle als kleine Zeile (`call` ohne `to`) zu lesen.
- Nur in Räumen mit `polls`. `welcome.ask` ist eine Zufallszahl, wer den Schlüssel hat, antwortet mit `key { sig }`: ECDSA über Raumcode und Zahl, geprüft im Match mit dem öffentlichen Schlüssel aus `js/chef.js`, ein Versuch je Verbindung. Der Schlüssel selbst geht nie über die Leitung. Unterschrieben wird der Code, mit dem wir beigetreten sind, nicht der aus `welcome`, sonst könnte ein Gastgeber die Unterschrift in einem anderen Raum einlösen.
- Niemand rückt nach. Nach `bye` ist sofort alles normal, nach einem Abriss nach 90 s. Zeigt ein zweites Gerät den Schlüssel, ist es erst dran, wenn das erste weg ist.
- Grenze: Der Raum läuft im Browser des Gastgebers. Wer dort am Code bastelt, kann in seinem eigenen Raum machen, was er will, mit oder ohne Panel.
- `admin { rules, boss, fill, level, god }` geht nach jeder Änderung an alle und nach `roster` an jeden, der dazukommt. Die Regeln überleben neue Runden und Umzüge (`laws`, neu gesetzt in `lay()`).
- `go` benutzt den Umzug der Abstimmung mit fertigem `next` und `poll.jump`. Lädt die Karte nicht, läuft die Runde weiter.
- Rausgeworfen wird der Token des Tabs. Ein neuer Tab käme wieder rein.

## Ereignisse
Client -> Match:
- `hello { v, build?, name, skin, token }` immer zuerst. Antwort `welcome { v, id, token, room, map, mode, max, fill, level, rate, name, skin, start: {x,y,z,yaw}, rules, at, phase, left }`
  (`mode` = Kennung der Spielart, `rules` = Leben und Wartezeiten) oder `no { why }` (`full`, `version`, `old`, `ahead`, `replaced`, `timeout`, `idle`, `flood`, `garbage`, `closed`, `limit`).
- `ready {}` wenn die Karte geladen ist. Antwort `roster { at, phase, left, round, winner?, post?, potatoes?, twist?, fighters: [Karte] }`, dann `spawn` genau an der Stelle `start`.
  An `round` sieht der Client nach einem Abriss, ob noch dieselbe Runde läuft. An der Restzeit ginge das nicht, die steht, solange der Server steht.
  Der Client steht da schon (Leben Nummer 1), damit es ohne Todesbild losgeht. Vor `ready` bekommt niemand Ereignisse.
- `hit { to, dmg, head, slot, x,y,z, dx,dy,dz, dist, tags, t, at }` (dx,dy,dz = Richtung, t = gesehene Zeit des Ziels, at = eigene Zeit), direkt danach oft `push { to, x,y,z }`
- `again {}` Wiedereinstieg, auch nach `hide`; `away { on }` Tab im Hintergrund, `bye {}`
- `rename { name }`: Wird gesäubert und bekommt eine Zahl, wenn es ihn schon gibt. Öfter als einmal pro Sekunde ändert er sich nicht, am Ende gilt der letzte.
- `vote { map?, rules? }`: `''` nimmt die Stimme zurück, was es nicht gibt, ändert nichts. Zählt nur, solange abgestimmt wird.
- `admin { do, … }`: nur vom Admin, sonst ohne Folgen. Siehe „Admin“.
- weitergereicht mit `at`: `move`, `shot`, `boom`, `swing`, `reload`, `switch`, `dry`, `sticker`
- `sticker { motif, x,y,z, nx,ny,nz, a }`: Das Match prüft nur die Form, unbekannte Motive übergeht `js/sticker.js`. Kommt schon nach weniger als einer halben Sekunde der nächste, fällt er weg. Wer später einsteigt, sieht alte nicht.

Match -> Client (nur an Leute nach `ready`): `join Karte`, `leave { id }`, `spawn { id, x,y,z, yaw, life, at }`,
`hurt { from, to, dmg, hp, x,y,z, head, slot, dist, tags, dx,dy,dz, at }`, `kill` wie offline plus `at` und `s` (neue Punktestände), `splash`, `push`,
`hide { id }` (ohne Tod vom Feld genommen, weil 3 s nichts kam: bei den anderen verschwindet die Figur ohne Knall), `match { phase, left, at, winner?, twist? }`, `rename { id, name }`,
`votes { maps, modes, map: { karte: [ids] }, rules: { spielart: [ids] }, voters, left, next }` (immer der ganze Stand, gleich nach dem Abpfiff, nach jeder Änderung und für jeden, der dazukommt; `next` ist `null`, bis entschieden ist, dann `{ map, rules }`), jede Sekunde `sync { at, phase, left, winner?, post?, potatoes?, list }` und alles Weitergereichte.
Dazu aus den Spielarten: `ladder { id, step, of, slot, up }`, `call { to, big, mid, small, tone, sec? }` (mit `to` nur an diesen einen, `sec` = so lange steht sie da), `parcel { what, id, x,y,z, left, points?, mult?, took?, s? }` und
`post { at, state, t, x,y,z, vx,vy,vz, by, left, hot, rest, goal: { x,y,z, r, on } }`, der ganze Zustand von Paket und Ring. `winner` steht da, wenn jemand das Ziel der Spielart erreicht hat.
Bei der Kartoffel `potato { what, from, to, x,y,z, left, s? }` (what = `get`, `pass`, `tick`, `boom`, left = Rest vom Zünder von 1 bis 0, beim Knall mit den Punkten aller, die noch leben) und
`potatoes { at, list: [{ by, from, last, prey, total, left }] }` (hier ist left in Sekunden).
Karte = `{ id, idx, name, skin, bot, life, alive, hp, x,y,z, yaw, slot, s }`, Punktestand `s = [id, score, kills, deaths, streak, best, n, ping?]`, n = Stufe der Waffenleiter oder abgelieferte Pakete, sonst 0.
Ids: Menschen `p1`, `p2` ..., Bots so, wie der Bot-Manager sie nennt. Im Client heißt der eigene Kämpfer immer `me`, übersetzt wird an der Grenze.

## Räume
Code: 1 bis 12 Zeichen aus `A-Z0-9`, `cleanCode()` macht alles groß und wirft den Rest weg. Private Codes sind 5 Zeichen ohne 0/O/1/I.
Öffentliche Räume heißen `OPEN1`, `OPEN2`, ... Ist einer voll, nimmt der Client den nächsten. Im Menü heißt „eigener Raum“ `NEU`, der Client würfelt dann den Code.
Adresse: `wss://<host>/ws/<CODE>?map=<id>&fill=<Kämpfer insgesamt mit Bots>&level=<Stärke>&rules=<Spielart>` (die Angaben zählen nur für den, der den Raum aufmacht).
In öffentlichen Räumen zählt nur `map`, dort läuft immer `ffa`.
Zu jedem Code, den es nicht gibt, geht ein neuer Raum auf. Wer mit einem Code kommt und nach sieben Sekunden immer noch nur Bots trifft, bekommt deshalb ein `call` „Noch keiner da“ (`index.js`).
Einladungslink: `https://<host>/#<CODE>`. `GET /rooms` gibt `[{ code, map, rules, players, max, bots, phase, left }]` der öffentlichen Räume mit mindestens einem Menschen.

## Was das Match einem Client glaubt
Es spielen Freunde, deshalb im Zweifel für den Spieler. Abgelehnt wird nur, was ehrlich nicht vorkommt:
- **Ort:** Ein Zustand darf höchstens so weit vom letzten weg sein, wie man mit 120 m/s käme, plus 6 m (`FAST`, `LEAP` in `match.js`), und höchstens 100 m über der Karte. Sonst fällt er weg.
  Zurückgesetzt wird niemand: Nach einem Sprung wächst die erlaubte Strecke weiter, bis er wieder passt. Wer sich beamt, kommt bei den anderen also nur so schnell voran.
- **Treffer:** Alter, Schaden, Feuerrate, Reichweite, Abstand zum Ziel und freie Sicht, siehe `judge.js`.
- **Menge:** über 240 Nachrichten pro Sekunde auf Dauer fliegt man raus.
Zielhilfen erkennt es nicht. Für offene Runden mit Fremden wäre das zu wenig.

## Direkt, ohne Server
Eingeschaltet mit `createNet({ direct })` oder `globalThis.HOPS_DIRECT`: `true` oder `{ brokers, ice }`. Es greift nur, wenn die Seite nicht im Rahmen einer anderen steckt und der Browser WebRTC und `crypto.subtle` hat.
Ist ein Server genannt (`server` oder `HOPS_SERVER`) und antwortet er unter `/rooms`, geht der vor. Sonst fragt das Modul gar nicht erst nach einem. Das erste `net` hat dann schon `direct: true`, und offene Runden gibt es nicht.
```
Gast  --- Angebot, verschlüsselt --->  Vermittler (alle zugleich)  --->  Gastgeber
Gast  <---------- Antwort ----------                               <---  Gastgeber
Gast  <=========== direkte Leitung (WebRTC): dieselben Frames ==========>  Gastgeber -> Worker -> Room -> Match
```
- **Gastgeber** ist, wer den Raum aufmacht. Das Match läuft in einem Modul-Worker (`server/tab.js`), den bremst der Browser auch in einem versteckten Tab nicht. Der Gastgeber spielt selbst über denselben Weg mit, nur ohne Leitung.
- **Der Link klappt immer**, egal wer zuerst da ist: Wer einen Code hat, fragt alle 2 s nach dem Gastgeber. Meldet sich 3 bis 4 s lang keiner, macht er selbst auf. Suchen mehrere, geben sie ihre Restzeit mit an, und wer zuerst dran ist, macht auf.
  Gibt es doch einmal zwei, gibt der jüngere auf, und seine Gäste wechseln zum anderen.
- **Geht der Gastgeber**, sagt er Bescheid, und einer der Gäste macht den Raum nach 1 bis 2 s neu auf. Punkte und Runde fangen dabei von vorn an.
- **Verschiedene Fassungen:** `PROTO` ändert sich nur mit der Übertragung. Hat einer noch eine andere Karte oder andere Waffenwerte offen, spielten beide still aneinander vorbei. Deshalb steht in `hello` die Fassung (`BUILD` in `shared/proto.js`),
  und das Match lässt nur dieselbe rein. Sie ist der Name des Ordners, in den `tools/pages.sh` alle Skripte legt: `v-<Zeit>-<Prüfsumme>`. Die Prüfsumme entscheidet, ob es passt, die Zeit, wer neu laden muss: bei `old` der Gast, bei `ahead` der Gastgeber,
  und dann bekommt es jeder im Raum als `call` gesagt. `version` heißt, dass die Zeit es nicht verrät. Ohne so einen Ordner wird nichts verglichen, bei einem eigenen Server gilt also nur `PROTO`.
- **Treffpunkt** (`meet.js`): Schlüssel und Kanalname kommen per PBKDF2 (200.000 Runden) aus dem Raumcode, jede Nachricht ist mit AES-GCM verschlüsselt. Ein Vermittler sieht nur Kanalname, Größe und IP-Adresse. Alles geht über alle Vermittler zugleich, einer reicht.
  Bei PeerJS (`peer.js`) gibt es keine Kanäle: Wer die id bekommt, die aus dem Kanalnamen folgt, ist die Nabe und reicht alles weiter.
  Nicht `broker.hivemq.com` eintragen, dessen Bedingungen verbieten so eine Nutzung.
- **Leitung** (`wire.js`): zwei Datenkanäle. `sure` bringt alles an, in Reihenfolge, `fast` nur den neuesten Zustand. Adressen, die der Browser erst spät findet, werden nachgereicht.
  Einen TURN-Server gibt es nicht, denn ohne Konto bietet das keiner mehr an. PeerJS hat seinen Ende 2023 abgeschaltet, er steht dort nur noch in den Vorgaben. Lassen beide Router keine direkte Verbindung zu, endet der Versuch nach rund 12 s mit `nat`.
- Gründe, die es nur hier gibt: `dark` (kein Vermittler erreichbar), `nat`, `host` (der Gastgeber antwortet nicht), `load` (der Worker startet nicht), `yield` (es gibt schon einen anderen Gastgeber, gleich noch einmal).
- **Gemessen:** Beitreten 2 bis 6 s. Ein Gast lädt 17 bis 19 kB/s und schickt 1,0 bis 1,5 kB/s, ein Gastgeber mit sieben Gästen schickt rund 1,4 Mbit/s. Der Worker braucht dafür rund 55 ms Rechenzeit pro Sekunde.
- **Nie ausprobiert:** echte Vermittler, echtes STUN, echtes Internet, Safari. Alle Tests laufen mit Nachbauten auf einem Rechner, aber mit echtem Chrome (159) und Firefox (162).

## Einbau ins Spiel
```js
const net = createNet({ bus, settings });
const info = await net.join({ name, skin, room, rules });       // room: Code, ganzer Einladungslink, 'NEU' oder ''. rules: Spielart, falls wir den Raum aufmachen,
                                                                // info.rules ist die, die dort läuft. Wirft Error mit .why und deutschem .message
const G = net.game({ map, world, weapons });                    // gleiche Oberfläche wie createGame, G.online = true. Wirft genauso, wenn wir inzwischen rausgeflogen sind
net.leave();
```
Ereignis `net { state, room, link, ping, error?, direct? }`, Zustände siehe `index.js`. Bei `gone` muss das Hauptspiel `leave()` rufen.
`why` im Error ist ein Grund aus `no` oder: `lost` (niemand da), `busy` (alle offenen Runden voll), `left` (abgebrochen), `map` (Karte unbekannt).
Der Raumcode kommt erst mit `game()` in die Adresse. Geht vorher etwas schief, steht der Einladungslink noch da und klappt nach dem Neuladen.
Mit dem `token` aus `welcome` bekommt man 90 s lang seine Punkte wieder. Es liegt in `sessionStorage` (`hops.raum`), überlebt also das Neuladen und gilt nur in diesem Tab.
Beim Einstieg und nach einem Abriss über das Rundenende hinweg kommt `match { phase, left }` wie offline, damit Aufnahme und Tafeln stimmen.
Dazu `join { id, name, bot }` und `leave { id, name, bot }`, wenn jemand kommt oder geht, `rename { id, name, was }`, wenn jemand seinen Namen ändert, `votes` wie oben mit `me` für uns selbst, und `next { map, rules }`, wenn der Raum umzieht.

## Stil
ES-Module, kein Bundler nötig, kurze Kommentare auf Deutsch, keine Abhängigkeiten im Client. Einheiten und Kämpfer-Objekt siehe SCHNITTSTELLEN.md im Hauptordner.
`tab.js`, `worker.js` und `node.mjs` laden `js/steady.js` als Erstes: Ein Worker hat sein eigenes `Math`, und sonst rechnet der Raum in der letzten Stelle anders als die Spieler (Test „Der Raum rechnet in jedem Browser wie Node“).

Nicht `js/lib.js` importieren (lädt three vom CDN). `js/math.js`, `js/move.js`, `js/world.js`, `js/hit.js`, `js/game.js`, `js/bus.js` und `modules/weapons/logic.js` gehen überall.
