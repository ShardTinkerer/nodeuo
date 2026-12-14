import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AccountDB } from '../src/net/accounts.js';
import { bindAccountCharacter, createAccountCharacter, getAccountCharacters,
  normalizeAccountCharacters, resolveAccountCharacter } from '../src/net/account-characters.js';
import { deleteAccountCharacter, isCharacterMutationPending } from '../src/net/character-deletion.js';
import { World } from '../src/world/world.js';
import { createWorldMutationJournal } from '../src/world/mutation-journal.js';
import { loadWorldSync, serializeItem, serializeMobile, serializeWorldMeta } from '../src/world/persistence.js';
import { loadAccountsSync, loadWorldSnapshotSync, openWorldDatabase, writeWorldBatchSync } from '../src/world/sqlite-store.js';

const directories = [];
const journals = [];
afterEach(async () => {
  vi.restoreAllMocks();
  for (const journal of journals.splice(0)) await journal.closeAsync();
  for (const directory of directories.splice(0)) fs.rmSync(directory, { recursive: true, force: true });
});

function fixture({ durable = true, slots = 7 } = {}) {
  const world = new World();
  let accounts;
  let account;
  let saveDir;
  if (durable) {
    saveDir = fs.mkdtempSync(path.join(os.tmpdir(), 'uo-character-storage-'));
    directories.push(saveDir);
    accounts = new AccountDB(saveDir);
    account = accounts.createAccount('alice', 'test-password');
  } else {
    account = { username: 'alice', characters: [], characterRosterVersion: 1, characterRosterReconciled: true };
    accounts = { accounts: new Map([['alice', account]]), saveSync: vi.fn() };
  }
  const state = { account, accountName: 'alice', ctx: { world, accounts, saveDir,
    config: { characterSlots: slots }, connections: new Set() } };
  const create = (slot, name = `Hero ${slot}`) => createAccountCharacter(state, slot, () => {
    const mobile = world.createMobile({ name, body: 400, hp: 80, x: 100, y: 200, map: 1 });
    mobile.isPlayer = true;
    mobile.accountName = 'alice';
    const backpack = world.createItem({ itemId: 0xe75, parent: mobile.serial, layer: 21 });
    const bank = world.createItem({ itemId: 0x9ab, parent: mobile.serial, layer: 29 });
    const bag = world.createItem({ itemId: 0xe76, parent: backpack.serial });
    world.createItem({ itemId: 0xeed, amount: 123, parent: bag.serial });
    world.createItem({ itemId: 0xeed, amount: 456, parent: bank.serial });
    return mobile;
  });
  return { world, accounts, account, state, saveDir, create };
}

function restored(saveDir) {
  const accounts = new AccountDB(saveDir);
  accounts.load();
  const world = new World();
  expect(loadWorldSync(world, saveDir)).toBe(true);
  return { world, account: accounts.accounts.get('alice'), accounts };
}

function attachJournal(world, saveDir) {
  const journal = createWorldMutationJournal(saveDir, { flushIntervalMs: 60_000,
    serializeMobile, serializeItem, serializeMeta: serializeWorldMeta });
  journal.attach(world);
  journals.push(journal);
  return journal;
}

describe('durable account character slots', () => {
  it('migrates a legacy binding once, retaining sparse slots and duplicate protection', () => {
    const account = { username: 'alice', mobileSerial: 1, characters: [null, null, { name: 'Second', mobileSerial: 2 }] };
    normalizeAccountCharacters(account);
    expect(account.characters.map((entry) => entry?.mobileSerial ?? null)).toEqual([1, null, 2]);
    account.mobileSerial = 2;
    normalizeAccountCharacters(account);
    expect(account.characters.map((entry) => entry?.mobileSerial ?? null)).toEqual([1, null, 2]);
  });

  it('round-trips two initialized avatars and deep inventory immediately without an autosave', () => {
    const { create, saveDir } = fixture();
    const first = create(0, 'Alice One');
    const second = create(4, 'Alice Two');
    const loaded = restored(saveDir);
    const state = { account: loaded.account, accountName: 'alice', ctx: { accounts: loaded.accounts } };
    const roster = getAccountCharacters(loaded.world, state);
    expect(roster.map((mobile) => mobile?.serial ?? null)).toEqual([first.serial, null, null, null, second.serial]);
    expect(roster.map((mobile) => mobile?.name ?? null)).toEqual(['Alice One', null, null, null, 'Alice Two']);
    expect(loaded.world.items.size).toBe(10);
    expect(loaded.world.serial.nextMobile).toBeGreaterThan(second.serial);
  });

  it('preserves every existing slot after the configured limit is reduced', () => {
    const { create, state, world } = fixture({ durable: false });
    const first = create(0);
    const last = create(6);
    state.ctx.config.characterSlots = 1;
    expect(getAccountCharacters(world, state)[0]).toBe(first);
    expect(resolveAccountCharacter(world, state, 6)).toBe(last);
    expect(() => create(1)).toThrow(/limit/);
    expect(state.account.characters[6].mobileSerial).toBe(last.serial);
  });

  it('rejects foreign ownership even when the avatar name matches the account', () => {
    const { world, state, account } = fixture({ durable: false });
    const foreign = world.createMobile({ body: 400, name: 'alice' });
    foreign.isPlayer = true;
    foreign.accountName = 'bob';
    account.characters = [{ mobileSerial: foreign.serial, name: 'alice' }];
    expect(resolveAccountCharacter(world, state, 0)).toBeNull();
    expect(() => bindAccountCharacter(state, foreign, 0)).toThrow(/another account/);
    expect(foreign.accountName).toBe('bob');
  });

  it('rolls back selection metadata when the account writer fails', () => {
    const { create, account, state } = fixture({ durable: false });
    create(0);
    const selected = create(3);
    bindAccountCharacter(state, getAccountCharacters(state.ctx.world, state)[0], 0);
    const previous = structuredClone(account);
    state.ctx.accounts.saveSync.mockImplementation(() => { throw new Error('disk unavailable'); });
    expect(() => bindAccountCharacter(state, selected, 3)).toThrow('disk unavailable');
    expect(account).toEqual(previous);
  });

  it('does not rewrite account storage for an unchanged reconnect selection', () => {
    const { create, state, account } = fixture({ durable: false });
    const mobile = create(0);
    state.ctx.accounts.saveSync.mockClear();
    const before = structuredClone(account);
    bindAccountCharacter(state, mobile, 0);
    bindAccountCharacter(state, mobile, 0);
    expect(state.ctx.accounts.saveSync).not.toHaveBeenCalled();
    expect(account).toEqual(before);
  });

  it.each(['missing-entity', 'foreign-owner', 'not-player'])(
    'quarantines a %s binding and permits creation into the repaired slot without touching another entity', (reason) => {
      const { create, state, account, accounts, world, saveDir } = fixture();
      let rejected;
      if (reason !== 'missing-entity') {
        rejected = world.createMobile({ name: 'Unrelated avatar', body: 400 });
        if (reason === 'foreign-owner') {
          rejected.isPlayer = true;
          rejected.accountName = 'bob';
        } else rejected.kind = 'banker';
      }
      const serial = rejected?.serial ?? 4321;
      const original = { mobileSerial: serial, name: 'Old binding', legacyBinding: true,
        note: 'Preserve operator recovery evidence' };
      account.characters = [original];
      account.mobileSerial = serial;
      accounts.saveSync();
      expect(getAccountCharacters(world, state)).toEqual([null]);
      expect(account.characters[0]).toBeNull();
      expect(account.mobileSerial).toBeUndefined();
      expect(account.characterBindingRepairs).toEqual([expect.objectContaining({ slot: 0,
        mobileSerial: serial, reason, record: original })]);
      expect(loadAccountsSync(saveDir)[0].characterBindingRepairs[0].record.note).toBe(original.note);
      if (rejected) {
        expect(world.mobiles.get(rejected.serial)).toBe(rejected);
        expect(rejected.accountName).toBe(reason === 'foreign-owner' ? 'bob' : undefined);
        expect(rejected.isPlayer).toBe(reason === 'foreign-owner' ? true : undefined);
      }
      const created = create(0);
      expect(created.serial).toBeGreaterThan(serial);
      expect(account.characters[0].mobileSerial).toBe(created.serial);
      expect(loadAccountsSync(saveDir)[0].characters[0].mobileSerial).toBe(created.serial);
    });

  it('keeps quarantine history bounded and does not append the same repaired binding on each lookup', () => {
    const { state, world, account } = fixture({ durable: false });
    account.characterBindingRepairs = Array.from({ length: 40 }, (_, index) => ({ slot: 0, mobileSerial: index + 1 }));
    account.characters = [{ mobileSerial: 1234, name: 'Missing hero', extra: 'x'.repeat(10_000) }];
    getAccountCharacters(world, state);
    expect(account.characterBindingRepairs.length).toBe(32);
    expect(account.characterBindingRepairs.at(-1).record.truncated).toBe(true);
    expect(account.characterBindingRepairs.at(-1).record.originalJson.length).toBe(4096);
    getAccountCharacters(world, state);
    expect(account.characterBindingRepairs.length).toBe(32);
  });

  it('does not quarantine bindings when no world catalogue is available', () => {
    const { state, account } = fixture({ durable: false });
    account.characters = [{ mobileSerial: 1234, name: 'Waiting for world load' }];
    state.ctx.accounts.saveSync.mockClear();
    expect(getAccountCharacters(undefined, state)).toEqual([]);
    expect(account.characters[0].mobileSerial).toBe(1234);
    expect(account.characterBindingRepairs).toBeUndefined();
    expect(state.ctx.accounts.saveSync).not.toHaveBeenCalled();
  });

  it('uses authoritative world ownership when another account has a stale claim on the same serial', () => {
    const { state, create, world, account } = fixture({ durable: false });
    const mobile = create(0);
    const bob = { username: 'bob', characters: [{ mobileSerial: mobile.serial }],
      mobileSerial: mobile.serial, characterRosterVersion: 1, characterRosterReconciled: true };
    state.ctx.accounts.accounts.set('bob', bob);
    expect(resolveAccountCharacter(world, state, 0)).toBe(mobile);
    expect(bindAccountCharacter(state, mobile, 0)).toBe(mobile);
    const bobState = { account: bob, accountName: 'bob', ctx: state.ctx };
    expect(getAccountCharacters(world, bobState)).toEqual([null]);
    expect(bob.characterBindingRepairs[0].reason).toBe('foreign-owner');
    expect(account.characters[0].mobileSerial).toBe(mobile.serial);
    expect(mobile.accountName).toBe('alice');
  });

  it('can recover an explicit legacy player binding across restart before a new world checkpoint', () => {
    const { account, accounts, world, saveDir } = fixture();
    const mobile = world.createMobile({ name: 'Legacy player', body: 400 });
    account.mobileSerial = mobile.serial;
    delete account.characters;
    delete account.characterRosterVersion;
    delete account.characterRosterReconciled;
    accounts.saveSync();
    writeWorldBatchSync(saveDir, { rows: [{ kind: 'mobile', data: serializeMobile(mobile) }] });
    const first = restored(saveDir);
    const state = { account: first.account, accountName: 'alice', ctx: { accounts: first.accounts, world: first.world } };
    expect(getAccountCharacters(first.world, state)[0].name).toBe('Legacy player');
    expect(first.account.characters[0].legacyBinding).toBe(true);
    // Account repair is durable immediately; old world ownership markers have
    // intentionally not yet been flushed through the mutation journal.
    const second = restored(saveDir);
    const nextState = { account: second.account, accountName: 'alice', ctx: { accounts: second.accounts, world: second.world } };
    expect(getAccountCharacters(second.world, nextState)[0].name).toBe('Legacy player');
    expect(second.account.characterBindingRepairs).toBeUndefined();
  });

  it('rolls back a failed creation transaction without leaving an avatar, item or roster binding', () => {
    const { create, saveDir, world, account } = fixture();
    const first = create(0);
    const beforeItems = new Set(world.items.keys());
    const db = openWorldDatabase(saveDir);
    db.exec("CREATE TRIGGER reject_character_roster BEFORE UPDATE ON accounts BEGIN SELECT RAISE(ABORT, 'injected roster failure'); END");
    db.close();
    expect(() => create(2)).toThrow(/injected roster failure/);
    expect([...world.mobiles.keys()]).toEqual([first.serial]);
    expect(new Set(world.items.keys())).toEqual(beforeItems);
    expect(account.characters.length).toBe(1);
    const snapshot = loadWorldSnapshotSync(saveDir).snapshot;
    expect(snapshot.mobiles.map((mobile) => mobile.serial)).toEqual([first.serial]);
    expect(snapshot.items.length).toBe(5);
    expect(loadAccountsSync(saveDir)[0].characters.length).toBe(1);
  });

  it('does not instantiate or publish a queued avatar until older journal writes have finished', async () => {
    const { state, world, saveDir, create, account } = fixture();
    const journal = attachJournal(world, saveDir);
    let release;
    const blocked = journal.runExclusive(() => new Promise((resolve) => { release = resolve; }));
    await Promise.resolve();
    const creation = create(2);
    expect(isCharacterMutationPending(account)).toBe(true);
    expect(world.mobiles.size).toBe(0);
    expect(() => create(1)).toThrow(/in progress/);
    expect(await deleteAccountCharacter(state, 0)).toEqual({ ok: false, reason: 'in-use' });
    account.accessLevel = 'GM';
    release();
    await blocked;
    const mobile = await creation;
    expect(isCharacterMutationPending(account)).toBe(false);
    expect(account.characters[2].mobileSerial).toBe(mobile.serial);
    expect(loadAccountsSync(saveDir)[0].accessLevel).toBe('GM');
    expect(loadWorldSnapshotSync(saveDir).snapshot.mobiles[0].serial).toBe(mobile.serial);
  });
});

describe('offline character deletion', () => {
  it('keeps order escrow and unclaimed commission balances attached to the original character', async () => {
    const { create, state, world } = fixture({ durable: false });
    const author = create(0);
    world._commissions = { version: 1, orders: [{ author: author.serial, reward: 100 }] };
    expect(await deleteAccountCharacter(state, 0)).toMatchObject({ ok: false, reason: 'restricted' });
    world._commissions.orders.length = 0;
    author.commissionBook = { credit: 100 };
    expect(await deleteAccountCharacter(state, 0)).toMatchObject({ ok: false, reason: 'restricted' });
    author.commissionBook.credit = 0;
    expect(await deleteAccountCharacter(state, 0)).toMatchObject({ ok: true });
  });

  it('atomically clears one stable slot and its complete inventory without compacting or affecting other characters', async () => {
    const { create, world, saveDir, state, account } = fixture();
    const first = create(0);
    const second = create(4);
    world._childrenByParent.clear(); // Exercise legacy/unindexed inventory recovery.
    expect(await deleteAccountCharacter(state, 0)).toMatchObject({ ok: true, removedItems: 5 });
    expect(account.characters[0]).toBeNull();
    expect(account.characters[4].mobileSerial).toBe(second.serial);
    expect(world.mobiles.has(first.serial)).toBe(false);
    expect(world.mobiles.has(second.serial)).toBe(true);
    expect(world.items.size).toBe(5);
    const loaded = restored(saveDir);
    expect([...loaded.world.mobiles.keys()]).toEqual([second.serial]);
    expect(loaded.world.items.size).toBe(5);
    expect(loaded.account.characters[0]).toBeNull();
    expect(loaded.account.characters[4].mobileSerial).toBe(second.serial);
  });

  it('preserves serial high-water marks after deleting the final avatar, even with no world_meta row', async () => {
    const { create, saveDir, state } = fixture();
    const mobile = create(0);
    const highestItem = Math.max(...state.ctx.world.items.keys());
    expect((await deleteAccountCharacter(state, 0)).ok).toBe(true);
    const loaded = restored(saveDir);
    expect(loaded.world.mobiles.size).toBe(0);
    expect(loaded.world.items.size).toBe(0);
    expect(loaded.world.serial.allocMobile()).toBeGreaterThan(mobile.serial);
    expect(loaded.world.serial.allocItem()).toBeGreaterThan(highestItem);
    // An older asynchronous metadata snapshot cannot reduce the high-water marks.
    writeWorldBatchSync(saveDir, { meta: { serials: { nextMobile: 1, nextItem: 0x40000000 } } });
    expect(loadWorldSnapshotSync(saveDir).snapshot.serials.nextMobile).toBeGreaterThan(mobile.serial);
  });

  it('leaves the avatar, account and durable gear untouched after an injected SQLite delete failure', async () => {
    const { create, saveDir, world, state, account } = fixture();
    const mobile = create(1);
    const db = openWorldDatabase(saveDir);
    db.exec("CREATE TRIGGER reject_character_delete BEFORE DELETE ON entities BEGIN SELECT RAISE(ABORT, 'injected deletion failure'); END");
    db.close();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(await deleteAccountCharacter(state, 1)).toEqual({ ok: false, reason: 'save-failed' });
    expect(world.mobiles.has(mobile.serial)).toBe(true);
    expect(world.items.size).toBe(5);
    expect(account.characters[1].mobileSerial).toBe(mobile.serial);
    expect(loadWorldSnapshotSync(saveDir).snapshot.items.length).toBe(5);
    expect(loadAccountsSync(saveDir)[0].characters[1].mobileSerial).toBe(mobile.serial);
  });

  it('orders deletion after a pending entity write and never lets later flushes resurrect the character', async () => {
    const { create, saveDir, world, state } = fixture();
    const mobile = create(0);
    const journal = attachJournal(world, saveDir);
    mobile.hp = 12;
    journal.queue(mobile.serial, 0xffffffff, 'mobile');
    const pendingWrite = journal.flushAllAsync();
    const deletion = deleteAccountCharacter(state, 0);
    expect(isCharacterMutationPending(state.account)).toBe(true);
    await pendingWrite;
    expect((await deletion).ok).toBe(true);
    await journal.flushAllAsync();
    const snapshot = loadWorldSnapshotSync(saveDir).snapshot;
    expect(snapshot.mobiles).toEqual([]);
    expect(snapshot.items).toEqual([]);
    expect(loadAccountsSync(saveDir)[0].characters[0]).toBeNull();
  });

  it.each([
    ['house', (world, mobile) => { world._houseRegistry = { houses: new Map([[1, { ownerSerial: mobile.serial }]]) }; }],
    ['pet', (world, mobile) => { world.createMobile({ name: 'Pet' }).controlMaster = mobile.serial; }],
    ['stable', (_world, mobile) => { mobile._stable = [{ name: 'Pet' }]; }],
    ['boat', (world, mobile) => { world.createItem({ itemId: 1 }).boat = { ownerSerial: mobile.serial }; }],
    ['auction', (world, mobile) => { world._auctionHouse = { lots: new Map([[1,
      { status: 'open', consignerSerial: mobile.serial }]]) }; }],
  ])('refuses deletion with a dependent %s before any mutation', async (_name, setup) => {
    const { create, world, state, account } = fixture({ durable: false });
    const mobile = create(0);
    setup(world, mobile);
    expect(await deleteAccountCharacter(state, 0)).toMatchObject({ ok: false, reason: 'restricted' });
    expect(account.characters[0].mobileSerial).toBe(mobile.serial);
    expect(world.mobiles.has(mobile.serial)).toBe(true);
  });

  it('does not block deletion for settled auction history with every item and payout delivered', async () => {
    const { create, world, state } = fixture({ durable: false });
    const mobile = create(0);
    world._auctionHouse = { lots: new Map([[1, { status: 'sold', consignerSerial: mobile.serial,
      currentBidder: 999, itemDelivered: true, payoutDelivered: true,
      pendingRefunds: [{ bidder: mobile.serial, delivered: true }] }]]) };
    expect((await deleteAccountCharacter(state, 0)).ok).toBe(true);
  });

  it.each(['active', 'recruiting'])('refuses deletion while the avatar participates in an %s activity', async (status) => {
    const { create, world, state } = fixture({ durable: false });
    const mobile = create(0);
    world._gameSystemRuntime = { instances: new Map([['activity', { status,
      participants: new Map([[mobile.serial, { serial: mobile.serial, accountKey: 'alice' }]]) }]]) };
    expect(await deleteAccountCharacter(state, 0)).toMatchObject({ ok: false, reason: 'restricted' });
    expect(world.mobiles.has(mobile.serial)).toBe(true);
  });

  it('honors persisted activity participants before a runtime registry is attached', async () => {
    const { create, world, state } = fixture({ durable: false });
    const mobile = create(0);
    world._persistedGameSystems = { instances: [{ status: 'active', participants: [{ serial: mobile.serial }] }] };
    expect(await deleteAccountCharacter(state, 0)).toMatchObject({ ok: false, reason: 'restricted' });
  });

  it.each(['completed', 'failed', 'cancelled'])('permits deletion while retaining %s activity history', async (status) => {
    const { create, world, state } = fixture({ durable: false });
    const mobile = create(0);
    const activity = { status, participants: new Map([[mobile.serial, { serial: mobile.serial }]]) };
    world._gameSystemRuntime = { instances: new Map([['activity', activity]]) };
    expect((await deleteAccountCharacter(state, 0)).ok).toBe(true);
    expect(activity.participants.has(mobile.serial)).toBe(true);
  });
});
