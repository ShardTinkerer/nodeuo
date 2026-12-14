import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { decodeMulAnimationEntry } from '../../packages/extractor/anim.js';
import { GROUP, groupBaseIndex, groupActionCount } from '../../packages/extractor/body-config.js';

const [installArgument, bodyArgument, destination] = process.argv.slice(2);
const body = Number(bodyArgument);
assert.ok(installArgument && destination && Number.isInteger(body) && body >= 200 && body < 400,
  'Provide the installed client, an animal body ID, and the destination JSON file.');
const install = resolve(installArgument);
const [types, idx, mul] = await Promise.all(['mobtypes.txt', 'anim.idx', 'anim.mul']
  .map(file => readFile(resolve(install, file))));
const entry = types.toString('utf8').split(/\r?\n/).map(line => line.trim().split(/\s+/))
  .find(fields => Number(fields[0]) === body);
assert.ok(entry && (Number.parseInt(entry[2], 16) & 0x40), `Body ${body} does not declare the low layout`);
const slots = [];
for (let action = 0; action < groupActionCount(GROUP.Low); action++) {
  for (let direction = 0; direction < 5; direction++) {
    const rawIdx = groupBaseIndex(body, GROUP.Low) + 5 * action + direction;
    const offset = idx.readInt32LE(rawIdx * 12);
    const size = idx.readInt32LE(rawIdx * 12 + 4);
    assert.ok(offset >= 0 && size > 0 && offset + size <= mul.length, `Missing ${body}/${action}/${direction}`);
    const frames = decodeMulAnimationEntry(mul.subarray(offset, offset + size));
    assert.ok(frames.length, `Undecodable ${body}/${action}/${direction}`);
    for (const [frame, { w, h, cx, cy }] of frames.entries()) {
      slots.push({ body, action, direction, frame, w, h, cx, cy, rawIdx });
    }
  }
}
await writeFile(resolve(destination), JSON.stringify({ body, type: 'ANIMAL', declaredIndexFlag: '0x40',
  sourceIndex: 'anim.idx', sourceBank: GROUP.Low, slotCount: slots.length, slots }, null, 2) + '\n');
console.log(`Read ${slots.length} native low-bank drawable phases for body ${body}`);
