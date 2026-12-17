// `[trick-or-treat` — player-facing Halloween trigger. Targets an NPC
// in adjacent range and rolls a treat-or-prank outcome via the
// systems/halloween engine. Active only during October (UTC) unless
// the admin overrides via `[halloween on`.
//
// `[halloween on|off|status` — admin override for testing / forced
// event runs.

import { mobileBySerial } from '../../_entities.js';

export const SERVUO_TRICK_OR_TREAT_CLASSES = ['TrickOrTreat', 'TrickOrTreatTarget'];

/** @param {import('@uo/server/src/scripts.js').ScriptAPI} api */
export default function register(api) {
  if (!api.commands || !api.targeting) return () => {};
  const halloween = api.systems?.halloween;
  if (!halloween) {
    api.log?.('halloween: halloween system unavailable');
    return () => {};
  }

  function showBazaar({ state, sender }) {
    const view = halloween.bazaar(api.world, sender);
    if (state.supportsNodeUO?.('ui.rich-gumps')) {
      state.sendSystemMessage('@@OPEN_TOT_GUMP@@' + JSON.stringify(view));
      return;
    }
    state.sendSystemMessage(`Halloween bazaar ${view.active ? 'open' : 'closed'} — ${view.candyCount} candies in your pack.`);
    for (const { key, cost } of view.costumes) state.sendSystemMessage(`[trickortreat ${key} — ${cost} candies`);
  }

  api.commands.register({
    name: 'trickortreat',
    help: '[trickortreat [costume] — view the Halloween bazaar or exchange candies for a costume.',
    access: 'Player',
    run(ctx) {
      const [key, extra] = ctx.args;
      if (!key || key === 'gump' || key === 'list') return showBazaar(ctx);
      if (extra) return ctx.state.sendSystemMessage('Use [trickortreat <costume>.');
      ctx.state.sendSystemMessage(halloween.redeem(api.world, ctx.sender, key.toLowerCase()));
      if (ctx.state.supportsNodeUO?.('ui.rich-gumps')) showBazaar(ctx);
    },
  });

  api.commands.register({
    name: 'trick-or-treat',
    help: '[trick-or-treat [gump] — ask a nearby NPC for a treat during October, or browse costumes.',
    access: 'Player',
    run(ctx) {
      const sub = String(ctx.args[0] ?? '').toLowerCase();
      if (sub === 'gump' || sub === 'costumes') return showBazaar(ctx);
      if (!halloween.isActive()) return ctx.state.sendSystemMessage('It is not the spooky season.');
      if (ctx.sender.ghost || ctx.sender.dead || ctx.sender.hp <= 0) return ctx.state.sendSystemMessage('You must be alive.');
      ctx.state.sendSystemMessage('Trick or treat? Target a nearby townsperson.');
      api.targeting.request(ctx.state, (picked) => {
        if (!picked?.serial || ctx.state.mobile !== ctx.sender) return;
        const mob = mobileBySerial(api, picked.serial >>> 0);
        halloween.apply(api, mob, ctx.sender, api.world);
      }, { kind: 0 });
    },
  });

  api.commands.register({
    name: 'halloween',
    help: '[halloween on|off|status — force Halloween event on/off (admin override).',
    access: 'GM',
    run(ctx) {
      const arg = String(ctx.args ?? '').trim().toLowerCase();
      if (arg === 'on' || arg === 'off') {
        halloween.setOverride(arg);
        ctx.state.sendSystemMessage(`Halloween override → ${arg}`);
        return;
      }
      if (arg === 'clear' || arg === 'auto') {
        halloween.setOverride(null);
        ctx.state.sendSystemMessage('Halloween override cleared — auto by month.');
        return;
      }
      ctx.state.sendSystemMessage(
        `Halloween is currently ${halloween.isActive() ? 'ACTIVE' : 'INACTIVE'}. Use on/off/clear.`);
    },
  });

  return () => {
    api.commands.unregister('trick-or-treat');
    api.commands.unregister('trickortreat');
    api.commands.unregister('halloween');
  };
}
