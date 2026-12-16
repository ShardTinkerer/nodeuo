import { afterEach, describe, expect, it, vi } from 'vitest';
import { legendsSeat, playLegends, stopLegends } from '../src/lab/legends.js';

const setup = () => {
  vi.useFakeTimers();
  const messages = [];
  const state = { send: (p) => messages.push(p), sendSystemMessage: vi.fn() };
  state.mobile = { ...legendsSeat, hp: 93, mana: 31, client: state };
  let id = 150;
  const world = { serial: { allocMobile: () => ++id } };
  playLegends(world, state);
  return { world, state, messages, ops: (opcode) => messages.filter((p) => p[0] === opcode) };
};
afterEach(() => vi.useRealTimers());
describe('Private GM Land rehearsal', () => {
  it('runs the complete show through ordinary packets and removes every projection', () => {
    const { state, ops } = setup();
    vi.advanceTimersByTime(27000);
    expect(ops(0x78)).toHaveLength(4);
    expect(ops(0xc0)).toHaveLength(3);
    expect(ops(0xa1)).toHaveLength(2);
    expect(ops(0x1d)).toHaveLength(4);
    expect(state.mobile).toMatchObject({ hp: 93, mana: 31 });
    expect(vi.getTimerCount()).toBe(0);
  });
  it('stops on departure, replacement, cancellation or disconnect', () => {
    const { world, state, ops } = setup();
    vi.advanceTimersByTime(2500);
    expect(ops(0x78)).toHaveLength(2);
    playLegends(world, state);
    expect(ops(0x1d)).toHaveLength(2);
    vi.advanceTimersByTime(2600);
    state.mobile.x += 7;
    vi.advanceTimersByTime(19000);
    expect(ops(0x1d)).toHaveLength(4);
    expect(ops(0xc0)).toHaveLength(0);
    state.mobile.x -= 7;
    playLegends(world, state);
    stopLegends(state);
    expect(vi.getTimerCount()).toBe(0);
    playLegends(world, state);
    state._closed = true;
    vi.advanceTimersByTime(27000);
    expect(ops(0x78)).toHaveLength(4);
    expect(vi.getTimerCount()).toBe(0);
  });
});
