import { describe, expect, it, vi } from 'vitest';
import { PacketWriter } from '@uo/protocol';
import { AuthKeyRegistry } from '../src/net/auth.js';
import { buildHandlers } from '../src/net/handlers.js';
import { Stage } from '../src/net/net-state.js';

function loginSeed(version) {
  const writer = new PacketWriter(21);
  writer.writeU8(0xEF);
  writer.writeU32(0x12345678);
  for (const part of version) writer.writeU32(part);
  return writer.bytes();
}

function gameLogin(authKey, user = 'alice') {
  const writer = new PacketWriter(65);
  writer.writeU8(0x91);
  writer.writeU32(authKey);
  writer.writeAsciiFixed(user, 30);
  writer.writeAsciiFixed('', 30);
  return writer.bytes();
}

describe('classic native login relay', () => {
  it.each(['tcp', 'websocket'])('advertises the matching %s listener', (transportKind) => {
    const state = { stage: Stage.AwaitServerPick, transportKind, accountName: 'alice', send: vi.fn(),
      ctx: { authKeys: new AuthKeyRegistry(), config: {
        port: 2593, tcpPort: 2594, advertisedAddress: '127.0.0.1',
      } } };
    buildHandlers()[0xA0](state, Uint8Array.of(0xA0, 0, 0));
    const relay = Buffer.from(state.send.mock.calls[0][0]);
    expect(relay[0]).toBe(0x8C);
    expect(relay.readUInt16BE(5)).toBe(transportKind === 'tcp' ? 2594 : 2593);
  });

  it.each([
    [[6, 0, 1, 6], 14, 3, 63],
    [[6, 0, 14, 2], 15, 5, 63],
    [[7, 0, 12, 0], 15, 5, 63],
    [[7, 0, 13, 0], 15, 5, 89],
  ])('retains version %s across a fresh TCP game socket', (version, dropSize, featureSize, citySize) => {
    const handlers = buildHandlers();
    const authKeys = new AuthKeyRegistry();
    const login = { stage: Stage.LoginSeed };
    handlers[0xEF](login, loginSeed(version));
    expect(login.dropReqSize).toBe(dropSize);
    expect(login.clientVersionString).toBe(version.join('.'));
    const key = authKeys.issue('alice', login);
    const account = { username: 'alice', banned: false };
    const fresh = { stage: Stage.LoginSeed, transportKind: 'tcp', send: vi.fn(), close: vi.fn(),
      ctx: { authKeys, accounts: { accounts: new Map([['alice', account]]) } } };
    handlers[0x91](fresh, gameLogin(key));
    expect(fresh.close).not.toHaveBeenCalled();
    expect(fresh.stage).toBe(Stage.CharList);
    expect(fresh.dropReqSize).toBe(dropSize);
    expect(fresh.clientVersion).toEqual(login.clientVersion);
    expect(fresh.send.mock.calls[0][0].length).toBe(featureSize);
    const list = fresh.send.mock.calls[1][0];
    expect(list.length).toBe(1 + 2 + 1 + 5 * 60 + 1 + 9 * citySize + 4 + (citySize === 89 ? 2 : 0));
    expect(authKeys.consume(key)).toBeNull();
  });

  it('keeps expired relay metadata one-use and rejects a replay', () => {
    const registry = new AuthKeyRegistry(-1);
    const key = registry.issue('alice', { clientVersion: { major: 7 } });
    expect(registry.consumeSession(key)).toBeNull();
    expect(registry.byKey.has(key)).toBe(false);
  });

  it('rechecks a same-socket account ban after issuing a relay key', () => {
    const authKeys = new AuthKeyRegistry();
    const key = authKeys.issue('alice');
    const state = { stage: Stage.GameLogin, accountName: 'alice', account: { banned: true },
      ctx: { authKeys }, send: vi.fn(), close: vi.fn() };
    buildHandlers()[0x91](state, gameLogin(key));
    expect(state.close).toHaveBeenCalledOnce();
    expect(state.send.mock.calls[0][0][0]).toBe(0x82);
  });
});
