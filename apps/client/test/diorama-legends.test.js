import { describe, it, expect } from 'vitest';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { indexModels, resolveVariant } from '../src/renderer/diorama-overrides.js';
import { actorStream } from '../src/renderer/diorama-mesh.js';
import { normalizeRigMesh } from '../src/shared/model-rig.js';
import { budgetRigs, townActivity } from '../src/renderer/diorama-town.js';
import { validProjection } from '../src/renderer/arcane-stage.js';
import { miniature, windowStream } from '../src/renderer/diorama-window.js';
import { dragonMouth } from '../src/renderer/diorama-bestiary.js';
import { paintSignature, spellInk, paintBreath } from '../src/renderer/diorama-sorcery.js';
import { createDioramaEffects } from '../src/renderer/diorama-effects.js';

const stockFile = (name) => readFileSync(new URL('../public/client-rigs/' + name, import.meta.url));
const stock = JSON.parse(stockFile('stock.json'));
const eye = { serial: 1, x: 0, y: 0, z: 0, self: true, body: 400 };
const actor = (serial, x = 3) => ({ serial, x, z: 0, y: 0, body: 50, species: 'skeleton', dir: 4 });
describe('Starter pack · streaming, lighting and visibility', () => {
  it('the stock manifest is optional and its three hashed meshes animate alongside procedural figures', () => {
    const models = indexModels({ entries: [], schema: 1 }, stock);
    expect(indexModels({ schema: 3, entries: [], disabledPacks: ['starter'] }, stock)).toBeNull();
    const people = [eye];
    for (const entry of stock.entries) {
      const bytes = stockFile(entry.asset + '.json');
      expect(createHash('sha256').update(bytes).digest('hex')).toBe(entry.asset);
      const target = { ...actor(entry.id), body: entry.id, species: entry.match };
      const record = resolveVariant(models.body.get(entry.id), target);
      record.mesh = normalizeRigMesh(JSON.parse(bytes));
      expect(record.mesh.faces.length).toBe(record.faceCount * 4);
      people.push(target);
    }
    expect(people.length).toBe(4);
    const draw = actorStream();
    budgetRigs(people, models, 1000, false, false);
    const a = draw(people, true, models);
    expect(a.rigs).toHaveLength(3);
    expect(a.count).toBe(stock.entries.reduce((n, r) => n + r.faceCount, 0));
    expect(a.data.every(Number.isFinite)).toBe(true);
    budgetRigs(people, models, 1070, false, false);
    const b = draw(people, true, models);
    expect(b.dirtyEnd).toBe(0);
    expect(b.rigs[0].palette).not.toEqual(a.rigs[0].palette);
    people[1].fall = 0.4;
    expect(draw(people, true, models).rigs[0].clip).toMatch(/death/i);
    people[2].fall = 0.4;
    expect(draw(people, true, models).rigs).toHaveLength(2);
  });
  it('favors the nearest actors, bounds crowds and stops rigs in reduced motion', () => {
    const models = indexModels({ entries: [], schema: 1 }, stock);
    const people = [
      eye,
      actor(2, 15),
      actor(3, 5),
      actor(4, 4),
      actor(5, 1),
      actor(6, 3),
      { ...actor(7), mounted: true },
    ];
    budgetRigs(people, models, 999, true, false);
    expect(people.filter((m) => m.rigTime === 0).map((m) => m.serial)).toEqual([4, 5, 6]);
    budgetRigs(people, models, 999, false, true);
    expect(people.filter((m) => m.rigTime > 0).map((m) => m.serial)).toEqual([5]);
    const self = { ...actor(1, 0), self: true },
      near = actor(2, 1);
    budgetRigs([self, near], models, 999, false, true, true);
    expect(near.rigTime).toBeGreaterThan(0);
    budgetRigs([self, near], { ...models, unavailableRig: () => true }, 1000, false, true, true);
    expect(near.rigTime).toBeUndefined();
    expect(near.downgradeRig).toBe(true);
  });
  it('moves a fire stream with the animated muzzle and never with an invisible target', () => {
    const dragon = { ...actor(2, 7), dir: 4, body: 197, species: 'dragon' };
    const a = dragonMouth(dragon),
      b = dragonMouth({ ...dragon, dir: 0 });
    expect(a.mouth[2]).toBeGreaterThan(1);
    expect(b.mouth[2]).toBeLessThan(-1);
    const beam = paintBreath(() => {}, [7, 0, 0], [0, 1, 0], 0.25, [1, 0.3, 0], false, a);
    expect(beam[0]).toEqual(a.mouth);
    const events = {},
      player = { ...eye, x: 14, y: 10 };
    const source = { ...dragon, x: 21, y: 10, body: 197 };
    const world = { mapId: 1, player, mobiles: new Map([[2, source]]) };
    const fx = createDioramaEffects(world, {
      on(k, fn) {
        events[k] = fn;
        return () => delete events[k];
      },
    });
    const origin = { map: 1, ox: 14, oz: 10, height: 0 };
    events['fx:graphic']({ sourceSerial: 2, targetSerial: 1, graphic: 0x36d4, type: 0 });
    const now = performance.now() + 220;
    const frame = fx.frame(origin, now, false, [dragon]);
    expect(frame.bursts).toHaveLength(3);
    expect(frame.data.every(Number.isFinite)).toBe(true);
    expect(fx.frame(origin, now, true, [dragon]).bursts).toEqual([]);
    source.hidden = true;
    expect(fx.frame(origin, now, false, [dragon]).data).toHaveLength(0);
    fx.dispose();
  });
  it('shares all five grimoire effects across the preview and live renderer', () => {
    const styles = new Set();
    for (const graphic of [0x376a, 0x36bd, 0x3728, 0x373a, 0x3709]) {
      const s = spellInk({ graphic, hue: 53, blend: 'glow' });
      styles.add(s.kind);
      const dots = [];
      paintSignature((p, c, r, a) => dots.push(...p, ...c, r, a), [1, 2, 3], s, 0.5, 1);
      expect(dots.every(Number.isFinite)).toBe(true);
    }
    expect(styles.size).toBe(5);
  });
  it('uses the game clock, respects a sleeping spot and keeps vendors in place', () => {
    const a = { ...actor(2), visualKey: 'blacksmith' };
    const world = { skyClock: { hour: 12 }, mobiles: new Map([[2, a]]) },
      model = { objects: [{ ...a, name: 'bed' }] };
    expect(townActivity(world, model, a, 0)).toBe('working');
    world.skyClock.hour = 23;
    expect(townActivity(world, model, a, 0)).toBe('sleeping');
    expect(townActivity(world, model, { ...a, visualKey: undefined }, 0)).toBeUndefined();
    expect(townActivity(world, { objects: [] }, a, 0)).toBeUndefined();
    expect(townActivity(world, model, { ...a, warMode: true }, 0)).toBeUndefined();
  });
  it('renders only the allowed miniature within its lease', () => {
    const projection = [
      [0, 0, 0x519, 0, 0],
      [1, 1, 0x520, 0, 1],
      [0, 0, 0xefa, 0, 2],
    ];
    expect(validProjection(projection)).toBe(true);
    for (const malformed of [
      [],
      [[7, 0, 666, 0, 2]],
      [[0, 0, -1, 0, 2]],
      [[0, 0, 1, 0, 4]],
      Array(81).fill(projection[0]),
    ])
      expect(validProjection(malformed)).toBe(false);
    const row = { x: 100, y: 100, z: 0, kind: 'mirror', map: 1, until: 250, projection };
    const stage = { enabled: true, cues: new Map([[11, row]]) };
    const origin = { map: 1, ox: 103, oz: 100, height: 0, half: 16 };
    const render = windowStream(stage, {});
    expect(miniature(row, origin, {}).data.every(Number.isFinite)).toBe(true);
    expect(render(origin, 0)).toBe(render(origin, 200));
    expect(render({ ...origin, map: 0 }, 120)).toBeUndefined();
    expect(render(origin, 260)).toBeUndefined();
  });
});
