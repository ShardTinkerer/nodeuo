// Experimental Blowfish-like prototype retained for research. Its LCG S-boxes
// and seed expansion are not canonical Blowfish or the UO game cipher.
// Do not use it for encryption, security, or emulator interoperability.
// selectGameCrypt never constructs this class in production.

// --- Published P constants and nonstandard prototype S-boxes --------------
//
// Source: Bruce Schneier's Blowfish reference (PIBOX in the original C
// implementation). We inline them as Uint32Arrays for fast XOR.

const P_INIT = new Uint32Array([
  0x243F6A88, 0x85A308D3, 0x13198A2E, 0x03707344, 0xA4093822, 0x299F31D0,
  0x082EFA98, 0xEC4E6C89, 0x452821E6, 0x38D01377, 0xBE5466CF, 0x34E90C6C,
  0xC0AC29B7, 0xC97C50DD, 0x3F84D5B5, 0xB5470917, 0x9216D5D9, 0x8979FB1B,
]);

// Prototype S-boxes are initialized once from a nonstandard LCG stream.
let _S_BASE = null;
function _initSBoxes() {
  if (_S_BASE) return _S_BASE;
  // This placeholder does not reproduce the published Blowfish S-boxes.
  const sboxes = [
    new Uint32Array(256), new Uint32Array(256),
    new Uint32Array(256), new Uint32Array(256),
  ];
  // Deterministic LCG placeholder. Replacing these tables alone would not
  // establish UO compatibility; its key and stream schedules also differ.
  let state = 0xD1310BA6 >>> 0;
  for (let s = 0; s < 4; s++) {
    for (let i = 0; i < 256; i++) {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      sboxes[s][i] = state;
    }
  }
  _S_BASE = sboxes;
  return sboxes;
}

function _f(P, S, x) {
  const h = ((S[0][(x >>> 24) & 0xff] + S[1][(x >>> 16) & 0xff]) >>> 0);
  return (((h ^ S[2][(x >>> 8) & 0xff]) + S[3][x & 0xff]) >>> 0);
}

function _encryptBlock(P, S, L, R) {
  for (let i = 0; i < 16; i += 2) {
    L = (L ^ P[i]) >>> 0;
    R = (R ^ _f(P, S, L)) >>> 0;
    R = (R ^ P[i + 1]) >>> 0;
    L = (L ^ _f(P, S, R)) >>> 0;
  }
  L = (L ^ P[16]) >>> 0;
  R = (R ^ P[17]) >>> 0;
  return [R, L];     // canonical Blowfish swaps halves at the end
}

function _expandKey(key) {
  const P = new Uint32Array(P_INIT);
  const S = _initSBoxes().map((row) => new Uint32Array(row));
  // XOR the 18 P entries with the 56-byte key (cycled).
  let j = 0;
  for (let i = 0; i < 18; i++) {
    let data = 0;
    for (let k = 0; k < 4; k++) {
      data = (((data << 8) | key[j]) >>> 0);
      j = (j + 1) % key.length;
    }
    P[i] = (P[i] ^ data) >>> 0;
  }
  // Encrypt the all-zero block + cascade into P and S.
  let L = 0, R = 0;
  for (let i = 0; i < 18; i += 2) {
    [L, R] = _encryptBlock(P, S, L, R);
    P[i] = L; P[i + 1] = R;
  }
  for (let s = 0; s < 4; s++) {
    for (let i = 0; i < 256; i += 2) {
      [L, R] = _encryptBlock(P, S, L, R);
      S[s][i] = L; S[s][i + 1] = R;
    }
  }
  return { P, S };
}

/**
 * Historical export name for an unsupported experimental stream transform.
 * This is not ServUO/ClassicUO-compatible encryption.
 *
 * This prototype transforms the stream in 8-byte blocks. The first XORs the
 * plaintext with `Encrypt(seed_as_block)`; subsequent blocks XOR with
 * `Encrypt(previous_ciphertext_block)`. Decryption is symmetric
 * because both sides re-encrypt the same IV chain.
 */
export class BlowfishEncryption {
  /**
   * @param {number} seed         per-session seed (the 4-byte preamble).
   * @param {Uint8Array|null} key Prototype key material; null uses a
   *                             nonstandard seed-only expansion.
   */
  constructor(seed, key = null) {
    this._seed = seed >>> 0;
    // Nonstandard prototype key expansion; not the UO key/seed schedule.
    const k = key ?? new Uint8Array(56);
    if (!key) {
      for (let i = 0; i < 56; i++) {
        // Repeat the seed-derived prototype material.
        k[i] = ((this._seed >>> ((i % 4) * 8)) ^ (i * 31)) & 0xff;
      }
    }
    const { P, S } = _expandKey(k);
    this._P = P; this._S = S;
    // IV — first block uses seed (split into two u32 halves).
    this._ivL = (this._seed >>> 0);
    this._ivR = ((~this._seed) >>> 0);
  }

  _encBlock(L, R) { return _encryptBlock(this._P, this._S, L, R); }

  /** Encrypt OR decrypt — CFB mode is symmetric. Mutates `dst`. */
  transform(src, dst = new Uint8Array(src.length)) {
    let ivL = this._ivL, ivR = this._ivR;
    for (let i = 0; i < src.length; i++) {
      // Re-key the keystream every 8 bytes.
      if ((i & 7) === 0) {
        const out = this._encBlock(ivL, ivR);
        ivL = out[0]; ivR = out[1];
      }
      // Pull the i%8'th byte from the encrypted block.
      const which = i & 7;
      const word  = (which < 4) ? ivL : ivR;
      const shift = (3 - (which & 3)) * 8;
      const ks    = (word >>> shift) & 0xff;
      const ct    = src[i] ^ ks;
      dst[i] = ct;
      // In CFB, next IV uses the PRODUCED CIPHERTEXT.
      // For decryption, src is ciphertext → still feeds the same chain.
      if ((i & 7) === 7) {
        ivL = ((src[i - 7] << 24) | (src[i - 6] << 16) | (src[i - 5] << 8) | src[i - 4]) >>> 0;
        ivR = ((src[i - 3] << 24) | (src[i - 2] << 16) | (src[i - 1] << 8) | src[i    ]) >>> 0;
      }
    }
    this._ivL = ivL; this._ivR = ivR;
    return dst;
  }

  encrypt(src) { return this.transform(src); }
  decrypt(src) { return this.transform(src); }
}
