// WebSocket ↔ TCP bridge.
//
// Browsers cannot open raw TCP sockets (security), so connecting our browser
// client to a classic ServUO / RunUO / OSI-protocol server requires a small
// local proxy: the client opens a WebSocket to this bridge, the bridge opens
// a raw TCP socket to the real server. The bridge supplies the initial seed
// when needed and decodes classic Huffman replies for the browser.
//
// Each WS upgrade carries the desired TCP target as `?target=HOST:PORT` in
// the URL query string, so a single bridge process can serve multiple game
// servers without restart. Targets are validated against an allowlist if one
// is configured (UO_BRIDGE_ALLOW). An observed 0x8C game-server relay gets a
// short one-use exception for its exact address and auth key. Loopback is the
// default bind; a public bind or NODE_ENV=production requires an explicit target allowlist.
//
// Env vars:
//   UO_BRIDGE_HOST     bind interface (default 127.0.0.1 — local-only)
//   UO_BRIDGE_PORT     listen port    (default 2595 — ServUO often binds
//                      2593..2594, so we sit one above to avoid EADDRINUSE
//                      when running both side-by-side on the same box)
//   UO_BRIDGE_PATH     ws path        (default /bridge)
//   UO_BRIDGE_ALLOW    optional comma-separated allowlist of host:port pairs
//                      (e.g. "uoshard.example:2593,127.0.0.1:2593"). When
//                      set, requests for any other target are refused with
//                      HTTP 400. Development loopback may omit this list.
//   UO_BRIDGE_DEFAULT  fallback target when client doesn't pass ?target=...
//                      (host:port). Useful if you want to dedicate the bridge
//                      to one shard.
//   UO_BRIDGE_ORIGINS  optional comma-separated browser Origin allowlist.
//                      By default only pages served from loopback may connect.
//   UO_BRIDGE_DEBUG    local development only. When "1", dump first bytes of each decompressed
//                      server→client chunk and every ws→tcp packet. Use this
//                      to confirm what's actually on the wire when the client
//                      reports framing drift.
//   UO_BRIDGE_DEBUG_BYTES  how many bytes of each chunk to dump (default 64).
//   UO_BRIDGE_WORKERS  supervised worker count (default 1; protocol unchanged).
//   UO_BRIDGE_CONNECT_TIMEOUT_MS  target TCP connect timeout (default 10000).
//   UO_BRIDGE_FIRST_PACKET_TIMEOUT_MS  initial client packet timeout after connect (default 30000).
//   UO_BRIDGE_MAX_CONNECTIONS  simultaneous WebSocket sessions per worker (default 1024).

import http from 'node:http';
import net from 'node:net';
import cluster from 'node:cluster';
import os from 'node:os';
import { WebSocketServer } from 'ws';
import { isPrivateClassicOpcode, UOHuffmanStreamDecoder } from '@uo/protocol';
import { LoginRelayReader, RelayGrants } from './login-relay.js';
import { bridgeTarget, readBridgeConfig } from './config.js';

const {
  workers: BRIDGE_WORKERS, host: HOST, port: PORT, path: PATH,
  allow: ALLOWLIST, allowedOrigin, defaultTarget: DEFAULT_TARGET,
  debug: DEBUG, debugBytes: DEBUG_BYTES,
  maxPayload: MAX_WS_PAYLOAD, preconnectBytes: MAX_PRECONNECT_BYTES,
  softBytes: WS_SOFT_PENDING_BYTES, hardBytes: WS_HARD_PENDING_BYTES,
  connectTimeout: TCP_CONNECT_TIMEOUT_MS, firstPacketTimeout: FIRST_PACKET_TIMEOUT_MS,
  maxConnections: MAX_CONNECTIONS,
} = readBridgeConfig();

const relayGrants = cluster.isPrimary ? new RelayGrants() : null;
if (cluster.isPrimary && BRIDGE_WORKERS > 1) {
  let stopping = false;
  // A login connection and its relayed game connection may land on different
  // workers. Claim the grant atomically here instead of replicating auth keys
  // and coordinating deletions across workers.
  cluster.on('message', (sender, message) => {
    if (typeof message?.id !== 'string') return;
    if (message.type === 'relay-grant') relayGrants.issue(message.id);
    if (message.type === 'relay-consume' && sender.isConnected()) {
      sender.send({ type: 'relay-result', seq: message.seq, ok: relayGrants.take(message.id) }, () => {});
    }
  });
  for (let index = 0; index < Math.min(BRIDGE_WORKERS, os.availableParallelism?.() ?? os.cpus().length); index++) cluster.fork();
  cluster.on('exit', () => { if (!stopping) cluster.fork(); });
  const stopCluster = () => {
    if (stopping) return;
    stopping = true;
    cluster.disconnect(() => process.exit(0));
    const timer = setTimeout(() => process.exit(1), 5000); timer.unref?.();
  };
  process.on('SIGINT', stopCluster);
  process.on('SIGTERM', stopCluster);
  await new Promise(() => {});
}

const LOGIN_PACKET_LENGTHS = Object.freeze({ 0xEF: 21, 0x80: 62, 0x91: 65 });
function initialClientPacketHasSeed(bytes) {
  if (bytes.length < 5 || !LOGIN_PACKET_LENGTHS[bytes[4]]) return false;
  if (!LOGIN_PACKET_LENGTHS[bytes[0]]) return true;
  // A relay's random key may itself begin with a login opcode. A valid
  // game handoff repeats that four-byte seed in the 0x91 auth-key field;
  // raw 65-byte 0x91 must still receive the synthetic preamble.
  if (bytes[4] === 0x91) {
    return bytes.length >= 9 && bytes.readUInt32BE(0) === bytes.readUInt32BE(5);
  }
  return bytes.length === LOGIN_PACKET_LENGTHS[bytes[4]] + 4;
}
let nextId = 1;
const bridgeStats = {
  opened: 0, closed: 0, active: 0, rejected: 0,
  wsToTcpBytes: 0, tcpToWsBytes: 0, decodedBytes: 0,
  tcpPauses: 0, wsPauses: 0, overflows: 0,
};
// A locked login endpoint may redirect the client to a separate game endpoint.
// Permit only the exact 0x8C relay advertised by that trusted login server,
// for the same browser address and auth key, and consume it once.
let nextClaim = 0;
const pendingClaims = new Map();
if (cluster.isWorker) {
  process.on('message', (message) => {
    if (message?.type === 'relay-result') pendingClaims.get(message.seq)?.(message.ok === true);
  });
}
function relayGrantId(address, host, port, authKey) {
  return `${address}|${host}:${port}|${authKey >>> 0}`;
}
function grantRelay(address, loginHost, packet) {
  if (packet.length !== 11 || packet[0] !== 0x8C) return;
  const advertised = `${packet[1]}.${packet[2]}.${packet[3]}.${packet[4]}`;
  const host = advertised === '0.0.0.0' ? loginHost : advertised;
  const port = packet.readUInt16BE(5);
  if (!port) return;
  const authKey = packet.readUInt32BE(7);
  const id = relayGrantId(address, host, port, authKey);
  if (relayGrants) relayGrants.issue(id);
  else if (process.connected) process.send({ type: 'relay-grant', id }, () => {});
}

function consumeRelay(id, done) {
  if (relayGrants) return done(relayGrants.take(id));
  if (!process.connected) return done(false);
  const seq = ++nextClaim;
  const timer = setTimeout(() => settle(false), 2000);
  function settle(ok) {
    if (!pendingClaims.delete(seq)) return;
    clearTimeout(timer);
    done(ok);
  }
  pendingClaims.set(seq, settle);
  process.send({ type: 'relay-consume', id, seq }, err => { if (err) settle(false); });
}

function parseTarget(req, url) {
  const raw = url.searchParams.get('target');
  const target = raw ? bridgeTarget(raw) : DEFAULT_TARGET;
  if (!target) return { error: 'expected target host:port' };
  const { host, port, endpoint } = target;
  if (ALLOWLIST.size && !ALLOWLIST.has(endpoint)) {
    const relayKey = url.searchParams.get('relayKey') ?? '';
    if (!/^\d{1,10}$/.test(relayKey) || Number(relayKey) > 0xffffffff) {
      return { error: 'target not in allowlist or authorized relay' };
    }
    // A one-use game handoff does not turn the destination into an
    // additional trusted login server.
    return { ...target, relayed: true,
      relayId: relayGrantId(req.socket.remoteAddress || '', host, port, Number(relayKey)) };
  }
  return target;
}

const httpServer = http.createServer((req, res) => {
  if (req.url === '/health') {
    res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
    res.end(JSON.stringify({ ok: true, worker: cluster.worker?.id ?? 0, workersConfigured: BRIDGE_WORKERS, ...bridgeStats }));
    return;
  }
  res.writeHead(404, { 'content-type': 'text/plain' });
  res.end('this is a WebSocket bridge — connect via WS\n');
});

const wss = new WebSocketServer({
  noServer: true,
  perMessageDeflate: false,
  maxPayload: MAX_WS_PAYLOAD,
});

httpServer.on('upgrade', (req, socket, head) => {
  // Accept upgrades only on our path.
  let url;
  try { url = new URL(req.url, 'http://localhost'); } catch { /* reject below */ }
  if (url?.pathname !== PATH) {
    bridgeStats.rejected++;
    socket.write('HTTP/1.1 404 Not Found\r\n\r\n');
    socket.destroy();
    return;
  }
  if (!allowedOrigin(req.headers.origin)) {
    bridgeStats.rejected++;
    socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
    socket.destroy();
    return;
  }
  // The generic bridge has no private protocol of its own. Reject any offer
  // before opening upstream TCP; the NodeUO browser client immediately retries
  // without a subprotocol and can then talk to ServUO/POL unchanged.
  if (req.headers['sec-websocket-protocol']) {
    bridgeStats.rejected++;
    socket.write('HTTP/1.1 426 Upgrade Required\r\nConnection: close\r\n\r\n');
    socket.destroy();
    return;
  }
  // Count closing sockets as well. Check capacity before consuming a
  // one-use relay so the browser can still retry after a transient 503.
  if (wss.clients.size + pendingClaims.size >= MAX_CONNECTIONS) {
    bridgeStats.rejected++;
    socket.end('HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\nRetry-After: 1\r\n\r\n');
    return;
  }
  const parsed = parseTarget(req, url);
  function onError() { socket.destroy(); }
  function complete(allowed) {
    socket.off('error', onError);
    if (socket.destroyed) return;
    if (!allowed) {
      bridgeStats.rejected++;
      socket.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      bridge(ws, parsed, req.socket.remoteAddress || '?');
    });
  }
  if (!parsed.relayed) return complete(!parsed.error);
  socket.once('error', onError);
  consumeRelay(parsed.relayId, complete);
});

/** @param {import('ws').WebSocket} ws */
function bridge(ws, { host, port, relayed }, fromAddr) {
  const id = nextId++;
  const tag = `[bridge#${id}]`;
  console.log(`${tag} ws ${fromAddr} -> tcp ${host}:${port}`);

  const tcp = net.connect({ host, port, writableHighWaterMark: 128 * 1024 });
  tcp.setNoDelay(true);
  tcp.setKeepAlive(true, 30_000);
  const connectTimer = setTimeout(() => fail(1013, 'tcp connect timeout'), TCP_CONNECT_TIMEOUT_MS);
  connectTimer.unref?.();
  let firstPacketTimer;
  let tcpReady = false;
  let tcpBlocked = false;
  let closed = false;
  /** @type {Buffer[]} */
  const wsPending = []; // bytes from ws received before tcp connected
  let wsPendingHead = 0;
  let wsPendingBytes = 0;
  bridgeStats.opened++;
  bridgeStats.active++;

  // Real UO servers (ServUO/RunUO/OSI) Huffman-compress server→client traffic
  // — but only AFTER the client sends 0x91 GameServerLogin. The earlier
  // LoginServer handshake (0xEF/0x80 → 0xA8 ServerList → 0xA0 → 0x8C Relay)
  // is plain. We do the decompression here in the bridge so the browser
  // client always sees plain bytes regardless of which side it talks to.
  let serverHuffman = false;
  let sawGameLogin = false;
  let gameEntered = false;
  const relayReader = ALLOWLIST.size && !relayed ? new LoginRelayReader() : null;
  const huffmanDecoder = new UOHuffmanStreamDecoder();
  // ServUO MessagePump.HandleSeed accepts either the modern 0xEF packet
  // or a four-byte seed. For a fresh 0x91 GameLogin the seed must equal
  // the auth key. Only an unseeded legacy 0x80 needs a synthetic IP.
  let seedSent = false;
  let pendingPrefix = null;
  function makeBareSeed(ipString) {
    // Parse "127.0.0.1" → big-endian u32. Fallback to a stable non-zero
    // constant when the address can't be parsed (IPv6, ::ffff:1.2.3.4).
    const m = (ipString || '').match(/(\d+)\.(\d+)\.(\d+)\.(\d+)/);
    if (m) {
      return Buffer.from([+m[1] & 0xff, +m[2] & 0xff, +m[3] & 0xff, +m[4] & 0xff]);
    }
    return Buffer.from([0x7f, 0x00, 0x00, 0x01]); // 127.0.0.1
  }
  const bareSeed = makeBareSeed(fromAddr);

  function finish(reason) {
    if (closed) return;
    closed = true;
    clearTimeout(connectTimer);
    clearTimeout(firstPacketTimer);
    bridgeStats.active = Math.max(0, bridgeStats.active - 1);
    bridgeStats.closed++;
    wsPending.length = 0;
    wsPendingBytes = 0;
    if (DEBUG) console.log(`${tag} closed (${reason})`);
  }

  function fail(code, reason) {
    finish(reason);
    try { ws.close(code, reason); } catch { /* ignore */ }
    try { tcp.destroy(); } catch { /* ignore */ }
  }

  function pauseWsInput() {
    if (ws._socket?.isPaused?.()) return;
    ws._socket?.pause?.();
    bridgeStats.wsPauses++;
  }

  function flushTcpQueue() {
    if (!tcpReady || tcpBlocked || closed) return;
    while (wsPendingHead < wsPending.length) {
      const payload = wsPending[wsPendingHead++];
      wsPendingBytes -= payload.length;
      bridgeStats.wsToTcpBytes += payload.length;
      if (!tcp.write(payload)) {
        tcpBlocked = true;
        pauseWsInput();
        break;
      }
    }
    if (wsPendingHead >= wsPending.length) {
      wsPending.length = 0;
      wsPendingHead = 0;
      wsPendingBytes = 0;
      if (!tcpBlocked) ws._socket?.resume?.();
    } else if (wsPendingHead > 256 && wsPendingHead * 2 >= wsPending.length) {
      wsPending.splice(0, wsPendingHead);
      wsPendingHead = 0;
    }
  }

  function queueTcp(payload) {
    if (closed) return;
    wsPending.push(payload);
    wsPendingBytes += payload.length;
    if (wsPendingBytes > MAX_PRECONNECT_BYTES) {
      bridgeStats.overflows++;
      fail(1009, 'tcp queue overflow');
      return;
    }
    flushTcpQueue();
  }

  function sendWs(payload) {
    if (closed || payload.length === 0 || ws.readyState !== ws.OPEN) return;
    const pending = Number(ws.bufferedAmount) || 0;
    if (pending + payload.length > WS_HARD_PENDING_BYTES) {
      bridgeStats.overflows++;
      fail(1013, 'websocket queue overflow');
      return;
    }
    if (pending + payload.length > WS_SOFT_PENDING_BYTES) {
      tcp.pause();
      bridgeStats.tcpPauses++;
    }
    bridgeStats.tcpToWsBytes += payload.length;
    ws.send(payload, { binary: true }, (error) => {
      if (error) {
        fail(1011, 'websocket send failed');
        return;
      }
      if (!closed && (Number(ws.bufferedAmount) || 0) <= WS_SOFT_PENDING_BYTES) tcp.resume();
    });
  }

  tcp.on('connect', () => {
    clearTimeout(connectTimer);
    if (closed) return;
    if (!seedSent) {
      firstPacketTimer = setTimeout(() => fail(1008, 'initial packet timeout'), FIRST_PACKET_TIMEOUT_MS);
      firstPacketTimer.unref?.();
    }
    tcpReady = true;
    flushTcpQueue();
  });
  tcp.on('drain', () => {
    tcpBlocked = false;
    flushTcpQueue();
    if (!tcpBlocked && wsPendingBytes === 0) ws._socket?.resume?.();
  });
  tcp.on('data', (chunk) => {
    if (ws.readyState !== ws.OPEN || closed) return;
    if (!serverHuffman) {
      const relayPacket = relayReader?.push(chunk);
      if (relayPacket) grantRelay(fromAddr, host, relayPacket);
      sendWs(chunk);
      return;
    }
    // TCP may split a Huffman symbol or packet at any byte. The stateful
    // decoder keeps the partial tree node between reads; the browser still
    // receives the original uncompressed UO byte stream in the same order.
    let plain;
    try { plain = huffmanDecoder.push(new Uint8Array(chunk.buffer, chunk.byteOffset, chunk.byteLength)); }
    catch (e) {
      console.warn(`${tag} huffman decompress failed: ${e.message}`);
      fail(1011, 'huffman error');
      return;
    }
    bridgeStats.decodedBytes += plain.length;
    if (DEBUG) {
      // Compressed TCP reads do not necessarily begin on a packet boundary.
      // Keep game-login responses out of the byte dump until world entry.
      const n = gameEntered ? Math.min(plain.length, DEBUG_BYTES) : 0;
      const hex = Array.from(plain.subarray(0, n)).map((b) => b.toString(16).padStart(2, '0')).join(' ');
      // Find positions of 0x1B in the chunk to spot LoginConfirm and measure
      // the gap to the next plausible opcode boundary.
      const occurrences = [];
      for (let i = 0; i < plain.length; i++) if (plain[i] === 0x1b) occurrences.push(i);
      const occStr = occurrences.length ? ` 0x1b@[${occurrences.join(',')}]` : '';
      console.log(`${tag} dec ${plain.length}B${occStr} | ${hex}${plain.length > n ? '…' : ''}`);
    }
    sendWs(Buffer.from(plain.buffer, plain.byteOffset, plain.byteLength));
  });
  tcp.on('error', (err) => {
    console.warn(`${tag} tcp error: ${err.message}`);
    fail(1011, 'tcp error');
  });
  tcp.on('close', () => {
    console.log(`${tag} tcp closed`);
    finish('tcp closed');
    try { ws.close(1000, 'tcp closed'); } catch { /* ignore */ }
  });

  ws.on('message', (data, isBinary) => {
    // ws.send may pass us a Buffer for binary or a string for text. UO is
    // binary-only, so anything text-y is a bug — drop it rather than forward
    // garbage that desyncs the framer.
    if (!isBinary) return;
    let buf = Buffer.isBuffer(data)
      ? data
      : Array.isArray(data)
        ? Buffer.concat(data.map((d) => (Buffer.isBuffer(d) ? d : Buffer.from(d))))
        : Buffer.from(data);
    if (closed || buf.length === 0) return;
    if (!seedSent) {
      if (pendingPrefix) {
        buf = Buffer.concat([pendingPrefix, buf]);
        pendingPrefix = null;
      }
      // Some browser clients send the bare seed in a separate WS message.
      // Wait for the opcode and, in an ambiguous relay, its repeated key.
      if (buf.length < 5 || (buf.length < 9 && LOGIN_PACKET_LENGTHS[buf[0]] && buf[4] === 0x91)) {
        pendingPrefix = buf;
        return;
      }
    }
    const prefixedLogin = !seedSent && initialClientPacketHasSeed(buf);
    const opcode = prefixedLogin ? buf[4] : buf[0];
    // Sniff for the first 0x91 (GameServerLogin). After the *next* TCP read,
    // server starts compressing. We flip the flag the moment we forward 0x91
    // upstream; ServUO won't send compressed bytes before it has processed
    // 0x91, so any plain bytes still in flight are already past us.
    if (!sawGameLogin && opcode === 0x91) {
      sawGameLogin = true;
      serverHuffman = true;
      console.log(`${tag} client sent 0x91 — enabling huffman decompression`);
    }
    if (DEBUG) {
      const sensitive = !gameEntered || isPrivateClassicOpcode(opcode);
      const hex = sensitive ? '[login payload redacted]'
        : Array.from(buf.subarray(0, Math.min(buf.length, DEBUG_BYTES))).map((b) => b.toString(16).padStart(2, '0')).join(' ');
      console.log(`${tag} ws→tcp ${buf.length}B op=0x${opcode.toString(16).padStart(2, '0')} | ${hex}`);
      if (sawGameLogin && [0x5D, 0x00, 0xF8, 0x8D].includes(opcode)) gameEntered = true;
    }
    let toSend = buf;
    if (!seedSent) {
      seedSent = true;
      clearTimeout(firstPacketTimer);
      if (!prefixedLogin && opcode !== 0xEF) {
        const seed = opcode === 0x91 ? buf.subarray(1, 5) : bareSeed;
        toSend = Buffer.concat([seed, buf]);
      }
    }
    queueTcp(toSend);
  });
  ws.on('close', () => {
    console.log(`${tag} ws closed`);
    finish('ws closed');
    // There is no downstream consumer left. end() alone lets a target that
    // never sends FIN retain a socket (and the whole bridge session) forever.
    try { tcp.destroy(); } catch { /* ignore */ }
  });
  ws.on('error', (err) => {
    console.warn(`${tag} ws error: ${err.message}`);
    finish('ws error');
    try { tcp.destroy(); } catch { /* ignore */ }
  });
}

httpServer.listen(PORT, HOST, () => {
  const allow = ALLOWLIST.size ? `allowlist=${[...ALLOWLIST].join(',')}` : 'allowlist=*';
  const def = DEFAULT_TARGET ? ` default=${DEFAULT_TARGET.endpoint}` : '';
  const dbg = DEBUG ? ` debug=on(${DEBUG_BYTES}B)` : '';
  console.log(`[bridge] ws://${HOST}:${PORT}${PATH}?target=HOST:PORT  (${allow}${def}${dbg})`);
});

const shutdown = () => {
  console.log('[bridge] shutting down');
  httpServer.close();
  wss.close();
  setTimeout(() => process.exit(0), 200);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
