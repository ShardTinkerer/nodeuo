// AuthKeyRegistry — short-lived (30 second TTL) one-time auth keys issued by
// 0x8C PlayServerAck and consumed by 0x91 GameLogin.

import { randomInt } from 'node:crypto';
import { applyClientVersion } from './client-version.js';

// 0x91 may arrive on a new TCP socket or on the same WebSocket. Both
// transports must prove the original 0x80 login, including in development.
export function bindGameRelay(state, authKey, username) {
  const entry = state.ctx.authKeys.consumeSession(authKey);
  if (!entry?.account || !username) return false;
  const key = entry.account.toLowerCase();
  if (key !== username.toLowerCase() || (state.accountName && state.accountName.toLowerCase() !== key))
    return false;
  if (entry.labGrant && !state.ctx.laboratory?.access?.valid(entry.labGrant, key)) return false;

  state.accountName = entry.account;
  if (entry.labGrant) state.labGrant = entry.labGrant;
  if (entry.clientVersion) applyClientVersion(state, entry.clientVersion, entry.clientVersionString);
  // A fresh socket has no account yet. The caller still checks its ban flag.
  state.account ??= state.ctx.accounts?.accounts?.get(key) ?? null;
  return true;
}

export class AuthKeyRegistry {
  constructor(ttlMs = 30_000) {
    /** @type {Map<number, { account: string, expires: number, clientVersion: object | null,
     * clientVersionString: string | null, labGrant?: string }>} */
    this.byKey = new Map();
    this.ttlMs = ttlMs;
  }

  issue(account, { clientVersion = null, clientVersionString = null, labGrant } = {}) {
    // The relay key is a temporary bearer credential, so it must be
    // unpredictable and must not overwrite a still-live key on collision.
    let key;
    do { key = randomInt(1, 0x1_0000_0000); }
    // A native game reconnect sends this key as its four-byte bare seed.
    // 0xEF is reserved as the modern seed-packet discriminator by UO servers.
    while ((key >>> 24) === 0xEF || this.byKey.has(key));
    this.byKey.set(key, { account, expires: Date.now() + this.ttlMs,
      clientVersion: clientVersion ? { ...clientVersion } : null, clientVersionString,
      ...(labGrant ? { labGrant } : {}) });
    return key;
  }

  /**
   * Consume a key. Returns the account on success, null on miss/expiry.
   * @param {number} key
   */
  consume(key) {
    return this.consumeSession(key)?.account ?? null;
  }

  /** Preserve the login client's wire-format gates over a TCP relay reconnect. */
  consumeSession(key) {
    const entry = this.byKey.get(key);
    if (!entry) return null;
    this.byKey.delete(key);
    if (entry.expires < Date.now()) return null;
    return entry;
  }

  sweep() {
    const now = Date.now();
    for (const [k, v] of this.byKey) {
      if (v.expires < now) this.byKey.delete(k);
    }
  }
}
