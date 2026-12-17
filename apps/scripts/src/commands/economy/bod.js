import { packItems } from '../../_inventory.js';
import { nearbyMobiles } from '../../_spatial.js';
import { bodsSystem } from '../../_bods.js';
// [bod — Bulk Order Deed browse + claim. Mirrors ServUO's
// "Combine Deed" / "Reward Choice" gumps in chat-driven form.
//
//   [bod list           — show all bulk orders in your pack
//   [bod rewards        — list available rewards for COMPLETED deeds
//   [bod claim <key>    — redeem a reward by recipe key
//   [bod combine <hexA> <hexB>  — bind small BOD A to large BOD B

export default function register(api) {
  if (!api.commands || !api.world || !api.game?.mobile?.giveItem) return () => {};

  const bods = bodsSystem(api);

  function ownedBods(player) {
    return [...packItems(api, player)].filter((it) => it.bod);
  }
  function bind(ctx, sm, lg) {
    const list = ownedBods(ctx.sender);
    const small = list.find((it) => it.serial === sm);
    const large = list.find((it) => it.serial === lg);
    if (!small || !large) return ctx.state.sendSystemMessage('Both deeds must be in your backpack.');
    const r = bods.bindSmallToLarge(large.bod, small);
    if (!r.ok) return ctx.state.sendSystemMessage(`Combine failed: ${r.reason}`);
    small.bod.boundTo = large.serial;
    api.world.markEntityProperties?.(small, 'item');
    api.world.markEntityProperties?.(large, 'item');
    ctx.state.sendSystemMessage('Small BOD bound to large.');
  }
  api.commands.register({
    name: 'bod',
    help: '[bod request|list|rewards|claim <deedHex>|combine <smallHex> <largeHex>',
    access: 'Player',
    run(ctx, args = ctx.args) {
      const sub = (args?.[0] ?? '').toLowerCase();
      const sender = ctx.sender;
      const list = ownedBods(sender);
      switch (sub) {
        case 'request': {
          for (const npc of nearbyMobiles(api, sender, sender, 4)) {
            const skill = bods.bodVendorSkill(npc);
            if (!skill || npc.isPlayer) continue;
            const pending = list.find(
              (i) => i.bod.skill === skill && !i.bod.large && i.bod.progress < i.bod.quantity,
            );
            if (pending)
              return ctx.state.sendSystemMessage(`Finish your current order: ${pending.bod.label}.`);
            const large = list.find(
              (i) => i.bod.skill === skill && i.bod.large && !bods.isLargeBodComplete(i.bod),
            );
            const bod = bods.makeRandomBOD(skill, large?.bod);
            const deed = api.game.mobile.giveItem(
              sender,
              {
                itemId: 0x14ef,
                script: 'bulk-order-deed',
                name: bod.label,
                stackable: false,
                hue: bod.exceptional ? 0x66d : 0x46,
              },
              { randomGrid: true },
            );
            if (!deed) return ctx.state.sendSystemMessage('You need room for the deed.');
            deed.bod = bod;
            api.world.markEntityProperties?.(deed, 'item');
            return ctx.state.sendSystemMessage(
              `New order: ${bod.label}. Drop it on a matching vendor when complete.`,
            );
          }
          return ctx.state.sendSystemMessage('Stand near a blacksmith, tailor, bowyer or scribe.');
        }
        case 'largegump': {
          // Phase H.2 — open the LargeBodGump overlay for a specific
          // large BOD by serial hex.
          const hex = args?.[1] ?? '';
          const ser = parseInt(hex, 16) >>> 0;
          const it = list.find((x) => x.serial >>> 0 === ser);
          if (!it || !it.bod?.large) {
            ctx.state.sendSystemMessage('No large BOD with that serial in your pack.');
            return;
          }
          const b = it.bod;
          const slots = b.slots
            .map((s) => `${s.material ?? ''}|${s.done ? 1 : 0}|${s.label ?? ''}`)
            .join(';');
          const payload = [
            it.serial.toString(16),
            (b.label ?? '?').replace(/[|;]/g, '_'),
            slots,
            b.skill,
            b.material,
            Number(b.exceptional),
            b.reward,
          ].join('||');
          ctx.state.sendSystemMessage?.(`@@OPEN_LARGEBOD_GUMP@@${payload}`);
          return;
        }
        case 'rewardsgump': {
          // Phase H.2 — open the BOD rewards browser overlay.
          // Pulls all completed BODs and emits one row per available reward.
          if (!bods) {
            ctx.state.sendSystemMessage('BOD engine missing.');
            return;
          }
          const rows = [];
          for (const it of list) {
            const b = it.bod;
            if (!bods.canClaimBod(it)) continue;
            const reward = bods.rollBodReward?.(b);
            if (!reward) continue;
            for (const e of reward) {
              rows.push(
                `${it.serial.toString(16)}|${e.itemId.toString(16)}|${e.amount ?? 1}|${(e.name ?? '?').replace(/[|;]/g, '_')}`,
              );
            }
          }
          ctx.state.sendSystemMessage?.(`@@OPEN_BODREWARDS_GUMP@@${rows.join(';')}`);
          return;
        }
        case '':
        case 'list': {
          if (!list.length) {
            ctx.state.sendSystemMessage('You have no bulk orders.');
            return;
          }
          ctx.state.sendSystemMessage(`Bulk orders (${list.length}):`);
          for (const it of list) {
            const b = it.bod;
            const status = b.large
              ? `${b.slots.filter((s) => s.done).length}/${b.slots.length} slots`
              : `${b.progress}/${b.quantity}`;
            const ex = b.exceptional ? '*' : ' ';
            ctx.state.sendSystemMessage(
              `  [${it.serial.toString(16)}]${ex} ${b.label} — ${status} — ${b.material}`,
            );
          }
          return;
        }
        case 'rewards': {
          if (!bods) {
            ctx.state.sendSystemMessage('BOD engine missing.');
            return;
          }
          let any = false;
          for (const it of list) {
            const b = it.bod;
            if (!bods.canClaimBod(it)) continue;
            const reward = bods.rollBodReward?.(b);
            if (!reward) continue;
            for (const e of reward) {
              const mat = e.material ? `[${e.material}]` : '';
              const amt = `×${e.amount ?? 1}`;
              ctx.state.sendSystemMessage(
                `REWARD ${it.serial.toString(16)} ${amt}${mat ? ' ' + mat : ''} :: ${e.name ?? '(reward)'}`,
              );
              any = true;
            }
          }
          if (!any) ctx.state.sendSystemMessage('No completed bulk orders ready for reward.');
          return;
        }
        case 'claim': {
          const key = String(args[1] ?? '');
          const deed = /^[a-f0-9]{1,8}$/i.test(key) && list.find((it) => it.serial === parseInt(key, 16));
          if (!deed || !bods.claimBodReward(api.world, sender, deed, { choice: 0 })) {
            ctx.state.sendSystemMessage('Choose a completed, unbound order in your backpack.');
          }
          return;
        }
        case 'combine': {
          const first = parseInt(args[1], 16) >>> 0;
          if (!args[2] && first && api.targeting?.request) {
            ctx.state.sendSystemMessage('Target a completed small bulk order.');
            api.targeting.request(ctx.state, (picked) => bind(ctx, picked?.serial, first), { kind: 0 });
            return;
          }
          bind(ctx, first, parseInt(args[2], 16) >>> 0);
          return;
        }
        default:
          ctx.state.sendSystemMessage('Usage: [bod list|rewards|claim|combine');
      }
    },
  });
  return () => api.commands.unregister('bod');
}
