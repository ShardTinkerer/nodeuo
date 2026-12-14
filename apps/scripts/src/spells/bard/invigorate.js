// Auto-extracted from spells/schools/bard-mastery.js by tools/extract-mastery-spells.mjs.
// Metadata lives in data/config/spells.json; this file only carries
// the cast() implementation.

import { mobilesNear } from '../_helpers.js';

function radius(api, caster, r, fn) {
  for (const m of mobilesNear(api, caster, r)) fn(m);
}

export default {
  name: 'invigorate',
  cast(api, ctx) {
    const caster = ctx.sender;
    const allies = new Set();
    radius(api, caster, 8, (m) => {
          if (m === caster || m.notoriety > 2) return;
          m.hpRegenBonusUntil = Date.now() + 60_000;
          m.hpRegenBonus = 4;
          if (m.client && m.hp > 0) allies.add(m.serial);
        });
    if (allies.size >= 3) api.systems?.questChains?.recordAction?.(caster, 'special', 'invigorate-3-allies');
  },
};
