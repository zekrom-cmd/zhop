// Kopf des Bots: Wen greife ich an, wohin laufe ich, wann ziehe ich mich zurück?
// Schreibt bot.mode ('roam' | 'hunt' | 'push' | 'fight'), bot.target, bot.watch und die Route in bot.motor.
import { hyp2, wrap, yawTo } from '../../core.js';

export class Brain {
  constructor(bot) { this.b = bot; }
  reset(time) { this.thinkT = time + this.b.rng.range(0, 0.15); this.planT = 0; this.trace = null; }

  update(s, time) {
    const b = this.b;
    if (time >= this.thinkT) { this.thinkT = time + b.skill.sense.think * b.rng.range(0.8, 1.2); this.think(s, time); }
    b.watch = this.watchPoint(s, time);
  }

  think(s, time) {
    const b = this.b, mem = b.skill.sense.memory;
    let best = null, top = -1e9, trace = null, fresh = -1e9;
    for (const c of b.senses.list.values()) {
      const f = c.f;
      if (!f.alive) continue;
      const age = time - c.lastT;
      if (c.spotted && c.vis) {
        let v = 60 - c.dist + (c === b.target ? 14 : 0) + (time - c.hurtT < 2 ? 18 : 0) + (100 - f.hp) * 0.12 * b.skill.traits.sense;
        v -= Math.abs(wrap(yawTo(c.x - s.x, c.z - s.z) - b.yaw)) * 9;
        if (f.protect && f.protect > time) v -= 45;
        if (v > top) { top = v; best = c; }
      } else if (age < mem) {
        const v = -age * 6 - hyp2(c.x - s.x, c.z - s.z) * 0.35 + (c === b.target ? 12 : 0) + (time - c.hurtT < 3 ? 10 : 0);
        if (v > fresh) { fresh = v; trace = c; }
      }
    }
    const old = b.target;
    if (best !== old && (best || !old || !old.f.alive || time - old.lastT > 1.2)) { b.target = best; if (best) { b.hands.newTarget(); b.fight.reset(); } }
    if (b.target && !b.target.f.alive) b.target = null;

    const T = b.target;
    if (T && time >= T.reactT) {
      const W = b.env.weapons[b.me.slot ?? 0], far = Math.max(14, (W?.best?.[1] ?? 40) * 0.95);
      // Zu weit weg oder nicht mehr zu sehen: auf dem Weg näher ran. Sonst übernehmen die Kampf-Beine.
      if (T.vis && T.dist < far && !(b.style.near > 0.8 && T.dist > 16)) { b.mode = 'fight'; return; }
      if (b.mode !== 'push' || time > this.planT) {
        const c = b.nav.cellAt(T.x + T.vx * 0.4, T.y + 0.1, T.z + T.vz * 0.4, 0.6, 2);
        if (c >= 0) b.motor.goTo(s, c);
        this.planT = time + 0.7;
      }
      b.mode = 'push';
      return;
    }
    if (trace) {
      const c = b.nav.cellAt(trace.x, trace.y + 0.1, trace.z, 1.5, 3);
      if (c >= 0 && (b.mode !== 'hunt' || time > this.planT || this.trace !== trace)) { b.motor.goTo(s, c); this.planT = time + 1.2; this.trace = trace; }
      if (hyp2(trace.x - s.x, trace.z - s.z) < 2.5 + trace.err * 0.5 && Math.abs(trace.y - s.y) < 3) { trace.lastT = -99; b.motor.route.clear(); }
      b.mode = 'hunt';
      if (c >= 0) return;
    }
    this.trace = null;
    if (b.mode !== 'roam' || b.motor.route.done) { b.mode = 'roam'; this.wander(s); }
  }

  // Zielloses Laufen gibt es nicht: Bots pendeln zwischen Orten, an denen viel los ist.
  wander(s) {
    const b = this.b, nav = b.nav, r = b.rng, pick = nav.home;
    let best = -1, top = -1e9;
    for (let i = 0; i < 9; i++) {
      const c = nav.nodes[pick[Math.floor(r.next() * pick.length)]], d = hyp2(nav.X(c) - s.x, nav.Z(c) - s.z);
      const v = -Math.abs(d - 34 * b.style.roam) * 0.05 + r.range(0, 1.2);
      if (v > top) { top = v; best = c; }
    }
    if (best >= 0) b.motor.goTo(s, best);
  }

  // Auf dem Weg zu einem Verdacht: Blick schon mal dorthin richten. null = Blick folgt der Laufrichtung.
  watchPoint(s, time) {
    const b = this.b;
    if (b.mode === 'hunt' && this.trace) {
      const c = this.trace, d = hyp2(c.x - s.x, c.z - s.z);
      if (time - c.hurtT < 1.2 || (d < 16 && d > 1.5 && !b.motor.link)) return c;
    } else if (b.mode === 'push' && b.target) return b.target;
    return null;
  }
}
