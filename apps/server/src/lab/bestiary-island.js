// Private stages on the vacant Green Acres meadow. A crossing opens another
// themed stage. No actor, equipment or tile enters the world or its save.
import {
  mobileStatus,
  mobileIncoming,
  playerAnimation,
  removeEntity,
  worldItemSA,
  unicodeMessage,
  MessageType,
} from '@uo/protocol';

export const stations = [
  [
    'forest',
    'Whisperwood',
    [
      [225, 'Timber wolf'],
      [237, 'Hind'],
      [1423, 'Blood fox'],
      [6, 'Crow'],
      [25, 'Grey wolf'],
    ],
    [0xcda, 0xcdb, 0xcca, 0xcc8],
  ],
  [
    'marsh',
    'Reedwater',
    [
      [206, 'Lava lizard'],
      [28, 'Giant spider'],
      [202, 'Alligator'],
      [52, 'Snake'],
    ],
    [0xcca, 0x1797, 0xcd6, 0xc93],
  ],
  [
    'crypt',
    'The ossuary',
    [
      [50, 'Skeleton'],
      [3, 'Zombie'],
      [24, 'Lich'],
      [154, 'Mummy'],
    ],
    [0xedd, 0xede, 0xedf, 0x1225],
  ],
  [
    'orc',
    'Red tusk camp',
    [
      [17, 'Orc'],
      [7, 'Orc captain'],
      [7, 'Orc mage'],
      [1, 'Ogre'],
    ],
    [0xde3, 0xe77, 0x1ea7, 0xe7f],
  ],
  [
    'dragons',
    'Wyrmwatch',
    [
      [197, 'Crimson dragon'],
      [59, 'Dragon'],
      [60, 'Drake'],
    ],
    [0x1225, 0xde3, 0x11c8, 0x1224],
  ],
  [
    'stables',
    'Briar stables',
    [
      [200, 'Horse'],
      [216, 'Cow'],
      [232, 'Bull'],
      [
        400,
        'Mounted ranger',
        [
          [25, 0x3e9f],
          [20, 0x1515],
          [6, 0x13bb],
        ],
      ],
      [220, 'Llama'],
    ],
    [0xf36, 0xe7f, 0xe77, 0xb2c],
  ],
  [
    'academy',
    'Circle of embers',
    [
      [
        400,
        'Arcanist',
        [
          [22, 0x1f03],
          [6, 0x1718],
          [1, 0xefa],
        ],
      ],
      [13, 'Air elemental'],
      [14, 'Earth elemental'],
      [15, 'Fire elemental'],
      [16, 'Water elemental'],
    ],
    [0xf6c, 0x1224, 0xa29, 0xefa],
  ],
  [
    'armour',
    'Hall of arms',
    [
      [
        400,
        'Plate',
        [
          [13, 0x1415],
          [6, 0x1412],
          [4, 0x1411],
          [19, 0x1410],
          [7, 0x1414],
          [1, 0xf5e],
          [2, 0x1b76],
        ],
      ],
      [
        401,
        'Leather',
        [
          [13, 0x13cc],
          [4, 0x152e],
          [6, 0x1db9],
          [1, 0x13b9],
        ],
      ],
      [
        400,
        'Scholar',
        [
          [22, 0x1f03],
          [6, 0x1718],
          [1, 0xefa],
        ],
      ],
    ],
    [0xfaf, 0x197a, 0xe40, 0x1224],
  ],
  [
    'arena',
    'The proving ring',
    [
      [1400, 'Tyrannosaurus'],
      [1415, 'Triceratops'],
      [730, 'Velociraptor'],
      [9, 'Daemon'],
    ],
    [0x1224, 0x1225, 0x11c8, 0x11c8],
  ],
  [
    'crowd',
    'Parade ground',
    [
      [50, 'Skeleton'],
      [17, 'Orc'],
      [1423, 'Blood fox'],
      [2, 'Ettin'],
      [3, 'Zombie'],
      [225, 'Wolf'],
    ],
    [0x1225, 0x1224, 0x11c8, 0x11c8],
  ],
];
const origin = { map: 1, x: 5650, y: 1152, z: 0 };
const sizes = [10, 30, 60, 100];
// The same semantic action lives in different banks for people, monsters
// and animals. Use the closest classic pose for animals without a spell.
const actions = { walk: [0, 0, 0], attack: [9, 4, 5], hit: [20, 13, 7], cast: [16, 12, 9], fall: [21, 2, 8] };
export function islandSeat(index) {
  if (!stations[index]) throw Error('Unknown island district.');
  return { ...origin, x: origin.x + (index % 2) * 28, y: origin.y + (Math.floor(index / 2) - 2) * 27 };
}
export function stopIsland(state) {
  const visit = state._island;
  if (!visit) return;
  delete state._island;
  clearInterval(visit.timer);
  if (!state._closed && state.mobile === visit.viewer)
    for (const serial of visit.projections) state.send(removeEntity(serial));
}
export function enterIsland(ctx, state, args, travel) {
  const id = args[0]?.toLowerCase() || 'forest';
  if (id === 'stop') return stopIsland(state);
  const index = stations.findIndex(([key]) => key === id);
  if (index < 0) throw Error('Choose ' + stations.map((s) => s[0]).join(', ') + '.');
  const total = id === 'crowd' ? Number(args[1] ?? 30) : stations[index][2].length;
  if (id === 'crowd' && !sizes.includes(total)) throw Error('Choose 10, 30, 60 or 100 figures.');
  const viewer = state.mobile;
  if (!viewer || !ctx.laboratory || viewer.client !== state) return;
  if ((state._islandNext ?? 0) > Date.now()) throw Error('Give the ferry a moment.');
  state._islandNext = Date.now() + 850;
  stopIsland(state);
  const point = islandSeat(index);
  viewer.direction = 0;
  travel(point);
  const actors = new Map(),
    projections = [];
  const valid = () =>
    !state._closed &&
    state.mobile === viewer &&
    viewer.client === state &&
    viewer.map === point.map &&
    Math.abs(viewer.z - point.z) < 9 &&
    Math.max(Math.abs(viewer.x - point.x), Math.abs(viewer.y - point.y)) <= 10;
  const visit = (state._island = { viewer, projections });
  visit.timer = setInterval(() => {
    if (!valid()) stopIsland(state);
  }, 500);
  visit.timer.unref?.();
  const [key, title, cast, props] = stations[index];
  const place = (dx, dy, itemId, z = 0) => {
    const serial = ctx.world.serial.allocItem();
    projections.push(serial);
    state.send(worldItemSA({ serial, x: point.x + dx, y: point.y + dy, z, itemId, flags: 0 }));
  };
  const crowd = key === 'crowd';
  const terrain = ['forest', 'marsh', 'stables'].includes(key);
  // The circular border has a real, clear opening at the landing.
  for (let y = -13; y <= 5; y++)
    for (let x = -10; x <= 10; x++) {
      const r = x * x + (y + 4) * (y + 4);
      if (r >= 70 && r < 88 && !(y >= 0 && Math.abs(x) < 2)) place(x, y, 0x1797);
      else if (r < 65 && ((Math.abs(x) <= 1 && y >= -1) || (!crowd && r >= 32 && r < 44 && !terrain)))
        place(x, y, 0x4fc + ((x + 3 * y) & 3));
    }
  for (const side of [-1, 1]) {
    for (let j = 0; j < 7; j++) {
      const x = side * (6 + (j & 1)),
        y = 1 - j * 2;
      const item = props[j % props.length];
      place(x, y, item);
      if (item === 0xcda) place(x, y, 0xcdb, 1);
    }
    for (let j = 0; j < 4; j++) place(side * (j + 1), crowd ? -14 : -12, props[(j + 1) % props.length]);
    for (const y of [2, -2, -6]) place(side * (y === 2 ? 2 : 6), y, 0xb20);
  }
  for (let i = 0; i < total; i++) {
    const [body, name, kit] = cast[i % cast.length];
    const serial = ctx.world.serial.allocMobile();
    const equipment = (kit ?? []).map(([layer, itemId]) => ({
      serial: ctx.world.serial.allocItem(),
      layer,
      itemId,
    }));
    const wide = key === 'dragons' || key === 'arena';
    const x = point.x + (crowd ? (i % 10) - 5 : wide ? [0, -4, 4, -2, 2][i] : [0, -3, 3, -2, 2][i]);
    const y =
      point.y - (crowd ? 3 + Math.floor(i / 10) : wide ? [6, 8, 8, 10, 10][i] : i === 0 ? 4 : i < 3 ? 6 : 9);
    const mob = { serial, body, x, y, z: 0, direction: 4, notoriety: 7, name, equipment };
    actors.set(serial, mob);
    // Remove equipment first. Some clients retain layer indices when a
    // mobile leaves sight, so retiring the parent alone can leak children.
    for (const piece of equipment) projections.push(piece.serial);
    projections.push(serial);
    state.send(mobileIncoming(mob));
    state.send(mobileStatus({ serial, name, hp: 100, hpMax: 100, version: 0 }));
    if (!crowd || i === 0)
      state.send(unicodeMessage({ serial, graphic: body, type: MessageType.Label, name, text: name }));
  }
  let poseAt = 0;
  function pose(mob, what) {
    const bank = mob.body >= 400 && mob.body <= 401 ? 0 : mob.body >= 200 && mob.body <= 399 ? 2 : 1;
    const mounted = mob.equipment.some((piece) => piece.layer === 25);
    const action = (mounted ? { walk: 23, attack: 26, cast: 26 }[what] : undefined) ?? actions[what][bank];
    state.send(playerAnimation({ serial: mob.serial, action, frameCount: what === 'walk' ? 8 : 6 }));
  }
  function menu(mob) {
    const texts = [],
      layout = ['{ page 0 }{ resizepic 0 0 5054 440 389 }{ checkertrans 8 8 424 373 }'];
    const commands = new Map();
    const put = (x, y, w, t, hue = 1153) =>
      layout.push(`{ croppedtext ${x} ${y} ${w} 24 ${hue} ${texts.push(t) - 1} }`);
    const button = (x, y, label, run, w = 176) => {
      const n = commands.size + 1;
      layout.push(`{ button ${x} ${y} 4005 4006 1 0 ${n} }`);
      commands.set(n, run);
      put(x + 31, y, w, label);
    };
    put(18, 16, 403, 'Bestiary Island   /   ' + title, 53);
    put(18, 45, 403, mob.name + '   ·   Body ' + mob.body + '   ·   ' + total + ' on stage');
    stations.forEach(([station, label], i) =>
      button(18 + (i % 2) * 202, 81 + Math.floor(i / 2) * 29, label, () => sail(station)),
    );
    Object.keys(actions).forEach((a, i) =>
      button(18 + i * 81, 240, a[0].toUpperCase() + a.slice(1), () => pose(mob, a), 51),
    );
    sizes.forEach((n, i) => button(18 + 100 * i, 277, n + ' NPC', () => sail('crowd', n), 68));
    put(18, 319, 405, 'Native 2D poses above    /    3D: [bestiary ' + mob.serial, 67);
    button(18, 349, 'Leave island', () => sail('gate'));
    button(220, 349, 'Close', () => {});
    ctx.scriptRuntime.api.gumps.send(
      state,
      {
        definitionId: 'server:gm-land:island',
        gumpId: 0x474d4953,
        layout: layout.join(''),
        texts,
        x: 58,
        y: 55,
      },
      ({ buttonId }) => {
        if (valid() && state._island === visit) commands.get(buttonId)?.();
      },
    );
  }
  function sail(to, n) {
    const command = to === 'gate' ? 'gmland gate' : 'gmland bestiary ' + to + (n ? ' ' + n : '');
    ctx.commands.dispatch(command, { state, sender: viewer, world: ctx.world });
  }
  visit.use = (serial) => {
    const mob = actors.get(serial);
    if (!mob || !valid()) return false;
    if (Date.now() > poseAt) {
      poseAt = Date.now() + 260;
      menu(mob);
    }
    return true;
  };
  state.sendSystemMessage(
    'Bestiary Island / ' +
      title +
      ' · Face north. Double-click a specimen for the ferry and poses. Web: [bestiary for a rotating view.',
  );
}
