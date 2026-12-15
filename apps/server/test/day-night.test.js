import { describe, expect, it, vi } from 'vitest';
import { DayNightCycle } from '../src/day-night.js';

function makeCycle(options = {}) {
  const sent = [];
  const world = { mobiles: new Map([[1, { client: { send: (packet) => sent.push(packet) } }]]) };
  const cycle = new DayNightCycle(world, { cyclePeriodMs: 24_000, ...options });
  cycle._startedAt = 1_000;
  return { cycle, sent };
}

function mixedClients() {
  const { cycle, sent } = makeCycle();
  const sendNodeUOMessage = vi.fn(() => true);
  const enhanced = {
    send: vi.fn(), sendCosmetic: vi.fn(), nodeUOJsonTransport: true, sendNodeUOMessage,
    nodeUOFeatures: new Map([['world.timeline', 2]]),
    supportsNodeUO: (feature) => feature === 'world.timeline',
  };
  cycle.world.mobiles.set(2, { client: enhanced });
  cycle.world.mobiles.set(3, { client: null });
  const emit = vi.fn();
  cycle.world.events = { emit };
  return { cycle, sent, enhanced, sendNodeUOMessage, emit };
}

describe('DayNightCycle', () => {
  it('matches the ServUO day, dawn, dusk and night windows', () => {
    const { cycle } = makeCycle();
    const atHour = (hour) => 1_000 + hour * 1_000;
    expect(cycle.currentLevel(atHour(2))).toBe(24);
    expect(cycle.currentLevel(atHour(4))).toBe(24);
    expect(cycle.currentLevel(atHour(5))).toBe(12);
    expect(cycle.currentLevel(atHour(6))).toBe(0);
    expect(cycle.currentLevel(atHour(21))).toBe(0);
    expect(cycle.currentLevel(atHour(23))).toBe(12);
    expect(cycle.currentPhase(atHour(23))).toBe('dusk');
    expect(makeCycle({ darkLevel: 12 }).cycle.currentLevel(atHour(2))).toBe(12);
  });

  it('moves a forced clock to midnight and sends exactly one update per transport', () => {
    const { cycle, sent, enhanced, sendNodeUOMessage, emit } = mixedClients();
    const now = 13_000;
    cycle.deserialize({ forcedLevel: 17 });
    cycle.tick(now);
    sent.length = 0;
    sendNodeUOMessage.mockClear();
    emit.mockClear();

    cycle.setConditions({ hour: 0, weather: 2, intensity: 37 }, now);
    cycle.tick(now);
    expect(sent.map((packet) => [...packet])).toEqual([[0x4f, 24], [0x65, 2, 37, 246]]);
    expect(enhanced.sendCosmetic).not.toHaveBeenCalled();
    expect(enhanced.send).not.toHaveBeenCalled();
    expect(sendNodeUOMessage).toHaveBeenCalledTimes(1);
    expect(sendNodeUOMessage.mock.calls[0][0]).toMatchObject({
      feature: 'world.timeline',
      payload: { hour: 0, phase: 'night', serverTime: now, cyclePeriodMs: 24_000,
        lightLevel: 24, season: 1, weather: 2, intensity: 37, temperature: -10 },
    });
    expect(emit.mock.calls).toEqual([
      ['time:phase-changed', { at: now, phase: 'night', previous: 'day', hour: 0, lightLevel: 24 }],
      ['weather:changed', { at: now, kind: 2, intensity: 37, temperature: -10, season: 1 }],
    ]);
    const restored = makeCycle().cycle;
    restored.deserialize(cycle.serialize());
    expect(restored.serialize()).toMatchObject({
      forcedLevel: null, weatherKind: 2, weatherIntensity: 37, weatherTemperature: -10,
      nextWeatherAt: now + 15 * 60_000,
    });
    expect(restored.hourOfDay(now + 5_000)).toBe(5);
    expect(restored.currentLevel(now + 5_000)).toBe(12);
  });

  it('resyncs a clock jump within daylight and stops precipitation on both transports', () => {
    const { cycle, sent, emit, sendNodeUOMessage } = mixedClients();
    cycle.setConditions({ hour: 7, weather: 0 }, 7_000);
    cycle.setConditions({ hour: 12, weather: 254, intensity: 70 }, 7_000);
    expect(sent.map((packet) => [...packet])).toEqual([
      [0x4f, 0], [0x65, 0, 65, 14], [0x4f, 0], [0x65, 254, 0, 14],
    ]);
    expect(sendNodeUOMessage).toHaveBeenCalledTimes(2);
    expect(sendNodeUOMessage.mock.calls[1][0].payload).toMatchObject({
      phase: 'day', hour: 12, weather: 254, intensity: 0,
    });
    expect(emit.mock.calls.map(([event]) => event)).toEqual([
      'time:phase-changed', 'weather:changed', 'weather:changed',
    ]);
  });

  it('coalesces a scheduled rotation and sunrise into one timeline delta', () => {
    const { cycle, sent, sendNodeUOMessage } = mixedClients();
    cycle._nextWeatherAt = 6_000;
    cycle.tick(4_000);
    const rng = vi.spyOn(Math, 'random').mockReturnValue(0.7);
    try { cycle.tick(6_000); } finally { rng.mockRestore(); }
    expect(sent.map((packet) => [...packet])).toEqual([[0x4f, 24], [0x4f, 12], [0x65, 0, 58, 8]]);
    expect(sendNodeUOMessage).toHaveBeenCalledTimes(2);
    expect(sendNodeUOMessage.mock.calls[1][0].payload).toMatchObject({
      phase: 'dawn', hour: 5, lightLevel: 12, weather: 0, intensity: 58,
    });
  });

  it('rejects invalid conditions without partially changing or broadcasting the clock', () => {
    const { cycle, sent } = makeCycle();
    const before = cycle.serialize();
    for (const invalid of [{ hour: 24 }, { weather: 4 }, { intensity: 71 }]) {
      expect(() => cycle.setConditions({ hour: 5, weather: 1, ...invalid })).toThrow(RangeError);
    }
    expect(cycle.serialize()).toEqual(before);
    expect(sent).toHaveLength(0);
  });

  it('rotates weather even when rounded light has not changed', () => {
    const { cycle } = makeCycle();
    cycle._lastLevel = cycle.currentLevel();
    cycle._nextWeatherAt = 1;
    const broadcast = vi.fn();
    cycle.setWeatherBroadcaster(broadcast);
    vi.spyOn(Math, 'random').mockReturnValue(0.85);
    cycle.tick();
    expect(cycle.weatherKind).toBe(2);
    expect(cycle.weatherTemperature).toBe(-12);
    expect(broadcast).toHaveBeenCalledWith(2, expect.any(Number), -12, expect.any(Array));
    vi.restoreAllMocks();
  });

  it('persists manual light and signed weather temperature', () => {
    const { cycle } = makeCycle();
    cycle._forcedLevel = 17;
    cycle.weatherTemperature = -20;
    const restored = makeCycle().cycle;
    restored.deserialize(cycle.serialize());
    expect(restored.currentLevel()).toBe(17);
    expect(restored.weatherTemperature).toBe(-20);
  });

  it('broadcasts through the online subscription index and emits phase changes', () => {
    const indexedSend = vi.fn();
    const offlineSend = vi.fn();
    const emit = vi.fn();
    const indexed = { client: { send: indexedSend } };
    const world = {
      mobiles: new Map([[1, indexed], [2, { client: { send: offlineSend } }]]),
      *subscribedMobiles(channel) {
        expect(channel).toBe('weather');
        yield indexed;
      },
      events: { emit },
    };
    const cycle = new DayNightCycle(world, { cyclePeriodMs: 24_000 });
    cycle._startedAt = 1_000;
    cycle._nextWeatherAt = Number.MAX_SAFE_INTEGER;

    cycle.tick(3_000); // 02:00, night
    cycle.tick(8_000); // 07:00, day

    expect(indexedSend).toHaveBeenCalledTimes(2);
    expect(offlineSend).not.toHaveBeenCalled();
    expect(emit).toHaveBeenCalledWith('time:phase-changed', expect.objectContaining({ phase: 'night' }));
    expect(emit).toHaveBeenCalledWith('time:phase-changed', expect.objectContaining({ phase: 'day', previous: 'night' }));
  });

  it('emits a weather event carrying the actual randomized state', () => {
    const emit = vi.fn();
    const world = { mobiles: new Map(), events: { emit } };
    const cycle = new DayNightCycle(world, { cyclePeriodMs: 24_000 });
    cycle._startedAt = 0;
    cycle._nextWeatherAt = 1;
    vi.spyOn(Math, 'random').mockReturnValue(0.7);
    cycle.tick(2);
    vi.restoreAllMocks();

    expect(emit).toHaveBeenCalledWith('weather:changed', expect.objectContaining({
      at: 2, kind: 0, intensity: expect.any(Number), temperature: 8,
    }));
  });
});
