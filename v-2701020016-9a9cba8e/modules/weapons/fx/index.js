// Alle Effekte in der Welt. index.js (createWeaponView) füttert sie mit den Ereignissen vom bus.
import { rand } from '../../../js/lib.js';
import { createParticles } from './particles.js';
import { createGunFx } from './guns.js';
import { createBoomFx } from './boom.js';
import { createBodyFx } from './body.js';
import { createMoveFx } from './moves.js';
import { createPartyFx } from './party.js';

export function createFx({ scene, world, moves: withMoves = true }) {
  const P = createParticles(scene);
  const ctx = { scene, P, world, rand };
  const guns = createGunFx(ctx), boom = createBoomFx(ctx), body = createBodyFx(ctx), moves = withMoves ? createMoveFx(ctx) : null, party = createPartyFx(ctx);
  return {
    P, guns, boom, body, moves, party,
    update(dt, camera) {
      guns.update(dt, camera); boom.update(dt, camera); body.update(dt, camera); moves?.update(dt, camera); party.update(dt, camera);
      P.update(dt);
    },
  };
}
