// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import { Graphics, Container, Sprite, Texture } from 'pixi.js';
import {
  lightField,
  shadowVector,
  singleShadowVector,
  settleShadow,
} from '../src/renderer/atmosphere-settings.js';
import { throughLight } from '../src/renderer/fixtures.js';
import { lightBearing } from '../src/renderer/field-light.js';
import { ElementalEffects } from '../src/renderer/elemental-effects.js';
import { lightPoints } from '../src/renderer/light-points.js';
import { profile } from '../src/managers/profile-manager.js';

const day = { skew: 0.3, height: 0.24, opacity: 0.32 };
const west = { tileX: 8, tileY: 10, tileZ: 0, strength: 0.94, color: 0xff9f3c };
const east = { ...west, tileX: 12, color: 0x7bcfff };
const point = { x: 10, y: 10, z: 0 };

describe('enhanced lighting', () => {
  it('shortens opposing shadows, fades at the radius and is independent of registry order', () => {
    const a = shadowVector(day, 10, 10, 0, 1, [west, east]);
    expect(a).toEqual(shadowVector(day, 10, 10, 0, 1, [east, west]));
    expect(Math.abs(a.skew)).toBeLessThan(0.08);
    expect(a.opacity).toBeLessThan(shadowVector(day, 10, 10, 0, 1, [west]).opacity);
    expect(shadowVector(day, 13, 10, 0, 1, [west])).toBe(day);
    expect(shadowVector(day, 12.999, 10, 0, 1, [west]).skew).toBeCloseTo(day.skew, 4);
    expect(singleShadowVector(day, 10, 10, 0, 1, [west, east]).skew).toBeGreaterThan(0.4);
    expect(
      lightField(10, 10, 0, 1, [
        { ...west, attachedSerial: 1 },
        { ...east, tileZ: 15 },
      ]),
    ).toBeNull();
    expect(lightBearing(point, day, [east]).warmth).toBeLessThan(lightBearing(point, day, [west]).warmth);
  });
  it('smooths abrupt changes until the sprite is reused', () => {
    const sprite = {};
    const target = { ...day, skew: -0.3 };
    settleShadow(sprite, 1, day, 0);
    const mid = settleShadow(sprite, 1, target, 50);
    expect(mid.skew).toBeLessThan(0.3);
    expect(mid.skew).toBeGreaterThan(-0.3);
    expect(settleShadow(sprite, 2, target, 100).skew).toBe(-0.3);
    expect(settleShadow(sprite, 2, null, 110)).toBeNull();
  });
  it('combines warm and cool rays at a threshold and suppresses blocked and balanced beams', () => {
    const door = { ...point, alongX: true };
    const beam = (lights, tiles) => throughLight(door, point, lights, false, false, tiles, {}, true);
    expect(beam([west, east])).toBeNull();
    const cool = { ...east, tileX: 8 };
    expect(beam([west, cool])).toEqual(beam([cool, west]));
    expect(beam([west, cool]).color).not.toBe(west.color);
    expect(beam([west], { dynamicTallsAt: () => [{ z: 0, isWall: true, id: 0x82, height: 20 }] })).toBeNull();
  });
  it('creates one pooled light for each visible ice or warp spell only in enhanced mode', () => {
    const mode = vi.spyOn(profile, 'get').mockReturnValue(false);
    const parent = new Container(),
      fx = new ElementalEffects(parent);
    const g = new Graphics(),
      sprite = new Sprite(Texture.WHITE);
    const eff = { elapsed: 200, lifetime: 500, sprite };
    const base = lightPoints.size();
    try {
      fx.tint(eff, g, 'ice', 4, 7, 0, false);
      expect(lightPoints.size()).toBe(base);
      mode.mockReturnValue(true);
      for (const kind of ['ice', 'warp']) {
        fx.tint(eff, g, kind, 4, 7, 0, false);
        fx.tint(eff, g, kind, 5, 7, 0, false);
        expect(lightPoints.size()).toBe(base + 1);
        fx.free(eff);
        expect(lightPoints.size()).toBe(base);
      }
    } finally {
      mode.mockRestore();
      fx.free(eff);
      fx.destroy();
      sprite.destroy();
      g.destroy();
      parent.destroy();
    }
  });
});
