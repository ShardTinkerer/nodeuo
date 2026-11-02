// Legacy encryption research helpers. The shard and bridge currently support
// plaintext UO transport only; these prototypes are not wired into TCP.
// LoginCrypt and the separate Blowfish/Twofish modules have not established
// UO wire compatibility. selectGameCrypt therefore accepts only an explicit
// "none" selection and rejects encrypted/unknown profiles without fallback.

/**
 * Experimental legacy login-key calculation retained for reference work.
 * This helper alone does not establish encrypted UO interoperability.
 *
 * @param {{ a:number, b:number, c:number, d:number }} version
 *        Four-octet client version (e.g. 7.0.95.0 → {a:7,b:0,c:95,d:0}).
 * @returns {[number, number, number]}
 */
export function calculateLoginKeys(version) {
  const { a = 7, b = 0, c = 95, d: _d = 0 } = version ?? {};
  const temp1 = ((((a << 9) | b) << 10) | c) ^ ((c * c) << 5);
  const key2  = (((temp1 << 4) ^ (b * b) ^ (b * 0x0B000000) ^ (c * 0x380000) ^ 0x2C13A5FD) >>> 0);
  const temp2 = (((((a << 9) | c) << 10) | b) * 8) ^ (c * c * 0x0c00);
  const key3  = ((temp2 ^ (b * b) ^ (b * 0x6800000) ^ (c * 0x1c0000) ^ 0x0A31D527F) >>> 0);
  const key1  = (key2 - 1) >>> 0;
  return [key1, key2, key3];
}

/**
 * Experimental login stream transform, not enabled in the server or bridge. The
 * algorithm is just an XOR of each byte with the low octet of `_key[0]`,
 * after which both halves of the 64-bit key are rotated through the
 * three constants. Both directions of the stream use the same algorithm
 * in lock-step; if the keys diverge the stream becomes garbage.
 *
 * Retained for compatibility research; not a validated UO transport cipher.
 */
export class LoginCrypt {
  /**
   * @param {number} seed   per-session seed (the 4-byte preamble the
   *                        client sends before the 0x80 packet).
   * @param {{a,b,c,d}} version  client version triple.
   */
  constructor(seed, version) {
    const [k1, k2, k3] = calculateLoginKeys(version);
    this._k1 = k1 >>> 0;
    this._k2 = k2 >>> 0;
    this._k3 = k3 >>> 0;
    this._seed = seed >>> 0;
    this._key = new Uint32Array(2);
    this._key[0] = ((~this._seed ^ 0x00001357) << 16) | ((this._seed ^ 0xFFFFAAAA) & 0x0000FFFF);
    this._key[1] = ((this._seed ^ 0x43210000) >>> 16) | ((~this._seed ^ 0xABCDFFFF) & 0xFFFF0000);
  }

  /** Encrypt-or-decrypt (the operation is symmetric). Mutates `dst`. */
  transform(src, dst = new Uint8Array(src.length)) {
    for (let i = 0; i < src.length; i++) {
      dst[i] = src[i] ^ (this._key[0] & 0xFF);
      const t0 = this._key[0] >>> 0;
      const t1 = this._key[1] >>> 0;
      this._key[1] = (((((t1 >>> 1) | (t0 << 31)) ^ this._k1) >>> 1) | (t0 << 31)) ^ this._k2;
      this._key[0] = ((t0 >>> 1) | (t1 << 31)) ^ this._k3;
    }
    return dst;
  }

  encrypt(src) { return this.transform(src); }
  decrypt(src) { return this.transform(src); }
}

/**
 * Explicit plaintext transport. No encryption or wire transformation occurs.
 */
export class GameCryptNone {
  encrypt(buf) { return buf; }
  decrypt(buf) { return buf; }
}

/**
 * Historical profile classifier for reference tooling. A classification does
 * not mean that the corresponding encrypted transport is implemented.
 *
 * Returns 'none', a legacy Blowfish profile, or 'twofish-md5'.
 */
export function detectGameCryptVariant(version) {
  if (!version) return 'none';
  const { a = 0, b = 0, c = 0 } = version;
  if (a < 1 || (a === 1 && b < 25)) return 'old-blowfish';
  if (a === 1 && b === 25 && c <= 36) return 'blowfish-1.25.36';
  if (a < 2) return 'blowfish';
  if (a === 2 && b === 0 && c < 4) return 'blowfish-2.0.3';
  return 'twofish-md5';
}

/**
 * Production game-transport factory. Only explicitly selected plaintext is
 * supported. Encrypted and unknown profiles fail closed; the experimental
 * cipher modules must not silently produce incompatible on-wire bytes.
 *
 * @param {number} seed         per-session seed (u32 preamble).
 * @param {{a:number,b:number,c:number,d:number}} version
 * @param {string} [forceVariant] 'none' explicitly selects plaintext.
 * @throws {Error} ERR_UO_GAME_CRYPT_UNSUPPORTED for every other profile.
 */
export async function selectGameCrypt(_seed, version, forceVariant = null) {
  if (forceVariant === 'none') return { variant: 'none', cipher: new GameCryptNone() };
  const variant = forceVariant ?? (version ? detectGameCryptVariant(version) : 'unspecified');
  const error = new Error(`Unsupported UO game encryption profile "${String(variant)}". Encrypted game transport is not implemented; explicitly select "none" only for a plaintext shard.`);
  error.code = 'ERR_UO_GAME_CRYPT_UNSUPPORTED';
  error.variant = variant;
  throw error;
}

/**
 * Experimental 0xE3 reply formatter retained for reference work. This is
 * not wired into the bridge and does not establish KR/encrypted transport
 * support. Its handshake behavior still needs independent wire validation.
 *
 * @param {number} authId  4-byte echo from the 0xE3 prompt body.
 * @returns {Uint8Array}   16-byte response packet.
 */
export function buildKrHandshakeReply(authId) {
  const out = new Uint8Array(16);
  out[0] = 0xE3;
  out[1] = 0; out[2] = 16;          // u16 size
  out[3] = (authId >>> 24) & 0xff;
  out[4] = (authId >>> 16) & 0xff;
  out[5] = (authId >>> 8)  & 0xff;
  out[6] =  authId         & 0xff;
  // Historical prototype sequence, retained without a compatibility claim.
  for (let i = 0; i < 9; i++) out[7 + i] = i;
  return out;
}
