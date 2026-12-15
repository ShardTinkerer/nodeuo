// Account registry with hashed passwords.
//
// Persists to the accounts table in saves/world.sqlite. Passwords are stored as a scrypt-based
// key derivation ("scrypt:<N>:<r>:<p>:<base64Salt>:<base64Hash>") so a
// compromised save file cannot trivially reveal plaintext. node:crypto is
// built in — no extra deps.
//
// Account shape:
//   { username, created, lastLogin, hash, accessLevel, banned }
// accessLevel values, in ascending privilege order (ServUO AccessLevel):
//   'Player'    — default; no commands beyond chat / movement.
//   'Counselor' — help-queue + [page response, no world-mutating commands.
//   'Seer'      — spawn / move / read-only inspections, no destroy / ban.
//   'GM'        — full mutation, [del / [tele / [kill / [add etc.
//   'Admin'     — GM + persistence reload + account management.

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { normalizeAccountCharacters } from './account-characters.js';
import { isLabStaffLogin, isReservedLabLogin } from './lab-identities.js';
import {
  getSchemaValueSync,
  loadAccountsSync,
  replaceAccountsSync,
  setSchemaValueSync,
  worldDatabasePath,
} from '../world/sqlite-store.js';

const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const KEY_LEN = 32;

/** @returns {string}  scrypt password hash encoding */
export function hashPassword(plaintext) {
  const salt = crypto.randomBytes(16);
  const key = crypto.scryptSync(plaintext, salt, KEY_LEN, { N: SCRYPT_N, r: SCRYPT_R, p: SCRYPT_P });
  return `scrypt:${SCRYPT_N}:${SCRYPT_R}:${SCRYPT_P}:${salt.toString('base64')}:${key.toString('base64')}`;
}

/** @returns {boolean} */
export function verifyPassword(plaintext, stored) {
  if (typeof stored !== 'string') return false;
  const parts = stored.split(':');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const N = Number(parts[1]);
  const r = Number(parts[2]);
  const p = Number(parts[3]);
  // Accept only the hash format this server writes. Corrupt/imported values
  // must neither choose unbounded scrypt work nor authenticate with an empty
  // derived key (two zero-length buffers compare equal).
  if (N !== SCRYPT_N || r !== SCRYPT_R || p !== SCRYPT_P) return false;
  const salt = Buffer.from(parts[4], 'base64');
  const expected = Buffer.from(parts[5], 'base64');
  if (salt.length !== 16 || expected.length !== KEY_LEN) return false;
  try {
    const actual = crypto.scryptSync(plaintext, salt, KEY_LEN, { N, r, p });
    return crypto.timingSafeEqual(expected, actual);
  } catch { return false; }
}

/**
 * @typedef {Object} Account
 * @property {string} username
 * @property {string} hash         scrypt-encoded
 * @property {string} created
 * @property {string} [lastLogin]
 * @property {'Player'|'Counselor'|'Seer'|'GM'|'Admin'} accessLevel
 * @property {boolean} banned
 * @property {number} [mobileSerial]  compatibility alias for the last selected avatar.
 * @property {number} [lastCharacterSlot] stable last-selected slot index.
 * @property {Array<null|{name?:string,mobileSerial:number,created?:string}>} [characters]
 *                                    durable roster; holes and slots hidden by
 *                                    a reduced shard limit remain preserved.
 */

export class AccountDB {
  /** @param {string} saveDir */
  constructor(saveDir) {
    this.saveDir = saveDir;
    this.file = worldDatabasePath(saveDir);
    this.legacyFile = path.join(saveDir, 'accounts.json');
    /** @type {Map<string, Account>} */
    this.accounts = new Map();
  }

  load() {
    let list = loadAccountsSync(this.saveDir);
    const importPending = getSchemaValueSync(this.saveDir, 'legacy_accounts_imported') !== '1';
    if (list.length === 0 && importPending && fs.existsSync(this.legacyFile)) {
      const raw = fs.readFileSync(this.legacyFile, 'utf8');
      list = JSON.parse(raw);
      if (!Array.isArray(list)) throw new Error('legacy accounts.json must contain an array');
    }
    let rosterChanged = false;
    for (const a of list) {
      const rosterBefore = JSON.stringify([a.characterRosterVersion, a.characters]);
      normalizeAccountCharacters(a);
      rosterChanged ||= JSON.stringify([a.characterRosterVersion, a.characters]) !== rosterBefore;
      // Rehydrate Sets that we serialized as arrays in saveSync().
      // Existing fields (achievements/titles/recipes/cleanupRedeemed)
      // round-trip through JSON as arrays — turn them back into Sets
      // so callers get the canonical type.
      if (a.achievements?.unlocked && Array.isArray(a.achievements.unlocked)) {
        a.achievements.unlocked = new Set(a.achievements.unlocked);
      }
      if (a.titles?.unlocked && Array.isArray(a.titles.unlocked)) {
        a.titles.unlocked = new Set(a.titles.unlocked);
      }
      if (a.recipes && Array.isArray(a.recipes)) {
        a.recipes = new Set(a.recipes);
      }
      if (a.craftFavorites && Array.isArray(a.craftFavorites)) {
        a.craftFavorites = new Set(a.craftFavorites.map((id) => Number(id) | 0));
      }
      if (Array.isArray(a.craftHistory)) a.craftHistory = a.craftHistory.slice(0, 50);
      this.accounts.set(a.username.toLowerCase(), a);
    }
    if (importPending) {
      if (list.length > 0) replaceAccountsSync(this.saveDir, this.accounts.values());
      setSchemaValueSync(this.saveDir, 'legacy_accounts_imported', '1');
    }
    if (rosterChanged && !(importPending && list.length > 0)) this.saveSync();
  }

  saveSync() {
    replaceAccountsSync(this.saveDir, this.accounts.values());
  }

  /** Create the first durable shard administrator from deployment secrets.
   * No built-in password is ever generated or logged. Without an explicit
   * game-account secret the first-game-login rule remains the development
   * path. Local dev may explicitly opt into the old admin UI password
   * fallback; network-exposed shards must never use it for game login. */
  ensureBootstrapAdmin({
    username = process.env.UO_ADMIN_USER ?? 'admin',
    allowLocalAdminFallback = false,
    password = process.env.UO_BOOTSTRAP_ADMIN_PASSWORD
      ?? (allowLocalAdminFallback ? process.env.UO_ADMIN_PASS : '')
      ?? '',
  } = {}) {
    if (this.accounts.size > 0 || !password) return null;
    return this.createAccount(String(username).trim() || 'admin', String(password), 'Admin');
  }

  /**
   * Authenticate a username/password pair, auto-creating the account if
   * `autoCreate` is true and the username is new (dev convenience).
   *
   * @param {string} username
   * @param {string} password
   * @param {{ autoCreate?: boolean }} [opts]
   * @returns {{ ok: true, account: Account } | { ok: false, reason: string }}
   */
  authenticate(username, password, opts = {}) {
    if (!username || username.length > 30) return { ok: false, reason: 'invalid username' };
    const key = username.toLowerCase();
    let acc = this.accounts.get(key);
    if (!acc) {
      // Entering GM Land credentials on a dev shard must never register a
      // local account, especially when the first login would become Admin.
      if (!opts.autoCreate || isReservedLabLogin(key)) return { ok: false, reason: 'no such account' };
      // First ever user becomes Admin. Beyond that, any username listed in
      // the UO_ADMINS env var (comma-separated) also auto-promotes — handy
      // for solo dev shards where the operator keeps re-creating the same
      // "admin" login but the literal first-ever account was a one-off test.
      const envAdmins = String(process.env.UO_ADMINS ?? 'admin')
        .split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
      const isFirst = this.accounts.size === 0;
      const isPromoted = envAdmins.includes(key);
      acc = {
        username,
        hash: hashPassword(password),
        created: new Date().toISOString(),
        accessLevel: (isFirst || isPromoted) ? 'Admin' : 'Player',
        banned: false,
        characters: [],
        characterRosterVersion: 1,
        characterRosterReconciled: true,
      };
      this.accounts.set(key, acc);
      this.saveSync();
    } else {
      if (acc.banned) return { ok: false, reason: 'banned' };
      // Delegated staff must redeem a ticket via the GM Land login handler.
      if (process.env.UO_LAB_CHILD === '1' && isLabStaffLogin(key)) return { ok: false, reason: 'bad password' };
      if (!verifyPassword(password, acc.hash)) return { ok: false, reason: 'bad password' };
      // Idempotent re-promote: existing accounts created BEFORE the
      // auto-promote rule (or after the UO_ADMINS env was widened)
      // would stay on accessLevel='Player' forever otherwise. User
      // report 2026-05-17: logged in as "admin", saw the Player badge
      // in the Commands panel + an empty command catalogue because the
      // The negotiated command-catalogue push filters by ACCESS_ORDER. Re-evaluating the
      // env list at every login keeps the listed names in lock-step
      // with their intended privilege.
      const envAdminsRecheck = String(process.env.UO_ADMINS ?? (opts.autoCreate ? 'admin' : ''))
        .split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
      if (envAdminsRecheck.includes(key)
          && acc.accessLevel !== 'Admin'
          && acc.accessLevel !== 'Administrator') {
        acc.accessLevel = 'Admin';
        this.saveSync();
      }
    }
    acc.lastLogin = new Date().toISOString();
    return { ok: true, account: acc };
  }

  /** Recheck the UO_ADMINS env list and re-promote `username` to Admin
   *  if listed. Idempotent — already-Admin accounts are unchanged.
   *  Returns the resulting account or null. Callable from any code
   *  path that mutates a session's account state and wants to defend
   *  against accidental demotion (e.g. command-catalogue push,
   *  command dispatch). User report 2026-05-18: after `[createworld`
   *  the Commands panel showed "Player" + empty list, suggesting
   *  state.account.accessLevel had drifted; this recheck restores it. */
  recheckPromotion(username) {
    if (!username) return null;
    const key = String(username).toLowerCase();
    const acc = this.accounts.get(key);
    if (!acc) return null;
    const envAdmins = String(process.env.UO_ADMINS ?? '')
      .split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
    if (envAdmins.includes(key)
        && acc.accessLevel !== 'Admin'
        && acc.accessLevel !== 'Administrator') {
      acc.accessLevel = 'Admin';
      try { this.saveSync(); } catch { /* advisory */ }
    }
    return acc;
  }

  /** Create a fresh account; throws if the username already exists. */
  createAccount(username, password, accessLevel = 'Player') {
    const key = username.toLowerCase();
    if (this.accounts.has(key)) throw new Error(`account exists: ${username}`);
    /** @type {Account} */
    const acc = {
      username,
      hash: hashPassword(password),
      created: new Date().toISOString(),
      accessLevel,
      banned: false,
      characters: [],
      characterRosterVersion: 1,
      characterRosterReconciled: true,
    };
    this.accounts.set(key, acc);
    this.saveSync();
    return acc;
  }
}
