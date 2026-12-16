import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { parseArgs } from 'node:util';
import { loadWorldSnapshotSync } from '../../apps/server/src/world/sqlite-store.js';
import { Participant, waitFor } from './mixed-shard-clients.mjs';

const { values } = parseArgs({
  options: {
    groups: { type: 'string', default: '1' },
    rounds: { type: 'string', default: '12' },
    save: { type: 'boolean' },
  },
});
const groups = Number(values.groups),
  rounds = Number(values.rounds);
assert.ok(Number.isInteger(groups) && groups >= 1 && groups <= 26, '--groups must be 1..26');
assert.ok(Number.isInteger(rounds) && rounds >= 1 && rounds <= 255, '--rounds must be 1..255');
const host = '127.0.0.1';
const controlToken = randomBytes(32).toString('hex');
const saveDir = mkdtempSync(join(tmpdir(), 'nodeuo-mixed-shard-'));
const kinds = ['tcp', 'ws', 'nodeuo'];
const identities = Array.from({ length: groups }, (_, i) =>
  kinds.map((transport, j) => ({
    transport,
    name: 'Walker ' + String.fromCharCode(65 + j, 97 + i),
    username: transport + '-audit-' + i,
    password: randomBytes(12).toString('hex'),
  })),
).flat();
const metrics = Object.fromEntries(
  kinds.map((kind) => [kind, { create: [], reconnect: [], ping: [], move: [], status: [], skills: [] }]),
);
const samples = [];
const report = {
  ok: false,
  groups,
  clients: identities.length,
  rounds: 0,
  autosaves: 0,
  worldAcks: 0,
  worldDeltas: 0,
  rejected: 0,
};
let server;
let clients = [];
function stats(numbers) {
  const ordered = [...numbers].sort((a, b) => a - b);
  const at = (q) => Number((ordered[Math.ceil(q * ordered.length) - 1] ?? 0).toFixed(3));
  return { count: numbers.length, p50: at(0.5), p95: at(0.95), p99: at(0.99), max: at(1) };
}
async function start() {
  const probe = net.createServer().listen(0, host);
  await once(probe, 'listening');
  const tcpPort = probe.address().port;
  await new Promise((resolve) => probe.close(resolve));
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !/^(UO_|NODEUO_|NODE_OPTIONS$)/i.test(name)),
  );
  Object.assign(env, {
    UO_ADMIN_USER: identities[2].username,
    UO_BOOTSTRAP_ADMIN_PASSWORD: identities[2].password,
    UO_HOST: host,
    UO_TCP_HOST: host,
    UO_TCP_PORT: String(tcpPort),
    UO_PORT: '0',
    UO_ALLOW_EPHEMERAL_PORT: '1',
    UO_SAVE_DIR: saveDir,
    UO_SCRIPT_WATCH: '0',
    UO_DEV_AUTO_ACCEPT: '1',
    UO_CONTROL_TOKEN: controlToken,
    UO_HUFFMAN: '1',
    UO_LOG_PACKETS: '0',
    NODE_ENV: 'development',
    UO_SAVE_INTERVAL_MS: values.save ? '30000' : '0',
  });
  const child = spawn(
    process.execPath,
    ['--import', './tools/audit/mixed-shard-telemetry.mjs', 'apps/server/src/main.js'],
    { env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe', 'ipc'] },
  );
  const current = (server = { child, tcpPort, output: '' });
  child.on('error', (error) => {
    current.error = error;
  });
  child.on('message', (message) => {
    if (message.type === 'telemetry') samples.push(message.sample);
  });
  function capture(chunk) {
    current.output = (current.output + chunk.toString()).slice(-256000);
  }
  child.stdout.on('data', capture);
  child.stderr.on('data', capture);
  await waitFor(
    () => {
      if (current.error) throw current.error;
      if (child.exitCode != null) throw new Error('Shard startup failed');
      if (!current.output.includes('[uo-node] ready in ')) return false;
      current.port = Number(/listening on ws:\/\/[^\s:]+:(\d+)/.exec(current.output)?.[1]);
      return current.port;
    },
    'server readiness',
    45000,
  );
}
async function connect(reconnect) {
  clients = identities.map((id) => new Participant(id, metrics[id.transport]));
  await Promise.all(clients.map((client) => client.enter(server, reconnect)));
}
async function encounters() {
  // Only one administrator is provisioned. The TCP and WS players act through
  // ordinary game packets and receive no elevated permissions.
  const [buyer, opponent, staff] = clients;
  const encounters = (report.encounters = {});
  staff.speak('[vendor provisioner');
  await sleep(200);
  encounters.purchase = await buyer.buy();
  encounters.pvpSwingMs = await opponent.swing(buyer.identity.serial);
  encounters.teleportMs = await staff.teleport({ x: 1630, y: 1680, z: 10 });
  staff.received.delete(0x78);
  staff.speak('[mobs crimson-dragon');
  const boss = (await staff.take(0x78)).packet;
  encounters.bossSwingMs = await staff.swing(new DataView(boss.buffer).getUint32(3));
  encounters.returnMs = await staff.teleport(staff.spawn);
}
async function stop() {
  for (const client of clients) {
    if (client.identity.transport === 'nodeuo')
      assert.ok(client.worldAcks > 0, 'Missing negotiated world updates');
    report.worldAcks += client.worldAcks;
    report.worldDeltas += client.worldDeltas;
    report.rejected += client.rejected;
  }
  await Promise.all(clients.map((client) => client.close()));
  clients = [];
  const response = await fetch(`http://${host}:${server.port}/internal/shutdown`, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + controlToken },
    signal: AbortSignal.timeout(5000),
  });
  assert.equal(response.status, 202);
  await waitFor(() => server.child.exitCode != null || server.child.signalCode != null, 'shutdown', 30000);
  assert.equal(server.child.exitCode, 0);
  assert.ok(server.output.includes('[uo-node] final save written'));
  server = undefined;
}
function inventory() {
  const { snapshot } = loadWorldSnapshotSync(saveDir);
  const purchase = report.encounters.purchase;
  const item = snapshot.items.find((row) => row.serial === purchase.serial);
  assert.equal(item?.itemId, purchase.itemId);
  assert.ok(
    snapshot.items.some((row) => row.serial === item.parent && row.parent === identities[0].serial),
    'buyer must retain delivery in backpack',
  );
  return identities.map(({ serial, name }) => {
    const mob = snapshot.mobiles.find((m) => m.serial === serial);
    assert.equal(mob?.name, name);
    const items = snapshot.items
      .filter((item) => item.parent === serial)
      .map((item) => item.serial)
      .sort((a, b) => a - b);
    assert.ok(items.length >= 3, 'equipped inventory not persisted');
    return { serial, items };
  });
}
try {
  await start();
  await connect(false);
  await encounters();
  const walkingAt = Date.now();
  const deadline = walkingAt + 50000;
  while (report.rounds < rounds || (values.save && !report.autosaves)) {
    if (report.rounds >= rounds && Date.now() > deadline) throw new Error('Expected interval save');
    await sleep(450);
    await Promise.all(clients.map((client) => client.step(report.rounds)));
    report.rounds++;
    report.autosaves = (server.output.match(/auto-saved \(interval;/g) ?? []).length;
  }
  // Skip the first report after the encounters; it also covers setup.
  const walking = samples.filter(s=>s.at>=walkingAt && Number.isFinite(s.intervalP99Ms)).slice(1);
  report.walkingIntervals = stats(walking.map(s=>s.intervalP99Ms));
  await stop();
  const saved = inventory();
  await start();
  await connect(true);
  await sleep(450);
  await Promise.all(clients.map((client) => client.step(0)));
  await stop();
  assert.deepEqual(inventory(), saved);
  report.byTransportMs = Object.fromEntries(
    kinds.map((kind) => [
      kind,
      Object.fromEntries(Object.entries(metrics[kind]).map(([key, arr]) => [key, stats(arr)])),
    ]),
  );
  report.profiler = Object.fromEntries(
    ['eventLoopP99Ms', 'gcP99Ms', 'rssBytes', 'heapUsedBytes', 'eventLoopUtilizationPercent'].map((key) => [
      key,
      stats(samples.map((s) => s[key])),
    ]),
  );
  assert.ok(report.worldDeltas > 0, 'Missing negotiated world deltas');
  assert.equal(report.rejected, 0, 'Unexpected movement rejection');
  report.ok = true;
} catch (error) {
  if (server)
    console.error(
      server.output
        .split('\n')
        .filter((line) => /error|failed|warn/i.test(line))
        .slice(-8)
        .join('\n')
        .replaceAll(controlToken, '***'),
    );
  throw error;
} finally {
  await Promise.allSettled(clients.map((client) => client.close()));
  if (server?.child.pid && server.child.exitCode == null && server.child.signalCode == null) {
    server.child.kill('SIGKILL');
    await waitFor(() => server.child.exitCode != null || server.child.signalCode != null, 'child cleanup');
  }
  rmSync(saveDir, { recursive: true, force: true, maxRetries: 4 });
  mkdirSync('artifacts/audit', { recursive: true });
  writeFileSync('artifacts/audit/mixed-shard.json', JSON.stringify(report, null, 2) + '\n');
  console.log(report);
}
