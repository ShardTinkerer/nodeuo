import { describe, expect, it, vi } from 'vitest';
import { center, zoneFor } from '../src/lab/green-acres.js';
import { boardHarbor, leaveHarbor } from '../src/lab/harbor.js';
import { startBoatSystem } from '../src/systems/boats.js';
import { World } from '../src/world/world.js';

const port = zoneFor('harbor');
function teleport({ world }, mob, point) {
  Object.assign(mob, point);
  world.sectors.moveMobile(mob);
}

function fixture() {
  const world = new World();
  const mob = world.createMobile(center);
  const ctx = { world, systems: {}, isWaterAt: () => true };
  ctx.boats = startBoatSystem(ctx);
  ctx.boats.stop(); // Drive the real movement controller one tile at a time.
  const place = vi.fn((owner, options) => {
    try {
      const item = ctx.boats.placeCanonical(ctx, { ...options, ownerSerial: owner.serial });
      return { ok: true, serial: item.serial, kind: 'boat' };
    } catch (error) {
      return { ok: false, error: error.message };
    }
  });
  ctx.systems.multiEditor = { catalog: () => [{ kind: 'boat', id: 0, tileCount: 30 }], place };
  return { ctx, mob, place };
}

describe('GM Land sea trials', () => {
  it('launches multi zero, carries the pilot, leaves them ashore and reboards the moved hull', () => {
    const { ctx, mob, place } = fixture();
    const hull = boardHarbor(ctx, mob, port, teleport);
    expect(hull).toMatchObject({ multiId: 0, z: -5, boat: { anchored: true } });
    expect(mob).toMatchObject({ x: port.x, y: port.y + 1, z: port.z, _boardedBoat: hull.serial });
    expect(ctx.boats.hasPilotRights(hull, mob)).toBe(true);
    expect(hull.boat.riders.has(mob.serial)).toBe(true);
    ctx.boats.raiseAnchor(hull);
    expect(ctx.boats.sailOnce(hull)).toBe(true);
    expect(hull.y).toBe(port.y - 1);
    expect(mob.y).toBe(hull.y + 1);
    teleport(ctx, mob, center);
    leaveHarbor(ctx, mob);
    expect(mob._boardedBoat).toBeUndefined();
    expect(hull.boat.riders.size).toBe(0);
    expect(ctx.boats.sailOnce(hull)).toBe(true);
    expect(mob).toMatchObject(center);
    expect(boardHarbor(ctx, mob, port, teleport)).toBe(hull);
    expect(hull.y).toBe(port.y - 2);
    expect(mob.y).toBe(hull.y + 1);
    expect(place).toHaveBeenCalledTimes(1);
  });

  it('respects pilot rights and retains the passenger on a failed teleport', () => {
    const { ctx, mob } = fixture();
    const hull = boardHarbor(ctx, mob, port, teleport);
    const guest = ctx.world.createMobile(center);
    const other = boardHarbor(ctx, guest, port, teleport);
    expect(other.serial).not.toBe(hull.serial);
    expect(ctx.boats.hasPilotRights(hull, guest)).toBe(false);
    expect(() => boardHarbor(ctx, mob, port, () => false)).toThrow('Cannot reach');
    expect(hull.boat.riders).toEqual(new Set([mob.serial]));
    expect(mob._boardedBoat).toBe(hull.serial);
  });

  it('explains missing assets and keeps the visitor on dry land when placement fails', () => {
    const { ctx, mob, place } = fixture();
    place.mockReturnValue({ ok: false, error: 'Water required.' });
    expect(() => boardHarbor(ctx, mob, port, teleport)).toThrow('Water required.');
    ctx.systems.multiEditor.catalog = () => [{ kind: 'house', id: 0 }];
    expect(() => boardHarbor(ctx, mob, port, teleport)).toThrow('multi.json');
    expect(mob).toMatchObject(center);
    expect(mob._boardedBoat).toBeUndefined();
  });
});
