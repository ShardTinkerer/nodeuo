import { describe, expect, it } from 'vitest';
import {
  advanceStage, loadChains, recordAction, recordKill, startChain,
  collectionCount,
} from '../../scripts/src/quests/chain-loader.js';

describe('quest chain objective settlement', () => {
  it('does not grant a tithe stage reward before a verified action is recorded', () => {
    loadChains();
    const player = {};
    expect(startChain(player, 'uzeraan-turmoil').ok).toBe(true);
    for (let i = 0; i < 8; i++) recordKill(player, 'skeleton');
    expect(advanceStage(player, 'uzeraan-turmoil')).toMatchObject({ ok: true, stage: 1 });
    expect(advanceStage(player, 'uzeraan-turmoil')).toMatchObject({ ok: false, reason: 'objectives' });
    expect(recordAction(player, 'tithe', 'global', 99)).toEqual([]);
    expect(advanceStage(player, 'uzeraan-turmoil').ok).toBe(false);
    expect(recordAction(player, 'tithe', 'global', 1)).toMatchObject([{ chainId: 'uzeraan-turmoil', stage: 1 }]);
    expect(advanceStage(player, 'uzeraan-turmoil')).toMatchObject({ ok: true, stage: 2 });
  });

  it('requires current backpack possession for a collect stage', () => {
    loadChains();
    const player = {};
    startChain(player, 'uzeraan-turmoil');
    for (let i = 0; i < 8; i++) recordKill(player, 'skeleton');
    advanceStage(player, 'uzeraan-turmoil');
    recordAction(player, 'tithe', 'global', 100);
    advanceStage(player, 'uzeraan-turmoil');
    expect(advanceStage(player, 'uzeraan-turmoil').ok).toBe(false);
    const items = [{ definitionId: 'scroll-blank', amount: 6 }, { name: 'scroll blank', amount: 4 }];
    expect(collectionCount(items, 'scroll-blank')).toBe(10);
    expect(advanceStage(player, 'uzeraan-turmoil', items)).toMatchObject({ ok: true, stage: 3 });
  });

  it('refuses to start content that cannot yet be completed', () => {
    loadChains();
    const player = {};
    expect(startChain(player, 'dark-tides')).toMatchObject({ ok: false,
      reason: 'content-unavailable', unavailable: ['cast'] });
    expect(player._chainQuests).toBeUndefined();
  });
});
