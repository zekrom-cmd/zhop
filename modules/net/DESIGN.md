# Online-Modus: Bauplan (Vertrag für alle, die an modules/net arbeiten)

## Idee
Ein **Match** ist eine reine JS-Klasse ohne DOM, ohne Node, ohne Cloudflare. Sie ist der Schiedsrichter: Leben, Tod, Punkte, Respawn,
Bots, Matchzeit. Innen läuft das echte `createGame` aus `js/game.js`, damit online dieselben Regeln gelten wie offline. Dieselbe Klasse läuft
- im Cloudflare Worker (ein Durable Object pro Raum). Wo der läuft, ist noch offen,
- in Node (lokale Tests), oder direkt im Test ohne Netz.

Bewegung rechnet **jeder Spieler selbst** (kein Warten auf den Server, fühlt sich an wie offline). Der Client schickt seinen Zustand,
das Match prüft grob und verteilt ihn. Treffer meldet der Schütze, das Match spult das Ziel auf den Moment zurück, den der Schütze gesehen
hat, prüft und entscheidet. Der Client schreibt alles in die `fighters` des Hauptspiels und schickt dieselben `bus`-Ereignisse wie offline.

## Dateien und wer sie besitzt
| Datei | Inhalt | wer |
|---|---|---|
| `shared/proto.js` | Binärformat, `pack(state, events)`, `unpack(bytes)`, Konstanten | Leitung |
| `shared/track.js` | Verlauf eines Kämpfers, Zwischenwerte (Client fürs Bild, Match fürs Zurückspulen) | Leitung |
| `shared/names.js` | `cleanName`, `newCode`, `cleanCode` | Leitung |
| `client/clock.js` | Uhr des Matches im Client | Leitung |
| `client/client.js`, `client/game.js`, `index.js` | `createNet({ bus })` | Leitung |
| `client/links.js` | `wsLink(url)`, `localLink(match)` | Leitung |
| `server/match.js` | `class Match` | Leitung |
| `server/rooms.js`, `server/worker.js`, `server/node.mjs`, `server/site/` | Adapter: Cloudflare und Node | Agent A |
| `test/lab/` | Labor: künstliches Netz, Spieler per Skript, Messwerte | Agent C |
| `test/*.test.mjs` | Tests (`node --test modules/net/test/`) | jeder für seine Dateien |

## Frames
Alles, was über die Leitung geht, ist ein Paar `(state, events)`:
- `state`: `Uint8Array` oder `null`. Darf verloren gehen, nur der neueste zählt.
- `events`: JSON-Text eines Arrays `[["typ", {...}], ...]` oder `null`. Muss ankommen, in Reihenfolge, genau einmal.

`pack(state, events)` macht daraus **einen** Binär-Frame (`Uint8Array`), `unpack(bytes)` gibt `[state, events]` zurück (wirft bei Müll).
Über WebSocket geht immer genau ein gepackter Frame pro Nachricht, nie Text. Größer als `MAX_IN` nimmt das Match nichts an.

## Link (Client-Seite einer Verbindung)
```js
link = {
  send(state, events),            // beides darf null sein
  close(),
  onopen: null,                   // () => {}
  onframe: null,                  // (state, events) => {}
  onclose: null,                  // (why) => {}   genau einmal; why: 'closed' | 'lost' | 'full' | 'refused' | ...
}
```
Die drei Callbacks setzt der Client direkt nach dem Erzeugen, der Link darf sie also erst im nächsten Microtask rufen.

## Conn (Match-Seite einer Verbindung)
```js
conn = { send(state, events), close(why) }
```
Adapter rufen beim Match:
```js
const match = new Match({ map, mapId, code, rng?, options? })   // options: { bots, level, time, max, ... }
match.open(conn)                    // Verbindung steht
match.receive(conn, state, events)  // Frame kam an, schon ausgepackt. Wirft nie, schließt conn selbst bei Unsinn.
match.closed(conn)                  // Verbindung weg
match.tick(now)                     // now = monotone Zeit in ms; etwa 60 mal pro Sekunde rufen, rechnet innen feste Schritte
match.humans                        // Anzahl verbundener Menschen
match.info()                        // { code, map, players, max, phase, left }
```
`conn.send` darf synchron rufen. Mehrere Matches laufen im selben Prozess: **kein veränderlicher Zustand auf Modulebene.**

## Uhren
- **Matchzeit** in Millisekunden (float64), läuft auf dem Server. Alles, was in Frames `t` oder `time` heißt, ist Matchzeit.
- Der Client schätzt sie aus Quittungen (`ack`, `ackAge`), kleinster Umlauf der letzten Sekunden gewinnt, Korrektur gleitend.
- Der eigene Zustand trägt die Zeit der **Physik** (Anzahl Ticks mal 7,8125 ms, sanft an die Matchzeit gezogen), nicht die des Absendens.
  Dadurch passt Ort zu Zeit und Gegner laufen auch dann glatt, wenn der Absender ruckelt.
- Messung auf Cloudflare (29.12.): `Date.now()` stimmt dort auf etwa 5 ms, bleibt in Timern aber beim nächsten fälligen Timer stehen. Deshalb
  darf sich nichts auf ein paar Millisekunden Serverzeit verlassen. Echtes Absenden kommt alle 16,7 ms, auch mit 10 Verbindungen.

## Bild der Gegner
Pro Gegner ein `Track` (Verlauf mit Matchzeit). Gezeigt wird die Zeit `Matchzeit minus D`, D passt sich je Gegner an (typisch 35 bis 90 ms).
Fehlt Nachschub, wird bis 150 ms ballistisch weitergerechnet, danach steht er. Fehler laufen weich aus. `f.nt` ist die Zeit, die gerade zu sehen
ist. Genau die geht mit jedem Treffer an den Server, der spult das Ziel dorthin zurück.
Ereignisse von Gegnern (`shot`, `boom`, `move`, `spawn` ...) tragen `t` und werden gespielt, wenn der Gegner im Bild so weit ist.
Alles, was dich selbst betrifft (`hurt`, `kill`, `push`), kommt sofort.

## Ereignisse
Client -> Match: `hello { v, name, skin, token? }` (immer zuerst), `hit { to, dmg, head, slot, x,y,z, dist, tags, t, s }` (t = gesehene Zeit des Ziels,
s = eigene Zeit), `push { to, x,y,z }`, `again {}` (Respawn), `bye {}`, dazu weitergereicht: `move`, `shot`, `boom`, `swing`, `reload`, `switch`, `dry` (je mit `t`).
Match -> Client: `welcome { v, id, idx, token, room, open, map, up, max, fighters: [...], match, rules }`, `no { why }`, `join { id, idx, name, skin, bot }`,
`leave { id }`, `spawn { id, x,y,z, yaw, life, t }`, `hurt`, `kill` (mit Punktestand), `match { phase, left }`, `sync` (Punktestand und Ping),
`push`, `fix { x,y,z }` und alles Weitergereichte.
Ids: Menschen `p1`, `p2` ..., Bots so, wie der Bot-Manager sie nennt. Im Client heißt der eigene Kämpfer immer `me`, übersetzt wird an der Grenze.

## Räume
Code: 1 bis 12 Zeichen aus `A-Z0-9`, `cleanCode()` macht alles groß und wirft Rest weg. Private Codes sind 5 Zeichen ohne 0/O/1/I.
Öffentliche Räume heißen `OPEN1`, `OPEN2`, ... Ist einer voll (Ereignis `no` mit `why: 'full'`), nimmt der Client den nächsten.
Adresse: `wss://<host>/ws/<CODE>?map=<id>&bots=<n>&level=<stufe>` (die Angaben zählen nur für den, der den Raum aufmacht).
Einladungslink: `https://<host>/#<CODE>`. `GET /rooms` gibt `[{ code, map, players, max, phase, left }]` der öffentlichen Räume mit mindestens einem Menschen.

## Einbau ins Spiel
```js
const net = createNet({ bus });
const info = await net.join({ name, skin, room });              // wirft Error mit .why und deutschem .message
const G = net.game({ map, world, weapons });                    // gleiche Oberfläche wie createGame, G.online = true
net.leave();
```

## Stil
ES-Module, kein Bundler nötig, kurze Kommentare auf Deutsch, keine Abhängigkeiten im Client. Einheiten und Kämpfer-Objekt siehe SCHNITTSTELLEN.md im Hauptordner.
Nicht `js/lib.js` importieren (lädt three vom CDN). `js/math.js`, `js/move.js`, `js/world.js`, `js/hit.js`, `js/game.js`, `js/bus.js` und `modules/weapons/logic.js` gehen überall.
