import { describe, it, expect, vi } from 'vitest';
import * as protocol from '@uo/protocol';
import { World } from '../src/world/world.js';
import { findMergeableStack, mergeStacks } from '../src/world/items.js';
import { createWorldOpsApi } from '../src/world/ops-api.js';
import { createWorldQueryApi } from '../src/world/query-api.js';
import { createScriptGameApi } from '../src/script-game-api.js';
import { buildHandlers } from '../src/net/handlers.js';
import { snapshotWorld, restoreWorld } from '../src/world/persistence.js';
import registerBanker from '../../scripts/src/npcs/vendors/banker.js';
import bank from '../../scripts/src/commands/economy/bank.js';
import checks from '../../scripts/src/commands/economy/checks.js';
import buildCheck from '../../scripts/src/items/scripts/consumables/bank-check.js';
import { bankGold, bankBox } from '../../scripts/src/_bank.js';
import { childrenOf } from '../../scripts/src/_inventory.js';

function setup(restored) {
  const world = new World();
  const ops = createWorldOpsApi(world),
    query = createWorldQueryApi(world);
  const pos = { x: 100, y: 100, z: 0, map: 1 };
  if (restored) restoreWorld(world, JSON.parse(JSON.stringify(snapshotWorld(restored))));
  const owner = restored
    ? [...world.mobiles.values()].find((m) => m.name === 'Alice')
    : world.createMobile({ ...pos, name: 'Alice' });
  owner.isPlayer = true;
  const tellers = [101, 102].map((x) => {
    const t = world.createMobile({ ...pos, x, name: 'Banker' });
    Object.assign(t, {
      kind: 'banker',
      aiBehavior: 'banker',
      _listensToSpeech: true,
      _speechKeywords: ['bank', 'withdraw', 'check', 'balance'],
    });
    return t;
  });
  const commands = new Map();
  let behavior;
  const ctx = { world, config: {}, commands: { dispatch: () => false }, events: { emit: vi.fn() } };
  const state = {
    stage: 'inWorld',
    ctx,
    mobile: owner,
    send: vi.fn(),
    sendSystemMessage: vi.fn(),
    account: { accessLevel: 'Player' },
    openContainers: new Set(),
  };
  owner.client = state;
  const game = createScriptGameApi({ world, query, ops, protocol });
  const api = {
    world,
    protocol,
    ctx,
    ops,
    query,
    game: { ...game, mobile: { ...game.mobile }, item: { ...game.item } },
    commands: { register: (entry) => commands.set(entry.name, entry) },
    ai: {
      registerBehavior: (b) => {
        behavior = b;
      },
    },
  };
  const create = (parent, itemId, data = {}) =>
    game.item.create({ ...pos, parent: parent.serial, itemId, ...data });
  const pack = restored
    ? game.inventory.findBackpack(owner)
    : create(owner, 0x0e75, { layer: 21, gumpId: 0x3c });
  const box = restored
    ? [...childrenOf(api, owner)].find((t) => t.layer === 29)
    : create(owner, 0x09ab, { layer: 29, gumpId: 0x4a });
  if (!restored) create(box, 0xeed, { amount: 1000 });
  registerBanker(api);
  bank(api);
  checks(api);
  const aiStates = tellers.map(() => behavior.initState());
  function speak(text) {
    const packet = new protocol.PacketWriter(text.length + 9);
    packet.writeU8(3);
    packet.writeU16(text.length + 9);
    packet.writeU8(0);
    packet.writeU16(946);
    packet.writeU16(3);
    packet.writeAsciiNull(text);
    buildHandlers()[3](state, packet.bytes());
    for (const [i, teller] of tellers.entries()) behavior.tick({ now: Date.now() }, teller, aiStates[i]);
  }
  function command(name, ...args) {
    commands.get(name).run({ state, args });
  }
  const use = (item) => buildCheck(api).onUse(world, item, owner);
  const getChecks = () => [...world.items.values()].filter((it) => it.script === 'bank-check');
  return { api, world, owner, state, box, pack, speak, command, use, getChecks, create };
}

describe('bank lifecycle', () => {
  it('reuses starter funds through speech, command, legacy duplicate boxes and a fresh server', () => {
    const first = setup();
    const duplicate = first.create(first.owner, 0x09ab, { layer: 29, gumpId: 0x3c });
    first.create(duplicate, 0xeed, { amount: 240 });
    const bag = first.create(duplicate, 0xe76, { gumpId: 0x3c });
    const keepsake = first.create(bag, 0x14f0, { name: 'Keepsake' });
    const { api, world, box, owner, state, command, speak } = setup(first.world);
    speak('balance');
    expect(state.sendSystemMessage).toHaveBeenCalledWith('Thy bank balance is 1240 gold.');
    expect([...childrenOf(api, owner)].filter((it) => it.layer === 29)).toHaveLength(1);
    expect(world.items.get(keepsake.serial).parent).toBe(bag.serial);
    expect(world.items.get(bag.serial).parent).toBe(box.serial);
    api.ctx.bankBoxes.clear();
    command('bank');
    expect(api.ctx.bankBoxes.get(owner.serial)).toBe(box.serial);
    expect(state.sendSystemMessage).toHaveBeenCalledWith('@@OPEN_BANKER_GUMP@@1240');
    expect(bankGold(api, box)).toBe(1240);
  });
  it('withdraws once when two bankers hear a request right after opening', () => {
    const { api, box, pack, speak, state } = setup();
    speak('bank');
    speak('withdraw 300');
    expect(bankGold(api, box)).toBe(700);
    expect(bankGold(api, pack)).toBe(300);
    expect(state.sendSystemMessage.mock.calls.filter(([msg]) => msg === 'Withdrawn 300 gold.')).toHaveLength(
      1,
    );
    expect(state.send.mock.calls.some(([packet]) => packet[0] === 0x25)).toBe(true);
    speak('withdraw 4294967396');
    expect(bankGold(api, box)).toBe(700);
  });
  it('rechecks banker proximity and criminal status for every gump request', () => {
    const { api, box, owner, command, create, getChecks, state } = setup();
    create(box, 0xeed, { amount: 6000 });
    command('bank');
    expect(state.openContainers.has(box.serial)).toBe(true);
    owner.x += 30;
    command('checks', '5000');
    expect(state.sendSystemMessage).toHaveBeenLastCalledWith('You must be near a banker to use the bank.');
    owner.x -= 30;
    owner.criminalUntil = Date.now() + 10000;
    command('checks', '5000');
    expect(getChecks()).toHaveLength(0);
    expect(bankGold(api, box)).toBe(7000);
  });
  it('keeps the entire source balance if a partial withdrawal or check allocation fails', () => {
    const { api, box, pack, speak, command, create, getChecks } = setup();
    create(box, 0xeed, { amount: 60000 });
    api.game.mobile.giveItem = vi
      .fn(api.game.mobile.giveItem)
      .mockImplementationOnce(api.game.mobile.giveItem)
      .mockReturnValueOnce(null);
    speak('withdraw 61000');
    expect(bankGold(api, box)).toBe(61000);
    expect(bankGold(api, pack)).toBe(0);
    api.game.item.create = () => null;
    speak('check 6000');
    command('bank');
    command('checks', '6000');
    expect(bankGold(api, box)).toBe(61000);
    expect(getChecks()).toHaveLength(0);
  });
  it('issues a check once, restores it, and redeems inside a bank sub-bag into classic-sized stacks', () => {
    const first = setup();
    for (let i = 0; i < 17; i++) first.create(first.box, 0xeed, { amount: 60000 });
    first.speak('check 1000000');
    expect(first.getChecks()).toHaveLength(1);
    expect(bankGold(first.api, first.box)).toBe(20970);
    const { api, create, box, pack, use, getChecks } = setup(first.world);
    const check = getChecks()[0];
    const bag = create(box, 0xe76, { gumpId: 0x3c });
    api.game.item.setParent(check, bag);
    use(check);
    use(check);
    expect(getChecks()).toHaveLength(0);
    expect(bankGold(api, box)).toBe(1_020_970);
    expect(bankGold(api, pack)).toBe(0);
    expect([...childrenOf(api, box)].every((t) => t.amount <= 60000)).toBe(true);
  });
  it('delivers portable checks only into the backpack of their holder and keeps them when full', () => {
    const { api, box, owner, pack, command, use, create, getChecks, world } = setup();
    create(box, 0xeed, { amount: 60000 });
    command('bank');
    command('checks', '61000');
    const check = getChecks()[0];
    expect(check.value).toBe(61000);
    const other = world.createMobile({ name: 'Other' });
    const foreign = create(other, 0xe75, { layer: 21, gumpId: 0x3c });
    api.game.item.setParent(check, foreign);
    use(check);
    expect(getChecks()).toHaveLength(1);
    api.game.item.setParent(check, pack);
    pack.capacity = 1;
    use(check);
    expect(getChecks()).toHaveLength(1);
    pack.capacity = 2;
    use(check);
    expect(getChecks()).toHaveLength(0);
    expect(bankGold(api, pack)).toBe(61000);
    expect(bankGold(api, box)).toBe(0);
    expect(bankBox(api, owner)).toBe(box);
  });
  it('keeps individual values when old checks share the same deed art', () => {
    const { create, pack, world, use, api } = setup();
    const a = create(pack, 0x14f0, { script: 'bank-check', value: 10000 });
    const b = create(pack, 0x14f0, { script: 'bank-check', value: 25000 });
    expect(findMergeableStack(world, pack.serial, b)).toBeNull();
    expect(mergeStacks(world, a, b)).toBeNull();
    use(a);
    use(b);
    expect(bankGold(api, pack)).toBe(35000);
  });
  it('counts an incoming bag and all nested items against the 125 bank slots', () => {
    const { create, api, box, state, owner, pack } = setup();
    for (let i = 0; i < 122; i++) create(box, 0x14f0);
    const bag = create(owner, 0xe76, { gumpId: 0x3c });
    create(bag, 0x14f0);
    create(bag, 0x14f0);
    state.heldItem = bag;
    state.openContainers.add(box.serial);
    const packet = new protocol.PacketWriter(14);
    packet.writeU8(8);
    packet.writeU32(bag.serial);
    packet.writeU16(50);
    packet.writeU16(50);
    packet.writeI8(0);
    packet.writeU8(0);
    packet.writeU32(box.serial);
    buildHandlers()[8](state, packet.bytes());
    expect(state.sendSystemMessage).toHaveBeenCalledWith('Your bank box is full (125 items max).');
    expect([...childrenOf(api, box)]).toHaveLength(123);
    expect(bag.parent).toBe(pack.serial);
  });
});
