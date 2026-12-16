import { describe, expect, it } from 'vitest';
import { EventBus } from '../src/core/event-bus.js';
import { actorDirector } from '../src/renderer/diorama-director.js';
import { drawFigures } from '../src/renderer/diorama-figures.js';
import { createGeometry, STRIDE } from '../src/renderer/diorama-geometry.js';
import { carry, gripPitch, gripStyle } from '../src/renderer/diorama-grip.js';
import { wristAt } from '../src/renderer/diorama-hand.js';

const scene = { map: 1, ox: 35, oz: 400, half: 4, height: 0 };
const hero = { x: 0, y: 0, z: 0, serial: 1, self: true, humanoid: true, body: 400, dir: 4, gear: {} };

function viewport(world = {}) {
  const director = actorDirector(world, new EventBus());
  return {
    director,
    sample(now, patch, others = [], still = false, options) {
      const m = { ...hero, ...patch };
      director.update([m, ...others], scene, now, still, options);
      return m;
    },
  };
}

describe('Close character motion', () => {
  it('closes, holds and releases the eyelids without making a sleeping character wake the renderer', () => {
    const { director, sample } = viewport();
    // The first complete blink for serial 1 starts at 2210 ms.
    sample(2010);
    expect(sample(2160).eyelid).toBe(0);
    expect(director.active).toBe(true);
    expect(sample(2240).eyelid).toBe(0.5);
    expect(director.active).toBe(true);
    expect(sample(2280)).toMatchObject({ blink: true, eyelid: 1 });
    expect(sample(2345).eyelid).toBe(0.5);
    expect(sample(2400).eyelid).toBe(0);
    expect(sample(2420, { activity: 'sleeping' }).blink).toBe(true);
    expect(director.active).toBe(false);
  });

  it('leads the neck with the eyes, follows elevation and releases a vanished target', () => {
    const { sample } = viewport();
    const look = (now) => sample(now, { gazeSerial: 2 }, [{ ...hero, self: false, serial: 2, x: 2, y: 1 }]);
    sample(0);
    const acquired = look(16);
    const held = look(480);
    expect(acquired.eyeShift).toBeGreaterThan(held.eyeShift);
    expect(acquired.eyeRise).toBeGreaterThan(0);
    expect(held.look).toBeGreaterThan(acquired.look);
    expect(sample(500, { gazeSerial: 2 }).eyeShift).toBeLessThan(0);
    expect(sample(1100, { activity: 'reading' }).eyeRise).toBeLessThan(0);
    const turning = sample(1120, { dir: 6 });
    expect(turning.eyeShift * turning.turn).toBeLessThan(0);
  });

  it('respects stamina, injury and recovery without exposing or modifying the actual vitals', () => {
    const player = Object.freeze({ serial: 1, stam: 0, stamMax: 80, hp: 100, hpMax: 100 });
    const world = { player };
    const { sample } = viewport(world);
    sample(0);
    for (let t = 250; t <= 1250; t += 250) sample(t);
    const tired = sample(1500);
    expect(tired.strain).toBeGreaterThan(0.5);
    expect(tired).not.toHaveProperty('stam');
    world.player = { ...player, stam: 80, hp: 5 };
    expect(sample(1600).strain).toBeGreaterThan(tired.strain);
    world.player = { ...player, stam: 80 };
    for (let t = 1800; t < 7500; t += 300) sample(t);
    expect(sample(7500).strain).toBeUndefined();
    const afterRun = (interval) => {
      const { sample } = viewport();
      for (let t = 0; t <= 1500; t += interval) sample(t, { running: true, stride: 0.21 });
      return sample(1550);
    };
    const fast = afterRun(20);
    const slow = afterRun(150);
    expect(fast.strain).toBeGreaterThan(0.5);
    expect(slow.strain).toBe(fast.strain);
    expect(slow.breath).toBe(fast.breath);
  });

  it('keeps both feet planted during a cold idle and yields to gameplay and still captures', () => {
    const { sample } = viewport({ localWeather: { kind: 2, particles: 50 } });
    const warm = sample(300);
    expect(warm.warmHands).toBe(1);
    const mesh = (actor) => {
      const g = createGeometry(60000);
      drawFigures(g, [actor]);
      const frame = g.finish();
      expect(frame.limited).toBe(false);
      expect(frame.data.every(Number.isFinite)).toBe(true);
      const feet = [];
      for (let i = 0; i < frame.data.length; i += STRIDE)
        if (frame.data[i + 1] < 0.07) feet.push(frame.data[i], frame.data[i + 1], frame.data[i + 2]);
      return { feet, count: frame.count };
    };
    const contact = mesh(warm);
    expect(contact.feet.length).toBeGreaterThan(60);
    expect(mesh({ ...warm, lean: -1, warmHands: 0, strain: 1 })).toEqual(contact);
    for (const patch of [
      { mounted: true },
      { action: 'cast' },
      { stride: 0.21 },
      { warMode: true },
      { gear: { 1: { id: 0xefa } } },
    ])
      expect(sample(320, patch).warmHands).toBeUndefined();
    expect(sample(330, {}, [], false, { limited: true }).lean).toBeUndefined();
    const still = sample(340, {}, [], true);
    for (const key of ['lean', 'warmHands', 'eyeShift', 'eyelid', 'breath'])
      expect(still).not.toHaveProperty(key);
  });

  it.each([
    ['cloak', 20],
    ['glove', 7],
    ['belt', 12],
  ])('touches the equipped %s only during a sustained idle and releases it on movement', (kind, layer) => {
    const gear = { [layer]: { name: kind } };
    const { sample } = viewport();
    for (let t = 0; t <= 7500; t += 250) sample(t, { gear });
    const pose = sample(7561, { gear });
    expect(pose.adjust).toEqual({ kind, reach: 1, tug: 1 });
    const mesh = (adjust) => {
      const g = createGeometry(60000);
      drawFigures(g, [{ ...pose, adjust }]);
      const frame = g.finish();
      expect(frame.limited).toBe(false);
      expect(frame.data.every(Number.isFinite)).toBe(true);
      return frame;
    };
    const idle = mesh(),
      posed = mesh(pose.adjust);
    expect(posed.count).toBe(idle.count);
    expect(posed.data.some((v, i) => v !== idle.data[i])).toBe(true);
    expect(sample(7620, { gear, stride: 0.17 }).adjust).toBeUndefined();
    expect(sample(7760, { gear }).adjust).toBeUndefined();
  });

  it('skips adjustments for sleeping or busy actors, reduced detail and covered layers', () => {
    const cloak = { 20: { name: 'cloak' } };
    const idle = (gear, patch, options) => {
      const { sample } = viewport();
      for (let t = 0; t <= 7500; t += 250) sample(t, { gear, ...patch }, [], false, options);
      return sample(7561, { gear, ...patch }, [], false, options).adjust;
    };
    expect(idle(cloak, { activity: 'sleeping' })).toBeUndefined();
    expect(idle(cloak, {}, { limited: true })).toBeUndefined();
    expect(idle({ ...cloak, 1: { id: 0xefa } })).toBeUndefined();
    expect(idle({ 20: { name: 'quiver' } })).toBeUndefined();
    expect(idle({ 12: { name: 'belt' }, 22: { name: 'robe' } })).toBeUndefined();
  });

  it('matches the wrist and handle inclinations and mirrors the carrying arm', () => {
    const staff = gripStyle({ name: 'quarterstaff' }, 1);
    const shield = gripStyle({ name: 'bronze shield' }, -1);
    expect(gripPitch(staff, 0)).toBeLessThan(0);
    expect(gripPitch(shield, 0)).toBeGreaterThan(0);
    expect(gripPitch(gripStyle({ id: 0xefa }, 1), 0)).toBe(0);
    expect(gripPitch(gripStyle({ name: 'staff', custom: true }, 1), 0)).toBe(0);
    for (const type of [staff, shield, 'lantern', 'book']) {
      const a = [0, 0, 0],
        b = [0, 0, 0];
      carry(a, type, 1, 1);
      carry(b, type, -1, 1);
      expect(b).toEqual([-a[0], a[1], a[2]]);
      const p = gripPitch(type, 0.7);
      const wrist = wristAt(a, 1, 'grip', p);
      expect(Math.hypot(...wrist.map((v, i) => v - a[i]))).toBeCloseTo(Math.hypot(0.028, 0.011, 0.076), 6);
    }
  });
});
