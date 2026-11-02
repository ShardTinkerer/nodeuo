import { describe, expect, it, vi } from 'vitest';
import { parseEnhancedCreateCharacter } from '../src/net/handlers/character-creation.js';
import { buildHandlers } from '../src/net/handlers.js';
import { Stage } from '../src/net/net-state.js';
import { World } from '../src/world/world.js';

function packet(slot = 3) {
  const bytes = new Uint8Array(146);
  const view = new DataView(bytes.buffer);
  bytes[0] = 0x8D; view.setUint16(1, bytes.length);
  view.setUint32(3, 0xedededed); view.setUint32(7, slot);
  bytes.set(Buffer.from('Enhanced Hero'), 11);
  bytes[71] = 0; bytes[72] = 2; bytes[73] = 1; bytes[74] = 3;
  bytes[75] = 45; bytes[76] = 35; bytes[77] = 10;
  view.setUint16(78, 1758);
  bytes.set([1, 30, 5, 30, 57, 30, 2, 0], 88);
  view.setUint16(122, 0x123); view.setUint16(124, 0x4261);
  view.setUint16(132, 0x456);
  view.setUint16(142, 0x789); view.setUint16(144, 0x42AD);
  return bytes;
}

describe('Enhanced Client character creation wire layout', () => {
  it('decodes the independent slot, race/gender, skills and equipment offsets', () => {
    expect(parseEnhancedCreateCharacter(packet())).toEqual({
      name: 'Enhanced Hero', characterSlot: 3, profession: 0, cityIndex: 2,
      sex: 1, race: 2, str: 45, dex: 35, int: 10, skinHue: 1758,
      skills: { 2: 30, 6: 30, 58: 30 }, shirtHue: 0x456, pantsHue: 0x456,
      hair: { itemId: 0x4261, hue: 0x123 }, beard: { itemId: 0x42AD, hue: 0x789 },
    });
  });

  it('rejects a truncated EC packet rather than falling back to a different creation format', () => {
    expect(() => parseEnhancedCreateCharacter(packet().subarray(0, 145))).toThrow(/truncated/);
  });

  it('creates the requested slot through the same ownership and persistence gates', async () => {
    const world = new World();
    const account = { username: 'alice' };
    const state = { stage: Stage.CharList, account, accountName: 'alice',
      clientVersion: { major: 7, minor: 0, revision: 99, patch: 0 },
      ctx: { world, config: { characterSlots: 5 }, accounts: { saveSync: vi.fn() } },
      send: vi.fn(), sendItem: vi.fn(), close: vi.fn() };
    const handlers = buildHandlers();
    await handlers[0x8D](state, packet());
    expect(state.stage).toBe(Stage.InWorld);
    expect(account.characters.slice(0, 3)).toEqual([null, null, null]);
    expect(account.characters[3].mobileSerial).toBe(state.mobile.serial);
    expect(state.mobile.body).toBe(0x29B);
    expect(state.mobile.name).toBe('Enhanced Hero');
    expect([state.mobile.x, state.mobile.y]).toEqual([1825, 2728]);
    expect(state.close).not.toHaveBeenCalled();
    const count = world.mobiles.size;
    state.stage = Stage.CharList;
    await handlers[0x8D](state, packet());
    expect(state.close).not.toHaveBeenCalled();
    expect([...state.send.mock.calls.at(-2)[0]]).toEqual([0x53, 2]);
    expect(world.mobiles.size).toBe(count);
  });

  it('does not create an EC character before an authenticated character-selection session', () => {
    const world = new World();
    const state = { stage: Stage.GameLogin, ctx: { world }, send: vi.fn() };
    buildHandlers()[0x8D](state, packet());
    expect(world.mobiles.size).toBe(0);
    expect(state.send).not.toHaveBeenCalled();
  });
});
