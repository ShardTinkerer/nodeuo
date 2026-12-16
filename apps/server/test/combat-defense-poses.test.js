import { describe, it, expect, vi } from 'vitest';
import { NodeUOFeature } from '@uo/nodeuo-protocol';
import { World } from '../src/world/world.js';
import { combat } from '../src/net/handlers.js';
import { hitChance, swingOutcome } from '../src/combat-formulas.js';

describe('Defensive combat cues', () => {
  it('only credits a shield or Evasion when removing it changes the same roll', () => {
    const shield = { _hasShield: true, skills: { 6: 100 } },
      evasion = { _evasionUntil: Date.now() + 10000 };
    expect(swingOutcome({}, shield, 0.12)).toBe('hit');
    expect(swingOutcome({}, shield, 0.3)).toBe('block');
    expect(swingOutcome({}, shield, 0.62)).toBe('miss');
    expect(swingOutcome({}, { _hasShield: true }, 0.81)).toBe('miss');
    expect(swingOutcome({}, evasion, 0.19)).toBe('dodge');
    expect(swingOutcome({}, evasion, 0.65)).toBe('miss');
    expect(swingOutcome({ _disarmedUntil: Date.now() + 10000 }, shield, 0.34)).toBe('miss');
    for (const defender of [
      {},
      shield,
      evasion,
      { ...shield, ...evasion },
      { effects: [{ name: 'evasion' }] },
    ]) {
      const chance = hitChance({}, defender);
      for (let i = 0; i < 100; i++)
        expect(swingOutcome({}, defender, i / 100) === 'hit').toBe(i / 100 < chance);
    }
  });
  it.each([
    ['block', 8],
    ['dodge', 20],
  ])('emits %s only to negotiated viewers and an ordinary 0x6E to classic clients', (kind, group) => {
    const world = new World();
    const create = (x) => world.createMobile({ name: 'Test', body: 400, x, y: 100, z: 0, map: 0, hp: 80 });
    const attacker = create(100),
      defender = create(101),
      viewer = create(102);
    defender.skills = { 6: 100 };
    if (kind === 'block') defender._hasShield = true;
    else defender._evasionUntil = Date.now() + 10000;
    const classic = [],
      modern = [];
    defender.client = { send: (b) => classic.push(b) };
    viewer.client = {
      nodeUONegotiated: true,
      nodeUOJsonTransport: true,
      nodeUOFeatures: new Map([[NodeUOFeature.SemanticAnimation, 1]]),
      supportsNodeUO(cap) {
        return this.nodeUOFeatures.has(cap);
      },
      sendNodeUOMessage(m) {
        modern.push(m);
        return true;
      },
      send: (b) => modern.push(b),
    };
    const random = vi.spyOn(Math, 'random').mockReturnValue(0.31);
    try {
      expect(combat.rollHit(world, attacker, defender)).toBe(false);
      expect(random).toHaveBeenCalledTimes(1);
      expect(classic).toHaveLength(1);
      expect(classic[0][0]).toBe(0x6e);
      expect((classic[0][5] << 8) | classic[0][6]).toBe(group);
      expect(modern).toHaveLength(1);
      expect(modern[0]).toMatchObject({
        feature: NodeUOFeature.SemanticAnimation,
        payload: { action: kind, serial: defender.serial },
      });
      random.mockReturnValue(0.91);
      expect(combat.rollHit(world, attacker, defender)).toBe(false);
      expect(classic).toHaveLength(1);
      expect(modern).toHaveLength(1);
    } finally {
      random.mockRestore();
    }
  });
});
