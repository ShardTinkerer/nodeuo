// Real packet handlers, account bindings and SQLite snapshots. Only the
// transport and the AI scheduler are replaced with recording doubles.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as protocol from '@uo/protocol';
import { World } from '../src/world/world.js';
import { createItem } from '../src/world/items.js';
import { createWorldQueryApi } from '../src/world/query-api.js';
import { createWorldOpsApi } from '../src/world/ops-api.js';
import { createWorldMutationJournal } from '../src/world/mutation-journal.js';
import { openWorldDatabase } from '../src/world/sqlite-store.js';
import { loadWorldSync, saveWorldSync, serializeMobile, serializeItem, serializeWorldMeta } from '../src/world/persistence.js';
import { createScriptGameApi } from '../src/script-game-api.js';
import { AccountDB } from '../src/net/accounts.js';
import { createAccountCharacter, resolveAccountCharacter } from '../src/net/account-characters.js';
import { deleteAccountCharacter } from '../src/net/character-deletion.js';
import { NetState, Stage } from '../src/net/net-state.js';
import { buildHandlers, trade } from '../src/net/handlers.js';
import { trainPet } from '../src/systems/pets/pet-training.js';
import { stable } from '../src/systems/pets/pet-stable.js';
import registerStable from '../../scripts/src/commands/economy/stable.js';

const directories = [];
const sessions = [];
const journals = [];
afterEach(() => {
  for (const journal of journals.splice(0)) journal.close();
  for (const state of sessions.splice(0)) state._onClose();
  for (const dir of directories.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

function fixture(dir) {
  const restoring = !!dir;
  if (!dir) directories.push(dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nodeuo-recovery-')));
  const world = new World();
  const accounts = new AccountDB(dir);
  const handlers = { ...buildHandlers(), trade };
  const ai = { attach: vi.fn(), detach: vi.fn() };
  const systems = { petStable: { stable } };
  const ctx = { world, accounts, handlers, saveDir: dir, ai, systems, connections: new Set(),
    config: { logPackets: false, huffmanOutgoing: false } };
  const game = createScriptGameApi({ world, query: createWorldQueryApi(world), ops: createWorldOpsApi(world), protocol });
  const commands = new Map();
  registerStable({ world, game, protocol, ai, systems, commands: { register: c => commands.set(c.name, c) } });
  if (restoring) {
    accounts.load();
    expect(loadWorldSync(world, dir)).toBe(true);
  }
  function login(username) {
    const account = restoring ? accounts.accounts.get(username) : accounts.createAccount(username, 'test-password');
    const ws = Object.assign(new EventEmitter(), { readyState: 1, send: vi.fn(), close: vi.fn(), bufferedAmount: 0 });
    const state = new NetState(ws, { ...ctx, id: sessions.length + 1 });
    sessions.push(state);
    Object.assign(state, { account, accountName: username, stage: Stage.InWorld });
    const mobile = restoring ? resolveAccountCharacter(world, state, 0) : createAccountCharacter(state, 0, () => {
      const player = world.createMobile({ body: 400, name: username, map: 1, x: 100, y: 100, z: 0, hp: 100 });
      createItem(world, { itemId: 0x0E75, parent: player.serial, layer: 21, gumpId: 0x003C });
      return player;
    });
    expect(mobile?.accountName).toBe(username);
    mobile.client = state;
    state.mobile = mobile;
    world.markMobileOnline(mobile);
    ctx.connections.add(state);
    const pack = game.inventory.findBackpack(mobile);
    const run = (...args) => commands.get('stable').run({ sender: mobile, state, args });
    return { mobile, state, pack, run, disconnect: () => ws.emit('close') };
  }
  function incremental() {
    const journal = createWorldMutationJournal(dir, { enabled: true, flushIntervalMs: 120_000,
      serializeMobile, serializeItem, serializeMeta: serializeWorldMeta });
    journal.attach(world);
    journals.push(journal);
    return () => journal.flushSync(Infinity, { includeMeta: true });
  }
  return { dir, world, game, handlers, login, incremental, save: () => saveWorldSync(world, dir) };
}

function addPet(env, player, bonded) {
  const pet = env.game.mobile.create({ name: 'Rex', kind: 'wolf', body: 0xE1, hue: 12, x: 100, y: 101, z: 0, map: 1,
    hp: 75, hpMax: 80, skills: { 3: 50, 44: 85 }, controlMaster: player.serial, controlled: true,
    bonded, tameSince: 1600000000000, petLevel: 5, petXp: 8000, loyalty: 92, controlSlots: 2, _followerCost: 2 });
  expect(trainPet(pet, 'extra-damage').ok).toBe(true);
  expect(trainPet(pet, 'magic-resist').ok).toBe(true);
  expect(trainPet(pet, bonded ? 'extra-armor' : 'fast-attacks').ok).toBe(true);
  player.followers = 2;
  player.followersMax = 5;
  env.world._pets.add(pet.serial);
  return pet;
}

describe('boarding across a world restart', () => {
  it.each(['store', 'logout'])('keeps training and control slots after %s, claim on another facet and a second save', mode => {
    const env = fixture();
    const owner = env.login('ranger');
    const gold = createItem(env.world, { itemId: 0x0EED, amount: 100, parent: owner.pack.serial });
    const pet = addPet(env, owner.mobile, mode === 'store');
    env.save();
    const flush = env.incremental();
    if (mode === 'logout') owner.disconnect();
    else owner.run('store');
    expect(env.world.mobiles.has(pet.serial)).toBe(false);
    expect(owner.mobile.followers).toBe(0);
    flush();
    const restored = fixture(env.dir);
    const returning = restored.login('ranger');
    const saveAgain = mode === 'store' ? restored.save : restored.incremental();
    expect(returning.mobile.stabled).toHaveLength(1);
    expect(returning.mobile.followers).toBe(0);
    returning.mobile.map = 0;
    returning.run('claim', '0');
    expect(returning.mobile.stabled).toHaveLength(0);
    expect(returning.mobile.followers).toBe(2);
    const [claimed] = [...restored.world.mobiles.values()].filter(m => m.controlMaster === returning.mobile.serial);
    const expected = { name: 'Rex', kind: 'wolf', map: 0, hp: 75, hpMax: 80, skills: { 3: 50, 44: 85 },
      controlMaster: owner.mobile.serial, controlled: true, bonded: mode === 'store', tameSince: 1600000000000,
      controlSlots: 2, _followerCost: 2, petLevel: 5, petXp: 8000,
      petTrainingAbilities: ['extra-damage', 'magic-resist', mode === 'store' ? 'extra-armor' : 'fast-attacks'],
      _petBonusDamage: 5, loyalty: 92, resists: { fire: 10, cold: 10, poison: 10, energy: 10 },
      ...(mode === 'store' ? { armor: 10 } : { attackInterval: 1600 }) };
    expect(claimed).toMatchObject(expected);
    expect(restored.world._pets.has(claimed.serial)).toBe(true);
    expect(restored.world.items.get(gold.serial).amount).toBe(mode === 'store' ? 40 : 70);
    saveAgain();
    const final = fixture(env.dir);
    expect(final.login('ranger').mobile.followers).toBe(2);
    expect(final.world.mobiles.size).toBe(2);
    expect(final.world.mobiles.get(claimed.serial)).toMatchObject(expected);
    expect(final.world._pets.has(claimed.serial)).toBe(true);
  });

  it('does not destroy carried cargo during automatic boarding on logout', () => {
    const env = fixture();
    const owner = env.login('ranger');
    const pet = addPet(env, owner.mobile, false);
    const pack = createItem(env.world, { itemId: 0x0E75, parent: pet.serial, layer: 21 });
    const fruit = createItem(env.world, { itemId: 0x09D0, parent: pack.serial, amount: 3 });
    owner.disconnect();
    env.save();
    const restored = fixture(env.dir);
    expect(restored.world.mobiles.get(pet.serial)?.controlMaster).toBe(owner.mobile.serial);
    expect(restored.game.inventory.isInPack(fruit.serial, pet.serial)).toBe(true);
  });

  it('keeps the durable boarding record protected when deleting a character after restart', async () => {
    const env = fixture();
    const owner = env.login('ranger');
    addPet(env, owner.mobile, false);
    owner.disconnect();
    env.save();
    const restored = fixture(env.dir);
    const returning = restored.login('ranger');
    returning.disconnect();
    const selection = { ctx: returning.state.ctx, account: returning.state.account, accountName: 'ranger' };
    expect(await deleteAccountCharacter(selection, 0)).toMatchObject({ ok: false, reason: 'restricted' });
    expect(restored.world.mobiles.get(owner.mobile.serial).stabled).toHaveLength(1);
  });

  it('rejects expired slots without claiming the next pet or taking the fee', () => {
    const env = fixture();
    const owner = env.login('ranger');
    const gold = createItem(env.world, { itemId: 0x0EED, amount: 100, parent: owner.pack.serial });
    owner.mobile.stabled = [
      { name: 'Expired', stabledAt: Date.now() - 31 * 86_400_000 },
      { name: 'Still boarded', stabledAt: Date.now() },
    ];
    owner.run('claim', '0');
    expect(owner.mobile.stabled.map(p => p.name)).toEqual(['Still boarded']);
    expect(gold.amount).toBe(100);
    expect(env.world.mobiles.size).toBe(1);
  });

  it('does not consume gold, pets or slots on a failed payment or follower check', () => {
    const env = fixture();
    const owner = env.login('ranger');
    const gold = createItem(env.world, { itemId: 0x0EED, amount: 20, parent: owner.pack.serial });
    const pet = addPet(env, owner.mobile, true);
    owner.run('store');
    expect(env.world.items.get(gold.serial)?.amount).toBe(20);
    expect(env.world.mobiles.has(pet.serial)).toBe(true);
    gold.amount = 50;
    owner.run('store');
    owner.run('pickall');
    expect(env.world.items.get(gold.serial)?.amount).toBe(20);
    expect(owner.mobile.stabled).toHaveLength(1);
    gold.amount = 99;
    owner.mobile.followers = 4;
    owner.run('claim', '0');
    expect(owner.mobile.stabled).toHaveLength(1);
    expect(gold.amount).toBe(99);
    owner.mobile.followers = 0;
    owner.run('pickall');
    expect(owner.mobile.followers).toBe(2);
    expect(gold.amount).toBe(69);
  });
});

function offer(handlers, side, item, container) {
  const pickup = new protocol.PacketWriter(7);
  pickup.writeU8(0x07); pickup.writeU32(item.serial); pickup.writeU16(item.amount);
  handlers[0x07](side.state, pickup.bytes());
  expect(side.state.heldItem?.serial).toBe(item.serial);
  const drop = new protocol.PacketWriter(15);
  drop.writeU8(0x08); drop.writeU32(item.serial);
  drop.writeU16(24); drop.writeU16(30); drop.writeI8(0); drop.writeU8(0); drop.writeU32(container);
  handlers[0x08](side.state, drop.bytes());
  expect(item.parent).toBe(container);
}

describe('durable two-account trade', () => {
  it.each(['disconnect', 'checkpoint', 'incremental', 'complete'])('restores both inventories after %s', mode => {
    const env = fixture();
    const alice = env.login('alice');
    const bob = env.login('bob');
    const bag = createItem(env.world, { itemId: 0x0E76, parent: alice.pack.serial, movable: true, gumpId: 0x003C });
    const fruit = createItem(env.world, { itemId: 0x09D0, parent: bag.serial, amount: 3 });
    const gold = createItem(env.world, { itemId: 0x0EED, parent: bob.pack.serial, movable: true, amount: 42 });
    env.save();
    const save = mode === 'incremental' ? env.incremental() : env.save;
    const session = trade.open(alice.state, bob.state);
    offer(env.handlers, alice, bag, session.containerA);
    offer(env.handlers, bob, gold, session.containerB);
    env.handlers[0x6F](alice.state, protocol.tradeCheck({ containerSerial: session.containerA, first: true }));
    expect(session.acceptedA).toBe(true);
    expect(session.acceptedB).toBe(false);
    if (mode === 'disconnect') alice.disconnect();
    if (mode === 'complete') {
      env.handlers[0x6F](bob.state, protocol.tradeCheck({ containerSerial: session.containerB, first: true }));
    }
    save();
    const db = openWorldDatabase(env.dir);
    try {
      expect(db.prepare('SELECT COUNT(*) AS n FROM entities WHERE player_owned = 0').get().n).toBe(0);
    } finally { db.close(); }
    if (mode === 'checkpoint' || mode === 'incremental') {
      // Snapshotting a live trade must leave its virtual containers alone.
      expect(session.active).toBe(true);
      expect(bag.parent).toBe(session.containerA);
      expect(gold.parent).toBe(session.containerB);
    } else {
      expect(session.active).toBe(false);
      expect(trade._byContainer.has(session.containerA)).toBe(false);
      expect(trade._byContainer.has(session.containerB)).toBe(false);
    }
    const restored = fixture(env.dir);
    const a = restored.login('alice');
    const b = restored.login('bob');
    expect([a.mobile.serial, b.mobile.serial]).toEqual([alice.mobile.serial, bob.mobile.serial]);
    const [bagOwner, goldOwner] = mode === 'complete' ? [b, a] : [a, b];
    expect(restored.world.items.size).toBe(5);
    expect(restored.world.items.get(bag.serial)?.parent).toBe(bagOwner.pack.serial);
    expect(restored.world.items.get(fruit.serial)).toMatchObject({ amount: 3, parent: bag.serial });
    expect(restored.world.items.get(gold.serial)).toMatchObject({ amount: 42, parent: goldOwner.pack.serial });
    expect(restored.game.inventory.isInPack(fruit.serial, bagOwner.mobile)).toBe(true);
    expect(restored.game.inventory.isInPack(fruit.serial, goldOwner.mobile)).toBe(false);
    expect(a.state.openContainers.size + b.state.openContainers.size).toBe(0);
  });
});
