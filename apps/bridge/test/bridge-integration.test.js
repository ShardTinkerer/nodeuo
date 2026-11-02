import { spawn, spawnSync } from 'node:child_process';
import net from 'node:net';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { huffmanCompress, playServerAck } from '@uo/protocol';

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
  it('requires a target allowlist before binding a public interface', () => {
    const child = spawnSync(process.execPath, [bridgeMain], {
      env: { ...process.env, UO_BRIDGE_HOST: '0.0.0.0', UO_BRIDGE_ALLOW: '' },
      encoding: 'utf8', timeout: 5_000,
    });
    expect(child.status).not.toBe(0);
    expect(child.stderr).toContain('Public bridge bind requires UO_BRIDGE_ALLOW');
  });

  it.each([0, 0x80, 0x91, 0xEF])('preserves client bytes with auth-key suffix %i, adds the seed and streams fragmented Huffman replies', async (keySuffix) => {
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
    await expect(openWebSocket(url, ['unsupported.protocol'])).rejects.toThrow();
    await expect(openWebSocket(url, undefined, { origin: 'https://untrusted.example' })).rejects.toThrow();
    await expect(openWebSocket(`${url}?target=127.0.0.1:1`)).rejects.toThrow();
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
    expect(forwarded.subarray(0, 4)).toEqual(Buffer.from([127, 0, 0, 1]));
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
    const login = net.createServer((socket) => {
      socket.on('error', () => {});
      socket.once('data', () => {
        const relay = Buffer.from(playServerAck('127.0.0.1', gamePort, authKey));
        socket.write(relay.subarray(0, 4), () => socket.write(relay.subarray(4)));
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
        if (bytes >= 11) resolve(Buffer.concat(chunks));
      });
    });
    loginWs.send(Buffer.from([0x80, 0, 0, 0, 0]));
    expect(await relayReceived).toEqual(Buffer.from(playServerAck('127.0.0.1', gamePort, authKey)));
    loginWs.close();
    await expect(openWebSocket(`${relayed}&relayKey=0`)).rejects.toThrow();
    const gameWs = await openWebSocket(`${relayed}&relayKey=${authKey}`);
    const reply = new Promise((resolve) => gameWs.once('message', (data) => resolve(Buffer.from(data))));
    const fused = Buffer.alloc(69);
    fused.writeUInt32BE(authKey, 0);
    fused[4] = 0x91;
    fused.writeUInt32BE(authKey, 5);
    gameWs.send(fused);
    expect(await gameLogin).toEqual(fused);
    expect(await reply).toEqual(gameReply);
    await expect(openWebSocket(`${relayed}&relayKey=${authKey}`)).rejects.toThrow();
    gameWs.close();
    child.kill('SIGTERM');
    await Promise.all([new Promise((resolve) => login.close(resolve)), new Promise((resolve) => game.close(resolve))]);
  }, 15_000);
});
