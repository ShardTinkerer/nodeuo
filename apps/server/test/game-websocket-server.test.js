import http from 'node:http';
import WebSocket from 'ws';
import { describe, expect, it } from 'vitest';
import { NODEUO_JSON_MAX_BYTES, NODEUO_JSON_SUBPROTOCOL } from '@uo/nodeuo-protocol';
import { createGameWebSocketServer } from '../src/net/websocket-server.js';

describe('game WebSocket receive limits', () => {
  it('uses the game origin policy for browser upgrades and preserves native WebSockets', () => {
    const wss = createGameWebSocketServer({ config: { gameOrigins: 'https://play.example' } });
    try {
      const verify = (origin) => wss.options.verifyClient({ req: { headers: { origin, host: 'game.example' } } });
      expect(verify('https://play.example')).toBe(true);
      expect(verify('https://other.example')).toBe(false);
      expect(verify(undefined)).toBe(true);
    } finally { wss.close(); }
  });

  it('rejects an oversized message before dispatch and accepts a subsequent classic connection', async () => {
    const connections = new Set();
    const wss = createGameWebSocketServer({ connections, world: { mobiles: new Map() }, handlers: {},
      config: { logPackets: false }, handleNodeUOText() { throw new Error('must not dispatch'); } });
    const server = http.createServer();
    server.on('upgrade', (request, socket, head) => {
      wss.handleUpgrade(request, socket, head, (ws) => wss.emit('connection', ws, request));
    });
    let oversized, classic;
    try {
      await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
      const url = `ws://127.0.0.1:${server.address().port}/game`;
      oversized = new WebSocket(url, NODEUO_JSON_SUBPROTOCOL);
      await new Promise((resolve, reject) => { oversized.once('open', resolve); oversized.once('error', reject); });
      const closed = new Promise((resolve) => oversized.once('close', (code) => resolve(code)));
      oversized.send('x'.repeat(NODEUO_JSON_MAX_BYTES + 1));
      expect(await closed).toBe(1009);
      classic = new WebSocket(url);
      await new Promise((resolve, reject) => { classic.once('open', resolve); classic.once('error', reject); });
      expect(classic.protocol).toBe('');
      expect(connections.size).toBe(1);
    } finally {
      oversized?.terminate();
      classic?.terminate();
      await new Promise((resolve) => wss.close(resolve));
      await new Promise((resolve) => server.close(resolve));
    }
  });
});
