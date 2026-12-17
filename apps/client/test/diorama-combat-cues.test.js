import { describe, expect, it } from 'vitest';
import { createDioramaEffects } from '../src/renderer/diorama-effects.js';
import { attend, cuePoints } from '../src/renderer/diorama-combat-cues.js';
import { wildMotion } from '../src/renderer/diorama-fauna.js';

function setup() {
  const player = { serial: 1, x: 0, y: 0, z: 0, body: 400, self: true };
  const actors = Array.from({ length: 8 }, (_, i) => ({
    serial: 2 + i,
    x: i,
    y: 0.3,
    z: -5,
    body: 400,
    dir: 4,
    humanoid: true,
  }));
  const world = {
    mapId: 1,
    player: { ...player },
    mobiles: new Map(actors.map((m) => [m.serial, { ...m, map: 1 }])),
  };
  const focus = { map: 1, shape: 'focus', targetSerial: 1, sourceSerial: 2, startsAt: 1100, expiresAt: 2800 };
  const origin = { map: 1, ox: 0, oz: 0, height: 0 };
  const handlers = new Map();
  const fx = createDioramaEffects(world, {
    on(key, f) {
      handlers.set(key, f);
      return () => handlers.delete(key);
    },
  });
  const frame = ({
    cues = [focus],
    visible = actors,
    at = 1333,
    still = false,
    compact = false,
    now = performance.now(),
  } = {}) => fx.frame(origin, now, still, visible, player, { at, cues, compact });
  return { actors, player, world, focus, origin, frame, handlers, fx };
}
describe('3D combat attention', () => {
  it('uses the moving actor and the last body sample, never the network tile or a hidden source', () => {
    const { frame, actors, world, origin, focus, player } = setup();
    const a = frame();
    expect(a.combatCues).toBe(1);
    expect(a.data.length).toBeGreaterThan(0);
    expect(a.data.every(Number.isFinite)).toBe(true);
    const x = a.data[0];
    // Streaming rebase shifts both figures but preserves their relative angle.
    actors[0].x += 2.2;
    player.x += 2.2;
    expect(frame().data[0] - x).toBeCloseTo(2.2);
    expect(frame({ visible: actors.slice(1) }).data.length).toBe(0);
    for (const patch of [{ hidden: true }, { dead: true }, { map: 0 }, { body: 800 }]) {
      world.mobiles.set(2, { ...actors[0], ...patch });
      expect(frame().combatCues).toBe(0);
    }
    world.mobiles.delete(2);
    expect(frame().combatCues).toBe(0);
    world.mobiles.set(2, actors[0]);
    origin.map = 0;
    expect(frame().data.length).toBe(0);
    expect(focus).not.toHaveProperty('x');
  });
  it('separates focus and confirmed target from spectators, invalid shapes, expired cues, and repeated delivery', () => {
    const { frame, focus, player } = setup();
    expect(frame({ at: 1099 }).data.length).toBe(0);
    expect(frame({ at: 2800 }).data.length).toBe(0);
    expect(frame({ cues: [focus, focus] }).combatCues).toBe(1);
    for (const patch of [
      { targetSerial: 4 },
      { shape: 'area' },
      { shape: 'target', targetSerial: 3 },
      { map: 0 },
      { startsAt: NaN },
    ]) {
      expect(frame({ cues: [{ ...focus, ...patch }] }).combatCues).toBe(0);
    }
    const warm = frame().data.slice();
    const cool = frame({ cues: [{ ...focus, shape: 'target', sourceSerial: 1, targetSerial: 2 }] }).data;
    expect(cool.length).toBeGreaterThan(0);
    expect(cool).not.toEqual(warm);
    player.ghost = true;
    expect(frame().combatCues).toBe(0);
  });
  it('keeps gaze local to sampled actors and gives locomotion and gestures precedence', () => {
    const { actors, focus, player, world } = setup();
    attend(player, actors, [focus]);
    expect(actors[0].gazeSerial).toBe(1);
    expect(world.mobiles.get(2).gazeSerial).toBeUndefined();
    const w = { ...actors[1], humanoid: false, stride: 1, wildTick: 17 };
    const cue = { ...focus, sourceSerial: w.serial };
    attend(player, [w], [cue]);
    expect(w.attentive).toBeUndefined();
    w.stride = 0;
    w.action = 'attack';
    attend(player, [w], [cue]);
    expect(w.attentive).toBeUndefined();
    w.action = null;
    attend(player, [w], [cue]);
    expect(wildMotion(w, 'wolf')).toMatchObject({ alert: 1, nuzzle: 0, look: 0 });
  });
  it('requires a decoded gesture for a gathered spell and drops it on release, expiry or map change', () => {
    const { handlers, actors, frame } = setup();
    actors[0].action = 'cast';
    expect(frame({ cues: [] }).castCues).toBe(0);
    handlers.get('anim:custom')({ serial: 2, action: 16, staticFrame: 0 });
    expect(frame({ cues: [] }).castCues).toBe(0);
    handlers.get('anim:custom')({ serial: 2, action: 16 });
    const now = performance.now() + 240;
    const shot = frame({ cues: [], now });
    expect(shot.castCues).toBe(1);
    expect(shot.light[3]).toBe(0);
    expect(shot.bursts).toHaveLength(0);
    expect(frame({ cues: [], now: now + 1000 }).castCues).toBe(0);
    handlers.get('anim:custom')({ serial: 2, action: 16 });
    handlers.get('fx:graphic')({ type: 0, sourceSerial: 2, targetSerial: 1, graphic: 0x36bd, spellId: 18 });
    expect(frame({ cues: [], now }).castCues).toBe(0);
    handlers.get('player:teleported')();
    expect(frame({ cues: [], now }).data.length).toBe(0);
  });
  it('keeps reduced motion static and respects the existing effect budget in a crowd', () => {
    const { focus, handlers, actors, frame } = setup();
    const cues = actors.map((m) => ({ ...focus, sourceSerial: m.serial }));
    for (const m of actors) {
      m.action = 'cast';
      handlers.get('anim:custom')({ serial: m.serial, action: 16 });
    }
    const now = performance.now() + 200;
    const normal = frame({ cues, now });
    expect(normal).toMatchObject({ combatCues: 3, castCues: 4 });
    expect(normal.data.length).toBeLessThanOrEqual(cuePoints * 8);
    const small = frame({ cues, compact: true, now });
    expect(small).toMatchObject({ combatCues: 2, castCues: 2 });
    expect(small.data.length).toBeLessThan(normal.data.length);
    const still = frame({ cues, still: true, now }).data.slice();
    expect(frame({ cues, still: true, now: now + 80, at: 2700 }).data).toEqual(still);
    for (let i = 0; i < 60; i++) handlers.get('fx:graphic')({ type: 3, graphic: 0x3728, sourceSerial: 2 });
    const busy = frame({ cues, now });
    expect(busy.combatCues).toBe(3);
    expect(busy.data).toHaveLength(2200 * 8);
    expect(busy.data.every(Number.isFinite)).toBe(true);
  });
});
