import { Buffer } from 'node:buffer';
import { EventEmitter } from 'node:events';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { validateConfig } from '../src/config.js';
import { gameOriginPolicy, httpAuthority } from '../src/net/browser-origin.js';
import { routeGameSocket } from '../src/net/game-socket.js';

const local = { host: '127.0.0.1', port: 2593, tcpPort: null, shardName: 'test', devAutoAccept: false };

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe('production listener configuration', () => {
  it('disables implicit account creation but permits loopback admin login by game account', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('UO_DEV_AUTO_ACCEPT', undefined);
    vi.stubEnv('UO_ADMIN_HOST', '127.0.0.1');
    vi.stubEnv('UO_ADMIN_PORT', '2596');
    vi.stubEnv('UO_ADMIN_PASS', undefined);
    vi.resetModules();
    const { config } = await import('../src/config.js');
    expect(config.devAutoAccept).toBe(false);
    expect(validateConfig(local).ok).toBe(true);
    expect(validateConfig({ ...local, devAutoAccept: true }).ok).toBe(false);
  });

  it.each(['UO_ADMIN_PASS', 'UO_BOOTSTRAP_ADMIN_PASSWORD', 'UO_CONTROL_TOKEN'])(
    'checks %s even behind a local proxy and keeps the value out of startup errors', (key) => {
      vi.stubEnv('NODE_ENV', 'production');
      vi.stubEnv(key, '  short-value        ');
      const { errors } = validateConfig(local);
      expect(errors.join(' ')).toContain(key);
      expect(errors.join(' ')).not.toContain('short-value');
      vi.stubEnv(key, 'x'.repeat(32));
      expect(validateConfig(local).ok).toBe(true);
    },
  );

  it('validates admin ports and permits independent ephemeral sockets for GM Land', () => {
    vi.stubEnv('UO_ADMIN_HOST', local.host);
    vi.stubEnv('UO_ALLOW_EPHEMERAL_PORT', '0');
    for (const port of ['-1', '0', '65536', '2593', 'invalid']) {
      vi.stubEnv('UO_ADMIN_PORT', port);
      expect(validateConfig(local).ok).toBe(false);
    }
    vi.stubEnv('UO_ALLOW_EPHEMERAL_PORT', '1');
    vi.stubEnv('UO_ADMIN_PORT', '0');
    expect(validateConfig({ ...local, port: 0 }).ok).toBe(true);
  });
});

describe('browser game origin policy', () => {
  it('permits local development, same authority and native connections without Origin', () => {
    vi.stubEnv('NODE_ENV', 'development');
    const allow = gameOriginPolicy(local);
    expect(allow('http://localhost:5173', '127.0.0.1:2593')).toBe(true);
    expect(allow('http://[::1]:5173', '127.0.0.1:2593')).toBe(true);
    expect(allow('https://shard.example', 'shard.example:443')).toBe(true);
    expect(allow(undefined, 'shard.example')).toBe(true);
    expect(allow('null', 'shard.example')).toBe(false);
    expect(allow('https://other.example', 'shard.example')).toBe(false);
    expect(gameOriginPolicy({ host: '0.0.0.0' })('http://localhost:5173', 'shard.example')).toBe(false);
    vi.stubEnv('NODE_ENV', 'production');
    expect(gameOriginPolicy(local)('http://localhost:5173', '127.0.0.1:2593')).toBe(false);
  });

  it('uses the exact configured origins including scheme and port instead of implicit defaults', () => {
    const allow = gameOriginPolicy({ ...local, gameOrigins: 'https://play.example/, https://test.example:8080' });
    expect(allow('https://play.example', 'shard.example')).toBe(true);
    expect(allow('https://test.example:8080', 'shard.example')).toBe(true);
    expect(allow('https://test.example', 'shard.example')).toBe(false);
    expect(allow('http://play.example', 'shard.example')).toBe(false);
    expect(allow('https://shard.example', 'shard.example')).toBe(false);
    expect(allow(undefined, 'shard.example')).toBe(true);
  });

  it('rejects invalid authorities and invalid operator configuration at startup', () => {
    expect(httpAuthority('localhost:2593', false).origin).toBe('http://localhost:2593');
    expect(httpAuthority('[::1]:2593', true).origin).toBe('https://[::1]:2593');
    for (const host of ['', 'example.org/path', 'example.org:90000', '*', 'user@example.org']) {
      expect(httpAuthority(host, true)).toBeNull();
    }
    for (const gameOrigins of ['https://*.example', 'https://play.example/game', '   ', 'file://local']) {
      expect(validateConfig({ ...local, gameOrigins }).ok).toBe(false);
    }
  });
});

describe('shared listener protocol selection', () => {
  function fixture() {
    vi.useFakeTimers();
    const socket = Object.assign(new EventEmitter(), { unshift: vi.fn(), destroy: vi.fn() });
    const http = vi.fn(), classic = vi.fn();
    routeGameSocket(socket, http, classic);
    return { socket, http, classic };
  }

  it('preserves a fragmented classic seed and releases the classification deadline', () => {
    const { socket, http, classic } = fixture();
    const bytes = Buffer.from([0x41, 2, 3, 4, 0xef, 1, 2]);
    socket.emit('data', bytes.subarray(0, 4));
    socket.emit('data', bytes.subarray(4));
    expect(classic).toHaveBeenCalledWith(socket, bytes);
    expect(http).not.toHaveBeenCalled();
    expect(socket.listenerCount('data')).toBe(0);
    vi.advanceTimersByTime(15_000);
    expect(socket.destroy).not.toHaveBeenCalled();
  });

  it('replays the exact HTTP prefix for the parser and detaches the early error handler', () => {
    const { socket, http, classic } = fixture();
    socket.emit('data', Buffer.from('GE'));
    socket.emit('data', Buffer.from('T /game HTTP/1.1'));
    expect(socket.unshift).toHaveBeenCalledWith(Buffer.from('GET /game HTTP/1.1'));
    expect(http).toHaveBeenCalledWith(socket);
    expect(classic).not.toHaveBeenCalled();
    expect(socket.listenerCount('error')).toBe(0);
  });

  it('releases idle and interrupted connections before HTTP or game handoff', () => {
    const idle = fixture();
    vi.advanceTimersByTime(10_000);
    expect(idle.socket.destroy).toHaveBeenCalledOnce();
    const interrupted = fixture();
    interrupted.socket.emit('error', new Error('test disconnect'));
    interrupted.socket.emit('close');
    expect(interrupted.socket.destroy).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });
});
