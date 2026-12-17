// Guild creation, invitations, membership and chat over standard speech.

import { onlineMobiles } from '../../_spatial.js';
import { openGuildRoster } from './_roster.js';

export default function (api) {
  const { commands, guilds } = api;
  if (!guilds) return;

  const usage = 'Usage: [guild join <name> | invite <character> | leave | say <msg> | gump';
  function promptMember(state, question, action) {
    const actor = state.mobile;
    const guild = guilds.guildOf(actor.serial);
    if (!guild) return state.sendSystemMessage?.('You belong to no guild.');
    if (!api.prompts?.ask) return state.sendSystemMessage?.(usage);
    api.prompts.ask(state, { text: question }, (reply) => {
      if (reply.cancelled || state.mobile !== actor || guilds.guildOf(actor.serial) !== guild) return;
      const text = reply.text?.trim();
      if (text) action(text);
    });
  }

  commands.register({
    name: 'guild-charter', access: 'Player', help: '[guild-charter — read or edit the guild charter.',
    run({ state }) {
      if (!state?.mobile) return;
      const guild = guilds.guildOf(state.mobile.serial);
      if (!guild) return state.sendSystemMessage?.('You belong to no guild.');
      state.sendSystemMessage?.(guild.charter || 'No charter has been written.');
      if (guild.leader !== state.mobile.serial) return;
      promptMember(state, 'Write your guild charter (144 characters):', (text) => {
        if (guilds.setCharter(state.mobile.serial, text)) state.sendSystemMessage?.('Guild charter updated.');
      });
    },
  });
  commands.register({
    name: 'guild',
    help: usage,
    access: 'Player',
    // Second positional parameter is the tokenised argv — same bug fix as
    // partysay: ctx.args doesn't exist on the dispatch context.
    run: (ctx, args) => {
      const state = ctx.state;
      if (!state?.mobile) return;
      const argv = args ?? [];
      const sub = (argv[0] ?? '').toLowerCase();
      if (sub === 'join') {
        const name = argv.slice(1).join(' ').trim();
        if (!name) { state.sendSystemMessage?.('Usage: [guild join <name>'); return; }
        const error = guilds.requestJoin(state.mobile.serial, name);
        state.sendSystemMessage?.(error || 'Joined guild: ' + state.mobile._guild.name);
      } else if (sub === 'invite') {
        const guild = guilds.guildOf(state.mobile.serial);
        if (guild?.leader !== state.mobile.serial) {
          state.sendSystemMessage?.('Only the guild leader can invite players.');
          return;
        }
        const name = argv.slice(1).join(' ').trim().toLowerCase();
        if (!name) return state.sendSystemMessage?.('Usage: [guild invite <character>');
        const matches = [];
        for (const mob of onlineMobiles(api)) {
          if (mob.isPlayer && mob.client && mob.name?.toLowerCase() === name) matches.push(mob);
        }
        if (matches.length !== 1 || !guilds.invite(state.mobile.serial, matches[0].serial)) {
          state.sendSystemMessage?.('Choose one online character without a guild. Use their full name.');
          return;
        }
        matches[0].client.sendSystemMessage?.('Guild invitation from ' + state.mobile.name
          + '. For the next five minutes, type [guild join ' + guild.name);
        state.sendSystemMessage?.('Invitation sent to ' + matches[0].name + '.');
      } else if (sub === 'leave') {
        guilds.leave(state.mobile.serial);
        state.sendSystemMessage?.('You have left your guild.');
      } else if (sub === 'say') {
        const msg = argv.slice(1).join(' ').trim();
        if (!msg) return promptMember(state, 'Message to your guild:', (text) => guilds.chat(state.mobile.serial, text));
        guilds.chat(state.mobile.serial, msg);
      } else if (sub === 'gump') {
        // Phase H.2 — emit sentinel so client opens the rich GuildGump
        // overlay (roster + charter + wars tabs).
        const guild = state.mobile._guild
                   ?? guilds.guildOf?.(state.mobile.serial)
                   ?? null;
        if (!guild) {
          state.sendSystemMessage?.('You belong to no guild.');
          return;
        }
        openGuildRoster(api, state, guild);
      } else {
        state.sendSystemMessage?.(usage);
      }
    },
  });

  return () => { commands.unregister('guild'); commands.unregister('guild-charter'); };
}
