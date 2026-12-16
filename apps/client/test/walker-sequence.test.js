import { describe, expect, it } from 'vitest';
import { Walker } from '../src/managers/walker.js';
import { buildMovementReq } from '../src/net/outgoing.js';

describe('Classic UO movement sequence', () => {
  it('starts on zero, wraps onto one and preserves the boundary on a cancelled local step', () => {
    const walker = new Walker();
    let now = 1000;
    for (let i = 0; i <= 257; i++) {
      const expected = i > 255 ? i - 255 : i;
      if ([0, 1, 255, 256].includes(i)) {
        const unsent = walker.reserve(false, false, now);
        expect(unsent.sequence).toBe(expected);
        walker.releaseToTurn(unsent);
        now += 421;
      }
      const step = walker.reserve(false, i === 0, now);
      expect(buildMovementReq(2, step.sequence, step.fastWalkKey)[2]).toBe(expected);
      walker.onAck(step.sequence);
      now += 421;
    }
  });

  it('waits for the authoritative resync and sends zero again after a rejection', () => {
    const walker = new Walker();
    const turn = walker.reserve(false, true, 1000);
    expect(turn.sequence).toBe(0);
    walker.onAck(0);
    const step = walker.reserve(false, false, 1100);
    expect(step.sequence).toBe(1);
    walker.onRej({ sequence: 1, x: 8, y: 1, z: 0, direction: 2 });
    expect(walker.reserve(false, true, 1910)).toBeNull();
    walker.clearResync();
    expect(walker.reserve(false, true, 2000).sequence).toBe(0);
    walker.onAck(0);
    expect(walker.reserve(false, false, 2100).sequence).toBe(1);
    walker.reset();
    expect(walker.reserve(false, true, 3000).sequence).toBe(0);
  });
});
