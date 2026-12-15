// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Container, Texture } from 'pixi.js';
import { assets } from '../src/assets/asset-manager.js';
import { bus } from '../src/core/event-bus.js';
import { profile } from '../src/managers/profile-manager.js';
import { _isFoliageFlags, registerFixtureLight, WorldItemSprite } from '../src/renderer/chunk-visual.js';
import { LightOverlay } from '../src/renderer/light-overlay.js';
import { configurePointLightArt, lightPoints, sampleLightOcclusionForTests, staticLightSpec } from '../src/renderer/light-points.js';
import { acquireSprite } from '../src/renderer/sprite-pool.js';
import { TileRenderer } from '../src/renderer/tile-renderer.js';
import { FLAG_IMPASSABLE, FLAG_LIGHT_SRC, FLAG_WALL } from '../src/shared/tiledata-flags.js';
import { world } from '../src/world/world.js';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  lightPoints.destroy();
  world.reset();
});

function walls(...entries) {
  vi.stubGlobal('__tileRenderer', {
    dynamicTallsAt: (x, y) => entries.filter(t => t.x === x && t.y === y),
  });
}

function clearPath(x, y, z = 0) {
  return sampleLightOcclusionForTests(10, 10, x, y, z, z).first === 1;
}

describe('tile-based lamp visibility', () => {
  it('does not replace lamps and walls with stumps when hiding vegetation', () => {
    expect(_isFoliageFlags(FLAG_IMPASSABLE | FLAG_LIGHT_SRC, 0x0b20)).toBe(false);
    expect(_isFoliageFlags(FLAG_IMPASSABLE, 0x0b21)).toBe(false);
    expect(_isFoliageFlags(FLAG_IMPASSABLE | FLAG_WALL, 0x0008)).toBe(false);
    expect(_isFoliageFlags(FLAG_IMPASSABLE, 0x0cda)).toBe(true);
  });

  it('distinguishes a street parallel to a wall from a source across the wall', () => {
    const old = assets.tiledata;
    try {
      assets.tiledata = { statics: [null, { flags: FLAG_WALL, height: 20 }] };
      const wall = TileRenderer.prototype._classifyTall(1, 12, 11, 0, { visible: true });
      expect(wall).toMatchObject({ isWall: true, height: 20, z: 0 });
      walls(wall);
      expect(clearPath(14, 10)).toBe(true);
      expect(clearPath(14, 12)).toBe(false);
      expect(clearPath(14, 12, 20)).toBe(true);
      wall.isTransparent = true;
      expect(clearPath(14, 12)).toBe(true);
    } finally { assets.tiledata = old; }
  });

  it('blocks a sealed diagonal corner but not a single adjacent wall or the sconce itself', () => {
    const wall = (x, y) => ({ x, y, z: 0, height: 20, isWall: true });
    walls(wall(10, 10), wall(11, 10));
    expect(clearPath(11, 11)).toBe(true);
    walls(wall(10, 11), wall(11, 10));
    expect(clearPath(11, 11)).toBe(false);
  });

  it('lets light through a row of lamp posts, trees and an open doorway but not a closed door', () => {
    const door = { x: 13, y: 10, z: 0, height: 20, isDoor: true, isOpenDoor: true };
    walls({ x: 11, y: 10, z: 0, id: 0x0b20, height: 15 },
      { x: 12, y: 10, z: 0, id: 0x0cf8, height: 20 }, door);
    expect(clearPath(14, 10)).toBe(true);
    door.isOpenDoor = false;
    expect(clearPath(14, 10)).toBe(false);
  });

  it('keeps street lamps ahead of background emitters and frees their slots after switching off', () => {
    for (let i = 0; i < 96; i++) lightPoints.add({ x: 10, y: 10, radius: 2 });
    const lamp = lightPoints.add({ x: 31, y: 10, ...staticLightSpec(0x0b20) });
    const slots = lightPoints._collectCandidateSourceSlots(10, 10, 14);
    expect(slots[0]).toBe(lightPoints._sourceSlots.get(lamp));
    expect(lightPoints._collectCandidateSourceSlots(10, 10, 14, true)).toHaveLength(1);
    lightPoints.remove(lamp);
    lightPoints.add({ x: 10, y: 10, radius: 2 });
    expect(lightPoints._collectCandidateSourceSlots(10, 10, 14, true)).toHaveLength(0);
  });

  it('does not shadow a room with its hidden roof or with an overhead storey', () => {
    walls({ x: 11, y: 10, z: 20, isRoof: true, sprite: { visible: false } },
      { x: 12, y: 10, z: 20, isCeilingSurface: true });
    expect(clearPath(14, 10)).toBe(true);
  });

  it('releases all emitters on item replacement, multi removal and sprite recycling', () => {
    const item = new WorldItemSprite(3);
    item.sprite = acquireSprite(Texture.WHITE);
    registerFixtureLight(item.sprite, 0x0b20, 10, 10, 0, true);
    const child = acquireSprite(Texture.WHITE);
    item.children.push(child);
    registerFixtureLight(child, 0x0b24, 11, 10, 0, true);
    expect(lightPoints.size()).toBe(2);
    item.destroy();
    expect(lightPoints.size()).toBe(0);
    item.sprite = acquireSprite(Texture.WHITE);
    registerFixtureLight(item.sprite, 0x0b21, 10, 10, 0, true);
    expect(lightPoints.size()).toBe(0);
    item.destroy();
  });

  it.each(['mobile:equip', 'container:item-update', 'container:contents', 'item:placed'])(
    'detaches the ground light when a %s packet moves a lantern into a hand or bag', event => {
      const stage = new Container();
      const renderer = new TileRenderer(stage);
      try {
        const lamp = Object.assign(world.ensureItem(33), { itemId: 0x0a22, x: 10, y: 10, z: 0 });
        const vis = new WorldItemSprite(lamp.serial);
        renderer.items.set(lamp.serial, vis);
        vis.sprite = acquireSprite(Texture.WHITE);
        registerFixtureLight(vis.sprite, lamp.itemId, lamp.x, lamp.y, lamp.z, true);
        expect(lightPoints.size()).toBe(1);
        lamp.parent = 1;
        bus.emit(event, event === 'container:contents' ? { items: [lamp] } : lamp);
        expect(renderer.items.has(lamp.serial)).toBe(false);
        expect(lightPoints.size()).toBe(0);
      } finally {
        renderer.destroy();
        stage.destroy();
      }
    },
  );

  it('reads the native light layer only on flagged graphics and prefers an explicit index', async () => {
    const tiledata = { statics: [
      null, { flags: FLAG_LIGHT_SRC, layer: 1 }, { flags: 0, layer: 1 },
      { flags: FLAG_LIGHT_SRC, layer: 1, lightIndex: 2 },
    ] };
    const grid = { w: 2, h: 2, pixels: 'Hx8fHw==' };
    try {
      await configurePointLightArt(tiledata, { entries: { 1: grid, 2: grid } }, { graphicsVersion: 'classic' });
      expect(staticLightSpec(1)).toMatchObject({ lightIndex: 1 });
      expect(staticLightSpec(2)).toBeNull();
      expect(staticLightSpec(3)).toMatchObject({ lightIndex: 2 });
    } finally { await configurePointLightArt(null, null, { graphicsVersion: 'classic' }); }
  });

  it('uses the same custom and dungeon darkness for the light map and the emitters', () => {
    const defaults = profile.get.bind(profile);
    const settings = { 'light.custom': true, 'light.level': 20, 'light.type': 0, 'light.useDarkNights': true };
    vi.spyOn(profile, 'get').mockImplementation(key => settings[key] ?? defaults(key));
    const stage = new Container();
    const overlay = new LightOverlay(stage);
    world.player = world.ensureMobile(1);
    world.lightLevel = 0;
    expect(overlay.advanceLightLevel(100)).toBe(20);
    world.lastRegionKind = 'cave';
    const next = overlay.advanceLightLevel(200);
    expect(next).toBeGreaterThan(20);
    expect(next).toBeLessThan(26);
    overlay.tick(0, 0, 200, 200, [], next);
    expect(overlay._lastLevel).toBe(next);
    overlay.destroy();
    stage.destroy();
  });

  it('keeps a login light on its own character and avoids duplicate personal and equipped sources', () => {
    const stage = new Container();
    const player = world.player = world.ensureMobile(1);
    world.equipOnMobile(player, 2, { itemId: 0x0a22, serial: 33 });
    bus.emit('atmosphere:personal-light', { serial: 1, level: 11 });
    lightPoints.install(stage);
    expect(lightPoints.size()).toBe(1);
    lightPoints._syncEquipmentLights(10);
    expect(lightPoints.size()).toBe(1);
    lightPoints.destroy();
    world.player = world.ensureMobile(2);
    lightPoints.install(stage);
    expect(lightPoints.size()).toBe(0);
    expect(stage.children).toHaveLength(1);
    lightPoints.destroy();
    stage.destroy();
  });
});
