import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PlayerMail } from '../src/systems/player-mail.js';
import registerMail from '../../scripts/src/commands/mail.js';

let temporary = null;
afterEach(() => {
  if (temporary && path.resolve(temporary).startsWith(path.resolve(os.tmpdir()) + path.sep)
      && path.basename(temporary).startsWith('nodeuo-mail-')) {
    fs.rmSync(temporary, { recursive: true, force: true });
  }
  temporary = null;
});

function setup(now = () => 1_000_000) {
  temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'nodeuo-mail-'));
  const accounts = { accounts: new Map([['alice', {}], ['bob', {}]]) };
  return { mail: new PlayerMail(temporary, accounts, { now }), accounts };
}

describe('player mail standard client path', () => {
  it('delivers offline, survives reload, and restricts read/delete to recipient', () => {
    const { mail, accounts } = setup();
    const sent = mail.send({ from: 'Alice', to: 'BoB', body: 'Meet at the bank.' });
    expect(sent.ok).toBe(true);
    expect(mail.unreadCount('bob')).toBe(1);
    const reloaded = new PlayerMail(temporary, accounts, { now: () => 1_000_001 });
    expect(reloaded.list('bob')).toHaveLength(1);
    expect(reloaded.read('alice', sent.message.id).ok).toBe(false);
    expect(reloaded.remove('alice', sent.message.id).ok).toBe(false);
    expect(reloaded.read('bob', sent.message.id).message.body).toBe('Meet at the bank.');
    expect(reloaded.unreadCount('bob')).toBe(0);
    expect(new PlayerMail(temporary, accounts).list('bob')[0].readAt).toBe(1_000_001);
    expect(reloaded.remove('bob', sent.message.id).ok).toBe(true);
    expect(new PlayerMail(temporary, accounts).list('bob')).toHaveLength(0);
  });

  it('rejects unknown accounts, bad body, rate limit, and full inbox', () => {
    let clock = 1_000_000;
    const { mail } = setup(() => clock);
    expect(mail.send({ from: 'alice', to: 'missing', body: 'Hello' }).ok).toBe(false);
    expect(mail.send({ from: 'alice', to: 'bob', body: 'x' }).ok).toBe(false);
    expect(mail.send({ from: 'alice', to: 'bob', body: 'Hello' }).ok).toBe(true);
    expect(mail.send({ from: 'alice', to: 'bob', body: 'Again' }).error).toMatch(/wait/);
    for (let i = 1; i < 100; i++) {
      clock += 10_000;
      expect(mail.send({ from: 'alice', to: 'bob', body: `Message ${i}` }).ok).toBe(true);
    }
    clock += 10_000;
    expect(mail.send({ from: 'alice', to: 'bob', body: 'Overflow' }).error).toMatch(/full/);
  });

  it('accepts speech commands and opens a standard gump for any UO client', () => {
    const { mail } = setup();
    let command;
    const notices = [];
    const gumps = [];
    const api = {
      ctx: { playerMail: mail, connections: new Set() },
      commands: { register: (value) => { command = value; }, unregister: vi.fn() },
      gumps: { send: (_state, spec, callback) => { gumps.push({ spec, callback }); } },
    };
    registerMail(api);
    const state = { accountName: 'alice', sendSystemMessage: (line) => notices.push(line) };
    expect(command.access).toBe('Player');
    command.run({ state }, ['send', 'bob', 'Hello', 'there']);
    expect(notices.at(-1)).toMatch(/Mail sent/);
    state.accountName = 'bob';
    command.run({ state }, []);
    expect(gumps.at(-1).spec.layout).toContain('button');
    gumps.at(-1).callback({ buttonId: 100 });
    expect(gumps.at(-1).spec.texts.join(' ')).toContain('Hello there');
    expect(mail.unreadCount('bob')).toBe(0);
  });
});
