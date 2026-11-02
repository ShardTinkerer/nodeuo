import { describe, expect, it } from 'vitest';
import { GameCryptNone, selectGameCrypt } from '../src/index.js';

describe('production game encryption selection', () => {
  it('returns byte-preserving plaintext only when none is explicitly selected', async () => {
    const bytes = Uint8Array.of(0x91, 0x12, 0x34, 0x56, 0x78);
    for (const version of [null, { a: 7, b: 0, c: 95, d: 0 }]) {
      const result = await selectGameCrypt(0x12345678, version, 'none');
      expect(result.variant).toBe('none');
      expect(result.cipher).toBeInstanceOf(GameCryptNone);
      expect(result.cipher.encrypt(bytes)).toBe(bytes);
      expect(result.cipher.decrypt(bytes)).toBe(bytes);
    }
  });

  it.each(['old-blowfish', 'blowfish-1.25.36', 'blowfish', 'blowfish-2.0.3',
    'twofish-md5', 'unknown', '', 'NONE'])('rejects unsupported explicit profile %j without downgrading', async (variant) => {
    await expect(selectGameCrypt(1, null, variant)).rejects.toMatchObject({
      code: 'ERR_UO_GAME_CRYPT_UNSUPPORTED', variant,
      message: expect.stringContaining('Encrypted game transport is not implemented'),
    });
  });

  it.each([
    { a: 1, b: 0, c: 0 }, { a: 1, b: 25, c: 36 }, { a: 1, b: 26, c: 0 },
    { a: 2, b: 0, c: 3 }, { a: 7, b: 0, c: 95 },
  ])('refuses automatically classified encrypted version %j', async (version) => {
    await expect(selectGameCrypt(1, version)).rejects.toMatchObject({ code: 'ERR_UO_GAME_CRYPT_UNSUPPORTED' });
  });

  it('does not infer plaintext from an absent client version', async () => {
    await expect(selectGameCrypt(1, null)).rejects.toMatchObject({
      code: 'ERR_UO_GAME_CRYPT_UNSUPPORTED', variant: 'unspecified',
    });
  });
});
