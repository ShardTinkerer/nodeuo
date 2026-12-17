import { spawn, spawnSync } from 'node:child_process';
import net from 'node:net';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { huffmanCompress, playServerAck } from '@uo/protocol';
import { NetClient } from '../../client/src/net/net-client.js';
import { buildAccountLogin, buildChangeSkillLock, buildCreateCharacter, buildGameLogin,
  buildLoginSeed, buildPlayServer, buildSkillsRequest } from '../../client/src/net/outgoing.js';
import { decodeCharacterList, decodeLoginConfirm, decodePlayServerAck, decodeServerList,
  decodeSkills } from '../../client/src/net/incoming.js';
import { buildBridgeRelayUrl } from '../../client/src/net/relay-target.js';
import { AuthKeyRegistry } from '../../server/src/net/auth.js';
import { buildHandlers } from '../../server/src/net/handlers.js';
import { startTcpListener } from '../../server/src/net/tcp-listener.js';
import { World } from '../../server/src/world/world.js';

const bridgeMain = fileURLToPath(new URL('../src/main.js', import.meta.url));
const children = new Set();

function listen(server, port = 0) {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => resolve(server.address().port));
  });
}

async function freePort() {
  const probe = net.createServer();
  const port = await listen(probe);
  await new Promise((resolve) => probe.close(resolve));
  return port;
}

function waitForLine(child, pattern) {
  return new Promise((resolve, reject) => {
    let output = '';
    const timer = setTimeout(() => reject(new Error(`bridge did not start: ${output}`)), 5_000);
    child.once('error', reject);
    child.stdout.on('data', (chunk) => {
      output += chunk;
      if (!pattern.test(output)) return;
      clearTimeout(timer);
      resolve(output);
    });
    child.stderr.on('data', (chunk) => { output += chunk; });
  });
}

function openWebSocket(url, protocols, options = {}) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url, protocols, { perMessageDeflate: false, ...options });
    ws.once('open', () => resolve(ws));
    ws.once('error', reject);
  });
}

afterEach(async () => {
  for (const child of children) {
    if (child.exitCode == null) child.kill('SIGTERM');
  }
  children.clear();
});

describe('browser to classic-UO TCP bridge', () => {
  it('connects the browser NetClient over two real bridge sockets to an isolated TCP world', async () => {
    const host = '127.0.0.1';
    const account = { username: 'bridge', accessLevel: 'Player', banned: false };
    const config = { shardName: 'Bridge Test', advertisedAddress: host,
      huffmanOutgoing: true, devAutoAccept: false, characterSlots: 5 };
    const server = startTcpListener({ host, port: 0, log() {}, sharedCtx: {
      config, world: new World(), authKeys: new AuthKeyRegistry(), handlers: buildHandlers(),
      accounts: { accounts: new Map([['bridge', account]]), authenticate: () => ({ ok: true, account }) },
    } });
    const client = new NetClient();
    const receive = (opcode) => new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`missing opcode 0x${opcode.toString(16)}`)), 4000);
      client.on(opcode, (packet) => { clearTimeout(timer); resolve(packet.slice()); });
    });
    try {
      await new Promise((resolve, reject) => { server.once('listening', resolve); server.once('error', reject); });
      config.tcpPort = server.address().port;
      const target = `${host}:${config.tcpPort}`;
      const bridgePort = await freePort();
      const child = spawn(process.execPath, [bridgeMain], {
        env: { ...process.env, UO_BRIDGE_HOST: host, UO_BRIDGE_PORT: String(bridgePort),
          UO_BRIDGE_WORKERS: '1', UO_BRIDGE_ALLOW: target, UO_BRIDGE_PATH: '/bridge' },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      children.add(child);
      await waitForLine(child, /\[bridge\] ws:\/\//);
      const url = `ws://${host}:${bridgePort}/bridge`;
      await client.connect(`${url}?target=${target}`, { bridge: true });
      const list = receive(0xA8);
      client.send(buildLoginSeed());
      client.send(buildAccountLogin(account.username, 'test'));
      const [shard] = decodeServerList(await list).servers;
      expect(shard.name).toBe(config.shardName);
      const handoff = receive(0x8C);
      client.send(buildPlayServer(shard.index));
      const relay = decodePlayServerAck(await handoff);
      client.close();
      await client.connect(buildBridgeRelayUrl(url, relay, host), { bridge: true });
      const roster = receive(0xA9);
      const login = buildGameLogin(relay.authKey, account.username, 'test');
      client.send(Uint8Array.of(...login.slice(1, 5), ...login));
      expect(decodeCharacterList(await roster).cities).toHaveLength(9);
      const entered = Promise.all([receive(0x1B), receive(0x55)]);
      client.send(buildCreateCharacter({ name: 'Elara' }));
      const { serial } = decodeLoginConfirm((await entered)[0]);
      const skills = receive(0x3A);
      client.send(buildSkillsRequest(serial));
      expect(decodeSkills(await skills).skills).toHaveLength(58);
      const lock = receive(0x3A);
      client.send(buildChangeSkillLock(0, 2));
      expect(decodeSkills(await lock).skills).toMatchObject([{ id: 0, lock: 2 }]);
      expect(client.nodeUOJsonTransport).toBe(false);
      expect(client.frameDiagnostics.warnings).toBe(0);
      const health = await fetch(`http://${host}:${bridgePort}/health`).then((res) => res.json());
      expect(health).toMatchObject({ opened: 2, rejected: 0 });
    } finally {
      client.close();
      await new Promise((resolve) => server.close(resolve));
    }
  }, 15_000);

  it('requires a target allowlist before binding a public interface', () => {
    const child = spawnSync(process.execPath, [bridgeMain], {
      env: { ...process.env, UO_BRIDGE_HOST: '0.0.0.0', UO_BRIDGE_ALLOW: '' },
      encoding: 'utf8', timeout: 5_000,
    });
    expect(child.status).not.toBe(0);
    expect(child.stderr).toContain('Public bridge bind requires UO_BRIDGE_ALLOW');
  });

  it('reserves one upstream per accepted session and releases an unused connection after its greeting deadline', async () => {
    let accepted = 0;
    const target = net.createServer(socket => {
      accepted++;
      socket.on('error', () => {});
      socket.once('data', () => socket.end());
    });
    const endpoint = `127.0.0.1:${await listen(target)}`;
    const port = await freePort();
    const child = spawn(process.execPath, [bridgeMain], {
      env: {
        ...process.env, NODE_ENV: 'production',
        UO_BRIDGE_HOST: '127.0.0.1', UO_BRIDGE_PORT: String(port), UO_BRIDGE_WORKERS: '1',
        UO_BRIDGE_MAX_CONNECTIONS: '1', UO_BRIDGE_FIRST_PACKET_TIMEOUT_MS: '1000',
        UO_BRIDGE_DEFAULT: endpoint, UO_BRIDGE_ALLOW: endpoint,
        UO_BRIDGE_ORIGINS: 'https://client.example',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    children.add(child);
    const url = `ws://127.0.0.1:${port}/bridge`;
    try {
      await waitForLine(child, /\[bridge\] ws:\/\//);
      const idle = await openWebSocket(url, undefined, { origin: 'https://client.example' });
      const deadline = new Promise(resolve => idle.once('close', resolve));
      await expect(openWebSocket(url)).rejects.toThrow('503');
      expect(await deadline).toBe(1008);
      expect(accepted).toBe(1);
      const active = await openWebSocket(url);
      const finished = new Promise(resolve => active.once('close', resolve));
      active.send(buildLoginSeed());
      expect(await finished).toBe(1000);
      expect(accepted).toBe(2);
    } finally {
      child.kill('SIGTERM');
      await new Promise(resolve => target.close(resolve));
    }
  }, 15_000);

  it.each([0, 0x80, 0x91, 0xEF])('uses the game auth key as seed with suffix %i and streams fragmented Huffman replies', async (keySuffix) => {
    const expectedReply = Uint8Array.of(0x82, 0x00, 0x1b, 0xff, 0x00, 0x73);
    const compressedReply = huffmanCompress(expectedReply);
    let resolveTcpPayload;
    const tcpPayload = new Promise((resolve) => { resolveTcpPayload = resolve; });
    const target = net.createServer((socket) => {
      const chunks = [];
      let bytes = 0;
      socket.on('data', (chunk) => {
        chunks.push(chunk); bytes += chunk.length;
        if (bytes < 5) return;
        resolveTcpPayload(Buffer.concat(chunks));
        // Separate writes exercise the bridge's stateful stream decoder even
        // when TCP splits a Huffman symbol between reads.
        let offset = 0;
        const writeNext = () => {
          if (offset >= compressedReply.length) return;
          socket.write(Buffer.from(compressedReply.subarray(offset, ++offset)), writeNext);
        };
        writeNext();
      });
    });
    const targetPort = await listen(target);
    const bridgePort = await freePort();
    const child = spawn(process.execPath, [bridgeMain], {
      env: {
        ...process.env,
        UO_BRIDGE_HOST: '127.0.0.1',
        UO_BRIDGE_PORT: String(bridgePort),
        UO_BRIDGE_DEFAULT: `127.0.0.1:${targetPort}`,
        UO_BRIDGE_ALLOW: `127.0.0.1:${targetPort}`,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    children.add(child);
    await waitForLine(child, /\[bridge\] ws:\/\//);

    const url = `ws://127.0.0.1:${bridgePort}/bridge`;
    await expect(openWebSocket(url, ['unsupported.protocol'])).rejects.toThrow(/426/);
    await expect(openWebSocket(url, undefined, { origin: 'https://untrusted.example' })).rejects.toThrow(/403/);
    await expect(openWebSocket(`${url}?target=127.0.0.1:1`)).rejects.toThrow(/400/);
    const ws = await openWebSocket(url, undefined, { origin: 'http://localhost:5173' });
    expect(ws.protocol).toBe('');
    const reply = new Promise((resolve, reject) => {
      const chunks = [];
      let bytes = 0;
      const timer = setTimeout(() => reject(new Error('timed out waiting for Huffman reply')), 5_000);
      ws.on('message', (data) => {
        const chunk = Buffer.from(data);
        chunks.push(chunk); bytes += chunk.length;
        if (bytes < expectedReply.length) return;
        clearTimeout(timer);
        resolve(Buffer.concat(chunks));
      });
    });
    const gameLogin = Buffer.alloc(65, 0);
    gameLogin[0] = 0x91;
    gameLogin.writeUInt32BE(0x11223300 | keySuffix, 1);
    ws.send(Buffer.alloc(0)); // An empty WS frame is not a UO seed or packet.
    ws.send(gameLogin);

    const forwarded = await tcpPayload;
    expect(forwarded.subarray(0, 4)).toEqual(gameLogin.subarray(1, 5));
    expect(forwarded.subarray(4, 4 + gameLogin.length)).toEqual(gameLogin);
    expect(await reply).toEqual(Buffer.from(expectedReply));
    const health = await fetch(`http://127.0.0.1:${bridgePort}/health`).then((response) => response.json());
    expect(health).toMatchObject({ ok: true, active: 1, opened: 1, rejected: 3 });

    ws.close();
    await new Promise((resolve) => target.close(resolve));
    child.kill('SIGTERM');
  }, 15_000);

  it.each([0x11223344, 0x80223344, 0x91223344, 0xEF223344])('allows only an observed relay with auth key %i and preserves the fused game login', async (authKey) => {
    const gameReply = Buffer.from([0x73, 0x08]);
    let resolveGameLogin;
    const gameLogin = new Promise((resolve) => { resolveGameLogin = resolve; });
    const game = net.createServer((socket) => {
      socket.on('error', () => {});
      socket.once('data', (data) => {
        resolveGameLogin(Buffer.from(data));
        socket.write(Buffer.from(huffmanCompress(gameReply)));
      });
    });
    const gamePort = await listen(game);
    const seed = Buffer.from([0xEF, 127, 0, 0, 1, 0, 0, 0, 7, 0, 0, 0, 0, 0, 0, 0, 95, 0, 0, 0, 0]);
    const loginPayload = authKey === 0x11223344 ? Buffer.from([0x80, 0, 0, 0, 0]) : seed;
    const expectedPayload = loginPayload === seed ? seed : Buffer.concat([Buffer.from([127, 0, 0, 1]), loginPayload]);
    const ping = Buffer.from([0x73, 1]);
    let received = Buffer.alloc(0);
    const login = net.createServer((socket) => {
      socket.on('error', () => {});
      socket.on('data', (data) => {
        received = Buffer.concat([received, data]);
        if (received.length < expectedPayload.length) return;
        const relay = Buffer.from(playServerAck('127.0.0.1', gamePort, authKey));
        socket.write(Buffer.concat([ping, relay.subarray(0, 4)]), () => socket.write(relay.subarray(4)));
      });
    });
    const loginPort = await listen(login);
    const bridgePort = await freePort();
    const child = spawn(process.execPath, [bridgeMain], {
      env: { ...process.env, UO_BRIDGE_HOST: '127.0.0.1', UO_BRIDGE_PORT: String(bridgePort),
        UO_BRIDGE_WORKERS: '2',
        UO_BRIDGE_DEFAULT: `127.0.0.1:${loginPort}`,
        UO_BRIDGE_ALLOW: `127.0.0.1:${loginPort}` },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    children.add(child);
    await waitForLine(child, /\[bridge\] ws:\/\//);
    const url = `ws://127.0.0.1:${bridgePort}/bridge`;
    const relayed = `${url}?target=127.0.0.1%3A${gamePort}`;
    await expect(openWebSocket(`${relayed}&relayKey=${authKey}`)).rejects.toThrow();
    const loginWs = await openWebSocket(`${url}?target=127.0.0.1%3A${loginPort}`);
    const relayReceived = new Promise((resolve) => {
      const chunks = [];
      let bytes = 0;
      loginWs.on('message', (data) => {
        chunks.push(Buffer.from(data));
        bytes += data.length;
        if (bytes >= 13) resolve(Buffer.concat(chunks));
      });
    });
    loginWs.send(loginPayload);
    expect(await relayReceived).toEqual(Buffer.concat([ping, playServerAck('127.0.0.1', gamePort, authKey)]));
    expect(received).toEqual(expectedPayload);
    loginWs.close();
    await expect(openWebSocket(`${relayed}&relayKey=0`)).rejects.toThrow();
    const gameWs = await openWebSocket(`${relayed}&relayKey=${authKey}`);
    const reply = new Promise((resolve) => gameWs.once('message', (data) => resolve(Buffer.from(data))));
    const fused = Buffer.alloc(69);
    fused.writeUInt32BE(authKey, 0);
    fused[4] = 0x91;
    fused.writeUInt32BE(authKey, 5);
    if (authKey === 0x91223344) {
      gameWs.send(fused.subarray(0, 4));
      gameWs.send(fused.subarray(4));
    } else gameWs.send(fused);
    expect(await gameLogin).toEqual(fused);
    expect(await reply).toEqual(gameReply);
    await expect(openWebSocket(`${relayed}&relayKey=${authKey}`)).rejects.toThrow();
    gameWs.close();
    child.kill('SIGTERM');
    await Promise.all([new Promise((resolve) => login.close(resolve)), new Promise((resolve) => game.close(resolve))]);
  }, 15_000);
});
