// Party finder for every UO client. Joining sends the ordinary party invite.
const PAGE_SIZE = 8;
const lastBroadcast = new Map();

function show(api, state, page = 0) {
  const listings = api.ctx.partyFinder.list();
  const lastPage = Math.max(0, Math.ceil(listings.length / PAGE_SIZE) - 1);
  const selected = Math.max(0, Math.min(lastPage, page));
  const rows = listings.slice(selected * PAGE_SIZE, (selected + 1) * PAGE_SIZE);
  if (!api.gumps?.send) {
    state.sendSystemMessage('Party finder:');
    rows.forEach((row) => state.sendSystemMessage(
      `${row.leaderSerial.toString(16)} ${row.leaderName}: ${row.activity} — [lfg join ${row.leaderSerial.toString(16)}`));
    if (!rows.length) state.sendSystemMessage('No groups are looking for players.');
    return;
  }
  const texts = ['Party finder', `Page ${selected + 1}/${lastPage + 1} · [lfg post <activity>`];
  const layout = ['{ page 0 }', '{ resizepic 0 0 5054 580 390 }',
    '{ text 22 15 1153 0 }', '{ text 22 39 70 1 }'];
  if (!rows.length) {
    texts.push('No groups are looking for players.');
    layout.push('{ text 22 75 1152 2 }');
  }
  rows.forEach((row, index) => {
    const y = 70 + index * 34;
    texts.push(`${row.leaderName}: ${row.activity}`);
    layout.push(`{ button 22 ${y} 4005 4007 1 0 ${100 + index} }`,
      `{ text 55 ${y} 1152 ${texts.length - 1} }`);
  });
  if (selected > 0) {
    texts.push('Previous');
    layout.push('{ button 22 350 4014 4016 1 0 10 }', `{ text 55 352 70 ${texts.length - 1} }`);
  }
  if (selected < lastPage) {
    texts.push('Next');
    layout.push('{ button 450 350 4005 4007 1 0 11 }', `{ text 483 352 70 ${texts.length - 1} }`);
  }
  api.gumps.send(state, { gumpId: 0x4C464720, layout: layout.join(' '), texts }, (response) => {
    const button = response?.buttonId | 0;
    if (button === 10) return show(api, state, selected - 1);
    if (button === 11) return show(api, state, selected + 1);
    const listing = rows[button - 100];
    if (listing) apply(api, state, listing.leaderSerial);
  });
}

function apply(api, state, leaderSerial) {
  const result = api.ctx.partyFinder.apply(state.mobile?.serial, leaderSerial);
  state.sendSystemMessage(result.ok
    ? `Party invitation from ${result.listing.leaderName} sent. Accept it in your party window.`
    : `Party finder: ${result.error}.`);
}

export default function register(api) {
  if (!api.ctx?.partyFinder) return () => {};
  api.commands.register({
    name: 'lfg', access: 'Player',
    help: '[lfg [list|post <activity>|join <leader-id>|close] — find a group.',
    run(ctx, args = []) {
      const state = ctx.state;
      if (!state?.mobile) return;
      const action = String(args[0] ?? 'list').toLowerCase();
      if (action === 'list') return show(api, state);
      if (action === 'post' || (action !== 'close' && action !== 'join' && action !== 'list')) {
        // Preserve the old `[lfg <activity>` spelling as an alias for post.
        const activity = (action === 'post' ? args.slice(1) : args).join(' ');
        const result = api.ctx.partyFinder.post(state.mobile.serial, activity);
        if (!result.ok) return state.sendSystemMessage(`Party finder: ${result.error}.`);
        state.sendSystemMessage('Your group is listed for 30 minutes. Use [lfg close when done.');
        const now = Date.now();
        if (now - (lastBroadcast.get(state.mobile.serial) ?? 0) >= 60_000) {
          lastBroadcast.set(state.mobile.serial, now);
          const line = `[LFG] ${result.listing.leaderName}: ${result.listing.activity} — use [lfg to join.`;
          for (const connection of api.ctx.connections ?? []) connection.sendSystemMessage?.(line);
          if (lastBroadcast.size > 1000) lastBroadcast.clear();
        }
        return;
      }
      if (action === 'close') {
        return state.sendSystemMessage(api.ctx.partyFinder.close(state.mobile.serial)
          ? 'Party listing removed.' : 'You have no active listing.');
      }
      if (action === 'join') {
        const id = String(args[1] ?? '');
        if (!/^[0-9a-f]{1,8}$/iu.test(id)) return state.sendSystemMessage('Usage: [lfg join <leader-id>');
        return apply(api, state, Number.parseInt(id, 16));
      }
      state.sendSystemMessage('Usage: [lfg [list|post <activity>|join <leader-id>|close]');
    },
  });
  return () => api.commands.unregister('lfg');
}
