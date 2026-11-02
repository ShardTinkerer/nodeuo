import { afterEach, describe, expect, it, vi } from 'vitest';
import { validateConfig } from '../src/config.js';

const base = { host: '127.0.0.1', port: 2593, tcpPort: null,
  shardName: 'slot-test', devAutoAccept: false };

afterEach(() => vi.unstubAllEnvs());

describe('configured account character limit', () => {
  it.each([1, 2, 3, 4, 5, 6, 7])('accepts %s character slots', (characterSlots) => {
    expect(validateConfig({ ...base, characterSlots }).ok).toBe(true);
  });

  it.each([0, -1, 8, 1.5, NaN, Infinity, '5'])('rejects invalid limit %s', (characterSlots) => {
    expect(validateConfig({ ...base, characterSlots }).errors)
      .toContain('UO_CHARACTER_SLOTS must be an integer in 1..7');
  });

  it('reads the environment at startup without silently truncating invalid input', async () => {
    vi.stubEnv('UO_CHARACTER_SLOTS', '6');
    vi.resetModules();
    const { config } = await import('../src/config.js');
    expect(config.characterSlots).toBe(6);
    vi.stubEnv('UO_CHARACTER_SLOTS', '2.5');
    vi.resetModules();
    const invalid = (await import('../src/config.js')).config;
    expect(validateConfig(invalid).ok).toBe(false);
  });
});
