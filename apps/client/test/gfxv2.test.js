// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { graphicsVersion, saveGraphicsVersion, gfxV2Catalog, initializeGfxV2, loadGfxV2Texture, disposeGfxV2Texture,
  originalArtReplacement } from '../src/assets/gfxv2.js';
import { fetchJson } from '../src/assets/asset-fetch.js';
import { loadCustomMobileFrame } from '../src/assets/asset-overrides.js';
import { originalArtShardKey, originalArtShardPath, validOriginalArtShardPath } from '../src/assets/original-art-index.js';
import { parseOriginalCreatureAnimation, parseOriginalEquipmentAnimation } from '../src/assets/originals-creature-animations.js';
import { assets } from '../src/assets/asset-manager.js';

vi.mock('../src/assets/asset-fetch.js', () => ({ fetchJson: vi.fn() }));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
  fetchJson.mockReset();
  localStorage.clear();
});
const supportRoot = 'nodeuo-originals-support';
const supportIndex = `/assets/${supportRoot}/index.json`;
const catalog = { schemaVersion: 1, format: 'nodeuo.gfxv2', complete: true, scale: 4,
  metadata: { static: `${supportRoot}/metadata/static.json` } };
const gumpKey = 'gfxv2/ai4x/hd/gump/000c.png';
const metadataIndex = { schemaVersion: 1, format: 'nodeuo.original-art',
  replacements: { [gumpKey]: { file: '/custom/nodeuo-originals/art/paperdoll.png', w: 260, h: 237, scale: 4 } } };
const respond = (body) => vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true,
  headers: new Headers({ 'content-type': 'application/json' }), json: async () => body })));
const respondPacks = (base = catalog, originals = metadataIndex) =>
  vi.stubGlobal('fetch', vi.fn(async url => Response.json(url === supportIndex ? base : originals)));
describe('Client graphics selection and metadata', () => {
  it('plays both native rises and holds of the intact 64-step Originals totem clock', () => {
    const manager = new assets.constructor();
    const base = 0xa725;
    const rise = Array.from({ length: 14 }, (_, i) => i + 1);
    const frames = [...Array(23).fill(0), ...rise, ...Array(13).fill(0), ...rise];
    const clock = { start: 0, interval: 2, count: 64, frames };
    const offsets = (id, steps = 128) => Array.from({ length: steps },
      (_, i) => manager.currentAnimatedGraphic(id, i * 200 + 1) - id);
    manager.animdata = { entries: { [base]: clock, [base + 0x40]: clock } };

    manager.graphicsVersion = 'originals';
    expect(offsets(base)).toEqual([...frames, ...frames]);
    expect(offsets(base + 0x40).every(offset => offset === 0)).toBe(true);

    manager.graphicsVersion = 'classic';
    expect(offsets(base).every(offset => offset === 0)).toBe(true);

    manager.graphicsVersion = 'originals';
    for (const invalid of [
      { ...clock, count: 64.5 },
      { ...clock, interval: 3 },
      { ...clock, start: 1 },
      { ...clock, frames: frames.map((offset, i) => i === 23 ? 45 : offset) },
      { ...clock, frames: frames.slice(0, -1) },
      { ...clock, frames: Uint8Array.from(frames) },
    ]) {
      manager.animdata.entries[base] = invalid;
      expect(offsets(base).every(offset => offset === 0)).toBe(true);
    }
  });

  it.each([
    ['pond frog', 0xadb2, 63, [
      ...Array(15).fill(0), 1, 2, ...Array(13).fill(-9), -8, -7,
      ...Array(9).fill(-6), -5, -4, ...Array(18).fill(-3), -2, -1,
    ]],
    ['table candle', 0xa005, 62, [
      ...Array.from({ length: 54 }, (_, i) => i % 3),
      ...Array.from({ length: 8 }, (_, i) => i + 3),
    ]],
  ])('plays the intact Originals %s record through two loops', (_name, id, count, frames) => {
    const manager = new assets.constructor();
    const clock = { start: 0, interval: 2, count, frames };
    const control = 0xadce;
    manager.animdata = { entries: { [id]: clock, [control]: clock } };
    const sample = (graphic, interval = 2) => Array.from({ length: count * 2 },
      (_, i) => manager.currentAnimatedGraphic(graphic, i * interval * 100 + 1) - graphic);
    const capped = Array.from({ length: count * 2 }, (_, i) => frames[i % 16]);

    manager.graphicsVersion = 'originals';
    expect(sample(id)).toEqual([...frames, ...frames]);
    expect(sample(control)).toEqual(capped);

    manager.graphicsVersion = 'classic';
    expect(sample(id)).toEqual(capped);

    manager.graphicsVersion = 'originals';
    for (const invalid of [
      { ...clock, count: count + 0.5 },
      { ...clock, interval: 3 },
      { ...clock, start: 1 },
      { ...clock, frames: frames.map((offset, i) => i === count - 1 ? 45 : offset) },
      { ...clock, frames: frames.slice(0, -1) },
      { ...clock, frames: Int16Array.from(frames) },
    ]) {
      manager.animdata.entries[id] = invalid;
      expect(sample(id, invalid.interval)).toEqual(capped);
    }
  });

  it('retains the snowy fir’s detached native slot only for its complete Originals clock', () => {
    const manager = new assets.constructor();
    const id = 0x4ba9;
    const detached = 0x4c16 - id;
    const cycle = [0, 1, 4, 5, 6, 6, 6, 6, 6, detached, 7, 7, 7, 7, 7, 8, 9, 10, ...Array(12).fill(0)];
    const clock = { start: 0, interval: 3, count: 60, frames: [...cycle, ...cycle] };
    manager.animdata = { entries: { [id]: clock, [id + 1]: clock } };
    manager.graphicsVersion = 'originals';
    expect(Array.from({ length: 120 }, (_, i) => manager.currentAnimatedGraphic(id, i * 300 + 1) - id))
      .toEqual([...clock.frames, ...clock.frames]);
    expect(manager.currentAnimatedGraphic(id + 1, 2701)).toBe(id + 1);

    manager.graphicsVersion = 'classic';
    expect(manager.currentAnimatedGraphic(id, 2701)).toBe(id);
    manager.graphicsVersion = 'originals';
    manager.animdata.entries[id] = { ...clock, frames: clock.frames.map((frame, i) => i === 17 ? 11 : frame) };
    expect(manager.currentAnimatedGraphic(id, 2701)).toBe(id);
    manager.animdata.entries[id] = { ...clock, interval: 2 };
    expect(manager.currentAnimatedGraphic(id, 1801)).toBe(id);
  });

  it('waits for a cold Originals creature shard before substituting another animal', () => {
    const manager = new assets.constructor();
    manager.graphicsVersion = 'originals';
    const boar = 290;
    const generic = 226;
    const shard = 'mobiles-4.json';
    const animation = file => ({ actions:{ 2:{ dirs:{ 2:[{ w:32, h:32, cx:16, cy:0, customFile:file }] } } } });
    manager.configureMobileAtlas({ shardSize:64, shards:{ 4:{ file:shard } }, bodies:{ [generic]:animation('horse.png') } });
    vi.spyOn(manager, 'ensureMobileBody').mockResolvedValue(false);
    manager._mobileShardLoads.set(shard,Promise.resolve(false));
    expect(manager._mobileFrameMeta(boar,2,2,0)).toBeNull();
    manager._mobileFailedShards.add(shard);
    expect(manager._mobileFrameMeta(boar,2,2,0).meta.customFile).toBe('horse.png');
    manager.mobilesAtlas.bodies[boar] = animation('boar.png');
    expect(manager._mobileFrameMeta(boar,2,2,0).meta.customFile).toBe('boar.png');
  });
  it('waits for exact fire ant art when its fallback body is already in the atlas', () => {
    const manager = new assets.constructor();
    const ant = 738;
    const fallback = 87;
    const shard = 'mobiles-11.json';
    const body = (customFile, w, h) => ({ actions: { 0: { dirs: { 0: [{ w, h, customFile }] } } } });
    manager.configureMobileAtlas({ shardSize: 64, shards: { 11: { file: shard } },
      bodies: { [fallback]: body('substitute.png', 73, 82) } });
    vi.spyOn(manager, 'ensureMobileBody').mockResolvedValue(false);
    manager._mobileShardLoads.set(shard, Promise.resolve(false));

    manager.graphicsVersion = 'originals';
    expect(manager._mobileFrameMeta(ant, 0, 0, 0)).toBeNull();
    manager.graphicsVersion = 'classic';
    expect(manager._mobileFrameMeta(ant, 0, 0, 0)).toBeNull();

    manager.graphicsVersion = 'originals';
    manager._mobileShardLoads.delete(shard);
    manager.mobilesAtlas.bodies[ant] = body('fire-ant.png', 82, 51);
    expect(manager._mobileFrameMeta(ant, 0, 0, 0)).toMatchObject({ realBody: ant,
      meta: { customFile: 'fire-ant.png' } });
  });
  it('admits a complete creature action with exact original anchors', () => {
    const file = '/custom/nodeuo-originals/art/bird.png';
    const row = { file, scale: 4, w: 17, h: 12, cx: 8, cy: -2 };
    const dirs = Object.fromEntries(Array.from({ length: 5 }, (_, dir) => [dir, [row]]));
    const body = { type: 'MONSTER', name: 'Crow', actions: { 1: { dirs } } };
    expect(parseOriginalCreatureAnimation(6, body).actions[1].dirs[3][0])
      .toEqual({ customFile: file, customScale: 4, w: 17, h: 12, cx: 8, cy: -2 });
    delete dirs[4];
    expect(parseOriginalCreatureAnimation(6, body)).toBeNull();
  });
  it.each([[637, 'Spectral Armour'], [970, 'Corrupted Soul']])(
    'uses the full humanoid timing for body %i without accepting equipment bodies generally', (body, name) => {
    const row = { file: '/custom/nodeuo-originals/art/spectral-armour.png', scale: 4, w: 40, h: 65, cx: 19, cy: -2 };
    const dirs = Object.fromEntries(Array.from({ length: 5 }, (_, direction) => [direction, [row]]));
    const actions = Object.fromEntries(Array.from({ length: 35 }, (_, action) => [action, { dirs }]));
    const creature = { type: 'HUMAN', name, actions };
    expect(parseOriginalCreatureAnimation(body, creature)).toMatchObject({ type: 'HUMAN', name });
    expect(parseOriginalCreatureAnimation(body + 1, creature)).toBeNull();
    delete actions[11];
    expect(parseOriginalCreatureAnimation(body, creature)).toBeNull();
  });
  it('retains a scoped UOP animation flag and only aliases to a physical clip', () => {
    const row = { file: '/custom/nodeuo-originals/art/sabertooth.png', scale: 4, w: 87, h: 59, cx: 45, cy: -8 };
    const dirs = Object.fromEntries(Array.from({ length: 5 }, (_, dir) => [dir, [row]]));
    const creature = {
      type: 'ANIMAL', name: 'Sabertoothed Tiger', flags: 0x10000,
      actions: { 4: { dirs }, 25: { dirs } }, actionAliases: { 13: 4, 23: 25 },
    };
    expect(parseOriginalCreatureAnimation(1416, creature)).toMatchObject({
      type: 'ANIMAL', flags: 0x10000, actionAliases: { 13: 4, 23: 25 },
    });
    expect(parseOriginalCreatureAnimation(1416, { ...creature, flags: 10000 })).toBeNull();
    expect(parseOriginalCreatureAnimation(1416, { ...creature, actionAliases: { 13: 9 } })).toBeNull();
    expect(parseOriginalCreatureAnimation(1416, { ...creature, actionAliases: { 25: 4 } })).toBeNull();
    const flying = {
      type: 'MONSTER', name: 'Fairy Dragon', flags: 0x10008,
      actions: { 19: { dirs }, 25: { dirs } }, actionAliases: { 20: 19, 21: 19 },
    };
    expect(parseOriginalCreatureAnimation(718, flying)).toMatchObject({ flags: 0x10008 });
    expect(parseOriginalCreatureAnimation(1417, { ...flying, type: 'ANIMAL' })).toMatchObject({ flags: 0x10008 });
    expect(parseOriginalCreatureAnimation(718, { ...flying, flags: 0x10009 })).toBeNull();
    expect(parseOriginalCreatureAnimation(718, { ...flying, actions: { 25: { dirs } } })).toBeNull();
  });
  it('keeps scoped creature frames out of the equipment cache and action manifest', async () => {
    const manager = new assets.constructor();
    const body = 740;
    const frame = (file) => ({ customFile: file, w: 12, h: 16, cx: 6, cy: 0 });
    const clip = (file) => ({ dirs: { 0: [frame(file)] } });
    const original = '/custom/nodeuo-originals/art/wraith.png';
    const equipment = 'gfxv2/ai4x/hd/mobiles/cap.png';
    manager.graphicsVersion = 'originals';
    manager.mobilesAtlas = { bodies: { [body]: { actions: { 4: clip(equipment) } } },
      mobTypes: { [body]: { type: 'EQUIPMENT' } }, aliases: {} };
    manager._originalCreatureAnimations = new Map([[body, { name: 'Wraith', type: 'MONSTER', flags: 0x10000,
      actions: { 4: clip(original), 25: clip(original) } }]]);
    vi.spyOn(manager, '_loadCustomMobileFrame').mockImplementation(async (info, key) => {
      manager._mobileTextures.set(key, info.meta);
      return info.meta;
    });
    expect(manager.mobileBodyInfo(body).type).toBe('MONSTER');
    expect(manager.mobileBodyInfo(body, true).type).toBe('EQUIPMENT');
    expect(manager.mobileActionExists(body, 25, 0)).toBe(true);
    expect(manager.mobileActionExists(body, 25, 0, true)).toBe(false);
    await manager.prefetchMobileCycle(body, 4, 0);
    await manager.prefetchMobileCycle(body, 4, 0, true);
    expect(manager.mobileFrameTextureSync(body, 4, 0, 0).customFile).toBe(original);
    expect(manager.mobileFrameTextureSync(body, 4, 0, 0, true).customFile).toBe(equipment);
    expect((await manager.mobileFrameTexture(body, 4, 0, 0, true)).customFile).toBe(equipment);
    expect((await manager.mobileFrameTexture(body, 4, 0, 0)).customFile).toBe(original);
    expect(manager._mobileTextures.size).toBe(2);
    const scopedEquipment = '/custom/nodeuo-originals/art/cap.png';
    manager._originalEquipmentAnimations = new Map([[body,{ name:'Cap',type:'EQUIPMENT',
      actions:{ 4:clip(scopedEquipment) } }]]);
    await manager.prefetchMobileCycle(body,4,0,400);
    expect(manager.mobileFrameTextureSync(body,4,0,0,400).customFile).toBe(scopedEquipment);
    expect(manager.mobileFrameTextureSync(body,4,0,0,606).customFile).toBe(scopedEquipment);
    expect(manager.mobileFrameTextureSync(body,4,0,0,666).customFile).toBe(equipment);
    expect(manager.mobileFrameTextureSync(body,4,0,0).customFile).toBe(original);
    expect(manager._mobileTextures.size).toBe(3);
    manager.graphicsVersion = 'classic';
    expect(manager.mobileFrameTextureSync(body,4,0,0,400).customFile).toBe(equipment);
  });
  it('picks the native female Gargish apparel conversions and preserves dyed hues', () => {
    const configure = mode => {
      const manager = new assets.constructor();
      manager.graphicsVersion = mode;
      manager.mobilesAtlas = { equipConv: { 667: {
        1049: { animBody: 1048, gump: 1048, hue: 34 },
        1051: { animBody: 1050, gump: 1050, hue: 0 },
        1058: { animBody: 1057, gump: 1057, hue: 0 },
        1251: { animBody: 1252, gump: 61252, hue: 0 },
      } } };
      manager.tiledata = { statics: {
        0x41d8: { animId: 1049 }, 0x41d9: { animId: 1049 }, 0x42de: { animId: 1051 },
        0x457e: { animId: 1058 }, 0x4ba0: { animId: 1251 }, 0x45a4: { animId: 1056 },
      } };
      return manager;
    };
    const originals = configure('originals');
    expect(originals.resolveEquipAnim(667, 0x41d8, 1161)).toEqual({ animBody: 1048, hue: 1161 });
    expect(originals.resolveEquipAnim(667, 0x41d9)).toEqual({ animBody: 1048, hue: 34 });
    expect(originals.resolveEquipAnim(667, 0x42de).animBody).toBe(1050);
    expect(originals.resolveEquipAnim(667, 0x457e).animBody).toBe(1057);
    expect(originals.equipmentConversion(667, 0x4ba0).gump).toBe(61252);
    expect(originals.resolveEquipAnim(667, 0x45a4).animBody).toBe(1056);
    expect(originals.resolveEquipAnim(666, 0x41d8).animBody).toBe(1049);
    expect(configure('classic').resolveEquipAnim(667, 0x41d8)).toEqual({ animBody: 1048, hue: 34 });
  });
  it('uses Gargish armor only for the matching item and wearer despite a shared animation bank', async () => {
    const manager = new assets.constructor();
    const body = 585;
    const armor = '/custom/nodeuo-originals/art/armguard.png';
    const stock = 'gfxv2/ai4x/hd/mobiles/legacy.png';
    const row = { file: armor, scale:4, w:18, h:28, cx:4, cy:5 };
    const dirs = Object.fromEntries(Array.from({ length:5 }, (_, direction) => [direction, [row, null]]));
    const descriptor = { name:'Gargish leather arms', type:'EQUIPMENT', items:[0x301,0x4047], actions:{ 4:{ dirs } } };
    const scope = parseOriginalEquipmentAnimation(body, descriptor);
    expect(scope.actions[4].dirs[0][1]).toBeNull();
    const { 4: rear, ...otherDirections } = dirs;
    expect(rear).toHaveLength(2);
    const partial = parseOriginalEquipmentAnimation(body, { ...descriptor, actions:{ 4:{ dirs:otherDirections } } });
    expect(partial.actions[4].dirs[4]).toBeUndefined();
    expect(parseOriginalEquipmentAnimation(body, { ...descriptor, actions:{ 4:{ dirs:{ ...dirs, 5:[row] } } } })).toBeNull();
    expect(parseOriginalEquipmentAnimation(body, { ...descriptor, items:[0x2555,0x4047] })).toBeNull();
    manager.graphicsVersion = 'originals';
    manager.mobilesAtlas = { bodies:{ [body]:{ actions:{ 4:{ dirs:{ 0:[
      { ...row, file:undefined, customFile:stock }, null,
    ] } } } } }, mobTypes:{ [body]:{ type:'EQUIPMENT' } }, aliases:{} };
    manager._originalEquipmentAnimations = new Map([[body,scope]]);
    vi.spyOn(manager, '_loadCustomMobileFrame').mockImplementation(async (info, key) => {
      manager._mobileTextures.set(key, info.meta);
      return info.meta;
    });
    const genuine = manager.equipmentArtContext(body, 666, 0x4047);
    const unrelated = manager.equipmentArtContext(body, 666, 0x2555);
    expect(genuine).toBe(scope);
    expect(unrelated).toBe(666);
    expect(manager.equipmentArtContext(body, 400, 0x4047)).toBe(400);
    await manager.prefetchMobileCycle(body, 4, 0, unrelated);
    await manager.prefetchMobileCycle(body, 4, 0, genuine);
    expect(manager.mobileFrameTextureSync(body, 4, 0, 0, unrelated).customFile).toBe(stock);
    expect(manager.mobileFrameTextureSync(body, 4, 0, 0, genuine).customFile).toBe(armor);
    expect(manager.mobileFrameTextureSync(body, 4, 0, 1, genuine)).toBeNull();
    manager.graphicsVersion = 'classic';
    expect(manager.equipmentArtContext(body, 666, 0x4047)).toBe(666);
    expect(manager.mobileFrameTextureSync(body, 4, 0, 0, genuine).customFile).toBe(stock);
  });
  it('uses an elf scope for complete player actions, with separate 605 equipment and native fallback', async () => {
    const manager = new assets.constructor();
    const body = 605;
    const file = '/custom/nodeuo-originals/art/elf.png';
    const row = { file, scale: 4, w: 23, h: 60, cx: 11, cy: -4 };
    const dirs = Object.fromEntries(Array.from({ length: 5 }, (_, direction) => [direction, [row]]));
    const source = { type: 'HUMAN', name: 'Elf', actions: { 4: { dirs } } };
    const elf = parseOriginalCreatureAnimation(body, source);
    expect(elf).toMatchObject({ type: 'HUMAN', nativeFallback: true });
    expect(parseOriginalCreatureAnimation(606, source)).not.toBeNull();
    expect(parseOriginalCreatureAnimation(400, source)).toBeNull();
    expect(parseOriginalCreatureAnimation(body, { ...source, flags: 0x10000 })).toBeNull();
    expect(parseOriginalCreatureAnimation(body, { ...source, actions: { 4: { dirs: { ...dirs, 1: [row, row] } } } })).toBeNull();

    const stock = 'gfxv2/ai4x/hd/mobiles/077/stock.png';
    const attack = 'gfxv2/ai4x/hd/mobiles/077/attack.png';
    const clip = customFile => ({ dirs: { 0: [{ ...row, customFile }] } });
    manager.graphicsVersion = 'originals';
    manager.mobilesAtlas = { bodies: { [body]: { actions: { 4: clip(stock), 9: clip(attack) } } },
      mobTypes: { [body]: { type: 'HUMAN' } }, aliases: {} };
    manager.tiledata = { statics: { 0x256a: { animId: body, layer: 2 } } };
    manager._originalCreatureAnimations = new Map([[body, elf]]);
    vi.spyOn(manager, '_loadCustomMobileFrame').mockImplementation(async (info, key) => {
      manager._mobileTextures.set(key, info.meta);
      return info.meta;
    });
    expect(manager.resolveEquipAnim(400, 0x256a).animBody).toBe(body);
    expect(manager.mobileActionExists(body, 9, 0)).toBe(true);
    await Promise.all([manager.prefetchMobileCycle(body, 4, 0), manager.prefetchMobileCycle(body, 4, 0, 400),
      manager.prefetchMobileCycle(body, 9, 0)]);
    expect(manager.mobileFrameTextureSync(body, 4, 0, 0).customFile).toBe(file);
    expect(manager.mobileFrameTextureSync(body, 4, 0, 0, 400).customFile).toBe(stock);
    expect(manager.mobileFrameTextureSync(body, 9, 0, 0).customFile).toBe(attack);
    expect(manager._mobileTextures.size).toBe(3);
    manager.graphicsVersion = 'classic';
    expect(manager.mobileFrameTextureSync(body, 4, 0, 0).customFile).toBe(stock);
    expect(manager.mobileFrameTextureSync(body, 9, 0, 0).customFile).toBe(attack);
  });
  it('accepts complete ghost idle and locomotion without taking over other body or mode routes', async () => {
    const manager = new assets.constructor();
    const body = 402;
    const file = '/custom/nodeuo-originals/art/ghost.png';
    const row = { file, scale: 4, w: 40, h: 62, cx: 20, cy: -4 };
    const dirs = Object.fromEntries(Array.from({ length: 5 }, (_, direction) => [direction, Array(10).fill(row)]));
    const source = { type: 'HUMAN', name: 'Ash shroud', actions: { 0: { dirs }, 2: { dirs }, 4: { dirs } } };
    const ghost = parseOriginalCreatureAnimation(body, source);
    expect(ghost).toMatchObject({ type: 'HUMAN', nativeFallback: true });
    expect(parseOriginalCreatureAnimation(403, source)).not.toBeNull();
    expect(parseOriginalCreatureAnimation(607, source)).toBeNull();
    expect(parseOriginalCreatureAnimation(body, { ...source, actions: { 4: { dirs } } })).toBeNull();
    expect(parseOriginalCreatureAnimation(body, { ...source, actions: { ...source.actions, 9: { dirs } } })).toBeNull();

    manager.graphicsVersion = 'originals';
    manager.mobilesAtlas = { bodies: {}, aliases: {} };
    manager._originalCreatureAnimations = new Map([[body, ghost]]);
    vi.spyOn(manager, '_loadCustomMobileFrame').mockImplementation(async (info, key) => {
      manager._mobileTextures.set(key, info.meta);
      return info.meta;
    });
    await manager.prefetchMobileCycle(body, 2, 2);
    expect(manager.mobileFrameTextureSync(body, 2, 2, 9).customFile).toBe(file);
    expect(manager.mobileFrameTextureSync(body, 2, 2, 9, 400)).toBeNull();
    expect(manager.mobileActionExists(body, 16, 2)).toBe(false);
    manager.graphicsVersion = 'classic';
    expect(manager.mobileFrameTextureSync(body, 2, 2, 9)).toBeNull();
  });
  it('requires every native phase in a scoped Gargoyle body action', () => {
    const row = { file: '/custom/nodeuo-originals/art/gargoyle.png', scale: 4, w: 83, h: 75, cx: 63, cy: -8 };
    const dirs = Object.fromEntries(Array.from({ length: 5 }, (_, direction) => [direction, Array(10).fill(row)]));
    const source = { type: 'HUMAN', name: 'Gargoyle', actions: { 4: { dirs } } };
    expect(parseOriginalCreatureAnimation(666, source)).toMatchObject({ type: 'HUMAN', nativeFallback: true });
    expect(parseOriginalCreatureAnimation(667, source)).not.toBeNull();
    expect(parseOriginalCreatureAnimation(666, { ...source, actions: { 4: { dirs: { ...dirs, 2: dirs[2].slice(1) } } } })).toBeNull();
    expect(parseOriginalCreatureAnimation(666, { ...source, actions: { 64: { dirs } } })).toBeNull();
  });
  it('keeps extended art IDs separate from low IDs and supports their shard paths', () => {
    expect(originalArtShardKey('gfxv2/ai4x/hd/static/100ff.png')).toBe('static/100');
    expect(originalArtShardKey('gfxv2/ai4x/hd/static/1001.png')).toBe('static/10');
    const mobileKey = originalArtShardKey('gfxv2/ai4x/hd/mobiles/049/1105-3584-25-72.png');
    expect(mobileKey).toMatch(/^mobiles\/049-0[0-7]$/);
    expect(validOriginalArtShardPath(originalArtShardPath('static/100', 'a'.repeat(16)), 'static/100')).toBe(true);
    expect(validOriginalArtShardPath(originalArtShardPath(mobileKey, 'a'.repeat(16)), mobileKey)).toBe(true);
  });
  it('ignores unsafe or mismatched art shards and avoids repeated failed requests', async () => {
    const source = 'gfxv2/ai4x/hd/static/4001.png';
    const fetch = vi.fn(async () => Response.json({
      schemaVersion: 1, format: 'nodeuo.original-art-shard', key: 'static/41', replacements: { [source]: {} },
    }));
    vi.stubGlobal('fetch', fetch);
    const record = { file: '/custom/nodeuo-originals/manifests/../unsafe.json' };
    const manager = { _originalArt: { schemaVersion: 2, shards: { 'static/40': record } } };
    expect(await originalArtReplacement(manager, source)).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
    record.file = originalArtShardPath('static/40', 'a'.repeat(16));
    await Promise.all(Array.from({ length: 20 }, () => originalArtReplacement(manager, source)));
    expect(await originalArtReplacement(manager, source)).toBeUndefined();
    expect(fetch).toHaveBeenCalledOnce();
  });
  it('loads a direct Originals frame with its logical size and disposes its texture', async () => {
    const authoredFile = '/custom/nodeuo-originals/art/frame.png';
    const canvas = document.createElement('canvas'); canvas.width = 8; canvas.height = 12;
    canvas.close = vi.fn();
    vi.stubGlobal('createImageBitmap', vi.fn(async () => canvas));
    const fetch = vi.fn(async () => new Response(new Blob(['image']), { headers: { 'content-type': 'image/png' } }));
    vi.stubGlobal('fetch', fetch);
    const manager = { graphicsVersion: 'originals', _gfxV2Revision: 'source-revision',
      gfxV2Stats: { requests: 0, decoded: 0, liveTextures: 0, liveBytes: 0, peakBytes: 0 } };
    const texture = await loadGfxV2Texture(manager, authoredFile, { scale: 4, width: 2, height: 3 });
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([`${authoredFile}?v=source-revision`]);
    expect(texture.width).toBe(2); expect(texture.height).toBe(3);
    expect(texture.source.resolution).toBe(4);
    disposeGfxV2Texture(manager, texture);
    expect(canvas.close).toHaveBeenCalledOnce();
    expect(manager.gfxV2Stats.liveBytes).toBe(0);
  });

  it.each(['headers', 'body'])('aborts stalled image %s and retries once outside the HTTP cache', async phase => {
    vi.useFakeTimers();
    const image = () => new Response(new Blob(['valid']), { headers: { 'content-type': 'image/png' } });
    const abortable = signal => new Promise((_, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason), { once: true });
    });
    const fetch = vi.fn().mockImplementationOnce((_, { signal }) => {
      if (phase === 'headers') return abortable(signal);
      return Promise.resolve({ ok: true, headers: new Headers({ 'content-type': 'image/png' }),
        blob: () => abortable(signal) });
    }).mockImplementation(image);
    vi.stubGlobal('fetch', fetch);
    const bitmap = document.createElement('canvas');
    bitmap.width = 8; bitmap.height = 12;
    const decode = vi.fn(async () => bitmap);
    vi.stubGlobal('createImageBitmap', decode);
    const manager = { graphicsVersion: 'originals',
      gfxV2Stats: { requests: 0, decoded: 0, liveTextures: 0, liveBytes: 0, peakBytes: 0 } };
    const file = '/custom/nodeuo-originals/art/frame.png';
    const loading = loadGfxV2Texture(manager, file, { scale: 4, width: 2, height: 3 });
    await vi.advanceTimersByTimeAsync(5999);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(decode).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect((await loading)._uoGfxV2File).toBe(file);
    expect(fetch.mock.calls[0][1].signal.aborted).toBe(true);
    expect(fetch.mock.calls[1][1]).toMatchObject({ cache: 'reload', signal: { aborted: false } });
    expect(decode).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('starts transport deadlines after admission and prioritizes a visible mobile over pending terrain', async () => {
    vi.useFakeTimers();
    const pending = new Map();
    const fetch = vi.fn((url, { signal }) => new Promise(resolve => {
      pending.set(String(url).split('?')[0], { resolve, signal });
    }));
    vi.stubGlobal('fetch', fetch);
    vi.stubGlobal('createImageBitmap', vi.fn(async () => Object.assign(document.createElement('canvas'), {
      width: 8, height: 12,
    })));
    const manager = { graphicsVersion: 'originals',
      gfxV2Stats: { requests: 0, decoded: 0, liveTextures: 0, liveBytes: 0, peakBytes: 0 } };
    const root = '/custom/nodeuo-originals/art';
    const terrain = Array.from({ length: 7 }, (_, index) => `${root}/lands/00/ground-${index}.png`);
    const mobile = `${root}/mob.png`;
    const options = { scale: 4, width: 2, height: 3 };
    const textures = Promise.all([...terrain.map(file => loadGfxV2Texture(manager, file, options)),
      loadGfxV2Texture(manager, mobile, { ...options, mobile: true }),
      loadGfxV2Texture(manager, terrain[6], options)]);
    const finish = file => pending.get(file).resolve(
      new Response(new Blob(['valid']), { headers: { 'content-type': 'image/png' } }));
    await vi.advanceTimersByTimeAsync(5_000);
    expect(fetch).toHaveBeenCalledTimes(6);
    finish(terrain[0]);
    await vi.advanceTimersByTimeAsync(0);
    expect(pending.has(mobile)).toBe(true);
    expect(pending.has(terrain[6])).toBe(false);
    terrain.slice(1, 6).forEach(finish);
    await vi.advanceTimersByTimeAsync(2_000);
    expect(pending.get(mobile).signal.aborted).toBe(false);
    expect(pending.get(terrain[6]).signal.aborted).toBe(false);
    finish(mobile);
    finish(terrain[6]);
    await vi.advanceTimersByTimeAsync(0);
    for (const texture of await textures) disposeGfxV2Texture(manager, texture);
    expect(fetch).toHaveBeenCalledTimes(8);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('does not retry definitive HTTP or decoding failures', async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(new Response(null, { status: 404 }))
      .mockResolvedValueOnce(new Response(new Blob(['bad png']), { headers: { 'content-type': 'image/png' } }));
    vi.stubGlobal('fetch', fetch);
    vi.stubGlobal('createImageBitmap', vi.fn(async () => { throw new Error('invalid bitmap'); }));
    const manager = { graphicsVersion: 'originals', gfxV2Stats: { requests: 0 } };
    const options = { scale: 4, width: 2, height: 3 };
    const file = '/custom/nodeuo-originals/art/frame.png';
    await expect(loadGfxV2Texture(manager, file, options)).rejects.toThrow('image 404');
    await expect(loadGfxV2Texture(manager, file, options)).rejects.toThrow('invalid bitmap');
    expect(fetch).toHaveBeenCalledTimes(2);
  });
  it('limits missing animation retries across render frames and retries after the delay', async () => {
    vi.useFakeTimers(); vi.setSystemTime(10000);
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const fetch = vi.fn(async () => new Response('', { status: 404 })); vi.stubGlobal('fetch', fetch);
    const manager = { graphicsVersion: 'originals', gfxV2Stats: { requests: 0, failures: 0 }, _mobileTextures: new Map(),
      _customMobileTextureLoads: new Map(), _gfxV2RetryAt: new Map(), _decodePool: { run: (_, task) => task() } };
    const info = { meta: { customScale: 4, customFile: '/custom/nodeuo-originals/art/missing.png', w: 26, h: 60 } };
    await loadCustomMobileFrame(manager, info, '400:0:0:0', 512);
    await Promise.all(Array.from({ length: 60 }, () => loadCustomMobileFrame(manager, info, '400:0:0:0', 512)));
    expect(fetch).toHaveBeenCalledTimes(1);
    vi.setSystemTime(16000);
    await loadCustomMobileFrame(manager, info, '400:0:0:0', 512);
    expect(fetch).toHaveBeenCalledTimes(2);
  });
  it('rejects an HTML fallback served with HTTP 200 instead of decoding it as a sprite', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('<!doctype html><title>Client</title>',
      { headers: { 'content-type': 'text/html' } })));
    const decode = vi.fn(); vi.stubGlobal('createImageBitmap', decode);
    const manager = { graphicsVersion: 'originals', gfxV2Stats: { requests: 0 } };
    await expect(loadGfxV2Texture(manager, '/custom/nodeuo-originals/art/000c.png',
      { scale: 4, width: 260, height: 237 })).rejects.toThrow(/missing or invalid content type.*000c.png/);
    expect(decode).not.toHaveBeenCalled();
  });
  it('defaults to Classic and persists a valid graphics choice', () => {
    expect(graphicsVersion()).toBe('classic');
    saveGraphicsVersion('originals'); expect(graphicsVersion()).toBe('originals');
    saveGraphicsVersion('classic'); expect(graphicsVersion()).toBe('classic');
    saveGraphicsVersion('gfxv2');
    expect(localStorage.getItem('uo.graphicsVersion')).toBe('classic');
  });
  it('migrates a retired remaster preference to Classic', () => {
    localStorage.setItem('uo.graphicsVersion', 'gfxv2');
    expect(graphicsVersion()).toBe('classic');
    expect(localStorage.getItem('uo.graphicsVersion')).toBe('classic');
  });
  it('resolves a retired query to Classic', () => {
    saveGraphicsVersion('originals');
    vi.stubGlobal('location', { href: 'http://localhost/?graphicsVersion=gfxv2' });
    expect(graphicsVersion()).toBe('classic');
  });
  it('does not offer a partial build', async () => {
    respond({ ...catalog, complete: false }); expect(await gfxV2Catalog()).toBeNull();
    respond(catalog); expect(await gfxV2Catalog()).toMatchObject({ complete: true });
  });
  it.each(['missing', 'incomplete', 'offline', 'wrong scale', 'missing Originals index'])(
    'restores Classic when the remembered Originals pack is unavailable (%s)', async state => {
    saveGraphicsVersion('originals');
    vi.stubGlobal('fetch', vi.fn(async url => {
      if (state === 'offline') throw new Error('offline');
      if (state === 'missing' || url === '/custom/nodeuo-originals/index.json') return new Response(null, { status: 404 });
      if (state === 'incomplete') return Response.json({ ...catalog, complete: false });
      if (state === 'wrong scale') return Response.json({ ...catalog, scale: 2 });
      return Response.json(catalog);
    }));
    const manager = { graphicsVersion: graphicsVersion() };
    expect(await initializeGfxV2(manager, ['gump'])).toBeNull();
    expect(manager.graphicsVersion).toBe('classic');
    expect(localStorage.getItem('uo.graphicsVersion')).toBe('classic');
    expect(manager._gfxV2KindLoads).toBeUndefined();
  });
  it('maps local static IDs without changing logical size or overriding custom shard art', async () => {
    respondPacks();
    fetchJson.mockResolvedValue({ tiles: { 16396: { file: 'gfxv2/ai4x/hd/static/400c.png', w: 45, h: 74, scale: 4 } } });
    const manager = { graphicsVersion: 'originals', _assetOverrides: { static: new Map() } };
    await initializeGfxV2(manager, ['static']);
    expect(manager._assetOverrides.static.get(12)).toMatchObject({ width: 45, height: 74, scale: 4, gfxV2: true });
    manager._assetOverrides.static.set(12, { file: 'custom/unique.png', width: 9, height: 9 });
    await initializeGfxV2(manager, ['static']);
    expect(manager._assetOverrides.static.get(12).file).toBe('custom/unique.png');
  });
  it('separates high local static IDs from extracted static IDs', async () => {
    respondPacks();
    const file = id => `gfxv2/ai4x/hd/static/${id.toString(16)}.png`;
    const entry = (id, w, h) => ({ file: file(id), w, h, scale: 4 });
    fetchJson.mockResolvedValue({ tiles: {
      12: entry(12, 12, 12),
      13: entry(13, 13, 14),
      [0x400c]: entry(0x400c, 44, 54),
      [0x4dea]: entry(0x4dea, 40, 84),
      [0x8dea]: entry(0x8dea, 46, 46),
      [0x100ff]: entry(0x100ff, 14, 25),
      [0x10100]: entry(0x10100, 25, 14),
    } });
    const shard = { file: 'custom/explicit-wall.png', width: 31, height: 90 };
    const overrides = new Map([[0xc0ff, shard]]);
    const manager = { graphicsVersion: 'originals', _assetOverrides: { static: overrides } };
    await initializeGfxV2(manager, ['static']);
    expect(overrides.get(12)).toMatchObject({ file: file(0x400c), width: 44, height: 54, gfxV2: true });
    expect(overrides.get(13)).toMatchObject({ file: file(13), width: 13, height: 14 });
    expect(overrides.get(0x0dea)).toMatchObject({ file: file(0x4dea), width: 40, height: 84 });
    expect(overrides.get(0x4dea)).toMatchObject({ file: file(0x8dea), width: 46, height: 46, sampling: 'linear' });
    expect(overrides.get(0xc0ff)).toBe(shard);
    expect(overrides.get(0xc100)).toMatchObject({ file: file(0x10100), width: 25, height: 14 });
    expect(overrides.has(0x8dea)).toBe(false);
  });
  it('keeps the paperdoll lookup key and its logical size in versioned metadata', async () => {
    respondPacks({ ...catalog, finishedAt: 'revision-4x', metadata: { gump: `${supportRoot}/metadata/gump.json` } });
    fetchJson.mockResolvedValue({ tiles: { 12: { file: gumpKey, w: 260, h: 237, scale: 4 } } });
    const manager = { graphicsVersion: 'originals', _assetOverrides: { gump: new Map() } };
    await initializeGfxV2(manager, ['gump']);
    expect(manager._assetOverrides.gump.get(12)).toMatchObject({
      file: gumpKey, width: 260, height: 237, scale: 4,
    });
    expect(fetchJson).toHaveBeenCalledWith(`/assets/${supportRoot}/metadata/gump.json?v=revision-4x`);
  });
});

describe('NodeUO Originals graphics mode', () => {
  it('selects the registered Gargish falls while keeping native groups absent from the scope', () => {
    const manager = new assets.constructor();
    const female = { nativeFallback: true, actions: { 21: {}, 22: {} } };
    const male = { nativeFallback: true, actions: { 21: {}, 22: {} } };
    manager.graphicsVersion = 'originals';
    manager._originalCreatureAnimations = new Map([[667, female], [666, male]]);
    expect(manager._specificMobileBody(667, false, 21)).toBe(female);
    expect(manager._specificMobileBody(667, false, 22)).toBe(female);
    expect(manager._specificMobileBody(666, false, 21)).toBe(male);
    expect(manager._specificMobileBody(666, false, 22)).toBe(male);
    expect(manager._specificMobileBody(666, false, 9)).toBeUndefined();
    manager.graphicsVersion = 'classic';
    expect(manager._specificMobileBody(667, false, 21)).toBeUndefined();
  });

  const source = 'gfxv2/ai4x/hd/land/0003.png';
  const originalFile = '/custom/nodeuo-originals/art/river-moss-4x.png';
  const original = { file: originalFile, w: 44, h: 44, scale: 4 };
  const originalArt = { schemaVersion: 1, format: 'nodeuo.original-art', replacements: { [source]: original } };
  const base = { ...catalog, scale: 4, finishedAt: 'base', metadata: { land: `${supportRoot}/metadata/land.json` } };
  const decode = (width = 176, height = 176) => {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    canvas.close = vi.fn();
    vi.stubGlobal('createImageBitmap', vi.fn(async () => canvas));
  };
  const createManager = () => ({ graphicsVersion: 'originals', _assetOverrides: { land: new Map() },
    gfxV2Stats: { requests: 0, decoded: 0, liveTextures: 0, liveBytes: 0, peakBytes: 0 } });

  it('opens a sharded Originals index without downloading shards until textures need them', async () => {
    const mobile = 'gfxv2/ai4x/hd/mobiles/049/1105-3584-25-72.png';
    expect(originalArtShardKey(mobile)).toMatch(/^mobiles\/049-0[0-7]$/);
    const shardPath = originalArtShardPath('land/00', 'a'.repeat(16));
    const mobileShard = originalArtShardPath(originalArtShardKey(mobile), 'b'.repeat(16));
    const index = { schemaVersion: 2, format: 'nodeuo.original-art', shards: {
      'land/00': { file: shardPath, count: 1 }, [originalArtShardKey(mobile)]: { file: mobileShard, count: 1 },
    } };
    const fetch = vi.fn(async url => {
      if (url === supportIndex) return Response.json(base);
      if (url === '/custom/nodeuo-originals/index.json') return Response.json(index);
      if (url === shardPath) return Response.json({ schemaVersion: 1, format: 'nodeuo.original-art-shard', key: 'land/00',
        replacements: { [source]: original } });
      return new Response('image', { headers: { 'content-type': 'image/png' } });
    });
    vi.stubGlobal('fetch', fetch);
    decode();
    const manager = createManager();
    await initializeGfxV2(manager, []);
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([supportIndex, '/custom/nodeuo-originals/index.json']);
    const [texture, metadata] = await Promise.all([
      loadGfxV2Texture(manager, source, { scale: 4, width: 44, height: 44 }), originalArtReplacement(manager, source),
    ]);
    expect(texture._uoGfxV2File).toBe(originalFile);
    expect(metadata).toEqual(original);
    expect(fetch.mock.calls.filter(([url]) => url === shardPath)).toHaveLength(1);
    expect(fetch.mock.calls.some(([url]) => url === mobileShard)).toBe(false);
    disposeGfxV2Texture(manager, texture);
  });

  it('bounds Originals shard residency and ignores invalid descriptor locations', async () => {
    const index = { schemaVersion: 2, shards: {} };
    const keysByFile = new Map();
    for (let number = 0x40; number < 0x68; number++) {
      const key = `static/${number.toString(16)}`, file = originalArtShardPath(key, 'a'.repeat(16));
      index.shards[key] = { file };
      keysByFile.set(file, key);
    }
    index.shards['land/00'] = { file: '/custom/nodeuo-originals/manifests/../unsafe.json' };
    const fetch = vi.fn(async file => Response.json({ schemaVersion: 1, format: 'nodeuo.original-art-shard',
      key: keysByFile.get(file), replacements: {} }));
    vi.stubGlobal('fetch', fetch);
    const manager = { _originalArt: index };
    expect(await originalArtReplacement(manager, source)).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
    for (let number = 0x40; number < 0x68; number++) await originalArtReplacement(manager, `gfxv2/ai4x/hd/static/${number.toString(16)}00.png`);
    expect(manager._originalArtShards.size).toBe(32);
    expect(manager._originalArtShardLoads.size).toBe(0);
    await originalArtReplacement(manager, 'gfxv2/ai4x/hd/static/4000.png');
    expect(fetch).toHaveBeenCalledTimes(41);
  });

  it('loads the original terrain at 4× and preserves shard overrides', async () => {
    const fetch = vi.fn(async url => {
      if (url === supportIndex) return Response.json(base);
      if (url === '/custom/nodeuo-originals/index.json') return Response.json(originalArt);
      return new Response('image', { headers: { 'content-type': 'image/png' } });
    });
    vi.stubGlobal('fetch', fetch);
    decode();
    fetchJson.mockResolvedValue({ tiles: {
      3: { file: source, w: 44, h: 44, scale: 4 },
      4: { file: 'gfxv2/ai4x/hd/land/0004.png', w: 44, h: 44, scale: 4 },
    } });
    const manager = createManager();
    const shardOverride = { file: 'shard/custom-land.png' };
    manager._assetOverrides.land.set(4, shardOverride);
    await initializeGfxV2(manager, ['land']);
    const record = manager._assetOverrides.land.get(3);
    const texture = await loadGfxV2Texture(manager, record.file, record);
    expect(texture.width).toBe(44);
    expect(texture.source.resolution).toBe(4);
    expect(texture._uoGfxV2File).toBe(originalFile);
    expect(manager._assetOverrides.land.get(4)).toBe(shardOverride);
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([
      supportIndex, '/custom/nodeuo-originals/index.json', `${originalFile}?v=base`,
    ]);
    disposeGfxV2Texture(manager, texture);
  });

  it('reports a missing published original to the caller without fetching retired pixels', async () => {
    const fetch = vi.fn(async () => new Response(null, { status: 404 }));
    vi.stubGlobal('fetch', fetch);
    const manager = { ...createManager(), _originalArt: originalArt };
    await expect(loadGfxV2Texture(manager, source, { scale: 4, width: 44, height: 44 })).rejects.toThrow('image 404');
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([`${originalFile}?v=`]);
  });

  it('skips missing or incompatible terrain replacements without fetching retired pixels', async () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    const manager = { ...createManager(), _originalArt: originalArt };
    const options = { scale: 4, width: 44, height: 44 };
    expect(await loadGfxV2Texture(manager, 'gfxv2/ai4x/hd/land/0004.png', options)).toBeNull();
    expect(await loadGfxV2Texture(manager, source, { ...options, width: 45 })).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('loads the authored frame after a transport timeout without caching a substitute', async () => {
    vi.useFakeTimers();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const stall = (_, { signal }) => new Promise((_, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason), { once: true });
    });
    const fetch = vi.fn().mockImplementationOnce(stall).mockImplementationOnce(stall)
      .mockImplementation(async () => new Response('image', { headers: { 'content-type': 'image/png' } }));
    vi.stubGlobal('fetch', fetch);
    decode();
    const manager = { ...createManager(), _originalArt: originalArt,
      _mobileTextures: new Map(), _customMobileTextureLoads: new Map(),
      _decodePool: { run: (_, task) => task() }, _capCache: vi.fn(), _cacheLimit: (_, max) => max };
    const info = { meta: { customFile: source, originalFile: `${supportRoot}/original/mobiles/000/boar.png`,
      customScale: 4, w: 44, h: 44, cx: 22, cy: 0 }, frameCount: 6 };
    const key = '34:0:0:0';

    const first = loadCustomMobileFrame(manager, info, key, 128);
    await vi.advanceTimersByTimeAsync(12000);
    expect(await first).toBeNull();
    expect(manager._mobileTextures.has(key)).toBe(false);
    expect(await loadCustomMobileFrame(manager, info, key, 128)).toBeNull();
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([`${originalFile}?v=`, `${originalFile}?v=`]);

    await vi.advanceTimersByTimeAsync(6000);
    const frame = await loadCustomMobileFrame(manager, info, key, 128);
    expect(frame?.texture._uoGfxV2File).toBe(originalFile);
    expect(manager._mobileTextures.get(key)).toBe(frame);
    disposeGfxV2Texture(manager, frame.texture);
  });

  it.each(['authored', 'missing', 'corrupt', 'unmapped'])('uses the correct mobile frame geometry when the replacement is %s', async state => {
    const customFile = 'gfxv2/ai4x/hd/mobiles/000/boar.png';
    const nativeFile = `${supportRoot}/original/mobiles/000/boar.png`;
    const serializedNativeFile = state === 'unmapped' ? 'gfxv2/original/mobiles/000/boar.png' : nativeFile;
    const originalGeometry = { w: 50, h: 22, cx: 25, cy: -3 };
    const baseGeometry = { w: 44, h: 44, cx: 12, cy: 0 };
    const useAuthored = state === 'authored';
    const geometry = useAuthored ? originalGeometry : baseGeometry;
    const scale = useAuthored ? 4 : 1;
    const fetch = vi.fn(async url => state === 'missing' && url.startsWith(originalFile)
      ? new Response('', { status: 404 })
      : new Response('image', { headers: { 'content-type': 'image/png' } }));
    vi.stubGlobal('fetch', fetch);
    decode(geometry.w * scale, geometry.h * scale);
    if (state === 'corrupt') globalThis.createImageBitmap.mockRejectedValueOnce(new Error('invalid bitmap'));
    const manager = { ...createManager(), _originalArt: { replacements: {
      ...(state !== 'unmapped' && { [customFile]: { ...original, ...originalGeometry } }),
    } }, _mobileTextures: new Map(), _customMobileTextureLoads: new Map(),
    _decodePool: { run: (_, task) => task() }, _capCache: vi.fn(), _cacheLimit: (_, max) => max };
    const info = { meta: { customFile, originalFile: serializedNativeFile, customScale: 4, ...baseGeometry }, frameCount: 8 };
    const frame = await loadCustomMobileFrame(manager, info, '34:0:0:0', 128);
    expect(frame).toMatchObject({ ...geometry, frameCount: 8 });
    expect(frame.texture.width).toBe(geometry.w);
    expect(frame.texture.height).toBe(geometry.h);
    expect(frame.texture.source.resolution).toBe(scale);
    expect(frame.texture._uoGfxV2File).toBe(useAuthored ? originalFile : nativeFile);
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([
      ...(state === 'unmapped' ? [] : [`${originalFile}?v=`]),
      ...(useAuthored ? [] : [`/assets/${nativeFile}?v=`]),
    ]);
    expect(info.meta).toMatchObject(baseGeometry);
    disposeGfxV2Texture(manager, frame.texture);
  });
});
