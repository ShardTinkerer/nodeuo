// Classic route designer, quest board, trade handoff, journal and rating.
// All text is sent as indexed UO strings, never as layout commands.
const FACETS = ['Felucca', 'Trammel', 'Ilshenar', 'Malas', 'Tokuno', 'Ter Mur'];
const place = p => FACETS[p.map] + '  ' + p.x + ', ' + p.y + ', ' + p.z;
const PAGE = 5;

function openBoard(api, state, screen = 'list', page = 0, form = {}) {
  const actor = state.mobile;
  const service = api.systems?.commissions;
  if (!actor || state._closed) return;
  if (!service) return state.sendSystemMessage('This shard does not offer a commission board.');
  const { profile, orders, roll, recipes } = service.readBoard(api.world, actor);
  const selected = orders.find(row => row.id === screen);
  const layout = ['{ page 0 }', '{ resizepic 0 0 5054 590 456 }', '{ checkertrans 12 12 566 432 }'];
  const texts = [];
  const controls = new Map();
  const text = (x, y, value, hue = 1153, width = 548 - x + 24) => {
    layout.push('{ croppedtext ' + x + ' ' + y + ' ' + width + ' 23 ' + hue + ' ' + texts.length + ' }');
    texts.push(String(value));
  };
  const button = (x, y, label, action, width = 136) => {
    const id = controls.size + 1;
    controls.set(id, action);
    layout.push('{ button ' + x + ' ' + y + ' 4005 4007 1 0 ' + id + ' }');
    text(x + 33, y, label, 1153, width - 33);
  };
  const field = (x, y, width, id, value, max) => {
    layout.push('{ resizepic ' + x + ' ' + y + ' 3000 ' + width + ' 30 }');
    layout.push('{ textentrylimited ' + (x + 5) + ' ' + (y + 4) + ' ' + (width - 10)
      + ' 22 1153 ' + id + ' ' + texts.length + ' ' + max + ' }');
    texts.push(String(value));
  };
  const go = (next, offset = 0, values) => openBoard(api, state, next, offset, values);
  const perform = (data, next = 'list', values = {}) => {
    const result = service.commissionAction(api.world, actor, data);
    state.sendSystemMessage(result.message);
    go(result.ok ? next : screen, page, values);
  };
  const paginate = (rows, offset, next) => {
    if (offset > 0) button(24, 351, 'Previous', () => go(next, offset - 1));
    text(233, 351, 'Page ' + (offset + 1) + ' / ' + Math.max(1, Math.ceil(rows.length / PAGE)), 70);
    if ((offset + 1) * PAGE < rows.length) button(430, 351, 'Next', () => go(next, offset + 1));
  };
  text(24, 18, 'The Wayfarers’ Exchange', 53);
  text(375, 18, 'Balance  ' + profile.credit + ' gp', 70);
  if (screen === 'draft') {
    text(24, 54, 'Travel to each waypoint and enter a clue before marking it.', 70);
    field(24, 80, 538, 1, form.clue ?? '', 60);
    const chosen = recipes.find(r => r.id === form.recipe);
    const parse = entries => {
      const fieldValue = id => entries.find(e => e.entryId === id)?.text?.trim() ?? '';
      return { title: fieldValue(2), reward: fieldValue(3), clue: fieldValue(1), recipe: chosen?.id ?? 0 };
    };
    button(24, 120, 'Mark here', entries => {
      const input = parse(entries);
      perform({ action: 'mark', clue: input.clue }, 'draft', { ...input, clue: '' });
    });
    button(186, 120, 'Undo point', entries => perform({ action: 'undo' }, 'draft', parse(entries)));
    text(339, 120, profile.draft.length + ' / 4  |  ' + place(actor), 70);
    profile.draft.forEach((point, i) => text(24, 149 + i * 22, (i + 1) + '. ' + place(point) + '  |  ' + point.clue));
    text(24, 239, 'Route title', 70);
    text(398, 239, 'Gold in escrow', 70);
    field(24, 261, 355, 2, form.title ?? '', 30);
    field(398, 261, 164, 3, form.reward ?? '100', 5);
    button(24, 302, 'Delivery  |  ' + (chosen ? chosen.name : 'None') + '  (change)', entries => {
      const index = recipes.indexOf(chosen);
      go('draft', 0, { ...parse(entries), recipe: recipes[index + 1]?.id ?? 0 });
    }, 526);
    text(24, 332, '24 hours. First finisher wins. Unclaimed rewards are refunded.', 70);
    const post = (entries, guildOnly) => {
      const input = parse(entries);
      perform({
        action: 'publish', title: input.title, reward: Number(input.reward),
        guildOnly, recipe: input.recipe,
      }, 'list', input);
    };
    button(24, 366, 'Fund public order', e => post(e, false), 237);
    button(302, 366, 'Fund guild order', e => post(e, true), 246);
  } else if (screen === 'journal' || screen === 'roll') {
    const journal = screen === 'journal';
    const rows = journal ? profile.discoveries : roll;
    const offset = Math.min(page, Math.max(0, Math.ceil(rows.length / PAGE) - 1));
    text(24, 54, journal ? 'My discoveries  |  ' + profile.wins + ' routes completed' : 'Public honour roll', 70);
    if (!rows.length) text(24, 91, 'No completed routes have been recorded yet.');
    rows.slice(offset * PAGE, (offset + 1) * PAGE).forEach((row, i) => {
      const y = 87 + i * 48;
      text(24, y, new Date(row.at).toISOString().slice(0, 10) + '   |   ' + row.title, 53);
      text(24, y + 20, journal ? place(row) + '   |   ' + row.clue : row.winner + '   |   Patron ' + row.patron);
    });
    paginate(rows, offset, screen);
    if (journal && profile.review) {
      const id = profile.review.id;
      text(24, 307, 'Rate your latest route   |   ' + profile.review.title, 70);
      for (let i = 1; i <= 5; i++) button(24 + (i - 1) * 102, 381, i + ' / 5',
        () => perform({ action: 'rate', id, stars: i }, 'journal'), 100);
    }
  } else if (selected) {
    const { id, step, points, recipeName, recipe, candidate } = selected;
    const point = points[Math.max(step, 0)];
    const last = step === points.length - 1;
    text(24, 53, selected.title + '  |  ' + selected.reward + ' gp', 53);
    text(24, 79, 'Patron ' + selected.authorName + '  |  Rating ' + selected.authorScore + '  |  '
      + (selected.guild ? 'Guild members' : 'Public'));
    text(24, 105, 'First finisher wins. Expires in ' + Math.ceil((selected.expires - Date.now()) / 60000) + ' minutes.', 70);
    text(24, 141, 'Stop ' + (Math.max(0, step) + 1) + ' / ' + points.length + '  |  ' + place(point), 53);
    text(24, 171, point.clue.slice(0, 38));
    text(24, 194, point.clue.slice(38));
    if (recipe) {
      text(24, 226, 'Delivery  |  ' + recipeName + '  |  [craft ' + recipe, 53);
      text(24, 251, 'Craft it after posting. Put one in the top of your backpack.');
      if (last) text(24, 276, candidate ? 'Confirm transfer of item 0x' + candidate.toString(16).toUpperCase()
        : 'Prepare the item, then refresh.', 70);
    } else text(24, 226, 'No delivery needed. Stand within five paces of each stop.', 70);
    if (selected.mine) {
      if (!selected.taken) button(24, 322, 'Cancel and refund', () => perform({ action: 'cancel', id }), 250);
      else text(24, 322, 'Accepted. The reward stays locked until completion or expiry.');
    } else if (step === -1) button(24, 322, 'Accept route', () => perform({ action: 'join', id }, id), 205);
    else {
      if (!last || !recipe || candidate) button(24, 322,
        last && recipe ? 'Deliver and finish' : 'Check in',
        () => perform({ action: 'visit', id, step, itemSerial: candidate }, last ? 'journal' : id), 215);
      button(350, 322, 'Leave route', () => perform({ action: 'leave', id }), 190);
    }
    button(24, 363, 'Refresh', () => go(id, page));
  } else {
    const offset = Math.min(page, Math.max(0, Math.ceil(orders.length / PAGE) - 1));
    const active = orders.find(row => row.step >= 0);
    button(24, 55, 'New route', () => go('draft'));
    button(170, 55, 'Journal', () => go('journal'));
    button(301, 55, 'Honour roll', () => go('roll'));
    if (active) button(447, 55, 'Active', () => go(active.id));
    if (!orders.length) text(24, 107, 'No open orders. Mark your first waypoint with New route.');
    orders.slice(offset * PAGE, (offset + 1) * PAGE).forEach((row, i) => {
      const y = 99 + i * 48;
      button(24, y, row.title + '   |   ' + row.reward + ' gp', () => go(row.id, offset), 535);
      text(57, y + 21, (row.guild ? '[Guild] ' : '') + row.authorName + '   |   ' + row.points.length
        + ' stops   |   ' + (row.recipeName || 'Exploration'), 70);
    });
    paginate(orders, offset, 'list');
  }
  button(24, 414, screen === 'list' ? 'Refresh' : 'Board', () => go('list', page));
  if (profile.credit > 0) button(202, 414, 'Collect gold', () => perform({ action: 'claim' }), 200);
  layout.push('{ button 520 414 4017 4019 1 0 0 }');
  api.gumps.send(state, {
    definitionId: 'server:commands-economy-commission:open-board',
    gumpId: 0x57415946, layout: layout.join(' '), texts,
  }, response => {
    if (state._closed || state.mobile !== actor || actor.client !== state) return;
    controls.get(response.buttonId)?.(response.textEntries ?? []);
  });
}

export default function register(api) {
  api.commands.register({
    name: 'commission', aliases: ['questboard', 'guildorders'], access: 'Player',
    help: '[commission [draft|journal|roll] — publish player routes, earn gold, supply guild orders.',
    run: ({ state, args }) => {
      const screen = args?.[0]?.toLowerCase();
      openBoard(api, state, ['draft', 'journal', 'roll'].includes(screen) ? screen : 'list');
    },
  });
  return () => api.commands.unregister('commission');
}
