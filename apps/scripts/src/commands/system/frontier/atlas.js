// Every control is a stock UO gump instruction. NodeUO also frames this
// gump with the Seven Ports artwork when available.
const commands = [
  ['frontier', 'Open the Seven Ports field guide.'],
  ['caravan', 'Dispatch cargo, guide wagons and collect wages.'],
  ['settlement', 'Charter a town, build services and elect a mayor.'],
  ['lives', 'Learn the histories of nearby residents and work together.'],
  ['wildlife', 'Follow the herd, count births and protect grazing grounds.'],
  ['regatta', 'Enter a sailing race or inspect the course and records.'],
];

function render(api, state, page) {
  const actor = state.mobile;
  if (!actor || !page || state._closed) return;
  const layout = ['{ page 0 }', '{ resizepic 0 0 5054 604 486 }', '{ checkertrans 10 10 584 466 }'];
  const texts = [];
  function text(x, y, value, hue = 1153, width = 580 - x) {
    layout.push(`{ croppedtext ${x} ${y} ${width} 22 ${hue} ${texts.length} }`);
    texts.push(String(value));
  }
  function button(x, y, label, id, width, hue) {
    layout.push(`{ button ${x} ${y} 4005 4007 1 0 ${id} }`);
    text(x + 33, y, label, hue, width - 33);
  }
  text(24, 18, page.title, 53, 495);
  text(24, 46, page.subtitle, 70);
  layout.push('{ button 542 20 4017 4019 1 0 0 }');
  page.lines.forEach((value, i) => text(24, 88 + 22 * i, value));
  if (page.field) {
    layout.push('{ resizepic 24 226 3000 360 30 }');
    layout.push(`{ textentrylimited 30 230 348 22 1153 1 ${texts.length} 22 }`);
    texts.push('');
    text(398, 230, page.field, 70);
  }
  page.actions.forEach((label, i) =>
    button(24 + 282 * (i % 2), 268 + 36 * Math.floor(i / 2), label, i + 1, 275, 1153),
  );
  page.tabs.forEach((label, i) => button(24 + i * 112, 438, label, page.actions.length + i + 1, 112, 53));
  let active = true;
  api.gumps.send(
    state,
    { definitionId: 'server:frontier:atlas', gumpId: 0x46524e54, layout: layout.join(' '), texts },
    (result) => {
      if (!active || state.mobile !== actor || actor.client !== state || state._closed) return;
      active = false;
      if (!result.buttonId) return;
      const input = result.textEntries?.find((entry) => entry.entryId === 1)?.text ?? '';
      render(api, state, api.systems.frontier.reply(actor, page.ticket, result.buttonId - 1, input));
    },
  );
}
export default function register(api) {
  for (const [name, description] of commands) {
    api.commands.register({
      name,
      access: 'Player',
      help: '[' + name + ' — ' + description,
      run: ({ state }) => {
        if (!api.systems?.frontier) return state.sendSystemMessage('The frontier register is closed.');
        render(api, state, api.systems.frontier.view(state.mobile, name));
      },
    });
  }
  return () => {
    for (const [name] of commands) api.commands.unregister(name);
  };
}
