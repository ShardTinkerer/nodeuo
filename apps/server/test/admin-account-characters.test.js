import { describe, expect, it, vi } from 'vitest';
import { resolveAdminCharacters } from '../src/admin/admin-characters.js';
import { registerEntityRoutes } from '../src/admin/entity-routes.js';
import { deleteAccountCharacter } from '../src/net/character-deletion.js';
import { startAdminServer } from '../src/admin/admin-server.js';

function fixture() {
  const account = { username: 'alice', characters: [], characterRosterVersion: 1, characterRosterReconciled: true };
  const accounts = { accounts: new Map([['alice', account]]), saveSync: vi.fn() };
  const world = { mobiles: new Map(), items: new Map() };
  const routes = [];
  const adminCharacters = (name, slot) => resolveAdminCharacters({ world, accounts }, name, slot);
  registerEntityRoutes(routes, { accounts, world, adminCharacters, sharedCtx: { config: { characterSlots: 2 } } });
  const route = (method, path) => routes.find((candidate) => candidate.method === method && candidate.path === path);
  const remove = () => route('DELETE', '/api/accounts/:name').run({ params: { name: 'alice' }, session: { account: 'admin' } });
  return { account, accounts, world, adminCharacters, route, remove };
}

function avatar(f, slot, name = 'Avery') {
  const mobile = { serial: slot + 1, name, body: 0x190, isPlayer: true, accountName: 'alice' };
  while (f.account.characters.length <= slot) f.account.characters.push(null);
  f.account.characters[slot] = { mobileSerial: mobile.serial, name: 'Outdated name' };
  f.world.mobiles.set(mobile.serial, mobile);
  return mobile;
}

describe('admin account character surfaces', () => {
  it('reports actual owned characters and the creation limit to an authenticated admin session', async () => {
    const f = fixture();
    f.account.accessLevel = 'Admin';
    avatar(f, 0, 'Elena'); avatar(f, 6, 'Morgan');
    f.accounts.authenticate = () => ({ ok: true, account: f.account });
    const server = startAdminServer({ port: 0, host: '127.0.0.1', accounts: f.accounts,
      sharedCtx: { world: f.world, config: { characterSlots: 2 } }, scriptsDir: process.cwd(), saveDir: process.cwd() });
    try {
      if (!server.listening) await new Promise((resolve) => server.once('listening', resolve));
      const base = `http://127.0.0.1:${server.address().port}`;
      const login = await fetch(`${base}/api/auth/login`, { method: 'POST',
        headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'alice', password: 'secret' }) });
      expect(login.status).toBe(200);
      const cookie = login.headers.get('set-cookie').split(';')[0];
      const response = await fetch(`${base}/api/auth/me`, { headers: { cookie } });
      expect(await response.json()).toMatchObject({ characterSlots: 2,
        characters: [{ slot: 0, name: 'Elena' }, { slot: 6, name: 'Morgan' }] });
    } finally { await new Promise((resolve) => server.close(resolve)); }
  });

  it('retains sparse slot IDs, authoritative names and hidden characters after reducing the creation limit', () => {
    const f = fixture();
    avatar(f, 0);
    const high = avatar(f, 6, 'Elena');
    high.client = { _closed: false };
    expect(f.adminCharacters('alice').map(({ slot, name }) => [slot, name])).toEqual([[6, 'Elena'], [0, 'Avery']]);
    expect(f.adminCharacters('alice', 6)).toHaveLength(1);
    expect(f.adminCharacters('alice', 5)).toEqual([]);
    expect(f.adminCharacters('alice', -1)).toEqual([]);
    const list = f.route('GET', '/api/accounts').run();
    expect(list.accounts[0]).toMatchObject({ characters: 2, characterSlots: 2 });
    const details = f.route('GET', '/api/accounts/:name').run({ params: { name: 'alice' } });
    expect(details.characters[1]).toBeNull();
    expect(details.characters[6]).toMatchObject({ slot: 6, name: 'Elena', live: { name: 'Elena' } });
  });

  it('never resolves a foreign account avatar from a corrupted serial binding', () => {
    const f = fixture();
    const foreign = avatar(f, 0);
    foreign.accountName = 'other';
    expect(f.adminCharacters('alice')).toEqual([]);
    const details = f.route('GET', '/api/accounts/:name').run({ params: { name: 'alice' } });
    expect(details.characters[0]?.live ?? null).toBeNull();
  });

  it.each([0, 6])('refuses to orphan an occupied character in slot %i', (slot) => {
    const f = fixture();
    avatar(f, slot);
    expect(f.remove()).toMatchObject({ conflict: true, error: expect.stringMatching(/Delete or transfer/) });
    expect(f.accounts.accounts.has('alice')).toBe(true);
  });

  it('migrates and protects a legacy primary character before account deletion', () => {
    const f = fixture();
    delete f.account.characterRosterVersion;
    f.account.mobileSerial = 50;
    f.world.mobiles.set(50, { serial: 50, body: 0x190, name: 'Legacy' });
    expect(f.remove()).toMatchObject({ conflict: true });
    expect(f.account.characters[0]).toMatchObject({ mobileSerial: 50 });
    expect(f.accounts.accounts.has('alice')).toBe(true);
  });

  it('protects owned world characters even when a reconciled account row lost its binding', () => {
    const f = fixture();
    f.world.mobiles.set(50, { serial: 50, isPlayer: true, accountName: 'alice', name: 'Orphan' });
    expect(f.remove()).toMatchObject({ conflict: true });
    expect(f.accounts.accounts.has('alice')).toBe(true);
  });

  it('rejects account deletion while a character operation is in flight', async () => {
    const f = fixture();
    let finish;
    f.world.mutationJournal = { runExclusive: () => new Promise((resolve) => { finish = resolve; }) };
    const pending = deleteAccountCharacter({ account: f.account, accountName: 'alice', ctx: { world: f.world, accounts: f.accounts } }, 0);
    expect(f.remove()).toMatchObject({ conflict: true, error: expect.stringMatching(/in progress/) });
    expect(f.accounts.accounts.has('alice')).toBe(true);
    finish({ ok: false });
    await pending;
    expect(f.remove()).toEqual({ ok: true });
  });

  it('deletes an empty account and restores its registry entry if saving fails', () => {
    const f = fixture();
    f.accounts.saveSync.mockImplementationOnce(() => { throw new Error('disk full'); });
    expect(f.remove).toThrow('disk full');
    expect(f.accounts.accounts.get('alice')).toBe(f.account);
    expect(f.remove()).toEqual({ ok: true });
    expect(f.accounts.accounts.has('alice')).toBe(false);
  });
});
