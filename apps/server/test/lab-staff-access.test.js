import { afterEach, describe, expect, it, vi } from 'vitest';
import { createStaffAccess } from '../src/lab/staff-access.js';
import { AuthKeyRegistry, bindGameRelay } from '../src/net/auth.js';

const login = 'staff_' + '0'.repeat(20);
function fixture() {
  const db = new Map(), connections = new Set();
  const access = createStaffAccess({
    connections,
    accounts: {
      accounts: db,
      createAccount(username, hash, accessLevel) {
        const account = { username, hash, accessLevel, created: new Date().toISOString() };
        db.set(username, account);
        return account;
      },
    },
  });
  const issue = (options = {}) =>
    access.issue({ login, role: 'GM', target: 'game', id: 'main', freshUntil: 1000, ws: 2468, ...options });
  return { db, access, connections, issue };
}
describe('GM Land staff', () => {
  afterEach(() => vi.useRealTimers());
  it('separates browser tickets, game passwords and relay keys', () => {
    const { issue, access } = fixture();
    const { ticket } = issue();
    expect(access.authenticate(login, ticket).ok).toBe(false);
    const result = access.exchange(ticket);
    expect(result).toMatchObject({ login, role: 'GM', freshUntil: 1000, ws: 2468 });
    expect(access.exchange(ticket)).toBeNull();
    const { username, password } = result.game;
    expect(password).toMatch(/^[a-zA-Z0-9_-]{24}$/);
    expect(access.exchange(password)).toBeNull();
    const session = access.authenticate(username, password);
    expect(session).toMatchObject({ ok: true, labGrant: 'main', account: { accessLevel: 'GM' } });
    expect(access.authenticate(username, password).ok).toBe(false);
    const relay = new AuthKeyRegistry();
    const key = relay.issue(username, { labGrant: session.labGrant });
    expect(relay.consumeSession(key).labGrant).toBe('main');
    expect(relay.consumeSession(key)).toBeNull();
    expect(access.authenticate('lab_guest', password)).toBeNull();
    expect(access.exchange(issue({ target: 'panel' }).ticket).game).toBeNull();
  });
  it('keeps test roles separate from staff rank and limits GM logins', () => {
    const { issue, access, db } = fixture();
    const signIn = () => access.authenticate(login, issue({ target: 'classic' }).password);
    expect(signIn().ok).toBe(true);
    db.get(login).labPlayRole = 'Player';
    expect(signIn().account.accessLevel).toBe('Player');
    expect(access.exchange(issue().ticket).role).toBe('GM');
    db.get(login).labPlayRole = 'Admin';
    expect(signIn().account.accessLevel).toBe('GM');
    const { ticket } = issue();
    db.get(login).banned = true;
    expect(access.exchange(ticket)).toBeNull();
    expect(() => issue()).toThrow(/suspended/);
    expect(() => issue({ role: 'Seer' })).toThrow(/Invalid/);
    expect(() => issue({ login: 'architect' })).toThrow(/Invalid/);
  });
  it('rechecks the grant across a classic client reconnect and rejects a revoked relay', () => {
    const { issue, access, db } = fixture();
    const { password } = issue({ target: 'classic' });
    const { labGrant } = access.authenticate(login, password);
    const authKeys = new AuthKeyRegistry();
    const ctx = { authKeys, accounts: { accounts: db }, laboratory: { access } };
    const state = { ctx };
    expect(bindGameRelay(state, authKeys.issue(login, { labGrant }), login.toUpperCase())).toBe(true);
    expect(state.labGrant).toBe(labGrant);
    expect(state.account).toBe(db.get(login));
    const key = authKeys.issue(login, { labGrant });
    access.revoke(labGrant);
    expect(bindGameRelay({ ctx }, key, login)).toBe(false);
    expect(authKeys.consume(key)).toBeNull();
  });
  it('expires both kinds of single-use codes', () => {
    vi.useFakeTimers();
    const { issue, access } = fixture();
    const { ticket } = issue();
    const { password } = issue({ target: 'classic' });
    vi.advanceTimersByTime(90000);
    expect(access.exchange(ticket)).toBeNull();
    expect(access.authenticate(login, password).ok).toBe(false);
  });
  it('revokes outstanding logins, panel sessions and active sockets for only that session', () => {
    const { issue, access, connections } = fixture();
    const close = vi.fn(), other = vi.fn();
    connections.add({ labGrant: 'main', close });
    connections.add({ labGrant: 'second', close: other });
    const { ticket } = issue();
    const { password } = issue({ target: 'classic' });
    const second = issue({ id: 'second' });
    access.revoke('main');
    expect(access.valid('main', login)).toBe(false);
    expect(access.exchange(ticket)).toBeNull();
    expect(access.authenticate(login, password).ok).toBe(false);
    expect(close).toHaveBeenCalledOnce();
    expect(other).not.toHaveBeenCalled();
    expect(access.exchange(second.ticket)).toBeTruthy();
  });
});
