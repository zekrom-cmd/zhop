// Admin-Panel im Spiel: sagt der Tafel (modules/ui/admin.js), was gerade gilt, und führt ihre Befehle aus.
// Online entscheidet das Match (modules/net/server/admin.js), hier geht nur der Befehl hin. Gegen Bots macht es diese Datei selbst.
//   desk.state      null = kein Recht, sonst { online, rules, bots, most, level, god, mapId, mode, timed }
//   desk.run(cmd)   ein Befehl von der Tafel
//   desk.begin(me)  nach jeder neuen Runde gegen Bots: Was verstellt ist, gilt weiter, bis man zurück ins Menü geht
import { NORMAL, cleanRules, fetchTo, shiftTime } from './admin.js';

const MOST = 15, ROOM = 16; // Bots höchstens: gegen Bots, und im Raum zusammen mit den Leuten (FULL in modules/net/server/match.js)
const bot = (f) => f.kind === 'bot' || !!f.bot;

// allowed(): Hat dieser Browser den Schlüssel? Siehe js/chef.js. Online prüft das Match ihn selbst.
// game() -> { G, me, map, bots, skins, rival }, play(opts) fängt eine Runde an, resume() geht aus der Pause zurück
export function createDesk({ allowed = () => true, game, net, settings, play, resume}) {
  let rules = NORMAL, held = null; // held: { room, d } Während alle auf eine neue Karte umziehen, gilt noch der letzte Stand aus diesem Raum
  const D = {
    get state() {
      const { G, me, map, rival } = game();
      if (!G || !me || !map) return null;
      const n = G.fighters.filter(bot).length, now = { bots: n, mapId: map.id, mode: G.mode?.id ?? 'ffa' };
      if (G.online) {
        const room = net()?.room;
        if (G.admin) held = { room, d: G.admin }; else if (held?.room !== room) held = null;
        const d = held?.d;
        return d?.boss === 'me' ? { ...now, online: true, rules: d.rules, most: Math.max(0, ROOM - (G.fighters.length - n)), level: d.level, god: d.god, timed: true } : null;
      }
      held = null;
      if (!allowed() || map.course || G.mode?.solo || rival) return null;
      return { ...now, online: false, rules: G.law.rules, most: MOST, level: settings.difficulty ?? 'normal', god: G.fighters.filter((f) => f.god).map((f) => f.id), timed: G.match.timed !== false };
    },
    begin(mine) {
      if (!mine) rules = NORMAL;
      const { G, map } = game();
      if (mine && !map.course && !G.mode?.solo) G.law.set(rules);
    },
    run(cmd) {
      const A = D.state;
      if (!A) return;
      if (A.online) return net().admin(cmd);
      const { G, me, bots, skins } = game(), f = G.byId.get(cmd.id);
      const on = {
        set() { rules = cleanRules(cmd.rules ? { ...G.law.rules, ...cmd.rules } : null); G.law.set(rules); },
        bots() {
          if (cmd.level) { settings.difficulty = cmd.level; bots.setDifficulty(cmd.level); }
          if (!Number.isInteger(cmd.n)) return;
          settings.bots = Math.max(0, Math.min(MOST, cmd.n));
          const { added, removed } = bots.fill(settings.bots, { fighters: G.fighters, worst: (id) => G.byId.get(id)?.score ?? 0 });
          for (const id of removed) { const b = G.byId.get(id); if (G.mode.parcel && b) G.mode.died(b); G.remove(id); } // wer das Paket hat, lässt es fallen
          for (const b of added) { const n = G.add({ skin: skins[G.fighters.length % skins.length] ?? 1, ...b, kind: 'bot' }); if (G.match.phase === 'play') G.spawn(n); }
        },
        time() { shiftTime(G, cmd.add); },
        end() { resume(); G.finish(); },
        again() { play(); },
        go() { play({ map: cmd.map ?? A.mapId, rules: cmd.rules ?? A.mode }); },
        here() { fetchTo(G, f, me); },
        god() { if (f) f.god = cmd.on === true; },
      };
      if (Object.hasOwn(on, cmd.do)) on[cmd.do]();
    },
  };
  return D;
}
