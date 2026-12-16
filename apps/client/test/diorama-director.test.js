import { describe, it, expect } from 'vitest';
import { EventBus } from '../src/core/event-bus.js';
import { actorDirector } from '../src/renderer/diorama-director.js';
import { sampleFigure, drawFigures, drawHorseView } from '../src/renderer/diorama-figures.js';
import { drawGesture, drawHeld } from '../src/renderer/diorama-gesture.js';
import { createGeometry, STRIDE } from '../src/renderer/diorama-geometry.js';
import { family } from '../src/renderer/diorama-species.js';

const world = { player: { serial: 1 }, mobiles: new Map() };
const scene = { ox: 0, oz: 0, height: 0, half: 4, objects: [], map: 0 };
const sample = (body, extra = {}, anim) =>
  sampleFigure({ serial: 2, body, direction: 4, x: 0, y: 0, z: 0, ...extra }, world, {}, scene, anim, 100);
const player = () => sample(400, { serial: 1 });
function mesh(actor) {
  const g = createGeometry(5000);
  drawFigures(g, [actor]);
  const result = g.finish();
  expect(result.limited).toBe(false);
  expect(result.data.every(Number.isFinite)).toBe(true);
  return result.data;
}
function height(data) {
  let peak = 0;
  for (let j = 1; j < data.length; j += STRIDE) peak = Math.max(peak, data[j]);
  return peak;
}
describe('Actor stage', () => {
  it('respects flat and luminous material overrides on exposed clothing and the camera hands', () => {
    const layers = {
      3: 'boots',
      4: 'pants',
      5: 'shirt',
      7: 'gloves',
      10: 'gorget',
      13: 'plate armor',
      17: 'sash',
      19: 'sleeves',
      20: 'cloak',
      22: 'robe',
      23: 'skirt',
      24: 'leggings',
    };
    for (const [layer, name] of Object.entries(layers)) {
      const render = (surface) =>
        mesh({ ...player(), gear: { [layer]: { name, id: 30, color: 0x666666, surface } } });
      const luminous = render(18),
        plain = render(0);
      expect(
        luminous.some((v, i) => i % STRIDE === 8 && v === 18 && plain[i] === 0),
        name,
      ).toBe(true);
    }
    const camera = (surface) =>
      drawHeld(createGeometry(2300), {
        ...player(),
        warMode: true,
        gear: { 7: { name: 'gloves', surface }, 19: { name: 'sleeves', surface } },
      }).data;
    const plain = camera(0);
    expect(camera(18).some((v, i) => i % STRIDE === 8 && v === 18 && plain[i] === 0)).toBe(true);
  });
  it('uses the negotiated alias before names while preserving real player and ghost bodies', () => {
    expect(sample(728, { visualKey: 'medusa', name: 'unknown' })).toMatchObject({
      species: 'lizardman',
      visualKey: 'medusa',
    });
    expect(sample(728, { visualKey: 'tarantula', name: 'Medusa' }).species).toBe('spider');
    expect(sample(728, { visualKey: '../../medusa' }).visualKey).toBeUndefined();
    expect(sample(728, { visualKey: 'medusa', visualBody: 400 }).visualKey).toBeUndefined();
    expect(sample(54, { serial: 1, name: 'Ratman', visualKey: 'ratman' }).species).toBe('troll');
    expect(sample(402, { visualKey: 'medusa' })).toMatchObject({
      ghost: true,
      humanoid: true,
      visualKey: undefined,
    });
    expect(sample(217, { dead: true })).toMatchObject({ species: 'wolf', humanoid: false, ghost: false });
    expect(sample(400, { visualKey: 'medusa' }).species).toBeUndefined();
  });
  it('covers extinct species, summons and alternate spell forms even with no name packet', () => {
    for (const [body, expected] of [
      [1285, 'dinosaur'],
      [1293, 'larva'],
      [1294, 'pterosaur'],
      [788, 'sphinx'],
      [1428, 'jackbox'],
      [692, 'blades'],
      [285, 'treant'],
      [705, 'golem'],
      [731, 'golem'],
      [746, 'demon'],
      [747, 'wraith'],
      [748, 'wraith'],
      [749, 'lich'],
      [752, 'golem'],
    ]) {
      expect(family(body)).toBe(expected);
      expect(mesh(sample(body)).length).toBeGreaterThan(80 * 3 * STRIDE);
    }
    expect(family(1294, 'unknown', 'dragon-turtle-hatchling')).toBe('turtle');
    expect(family(1289, 'stocking serpent')).toBe('serpent');
    expect(height(mesh(sample(1288)))).toBeGreaterThan(
      height(mesh(sample(1294, { name: 'dragon turtle hatchling' }))),
    );
  });
  it('distinguishes attack groups and leaves group 15 as war walking', () => {
    for (const [action, style] of [
      [12, 'overhead'],
      ['attack2H', 'overhead'],
      ['attackUnarmed2', 'hook'],
      ['attack2HWide', 'sweep'],
      [14, 'jab'],
      [26, 'mounted'],
    ]) {
      expect(sample(400, {}, { action })).toMatchObject({ action: 'attack', style });
    }
    expect(sample(400, {}, { action: 15 }).action).toBeNull();
    expect(sample(400, {}, { action: 'castArea' }).action).toBe('cast');
    expect(sample(400, {}, { action: 76 }).action).toBe('block');
  });
  it('places feet relative to the moving step, including an uphill diagonal', () => {
    const actor = sample(400, {
      x: 1,
      y: 1,
      z: 4,
      direction: 3,
      moveSortStartRow: 0,
      moveSortEndRow: 2,
      offsetStartAt: 0,
      offsetEndAt: 200,
      offsetStartX: 0,
      offsetStartY: -28,
    });
    expect(actor.grade).toBeCloseTo(4 / 7);
    expect(actor.y).toBeCloseTo(2 / 7);
    expect(mesh(actor)).not.toEqual(mesh({ ...actor, grade: 0 }));
  });
  it('sits on a seat at the correct height, never on a roof and never on horseback', () => {
    const director = actorDirector(world, new EventBus());
    const origin = { ...scene, objects: [{ x: 0, z: 0, y: 0, name: 'wooden chair' }] };
    const people = [
      player(),
      sample(400, { serial: 2, z: 14 }),
      { ...sample(400, { serial: 3 }), mounted: true },
    ];
    director.update(people, origin, 0, false);
    expect(people[0].sitting).toBe(true);
    expect(people[1].sitting).toBeUndefined();
    expect(people[2].sitting).toBeUndefined();
    expect(height(mesh(people[0]))).toBeLessThan(height(mesh(player())) - 0.21);
    director.dispose();
  });
  it('turns the head towards a visible speaker, smooths turns and clears temporal state in still mode', () => {
    const bus = new EventBus(),
      director = actorDirector(world, bus);
    const now = performance.now();
    director.update([player(), sample(400, { x: 1 })], scene, now, false);
    bus.emit('message:overhead', { serial: 2, text: 'Do not retain this.' });
    const next = [player(), sample(400, { x: 1, direction: 5 })];
    director.update(next, scene, now + 200, false);
    expect(next[0].look).toBeGreaterThan(0.1);
    expect(next[1].turn).toBeCloseTo(Math.PI / 4);
    expect(JSON.stringify(next)).not.toContain('retain');
    expect(director.active).toBe(true);
    const still = [player(), sample(400, { x: 1 })];
    director.update(still, scene, now + 220, true);
    expect(still[0].look).toBeUndefined();
    expect(still[0].breath).toBeUndefined();
    expect(director.active).toBe(false);
    director.dispose();
  });
  it('reacts only to visible actors, never interprets a miss as a dodge, and disposes listeners', () => {
    const bus = new EventBus(),
      director = actorDirector(world, bus);
    const now = performance.now();
    director.update([player()], scene, now, false);
    bus.emit('anim:custom', { serial: 1, action: 'block' });
    bus.emit('mobile:death', { serial: 888, corpseSerial: 444 });
    const people = [player()];
    director.update(people, scene, now + 100, false);
    expect(people).toHaveLength(1);
    expect(people[0].action).toBe('block');
    expect(director.gesture(now + 200).kind).toBe('block');
    expect(director.gesture(now + 500)).toBeNull();
    director.dispose();
    expect([...bus._subs.values()].every((group) => group.size === 0)).toBe(true);
  });
  it('anchors a fall to its world position across viewport pans, and releases it after the animation', () => {
    const bus = new EventBus(),
      director = actorDirector(world, bus);
    const now = performance.now();
    const dog = sample(217, { x: 2 });
    director.update([player(), dog], scene, now, false);
    bus.emit('mobile:death', { serial: 2, corpseSerial: 4099 });
    const next = [player()];
    director.update(next, { ...scene, ox: 1 }, now + 450, false);
    expect(next[1]).toMatchObject({ x: 1, serial: 4099, self: false });
    expect(next[1].fall).toBeGreaterThan(0.3);
    expect(height(mesh(next[1]))).toBeLessThan(height(mesh(dog)));
    const late = [player()];
    director.update(late, scene, now + 900, false);
    expect(late).toHaveLength(1);
    expect(director.active).toBe(false);
    director.dispose();
  });
  it('changes habitat only on entering visibility and always respects a server hue', () => {
    const director = actorDirector(world, new EventBus());
    const ground = [];
    ground[44] = { id: 23, known: true, name: 'snow', y: 0 };
    const p = [player(), sample(217), sample(217, { serial: 3, hue: 32 })];
    director.update(p, { ...scene, ground }, 0, false);
    expect(p[1].habitat).toBe('snow');
    expect(p[2].habitat).toBeUndefined();
    const next = [player(), sample(217, { x: 1 })];
    director.update(next, scene, 120, false);
    expect(next[1].habitat).toBe('snow');
    director.dispose();
  });
  it('changes camera poses for defensive cues, equipping gear and charging on horseback', () => {
    const director = actorDirector(world, new EventBus());
    const me = player(),
      armed = { ...me, gear: { 1: { id: 0xf5e, name: 'sword' }, 2: { id: 0x1b72, name: 'shield' } } };
    director.update([me], scene, 0, false);
    director.update([armed], scene, 90, false);
    expect(armed.equip).toBe(0);
    const camera = () => createGeometry(2300);
    const check = (result) => {
      expect(result.limited).toBe(false);
      expect(result.data.every(Number.isFinite)).toBe(true);
      return result.data;
    };
    expect(check(drawHeld(camera(), armed))).not.toEqual(check(drawHeld(camera(), { ...armed, equip: 1 })));
    const attack = check(drawGesture(camera(), armed, { kind: 'attack', t: 0.47 }));
    for (const kind of ['block', 'dodge', 'hit'])
      expect(check(drawGesture(camera(), armed, { kind, t: 0.47 }))).not.toEqual(attack);
    const horse = camera(),
      charged = camera();
    drawHorseView(horse, 0);
    drawHorseView(charged, 0, undefined, undefined, { action: 'attack', frame: 4, frames: 8 });
    expect(check(charged.finish())).not.toEqual(check(horse.finish()));
    director.dispose();
  });
});
