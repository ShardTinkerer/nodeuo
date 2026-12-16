import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { planActors, weightTransfer } from '../src/renderer/diorama-performance.js';
import { drawFigures, sampleFigure } from '../src/renderer/diorama-figures.js';
import { indexModels, resolveVariant } from '../src/renderer/diorama-overrides.js';
import { budgetRigs } from '../src/renderer/diorama-town.js';
import { actorStream } from '../src/renderer/diorama-mesh.js';
import { createGeometry, STRIDE } from '../src/renderer/diorama-geometry.js';
import { drawGesture } from '../src/renderer/diorama-gesture.js';

const load = (name) =>
  JSON.parse(readFileSync(new URL('../public/client-rigs/' + name + '.json', import.meta.url)));
const stock = load('stock'),
  native = load('anatomy/index');
const tables = indexModels({ schema: 3, entries: [] }, stock, native);
const hero = () => ({ serial: 1, body: 400, humanoid: true, gear: {}, x: 0, y: 0, z: 0, self: true, dir: 4 });
const mob = (species = 'orc', body = 17, x = 1.5, serial = 2) => ({
  species,
  body,
  serial,
  x,
  y: 0,
  z: 0,
  dir: 4,
});
function pose(actor, options = {}, before) {
  const people = [hero(), actor];
  const prev = new Map();
  if (before) prev.set(before.serial, { last: before });
  planActors(people, prev, { quality: 'cinematic', hideSelf: true, ...options });
  return actor;
}
function geometry(actor, budget = 4480) {
  const g = createGeometry(budget);
  drawFigures(g, [actor]);
  const result = g.finish();
  expect(result.limited).toBe(false);
  expect(result.data.every(Number.isFinite)).toBe(true);
  return result;
}
const entries = [
  ['orc', 17],
  ['troll', 53],
  ['goblin', 723],
  ['skeleton', 50],
  ['zombie', 3],
  ['wolf', 225],
  ['horse', 200],
  ['dragon', 197],
];
const pick = (actor) => resolveVariant(tables.body.get(actor.body), actor);
describe('Field portraits on the real actor path', () => {
  it('chooses the articulated orc before a starter, including the first-person duel distance', () => {
    for (const x of [1, 3, 7, 10]) {
      const actor = pose({ ...mob('orc', 17, x), visualKey: 'orc' });
      expect(actor.liveBody).toBe('orc');
      expect(pick(actor)).toBeUndefined();
      const people = [hero(), actor];
      budgetRigs(people, tables, 1000, false, false, true);
      expect(actor.rigTime).toBeUndefined();
      const mesh = actorStream()(people, true, tables);
      expect(mesh.rigs).toHaveLength(0);
      expect(mesh.ends.map((e) => e.serial)).toEqual([actor.serial]);
      expect(mesh.count).toBeGreaterThan(1550);
      expect(mesh.count).toBeLessThan(4000);
    }
  });
  it('preserves explicit overrides, previews and ambiguous UO body numbers', () => {
    const actor = pose(mob());
    const base = { id: 17 },
      dyed = { id: 17, hue: 13 },
      custom = { id: 17, variant: 'definition' };
    const slot = new Map([
      ['base', base],
      ['hue/13', dyed],
      ['definition/orc', custom],
    ]);
    expect(resolveVariant(slot, actor)).toBe(base);
    expect(resolveVariant(slot, { ...actor, hue: 13 })).toBe(dyed);
    expect(resolveVariant(slot, { ...actor, hue: 13, visualKey: 'orc' })).toBe(custom);
    expect(pick({ ...actor, previewSource: 'native' }).nativeSkin).toBe(true);
    for (const [kind, id] of [
      ['bird', 7],
      ['wolf', 1423],
      ['orc', 767],
      ['horse', 144],
      ['goblin', 779],
      ['skeleton', 18],
    ]) {
      const original = mob(kind, id);
      const selected = pick(original);
      const live = pose(original);
      expect(live.liveBody).toBeUndefined();
      expect(pick(live)).toBe(selected);
    }
    expect(pick(pose(mob('skeleton', 50, 5))).nativeSkin).toBe(true);
  });
  it.each(entries)(
    'animates the close %s, retaining finite vertices through attack, stop and turn',
    (kind, id) => {
      const actor = pose(mob(kind, id));
      expect(actor.liveBody).toBe(kind);
      expect(actor.study).toBe(2);
      const rest = geometry(actor);
      expect(rest.count).toBeGreaterThan(1650);
      const action = geometry({
        ...actor,
        action: 'attack',
        frame: 10,
        frames: 24,
        stride: 0.21,
        lift: -0.073,
        bank: 0.07,
        turn: 0.452,
        brace: 0.1,
      });
      expect(action.data.some((v, i) => i % STRIDE < 3 && Math.abs(v - rest.data[i]) > 0.04)).toBe(true);
      const cheaper = geometry(pose(mob(kind, id), { limited: true }), 2950);
      expect(cheaper.count).toBeLessThan(rest.count);
    },
  );
  it('keeps focus and hysteresis, while reserving pick spans throughout a dense parade', () => {
    const prior = pose(mob('troll', 53, 3.54));
    expect(pose(mob('troll', 53, 3.96), {}, prior).study).toBe(2);
    expect(pose(mob('troll', 53, 4.52), {}, prior).study).toBeUndefined();
    const people = [
      hero(),
      ...Array.from({ length: 79 }, (_, i) => mob(...entries[i % entries.length], 1 + i * 0.032, i + 2)),
    ];
    planActors(people, new Map(), { quality: 'cinematic', focus: 10, hideSelf: true });
    expect(people.filter((v) => v.study).map((v) => v.serial)).toEqual([10]);
    const mesh = actorStream()(people, true);
    expect(mesh.limited).toBe(false);
    expect(mesh.ends).toHaveLength(79);
    expect(mesh.ends.every((e, i, a) => e.end > (a[i - 1]?.end ?? 0))).toBe(true);
  });
  it('brakes and counter-turns smoothly without translating the actor', () => {
    const state = {};
    const step = (stride, turn = 0) => {
      const actor = { ...hero(), stride, running: !!stride, turn };
      weightTransfer(actor, state, 32);
      expect([actor.x, actor.y, actor.z]).toEqual([0, 0, 0]);
      return actor;
    };
    step(0);
    for (let i = 0; i < 20; i++) step(0.26, 0.64);
    const moving = step(0.26, 0.64);
    expect(moving.bank).toBeLessThan(0);
    expect(moving.pitchForward).toBeGreaterThan(0);
    step(0);
    const braking = step(0);
    expect(braking.brace).toBeGreaterThan(0);
    expect(braking.pitchForward).toBeLessThan(moving.pitchForward);
    for (let i = 0; i < 30; i++) step(0);
    const rested = step(0);
    expect([rested.pitchForward, rested.brace, rested.bank]).toEqual([undefined, undefined, undefined]);
  });
  it('fits a dyed leather outfit without inferring wear from player damage', () => {
    const item = { itemId: 0x13cc };
    const player = { ...hero(), hp: 1, hpMax: 50, equipment: new Map([[13, item]]) };
    const actor = sampleFigure(player, { player }, {}, { ox: 0, oz: 0, height: 0 });
    expect(actor.gear[13]?.wear).toBeUndefined();
    item.durability = 3;
    item.maxDurability = 50;
    expect(sampleFigure(player, { player }, {}, { ox: 0, oz: 0, height: 0 }).gear[13].wear).toBe(2);
    const gear = {
      6: { name: 'leather cap' },
      13: { name: 'leather tunic', color: 0x8c534c },
      19: { name: 'leather sleeves' },
    };
    const person = { ...hero(), gear, detailTier: 3, refine: true };
    const rest = geometry(person, 10000);
    gear[13].wear = 2;
    expect(geometry(person, 10000).count).toBeGreaterThan(rest.count);
    const arm = (wear) =>
      drawGesture(
        createGeometry(2600),
        { ...person, gear: { 19: { ...gear[19], wear } } },
        { kind: 'cast', t: 0.61, school: 'magery' },
      );
    expect(arm(2).limited).toBe(false);
    expect(arm(2).count).toBeGreaterThan(arm(0).count);
  });
});
