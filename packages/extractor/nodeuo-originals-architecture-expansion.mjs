import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FLAG_ANIMATION, FLAG_DOOR, FLAG_ROOF, FLAG_WALL } from '../../apps/client/src/shared/tiledata-flags.js';
import { buildArchitecture } from './nodeuo-originals-architecture.mjs';

const root = resolve(import.meta.dirname, '../..');
const assetRoot = resolve(root, 'apps/client/public/assets');
const artRoot = resolve(root, 'apps/client/public/custom/nodeuo-originals/.sources/architecture');
const json = async path => JSON.parse(await readFile(path, 'utf8'));
const idOffset = 0x4000;
const wallMaterial = new Map([
  ['brick wall', 'brick'], ['stone wall', 'rubble'], ['sandstone wall', 'sandstone'],
  ['wooden wall', 'oak'], ['log wall', 'timber'], ['plaster wall', 'plaster'],
]);
const postMaterial = new Map([
  ['wooden post', 'oak'], ['log post', 'timber'], ['stone post', 'rubble'], ['sandstone post', 'sandstone'],
]);
const roofMaterial = new Map([
  ['stone roof', 'slate'], ['stone roofing', 'slate'], ['slate roof', 'slate'],
  ['tile roof', 'clay'], ['ceramic roof', 'clay'], ['wooden shingles', 'oak'],
  ['wooden shingle', 'oak'], ['wood slat roofing', 'oak'], ['log roof', 'oak'],
  ['thatch roof', 'thatch'], ['palm fronds', 'palm'],
]);

function getCandidate(id, data, metadata) {
  if (!data?.name || !metadata || (data.flags & (FLAG_ANIMATION | FLAG_DOOR))) return null;
  const name = data.name.trim().toLowerCase(), { w, h } = metadata, wallHeight = data.height;
  const surface = wallMaterial.get(name);
  const fullWidth = w === 44 && h >= wallHeight * 4 + 22 && h <= wallHeight * 4 + 48;
  if (surface && fullWidth && wallHeight >= 3 && wallHeight <= 24 && (data.flags & FLAG_WALL))
    return { id, name, surface, kind: 'wall', wallHeight };
  if (name === 'window' && fullWidth && wallHeight >= 17 && wallHeight <= 22 && (data.flags & FLAG_WALL))
    return { id, name, kind: 'window', wallHeight };
  if (postMaterial.has(name) && w === 44 && wallHeight >= 10 && wallHeight <= 22 && h >= wallHeight * 4 + 4)
    return { id, name, surface: postMaterial.get(name), kind: 'post', wallHeight };
  if (!roofMaterial.has(name)) return null;
  if (w === 44 && h === 44 && wallHeight <= 3)
    return { id, name, surface: roofMaterial.get(name), kind: 'flatRoof' };
  if (w >= 48 && w <= 50 && h >= 60 && h <= 77 && wallHeight === 3 && (data.flags & FLAG_ROOF))
    return { id, name, surface: roofMaterial.get(name), kind: 'roof' };
  return null;
}

function addEvidence(candidates, positions, offset, c) {
  c.samples++;
  if (c.kind === 'flatRoof') return;
  const at = (dx, dy, dz = 0) => positions.get(offset(dx, dy, dz)) ?? [];
  const directions = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  const nearby = directions.map(([dx, dy]) => at(dx, dy));
  const matches = nearby.map(ids => ids.includes(c.id));
  if (c.kind === 'roof') {
    const isRoof = id => candidates.get(id)?.kind === 'roof' && candidates.get(id)?.name === c.name;
    for (const [axis, before, after, across] of [['x', 0, 1, matches[2] || matches[3]], ['y', 2, 3, matches[0] || matches[1]]]) {
      const there = (direction, dz) => at(...directions[direction], dz);
      if (there(before, -3).includes(c.id) || there(after, 3).includes(c.id)) c.votes[`${axis}+`]++;
      if (there(before, 3).includes(c.id) || there(after, -3).includes(c.id)) c.votes[`${axis}-`]++;
      if (across && there(before, -3).some(isRoof) && there(after, -3).some(isRoof)) c.votes[`${axis}ridge`]++;
    }
    return;
  }
  const wallNeighbors = nearby.map(ids => ids.map(id => candidates.get(id)).filter(wall => wall?.kind === 'wall'));
  if (c.kind === 'window') {
    for (const [axis, before, after] of [['x', 0, 1], ['y', 2, 3]]) {
      for (const wall of wallNeighbors[before]) {
        if (Math.abs(wall.wallHeight - c.wallHeight) > 1
            || !wallNeighbors[after].some(other => other.surface === wall.surface && Math.abs(other.wallHeight - c.wallHeight) <= 1)) continue;
        const key = `${axis}/${wall.surface}`;
        c.windowVotes.set(key, (c.windowVotes.get(key) ?? 0) + 1);
        break;
      }
    }
    return;
  }
  const sides = wallNeighbors.map(items => items.some(wall => wall.surface === c.surface));
  if (c.kind === 'post') {
    if (sides[1] && sides[3] && !sides[0] && !sides[2]) c.votes.corner++;
    return;
  }
  if (matches[0] || matches[1]) c.votes.directX++;
  if (matches[2] || matches[3]) c.votes.directY++;
  if (sides[0] && sides[1] && !(sides[2] || sides[3])) c.votes.x++;
  if (sides[2] && sides[3] && !(sides[0] || sides[1])) c.votes.y++;
  if (sides[0] && sides[2] && !sides[1] && !sides[3]) c.votes.corner++;
}

async function sampleFacet(assets, facet, candidates) {
  const meta = await json(resolve(assets, `statics${facet}.json`));
  const [index, data] = await Promise.all([readFile(resolve(assets, meta.idxFile)), readFile(resolve(assets, meta.datFile))]);
  const width = meta.blocksWide * 8, height = meta.blocksTall * 8, level = width * height;
  const positions = new Map();
  // Keys combine tile position and signed elevation. Different levels cannot vote for the same wall run.
  for (let block = 0; block < meta.totalBlocks; block++) {
    const p = block * meta.idxBytesPerBlock, start = index.readUInt32LE(p), size = index.readUInt32LE(p + 4);
    if (start === 0xffffffff || start + size > data.length) continue;
    const originX = Math.floor(block / meta.blocksTall) * 8, originY = (block % meta.blocksTall) * 8;
    for (let i = start; i + meta.staticBytes <= start + size; i += meta.staticBytes) {
      const id = data.readUInt16LE(i), localX = data[i + 2], localY = data[i + 3];
      if (!candidates.has(id) || localX >= 8 || localY >= 8) continue;
      const key = (data.readInt8(i + 4) + 128) * level + (originY + localY) * width + originX + localX;
      if (!positions.has(key)) positions.set(key, []);
      const occupied = positions.get(key);
      if (!occupied.includes(id)) occupied.push(id);
    }
  }
  for (const [key, ids] of positions) {
    const x = key % width, y = Math.floor(key % level / width);
    const offset = (dx, dy, dz) => x + dx < 0 || x + dx >= width || y + dy < 0 || y + dy >= height
      ? -1 : key + dx + dy * width + dz * level;
    for (const id of ids) addEvidence(candidates, positions, offset, candidates.get(id));
  }
}

function unanimous(rows, minimum, agreement) {
  const sorted = [...rows].sort((a, b) => b[1] - a[1]);
  const total = sorted.reduce((sum, [, count]) => sum + count, 0);
  const [name, count] = sorted[0] ?? ['', 0];
  return count >= minimum && count / total >= agreement ? name : null;
}

function choose(c) {
  const { kind, votes, surface, samples } = c;
  switch (kind) {
    case 'flatRoof': return { along: 'y', pitch: 0, ridge: false, surface };
    case 'roof': {
      const choice = unanimous(Object.entries(votes).filter(([key]) => /^([xy])([+-]|ridge)$/.test(key)), 5, 0.93);
      if (!choice || votes[choice] < samples * 0.25) return null;
      return { along: choice[0], pitch: choice.endsWith('-') ? -3 : 3, ridge: choice.endsWith('ridge'), surface };
    }
    case 'window': {
      const choice = unanimous(c.windowVotes, 4, 0.86);
      if (!choice || c.windowVotes.get(choice) < samples * 0.32) return null;
      const [along, surface] = choice.split('/');
      return { along, surface, detail: 'window', fitCanvas: true };
    }
    case 'post': return votes.corner >= 4 && votes.corner >= samples * 0.62
      ? { along: 'post', surface, detail: 'plain', fitCanvas: true } : null;
    default: {
      const direct = unanimous([['x', votes.directX], ['y', votes.directY]], 6, 0.92);
      const connected = unanimous([['x', votes.x], ['y', votes.y], ['corner', votes.corner]], 4, 0.87);
      const evidence = direct && (direct === 'x' ? votes.directX : votes.directY) >= samples * 0.24 ? direct : null;
      const along = evidence && (!connected || connected === evidence) ? evidence
        : connected && votes[connected] >= samples * 0.30 ? connected : null;
      if (!along) return null;
      const detail = c.wallHeight <= 10 ? 'coping' : surface === 'plaster' ? 'framed' : 'plain';
      return { along, surface, detail, fitCanvas: true };
    }
  }
}

export async function buildArchitectureExpansion({ assets = assetRoot, family = artRoot,
  output = resolve(family, 'expansion') } = {}) {
  const [catalog, tiledata, previous] = await Promise.all([
    json(resolve(assets, 'nodeuo-originals-support/index.json')), json(resolve(assets, 'tiledata.json')),
    json(resolve(family, 'architecture-recipe.json')),
  ]);
  const metadata = await json(resolve(assets, catalog.metadata.static));
  const priorIds = new Set(previous.tiles.flatMap(tile => tile.targets.map(target => target.id - idOffset)));
  const candidates = new Map();
  for (const [idString, data] of Object.entries(tiledata.statics)) {
    const id = Number(idString);
    const base = getCandidate(id, data, metadata.tiles[id + idOffset]);
    if (!base) continue;
    candidates.set(id, { ...base, samples: 0, windowVotes: new Map(), votes: {
      directX: 0, directY: 0, x: 0, y: 0, corner: 0, 'x+': 0, 'x-': 0, 'y+': 0, 'y-': 0, xridge: 0, yridge: 0,
    } });
  }
  for (let facet = 0; facet < 6; facet++) await sampleFacet(assets, facet, candidates);

  const definitions = new Map(), quality = [];
  for (const [id, candidate] of candidates) {
    if (priorIds.has(id)) continue;
    const { name, kind, samples, votes, windowVotes } = candidate;
    const design = choose(candidate);
    if (design) definitions.set(id, design);
    quality.push({ id, name, kind, samples, votes: kind === 'window' ? Object.fromEntries(windowVotes) : votes,
      ...(design ? { design } : { staged: 'insufficient placement evidence' }) });
  }
  await mkdir(output, { recursive: true });
  await writeFile(resolve(output, 'placement-evidence.json'), JSON.stringify({ records: quality }, null, 2) + '\n');
  return buildArchitecture({ atlas: resolve(family, 'surfaces.png'), assets, output, definitions,
    vegetalRoofAtlas: resolve(family, '../roof-and-timber.png') });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  console.log(JSON.stringify(await buildArchitectureExpansion(), null, 2));
}
