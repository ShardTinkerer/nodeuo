import { afterEach, describe, expect, it, vi } from 'vitest';
import { AccountDB } from '../src/net/accounts.js';
import { isReservedLabLogin } from '../src/net/lab-identities.js';

const staff = 'staff_0123456789abcdef0123';
const labNames = ['architect', 'tester12ab34cd', 'lab_a-b_1', staff];

function memoryAccounts(lab = false) {
  vi.stubEnv('UO_LAB_CHILD', lab ? '1' : '0');
  vi.stubEnv('UO_ADMINS', '');
  const db = new AccountDB('unused');
  db.saveSync = vi.fn();
  return db;
}

describe('GM Land account isolation', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('cannot bootstrap a development shard by entering a GM Land login', () => {
    const db = memoryAccounts();
    vi.stubEnv('UO_ADMINS', labNames.join(','));
    for (const name of labNames) {
      expect(db.authenticate(name.toUpperCase(), 'secret', { autoCreate: true }))
        .toEqual({ ok: false, reason: 'no such account' });
    }
    expect(db.accounts.size).toBe(0);
    expect(db.saveSync).not.toHaveBeenCalled();
    expect(db.authenticate('labyrinth', 'secret', { autoCreate: true }))
      .toMatchObject({ ok: true, account: { accessLevel: 'Admin' } });
  });

  it('reserves only the precise GM Land namespaces', () => {
    expect(isReservedLabLogin('LAB_X')).toBe(true);
    expect(isReservedLabLogin('lab_' + 'a'.repeat(24))).toBe(true);
    for (const name of ['lab_', 'lab_' + 'a'.repeat(25), 'tester1234567z', staff + 'f', 'architect2']) {
      expect(isReservedLabLogin(name)).toBe(false);
    }
  });

  it('preserves explicitly provisioned main shard accounts with matching names', () => {
    const db = memoryAccounts();
    for (const name of labNames) {
      const account = db.createAccount(name, 'local');
      expect(db.authenticate(name, 'foreign', { autoCreate: true }).ok).toBe(false);
      expect(db.authenticate(name.toUpperCase(), 'local', { autoCreate: true }))
        .toEqual({ ok: true, account });
    }
  });

  it('accepts local GM Land logins but never a password for delegated staff', () => {
    const db = memoryAccounts(true);
    for (const name of ['architect', 'tester12ab34cd', 'lab_a-b_1']) {
      const account = db.createAccount(name, 'local');
      expect(db.authenticate(name, 'local')).toEqual({ ok: true, account });
    }
    const delegated = db.createAccount(staff, 'local', 'GM');
    vi.stubEnv('UO_ADMINS', staff);
    for (const autoCreate of [false, true]) {
      expect(db.authenticate(staff.toUpperCase(), 'local', { autoCreate }).ok).toBe(false);
    }
    expect(delegated.lastLogin).toBeUndefined();
    expect(delegated.accessLevel).toBe('GM');
  });
});
