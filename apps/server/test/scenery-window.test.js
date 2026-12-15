import { describe, expect, it, vi } from 'vitest';
import { sceneryItems, updateSceneryWindow } from '../src/net/handlers/scenery-window.js';
import { World } from '../src/world/world.js';
import { clientUpdateRange } from '../src/world/visibility.js';

function fixture({ negotiated = true, laboratory = false } = {}) {
  const world = new World();
  const mobile = world.createMobile({ map: 1, x: 5760, y: 1152, z: 0 });
  world.enableSpatialIndexes();
  const state = {
    ctx: { world, laboratory }, mobile, updateRange: 24,
    nodeUOProtocol: negotiated ? { json: true } : undefined,
    _visibleItems: new Set(),
  };
  const refresh = vi.fn();
  const resize = (width = 1320, height = 880) => updateSceneryWindow(state, width, height, refresh);
  const place = (dx, dy, flags = {}) => Object.assign(world.createItem({
    itemId: 1, x: mobile.x + dx, y: mobile.y + dy, z: 0, map: mobile.map, ...flags,
  }), flags);
  const seen = (budget = 24) => new Set([...sceneryItems(state, budget)].map(item => item.serial));
  return { state, refresh, resize, place, seen };
}

describe('scenery viewport negotiation', () => {
  it('records ordinary screen reports without extending the negotiated 0xC8 range', () => {
    const { state, resize, refresh, seen, place } = fixture({ negotiated: false });
    const edge = place(24, 24, { static: true });
    place(25, 0, { multiId: 0 });
    resize(2560, 1600);
    expect(state).toMatchObject({ screenW: 2560, screenH: 1600 });
    expect(state.sceneryWindow).toBeUndefined();
    expect(refresh).not.toHaveBeenCalled();
    expect(seen()).toEqual(new Set([edge.serial]));
    state.updateRange = 18;
    expect(seen().size).toBe(0);
  });

  it('waits for a mobile and valid dimensions, then coalesces identical tile windows', () => {
    const { state, resize, refresh } = fixture();
    const player = state.mobile;
    state.mobile = null;
    resize();
    state.mobile = player;
    resize(99, 500);
    resize(500, 99);
    expect(refresh).not.toHaveBeenCalled();
    resize(1280, 800);
    expect(state.sceneryWindow).toEqual({ across: 32, down: 21 });
    expect(refresh).toHaveBeenCalledWith(state, player, player.x, player.y, 0);
    resize(1281, 801);
    expect(state).toMatchObject({ screenW: 1281, screenH: 801 });
    expect(refresh).toHaveBeenCalledOnce();
    resize(2560, 1600);
    expect(state.sceneryWindow).toEqual({ across: 61, down: 39 });
    expect(refresh).toHaveBeenCalledTimes(2);
    expect(clientUpdateRange(state)).toBe(24);
  });

  it('extends scenery with effective pixel size at half zoom and retracts it on shrink or session loss', () => {
    const { state, resize, seen, place } = fixture();
    const tree = place(38, -5, { static: true });
    resize(1280, 800);
    expect(seen().has(tree.serial)).toBe(false);
    resize(2560, 1600);
    expect(seen().has(tree.serial)).toBe(true);
    resize(1280, 800);
    expect(seen().has(tree.serial)).toBe(false);
    resize(2560, 1600);
    state.nodeUOProtocol.json = false;
    expect(seen().has(tree.serial)).toBe(false);
  });

  it('caps packet dimensions and the actual indexed query at 64 tiles', () => {
    const { state, resize, seen, place } = fixture();
    const edge = place(-64, 0, { static: true });
    place(-65, 0, { static: true });
    place(0, 65, { _multiAnchor: true });
    resize(0xffff, 0xffff);
    expect(state.sceneryWindow).toEqual({ across: 128, down: 128 });
    expect(seen()).toEqual(new Set([edge.serial]));
  });
});

describe('scenery eligibility and projection', () => {
  it('expands only static artwork and building fixtures outside the normal item window', () => {
    const { resize, seen, place } = fixture();
    resize();
    const eligible = [
      { static: true }, { kind: 'static' }, { movable: false, _multiInstance: 0 },
      { movable: false, light: true }, { movable: false, sign: true }, { movable: false, door: true },
    ].map(flags => place(25, 0, flags).serial);
    place(25, 0);
    place(25, 0, { movable: true, light: true });
    place(25, 0, { movable: false });
    expect(seen()).toEqual(new Set(eligible));
  });

  it('includes an offset foundation and a multi with graphic zero while culling equally distant props', () => {
    const { resize, seen, place } = fixture();
    resize(880, 440);
    const house = place(36, 0, { _multiAnchor: true });
    const boat = place(0, -36, { multiId: 0 });
    place(36, 0, { static: true });
    place(-35, 35, { multiId: 7 });
    expect(seen()).toEqual(new Set([house.serial, boat.serial]));
  });

  it('projects elevation relative to the viewer and rejects the opposite isometric corner', () => {
    const { state, resize, seen, place } = fixture();
    state.mobile.z = 10;
    resize();
    const roof = place(25, 10, { kind: 'static', z: 32 });
    place(25, 10, { kind: 'static', z: 10 });
    place(25, -10, { kind: 'static', z: 32 });
    expect(seen()).toEqual(new Set([roof.serial]));
  });

  it('admits GM Land fixtures without exposing hidden, private, contained or unrelated objects', () => {
    const { resize, seen, place } = fixture({ laboratory: true });
    resize();
    const fixtureItem = place(25, 0, { movable: false });
    for (const flags of [
      { lockedDown: true }, { secure: true }, { corpse: true }, { gumpId: 60 },
      { visible: false }, { parent: fixtureItem.serial }, { map: 0 },
      { nodeUOWorldLayer: 'other' }, { _lodgeOrder: 0 }, { movable: true },
    ]) place(25, 0, { movable: false, ...flags });
    expect(seen()).toEqual(new Set([fixtureItem.serial]));
  });

  it('preserves ordinary item range for private objects even when marked as static scenery', () => {
    const { state, resize, seen, place } = fixture({ laboratory: true });
    resize();
    const anchor = place(25, 0, { _multiAnchor: true, gumpId: 60 });
    const privateItems = [];
    for (const kind of [{ static: true }, { kind: 'static' }]) {
      for (const flag of [{ lockedDown: true }, { secure: true }, { corpse: true }, { gumpId: 60 }]) {
        privateItems.push(place(25, 0, { movable: false, ...kind, ...flag }).serial);
      }
    }
    expect(seen()).toEqual(new Set([anchor.serial]));
    state.mobile.x++;
    expect(seen()).toEqual(new Set([anchor.serial, ...privateItems]));
    state._visibleItems = seen();
    state.mobile.x--;
    expect(seen()).toEqual(new Set([anchor.serial]));
  });

  it('keeps already streamed loose items and fixtures stable when the background budget contracts', () => {
    const { state, resize, seen, place } = fixture();
    resize();
    const near = place(18, 0);
    const old = place(24, 0);
    const fresh = place(19, 0);
    const door = place(24, 0, { movable: false, door: true });
    const outside = place(25, 0);
    state._visibleItems.add(old.serial);
    state._visibleItems.add(outside.serial);
    expect(seen(18)).toEqual(new Set([near.serial, old.serial, door.serial]));
    expect(seen(24)).toEqual(new Set([near.serial, old.serial, door.serial, fresh.serial]));
  });
});
