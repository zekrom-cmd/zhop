// Baut den Trailer aus dem echten Spiel: node tools/trailer.mjs [entwurf|fertig] ausgabe.mp4
//   entwurf  480 × 270, 15 Bilder je Sekunde, dazu ein Bilderbogen (ausgabe-bogen.jpg)
//   fertig   1280 × 720, 60 Bilder je Sekunde, H.264 und AAC, unter 45 MB
// Drehbuch: tools/trailer/szenen.mjs. Ablauf: Wege rechnen (wege.mjs), Kämpfe suchen, Ton in Echtzeit der Tonspur, Bilder in Stücken (lauf.mjs), ffmpeg.
// Alles liegt zwischendurch in einem Ordner. Bricht der Lauf ab, macht derselbe Befehl dort weiter, wo er war.
//   TRAILER_ORDNER    Ordner für Zwischenstände (sonst /tmp/hops-trailer)
//   TRAILER_BROWSER   so viele Browser gleichzeitig (sonst 2)
//   TRAILER_VORSPANN  Befehl vor jedem Browser, zum Beispiel eine Warteschlange
//   TRAILER_NUR       nur diese Szenen, mit Komma getrennt (zum Ausprobieren, ohne Ton)
import { execFile, execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SCHLAG, SCHLAEGE, SZENEN } from './trailer/szenen.mjs';

const [modus, ausgabe] = process.argv.slice(2), t0 = Date.now(), wurzel = fileURLToPath(new URL('..', import.meta.url)), hier = join(wurzel, 'tools/trailer');
if (!['entwurf', 'fertig'].includes(modus) || !ausgabe?.endsWith('.mp4')) { console.error('So geht es: node tools/trailer.mjs [entwurf|fertig] ausgabe.mp4'); process.exit(2); }
const M = modus === 'fertig' ? { fps: 60, scale: 1, qualitaet: 'hoch', jpeg: 93, b: 1280, h: 720 } : { fps: 15, scale: 0.375, qualitaet: 'niedrig', jpeg: 88, b: 480, h: 270 };
const ordner = resolve(process.env.TRAILER_ORDNER ?? '/tmp/hops-trailer'), ziel = resolve(ausgabe), nur = process.env.TRAILER_NUR?.split(','), browser = Number(process.env.TRAILER_BROWSER ?? 2);
const uhr = () => { const s = Math.round((Date.now() - t0) / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }, sage = (...x) => console.log(uhr(), ...x);
mkdirSync(ordner, { recursive: true });

/* ------------------------------------------------------ Stand des Spiels */
const dateien = (d) => readdirSync(d).sort().flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? (['vendor', 'demo', 'test', 'tools'].includes(f) ? [] : dateien(p)) : /\.(js|mjs)$/.test(f) ? [p] : []; });
const marke = (...x) => { const h = createHash('sha1'); for (const v of x) h.update(typeof v === 'string' ? v : JSON.stringify(v)); return h.digest('hex').slice(0, 10); };
const inhalt = (p) => readFileSync(p, 'utf8'), spiel = marke(...[...dateien(join(wurzel, 'js')), ...dateien(join(wurzel, 'modules'))].map(inhalt)), seite = inhalt(join(hier, 'seite.js')), laeufer = marke(seite, inhalt(join(hier, 'zufall.js')));
const sucher = marke(seite.slice(seite.indexOf('async function aufbau'), seite.indexOf('export async function szene')), seite.slice(seite.indexOf('/* ---------------------------------------------------------- Kämpfe'), seite.indexOf('// Läuft das Spiel noch')));

/* ----------------------------------------------------------------- Helfer */
const lauf = (befehl, args, zeit = 900e3) => new Promise((gut) => execFile(befehl, args, { maxBuffer: 1e8, timeout: zeit }, (e, o, r) => { const text = (o + (e ? `\n${r}` : '')).trim(); if (text) console.log(text.split('\n').map((z) => `     ${z}`).join('\n')); gut(!e); }));
const chrome = (auftrag, name) => { const f = join(ordner, `auftrag-${name}.json`), v = process.env.TRAILER_VORSPANN?.split(' ') ?? []; writeFileSync(f, JSON.stringify(auftrag)); const [b, ...a] = [...v, process.execPath, join(hier, 'lauf.mjs'), f]; return lauf(b, a); };
async function gleichzeitig(liste, n, fn) { const rest = [...liste]; await Promise.all(Array.from({ length: n }, async () => { while (rest.length) await fn(rest.shift()); })); }
const lies = (f) => JSON.parse(readFileSync(f, 'utf8'));
const ff = (...a) => execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...a], { stdio: ['ignore', 'inherit', 'inherit'] });

/* ---------------------------------------------------- 1. Wege und Kämpfe */
SZENEN.forEach((s, i) => { if (s.von !== (SZENEN[i - 1]?.bis ?? 0) || (i === SZENEN.length - 1 && s.bis !== SCHLAEGE)) { console.error(`Drehbuch: Vor oder nach ${s.id} ist eine Lücke.`); process.exit(2); } });
const alle = SZENEN.filter((s) => !nur || nur.includes(s.id)).map((s) => ({ ...s, sek: (s.bis - s.von) * SCHLAG, seed: s.seed ?? 1000 + s.von }));
const bandDatei = (s) => join(ordner, `${s.id}-${marke({ ...s, text: 0, kamera: 0, stufe: 0 }, spiel, s.kampf ? sucher : inhalt(join(hier, 'wege.mjs')))}.json`);
const wege = alle.filter((s) => !s.kampf && !existsSync(bandDatei(s))), kaempfe = alle.filter((s) => s.kampf && !existsSync(bandDatei(s)));
if (wege.length) sage(`rechne ${wege.length} Wege`);
await gleichzeitig(wege, 3, async (s) => { const f = join(ordner, `weg-${s.id}.json`); writeFileSync(f, JSON.stringify(s)); await lauf(process.execPath, [join(hier, 'wege.mjs'), f, bandDatei(s)], 300e3); });
if (kaempfe.length) sage(`suche ${kaempfe.length} Kämpfe`);
const paare = (l) => l.flatMap((s, i) => (i % 2 ? [] : [l.slice(i, i + 2)]));
for (let v = 0; v < 3; v++) await gleichzeitig(paare(kaempfe.filter((s) => !existsSync(bandDatei(s)))), browser, (l) => chrome({ art: 'suche', szenen: l.map((s) => ({ ...s, seed: s.seed + v * 5000, ausgabe: bandDatei(s) })) }, l[0].id)); // findet sich nichts, dann mit neuen Startwerten
for (const s of alle) if (!existsSync(bandDatei(s))) { console.error(`Szene ${s.id} ist nicht fertig geworden.`); process.exit(1); }
const szenen = alle.map((s) => ({ ...lies(bandDatei(s)), text: s.text, kamera: s.kamera, stufe: s.stufe }));

/* ------------------------------------------------------------- 2. Bilder */
// Jede Szene hat einen eigenen Ordner, benannt nach allem, wovon ihre Bilder abhängen. Wer eine Szene ändert, rechnet nur sie neu
const k0 = (s) => Math.round(s.von * SCHLAG * 60), schritt = 60 / M.fps, laenge = SCHLAEGE * SCHLAG, maler = marke(seite.slice(0, seite.indexOf('/* ---------------------------------------------------------- Kämpfe')), seite.slice(seite.indexOf('// Läuft das Spiel noch'), seite.indexOf('/* --------------------------------------------------------------- Tonspur')), inhalt(join(hier, 'zufall.js')));
const plan = szenen.map((s) => { const e = Math.round(s.bis * SCHLAG * 60), dort = join(ordner, `${modus}-${s.id}-${marke(s, spiel, maler, M)}`); mkdirSync(dort, { recursive: true }); return { id: s.id, spiel: s, k0: k0(s), ordner: dort, erstes: Math.ceil(k0(s) / schritt), letztes: Math.ceil(e / schritt) }; });
const bild = (p, i) => join(p.ordner, `b${String(i).padStart(5, '0')}.jpg`), fehlt = (p) => { const l = []; for (let i = p.erstes; i < p.letztes; i++) if (!existsSync(bild(p, i))) l.push(i); return l; };
const offen = () => plan.reduce((n, p) => n + fehlt(p).length, 0);
async function male() {
  // Jeder Browser bekommt eigene Szenenstücke. Große Szenen werden geteilt, damit die letzten Bilder nicht an einem hängen
  for (let runde = 0; offen() && runde < 60; runde++) {
    const n0 = offen(), teile = [];
    for (const p of plan) { const l = fehlt(p), g = modus === 'fertig' ? 45 : 60; for (let i = 0; i < l.length; i += g) teile.push({ ...p, erstes: l[i], letztes: l[Math.min(l.length, i + g) - 1] + 1 }); }
    sage(`${n0} Bilder offen, ${teile.length} Stücke`);
    const rest = [...teile];
    await Promise.all(Array.from({ length: browser }, async (_, b) => { // jeder Lauf nimmt so viele Stücke, wie er in seiner Zeit wohl schafft
      while (rest.length) { const nimm = rest.splice(0, modus === 'fertig' ? 4 : 5); await chrome({ art: 'bild', szenen: nimm, zeit: 138, ...M }, `bild-${b}`); }
    }));
    if (offen() >= n0) { console.error('Es kommen keine neuen Bilder mehr dazu, ich höre auf.'); process.exit(1); }
  }
}

/* ---------------------------------------------------------------- 3. Ton */
// Klänge in Gruppen von Szenen, danach die Musik, die sich bei jedem Knall wegduckt. Beides aus dem Spiel, gemischt wie dort
const gruppen = Array.from({ length: Math.ceil(szenen.length / 5) }, (_, i) => szenen.slice(i * 5, i * 5 + 5)), klang = (g) => join(ordner, `klang-${g[0].id}-${marke(g, spiel, laeufer)}.wav`), rand = 0.3;
async function klinge() {
  if (nur) return null;
  const los = async (liste, datei, auftrag) => { for (let v = 0; v < 3; v++) await gleichzeitig(liste.filter((x) => !existsSync(datei(x))), browser, (x) => chrome({ ...auftrag(x), ausgabe: datei(x) }, `ton-${x[0]?.id ?? 'musik'}`)); for (const x of liste) if (!existsSync(datei(x))) { console.error('Der Ton ist nicht fertig geworden.'); process.exit(1); } };
  sage('nehme die Klänge auf'); await los(gruppen, klang, (g) => ({ art: 'ton', szenen: g, laenge: (Math.round(g.at(-1).bis * SCHLAG * 60) - k0(g[0])) / 60 + rand }));
  const ereignisse = gruppen.flatMap((g) => lies(`${klang(g)}.json`)), stufen = szenen.map((s) => [k0(s), s.stufe ?? 3]), auftrag = { art: 'musik', laenge: laenge + 0.6, ereignisse, stufen, tusch: SZENEN.at(-1).tusch ?? 120 }, musik = join(ordner, `musik-${marke(auftrag, spiel, laeufer)}.wav`);
  sage('nehme die Musik auf'); await los([[]], () => musik, () => auftrag);
  const ton = join(ordner, `ton-${marke(musik, gruppen.map(klang))}.wav`), n = gruppen.length;
  ff('-ss', String(4 / 60), '-i', musik, ...gruppen.flatMap((g) => ['-i', klang(g)]), '-filter_complex', `${gruppen.map((g, i) => `[${i + 1}:a]adelay=delays=${Math.round(k0(g[0]) / 60 * 1000)}:all=1[k${i}];`).join('')}[0:a]${gruppen.map((_, i) => `[k${i}]`).join('')}amix=inputs=${n + 1}:duration=first:normalize=0`, '-c:a', 'pcm_f32le', ton);
  return ton;
}
const ton = await klinge(); // erst der Ton, er ist schnell fertig. Fehlt etwas, fällt es vor den vielen Bildern auf
await male();

/* ----------------------------------------------------- 4. Zusammensetzen */
const liste = plan.flatMap((p) => Array.from({ length: p.letztes - p.erstes }, (_, i) => bild(p, p.erstes + i))), text = join(ordner, 'bilder.txt');
writeFileSync(text, liste.map((f) => `file '${f}'\nduration ${1 / M.fps}`).join('\n'));
const rein = ['-f', 'concat', '-safe', '0', '-r', String(M.fps), '-i', text], raus = ['-c:v', 'libx264', '-preset', modus === 'fertig' ? 'slow' : 'veryfast', '-crf', modus === 'fertig' ? '18' : '27', '-maxrate', '7M', '-bufsize', '14M', '-vf', `scale=${M.b}:${M.h}:flags=lanczos`, '-pix_fmt', 'yuv420p', '-r', String(M.fps), '-movflags', '+faststart'];
// Lautstärke wie bei Videos üblich (-14 LUFS). Erst messen, dann einmal gleichmäßig lauter oder leiser, damit die Abmischung des Spiels bleibt
const laut = () => { const f = 'loudnorm=I=-14:TP=-1.5:LRA=20', r = spawnSync('ffmpeg', ['-hide_banner', '-i', ton, '-af', `${f}:print_format=json`, '-f', 'null', '-'], { encoding: 'utf8' }), m = JSON.parse(r.stderr.slice(r.stderr.lastIndexOf('{'), r.stderr.lastIndexOf('}') + 1)); return `${f}:linear=true:measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}:offset=${m.target_offset}`; };
sage('setze zusammen');
if (nur) ff(...rein, ...raus, ziel);
else ff(...rein, '-i', ton, ...raus, '-af', `${laut()},afade=t=out:st=${(laenge - 0.25).toFixed(2)}:d=0.25`, '-ar', '48000', '-c:a', 'aac', '-b:a', '192k', '-shortest', ziel);
if (modus === 'entwurf') { const bogen = ziel.replace(/\.mp4$/, '-bogen.jpg'), n = Math.ceil(liste.length / 5); ff(...rein, '-vf', `select='not(mod(n\\,5))',scale=320:-1,tile=9x${Math.ceil(n / 9)}`, '-frames:v', '1', '-fps_mode', 'passthrough', '-q:v', '3', bogen); sage('Bilderbogen', bogen); }
sage(`${ziel}: ${(statSync(ziel).size / 1e6).toFixed(1)} MB, ${(liste.length / M.fps).toFixed(1)} s, ${liste.length} Bilder`);
