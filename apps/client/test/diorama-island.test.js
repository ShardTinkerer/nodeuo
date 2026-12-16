import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { streamSample, scorePending } from '../src/renderer/stream-health.js';
import { frameReport } from '../src/ui/frame-monitor.js';
import { createTrails } from '../src/renderer/diorama-trails.js';
import { budgetRigs } from '../src/renderer/diorama-town.js';
import { indexModels, resolveVariant } from '../src/renderer/diorama-overrides.js';
import { actorStream } from '../src/renderer/diorama-mesh.js';
import { normalizeRigMesh } from '../src/shared/model-rig.js';

describe('Visible work and the frame monitor', () => {
  it('reprioritizes pending sprites when the viewpoint turns', () => {
    const front = { cx: 2, cy: 1, _visibleStamp: 8, _queuedAt: 450 },
      back = { cx: 0, cy: 1, _visibleStamp: 8 },
      stale = { cx: 1, cy: 1, _visibleStamp: 7 };
    const speculative = { cx: 1, cy: 1, _visibleStamp: 8, _leadStamp: 8 };
    scorePending([stale, front, back, speculative], 8, 12, 12, 1, 0);
    expect(speculative._populatePriority).toBeGreaterThan(back._populatePriority);
    expect(stale._populatePriority).toBeGreaterThan(speculative._populatePriority);
    expect(front._populatePriority).toBeLessThan(back._populatePriority);
    expect(stale._populatePriority).toBeGreaterThan(back._populatePriority);
    scorePending([front, back], 8, 12, 12, -1, 0);
    expect(front._populatePriority).toBeGreaterThan(back._populatePriority);
    const scene = {
      visuals: new Map([
        [1, front],
        [2, stale],
      ]),
      _visibleChunkKeys: new Set([1]),
      _streamFrameEma: 21,
      _chunkPopulateQueue: [stale],
      _chunkPopulateActive: 1,
    };
    expect(streamSample(scene, 530)).toMatchObject({ waiting: 1, oldest: 80, pending: 1 });
    expect(
      frameReport([{ ms: 16 }, { ms: 68, misses: 1 }, { ms: 61, waiting: 1 }, { ms: 70 }]),
    ).toMatchObject({ stalls: 3, waiting: 2, p95: 70 });
  });
  it('keeps ground puffs bounded and refuses splashes on a bridge above water', () => {
    const trails = createTrails(),
      out = new Float32Array(128),
      field = new Uint8Array(64 * 64 * 4),
      floor = field.slice();
    field.fill(2);
    floor.fill(128);
    const frame = (time, x) =>
      trails.frame({ playerFigure: { serial: 1, x, y: 0, z: 0, humanoid: true }, time });
    trails.rebase({ ox: 0, oz: 0 });
    frame(10, 0);
    frame(150, 1.1);
    expect(trails.puffs(out, 160, field, floor, 1, 0, 8)).toBe(8);
    expect(out[3] & 63).toBe(19);
    floor.fill(102);
    expect(trails.puffs(out, 165, field, floor, 1, 0)).toBe(0);
    floor.fill(128);
    field.fill(22);
    expect(trails.puffs(out, 185, field, floor, 0, 0)).toBe(4);
    expect(out[3] & 63).toBe(18);
    expect(trails.puffs(out, 720, field, floor, 0, 0)).toBe(0);
  });
});
describe('Crowd detail', () => {
  it('keeps a focused rig and uses the reduced mesh beyond the near radius', () => {
    const load = (name) =>
      JSON.parse(readFileSync(new URL('../public/client-rigs/' + name + '.json', import.meta.url)));
    const tables = indexModels({ entries: [], schema: 1 }, load('stock'));
    const mobs = Array.from({ length: 6 }, (_, i) => ({
      body: 50,
      species: 'skeleton',
      serial: i + 1,
      x: i + 7,
      y: 0,
      z: 0,
      dir: 4,
    }));
    const entry = resolveVariant(tables.body.get(50), mobs[0]);
    entry.mesh = normalizeRigMesh(load(entry.asset));
    const actors = [{ x: 0, z: 0, self: true }, ...mobs];
    budgetRigs(actors, tables, 550, false, false, false, 6);
    expect(mobs[5].downgradeRig).toBeUndefined();
    expect(mobs[5].rigLod).toBeUndefined();
    expect(mobs[0].rigLod).toBe(1);
    const mesh = actorStream()(mobs, false, tables);
    expect(mesh.rigs.length).toBeGreaterThanOrEqual(4);
    expect(mesh.rigs.reduce((n, r) => n + r.mesh.faces.length / 4, 0)).toBeLessThanOrEqual(16000);
  });
});
