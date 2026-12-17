import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import net from 'node:net';
import { dirname, resolve } from 'node:path';
import { PassThrough } from 'node:stream';
import test from 'node:test';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const HERE = dirname(fileURLToPath(import.meta.url));
const SOURCE_DIR = resolve(HERE, '..', 'src');
const source = readFileSync(resolve(SOURCE_DIR, 'main.cjs'), 'utf8');
const nodeRequire = createRequire(import.meta.url);

function createLauncher({ platform = process.platform, inherited = {} } = {}) {
  const handlers = new Map();
  const children = [];
  const signals = [];
  const childProcess = Object.create(process);
  Object.defineProperty(childProcess, 'env', { value: { ...process.env, ...inherited } });
  Object.defineProperty(childProcess, 'platform', { value: platform });
  childProcess.kill = (pid, signal) => {
    signals.push({ pid, signal });
    const entry = children.find(({ child }) => child.pid === -pid);
    if (entry) stopFakeChild(entry.child);
  };
  const electron = {
    app: { whenReady: () => ({ then() {} }), on() {}, quit() {} },
    BrowserWindow: class {},
    dialog: {},
    ipcMain: { handle: (name, handler) => handlers.set(name, handler) },
    shell: {},
  };
  const fakeRequire = (id) => {
    if (id === 'electron') return electron;
    if (id === 'node:child_process') {
      return {
        spawn: (command, args, options) => {
          const child = new EventEmitter();
          child.pid = 42_424 + children.length;
          child.exitCode = null;
          child.signalCode = null;
          child.stdout = new PassThrough();
          child.stderr = new PassThrough();
          children.push({ command, args, options, child });
          return child;
        },
        spawnSync: nodeRequire('node:child_process').spawnSync,
      };
    }
    return nodeRequire(id);
  };
  vm.runInNewContext(source, {
    require: fakeRequire,
    __dirname: SOURCE_DIR,
    process: childProcess,
    console,
    Buffer,
    URL,
    setTimeout,
    clearTimeout,
  }, { filename: resolve(SOURCE_DIR, 'main.cjs') });
  return { handlers, children, signals };
}

async function listen(server, port = 0, host = '127.0.0.1') {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => resolve(server.address().port));
  });
}

function stopFakeChild(child) {
  child.exitCode = 0;
  child.emit('exit', 0, null);
}

test('IPC accepts only the settings and extraction switches for each service', async () => {
  const { handlers, children } = createLauncher();
  for (const request of [
    { id: 'constructor' },
    { id: 'client', envOverride: { NODE_OPTIONS: 'unexpected' } },
    { id: 'server', envOverride: { UO_ADMIN_PORT: '2596' } },
    { id: 'admin', envOverride: { UO_ADMIN_PASS: ['unexpected'] } },
    { id: 'bridge-out', envOverride: { UO_BRIDGE_DEBUG: '1' } },
    { id: 'extract', options: { extraArgs: ['--only', 'art', '--out', 'other'] } },
  ]) {
    assert.equal((await handlers.get('start-service')(null, request)).ok, false);
  }
  assert.equal(children.length, 0);
  const refresh = await handlers.get('start-service')(null, {
    id: 'extract', options: { extraArgs: ['--only', 'decoration,servuo-quests'] },
  });
  assert.equal(refresh.ok, true);
  assert.equal(children[0].args.at(-1), 'decoration,servuo-quests');
});

test('launcher leaves an unrelated listener untouched when a service port is occupied', async () => {
  const listener = net.createServer();
  const port = await listen(listener);
  try {
    const { handlers, children } = createLauncher();
    const result = await handlers.get('start-service')(null, {
      id: 'server', envOverride: { UO_PORT: String(port) }, options: {},
    });
    assert.equal(result.ok, false);
    assert.match(result.error, /already in use/);
    assert.equal(children.length, 0);
    assert.equal(listener.listening, true);
  } finally {
    await new Promise((resolve) => listener.close(resolve));
  }
});

test('blocked admin port does not stop the running game server', async () => {
  const gameProbe = net.createServer();
  const gamePort = await listen(gameProbe);
  await new Promise((resolve) => gameProbe.close(resolve));
  const adminListener = net.createServer();
  const adminPort = await listen(adminListener);
  try {
    const { handlers, children } = createLauncher();
    const started = await handlers.get('start-service')(null, {
      id: 'server', envOverride: { UO_PORT: String(gamePort) }, options: {},
    });
    assert.equal(started.ok, true);
    const blocked = await handlers.get('start-service')(null, {
      id: 'admin', envOverride: {
        UO_PORT: String(gamePort), UO_ADMIN_PORT: String(adminPort),
      }, options: {},
    });
    assert.equal(blocked.ok, false);
    assert.match(blocked.error, /already in use/);
    assert.equal(children.length, 1);
    assert.equal(handlers.get('list-services')().server.running, true);
  } finally {
    await new Promise((resolve) => adminListener.close(resolve));
  }
});

test('LAN game bind disables development account creation and bridge target is locked', async () => {
  const gameProbe = net.createServer();
  const gamePort = await listen(gameProbe);
  await new Promise((resolve) => gameProbe.close(resolve));
  const bridgeProbe = net.createServer();
  const bridgePort = await listen(bridgeProbe);
  await new Promise((resolve) => bridgeProbe.close(resolve));
  const { handlers, children } = createLauncher({ inherited: {
    UO_ADMIN_PORT: '2596', uo_admin_pass: 'private', UO_CONTROL_TOKEN: 'private', UO_ADMIN_USER: 'shard-owner',
    UO_TCP_PORT: '2594', UO_BOOTSTRAP_ADMIN_PASSWORD: 'private',
  } });
  const game = await handlers.get('start-service')(null, {
    id: 'server', envOverride: {
      UO_HOST: '0.0.0.0', UO_PORT: String(gamePort),
      UO_BOOTSTRAP_ADMIN_PASSWORD: 'a-long-bootstrap-secret',
    }, options: {},
  });
  assert.equal(game.ok, true);
  assert.equal(children[0].options.env.UO_DEV_AUTO_ACCEPT, '0');
  assert.equal(children[0].options.env.UO_BOOTSTRAP_ADMIN_PASSWORD, 'a-long-bootstrap-secret');
  assert.equal(children[0].options.env.UO_TCP_PORT, undefined);
  assert.equal(children[0].options.env.UO_ADMIN_PORT, undefined);
  assert.equal(children[0].options.env.UO_ADMIN_USER, 'shard-owner');
  assert.equal(children[0].options.env.uo_admin_pass, undefined);
  const bridge = await handlers.get('start-service')(null, {
    id: 'bridge-out', envOverride: {
      UO_BRIDGE_PORT: String(bridgePort),
      UO_BRIDGE_DEFAULT: '127.0.0.1:2594',
    }, options: {},
  });
  assert.equal(bridge.ok, true);
  assert.equal(children[1].options.env.UO_BRIDGE_ALLOW, '127.0.0.1:2594');
  assert.equal(children[1].args.at(-1), 'start');
  for (const key of ['UO_ADMIN_PORT', 'UO_ADMIN_USER', 'uo_admin_pass', 'UO_CONTROL_TOKEN', 'UO_BOOTSTRAP_ADMIN_PASSWORD']) {
    assert.equal(children[1].options.env[key], undefined);
  }
});

test('production admin inherits the selected credential without exposing it through IPC', async () => {
  const secret = 'operator-password';
  const { handlers, children } = createLauncher({ inherited: { NODE_ENV: 'production', UO_ADMIN_PASS: secret } });
  const services = handlers.get('list-services')();
  assert.ok(services.admin.fields.includes('UO_ADMIN_PASS'));
  assert.ok(!JSON.stringify(services).includes(secret));
  assert.ok(!JSON.stringify(handlers.get('defaults')()).includes(secret));
  const game = net.createServer(), admin = net.createServer();
  const envOverride = { UO_PORT: String(await listen(game)), UO_ADMIN_PORT: String(await listen(admin)) };
  await Promise.all([game, admin].map(server => new Promise(resolve => server.close(resolve))));
  assert.equal((await handlers.get('start-service')(null, { id: 'admin', envOverride })).ok, true);
  assert.equal(children[0].options.env.UO_ADMIN_PASS, secret);
});

test('launcher validates the character-slot limit before probing or starting a shard', async () => {
  for (const slots of ['0', '8', '1.5', 'invalid', '']) {
    const { handlers, children } = createLauncher();
    const result = await handlers.get('start-service')(null, {
      id: 'server', envOverride: { UO_CHARACTER_SLOTS: slots }, options: {},
    });
    assert.equal(result.ok, false);
    assert.match(result.error, /UO_CHARACTER_SLOTS/);
    assert.equal(children.length, 0);
  }
  for (const slots of ['1', '7']) {
    const probe = net.createServer();
    const port = await listen(probe);
    await new Promise((resolve) => probe.close(resolve));
    const { handlers, children } = createLauncher();
    const result = await handlers.get('start-service')(null, {
      id: 'server', envOverride: { UO_PORT: String(port), UO_CHARACTER_SLOTS: slots }, options: {},
    });
    assert.equal(result.ok, true);
    assert.equal(children[0].options.env.UO_CHARACTER_SLOTS, slots);
  }
});

test('launcher stops a server through its private control token and preserves it on rejection', async () => {
  const probe = net.createServer();
  const port = await listen(probe);
  await new Promise((resolve) => probe.close(resolve));
  const { handlers, children } = createLauncher();
  const started = await handlers.get('start-service')(null, {
    id: 'server', envOverride: { UO_PORT: String(port) }, options: {},
  });
  assert.equal(started.ok, true);
  assert.equal(children.length, 1);
  const { options, child } = children[0];
  assert.match(options.env.UO_CONTROL_TOKEN, /^[0-9a-f]{64}$/);

  let accepted = false;
  const control = createServer((request, response) => {
    assert.equal(request.url, '/internal/shutdown');
    assert.equal(request.method, 'POST');
    assert.equal(request.headers.authorization, `Bearer ${options.env.UO_CONTROL_TOKEN}`);
    response.writeHead(accepted ? 202 : 401).end();
    if (accepted) setTimeout(() => stopFakeChild(child), 20);
  });
  await listen(control, port);
  try {
    const rejected = await handlers.get('stop-service')(null, { id: 'server' });
    assert.equal(rejected.ok, false);
    assert.equal(child.exitCode, null);
    accepted = true;
    const stopped = await handlers.get('stop-service')(null, { id: 'server' });
    assert.equal(stopped.ok, true);
    assert.equal(child.exitCode, 0);
  } finally {
    await new Promise((resolve) => control.close(resolve));
  }
});

test('launcher uses the configured IPv6 loopback address for graceful shutdown', async (context) => {
  const probe = net.createServer();
  let port;
  try { port = await listen(probe, 0, '::1'); }
  catch { context.skip('IPv6 loopback is unavailable'); return; }
  await new Promise((resolve) => probe.close(resolve));
  const { handlers, children } = createLauncher();
  const started = await handlers.get('start-service')(null, {
    id: 'server', envOverride: { UO_HOST: '::1', UO_PORT: String(port) }, options: {},
  });
  assert.equal(started.ok, true);
  const { child, options } = children[0];
  const control = createServer((request, response) => {
    assert.equal(request.headers.authorization, `Bearer ${options.env.UO_CONTROL_TOKEN}`);
    response.writeHead(202).end();
    setTimeout(() => stopFakeChild(child), 20);
  });
  await listen(control, port, '::1');
  try {
    const stopped = await handlers.get('stop-service')(null, { id: 'server' });
    assert.equal(stopped.ok, true);
  } finally {
    await new Promise((resolve) => control.close(resolve));
  }
});

test('concurrent start requests spawn a service only once', async () => {
  const probe = net.createServer();
  const port = await listen(probe);
  await new Promise((resolve) => probe.close(resolve));
  const { handlers, children } = createLauncher();
  const start = () => handlers.get('start-service')(null, {
    id: 'server', envOverride: { UO_PORT: String(port) }, options: {},
  });
  const results = await Promise.all([start(), start()]);
  assert.equal(results.filter((result) => result.ok).length, 1);
  assert.equal(children.length, 1);
  assert.match(results.find((result) => !result.ok).error, /already running/);
});

test('stop all cancels a queued launch before spawning a process', async () => {
  const { handlers, children } = createLauncher();
  const start = handlers.get('start-service')(null, { id: 'deps-install', options: {} });
  const stop = handlers.get('stop-all')();
  assert.equal((await start).ok, false);
  assert.equal((await stop).ok, true);
  assert.equal(children.length, 0);
});

test('admin readiness probe supports IPv6 loopback and rejects external targets', async (context) => {
  const listener = createServer((_request, response) => response.end('ready'));
  let port;
  try { port = await listen(listener, 0, '::1'); }
  catch { context.skip('IPv6 loopback is unavailable'); return; }
  try {
    const { handlers } = createLauncher();
    const probe = handlers.get('probe-http');
    assert.equal((await probe(null, { url: `http://[::1]:${port}/healthz` })).ok, true);
    assert.equal((await probe(null, { url: 'https://example.com/' })).ok, false);
  } finally {
    await new Promise((resolve) => listener.close(resolve));
  }
});

test('Unix shutdown targets the service process group so pnpm children cannot outlive the launcher', async () => {
  const { handlers, children, signals } = createLauncher({ platform: 'linux' });
  const started = await handlers.get('start-service')(null, { id: 'deps-install', options: {} });
  assert.equal(started.ok, true);
  assert.equal(children[0].options.detached, true);
  const stopped = await handlers.get('stop-service')(null, { id: 'deps-install' });
  assert.equal(stopped.ok, true);
  assert.deepEqual(signals, [{ pid: -children[0].child.pid, signal: 'SIGTERM' }]);
});
