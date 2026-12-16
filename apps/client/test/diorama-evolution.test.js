import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { cameraFrame, qualityProfile } from '../src/renderer/diorama-gl.js';
import { depthCells } from '../src/renderer/diorama-depth-cells.js';
import { waterPlanes, nearestWater, reflectedCamera, adaptEyes } from '../src/renderer/diorama-optics.js';
import { livingSeeds, meadowSeeds } from '../src/renderer/diorama-meadow.js';
import { normalizeRigMesh, simplifyRigMesh, decodeBytes, encodeBytes } from '../src/shared/model-rig.js';
import { makeRigPacket, skinBuffers, unpackRig } from '../src/renderer/diorama-rig-packet.js';
import { paintFaces, bendClip, dragSocket, projectPoint } from '../../server/src/admin/model-brush.js';
import { createReel, createDirector } from '../src/ui/diorama-replay.js';
import { framePair } from '../src/ui/diorama-playback.js';
import { frameGovernor, presets, summarizeFrames } from '../src/ui/diorama-benchmark.js';

const eye = { x: 0, y: 2, z: 0 };
const cam = {
  ...cameraFrame({ first: true, eye, yaw: 0, pitch: 0, zoom: 1 }, 800, 500),
  width: 800,
  height: 500,
};
const water = { x: 0, y: 0.25, z: -5, known: true, name: 'sea' };
const tile = { x: 0, y: 0, z: 0, name: 'grass', known: true };
const identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];

describe('Scene rendering', () => {
  it('only hides occluded scenery for a stable view and drops stale asynchronous results', () => {
    let ready = false,
      probes = 0,
      reads = 0;
    const gl = new Proxy(
      {
        QUERY_RESULT_AVAILABLE: 1,
        QUERY_RESULT: 2,
        getQueryParameter(query, parameter) {
          if (parameter === 1) return ready;
          reads++;
          return false;
        },
        beginQuery() {
          probes++;
        },
      },
      { get: (target, key) => target[key] ?? (() => ({})) },
    );
    const stats = { frames: 1, draws: 0, triangles: 0 };
    const depth = depthCells(gl, { own: (object) => object, program: () => ({}), stats });
    const cells = Array.from({ length: 12 }, () => ({ lo: [1, 1, 1], hi: [2, 2, 2], depth: 3, count: 600 }));
    const draw = (camera = cam, cut = 99) => {
      const visible = depth.filter(cells, camera, cut);
      depth.issue(cells, camera);
      stats.frames++;
      return visible.length;
    };
    expect(draw()).toBe(12);
    expect(probes).toBe(0);
    expect(draw()).toBe(12);
    expect(probes).toBe(4);
    expect(draw()).toBe(12);
    expect(reads).toBe(0);
    ready = true;
    const moved = { ...cam, eye: [0, 2, 1] };
    expect(draw(moved)).toBe(12);
    expect(draw(moved)).toBe(12);
    expect(reads).toBe(0);
    expect(draw(moved)).toBe(8);
    expect(draw(moved, 5)).toBe(12);
    depth.reset();
    expect(draw()).toBe(12);
  });
  it('reflects camera basis and elevation across visible water, ignoring back-facing and distant planes', () => {
    const planes = waterPlanes({
      ground: [tile, water, { ...water, z: -38 }],
      objects: [{ ...water, z: 3, name: 'water' }],
    });
    expect(planes).toHaveLength(3);
    expect(nearestWater(planes, cam)).toBe(0.25);
    expect(nearestWater(planes.slice(1), cam)).toBeNull();
    const mirror = reflectedCamera(cam, 0.25);
    expect(mirror.eye).toEqual([0, -1.5, 0]);
    expect(mirror.basis[4]).toBe(-1);
    expect(reflectedCamera(mirror, 0.25)).toEqual({ eye: cam.eye, basis: cam.basis, lens: cam.lens });
  });
  it('adjusts exposure on both sides of a door and honours reduced motion', () => {
    const field = new Uint8Array(64 * 64 * 4),
      memory = { value: 1, time: 50 };
    field[4 * (64 * 32 + 32) + 2] = 156;
    const gain = adaptEyes(memory, { eye, first: true, time: 100 }, field, false);
    expect(gain).toBeGreaterThan(1);
    expect(gain).toBeLessThan(1.19);
    expect(adaptEyes(memory, { eye, first: true, time: 200 }, null, false)).toBeLessThan(gain);
    expect(adaptEyes(memory, { eye, first: true, time: 300, still: true }, field, false)).toBe(1.19);
  });
  it('uses only sites on the active facet, and no vegetation in dungeons', () => {
    const model = { map: 1, ox: 10, oz: 20, height: 7 };
    const site = { x: 10, y: 20, z: 7, map: 1, spell: 'arches', radius: 2, phase: 'whole', parts: [] };
    expect(meadowSeeds({ ...model, underground: true })).toEqual([]);
    expect(livingSeeds(model, [{ ...site, map: 0 }])).toEqual([]);
    expect(livingSeeds(model, [site])).toHaveLength(90 * 4);
    expect(livingSeeds(model, [{ ...site, spell: 'hearth' }]).slice(0, 4)).toEqual([0, 0, 0.173, 6]);
  });
});

describe('Model atelier', () => {
  it('picks the nearest covered triangle and excludes the limb behind it', () => {
    const face = (z) => [
      [0, 0, z],
      [10, 0, z],
      [0, 10, z],
    ];
    expect(paintFaces([face(5), face(3), face(-1)], 2, 2, 2)).toEqual(new Set([1]));
    expect(paintFaces([face(3)], 11, 11, 1).size).toBe(0);
    expect(projectPoint(cam, [0, 2, -3])).toEqual([400, 250, 3]);
    const socket = dragSocket({ joint: 0, x: 0, y: 0, z: 0 }, identity, 1, cam, 3, 200, -10);
    expect(socket.x).toBe(1);
    expect(socket.y).toBeGreaterThan(0);
  });
  it('rotates a descendant around the animated joint without modifying adjacent frames', () => {
    const pair = [...identity, ...identity];
    const raw = Int16Array.from([...pair, ...pair], (n) => n * 32767);
    const rig = {
      bones: ['root', 'hand'],
      parents: [-1, 0],
      origins: [5000, 0, 0, 7000, 0, 0],
      clips: [{ name: 'rest', data: encodeBytes(raw), peak: 1, seconds: 0.5, frames: 2 }],
    };
    const modified = bendClip(rig, 0, 0, 0, 2, 90, 0);
    const stream = new Int16Array(decodeBytes(modified.clips[0].data).buffer);
    expect(stream[12 + 4]).toBe(32767);
    expect(stream[12 + 3] / 32767).toBeCloseTo(0.5);
    expect(stream[12 + 7] / 32767).toBeCloseTo(-0.5);
    expect(stream.slice(24)).toEqual(raw.slice(24));
    expect(rig.clips[0].data).toBe(encodeBytes(raw));
  });
  it('validates, simplifies, packs and transfers protected and dyed faces without a larger GPU stride', async () => {
    const file = (name) =>
      JSON.parse(readFileSync(new URL('../public/client-rigs/' + name + '.json', import.meta.url)));
    const source = file(file('stock').entries.find((r) => r.id === 1423).asset);
    source.rig.dyeMask = [0];
    expect(() => normalizeRigMesh(source)).toThrow();
    const mask = Array.from({ length: source.faces.length / 4 }, (_, i) => i % 3);
    source.rig.dyeMask = mask;
    mask[0] = 3;
    expect(() => normalizeRigMesh(source)).toThrow();
    mask[0] = 0;
    const bytes = Buffer.from(JSON.stringify(source));
    const { packet, transfer } = await makeRigPacket(bytes, createHash('sha256').update(bytes).digest('hex'));
    const { mesh } = unpackRig(structuredClone(packet, { transfer }));
    for (const level of [mesh, simplifyRigMesh(mesh)]) {
      const { data, indices } = skinBuffers(level);
      expect(level.rig.dyeMask.length).toBe(level.faces.length / 4);
      expect(
        [...indices].every(
          (index, i) => Math.max(0, data[index * 20 + 19]) >> 5 === level.rig.dyeMask[Math.floor(i / 3)],
        ),
      ).toBe(true);
    }
  });
});

describe('Replay, frame budgets and recommendations', () => {
  it('ignores deliberate idle intervals and restores resolution more slowly than it reduces it', () => {
    const sample = frameGovernor();
    for (let i = 0; i < 80; i++) expect(sample(120, false)).toBeUndefined();
    for (let i = 0; i < 8; i++) expect(sample(71, true)).toBeUndefined();
    expect(sample(71, true)).toBe(1440);
    for (let i = 0; i < 99; i++) expect(sample(16, true)).toBeUndefined();
    expect(sample(16, true)).toBe(1680);
  });
  it('counts shared scenery once and drops old samples on duration or byte pressure', () => {
    const reel = createReel(100),
      scene = { bytes: 80 };
    for (let i = 0; i < 5; i++) reel.append({ at: i, scene, bytes: 10 });
    expect(reel.frames.map((a) => a.at)).toEqual([3, 4]);
    expect(reel.bytes).toBe(100);
    reel.append({ at: 32000, scene, bytes: 10 });
    expect(reel.bytes).toBe(90);
    reel.append({ at: 32001, scene, bytes: 101 });
    expect(reel.bytes).toBe(0);
  });
  it('starts disarmed and clears old footage when changing facets', () => {
    const recorder = createDirector({}, {}),
      mesh = { data: new Float32Array(2) };
    const capture = (time) =>
      recorder.capture({ time, eye, travellers: [], playerFigure: { serial: 1, name: 'Private' } });
    recorder.scene({ map: 1 }, mesh);
    capture(1);
    capture(101);
    expect(recorder.ready).toBe(false);
    recorder.toggle();
    capture(201);
    capture(211);
    expect(recorder.ready).toBe(false);
    capture(301);
    expect(recorder.ready).toBe(true);
    recorder.scene({ map: 0 }, mesh);
    expect(recorder.ready).toBe(false);
    recorder.dispose();
  });
  it('clamps a seek and handles the last path key without division by zero', () => {
    const frames = [0, 5, 20].map((at) => ({ at }));
    expect(framePair(frames, 10).t).toBeCloseTo(1 / 3);
    expect(framePair(frames, -2).t).toBe(0);
    expect(framePair(frames, 22).b.at).toBe(20);
  });
  it('reports the measured p95 and does not invent a result for an empty sample', () => {
    expect(summarizeFrames([])).toBeNull();
    expect(summarizeFrames([...new Array(18).fill(16), 65, 90])).toMatchObject({
      p50: 16,
      p95: 65,
      stalls: 2,
      preset: 'Performance',
    });
    expect(Object.keys(presets)).toHaveLength(7);
    expect(qualityProfile('cinematic').pixels).toBe(3840);
  });
});
