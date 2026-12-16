// Public calendar for admin-authored shard events, using only standard gumps.
const PAGE_SIZE = 7;

function publicEvents(api) {
  const rows = api.ctx?.platformOperations?.listLiveEvents?.()?.events ?? [];
  const now = Date.now();
  return rows.filter(row => row.status === 'active' && (!row.startsAt || row.startsAt <= now)
      && (!row.endsAt || row.endsAt >= now))
    .sort((a, b) => (a.startsAt || 0) - (b.startsAt || 0));
}

function timeLabel(value) {
  const date = new Date(value);
  return value && Number.isFinite(date.getTime())
    ? date.toISOString().slice(0, 16).replace('T', ' ') + ' UTC' : 'time TBA';
}

function detail(api, state, event, page) {
  const phase = event.phases?.find((row) => row.id === event.currentPhase);
  const lines = [event.title, `${timeLabel(event.startsAt)} · ${event.status}`,
    event.description || 'No description.', `Current phase: ${phase?.label || phase?.id || 'TBA'}`,
    ...(phase?.objectives ?? []).map((objective) => `• ${objective}`)];
  if (!api.gumps?.send) {
    lines.forEach((line) => state.sendSystemMessage(line));
    return;
  }
  const texts = lines.map((line) => String(line).slice(0, 150));
  const layout = ['{ page 0 }', '{ resizepic 0 0 5054 580 370 }'];
  texts.slice(0, 12).forEach((_line, index) => layout.push(
    `{ text 22 ${18 + index * 25} ${index === 0 ? 1153 : 1152} ${index} }`));
  texts.push('Back');
  layout.push('{ button 22 335 4014 4016 1 0 1 }', `{ text 55 337 70 ${texts.length - 1} }`);
  api.gumps.send(state, { gumpId: 0x43414C44, layout: layout.join(' '), texts }, (response) => {
    if (response?.buttonId === 1) show(api, state, page);
  });
}

function show(api, state, page = 0) {
  const events = publicEvents(api);
  const lastPage = Math.max(0, Math.ceil(events.length / PAGE_SIZE) - 1);
  const selected = Math.max(0, Math.min(lastPage, page));
  const rows = events.slice(selected * PAGE_SIZE, (selected + 1) * PAGE_SIZE);
  if (!api.gumps?.send) {
    if (!rows.length) state.sendSystemMessage('No events are currently scheduled.');
    rows.forEach((row) => state.sendSystemMessage(`${timeLabel(row.startsAt)} ${row.title} — [calendar ${row.id}`));
    return;
  }
  const texts = ['Shard calendar', `Page ${selected + 1}/${lastPage + 1}`];
  const layout = ['{ page 0 }', '{ resizepic 0 0 5054 580 380 }',
    '{ text 22 15 1153 0 }', '{ text 22 40 70 1 }'];
  if (!rows.length) {
    texts.push('No events are currently scheduled.');
    layout.push('{ text 22 75 1152 2 }');
  }
  rows.forEach((row, index) => {
    const y = 70 + index * 37;
    texts.push(`${timeLabel(row.startsAt)} — ${row.title}`.slice(0, 82));
    layout.push(`{ button 22 ${y} 4005 4007 1 0 ${100 + index} }`,
      `{ text 55 ${y} 1152 ${texts.length - 1} }`);
  });
  if (selected > 0) {
    texts.push('Previous');
    layout.push('{ button 22 340 4014 4016 1 0 10 }', `{ text 55 342 70 ${texts.length - 1} }`);
  }
  if (selected < lastPage) {
    texts.push('Next');
    layout.push('{ button 450 340 4005 4007 1 0 11 }', `{ text 483 342 70 ${texts.length - 1} }`);
  }
  api.gumps.send(state, { gumpId: 0x43414C4C, layout: layout.join(' '), texts }, (response) => {
    const button = response?.buttonId | 0;
    if (button === 10) return show(api, state, selected - 1);
    if (button === 11) return show(api, state, selected + 1);
    const event = rows[button - 100];
    if (event) {
      const current = publicEvents(api).find(row => row.id === event.id);
      if (current) detail(api, state, current, selected);
      else state.sendSystemMessage('This event is no longer active.');
    }
  });
}

export default function register(api) {
  if (!api.ctx?.platformOperations?.listLiveEvents) return () => {};
  api.commands.register({ name: 'calendar', access: 'Player',
    help: '[calendar [event-id] — active shard events.',
    run(ctx, args = []) {
      const id = String(args[0] ?? '');
      if (!id) return show(api, ctx.state);
      const event = publicEvents(api).find((row) => row.id === id);
      if (!event) return ctx.state.sendSystemMessage('No public event with that ID.');
      detail(api, ctx.state, event, 0);
    },
  });
  return () => api.commands.unregister('calendar');
}
