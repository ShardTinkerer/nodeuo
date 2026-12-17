import { EventEmitter } from 'node:events';
import { describe, expect, it, vi } from 'vitest';
import { ClientFlags, CharacterListFlags } from '@uo/protocol';
import { getAccountCharacters } from '../src/net/account-characters.js';
import { buildHandlers } from '../src/net/handlers.js';
import { characterPresentation } from '../src/net/handlers/player-character.js';
import { NetState, Stage } from '../src/net/net-state.js';
import { World } from '../src/world/world.js';

function fixture(limit = 5) {
  const world = new World();
  const account = { username: 'alice', accessLevel: 'Player' };
  const handlers = buildHandlers();
  const ctx = { world, handlers, config: { characterSlots: limit, huffmanOutgoing: false },
    accounts: { accounts: new Map([['alice', account]]), saveSync: vi.fn() } };
  const connect = () => {
    const state = { id: 1, stage: Stage.CharList, accountName: 'alice', account, ctx,
      clientVersion: { major: 7, minor: 0, revision: 99, patch: 0 }, send: vi.fn(),
      sendItem: vi.fn(), sendSystemMessage: vi.fn() };
    state.close = vi.fn(() => { state._closed = true; });
    return state;
  };
  const logout = (state) => {
    if (state.mobile) { world.markMobileOffline(state.mobile); state.mobile.client = null; }
    state._closed = true;
  };
  return { world, account, ctx, handlers, connect, logout };
}

function createPacket(slot, name = 'Test Hero', extended = false) {
  const packet = new Uint8Array(extended ? 106 : 104);
  packet[0] = extended ? 0xF8 : 0x00;
  packet.set(Buffer.from(name), 10);
  packet[71] = 45; packet[72] = 35; packet[73] = 10;
  new DataView(packet.buffer).setUint32(extended ? 94 : 92, slot);
  return packet;
}

function playPacket(slot) {
  const packet = new Uint8Array(73);
  packet[0] = 0x5D;
  packet.set(Buffer.from('Forged Display Name'), 5);
  new DataView(packet.buffer).setUint32(65, slot);
  return packet;
}

function deletePacket(slot) {
  const packet = new Uint8Array(39);
  packet[0] = 0x83;
  new DataView(packet.buffer).setUint32(31, slot);
  return packet;
}

function deferredJournal(world) {
  let release;
  world.mutationJournal = { runExclusive: (execute) => new Promise((resolve, reject) => {
    release = () => { try { resolve(execute()); } catch (error) { reject(error); } };
  }) };
  return () => release();
}

describe('configured character account lifecycle', () => {
  it.each([1, 2, 3, 4, 5, 6, 7])('creates and keeps exactly %s distinct characters', async (limit) => {
    const f = fixture(limit);
    for (let slot = 0; slot < limit; slot++) {
      const state = f.connect();
      const packet = createPacket(slot, `Hero ${String.fromCharCode(65 + slot)}`, slot % 2 === 1);
      await f.handlers[packet[0]](state, packet);
      expect(state.stage).toBe(Stage.InWorld);
      expect(state.mobile.name).toBe(`Hero ${String.fromCharCode(65 + slot)}`);
      expect(state.account.characters[slot].mobileSerial).toBe(state.mobile.serial);
      f.logout(state);
    }
    const roster = getAccountCharacters(f.world, f.connect());
    expect(new Set(roster.map((mobile) => mobile.serial)).size).toBe(limit);
    const rejected = f.connect();
    f.handlers[0x00](rejected, createPacket(limit));
    if (limit === 7) expect(rejected.close).toHaveBeenCalledOnce();
    else {
      expect(rejected.close).not.toHaveBeenCalled();
      expect([...rejected.send.mock.calls[0][0]]).toEqual([0x53, 2]);
    }
    expect(f.world.mobiles.size).toBe(limit);
  });

  it('keeps sparse slot identities and selects the actual requested avatar', async () => {
    const f = fixture();
    const fourth = f.connect();
    await f.handlers[0xF8](fourth, createPacket(4, 'Last Hero', true));
    const last = fourth.mobile;
    f.logout(fourth);
    const first = f.connect();
    await f.handlers[0x00](first, createPacket(0, 'First Hero'));
    const original = first.mobile;
    f.logout(first);
    expect(f.account.characters.slice(1, 4)).toEqual([null, null, null]);
    const returning = f.connect();
    f.handlers[0x5D](returning, playPacket(4));
    expect(returning.mobile).toBe(last);
    expect(f.account.mobileSerial).toBe(last.serial);
    expect(f.world.mobiles.get(original.serial).name).toBe('First Hero');
  });

  it('keeps old occupied high slots accessible after lowering the creation limit', async () => {
    const f = fixture(7);
    for (const slot of [5, 6]) {
      const state = f.connect();
      await f.handlers[0x00](state, createPacket(slot));
      f.logout(state);
    }
    f.ctx.config.characterSlots = 2;
    const state = f.connect();
    const presentation = characterPresentation(state);
    expect(presentation.slots).toBe(7);
    expect(presentation.characters[6]).toBeTruthy();
    f.handlers[0x5D](state, playPacket(6));
    expect(state.mobile.serial).toBe(f.account.characters[6].mobileSerial);
    f.logout(state);
    const create = f.connect();
    f.handlers[0x00](create, createPacket(0));
    expect(create.close).not.toHaveBeenCalled();
    expect([...create.send.mock.calls[0][0]]).toEqual([0x53, 2]);
    expect(f.account.characters[5]).toBeTruthy();
    expect(f.account.characters[6]).toBeTruthy();
  });

  it.each([
    [null, 'tcp', 5],
    [{ major: 4, minor: 0, revision: 0, patch: 0 }, 'tcp', 5],
    [{ major: 6, minor: 0, revision: 14, patch: 2 }, 'tcp', 6],
    [{ major: 7, minor: 0, revision: 99, patch: 0 }, 'tcp', 7],
  ])('advertises only the capacity of client %s', (version, transportKind, slots) => {
    const state = fixture(7).connect();
    state.clientVersion = version; state.transportKind = transportKind;
    const presentation = characterPresentation(state);
    expect(presentation.slots).toBe(slots);
    expect(!!(presentation.features & ClientFlags.SixthChar)).toBe(slots >= 6);
    expect(!!(presentation.features & ClientFlags.SeventhChar)).toBe(slots >= 7);
    expect(!!(presentation.flags & CharacterListFlags.SixthCharSlot)).toBe(slots >= 6);
    expect(!!(presentation.flags & CharacterListFlags.SeventhChar)).toBe(slots >= 7);
  });

  it('does not hide a sole surviving high-slot character with the single-character flag', async () => {
    const f = fixture(7);
    const original = f.connect();
    await f.handlers[0x00](original, createPacket(6));
    f.logout(original);
    f.ctx.config.characterSlots = 1;
    const state = f.connect();
    const presentation = characterPresentation(state);
    expect(presentation.slots).toBe(7);
    expect(presentation.flags & CharacterListFlags.SingleChar).toBe(0);
    expect(presentation.flags & CharacterListFlags.SeventhChar).toBeTruthy();
    expect(presentation.characters[6]).toBe(original.mobile);
    f.handlers[0x5D](state, playPacket(6));
    expect(state.mobile).toBe(original.mobile);
  });

  it('prevents simultaneous play or creation using another avatar on the same account', async () => {
    const f = fixture();
    const first = f.connect();
    await f.handlers[0x00](first, createPacket(0));
    const other = f.connect();
    f.handlers[0x00](other, createPacket(1));
    expect(other.close).not.toHaveBeenCalled();
    expect([...other.send.mock.calls[0][0]]).toEqual([0x53, 5]);
    expect(f.world.mobiles.size).toBe(1);
  });

  it('deletes only the requested offline slot and its personal inventory', async () => {
    const f = fixture();
    const one = f.connect(); await f.handlers[0x00](one, createPacket(0)); f.logout(one);
    const two = f.connect(); await f.handlers[0x00](two, createPacket(2)); f.logout(two);
    const secondInventory = [...f.world.items.keys()].filter((serial) => {
      let item = f.world.items.get(serial);
      while (item?.parent && f.world.items.has(item.parent)) item = f.world.items.get(item.parent);
      return item?.parent === two.mobile.serial;
    });
    const state = f.connect();
    await f.handlers[0x83](state, deletePacket(0));
    expect(state.send.mock.calls.map(([packet]) => packet[0])).toEqual([0x86]);
    expect(f.account.characters[0]).toBeNull();
    expect(f.account.characters[2].mobileSerial).toBe(two.mobile.serial);
    expect(f.world.mobiles.has(one.mobile.serial)).toBe(false);
    expect(secondInventory.every((serial) => f.world.items.has(serial))).toBe(true);
    const roster = Buffer.from(state.send.mock.calls[0][0]);
    expect(roster.toString('ascii', 4, 34).replace(/\0+$/, '')).toBe('');
    expect(roster.toString('ascii', 124, 154).replace(/\0+$/, '')).toBe('Test Hero');
  });

  it('locks every session of the account before an asynchronous deletion waits', async () => {
    const f = fixture();
    const first = f.connect(); await f.handlers[0x00](first, createPacket(0)); f.logout(first);
    const second = f.connect(); await f.handlers[0x00](second, createPacket(1)); f.logout(second);
    const release = deferredJournal(f.world);
    const pending = f.handlers[0x83](f.connect(), deletePacket(0));
    const other = f.connect();
    f.handlers[0x5D](other, playPacket(1));
    expect(other.close).not.toHaveBeenCalled();
    expect([...other.send.mock.calls[0][0]]).toEqual([0x53, 5]);
    expect(second.mobile.client).toBeNull();
    release(); await pending;
    expect(f.world.mobiles.has(first.mobile.serial)).toBe(false);
    expect(f.world.mobiles.has(second.mobile.serial)).toBe(true);
  });

  it('constructs and publishes no pending avatar before the creation commit runs', async () => {
    const f = fixture();
    const release = deferredJournal(f.world);
    const state = f.connect();
    const pending = f.handlers[0x00](state, createPacket(2));
    expect(f.world.mobiles.size).toBe(0);
    expect(f.world.items.size).toBe(0);
    expect(state.send).not.toHaveBeenCalled();
    const other = f.connect();
    f.handlers[0x00](other, createPacket(0));
    expect(other.close).not.toHaveBeenCalled();
    expect([...other.send.mock.calls[0][0]]).toEqual([0x53, 5]);
    release(); await pending;
    expect(state.stage).toBe(Stage.InWorld);
    expect(state.mobile.serial).toBe(f.account.characters[2].mobileSerial);
    expect(state.send.mock.calls.some(([packet]) => packet[0] === 0x55)).toBe(true);
  });

  it('contains rejected asynchronous opcode handlers within the connection', async () => {
    const ws = new EventEmitter();
    ws.readyState = 1; ws.send = vi.fn(); ws.close = vi.fn(); ws.bufferedAmount = 0;
    const failure = new Error('async transaction failed');
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const state = new NetState(ws, { id: 1, config: {}, world: new World(),
        handlers: { 0x73: () => Promise.reject(failure) } });
      state.stage = Stage.InWorld;
      state._feed(Uint8Array.of(0x73, 1));
      await Promise.resolve(); await Promise.resolve();
      expect(log).toHaveBeenCalledWith('[net#%s] handler 0x%s threw:', state.id, '73', failure);
    } finally { log.mockRestore(); }
  });
});
