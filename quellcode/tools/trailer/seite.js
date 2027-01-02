// Läuft in der Seite des Spiels: spielt eine Szene nach festem Band ab, Bild für Bild. Zeit kommt nur aus bild(), Zufall nur aus zufall.js.
import { strom, TASTEN, lies, packe } from './zufall.js';
import { THREE } from '../../js/lib.js';
import { KISTE } from './kiste.js';

const H = globalThis.HOPS, FPS = 60, TICK = 1 / 128, $ = (s) => document.querySelector(s);
const deko = strom(1), spiel = strom(1), lerp = (a, b, k) => a + (b - a) * k, clamp = (x, a, b) => Math.min(b, Math.max(a, x)), weich = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
const stimme = H.settings.voice; let S = null, k = 0, t = 0, tick = 0, spur = null, uhr = 0, tafel = null, patzer = [];

/* ------------------------------------------------------- einmal je Seite */
const CSS = `.hu-rang,.hu-feed,.hu-zeit,.hu-nach,.hu-stempel,.hu-marke,.hu-ziel,#show,#coach,#strafe,#blitz,#blitzlicht,#tips,#touch,#schein,#boot,.tipp{display:none!important}
body.tr-aussen .hu:not(#tr),body.tr-aussen .hu:not(#tr) *{visibility:hidden!important}
#tr{z-index:20;transition:none}
#tr .hu-box{position:absolute;width:auto;display:inline-block;transition:none;will-change:transform}
#tr .hu-front{position:relative;display:inline-flex;height:100%;padding:calc(var(--u)*16) calc(var(--u)*46) 0;overflow:visible}
#tr .hu-box b{overflow:visible;font-size:calc(var(--u)*var(--g,104));line-height:1}
#tr small{font-size:calc(var(--u)*34)}
#tr-dunkel{position:fixed;inset:0;background:#0b0f12;opacity:0;z-index:30;pointer-events:none}`;
let art = 'bild';
export function auf(o = {}) {
  art = o.art ?? 'bild';
  document.head.append(Object.assign(document.createElement('style'), { textContent: KISTE + CSS }));
  document.body.append(Object.assign(document.createElement('div'), { id: 'tr', className: 'hu' }), Object.assign(document.createElement('div'), { id: 'tr-dunkel' }));
  H.input.lock = async () => true; // kein Mausfang, kein Hinweis darauf
  if (H.tips) H.tips.update = () => {}; if (H.coach) H.coach.update = () => {};
  H.music?.dispose(); if (H.music) { H.music.update = () => {}; H.music.setScene = () => {}; } // die Musik im Video läuft über alle Schnitte durch, siehe tonspur
  if (art === 'bild' || art === 'suche') H.sound.dispose(); // sonst rechnen seine Arbeiter Klänge, die niemand hört
}
const mass = () => $('#tr').style.setProperty('--u', `${Math.max(0.5, Math.min(innerWidth / 1600, innerHeight / 900))}px`);

/* ----------------------------------------------------------------- Szene */
const eingabe = (B, i) => { const o = { f: B.f[i], r: B.r[i], yaw: B.yaw[i], pitch: B.pitch[i], slot: B.slot[i] }; for (let n = 0; n < TASTEN.length; n++) o[TASTEN[n]] = !!(B.bits[i] & (1 << n)); return o; };
const band = (o) => ({ ...o, f: lies(o.f, Float64Array), r: lies(o.r, Float64Array), yaw: lies(o.yaw, Float64Array), pitch: lies(o.pitch, Float64Array), bits: lies(o.bits, Uint16Array), slot: lies(o.slot, Int8Array), blick: lies(o.blick, Float32Array), ort: o.ort && lies(o.ort, Float32Array) });
// Suche und Wiedergabe fangen genau gleich an: Karte, Runde, Gegner, Startwert
async function aufbau(s) {
  S = s; k = 0; t = 0; tick = 0; patzer = []; mass();
  globalThis.TRAILER_STILL = true; tafel?.remove(); tafel = null; $('#tr-dunkel').style.opacity = 0;
  globalThis.TRAILER_ZEIT.stelle(S.uhrzeit ?? [2026, 5, 20, 15]); if (S.uhrzeit) globalThis.TRAILER_ZEIT.weiter(-S.ab * 1000 * (S.tempoUhr ?? 1)); // uhrzeit gilt für das erste gezeigte Bild
  Object.assign(H.settings, { name: 'DU', fov: S.fov ?? 105, shake: 0.7, tips: false, feed: false, strafe: false, numbers: true, flashes: true, sticker: '', voice: 0, slot: S.slot ?? 0, skin: S.skin ?? 0, bots: S.gegner ?? 0, hudSize: 1.1, difficulty: 'normal', rules: S.rules ?? 'ffa' });
  spiel.seed(S.seed ?? 1); Math.random = spiel;
  await H.play({ map: S.map, rules: S.rules ?? 'ffa', bots: S.gegner ?? 0, slot: S.slot ?? 0 });
  Math.random = deko;
  if (H.map.id !== S.map) throw new Error('Karte fehlt: ' + S.map);
  const G = H.G, me = H.me; let i = 0;
  if (S.gegner) { // dieselben Gegner, derselbe Zufall, derselbe Anfang
    for (const f of G.fighters) if (f.kind === 'bot') { const id = `g${++i}`; G.byId.delete(f.id); Object.assign(f, { id, skin: (S.von + i * 3) % 8 }); G.byId.set(id, f); if (S.namen) f.name = S.namen[i - 1]; }
    spiel.seed(S.seed); G.restart(300); if (S.twist) G.mode.apply?.(S.twist);
  }
  if (S.anfang) { Object.assign(me.s, S.anfang, { brush: null }); me.protect = 0; for (const a of ['x', 'y', 'z']) me.prev[a] = me.view[a] = me.s[a]; }
  me.name = 'DU'; H.bots.update = () => new Map();
  return G;
}
export async function szene(s) {
  const G = await aufbau(s), takt = G.tick; H.settings.voice = stimme;
  spur = { me: band(S.band) }; for (const id in S.andere) spur[id] = band(S.andere[id]);
  const gaeste = S.feier ? await fest(G) : null;
  G.tick = (dt, inputs) => {
    gaeste?.(dt, inputs);
    for (const id in spur) { const B = spur[id], n = B.f.length; inputs.set(id, tick < n ? eingabe(B, tick) : { ...eingabe(B, n - 1), jumpTap: false, fire: false, fireTap: false, hookTap: false }); }
    takt(dt, inputs); pruefe(tick++);
  };
  kamera();
  H.advance(0); for (let i = 0; i < 60; i++) { H.blind = true; H.advance(0); H.blind = false; } // Shader und Hände vorwärmen
  while (t < S.ab - 1e-6) bild(false, true);
  css(); uhr += 1e4; css(); // Meldungen der letzten Szene sind fertig ausgeblendet, bevor das erste Bild kommt
  globalThis.TRAILER_STILL = art !== 'ton'; k = 0;
  return { map: H.map.id, patzer };
}

// Feiern wie am Ende einer Runde (modules/bots/party.js), aber im Takt der Musik: ein Hüpfer alle zwei Schläge
async function fest(G) {
  const { createBots, navFor } = await import('/modules/bots/index.js'), kopf = createBots({ map: H.map, world: H.world, rng: strom(S.seed), weapons: H.logic.WEAPONS, nav: await navFor(H.map, H.world) });
  const leute = G.fighters.filter((f) => f !== H.me), ab = S.ab - 16 * 60 / 174; let da = false;
  for (const f of leute) kopf.add({ id: f.id, name: f.name });
  return (dt, inputs) => {
    const z = tick / 128;
    if (!da && z >= ab) { da = true; leute.forEach((f, i) => { if (!f.alive) G.spawn(f); const [x, y, w] = S.feier[i % S.feier.length]; Object.assign(f.s, { x, y, z: w, vx: 0, vy: 0, vz: 0 }); f.yaw = Math.PI + (i - leute.length / 2) * 0.3; }); kopf.update(dt, G.fighters, (z - ab) * 87 / 124); kopf.setPhase('end'); }
    if (da) for (const [id, e] of kopf.update(dt, G.fighters, (z - ab) * 87 / 124)) if (id !== 'me') inputs.set(id, e);
  };
}

/* ---------------------------------------------------------- Kämpfe suchen */
// Ein sehr guter Bot in deiner Haut spielt ein paar kurze Runden gegen schwächere. Aufgenommen wird die Runde, in der am meisten passt.
//   kampf: { waffe, zahl: Abschüsse im Ausschnitt, tags: was dabei sein soll, auf: Schlag, auf dem der (erste) Abschuss liegt, weit: Wunschabstand,
//            nah: so viel zählt, dass Gegner groß im Bild sind, reicht: ab diesem Wert ist die Suche zu Ende }
export async function suche(s) {
  const { createBots, navFor } = await import('/modules/bots/index.js'), K = s.kampf, SCHLAG = 60 / 174, dauer = K.dauer ?? 22, n = dauer * 128; let beste = null, abschuesse = 0, runden = 0; const uhr0 = performance.now();
  const erstes = Math.round(s.von * SCHLAG * 60), auf = Math.round((s.von + K.auf) * SCHLAG * 60) - erstes, bilder = Math.round(s.bis * SCHLAG * 60) - erstes;
  for (let r = 0; r < 40; r++) {
    if (beste && (beste.wert > (K.reicht ?? (K.zahl > 1 ? 24 : 19)) || performance.now() - uhr0 > (s.zeit ?? 50) * 1000)) break; // gut genug, oder die Zeit ist um
    runden++;
    const S2 = { ...s, seed: s.seed + r * 101 }, G = await aufbau(S2), takt = G.tick, nav = await navFor(H.map, H.world);
    const kopf = createBots({ map: H.map, world: H.world, rng: strom(S2.seed * 3 + 1), weapons: H.logic.WEAPONS, nav, difficulty: 'normal' }), log = [], rec = {};
    kopf.add({ id: 'me', name: 'Auto', difficulty: 'gottlos', style: K.stil }); for (const f of G.fighters) if (f !== H.me) kopf.add({ id: f.id, name: f.name, difficulty: s.staerke ?? 'normal' });
    for (const f of G.fighters) rec[f.id] = { f: new Float64Array(n), r: new Float64Array(n), yaw: new Float64Array(n), pitch: new Float64Array(n), bits: new Uint16Array(n), slot: new Int8Array(n), ort: new Float32Array(n * 3), lebt: new Uint8Array(n) };
    const maske = new Proxy(H.me, { get: (o, q) => (q === 'kind' ? 'bot' : q === 'allow' ? [K.waffe] : o[q]) });
    kopf.listen(H.bus); const weg = H.bus.on('kill', (d) => log.push({ ...d, t: tick / 128, me: H.me.alive, v: Math.hypot(H.me.s.vx, H.me.s.vz), boden: H.me.s.ground, d: Math.hypot(d.x - H.me.s.x, d.y - H.me.s.y, d.z - H.me.s.z) }));
    G.tick = (dt, inputs) => {
      const L = kopf.update(dt, G.fighters.map((f) => (f === H.me ? maske : f)), G.time);
      for (const id in rec) {
        const e = L.get(id), B = rec[id]; if (!e) continue; if (id === 'me' && tick < 3) e.slot = K.waffe;
        B.f[tick] = e.f; B.r[tick] = e.r; B.yaw[tick] = e.yaw; B.pitch[tick] = e.pitch; B.slot[tick] = e.slot ?? -1; B.bits[tick] = TASTEN.reduce((a, q, i) => a | (e[q] ? 1 << i : 0), 0);
        inputs.set(id, eingabe(B, tick));
      }
      takt(dt, inputs); for (const id in rec) { const f = G.byId.get(id), p = f.s; rec[id].ort.set([p.x, p.y, p.z], tick * 3); rec[id].lebt[tick] = f.alive ? 1 : 0; } tick++;
    };
    H.blind = true; while (tick < n - 4) { t += 1 / FPS; deko.seed(S2.seed * 7919 + Math.round(t * FPS)); H.input.yaw = rec.me.yaw[Math.max(0, tick - 1)]; H.input.pitch = rec.me.pitch[Math.max(0, tick - 1)]; H.advance(1 / FPS); } H.blind = false;
    weg?.(); kopf.close?.();
    const tot = log.filter((e) => e.to === 'me').map((e) => e.t), meine = log.filter((e) => e.from === 'me' && e.to !== 'me' && e.slot === K.waffe); abschuesse += meine.length;
    // Wie weit weg ist Figur Z im Tick i? Unendlich, wenn sie nicht frei und nah an der Bildmitte zu sehen ist
    const O = rec.me.ort, B = rec.me, sieht = (Z, i) => { const x = O[i * 3], y = O[i * 3 + 1] + 1.6, z = O[i * 3 + 2], dx = Z[i * 3] - x, dy = Z[i * 3 + 1] + 1.2 - y, dz = Z[i * 3 + 2] - z, l = Math.hypot(dx, dy, dz) || 1, cp = Math.cos(B.pitch[i]), in_ = (-Math.sin(B.yaw[i]) * cp * dx + Math.sin(B.pitch[i]) * dy - Math.cos(B.yaw[i]) * cp * dz) / l; return in_ > 0.8 && !(H.world.ray(x, y, z, dx / l, dy / l, dz / l, l - 0.4).t < l - 0.5) ? l : Infinity; };
    for (const e of meine) {
      const f0 = Math.round(e.t * 60) - auf, ab = f0 / 60, ende = (f0 + bilder) / 60; if (ab < 0.6 || ende > dauer - 0.6) continue;
      if (tot.some((z) => z > ab - 0.5 && z < ende + 0.1) || (tot.some((z) => z < ab && z > ab - 3.2))) continue; // Tod und Wiedereinstieg bleiben draußen
      const mit = meine.filter((x) => x.t > ab + 0.2 && x.t < ende - 0.25), tags = mit.flatMap((x) => x.tags), i0 = Math.round(ab * 128), i1 = Math.round(ende * 128);
      let strecke = 0, dreh = 0; for (let i = i0; i < i1; i += 8) { strecke += Math.hypot(O[i * 3 + 3 * 8] - O[i * 3], O[i * 3 + 2 + 3 * 8] - O[i * 3 + 2]); dreh += Math.max(0, Math.abs(rec.me.yaw[i + 8] - rec.me.yaw[i]) - 0.35); }
      // Das Ziel soll man vor dem Treffer sehen: frei und nah an der Bildmitte
      let sicht = 0, proben = 0; const Z = rec[e.to]?.ort; for (let i = Math.round((e.t - 0.75) * 128); Z && i < e.t * 128 - 2; i += 8) { proben++; if (sieht(Z, i) < Infinity) sicht++; }
      // nah: Wie groß ist der größte Gegner im Bild? 1 heißt, die ganze Szene lang steht einer höchstens 3 m vor dir
      let nah = 0; if (K.nah) for (let i = i0; i < i1; i += 8) nah += Math.min(1, 3 / Math.min(...Object.keys(rec).map((id) => (id !== 'me' && rec[id].lebt[i] ? sieht(rec[id].ort, i) : Infinity)))) * 8 / (i1 - i0);
      // Nah vor einer Wand sieht man nichts
      let eng = 0, m = 0; for (let i = i0; i < i1; i += 16, m++) { const cp = Math.cos(B.pitch[i]); if (H.world.ray(O[i * 3], O[i * 3 + 1] + 1.6, O[i * 3 + 2], -Math.sin(B.yaw[i]) * cp, Math.sin(B.pitch[i]), -Math.cos(B.yaw[i]) * cp, 5).t < 4.5) eng++; }
      const wert = -eng / Math.max(1, m) * 9 + sicht / Math.max(1, proben) * 6 + Math.min(mit.length, K.zahl ?? 1) * 6 + (K.tags ?? []).reduce((a, q) => a + (tags.includes(q) ? 2.5 : 0), 0) + (e.boden ? 0 : 1.5) + Math.min(4, strecke / (ende - ab) / 4) - mit.reduce((a, x) => a + Math.abs(x.d - (K.weit ?? 12)), 0) / Math.max(1, mit.length) / (K.weit ?? 12) * 4 - dreh * 0.7 + nah * (K.nah ?? 0);
      if (!beste || wert > beste.wert) beste = { wert, nah: +nah.toFixed(2), sicht: +(sicht / Math.max(1, proben)).toFixed(2), seed: S2.seed, ab, rec, ende, mit: mit.map((x) => ({ t: +(x.t - ab).toFixed(2), tags: x.tags, d: +x.d.toFixed(0), v: +x.v.toFixed(0) })), namen: G.fighters.filter((f) => f !== H.me).map((f) => f.name) };
    }
  }
  if (!beste) return { info: { abschuesse, fehlt: true } };
  const m = Math.ceil((beste.ende + 0.5) * 128), nimm = (B) => ({ f: packe(B.f.slice(0, m)), r: packe(B.r.slice(0, m)), yaw: packe(B.yaw.slice(0, m)), pitch: packe(B.pitch.slice(0, m)), bits: packe(B.bits.slice(0, m)), slot: packe(B.slot.slice(0, m)), ort: packe(B.ort.slice(0, m * 3)), blick: packe(augen(B, m)) });
  const { rec, wert, ende, sicht, nah, ...rest } = beste, andere = {}; for (const id in rec) if (id !== 'me') andere[id] = nimm(rec[id]);
  return { info: { wert: +wert.toFixed(1), sicht, ...(s.kampf.nah ? { nah } : {}), abschuesse, runden, seed: rest.seed, ab: rest.ab, mit: rest.mit }, beste: { ...s, seed: rest.seed, ab: rest.ab, namen: rest.namen, band: nimm(rec.me), andere } };
}
// Blick im Kampf: das Zielen des Bots, ein klein wenig beruhigt
function augen(B, m) {
  const y = new Float64Array(m), o = new Float32Array(m * 2), sig = 5; y[0] = B.yaw[0]; for (let i = 1; i < m; i++) y[i] = y[i - 1] + Math.atan2(Math.sin(B.yaw[i] - B.yaw[i - 1]), Math.cos(B.yaw[i] - B.yaw[i - 1]));
  for (let i = 0; i < m; i++) { let a = 0, b = 0, g = 0; for (let j = -15; j <= 15; j++) { const q = clamp(i + j, 0, m - 1), w = Math.exp(-((j / sig) ** 2) / 2); a += y[q] * w; b += B.pitch[q] * w; g += w; } o[i * 2] = a / g; o[i * 2 + 1] = b / g; }
  return o;
}
// Läuft das Spiel noch so wie das Band? Beim Movement wird nachgeführt, im Kampf nur gemeldet.
function pruefe(i) {
  for (const id in spur) {
    const B = spur[id], f = H.G.byId.get(id); if (!B.ort || !f || i * 3 + 2 >= B.ort.length || (!S.anfang && !f.alive)) continue;
    const [x, y, z] = B.ort.subarray(i * 3, i * 3 + 3), e = Math.hypot(f.s.x - x, f.s.y - y, f.s.z - z);
    if (e > 0.03) { if (patzer.length < 40) patzer.push([id, i, +e.toFixed(2)]); if (S.anfang) Object.assign(f.s, { x, y, z }); }
  }
}
// Ein Bild weiter. malen = false rechnet nur
export function bild(malen = true, vor = false) {
  t += 1 / FPS; if (!vor) k++;
  uhr += 1000 / FPS; globalThis.TRAILER_ZEIT.weiter(1000 / FPS * (S.tempoUhr ?? 1));
  deko.seed((S.seed ?? 1) * 7919 + Math.round(t * FPS)); // je Bild neu, dann hängt nichts davon ab, was vorher gemalt wurde
  const B = spur.me, i = clamp(t * 128 - 1, 0, B.blick.length / 2 - 1.001), j = Math.floor(i), u = i - j;
  H.input.yaw = lerp(B.blick[j * 2], B.blick[j * 2 + 2], u); H.input.pitch = lerp(B.blick[j * 2 + 1], B.blick[j * 2 + 3], u);
  H.stage.time = (S.zeit0 ?? 20) + t; H.stage.frame = 0;
  H.blind = !malen; H.advance(1 / FPS); H.blind = false;
  if (!vor) schild(k / FPS);
  css();
  return k;
}
// CSS-Animationen laufen sonst nach der echten Uhr
const seit = new WeakMap();
function css() {
  for (const a of document.getAnimations()) {
    if (!seit.has(a)) { a.pause(); seit.set(a, uhr); }
    const end = a.effect?.getComputedTiming().endTime ?? 0, c = uhr - seit.get(a);
    if (c >= end && Number.isFinite(end)) a.finish(); else a.currentTime = c;
  }
}

/* ---------------------------------------------------------------- Kamera */
const NULL = { x: 0, y: 0, z: 0 }, ziel = new THREE.Vector3(), V = H.view.update, C = H.chars.update, W = H.weaponView.render;
function kamera() {
  const K = S.kamera;
  H.view.update = V; H.chars.update = C; H.weaponView.render = W; document.body.classList.toggle('tr-aussen', !!K);
  if (!K) return;
  H.chars.update = (dt, list, me, cam) => C(dt, list, null, cam); H.weaponView.render = () => {};
  H.view.update = (dt, me, yaw, pitch, o) => {
    V(dt, me, yaw, pitch, o); // die Augenhöhe im Spiel soll stimmen
    // bahn: [Sekunde, Ort, Blickpunkt, Sichtfeld, gleichmäßig?]. Ohne fest gelten beide als Abstand zu dir. Zwei Einträge zur selben Sekunde sind ein Schnitt
    const cam = H.stage.camera, p = K.fest ? NULL : me.view, z = t - S.ab, L = K.bahn; let i = 0; while (i < L.length - 2 && z > L[i + 1][0]) i++;
    const a = L[i], b = L[Math.min(i + 1, L.length - 1)], u = (z - a[0]) / Math.max(1e-6, b[0] - a[0]), q = a[4] ? clamp(u, 0, 1) : weich(u), mix = (m, n) => m.map((x, j) => lerp(x, n[j], q));
    const ort = mix(a[1], b[1]), auf = mix(a[2], b[2]), d = K.auf === 'ich' ? me.view : p;
    cam.position.set(p.x + ort[0], p.y + ort[1], p.z + ort[2]); ziel.set(d.x + auf[0], d.y + auf[1], d.z + auf[2]); cam.lookAt(ziel); H.stage.setFov(lerp(a[3], b[3], q));
  };
}

/* ---------------------------------------------------------- Einblendung */
// Container wie im Menü: fällt vom Kran ins Bild und fährt am Ende zur Seite weg
function schild(z) {
  const T = S.text; if (!T) return;
  const an = z - (T.ab ?? 0), weg = (T.bis ?? S.sek) - z;
  if (an < 0 || weg <= 0) { if (tafel) tafel.style.visibility = 'hidden'; return; }
  if (!tafel) {
    tafel = document.createElement('div'); tafel.className = `hu-box hoch ${T.farbe ?? 'rot'}`;
    const f = document.createElement('span'), b = document.createElement('b'); f.className = 'hu-front'; b.textContent = T.gross; f.append(b);
    if (T.klein) { const s = document.createElement('small'); s.textContent = T.klein; f.append(s); }
    tafel.append(f); $('#tr').append(tafel);
    if (T.hoehe) tafel.style.height = `calc(var(--u)*${T.hoehe})`; else tafel.style.height = 'calc(var(--u)*150)';
    tafel.style.setProperty('--g', T.g ?? 104);
  }
  tafel.style.visibility = 'visible';
  const u = Math.max(0.5, Math.min(innerWidth / 1600, innerHeight / 900)), w = tafel.offsetWidth, x = T.x === undefined ? (innerWidth - w) / 2 : T.x < 0 ? innerWidth + T.x * u - w : T.x * u, y = (T.y ?? 110) * u;
  const fall = T.sofort ? 0 : an < 0.13 ? -(1 - (an / 0.13) ** 2) * (y + 260 * u) : an < 0.3 ? -Math.sin((an - 0.13) / 0.17 * Math.PI) * 13 * u : 0; // fällt und federt einmal nach
  const raus = T.bleibt ? 0 : weg < 0.12 ? -((1 - weg / 0.12) ** 2) * (x + w + 80 * u) : 0;
  tafel.style.transform = `translate(${(x + raus).toFixed(2)}px,${(y + fall).toFixed(2)}px) rotate(${(an < 0.3 && an > 0.13 ? Math.sin((an - 0.13) / 0.17 * Math.PI * 2) * 0.5 : 0).toFixed(3)}deg)`;
}
export const dunkel = (v) => { $('#tr-dunkel').style.opacity = v; };
export const stand = () => ({ k, t, patzer, me: H.me && [H.me.s.x, H.me.s.y, H.me.s.z].map((v) => +v.toFixed(3)), tempo: H.me ? Math.hypot(H.me.s.vx, H.me.s.vz) : 0, summe: H.G.fighters.reduce((a, f) => a + f.s.x * 3 + f.s.y * 5 + f.s.z * 7 + f.hp, 0), log: globalThis.TRAILER_LOG });

/* --------------------------------------------------------------- Tonspur */
// Ein Klangkontext, der so schnell rechnet, wie er kann: Er hält jede Sechzigstelsekunde an, das Spiel macht einen Schritt, weiter geht es.
// Klänge und Musik entstehen getrennt: Die Musik läuft als ein Stück unter allen Schnitten durch und braucht nur zu wissen, wann es im Spiel knallt.
let pcm = null;
const warte = (ms) => new Promise((r) => setTimeout(r, ms)), takte = (s) => Math.round(s * 60 / 174 * FPS), LAUT = ['shot', 'boom', 'hit', 'hurt', 'kill'];
async function rechne(ctx, bilder, schritt, info) {
  let i = 0; const a = performance.now();
  const pumpe = async () => { try { await schritt(i++); if (i < bilder) ctx.halt(i / FPS).then(pumpe); } catch (e) { info.fehler ??= String(e.stack ?? e); } ctx.weiter(); };
  ctx.halt(0).then(pumpe); const fertig = await ctx.startRendering();
  if (!info.fehler) pcm = [fertig.getChannelData(0), fertig.getChannelData(1)];
  let spitze = 0; for (const v of fertig.getChannelData(0)) spitze = Math.max(spitze, Math.abs(v));
  return Object.assign(info, { spitze: +spitze.toFixed(3), sek: Math.round((performance.now() - a) / 1000) });
}
// Die Klänge des Spiels für ein paar Szenen am Stück
export async function klangspur({ szenen }) {
  H.sound.unlock(); const ctx = globalThis.TRAILER_CTX, info = { warten: [], ereignisse: [] }, von = takte(szenen[0].von), bis = takte(szenen.at(-1).bis), zeit = performance.now(); let n = -1, b = von;
  for (const art of LAUT) H.bus.on(art, (e) => { if (globalThis.TRAILER_STILL || !e) return; const { id, slot, from, to, x, y, z, ox, oy, oz, r } = e, m = H.me.s; info.ereignisse.push([b, art, { id, slot, from, to, x, y, z, ox, oy, oz, r }, [m.x, m.y, m.z]]); });
  const halt = async (sek) => { const a = performance.now(); while (H.sound.ready < 0.999 && performance.now() - a < sek * 1000) await warte(50); info.warten.push([S.id, Math.round(performance.now() - a), +H.sound.ready.toFixed(3)]); };
  return rechne(ctx, bis - von + 18, async (i) => {
    b = von + i;
    const still = () => { for (const v of H.sound.voices) v.gain?.setTargetAtTime?.(0, ctx.currentTime, 0.025); };
    if (b >= bis) { if (b === bis) { still(); globalThis.TRAILER_STILL = true; } return; }
    if (n + 1 < szenen.length && b >= takte(szenen[n + 1].von)) { still(); await szene(szenen[++n]); await halt(n ? Math.max(0.5, Math.min(6, (120 - (performance.now() - zeit) / 1000) / (szenen.length - n))) : 45); }
    bild(false);
  }, info);
}
// Die Musik des Spiels über die ganze Länge. stufen: [Bild, Schwung], ereignisse aus klangspur. Sie duckt sich dadurch wie im Spiel weg
const VORLAUF = 4; // Bilder vom Start bis zum ersten Schlag
export async function musikspur({ laenge, stufen, ereignisse, tusch }) {
  const { createMusic } = await import('/modules/music/index.js'), hoerer = {}, zeit = performance.now(), info = {};
  H.sound.unlock(); const ctx = globalThis.TRAILER_CTX, ich = { id: 'me', alive: true, flow: { level: 2, v: 1 }, s: { x: 0, y: 0, z: 0 }, yaw: 0 };
  const musik = createMusic({ sound: H.sound, bus: { on: (art, f) => { hoerer[art] = f; return () => {}; }, off() {} }, settings: { music: H.settings.music ?? 0.5 }, G: null, rnd: strom(5) });
  while ((musik.state.open > 0 || !musik.state.ready) && performance.now() - zeit < 110000) await warte(100);
  info.clips = musik.state.ready; info.fehlen = musik.state.open; info.gewartet = Math.round(performance.now() - zeit);
  let e = 0;
  return rechne(ctx, Math.round(laenge * FPS), async (i) => {
    const b = i - VORLAUF; if (!i) { musik.setScene('match'); hoerer.match?.({ phase: 'play' }); } // mit Auftakt
    for (const [ab, stufe] of stufen) if (b >= ab) ich.flow.level = stufe;
    for (; e < ereignisse.length && ereignisse[e][0] <= b; e++) { const [, art, was, [x, y, z]] = ereignisse[e]; Object.assign(ich.s, { x, y, z }); hoerer[art]?.(was); }
    if (b === takte(tusch) - 3) musik.setScene('podium');
    musik.update(1 / FPS, { me: ich, fighters: [], left: 200 });
  }, info);
}
// WAV in Stücken, 16 Bit
const STUECK = 1 << 19;
export function tonTeil(nr) {
  if (!pcm) return null;
  const n = pcm[0].length; let u;
  if (!nr) { u = new Uint8Array(44); const d = new DataView(u.buffer), w = (o, x) => [...x].forEach((c, i) => { u[o + i] = c.charCodeAt(0); }); w(0, 'RIFF'); d.setUint32(4, 36 + n * 4, true); w(8, 'WAVEfmt '); d.setUint32(16, 16, true); d.setUint16(20, 1, true); d.setUint16(22, 2, true); d.setUint32(24, 44100, true); d.setUint32(28, 176400, true); d.setUint16(32, 4, true); d.setUint16(34, 16, true); w(36, 'data'); d.setUint32(40, n * 4, true); }
  else { const a = (nr - 1) * STUECK, e = Math.min(n, a + STUECK); if (a >= n) return null; const p = new Int16Array((e - a) * 2); for (let i = a; i < e; i++) for (let c = 0; c < 2; c++) p[(i - a) * 2 + c] = Math.max(-1, Math.min(1, pcm[c][i])) * 32767; u = new Uint8Array(p.buffer); }
  return packe(u);
}
