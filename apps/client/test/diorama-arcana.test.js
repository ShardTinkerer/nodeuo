// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Container } from 'pixi.js';
import { ArcaneStage } from '../src/renderer/arcane-stage.js';
import { createDioramaEffects } from '../src/renderer/diorama-effects.js';
import { bus } from '../src/core/event-bus.js';
import { world } from '../src/world/world.js';

const origin = { map: 1, ox: 50, oz: 50, height: 7, half: 16 };
let stage, effects, previous;
const send = (kind, serial, x = 52) =>
  bus.emit('fx:graphic', {
    kind: 'graphic',
    type: 2,
    sx: x,
    sy: 50,
    sz: kind === 'lantern' ? 19 : 7,
    sceneCue: { kind, serial, map: 1 },
  });
const frame = (ms, reduced = false, model = origin) =>
  effects.frame(model, performance.now() + ms, reduced).data.slice();

beforeEach(() => {
  previous = { player: world.player, mapId: world.mapId, items: world.items, mobiles: world.mobiles };
  const entity = { x: 52, y: 50, z: 7, map: 1 };
  world.player = { ...entity, x: 50, serial: 1 };
  world.mapId = 1;
  world.mobiles = new Map([[2, { ...entity, serial: 2 }]]);
  world.items = new Map([
    [3, { ...entity, serial: 3, itemId: 0xf6c }],
    [4, { ...entity, serial: 4, itemId: 0xb20 }],
  ]);
  stage = new ArcaneStage(new Container());
  effects = createDioramaEffects(world, bus, stage);
});
afterEach(() => {
  effects.dispose();
  stage.destroy();
  Object.assign(world, previous);
});

describe('Negotiated Arcane Stage projections in 3D', () => {
  it('keeps projected gates through the camera switch, independent of geometry origin, until removal', () => {
    effects.dispose();
    send('portal', 3);
    effects = createDioramaEffects(world, bus, stage);
    expect(effects.active).toBe(true);
    const first = frame(500, true);
    expect(first.length).toBeGreaterThan(100 * 8);
    expect(first.every(Number.isFinite)).toBe(true);
    expect(frame(6000, true)).toEqual(first);
    expect(frame(500, true, { ...origin, ox: 52 })[0]).toBeCloseTo(first[0] - 2);
    expect(frame(500, false, { ...origin, map: 0 })).toHaveLength(0);
    bus.emit('entity:removed', { serial: 3 });
    expect(frame(600)).toHaveLength(0);
    expect(effects.active).toBe(false);
  });

  it('fails closed on absent, stale, moved, hidden or substituted entities and wrong coordinates', () => {
    send('guide', 99);
    send('awaken', 2, 55);
    send('portal', 4);
    send('custom', 3);
    expect(frame(20)).toHaveLength(0);
    send('awaken', 2);
    expect(frame(300).length).toBeGreaterThan(frame(5000).length);
    world.mobiles.get(2).hidden = true;
    stage.tick();
    expect(frame(400)).toHaveLength(0);
    send('portal', 3);
    world.items.set(3, { ...world.items.get(3) });
    stage.tick();
    expect(frame(500)).toHaveLength(0);
    send('portal', 3);
    world.items.get(3).x += 1;
    stage.tick();
    expect(frame(600)).toHaveLength(0);
  });

  it('renders only the validated panes, caps their budget, then expires the restored lamp finale', () => {
    const tiles = Array.from({ length: 25 }, (_, i) => [50 + (i % 5), 50 + Math.floor(i / 5), 7, i % 5, 1]);
    bus.emit('fx:graphic', { stage: { map: 0, tiles } });
    expect(frame(100)).toHaveLength(0);
    bus.emit('fx:graphic', { stage: { map: 1, tiles } });
    expect(frame(100)).toHaveLength(900 * 8);
    stage.tick(performance.now() + 6000);
    expect(frame(6000)).toHaveLength(0);
    send('lantern', 4);
    expect(frame(900).length).toBeGreaterThan(100 * 8);
    expect(frame(900, true)).toHaveLength(8);
    expect(frame(4300)).toHaveLength(0);
    bus.emit('net:session-reset');
    expect(stage.cues.size).toBe(0);
  });

  it('announces active phase changes locally, ignoring lists, drafts and supplied locations', () => {
    const event = {
      id: 'bell',
      currentPhase: 'dawn',
      revision: 1,
      status: 'draft',
      phases: [{ id: 'dawn', environment: { x: 777, y: 888 } }],
    };
    bus.emit('world:live-events', { ok: true, events: [event] });
    bus.emit('world:live-events', { ok: true, event });
    expect(frame(150)).toHaveLength(0);
    event.status = 'active';
    bus.emit('world:live-events', { ok: true, event });
    const data = frame(1500);
    expect(data.length).toBeGreaterThan(0);
    expect(data.every((n) => Number.isFinite(n) && Math.abs(n) < 5)).toBe(true);
    expect(frame(3600)).toHaveLength(0);
    bus.emit('world:live-events', { ok: true, event: { id: event.id, status: 'completed', revision: 2 } });
    expect(frame(500).length).toBeGreaterThan(0);
    bus.emit('world:live-events', { ok: true, event: { id: event.id, status: 'withdrawn', revision: 3 } });
    expect(frame(500)).toHaveLength(0);
    bus.emit('world:live-events', { ok: true, event: { ...event, revision: 4 } });
    expect(frame(500).length).toBeGreaterThan(0);
    bus.emit('player:teleported');
    expect(frame(500)).toHaveLength(0);
  });
});
