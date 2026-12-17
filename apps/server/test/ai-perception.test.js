import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AIScheduler } from '../src/world/ai.js';
import { World } from '../src/world/world.js';
import { landProvider } from '../src/world/land-provider.js';
import { setSightGeometry, invalidateLosCache, setStaticHeightResolver } from '../src/world/los.js';
import { bindWorldGeometry } from '../src/world/live-geometry.js';
import { setRuntimeSolidAt, setRuntimeSurfaceAt } from '../src/world/movement.js';

const start = 1_800_000_000_000;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(start);
  vi.spyOn(landProvider, 'staticsAt').mockReturnValue([]);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  setStaticHeightResolver(null);
  setSightGeometry(null, null);
  setRuntimeSolidAt(null);
  setRuntimeSurfaceAt(null);
});

function setup() {
  const world = new World();
  world.enableOnlineMobileIndex();
  const onFocus = vi.fn();
  const ai = new AIScheduler(world, { onFocus, tickBudgetMs: 200 });
  const npc = (x = 100) => world.createMobile({ kind: 'wolf', x, y: 100, z: 0, map: 1 });
  const hunter = npc();
  const player = (x = 104, negotiated = true) => {
    const mob = world.createMobile({ x, y: 100, z: 0, map: 1 });
    mob.isPlayer = true;
    mob.client = { supportsNodeUO: (key) => negotiated && key === 'combat.telegraphs' };
    world.markMobileOnline(mob);
    return mob;
  };
  const pulse = (elapsed) => {
    vi.setSystemTime(start + elapsed);
    ai._tickAll();
  };
  return { world, ai, npc, hunter, player, pulse, onFocus };
}

describe('NPC perception and initial state', () => {
  it('fills only omitted script defaults on spawn, preserving live timer values and state identity', () => {
    const { ai, npc, hunter } = setup();
    ai.registerBehavior({
      name: 'archer',
      initState: () => ({ nextSwingAt: 0, fleeUntil: 0, targetSerial: 0, path: [], home: {} }),
      tick() {},
    });
    const supplied = { nextSwingAt: undefined, targetSerial: 10, home: null, kind: 'scout' };
    ai.attach(hunter, 'archer', supplied);
    expect(ai.bindings.get(hunter.serial).state).toBe(supplied);
    expect(supplied).toEqual({
      nextSwingAt: 0,
      fleeUntil: 0,
      targetSerial: 10,
      path: [],
      home: null,
      kind: 'scout',
    });
    const other = npc(101);
    const saved = Object.freeze({ nextSwingAt: 700 });
    ai.attach(other, 'archer', saved);
    const restored = ai.bindings.get(other.serial).state;
    expect(restored).toMatchObject({ nextSwingAt: 700, fleeUntil: 0 });
    expect(restored.path).not.toBe(supplied.path);
    expect(saved).toEqual({ nextSwingAt: 700 });
  });

  it.each([1 << 6, 1 << 13])('resolves map art flags %i and height through tiledata', (flags) => {
    const { ai, hunter, player } = setup();
    const victim = player();
    // These records have exactly the shape returned by LandProvider.staticsAt.
    landProvider.staticsAt.mockImplementation((facet, x, y) =>
      facet === 1 && x === 102 && y === 100 ? [{ tileId: 321, z: 0, hue: 0 }] : [],
    );
    const info = vi.fn((id) => (id === 321 ? { flags, height: 20 } : undefined));
    setSightGeometry(info, null);
    expect(ai.canSee(hunter, victim)).toBe(false);
    expect(info).toHaveBeenCalledWith(321);
    hunter.z = victim.z = 8;
    expect(ai.canSee(hunter, victim)).toBe(true);
    hunter.z = victim.z = 0;
    setSightGeometry(() => ({ flags: flags | (1 << 29), height: 20 }), null);
    expect(ai.canSee(hunter, victim)).toBe(true);
    setSightGeometry(() => ({ flags: flags | (1 << 17), height: 20 }), null);
    expect(ai.canSee(hunter, victim)).toBe(true);
  });

  it('reads live doors from the movement sector index and respects door cache invalidation', () => {
    const { ai, world, hunter, player } = setup();
    const victim = player();
    bindWorldGeometry(world);
    const door = world.createItem({ x: 102, y: 100, z: 0, map: 1, itemId: 0x675 });
    Object.assign(door, { height: 20, solid: true, door: { isOpen: false } });
    expect(ai.canSee(hunter, victim)).toBe(false);
    door.door.isOpen = true;
    invalidateLosCache();
    expect(ai.canSee(hunter, victim)).toBe(true);
    door.door.isOpen = false;
    vi.setSystemTime(start + 101);
    expect(ai.canSee(hunter, victim)).toBe(false);
    world.destroyItem(door.serial);
    invalidateLosCache();
    expect(ai.canSee(hunter, victim)).toBe(true);
  });

  it.each([
    { hidden: true },
    { flags: 0x80 },
    { ghost: true },
    { hp: 0 },
    { nodeUOWorldLayer: 'other' },
    { team: 9 },
    { client: null },
  ])('rechecks cached candidates and pack sightings after a target change %j', (change) => {
    const { ai, hunter, player, npc } = setup();
    const ally = npc(101);
    hunter.team = ally.team = 9;
    const near = player(102),
      far = player(106);
    expect(ai.nearestOnline(hunter, 8).target).toBe(near);
    expect(ai.publishGroupTarget(ally, near)).toBe(true);
    expect(ai.groupTarget(hunter)).toBe(near);
    Object.assign(near, change);
    expect(ai.nearestOnline(hunter, 8).target).toBe(far);
    expect(ai.schedulerDiagnostics.perceptionHits).toBe(1);
    expect(ai.groupTarget(hunter)).toBeNull();
    expect(ai.nearestOnline(hunter, 3)).toBeNull();
  });

  it('drops pack sightings beyond perception, behind a wall or past their lifetime', () => {
    const { ai, hunter, npc, player } = setup();
    const ally = npc(101),
      target = player(120);
    ai.publishGroupTarget(ally, target, 1200);
    expect(ai.groupTarget(hunter)).toBeNull();
    target.x = 106;
    expect(ai.groupTarget(hunter)).toBe(target);
    landProvider.staticsAt.mockImplementation((_facet, x) =>
      x === 103 ? [{ tileId: 8, z: 0, hue: 0 }] : [],
    );
    setSightGeometry(() => ({ height: 20, flags: 1 << 6 }), null);
    expect(ai.groupTarget(hunter)).toBeNull();
    setSightGeometry(null, null);
    expect(ai.groupTarget(hunter, start + 1201)).toBeNull();
  });
});

describe('NPC targeting during scheduler pulses', () => {
  it('clears pursuit while peaceful, then resumes with the previous cooldown and home', () => {
    const { ai, hunter, player, pulse } = setup();
    const target = player();
    const tick = vi.fn();
    ai.registerBehavior({ name: 'aggressive', tick });
    const state = {
      targetSerial: target.serial,
      currentTargetSerial: target.serial,
      path: [2, 2],
      home: { x: 100, y: 100 },
      nextAttackAt: start + 3000,
    };
    ai.attach(hunter, 'aggressive', state);
    hunter.combatant = target.serial;
    hunter._peacefulUntil = start + 1000;
    pulse(0);
    expect(tick).not.toHaveBeenCalled();
    expect(hunter.combatant).toBe(0);
    expect(state).toMatchObject({ targetSerial: 0, currentTargetSerial: 0, path: null });
    expect(ai.wake(hunter, target)).toBe(true);
    expect(state.targetSerial).toBe(0);
    pulse(1000);
    expect(tick).toHaveBeenCalledTimes(1);
    expect(state).toMatchObject({ home: { x: 100, y: 100 }, nextAttackAt: start + 3000 });
  });

  it('uses the bard target until the exact deadline, then removes only the forced target', () => {
    const { ai, hunter, player, npc, pulse } = setup();
    const victim = npc(101),
      bard = player(102);
    victim.team = hunter.team = 8;
    const history = [];
    ai.registerBehavior({
      name: 'aggressive',
      tick: (_ctx, mob, state) => history.push([mob.combatant, state.targetSerial]),
    });
    ai.attach(hunter, 'aggressive', { targetSerial: bard.serial });
    hunter._provokedTarget = victim.serial;
    hunter._provokedUntil = start + 1000;
    pulse(0);
    expect(ai.canTarget(hunter, bard)).toBe(false);
    pulse(500);
    pulse(1000);
    expect(history).toEqual([
      [victim.serial, victim.serial],
      [victim.serial, victim.serial],
      [0, 0],
    ]);
    expect(hunter._provokedTarget).toBe(0);
    expect(ai.canTarget(hunter, victim)).toBe(false);
    expect(ai.canTarget(hunter, bard)).toBe(true);
  });

  it('does not send enemy notices for harmless observers, pets or hidden actors', () => {
    const { ai, hunter, player, npc, pulse, onFocus } = setup();
    const target = player();
    const pet = npc(101),
      hidden = npc(102);
    pet.controlled = true;
    hidden.hidden = true;
    ai.registerBehavior({ name: 'vendor', tick() {} });
    ai.registerBehavior({ name: 'aggressive', tick() {} });
    ai.attach(hunter, 'vendor', { targetSerial: target.serial });
    ai.attach(pet, 'aggressive', { targetSerial: target.serial });
    ai.attach(hidden, 'aggressive', { targetSerial: target.serial });
    pulse(0);
    expect(ai.schedulerDiagnostics.acquisitions).toBe(0);
    expect(onFocus).not.toHaveBeenCalled();
    hidden.hidden = false;
    pulse(500);
    expect(onFocus).toHaveBeenCalledExactlyOnceWith(hidden, target, start + 500);
  });

  it('does not disclose a focus through a wall even when another subsystem sets the target', () => {
    const { ai, hunter, player, pulse, onFocus } = setup();
    const target = player();
    landProvider.staticsAt.mockImplementation((_facet, x) =>
      x === 103 ? [{ tileId: 7, z: 0, hue: 0 }] : [],
    );
    setSightGeometry(() => ({ height: 20, flags: 1 << 6 }), null);
    ai.registerBehavior({ name: 'archer', tick() {} });
    ai.attach(hunter, 'archer', { targetSerial: target.serial });
    pulse(0);
    expect(onFocus).not.toHaveBeenCalled();
    landProvider.staticsAt.mockReturnValue([]);
    pulse(500);
    pulse(1000);
    expect(onFocus).toHaveBeenCalledExactlyOnceWith(hunter, target, start + 500);
    expect(ai.schedulerDiagnostics.acquisitions).toBe(1);
  });

  it('waits for visibility replication but never turns a delivery failure into a script failure', () => {
    const { ai, hunter, player, pulse, onFocus } = setup();
    const target = player();
    ai.registerBehavior({ name: 'mage', tick() {} });
    ai.attach(hunter, 'mage', { targetSerial: target.serial });
    onFocus.mockReturnValueOnce(false).mockImplementationOnce(() => {
      throw Error('unavailable');
    });
    pulse(0);
    pulse(500);
    pulse(1000);
    expect(onFocus).toHaveBeenCalledTimes(2);
    expect(ai.schedulerDiagnostics.noticeErrors).toBe(1);
    expect(ai.diagnostics.get(hunter.serial).tickCount).toBe(3);
    expect(ai.schedulerDiagnostics.acquisitions).toBe(1);
  });

  it('reports a hostile focus once, suppresses fast reacquisition and skips non-negotiated clients', () => {
    const { ai, hunter, player, pulse, onFocus } = setup();
    const victim = player(),
      classic = player(105, false);
    const state = { targetSerial: victim.serial };
    ai.registerBehavior({ name: 'mage', tick() {} });
    ai.attach(hunter, 'mage', state);
    pulse(0);
    pulse(500);
    expect(onFocus).toHaveBeenCalledExactlyOnceWith(hunter, victim, start);
    state.targetSerial = 0;
    pulse(1000);
    state.targetSerial = victim.serial;
    pulse(1500);
    expect(onFocus).toHaveBeenCalledTimes(1);
    state.targetSerial = classic.serial;
    pulse(3000);
    expect(onFocus).toHaveBeenCalledTimes(1);
    state.targetSerial = victim.serial;
    pulse(3500);
    expect(onFocus).toHaveBeenCalledTimes(2);
    expect(ai.schedulerDiagnostics.acquisitions).toBe(4);
  });
});
