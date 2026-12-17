import { describe, expect, it } from 'vitest';
import { playServerAck, serverList } from '@uo/protocol';
import { LoginRelayReader, RelayGrants } from '../src/login-relay.js';

describe('bridge relay grants', () => {
  it('reserves one claim per handoff and expires after 30 seconds', () => {
    const grants = new RelayGrants();
    grants.issue('one', 0);
    grants.issue('two', 0);
    expect(grants.take('one', 29_999)).toBe(true);
    expect(grants.take('one', 29_999)).toBe(false);
    expect(grants.take('two', 30_000)).toBe(false);
  });

  it('retains the most recent 1024 handoffs including renewals', () => {
    const grants = new RelayGrants();
    for (let i = 0; i < 1024; i++) grants.issue(String(i), i);
    grants.issue('0', 1024);
    grants.issue('new', 1025);
    expect(grants.take('1', 1026)).toBe(false);
    expect(grants.take('0', 1026)).toBe(true);
    expect(grants.take('new', 1026)).toBe(true);
  });
});

describe('bridge login stream boundaries', () => {
  const relay = Buffer.from(playServerAck('192.0.2.9', 2594, 0x12345678));
  const list = Buffer.from(serverList([{ name: 'Shard', address: '127.0.0.1' }]));
  // A read beginning in a server-list payload is not a new packet.
  list.set(playServerAck('192.0.2.1', 2595, 0x11111111), 12);
  const stream = Buffer.concat([list, Buffer.from([0x73, 0x8c]), relay]);

  it('recognizes exactly one handoff with the list, ping and relay split at any byte', () => {
    for (let split = 0; split < stream.length; split++) {
      const reader = new LoginRelayReader();
      expect(reader.push(stream.subarray(0, split))).toBeNull();
      expect(reader.push(stream.subarray(split))).toEqual(relay);
      expect(reader.push(relay)).toBeNull();
    }
    const reader = new LoginRelayReader();
    const seen = [...stream].map((byte) => reader.push(Buffer.of(byte))).filter(Boolean);
    expect(seen).toEqual([relay]);
  });

  it('does not infer an endpoint from an unknown packet or invalid length', () => {
    for (const prefix of [[0x01], [0xA8, 0, 2]]) {
      const reader = new LoginRelayReader();
      expect(reader.push(Buffer.from(prefix))).toBeNull();
      expect(reader.push(relay)).toBeNull();
    }
  });
});
