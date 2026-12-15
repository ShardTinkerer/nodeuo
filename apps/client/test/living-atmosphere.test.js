// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Container, Graphics, Sprite, Texture } from 'pixi.js';
import { assets } from '../src/assets/asset-manager.js';
import { world } from '../src/world/world.js';
import { FLAG_WINDOW } from '../src/shared/tiledata-flags.js';
import { atmosphereTier } from '../src/renderer/atmosphere-settings.js';
import { Fixtures, windowOpening } from '../src/renderer/fixtures.js';
import { Habitat, bend, biomeWeather, inBasin } from '../src/renderer/habitat.js';
import { Wake, wakePoint, wakeSegment } from '../src/renderer/wake.js';
import { elementOf, ElementalEffects, ripple } from '../src/renderer/elemental-effects.js';
import { SLICES } from '../src/renderer/surface-projection.js';
import { SurfacePass } from '../src/renderer/surface-pass.js';
import { acquireSprite, releaseSprite } from '../src/renderer/sprite-pool.js';
import { spellTraceColor } from '../src/renderer/arcane-traces.js';
import { DirectorCamera, shotCurve, subjectOffset } from '../src/renderer/director-camera.js';
import { alignedRect, frameDecision, framePlan } from '../src/ui/path-panorama.js';
import { lightPoints } from '../src/renderer/light-points.js';
import { bus } from '../src/core/event-bus.js';

const tier = atmosphereTier('cinematic', 'high', 'nominal');
const player = { serial: 1, x: 10, y: 12, z: 0 };
afterEach(() => vi.restoreAllMocks());

describe('windows and moving plants', () => {
  it('updates a moving prop shadow without re-reading any terrain', () => {
    const land = vi.spyOn(assets, 'landAt').mockReturnValue(null);
    const parent = new Container();
    const sprite = parent.addChild(acquireSprite(Texture.WHITE));
    const oldSun = world.sun;
    const prop = { x: 10, y: 12, z: 0, ownerSerial: 423, sprite, height: 22 };
    const tiles = { parent, visuals: new Map(), _dynamicTallsRevision: 1, _dynamicTallsInBox: () => [prop] };
    const pass = new SurfacePass(tiles, { sprites: new Map() });
    const shadow = vi.spyOn(pass, 'shadow');
    try {
      world.sun = { skew: 0.3, height: 0.5, opacity: 0.35 };
      sprite.position.set(-44, 506);
      pass.tick(player, tier, false, [], 0);
      expect(pass.moving).toHaveLength(1);
      expect(shadow).toHaveBeenCalledTimes(1);
      const start = pass.shadows[0].geometry.getBuffer('aPosition').data[4];
      land.mockClear();
      tiles._dynamicTallsRevision++;
      prop.x++;
      sprite.position.set(-22, 528);
      pass.tick(player, tier, false, [], 80);
      expect(land).not.toHaveBeenCalled();
      expect(pass.moving[0].x).toBe(11);
      expect(pass.shadows[0].geometry.getBuffer('aPosition').data[4]).toBeCloseTo(start + 22);
    } finally {
      world.sun = oldSun;
      pass.destroy();
      releaseSprite(sprite);
    }
  });
  it('orients a window along an actual wall and rejects hidden or unrelated art', () => {
    const tile = { x: 9, y: 11, z: 0 };
    const wall = (_x, y) => y === tile.y;
    expect(windowOpening(tile, { flags: FLAG_WINDOW }, player, wall)).toMatchObject({
      alongX: false,
      glass: false,
    });
    expect(windowOpening(tile, { name: 'stained glass window' }, player, wall)).toMatchObject({
      glass: true,
    });
    expect(
      windowOpening({ ...tile, sprite: { visible: false } }, { flags: FLAG_WINDOW }, player, wall),
    ).toBeNull();
    expect(windowOpening(tile, { name: 'stone wall' }, player, wall)).toBeNull();
  });
  it('projects daylight across an opening until a blocking wall', () => {
    const old = assets.tiledata,
      oldLight = world.lightLevel;
    const window = { id: 1, x: 10, y: 11, z: 0 };
    const wall = { id: 2, x: 10, y: 13, z: 0, height: 20, isWall: true };
    const tiles = {
      parent: new Container(),
      visuals: new Map([
        [
          (1 << 16) | 1,
          {
            _active: true,
            _tallStatics: [window, wall],
            tallStaticsAt: (x, y) => (x === 10 && y === 13 ? [wall] : []),
          },
        ],
      ]),
    };
    const f = new Fixtures(tiles);
    try {
      assets.tiledata = { statics: [null, { flags: FLAG_WINDOW }] };
      world.lightLevel = 2;
      f.tick(player, tier, [], 100, true, false);
      expect(f.windowSegments).toBe(1);
      expect(f.windows[0].visible).toBe(true);
      f.tick(player, tier, [], 350, false, false);
      expect(f.windowSegments).toBe(0);
      expect(f.windows[0].visible).toBe(false);
    } finally {
      f.destroy();
      assets.tiledata = old;
      world.lightLevel = oldLight;
    }
  });
  it('bends grass for a real footstep and leaves a recycled sprite untouched', () => {
    vi.spyOn(assets, 'landAt').mockReturnValue({ id: 3, z: 0 });
    const p = { ...player };
    const sp = new Sprite(Texture.WHITE);
    sp._uoPoolActive = true;
    sp._uoPoolGeneration = 9;
    const tiles = {
      parent: new Container(),
      visuals: new Map([
        [
          (1 << 16) | 1,
          {
            _active: true,
            _foliage: [{ x: 11, y: 12, z: 0, sprite: sp }],
          },
        ],
      ]),
    };
    const pass = { nextScan: 2200, tier },
      h = new Habitat(tiles, { sprites: new Map() });
    const tick = (now) => h.tick(p, tier, [], pass, now, 254);
    tick(0);
    p.x++;
    tick(100);
    tick(380);
    expect(h.steps).toHaveLength(1);
    expect(h.steps[0].grass).toBe(true);
    expect(sp.rotation).not.toBe(0);
    expect(bend(1)).toBe(0);
    sp._uoPoolGeneration++;
    sp.rotation = 0.67;
    p.x += 15;
    tick(470);
    expect(h.steps).toHaveLength(1);
    h.destroy();
    expect(sp.rotation).toBeCloseTo(0.67);
    expect(tiles.parent.children).toHaveLength(0);
    sp.destroy();
  });
  it('splits dry dust, forest rays and sheltered lowland fog', () => {
    expect(biomeWeather({ kind: 'sand' }, 254, 4, {})).toBe('dust');
    expect(biomeWeather({ kind: 'sand' }, 0, 4, {})).toBe('');
    expect(biomeWeather({ canopy: true }, 254, 2, {})).toBe('rays');
    expect(biomeWeather({ canopy: true }, 254, 18, {})).toBe('');
    const land = (x) => ({ z: x === 0 ? 0 : 4 });
    expect(inBasin(0, 0, 0, land)).toBe(true);
    expect(inBasin(0, 0, 0, (x) => (x > 0 ? land(x) : null))).toBe(false);
    expect(biomeWeather({ basin: true }, 1, 2, {})).toBe('mist');
  });
});

describe('ship wakes and shoreline', () => {
  const move = { serial: 7461, fromX: 9, fromY: 12, x: 10, y: 12, z: 0 };
  it('spreads away from each side of the stern, ignoring teleports and missing anchors', () => {
    const s = wakeSegment(move, 0);
    const left = wakePoint(s, 0.75, -1),
      right = wakePoint(s, 0.75, 1);
    expect(left.x).toBeLessThan(9);
    expect(left.y).toBeLessThan(12);
    expect(right.y).toBeGreaterThan(12);
    expect(wakeSegment({ ...move, x: 30 }, 0)).toBeNull();
    expect(wakeSegment({ ...move, fromX: undefined }, 0)).toBeNull();
    expect(wakeSegment({ ...move, x: 9 }, 0)).toBeNull();
  });
  it('uses the existing water rows and drops old segments or disabled water', () => {
    const before = assets.tiledata;
    const f = new Wake(),
      row = new Graphics(),
      surface = { x: 7, y: 10, z: 0, cx: 0, cy: 0 };
    const pass = {
      water: true,
      tier,
      nextScan: 42,
      surfaces: new Map([[(10 << 16) | 7, surface]]),
      row: vi.fn(() => row),
    };
    vi.spyOn(assets, 'landAt').mockReturnValue({ id: 3, z: 0 });
    try {
      assets.tiledata = { land: { 3: { name: 'grass' } } };
      world.items.set(move.serial, { ...move });
      f.tick(pass, 0, player, 1);
      expect(f.shore.length).toBe(4);
      pass.row.mockClear();
      f.shore.length = 0;
      for (let i = 0; i < 60; i++) bus.emit('boat:moving', move);
      expect(f.segments.length).toBe(24);
      f.tick(pass, performance.now(), player, 1);
      expect(pass.row).toHaveBeenCalledWith(surface);
      expect(f.segments.length).toBe(16);
      f.tick(pass, performance.now() + 3500, player, 1);
      expect(f.segments.length).toBe(0);
      f.tick(pass, 0, player, 0);
      bus.emit('boat:moving', move);
      expect(f.segments.length).toBe(0);
    } finally {
      f.destroy();
      world.items.delete(move.serial);
      row.destroy();
      assets.tiledata = before;
    }
  });
});

describe('local spell effects', () => {
  it('uses wire hue to distinguish the same art across spells', () => {
    expect(elementOf(0x36d4, 0)).toBe('fire');
    expect(elementOf(0x36d4, 0x40)).toBeNull();
    expect(elementOf(0x36d4, 0x80)).toBe('ice');
    expect(elementOf(0x36cb, 0x47)).toBe('ice');
    expect(elementOf(0x3728, 0)).toBe('warp');
    expect(elementOf(0x3728, 5)).toBeNull();
    expect(spellTraceColor(0x36d4, 0x40)).not.toBe(spellTraceColor(0x36d4, 0));
    expect(elementOf(0xf42)).toBeNull();
  });
  it('releases the moving light and displacement mesh when the underlying effect ends', () => {
    const parent = new Container(),
      fx = new ElementalEffects(parent);
    const start = lightPoints.size(),
      sprite = new Sprite(Texture.WHITE),
      g = new Graphics();
    const eff = { elapsed: 100, lifetime: 500, sprite };
    try {
      for (let i = 0; i < 5; i++) fx.tint(eff, g, 'fire', 5 + i, 6, 0, true);
      expect(lightPoints.size()).toBe(start + 1);
      fx.free(eff);
      expect(lightPoints.size()).toBe(start);
      fx.tint(eff, g, 'warp', 5, 6, 0, true);
      expect(eff._refraction.visible).toBe(true);
      fx.free(eff);
      expect(fx.pool[0].texture).toBe(Texture.EMPTY);
      expect(fx.pool[0].visible).toBe(false);
    } finally {
      fx.free(eff);
      fx.destroy();
      sprite.destroy();
      g.destroy();
    }
    expect(parent.children).toHaveLength(0);
  });
  it('keeps texture coordinates inside a clipped lens including its ends', () => {
    const pos = new Float32Array(4 * (SLICES + 1)),
      uv = pos.slice();
    const art = { width: 64, height: 185, x: 8, y: 25, anchor: { x: 0.5, y: 1 } };
    expect(ripple(pos, uv, art, 0, 0, 0.4)).toBe(true);
    expect(uv.every((x) => x >= 0 && x <= 1)).toBe(true);
    expect(ripple(pos, uv, art, 500, 0, 0.4)).toBe(false);
  });
});

describe('director camera and walking mosaics', () => {
  it('lands smoothly on a pixel-aligned preset and keeps the hero in range', () => {
    const mid = shotCurve(1, 2, 1700);
    expect(mid.zoom * 22).toBe(33);
    expect(mid.x).toBeLessThan(0);
    expect(shotCurve(1, 2, 3401)).toMatchObject({ zoom: 2, done: true });
    const lens = { zoom: 1, viewW: 640, viewH: 480 };
    expect(subjectOffset(player, { ...player, x: 11, z: 1 }, lens)).toEqual([22, 18]);
    expect(subjectOffset(player, { ...player, x: 99 }, lens)).toEqual([640 * 0.38, 480 * 0.38]);
  });
  it('refuses to track absent or hidden mobiles', () => {
    const npc = { ...player, serial: 219, name: 'Bryn' };
    const director = new DirectorCamera({
      _mobiles: { sprites: new Map([[219, { container: { visible: true } }]]) },
    });
    try {
      world.mobiles.set(219, npc);
      expect(director.subject(219, player)).toBe(npc);
      npc.hidden = true;
      expect(director.subject(219, player)).toBeNull();
      expect(director.subject(220, player)).toBeNull();
    } finally {
      director.destroy();
      world.mobiles.delete(219);
    }
  });
  it('stitches overlap only and refuses an unbounded allocation', () => {
    const anchor = framePlan({ zoom: 2, viewW: 900, viewH: 600, viewX: 12, viewY: 40 }, { x: 212, y: -60 });
    expect(anchor).toEqual({ x: -100, y: 50, w: 450, h: 300 });
    const first = alignedRect(anchor, anchor);
    const frame = (dx) => alignedRect(anchor, { ...anchor, x: anchor.x + dx });
    expect(frameDecision([], first)).toBe('add');
    expect(frameDecision([first], frame(20))).toBe('covered');
    expect(frameDecision([first], frame(165))).toBe('add');
    expect(frameDecision([first], frame(620))).toBe('gap');
    expect(frameDecision([first], frame(5000))).toBe('edge');
    expect(frameDecision(Array(56).fill(first), frame(165))).toBe('full');
  });
});
