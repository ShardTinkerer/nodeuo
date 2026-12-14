// Scrolls use the standard spell dispatcher. A targeting cursor never pays
// the item cost until the server accepts the cast and validates the target.
import { itemBySerial, mobileBySerial } from '../../../_entities.js';
import { isInPack } from '../../../_inventory.js';
import { consumeOne } from '../_shared/consume.js';

function spellFor(spells,item) {
  if (item.spellId) return spells?.getSpell?.(Number(item.spellId));
  const slug = String(item.spellSlug ?? '').trim().toLowerCase();
  if (!slug) return null;
  return spells?.allSpells?.().find(def => def.name.toLowerCase().replace(/\s+/g,'-') === slug);
}

function resolveTarget(api, user, spell, picked) {
  const serial = picked.serial >>> 0;
  let entity = serial && mobileBySerial(api,serial);
  if (!entity && serial && spell.id !== 677) entity = itemBySerial(api,serial);
  if (entity && (entity.nodeUOWorldLayer || 'base') !== (user.nodeUOWorldLayer || 'base')) return null;
  if (spell.targetKind !== 'location') return entity;
  const point = serial ? entity : picked;
  if (!point || point.parent || !Number.isInteger(point.x) || !Number.isInteger(point.y)
      || point.x < 0 || point.y < 0 || point.x >= 0xffff || point.y >= 0xffff) return null;
  return {x:point.x,y:point.y,z:point.z|0,map:point.map ?? user.map,graphic:point.graphic|0};
}

export default function buildMagicScrollScript(api) {
  return {
    name: 'magic-scroll',
    onUse(world, item, user) {
      const state = user?.client;
      if (!state) return true;
      const spells = api.systems?.spells;
      const spell = spellFor(spells,item);
      const say = message => state.sendSystemMessage?.(message);
      const check = () => {
        if (state._closed || user.client !== state || state.mobile !== user ||
            mobileBySerial(api,user.serial) !== user || user.ghost || user.hp <= 0) return false;
        if (!spell || spell.customDraftId != null || !spells?.castSpell || spellFor(spells,item)!==spell) {
          say('This scroll cannot be read.');
          return false;
        }
        if (itemBySerial(api,item.serial)!==item || item.amount<=0 || !isInPack(api,item,user)) {
          say('Place the scroll in your backpack first.');
          return false;
        }
        if (user._castTimer || user._castReadyAt > Date.now()) {
          say('You must wait a moment before casting again.');
          return false;
        }
        return true;
      };
      if (!check()) return true;
      const cast = target => {
        const result = spells.castSpell({
          caster:user, spellId:spell.id, world, target, scroll:true, instant:true,
          accessLevel:state.account?.accessLevel,
          deps:{animate:api.combat?.animate,playSoundNear:api.combat?.playSoundNear,statusEffects:api.statusEffects},
        });
        if (!result?.ok) return say('Cast failed: ' + (result?.reason ?? 'unknown spell') + '.');
        const recovery = Math.max(0,Math.min(6,api.attributes?.effective?.(user)?.fasterCastRecovery | 0));
        user._castReadyAt = Date.now()+Math.max(250,1000-recovery*150,spell.cooldownMs|0);
        consumeOne(api,world,item,user);
      };
      if (!spell.requiresTarget) {
        cast(null);
        return true;
      }
      if (!api.targeting?.request) {
        say('Targeting is unavailable.');
        return true;
      }
      say('Select a target for ' + spell.name + '.');
      let answered = false;
      api.targeting.request(state, picked => {
        if (answered) return;
        answered = true;
        if (!picked || picked.cancelled || !check()) return;
        const target = resolveTarget(api,user,spell,picked);
        if (!target) return say('That is not a valid target.');
        cast(target);
      },{kind:spell.targetKind==='location'?1:0});
      return true;
    },
  };
}
