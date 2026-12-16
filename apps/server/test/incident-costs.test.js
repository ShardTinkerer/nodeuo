import { describe, it, expect } from 'vitest';
import { IncidentWindow } from '../src/systems/incident-window.js';
import { createCostTrace } from '../src/systems/incident-costs.js';
import { summarizeWindow } from '../src/admin/incident-plot.js';
const at = 1_820_000_000_000;

describe('performance lab cost history', () => {
  it('counts completed work only once and keeps script paths out of incident exports', () => {
    const script = { name: 'script:C:\\private\\orders.js:buy', calls: 3, totalMs: 8 };
    const ai = { name: 'ai', calls: 2, totalMs: 2 };
    const phases = new Map([
      ['AI', ai],
      ['calls', script],
    ]);
    const slow = [];
    const stats = { flushes: 40, lastFlushMs: 10 };
    let saves = { completed: 7, failed: 1, totalMs: 80 };
    const take = createCostTrace({ phases, slow }, { stats }, () => saves, at);
    ai.calls++;
    ai.totalMs += 2.5;
    script.calls += 2;
    script.totalMs += 65;
    slow.push({ name: script.name, ms: 61, at: at + 10 });
    saves = { completed: 8, failed: 1, totalMs: 114 };
    stats.flushes += 2;
    const window = new IncidentWindow();
    window.interval(at).costs = take(at + 1000);
    window.sample([], at + 1000);
    const clip = window.snapshot(at + 1500).clips[0];
    expect(clip.cause).toBe('script');
    expect(JSON.stringify(clip)).not.toContain('private');
    expect(clip.rows.at(-2).costs).toMatchObject({
      ai: 2.5,
      aiCalls: 1,
      calls: 2,
      scripts: 65,
      save: 34,
      saves: 1,
      failed: 0,
      wal: 10,
      writes: 2,
      top: [{ name: 'orders.js:buy', calls: 2, ms: 65 }],
    });
    expect(take(at + 2000)).toMatchObject({ ai: 0, scripts: 0, save: 0, wal: 0, top: [], longest: null });
    expect(summarizeWindow(clip.rows)).toMatchObject({
      longest: { name: 'orders.js:buy', ms: 61 },
      calls: 2,
      saves: 1,
      aiCalls: 1,
    });
  });
  it('aggregates geographic activity per second without stale values from earlier windows', () => {
    const w = new IncidentWindow();
    const item = { location: { x: 800, y: 803, map: 1, serial: 12345 } };
    w.touch(item, at);
    w.touch(item, at + 5);
    w.touch({ location: { ...item.location, map: 2 } }, at + 400);
    const first = w.snapshot(at);
    expect(first.regions[0].counts.at(-1)).toBe(2);
    expect(first.regions[1].counts.at(-1)).toBe(1);
    expect(first.rows.at(-1)).toMatchObject({ changes: 3, busiest: 2, region: { map: 1, x: 800, y: 800 } });
    expect(JSON.stringify(first)).not.toContain('12345');
    w.touch(item, at + 60_000);
    const next = w.snapshot(at + 60_000);
    expect(next.regions[0].counts.reduce((sum, v) => sum + v, 0)).toBe(1);
    w.interval(at + 61_000).costs = { failed: 1 };
    w.sample([], at + 62_000);
    expect(w.snapshot(at + 62_000).clips[0].cause).toBe('save failed');
  });
  it('bounds region history and script leaders', () => {
    const w = new IncidentWindow();
    for (let i = 0; i < 2200; i++)
      w.touch({ location: { x: (i % 100) * 32, y: Math.floor(i / 100) * 32, map: 1 } }, at);
    expect(w.hot.size).toBe(2048);
    expect(w.snapshot(at).regions).toHaveLength(8);
    const phases = new Map();
    const take = createCostTrace({ phases, slow: [] }, null, () => null, at);
    for (let i = 0; i < 50; i++) phases.set(i, { name: 'script:s' + i + '.js:cast', calls: 2, totalMs: i });
    const result = take(at + 1000);
    expect(result.calls).toBe(100);
    expect(result.top.map((r) => r.ms)).toEqual([49, 48, 47, 46]);
  });
});
