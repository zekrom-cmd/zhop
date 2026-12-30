// Lässt einen Bot in deiner Haut spielen, für Dauertests und echte Spielbilder.
//   const g = await start(); await autoplay(g, { bots: 7, level: 'schwitzer' }); await g.run(30);
export async function autoplay(g, { bots = 7, level = 'schwitzer', opts = {} } = {}) {
  await g.play({ bots, ...opts });
  await g.ev(async (level) => {
    const { createBots } = await import('/modules/bots/index.js');
    const H = HOPS, take = H.input.take;
    let brain = null, world = null;
    H.input.take = (slot) => {
      const me = H.me;
      if (world !== H.world) { world = H.world; brain = createBots({ map: H.map, world, rng: Math.random, weapons: H.logic.WEAPONS, difficulty: level }); brain.add({ id: 'me', name: 'Auto', difficulty: level }); }
      const mask = new Proxy(me, { get: (t, k) => (k === 'kind' ? 'bot' : t[k]) });
      const inp = brain.update(1 / 128, H.G.fighters.map((f) => (f === me ? mask : { ...f, kind: 'net' })), H.G.time).get('me') ?? take(slot);
      H.input.yaw = inp.yaw; H.input.pitch = inp.pitch;
      return { ...inp, reload: inp.reload && !H.map.course };
    };
    globalThis.stopAuto = () => { H.input.take = take; };
  }, level);
}
