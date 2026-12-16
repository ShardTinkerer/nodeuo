// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bus } from '../src/core/event-bus.js';
import { hotkeys } from '../src/managers/hotkeys-manager.js';
import { walker } from '../src/managers/walker.js';
import { net } from '../src/net/net-client.js';
import { createEyeWalk, mobilePosition, playerYaw } from '../src/renderer/diorama-walk.js';
import { GameScene } from '../src/scenes/game-scene.js';
import { world } from '../src/world/world.js';
import { isLocallyBlocked, resolveLocalStandingZ } from '../src/world/walkability.js';

vi.mock('../src/world/walkability.js', () => ({
  isLocallyBlocked: vi.fn(),
  resolveLocalStandingZ: vi.fn(),
}));
vi.mock('../src/renderer/light-points.js', () => ({ lightPoints: {} }));

const origin = { ox: 50, oz: 70, height: 7 };
let player, scene, walk, send;
beforeEach(() => {
  world.reset();
  walker.reset();
  player = Object.assign(world.ensureMobile(12), {
    x: origin.ox,
    y: origin.oz,
    z: origin.height,
    isPlayer: true,
    direction: 0,
    body: 400,
  });
  world.player = player;
  isLocallyBlocked.mockReturnValue(false);
  resolveLocalStandingZ.mockImplementation((_x, _y, z) => z);
  send = vi.spyOn(net, 'send').mockReturnValue(true);
  scene = new GameScene({});
  walk = createEyeWalk(scene, world);
});
afterEach(() => {
  walk.dispose();
  walker.reset();
  vi.restoreAllMocks();
});

describe('First person eye position', () => {
  it('carries a held world direction through F8 until release without a camera-relative step', () => {
    const move = vi.spyOn(scene, '_sendMove').mockImplementation(() => {});
    walk.inherit({ dirs: new Set([2]), direction: 2, run: true });
    walk.tick(1234, Math.PI, origin);
    expect(move).toHaveBeenCalledWith(2, true, 1234);
    walk.key('KeyD', false);
    walk.tick(1934, Math.PI, origin);
    expect(move).toHaveBeenCalledTimes(1);
  });
  it('continues a diagonal handoff along the remaining world key', () => {
    const move = vi.spyOn(scene, '_sendMove').mockImplementation(() => {});
    walk.inherit({ dirs: new Set([0, 2]), direction: 1, run: false });
    walk.tick(1000, Math.PI, origin);
    walk.key('ArrowRight', false);
    walk.tick(1500, Math.PI, origin);
    walk.key('ArrowUp', false);
    walk.tick(2000, Math.PI, origin);
    expect(move.mock.calls).toEqual([
      [1, false, 1000],
      [0, false, 1500],
    ]);
  });

  it('inverts diagonal and stair offsets without advancing the isometric animation', () => {
    for (const [dx, dy, dz] of [
      [1, -1, 5],
      [-1, -1, -5],
      [0, 1, 2],
      [-1, 0, -4],
    ]) {
      player.beginMoveStep(dx, dy, dz, 400, 1000);
      const { offsetX, offsetY } = player;
      expect(mobilePosition(player, 1200)).toEqual({
        x: 50 - dx / 2,
        y: 70 - dy / 2,
        z: 7 - dz / 2,
        moving: true,
      });
      expect(player).toMatchObject({ offsetX, offsetY, offsetEndAt: 1400 });
      player.tickMoveStep(1400);
    }
  });

  it('subtracts the pending NPC queue, follows turns, then snaps after a teleport', () => {
    const npc = Object.assign(world.ensureMobile(33), { x: 11, y: 12, z: 3 });
    npc.beginMoveStep(1, 0, 0, 400, 1000);
    npc.y += 1;
    npc.z += 4;
    npc.enqueueStep(0, 1, 4, false, 4);
    expect(mobilePosition(npc, 1200)).toEqual({ x: 10.5, y: 12, z: 3, moving: true });
    npc.tickMoveStep(1400);
    npc.drainNextStep(1400);
    expect(mobilePosition(npc, 1600)).toEqual({ x: 11, y: 12.5, z: 5, moving: true });
    Object.assign(npc, { x: 131, y: 400, z: -7, offsetEndAt: 0 });
    expect(mobilePosition(npc, 1700)).toEqual({ x: 131, y: 400, z: -7, moving: false });
  });

  it('uses the visual step underfoot and can change the mesh origin mid-step', () => {
    resolveLocalStandingZ.mockReturnValue(12);
    walk.key('KeyW', true);
    expect(walk.tick(1000, 0, origin)).toMatchObject({ x: 0, y: 1.6, z: 0, moving: true });
    expect(player).toMatchObject({ x: 50, y: 69, z: 12 });
    walk.key('KeyW', false);
    const midway = walk.tick(1200, 0, { ...origin, oz: 69 });
    expect(midway.z).toBe(0.5);
    expect(midway.y).toBeCloseTo(1.6 + 2.5 / 7);
    expect(walk.tick(1400, 0, origin)).toMatchObject({ z: -1, moving: false });
  });
});

describe('First person movement through GameScene', () => {
  it('binds forward to all eight bearings and strips the protocol run bit', () => {
    walk.key('KeyW', true);
    for (let i = 0; i < 8; i++) {
      player.direction = i | 128;
      const yaw = playerYaw(player);
      expect(yaw).toBeCloseTo((i * Math.PI) / 4);
      walk.tick(1000 + i * 400, yaw - Math.PI * 2, origin);
      expect(send.mock.calls[i][0].slice(0, 2)).toEqual(new Uint8Array([0x02, i]));
      expect(send.mock.calls[i][0][2]).toBe(i);
      scene._onMovementAck({ sequence: i });
    }
    expect(player).toMatchObject({ x: 50, y: 70 });
  });

  it('turns before walking diagonally, honours the walker cadence, and cancels opposite keys', () => {
    expect(walk.key('KeyQ', true)).toBe(false);
    walk.key('KeyW', true);
    walk.key('KeyD', true);
    walk.tick(1000, Math.PI / 2, origin);
    expect(player).toMatchObject({ x: 50, y: 70, direction: 3 });
    walk.tick(1079, Math.PI / 2, origin);
    expect(send).toHaveBeenCalledTimes(1);
    walk.tick(1080, Math.PI / 2, origin);
    expect(player).toMatchObject({ x: 51, y: 71 });
    walk.key('KeyS', true);
    walk.key('KeyA', true);
    walk.tick(1480, Math.PI / 2, origin);
    expect(send).toHaveBeenCalledTimes(2);
    walk.key('KeyA', false);
    walk.key('KeyD', false);
    walk.key('KeyD', true);
    walk.key('KeyD', false);
    walk.tick(1580, Math.PI / 2, origin);
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('uses the original mounted run speed and switches to ghost eye level on death', () => {
    player.equipment.set(25, { itemId: 0x3e9f });
    walk.key('KeyW', true);
    walk.key('ShiftRight', true);
    expect(walk.tick(1000, 0, origin)).toMatchObject({ y: 2.45, mounted: true, dead: false });
    walk.tick(1099, 0, origin);
    walk.key('ShiftRight', false);
    walk.tick(1100, 0, origin);
    expect(send.mock.calls.map(([packet]) => packet[1])).toEqual([0x80, 0]);
    bus.emit('player:death-status', { action: 0 });
    player.body = 0x192;
    expect(walk.tick(1300, 0, origin)).toMatchObject({ y: 1.6, mounted: false, dead: true });
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('respects local collisions, freeze and authoritative rejection', () => {
    walk.key('KeyW', true);
    player.frozen = true;
    walk.tick(1000, 0, origin);
    player.frozen = false;
    isLocallyBlocked.mockReturnValueOnce(true);
    walk.tick(1200, 0, origin);
    expect(send).not.toHaveBeenCalled();
    expect(player.y).toBe(70);
    walk.tick(1600, 0, origin);
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][0][2]).toBe(0);
    scene._onMovementRej({ sequence: 0, x: 50, y: 70, z: 7, direction: 0 });
    const eye = walk.tick(2200, 0, origin);
    expect(eye).toMatchObject({ x: 0, y: 1.6, z: 0, moving: false });
    expect(walker.resyncRequested).toBe(true);
    expect(send.mock.calls.filter(([packet]) => packet[0] === 0x02)).toHaveLength(1);
  });

  it('retires old 2D controls without resetting the walker and stops when input is lost', () => {
    walk.dispose();
    scene._heldDirs = new Set([0]);
    scene._mouseHeld = true;
    scene._autowalk = { dirs: [0], idx: 0 };
    scene._sendMove(0, false, 1000);
    walk = createEyeWalk(scene, world);
    expect(scene._heldDirs.size).toBe(0);
    expect(scene._mouseHeld).toBe(false);
    expect(scene._autowalk).toBeNull();
    expect(walker.canStep(1300)).toBe(false);
    for (const stop of [
      () => window.dispatchEvent(new Event('blur')),
      () => bus.emit('player:teleported'),
      () => bus.emit('macro:stop-movement'),
      () => {
        world.mapId = 2;
      },
      walk.stop,
      walk.dispose,
    ]) {
      walk.key('KeyW', true);
      stop();
      walk.tick(1500, 0, origin);
      window.dispatchEvent(new Event('focus'));
    }
    expect(send).toHaveBeenCalledTimes(1);
    expect(walk.key('KeyW', true)).toBe(false);
  });

  it('catches a quick tap between frames exactly once and preserves a short turn before a run', () => {
    walk.key('KeyD', true);
    walk.key('KeyD', false);
    walk.tick(1000, 0, origin);
    walk.tick(1080, 0, origin);
    expect(player).toMatchObject({ x: 50, direction: 2 });
    expect(send).toHaveBeenCalledTimes(1);
    walk.key('ShiftLeft', true);
    walk.key('KeyW', true);
    walk.key('KeyW', false);
    walk.key('ShiftLeft', false);
    walk.tick(1100, Math.PI / 2, origin);
    walk.tick(1500, Math.PI / 2, origin);
    expect(player.x).toBe(51);
    expect(send.mock.calls.map(([packet]) => packet[1])).toEqual([2, 0x82]);
  });

  it('drops stale, out-of-focus and pointer-unlock movement before another frame', () => {
    const canvas = document.createElement('canvas');
    const panel = document.createElement('section');
    panel.className = 'uo-diorama';
    const input = document.createElement('input');
    document.body.append(panel, input);
    panel.append(canvas);
    const clock = vi.spyOn(performance, 'now').mockReturnValue(1000);
    const previous = Object.getOwnPropertyDescriptor(document, 'pointerLockElement');
    try {
      walk.key('KeyW', true);
      walk.key('KeyW', false);
      clock.mockReturnValue(1700);
      walk.tick(1700, 0, origin);
      walk.key('KeyW', true);
      input.focus();
      walk.tick(1800, 0, origin);
      walk.key('KeyW', true);
      input.blur();
      walk.tick(1900, 0, origin);
      window.dispatchEvent(new Event('blur'));
      walk.key('KeyW', true);
      window.dispatchEvent(new Event('focus'));
      walk.tick(2000, 0, origin);
      expect(send).not.toHaveBeenCalled();
      Object.defineProperty(document, 'pointerLockElement', { configurable: true, value: canvas });
      document.dispatchEvent(new Event('pointerlockchange'));
      walk.key('KeyW', true);
      walk.tick(2100, 0, origin);
      expect(send).toHaveBeenCalledTimes(1);
      Object.defineProperty(document, 'pointerLockElement', { configurable: true, value: null });
      document.dispatchEvent(new Event('pointerlockchange'));
      walk.tick(2600, 0, origin);
      expect(send).toHaveBeenCalledTimes(1);
    } finally {
      if (previous) Object.defineProperty(document, 'pointerLockElement', previous);
      else delete document.pointerLockElement;
      panel.remove();
      input.remove();
    }
  });

  it('prevents a configured hotkey doubling movement while the 3D modal owns input', () => {
    const panel = document.createElement('section');
    panel.className = 'uo-diorama';
    const dispatch = vi.spyOn(hotkeys, '_dispatch').mockImplementation(() => {});
    const binding = vi.spyOn(hotkeys._bindings, 'get').mockReturnValue({ action: 1 });
    const event = new KeyboardEvent('keydown', { key: 'w' });
    try {
      document.body.appendChild(panel);
      hotkeys._onKey(event);
      expect(dispatch).not.toHaveBeenCalled();
      panel.remove();
      hotkeys._onKey(event);
      expect(dispatch).toHaveBeenCalledTimes(1);
    } finally {
      panel.remove();
      binding.mockRestore();
    }
  });
});
