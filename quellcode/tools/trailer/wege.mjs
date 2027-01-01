// Rechnet eine Bewegungsszene aus: Der Löser der Karten läuft die Wege mit dem echten Movement ab, daraus wird ein Band aus Eingaben,
// dazu ein ruhiger Blick, wie ihn ein guter Spieler hätte (dorthin, wo er gleich ist). Aufruf: node wege.mjs auftrag.json ausgabe.json
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadMap, play, solve } from '../../modules/maps/tools/sim.mjs';
import { M, newState, speedOf } from '../../js/move.js';
import { TASTEN, packe } from './zufall.js';

const HZ = 128, wurzel = new URL('../../', import.meta.url);
const kartenDatei = (id) => fileURLToPath(new URL({ kranplatz: 'js/map.js', nacht: 'js/night.js' }[id] ?? `modules/maps/${id}.js`, wurzel));
const zustand = (s) => (s.hook ? 'H' : s.surf > 0.12 ? 'S' : s.run ? 'W' : s.sliding ? 'R' : s.mantle ? 'M' : s.ground ? '_' : '.');
const wickel = (a) => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));

// Gleitendes Mittel mit Glockenkurve
export function glatt(a, sigma) {
  const n = Math.ceil(sigma * 3), w = Array.from({ length: n * 2 + 1 }, (_, i) => Math.exp(-(((i - n) / sigma) ** 2) / 2)), out = new Float64Array(a.length);
  for (let i = 0; i < a.length; i++) { let s = 0, g = 0; for (let j = -n; j <= n; j++) { const k = Math.min(a.length - 1, Math.max(0, i + j)); s += a[k] * w[j + n]; g += w[j + n]; } out[i] = s / g; }
  return out;
}
export const abrollen = (a) => { const o = Float64Array.from(a); for (let i = 1; i < o.length; i++) o[i] = o[i - 1] + wickel(a[i] - a[i - 1]); return o; };

// Eigene Suche für die Schau: Der Löser nimmt immer den kürzesten Weg und lässt die Wand links liegen. Hier zählt, was man sehen soll.
//   lohn: Punkte je Sekunde in einem Zustand (W Wandlauf, S Surfen, H Haken, R Rutschen), J je Walljump, v je m/s Tempo
export function kuer(W, map, route, lohn, von, breite = 150) {
  const pts = [...(route.via ?? []), route.to], rest = new Array(pts.length).fill(0), BLOCK = 11;
  for (let i = pts.length - 2; i >= 0; i--) rest[i] = rest[i + 1] + Math.hypot(...pts[i + 1].slice(0, 3).map((v, k) => v - pts[i][k]));
  const s0 = von ? von.s : newState(...route.from), y0 = von ? von.yaw : route.yaw ?? Math.atan2(s0.x - pts[0][0], s0.z - pts[0][2]);
  if (!von) { s0.vx = -Math.sin(y0) * (route.speed ?? 0); s0.vz = -Math.cos(y0) * (route.speed ?? 0); }
  let feld = [{ s: s0, yaw: y0, side: 0, wp: 0, lohn: 0, prev: null }], best = null, nah = null;
  const start = { ...feld[0] };
  for (let b = 0; b < (route.tmax ?? 8) * HZ / BLOCK && feld.length; b++) {
    const seen = new Map();
    for (const n of feld) {
      const s = n.s, p = pts[n.wp], aim = Math.atan2(s.x - p[0], s.z - p[2]), along = speedOf(s) > 1 ? Math.atan2(-s.vx, -s.vz) : aim, acts = [];
      if (s.hook) acts.push({ yaw: aim, hook: true }, { yaw: aim, hook: false, hold: true }, { yaw: aim, hook: true, f: 0, r: 1 }, { yaw: aim, hook: true, f: 0, r: -1 });
      else {
        for (const h of [0, 0.35, -0.35, 0.9, -0.9]) acts.push({ yaw: aim + h, hold: true, perfect: true });
        acts.push({ yaw: along, hold: true, perfect: true }, { strafe: 1, w: 2.1, hold: true, perfect: true }, { strafe: -1, w: 2.1, hold: true, perfect: true });
        if (lohn.R || s.ground) acts.push({ yaw: aim, slide: true }, { yaw: aim, slide: true, hold: true, perfect: true });
        if (s.run || (!s.ground && s.wall && s.time - s.wallT < 0.15)) { const w = s.run ?? s.wall, weg = Math.atan2(-w.x, -w.z); for (const y of [aim, weg, aim + 0.8, aim - 0.8, along]) acts.push({ yaw: y, tap: true, hold: true }); }
        else if (s.ground) acts.push({ yaw: aim, tap: true, hold: true });
        if (!s.ground) { const l = s.surfX * Math.cos(along) - s.surfZ * Math.sin(along) > 0 ? 1 : -1; for (const w of s.time - s.surfT < 0.12 ? [0, 0.3, -0.3, 0.9, -0.9] : [0]) acts.push({ strafe: l, w, hold: true }, ...(w ? [] : [{ strafe: -l, w, hold: true }])); }
        if (s.time >= s.hookReady) for (const h of route.hooks ?? []) { const ey = s.y + M.eye, d = [h[0] - s.x, h[1] - ey, h[2] - s.z], l = Math.hypot(...d); if (l < M.hookLen && l > 5) { const H = W.ray(s.x, ey, s.z, d[0] / l, d[1] / l, d[2] / l, M.hookLen); if (H.brush && Math.abs(H.t - l) < 1.5) acts.push({ yaw: aim, aim: h, hook: true }); } }
      }
      for (const act of acts) {
        let plus = 0, jw = s.jumpWallT;
        const m = play(n, act, BLOCK, W, map, (q) => { plus += ((lohn[zustand(q)] ?? 0) + (lohn.v ?? 0.02) * speedOf(q)) / HZ; if (q.jumpWallT > jw + 0.01) { jw = q.jumpWallT; plus += lohn.J ?? 0; } });
        if (!m.alive || m.s.y < Math.min(s0.y, ...pts.map((q) => q[1])) - (route.drop ?? 6)) continue;
        Object.assign(m, { prev: n, act, wp: n.wp, lohn: n.lohn + plus });
        const t = m.s; while (m.wp < pts.length - 1 && Math.hypot(t.x - pts[m.wp][0], t.z - pts[m.wp][2]) < (pts[m.wp][3] ?? 3) && Math.abs(t.y - pts[m.wp][1]) < 3.2) m.wp++;
        const q = pts[m.wp], d = Math.hypot(q[0] - t.x, (q[1] - t.y) * 1.2, q[2] - t.z) + rest[m.wp], tow = (t.vx * (q[0] - t.x) + t.vz * (q[2] - t.z)) / (Math.hypot(q[0] - t.x, q[2] - t.z) || 1);
        m.wert = m.lohn * 10 - d - (n.prev ? 0 : 0) + 0.3 * tow;
        if (m.wp === pts.length - 1 && Math.hypot(t.x - q[0], t.z - q[2]) < (route.r ?? 2) * 1.3 && Math.abs(t.y - q[1]) < (route.dy ?? 1.8) * 1.3) { if (!best || m.wert > best.wert) best = m; continue; }
        if (!nah || d < nah.d) nah = Object.assign(m, { d });
        const key = [t.x / 0.7, t.y / 0.7, t.z / 0.7, Math.atan2(t.vx, t.vz) * 2.5, speedOf(t) / 1.6, t.vy / 3].map(Math.round).join() + (t.ground ? 1 : 0) + (t.run ? 2 : 0) + (t.hook ? 4 : 0) + m.side, o = seen.get(key);
        if (!o || m.wert > o.wert) seen.set(key, m);
      }
    }
    const zellen = new Map(); feld = [];
    for (const m of [...seen.values()].sort((a, c) => c.wert - a.wert)) { const c = [m.s.x, m.s.y, m.s.z].map((v) => Math.round(v / 2.5)).join() + zustand(m.s), k = zellen.get(c) ?? 0; if (k > 9) continue; zellen.set(c, k + 1); feld.push(m); if (feld.length >= breite) break; }
    if (best && b * BLOCK / HZ > best.s.time - s0.time + 0.7) break;
  }
  const acts = []; for (let n = best ?? nah; n?.prev; n = n.prev) acts.push(n.act);
  return { ok: !!best, acts: acts.reverse(), block: BLOCK, start: { s: s0, yaw: y0, side: 0 }, final: best ?? nah, closest: nah?.d };
}

export async function weg(S) {
  const { map, W } = await loadMap(kartenDatei(S.map)), mod = await import(kartenDatei(S.map)), ticks = [];
  let from = null, first = null;
  if (S.stehen) { // nur da sein, etwa für eine Kamerafahrt
    let st = { s: newState(...S.stehen), yaw: S.yaw ?? 0, side: 0 }; first = { ...st.s };
    const hopp = (i) => S.huepf && Math.floor((i / HZ * 8 - S.ab) / S.huepf) !== Math.floor(((i - 1) / HZ * 8 - S.ab) / S.huepf); // Hüpfer alle huepf Sekunden
    for (let i = 0; i < (S.ab + S.sek + 1) * HZ / 8; i++) st = play(st, { yaw: st.yaw, f: 0, tap: hopp(i), hold: hopp(i) }, 8, W, map, (s, q) => ticks.push({ ...q, s: { x: s.x, y: s.y, z: s.z, h: s.h, v: 0, k: zustand(s), j: s.jumpWallT, g: s.ground } }));
    return { ticks, first };
  }
  for (const w of S.wege) {
    const r = typeof w === 'string' ? mod.routes.find((q) => q.name.includes(w)) : w;
    if (!r) throw new Error(`Weg fehlt auf ${S.map}: ${w}`);
    const route = { ...r, ...(first ? {} : S.start) }, skill = 'normal'; // easy bremst künstlich, das kann man im Spiel nicht nachmachen
    let sol = S.lohn ? kuer(W, map, route, S.lohn, from) : solve(W, map, route, from ? { skill, state: from.s, yaw: from.yaw } : { skill });
    if (!sol.ok && !S.lohn) sol = solve(W, map, { ...route, r: (route.r ?? 1.6) * 1.8, dy: (route.dy ?? 1.6) * 2, tmax: (route.tmax ?? 10) * 1.5 }, from ? { skill: 'pro', state: from.s, yaw: from.yaw } : { skill: 'pro' });
    if (!sol.ok && !sol.acts.length) throw new Error(`Weg geht nicht: ${r.name}`);
    if (!sol.ok) console.log(`Weg nicht ganz geschafft auf ${S.map}: ${r.name}, Rest ${sol.closest?.toFixed(1)} m`);
    first ??= { ...sol.start.s, brush: null }; let st = sol.start;
    for (const act of sol.acts) st = play(st, act, sol.block, W, map, (s, i) => ticks.push({ ...i, s: { x: s.x, y: s.y, z: s.z, h: s.h, v: speedOf(s), k: zustand(s), j: s.jumpWallT, g: s.ground } }));
    from = st;
  }
  // Ausklang: geradeaus weiterhüpfen, damit das Fenster nie über das Ende läuft
  let st = from; for (let i = 0; i < 24; i++) st = play(st, { yaw: st.yaw, hold: true, perfect: true }, 11, W, map, (s, q) => ticks.push({ ...q, aus: true, s: { x: s.x, y: s.y, z: s.z, h: s.h, v: speedOf(s), k: zustand(s), j: s.jumpWallT, g: s.ground } }));
  return { ticks, first };
}

// Blick: auf den eigenen Weg in `vor` Sekunden, stark geglättet. Beim Haken kurz vorher dorthin, wo er greift
export function blicke(ticks, { vor = 0.62, weich = 0.16, tief = 0.75, heben = 0 } = {}) {
  const n = ticks.length, auge = (s) => s.y + (s.h ?? 1.8) * 0.9, yaw = new Float64Array(n), pitch = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const a = ticks[i].s; let j = Math.min(n - 1, i + Math.round(vor * HZ)); while (j < n - 1 && Math.hypot(ticks[j].s.x - a.x, ticks[j].s.z - a.z) < 3) j++;
    const b = ticks[j].s, dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz);
    if (d < 1.2 && i) { yaw[i] = yaw[i - 1]; pitch[i] = pitch[i - 1]; continue; }
    yaw[i] = Math.atan2(-dx, -dz); pitch[i] = Math.max(-0.6, Math.min(0.75, Math.atan2(auge(b) - auge(a), Math.max(d, 4)) * tief + heben));
  }
  const y0 = abrollen(yaw);
  for (let i = 0; i < n; i++) if (ticks[i].hookTap) { // zum Haken hinsehen
    const zy = y0[i] + wickel(ticks[i].yaw - y0[i]), zp = ticks[i].pitch;
    for (let j = Math.max(0, i - 36); j < Math.min(n, i + 26); j++) { const w = j < i ? 1 : 1 - (j - i) / 26; y0[j] += (y0[i] + wickel(ticks[i].yaw - y0[i]) - y0[j]) * w * (j === i ? 0 : 1); pitch[j] += (zp - pitch[j]) * w; }
    y0[i] = zy;
  }
  const y = glatt(abrollen(y0), weich * HZ), p = glatt(pitch, weich * HZ), out = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) { out[i * 2] = y[i]; out[i * 2 + 1] = p[i]; }
  return out;
}

export function packen(ticks, blick, slot = 0) {
  const n = ticks.length, F = (k) => packe(Float64Array.from(ticks, (t) => t[k] ?? 0));
  return { f: F('f'), r: F('r'), yaw: F('yaw'), pitch: F('pitch'), bits: packe(Uint16Array.from(ticks, (t) => TASTEN.reduce((a, k, i) => a | (t[k] ? 1 << i : 0), 0))), slot: packe(Int8Array.from(ticks, (t) => t.slot ?? slot)), blick: packe(blick), ort: packe(Float32Array.from({ length: n * 3 }, (_, i) => ticks[(i / 3) | 0].s[['x', 'y', 'z'][i % 3]])) };
}

// Welcher Ausschnitt? wahl = Zustände, die zu sehen sein sollen (S Surfen, W Wandlauf, H Haken, R Rutschen), sonst zählt Tempo. ab = fest in Sekunden
export function fenster(ticks, sek, { wahl = '', ab } = {}) {
  const n = Math.round(sek * HZ), ende = ticks.length - n - 2; if (ab !== undefined) return Math.min(ab, Math.max(0, ende / HZ));
  let best = 0, wert = -1e9;
  for (let i = 0; i <= Math.max(0, ende); i += 8) {
    let w = 0; for (let j = i; j < i + n; j += 4) { const t = ticks[j] ?? ticks.at(-1), q = (j - i) / n; w += t.s.v * 0.02 + (wahl.includes(t.s.k) ? 1.5 * (q > 0.12 && q < 0.92 ? 1 : 0.4) : 0) - (t.aus ? 1.2 : 0) + (t.s.k === '_' ? -0.15 : 0) + (wahl.includes('J') && j > i && t.s.j > (ticks[j - 4] ?? t).s.j ? 12 : 0); }
    if (w > wert) { wert = w; best = i; }
  }
  return best / HZ;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const S = JSON.parse(readFileSync(process.argv[2], 'utf8')), t0 = Date.now();
  // Passt ein Weg nach einem Umbau der Karte nicht mehr, springt eine Speed-Linie derselben Karte ein, damit der Trailer trotzdem fertig wird
  const wahl = async () => { try { return await weg(S); } catch (e) { console.log(`${S.id}: ${e.message}, nehme eine Speed-Linie`); for (let i = 1; i < 6; i++) try { return await weg({ ...S, wege: [`Speed ${i}`], lohn: null, start: {} }); } catch { /* nächste */ } throw e; } };
  const { ticks, first } = await wahl(), ab = Math.round(fenster(ticks, S.sek, S) * 60) / 60, blick = blicke(ticks, S.blick);
  let spur = '', n = 0, last = '', vj; for (const t of ticks.slice(Math.round(ab * HZ), Math.round((ab + S.sek) * HZ))) { if (t.s.j > (vj ?? t.s.j)) spur += 'J '; vj = t.s.j; if (t.s.k !== last) { if (last) spur += `${last}${(n / HZ).toFixed(1)} `; last = t.s.k; n = 0; } n++; }
  const v = ticks.slice(Math.round(ab * HZ), Math.round((ab + S.sek) * HZ)).map((t) => t.s.v);
  writeFileSync(process.argv[3], JSON.stringify({ ...S, anfang: first, ab, band: packen(ticks, blick, S.slot) }));
  console.log(`${S.id}: ${(ticks.length / HZ).toFixed(1)} s Weg, Fenster ab ${ab.toFixed(2)}, Tempo ${Math.min(...v).toFixed(0)} bis ${Math.max(...v).toFixed(0)} m/s, ${spur}${last}${(n / HZ).toFixed(1)} (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
}
