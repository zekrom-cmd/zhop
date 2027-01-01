// Klangprobe: jeder Klang des Spiels als kleine Szene zum Antippen, ohne 3D, am Handy wie am Rechner.
// Es spielt die echte Klang-Maschine, die Szenen stehen in szenen.js. Hier sind die Tafeln, die Bewertung und das Laden.
import { createBus } from '../../../js/bus.js';
import { WEAPON_ICONS } from '../icons.js';
import { createSound } from '../sound/index.js';
import { PLACES } from '../sound/places.js';
import { createBuehne, GRUPPEN, ORTE, GEFECHT } from './szenen.js';

const $ = (id) => document.getElementById(id), bus = createBus(), buehne = createBuehne(bus), { me } = buehne;
const el = (tag, cls = '', text = '') => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
const icon = (id) => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), u = document.createElementNS('http://www.w3.org/2000/svg', 'use'); u.setAttribute('href', '#' + id); s.setAttribute('aria-hidden', 'true'); s.append(u); return s; };
const zufall = (a, b) => a + (b - a) * Math.random(), handy = matchMedia('(hover: none) and (pointer: coarse)').matches;

/* -------------------------------------------------------------------- Merken */
const STORE = 'hops-klangprobe', merk = { urteil: {}, gehoert: {}, fehlt: '', geraet: Math.random().toString(36).slice(2, 10) };
try { const alt = JSON.parse(localStorage.getItem(STORE)); for (const k in merk) if (alt && typeof alt[k] === typeof merk[k]) merk[k] = alt[k]; } catch { /* ohne Speicher gilt es bis zum Neuladen */ }
const sichern = () => { try { localStorage.setItem(STORE, JSON.stringify(merk)); } catch { /* dann eben nicht */ } };

/* --------------------------------------------------------------------- Klang */
// Hintergrund: Die Maschine lädt die fernen Klänge der Karte und räumt sie wieder weg, wann einer kommt, sagt aber diese Seite (every = nie).
// Unbekannte Karte heißt hier Stille.
const orte = { '*': { loop: '', far: [] } };
for (const o of ORTE) {
  o.karte = PLACES[o.id] ? o.id : Object.keys(PLACES).find((id) => PLACES[id].loop === o.schleife) ?? o.id;
  const P = PLACES[o.karte] ?? { loop: o.schleife, far: [] };
  o.fern = P.far ?? []; o.klang = orte[o.karte] = { ...P, gain: 1, far: o.fern.map((a) => ({ ...a, every: [1e6, 1e6] })) };
  o.braucht = [P.loop]; o.ort = true;
}
// Was am Kai dauernd klingt, steht wie ein Fahrzeug auf jeder Karte und schweigt, bis es dran ist (on). So muss die Maschine dafür nicht die Karte wechseln, und es klingt sofort
const NAH = 4; // so viel lauter als im Spiel, mehr nimmt sie an einem Ort nicht an
const kai = GRUPPEN.flatMap((g) => g.tafeln).filter((t) => t.schleife).map((t) => Object.assign(t, { ort: true, stelle: { x: t.wo[0], y: t.wo[1], z: t.wo[2], on: false } })), movers = kai.map((t) => ({ sound: t.schleife, gain: NAH, at: [t.stelle] }));
const sound = createSound({ bus, me: () => me, staff: {}, places: orte });
const RAEUME = [['draussen', 'Draußen', null], ['container', 'Container', [0.6, 0.4]], ['unterfuehrung', 'Unterführung', [2.4, 0.5]], ['halle', 'Halle', [2.2, 0.4]]];
let raum = 'draussen', wach = false, an = null, naechster = 0; // an = der Hintergrund, der gerade läuft
const hallen = () => { const [, , werte] = RAEUME.find(([id]) => id === raum); sound.echo?.(...(werte ?? [null])); };
const hier = () => ({ id: an?.karte ?? 'stille', name: '', water: { y: -1 }, env: { movers } });
sound.setWorld({ map: hier() });
const RUHE = { left: 0, timed: false };

// Muss im Klick passieren, vorher darf keine Seite Ton machen
function wecken() {
  try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { /* nur iPhone: Ton auch bei stumm geschaltetem Handy */ }
  sound.unlock();
  if (wach) return 0;
  wach = true;
  sound.setVolume(handy ? 1 : 0.8);
  hoeren(0.016); hallen();
  for (const bus of ['waffen', 'schritte', 'umgebung']) sound.setVolume(1, bus); // die Maschine kommt aus der leisen Menü-Mischung und bräuchte sonst eine Sekunde
  return 0.25;
}
function hoeren(dt) { const s = me.s; sound.listener(s.x, s.y + 1.62, s.z, 0, 0); sound.update(dt, me, buehne.alle, RUHE); }
// Was noch klingt oder geplant ist, macht dem Nächsten Platz. Schleifen blenden von selbst aus
let fest = false; // Mitternacht läutet eine Minute nach. Hier hört sie auf, sobald etwas anderes drankommt
function feierabend() { if (!fest) return; fest = false; sound.setWorld({ map: hier() }); for (const T of tafeln) T.bestellt = false; }
function raeumen() {
  feierabend(); sound.forget?.();
  for (const v of [...sound.voices]) if (!v.src.loop && v.kind.bus !== 'umgebung') { const t = v.src.context.currentTime; v.gain.cancelScheduledValues(t); v.gain.setTargetAtTime(0, t, 0.02); v.src.stop(t + 0.12); }
}
// Seltenes rechnet die Maschine erst auf Bestellung
const bestellen = (t) => { for (const n of t.braucht) if (!sound.has(n)) sound.load(n); };
const fertig = (t) => t.braucht.every((n) => sound.has(n));

/* -------------------------------------------------------------------- Tafeln */
const tafeln = []; // { t, li, name, info, da }
let wartet = null, seit = 0, laeuft = null;

function bau(t, voll) {
  const li = el('li', 'tafel'), knopf = el('button', 'spiel'), name = el('span', 'name'), info = el('small', '', t.info ?? t.laeufe?.[0].info ?? '');
  const T = { t, li, info, voll, da: true, lauf: 0 };
  knopf.type = 'button'; knopf.append(t.ort ? el('i', 'lampe') : icon('dreieck'), name, el('i', 'balken'));
  name.append(el('b', '', t.name)); if (info.textContent) name.append(info);
  knopf.setAttribute('aria-label', `${voll} ${t.ort ? 'an und aus' : 'abspielen'}`);
  knopf.addEventListener('click', () => tippen(T));
  if (t.farbe) { li.style.setProperty('--k', t.farbe[0]); if (t.farbe[1]) li.style.setProperty('--i', t.farbe[1]); }
  li.append(knopf);
  for (const [art, wort] of [['geil', 'geil'], ['nervt', 'nervt']]) {
    const k = el('button', 'urteil ' + art);
    k.type = 'button'; k.title = wort; k.setAttribute('aria-label', `${voll}: ${wort}`); k.append(icon('daumen'));
    k.addEventListener('click', () => { if (merk.urteil[t.id]?.wie === art) delete merk.urteil[t.id]; else merk.urteil[t.id] = { wie: art, wo: raum }; sichern(); malen(T); zaehlen(); ablegen(); });
    li.append(k); T[art] = k;
  }
  tafeln.push(T); malen(T);
  return li;
}
function malen(T) {
  const wie = merk.urteil[T.t.id]?.wie;
  for (const art of ['geil', 'nervt']) T[art].setAttribute('aria-pressed', wie === art);
  T.li.dataset.urteil = wie ?? '';
}
function stapel(g) {
  const s = el('section', 'stapel ' + g.id), h = el('h2', '', g.name), ul = el('ul');
  if (g.slot !== undefined) { const I = WEAPON_ICONS[g.slot], z = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); z.setAttribute('viewBox', I.viewBox); z.setAttribute('aria-hidden', 'true'); p.setAttribute('d', I.path); p.setAttribute('fill-rule', 'evenodd'); z.append(p); h.append(z); }
  if (g.info) h.append(el('small', '', g.info));
  for (const t of g.tafeln) ul.append(bau(t, t.lang ?? (g.slot !== undefined ? `${g.name}: ${t.name}` : t.name)));
  s.append(h, ul); $('hof').append(s);
}

function tippen(T) {
  const { t } = T, vor = wecken();
  if (!merk.gehoert[t.id]) { merk.gehoert[t.id] = 1; sichern(); }
  if (t.ort) return umschalten(T);
  if (t.ansager) return ansagen(T, vor);
  if (!(t.flink && laeuft === T)) raeumen(); // Einzelschüsse dürfen übereinander klingen, so wie im Spiel
  if (fertig(t)) spielen(T, vor); else { ruhe(); wartet = T; seit = 0; T.li.classList.add('wartet'); bestellen(t); }
}
function ruhe() { buehne.halt(); wartet?.li.classList.remove('wartet'); wartet = null; }
function spielen(T, vor = 0) {
  ruhe();
  const { t } = T, lauf = t.laeufe?.[T.lauf++ % t.laeufe.length];
  if (lauf) T.info.textContent = lauf.info;
  laeuft = T;
  const sec = buehne.start(lauf?.szene ?? t.szene, () => { T.li.classList.remove('an'); if (T === kampf) stand(''); feierabend(); }, vor);
  fest = !!t.fest;
  leuchten(T, sec + vor);
}
// Balken von vorn, auch wenn dieselbe Tafel noch läuft
function leuchten(T, sec) { T.li.style.setProperty('--sec', sec + 's'); T.li.classList.remove('an'); void T.li.offsetWidth; T.li.classList.add('an'); }

// Hafen-Ansager: jeder Tipp ein anderer Spruch, erst wenn alle dran waren, kommt einer wieder
let sprueche = [], VOICE = null;
async function ansagen(T, vor) {
  ruhe(); raeumen(); laeuft = T; T.li.classList.add('wartet');
  VOICE ??= (await import('../sound/voice.js')).VOICE;
  if (!sprueche.length) { for (const n in VOICE) VOICE[n].text.forEach((text, v) => sprueche.push({ n, v, text })); for (let i = sprueche.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [sprueche[i], sprueche[j]] = [sprueche[j], sprueche[i]]; } }
  const s = sprueche.pop(), t = { braucht: [s.n] };
  bestellen(t);
  const sec = VOICE[s.n].sec;
  wartet = { t, li: T.li, dann: () => { T.li.classList.remove('wartet'); T.info.textContent = `„${s.text}“`; sound.play(s.n, { only: (v) => v === s.v, delay: vor }); leuchten(T, sec); setTimeout(() => { if (laeuft === T) T.li.classList.remove('an'); }, sec * 1000); } };
  seit = 0;
}

// Hintergrund einer Karte: läuft, bis man ihn wieder ausmacht, auch unter den anderen Szenen
function umschalten(T) {
  const o = T.t, vorher = tafeln.find((x) => x.t === an);
  vorher?.li.classList.remove('an'); vorher?.li.classList.remove('wartet');
  const war = an?.karte;
  an = an === o ? null : o;
  if (an) { T.li.classList.add('an'); naechster = 1.2; }
  for (const t of kai) t.stelle.on = t === an;
  if (an?.karte === war) return;
  sound.setWorld({ map: hier() });
  if (an?.karte) bestellen(an); // sonst stellt er sich hinter dem Vorrat an
  for (const x of tafeln) x.bestellt = false; // beim Kartenwechsel räumt die Maschine das Regal auf
}
// Ferne Klänge in ihrem natürlichen Takt, nur der erste kommt gleich. Allein ist der Hintergrund lauter als im Spiel, sonst hört man ihn am Handy nicht
let solo = 1;
function fern(dt) {
  if (!an?.karte) return;
  solo += ((buehne.laeuft ? 1 : handy ? 8 : 5) - solo) * Math.min(1, dt * 5);
  an.klang.gain = solo;
  if (!an.fern.length || (naechster -= dt) > 0) return;
  const a = an.fern[Math.floor(Math.random() * an.fern.length)], w = Math.random() * 6.28, r = zufall(...(a.r ?? [20, 60]));
  if (!sound.has(a.name)) { naechster = 0.5; return; }
  naechster = Math.min(9, zufall(...(a.every ?? [15, 45])) / an.fern.length);
  sound.play(a.name, { pos: { x: me.s.x + Math.cos(w) * r, y: zufall(...(a.y ?? [4, 20])), z: me.s.z + Math.sin(w) * r }, gain: (a.gain ?? 1) * zufall(0.5, 1) * solo });
}

/* ------------------------------------------------------------------- Gefecht */
const kampf = { t: GEFECHT, li: $('gefecht'), lauf: 0, info: { textContent: '' } };
$('gefecht').addEventListener('click', () => { const vor = wecken(); if (laeuft === kampf && buehne.laeuft) { raeumen(); return ruhe(); } raeumen(); if (fertig(GEFECHT)) spielen(kampf, vor); else { ruhe(); wartet = kampf; seit = 0; $('gefecht').classList.add('wartet'); } });
bus.on('szene', (e) => { if (e.text) stand(e.text); if (e.spruch) sound.play(e.spruch, e.wo && { pos: e.wo, gain: NAH }); });

/* ----------------------------------------------------------------- Bewertung */
const alleTafeln = () => tafeln, liste = (wie) => alleTafeln().filter((T) => merk.urteil[T.t.id]?.wie === wie);
function zaehlen() {
  const g = liste('geil').length, n = liste('nervt').length, leer = !g && !n;
  $('bilanz').textContent = leer ? 'Verteil Daumen' : [g ? `${g} geil` : '', n ? `${n} ${n === 1 ? 'nervt' : 'nerven'}` : ''].filter(Boolean).join(', ');
  $('leiste').classList.toggle('leer', leer && !merk.fehlt.trim());
}
function bericht() {
  const satz = (wie) => liste(wie).map((T) => T.voll + (merk.urteil[T.t.id].wo !== 'draussen' ? ` (Raum: ${RAEUME.find(([id]) => id === merk.urteil[T.t.id].wo)?.[1]})` : '')).join(', '), zeilen = [`Klangprobe Hops, ${Object.keys(merk.gehoert).length} von ${tafeln.length} angehört.`];
  if (satz('geil')) zeilen.push(`Geil: ${satz('geil')}.`);
  if (satz('nervt')) zeilen.push(`Nervt: ${satz('nervt')}.`);
  if (merk.fehlt.trim()) zeilen.push(`Was fehlt: ${merk.fehlt.trim()}`);
  return zeilen.join('\n');
}
let zurueck = 0;
function melden(text) { $('kopieren').textContent = text; clearTimeout(zurueck); zurueck = setTimeout(() => { $('kopieren').textContent = 'Für Claude kopieren'; }, 3500); }
async function kopieren() {
  if ($('leiste').classList.contains('leer')) return melden('Erst was bewerten');
  const text = bericht(), feld = $('text');
  feld.value = text;
  try { await navigator.clipboard.writeText(text); } catch {
    $('ersatz').hidden = false; feld.focus(); feld.select();
    let ok = false; try { ok = document.execCommand('copy'); } catch { /* dann eben von Hand */ }
    if (!ok) return;
    $('ersatz').hidden = true;
  }
  melden('Kopiert, ab in den Chat');
}
$('kopieren').addEventListener('click', kopieren);
$('zu').addEventListener('click', () => { $('ersatz').hidden = true; });
$('fehlt').value = merk.fehlt;
$('fehlt').addEventListener('input', () => { merk.fehlt = $('fehlt').value; sichern(); zaehlen(); ablegen(); });

/* -------------------------------------------------------------------- Ablage */
// Auf claude.ai landet jede Bewertung von selbst in der Ablage dieser Seite, je Gerät ein Blatt. Geht das nicht, bleibt der Knopf zum Kopieren
let blatt = null, uhr = 0, unterwegs = false, offen = false;
function post(text) { $('leiste').classList.toggle('post', !!text); $('post').textContent = text; }
function ablegen() { if (!blatt) return; offen = true; clearTimeout(uhr); uhr = setTimeout(raus, 600); }
async function raus() {
  if (unterwegs) return;
  unterwegs = true;
  while (offen && blatt) {
    offen = false;
    try {
      await blatt.set({ wann: new Date().toISOString(), womit: handy ? 'Handy' : 'Rechner', urteil: { ...merk.urteil }, gehoert: Object.keys(merk.gehoert), fehlt: merk.fehlt.trim(), text: bericht() });
      post($('leiste').classList.contains('leer') ? 'Landet direkt bei Claude' : 'Liegt schon bei Claude');
    } catch { blatt = null; post(''); }
  }
  unterwegs = false;
}
globalThis.claude?.use?.('db').then((db) => {
  if (!db) return;
  blatt = db.doc('daumen/' + merk.geraet); sichern(); post('Landet direkt bei Claude');
  if (!$('leiste').classList.contains('leer')) ablegen();
}, () => {});

/* -------------------------------------------------------------------- Aufbau */
for (const g of GRUPPEN) stapel(g);
stapel({ id: 'orte', name: 'Hintergrund', info: 'Lauter als im Spiel. Läuft, bis du nochmal tippst.', tafeln: ORTE });
if (sound.echo || new URLSearchParams(location.search).has('wo')) {
  $('wo').hidden = false;
  for (const [id, name] of RAEUME) {
    const l = el('label'), r = el('input');
    r.type = 'radio'; r.name = 'wo'; r.checked = id === raum;
    r.addEventListener('change', () => { wecken(); raum = id; hallen(); probe = 4; geduld = 3; });
    l.append(r, el('span', '', name)); $('wo').append(l);
  }
}
zaehlen();

let gesagt = '';
function stand(text) { gesagt = text; }
let last = 0, takt = 0, bereit = false, probe = 0, geduld = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min((now - last) / 1000, 0.1);
  last = now;
  buehne.weiter(dt); fern(dt); hoeren(dt); schaukeln(dt);
  if (wartet && (fertig(wartet.t) || ((seit += dt) > 4 && sound.ready >= 1))) { const w = wartet; if (w.dann) { wartet = null; w.dann(); } else spielen(w); }
  // Neuer Raum: gleich noch einmal dasselbe, damit man den Unterschied hört. Der Hall dafür wird erst gerechnet
  if (probe && (sound.ready >= 1 || (geduld -= dt) < 0) && !--probe && !buehne.laeuft && !wartet) { const T = laeuft && laeuft !== kampf && laeuft.t.braucht ? laeuft : tafeln[0]; if (T.t.laeufe) T.lauf--; raeumen(); tippen(T); }
  if ((takt -= dt) > 0) return;
  takt = 0.15;
  const k = sound.ready;
  if (k >= 1) bereit = true;
  $('fuell').style.setProperty('--k', bereit ? 1 : k);
  const text = gesagt || (wartet === kampf ? `Moment noch, ${Math.round(k * 100)} % sind gerechnet` : bereit ? (handy ? 'Alles da. Nichts zu hören? Handy lauter.' : 'Alles da. Kopfhörer auf und antippen.') : `Klänge werden gerechnet: ${Math.round(k * 100)} %`);
  if ($('stand').textContent !== text) $('stand').textContent = text;
  let naechste = null;
  for (const T of tafeln) {
    const da = T.t.ansager || T.t.ort ? true : fertig(T.t);
    if (da !== T.da) { T.da = da; T.li.classList.toggle('bald', !da); }
    if (!da && !T.bestellt) naechste ??= T;
  }
  if (wach && bereit && !wartet && !probe && naechste) { naechste.bestellt = true; bestellen(naechste.t); } // Seltenes nach und nach auf Vorrat, eine Tafel nach der anderen
}

// Der Container am Kran schaukelt mit, wenn es knallt
let winkel = 0, schwung = 0;
const ruhig = matchMedia('(prefers-reduced-motion: reduce)');
const stoss = (k) => { schwung += k * (Math.random() < 0.5 ? -1 : 1); };
bus.on('shot', (e) => stoss(e.id === 'me' ? [6, 26, 34, 18, 10][e.slot] : 2)); bus.on('boom', (e) => stoss(e.sky ? 14 : Math.min(60, 420 / (6 + Math.hypot(e.x - me.s.x, e.z - me.s.z))))); bus.on('hurt', () => stoss(20));
function schaukeln(dt) {
  if (ruhig.matches || (Math.abs(winkel) < 0.005 && Math.abs(schwung) < 0.05)) return;
  schwung += (-38 * winkel - 1.6 * schwung) * dt; winkel += schwung * dt; if (Math.abs(winkel) > 2.4) { winkel = 2.4 * Math.sign(winkel); schwung *= -0.3; }
  $('schild').style.setProperty('--winkel', winkel.toFixed(3) + 'deg');
}
requestAnimationFrame((t) => { last = t; frame(t); });
globalThis.K = { sound, bus, buehne, tafeln, merk, bericht, kampf }; // für Prüfungen
