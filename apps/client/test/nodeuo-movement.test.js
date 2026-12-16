// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NodeUOEntityType, NodeUOJsonKind, NodeUOWorldField } from '@uo/nodeuo-protocol';
import { mobileMoving } from '@uo/protocol';
import { handleNodeUOJsonMessage, resetNodeUOModernState } from '../src/net/nodeuo-modern.js';
import { world } from '../src/world/world.js';
import { net } from '../src/net/net-client.js';
import { walker } from '../src/managers/walker.js';
import { profile } from '../src/managers/profile-manager.js';
import { targetManager } from '../src/managers/target-manager.js';
import { GameScene } from '../src/scenes/game-scene.js';
import { registerHandlers } from '../src/net/handlers.js';

vi.mock('../src/world/walkability.js', () => ({
  isLocallyBlocked: () => false,
  resolveLocalStandingZ: (_x, _y, z) => z,
}));
// Importing GameScene otherwise starts the unrelated light-catalogue fetches.
vi.mock('../src/renderer/light-points.js', () => ({ lightPoints: {} }));

let baseline;
let sequence;
const transport = { sendNodeUOMessage: vi.fn() };
function position(serial, values = {}) {
  return { serial, entityType: NodeUOEntityType.Mobile, mask: NodeUOWorldField.Position,
    x: 10, y: 10, z: 0, map: 1, direction: 2, ...values };
}
function snapshot(entities) {
  baseline++;
  sequence = 1;
  return handleNodeUOJsonMessage(transport, { feature: 'world.delta', kind: NodeUOJsonKind.Snapshot,
    seq: sequence, payload: { baseline, finalSequence: sequence, entities } });
}
function delta(entities) {
  return handleNodeUOJsonMessage(transport, { feature: 'world.delta', kind: NodeUOJsonKind.Delta,
    seq: ++sequence, payload: { baseline, entities } });
}

beforeEach(() => {
  world.reset();
  resetNodeUOModernState();
  walker.reset();
  baseline = 0;
  sequence = 0;
  vi.spyOn(performance, 'now').mockReturnValue(1000);
});
afterEach(() => { walker.reset(); vi.restoreAllMocks(); });

describe('local movement cadence and controls', () => {
  function start() {
    const player = world.ensureMobile(1);
    player.isPlayer = true;
    player.direction = 2;
    player.x = player.y = 10;
    world.player = player;
    const scene = new GameScene({});
    const send = vi.spyOn(net, 'send').mockReturnValue(true);
    return { player, scene, send };
  }

  it('cycles visible enemies, friends and pets at the negotiated range even before HP arrives', () => {
    const { player, scene } = start();
    player.map = 0;
    const mob = (serial, dx, values = {}) => Object.assign(world.ensureMobile(serial), {
      map: 0, x: player.x + dx, y: player.y, notoriety: 3, ...values,
    });
    mob(2, 1, { hp: 0 });
    mob(3, 5, { map: 1 });
    mob(4, 8, { body: 0x192 });
    const ally = mob(5, 21, { notoriety: 2, controlMaster: player.serial });
    const enemy = mob(6, 24);
    const close = mob(7, 17);
    mob(8, 25);
    const previous = targetManager.lastTarget;
    try {
      targetManager.lastTarget = null;
      world.viewRange = 24;
      expect(scene._findMacroTarget('enemy')).toBe(enemy);
      expect(scene._findMacroTarget('friend')).toBe(ally);
      expect(scene._findMacroTarget('pet')).toBe(ally);
      targetManager.lastTarget = { serial: close.serial };
      expect(scene._findMacroTarget('hostile')).toBe(enemy);
      expect(scene._findMacroTarget('enemy', -1)).toBe(enemy);
      world.viewRange = 18;
      expect(scene._findMacroTarget('enemy')).toBe(close);
      expect(scene._findMacroTarget('pet')).toBeNull();
    } finally { targetManager.lastTarget = previous; }
  });

  it('switches held movement on Shift down and up without waiting for key repeats', () => {
    const { player, scene, send } = start();
    scene._onKey(new KeyboardEvent('keydown', { key: 'd' }));
    expect(player.offsetEndAt).toBe(1400);
    scene._onKey(new KeyboardEvent('keydown', { key: 'Shift', shiftKey: true }));
    scene._tickHeldKeyWalk(1399);
    expect(player.x).toBe(11);
    scene._tickHeldKeyWalk(1400);
    expect(player.offsetEndAt).toBe(1600);
    scene._onKeyUp(new KeyboardEvent('keyup', { key: 'Shift' }));
    scene._tickHeldKeyWalk(1600);
    expect(player.offsetEndAt).toBe(2000);
    expect(send.mock.calls.map(([packet]) => packet[1])).toEqual([2, 0x82, 2]);
  });

  it('applies Shift to an ongoing right-button walk and honours Always run', () => {
    const { player, scene, send } = start();
    Object.assign(scene, { _mouseHeld: true, _mouseInside: true, _mouseDx: 50, _mouseDy: 50 });
    scene._maybeMouseWalk(1000);
    scene._onKey(new KeyboardEvent('keydown', { key: 'Shift', shiftKey: true }));
    scene._maybeMouseWalk(1400);
    scene._onKeyUp(new KeyboardEvent('keyup', { key: 'Shift' }));
    scene._maybeMouseWalk(1600);
    vi.spyOn(profile, 'get').mockImplementation(key => key === 'gameplay.alwaysRun');
    scene._maybeMouseWalk(2000);
    expect(player.x).toBe(14);
    expect(send.mock.calls.map(([packet]) => packet[1])).toEqual([2, 0x82, 2, 0x82]);
  });

  it('advances twice as many tiles running as walking in the same interval', () => {
    function distance(running) {
      walker.reset();
      const { player, scene } = start();
      for (let now = 1000; now < 3000; now += 20) {
        scene._sendMove(2, running, now);
        for (const sequence of scene._pendingMoves.keys()) scene._onMovementAck({ sequence });
      }
      return player.x - 10;
    }
    expect(distance(false)).toBe(5);
    expect(distance(true)).toBe(10);
  });

  it.each([[false, false, 400], [false, true, 200], [true, false, 200], [true, true, 100]])(
    'keeps the predicted stride on an authoritative stair (mounted %s, running %s)',
    (mounted, running, duration) => {
      const { player, scene } = start();
      player.map = 1;
      if (mounted) player.equipment.set(25, { serial: 99 });
      scene._sendMove(2, running, 1000);
      const now = 1000 + duration / 2;
      vi.mocked(performance.now).mockReturnValue(now);
      player.tickMoveStep(now);
      const before = player.offsetY - 4 * player.z;
      const sequence = [...scene._pendingMoves.keys()][0];
      scene._onMovementReconciliation({
        accepted: true, inputSequence: sequence,
        position: { x: 11, y: 10, z: 5, map: 1, direction: 2 },
      });
      player.tickMoveStep(now);
      expect(player.z).toBe(5);
      expect(player.offsetY - 4 * player.z).toBeCloseTo(before);
      expect(player.offsetX).toBe(-11);
      expect(player.moveRunning).toBe(running);
      expect(player.offsetEndAt).toBe(1000 + duration);
      player.tickMoveStep(1000 + duration);
      expect(player.offsetX).toBe(0);
      expect(player.offsetY).toBe(0);
    },
  );

  it('keeps the first path tile after turning and never walks on a repeated Ctrl+direction', () => {
    const { player, scene, send } = start();
    scene._onKey(new KeyboardEvent('keydown', { key: 'd', ctrlKey: true }));
    expect(send).not.toHaveBeenCalled();
    scene._autowalk = { dirs: [0, 0], idx: 0 };
    scene._tickAutowalk(1000);
    expect(scene._autowalk.idx).toBe(0);
    scene._tickAutowalk(1080);
    scene._tickAutowalk(1480);
    expect(player.y).toBe(8);
  });
});

describe('NodeUO position updates preserve locomotion semantics', () => {
  it('masks the local run bit and predicts the next real step instead of repeatedly turning', () => {
    const player = world.ensureMobile(1);
    player.isPlayer = true;
    world.player = player;
    snapshot([position(1)]);
    player.beginMoveStep(1, 0, 0, 200, 900, true);
    const before = { start: player.offsetStartAt, end: player.offsetEndAt, x: player.offsetX };
    delta([position(1, { direction: 0x82 })]);
    expect(player.direction).toBe(2);
    expect(player.moveRunning).toBe(true);
    expect({ start: player.offsetStartAt, end: player.offsetEndAt, x: player.offsetX }).toEqual(before);

    const markMoving = vi.fn();
    const scene = { _pendingMoves: new Map(), _mobiles: { sprites: new Map([[1, { markMoving }]]) } };
    vi.spyOn(net, 'send').mockReturnValue(true);
    GameScene.prototype._sendMove.call(scene, 2, true, 1000);
    expect(player.x).toBe(11);
    expect([...scene._pendingMoves.values()][0].kind).toBe('walk');
    expect(markMoving).toHaveBeenCalledWith(1000, true, 200);
    expect(player.offsetEndAt).toBe(1200);
  });

  it.each([[false, true, 200], [false, false, 400], [true, true, 100], [true, false, 200]])(
    'interpolates a remote step with mounted=%s, running=%s and duration=%i', (mounted, running, duration) => {
      snapshot([position(2)]);
      const mobile = world.mobiles.get(2);
      if (mounted) mobile.equipment.set(25, { serial: 0x40000001, itemId: 0x3e9f });
      delta([position(2, { x: 11, direction: 2 | (running ? 0x80 : 0) })]);
      expect(mobile.direction).toBe(2);
      expect(mobile.moveRunning).toBe(running);
      expect(mobile.offsetStartAt).toBe(1000);
      expect(mobile.offsetEndAt).toBe(1000 + duration);
      expect(mobile.offsetX).toBe(-22);
      expect(mobile.hasActiveMoveStep()).toBe(true);
    },
  );

  it('queues a following remote step without restarting the current interpolation', () => {
    snapshot([position(2)]);
    const mobile = world.mobiles.get(2);
    delta([position(2, { x: 11, direction: 0x82 })]);
    delta([position(2, { x: 12, direction: 0x82 })]);
    expect(mobile.offsetEndAt).toBe(1200);
    expect(mobile.queuedStepCount).toBe(1);
    expect(mobile.steps[0]).toMatchObject({ dx: 1, dy: 0, run: true, dir: 2 });
  });

  it('does not duplicate a remote step already supplied through the binary protocol', () => {
    snapshot([position(2)]);
    const mobile = world.mobiles.get(2);
    mobile.x = 11;
    mobile.beginMoveStep(1, 0, 0, 200, 900, true);
    const start = vi.spyOn(mobile, 'beginMoveStep');
    delta([position(2, { x: 11, direction: 0x82 })]);
    expect(start).not.toHaveBeenCalled();
    expect(mobile.offsetStartAt).toBe(900);
    expect(mobile.offsetEndAt).toBe(1100);
    expect(mobile.moveRunning).toBe(true);
    expect(mobile.queuedStepCount).toBe(0);
  });

  it.each(['binary-first', 'json-first'])('preserves one remote step when both transports deliver it (%s)', (order) => {
    snapshot([position(2)]);
    const mobile = world.mobiles.get(2);
    mobile.body = 400;
    const binary = { handlers: new Map(), on(opcode, handler) { this.handlers.set(opcode, handler); }, send() {} };
    registerHandlers(binary);
    const applyBinary = () => binary.handlers.get(0x77)(mobileMoving({
      serial: 2, body: 400, x: 11, y: 10, z: 0, direction: 0x82,
    }));
    const applyJson = () => delta([position(2, { x: 11, direction: 0x82 })]);
    const start = vi.spyOn(mobile, 'beginMoveStep');
    if (order === 'binary-first') { applyBinary(); applyJson(); }
    else { applyJson(); applyBinary(); }
    expect(start).toHaveBeenCalledOnce();
    expect(mobile.direction).toBe(2);
    expect(mobile.moveRunning).toBe(true);
    expect(mobile.offsetEndAt).toBe(1200);
    expect(mobile.offsetX).toBe(-22);
    expect(mobile.queuedStepCount).toBe(0);
  });

  it.each(['binary-first', 'json-first'])('applies one height correction on a mounted run (%s)', (order) => {
    const player = world.ensureMobile(1);
    player.isPlayer = true;
    world.player = player;
    snapshot([position(1)]);
    player.equipment.set(25, { serial: 99 });
    player.beginMoveStep(1, 0, 0, 100, 950, true);
    player.tickMoveStep(1000);
    const binary = { handlers: new Map(), on(opcode, handler) { this.handlers.set(opcode, handler); }, send() {} };
    registerHandlers(binary);
    const applyBinary = () => binary.handlers.get(0x77)(mobileMoving({
      serial: 1, body: 400, x: 10, y: 10, z: 4, direction: 0x82,
    }));
    const applyJson = () => delta([position(1, { z: 4, direction: 0x82 })]);
    if (order === 'binary-first') { applyBinary(); applyJson(); }
    else { applyJson(); applyBinary(); }
    player.tickMoveStep(1000);
    expect(player.z).toBe(4);
    expect(player.offsetY - 4 * player.z).toBeCloseTo(-11);
    expect(player.offsetEndAt).toBe(1050);
    expect(player.moveRunning).toBe(true);
    player.tickMoveStep(1050);
    expect(player.offsetY).toBe(0);
  });

  it('does not animate a binary facing-only remote update without an active step', () => {
    snapshot([position(2)]);
    const mobile = world.mobiles.get(2);
    mobile.body = 400;
    const binary = { handlers: new Map(), on(opcode, handler) { this.handlers.set(opcode, handler); }, send() {} };
    registerHandlers(binary);
    const start = vi.spyOn(mobile, 'beginMoveStep');
    binary.handlers.get(0x77)(mobileMoving({ serial: 2, body: 400, x: 10, y: 10, z: 0, direction: 4 }));
    expect(start).not.toHaveBeenCalled();
    expect(mobile.direction).toBe(4);
    expect(mobile.hasActiveMoveStep()).toBe(false);
  });

  it.each([666, 667])('applies authoritative takeoff and landing for remote Gargoyle %i', body => {
    const binary = { handlers: new Map(), on(opcode, handler) { this.handlers.set(opcode, handler); }, send() {} };
    registerHandlers(binary);
    const moving = (form, flags) => binary.handlers.get(0x77)(mobileMoving({
      serial: 2, body: form, x: 10, y: 10, z: 0, direction: 4, flags,
    }));

    moving(400, 0x10);
    const remote = world.mobiles.get(2);
    expect(remote.isFlying).toBeFalsy();
    expect(remote.flags & 0x10).toBe(0x10);

    moving(body, 0x50);
    expect(remote.isFlying).toBe(true);
    expect(remote.warMode).toBe(true);
    expect(remote.hasActiveMoveStep()).toBe(false);

    moving(body, 0x40);
    expect(remote.isFlying).toBe(false);
    expect(remote.warMode).toBe(true);

    moving(body, 0x10);
    expect(remote.isFlying).toBe(true);
    moving(401, 0x10);
    expect(remote.isFlying).toBe(false);
    expect(remote.flags & 0x10).toBe(0x10);
  });

  it('snaps a first sighting and initial snapshots without inventing a step', () => {
    snapshot([]);
    delta([position(2, { x: 1, y: 0, direction: 0x82 })]);
    const mobile = world.mobiles.get(2);
    expect(mobile.hasActiveMoveStep()).toBe(false);
    snapshot([position(2, { x: 2, y: 0, direction: 0x82 })]);
    expect(mobile.hasActiveMoveStep()).toBe(false);
    expect(mobile.queuedStepCount).toBe(0);
  });

  it.each([{ x: 20 }, { x: 12, map: 2 }, { x: 12, z: 20 }])(
    'clears stale movement on teleport or facet/elevation jump %j', (jump) => {
      snapshot([position(2)]);
      const mobile = world.mobiles.get(2);
      delta([position(2, { x: 11, direction: 0x82 })]);
      delta([position(2, { x: 12, direction: 0x82 })]);
      expect(mobile.queuedStepCount).toBe(1);
      delta([position(2, { direction: 0x82, ...jump })]);
      expect(mobile.hasActiveMoveStep()).toBe(false);
      expect(mobile.queuedStepCount).toBe(0);
      expect(mobile.offsetX).toBe(0);
    },
  );

  it('treats a facing-only update as a turn rather than locomotion', () => {
    snapshot([position(2)]);
    delta([position(2, { direction: 0x84 })]);
    const mobile = world.mobiles.get(2);
    expect(mobile.direction).toBe(4);
    expect(mobile.hasActiveMoveStep()).toBe(false);
  });
});

it('clears derived world effects before a different shard or viewer takes over', () => {
  for (const key of ['nodeUORegional', 'aurora', 'signalWatch', 'maritime']) world[key] = { map: 1 };
  resetNodeUOModernState();
  expect(world.nodeUORegional).toBeUndefined();
  expect(world.aurora).toBeUndefined();
  expect(world.signalWatch).toBeUndefined();
  expect(world.maritime).toBeUndefined();
});
