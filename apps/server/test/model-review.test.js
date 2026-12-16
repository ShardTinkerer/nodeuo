import { describe, it, expect } from 'vitest';
import {
  groupFor,
  batchFinish,
  inventoryReport,
  checkFit,
  inspectClips,
} from '../src/admin/model-inspection.js';
import { STRIDE } from '../../client/src/renderer/diorama-geometry.js';
const art = {
  kind: 'art',
  id: 0xb20,
  shape: 'shrine',
  material: 'iron',
  color: '#ffffff',
  scale: 1,
  yaw: 0,
  lift: 0,
};
const data = { schema: 3, entries: [art, { ...art, id: 0xb21 }] };
describe('Field model review', () => {
  it('changes just the approved IDs and revalidates the whole publication without mutating its source', () => {
    const { next, changed, bytes } = batchFinish(data, ['art/2848/base'], 'oak');
    expect(changed).toBe(1);
    expect(bytes).toBeGreaterThan(0);
    expect(next.entries.map((e) => e.material)).toEqual(['oak', 'iron']);
    expect(data.entries[0].material).toBe('iron');
    expect(() => batchFinish(data, ['art/2848/base'], 'scales')).toThrow();
    expect(() => batchFinish(data, ['art/2848/base'], 'iron')).toThrow();
    expect(() => batchFinish(data, ['art/2848/hue/3'], 'oak')).toThrow();
  });
  it('keeps variant families and group selectors distinct', () => {
    expect(groupFor({ ...art, kind: 'body', variant: 'species', match: 'raven' }, 'family')).toBe('raven');
    expect(groupFor(art, 'shape')).toBe('shrine');
    expect(groupFor(art, 'material')).toBe('iron');
    expect(groupFor(art, 'unknown')).toBeNull();
  });
  it('prioritizes risks and counts a published override once', () => {
    const rows = inventoryReport(data, {
      entries: [art, { ...art, id: 2, lift: -0.21, scale: 4 }],
      anatomy: { schema: 1, entries: [] },
    });
    expect(rows).toHaveLength(3);
    expect(rows[0]).toMatchObject({
      key: 'art/2/base',
      source: 'Bundled',
      notes: ['Low pivot', 'Large scale'],
    });
    expect(rows.filter((r) => r.source === 'Published')).toHaveLength(2);
  });
  it('checks sockets in the pose bounds, ignoring intentional head overlap', () => {
    const vertices = new Float32Array(2 * STRIDE);
    vertices.set([-1, 0, -1]);
    vertices.set([1, 2, 1], STRIDE);
    expect(checkFit(vertices, { head: [0, 1.5, 0], right: [0, 1, 0], left: [1, -1, 0] })).toEqual([
      'right near torso',
      'left below floor',
    ]);
    expect(() => checkFit(vertices, { right: [0, NaN, 0] })).toThrow();
  });
  it('exits an aborted clip scan before preparing poses', async () => {
    const controller = new AbortController();
    controller.abort();
    expect(
      await inspectClips({ mesh: { rig: { clips: [{}] } } }, controller.signal, () => {
        throw Error('still running');
      }),
    ).toEqual([]);
  });
});
