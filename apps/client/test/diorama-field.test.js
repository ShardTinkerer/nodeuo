// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createGait, gaitEye } from '../src/renderer/diorama-gait.js';
import { cameraFrame } from '../src/renderer/diorama-gl.js';
import { projectMark, visibleDrop } from '../src/ui/diorama-field.js';
import { createDioramaEffects } from '../src/renderer/diorama-effects.js';
import { drawHeld, drawGesture } from '../src/renderer/diorama-gesture.js';
import { createGeometry } from '../src/renderer/diorama-geometry.js';
import { carriedLights } from '../src/renderer/diorama-figures.js';
import { carriedShadows, MAX_CARRIED } from '../src/renderer/diorama-light-field.js';
import { FLAG_IMPASSABLE } from '../src/shared/tiledata-flags.js';
const origin = { map: 1, ox: 1406, oz: 1626, height: 28 };
const eye = { x: 0, y: 1.6, z: 0, moving: true };
afterEach(() => vi.restoreAllMocks());

describe('Distance-based footfalls', () => {
  function step(segments, run = false, mount = false) {
    const sample = createGait();
    let result;
    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      const shift = t >= 0.5 ? 4 : 0;
      const pos = { ...eye, x: t - shift, mounted: mount };
      result = sample(pos, { ...origin, ox: origin.ox + shift }, t * 400, 0, { moveRunning: run });
    }
    return result;
  }
  it('keeps phase through origin swaps, variable frame rates and shoulder view', () => {
    expect(step(12).y).toBeCloseTo(step(48).y, 4);
    expect(step(24, true).y).not.toBeCloseTo(step(24).y, 3);
    expect(step(24, true, true).y).not.toBeCloseTo(step(24, true).y, 3);
    const s = step(24);
    expect(Math.abs(gaitEye(eye, s, true).y - eye.y)).toBeLessThan(Math.abs(s.y));
    expect(eye.y).toBe(1.6);
  });
  it('does not bob from standing on a moving deck, teleporting or flying', () => {
    const sample = createGait();
    for (let j = 0; j < 20; j++)
      expect(sample({ ...eye, moving: false, x: j / 10 }, origin, j * 16, 0, {})).toBeNull();
    expect(sample({ ...eye, x: 14 }, origin, 350, 0, {})).toBeNull();
    expect(sample({ ...eye, x: 14.1 }, origin, 366, 0, {})).toBeTruthy();
    expect(sample({ ...eye, x: 14.2 }, origin, 382, 0, { isFlying: true })).toBeNull();
    expect(sample({ ...eye, x: 14.3 }, origin, 398, 0, {}, 0)).toBeNull();
    expect(sample({ ...eye, x: 14.4, dead: true }, origin, 414, 0, {})).toBeNull();
  });
  it('settles after a step without persisting an offset', () => {
    const sample = createGait();
    sample(eye, origin, 0, 0, {});
    expect(sample({ ...eye, x: 0.25 }, origin, 95, 0, {})).toBeTruthy();
    let end;
    for (let j = 1; j <= 6; j++)
      end = sample({ ...eye, x: 0.25, moving: false }, origin, 95 + 100 * j, 0, {});
    expect(end).toBeNull();
  });
});

describe('Visible objects and animation timing', () => {
  it('limits carried lamps to the nearest visible bearers, respecting unlit frames and ghosts', () => {
    const bearer = (x, id) => ({ humanoid: true, x, y: 1, z: 0, gear: { 2: { id } } });
    const bearers = [
      { ...bearer(0, 0xa22), self: true, mounted: true },
      bearer(10, 0xa22),
      bearer(1, 0xa25),
      { ...bearer(2, 0xa23), ghost: true },
      bearer(4, 0xa23),
      bearer(3, 0xa24),
    ];
    const lamps = carriedLights(bearers);
    expect(lamps.length).toBe(MAX_CARRIED);
    expect(lamps.map((l) => l.x)).toEqual([0, 3, 4]);
    expect(lamps[0].y).toBeCloseTo(2.77);
    bearers[0].gear[2].lit = false;
    expect(carriedLights(bearers.slice(0, 1))).toEqual([]);
  });
  it('reuses stationary lamp shadows and rebuilds them after movement and a door change', () => {
    const door = {
      name: 'door',
      role: 'door',
      x: 0,
      z: 1,
      y: 0,
      height: 20,
      flags: FLAG_IMPASSABLE,
      axis: 'x',
    };
    const scene = { objects: [door] };
    const update = carriedShadows(scene);
    const lamp = { x: 0, z: 0, y: 1 };
    expect(update(0, lamp)[24 + 35 * 48]).toBe(0);
    expect(update(0, { ...lamp, x: 0.05 })).toBeNull();
    expect(update(0, { ...lamp, z: 2 })[24 + 35 * 48]).toBe(255);
    door.doorOpen = true;
    expect(carriedShadows(scene)(0, lamp)[24 + 35 * 48]).toBe(255);
  });
  const player = { serial: 1, x: 1406, y: 1626, z: 28, body: 400 };
  const item = { serial: 22, x: 1407, y: 1626, z: 28, itemId: 0xefa };
  const o = { id: item.itemId, serial: 22, x: 1, y: 0, z: 0 };
  const world = {
    player,
    mapId: 1,
    mobiles: new Map([[2, { serial: 2, x: 1406, y: 1624, z: 28, body: 17 }]]),
  };
  it('rejects stale items, containers, hidden objects and off-screen labels', () => {
    const cam = cameraFrame({ first: true, eye, pitch: 0, yaw: 0, zoom: 1 }, 1440, 940);
    expect(projectMark(cam, 0, 1.6, -2)).toEqual({ x: 0.5, y: 0.5 });
    expect(projectMark(cam, 0, 1.6, 2)).toBeNull();
    expect(projectMark(cam, 5, 1.6, -2)).toBeNull();
    expect(visibleDrop(o, item, origin, world)).toBe(true);
    for (const delta of [
      { map: 0 },
      { hidden: true },
      { flags: 0x80 },
      { parent: 2 },
      { itemId: 5 },
      { x: 1406 },
      { z: 29 },
    ])
      expect(visibleDrop(o, { ...item, ...delta }, origin, world)).toBe(false);
  });
  function fixture() {
    let time = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => time);
    const listeners = new Map();
    const fx = createDioramaEffects(world, {
      on(k, f) {
        listeners.set(k, f);
        return () => listeners.delete(k);
      },
    });
    return {
      fx,
      send: (t, k, v) => {
        time = t;
        listeners.get(k)(v);
      },
    };
  }
  it('keeps a charged spell visible for the target cursor and releases on a real packet', () => {
    const { fx, send } = fixture();
    send(0, 'diorama:spell', { id: 18 });
    expect(fx.active).toBe(false);
    send(20, 'anim:custom', { serial: 1, action: 16 });
    send(1740, 'target:active', {});
    const held = fx.frame(origin, 3270);
    expect(held.motion).toMatchObject({ kind: 'cast', hold: true });
    expect(held.data.length).toBe(0);
    send(3350, 'target:cleared');
    send(3400, 'fx:graphic', { type: 0, sourceSerial: 1, targetSerial: 2, graphic: 0x36d4 });
    const bolt = fx.frame(origin, 3640);
    expect(bolt.motion.release).toBe(true);
    expect(bolt.data[6]).toBeLessThan(0);
    expect(bolt.data.every(Number.isFinite)).toBe(true);
    expect(fx.frame(origin, 4900).data.length).toBe(0);
    fx.dispose();
  });
  it('never sends a projectile for cancellation and preserves simultaneous reactions', () => {
    const { fx, send } = fixture();
    send(0, 'diorama:spell', { id: 18 });
    send(50, 'anim:custom', { serial: 1, action: 16 });
    send(1710, 'target:active', {});
    send(1980, 'target:cleared');
    send(2140, 'target:active', {});
    const end = fx.frame(origin, 2220);
    expect(end.data.length).toBe(0);
    expect(end.motion).toBeNull();
    send(2400, 'anim:custom', { serial: 1, action: 10 });
    send(2410, 'anim:custom', { serial: 2, action: 4 });
    send(2420, 'damage:apply', { serial: 1, amount: 3 });
    expect(fx.pose(2, 2490).kind).toBe('attack');
    expect(fx.frame(origin, 2490).motion.kind).toBe('attack');
    send(2500, 'player:teleported');
    expect(fx.pose(1, 2510)).toBeNull();
    fx.dispose();
  });
  it('ends a disrupted wind-up before a cursor arrives and ignores player speech', () => {
    const { fx, send } = fixture();
    const message = { type: 1, text: 'Your spell was disrupted.' };
    send(0, 'diorama:spell', { id: 30 });
    send(10, 'anim:custom', { serial: 1, action: 16 });
    send(200, 'message:journal', { ...message, serial: 2 });
    expect(fx.frame(origin, 240).motion.hold).toBe(true);
    send(250, 'message:journal', { ...message, serial: 0xffffffff });
    send(320, 'target:active', {});
    expect(fx.frame(origin, 330).motion).toBeNull();
    expect(fx.active).toBe(false);
    fx.dispose();
  });
  it('equipped and war-mode hands stay inside the mesh budget', () => {
    const g = createGeometry(2300);
    for (const gear of [
      {},
      { 1: { name: 'spellbook', id: 0xefa } },
      { 2: { name: 'lantern', id: 0xa22 } },
      { 1: { name: 'wand', id: 0xdf2 }, 2: { name: 'buckler', id: 0x1b73 } },
    ]) {
      const actor = { humanoid: true, gear, warMode: true };
      g.reset();
      const mesh = drawHeld(g, actor);
      expect(mesh.limited).toBe(false);
      expect(mesh.count).toBeGreaterThan(50);
      expect(mesh.data.every(Number.isFinite)).toBe(true);
      g.reset();
      expect(drawGesture(g, actor, { kind: 'attack', t: 0.36 }).limited).toBe(false);
    }
  });
});
