// Assemble local screenshots only. Run after the Classic and Originals
// --props passes and the creature gallery. Optional offline studies are
// included if available, and labelled separately from shard sessions.
import { readFile, writeFile, mkdir, copyFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { family } from '../../apps/client/src/renderer/diorama-species.js';

const catalogue = JSON.parse(
  await readFile(new URL('../../apps/scripts/src/data/config/monsters.json', import.meta.url), 'utf8'),
);
const bodyCount = new Set(catalogue.map(({ bodyId }) => bodyId)).size;
const familyCount = new Set(catalogue.map(({ bodyId, name }) => family(bodyId, name)).filter(Boolean)).size;

const root = path.resolve(import.meta.dirname, '../../artifacts'),
  out = path.join(root, 'NodeUO-Models');
await mkdir(out, { recursive: true });
const parts = [],
  files = new Set();
const frame = async (source) => {
  const file = source.replaceAll('/', '-');
  await copyFile(path.join(root, source), path.join(out, file));
  files.add(file);
  return file;
};
const pairs = async (name) =>
  Promise.all(['props', 'props-originals'].map((folder) => frame('diorama/' + folder + '/' + name + '.png')));
const shot = (name, dir = 'diorama/creatures') => frame(dir + '/' + name + '.png');
parts.push({
  section: 0,
  label: 'Chest',
  title: 'The guild night market',
  meta: 'GM Land · Trammel · 5706, 1194, 0 · west',
  note: 'Approach the chest, aim at it and press U. The lid lifts when the server responds. Select Take to move a stack into your backpack. Press Esc to close the chest.',
  frames: {
    Open: await pairs('open'),
    'Before opening': await pairs('guild'),
    'After taking the gold': await pairs('taken'),
    Closed: await pairs('closed'),
  },
});
const video = 'diorama/passage/Moonwell.mp4';
if (existsSync(path.join(root, video)))
  parts.push({
    section: 0,
    label: '2D ↔ 3D transition',
    title: 'From above to Alwen’s point of view',
    meta: 'GM Land · Moonwell · Edge · gameplay footage',
    note: 'Hold Ctrl and scroll past the zoom limit to switch views. You can also enter [fps and press Esc to make the round trip without adjusting the zoom.',
    frames: { Video: [await frame(video)] },
  });
for (const [id, label, title, meta, note] of [
  [
    'smithy',
    'Smithy',
    'Anvils and forges',
    '1508, 1467, 0 · north',
    'Mail shirts hang between the forges. Compare how the embers light the anvils by day and at night.',
  ],
  [
    'fountain',
    'Fountain',
    'Britain castle gardens',
    '1369, 1657, 30 · north',
    'Several fountain tiles form a single basin with jets of water.',
  ],
  [
    'gangway',
    'Bridge',
    'Wooden bridge over the river',
    '2690, 2116, 0 · east',
    'Look at how the ropes meet the deck and how the posts cast shadows on the planks.',
  ],
  [
    'kiln',
    'Kitchen',
    'Grills over glowing coals',
    '1505, 1449, 0 · northeast',
    'The kitchen uses the same hearth tiles as the smithy. The arrangement of food and grates gives away their purpose here.',
  ],
  [
    'conservatory',
    'Music',
    'Music room',
    '1548, 1440, 0 · south',
    'The music stands, furniture and carpets come from the map data.',
  ],
  [
    'wilds',
    'Coast',
    'At the forest’s edge',
    '119, 1362, −1 · northeast',
    'Tufts of grass and undergrowth grow between the trees.',
  ],
])
  parts.push({
    section: 0,
    label,
    title,
    meta: 'Trammel · ' + meta,
    note,
    frames: { Day: await pairs(id + '-day'), Night: await pairs(id + '-night') },
  });
for (const [key, label, title] of [
  ['hunt', 'Wolves', 'A pack on the forest trail'],
  ['crawler', 'Arachnids', 'Spiders and scorpions'],
  ['brood', 'Nest', 'The matriarch and her guards'],
  ['wyrm', 'Dragon', 'Crimson dragon'],
  ['sanctuary', 'Ritual', 'A circle on the stone floor'],
  ['gaze', 'Gaze', 'Eyes in the dark'],
  ['timber', 'Forest', 'Forest dwellers'],
  ['armoire', 'Equipment', 'Equipment on the ground'],
  ['vestments', 'Clothing', 'Clothing and accessories'],
  ['aviary', 'Birds', 'Wings and feathers'],
  ['beetles', 'Beetles', 'Armoured beetle shells'],
  ['crypt', 'Crypt', 'In the crypt'],
  ['dungeon', 'Dungeon', 'Among the rocks'],
  ['frost', 'Frost', 'A frozen landscape'],
  ['guardians', 'Guardians', 'Guardians of the ruins'],
  ['herd', 'Herd', 'In the pasture'],
  ['mire', 'Marsh', 'In the marshes'],
  ['primordials', 'Hydra', 'Kraken, hydra and treant'],
  ['vermin', 'Rodents', 'Rodents up close'],
])
  parts.push({
    section: 1,
    label,
    title,
    meta: 'WebGL 2 · staged scene',
    note: `This scene was staged in the client renderer offline. The catalogue maps ${catalogue.length} creature definitions to ${bodyCount} body IDs across ${familyCount} model families.`,
    frames: { Study: [await shot(key)] },
  });
for (const [key, label, dir, place] of [
  ['show-doors', 'Doors', 1],
  ['show-magic', 'Gates', 1],
  ['show-out', 'Wagons and well', 1],
  ['anvils', 'Blacksmith'],
  ['hearth', 'Hearths'],
  ['trades', 'Crafts'],
  ['manor', 'Manor'],
  ['salon', 'Parlour'],
  ['map-scope2', 'Telescope', 0, '4708, 1116'],
  ['map-throne', 'Throne', 0, '1323, 1625'],
  ['map-music', 'Instruments', 0, '1548, 1436'],
]) {
  const dirName = dir ? 'structure-preview' : 'diorama/workshops';
  if (!existsSync(path.join(root, dirName, key + '.png'))) continue;
  parts.push({
    section: 2,
    label,
    title: label,
    meta: 'WebGL 2 · Classic · ' + (place ? 'Trammel · ' + place : 'staged scene'),
    note: place
      ? 'The client rendered this scene offline using local Trammel map data.'
      : 'The models in this scene were arranged in the client renderer for a closer comparison.',
    frames: { Study: [await shot(key, dirName)] },
  });
}
for (const [key, label] of [
  ['interior-door', 'Doors in action'],
  ['saddle', 'Riding'],
  ['duel', 'Targeting'],
  ['combat', 'Combat'],
  ['market-night', 'Market at night'],
]) {
  if (!existsSync(path.join(root, 'diorama', key + '.png'))) continue;
  parts.push({
    section: 3,
    label,
    title: label,
    meta: 'GM Land · Classic · Edge',
    note: 'Captured on a temporary shard. Press E to use a door and U to interact with the object under the reticle. The shard controls the time of day and weather.',
    frames: { Gameplay: [await shot(key, 'diorama')] },
  });
}
const template = await readFile(new URL('./diorama-gallery.html', import.meta.url), 'utf8');
await writeFile(
  path.join(out, 'index.html'),
  template.replace('{{TITLE}}', 'Models and camera').replace(
    '/*GALLERY*/{}',
    JSON.stringify({
      sections: ['Explore', 'Bestiary and equipment', 'Workshop', 'Gameplay'],
      data: parts,
    }).replaceAll('<', '\\u003c'),
  ),
);
console.log('Scenes', parts.length, 'files', files.size);
