// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import { alphaMask, pixelHit, selectStack, FieldTargets } from '../src/renderer/field-targets.js';
import { arrangeLabels, LensZoom } from '../src/renderer/field-layout.js';
import { Camera } from '../src/renderer/camera.js';
import { ContainerManager } from '../src/managers/container-manager.js';
import { fieldOcclusion, RoofTransitions } from '../src/renderer/roof-transitions.js';
import { ChunkTextureBatch, prepareMultiTextures } from '../src/renderer/chunk-texture-batch.js';
import { specularity, lightBearing } from '../src/renderer/field-light.js';
import {
  OutfitQueue,
  outfitPreview,
  saveOutfit,
  carriedBy,
  wearable,
  packCategory,
} from '../src/managers/field-outfits.js';

function sprite() {
  return {
    x: 0,
    y: 0,
    parent: {},
    zIndex: 12,
    scale: { x: 1, y: 1 },
    anchor: { x: 0.5, y: 1 },
    alpha: 1,
    visible: true,
    renderable: true,
    texture: { orig: { width: 4, height: 3 }, trim: { x: 1, y: 1, width: 2, height: 2 } },
  };
}

describe('field targeting', () => {
  it('sends the original static art after a seasonal remap and ignores a faded wall', () => {
    const object = {
      ...sprite(),
      _worldX: 4,
      _worldY: 3,
      _worldZ: -7,
      _uoKind: 'static',
      _uoTargetArt: 123,
      _uoStaticArt: 777,
    };
    const scene = {
      _isInsideGameViewport: () => true,
      _worldLayer: { toLocal: (p) => p },
      _worldPicker: { pickTile: () => ({ x: 4, y: 3 }) },
      _mobiles: { sprites: new Map() },
      _tiles: { items: new Map(), visuals: new Map([[0, { _sprites: [object] }]]) },
    };
    const field = new FieldTargets(scene, { player: {} }, {});
    field.maskFor = () => null;
    expect(field.pick('static', 0, -1, true)).toEqual({ serial: 0, x: 4, y: 3, z: -7, graphic: 123 });
    field.tick(1);
    object.alpha = 0.25;
    expect(field.pick('static', 0, -1, true)).toBeNull();
  });
  it('resolves alpha after source trim, scaling and animation mirroring', () => {
    const mask = alphaMask(Uint8Array.from([0, 0, 0, 255, 0, 0, 0, 0, 0, 0, 0, 8, 0, 0, 0, 24]), 2, 2);
    expect(mask.bits[0]).toBe(9);
    const sp = sprite();
    expect(pixelHit(sp, -0.5, -1.5, () => mask)).toBe(true);
    expect(pixelHit(sp, 0.5, -1.5, () => mask)).toBe(false);
    expect(pixelHit(sp, -0.5, -0.5, () => mask)).toBe(false);
    sp.scale.x = -2;
    expect(pixelHit(sp, 1, -1.5, () => mask)).toBe(true);
    expect(pixelHit(sp, -1, -1.5, () => mask)).toBe(false);
    expect(pixelHit(sp, 0, -2.5, () => null)).toBe(false);
    sp.alpha = 0.1;
    expect(pixelHit(sp, 1, -1.5, () => mask)).toBe(false);
  });
  it('cycles render depth in both directions and forgets a vanished layer', () => {
    const stack = [1, 3, 2].map((key) => ({ key, depth: key, target: { dist: 0 } }));
    expect(selectStack(stack, null, 0).key).toBe(3);
    expect(selectStack(stack, 3, -1).key).toBe(1);
    expect(selectStack(stack, 3, 1).key).toBe(2);
    expect(selectStack(stack, 9, 0).key).toBe(3);
    expect(selectStack([], 3, 0)).toBe(null);
  });
  it('uses the worn silhouette and returns exactly the original item fields', () => {
    const gear = sprite(),
      item = sprite();
    const scene = {
      _isInsideGameViewport: () => true,
      _worldLayer: { toLocal: (p) => p },
      _mobiles: {
        sprites: new Map([
          [
            4,
            {
              container: sprite(),
              _sprite: { ...sprite(), visible: false },
              _equipSprites: new Map([[2, gear]]),
            },
          ],
        ]),
      },
      _tiles: { items: new Map([[8, { sprite: item }]]) },
    };
    const world = {
      player: {},
      mobiles: new Map([[4, { name: 'Mira' }]]),
      items: new Map([
        [8, { name: 'Bag', serial: 8, itemId: 99, hue: 2, amount: 5, x: 44, y: 53, z: 8, flags: 32 }],
      ]),
    };
    const field = new FieldTargets(scene, world, {});
    field.maskFor = () => null;
    expect(field.pick('mobile', 0, -1, false).serial).toBe(4);
    expect(field.pick('item', 0, -1, false)).toBe(null);
    field.cycle({ clientX: 0, clientY: -1, deltaY: 1 }, false);
    expect(field.pick('item', 0, -1, false)).toEqual({
      serial: 8,
      itemId: 99,
      hue: 2,
      amount: 5,
      x: 44,
      y: 53,
      z: 8,
      movable: true,
      dist: 1,
    });
    world.items.clear();
    field.tick(performance.now());
    expect(field.pick('mobile', 0, -1, false).serial).toBe(4);
    expect(field.lock).toBe(null);
  });
});

describe('2D layout, light and drawing budget', () => {
  it('prepares multi art once per id, caps concurrent work and isolates failures', async () => {
    let active = 0,
      peak = 0;
    const a = {
      staticTextureSync: (id) => (id === 3 ? { id } : null),
      staticTexture: vi.fn(async (id) => {
        peak = Math.max(peak, ++active);
        await Promise.resolve();
        active--;
        if (id === 7) throw Error('missing');
        return { id };
      }),
    };
    const ids = [1, 2, 2, 3, 4, 5, 6, 7, 8, 7, 9, 10];
    const out = await prepareMultiTextures(a, ids, () => false);
    expect(peak).toBe(6);
    expect(a.staticTexture).toHaveBeenCalledTimes(9);
    expect(out.get(3)).toEqual({ id: 3 });
    expect(out.get(7)).toBeNull();
    expect(out.get(10)).toEqual({ id: 10 });
    expect((await prepareMultiTextures(a, ids, () => true)).size).toBe(0);
    expect(a.staticTexture).toHaveBeenCalledTimes(9);
  });
  it('cascades new bags below a wrapped toolbar and preserves saved choices', () => {
    const containerManager = new ContainerManager();
    expect(containerManager.calculateOpenPosition({ cascadeTop: 105 })).toEqual({ x: 40, y: 105 });
    expect(containerManager.calculateOpenPosition({ cascadeTop: 105 })).toEqual({ x: 70, y: 135 });
    expect(containerManager.calculateOpenPosition({ cascadeTop: 105, lastPosition: { x: 4, y: 3 } })).toEqual(
      { x: 4, y: 3 },
    );
  });
  it('reserves the full damaged-health bar even when its colored fill is short', () => {
    const text = { x: 109, y: 140, w: 91, h: 13, serial: 4, priority: 0 };
    arrangeLabels(
      [text],
      { left: 0, right: 500, top: 0, bottom: 400 },
      {
        forEachVisibleBar: (visit) => visit(80, 132, 32, 3),
      },
    );
    expect(text.placed).toBe(131);
  });
  it('places high priority labels first, suppresses overflow and keeps separate lanes', () => {
    const rows = Array.from({ length: 13 }, (_, i) => ({
      serial: i,
      x: i === 12 ? 395 : 210,
      y: 150,
      w: 100,
      h: 14,
      priority: i === 8 ? 0 : 3,
    }));
    arrangeLabels(rows, { left: 0, top: 0, right: 500, bottom: 400 });
    const visible = rows.filter((e) => e.placed !== null);
    expect(visible.find((e) => e.serial === 8).placed).toBe(150);
    expect(visible.find((e) => e.serial === 12).placed).toBe(150);
    expect(visible.length).toBeLessThan(rows.length);
    for (const a of visible)
      for (const b of visible)
        if (a !== b && a.x === b.x) expect(Math.abs(a.placed - b.placed)).toBeGreaterThan(a.h);
  });
  it('keeps projected diamonds aligned over rapid wheel changes and reduced motion', () => {
    const camera = new Camera(),
      lens = new LensZoom(camera);
    lens.step(1, true, 10);
    lens.tick(60, true);
    expect(camera.zoom).toBeGreaterThan(1);
    expect(camera.zoom * 22).toBeCloseTo(Math.round(camera.zoom * 22));
    lens.step(1, true, 70);
    lens.tick(300, true);
    expect(camera.zoom).toBe(1.5);
    lens.step(-1, false, 340);
    expect(camera.zoom).toBe(28 / 22);
  });
  it('retains the connected footprint for cutaways and ignores rear walls', () => {
    const wall = { x: 11, y: 10, z: 0, isWall: true, sprite: { width: 48, height: 100 } };
    expect(fieldOcclusion(wall, 10, 10, 0, null, null, 1)).toBe(1);
    expect(fieldOcclusion(wall, 10, 10, 0, 'smart', null, 1)).toBeLessThan(0.5);
    expect(fieldOcclusion({ ...wall, x: 9 }, 10, 10, 0, 'smart', null, 1)).toBe(1);
    expect(fieldOcclusion({ ...wall, isWall: false }, 10, 10, 0, 'smart', null, 1)).toBe(1);
    const bankRoof = { ...wall, isWall: false, isRoof: true, z: 66, x: 16, y: 16 };
    expect(fieldOcclusion(bankRoof, 10, 10, 0, 'smart', null, 1)).toBeLessThan(0.15);
    expect(fieldOcclusion(bankRoof, 10, 10, 0, 'smart', null, 1, false, false)).toBe(1);
    const upstairs = { ...wall, z: 22, x: 8 };
    expect(fieldOcclusion(upstairs, 10, 10, 0, 'cutaway', { x0: 8, x1: 11, y0: 9, y1: 13 }, 1)).toBe(0.11);
    expect(fieldOcclusion(upstairs, 10, 10, 0, 'cutaway', { x0: 9, x1: 11, y0: 9, y1: 13 }, 1)).toBe(1);
  });
  it('softens visible occluders and never reuses a stale pooled sprite', () => {
    const fade = new RoofTransitions(),
      sp = { visible: true, alpha: 1, _uoPoolGeneration: 4 };
    fade.set({ sprite: sp, z: 0 }, false, 0.25, 0, 200, 5, true);
    fade.tick(100);
    expect(sp.alpha).toBeCloseTo(0.625);
    sp._uoPoolGeneration = 5;
    sp.alpha = 1;
    fade.tick(210);
    expect(sp.alpha).toBe(1);
  });
  it('distinguishes metal, leather and cloth and ignores lights on another floor', () => {
    expect(specularity('steel helm')).toBeGreaterThan(specularity('leather helm'));
    expect(specularity('leather helm')).toBeGreaterThan(specularity('robe'));
    const lights = [
      { tileX: 11, tileY: 10, tileZ: 0, strength: 0.55 },
      { tileX: 10, tileY: 11, tileZ: 20, strength: 1 },
    ];
    const vector = lightBearing({ x: 10, y: 10, z: 0 }, { skew: 1 }, lights);
    expect(vector.x).toBe(1);
    expect(vector.warmth).toBeGreaterThan(0.1);
  });
  it('groups cold and warm texture requests without sharing ids between atlases', async () => {
    const a = {
      landTextureSync: vi.fn(() => ({ land: true })),
      staticTexture: vi.fn(async () => ({ art: true })),
      texmapTexture: vi.fn(async () => ({ map: true })),
    };
    const batch = new ChunkTextureBatch(a);
    for (let i = 0; i < 64; i++) {
      expect(batch.resolve(0, 123).texture.land).toBe(true);
      expect((await batch.resolve(1, 123).pending).art).toBe(true);
      expect((await batch.resolve(2, 123).pending).map).toBe(true);
    }
    expect(batch.stats).toEqual({ lookups: 3, reused: 189 });
    expect(a.staticTexture).toHaveBeenCalledTimes(1);
    new ChunkTextureBatch(a).resolve(1, 123);
    expect(a.staticTexture).toHaveBeenCalledTimes(2);
  });
  it('samples each shared corner once, preserving missing and signed edge heights', () => {
    const a = { landAt: vi.fn((x, y) => (x === 20 && y === 42 ? null : { id: 99, z: x - y })) };
    const batch = new ChunkTextureBatch(a);
    batch.sampleGround(12, 34, 8);
    for (let y = 34; y < 42; y++)
      for (let x = 12; x < 20; x++) {
        expect(batch.landAt(x, y).z).toBe(x - y);
        expect(batch.landAt(x + 1, y).z).toBe(x + 1 - y);
        expect(batch.landAt(x, y + 1).z).toBe(x - y - 1);
        batch.landAt(x + 1, y + 1);
      }
    expect(batch.landAt(20, 42)).toBeNull();
    expect(a.landAt).toHaveBeenCalledTimes(81);
  });
});

function setup() {
  const robe = { serial: 101, itemId: 33, hue: 78 },
    current = { serial: 105, itemId: 34 };
  const player = {
    serial: 8,
    equipment: new Map([
      [21, { serial: 500 }],
      [22, robe],
      [25, { serial: 6, itemId: 80 }],
    ]),
  };
  const set = saveOutfit(player, 'Town');
  player.equipment.set(22, current);
  const items = new Map([
    [101, { ...robe, parent: 501 }],
    [501, { serial: 501, parent: 500 }],
  ]);
  const world = { player, items };
  const drag = { tryLift: vi.fn(() => true), dropToEquip: vi.fn(), dropToContainer: vi.fn() };
  const notify = vi.fn();
  const queue = new OutfitQueue(world, drag, notify);
  return { world, player, items, set, drag, queue, notify, robe, current };
}

describe('classic outfit queue', () => {
  it('excludes the mount, face, backpack and hidden containers and rejects corrupted chains', () => {
    for (const layer of [0, 11, 15, 16, 21, 25, 26, 29]) expect(wearable(layer)).toBe(false);
    expect(packCategory(2, 'book')).toBe('Hands');
    expect(packCategory(0, 'Sulfurous ash')).toBe('Magic');
    const { world, set, items } = setup();
    expect(set.slots).toEqual([{ layer: 22, serial: 101, itemId: 33, hue: 78 }]);
    expect(outfitPreview(world, set)[0].state).toBe('Swap');
    items.get(501).parent = 101;
    expect(carriedBy(world, 101, 500)).toBe(false);
    expect(outfitPreview(world, set)[0].state).toBe('Missing');
  });
  it('waits for a real stow and equip ACK and never writes to the world itself', () => {
    const { player, items, drag, set, queue, robe, current } = setup();
    expect(queue.start(set)).toBe(true);
    queue.tick(0);
    queue.tick(800);
    expect(drag.dropToContainer).toHaveBeenCalledWith(500, 65535, 65535);
    expect(drag.dropToEquip).not.toHaveBeenCalled();
    player.equipment.delete(22);
    items.set(105, { ...current, parent: 500 });
    queue.tick(900);
    expect(drag.dropToEquip).toHaveBeenCalledWith(8, 22);
    expect(queue.active).toBeTruthy();
    player.equipment.set(22, robe);
    queue.tick(1600);
    expect(queue.active).toBe(null);
    expect(drag.tryLift).toHaveBeenCalledTimes(2);
  });
  it('stops at missing serials, rejection, target prompt, timeout and owner change', () => {
    const { player, items, drag, set, queue } = setup();
    expect(queue.start({ ...set, owner: 7 })).toBe(false);
    items.get(101).itemId = 99;
    expect(queue.start(set)).toBe(false);
    items.get(101).itemId = 33;
    queue.start(set);
    queue.tick(0, true);
    expect(drag.tryLift).not.toHaveBeenCalled();
    queue.start(set);
    queue.tick(0);
    queue.tick(4100);
    expect(queue.active).toBe(null);
    queue.start(set);
    player.serial = 9;
    queue.tick(0);
    expect(queue.active).toBe(null);
    player.serial = 8;
    drag.tryLift.mockReturnValue(false);
    queue.start(set);
    queue.tick(0);
    expect(queue.active).toBe(null);
    expect(drag.dropToEquip).not.toHaveBeenCalled();
  });
});

it('starts independent house pages before joining repeated roof lookups',async()=>{
  const tiles={},loads=[];
  const ids=[1,2,3,4,5,6,7,8,9,10,11];
  for(const id of ids)tiles[id+0x4000]={page:Math.max(1,id-5)};
  const cache=await prepareMultiTextures({
    staticAtlas:{tiles},staticTexture:async id=>{loads.push(tiles[id+0x4000].page);return {id}}
  },ids,()=>false);
  expect(loads.slice(0,6)).toEqual([1,2,3,4,5,6]);
  expect(cache.size).toBe(ids.length);
});
