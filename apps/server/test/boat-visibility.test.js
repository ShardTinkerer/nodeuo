import { describe, expect, it, vi } from 'vitest';
import * as protocol from '@uo/protocol';
import { World } from '../src/world/world.js';
import { placeGalleon, startBoatSystem } from '../src/systems/boats.js';

function setup() {
  const world = new World();
  world.enableOnlineMobileIndex();
  const api = { world, protocol, isWaterAt: () => true, scheduler: { every: () => ({ cancel() {} }) } };
  const hull = placeGalleon(api, { kind: 'large', x: 200, y: 200, z: -5, map: 1 });
  const boats = startBoatSystem(api);
  hull.boat.anchored = false;
  function viewer(x, y, updateRange, atomic = false, map = 1) {
    const mobile = world.createMobile({ map, x, y, z: -2 });
    const packets = [];
    mobile.client = {
      mobile,
      packets,
      updateRange,
      _supportsBoatMoving: atomic,
      _visibleItems: new Set(),
      _visibleMobiles: new Set(),
      send(packet) {
        packets.push(Buffer.from(packet));
      },
    };
    world.markMobileOnline(mobile);
    return mobile.client;
  }
  function passenger(x = 200, y = 200) {
    const mob = world.createMobile({ map: 1, x, y, z: -2, hp: 7, hpMax: 10 });
    hull.boat.riders.add(mob.serial);
    return mob;
  }
  return { world, hull, boats, viewer, passenger };
}
const packets = (state, id) => state.packets.filter((p) => p[0] === id);
const ids = (state, id, offset = 1) => packets(state, id).map((p) => p.readUInt32BE(offset));
function members(state) {
  const p = packets(state, 0xf6).at(-1);
  expect(p.readUInt16BE(1)).toBe(p.length);
  return Array.from({ length: p.readUInt16BE(16) }, (_, i) => p.readUInt32BE(18 + i * 10));
}

describe('UO vessel visibility', () => {
  it.each([false, true])('enters, updates, leaves and re-enters the requested window (0xF6=%s)', (atomic) => {
    const { world, hull, boats, viewer, passenger } = setup();
    const far = viewer(200, 175, 24, atomic);
    const short = viewer(200, 175, 18, atomic);
    const other = viewer(200, 175, 24, atomic, 0);
    const rider = passenger();
    const cape = world.createItem({ itemId: 0x1515, layer: 20, parent: rider.serial });
    expect(boats.sailOnce(hull)).toBe(true);
    expect(ids(far, 0xf3, 4)).toContain(hull.serial);
    expect(ids(far, 0x78, 3)).toEqual([rider.serial]);
    expect(packets(far, 0x78)[0].readUInt32BE(19)).toBe(cape.serial);
    expect(ids(far, 0xa1)).toEqual([rider.serial]);
    expect(far._visibleMobiles.has(rider.serial)).toBe(true);
    expect(far._visibleItems.has(hull.serial)).toBe(true);
    expect(short.packets).toEqual([]);
    expect(other.packets).toEqual([]);
    if (atomic) {
      expect(far.packets.at(-1)[0]).toBe(0xf6);
      expect(members(far)).toContain(rider.serial);
    }
    far.packets.length = 0;
    expect(boats.sailOnce(hull)).toBe(true);
    if (atomic) expect(far.packets.map((p) => p[0])).toEqual([0xf6]);
    else {
      expect(ids(far, 0x77)).toEqual([rider.serial]);
      expect(ids(far, 0xf3, 4)).toContain(hull.serial);
    }
    expect(boats.setFacing(hull, 'S')).toBe(true);
    expect(boats.sailOnce(hull)).toBe(true);
    far.packets.length = 0;
    expect(boats.sailOnce(hull)).toBe(true);
    expect(ids(far, 0x1d).sort()).toEqual([rider.serial, hull.serial, ...hull.boat.planks].sort());
    expect(far._visibleMobiles.size).toBe(0);
    expect(far._visibleItems.size).toBe(0);
    expect(boats.setFacing(hull, 'N')).toBe(true);
    expect(boats.sailOnce(hull)).toBe(true);
    expect(ids(far, 0x78, 3)).toEqual([rider.serial]);
    expect(short.packets).toEqual([]);
    expect(other.packets).toEqual([]);
  });

  it('clips each deck member and shares a single viewer scan across the deck', () => {
    const { world, hull, boats, viewer, passenger } = setup();
    const east = viewer(224, 200, 24, true);
    const west = viewer(176, 200, 24, true);
    const middle = viewer(200, 190, 18, true);
    const [port, starboard] = hull.boat.planks;
    const visible = passenger();
    const hidden = passenger();
    hidden.hidden = true;
    const offline = passenger();
    offline.isPlayer = true;
    const cargo = world.createItem({
      map: 1,
      x: 200,
      y: 200,
      z: -2,
      itemId: 0xeed,
      amount: 42,
      movable: true,
    });
    const scans = vi.spyOn(world.sectors, 'candidateSerialsNear');
    const all = vi.spyOn(world.mobiles, 'values');
    expect(boats.sailOnce(hull)).toBe(true);
    expect(scans.mock.calls.filter(([kind]) => kind === 'client')).toHaveLength(1);
    expect(all).not.toHaveBeenCalled();
    expect(members(east).sort()).toEqual([starboard, visible.serial, cargo.serial].sort());
    expect(members(west).sort()).toEqual([port, visible.serial, cargo.serial].sort());
    expect(members(middle).sort()).toEqual([port, starboard, visible.serial, cargo.serial].sort());
    expect(east._visibleItems.has(port)).toBe(false);
    expect(east._visibleMobiles).toEqual(new Set([visible.serial]));
    expect(boats.setFacing(hull, 'E')).toBe(true);
    expect(east._visibleItems.has(port)).toBe(true);
    expect(boats.setFacing(hull, 'S')).toBe(true);
    expect(ids(east, 0x1d)).toContain(starboard);
    expect(members(east)).not.toContain(starboard);
  });

  it('streams the front edge before the hull reaches a short-range viewer', () => {
    const { hull, boats, viewer } = setup();
    const near = viewer(219, 200, 18, true);
    expect(boats.sailOnce(hull)).toBe(true);
    expect(ids(near, 0xf3, 4)).toEqual([hull.boat.planks[1]]);
    expect(packets(near, 0xf6)).toHaveLength(0);
    expect(boats.setFacing(hull, 'E')).toBe(true);
    expect(ids(near, 0x1d)).toEqual([hull.boat.planks[1]]);
  });

  it('removes distant items at retirement and never extends passenger visibility with scenery', () => {
    const { world, hull, boats, viewer, passenger } = setup();
    const expanded = viewer(230, 200, 18, true);
    expanded.nodeUOProtocol = { json: true };
    expanded.sceneryWindow = { across: 26, down: 26 };
    const classic = viewer(224, 200, 24);
    const rider = passenger();
    expect(boats.sailOnce(hull)).toBe(true);
    expect(members(expanded)).toEqual([]);
    expect(expanded._visibleItems).toEqual(new Set([hull.serial]));
    expect(expanded._visibleMobiles.size).toBe(0);
    hull.boat.riders.delete(rider.serial);
    world.destroyMobile(rider.serial);
    hull.boat.anchored = true;
    expect(boats.removeEditorBoat(hull.serial).ok).toBe(true);
    for (const state of [classic, expanded]) {
      expect(ids(state, 0x1d)).toContain(hull.serial);
      expect(state._visibleItems.size).toBe(0);
    }
  });
});
