/** Small paginated 0xB0 list shared by player views with enhanced overlays. */
export function openStandardList(api, state, { title, rows, page = 0, onSelect,
  emptyText = 'Nothing to show.', gumpId = 0x4E554F4C }) {
  const size = 8;
  const lastPage = Math.max(0, Math.ceil(rows.length / size) - 1);
  const selected = Math.max(0, Math.min(lastPage, page));
  const visible = rows.slice(selected * size, (selected + 1) * size);
  if (!api.gumps?.send) {
    state.sendSystemMessage?.(`${title} (${rows.length}):`);
    if (!visible.length) state.sendSystemMessage?.(emptyText);
    visible.forEach((row) => state.sendSystemMessage?.(row.label));
    return;
  }
  const texts = [title, `Page ${selected + 1}/${lastPage + 1}`];
  const layout = ['{ page 0 }', '{ resizepic 0 0 5054 570 390 }',
    '{ text 22 15 1153 0 }', '{ text 22 40 70 1 }'];
  if (!visible.length) {
    texts.push(emptyText);
    layout.push('{ text 22 76 1152 2 }');
  }
  visible.forEach((row, index) => {
    const y = 70 + index * 34;
    texts.push(String(row.label).slice(0, 90));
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
  api.gumps.send(state, {
    definitionId: 'server:commands-standard-list-gump:open-standard-list',
    gumpId, layout: layout.join(' '), texts,
  }, (response) => {
    const button = response?.buttonId | 0;
    if (button === 10 || button === 11) return openStandardList(api, state, {
      title, rows, page: selected + (button === 10 ? -1 : 1), onSelect, emptyText, gumpId,
    });
    const row = visible[button - 100];
    if (row) onSelect?.(row, state);
  });
}
