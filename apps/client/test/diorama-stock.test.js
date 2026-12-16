import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { prepareRig } from '../src/renderer/diorama-rig.js';
import { skinOrigin } from '../src/renderer/diorama-rig-motion.js';
import { normalizeRigMesh } from '../src/shared/model-rig.js';

const load = (name) =>
  JSON.parse(readFileSync(new URL('../public/client-rigs/' + name + '.json', import.meta.url)));
const stock = load('stock').entries;
function model(id) {
  const entry = stock.find((e) => e.id === id);
  return { ...entry, mesh: normalizeRigMesh(load(entry.asset)) };
}
function preview(record, action, previewU) {
  return prepareRig(record, { dir: 4, x: 0, y: 0, z: 0, previewClip: record.motion[action], previewU })
    .palette;
}

describe('Additional bestiary skin palettes', () => {
  it.each([
    [57, 'Helmet', 'head'],
    [78, 'Hood', 'head'],
    [78, 'Cape', 'chest'],
    [148, 'Hat', 'head'],
    [234, 'Horns', 'head'],
  ])('keeps body %i accessory %s rigidly attached through a moving pose', (id, suffix, parent) => {
    const record = model(id),
      { rig } = record.mesh;
    const child = rig.bones.findIndex((b) => b.endsWith('_' + suffix));
    expect(child).toBeGreaterThan(0);
    const joint = rig.parents[child];
    expect(rig.bones[joint].toLowerCase()).toBe(parent);
    const vertex = rig.joints.findIndex((value, i) => value === child && rig.weights[i] === 255);
    expect(vertex).toBeGreaterThanOrEqual(0);
    const point = Math.floor(vertex / 4) * 3;
    const local = record.mesh.vertices.slice(point, point + 3).map((n) => n / 10000);
    const radii = [];
    for (let f = 0; f <= 8; f++) {
      const pose = preview(record, 'walk', f / 8);
      const origin = skinOrigin(rig, pose, joint);
      radii.push(
        Math.hypot(
          ...origin.map((v, row) => {
            const index = child * 12 + row * 4;
            return (
              local[0] * pose[index] +
              local[1] * pose[index + 1] +
              local[2] * pose[index + 2] +
              pose[index + 3] -
              v
            );
          }),
        ),
      );
    }
    expect(Math.min(...radii)).toBeGreaterThan(0.03);
    expect(Math.max(...radii) - Math.min(...radii)).toBeLessThan(0.015);
  });

  it.each([203, 207, 220])('moves four feet in closed walk and trot cycles on body %i', (id) => {
    const record = model(id),
      { rig } = record.mesh;
    const feet = rig.bones.flatMap((name, j) => (/^(Front|Back)Foot\.[LR]$/.test(name) ? [j] : []));
    expect(feet).toHaveLength(4);
    for (const action of ['walk', 'run']) {
      const poses = Array.from({ length: 13 }, (_, i) => preview(record, action, i / 12));
      for (const foot of feet) {
        const path = poses.map((p) => skinOrigin(rig, p, foot));
        expect(path.at(-1)).toEqual(path[0]);
        for (const axis of [1, 2]) {
          const coordinates = path.map((p) => p[axis]);
          expect(Math.max(...coordinates) - Math.min(...coordinates)).toBeGreaterThan(0.03);
        }
      }
    }
  });

  it('distinguishes the orc scout and shaman attack channels', () => {
    const archer = model(181),
      mage = model(140);
    expect(archer.mesh.rig.clips[archer.motion.archery].name).toBe('Attack');
    expect(mage.mesh.rig.clips[mage.motion.cast].name).toBe('Special');
    expect(mage.mesh.rig.clips[mage.motion.hit].name).toBe('Hit');
  });
});
