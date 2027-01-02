// Strafe-Hilfe: In der Luft kommt Tempo nur, wenn die Maus im richtigen Tempo mitzieht. Hier steht, wie gut das gerade klappt.
// Rechnet dieselbe Formel wie airStrafe in js/move.js nach. Ändert sich dort etwas, schlägt test/strafe.test.mjs an.
import { M, speedOf } from './move.js';
import { clamp } from './math.js';

const LOSS = 1 - M.strafeKeep; // so viel vom Bremsen bleibt übrig, wenn man zu weit zieht
export const BEND = 17, WILD = 2.5; // Radius der Kurven an Station 2 der Fahrschule. So viel Mal schneller als nötig gezogen ist dort ganz rechts

// null = Strafen bringt gerade nichts. Sonst { p, gain, max, side }:
// p = -1 Maus steht, 0 voller Schub, 1 zu weit gezogen (ab da verlierst du Tempo). gain und max in m/s pro Tick. w = W ist gedrückt, dann gilt das nicht
// bend = Kurvenradius: Dann ist die Mitte nicht der volle Schub (400 Grad pro Sekunde), sondern das Mausziehen, mit dem man genau der Kurve folgt.
// p wächst dann gleichmäßig weiter, 1 = doppelt so schnell wie nötig
export function strafeAt(s, inp, bend = 0) {
  const v = speedOf(s);
  if (!inp.r || v < 3 || s.ground || s.hook || s.run || s.mantle || (s.surf && s.time - s.surfT < 0.1) || s.time - s.surfOff < 0.35) return null;
  const side = Math.sign(inp.r);
  if (inp.f) return { p: 0, gain: 0, max: 0, side, w: true };
  const soft = v < M.softCap ? 1 : Math.max(0, 1 - (v - M.softCap) / (M.hardCap - M.softCap)), cap = M.strafeCap, full = M.strafeAccel * M.tick * soft;
  if (full < 1e-3) return null;
  const c = (s.vx * Math.cos(inp.yaw) - s.vz * Math.sin(inp.yaw)) * side; // Tempo zur gedrückten Seite
  const gainAt = (c) => {
    const a = Math.min(cap - c, full);
    if (a <= 0) return 0;
    const along = a * c / v, fwd = v + (along < 0 ? along * LOSS : along), now = Math.hypot(fwd, Math.sqrt(Math.max(0, a * a - along * along)));
    return (now - v) * (now > v ? soft : 1);
  };
  const need = bend ? Math.min(full, v * v / bend * M.tick) : full, best = cap - need, lost = -full / (2 * LOSS);
  return { p: bend || c > best ? (best - c) / need : (best - c) / (best - lost), gain: gainAt(c), max: gainAt(best), side };
}

// Note je Flug: Wie viel vom möglichen Tempo hast du geholt? tick() vor jedem Tick, gibt bei der Landung 0 bis 1 zurück, sonst null
export function createMeter() {
  let got = 0, could = 0, n = 0, air = 0, was = null;
  return { tick(s, inp, bend) {
    if (s !== was) { was = s; got = could = n = air = 0; } // neuer Zustand nach einem Sturz: der Flug davor zählt nicht
    if (s.ground || s.hook || s.run) {
      const note = air > 32 && n > air * 0.45 && could > 0 && s.ground ? clamp(got / could, 0, 1) : null;
      got = could = n = air = 0;
      return note;
    }
    air++;
    const A = strafeAt(s, inp, bend);
    if (A && !A.w) { n++; got += A.gain; could += A.max; }
    return null;
  } };
}

// Balken unter dem Fadenkreuz: Halte die Marke in der Mitte, indem du die Maus mitziehst
export function createStrafe({ settings }) {
  const el = document.body.appendChild(document.createElement('div')), bar = el.appendChild(document.createElement('i')), mark = bar.appendChild(document.createElement('b')), note = el.appendChild(document.createElement('span'));
  el.id = 'strafe'; el.style.display = 'none'; // sonst liegt der Balken bis zum ersten update() über dem Ladebild
  const meter = createMeter(), T = { on: false, last: null }; // on = Station 2 der Fahrschule: Skala für ihre Kurven
  let at = 0, seen = 0, told = 0, side = 1, w = 0, now = null, sum = 0, n = 0;
  // Gemessen wird vor dem Tick. Danach hat die Flugbahn die Maus schon eingeholt, und die Marke stünde immer links.
  T.tick = (s, inp) => {
    const bend = T.on ? BEND : 0;
    now = strafeAt(s, inp, bend);
    if (now) { sum += now.p; n++; }
    const got = meter.tick(s, inp, bend);
    if (got !== null) { T.last = got; told = 1.1; note.textContent = `${Math.round(got * 100)} %`; note.className = got >= 0.75 ? 'top' : got >= 0.5 ? 'gut' : ''; }
  };
  let goal = 0, shown = true;
  T.update = (dt, playing) => {
    const on = (settings.strafe || T.on) && playing, A = on ? now : null;
    if (n) { goal = sum / n; sum = n = 0; if (T.on && goal > 0) goal /= WILD; }
    if (A) {
      if (A.side !== side) { side = A.side; at = -1; }
      w += ((A.w ? 1 : 0) - w) * Math.min(1, dt * 14);
      at += (clamp(goal, -1.12, 1.12) - at) * Math.min(1, dt * (T.on ? 7 : 16)); // auf der feinen Skala würde sie sonst zappeln
      seen = Math.min(1, seen + dt * 9);
      bar.style.transform = `scaleX(${side})`;
      mark.style.left = `${50 + at * 50}%`;
      mark.className = !A.w && (T.on ? at > -0.4 && at < 0.32 : Math.abs(at) < 0.3) ? 'top' : '';
    } else seen = Math.max(0, seen - dt * 5);
    told = Math.max(0, told - dt);
    const show = on && (seen > 0 || told > 0);
    if (!show && !shown) return; // ausgeblendet: nichts in die Seite schreiben
    shown = show;
    el.className = T.on ? 'kurve' : '';
    el.style.display = show ? '' : 'none';
    bar.style.opacity = seen * (1 - w * 0.65);
    note.style.opacity = Math.min(1, told * 3);
  };
  return T;
}
