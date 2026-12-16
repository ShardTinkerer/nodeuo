// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import { Container, Texture } from 'pixi.js';
import { assets } from '../src/assets/asset-manager.js';
import { MobileAnimation, resolveGroup, resolveRenderableGroup } from '../src/renderer/mobile-animation.js';
import { MobileRenderer } from '../src/renderer/mobile-renderer.js';
import { originalsGargoyleFlightAction } from '../src/assets/originals-fit-supplemental-actions.js';
import { world } from '../src/world/world.js';

describe('native frame cache under fitted art', () => {
  it('keeps shield defenses out of the archery groups on foot and in the saddle', () => {
    expect(resolveGroup(400, 'block')).toBe(8);
    expect(resolveGroup(400, 'dodge')).toBe(20);
    expect(resolveGroup(400, 'block', { isMounted: true })).toBe(25);
  });
  it('uses the death shroud for missing ghost banks without replacing real ghost art', () => {
    const manager = new assets.constructor();
    const shroud = { actions: { 4: { dirs: { 0: [{ w: 42, h: 69 }] } } } };
    manager.mobilesAtlas = { bodies: { 970: shroud }, aliases: {} };
    for (const body of [402, 403, 607, 608, 694, 695]) {
      expect(manager._mobileFrameMeta(body, 4, 0, 0)?.realBody).toBe(970);
      manager.mobilesAtlas.bodies[body] = { actions: { 4: { dirs: { 0: [{ w: 40, h: 80 }] } } } };
      expect(manager._mobileFrameMeta(body, 4, 0, 0)?.realBody).toBe(body);
    }
  });
  it.each(['sync', 'async'])('discards an evicted frame during a %s return to native art', async (kind) => {
    const anim = new MobileAnimation();
    anim.body = 666;
    const resolve = kind === 'sync' ? () => anim.resolveTextureSync() : () => anim.resolveTexture();
    const method = kind === 'sync' ? 'mobileFrameTextureSync' : 'mobileFrameTexture';
    const stock = new Texture({ source: Texture.WHITE.source });
    const replacement = new Texture({ source: Texture.WHITE.source });
    const frame = { texture: stock, w: 83, h: 75, cx: 39, cy: -6, frameCount: 5 };
    const lookup = vi.spyOn(assets, method).mockReturnValueOnce(frame)
      .mockReturnValueOnce(null).mockReturnValueOnce({ ...frame, texture: replacement });
    const prefetch = vi.spyOn(assets, 'prefetchMobileCycle').mockResolvedValue();
    try {
      expect((await resolve()).texture).toBe(stock);
      expect((await resolve()).texture).toBe(stock);
      expect(lookup).toHaveBeenCalledTimes(1);

      stock.destroy();
      expect(await resolve()).toBeNull();
      if (kind === 'sync') expect(prefetch).toHaveBeenCalledWith(666, 4, 0);
      expect(await resolve()).toEqual({
        texture: replacement, meta: { w: 83, h: 75, cx: 39, cy: -6 }, mirror: false,
      });
      expect(lookup).toHaveBeenCalledTimes(3);
      expect(anim.frame).toBe(0);
    } finally {
      lookup.mockRestore();
      prefetch.mockRestore();
      replacement.destroy();
    }
  });
});

describe('worn animation layers during streaming', () => {
  it.each(['classic', 'originals'])('drops the cape for a horse and restores it without an equipment packet (%s)', version => {
    const previousGraphics = assets.graphicsVersion;
    const previousPlayer = world.player;
    const renderer = new MobileRenderer(new Container());
    const mob = world.ensureMobile(0x735);
    const texture = new Texture({ source: Texture.WHITE.source });
    vi.spyOn(assets, 'mobileFrameTextureSync').mockReturnValue({ texture, w: 24, h: 60, cx: 12, cy: -4, frameCount: 1 });
    vi.spyOn(assets, 'resolveEquipAnim').mockReturnValue({ animBody: 468, hue: 0 });
    vi.spyOn(assets, 'prefetchMobileCycle').mockResolvedValue();
    try {
      assets.graphicsVersion = version;
      world.player = Object.assign(mob, { body: 400, map: 1, direction: 4, isPlayer: true });
      world.equipOnMobile(mob, 20, { itemId: 5397, serial: 0x40000735, hue: 0 });
      renderer.update(0, 1000);
      const sprite = renderer.sprites.get(mob.serial);
      expect(sprite._equipSprites.has(20)).toBe(true);
      mob.body = 0xc8;
      renderer.update(0, 1016);
      expect(sprite._equipSprites.size).toBe(0);
      expect(mob.equipment.has(20)).toBe(true);
      mob.body = 400;
      renderer.update(0, 1032);
      expect(sprite._equipSprites.get(20).visible).toBe(true);
    } finally {
      renderer.destroy();
      world.removeEntity(mob.serial);
      world.player = previousPlayer;
      assets.graphicsVersion = previousGraphics;
      texture.destroy();
      vi.restoreAllMocks();
    }
  });
  it.each(['originals', 'classic'])('keeps a nearby frame of the same clip in %s', (version) => {
    const previousGraphics = assets.graphicsVersion;
    const previousPlayer = world.player;
    const renderer = new MobileRenderer(new Container());
    const mob = world.ensureMobile(0x736);
    const body = new Texture({ source: Texture.WHITE.source });
    const cloak = new Texture({ source: Texture.WHITE.source });
    const turnedCloak = new Texture({ source: Texture.WHITE.source });
    const frame = texture => ({ texture, w: 24, h: 60, cx: 12, cy: -4, frameCount: 1 });
    let cloakReady = true;
    vi.spyOn(assets, 'mobileFrameTextureSync').mockImplementation((id, _action, direction) => {
      if (id === 400) return frame(body);
      return cloakReady ? frame(direction === 1 ? cloak : turnedCloak) : null;
    });
    vi.spyOn(assets, 'resolveEquipAnim').mockReturnValue({ animBody: 468, hue: 0 });
    vi.spyOn(assets, 'prefetchMobileCycle').mockResolvedValue();
    try {
      assets.graphicsVersion = version;
      Object.assign(mob, { body: 400, map: 1, direction: 4, isPlayer: true });
      world.player = mob;
      world.equipOnMobile(mob, 20, { itemId: 5397, serial: 0x40000736, hue: 0 });
      renderer.update(0, 1000);

      const sprite = renderer.sprites.get(mob.serial);
      const overlay = sprite._equipSprites.get(20);
      expect(overlay.texture).toBe(cloak);
      expect(overlay.visible).toBe(true);

      cloakReady = false;
      renderer.update(0, 1016);
      expect(overlay.visible).toBe(true);

      mob.direction = 0;
      renderer.update(0, 1032);
      expect(sprite._sprite.scale.x).toBe(-1);
      expect(overlay.visible).toBe(false);
      renderer.update(0, 1048);
      expect(overlay.visible).toBe(false);

      cloakReady = true;
      renderer.update(0, 1064);
      expect(overlay.visible).toBe(true);
      expect(overlay.texture).toBe(turnedCloak);
      expect(overlay.scale.x).toBe(-1);

      cloakReady = false;
      sprite.playAction('fidget');
      renderer.update(0, 1080);
      expect(overlay.visible).toBe(false);
    } finally {
      renderer.destroy();
      world.unequipFromMobile(mob, 20);
      world.removeEntity(mob.serial);
      world.player = previousPlayer;
      assets.graphicsVersion = previousGraphics;
      vi.restoreAllMocks();
      body.destroy();
      cloak.destroy();
      turnedCloak.destroy();
    }
  });

  it('covers an Elf’s hair and helm only while a fitted hood is visible', () => {
    const previousGraphics = assets.graphicsVersion;
    const previousPlayer = world.player;
    const renderer = new MobileRenderer(new Container());
    const mob = world.ensureMobile(0x737);
    const body = new Texture({ source: Texture.WHITE.source });
    const equipment = new Texture({ source: Texture.WHITE.source });
    const frame = texture => ({ texture, w: 24, h: 60, cx: 12, cy: -4, frameCount: 1 });
    const fitted = { wearer: 606, itemOverrides: { 0x204e: { body: 65019 }, 0x1f03: { body: 469 } } };
    const equip = (layer, itemId) => world.equipOnMobile(mob, layer, { serial: 0x40000800 + layer, itemId, hue: 0 });
    let hoodReady = false;
    vi.spyOn(assets, 'mobileFrameTextureSync').mockImplementation(id => frame(id === 606 ? body : equipment));
    vi.spyOn(assets, 'resolveEquipAnim').mockImplementation((_body, itemId) => ({ animBody: itemId, hue: 0 }));
    vi.spyOn(assets, 'prefetchMobileCycle').mockResolvedValue();
    try {
      assets.graphicsVersion = 'originals';
      Object.assign(mob, { body: 606, map: 1, direction: 4, isPlayer: true });
      world.player = mob;
      equip(6, 0x2b71);
      equip(11, 0x2fcf);
      renderer.update(0, 1000);

      const sprite = renderer.sprites.get(mob.serial);
      const headVisibility = () => [6, 11].map(layer => sprite._equipSprites.get(layer)?.visible);
      vi.spyOn(sprite, '_resolveOriginalWearableFit').mockImplementation(() => {
        if (!hoodReady || !mob.equipment.has(22) || assets.graphicsVersion !== 'originals') return null;
        const layers = new Map([...mob.equipment.keys()].map(layer => [layer, frame(equipment)]));
        return { fit: fitted, body: frame(body), layers };
      });

      equip(22, 0x204e);
      renderer.update(0, 1016);
      expect(headVisibility()).toEqual([true, true]);

      hoodReady = true;
      renderer.update(0, 1032);
      expect(sprite._equipSprites.get(22).visible).toBe(true);
      expect(headVisibility()).toEqual([false, false]);

      world.unequipFromMobile(mob, 22);
      renderer.update(0, 1048);
      expect(headVisibility()).toEqual([true, true]);

      equip(22, 0x1f03);
      renderer.update(0, 1064);
      expect(headVisibility()).toEqual([true, true]);

      assets.graphicsVersion = 'classic';
      equip(22, 0x204e);
      renderer.update(0, 1080);
      expect(headVisibility()).toEqual([true, true]);
    } finally {
      renderer.destroy();
      world.removeEntity(mob.serial);
      world.player = previousPlayer;
      assets.graphicsVersion = previousGraphics;
      vi.restoreAllMocks();
      body.destroy();
      equipment.destroy();
    }
  });
});

describe('mobile archive animation groups', () => {
  it('maps the authored air bank for player Gargoyles and preserves stock group selection', () => {
    const previous = assets.mobilesAtlas;
    const actions = (...groups) => Object.fromEntries(groups.map(group => [group, { dirs: {} }]));
    const airborne = { isFlying: true };
    const airCombat = { ...airborne, inWarMode: true };
    try {
      assets.mobilesAtlas = {
        bodies: {
          400: { actions: actions(0, 2, 4, 19, 62) },
          666: { actions: actions(0, 2, 4, 62, 63, 64, 65) },
          667: { actions: actions(0, 2, 4, 19) },
        },
      };

      for (const body of [666, 667]) {
        expect(originalsGargoyleFlightAction(body, 'idle', true, false)).toBe(64);
        expect(originalsGargoyleFlightAction(body, 'idle', true, true)).toBe(65);
        expect(originalsGargoyleFlightAction(body, 'fidget', true, false)).toBe(64);
        expect(originalsGargoyleFlightAction(body, 'fidget', false, false)).toBeNull();
        expect(originalsGargoyleFlightAction(body, 'walk', true, false)).toBe(62);
        expect(originalsGargoyleFlightAction(body, 'run', true, false)).toBe(63);
        expect(originalsGargoyleFlightAction(body, 'walk', false, false)).toBeNull();
        expect(originalsGargoyleFlightAction(body, 19, true, false)).toBeNull();
      }
      expect(originalsGargoyleFlightAction(400, 'idle', true, false)).toBeNull();
      expect(resolveRenderableGroup(666, 'idle', airCombat)).toBe(62);
      expect(resolveRenderableGroup(666, 'walk', airborne)).toBe(62);
      expect(resolveRenderableGroup(666, 'run', airborne)).toBe(62);
      expect(resolveRenderableGroup(666, 'walk')).toBe(0);
      expect(resolveRenderableGroup(666, 'run')).toBe(2);
      expect(resolveRenderableGroup(666, 'idle')).toBe(4);
      expect(resolveRenderableGroup(667, 'idle', airborne)).toBe(19);
      expect(resolveRenderableGroup(667, 'walk', airborne)).toBe(19);
      expect(resolveRenderableGroup(667, 'run', airborne)).toBe(19);
      expect(resolveRenderableGroup(667, 19, airborne)).toBe(19);
      expect(resolveRenderableGroup(667, 'attackXbow')).toBe(19);
      expect(resolveRenderableGroup(400, 'idle', airborne)).toBe(19);

    } finally {
      assets.mobilesAtlas = previous;
    }
  });

  it('uses the toad group table only when bullfrog frames fall back to the toad', () => {
    const previous = assets.mobilesAtlas;
    const actions = { 0: { dirs: {} }, 1: { dirs: {} }, 2: { dirs: {} }, 4: { dirs: {} } };
    try {
      assets.mobilesAtlas = {
        bodies: { 80: { actions }, 51: { actions } },
        mobTypes: {
          80: { type: 'MONSTER', flags: 0 },
          81: { type: 'ANIMAL', flags: 20 },
          51: { type: 'MONSTER', flags: 0 },
          52: { type: 'ANIMAL', flags: 20 },
        },
      };

      expect(resolveRenderableGroup(80, 'idle')).toBe(1);
      expect(resolveRenderableGroup(81, 'idle')).toBe(1);
      expect(resolveRenderableGroup(81, 'walk')).toBe(0);
      expect(resolveRenderableGroup(81, 'attack')).toBe(4);
      expect(resolveRenderableGroup(52, 'idle')).toBe(2);

      assets.mobilesAtlas.bodies[81] = { actions };
      expect(resolveRenderableGroup(81, 'idle')).toBe(2);
    } finally {
      assets.mobilesAtlas = previous;
    }
  });

  it('keeps missing exact UOP actions in their native bank', () => {
    const previous = {
      atlas: assets.mobilesAtlas,
      originals: assets._originalCreatureAnimations,
      version: assets.graphicsVersion,
    };
    const actions = (...groups) => Object.fromEntries(groups.map(group => [group, { dirs: {} }]));
    const ape = { type: 'ANIMAL', flags: 0x10000, actions: actions(1, 2, 4, 10, 15, 22, 24, 25) };
    const tiger = { type: 'ANIMAL', flags: 0x10000, actions: actions(0, 1, 2, 3, 4, 10, 15, 22, 24, 25) };
    const saber = { ...tiger, actionAliases: { 13: 4 } };
    const bird = { type: 'MONSTER', actions: actions(0, 1, 2, 3, 4, 19) };
    try {
      assets.mobilesAtlas = {
        bodies: { 1308: ape, 1309: tiger, 1416: saber },
        mobTypes: Object.fromEntries([1308, 1309, 1416].map(id => [id, { type: 'ANIMAL', flags: 10000 }])),
      };
      assets._originalCreatureAnimations = new Map([[6, bird], [1308, ape], [1309, tiger], [1416, saber]]);
      assets.graphicsVersion = 'originals';
      expect(resolveRenderableGroup(1308, 'walk', { inWarMode: true })).toBe(22);
      expect(resolveRenderableGroup(1308, 'die2')).toBe(2);
      expect(resolveRenderableGroup(1308, 3)).toBe(2);
      expect(resolveRenderableGroup(1308, 'getHit')).toBe(10);
      expect(resolveRenderableGroup(1308, 'fidget')).toBe(15);
      expect(resolveRenderableGroup(1309, 'walk', { inWarMode: true })).toBe(0);
      expect(resolveRenderableGroup(1309, 'die2')).toBe(3);
      expect(resolveRenderableGroup(1309, 'getHit')).toBe(10);
      expect(resolveRenderableGroup(1416, 'getHit')).toBe(13);
      expect(resolveRenderableGroup(1416, 'idle')).toBe(25);
      expect(resolveRenderableGroup(6, 'idle')).toBe(1);
      expect(resolveRenderableGroup(6, 19)).toBe(19);

      assets.graphicsVersion = 'gfxv2';
      expect(resolveRenderableGroup(1308, 'idle')).toBe(2);
      expect(resolveRenderableGroup(1309, 'walk', { inWarMode: true })).toBe(0);
      expect(resolveRenderableGroup(1416, 'idle')).toBe(2);
    } finally {
      assets.mobilesAtlas = previous.atlas;
      assets._originalCreatureAnimations = previous.originals;
      assets.graphicsVersion = previous.version;
    }
  });

  it('uses flight for the exact flying monster and retains ground running for drakes', () => {
    const previous = {
      atlas: assets.mobilesAtlas,
      originals: assets._originalCreatureAnimations,
      version: assets.graphicsVersion,
    };
    const actions = Object.fromEntries([0, 1, 19, 22, 24, 25].map(id => [id, { dirs: {} }]));
    const fairy = { type: 'MONSTER', flags: 0x10008, actions, actionAliases: { 20: 19 } };
    const drake = { type: 'ANIMAL', flags: 0x10008, actions, actionAliases: { 20: 19 } };
    const ordinary = { type: 'MONSTER', flags: 0x10000, actions };
    try {
      assets.mobilesAtlas = {
        bodies: { 718: { actions } },
        mobTypes: { 718: { type: 'MONSTER', flags: 0x10008 } },
      };
      assets._originalCreatureAnimations = new Map([[718, fairy], [735, ordinary], [1417, drake]]);
      assets.graphicsVersion = 'originals';

      expect(resolveRenderableGroup(718, 'idle')).toBe(25);
      expect(resolveRenderableGroup(718, 'walk')).toBe(22);
      expect(resolveRenderableGroup(718, 'walk', { inWarMode: true })).toBe(0);
      expect(resolveRenderableGroup(718, 'run')).toBe(19);
      expect(resolveRenderableGroup(718, 'walk', { isFlying: true })).toBe(19);
      expect(resolveRenderableGroup(718, 'idle', { isFlying: true })).toBe(19);
      expect(resolveRenderableGroup(718, 24)).toBe(24);
      expect(resolveRenderableGroup(718, 20)).toBe(20);
      expect(resolveRenderableGroup(1417, 'run', { isFlying: true })).toBe(24);
      expect(resolveRenderableGroup(1417, 19)).toBe(19);
      expect(resolveRenderableGroup(735, 'run')).toBe(24);

      assets.graphicsVersion = 'gfxv2';
      expect(resolveRenderableGroup(718, 'run', { isFlying: true })).toBe(24);
    } finally {
      assets.mobilesAtlas = previous.atlas;
      assets._originalCreatureAnimations = previous.originals;
      assets.graphicsVersion = previous.version;
    }
  });
});
