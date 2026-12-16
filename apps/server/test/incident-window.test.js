import { describe, it, expect } from 'vitest';
import { IncidentWindow } from '../src/systems/incident-window.js';
const now = 1800000000000;
describe('Incident timeline', () => {
  it('aligns a delayed frame with the server and never stores participant data', () => {
    const w = new IncidentWindow();
    w.observe('tick', 52, now, 'movement');
    w.observe('tick', 8, now, 'mail');
    w.sample([{ ws: { bufferedAmount: 77 }, roundTripMs: 124, account: 'do not persist' }], now + 1000);
    w.frame(
      [
        { at: now, frameMs: 182, drawMs: 172 },
        { at: now - 110000, frameMs: 999 },
        { at: now + 88000, frameMs: 999 },
      ],
      '3D',
      now + 3000,
    );
    w.sample([], now + 6000);
    const s = w.snapshot(now + 6500);
    expect(s.clips).toHaveLength(1);
    expect(s.clips[0].rows[9]).toMatchObject({
      tick: 52,
      system: 'movement',
      view: '3D',
      frame: 182,
      draw: 172,
    });
    expect(s.clips[0].rows[10]).toMatchObject({ backlog: 77, rtt: 124 });
    expect(JSON.stringify(s)).not.toContain('do not persist');
    expect(w.rows.some((row) => row.frame === 999)).toBe(false);
  });
  it('limits clips, ages out old sectors and distinguishes facets', () => {
    const w = new IncidentWindow();
    for (let i = 0; i < 20; i++) {
      w.observe('gc', 90, now + i * 20000);
      w.sample([], now + i * 20000 + 1000);
    }
    expect(w.clips).toHaveLength(8);
    for (const map of [1, 1, 0]) w.touch({ location: { map, x: 731, y: 35 } }, now);
    expect(w.snapshot(now).hot).toEqual([
      { map: 1, x: 704, y: 32, value: 2 },
      { map: 0, x: 704, y: 32, value: 1 },
    ]);
    expect(w.snapshot(now + 90000).hot).toHaveLength(0);
    expect(w.hot.size).toBe(0);
  });
});

it('drops private per-session data when performance sharing ends', async () => {
  const { handleNodeUOWave4Feature } = await import('../src/net/handlers/nodeuo-wave4.js');
  const state = {
    mobile: {},
    _nodeUOFrameDiagnostics: { samples: [{}] },
    _nodeUOPerformanceHints: {},
    _nodeUOAdaptiveSubscription: {},
  };
  const result = handleNodeUOWave4Feature(state, {
    feature: 'protocol.consent',
    payload: { operation: 'update', category: 'performance', granted: false },
  });
  expect(result.categories.performance).toBe(false);
  expect(Object.keys(state)).toEqual(['mobile']);
});
