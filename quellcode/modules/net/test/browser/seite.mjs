// Was die Browserprüfungen gemeinsam haben. before, gamepad und driver laufen in der Seite, kennen hier also nichts außer dem, was man ihnen mitgibt.
import { cpSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

// Legt eine Wegwerfkopie des Spiels nach to, ohne Umweg über ein CDN und ohne fremde Schriften. from: das Spiel selbst oder ein Paket aus tools/pages.sh.
// -> der Ordner, in dem alle Skripte liegen. Im Paket heißt er nach der Fassung (v-…), sonst liegen js und modules ganz oben.
export function lay(from, to, pub) { // pub: öffentlicher Schlüssel fürs Admin-Panel, den echten privaten kennt kein Test
  const page = readFileSync(join(from, 'index.html'), 'utf8'), code = /="(v-[^/"]+)\/js\//.exec(page)?.[1] ?? '', lib = join(to, code, 'js/lib.js');
  for (const f of code ? [code] : ['js', 'modules']) cpSync(join(from, f), join(to, f), { recursive: true });
  writeFileSync(lib, readFileSync(lib, 'utf8').replace(/const FROM = \[.*\];/, "const FROM = ['./vendor/three.module.min.js'];"));
  writeFileSync(join(to, 'index.html'), page.replace(/<link[^>]+https:\/\/[^>]+>/g, ''));
  const chef = join(to, code, 'js/chef.js');
  if (pub) { const s = readFileSync(chef, 'utf8'), own = s.replace(/PUB = \{.*?\}/, `PUB = ${JSON.stringify(pub)}`); if (own === s) throw new Error('PUB fehlt in js/chef.js'); writeFileSync(chef, own); }
  return code;
}

// Läuft vor dem Spiel. Merkt sich die Leitungen, damit man später nachsehen kann, was durchging. deaf: Dieser Browser erfährt nie, wo die anderen sind, und verrät es auch nicht.
export function before([settings, conf, deaf]) {
  localStorage.setItem('hops.settings', settings); localStorage.setItem('hops-tips', '["hop","strafe","slide","walljump","wallrun","hook","perfect","surf"]');
  // Ein fertiges Paket schaltet mit einer Zeile in index.html selbst ein. Hier darf sie nichts überschreiben, sonst fragt der Test die echten Vermittler
  if (conf) Object.defineProperty(globalThis, 'HOPS_DIRECT', { get: () => conf, set: (v) => { globalThis.SWITCH = v; } });
  const R = globalThis.RTCPeerConnection, bare = (d) => (deaf && d ? { type: d.type, sdp: d.sdp.replace(/a=candidate.*\r\n/g, '') } : d);
  globalThis.PCS = [];
  globalThis.RTCPeerConnection = class extends R {
    constructor(...a) { super(...a); PCS.push(this); }
    get localDescription() { return bare(super.localDescription); }
    setRemoteDescription(d) { return super.setRemoteDescription(bare(d)); }
  };
}
// Ein Controller aus Papier. Knöpfe und Sticks stellt der Test in GP, buzz zählt, wie oft er rütteln sollte.
export function gamepad() {
  const gp = globalThis.GP = { index: 0, id: 'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)', mapping: 'standard', connected: true, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })), buzz: 0, vibrationActuator: { playEffect: async () => { gp.buzz++; } } };
  navigator.getGamepads = () => [gp, null, null, null];
}
// Eigene Bildschleife: rechnet 60 mal pro Sekunde, zeichnet nur jedes zwölfte Bild. Schreibt mit, was passiert.
export function driver() {
  const T = globalThis.T = { n: 0, ev: [], net: [], modes: [], pilot: null };
  let last = performance.now();
  const step = () => {
    const now = performance.now(), dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    HOPS.blind = T.n++ % 12 !== 0;
    HOPS.advance(dt);
    if (T.clicked && !T.there && HOPS.mode === 'game' && HOPS.G.online) T.there = performance.now();
    if (T.modes.at(-1) !== HOPS.mode) T.modes.push(HOPS.mode);
    setTimeout(step, Math.max(0, 16.6 - (performance.now() - now)));
  };
  HOPS.bus.on('*', (d, type) => { if (type === 'net') { if (T.net.at(-1) !== d.state) T.net.push(d.state); } else if (T.ev.length < 9000) T.ev.push([type, { ...d }]); });
  addEventListener('click', () => { T.clicked = performance.now(); T.there = 0; }, true); // ab hier zählt die Zeit bis zum Spiel
  const take = HOPS.input.take;
  HOPS.input.take = (slot) => { const i = take(slot); return T.pilot?.(i) ?? i; };
  T.put = (x, y, z, yaw) => { const m = HOPS.me; Object.assign(m.s, { x, y, z, vx: 0, vy: 0, vz: 0, ground: false, sliding: false, run: null, hook: null, mantle: null, stepOff: 0 }); Object.assign(m.prev, { x, y, z }); Object.assign(HOPS.input, { yaw, pitch: 0 }); };
  T.look = (id) => { const f = HOPS.G.byId.get(id), m = HOPS.me, dx = f.view.x - m.s.x, dz = f.view.z - m.s.z; Object.assign(HOPS.input, { yaw: Math.atan2(-dx, -dz), pitch: Math.atan2(f.view.y + 1 - m.s.y - 1.62, Math.hypot(dx, dz)) }); };
  // Schießt mit dem Gewehr auf id, bis n Schüsse raus sind
  T.fire = (id, n) => new Promise((done) => {
    let shots = 0, was = false;
    const t0 = performance.now(), off = HOPS.bus.on('shot', (d) => { if (d.id === 'me') shots++; });
    T.pilot = (i) => {
      T.look(id);
      const on = HOPS.me.slot === 0, fire = on && shots < n, tap = fire && !was;
      was ||= fire;
      if (shots >= n || performance.now() - t0 > 6000) { T.pilot = null; off?.(); done(shots); }
      return { ...i, yaw: HOPS.input.yaw, pitch: HOPS.input.pitch, exact: tap, slot: on ? -1 : 0, fire, fireTap: tap }; // exact: Der Schuss geht genau dorthin, sonst verteilt main.js die Drehung über das Bild
    };
  });
  // Läuft, springt und rutscht im Kreis, damit es etwas zu übertragen gibt
  T.run = (on) => { let n = 0; T.pilot = on ? (i) => { HOPS.input.yaw += 0.011; const k = n++ % 70; return { ...i, yaw: HOPS.input.yaw, f: 1, jump: k < 3, jumpTap: k === 0, slide: k > 45 }; } : null; };
  T.info = () => {
    const f = (f) => ({ id: f.id, name: f.name, bot: !!f.bot, alive: f.alive, hp: Math.round(f.hp), ping: f.ping, s: [f.score, f.kills, f.deaths], at: [f.view.x, f.view.y, f.view.z] }), error = document.querySelector('.hu-fehler');
    return { mode: HOPS.mode, online: !!HOPS.G.online, me: HOPS.me && f(HOPS.me), all: HOPS.G.fighters.map(f), hash: location.hash, error: error.hidden ? '' : error.textContent, net: T.net.join(' > '), took: Math.round(T.there - T.clicked) };
  };
  // Was bisher durch die Leitungen ging: Nutzlast je Kanal und alles zusammen, wie es über UDP läuft (dazu kommen je Paket 28 Bytes für IP und UDP)
  T.traffic = async () => {
    const sum = { t: performance.now(), out: 0, in: 0, states: 0, wireOut: 0, wireIn: 0 };
    for (const pc of PCS) if (pc.connectionState === 'connected') for (const s of (await pc.getStats()).values()) {
      if (s.type === 'data-channel') { sum.out += s.bytesSent; sum.in += s.bytesReceived; if (s.label === 'fast') sum.states += s.messagesReceived; }
      if (s.type === 'candidate-pair' && s.nominated) { sum.wireOut += s.bytesSent + 28 * s.packetsSent; sum.wireIn += s.bytesReceived + 28 * s.packetsReceived; }
    }
    return sum;
  };
  step();
}
