// Ein Bot. Verbindet Kopf (brain), Augen und Ohren (senses), Hände (hands, aim) und Beine (motor, fight).
// Heraus kommt pro Tick nur eine Eingabe wie von Tastatur und Maus. Die Felder hier sind die gemeinsame Tafel, siehe DESIGN.md.
import { clamp, wrap } from './core.js';
import { Brain } from './brain.js';
import { Fight } from './fight.js';
import { Hands } from './hands.js';
import { Motor } from './motor.js';
import { Senses } from './senses.js';

export class Bot {
  constructor(id, { name, style, skill, level }, env) {
    this.id = id; this.name = name; this.style = style; this.skill = skill; this.level = level;
    this.env = env; this.nav = env.nav; this.world = env.world; this.rng = env.rng.fork();
    this.senses = new Senses(env.world, skill, this.rng);
    this.motor = new Motor(env.nav, env.world, skill, this.rng);
    this.hands = new Hands(this);
    this.fight = new Fight(this);
    this.brain = new Brain(this);
    this.inp = { f: 0, r: 0, yaw: 0, pitch: 0, jump: false, jumpTap: false, slide: false, hook: false, hookTap: false, fire: false, fireTap: false, ads: false, reload: false, slot: -1 };
    this.live = false; this.me = null; this.pin = false;
  }

  spawn(me, time) {
    this.live = true; this.spawnT = time;
    this.yaw = me.yaw ?? 0; this.pitch = 0;
    this.mode = 'roam'; this.target = null; this.watch = null;
    this.senses.reset(); this.motor.reset(); this.hands.reset(time); this.fight.reset(); this.brain.reset(time);
  }

  tick(dt, time, me, fighters, tracks) {
    const out = this.inp, s = me.s;
    out.f = out.r = 0; out.slot = -1;
    out.jump = out.jumpTap = out.slide = out.hook = out.hookTap = out.fire = out.fireTap = out.ads = out.reload = false;
    if (!me.alive) { this.live = false; return out; }
    this.me = me; this.time = time; this.fighters = fighters; this.tracks = tracks;
    if (!this.live) this.spawn(me, time);

    this.senses.update(time, me, this.yaw, this.pitch, fighters, this.target);
    this.brain.update(s, time);

    out.yaw = this.yaw; out.pitch = this.pitch;
    // Beine zuerst: Beim freien Laufen bestimmt die Bewegung den Blick, bis er den Gegner bemerkt hat. Fliegt er da gerade übers Wasser, landet er erst (pin).
    const T = this.target, free = !this.watch && !(T && time >= T.reactT);
    this.pin = !free && this.motor.pinned(s, T && time >= T.reactT ? T : this.watch);
    if (this.mode === 'fight' && !this.pin) this.fight.move(s, out, time, dt);
    else this.motor.travel(s, out, this.yaw, dt, free || this.pin, this.skill.move.turn);
    this.hands.update(s, out, time, dt);

    this.yaw = wrap(out.yaw); this.pitch = clamp(out.pitch, -1.5, 1.5);
    out.yaw = this.yaw; out.pitch = this.pitch;
    out.jump = out.jump || out.jumpTap;
    return out;
  }
}
