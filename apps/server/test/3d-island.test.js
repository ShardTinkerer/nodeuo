import { describe, it, expect, vi, afterEach } from 'vitest';
import { stations, islandSeat, enterIsland, stopIsland } from '../src/lab/bestiary-island.js';

function setup(...args) {
  vi.useFakeTimers();
  let mob = 0,
    item = 0x40000000;
  const messages = [];
  const state = { send: (p) => messages.push(p), sendSystemMessage: vi.fn() };
  state.mobile = { client: state, hp: 79, stam: 44 };
  const travel = (pos) => Object.assign(state.mobile, pos);
  const menu = vi.fn();
  const ctx = {
    laboratory: {},
    world: { serial: { allocMobile: () => ++mob, allocItem: () => ++item } },
    commands: { dispatch: vi.fn() },
    scriptRuntime: { api: { gumps: { send: menu } } },
  };
  enterIsland(ctx, state, args, travel);
  return { state, ctx, menu, travel, ops: (op) => messages.filter((p) => p[0] === op) };
}
afterEach(() => vi.useRealTimers());
describe('Bestiary Island', () => {
  it('uses ten disjoint districts, classic packets and no world entities', () => {
    const seen = new Set();
    for (const [index, [id, , ,]] of stations.entries()) {
      seen.add(JSON.stringify(islandSeat(index)));
      const { state, ops } = setup(id);
      const n = id === 'crowd' ? 30 : stations[index][2].length;
      expect(ops(0x78)).toHaveLength(n);
      expect(ops(0x11)).toHaveLength(n);
      expect(ops(0xf3).length).toBeGreaterThan(30);
      const equipment = stations[index][2].reduce((total, entry) => total + (entry[2]?.length ?? 0), 0);
      const total = ops(0xf3).length + n + equipment;
      stopIsland(state);
      expect(ops(0x1d)).toHaveLength(total);
      expect(state.mobile).toMatchObject({ hp: 79, stam: 44 });
      expect(vi.getTimerCount()).toBe(0);
    }
    expect(seen.size).toBe(10);
  });
  it('limits the crowd and ignores stale gump replies, other entities and other viewers', () => {
    const { state, ctx, menu, travel, ops } = setup('crowd', '100');
    expect(ops(0x78)).toHaveLength(100);
    expect(state._island.use(101)).toBe(false);
    expect(state._island.use(4)).toBe(true);
    const answer = menu.mock.calls[0][2];
    answer({ buttonId: 12 });
    expect(ops(0x6e)).toHaveLength(1);
    expect(() => enterIsland(ctx, state, ['crowd', '9000'], travel)).toThrow(/100/);
    expect(() => enterIsland(ctx, state, ['marsh'], travel)).toThrow(/ferry/);
    vi.advanceTimersByTime(920);
    enterIsland(ctx, state, ['marsh'], travel);
    answer({ buttonId: 1 });
    answer({ buttonId: 13 });
    expect(ctx.commands.dispatch).not.toHaveBeenCalled();
    expect(ops(0x6e)).toHaveLength(1);
    state.mobile.x += 11;
    vi.advanceTimersByTime(500);
    expect(state._island).toBeUndefined();
    expect(vi.getTimerCount()).toBe(0);
  });
  it('ends a visit on disconnect without sending more packets', () => {
    const { state, ops } = setup();
    state._closed = true;
    vi.advanceTimersByTime(501);
    expect(ops(0x1d)).toHaveLength(0);
    expect(vi.getTimerCount()).toBe(0);
  });
});
