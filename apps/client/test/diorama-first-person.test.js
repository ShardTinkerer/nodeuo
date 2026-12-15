import { describe, it, expect } from 'vitest';
import { cameraFrame } from '../src/renderer/diorama-gl.js';
import { createGeometry } from '../src/renderer/diorama-geometry.js';
import { sceneLamps, actorStream } from '../src/renderer/diorama-mesh.js';
import { needsOrigin } from '../src/renderer/diorama-stream.js';
import { nearDoor } from '../src/renderer/diorama-buildings.js';

describe('First person projection and streamed layers', () => {
  it('aims at the doorway even with the open door next to the player and checks the actual item range', () => {
    const door = { role: 'door', serial: 53, x: -1, y: 0, z: 0, doorOpen: true, doorIndex: 1 };
    const model = { objects: [{ ...door, serial: undefined }, door] };
    const eye = { x: -2, y: 1.6, z: 0 };
    expect(nearDoor(model, eye, Math.PI)).toBe(door);
    expect(nearDoor(model, eye, 0)).toBeNull();
    expect(nearDoor(model, { ...eye, y: 4.5 }, Math.PI)).toBeNull();
    expect(nearDoor(model, { ...eye, z: -3 }, Math.PI)).toBeNull();
  });
  it('starts on the player’s eyes and looks north, east, south and west in UO order', () => {
    const eye = { x: 1.75, y: 2.6, z: 4 };
    for (const [i, direction] of [
      [0, [0, 0, -1]],
      [1, [1, 0, 0]],
      [2, [0, 0, 1]],
      [3, [-1, 0, 0]],
    ]) {
      const f = cameraFrame({ first: true, eye, yaw: (i * Math.PI) / 2, pitch: 0, zoom: 1 }, 1600, 900);
      expect(f.eye).toEqual([1.75, 2.6, 4]);
      direction.forEach((v, j) => expect(f.basis[6 + j]).toBeCloseTo(v));
      expect(f.lens[1] / f.lens[0]).toBeCloseTo(16 / 9);
      expect(f.lens[2]).toBe(0);
    }
  });
  it('moves the static origin only after the margin expires and discards a different facet immediately', () => {
    const origin = { map: 1, ox: 102, oz: 104 };
    expect(needsOrigin(origin, { x: 105, y: 101 }, 1)).toBe(false);
    expect(needsOrigin(origin, { x: 106, y: 104 }, 1)).toBe(true);
    expect(needsOrigin(origin, { x: 102, y: 104 }, 0)).toBe(true);
  });
  it('never draws the local body from its own eyes and reuses the bounded vertex stream', () => {
    const people = [
      { serial: 1, x: 0, y: 0, z: 0, body: 400, self: true, humanoid: true, gear: {}, stride: 0, dir: 0 },
    ];
    const actors = actorStream();
    expect(actors(people, true).count).toBe(0);
    const a = actors(people, false);
    expect(a.count).toBeGreaterThan(10);
    expect(actors(people, true).data.buffer).toBe(a.data.buffer);
    expect(actors(people, false).data.every(Number.isFinite)).toBe(true);
  });
  it('selects active fixtures only and caps triangles at whole faces', () => {
    const g = createGeometry(3);
    g.box(0, 0, 0, 1, 1, 1, 0x775544);
    expect(g.finish()).toMatchObject({ limited: true, count: 3 });
    const lamps = sceneLamps([0xb20, 0xb21, 0x993, 0x1fd4].map((id) => ({ id, x: 0, y: 1, z: 0 })));
    expect(lamps).toHaveLength(2);
    expect(lamps[0].y).toBeCloseTo(3.6);
    expect(lamps[1].magic).toBe(true);
  });
});
