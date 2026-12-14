// Lantern — burning light source with a 10-minute fuel timer. Toggles on
// double-click (lit/unlit), self-extinguishes when the timer runs out.
//
import { broadcastItemUpdate, pushPersonalLight, resolveWearerLight } from '../_shared/broadcast.js';

const DEFAULT_ART = { unlit: 0x0A25, lit: 0x0A22 };
const LANTERN_ART = [DEFAULT_ART, { unlit: 0x0A18, lit: 0x0A15 }];
const BURN_TIME_MS = 10 * 60_000;
const LANTERN_LIGHT_LEVEL = 11;

function updateLanternArt(item) {
  const saved = item._unlitId ?? item.itemId ?? DEFAULT_ART.unlit;
  const art = LANTERN_ART.find(({ unlit, lit }) => saved === unlit || saved === lit);
  // Saves made when the two canonical graphics were reversed can store a lit ID here.
  item._unlitId = art?.unlit ?? saved;
  const graphic = item._lit ? (art?.lit ?? DEFAULT_ART.lit) : item._unlitId;
  if (item.itemId === graphic) return false;
  item.itemId = graphic;
  return true;
}

export default function buildLanternScript(api) {
  return {
    name: 'lantern',
    hasTick: true,
    onCreate(_w, item) {
      item._burnRemainingMs = BURN_TIME_MS;
      updateLanternArt(item);
    },
    onTick(world, item, dt) {
      if (item._lit == null) return;
      const burning = item._lit;
      if (burning) {
        // Script ticks receive elapsed seconds; fuel state is stored in ms.
        item._burnRemainingMs = Math.max(0, (item._burnRemainingMs ?? BURN_TIME_MS)
          - Math.max(0, Number(dt) || 0) * 1000);
        if (item._burnRemainingMs <= 0) item._lit = false;
      }
      const burnedOut = burning && !item._lit;
      if (updateLanternArt(item) || burnedOut) broadcastItemUpdate(api, world, item);
      if (burnedOut) {
        const li = resolveWearerLight(world, item);
        if (li) pushPersonalLight(api, li.wearer, 0);
      }
    },
    onUse(world, item) {
      item._lit = !item._lit;
      updateLanternArt(item);
      broadcastItemUpdate(api, world, item);
      // Push 0x4E PersonalLight halo to the wearer (if equipped) so
      // the client's light-overlay brightens the area around them.
      // User report 2026-05-18: lantern toggled on but no glow.
      const li = resolveWearerLight(world, item);
      if (li) pushPersonalLight(api, li.wearer, li.level);
      return true;
    },
    onEquip(world, item, mob) {
      if (updateLanternArt(item)) broadcastItemUpdate(api, world, item);
      if (item._lit) pushPersonalLight(api, mob, LANTERN_LIGHT_LEVEL);
    },
    onUnequip(_w, item, mob) {
      if (mob) pushPersonalLight(api, mob, 0);
    },
  };
}
