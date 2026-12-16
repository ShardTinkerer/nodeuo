// Run after both --trammel surveys. No live server, browser or private
// pack needed to view the result. Ship only rendered captures and reports.
import { readFile, writeFile, mkdir, copyFile, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';

const source = path.resolve(import.meta.dirname, '../../artifacts/diorama');
const wardrobeOnly = process.argv.includes('--wardrobe');
const legendsOnly = process.argv.includes('--legends');
const islandOnly = process.argv.includes('--island');
const output = path.resolve(
  source,
  islandOnly
    ? '../NodeUO-Island'
    : legendsOnly
      ? '../NodeUO-Legends'
      : wardrobeOnly
        ? '../NodeUO-Wardrobe'
        : '../NodeUO-3D',
);
await mkdir(output, { recursive: true });
await copyFile(
  path.resolve(import.meta.dirname, '../../apps/client/public/client-rigs/CREDITS.md'),
  path.join(output, 'credits.md'),
);
const names = {
  'castle-bridge': [
    'Bridge',
    'Across the moat',
    'Both art sets use the same two arches. Select “Far side” to see the view after passing through both gates.',
  ],
  'castle-court': [
    'Castle',
    'Castle courtyard',
    'Look for the steps, statues and walkway between the walls. Select Snow to see the courtyard in winter weather.',
  ],
  'britain-docks': [
    'Docks',
    'Britain harbour',
    'Compare the wooden pier, mooring posts and shallow water in daylight and at sunset.',
  ],
  'britain-bank': [
    'Bank',
    'West Britain Bank',
    'Select Storm to compare how Classic and Originals render the wet cobblestones and timber.',
  ],
  'bank-interior': [
    'Interior',
    'Inside the bank',
    'The view from the ground floor shows the carpet, furnishings and underside of the floor above.',
  ],
  yew: [
    'Yew',
    'In the shade of the yews',
    'The renderer assembles the trunk, roots and canopy from individual tree tiles in the map data.',
  ],
  falls: [
    'Waterfall',
    'River and falls',
    'The waterfall tiles join into a continuous sheet of water between the upper and lower stretches of the river.',
  ],
  marsh: ['Marsh', 'At the edge of the marsh', 'Water, reeds and vegetation in the hedge maze.'],
  despise: [
    'Entrance',
    'At the gates of Despise',
    'Select “Before and after” to see how the hillside changed when the passage through the rock opened up.',
  ],
  deceit: [
    'Deceit',
    'Beneath Deceit',
    'Compare the arches and torchlight. The overhead view hides the vaulted ceiling to reveal the layout of the corridors.',
  ],
  'despise-cave': [
    'Cave',
    'Deep inside Despise',
    'Limestone overhangs, stalactites and cobwebs fill a cave that stays dark even at noon.',
  ],
};
const parts = [];
const files = new Set();
async function include(file) {
  const dst = file.replace(/^\.\.\//, '').replaceAll('/', '-');
  if (!files.has(dst)) await copyFile(path.join(source, file), path.join(output, dst));
  files.add(dst);
  return dst;
}
async function reports(folder) {
  const read = async (file) => JSON.parse(await readFile(path.join(source, folder, file), 'utf8'));
  const main = await read('report.json');
  const extra = path.join(source, folder, 'water.json');
  if (!existsSync(extra)) return main;
  if ((await stat(extra)).mtimeMs <= (await stat(path.join(source, folder, 'report.json'))).mtimeMs)
    return main;
  const water = await read('water.json');
  return main.map((row) => water.find((r) => r.name === row.name) ?? row);
}
if (!wardrobeOnly && !legendsOnly && !islandOnly) {
  const classic = await reports('trammel');
  const originals = await reports('trammel-originals');
  await writeFile(path.join(output, 'classic.json'), JSON.stringify(classic, null, 2));
  await writeFile(path.join(output, 'originals.json'), JSON.stringify(originals, null, 2));
  for (const [id, [label, title, note]] of Object.entries(names)) {
    const site = classic.find((s) => s.name === id);
    const partner = originals.find((s) => s.name === id);
    if (
      !site ||
      !partner ||
      site.graphics !== 'classic' ||
      partner.graphics !== 'originals' ||
      !partner.originalLayers ||
      ['x', 'y', 'z', 'yaw', 'tilt'].some((k) => site[k] !== partner[k])
    )
      throw Error('Missing matching views at ' + id);
    const pair = async (mode) =>
      Promise.all(
        ['trammel', 'trammel-originals'].map((folder) => include(folder + '/' + id + '-' + mode + '.png')),
      );
    const frames = {};
    if (
      !['britain-docks', 'yew'].includes(id) &&
      existsSync(path.join(source, 'trammel-before', id + '-day.png'))
    ) {
      frames['Before and after'] = [
        await include('trammel-before/' + id + '-day.png'),
        (await pair('day'))[0],
      ];
    }
    frames.Day = await pair('day');
    frames.Night = await pair('night');
    if (site.climate) frames[site.climate] = await pair('sky');
    frames.Diorama = await pair('orbit');
    frames['2D map'] = await pair('classic');
    if (site.crossing) frames['Far side'] = await pair('crossing');
    parts.push({
      section: 0,
      label,
      title,
      note,
      frames,
      meta: '[go ' + [site.x, site.y, site.z].join(' ') + '   ·   ' + site.yaw + '°',
    });
  }
  parts.push({
    section: 0,
    label: 'Dragon',
    title: 'Crimson dragon',
    meta: '[go 1387 1625 30   ·   270°',
    note: 'The [mobs crimson-dragon command summoned this dragon on a temporary shard. Its position and direction change as it moves.',
    frames: {
      Day: await Promise.all(
        ['trammel', 'trammel-originals'].map((folder) => include(folder + '/dragon-day.png')),
      ),
    },
  });
  for (const [id, label, title] of [
    ['races', 'Races', 'Humans, elves and gargoyles'],
    ['dragon', 'Dragon', 'A dragon among the ruins'],
    ['foes', 'Foes', 'Dungeon dwellers'],
    ['abyss', 'Elementals', 'Creatures of the abyss'],
    ['party', 'Characters', 'Clothing and equipment'],
    ['riders', 'Riders', 'In the saddle'],
    ['stable', 'Stables', 'Mounts'],
    ['sorcery', 'Magic', 'Spell effects'],
    ['archery', 'Archery', 'An archer’s view'],
  ]) {
    const shot = 'bestiary/' + id + '.png';
    if (existsSync(path.join(source, shot)))
      parts.push({
        section: 1,
        label,
        title,
        meta: 'WebGL 2',
        note: 'This scene uses characters posed in the client renderer. For screenshots from a live session, see the Trammel tab.',
        frames: { Model: [await include(shot)] },
      });
  }
  // Keep comparison labels meaningful. Solo captures belong to the relevant
  // pack even when a developer has only run one half of a survey.
  for (const [group, label, title, meta, note, views] of [
    [
      'watch',
      'The Unlit Lantern',
      'A night on the Britain bridge',
      '[gmland britain',
      'Accept the watch from Elian, trade with Ida and cross the bridge. Approach the chest from the north or face its keeper. Return to the east bank with the lens.',
      {
        Light: 'light',
        Elian: 'elian',
        Ida: 'ida',
        Supplies: 'supplies',
        Bridge: 'bridge',
        Chest: 'crypt',
        Lens: 'lens',
        Return: 'return',
        'Observer in 2D': 'witness',
      },
    ],
    [
      'adventure',
      'Lantern Row',
      'The lamplighter of Moonwell',
      '[gmland lantern',
      'Speak to Finn in Lantern Row. The western crypt holds Nessa’s Ember. The reward and progress are separate from the watch in Britain.',
      {
        Shoulder: 'shoulder',
        Adventure: 'kit',
        Backpack: 'pack',
        Equipment: 'paperdoll',
        Finn: 'quest',
        Ember: 'ember',
        Light: 'light',
        Reward: 'reward',
      },
    ],
    [
      'recovery',
      'Spirit world',
      'The road back',
      'GM Land   /   Character   /   Test death',
      'The client remembers where you fell during a session. After a healer brings you back, follow the marker to the site. These captures use the lab controls to trigger death and resurrection.',
      { Ghost: 'ghost', Return: 'return' },
    ],
    [
      'windows',
      'Character',
      'One character, two views',
      'P · Equipment    B · Backpack    K · Skills',
      'Rotate the equipped character with the mouse. Search a bag, buy or sell supplies and use the shard’s own windows without leaving the 3D view.',
      {
        Portrait: 'outfit',
        Rotate: 'turn',
        Inventory: 'inventory',
        Skills: 'skills',
        Buy: 'buy',
        Sell: 'sell',
        Search: 'search',
      },
    ],
  ]) {
    const frames = {};
    for (const [name, id] of Object.entries(views)) {
      const pair = ['classic', 'originals'].map((set) => [group, set, id].join('-') + '.png');
      const shots = pair.filter((file) => existsSync(path.join(source, file)));
      if (!shots.length) continue;
      const suffix = shots.length === 2 ? '' : shots[0] === pair[0] ? ' · Classic' : ' · Originals';
      frames[name + suffix] = await Promise.all(shots.map(include));
    }
    if (Object.keys(frames).length) parts.push({ section: 2, label, title, meta, note, frames });
  }
  if (existsSync(path.join(source, 'home-wall.png'))) {
    const frames = { Wall: [await include('home-wall.png')] };
    for (const [name, id] of [
      ['Design', 'design'],
      ['Upper floor', 'floor'],
    ]) {
      if (existsSync(path.join(source, 'home-' + id + '.png')))
        frames[name] = [await include('home-' + id + '.png')];
    }
    parts.push({
      section: 2,
      label: 'Building',
      title: 'The house workshop',
      meta: '[house customize',
      note: 'Open a foundation you own, switch to orbit with F and click the grid to place a piece. The shard checks the submitted design.',
      frames,
    });
  }
  for (const [id, label, title] of [
    ['horse', 'Horse', 'Approaching a horse'],
    ['saddle', 'Riding', 'View from the saddle'],
    ['fireball', 'Spell', 'Combat in the arena'],
    ['strike', 'Melee', 'Close combat'],
  ]) {
    if (existsSync(path.join(source, id + '.png')))
      parts.push({
        section: 2,
        label,
        title,
        meta: 'GM Land',
        note: 'First-person controls during a browser playtest on an isolated shard.',
        frames: { Gameplay: [await include(id + '.png')] },
      });
  }
  for (const [id, label, title] of [
    ['model-studio', 'Object', 'Assigning a model'],
    ['model-studio-anchors', 'Anchors', 'Adjusting the model origin'],
    ['model-studio-dragon', 'Creature', 'Previewing a dragon model'],
  ]) {
    if (existsSync(path.join(source, id + '.png')))
      parts.push({
        section: 3,
        label,
        title,
        meta: 'Admin   /   3D Studio',
        note: 'The admin preview uses Classic materials. Assign a model to an ID or restore its default appearance.',
        frames: { Editor: [await include(id + '.png')] },
      });
  }
  // Optional captures. The game, the two art sets and the render studies
  // have different sources, so label before/after pairs explicitly.
}
async function study(label, title, meta, note, views, comparison = false, section = 4) {
  if (wardrobeOnly && section !== 5) return;
  if (legendsOnly && section !== 6) return;
  if (islandOnly && section !== 7) return;
  const frames = {};
  for (const [view, files] of Object.entries(views)) {
    const available = files.filter((file) => existsSync(path.join(source, file)));
    if (!available.length || (comparison && available.length !== 2)) continue;
    const suffix =
      files.length === 2 && available.length === 1
        ? available[0] === files[0]
          ? ' · Classic'
          : ' · Originals'
        : '';
    frames[view + suffix] = await Promise.all(available.map(include));
  }
  if (Object.keys(frames).length) parts.push({ section, label, title, meta, note, frames, comparison });
}
function sets(views, prefix = '', originalsPrefix = 'originals-') {
  return Object.fromEntries(
    Object.entries(views).map(([view, id]) => [view, [prefix + id + '.png', originalsPrefix + id + '.png']]),
  );
}
await study(
  'Spellcraft',
  'Fireball and Lightning',
  '3 → C → Q    ·    T    ·    4 → C → L',
  'Live combat on an isolated shard. Wait for the target cursor before releasing Fireball. If the orc interrupts Lightning, the test teleports the caster seven tiles back for another attempt.',
  {
    ...sets({ Charge: 'channel', Release: 'fireball', Lightning: 'lightning' }),
    'Arena film · Classic': ['classic-arena.mp4'],
    'Arena film · Originals': ['originals-arena.mp4'],
  },
);
await study(
  'Combat',
  'On the arena floor',
  '[gmland arena    ·    X    ·    V',
  'Aim at the orc and press X. The gesture follows its animation packet. A swing can miss. Damage comes from the shard.',
  sets({ 'Face to face': 'strike', Approach: 'standoff', Target: 'focus' }),
);
await study(
  'On foot',
  'Across the bridge',
  'W    ·    Shift    ·    T',
  'Walk, run, then switch to shoulder view on the Trammel bridge. The clip records the WebGL canvas without the interface.',
  {
    'Walk · Classic': ['classic-walk.mp4'],
    'Walk · Originals': ['bridge-walk.mp4'],
    ...sets({ Shoulder: 'walk-shoulder' }, 'classic-'),
  },
);
await study(
  'Loose items',
  'Eight objects on three tiles',
  'O    ·    Shift-click    ·    Esc',
  'Find both coins. They have separate server IDs even though they start on the same tile. O shows names and leader lines. Click the object itself to interact.',
  sets({ Names: 'find', 'On the ground': 'drops' }, 'classic-'),
);
await study(
  'Lanterns',
  'A light on the drawbridge',
  '[go 1406 1626 28    ·    270°    ·    Midnight',
  'The same camera with a lit and an unlit lantern equipped. Follow the pool of amber light on the planks. The shoulder camera shows the light relative to the character.',
  sets({ Lit: 'lantern', Unlit: 'lantern-unlit', Shoulder: 'lantern-shoulder' }, 'classic-'),
);
const pairs = (names, before, after) =>
  Object.fromEntries(
    Object.entries(names).map(([name, id]) => [name, [before + id + '.png', after + id + '.png']]),
  );
await study(
  'Characters',
  'Faces and silhouettes',
  'WebGL 2    /    Posed studies',
  'Compare the same staged characters, animals and creatures in the client renderer. These views isolate pose, anatomy, light and materials.',
  pairs(
    {
      Company: 'ensemble',
      Faces: 'faces',
      Wildlife: 'field',
      Hunt: 'hunt',
      Forest: 'timber',
      Dragon: 'wyrm',
    },
    'actors-before/',
    'actors-after/',
  ),
  true,
);
await study(
  'Creatures',
  'Travellers and raiders',
  'WebGL 2    /    Posed studies',
  'Examples of body families and equipment rendered in the client. A family can serve several different body IDs.',
  {
    Mounts: ['actors-after/mounts.png'],
    Raiders: ['actors-after/raiders.png'],
    Circle: ['actors-after/circle.png'],
  },
);
await study(
  'Still life',
  'The contents of a pack',
  'WebGL 2    /    Object studies',
  'Staged objects from the client renderer. The camera is close enough to show small details. Distant and unknown items use simpler geometry.',
  Object.fromEntries(
    ['Market', 'Jewels', 'Reagents', 'Crafts', 'Fixtures', 'Gardens'].map((name) => [
      name,
      ['drops-' + name.toLowerCase() + '.png'],
    ]),
  ),
);
for (const [pack, folder] of [
  ['Classic', 'trammel'],
  ['Originals', 'trammel-originals'],
]) {
  await study(
    'Land · ' + pack,
    'Across Trammel',
    'Map survey    /    ' + pack,
    'The same sites on the regular map before and after the rendering changes. These are live captures. Moving creatures, light and weather may vary.',
    pairs(
      {
        Yew: 'yew-day',
        Gate: 'castle-bridge-day',
        Bank: 'britain-bank-day',
        Falls: 'falls-day',
        Docks: 'britain-docks-day',
        Despise: 'despise-day',
        Dragon: 'dragon-day',
      },
      'refinement/before/' + folder + '-',
      folder + '/',
    ),
    true,
  );
}
// A clean checkout can capture the current poses without a baseline.
// Only compare matching scenes. Never label two different art sets as revisions.
async function wardrobe(label, title, note, scenes) {
  const views = pairs(scenes, 'wardrobe-before/', 'wardrobe/');
  const complete = Object.values(views).every((files) =>
    files.every((f) => existsSync(path.join(source, f))),
  );
  if (!complete) for (const key of Object.keys(views)) views[key] = views[key].slice(1);
  await study(label, title, 'WebGL 2    /    Posed studies', note, views, complete, 5);
}
await wardrobe(
  'Characters',
  'A company at the ruins',
  'Study the face under the brim, the folds of the robe, articulated fingers and the difference between plate and leather.',
  {
    Company: 'ensemble',
    Mage: 'wizard',
    Plate: 'plate',
    Rider: 'rider',
    Portrait: 'faces',
    Beard: 'closeup',
  },
);
await wardrobe(
  'First person',
  'Through the eyes of the caster',
  'Inspect the grip on the book, then compare the fingers during spellcasting. Look for the off-hand item during the attack.',
  { Grimoire: 'codex', Spell: 'cast', Guard: 'grip', Swing: 'attack', Archery: 'archery' },
);
await wardrobe(
  'Bestiary',
  'Familiar faces in the wild',
  'The client uses body IDs and recognizable names supplied by the shard. Compare the outlines of the three ranks of orcs, the birds and the ice dragon.',
  {
    Orcs: 'chiefs',
    Dragon: 'ice',
    Birds: 'carrion',
    Brood: 'brood',
    Beetles: 'kin',
    Wisps: 'wisps',
    Travellers: 'woods',
    Twilight: 'dusk',
  },
);
await study(
  'Live play',
  'The arena and the bridge',
  'In game    /    Isolated shard',
  'Live captures using Classic and Originals. Click a scene to switch views. The two encounters run at different times.',
  {
    'Arena film': ['classic-arena.mp4'],
    ...sets({ Casting: 'channel', Strike: 'strike', Lightning: 'lightning' }),
    ...sets({ Lantern: 'lantern', Shoulder: 'lantern-shoulder', Labels: 'find' }, 'classic-'),
  },
  false,
  5,
);
await study(
  'Fitting',
  'The star and the circlet',
  'In game    /    Local catalogue',
  'Two original GLBs fitted on the market square. The same character still wears both items after Refresh removes their visual overrides. Only this test browser received the temporary catalogue.',
  sets(
    { 'In the hand': 'hand', Portrait: 'portrait', Shoulder: 'shoulder', Restored: 'reverted' },
    'classic-fitting-',
    'originals-fitting-',
  ),
  false,
  5,
);
await study(
  'Asset Studio',
  'From an art ID to a fitted model',
  'Admin    /    2D and 3D',
  'Start with an art ID. Set a separate equipped variant for a held item or hat and preview the local pivot on the character. Unpublishing a model restores the standard appearance.',
  Object.fromEntries(
    Object.entries({
      Fitting: 'circlet-close',
      'Stock armour': 'armour',
      Library: 'default',
      '2D art': '2d',
      'Mobile body': 'body',
      Buildings: 'house',
      Equipped: 'equipped',
      Picker: 'picker',
      'Narrow layout': 'mobile',
    }).map(([label, id]) => [label, ['admin-library-' + id + '.png']]),
  ),
  false,
  5,
);
const scenes = (views) => sets(views, 'legends/classic/', 'legends/originals/');
await study(
  'Rehearsal',
  'The castle watch',
  'GM Land   /   [gmland legends',
  'Run [gmland legends from the map and press F8. These are private projections sent by the lab server. They do not appear in the shard save.',
  {
    ...scenes({
      Frost: 'rehearsal-ice',
      Flame: 'rehearsal-fire',
      Finale: 'rehearsal-finale',
      Companions: 'rehearsal',
      Tyrannosaurus: 'rehearsal-rex',
    }),
    'Watch film': ['legends/originals/rehearsal.mp4'],
  },
  false,
  6,
);
await study(
  'Britain',
  'Fire in the courtyard',
  'Trammel   /   1388, 1627, 30',
  'The dragon is spawned on a disposable shard. Breath replays one projectile cue from that creature. No damage is simulated. The two art packs were captured at different times.',
  scenes({ Rain: 'dragon', Sunset: 'wings', 'Breath replay': 'breath-replay' }),
  false,
  6,
);
await study(
  'Bestiary',
  'Under the castle arch',
  'Three animated rigs   /   GPU skinning',
  'The starter pack loads on demand. Try [spawnmob skeleton, [spawnmob blood-fox or [spawnmob t-rex in the sandbox. Change the pack or the mapping in 3D Studio.',
  scenes({ Skeleton: 'bones', Night: 'night-watch', 'Blood Fox': 'fox', Tyrannosaurus: 'rex' }),
  false,
  6,
);
await study(
  'Weather',
  'A storm above the bank',
  'Britain   /   Despise',
  'The same camera explores the streets in a thunderstorm and a fungal cave underground. Compare the surface response and the silhouettes behind the mist.',
  scenes({ Bank: 'market', Depths: 'depths', Crowd: 'crowd', 'Crowd · Low': 'crowd-low' }),
  false,
  6,
);
await study(
  'Actors',
  'Faces, costumes and motion',
  'Studio poses   /   Procedural geometry',
  'Poses in a controlled scene, including the painted shield, the sphinx and the reptile families. These are local geometry studies.',
  {
    Armour: ['../sculpt/species/shield.png'],
    Reptiles: ['../sculpt/species/saurian.png'],
    Shrine: ['../sculpt/species/shrine.png'],
  },
  false,
  6,
);
await study(
  'Arcane',
  'A pattern of light',
  'Arcane Schema Codex   /   Rehearsal',
  'In the spell graph choose a Visual block, Design effect and 3D. A rehearsal uses no mana and sends no casting request.',
  {
    '3D': ['../dec14-arcane/rehearsal-3d.png'],
    '2D': ['../dec14-arcane/rehearsal.png'],
    Graph: ['../dec14-arcane/graph.png'],
  },
  false,
  6,
);
await study(
  'Studio',
  'The model workshop',
  'Administration   /   3D Studio',
  'Compare the sprite and the moving rig, assign clips, adjust sockets and change clothing. Shots from an isolated editing session.',
  {
    Skeleton: ['admin-rig-starter.png'],
    Fox: ['admin-rig-fox.png'],
    Rex: ['admin-rig-tyrannosaurus.png'],
    Clips: ['admin-rig-timeline.png'],
    Sockets: ['admin-rig-joints.png'],
    Fabric: ['admin-rig-cloth.png'],
    Catalogue: ['admin-rig-bestiary.png'],
  },
  false,
  6,
);
await study(
  'ServUO',
  'A walk in New Haven',
  'Trammel   /   Classic protocol',
  'The browser connected through the bridge to a local ServUO shard. F8 switched the same character into first person at 3503, 2574. After two steps west the 2D map shows the new position. No NodeUO extensions were negotiated.',
  {
    Arrival: ['legends/servuo/entered.png'],
    'First person': ['legends/servuo/entered-3d.png'],
    'Return to 2D': ['legends/servuo/back.png'],
  },
  false,
  6,
);
const islandPair = (views) => sets(views, 'island/classic/', 'island/originals/');
const turntable = 'island/classic/turntable';
const hasConversion = existsSync(path.join(source, turntable + '.mp4'));
const hasRecording = existsSync(path.join(source, turntable + '.webm'));
const useConversion =
  hasConversion &&
  (!hasRecording ||
    (await stat(path.join(source, turntable + '.mp4'))).mtimeMs >=
      (await stat(path.join(source, turntable + '.webm'))).mtimeMs);
const singleViews = (folder, views) =>
  Object.fromEntries(Object.entries(views).map(([k, file]) => [k, [folder + file + '.png']]));
const island = (name, title, where, note, files) => study(name, title, where, note, files, false, 7);
await island(
  'Island',
  'A crossing to Whisperwood',
  'GM Land    /    [gmland bestiary',
  'Ten private stages on Green Acres. Classic and Originals were captured separately on a disposable Trammel shard. The water and inhabitants are local to the visitor.',
  islandPair({
    Forest: 'forest',
    Marsh: 'marsh',
    Ossuary: 'crypt',
    Orcs: 'orc',
    Dragons: 'dragons',
    Stables: 'stables',
    Academy: 'academy',
    Armour: 'armour',
    Arena: 'arena',
    Parade: 'crowd',
  }),
);
await island(
  'Models',
  'Inside the Round Hall',
  'Adventure    /    Bestiary & wardrobe',
  'In the game, choose a nearby figure and drag the 3D view to rotate. Its local 2D reference follows the action. The video records the actual turntable canvas without audio.',
  {
    ...islandPair({
      Timber: 'forest-book',
      Skeleton: 'crypt-motion',
      Dragon: 'dragons-book',
      Horse: 'stables-book',
      Dinosaur: 'arena-book',
      Armour: 'armour-book',
      Rider: 'fitting-room',
      Phone: 'narrow',
    }),
    'Watch motion': [turntable + (useConversion ? '.mp4' : '.webm')],
    'Field notes': ['../rigs/field-notes.png'],
    'Clip survey': ['../rigs/stock-survey.png'],
  },
);
await island(
  'Live play',
  'From the bridge to the arena',
  'Trammel and GM Land    /    live client',
  'Compare the shoulder and first-person views at the same spot near Britain in rain, then face an orc in GM Land. These scenes use the normal movement, combat and spell handlers on a disposable shard.',
  singleViews('', {
    Bridge: 'mounted-patrol',
    Saddle: 'mounted-patrol-eyes',
    Duel: 'duel',
    Combat: 'combat',
  }),
);
await island(
  'Wildlife',
  'Feather, hide and scale',
  'WebGL    /    anatomy studies',
  'Controlled poses using the procedural renderer. The same anatomy families also supply lower detail versions and work without external files.',
  singleViews('fauna/', {
    Wyvern: 'sovereign',
    Birds: 'rookery',
    Wolves: 'wolfpack',
    Brood: 'brood',
    Elements: 'elements',
    Coven: 'coven',
    Abyss: 'abyss',
  }),
);
await island(
  'Travellers',
  'In the saddle',
  'WebGL    /    posture and equipment',
  'Controlled client poses. Compare a mounted rider, the view from the saddle and the placement of the hands on the book.',
  singleViews('riders/', {
    Reins: 'mane',
    Rider: 'outrider',
    Caravan: 'caravan',
    Meadow: 'meadow',
    Portrait: 'portrait',
    Scholar: 'reading',
    Grimoire: 'grimoire',
    Study: 'study',
  }),
);
const schools = {
  Magery: 'magery',
  Necromancy: 'necromancy',
  Chivalry: 'chivalry',
  Mysticism: 'mysticism',
  Spellweaving: 'spellweaving',
};
await island(
  'Magic',
  'Five schools of magic',
  'WebGL    /    casting gestures',
  'Staged first-person gestures. The five schools use the same action and pose system as the live view.',
  singleViews('riders/', schools),
);
await island(
  'Effects',
  'The cast and the release',
  'WebGL    /    controlled spell cues',
  'Effects rendered from recorded-style test inputs, including a custom glasswork pattern. Damage and resource costs are resolved by the shard during actual play.',
  singleViews('schools/', { ...schools, Glasswork: 'mosaic' }),
);
await island(
  'Studio',
  'A skeleton with five attacks',
  '3D Studio    /    Graph',
  'Scenes from an isolated administration session. Try Next take, inspect the joint cloud or scan a clip before publishing a mapping.',
  singleViews('admin-rig-', {
    Graph: 'graph',
    Contacts: 'contacts',
    Response: 'pounce',
    Timeline: 'timeline',
    Sockets: 'joints',
  }),
);
await island(
  'Load test',
  'A hundred in the rain',
  'GM Land    /    [gmland bestiary crowd 100',
  'High detail in rain. Each total counts the projected figures only. The local player is additional. The frame monitor is available with [frametime.',
  {
    ...singleViews('island/classic/', {
      '100 figures': '100',
      '60 figures': '60',
      '30 figures': '30',
      '10 figures': '10',
    }),
    ...islandPair({ 'Map and monitor': 'landing' }),
  },
);
if (!parts.length) throw Error('Run the matching diorama browser survey first.');
const template = await readFile(path.join(import.meta.dirname, 'diorama-gallery.html'), 'utf8');
await writeFile(
  path.join(output, 'index.html'),
  template
    .replace(
      '{{TITLE}}',
      islandOnly
        ? 'NodeUO · Bestiary Island'
        : legendsOnly
          ? 'NodeUO · Living Trammel'
          : wardrobeOnly
            ? 'Character wardrobe'
            : 'Trammel in 3D',
    )
    .replace(
      '/*GALLERY*/{}',
      JSON.stringify({
        sections: [
          'Trammel',
          'Bestiary and characters',
          'Adventure',
          '3D Studio',
          'Rendering',
          'Wardrobe',
          'Living Trammel',
          'Bestiary Island',
        ],
        data: parts,
      }).replaceAll('<', '\\u003c'),
    ),
);
if (parts.some((p) => p.section === 2))
  await copyFile(path.join(output, 'index.html'), path.join(output, 'adventure.html'));
if (parts.some((p) => p.section === 4))
  await copyFile(path.join(output, 'index.html'), path.join(output, 'rendering.html'));
if (parts.some((p) => p.section === 5))
  await copyFile(path.join(output, 'index.html'), path.join(output, 'wardrobe.html'));
console.log(output, parts.length, 'scenes,', files.size, 'media files');
