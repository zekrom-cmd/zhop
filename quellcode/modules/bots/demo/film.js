// Bildfolge aus einem Match als Kontaktbogen: oben je Zeitpunkt Verfolger und Augensicht, darunter Tempo, Blick und Tasten über der Zeit.
// Läuft in der Seite, gesteuert von tools/film.mjs. Das Match kommt als Mitschnitt aus Node und wird je Kamera einmal abgespielt.
import { wrap } from '../../../js/lib.js';
import { playback } from './mitschnitt.js';
import { BIT, M, createTrace, thought } from './match.js';
import { FACE, de } from './hilfen.js';

const DEG = 180 / Math.PI, C = { paper: '#ffffff', ink: '#191919', soft: '#666666', grid: '#e4e4e4', air: '#e3eefb', blue: '#257de0', orange: '#f47230', aqua: '#00b894' };
const KEYS = [['W', (c, i) => c.f[i] > 0], ['S', (c, i) => c.f[i] < 0], ['A', (c, i) => c.r[i] < 0], ['D', (c, i) => c.r[i] > 0], ['Sprung', BIT.jump], ['Slide', BIT.slide], ['Haken', BIT.pull], ['Schuss', BIT.fire], ['Zielen', BIT.ads], ['Lädt nach', BIT.reload]];

export async function film(D, o) {
  const { bot, zeit = 10, bilder = 12, abstand = 0.15, spalten = 4, breite = 384, sicht = ['verfolger', 'augen'], info = true, titel = '' } = o;
  const w = breite, h = Math.round(w * 9 / 16), head = 30, gap = 6, rows = Math.ceil(bilder / spalten), ends = zeit + (bilder - 1) * abstand;
  const cellH = h * sicht.length + 22, W = spalten * (w + gap) + gap, chartH = 573, H = head + rows * (cellH + gap) + chartH;
  const sheet = document.createElement('canvas'); sheet.width = W; sheet.height = H;
  const g = sheet.getContext('2d');
  g.fillStyle = C.paper; g.fillRect(0, 0, W, H);
  const over = D.overlay.g.canvas;
  for (const c of [D.renderer.domElement, over]) { c.style.width = w + 'px'; c.style.height = h + 'px'; }
  over.width = w; over.height = h; D.overlay.fixed = true; D.overlay.scale = w / 640;
  D.stage.resize(true); D.info = info; D.regie = false; D.pause = false; D.tempo = 1;
  // Leinwand-Text wartet nicht auf Web-Schriften, ohne das hier landet die Ersatzschrift im Bogen
  await Promise.race([Promise.all([500, 700].map((k) => document.fonts.load(`${k} 14px ${FACE}`, 'Ab°0'))), new Promise((r) => setTimeout(r, 3000))]).catch(() => {});
  const pad = 0.35, t0 = Math.max(0, zeit - pad), dt = 1 / 60;
  let T = null;
  for (const [vi, cam] of sicht.entries()) {
    D.use(playback(o.tape, D.bus, D.world));
    D.select(bot); D.cam = cam; D.rig.fresh = true;
    const go = (t) => { while (D.match.time + 1e-6 < t && !D.match.end) D.advance(Math.min(dt, t - D.match.time + 1e-6), true); };
    go(t0);
    if (!vi) { T = createTrace(D.match, ends + pad - D.match.time + 0.1); D.trace = T; }
    for (let k = 0; k < bilder; k++) {
      go(zeit + k * abstand);
      D.stage.frame = 0;
      D.advance(1e-6);
      const x = gap + (k % spalten) * (w + gap), y = head + Math.floor(k / spalten) * (cellH + gap);
      if (!vi) {
        const f = D.bot, b = D.match.bot(f.id);
        g.fillStyle = C.ink; g.font = `700 15px ${FACE}`; g.textAlign = 'left'; g.textBaseline = 'middle';
        g.fillText(`${k + 1}   ${de(D.match.time, 2)} s`, x + 2, y + 11);
        g.fillStyle = C.soft; g.font = `500 14px ${FACE}`; g.textAlign = 'right';
        g.fillText(f.alive ? `${thought(b)}, ${de(Math.hypot(f.s.vx, f.s.vz), 1)} m/s${f.s.ground ? '' : ', Luft'}` : 'tot', x + w - 2, y + 11);
      }
      const yy = y + 22 + vi * h;
      g.drawImage(D.renderer.domElement, x, yy, w, h); g.drawImage(over, x, yy, w, h);
      if (D.bot.alive && vi === 0) { const O = D.overlay; O.g.clearRect(0, 0, w, h); O.pad(D.bot, 8, h - 40); g.drawImage(over, x, yy, w, h); }
    }
    if (!vi) { go(ends + pad); D.trace = null; T.dispose(); }
  }
  const f = D.bot, c = T.tracks.get(f.id);
  g.fillStyle = C.ink; g.font = `700 17px ${FACE}`; g.textAlign = 'left'; g.textBaseline = 'middle';
  g.fillText(`${titel ? titel + '   ' : ''}${f.name}, ${f.level}, ${f.style}`, gap + 2, 16);
  g.fillStyle = C.soft; g.font = `500 14px ${FACE}`; g.textAlign = 'right';
  g.fillText(`Seed ${o.seed}, ${o.anzahl} Bots (${o.stufe}), ${f.id}, ${de(zeit, 1)} bis ${de(ends, 1)} s`, W - gap - 2, 16);
  chart(g, c, T, { x: gap, y: H - chartH + 8, w: W - 2 * gap, h: chartH - 14, marks: Array.from({ length: bilder }, (_, k) => zeit + k * abstand) });
  return { sheet };
}

// Diagramm: Zeit läuft für alle Streifen gleich, blau hinterlegt = in der Luft
export function chart(g, c, T, { x, y, w, h, marks }) {
  const n = T.n, a = c.t[0], b = c.t[n - 1], L = 104, R = 16, X = (t) => x + L + (t - a) / (b - a) * (w - L - R), has = (i, k) => (c.bits[i] & k) !== 0;
  const label = (s, yy, col = C.ink, weight = 700, size = 14) => { g.fillStyle = col; g.font = `${weight} ${size}px ${FACE}`; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText(s, x + 2, yy); };
  const strips = [[118, 'Tempo'], [150, 'Blick'], [96, 'Drehtempo']];
  // Flugphasen und Bildmarken über alles
  const bottom = y + h;
  g.fillStyle = C.air;
  for (let i = 0; i < n;) { if (has(i, BIT.ground) || !has(i, BIT.alive)) { i++; continue; } let k = i; while (k < n && !has(k, BIT.ground) && has(k, BIT.alive)) k++; g.fillRect(X(c.t[i]), y + 16, Math.max(1, X(c.t[k - 1]) - X(c.t[i])), h - 16); i = k; }
  marks.forEach((t, k) => { g.strokeStyle = '#c9c9c9'; g.lineWidth = 1; g.beginPath(); g.moveTo(X(t) + 0.5, y + 14); g.lineTo(X(t) + 0.5, bottom); g.stroke(); g.fillStyle = C.soft; g.font = `500 12px ${FACE}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(k + 1), X(t), y + 7); });
  let top = y + 20;
  const strip = (hh, name, unit, lo, hi, ticks, series) => {
    const Y = (v) => top + hh - 8 - (Math.max(lo, Math.min(hi, v)) - lo) / (hi - lo) * (hh - 14);
    label(name, top + 10); label(unit, top + 26, C.soft, 500, 12);
    for (const t of ticks) { g.strokeStyle = C.grid; g.lineWidth = 1; g.beginPath(); g.moveTo(x + L, Math.round(Y(t)) + 0.5); g.lineTo(x + w - R, Math.round(Y(t)) + 0.5); g.stroke(); g.fillStyle = C.soft; g.font = `500 11px ${FACE}`; g.textAlign = 'right'; g.fillText(de(t), x + L - 5, Y(t)); }
    for (const [fn, col, width, dash] of series) {
      g.strokeStyle = col; g.lineWidth = width; g.lineJoin = 'round'; g.setLineDash(dash ?? []); g.beginPath();
      let pen = false, last = 0;
      for (let i = 0; i < n; i++) {
        const v = has(i, BIT.alive) ? fn(i) : NaN;
        if (!(v >= lo - 2 && v <= hi + 2)) { pen = false; continue; }
        if (pen && Math.abs(v - last) > 200 && name === 'Richtung') pen = false; // Sprung über 360 Grad, kein Strich quer durchs Bild
        if (pen) g.lineTo(X(c.t[i]), Y(v)); else g.moveTo(X(c.t[i]), Y(v));
        last = v; pen = true;
      }
      g.stroke(); g.setLineDash([]);
    }
    top += hh;
  };
  const sp = (i) => Math.hypot(c.vx[i], c.vz[i]);
  let hi = 12; for (let i = 0; i < n; i++) hi = Math.max(hi, sp(i));
  strip(strips[0][0], 'Tempo', 'm/s', 0, Math.ceil(hi / 4) * 4, [0, 8, 16, 24].filter((t) => t <= hi + 2), [[sp, C.blue, 2]]);

  // Blick, Laufrichtung und Richtung zum Gegner, alles relativ zum ersten Blick. Links ist oben.
  const y0 = c.yaw[0], near = (v, ref) => ref + wrap(v - ref);
  const look = (i) => (c.yaw[i] - y0) * DEG, way = (i) => (sp(i) > 2 ? (near(Math.atan2(-c.vx[i], -c.vz[i]), c.yaw[i]) - y0) * DEG : NaN);
  const foe = (i) => { const o = c.foe[i] && T.tracks.get(c.foe[i]); return o ? (near(Math.atan2(c.x[i] - o.x[i], c.z[i] - o.z[i]), c.yaw[i]) - y0) * DEG : NaN; };
  let lo = -45, up = 45; for (let i = 0; i < n; i++) for (const v of [look(i), foe(i)]) if (Number.isFinite(v)) { lo = Math.min(lo, v - 10); up = Math.max(up, v + 10); }
  const stepT = up - lo > 500 ? 180 : up - lo > 220 ? 90 : 45, ticks = []; for (let t = Math.ceil(lo / stepT) * stepT; t <= up; t += stepT) ticks.push(t);
  const legendY = top + 44;
  for (const [k, [name, col, dash]] of [['Blick', C.blue], ['Laufweg', C.orange, [5, 4]], ['Gegner', C.aqua]].entries()) { g.strokeStyle = col; g.lineWidth = 2; g.setLineDash(dash ?? []); g.beginPath(); g.moveTo(x + 2, legendY + k * 16); g.lineTo(x + 18, legendY + k * 16); g.stroke(); g.setLineDash([]); g.fillStyle = C.ink; g.font = `500 12px ${FACE}`; g.textAlign = 'left'; g.fillText(name, x + 22, legendY + k * 16); }
  strip(strips[1][0], 'Richtung', 'Grad', lo, up, ticks, [[way, C.orange, 1.5, [5, 4]], [foe, C.aqua, 1.5], [look, C.blue, 2]]);

  const rate = (i) => (i ? (c.yaw[i] - c.yaw[i - 1]) * DEG / M.tick : 0);
  let mx = 200; for (let i = 1; i < n; i++) if (has(i - 1, BIT.alive)) mx = Math.max(mx, Math.min(1500, Math.abs(rate(i))));
  const q = mx > 700 ? 800 : mx > 350 ? 400 : 200;
  strip(strips[2][0], 'Drehung', 'Grad/s', -mx, mx, [-q, 0, q], [[rate, C.blue, 1.5]]);

  // Tasten als Balken, darunter was der Kopf gerade macht
  const kh = 13; top += 4;
  for (const [name, test] of KEYS) {
    label(name, top + kh / 2, C.ink, 500, 12);
    g.fillStyle = C.ink;
    for (let i = 0; i < n;) { const on = (k) => has(k, BIT.alive) && (typeof test === 'function' ? test(c, k) : has(k, test)); if (!on(i)) { i++; continue; } let k = i; while (k < n && on(k)) k++; g.fillRect(X(c.t[i]), top + 2, Math.max(1.5, X(c.t[k - 1]) - X(c.t[i]) + 1), kh - 4); i = k; }
    top += kh;
  }
  top += 4;
  label('Kopf', top + 8, C.ink, 500, 12);
  for (let i = 0; i < n;) {
    const key = (k) => (has(k, BIT.alive) ? c.mind[k] * 2 + (has(k, BIT.see) ? 1 : 0) : -1); let k = i; while (k < n && key(k) === key(i)) k++;
    const xa = X(c.t[i]), xb = X(c.t[k - 1]); g.fillStyle = key(i) < 0 ? '#dddddd' : has(i, BIT.see) ? '#ffd9cf' : '#eeeeee'; g.fillRect(xa, top, Math.max(1, xb - xa - 1), 17);
    const s = key(i) < 0 ? 'tot' : T.minds[c.mind[i]] + (has(i, BIT.see) ? ', sieht Gegner' : ''); g.font = `500 12px ${FACE}`; g.textAlign = 'left'; g.fillStyle = C.ink; if (g.measureText(s).width < xb - xa - 6) g.fillText(s, xa + 4, top + 9);
    i = k;
  }
}
