// Run from the repository root. Read only CC0 graphics, never application code.
// See docs/head-models.md for provenance, measurements and the face landmarks.
import { createHash } from 'node:crypto';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const revision = 'a8bc2d54ff0ac92e78ff71431b1023eda42bf482';
const source = `https://raw.githubusercontent.com/makehumancommunity/makehuman/${revision}/makehuman/data/`;
const cache = 'artifacts/diorama/mh';
await mkdir(cache, { recursive: true });
async function data(file, hash) {
  const path = join(cache, file);
  let bytes;
  let fetched = false;
  try {
    bytes = await readFile(path);
  } catch (e) {
    if (e.code !== 'ENOENT' || process.argv.includes('--offline')) throw e;
    const res = await fetch(source + (file.endsWith('.obj') ? '3dobjs/' : 'targets/macrodetails/') + file);
    if (!res.ok) throw Error('Missing source ' + file + ' ' + res.status, { cause: e });
    bytes = Buffer.from(await res.arrayBuffer());
    fetched = true;
  }
  assert.equal(createHash('sha256').update(bytes).digest('hex'), hash.toLowerCase(), file);
  const text = bytes.toString('utf8');
  assert(text.includes('explicitly released as CC0'));
  if (fetched) await writeFile(path, bytes);
  return text.split(/\r?\n/);
}

const base = [],
  quads = [];
let group;
for (const l of await data('base.obj', '8e761e6624b8f54536409135d1636da63b32486a90d4897f84e121d144f6fb4c')) {
  const [kind, ...args] = l.trim().split(/\s+/);
  if (kind === 'g') group = args[0];
  if (kind === 'v') base.push(args.map(Number));
  if (kind === 'f' && group === 'body') quads.push(args.map((p) => parseInt(p, 10) - 1));
}
// Stop the flood at the rims of the eyes and mouth, the neck and the
// sagittal plane. This omits the oral cavity, internal sockets and helpers.
const incident = base.map(() => []);
for (const quad of quads) for (const id of quad) incident[id].push(quad);
function ring(first, second) {
  const row = [first];
  while (second !== row[0]) {
    assert(!row.includes(second));
    row.push(second);
    const adjacent = incident[second];
    const skip = new Set(adjacent.filter((q) => q.includes(first)).flat());
    const choices = new Set(
      adjacent
        .flatMap((q) => [q[(q.indexOf(second) + 1) % 4], q[(q.indexOf(second) + 3) % 4]])
        .filter((i) => !skip.has(i)),
    );
    assert.equal(choices.size, 1);
    first = second;
    second = choices.values().next().value;
  }
  return row;
}
const lid = ring(1, 0),
  lip = ring(493, 487),
  neck = ring(791, 789);
const brow = [209, 208, 205, 204, 206, 207, 212, 254];
const border = new Set();
function edges(poly, callback) {
  poly.forEach((v, i) => {
    const u = poly[(i + 1) % poly.length];
    callback(Math.min(u, v) * 65536 + Math.max(u, v));
  });
}
for (const row of [lid, lip, neck]) edges(row, (e) => border.add(e));
const links = new Map();
for (const q of quads) {
  if (q.some((i) => base[i][0] > 0)) continue;
  edges(q, (e) => {
    if (border.has(e)) return;
    if (!links.has(e)) links.set(e, []);
    links.get(e).push(q);
  });
}
const patch = new Set([incident[302].find((q) => q.every((i) => base[i][0] <= 0))]);
for (const q of patch)
  edges(q, (e) => {
    for (const neighbour of links.get(e) ?? []) patch.add(neighbour);
  });
assert.equal(patch.size, 1454);
const ids = [...new Set([...patch].flat())].sort((a, b) => a - b);
const index = new Map(ids.map((id, i) => [id, i]));
const remap = (list) => list.filter((id) => index.has(id)).map((id) => index.get(id));
const triangles = [];
for (const q of patch) {
  const [a, b, c, d] = remap(q);
  // Reflect the source onto the positive half of the head and reverse winding.
  triangles.push([c, b, a], [a, d, c]);
}
const landmarks = {
  lid: remap(lid),
  mouth: remap(lip),
  neck: remap(neck),
  brow: remap(brow),
  vermilion: remap([...lip, ...ring(494, 488), ...ring(513, 512), ...ring(495, 489), ...ring(496, 490)]),
};
assert.equal(landmarks.lid.length, 28);
assert.equal(landmarks.mouth.length, 20);
assert.equal(landmarks.brow.length, 8);
const locked = [
  ...landmarks.lid,
  ...landmarks.mouth,
  ...landmarks.brow,
  ...remap([297, 302, 455, 492, 733, 732, 330, 320, 131]),
];

// Fit each morph to the same eye line, chin, hairline and back of the helmet.
async function shape(body, age, hash) {
  const raw = base.map((p) => p.slice());
  for (const line of await data(`caucasian-${body}-${age}.target`, hash)) {
    if (!/^\d/.test(line)) continue;
    const [id, x, y, z] = line.trim().split(/\s+/).map(Number);
    raw[id][0] += x;
    raw[id][1] += y;
    raw[id][2] += z;
  }
  const eye = (raw[1][1] + raw[44][1]) / 2;
  const front = raw[1][2],
    top = Math.max(...ids.map((i) => raw[i][1]));
  const back = Math.min(...ids.map((i) => raw[i][2]));
  const width = Math.max(...ids.map((i) => -raw[i][0]));
  const female = body === 'female';
  return ids.map((i) => {
    const [x, y, z] = raw[i];
    const dy = (y - eye) * (y >= eye ? 0.135 / (top - eye) : 0.121 / (eye - raw[732][1]));
    const depth = 0.11 + ((z - front) * 0.222) / (front - back);
    const half = (-x * (female ? 0.104 : 0.109)) / width;
    return [half, 1.5973 + dy, depth];
  });
}
const male = await shape('male', 'young', '70e228ba7164737dae664454394536fc5935fa48d333c1a97d77e2dc6eacc5f5');
const female = await shape(
  'female',
  'young',
  '118379f6e8ba9266247fdb8788a20e1df40a239f97ced0b9905bcbcc74f6e820',
);
const mature = await shape('male', 'old', 'b0d2b1d58cba0358af59833740e70229265f7da1c20a11240f4123b7192cfd6d');
const older = await shape(
  'female',
  'old',
  '6560982486c4b1a7a0b1d82b0ad3f09770c16b4f87c8f949537dc9cfc941a0b0',
);
const { simplifyHead } = await import('./head-decimation.mjs');
const levels = [690, 1120].map((goal) => simplifyHead(male, triangles, new Set(locked), goal));
levels.push(triangles);
const arrays = [];
function pack(numbers) {
  const data = Buffer.alloc(numbers.length * 2);
  numbers.forEach((v, i) => {
    assert(Number.isInteger(v) && v >= -32768 && v <= 32767);
    data.writeInt16LE(v, i * 2);
  });
  arrays.push(data.toString('base64'));
}
for (const points of [male, female, mature, older]) {
  pack(points.flatMap((p) => p.map((v, i) => Math.round((v - (i === 1 ? 1.5973 : 0)) * 100000))));
}
for (const level of levels) {
  const used = new Set(level.flat());
  for (const id of locked) assert(used.has(id), 'missing landmark ' + id);
  pack(level.flat());
}
const moduleText = `// Generated by tools/audit/bake-heads.mjs. MakeHuman hm08 head extract.
// CC0 1.0, MakeHuman Team. Provenance and modifications in docs/head-models.md.
// Four landmark-aligned morphs followed by three indexed levels of detail.
export const landmarks = ${JSON.stringify(landmarks)};
export const blocks = [
${arrays.map((s) => "  '" + s + "',").join('\n')}
];
`;
const output = 'apps/client/src/renderer/head-data.js';
if (process.argv.includes('--check')) {
  const saved = (await readFile(output, 'utf8')).replaceAll('\r', '');
  assert(saved === moduleText, 'Head data differs. Rebuild with node tools/audit/bake-heads.mjs.');
} else await writeFile(output, moduleText);
console.log(
  'CC0 head',
  ids.length,
  'half vertices,',
  levels.map((a) => a.length * 2),
  'triangles,',
  moduleText.length,
  'bytes',
);
