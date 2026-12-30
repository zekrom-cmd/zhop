// Route eines Bots: Knotenpfad aus dem Wegenetz, in Punkte zerlegt, die der Motor abläuft.
import { hyp2 } from './core.js';
import { WALK, DROP, CLIMB, JUMP, PAD, TRICK } from './nav.js';

export class Route {
  constructor(nav) { this.nav = nav; this.pts = []; this.i = 0; this.goal = -1; this.time = 0; }
  get done() { return this.i >= this.pts.length; }
  clear() { this.pts.length = 0; this.i = 0; this.goal = -1; }

  // pts: { c: Zelle, x, y, z, link?: Kante, die hier beginnt }
  plan(from, goal, allow) {
    const nav = this.nav;
    this.clear();
    const list = nav.path(from, goal, allow);
    if (!list) return false;
    const put = (c, link = null) => {
      const last = this.pts[this.pts.length - 1];
      if (last && last.c === c) { if (link) last.link = link; return; }
      this.pts.push({ c, x: nav.X(c), y: nav.y[c], z: nav.Z(c), link });
    };
    for (const e of list) {
      if (e.kind === WALK) put(nav.nodes[e.b]);
      else { put(e.from, e); put(e.to); }
    }
    put(goal);
    this.goal = goal;
    this.time = list.time;
    this.trim(from);
    return true;
  }

  // Am Anfang nicht erst zurück zur Knotenmitte laufen
  trim(from) {
    const nav = this.nav;
    for (let j = Math.min(3, this.pts.length - 1); j > 0; j--) {
      let link = false;
      for (let k = 0; k < j; k++) if (this.pts[k].link) link = true;
      if (link) continue;
      if (nav.walkLine(from, this.pts[j].x, this.pts[j].z) >= 0) { this.i = j; return; }
    }
  }

  // Weitester Punkt, den man auf gerader Linie erreicht, höchstens bis zum nächsten Sprung oder Fall.
  ahead(c, max = 7) {
    const nav = this.nav, P = this.pts;
    let end = this.i;
    while (end < P.length - 1 && end - this.i < max && !P[end].link) end++;
    for (let j = end; j > this.i; j--) if (nav.walkLine(c, P[j].x, P[j].z, j === this.i ? 0 : 1, 1) >= 0) return j;
    return this.i;
  }

  // Restlänge bis zum Ziel in Metern (grob)
  left(x, z) {
    let d = 0;
    for (let j = this.i; j < this.pts.length; j++) { const p = this.pts[j]; d += hyp2(p.x - x, p.z - z); x = p.x; z = p.z; }
    return d;
  }
}

export { WALK, DROP, CLIMB, JUMP, PAD, TRICK };
