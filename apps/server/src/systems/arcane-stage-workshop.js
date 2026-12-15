import { inks, hues, songs, paneTiles, sendGlass, point, requireThat, skyAt } from './arcane-stage-light.js';
import {
  audiences,
  durations,
  triggers,
  periods,
  effects,
  styles,
  furnishings,
  patterns,
  scribe,
  learn,
  distil,
  readPattern,
  newPattern,
} from './arcane-stage-projects.js';
import { board } from './arcane-stage-board.js';

const cycle = (target, key, choices) => () => {
  target[key] = (target[key] + 1) % choices.length;
};
const hourName = (h) => String(Math.floor(h)).padStart(2, '0') + 'h';
const faces = ['South', 'West', 'North', 'East'];

export function prism({ texts, note, m, button, tile, label, nav, check }) {
  const p = note.draft.pane;
  const tiles = paneTiles(point(m), p, note.sample);
  const hours = [6, 8, 10, 12, 14, 16].filter((h) => paneTiles(point(m), p, h).some((t) => t[4]));
  texts[1] = 'Stained glass   /   Paint each pane and aim the light at your rune';
  label(25, 92, 289, 'MOSAIC     /     ' + faces[p.face], 0x35);
  p.cells.forEach((value, i) => {
    const x = 30 + (i % 3) * 99,
      y = 140 + Math.floor(i / 3) * 75;
    tile(x + 20, y - 29, 0xf26, hues[value]);
    button(x, y, 95, inks[value].split(' ')[0], cycle(p.cells, i, inks), hues[value]);
  });
  label(
    25,
    355,
    288,
    tiles.some((t) => t[4]) ? 'Aligned at ' + hourName(note.sample) : 'No match at ' + hourName(note.sample),
    0x35,
  );
  label(
    25,
    381,
    294,
    hours.length ? 'Contacts   ' + hours.map(hourName).join('  ') : 'Move the rune or change its hue.',
  );
  label(347, 92, 242, 'SUN DIAL     /     PREVIEW', 0x35);
  button(347, 128, 245, 'Facing   ' + faces[p.face], cycle(p, 'face', faces));
  button(347, 164, 245, 'Rune   ' + inks[p.ink], cycle(p, 'ink', inks));
  button(347, 200, 119, 'X   ' + p.dx, () => {
    p.dx = p.dx === 3 ? -3 : p.dx + 1;
  });
  button(476, 200, 119, 'Y   ' + p.dy, () => {
    p.dy = p.dy === 3 ? -3 : p.dy + 1;
  });
  button(347, 236, 245, 'Advance   ' + hourName(note.sample), () => {
    note.sample = note.sample === 16 ? 6 : note.sample + 2;
  });
  button(
    347,
    272,
    245,
    'Project at my feet',
    check(() => sendGlass(m, paneTiles(point(m), p, note.sample))),
  );
  button(347, 320, 245, 'Reset mosaic', () => {
    note.draft.pane = newPattern().pane;
    note.sample = 12;
  });
  button(347, 364, 245, 'Wire this pattern', () => nav('clockwork'), 0x59d);
  return 'Preview costs nothing. Wires binds a pattern to your house.';
}

export function clockwork({ texts, note, world, projects, m, h, label, button, melody, check }) {
  const p = note.draft;
  const r = h?.ownerSerial === m.serial && projects.plan(h);
  const glass = r?.glass;
  const version = r?.revision ?? 0;
  const fixtures = projects.fixtures(m, h);
  const seals = [null, ...projects.seals(m, h)];
  const dependency = seals.find((item) => item && item.rule === note.seal) ?? null;
  const target = fixtures[note.fixture % fixtures.length];
  texts[1] = glass
    ? `${glass.active ? 'Running' : 'Paused'}    /    ${triggers[glass.draft.trigger]}    /    ${glass.charges} of 36 charges`
    : 'One mechanism per house   /   12 mana to install with six charges';
  const fields = [
    ['WHEN', 'trigger', triggers],
    ['WHO', 'audience', audiences],
    ['IF', 'period', periods],
    ['THEN', 'effect', effects],
    ['HOLD', 'delay', durations.map((x) => x + ' sec')],
    ['PLAY', 'song', songs],
  ];
  fields.forEach(([name, key, values], i) => {
    const y = 99 + i * 42;
    label(26, y, 68, name, 0x35);
    button(112, y - 1, 188, values[p[key]], cycle(p, key, values));
  });
  button(26, 353, 283, target ? 'Target   ' + target.name.slice(0, 20) : 'No nearby locked item', () => {
    requireThat(target, 'Use [house lock on a decoration within two tiles.');
    note.fixture = (note.fixture + 1) % fixtures.length;
  });
  button(
    340,
    92,
    252,
    glass ? 'Replace at my feet' : 'Install at my feet',
    () => {
      projects.bind(m, h, p, version, target?.serial, dependency);
      return 'Bound to this tile. The real shard clock drives your program.';
    },
    0x59d,
  );
  button(
    340,
    126,
    122,
    'Listen',
    check(() => melody(m, p.song)),
  );
  if (glass) {
    const current = () => {
      const v = projects.owner(m, h);
      requireThat(v.glass === glass && v.revision === version, 'Reopen this installation.');
      return v;
    };
    button(469, 126, 122, glass.active ? 'Pause' : 'Resume', () => {
      current().revision++;
      glass.active = !glass.active;
    });
    button(340, 160, 252, 'Load installed pattern', () => {
      current();
      note.draft = readPattern(glass.draft);
      note.seal = seals.find((item) => item?.slot === glass.after)?.rule;
      note.fixture = Math.max(
        0,
        fixtures.findIndex((i) => i.serial === glass.target),
      );
    });
    button(340, 194, 252, '+6 charges   /   12 mana', () => projects.charge(m, h, version, false));
    button(340, 228, 252, '+12 charges   /   1 ink', () => projects.charge(m, h, version, true));
  } else {
    label(340, 165, 252, 'Use a locked decoration for');
    label(340, 189, 252, 'transformations. Light only');
    label(340, 213, 252, 'can run without a target.');
  }
  button(340, 266, 252, dependency ? 'After   /   ' + dependency.rule.name : 'After   /   no seal', () => {
    requireThat(seals.length > 1, 'Create a trial earlier in the house Codex to require its seal.');
    note.seal = seals[(seals.indexOf(dependency) + 1) % seals.length]?.rule;
  });
  button(340, 300, 252, 'Scribe   /   blank scroll', () => {
    scribe(world, m, p);
    return 'A transferable pattern is in your pack.';
  });
  let paper = [];
  try {
    paper = patterns(world, m);
  } catch {
    /* No pack equipped. Scribe will explain. */
  }
  const selected = paper[note.scroll % paper.length];
  if (selected) {
    button(340, 334, 252, 'Next   /   ' + selected.name, () => {
      note.scroll = (note.scroll + 1) % paper.length;
    });
    button(340, 368, 252, 'Learn scroll   /   consume', () => {
      note.draft = learn(world, m, selected.serial);
      note.seal = undefined;
      return 'Loaded as a private draft. Select a new target before binding.';
    });
  } else label(340, 348, 247, 'No pattern scrolls in pack.');
  return p.trigger === 0
    ? 'Sunbeam requires an aligned rune. Paint it in Glass.'
    : 'Clock and sky triggers fire once per cycle. Entry uses a cooldown.';
}

export function demesne({ projects, h, m, note, label, texts, button, token, live, tile, melody, check }) {
  const placed = projects.plan(h)?.dimension;
  const host = h?.ownerSerial === m.serial;
  let space = note.rooms;
  if (placed) {
    try {
      space = projects.room(m, h);
    } catch {
      texts[1] = 'The threshold is closed';
      label(27, 139, 554, 'Stand within three tiles of a portal and check the owner’s policy.');
      if (host)
        button(27, 203, 305, 'Move portal to my feet', () => {
          projects.bindRoom(m, h, placed, version);
        });
      const version = placed.revision;
      return 'Use House to try the threshold again.';
    }
  }
  const home = placed ? h : null;
  const room = space.rooms[note.floor],
    version = space.revision;
  const refresh = () => {
    if (home) requireThat(projects.room(m, home) === space, 'Reopen this portal.');
  };
  const otherGuests = () =>
    [...live.values()]
      .filter((v) => v.m !== m && v.space === space && v.note.floor === note.floor)
      .map((v) => v.note.pos);
  const visitors = placed ? otherGuests() : [];
  if (placed) {
    token.space = space;
    token.changed = () => {
      try {
        refresh();
      } catch {
        return true;
      }
      return version !== space.revision || otherGuests().join() !== visitors.join();
    };
  }
  texts[1] =
    (placed ? 'Shared gallery' : 'Private model') +
    '   /   Room ' +
    (note.floor + 1) +
    ' of 4   /   ' +
    styles[room.style];
  label(24, 93, 305, 'Gold   You      Sea   Guests ' + visitors.length, 0x35);
  board(tile, room, note.pos, visitors);
  const prop = room.cells[note.pos] ?? 0;
  label(
    26,
    374,
    297,
    `Tile ${(note.pos % 7) + 1}, ${Math.floor(note.pos / 7) + 1}    /    ${furnishings[prop]}`,
  );
  const move = (dx, dy) => () => {
    refresh();
    const x = (note.pos % 7) + dx,
      y = Math.floor(note.pos / 7) + dy;
    requireThat(x >= 0 && x <= 6 && y >= 0 && y <= 6, 'You reached the edge of this room.');
    note.pos += dx + dy * 7;
  };
  button(345, 94, 119, 'North', move(0, -1));
  button(475, 94, 119, 'South', move(0, 1));
  button(345, 130, 119, 'West', move(-1, 0));
  button(475, 130, 119, 'East', move(1, 0));
  const through = () => {
    refresh();
    requireThat(room.cells[note.pos] === 9, 'Stand on a gate at tile 7,7 or a custom gate.');
    note.floor = (note.floor + 1) % 4;
    note.pos = 24;
    melody(m, 0);
  };
  if (prop === 7)
    button(
      345,
      166,
      247,
      'Play this harp',
      check(() => {
        refresh();
        melody(m, room.style % 3);
      }),
    );
  else
    button(
      345,
      166,
      247,
      prop === 9 ? 'Enter next room' : 'Find gate   /   7,7',
      prop === 9
        ? through
        : () => {
            refresh();
            note.pos = 48;
          },
      0x59d,
    );
  const edit = (fn) => () => {
    projects.editRoom(m, home, space, version);
    fn();
  };
  if (!placed || host) {
    button(345, 214, 247, 'Brush   /   ' + furnishings[note.brush], cycle(note, 'brush', furnishings));
    if (note.pos !== 48)
      button(
        345,
        248,
        247,
        'Paint this tile',
        edit(() => {
          if (note.brush) room.cells[note.pos] = note.brush;
          else delete room.cells[note.pos];
        }),
      );
    else label(345, 249, 245, 'The final gate is fixed.');
    button(345, 282, 247, 'Style   /   ' + styles[room.style], edit(cycle(room, 'style', styles)));
    button(345, 316, 247, 'Access   /   ' + audiences[space.access], edit(cycle(space, 'access', audiences)));
    button(345, 363, 247, placed ? 'Move entrance here' : 'Bind portal in house', () => {
      projects.bindRoom(m, h, space, placed ? version : 0);
      return 'Enter with [demesne within three tiles of this entrance.';
    });
  } else {
    label(345, 224, 247, 'Guest access');
    label(345, 252, 247, 'Play a harp or walk to');
    label(345, 276, 247, 'a gate for the next room.');
  }
  return placed
    ? 'Only the owner can edit. Moving away closes guest access.'
    : 'Design freely. Stand in your house to place the entrance.';
}

export function observatory({
  texts,
  label,
  button,
  sky,
  tile,
  m,
  world,
  dayNight,
  token,
  now,
  tuning,
  attune,
  check,
}) {
  texts[1] = sky.sign + '   /   ' + hourName(sky.hour) + '   /   ' + sky.name;
  token.changed = (ts) => Math.floor(dayNight.hourOfDay(ts)) !== Math.floor(sky.hour);
  const chart = m._starChart;
  label(26, 92, 288, 'THE TWO MOONS', 0x35);
  label(26, 300, 284, 'Trammel    /    ' + sky.moons.trammel);
  label(26, 329, 284, 'Felucca     /    ' + sky.moons.felucca);
  tile(31, 367, 0xe2d, hues[3]);
  label(
    65,
    365,
    254,
    'Ink   ' +
      (chart?.ink || 0) +
      ' / 8     Lore   ' +
      (Number(!!(chart?.lore & 1)) + Number(!!(chart?.lore & 2))) +
      ' / 2',
    0x35,
  );
  label(346, 92, 244, 'ALMANAC', 0x35);
  label(346, 122, 244, '12–13h   Solar eclipse');
  label(346, 148, 244, '23–01h   Comet of Glass');
  button(346, 190, 244, 'Distil stellar ink', () => {
    distil(world, m, skyAt(dayNight, Date.now(), m.map));
    return 'One drop of stellar ink collected.';
  });
  label(346, 224, 244, '4 mana and sulphurous ash');
  label(346, 248, 244, 'or black pearl at night.');
  const active = tuning.get(m);
  button(
    346,
    290,
    244,
    active?.end > now ? 'Attuned   /   ' + active.remaining + ' casts' : 'Attune   /   1 ink',
    () => {
      attune(m);
      return 'Next three resolved spells return 2 mana each. Five minute limit.';
    },
  );
  button(
    346,
    352,
    244,
    'Trace constellation',
    check(() => {
      const marks = [
        [0, -2],
        [1, -1],
        [0, 0],
        [-1, 1],
        [0, 2],
      ].map(([x, y], i) => [m.x + x, m.y + y, m.z, i, 1]);
      sendGlass(m, marks, 'tide');
    }),
  );
  return 'Spend ink on spell attunement or feed your household mechanism in Wires.';
}
