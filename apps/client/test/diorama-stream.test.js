import { describe, it, expect } from 'vitest';
import { BATCH, indexMesh } from '../src/renderer/diorama-index.js';
import { createSceneStream } from '../src/renderer/diorama-stream.js';

describe('Diorama incremental rendering', () => {
  it('updates only touched bounds, including both sides of a batch boundary', () => {
    const data = new Float32Array(BATCH * 3);
    const previous = indexMesh({ data });
    data[BATCH - 9] = -9;
    data[BATCH + 1] = 4;
    const updated = indexMesh({ data, dirtyStart: BATCH - 9, dirtyEnd: BATCH + 9 }, previous);
    expect(updated.boxes).toBe(previous.boxes);
    expect(updated.boxes[0]).toBe(-9);
    expect(updated.boxes[10]).toBe(4);
    expect(updated.boxes).toEqual(indexMesh({ data }).boxes);
    expect(indexMesh(updated).boxes).toBe(updated.boxes);
    const reallocated = indexMesh(
      { data: new Float32Array(data.length), dirtyStart: 0, dirtyEnd: 0 },
      updated,
    );
    expect(reallocated.boxes[0]).toBe(0);
    expect(reallocated.boxes).not.toBe(updated.boxes);
  });

  it('ignores offscreen item changes and still refreshes in-place edits, removals and forced updates', async () => {
    const lamp = { serial: 2, x: 80, y: 81, z: 0, itemId: 0xb20, hue: 0 };
    const far = { ...lamp, serial: 3, x: 120 };
    const world = {
      mapId: 1,
      player: { x: 80, y: 80, z: 0, serial: 1 },
      _itemSpatialRevision: 1,
      items: new Map([
        [2, lamp],
        [3, far],
      ]),
      // The terrain pass must not fetch the people sampled by the actor pass.
      get mobiles() {
        throw Error('unnecessary mobile scan');
      },
    };
    const assets = {
      landAt: () => ({ id: 3, z: 0 }),
      staticsAt: () => [],
      tiledata: { land: { 3: { name: 'grass' } }, statics: { 0xb20: { name: 'lamp post' } } },
    };
    const snapshots = [];
    let error;
    const stream = createSceneStream({
      scene: {},
      world,
      assets,
      apply: (next) => snapshots.push(next.objects),
      onError: (e) => {
        error = e;
      },
    });
    let t = 0;
    const settle = () => new Promise((resolve) => setImmediate(resolve));
    const tick = async () => {
      world._itemSpatialRevision++;
      stream.tick((t += 1000));
      await settle();
      if (error) throw error;
    };
    try {
      await tick();
      far.x++;
      await tick();
      expect(snapshots).toHaveLength(1);
      lamp.hue = 4;
      await tick();
      expect(snapshots.at(-1)[0].hue).toBe(4);
      lamp.hidden = true;
      await tick();
      expect(snapshots.at(-1)).toHaveLength(0);
      far.x = 81;
      await tick();
      expect(snapshots.at(-1)[0].serial).toBe(3);
      world.items.delete(3);
      await tick();
      expect(snapshots.at(-1)).toHaveLength(0);
      stream.refresh();
      await settle();
      expect(snapshots).toHaveLength(6);
    } finally {
      stream.destroy();
    }
  });
});
