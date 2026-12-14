import { describe, expect, it } from 'vitest';
import { sendSkills } from '@uo/protocol';
import { buildUseSkill, buildChangeSkillLock } from '../src/net/outgoing.js';
import { decodeSkills } from '../src/net/incoming.js';

describe('ClassicUO and ServUO skill indexing', () => {
  it.each([1, 22, 26, 58])('translates one-based UI skill %i to the matching lock and action', (id) => {
    expect(String.fromCharCode(...buildUseSkill(id).subarray(4))).toBe(`${id - 1} 0`);
    expect([...buildChangeSkillLock(id - 1, 2)]).toEqual([0x3A, 0, 6, 0, id - 1, 2]);
  });

  it('retains the first and last skills from external single-change packets', () => {
    const alchemy = Uint8Array.of(0x3A, 0, 13, 0xDF, 0, 0, 0, 35, 0, 34, 1, 4, 176);
    const throwing = Uint8Array.of(0x3A, 0, 11, 0xFF, 0, 57, 0, 50, 0, 49, 2);
    expect(decodeSkills(alchemy).skills).toEqual([{ id: 0, value: 35, base: 34, lock: 1, cap: 1200 }]);
    expect(decodeSkills(throwing).skills).toEqual([{ id: 57, value: 50, base: 49, lock: 2, cap: 1000 }]);
  });

  it.each([0, 1, 2, 3, 0xDF, 0xFF])('matches snapshot and single-change indices for type %i', (type) => {
    const skills = [{ id: 1, value: 1.5, cap: 120 }, { id: 58, value: 88.8, lock: 1 }];
    const rows = type > 3
      ? skills.flatMap((s) => decodeSkills(sendSkills({ skills: [s], type })).skills)
      : decodeSkills(sendSkills({ skills, type })).skills;
    expect(rows).toEqual([
      { id: 0, value: 15, base: 15, lock: 0, cap: type === 0 || type === 0xFF ? 1000 : 1200 },
      { id: 57, value: 888, base: 888, lock: 1, cap: 1000 },
    ]);
  });
});
