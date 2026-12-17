import { it, expect, vi } from 'vitest';
import { World } from '../src/world/world.js';
import { createHunt } from '../src/lab/hunt.js';
import { notifyEnemyFocus } from '../src/net/handlers/nodeuo-wave3.js';

function setup() {
  const world = new World();
  const mob = world.createMobile({ x: 5760, y: 1152, map: 1, z: 0 });
  const controlled = new Set();
  const state = {
    mobile: mob,
    account: { accessLevel: 'GM' },
    sendSystemMessage: vi.fn(),
    _visibleMobiles: new Set(),
    send: vi.fn(),
  };
  mob.isPlayer = true;
  mob.client = state;
  const bindings = new Map();
  const ctx = {
    world,
    ai: { bindings, detach: (m) => bindings.delete(m.serial) },
    handlers: { refreshSurroundings: vi.fn() },
    protocol: { removeEntity: vi.fn() },
    monsters: { get: () => true },
    spawnFactory(w, kind, p) {
      const m = w.createMobile(p);
      m.kind = kind;
      bindings.set(m.serial, {});
      return m;
    },
  };
  const hunt = createHunt(
    ctx,
    controlled,
    () => [state],
    (m, p) => {
      Object.assign(m, p);
      world.sectors.moveMobile(m);
    },
  );
  return { ctx, hunt, world, state, controlled };
}
it('guards the arena even for direct chat commands and refuses a hidden participant', () => {
  const { hunt, state, controlled } = setup();
  state.account.accessLevel = 'Player';
  for (const op of ['melee', 'pack', 'patrol', 'stop', 'read']) expect(() => hunt(state, op)).toThrow(/GM/);
  state.account.accessLevel = 'GM';
  state.mobile.hidden = true;
  expect(() => hunt(state, 'mage')).toThrow(/visible/);
  expect(controlled.size).toBe(0);
});
it('rolls back a broken spawn and keeps the previous live opponent', () => {
  const { hunt, state, ctx, controlled, world } = setup();
  hunt(state, 'archer');
  const old = [...controlled];
  ctx.spawnFactory = vi.fn().mockImplementationOnce(ctx.spawnFactory).mockReturnValue(null);
  expect(() => hunt(state, 'patrol')).toThrow(/template/);
  expect([...controlled]).toEqual(old);
  expect(world.mobiles.size).toBe(2);
  expect(ctx.ai.bindings.size).toBe(1);
  hunt(state, 'stop');
  expect(world.mobiles.size).toBe(1);
});
it('respects adopted mobs and other GMs when replacing or ending a wave', () => {
  const { hunt, state, world, controlled } = setup();
  hunt(state, 'pack');
  expect(controlled.size).toBe(3);
  const [first, second, third] = [...controlled].map((id) => world.mobiles.get(id));
  first.controlMaster = state.mobile.serial;
  second.labWave = 'hunt:123456';
  hunt(state, 'stop');
  expect(world.mobiles.has(first.serial)).toBe(true);
  expect(world.mobiles.has(second.serial)).toBe(true);
  expect(world.mobiles.has(third.serial)).toBe(false);
});
it('only delivers focus to a negotiated target that has already received the mobile', () => {
  const { state, world } = setup();
  const enemy = world.createMobile({ x: 5761, y: 1152, map: 1, z: 0 });
  const now = Date.now();
  const send = vi.fn(() => true);
  Object.assign(state, {
    nodeUOJsonTransport: true,
    sendNodeUOMessage: send,
    nodeUOFeatures: new Map([['combat.telegraphs', 1]]),
    supportsNodeUO: () => true,
  });
  expect(notifyEnemyFocus(enemy, state.mobile, now)).toBe(false);
  state._visibleMobiles.add(enemy.serial);
  enemy.hidden = true;
  expect(notifyEnemyFocus(enemy, state.mobile, now)).toBe(false);
  enemy.hidden = false;
  enemy.nodeUOWorldLayer = 'private';
  expect(notifyEnemyFocus(enemy, state.mobile, now)).toBe(false);
  enemy.nodeUOWorldLayer = 'base';
  expect(notifyEnemyFocus(enemy, state.mobile, now)).toBe(true);
  expect(send).toHaveBeenCalledOnce();
  expect(send.mock.calls[0][0].payload.telegraphs[0]).toMatchObject({
    shape: 'focus',
    sourceSerial: enemy.serial,
    expiresAt: now + 1700,
  });
  expect(state.send).not.toHaveBeenCalled();
});
