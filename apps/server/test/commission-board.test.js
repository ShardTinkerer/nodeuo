import { afterEach, describe, expect, it, vi } from 'vitest';
import { World } from '../src/world/world.js';
import { GuildRegistry } from '../src/guild.js';
import { snapshotWorld, restoreWorld } from '../src/world/persistence.js';
import { createItem, childrenOf } from '../src/world/items.js';
import { gumps } from '../src/net/handlers.js';
import * as commissions from '../src/systems/economy/commissions.js';
import * as crafting from '../src/systems/crafting/index.js';
import registerBoard from '../../scripts/src/commands/economy/commission.js';
import registerTinkering from '../../scripts/src/crafting/tinkering.js';

const NOW = 1735210000000;
const day = 86400_000;
const place = { x: 2895, y: 676, z: 0, map: 1 };
const start = { action: 'publish', title: 'The Keeper’s Promise', reward: 100 };
const mark = { action: 'mark', clue: 'Ring the bell.' };
const claim = { action: 'claim' };
const join = { action: 'join', id: 1 };
const finish = { action: 'visit', step: 0, id: 1 };
const disposers = [];
afterEach(() => {
  for (const fn of disposers.splice(0)) fn();
  vi.restoreAllMocks();
});

function fixture() {
  const world = new World();
  const profile = name => {
    const actor = world.createMobile({ ...place, name });
    Object.assign(actor, { accountName: name.toLowerCase(), isPlayer: true, hp: 100, str: 100 });
    const pack = createItem(world, { itemId: 0x0E75, parent: actor.serial, layer: 21, gumpId: 0x3C });
    return { actor, pack };
  };
  const author = profile('Annette');
  const first = profile('Violet');
  const rival = profile('Jade');
  createItem(world, { itemId: 0x0EED, amount: 40, parent: author.pack.serial });
  createItem(world, { itemId: 0x0EED, amount: 80, parent: author.pack.serial });
  const act = (who, data, now = NOW) => commissions.commissionAction(world, who.actor, data, now);
  const gold = pack => [...childrenOf(world, pack.serial)].filter(item => item.itemId === 0x0EED)
    .reduce((n, item) => n + item.amount, 0);
  return { world, author, first, rival, act, gold };
}

describe('player commission board', () => {
  it('records a multi-stop expedition and settles just once across competitors and a restart', () => {
    const { world, author, first, rival, act, gold } = fixture();
    expect(act(author, mark).ok).toBe(true);
    expect(act(author, mark).ok).toBe(false);
    author.actor.x += 15;
    expect(act(author, { ...mark, clue: 'Meet our guide.' }).ok).toBe(true);
    expect(act(author, start).ok).toBe(true);
    expect(gold(author.pack)).toBe(20);
    expect(act(author, join).ok).toBe(false);
    expect(act(first, join).ok).toBe(true);
    expect(act(rival, join).ok).toBe(true);
    expect(act(author, { action: 'cancel', id: 1 }).ok).toBe(false);
    expect(act(first, finish).ok).toBe(true);
    expect(act(first, finish).ok).toBe(false);
    expect(act(rival, finish).ok).toBe(true);
    expect(act(first, { ...finish, step: 1 }).ok).toBe(false);
    const copy = new World();
    restoreWorld(copy, JSON.parse(JSON.stringify(snapshotWorld(world))));
    const winner = copy.mobiles.get(first.actor.serial);
    const runner = copy.mobiles.get(rival.actor.serial);
    const sponsor = copy.mobiles.get(author.actor.serial);
    winner.x = runner.x = sponsor.x;
    const final = { ...finish, step: 1 };
    expect(commissions.commissionAction(copy, winner, final, NOW + 20).ok).toBe(true);
    expect(commissions.commissionAction(copy, runner, final, NOW + 20).ok).toBe(false);
    expect(commissions.commissionAction(copy, winner, final, NOW + 20).ok).toBe(false);
    const board = commissions.readBoard(copy, winner, NOW + 21);
    expect(board.profile).toMatchObject({ credit: 100, wins: 1 });
    expect(board.roll[0]).toMatchObject({ title: start.title, winner: 'Violet' });
    expect(board.profile.discoveries[0].clue).toBe('Meet our guide.');
    expect(commissions.commissionAction(copy, winner, { action: 'rate', id: 1, stars: 5 }, NOW + 22).ok).toBe(true);
    expect(commissions.commissionAction(copy, winner, { action: 'rate', id: 1, stars: 5 }, NOW + 22).ok).toBe(false);
    expect(sponsor.commissionBook).toMatchObject({ reviews: 1, stars: 5 });
    expect(commissions.commissionAction(copy, winner, claim, NOW + 23).ok).toBe(true);
    expect(commissions.commissionAction(copy, winner, claim, NOW + 23).ok).toBe(false);
    expect([...copy.items.values()].filter(item => item.itemId === 0x0EED)
      .reduce((n, item) => n + item.amount, 0)).toBe(120);
  });

  it('validates escrow and refunds expired orders once, even on a failed inventory notification', () => {
    const { world, author, first, act, gold } = fixture();
    act(author, mark);
    for (const reward of [121, -1, 0, 0.1, NaN, Infinity, '10']) {
      expect(act(author, { ...start, reward }).ok).toBe(false);
    }
    expect(gold(author.pack)).toBe(120);
    expect(act(author, start).ok).toBe(true);
    expect(act(first, join).ok).toBe(true);
    expect(act(first, finish, NOW + day).ok).toBe(false);
    commissions.expireOrders(world, NOW + day + 1);
    expect(author.actor.commissionBook.credit).toBe(100);
    author.actor.client = { send: () => { throw new Error('client disconnected'); } };
    expect(act(author, claim, NOW + day + 2).ok).toBe(true);
    expect(act(author, claim, NOW + day + 3).ok).toBe(false);
    expect(gold(author.pack)).toBe(120);
  });

  it('requires membership on each step, rejects an alt and keeps guild adventures private', () => {
    const { world, author, first, rival, act } = fixture();
    const registry = new GuildRegistry(world);
    registry.join(author.actor.serial, 'Dawn');
    registry.join(first.actor.serial, 'Dawn');
    act(author, mark);
    expect(act(author, { ...start, guildOnly: true }).ok).toBe(true);
    expect(commissions.readBoard(world, rival.actor, NOW).orders).toHaveLength(0);
    expect(act(rival, join).ok).toBe(false);
    first.actor.accountName = author.actor.accountName.toUpperCase();
    expect(act(first, join).ok).toBe(false);
    first.actor.accountName = 'violet';
    expect(act(first, join).ok).toBe(true);
    registry.leave(first.actor.serial);
    expect(act(first, finish).ok).toBe(false);
    registry.join(first.actor.serial, 'Dawn');
    expect(act(first, finish).ok).toBe(true);
    expect(commissions.readBoard(world, rival.actor, NOW).roll).toHaveLength(0);
  });

  it('hands over only the crafted object confirmed by its serial and makes no copy', () => {
    disposers.push(registerTinkering({ systems: { crafting } }));
    const { world, author, first, act } = fixture();
    act(author, mark);
    expect(act(author, { ...start, recipe: 36007 }).ok).toBe(true);
    expect(act(first, join).ok).toBe(true);
    const prism = createItem(world, {
      parent: first.pack.serial, itemId: 0x1F19, craftRecipeId: 36007,
      craftByName: 'Violet', crafterSerial: first.actor.serial, craftedAt: NOW + 1,
      accountBound: true,
    });
    const delivery = { ...finish, itemSerial: prism.serial };
    expect(act(first, delivery, NOW + 2).ok).toBe(false);
    prism.accountBound = false;
    expect(act(first, { ...delivery, itemSerial: 5 }, NOW + 3).ok).toBe(false);
    expect(prism.parent).toBe(first.pack.serial);
    expect(commissions.readBoard(world, first.actor, NOW + 4).orders[0].candidate).toBe(prism.serial);
    expect(act(first, delivery, NOW + 4).ok).toBe(true);
    expect(prism.parent).toBe(author.pack.serial);
    expect([...childrenOf(world, first.pack.serial)]).toHaveLength(0);
    expect([...childrenOf(world, author.pack.serial)].filter(item => item.itemId === 0x1F19)).toEqual([prism]);
    expect(first.actor.commissionBook.credit).toBe(100);
  });

  it('drives the route authoring flow through a classic gump, including safe plain-text clues', () => {
    const { world, author, gold } = fixture();
    let command, current;
    const state = { mobile: author.actor, ctx: {}, send: vi.fn(), sendSystemMessage: vi.fn() };
    author.actor.client = state;
    const api = {
      world, systems: { commissions },
      commands: { register: c => { command = c; }, unregister: vi.fn() },
      gumps: { send: (_, spec, callback) => {
        current = { spec, callback };
        gumps.send(state, spec);
      } },
    };
    disposers.push(registerBoard(api));
    command.run({ state, args: ['draft'] });
    expect(command.access).toBe('Player');
    expect(current.spec.gumpId).toBe(0x57415946);
    expect(state.send.mock.calls[0][0][0]).toBe(0xb0);
    const textEntries = [{ entryId: 1, text: 'Meet {button} <strong>here' },
      { entryId: 2, text: 'A new beginning' }, { entryId: 3, text: '90' }];
    current.callback({ buttonId: 1, textEntries });
    expect(author.actor.commissionBook.draft[0].clue).toBe('Meet button stronghere');
    current.callback({ buttonId: 4, textEntries });
    expect(gold(author.pack)).toBe(30);
    expect(world._commissions.orders[0].reward).toBe(90);
  });
});
