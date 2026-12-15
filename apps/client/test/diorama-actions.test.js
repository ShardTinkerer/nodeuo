import { afterEach, afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createGeometry } from '../src/renderer/diorama-geometry.js';
import { actorStream } from '../src/renderer/diorama-mesh.js';
import { createDioramaActions, MAGERY } from '../src/renderer/diorama-actions.js';
import { targetManager as tm, CursorType } from '../src/managers/target-manager.js';
import { world } from '../src/world/world.js';
import { net } from '../src/net/net-client.js';

// Keep real UO action runners and serializers. Only mock their DOM hooks
// and the socket, so tests verify actual packet fields and side effects.
vi.hoisted(() => {
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} });
  vi.stubGlobal('document', { addEventListener: () => {} });
});
afterAll(() => vi.unstubAllGlobals());
afterEach(() => {
  if (tm.active) tm.cancel();
  tm.lastAttack = tm.lastTarget = null;
  world.player = null;
  world.mobiles.clear();
  vi.restoreAllMocks();
});
const eye = { x: 0, y: 1.6, z: 0 };
const model = {
  map: 1,
  ox: 50,
  oz: 60,
  height: -12,
  half: 6,
  ground: Array.from({ length: 196 }, () => ({ known: true })),
};
let actions, sent, use, player, npc;
function scenery(wall = false) {
  const g = createGeometry();
  g.quad([-6, 0, -6], [6, 0, -6], [6, 0, 6], [-6, 0, 6], 0);
  if (wall) g.box(0, 0, -1, 3, 3, 0.1, 0);
  actions.setScene(model, g.finish());
  const people = [
    { serial: 3, body: 401, x: 0, y: 0, z: -5 },
    { serial: 2, body: 400, x: 0, y: 0, z: -3 },
  ];
  actions.setActors(people, actorStream()(people, true));
}
beforeEach(() => {
  sent = vi.spyOn(net, 'send').mockImplementation(() => {});
  player = world.player = Object.assign(world.ensureMobile(1), { x: 50, y: 60, z: -12 });
  npc = Object.assign(world.ensureMobile(2), {
    x: 50,
    y: 57,
    z: -12,
    name: 'Aria',
    hp: 50,
    hpMax: 70,
    body: 400,
  });
  world.ensureMobile(3);
  use = vi.fn();
  actions = createDioramaActions({ _sendWorldUse: use }, world);
  scenery();
});
const aim = () => actions.aim(eye, 0, 0);
const codes = () => sent.mock.calls.map(([packet]) => packet[0]);
const last = () => new DataView(sent.mock.lastCall[0].buffer);
const prompt = (cursorType) => tm.setFromServer({ cursorType, cursorId: 0x1234, flag: 2 });

describe('first-person native actions', () => {
  it('aims at the nearest visible mesh without selecting or attacking it', () => {
    expect(aim().target).toMatchObject({ name: 'Aria', serial: 2, hp: 50, hpMax: 70, distance: 3 });
    npc.hp = 34;
    expect(aim().target.hp).toBe(34);
    expect(actions.aim(eye, Math.PI / 2, 0).target).toBeNull();
    expect(codes()).toEqual([0x34]);
    expect(tm.lastTarget).toBeNull();
    expect(tm.lastAttack).toBeNull();
  });
  it('blocks targets and status queries through scenery and rejects stale actors', () => {
    scenery(true);
    expect(aim().target).toBeNull();
    actions.perform('attack');
    expect(codes()).toEqual([]);
    scenery();
    aim();
    npc.hidden = true;
    actions.perform('use');
    actions.perform('attack');
    expect(use).not.toHaveBeenCalled();
    expect(codes()).toEqual([0x34]);
  });
  it('enters war once for an explicit attack and toggles peace on request', () => {
    aim();
    actions.perform('attack');
    expect(codes()).toEqual([0x34, 0x72, 0x05]);
    expect(last().getUint32(1)).toBe(2);
    expect(aim().war).toBe(true);
    actions.perform('war');
    expect(aim().war).toBe(false);
  });
  it('casts only a selected catalogue spell and waits for an explicit server cursor reply', () => {
    expect(MAGERY.length).toBe(64);
    aim();
    actions.perform('cast', 101);
    actions.perform('cast', 5);
    actions.perform('pick');
    expect(codes()).toEqual([0x34, 0xbf]);
    expect(last().getUint16(7)).toBe(5);
    prompt(CursorType.Object);
    expect(aim().prompt).toBe('object');
    actions.perform('attack');
    actions.perform('ground');
    expect(tm.active).toBe(true);
    actions.perform('pick');
    expect(codes()).toEqual([0x34, 0xbf, 0x6c]);
    expect(last().getUint32(2)).toBe(0x1234);
    expect(last().getUint8(6)).toBe(2);
    expect(last().getUint32(7)).toBe(2);
    expect(tm.active).toBe(false);
  });
  it('maps downward aim to UO axes and signed elevation without targeting sky', () => {
    prompt(CursorType.Position);
    actions.aim(eye, 0, 0.2);
    actions.perform('ground');
    expect(tm.active).toBe(true);
    const state = actions.aim(eye, Math.PI / 2, -Math.PI / 4);
    expect(state.ground).toEqual({ x: 52, y: 60, z: -12 });
    actions.perform('ground');
    expect(last().getUint16(11)).toBe(52);
    expect(last().getUint16(13)).toBe(60);
    expect(last().getInt16(15)).toBe(-12);
  });
  it('does not send a location through a mobile when the mobile disappears before the click', () => {
    prompt(CursorType.Position);
    // Aim at the leg, not the gap between the legs.
    const state = actions.aim(eye, 0.035, -0.32);
    expect(state.target?.serial).toBe(2);
    expect(state.ground).toBeNull();
    world.mobiles.delete(2);
    actions.perform('pick');
    expect(tm.active).toBe(true);
    expect(codes()).toEqual([0x34]);
  });
  it('handles self, cancellation and pending multi without placing a structure', () => {
    prompt(CursorType.Position);
    actions.perform('self');
    expect(last().getUint32(7)).toBe(1);
    tm.setMultiPlacement({ cursorId: 4321, multiId: 12 });
    actions.aim(eye, 0, -0.7);
    actions.perform('pick');
    expect(tm.active).toBe(true);
    actions.perform('cancel');
    expect(last().getUint32(7)).toBe(0);
    expect(tm.active).toBe(false);
  });
  it('uses the same double-click path for a visible mount and mounted self', () => {
    const horse = { serial: 2, body: 200, x: 0, y: 0, z: -1 };
    actions.setActors([horse], actorStream()([horse], true));
    actions.aim(eye, 0, -0.6);
    actions.perform('use');
    actions.perform('dismount');
    player.equipment.set(25, { serial: 55 });
    actions.perform('dismount');
    expect(use.mock.calls).toEqual([[2], [1]]);
  });
});
