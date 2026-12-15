import { randomBytes } from 'node:crypto';
import { isLabStaffLogin } from '../net/lab-identities.js';

const lifetime = 90_000;

// Only the supervisor can issue a grant via private IPC. Never trust a role
// or account identifier sent by a browser, a script command or a UO packet.
export function createStaffAccess({ accounts, connections }) {
  const grants = new Map();
  const codes = new Map();
  function valid(id, login) {
    const grant = grants.get(id);
    if (!grant || (login && grant.login !== login.toLowerCase())) return false;
    const account = accounts.accounts.get(grant.login);
    return !!account && !account.banned && grant.created === account.created;
  }
  function revoke(id) {
    if (!grants.delete(id)) return;
    for (const [key, entry] of codes) if (entry.id === id) codes.delete(key);
    for (const state of connections) if (state.labGrant === id) state.close();
  }
  function code(id, purpose) {
    const now = Date.now();
    for (const [key, entry] of codes) if (entry.expiresAt <= now) codes.delete(key);
    if (codes.size >= 512) throw Error('Too many pending GM Land logins. Try again shortly.');
    const key = randomBytes(18).toString('base64url');
    const expiresAt = now + lifetime;
    codes.set(key, { id, purpose, expiresAt });
    return { key, expiresAt };
  }
  function consume(key, purposes) {
    const entry = codes.get(key);
    if (!entry || !purposes.includes(entry.purpose)) return null;
    codes.delete(key);
    if (entry.expiresAt <= Date.now() || !valid(entry.id)) return null;
    return { ...grants.get(entry.id), target: entry.purpose };
  }
  function gamePass({ id, login }) {
    const { key, expiresAt } = code(id, 'uo');
    return { username: login, password: key, expiresAt };
  }
  function issue({ id, login, role, target, freshUntil, ws, displayName }) {
    if (!id || !isLabStaffLogin(login) || !['GM', 'Admin'].includes(role)
        || !['panel', 'game', 'classic'].includes(target)) throw Error('Invalid GM Land access.');
    let account = accounts.accounts.get(login);
    if (!account) {
      // The UO login path for staff accepts only a one-use code.
      account = accounts.createAccount(login, randomBytes(32).toString('hex'), role);
    }
    if (account.banned) throw Error('GM Land access suspended.');
    const grant = { id, login, created: account.created, role, freshUntil, ws, displayName };
    grants.set(id, grant);
    if (target === 'classic') return gamePass(grant);
    return { ticket: code(id, target).key };
  }
  function exchange(ticket) {
    const grant = consume(ticket, ['game', 'panel']);
    if (!grant) return null;
    return { ...grant, game: grant.target === 'game' ? gamePass(grant) : null };
  }
  function authenticate(user, password) {
    if (!isLabStaffLogin(user)) return null;
    const grant = consume(password, ['uo']);
    if (!grant || grant.login !== user.toLowerCase()) return { ok: false, reason: 'bad password' };
    const account = accounts.accounts.get(grant.login);
    const selected = account.labPlayRole;
    const role = ['Player', 'GM'].includes(selected) ? selected : grant.role;
    account.accessLevel = role;
    account.lastLogin = new Date().toISOString();
    return { ok: true, account, labGrant: grant.id };
  }
  function confirm(id, freshUntil) {
    if (valid(id) && Number.isFinite(freshUntil)) grants.get(id).freshUntil = freshUntil;
  }
  return { issue, exchange, authenticate, valid, revoke, confirm, freshUntil: (id) => grants.get(id)?.freshUntil };
}
