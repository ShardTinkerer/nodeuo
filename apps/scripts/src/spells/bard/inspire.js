// Auto-extracted from spells/schools/bard-mastery.js by tools/extract-mastery-spells.mjs.
// Metadata lives in data/config/spells.json; this file only carries
// the cast() implementation.

import { mobilesNear } from '../_helpers.js';

function radius(api, caster, r, fn) {
  for (const m of mobilesNear(api, caster, r)) fn(m);
}

export default {
  name: 'inspire',
  cast(api, ctx) {
    const caster = ctx.sender;
    const party = api.party?.partyOf?.(caster.serial);
    let inspiredMember = false;
    radius(api, caster, 8, (m) => {
          if (m === caster || m.notoriety > 2) return;
          m._inspireUntil = Date.now() + 60_000;
          m._inspireDmgBonus = 0.20;
          if (party?.members?.includes(m.serial) && m.client) inspiredMember = true;
        });
    if (inspiredMember) api.systems?.questChains?.recordAction?.(caster, 'special', 'inspire-in-party');
  },
};
