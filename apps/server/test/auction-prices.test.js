import { describe, expect, it, vi } from 'vitest';
import * as auction from '../src/systems/economy/auction-house.js';
import registerAuction from '../../scripts/src/commands/economy/auction.js';

describe('auction price history', () => {
  it('uses completed sales and reports median through standard speech', () => {
    const world = { _auctionHouse: { nextLotId: 5, lots: new Map([
      [1, { id: 1, status: 'sold', item: { name: 'Iron Sword' }, currentBid: 100, soldAt: 1 }],
      [2, { id: 2, status: 'sold', item: { name: 'Iron Sword' }, currentBid: 300, soldAt: 2 }],
      [3, { id: 3, status: 'sold', item: { name: 'Iron Sword' }, currentBid: 500, soldAt: 3 }],
      [4, { id: 4, status: 'open', item: { name: 'Iron Sword' }, startingBid: 99_999 }],
    ]) } };
    expect(auction.priceHistory(world, 'iron sword')).toMatchObject({
      count: 3, median: 300, min: 100, max: 500,
    });
    let prices;
    registerAuction({ world, systems: { auctionHouse: auction },
      commands: { register: (command) => { if (command.name === 'prices') prices = command; },
        unregister: vi.fn() } });
    const lines = [];
    prices.run({ state: { sendSystemMessage: (line) => lines.push(line) } }, ['Iron', 'Sword']);
    expect(prices.access).toBe('Player');
    expect(lines[0]).toMatch(/median 300gp/);
    expect(lines.join(' ')).not.toContain('99999');
  });
});
