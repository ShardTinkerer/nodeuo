import { describe, expect, it } from 'vitest';
import { EventBus } from '../src/core/event-bus.js';
import { createDioramaEffects } from '../src/renderer/diorama-effects.js';
import { schoolFor } from '../src/renderer/diorama-schools.js';

const origin = { map: 1, ox: 51, oz: 52, height: 0 };
function cast(id, pick, stage) {
  const events = new EventBus();
  const player = { body: 400, x: 51, y: 52, z: 0, serial: 1 };
  const enemy = { body: 17, x: 52, y: 54, z: 0, serial: 2 };
  const effects = createDioramaEffects({ player, mapId: 1, mobiles: new Map([[2, enemy]]) }, events, stage);
  events.emit('diorama:spell', { id });
  if (pick !== undefined) {
    events.emit('target:active', {});
    events.emit('target:cleared', pick);
  }
  return {
    events,
    effects,
    enemy,
    frame: (reduced = false) => effects.frame(origin, performance.now() + 334, reduced),
  };
}

describe('3D school releases', () => {
  it('only enhances known spell IDs and keeps the individual school hues', () => {
    const lights = new Set();
    for (const [first, last, name] of [
      [1, 64, 'magery'],
      [101, 117, 'necromancy'],
      [201, 210, 'chivalry'],
      [601, 616, 'spellweaving'],
      [678, 693, 'mysticism'],
    ]) {
      expect(schoolFor(last)).toBe(name);
      expect(schoolFor(last + 1)).toBeUndefined();
      const { events, effects, frame } = cast(first);
      expect(effects.active).toBe(false);
      events.emit('anim:custom', { serial: 1, action: 16 });
      expect(frame().motion.school).toBe(name);
      expect(frame().data.length).toBe(0);
      events.emit('fx:graphic', { type: 3, graphic: 0x3740, sourceSerial: 1 });
      const fx = frame();
      expect(fx.motion).toMatchObject({ school: name, release: true });
      expect(fx.data.length).toBeGreaterThan(200 * 8);
      expect(fx.data.every(Number.isFinite)).toBe(true);
      lights.add(fx.bursts[0].color);
      expect(frame(true).data).toHaveLength(8);
      expect(frame(true).bursts).toHaveLength(0);
      effects.dispose();
    }
    expect(lights.size).toBe(5);
    expect(schoolFor('101')).toBeUndefined();
  });

  it('matches only the actual selected mobile or tile and forgets a cancelled request', () => {
    const payload = { type: 3, sourceSerial: 2, graphic: 0x3740 };
    for (const pick of [undefined, null, { serial: 3 }, { serial: 2 }]) {
      const { events, effects, enemy, frame } = cast(601, pick);
      events.emit('fx:graphic', payload);
      expect(frame().motion?.school).toBe(pick?.serial === 2 ? 'spellweaving' : undefined);
      enemy.hidden = true;
      expect(frame().data.length).toBe(0);
      effects.dispose();
    }
    const { effects, events, frame } = cast(678, { serial: 0, x: 51, y: 55, z: 7 });
    events.emit('fx:graphic', { type: 2, sx: 52, sy: 55, sz: 7, graphic: 0x3740 });
    expect(frame().motion?.school).toBeUndefined();
    events.emit('fx:graphic', { type: 2, sx: 51, sy: 55, sz: 7, graphic: 0x3740 });
    expect(frame().motion.school).toBe('mysticism');
    effects.dispose();
  });

  it('uses the four-light budget for glasswork only while in view on the same facet', () => {
    const stage = { cues: new Map(), surfaces: new Map() };
    for (let i = 0; i < 12; i++)
      stage.surfaces.set(i, {
        x: 51 + i,
        y: 50,
        z: 0,
        map: 1,
        colour: i % 5,
        kind: 1,
        expires: performance.now() + 3000,
      });
    const { effects, frame } = cast(0, undefined, stage);
    expect(frame().bursts).toHaveLength(4);
    expect(frame().data.length).toBeLessThanOrEqual(900 * 8);
    expect(frame(true).bursts).toHaveLength(0);
    expect(effects.frame({ ...origin, map: 0 }, performance.now()).bursts).toHaveLength(0);
    effects.dispose();
  });
});
