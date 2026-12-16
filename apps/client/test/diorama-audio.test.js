import { describe, it, expect, vi } from 'vitest';
import { createDioramaAudio } from '../src/renderer/diorama-audio.js';
import { accents, buildAccent } from '../src/renderer/diorama-resonance.js';
import { soundField } from '../src/renderer/diorama-soundscape.js';

function parameter(value = 0) {
  const param = { value };
  param.setTargetAtTime = vi.fn((v) => {
    param.value = v;
  });
  return param;
}
function node() {
  return Object.assign(new globalThis.EventTarget(), {
    connect: vi.fn(),
    disconnect: vi.fn(),
    gain: parameter(1),
  });
}
function buffer(_, n, rate) {
  const samples = new Float32Array(n);
  return { duration: n / rate, getChannelData: () => samples };
}
function mixer(settings = {}) {
  const sources = [],
    filters = [],
    delays = [],
    panners = [],
    gains = [];
  const keep = (list, attributes = {}) => {
    const v = Object.assign(node(), attributes);
    list.push(v);
    return v;
  };
  const ctx = {
    state: 'running',
    currentTime: 0,
    createGain: () => keep(gains),
    createDelay: () => keep(delays, { delayTime: parameter() }),
    createBiquadFilter: () => keep(filters, { frequency: parameter(), Q: parameter() }),
    createStereoPanner: () => keep(panners, { pan: parameter() }),
    createBuffer: vi.fn(buffer),
    createBufferSource: () => keep(sources, { playbackRate: parameter(1), start: vi.fn(), stop: vi.fn() }),
    resume: vi.fn(),
  };
  const manager = {
    ctx,
    _master: node(),
    _sfx: node(),
    _music: node(),
    _ui: node(),
    _wet: node(),
    spatialMix: vi.fn(() => ({ pan: 0.3, barrier: 2, gain: 0.39 })),
  };
  const listener = createDioramaAudio(manager, { get: (k) => settings[k] });
  const player = { x: 142, y: 208, z: 2, serial: 1 };
  const world = { player, mobiles: new Map(), mapId: 0 };
  const model = { map: 0, ox: 140, oz: 207, height: 2, objects: [] };
  const hero = { x: 2, y: 0, z: 1, serial: 1, humanoid: true };
  const travellers = [];
  function frame(ms, heading = 0, climate = {}) {
    ctx.currentTime = ms / 1000;
    listener.update(heading, world, model, travellers, climate, ms, hero);
  }
  return {
    ctx,
    model,
    listener,
    manager,
    world,
    hero,
    travellers,
    frame,
    sources,
    filters,
    delays,
    panners,
    gains,
  };
}

describe('Camera sound effects', () => {
  it('builds compact, deterministic mono accents with a silent boundary and ample headroom', () => {
    const ctx = { createBuffer: buffer };
    let size = 0;
    for (const name of accents) {
      const samples = buildAccent(ctx, name).getChannelData(0);
      expect(samples.every(Number.isFinite)).toBe(true);
      expect(Math.abs(samples[0])).toBe(0);
      expect(Math.abs(samples.at(-1))).toBe(0);
      const peak = samples.reduce((high, v) => Math.max(high, Math.abs(v)), 0);
      expect(peak).toBeGreaterThan(0.04);
      expect(peak).toBeLessThan(0.78);
      const expected = buildAccent(ctx, name).getChannelData(0);
      expect(samples.every((v, i) => v === expected[i])).toBe(true);
      size += samples.byteLength;
    }
    expect(size).toBeLessThan(1400000);
  });
  it('shortens reflections between walls and ignores absent or open obstacles', () => {
    const { model, hero } = mixer();
    model.underground = true;
    const wall = { x: 2, y: 0, z: 2, name: 'wall', height: 21 };
    const bare = soundField(model, hero);
    model.objects.push({ ...wall, hidden: true }, { ...wall, doorOpen: true });
    expect(soundField(model, hero)).toEqual(bare);
    model.objects.push(wall);
    const near = soundField(model, hero);
    expect(near.delay).toBeLessThan(bare.delay);
    expect(near.cutoff).toBeGreaterThan(bare.cutoff);
    expect(near.cavern).toBe(true);
  });
  it('separates active combat percussion from moving equipment and nearby footfalls', () => {
    const settings = { 'audio.ambient': 0 };
    const { hero, manager, frame, sources, travellers, world } = mixer(settings);
    hero.warMode = true;
    manager._inCombat = true;
    world.player.hp = 15;
    world.player.hpMax = 100;
    hero.stride = 0.22;
    hero.gear = { 13: { id: 0x1415 } };
    travellers.push({ serial: 17, x: 3, z: 2, y: 0, humanoid: true, stride: 0.13 });
    frame(0);
    expect(sources.map((s) => s.buffer.duration)).toEqual([
      expect.closeTo(0.205),
      expect.closeTo(0.186),
      expect.closeTo(0.55),
    ]);
    expect(sources[2].playbackRate.value).toBeGreaterThan(1);
    settings['audio.combatMusic'] = false;
    settings['audio.footstepSfx'] = false;
    frame(900);
    expect(sources).toHaveLength(3);
  });
  it('adds only an effects echo and disconnects just that send on exit', () => {
    const { model, listener, manager, frame, gains, delays } = mixer();
    model.underground = true;
    frame(0);
    frame(200);
    expect(manager._sfx.connect).toHaveBeenCalledOnce();
    expect(manager._sfx.connect).toHaveBeenCalledWith(gains[1]);
    expect(delays[0].delayTime.value).toBeGreaterThan(0.05);
    expect(gains[1].gain.value).toBeGreaterThan(0);
    expect(manager._music.connect).not.toHaveBeenCalled();
    expect(manager._ui.connect).not.toHaveBeenCalled();
    manager._place = 'town';
    model.underground = false;
    frame(300);
    expect(gains[1].gain.value).toBe(0);
    listener.dispose();
    listener.dispose();
    expect(manager._sfx.disconnect).toHaveBeenCalledExactlyOnceWith(gains[1]);
    expect(delays[0].disconnect).toHaveBeenCalledOnce();
  });
  it('turns positional audio and updates attenuation as a stationary door opens', () => {
    const { frame, manager, sources, filters, panners, model } = mixer();
    manager._place = 'town';
    model.objects.push({ name: 'bell', x: 6, z: 1, y: 0 });
    frame(0);
    frame(750);
    expect(sources).toHaveLength(1);
    expect(manager.spatialMix).toHaveBeenCalledWith({ x: 146, y: 208, z: 2 });
    expect(filters[0].frequency.value).toBe(1640);
    expect(panners[0].pan.value).toBeGreaterThan(0.8);
    manager.spatialMix.mockReturnValue({ pan: 0.3, gain: 0.7, barrier: 0 });
    frame(1200, Math.PI);
    expect(filters[0].frequency.value).toBe(19000);
    expect(panners[0].pan.value).toBeLessThan(-0.8);
    sources[0].dispatchEvent(new Event('ended'));
    expect(panners[0].disconnect).toHaveBeenCalled();
    frame(1500, 0);
    expect(panners[0].pan.value).toBeLessThan(-0.8);
  });
  it('does not resume contexts, play while paused or emit into another facet', () => {
    const settings = { 'audio.environment': false };
    const { ctx, world, hero, frame, sources } = mixer(settings);
    hero.action = 'cast';
    frame(0);
    settings['audio.environment'] = true;
    ctx.state = 'suspended';
    frame(200);
    ctx.state = 'running';
    world.mapId = 1;
    frame(500);
    world.mapId = 0;
    world.paused = true;
    frame(750);
    world.paused = false;
    settings['audio.master'] = 0;
    frame(1000);
    settings['audio.master'] = 0.7;
    hero.ghost = true;
    frame(1200);
    expect(sources).toHaveLength(0);
    expect(ctx.resume).not.toHaveBeenCalled();
    hero.ghost = false;
    frame(1610);
    expect(sources).toHaveLength(1);
    world.paused = true;
    frame(1630);
    expect(sources[0].stop).toHaveBeenCalledOnce();
    expect(sources[0].disconnect).toHaveBeenCalled();
  });
  it('uses the visible mount, cast transitions and active boss with separate volume controls', () => {
    const settings = { 'audio.ambient': 0, 'audio.footsteps': 0, 'audio.combatMusic': false };
    const { ctx, world, hero, travellers, manager, frame, sources } = mixer(settings);
    manager._inCombat = true;
    manager._target = 44;
    world.mobiles.set(44, { isBoss: true });
    const beast = { x: 3, y: 0, z: 0, serial: 44, hidden: true };
    travellers.push(beast, { x: 2, y: 0, z: 0, serial: 28, body: 200 });
    frame(0);
    expect(sources).toHaveLength(0);
    settings['audio.combatMusic'] = true;
    frame(500);
    expect(sources).toHaveLength(0);
    beast.hidden = false;
    hero.action = 'cast';
    frame(850);
    frame(1300);
    expect(sources).toHaveLength(2);
    expect(sources[0].buffer.duration).toBeCloseTo(0.956);
    expect(sources[1].buffer.duration).toBeCloseTo(1.498);
    hero.action = null;
    frame(1500);
    hero.action = 'cast';
    frame(1780);
    expect(sources).toHaveLength(3);
    expect(ctx.createBuffer).toHaveBeenCalledTimes(2);
    settings['audio.footsteps'] = 0.6;
    manager._inCombat = false;
    frame(7300);
    expect(sources[3].buffer.duration).toBeCloseTo(0.811);
    settings['audio.sfx'] = 0;
    frame(15500);
    expect(sources).toHaveLength(4);
  });
  it('avoids positional probes when the stereo option is off and backs off for a bard', () => {
    const { manager, model, frame, sources, panners } = mixer({ 'audio.enableSfx3d': false });
    manager._bardUntil = 1500;
    model.objects.push({ name: 'tree', x: 1, y: 0, z: 2 });
    frame(0);
    frame(670);
    expect(sources).toHaveLength(0);
    frame(1615, 0, { rain: 1 });
    expect(sources[0].buffer.duration).toBeCloseTo(1.789);
    expect(manager.spatialMix).not.toHaveBeenCalled();
    expect(panners).toHaveLength(0);
  });
});
