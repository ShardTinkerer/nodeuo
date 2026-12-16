import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import { normalizeRigMesh, simplifyRigMesh } from '../../client/src/shared/model-rig.js';
import { normalizeModel } from '../../client/src/shared/model-catalogue.js';
import { automaticStride, clipVariants, prepareRig } from '../../client/src/renderer/diorama-rig.js';
import { skinOrigin, supportCount } from '../../client/src/renderer/diorama-rig-motion.js';
import { scanPose, transferClip, applyProfile, motionProfile } from '../src/admin/model-motion-graph.js';

const file = (name) =>
  JSON.parse(readFileSync(new URL('../../client/public/client-rigs/' + name + '.json', import.meta.url)));
const stock = file('stock');
function model(id, options = {}) {
  const entry = stock.entries.find((item) => item.id === id);
  return { ...entry, mesh: normalizeRigMesh(file(entry.asset)), ...options };
}
const actor = { x: 0, y: 0, z: 0, dir: 4, serial: 12, frames: 25 };
describe('Skinned animation graph and joint constraints', () => {
  it('rotates all five melee takes on consecutive received actions, not per rendered frame', () => {
    const body = model(50);
    const variants = clipVariants(body, 'attack');
    expect(variants).toHaveLength(5);
    expect(clipVariants(body, 'archery')).toEqual([4]);
    const used = new Set();
    for (let i = 0; i < 5; i++) {
      const m = { ...actor, action: 'attack', frame: 1 };
      const index = prepareRig(body, m, 100 * i).index;
      used.add(index);
      expect(prepareRig(body, { ...m, frame: 22 }, 100 * i + 50).index).toBe(index);
    }
    expect(used.size).toBe(5);
  });
  it('persists validated combinations, times contact and leaves other actors independent', () => {
    const attack = { clips: [3, 8], contact: 0.31, blend: 0.05 };
    const body = normalizeModel(model(50, { choreography: { attack }, strideLength: 2, footLock: false }));
    expect(body.choreography.attack).toEqual(attack);
    expect(body.footLock).toBe(false);
    const active = { ...actor, action: 'attack', frame: 12 };
    const frame = prepareRig(body, active, 100);
    expect(frame.phase).toBeCloseTo(0.31);
    expect(frame.index).toBe(3);
    expect(prepareRig(body, { ...active, serial: 13 }, 100).index).toBe(8);
    for (const bad of [{ contact: 0 }, { blend: -1 }, { clips: [1, 1] }, { clips: [12] }, { clips: [] }]) {
      expect(() => normalizeModel({ ...body, choreography: { attack: { ...attack, ...bad } } })).toThrow();
    }
  });
  it('scales the gait by travelled distance, masks upper actions and constrains two leg segments', () => {
    const body = model(50, { blend: 0, strideLength: 1.75 });
    const { rig } = body.mesh;
    expect(supportCount(rig)).toBe(2);
    const leg = [15, 16, 17];
    let corrections = 0;
    for (let i = 0; i <= 28; i++) {
      const m = { ...actor, z: i / 16, stride: 0.22, grade: 0.27 };
      const pose = prepareRig(body, m, i * 27);
      const raw = prepareRig(body, { ...m, previewClip: 1, previewU: pose.phase }, i * 27);
      expect(pose.phase % 1).toBeCloseTo(i === 28 ? 0 : i / 28, 4);
      const joints = (p) => leg.map((j) => skinOrigin(rig, p.palette, j));
      const solved = joints(pose),
        source = joints(raw);
      const dist = (a, b) => Math.hypot(...a.map((v, k) => v - b[k]));
      for (let j = 0; j < 2; j++)
        expect(dist(solved[j], solved[j + 1])).toBeCloseTo(dist(source[j], source[j + 1]), 4);
      if (dist(solved[2], source[2]) > 0.001) corrections++;
      const again = prepareRig(body, { ...m }, i * 27 + 13);
      expect(again.phase).toBe(pose.phase);
    }
    expect(corrections).toBeGreaterThan(3);
    body.footLock = false;
    const stride = { ...actor, z: 1.86, stride: 0.15 };
    const moving = prepareRig(body, stride, 900);
    const active = prepareRig(body, { ...stride, action: 'attack', frame: 12 }, 910);
    expect(active.palette.slice(15 * 12, 18 * 12)).toEqual(moving.palette.slice(15 * 12, 18 * 12));
    expect(active.palette.slice(3 * 12, 5 * 12)).not.toEqual(moving.palette.slice(3 * 12, 5 * 12));
  });
  it('remaps reordered profiles, preserves contacts and rejects an unrelated skeleton', () => {
    const body = model(50, {
      sockets: { head: { joint: 14, x: 0.11, y: 0, z: 0 } },
      choreography: {
        attack: { clips: [3, 8], contact: 0.38, blend: 0.28, from: { run: 0.12 } },
      },
    });
    const profile = motionProfile(body),
      other = model(50);
    other.mesh.rig.clips.reverse();
    other.mesh.rig.bones.reverse();
    const { patch } = applyProfile(profile, other);
    expect(patch.choreography.attack).toEqual({
      clips: [8, 3],
      contact: 0.38,
      blend: 0.28,
      from: { run: 0.12 },
    });
    expect(patch.sockets.head.joint).toBe(other.mesh.rig.bones.indexOf('head'));
    expect(patch.sockets.head.x).toBe(0.11);
    expect(() => applyProfile(profile, model(1400))).toThrow(/Skeletons/);
    expect(() =>
      normalizeModel({
        ...other,
        ...patch,
        choreography: { attack: { ...patch.choreography.attack, from: { run: 2 } } },
      }),
    ).toThrow();
  });
  it('keeps a low support toe planted in eight directions, including turns at a standstill', () => {
    const body = model(50, { blend: 0 });
    const distance = automaticStride(body),
      samples = 60;
    for (let dir = 0; dir < 8; dir++) {
      const angle = Math.PI - (dir * Math.PI) / 4;
      const contact = [];
      let raw;
      for (let k = 0; k < samples; k++) {
        const step = (distance * k) / samples,
          x = step * Math.sin(angle),
          z = step * Math.cos(angle);
        const m = { ...actor, serial: dir + 1, dir, x, z, stride: 0.14 };
        const pose = prepareRig(body, m, k * 33);
        const toe = skinOrigin(body.mesh.rig, pose.palette, 18);
        if (toe[1] <= 0.029) contact.push(toe);
        raw = pose;
      }
      expect(contact.length).toBeGreaterThan(10);
      const slip = Math.max(...contact.map((p) => Math.hypot(p[0] - contact[0][0], p[2] - contact[0][2])));
      expect(slip).toBeLessThan(0.05);
      const turn = prepareRig(body, { ...raw.actor, dir: (dir + 1) % 8 }, samples * 33);
      expect(turn.phase).toBe(raw.phase);
      expect(turn.palette.every(Number.isFinite)).toBe(true);
    }
  });
  it('poses the fox neck, paws and tail without a baked event clip', () => {
    const body = model(1423);
    expect(supportCount(body.mesh.rig)).toBe(4);
    const state = { ...actor, previewClip: 2, previewU: 0.42, frame: 12 };
    const baseline = prepareRig(body, state);
    const jump = prepareRig(body, { ...state, action: 'attack' });
    expect(jump.generated).toBe(true);
    for (const j of [6, 9, 15])
      expect(jump.palette.slice(j * 12, j * 12 + 12)).not.toEqual(
        baseline.palette.slice(j * 12, j * 12 + 12),
      );
    expect(prepareRig(body, { ...state, action: 'attack', frame: 24 }).palette).toEqual(baseline.palette);
  });
  it('shares far geometry, preserving timelines and validating all remapped indices', () => {
    for (const id of [50, 1423, 1400]) {
      const body = model(id),
        low = simplifyRigMesh(body.mesh);
      expect(low).toBe(simplifyRigMesh(body.mesh));
      expect(normalizeRigMesh(low).faces.length).toBeLessThan(body.mesh.faces.length);
      expect(low.rig.clips).toBe(body.mesh.rig.clips);
      expect(prepareRig(body, { ...actor, rigLod: 1 }, 100).mesh).toBe(low);
      const report = scanPose(body, 0, true);
      expect(report.frames).toBe(body.mesh.rig.clips[0].frames);
      expect(report.height).toBeGreaterThan(0);
    }
  });
  it('transfers matching clip palettes and rejects mismatched skeletons and repeated takes', () => {
    const { mesh } = model(50);
    const drop = { ...mesh, rig: { ...mesh.rig, clips: mesh.rig.clips.slice(1) } };
    const merged = transferClip(drop, mesh);
    expect(merged.rig.clips.at(-1)).toEqual(mesh.rig.clips[0]);
    expect(() => transferClip(drop, drop)).toThrow(/already present/);
    expect(() => transferClip(drop, model(1400).mesh)).toThrow(/Incompatible/);
    expect(() =>
      normalizeRigMesh({ ...mesh, rig: { ...mesh.rig, parents: mesh.rig.bones.map((_, i) => i) } }),
    ).toThrow(/hierarchy/);
  });
});
