import { describe, it, expect, vi } from 'vitest';
import { acceptRegionalAudio, acceptRegionalScene, regionalScene } from '../src/world/regional-scene.js';
import { acceptLivingScene, livingScene } from '../src/world/living-scene.js';
import { RegionalAudio, regionalWeather } from '../src/managers/regional-audio.js';
import { sceneMotif } from '../src/managers/environment-score.js';
import { CUTOFF_HZ } from '../src/managers/world-acoustics.js';

const tile = { map: 1, x: 79, y: 199, z: 0 };
const world = () => ({
  mapId: 1,
  player: { ...tile, serial: 27 },
  mobiles: new Map([[10, { ...tile, serial: 10 }]]),
});
const viewer = { map: 1, viewer: 27 };
const area = {
  ...tile,
  id: 'rain-1',
  kind: 'storm',
  dx: 1,
  dy: 0,
  intensity: 0.8,
  radius: 16,
  startedAt: 1000,
  expiresAt: 65000,
};
const packet = {
  ...viewer,
  at: 4000,
  fronts: [area],
  scars: [{ ...area, id: 'hut-1', kind: 'rut', dx: 0, radius: 3 }],
};
const emitter = { ...tile, serial: 10, soundId: 477, loop: true, gain: 0.5, intervalMs: 8200 };
describe('regional snapshots', () => {
  it('projects from the shared clock, fades the travelling edge and never changes local weather', () => {
    const w = world();
    w.nodeUOClock = { offsetMs: 3100 };
    w.localWeather = { kind: 2 };
    expect(acceptRegionalScene(w, packet, 1000)).toBe(true);
    const view = regionalScene(w, 1000);
    expect(view.front.x).toBeCloseTo(82.1);
    expect(view.front.windX).toBe(0.8);
    expect(view.front.wetness).toBe(0.8);
    expect(view.scars[0].kind).toBe('rut');
    expect(regionalScene(w, 9900)).toBe(view);
    expect(view.front.intensity).toBeCloseTo(0.4);
    expect(regionalScene(w, 14000).front).toBe(null);
    expect(w.localWeather).toEqual({ kind: 2 });
    expect(packet.fronts[0].x).toBe(79);
  });
  it('rejects stale replays, malformed rows, incorrect facets, viewers and obsolete sessions', () => {
    const w = world();
    expect(acceptRegionalScene(w, { ...packet, map: 0 }, 1000)).toBe(false);
    expect(acceptRegionalScene(w, { ...packet, viewer: 99 }, 1000)).toBe(false);
    expect(
      acceptRegionalScene(
        w,
        {
          ...packet,
          fronts: [null, { ...area, kind: 'ice' }, { ...area, x: NaN }],
          scars: Array(64).fill(packet.scars[0]),
        },
        1000,
      ),
    ).toBe(true);
    expect(acceptRegionalScene(w, { ...packet, at: 3000 }, 1100)).toBe(false);
    expect(acceptRegionalAudio(w, { ...viewer, emitters: [...Array(60).fill(emitter)] }, 1000)).toBe(true);
    const view = regionalScene(w, 1800);
    expect(view.front).toBe(null);
    expect(view.scars).toHaveLength(12);
    expect(view.emitters).toHaveLength(8);
    w.player.z = 23;
    expect(regionalScene(w, 2000).scars).toHaveLength(0);
    w.mapId = 0;
    expect(regionalScene(w, 2000).emitters).toHaveLength(0);
    w.mapId = 1;
    expect(regionalScene(w, 21000).emitters).toHaveLength(0);
  });
  it('keeps task lighting and seating optional for older shards', () => {
    const w = world(),
      resident = { serial: 10, name: 'Ivo', mode: 'rest', destination: tile };
    acceptLivingScene(w, {
      ...viewer,
      sites: [],
      residents: [
        { ...resident, task: 'read', seated: true, lit: true },
        { ...resident, task: 'unknown' },
      ],
    });
    const rows = livingScene(w).residents;
    expect(rows[0]).toMatchObject({ task: 'read', lit: true, seated: true });
    expect(rows[1]).not.toHaveProperty('lit');
    expect(rows[1]).not.toHaveProperty('task');
  });
});
function mixer() {
  const param = () => ({ value: 0, setTargetAtTime: vi.fn() });
  const node = () => ({ connect: vi.fn() });
  const source = { ...node(), start: vi.fn(), stop: vi.fn() };
  const filter = { ...node(), frequency: param() };
  const ctx = {
    state: 'running',
    currentTime: 7,
    createBufferSource: vi.fn(() => source),
    createGain: () => ({ ...node(), gain: param() }),
    createBiquadFilter: () => filter,
    createStereoPanner: () => ({ ...node(), pan: param() }),
  };
  const manager = {
    ctx,
    _sfx: {},
    _loadBuffer: vi.fn(async () => ({})),
    playAt: vi.fn(async () => {}),
    spatialMix: vi.fn(() => ({ pan: 0.4, gain: 0.75, barrier: 2 })),
  };
  return { manager, source, filter, audio: new RegionalAudio(manager) };
}
const scene = { ambient: 0.5, exposure: 1, front: { kind: 'storm', intensity: 1 } };
describe('regional ambience', () => {
  it('ducks under weather, recovers through open doors and fades when the source leaves visibility', async () => {
    const { manager, audio, source, filter } = mixer(),
      w = world();
    audio.update(w, [emitter], 0, scene);
    await Promise.resolve();
    expect(source.start).toHaveBeenCalledOnce();
    expect(filter.frequency.value).toBe(CUTOFF_HZ[2]);
    const v = audio.voices.get(10);
    expect(v.volume).toBeCloseTo(0.145);
    manager.spatialMix.mockReturnValue({ pan: 0.2, gain: 1, barrier: 0 });
    audio.update(w, [emitter], 250, { ...scene, exposure: 0 });
    expect(filter.frequency.setTargetAtTime).toHaveBeenCalledWith(19000, 7, 0.06);
    expect(v.volume).toBeCloseTo(0.25);
    w.mobiles.clear();
    audio.update(w, [emitter], 500, scene);
    expect(source.stop).toHaveBeenCalledOnce();
    expect(audio.voices.size).toBe(0);
  });
  it('cancels a pending decode and gives a new 3D camera its own spatial voice', async () => {
    const { manager, audio, source } = mixer(),
      w = world();
    audio.update(w, [emitter], 0, scene);
    audio.stop();
    await Promise.resolve();
    expect(source.start).not.toHaveBeenCalled();
    manager.cameraListener = { track: vi.fn() };
    audio.update(w, [emitter], 250, scene);
    await Promise.resolve();
    expect(manager.cameraListener.track).toHaveBeenCalledOnce();
    audio.update(w, [emitter], 500, { ...scene, ambient: 0 });
    expect(source.stop).toHaveBeenCalledOnce();
  });
  it('spaces the workshop samples and lets combat and shelter take precedence over storm music', () => {
    const { manager, audio } = mixer(),
      w = world();
    for (let i = 0; i < 5000; i += 250) audio.update(w, [{ ...emitter, loop: false }], i, scene);
    expect(manager.playAt).toHaveBeenCalledOnce();
    expect(manager._loadBuffer).not.toHaveBeenCalled();
    expect(sceneMotif({ tempest: true })).toBe('tempest');
    expect(sceneMotif({ tempest: true, combat: true })).toBe('danger');
    expect(sceneMotif({ tempest: true, region: 'tavern' })).toBe('tavern');
    expect(regionalWeather(null, scene.front)).toEqual({ kind: 1, particles: 80 });
    expect(regionalWeather(null, { kind: 'fog' })).toBeNull();
  });
});

it('copies only ordered, bounded signal states, then expires or clears them with the scene', () => {
  const w = { player: { serial: 4, x: 1430, y: 1600 }, mapId: 1 };
  const lights = [1, 2, 3].map((serial, i) => ({
    serial,
    x: 1430 + i,
    y: 1600,
    z: -2,
    lit: i === 0,
    keeper: 1,
  }));
  const watch = { map: 1, complete: false, lights };
  const accept = (signalWatch) =>
    acceptRegionalScene(w, { at: 100, viewer: 4, map: 1, fronts: [], scars: [], signalWatch }, 100);
  expect(accept(watch)).toBe(true);
  expect(w.signalWatch.lights[0]).toEqual({ serial: 1, x: 1430, y: 1600, z: -2, lit: true });
  lights[0].x++;
  expect(w.signalWatch.lights[0].x).toBe(1430);
  for (const payload of [
    { ...watch, complete: true },
    { ...watch, map: 0 },
    { ...watch, lights: lights.slice(1) },
    { ...watch, lights: [lights[1], lights[0], lights[2]] },
    { ...watch, lights: [lights[0], lights[1], lights[1]] },
    { ...watch, lights: [null, ...lights.slice(1)] },
    { ...watch, lights: [{ ...lights[0], z: -129 }, ...lights.slice(1)] },
  ]) {
    accept(payload);
    expect(w.signalWatch).toBeNull();
  }
  accept(watch);
  regionalScene(w, 20100);
  expect(w.signalWatch).toBeNull();
  accept(watch);
  w.mapId = 0;
  regionalScene(w, 200);
  expect(w.signalWatch).toBeNull();
});
