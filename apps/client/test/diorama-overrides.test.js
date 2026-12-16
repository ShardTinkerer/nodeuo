import { afterEach, describe, expect, it, vi } from 'vitest';
import { createGeometry } from '../src/renderer/diorama-geometry.js';
import { drawModel } from '../src/renderer/diorama-model-kit.js';
import { actorStream } from '../src/renderer/diorama-mesh.js';
import {
  indexModels,
  workerModels,
  drawObjectOverrides,
  drawActorOverride,
  loadDioramaOverrides,
  resolveVariant,
} from '../src/renderer/diorama-overrides.js';
import {
  normalizeCatalogue,
  MODEL_SHAPES,
  MAX_FACES,
  MAX_MODEL_BYTES,
  MODEL_CREATURES,
  catalogueCost,
} from '../src/shared/model-catalogue.js';

const lamp = {
  kind: 'art',
  id: 0xb20,
  shape: 'beacon',
  material: 'iron',
  color: '#abcdef',
  scale: 1,
  yaw: 0,
  lift: 0,
};
const mesh = { vertices: [0, 0, 0, 10000, 0, 0, 0, 10000, 0], faces: [0, 1, 2, 0xffffff] };
const face = { ...lamp, shape: 'glb', mesh };
const entry = (...entries) => ({ schema: 1, entries });
const actor = { x: 1, y: 2, z: 3, serial: 1, body: 12, dir: 4, gear: {} };
const point = { id: lamp.id, x: 2, y: 3, z: -2 };
const house = { id: 100, x: 1, y: 0, z: 0, tiles: [{ ...point }] };
const multi = { ...lamp, id: 100, kind: 'multi', shape: 'tower' };
const body = { ...face, kind: 'body', id: 12 };

describe('3D model catalogue', () => {
  it('keeps plain mappings compatible and resolves conditional variants independent of entry order', () => {
    const stack = { ...lamp, variant: 'stack', shape: 'shrine' };
    const hue = { ...lamp, variant: 'hue', match: 32, shape: 'arch' };
    const facet = { ...lamp, variant: 'facet', match: 2, shape: 'tower' };
    expect(normalizeCatalogue(entry(lamp)).schema).toBe(1);
    for (const rows of [
      [lamp, stack, hue, facet],
      [hue, facet, stack, lamp],
    ]) {
      const source = normalizeCatalogue(entry(...rows));
      expect(source.schema).toBe(2);
      const slot = indexModels(source).art.get(lamp.id);
      expect(resolveVariant(slot, { amount: 2, hue: 32 }, 2)).toEqual(hue);
      expect(resolveVariant(slot, { amount: 2 }, 2)).toEqual(stack);
      expect(resolveVariant(slot, {}, 2)).toEqual(facet);
      expect(resolveVariant(slot, {}, 3)).toEqual(lamp);
    }
    const tables = indexModels(entry({ ...body, variant: 'attack' }, { ...body, variant: 'walk' }));
    expect(resolveVariant(tables.body.get(12), { action: 'attack', stride: 0.1 }).variant).toBe('attack');
    expect(resolveVariant(tables.body.get(12), { stride: -0.1 }).variant).toBe('walk');
    expect(resolveVariant(tables.body.get(12), {})).toBeUndefined();
  });
  it('lets component artwork survive a nonmatching multi variant in the worker', () => {
    const overrides = indexModels(entry(face, { ...multi, variant: 'facet', match: 3 }));
    const model = { houses: [house], objects: [], map: 1, overrides };
    const sent = structuredClone(workerModels(model));
    expect(sent.overrides.art.has(face.id)).toBe(true);
    expect(sent.overrides.multi.size).toBe(0);
    expect(drawObjectOverrides(createGeometry(), sent).houses[0].tiles).toHaveLength(0);
  });
  it('anchors an imported vertex at the target after a nontrivial scale, yaw and lift', () => {
    const g = createGeometry();
    const record = { ...face, scale: 2, yaw: 90, anchorX: 1, lift: 0.75 };
    drawModel(g, record, point);
    const v = g.finish().data;
    expect(v[9]).toBeCloseTo(point.x);
    expect(v[10]).toBeCloseTo(point.y + 0.75);
    expect(v[11]).toBeCloseTo(point.z);
    expect(v[2]).toBeCloseTo(point.z + 2);
  });
  it('validates variant selectors, anchors and credit, including UTF-8 catalogue cost', () => {
    for (const patch of [
      { variant: 'walk' },
      { variant: 'hue', match: 65536 },
      { variant: 'facet', match: -1 },
      { variant: 'facet' },
      { anchorZ: 9 },
      { anchorY: NaN },
      { credit: 'a'.repeat(181) },
      { credit: 'a\nb' },
    ])
      expect(() => normalizeCatalogue(entry({ ...face, ...patch }))).toThrow();
    const data = normalizeCatalogue(entry({ ...face, credit: 'A. Renée · CC0' }));
    expect(catalogueCost(data)).toEqual({
      faces: 1,
      assignments: 1,
      bytes: Buffer.byteLength(JSON.stringify(data) + '\n'),
    });
  });
  it('accepts standard ID namespaces independently, rejects duplicates, invalid indices and oversized geometry', () => {
    expect(indexModels(entry())).toBeNull();
    expect(normalizeCatalogue(entry(lamp, { ...lamp, kind: 'body' })).entries).toHaveLength(2);
    expect(() => indexModels(entry(lamp, lamp))).toThrow(/Duplicate/);
    for (const bad of [
      { id: -1 },
      { id: 65536 },
      { kind: 'toString' },
      { material: '__proto__' },
      { shape: 'constructor' },
      { scale: -1 },
      { yaw: Infinity },
      { lift: NaN },
      { color: 'red' },
      { mesh: { ...mesh, faces: [0, 1, 3, 1] } },
      { mesh: { ...mesh, faces: [0, 1, 0, 1] } },
      { mesh: { ...mesh, vertices: [0, 1] } },
      { mesh: { ...mesh, faces: Array(2401).fill(mesh.faces).flat() } },
    ])
      expect(() => indexModels(entry({ ...face, ...bad }))).toThrow();
    expect(() =>
      indexModels(entry({ ...body, mesh: { ...mesh, faces: Array(801).fill(mesh.faces).flat() } })),
    ).toThrow();
  });
  it.each(Object.keys(MODEL_SHAPES))('emits bounded, finite geometry for %s', (shape) => {
    const g = createGeometry(MODEL_CREATURES[shape] ? MAX_FACES : 512);
    drawModel(g, { ...face, shape }, point);
    expect(g.count).toBeGreaterThan(0);
    expect(g.full).toBe(false);
    expect(g.finish().data.every(Number.isFinite)).toBe(true);
  });
  it('retains the actor rig for mounted players, distant actors and ghosts', () => {
    const tables = indexModels(entry(body));
    const g = createGeometry();
    expect(drawActorOverride(g, { ...actor, mounted: true }, false, tables)).toBe(false);
    expect(drawActorOverride(g, { ...actor, ghost: true }, false, tables)).toBe(false);
    expect(drawActorOverride(g, actor, true, tables)).toBe(false);
    expect(g.count).toBe(0);
    expect(drawActorOverride(g, actor, false, tables)).toBe(true);
    expect(g.count).toBe(1);
    expect([...g.finish().data.slice(0, 3)]).toEqual([1, 2, 3]);
  });
  it('reuses unchanged figures and rebuilds actors when a mapping changes or is cleared', () => {
    const draw = actorStream();
    const tables = indexModels(entry(body));
    expect(draw([actor], false, tables).count).toBe(1);
    expect(draw([actor], false, tables).dirtyEnd).toBe(0);
    const changed = indexModels(entry({ ...body, lift: 0.5 }));
    expect(draw([actor], false, changed).data[1]).toBe(2.5);
    expect(draw([actor], false, null).count).toBeGreaterThan(1);
  });
  it('sends nearby geometry only, prioritises a whole house, and never modifies the world snapshot', () => {
    const model = {
      objects: [point, { ...point, id: 14 }],
      houses: [house],
      overrides: indexModels(entry(lamp, multi, body, { ...face, id: 91 })),
    };
    const worker = structuredClone(workerModels(model));
    expect(worker.overrides.body).toBeUndefined();
    expect([...worker.overrides.art.keys()]).toEqual([lamp.id]);
    expect([...worker.overrides.multi.keys()]).toEqual([100]);
    const g = createGeometry();
    const next = drawObjectOverrides(g, worker);
    expect(next.objects.map((o) => o.id)).toEqual([14]);
    expect(next.houses).toHaveLength(0);
    expect(worker.houses).toHaveLength(1);
    expect(worker.objects).toHaveLength(2);
    const fallback = workerModels({ ...model, objects: [], overrides: indexModels(entry(face)) });
    const rendered = drawObjectOverrides(g, fallback);
    expect(rendered.houses[0].tiles).toHaveLength(0);
    expect(model.houses[0].tiles).toHaveLength(1);
    expect(workerModels({ ...model, overrides: indexModels(entry(body)) }).overrides).toBeNull();
  });
  it('keeps existing geometry when many repeated IDs exceed the override budget', () => {
    const heavy = { ...face, mesh: { ...mesh, faces: Array(2400).fill(mesh.faces).flat() } };
    const objects = Array.from({ length: 12 }, (_, i) => ({ ...point, x: 12 - i }));
    const g = createGeometry();
    const next = drawObjectOverrides(g, { objects, houses: [], overrides: indexModels(entry(heavy)) });
    expect(g.count).toBe(24000);
    expect(next.objects.map((o) => o.x)).toEqual([12, 11]);
  });
});
describe('same-origin loading', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('refreshes only from this client and drops malformed or oversized catalogues', async () => {
    vi.stubGlobal('window', {});
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(Response.json(entry(lamp)))
      .mockResolvedValueOnce(Response.json(entry({ ...lamp, shape: 'bad' })))
      .mockResolvedValueOnce(
        new Response(JSON.stringify(entry(lamp)), {
          headers: { 'content-length': String(MAX_MODEL_BYTES + 1) },
        }),
      );
    vi.stubGlobal('fetch', fetcher);
    const invalidate = vi.fn();
    const source = loadDioramaOverrides(invalidate);
    await vi.waitFor(() => expect(source.value?.art.size).toBe(1));
    expect(fetcher).toHaveBeenCalledWith(
      '/client-models.json',
      expect.objectContaining({ mode: 'same-origin', redirect: 'error' }),
    );
    await source.reload();
    expect(source.value).toBeNull();
    await source.reload();
    expect(source.value).toBeNull();
    expect(invalidate).toHaveBeenCalledTimes(2);
    source.destroy();
    await source.reload();
    expect(fetcher).toHaveBeenCalledTimes(3);
  });
});
