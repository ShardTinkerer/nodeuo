import { describe, expect, it } from 'vitest';
import { recommendGraphicsSettings } from '../src/shared/performance-advisor.js';

describe('graphics performance advisor', () => {
  it('waits for a useful sample and recommends a reduced load for slow frames', () => {
    expect(recommendGraphicsSettings({ samples: 10, p95Ms: 50 }).ready).toBe(false);
    const result = recommendGraphicsSettings({ samples: 120, p95Ms: 41, p99Ms: 75 }, {});
    expect(result.preset).toBe('Smooth');
    expect(result.changes).toContainEqual({ key: 'graphics.effectsQuality', value: 'low' });
    expect(result.changes).toContainEqual({ key: 'experimental.enableShadows', value: false });
  });

  it('does not recommend changing settings already at the measured preset', () => {
    const result = recommendGraphicsSettings({ samples: 120, p95Ms: 15, p99Ms: 22 }, {
      'graphics.effectsQuality': 'high', 'graphics.dynamicResolution': false, 'graphics.weatherDensity': 1,
    });
    expect(result).toMatchObject({ ready: true, preset: 'Visual', changes: [] });
  });
});
