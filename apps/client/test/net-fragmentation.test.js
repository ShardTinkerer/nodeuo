import { afterEach, describe, expect, it, vi } from 'vitest';
import { characterList, huffmanCompress } from '@uo/protocol';
import { NetClient } from '../src/net/net-client.js';

const clients = [];
const makeClient = (compressed = false) => {
  const client = new NetClient();
  client.setServerHuffman(compressed);
  clients.push(client);
  return client;
};
afterEach(() => { clients.splice(0).forEach((client) => client.close()); vi.restoreAllMocks(); });

describe('classic UO fragmented transport', () => {
  it('dispatches intact packets before compacting a trailing fragment', () => {
    const client = makeClient();
    const received = [];
    client.on(0x73, (packet) => received.push([...packet]));
    client.on(0x2e, (packet) => received.push([...packet]));
    const equipped = new Uint8Array([0x2e, 0x40, 0, 0, 1, 0x15, 0x17, 0, 5, 0, 0, 0, 2, 0, 0]);
    client._onMessage(new Uint8Array([0x73, 0x7f, ...equipped.subarray(0, 5)]));
    expect(received).toEqual([[0x73, 0x7f]]);
    client._onMessage(equipped.subarray(5));
    expect(received).toEqual([[0x73, 0x7f], [...equipped]]);
    expect(client._rxLen).toBe(0);
    expect(client.frameDiagnostics.warnings).toBe(0);
  });

  it('keeps raw continuation bytes out of Huffman mode detection', () => {
    const client = makeClient();
    const received = [];
    const packet = new Uint8Array([0x2e, 0x40, 0, 0, 1, 0x15, 0x17, 0, 5, 0, 0, 0, 2, 0, 0]);
    client.on(0x2e, (bytes) => received.push([...bytes]));
    for (const byte of packet) client._onMessage(new Uint8Array([byte]));
    expect(received).toEqual([[...packet]]);
    expect(client.serverHuffman).toBe(false);
  });

  it('decodes compressed symbols across every possible byte split', () => {
    const packet = new Uint8Array([0x2e, 0x40, 0, 0, 1, 0x15, 0x17, 0, 5, 0, 0, 0, 2, 0, 0]);
    const packed = huffmanCompress(packet);
    for (let split = 1; split < packed.length; split++) {
      const client = makeClient(true);
      const received = [];
      client.on(0x2e, (bytes) => received.push([...bytes]));
      client._onMessage(packed.subarray(0, split));
      client._onMessage(packed.subarray(split));
      expect(received, `split at byte ${split}`).toEqual([[...packet]]);
      expect(client.frameDiagnostics.warnings).toBe(0);
    }
  });

  it('accepts byte-sized fragments and concatenated compressed packets', () => {
    const client = makeClient(true);
    const a = new Uint8Array([0x73, 7]);
    const b = new Uint8Array([0x73, 8]);
    const received = [];
    client.on(0x73, (bytes) => received.push([...bytes]));
    for (const byte of [...huffmanCompress(a), ...huffmanCompress(b)]) client._onMessage(new Uint8Array([byte]));
    expect(received).toEqual([[...a], [...b]]);
  });

  it('reprobes compression only at the game-login boundary', () => {
    const client = makeClient();
    client._onMessage(new Uint8Array([0x73, 1]));
    client.ws = { readyState: 1, bufferedAmount: 0, send: vi.fn(), close: vi.fn() };
    const savedWebSocket = globalThis.WebSocket;
    globalThis.WebSocket = { OPEN: 1 };
    try {
      client.send(new Uint8Array([0x91]));
      expect(client._huffmanProbed).toBe(false);
      const received = [];
      const confirm = new Uint8Array(37); confirm[0] = 0x1b;
      client.on(0x1b, (bytes) => received.push([...bytes]));
      client._onMessage(huffmanCompress(confirm));
      expect(received).toEqual([[...confirm]]);
      expect(client.serverHuffman).toBe(true);
      client.close();
    } finally { globalThis.WebSocket = savedWebSocket; }
  });

  it('does not compact or dispatch stale packets after a handler resets the session', () => {
    const client = makeClient();
    const later = vi.fn();
    client.on(0x73, () => client.close());
    client.on(0x55, later);
    client._onMessage(new Uint8Array([0x73, 1, 0x55, 0x2e]));
    expect(later).not.toHaveBeenCalled();
    expect(client._rxLen).toBe(0);
  });

  it.each([false, true])('handles a raw or compressed character list immediately after game login (compressed=%s)', (compressed) => {
    const packet = characterList([], []);
    const encoded = compressed ? huffmanCompress(packet) : packet;
    for (let split = 1; split < encoded.length; split++) {
      const client = makeClient(false);
      client._huffmanProbed = true;
      client.ws = { readyState: 1, bufferedAmount: 0, send: vi.fn(), close: vi.fn() };
      const savedWebSocket = globalThis.WebSocket;
      globalThis.WebSocket = { OPEN: 1 };
      try {
        client.send(new Uint8Array([0x91]));
        const received = [];
        client.on(0xa9, (bytes) => received.push([...bytes]));
        client._onMessage(encoded.subarray(0, split));
        client._onMessage(encoded.subarray(split));
        expect(received, `compressed=${compressed}, split=${split}`).toEqual([[...packet]]);
        expect(client.serverHuffman).toBe(compressed);
        client.close();
      } finally { globalThis.WebSocket = savedWebSocket; }
    }
  });

  it('frames single-byte drop approval without eating the next opcode', () => {
    const client = makeClient(false);
    const received = [];
    client.on(0x29, (bytes) => received.push([...bytes]));
    client.on(0x73, (bytes) => received.push([...bytes]));
    client._onMessage(new Uint8Array([0x29, 0x73, 0x42]));
    expect(received).toEqual([[0x29], [0x73, 0x42]]);
    expect(client._rxLen).toBe(0);
    expect(client.frameDiagnostics.warnings).toBe(0);
  });
});
