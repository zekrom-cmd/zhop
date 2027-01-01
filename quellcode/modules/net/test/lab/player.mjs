// Ein Mitspieler fürs Labor: das echte Client-Spiel, gesteuert von der Bot-KI, mit eigener Bildrate und eigener, falsch gehender Uhr.
import { createBus } from '../../../../js/bus.js';
import { M } from '../../../../js/move.js';
import * as logic from '../../../weapons/logic.js';
import { createBots } from '../../../bots/index.js';
import { Client } from '../../client/client.js';
import { createNetGame } from '../../client/game.js';

export class Player {
  // fps: Bilder pro Sekunde. off: um so viel geht die eigene Uhr falsch, drift: und so viel läuft sie zu schnell (0.0001 = 0,1 ms pro Sekunde).
  // pilot: eigene Steuerung (time, me, G, player) => inp statt KI. hiccup: [im Schnitt alle x Sekunden, so viele ms] hängt ein Bild.
  // cpu: so viele ms nach dem Bildanfang ist G.smooth höchstens dran, die Uhr geht dann schon weiter
  constructor(sim, link, { map, world, nav, name = 'Test', skin = 1, token = '', fps = 144, off = 0, drift = 0, cpu = 0, level = 'schwitzer', pilot = null, load = 50, hiccup = null } = {}) {
    Object.assign(this, { sim, link, map, world, fps, off, cpu, pilot, hiccup, name });
    this.bus = createBus(); this.log = []; this.G = null; this.acc = 0; this.last = null; this.frames = 0; this.stop = false; this.busy = 0;
    this.onframe = this.ontick = null; // fürs Messen
    this.client = new Client(link, { name, skin, token, now: () => sim.t * (1 + drift) + off + this.busy });
    this.client.onwelcome = () => sim.after(load, () => this.start(nav, level));
    this.client.onclose = (why) => { this.why = why; };
  }
  start(nav, level) {
    const { map, world, bus, sim } = this;
    this.G = createNetGame({ client: this.client, map, world, weapons: logic, bus, rng: sim.rng });
    this.me = this.G.byId.get('me');
    bus.on('*', (d, type) => { if (this.log.length < 5e5) this.log.push([sim.t, type, d]); });
    if (!this.pilot) { this.bots = createBots({ map, world, rng: sim.rng, weapons: logic.WEAPONS, difficulty: level, nav }).listen(bus); this.bots.add({ id: 'me', name: this.name }); }
    this.onstart?.(this);
    this.last = sim.t; this.frame();
  }
  // Wie ticks() in js/main.js
  frame() {
    if (this.stop || this.client.over) return;
    const { sim, G, me } = this, dt = Math.min((sim.t - this.last) / 1000, 0.1);
    this.last = sim.t;
    this.acc += dt;
    const n = Math.min(Math.floor(this.acc / M.tick), 16);
    if (n === 16) this.acc = n * M.tick;
    for (let i = 0; i < n; i++) {
      const inputs = this.pilot ? new Map([['me', this.pilot(G.time, me, G, this)]]) : this.bots.update(M.tick, G.fighters, G.time);
      G.tick(M.tick, inputs); this.acc -= M.tick;
      this.ontick?.(this);
    }
    this.busy = this.cpu * sim.rng();
    G.smooth(Math.min(1, this.acc / M.tick));
    this.busy = 0;
    if (!me.alive && G.match.phase === 'play' && G.time - me.deadT > G.rules.respawn) G.spawn(me);
    this.frames++; this.onframe?.(this);
    let next = 1000 / this.fps;
    if (this.hiccup && sim.rng() < 1 / this.fps / this.hiccup[0]) next += this.hiccup[1];
    sim.after(next * (0.97 + sim.rng() * 0.06), () => this.frame());
  }
}
