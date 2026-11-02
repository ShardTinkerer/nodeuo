import { describe, expect, it, vi } from 'vitest';
import { ClientFlags, PacketWriter } from '@uo/protocol';
import { AuthKeyRegistry } from '../src/net/auth.js';
import { buildHandlers } from '../src/net/handlers.js';
import { Stage } from '../src/net/net-state.js';
import { resolvePlayerMobile, selectedPlayerMobile } from '../src/net/handlers/player-character.js';
import { World } from '../src/world/world.js';

function fixture(withCharacter = true) {
  const world = new World();
  const account = { username: 'alice', accessLevel: 'Player' };
  const state = { id: 1, stage: Stage.CharList, accountName: 'alice', account,
    send: vi.fn(), close: vi.fn(), ctx: { world, config: { characterSlots: 1 }, accounts: { saveSync: vi.fn() } } };
  let mobile = null;
  if (withCharacter) {
    mobile = world.createMobile({ name: 'Persisted Hero', body: 400, x: 10, y: 20, map: 1 });
    mobile.isPlayer = true; mobile.accountName = 'alice';
    account.mobileSerial = mobile.serial;
  }
  return { world, account, state, mobile, handlers: buildHandlers() };
}

function playPacket(slot) {
  const bytes = new Uint8Array(73);
  bytes[0] = 0x5D;
  bytes.set(Buffer.from('Forged Display Name'), 5);
  new DataView(bytes.buffer).setUint32(65, slot);
  return bytes;
}

function createPacket(extended, slot = 0) {
  const bytes = new Uint8Array(extended ? 106 : 104);
  bytes[0] = extended ? 0xF8 : 0x00;
  bytes.set(Buffer.from('Replacement Hero'), 10);
  bytes[71] = 45; bytes[72] = 35; bytes[73] = 10;
  new DataView(bytes.buffer).setUint32(extended ? 94 : 92, slot);
  return bytes;
}

function deletePacket(slot) {
  const bytes = new Uint8Array(39);
  bytes[0] = 0x83;
  new DataView(bytes.buffer).setUint32(31, slot);
  return bytes;
}

describe('single durable character session', () => {
  it.each([false, true])('advertises one real slot and the persisted name (existing=%s)', (existing) => {
    const { state, account, mobile, handlers } = fixture(existing);
    state.stage = Stage.LoginSeed;
    state.clientVersion = { major: 7, minor: 0, revision: 99, patch: 0 };
    const registry = new AuthKeyRegistry();
    state.ctx.authKeys = registry;
    state.ctx.accounts.accounts = new Map([['alice', account]]);
    const writer = new PacketWriter(65);
    writer.writeU8(0x91); writer.writeU32(registry.issue('alice'));
    writer.writeAsciiFixed('alice', 30); writer.writeAsciiFixed('', 30);
    handlers[0x91](state, writer.bytes());
    expect(state.close).not.toHaveBeenCalled();
    const featureMask = Buffer.from(state.send.mock.calls[0][0]).readUInt32BE(1);
    expect(featureMask & (ClientFlags.SixthChar | ClientFlags.SeventhChar)).toBe(0);
    const list = Buffer.from(state.send.mock.calls[1][0]);
    expect(list[3]).toBe(5);
    expect(list.toString('ascii', 4, 34).replace(/\0+$/, '')).toBe(mobile?.name ?? '');
    expect(list.readUInt32BE(list.length - 6)).toBe(0x1BC);
    expect(list.subarray(64, 4 + 5 * 60).every((byte) => byte === 0)).toBe(true);
    const cityOffset = 4 + 5 * 60 + 1;
    expect(list[cityOffset - 1]).toBe(9);
    expect(list.toString('ascii', cityOffset + 1, cityOffset + 10)).toBe('New Haven');
    expect(list.readUInt32BE(cityOffset + 65)).toBe(3667);
    expect(list.readUInt32BE(cityOffset + 69)).toBe(2625);
    expect(list.readUInt32BE(cityOffset + 77)).toBe(1);
  });

  it.each([1, 6, 0xffffffff])('rejects play slot %s without mutating the character', (slot) => {
    const { state, account, mobile, world, handlers } = fixture();
    handlers[0x5D](state, playPacket(slot));
    expect(state.close).toHaveBeenCalledOnce();
    expect(world.mobiles.size).toBe(1);
    expect(account.mobileSerial).toBe(mobile.serial);
    expect(mobile.name).toBe('Persisted Hero');
  });

  it('selects the owned persisted character regardless of a forged display name', () => {
    const { state, mobile } = fixture();
    expect(selectedPlayerMobile(state, playPacket(0))).toBe(mobile);
    expect(mobile.name).toBe('Persisted Hero');
  });

  it('rejects play for an empty account instead of silently creating a character', () => {
    const { state, world, handlers } = fixture(false);
    handlers[0x5D](state, playPacket(0));
    expect(state.close).toHaveBeenCalledOnce();
    expect(world.mobiles.size).toBe(0);
  });

  it.each([false, true])('rejects a repeated create request (extended=%s)', (extended) => {
    const { state, account, world, mobile, handlers } = fixture();
    handlers[extended ? 0xF8 : 0x00](state, createPacket(extended));
    expect(state.close).not.toHaveBeenCalled();
    expect([...state.send.mock.calls[0][0]]).toEqual([0x53, 2]);
    expect(world.mobiles.size).toBe(1);
    expect(account.mobileSerial).toBe(mobile.serial);
    expect(mobile.name).toBe('Persisted Hero');
  });

  it.each([false, true])('rejects creation outside slot zero (extended=%s)', (extended) => {
    const { state, world, handlers } = fixture(false);
    handlers[extended ? 0xF8 : 0x00](state, createPacket(extended, 2));
    expect(state.close).not.toHaveBeenCalled();
    expect([...state.send.mock.calls[0][0]]).toEqual([0x53, 2]);
    expect(world.mobiles.size).toBe(0);
  });

  it('deletes the offline character and refreshes the authoritative roster', async () => {
    const { state, world, mobile, handlers } = fixture();
    await handlers[0x83](state, deletePacket(0));
    const roster = Buffer.from(state.send.mock.calls[0][0]);
    expect(roster[0]).toBe(0x86);
    expect(roster.toString('ascii', 4, 34).replace(/\0+$/, '')).toBe('');
    expect(world.mobiles.has(mobile.serial)).toBe(false);
    expect(state.close).not.toHaveBeenCalled();
  });

  it('rejects deleting a nonexistent slot with the canonical missing-character reason', async () => {
    const { state, handlers } = fixture();
    await handlers[0x83](state, deletePacket(1));
    expect([...state.send.mock.calls[0][0]]).toEqual([0x85, 1]);
  });

  it('does not adopt another account\'s character whose display name matches the login', () => {
    const { state, world } = fixture(false);
    const other = world.createMobile({ name: 'alice', body: 400 });
    other.isPlayer = true; other.accountName = 'other-account';
    expect(resolvePlayerMobile(world, state)).toBeNull();
    expect(other.accountName).toBe('other-account');
  });

  it('matches account ownership case-insensitively and refuses simultaneous play', () => {
    const { state, mobile } = fixture();
    state.accountName = 'ALICE';
    expect(resolvePlayerMobile(state.ctx.world, state)).toBe(mobile);
    mobile.client = { _closed: false };
    expect(selectedPlayerMobile(state, playPacket(0))).toBe(false);
    expect(state.close).not.toHaveBeenCalled();
    expect([...state.send.mock.calls[0][0]]).toEqual([0x53, 5]);
  });
});
