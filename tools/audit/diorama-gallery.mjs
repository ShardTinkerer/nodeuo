// Run after both --trammel surveys. No live server, browser or private
// pack needed to view the result. Ship only rendered captures and reports.
import { readFile, writeFile, mkdir, copyFile, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';

const source = path.resolve(import.meta.dirname, '../../artifacts/diorama');
const output = path.resolve(source, '../NodeUO-3D');
await mkdir(output, { recursive: true });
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
  const dst = file.replaceAll('/', '-');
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
const classic = await reports('trammel');
const originals = await reports('trammel-originals');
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
    frames['Before and after'] = [await include('trammel-before/' + id + '-day.png'), (await pair('day'))[0]];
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
const template = await readFile(path.join(import.meta.dirname, 'diorama-gallery.html'), 'utf8');
await writeFile(
  path.join(output, 'index.html'),
  template.replace('{{TITLE}}', 'Trammel in 3D').replace(
    '/*GALLERY*/{}',
    JSON.stringify({
      sections: ['Trammel', 'Bestiary and characters', 'Gameplay', '3D Studio'],
      data: parts,
    }).replaceAll('<', '\\u003c'),
  ),
);
await writeFile(path.join(output, 'classic.json'), JSON.stringify(classic, null, 2));
await writeFile(path.join(output, 'originals.json'), JSON.stringify(originals, null, 2));
console.log(output, parts.length, 'scenes,', files.size, 'PNG');
