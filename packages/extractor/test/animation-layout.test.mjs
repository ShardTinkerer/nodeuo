import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { loadBodyConfig, resolveIdxIndex } from '../body-config.js';

test('decimal graphics, hexadecimal animation flags and the last body classification win', () => {
  const root = mkdtempSync(join(tmpdir(), 'nodeuo-layout-'));
  try {
    writeFileSync(join(root, 'mobtypes.txt'), [
      '5 ANIMAL 2A', '6 ANIMAL 28', '52 ANIMAL 20', '206 MONSTER 40',
      '666 EQUIPMENT 0', '666 HUMAN 10000 0 # Gargoyle', '831 animal 10008',
    ].join('\n'));
    const { mobTypes, bodyConv } = loadBodyConfig(root);
    assert.deepEqual(mobTypes.get(5), { type: 'ANIMAL', flags: 0x2a });
    assert.deepEqual(mobTypes.get(6), { type: 'ANIMAL', flags: 0x28 });
    assert.deepEqual(mobTypes.get(666), { type: 'HUMAN', flags: 0x10000 });
    assert.deepEqual(mobTypes.get(831), { type: 'ANIMAL', flags: 0x10008 });
    const read = (id, action, dir) => resolveIdxIndex(id, 0, action, dir, bodyConv, mobTypes);
    assert.equal(read(6, 1, 0), 665);
    assert.equal(read(6, 19, 4), 759);
    assert.equal(read(52, 1, 3), 5728);
    assert.equal(read(206, 2, 0), 22400);
    assert.equal(read(206, 13, 0), -1);
    assert.equal(read(6, 0, 5), -1);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('choose the offset from logical flags and the converted graphic, including sea limits', () => {
  const converted = new Map([[101, { fileIndex: 4, indexInFile: 411 }]]);
  const types = new Map([
    [101, { type: 'MONSTER', flags: 0x440 }],
    [45, { type: 'SEA', flags: 0 }],
    [221, { type: 'ANIMAL', flags: 0x60 }],
  ]);
  assert.equal(resolveIdxIndex(101, 4, 34, 4, converted, types), 35000 + 11 * 175 + 174);
  assert.equal(resolveIdxIndex(101, 0, 2, 0, converted, types), -1);
  assert.equal(resolveIdxIndex(45, 0, 12, 4, converted, types), 45 * 110 + 64);
  assert.equal(resolveIdxIndex(45, 0, 13, 0, converted, types), -1);
  assert.equal(resolveIdxIndex(221, 0, 1, 0, converted, types), 22000 + 21 * 65 + 5);
});
