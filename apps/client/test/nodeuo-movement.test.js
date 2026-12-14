// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NodeUOEntityType, NodeUOJsonKind, NodeUOWorldField } from '@uo/nodeuo-protocol';
import { mobileMoving } from '@uo/protocol';
import { handleNodeUOJsonMessage, resetNodeUOModernState } from '../src/net/nodeuo-modern.js';
import { world } from '../src/world/world.js';
import { net } from '../src/net/net-client.js';
import { walker } from '../src/managers/walker.js';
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
