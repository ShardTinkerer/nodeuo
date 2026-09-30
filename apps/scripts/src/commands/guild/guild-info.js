// `[guild-info` — opens the same roster on enhanced and classic clients.

import { openGuildRoster } from './_roster.js';

export default function register(api) {
  if (!api.commands) return () => {};
  api.commands.register({
    name: 'guild-info',
    help: '[guild-info — open guild roster gump.',
    access: 'Player',
    run(ctx) {
      const guild = api.guilds?.guildOf?.(ctx.sender.serial) ?? ctx.sender._guild;
      openGuildRoster(api, ctx.state, guild);
    },
  });

  return () => api.commands.unregister('guild-info');
}
