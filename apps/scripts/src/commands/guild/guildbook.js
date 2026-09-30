// `[guildbook` — guild roster gump.
//
// Phase H.3 UNIFICATION: previously this command sent a server-rendered
// 0xB0 gump (`api.gumps.send`) while `[guild gump` emitted a sentinel
// for the client-side overlay. Two gumps for the same data — confusing
// for players. Now `[guildbook` ALSO emits the sentinel so both verbs
// open the SAME GuildGump overlay. The richer overlay wins; the 0xB0
// layout code is removed.

import { openGuildRoster } from './_roster.js';

export default function register(api) {
  if (!api.commands) return () => {};

  api.commands.register({
    name: 'guildbook',
    help: '[guildbook — open the guild roster gump (same as `[guild gump`).',
    access: 'Player',
    run(ctx) {
      const player = ctx.sender;
      const guild = player._guild ?? api.guilds?.guildOf?.(player.serial) ?? null;
      if (!guild) {
        ctx.state.sendSystemMessage('You belong to no guild. Use `[guild create <name>`.');
        return;
      }
      openGuildRoster(api, ctx.state, guild);
    },
  });

  return () => api.commands.unregister('guildbook');
}
