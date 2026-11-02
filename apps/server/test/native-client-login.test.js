import net from 'node:net';
import { describe, expect, it } from 'vitest';
import { PacketWriter, UOHuffmanStreamDecoder } from '@uo/protocol';
import { AuthKeyRegistry } from '../src/net/auth.js';
import { buildHandlers } from '../src/net/handlers.js';
import { startTcpListener } from '../src/net/tcp-listener.js';
import { World } from '../src/world/world.js';

async function connect(port, sockets, decode = (bytes) => bytes) {
  const socket = net.connect({ host: '127.0.0.1', port });
  sockets.add(socket);
  let received = Buffer.alloc(0);
  const pending = new Set();
  socket.on('data', (chunk) => {
    received = Buffer.concat([received, Buffer.from(decode(chunk))]);
    for (const notify of [...pending]) notify();
  });
  socket.on('error', () => {});
  await new Promise((resolve, reject) => { socket.once('connect', resolve); socket.once('error', reject); });
  return { socket, receive(minimum) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { pending.delete(check); reject(new Error(`only received ${received.length}/${minimum} TCP bytes`)); }, 2000);
      function check() {
        if (received.length < minimum) return;
        clearTimeout(timer);
        pending.delete(check);
        resolve(received);
      }
      pending.add(check);
      check();
    });
  } };
}

describe('native TCP client interoperability', () => {
  it.each([
    [null, 3, 63, 7, 5],
    [[6, 0, 14, 2], 5, 63, 7, 6],
    [[7, 0, 99, 0], 5, 89, 7, 7],
    [[7, 0, 99, 0], 5, 89, 2, 5],
  ])('completes a fresh-socket relay and compressed character list for version %s', async (version, featuresLength, citySize, characterSlots, wireSlots) => {
    const sockets = new Set();
    const account = { username: 'alice', accessLevel: 'Player', banned: false };
    const config = { shardName: 'Wire Test', port: 2593, tcpPort: 0,
      advertisedAddress: '127.0.0.1', huffmanOutgoing: true, devAutoAccept: false, characterSlots };
    const server = startTcpListener({ host: '127.0.0.1', port: 0, log() {}, sharedCtx: {
      config, world: new World(), authKeys: new AuthKeyRegistry(), handlers: buildHandlers(),
      accounts: { accounts: new Map([['alice', account]]), authenticate: () => ({ ok: true, account }) },
    } });
    try {
      await new Promise((resolve, reject) => { server.once('listening', resolve); server.once('error', reject); });
      config.tcpPort = server.address().port;
      const login = await connect(config.tcpPort, sockets);
      const seed = new PacketWriter(21);
      if (version) {
        seed.writeU8(0xEF); seed.writeU32(0x12345678);
        for (const component of version) seed.writeU32(component);
      } else {
        // 0x80 is an ordinary first seed octet, not the AccountLogin opcode.
        seed.writeU32(0x80345678);
      }
      const credentials = new PacketWriter(62);
      credentials.writeU8(0x80);
      credentials.writeAsciiFixed('alice', 30);
      credentials.writeAsciiFixed('test-password', 30);
      credentials.writeU8(0);
      login.socket.write(Buffer.concat([seed.bytes(), credentials.bytes()]));
      const header = await login.receive(3);
      expect(header[0]).toBe(0xA8);
      const serverListLength = header.readUInt16BE(1);
      await login.receive(serverListLength);
      login.socket.write(Uint8Array.of(0xA0, 0, 0));
      const loginReply = await login.receive(serverListLength + 11);
      const relay = loginReply.subarray(serverListLength);
      expect(relay[0]).toBe(0x8C);
      expect(relay.readUInt16BE(5)).toBe(config.tcpPort);
      const authKey = relay.readUInt32BE(7);
      login.socket.destroy();

      const decoder = new UOHuffmanStreamDecoder();
      const game = await connect(config.tcpPort, sockets, (bytes) => decoder.push(bytes));
      const gameLogin = new PacketWriter(69);
      gameLogin.writeU32(authKey); // bare game seed
      gameLogin.writeU8(0x91); gameLogin.writeU32(authKey);
      gameLogin.writeAsciiFixed('alice', 30); gameLogin.writeAsciiFixed('', 30);
      game.socket.write(gameLogin.bytes());
      const listLength = 1 + 2 + 1 + wireSlots * 60 + 1 + 9 * citySize + 4 + (citySize === 89 ? 2 : 0);
      const gameReply = await game.receive(featuresLength + listLength);
      expect(gameReply[0]).toBe(0xB9);
      expect(gameReply[featuresLength]).toBe(0xA9);
      expect(gameReply[featuresLength + 3]).toBe(wireSlots);
      expect(gameReply.readUInt16BE(featuresLength + 1)).toBe(listLength);
    } finally {
      for (const socket of sockets) socket.destroy();
      await new Promise((resolve) => server.close(resolve));
    }
  });
});
