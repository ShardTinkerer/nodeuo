import { mobileBySerial } from '../../_entities.js';

export function openGuildRoster(api, state, guild, page = 0) {
  if (!guild) return state.sendSystemMessage?.('You belong to no guild.');
  const members = [...(guild.members ?? [])]
    .map((serial) => mobileBySerial(api, serial >>> 0))
    .filter(Boolean);
  if (state.supportsNodeUO?.('ui.rich-gumps')) {
    const rows = members.map((mob) =>
      `${(mob.name ?? '?').replace(/[|;]/g, '_')}|${mob.client ? 1 : 0}|${(mob.serial >>> 0) === (guild.leader >>> 0) ? 'leader' : 'member'}`)
      .join(';');
    const payload = [guild.name ?? 'Unnamed', guild.abbr ?? '', guild.type ?? 'Standard', rows]
      .map((part) => String(part).replace(/[|;]/g, '_'));
    // Preserve row delimiters in the last component.
    payload[3] = rows;
    return state.sendSystemMessage?.(`@@OPEN_GUILD_GUMP@@${payload.join('||')}`);
  }
  if (!api.gumps?.send) {
    state.sendSystemMessage?.(`Guild ${guild.name}: ${members.length} members`);
    members.slice(0, 20).forEach((mob) => state.sendSystemMessage?.(
      `  ${mob.name}${mob.client ? ' (online)' : ''}`));
    return;
  }
  const size = 12;
  const lastPage = Math.max(0, Math.ceil(members.length / size) - 1);
  const selected = Math.max(0, Math.min(lastPage, page));
  const visible = members.slice(selected * size, (selected + 1) * size);
  const texts = [guild.name ?? 'Guild', `${members.length} members · page ${selected + 1}/${lastPage + 1}`];
  const layout = ['{ page 0 }', '{ resizepic 0 0 5054 410 380 }',
    '{ text 20 15 1153 0 }', '{ text 20 38 70 1 }'];
  visible.forEach((mob, index) => {
    texts.push(`${mob.name ?? '?'}${mob.client ? ' (online)' : ''}`);
    layout.push(`{ text 25 ${68 + index * 22} 1152 ${texts.length - 1} }`);
  });
  if (selected > 0) {
    texts.push('Previous');
    layout.push('{ button 20 340 4014 4016 1 0 1 }', `{ text 52 342 70 ${texts.length - 1} }`);
  }
  if (selected < lastPage) {
    texts.push('Next');
    layout.push('{ button 300 340 4005 4007 1 0 2 }', `{ text 332 342 70 ${texts.length - 1} }`);
  }
  api.gumps.send(state, { gumpId: 0x4755494C, layout: layout.join(' '), texts }, (response) => {
    if (response?.buttonId === 1) openGuildRoster(api, state, guild, selected - 1);
    if (response?.buttonId === 2) openGuildRoster(api, state, guild, selected + 1);
  });
}
