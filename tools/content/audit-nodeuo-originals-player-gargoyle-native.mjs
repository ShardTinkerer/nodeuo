import assert from 'node:assert/strict';
import { open, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { loadAnimUopFiles } from '../../packages/extractor/anim-uop.js';
import { loadAnimationSequence, resolveUopAction } from '../../packages/extractor/animation-sequence.js';
import { loadBodyConfig, pickAnimFile, resolveIdxIndex } from '../../packages/extractor/body-config.js';

const source = process.argv[2];
const output = process.argv[3];
assert.ok(source && output, 'Pass the installed game archive directory and an audit JSON path');
const assets = resolve(import.meta.dirname, '../../apps/client/public/assets');
const json = async path => JSON.parse(await readFile(path, 'utf8'));
const catalogue = await json(resolve(assets, (await json(resolve(assets, 'nodeuo-originals-support/index.json'))).mobileIndex));
const config = loadBodyConfig(source);
const uop = await loadAnimUopFiles(source);
const seq = await loadAnimationSequence(source);
const actionIds = Array.from({ length: 80 }, (_, group) => group);
const facings = [0, 1, 2, 3, 4];
const roles = { 0:'walk', 1:'armed walk', 2:'run', 3:'armed run', 4:'ground idle', 7:'ground war stance', 9:'one-handed strike',
  10:'first unarmed strike', 11:'second unarmed strike', 15:'war walk', 16:'directed cast', 17:'area cast',
  19:'People crossbow', 20:'ground hit', 21:'ground fall', 22:'moving fall',
  31:'protocol unarmed strike', 62:'slow air travel', 63:'fast air travel', 64:'calm air idle', 65:'combat air idle',
  71:'air hit', 72:'land', 75:'takeoff', 76:'air block', 77:'air special' };
const review = {};
try {
  for (const body of [666, 667]) {
    const shard = await json(resolve(assets, catalogue.shards[Math.floor(body / catalogue.shardSize)].file));
    const extracted = shard.bodies[body]?.actions ?? {};
    const archive = {};
    for (const group of actionIds) {
      const directions = [];
      for (const dir of facings) {
        const frames = (await uop.read(body, group, dir)) ?? [];
        directions.push(frames.map(frame => frame ? [frame.w, frame.h, frame.cx, frame.cy] : null));
      }
      if (directions.some(rows => rows.length)) archive[group] = directions;
    }
    const fileNumber = 1 + pickAnimFile(body, config.bodyConv);
    const mulName = fileNumber === 1 ? 'anim' : `anim${fileNumber}`;
    const idx = await readFile(resolve(source, `${mulName}.idx`));
    const mul = await open(resolve(source, `${mulName}.mul`));
    const fallback = {};
    try {
      for (const group of actionIds) {
        const directions = [];
        for (const dir of facings) {
          const i = resolveIdxIndex(body, fileNumber - 1, group, dir, config.bodyConv, config.mobTypes) * 12;
          let frameCount = 0;
          if (i >= 0 && i + 12 <= idx.length) {
            const position = idx.readUInt32LE(i);
            const length = idx.readInt32LE(i + 4);
            if (position !== 0xFFFFFFFF && length >= 520) {
              const header = Buffer.alloc(4);
              await mul.read(header, 0, header.length, position + 512);
              frameCount = header.readUInt32LE();
            }
          }
          directions.push(frameCount);
        }
        if (directions.some(Boolean)) fallback[group] = directions;
      }
    } finally { await mul.close(); }
    review[body] = {
      mobType: config.mobTypes.get(body), mulName, bodyAlias: config.bodyAlias.get(body) ?? null,
      bodyConversion: config.bodyConv.get(body),
      uopPhysicalGroups: Object.keys(archive).map(Number),
      mulGroups: Object.keys(fallback).map(Number),
      exportedGroups: Object.keys(extracted).map(Number),
      exportedFrames: Object.values(extracted).reduce((count, action) => count + Object.values(action.dirs).flat().filter(Boolean).length, 0),
      sequenceFound: seq.mappings.has(body),
      sequenceAliases: actionIds.flatMap(group => {
        const physical = resolveUopAction(seq.mappings, body, group);
        return physical !== group ? [[group, physical]] : [];
      }),
      roles: Object.fromEntries(Object.entries(roles).map(([group, role]) => {
        const physical = resolveUopAction(seq.mappings, body, +group);
        return [group, { role, physical, sourceFrames: archive[physical]?.map(rows => rows.filter(Boolean).length) ?? null,
          sourceGeometry: archive[physical] ?? null, legacyFrames: fallback[group] ?? null,
          exportedFrames: facings.map(dir => extracted[group]?.dirs[dir]?.filter(Boolean).length ?? 0),
          exportedFirstGeometry: facings.map(dir => {
            const first = extracted[group]?.dirs[dir]?.find(Boolean);
            return first ? [first.w, first.h, first.cx, first.cy] : null;
          }),
        }];
      })),
    };
  }
} finally { await uop.close(); }
await writeFile(output, `${JSON.stringify({ format: 'nodeuo.gargoyle-native-archive-audit', review }, null, 2)}\n`);
for (const [body, { roles: tracked, ...summary }] of Object.entries(review)) {
  console.log(body, JSON.stringify(summary));
  for (const [group, {sourceGeometry, exportedFirstGeometry, ...role}] of Object.entries(tracked)) {
    console.log(`  ${group} ${JSON.stringify({ ...role, sourceFirstGeometry: sourceGeometry?.map(rows => rows[0]), exportedFirstGeometry })}`);
  }
}
