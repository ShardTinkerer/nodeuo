// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Container, Texture } from 'pixi.js';
import { assets } from '../src/assets/asset-manager.js';
import { world } from '../src/world/world.js';
import { MobileRenderer } from '../src/renderer/mobile-renderer.js';
import { profile } from '../src/managers/profile-manager.js';
import { bus } from '../src/core/event-bus.js';
import { targetManager } from '../src/managers/target-manager.js';

function enhanced() {
  const read = profile.get.bind(profile);
  vi.spyOn(profile, 'get').mockImplementation((path) => (path === 'video.enhanced2D' ? true : read(path)));
}
function mount() {
  world.equipOnMobile(player, 25, { serial: 0x40100025, itemId: 0x3e9f, hue: 0 });
}
const serial = 0x16a8;
const bodies = [];
let renderer, player, previous, frameCalls, clock, waiting, textures;
function join(i) {
  const mob = Object.assign(world.ensureMobile(serial + i), {
    body: 400,
    map: 1,
    direction: 4,
    isPlayer: !i,
  });
  bodies.push(mob);
  for (const layer of [3, 5, 6, 9, 11, 13, 17, 19, 20, 22]) {
    world.equipOnMobile(mob, layer, { serial: 0x4000ab00 + i * 32 + layer, itemId: 500 + layer, hue: 0 });
  }
  return mob;
}
function tick(ms = 16) {
  renderer.update(0, (clock += ms));
  return renderer.sprites.get(serial);
}

beforeEach(() => {
  previous = {
    player: world.player,
    graphics: assets.graphicsVersion,
    atlas: assets.mobilesAtlas,
    revision: assets.mobileRevision,
    lastTarget: targetManager.lastTarget,
    lastAttack: targetManager.lastAttack,
  };
  assets.graphicsVersion = 'classic';
  renderer = new MobileRenderer(new Container());
  world.player = player = join(0);
  frameCalls = 0;
  clock = 1000;
  waiting = new Set();
  textures = new Map();
  vi.spyOn(assets, 'resolveEquipAnim').mockImplementation((b, id, hue) => ({ animBody: id, hue }));
  vi.spyOn(assets, 'isMobileBodyMetadataReady').mockReturnValue(true);
  vi.spyOn(assets, 'mobileActionExists').mockReturnValue(true);
  vi.spyOn(assets, 'prefetchMobileCycle').mockResolvedValue();
  vi.spyOn(assets, 'mobileFrameTextureSync').mockImplementation((body, action, direction, frame) => {
    frameCalls++;
    if (waiting.has(body)) return null;
    const key = [body, action, direction, frame].join('/');
    if (!textures.has(key)) textures.set(key, new Texture({ source: Texture.WHITE.source }));
    return { texture: textures.get(key), w: 24, h: 60, cx: 12, cy: -4, frameCount: body === 200 ? 10 : 5 };
  });
});
afterEach(() => {
  renderer.destroy();
  for (const mob of bodies) world.removeEntity(mob.serial);
  bodies.length = 0;
  for (const tex of textures.values()) tex.destroy(false);
  world.player = previous.player;
  assets.graphicsVersion = previous.graphics;
  assets.mobilesAtlas = previous.atlas;
  assets.mobileRevision = previous.revision;
  targetManager.lastTarget = previous.lastTarget;
  targetManager.lastAttack = previous.lastAttack;
  vi.restoreAllMocks();
});

describe('2D crowd continuity', () => {
  it.each(['classic', 'originals'])('reuses unchanged equipment at a crowded stop in %s', (pack) => {
    assets.graphicsVersion = pack;
    for (let i = 1; i < 72; i++) join(i);
    const visual = tick();
    expect(renderer.sprites.size).toBe(72);
    for (let i = 0; i < 8; i++) tick();
    frameCalls = 0;
    const start = performance.now();
    for (let i = 0; i < 120; i++) tick();
    if (process.env.NODEUO_PLAZA) console.log(pack, frameCalls, (performance.now() - start).toFixed(2));
    expect(frameCalls).toBe(0);
    player.direction = 2;
    tick();
    expect(visual._equipSprites.get(22).scale.x).toBe(-1);
    world.equipOnMobile(player, 22, { serial: 0x40100022, itemId: 522, hue: 73 });
    tick();
    expect(visual._equipSprites.get(22)._uoMobileDye).toBe(73);
  });
  it.each(['classic', 'originals'])(
    'publishes the first cloth and body together in %s without waiting indefinitely',
    (pack) => {
      enhanced();
      assets.graphicsVersion = pack;
      waiting.add(522);
      const vis = tick();
      expect(vis._sprite).toBeNull();
      waiting.clear();
      tick();
      expect(vis._sprite.visible).toBe(true);
      expect(vis._equipSprites.get(22).visible).toBe(true);
      const late = join(1);
      waiting.add(522);
      tick();
      tick(65);
      const delayed = renderer.sprites.get(late.serial);
      expect(delayed._sprite.visible).toBe(true);
      expect(delayed._equipSprites.has(22)).toBe(false);
      waiting.clear();
      tick();
      expect(delayed._equipSprites.get(22).visible).toBe(true);
    },
  );
  it('does not delay a combatant for an optional layer', () => {
    enhanced();
    player.warMode = true;
    waiting.add(522);
    expect(tick()._sprite.visible).toBe(true);
  });
  it('holds a complete mount through a cold turn and remaps stride before display', () => {
    enhanced();
    mount();
    const vis = tick();
    expect(vis._mountSprite.alpha).toBe(1);
    const body = vis._sprite.texture,
      horse = vis._mountSprite.texture;
    waiting.add(200);
    player.direction = 6;
    tick();
    expect(vis._sprite.texture).toBe(body);
    expect(vis._mountSprite.texture).toBe(horse);
    expect(vis._mountSprite.visible).toBe(true);
    waiting.clear();
    tick();
    expect(vis._sprite.texture).not.toBe(body);
    expect(vis._mountSprite.texture).not.toBe(horse);
    vis.markMoving(clock, true, 100);
    vis._anim.frame = 3;
    tick();
    expect(vis._mountAnim.frame).toBe(vis._anim.frame * 2);
    expect(vis._mountAnim.frame).toBeGreaterThan(0);
    tick(90);
    expect(vis._mountAnim.action).toBe('idle');
    expect(vis._anim.action).toBe('idle');
  });
  it('prepares just the final arrival and the predicted resting bank before the first stop', async () => {
    assets.mobilesAtlas = { bodies: {} };
    const frame = vi.spyOn(assets, 'mobileFrameTexture').mockResolvedValue(null);
    bus.emit('mobile:incoming', player);
    mount();
    bus.emit('mobile:equip', { mobile: player.serial });
    bus.emit('mobile:equip', { mobile: player.serial });
    await Promise.resolve();
    expect(frame.mock.calls.filter(([body]) => body === 400)).toEqual([[400, 25, 1, 0, false]]);
    expect(frame).toHaveBeenCalledWith(522, 25, 1, 0, 400);
    expect(frame.mock.calls.some(([body]) => body === 200)).toBe(true);
    frame.mockClear();
    tick();
    await Promise.resolve();
    expect(frame).not.toHaveBeenCalled();
    player.direction = 6;
    tick();
    await Promise.resolve();
    expect(frame).toHaveBeenCalledWith(400, 25, 3, 0, false);
  });
  it('reuses fully authored Originals frames and drops them on a new art index', () => {
    const file = '/custom/nodeuo-originals/fits/fit-400-aaaaaaaaaaaaaaaa.json';
    const frames = {};
    const before = {
      _originalArt: assets._originalArt,
      _originalWearableManifests: assets._originalWearableManifests,
      _mobileTextures: assets._mobileTextures,
    };
    try {
      assets.graphicsVersion = 'originals';
      assets._originalArt = { wearableFits: { 400: { file } } };
      assets._originalWearableManifests = new Map([[file, { fit: { file, wearer: 400, frames } }]]);
      assets._mobileTextures = new Map();
      vi.spyOn(assets, 'mobileRenderBody').mockImplementation((body) => body);
      vi.spyOn(assets, 'isNonVisualEquipment').mockReturnValue(false);
      for (const id of [400, ...[...player.equipment.values()].map((item) => item.itemId)]) {
        const rows = [];
        for (let i = 0; i < 5; i++) {
          const row = {
            file: '/custom/nodeuo-originals/art/400-' + id + '-' + i + '.png',
            scale: 4,
            w: 24,
            h: 60,
            cx: 12,
            cy: -4,
          };
          const texture = new Texture({ source: Texture.WHITE.source });
          textures.set(row.file, texture);
          assets._mobileTextures.set('wearable-fit:' + file + ':400:' + id + ':4:1:' + i, {
            ...row,
            texture,
          });
          rows.push(row);
        }
        frames[id] = { 4: { 1: rows } };
      }
      const vis = tick();
      expect(vis._sprite.texture).toBe(textures.get('/custom/nodeuo-originals/art/400-400-0.png'));
      expect(vis._equipSprites.get(22).texture).toBe(
        textures.get('/custom/nodeuo-originals/art/400-522-0.png'),
      );
      assets.resolveEquipAnim.mockClear();
      tick();
      expect(assets.resolveEquipAnim).not.toHaveBeenCalled();
      assets._originalArt = {};
      tick();
      expect(vis._resolvedFit).toBeNull();
      expect(vis._equipSprites.get(22).texture).toBe(textures.get('522/4/1/0'));
    } finally {
      Object.assign(assets, before);
    }
  });
  it('rechecks native frames after a same-pack art revision', () => {
    const vis = tick();
    frameCalls = 0;
    tick();
    expect(frameCalls).toBe(0);
    assets.mobileRevision++;
    tick();
    expect(frameCalls).toBe(11);
    expect(vis._equipSprites.size).toBe(10);
  });
  it('retires long-hidden actors in bounded slices without losing world state', () => {
    for (let i = 1; i <= 12; i++) join(i);
    tick();
    const old = renderer.sprites.get(serial + 1);
    for (const mob of bodies.slice(1)) {
      mob.x = 120;
      world.reindexMobile(mob, 0, 0, mob.map);
    }
    tick();
    expect(old.container.visible).toBe(false);
    tick(8100);
    expect(renderer.sprites.size).toBe(5);
    expect(old.container.destroyed).toBe(true);
    tick();
    expect(renderer.sprites.size).toBe(1);
    expect(world.mobiles.get(serial + 1)).toBe(bodies[1]);
    bodies[1].x = 0;
    world.reindexMobile(bodies[1], 120, 0, 1);
    tick();
    expect(renderer.sprites.get(serial + 1)._equipSprites.size).toBe(10);
  });
  it('keeps focus and combat distinct and respects an explicit 0xAA clear', () => {
    enhanced();
    const npc = join(1);
    targetManager.lastAttack = null;
    targetManager.lastTarget = { serial: npc.serial };
    tick();
    const vis = renderer.sprites.get(npc.serial);
    expect(vis._haloStyle).toBe('selected');
    const halo = vis._combatHalo;
    targetManager.confirmAttack(npc.serial);
    tick();
    expect(vis._haloStyle).toBe('attack');
    expect(vis._combatHalo).toBe(halo);
    targetManager.confirmAttack(0);
    tick();
    expect(vis._haloStyle).toBe('selected');
    targetManager.lastTarget = null;
    tick();
    expect(halo.visible).toBe(false);
  });
});
