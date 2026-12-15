import { isTownPaving } from './moonwell-town.js';

// The guide is a standard workbench page. Links go through the same tab
// permissions as the sidebar, even when opened from an item in the world.
export const stationNotes = {
  gate: [
    'Start a tour of Green Acres',
    'systems',
    'Pick up a Field kit and open your backpack.',
    'Double-click a district sign to read its guide.',
    'Use [gmland gate to return to the well.',
  ],
  academy: [
    'Try a spell beside the stone sentinels',
    'magic',
    'Take a Field kit for reagents and a spellbook.',
    'Find Night Sight in Magic and cast it.',
    'Visit Lantern Row at midnight to test the spell.',
  ],
  market: [
    'Trade and craft by the forge',
    'systems',
    'Double-click a merchant to browse their stock.',
    'A Field kit supplies gold, tools and ingots.',
    'Use the smithing tool by the forge and anvil.',
  ],
  arena: [
    'Rehearse a fight inside the hedge',
    'trials',
    'Warm up at the training dummies.',
    'A GM can summon a wave from Challenges.',
    'Clear summoned waves to end the rehearsal.',
  ],
  build: [
    'Build on the reserved grass plot',
    'houses',
    'A GM can select a design in Housing.',
    'Choose a nearby tile or the reserved plot.',
    'Undo last removes your latest placement.',
  ],
  crypt: [
    'Test death and recovery at the graves',
    'character',
    'A GM can confirm Test death in Character.',
    'Check your ghost form and the grey world.',
    'Use Resurrect and return to your corpse.',
  ],
  lamps: [
    'Compare pools of light on the paving',
    'weather',
    'In Weather choose Clear, then Midnight.',
    'Try Lamps off and Lamps on beside Finn.',
    'Walk indoors and compare the roof shadows.',
  ],
  stables: [
    'Make a companion in the paddock',
    'character',
    'Use Animal Taming on a nearby animal.',
    'Stay beside it until the attempt finishes.',
    'Try saying all follow me, then all stay.',
  ],
  run: [
    'Compare two runs on the 60-tile course',
    'character',
    'Visit to start, then go east between the lines.',
    'Timing begins when you take the first step.',
    'Test as a Player to see stamina consumption.',
  ],
  thieves: [
    'Pick the three practice locks',
    'character',
    'Open the Field kit and use a lockpick.',
    'Target Practice lock 1, then try 2 and 3.',
    'Six tiles west, try the unlocked market chest.',
  ],
  plains: [
    'Use the open meadow as a test site',
    'creatures',
    'Choose a creature and a Point group size.',
    'Target open ground within 16 tiles.',
    'Use Challenges to clear your test waves.',
  ],
  harbor: [
    'Take the small boat out to sea',
    'commands',
    'Visit to board the boat, then try [boat status.',
    'Use [boat anchor raise then [boat forward 3.',
    'Use [boat stop before returning to Moonwell.',
  ],
  vault: [
    'Explore six rooms beneath Ember Vault',
    'trials',
    'Find and light the Dawn and Dusk levers.',
    'Defeat the Warden beyond the seal.',
    'Claim the cache and leave by the blue gate.',
  ],
};

const distance = (a, b) =>
  a.map !== b.map ? Infinity : Math.max(Math.abs(a.x - b.x) - (b.id === 'run' ? 30 : 0), Math.abs(a.y - b.y));

export function nearestStation(mob, zones) {
  return zones.reduce((best, z) => (distance(mob, z) < distance(mob, best) ? z : best));
}

export function stationForUse(world, mob, serial, zones) {
  const npc = world.mobiles.get(serial);
  if (npc) {
    if (npc.isPlayer || distance(mob, npc) > 3) return null;
    if (npc.kind === 'moonwell-guide') return 'gate';
    if (npc.kind === 'moonwell-lamplighter') return 'lamps';
    return null;
  }
  const it = world.items.get(serial);
  if (!it || it.parent || it.movable !== false || it.map !== zones[0].map || distance(mob, it) > 5)
    return null;
  if (it.itemId === 0xb97) {
    return zones
      .slice(0, 10)
      .find((z) => it.x === z.x - 4 && it.y === z.y + 4 && it.name === z.name + ' / [gmland ' + z.id)?.id;
  }
  const gate = zones[0];
  if (it.itemId === 0xf6c && it.name === 'Moonwell  /  [gmland' && it.x === gate.x && it.y === gate.y - 3)
    return 'gate';
  const academy = zones.find((z) => z.id === 'academy');
  if (
    it.itemId === 0x1224 &&
    it.name === 'Academy sentinel' &&
    Math.abs(it.x - academy.x) === 3 &&
    it.y === academy.y - 2
  )
    return 'academy';
  if ([0xb20, 0xb21].includes(it.itemId) && it.name === 'Green Acres lantern' && distance(it, gate) <= 70)
    return 'lamps';
  return null;
}

export function addGuide(ctx, origin) {
  const { world } = ctx;
  const lamps = origin.id === 'lamps';
  const kind = lamps ? 'moonwell-lamplighter' : 'moonwell-guide';
  const existing = [...world.mobiles.values()].find((m) => !m.isPlayer && m.kind === kind);
  if (existing) return existing.serial;
  const occupied = new Set();
  for (const entities of [world.items, world.mobiles]) {
    for (const it of entities.values()) {
      if (it.parent || distance(it, origin) > 3 || isTownPaving(it.itemId)) continue;
      occupied.add(it.x + ',' + it.y);
    }
  }
  const sites = lamps
    ? [
        [-3, 0],
        [3, 0],
        [-2, 1],
      ]
    : [
        [-2, -1],
        [2, -1],
        [-1, 2],
        [1, 2],
      ];
  for (const [dx, dy] of sites) {
    const x = origin.x + dx,
      y = origin.y + dy;
    if (occupied.has(x + ',' + y) || ctx.houses.houseAt(x, y, origin.map)) continue;
    const guide = world.createMobile({
      x,
      y,
      z: 0,
      map: origin.map,
      body: lamps ? 400 : 401,
      hue: 0x83ea,
      direction: 3,
      kind,
      name: lamps ? 'Finn the Lamplighter' : 'Mira the Guide',
      notoriety: 7,
    });
    guide.invulnerable = true;
    const clothes = lamps
      ? [
          [3, 0x170b, 0x21c],
          [4, 0x1539, 0x3ba],
          [5, 0x1517, 0x47e],
          [6, 0x171b, 0x482],
          [17, 0x1fa1, 0x489],
        ]
      : [
          [3, 0x170b, 0x21c],
          [11, 0x203c, 0x465],
          [22, 0x1f03, 0x48d],
          [20, 0x1515, 0x4f2],
        ];
    for (const [layer, itemId, hue] of clothes)
      world.createItem({ parent: guide.serial, itemId, layer, hue, movable: false });
    return guide.serial;
  }
  return null;
}

export function greet(ctx, state, district) {
  const lamps = district === 'lamps';
  if (!lamps && district !== 'gate') return;
  const speaker = ctx.world.mobiles.get(lamps ? ctx.laboratory.lamplighter : ctx.laboratory.guide);
  if (!speaker || speaker.isPlayer || distance(state.mobile, speaker) > 5) return;
  state.send(
    ctx.protocol.unicodeMessage({
      serial: speaker.serial,
      graphic: speaker.body,
      name: speaker.name,
      language: 'ENU',
      type: 0,
      hue: 0x35,
      font: 3,
      text: lamps
        ? 'Try these lamps at midnight. Double-click me!'
        : 'Double-click me for a tour of Green Acres.',
    }),
  );
}
