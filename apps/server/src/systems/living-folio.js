import { EMBER, YARDS, wards } from './living-yards.js';

const gold = 53,
  ivory = 1153,
  green = 70;
const titles = [
  ['yard', 'Workshop'],
  ['people', 'Residents'],
  ['memory', 'Chronicle'],
  ['magic', 'Magic'],
];
const art = { whole: 0xfb1, burning: 0xde3, damaged: 0x3bf, ruined: 0x3b7, rebuilding: 0x12b1 };
const instructions = {
  whole: 'Change the garden or the pillars. Save a design in Chronicle.',
  damaged: 'Supply timber to repair the damage before a new project.',
  burning: 'Douse the fire or call rain in Magic. Flames spread to the beams.',
  ruined: 'The building has collapsed. Supply timber to begin again.',
  rebuilding: 'The crew is raising scaffolding. Refresh to see the progress.',
};
const time = (h) => String(Math.floor(h)).padStart(2, '0') + ':00';

export function displayLivingFolio({
  home,
  pad,
  site,
  spell,
  canEdit,
  logs,
  lab,
  page: route,
  notice,
  armed,
  residents,
  now,
  next,
  hour,
}) {
  const commands = new Map(),
    texts = [];
  const [page, offset] = route.split('/');
  let pageHint = '';
  const layout = ['{ page 0 }{ resizepic 0 0 5054 590 428 }{ checkertrans 10 10 570 408 }'];
  const text = (x, y, w, s, hue = ivory) =>
    layout.push(`{ croppedtext ${x} ${y} ${w} 24 ${hue} ${texts.push(String(s)) - 1} }`);
  function button(x, y, w, title, op, value, selected = false) {
    const id = next();
    commands.set(id, { op, value });
    layout.push(`{ button ${x} ${y} ${selected ? '4006 4005' : '4005 4006'} 1 0 ${id} }`);
    text(x + 34, y + 1, w - 34, title, selected ? green : ivory);
  }
  const action = (n, title, op, value) =>
    button(24 + 272 * (n % 2), 190 + 37 * Math.floor(n / 2), 269, title, op, value);
  const line = (n, value, hue = ivory) => text(25, 112 + n * 26, 540, value, hue);
  const tile = (x, y, id) => layout.push(`{ tilepicfit ${x} ${y} ${id} 0 39 39 }`);
  const district = pad?.name ?? (home ? 'House enchantment' : 'Living districts');
  const localClock = site?.clockUntil > now ? site.clock : hour;
  tile(25, 18, home ? 0xe2d : (art[site?.phase] ?? 0x14ef));
  text(78, 19, 342, district + '    /    ' + time(localClock), gold);
  text(
    78,
    43,
    365,
    armed ? 'Armed    ' + armed : spell ? 'Active    ' + wards[spell][0] : 'The neighbourhood register',
    green,
  );
  function entries(rows, count) {
    if (rows.length <= count) return rows;
    const total = Math.ceil(rows.length / count);
    const current = Math.min(Number(offset) || 0, total - 1);
    if (current > 0) button(333, 382, 120, 'Previous', 'page', page + '/' + (current - 1));
    if (current + 1 < total) button(465, 382, 103, 'Next', 'page', page + '/' + (current + 1));
    pageHint = 'Page ' + (current + 1) + ' of ' + total;
    return rows.slice(current * count, (current + 1) * count);
  }
  button(456, 28, 119, 'Refresh', 'page', route);
  titles.forEach(([key, name], i) => button(24 + i * 137, 77, 137, name, 'page', key, page === key));
  if (page === 'people') {
    const demo = pad === EMBER && site;
    text(25, 112, 152, 'Name', gold);
    text(180, 112, 177, 'Current task', gold);
    text(362, 112, 205, 'Next bell', gold);
    if (!residents.length) line(1, 'Walk closer to a working merchant, then refresh.');
    const count = demo ? 4 : 7;
    entries(residents, count).forEach((r, i) => {
      const y = 141 + 28 * i;
      text(25, y, 152, r.name, green);
      text(180, y, 177, r.activity);
      text(362, y, 205, r.next, gold);
    });
    if (demo) {
      text(25, 263, 540, 'Rehearse a shift for two minutes. Only this crew changes.', gold);
      const shifts = [
        [7, 'Dawn'],
        [10, 'Work'],
        [12, 'Lunch'],
        [19, 'Supper'],
        [23, 'Home'],
        [0, 'Shard time'],
      ];
      shifts.forEach(([n, name], i) =>
        button(25 + (i % 3) * 179, 294 + Math.floor(i / 3) * 36, 176, name, 'hour', n),
      );
    } else line(9, 'Use [townlife near a merchant to hear their side.', green);
  } else if (!pad && !home) {
    line(0, 'Enter your own house to bind a local enchantment.', gold);
    line(1, 'Residents shows craftspeople within sight.');
    if (lab) {
      line(3, 'Try [gmland living to visit Ember Yard.', green);
      line(4, 'Rehearse a workday, raise a workshop or contain a fire.');
    } else {
      line(3, 'The elected mayor can open a workshop near [settlement.', green);
      YARDS.forEach((v, i) => line(i + 4, v.name + '     /     Trammel     ' + v.x + ', ' + v.y));
    }
  } else if (!home && !site) {
    line(0, 'This is a reserved workshop site.', gold);
    line(1, 'The mayor can open the yard after founding a settlement.');
    if (canEdit) action(0, 'Open the workshop', 'enrol');
  } else if (page === 'memory') {
    line(
      0,
      site?.saved
        ? 'Pattern    ' +
            (site.saved.stone ? 'Stone' : 'Oak') +
            '  /  ' +
            (site.saved.golden ? 'Golden garden' : 'Hedge')
        : 'Local records survive a restart and any rebuilding.',
      gold,
    );
    const records = site?.history ?? [];
    if (!records.length) line(1, 'No entries yet.');
    entries(records, 6).forEach((e, i) => {
      const age = Math.max(0, Math.floor((now - e.at) / 60000));
      text(25, 143 + i * 28, 77, age < 60 ? age + 'm ago' : Math.floor(age / 60) + 'h ago', green);
      text(107, 143 + i * 28, 460, e.text);
    });
    if (pad && canEdit) {
      if (site.phase === 'whole') action(8, 'Save pattern', 'save');
      if (site.saved && (lab || site.phase === 'whole')) action(9, 'Restore pattern', 'restore');
    }
  } else if (page === 'magic') {
    line(0, 'Bind a rune and cast any spell here within 60 seconds.', gold);
    line(
      1,
      pad === EMBER
        ? 'Try plays the effect here without casting or spending mana.'
        : home
          ? 'The room is visible only to guests allowed inside.'
          : 'One enchantment at a time. Cast again to renew it.',
    );
    Object.entries(wards).forEach(([rune, [name, hint]], i) => {
      const y = 170 + i * 34;
      if (canEdit || (rune === 'rain' && site?.phase === 'burning'))
        button(24, y, 158, name, 'bind', rune, spell === rune);
      else text(24, y, 158, name, green);
      text(185, y + 1, pad === EMBER ? 302 : 372, hint);
      if (pad === EMBER) button(494, y, 76, 'Try', 'rehearse', rune);
    });
    if (canEdit && spell) button(24, 336, 230, 'Lift enchantment', 'dispel');
    if (armed) button(298, 336, 245, 'Disarm rune', 'unbind');
  } else if (home) {
    line(0, 'Your house can remember an enchantment.', gold);
    line(2, 'Choose Magic and bind a rune to your next spell.');
    line(3, 'The enchantment lasts fifteen minutes in a normal world.');
    line(4, 'Enter the same room to see its light or weather.');
    line(5, 'Furniture, access and structural walls stay intact.');
    action(8, 'Choose a rune', 'page', 'magic');
  } else {
    line(0, 'Integrity    ' + site.health + '%       /       ' + site.phase.toUpperCase(), gold);
    line(1, instructions[site.phase]);
    if (site.phase === 'burning') {
      action(0, 'Douse fire', 'douse');
      action(1, 'Call rain', 'page', 'magic');
    } else if (site.phase !== 'rebuilding') {
      if (site.phase !== 'whole') {
        action(0, lab ? 'Supply timber' : 'Deliver 5 logs', 'repair');
        if (!lab && !logs) line(4, 'Bring five ordinary logs in a single stack.', green);
      } else if (canEdit) {
        action(0, site.stone ? 'Raise oak posts' : 'Set stone pillars', 'walls');
        action(1, site.golden ? 'Plant a hedge' : 'Plant golden flowers', 'garden');
      }
      if (canEdit && site.health > 0 && spell !== 'sanctuary') {
        action(4, 'Damage a section', 'damage');
        if (spell !== 'rain') action(5, 'Start a fire', 'page', 'confirm');
      }
    }
    if (page === 'confirm') {
      text(25, 301, 534, 'Flames can destroy this workshop. Continue?', gold);
      action(8, 'Light the forge fire', 'ignite');
      action(9, 'Cancel', 'page', 'yard');
    } else {
      action(8, 'Read records', 'page', 'memory');
      if (lab) action(9, 'Reset practice yard', 'reset');
    }
  }
  const hint =
    notice ||
    pageHint ||
    (pad === EMBER
      ? 'Close to watch the yard. Type [living to return.'
      : 'Type [living to reopen this register.');
  text(24, 383, pageHint ? 304 : 546, hint, notice ? gold : green);
  return {
    spec: {
      definitionId: 'server:world:living-places',
      gumpId: 0x59415244,
      x: 28,
      y: 80,
      layout: layout.join(' '),
      texts,
      lifetimeMs: 90_000,
    },
    controls: commands,
  };
}
