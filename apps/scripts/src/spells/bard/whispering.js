// Auto-extracted from spells/schools/bard-mastery.js by tools/extract-mastery-spells.mjs.
// Metadata lives in data/config/spells.json; this file only carries
// the cast() implementation.

import { mobilesNear } from '../_helpers.js';

function radius(api, caster, r, fn) {
  for (const m of mobilesNear(api, caster, r)) fn(m);
}

export default {
  name: 'whispering',
  cast(api, ctx) {
    const caster = ctx.sender;
    let affectedBoss = false;
    radius(api, caster, 12, (m) => {
      if (m === caster || m.hp <= 0 || m.ghost) return;
      const boss = !m.isPlayer && !m.client && !m.controlMaster && (
        m.boss?.encounter || api.systems?.peerlessBosses?.getBossDef?.(m.kind)
        || api.monsters?.get?.(m.kind)?.tier === 'boss'
      );
      if (!m.hidden && !boss) return;
      m.hidden = false;
      m._slowedUntil = Math.max(m._slowedUntil || 0, Date.now() + 8_000);
      if (boss) affectedBoss = true;
    });
    if (affectedBoss) api.systems?.questChains?.recordAction?.(caster, 'special', 'whispering-on-boss');
  },
};
