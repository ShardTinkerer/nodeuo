import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, resolve, sep } from 'node:path';
import WebSocket from '../../apps/server/node_modules/ws/wrapper.mjs';
import { NetClient } from '../../apps/client/src/net/net-client.js';
import { decodeCharacterList, decodePlayServerAck } from '../../apps/client/src/net/incoming.js';
import { buildAccountLogin, buildCreateCharacter, buildDeleteCharacter, buildGameLogin,
  buildLoginSeed, buildPlayCharacter, buildPlayServer } from '../../apps/client/src/net/outgoing.js';
import { loadAccountsSync, loadWorldSnapshotSync } from '../../apps/server/src/world/sqlite-store.js';

// Supply the browser-compatible WebSocket surface for this Node audit.
globalThis.WebSocket = WebSocket;

// Exercise the deployed entrypoint and the production browser transport.
// A long periodic-save cadence makes crash recovery depend on the character
// transaction, rather than accidentally passing because an autosave ran.
const saveDir = mkdtempSync(join(tmpdir(), 'nodeuo-characters-e2e-'));
const username = 'character-audit';
const password = randomBytes(16).toString('hex');
const controlToken = randomBytes(32).toString('hex');
const activeClients = new Set();
let running;
let generations = 0;
const { version } = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8'));
const report = { release: version, ok: false, startedAt: new Date().toISOString(), phases: [] };

async function waitFor(predicate, label, timeoutMs = 15_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const value = predicate();
    if (value) return value;
    await new Promise((done) => setTimeout(done, 20));
  }
  throw new Error(`${label} timed out${running?.child.exitCode != null ? ` (server exit ${running.child.exitCode})` : ''}`);
}

async function start(characterSlots) {
  assert.equal(running, undefined, 'previous shard must exit before restart');
  const env = { ...process.env, UO_HOST: '127.0.0.1', UO_PORT: '0',
    UO_ALLOW_EPHEMERAL_PORT: '1', UO_SAVE_DIR: saveDir, UO_SAVE_INTERVAL_MS: '0',
    UO_WAL_FLUSH_MS: '600000', UO_SCRIPT_WATCH: '0', UO_DEV_AUTO_ACCEPT: '1',
    UO_CHARACTER_SLOTS: String(characterSlots), UO_CONTROL_TOKEN: controlToken,
    UO_LOG_PACKETS: '0', NODE_ENV: 'development' };
  for (const key of ['UO_TCP_PORT', 'UO_ADMIN_PORT', 'UO_ADMIN_PASS', 'UO_BOOTSTRAP_ADMIN_PASSWORD']) delete env[key];
  const child = spawn(process.execPath, ['apps/server/src/main.js'], {
    cwd: resolve('.'), env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
  });
  running = { child, output: '', port: 0, characterSlots, generation: ++generations };
  const current = running;
  child.on('error', (error) => { current.error = error; });
  const capture = (chunk) => { current.output = (current.output + chunk.toString()).slice(-256_000); };
  child.stdout.on('data', capture);
  child.stderr.on('data', capture);
  await waitFor(() => {
    if (current.error) throw current.error;
    if (child.exitCode != null) throw new Error(`shard startup failed: ${current.output.slice(-6000)}`);
    if (!current.output.includes('[uo-node] ready in ')) return false;
    current.port = Number(/listening on ws:\/\/[^\s:]+:(\d+)/.exec(current.output)?.[1]);
    return current.port;
  }, 'shard readiness', 45_000);
  return current;
}

async function disconnect(client) {
  const socket = client?.ws;
  client?.close();
  activeClients.delete(client);
  if (socket) await waitFor(() => socket.readyState === 3, 'client disconnect', 5000);
}

async function stop(crash = false) {
  for (const client of [...activeClients]) await disconnect(client);
  const server = running;
  if (!server) return;
  if (server.child.exitCode == null && server.child.signalCode == null) {
    if (crash) server.child.kill('SIGKILL');
    else {
      const response = await fetch(`http://127.0.0.1:${server.port}/internal/shutdown`, {
        method: 'POST', headers: { Authorization: `Bearer ${controlToken}` },
        signal: AbortSignal.timeout(5000),
      });
      assert.equal(response.status, 202);
    }
    await waitFor(() => server.child.exitCode != null || server.child.signalCode != null, 'shard exit');
  }
  if (crash) assert.ok(!server.output.includes('[uo-node] final save written'), 'crash probe must bypass final save');
  else assert.equal(server.child.exitCode, 0, server.output.slice(-4000));
  report.phases.push({ generation: server.generation, characterSlots: server.characterSlots, exit: crash ? 'crash' : 'graceful' });
  running = undefined;
}

async function login() {
  const client = new NetClient();
  activeClients.add(client);
  const packets = new Map();
  for (const opcode of [0x1B, 0x55, 0x82, 0x85, 0x86, 0x8C, 0xA8, 0xA9]) {
    client.on(opcode, (packet) => {
      const rows = packets.get(opcode) ?? [];
      rows.push(packet.slice());
      packets.set(opcode, rows);
    });
  }
  const next = async (opcode, after = 0) => waitFor(() => {
    if (opcode !== 0x82 && packets.has(0x82)) throw new Error(`unexpected login refusal ${packets.get(0x82).at(-1)[1]}`);
    return packets.get(opcode)?.[after];
  }, `packet 0x${opcode.toString(16)}`);
  await client.connect(`ws://127.0.0.1:${running.port}/game`);
  client.send(buildLoginSeed());
  client.send(buildAccountLogin(username, password));
  await next(0xA8);
  client.send(buildPlayServer(0));
  const relay = decodePlayServerAck(await next(0x8C));
  client.send(buildGameLogin(relay.authKey, username, password));
  const roster = decodeCharacterList(await next(0xA9));
  await waitFor(() => client.nodeUOCharacterSlots === running.characterSlots, 'negotiated character limit');
  return { client, packets, next, roster };
}

function account() {
  return loadAccountsSync(saveDir).find((row) => row.username === username);
}

function persistedCharacter(serial) {
  const snapshot = loadWorldSnapshotSync(saveDir).snapshot;
  const mobile = snapshot.mobiles.find((row) => row.serial === serial);
  assert.ok(mobile, `character ${serial} must be durable before enter-world success`);
  const inventory = new Set([serial]);
  let changed;
  do {
    changed = false;
    for (const item of snapshot.items) {
      if (inventory.has(item.parent) && !inventory.has(item.serial)) { inventory.add(item.serial); changed = true; }
    }
  } while (changed);
  assert.ok(inventory.size > 3, 'clothes, backpack and nested possessions must persist with the character');
  return { mobile, inventory };
}

async function create(session, slot, name) {
  session.client.send(buildCreateCharacter({ slot, name }));
  const confirm = await session.next(0x1B);
  await session.next(0x55);
  const serial = new DataView(confirm.buffer, confirm.byteOffset, confirm.byteLength).getUint32(1);
  assert.equal(account().characters[slot]?.mobileSerial, serial);
  assert.equal(persistedCharacter(serial).mobile.name, name);
  await disconnect(session.client);
  return serial;
}

async function play(session, slot, name, expectedSerial) {
  session.client.send(buildPlayCharacter(name, slot));
  const confirm = await session.next(0x1B);
  await session.next(0x55);
  assert.equal(new DataView(confirm.buffer, confirm.byteOffset, confirm.byteLength).getUint32(1), expectedSerial);
  await disconnect(session.client);
}

try {
  await start(3);
  const first = await login();
  assert.ok(first.roster.characters.every((row) => !row.name));
  const aster = await create(first, 0, 'Aster');
  const second = await login();
  assert.equal(second.roster.characters[0].name, 'Aster');
  const cedar = await create(second, 2, 'Cedar');
  assert.notEqual(aster, cedar);
  const cedarInventory = persistedCharacter(cedar).inventory;
  assert.equal(account().characters[1], null, 'empty slots must retain their indices');
  await stop(true);

  await start(1);
  const limited = await login();
  assert.equal(account().characters[2].mobileSerial, cedar, 'lowering limit must preserve higher slots');
  await play(limited, 0, 'Aster', aster);
  await play(await login(), 2, 'Cedar', cedar);
  await stop();

  await start(3);
  const deletion = await login();
  assert.equal(deletion.roster.characters[2].name, 'Cedar');
  deletion.client.send(buildDeleteCharacter(2, password));
  const updated = decodeCharacterList(await deletion.next(0x86));
  assert.ok(!updated.characters[2].name, 'successful deletion must refresh the same empty slot');
  assert.equal(account().characters[2], null);
  const afterDelete = loadWorldSnapshotSync(saveDir).snapshot;
  for (const entity of [...afterDelete.mobiles, ...afterDelete.items]) {
    assert.ok(!cedarInventory.has(entity.serial), 'deleted character inventory must not survive in SQLite');
  }
  await stop(true);

  await start(3);
  const replacement = await login();
  assert.equal(replacement.roster.characters[0].name, 'Aster');
  assert.ok(!replacement.roster.characters[2].name);
  const dahlia = await create(replacement, 2, 'Dahlia');
  assert.ok(dahlia > cedar, 'crash/restart must never reuse a deleted character serial');
  await play(await login(), 0, 'Aster', aster);
  await play(await login(), 2, 'Dahlia', dahlia);
  await stop();
  await start(7);
  const expanded = await login();
  assert.equal(expanded.roster.slotCount, 7);
  const fuchsia = await create(expanded, 6, 'Fuchsia');
  assert.ok(fuchsia > dahlia);
  assert.equal(account().characters[0].mobileSerial, aster);
  assert.equal(account().characters[2].mobileSerial, dahlia);
  const clearing = await login();
  for (const [index, slot] of [0, 2, 6].entries()) {
    clearing.client.send(buildDeleteCharacter(slot, password));
    await clearing.next(0x86, index);
  }
  assert.ok(account().characters.every((entry) => !entry));
  await stop(true);
  await start(1);
  const empty = await login();
  assert.ok(empty.roster.characters.every((row) => !row.name));
  const iris = await create(empty, 0, 'Iris');
  assert.ok(iris > fuchsia, 'deleting the last character must still retain serial high-water metadata');
  await stop();
  report.ok = true;
  report.characters = { aster, deletedCedar: cedar, dahlia, fuchsia, iris };
  report.deletedEntities = cedarInventory.size;
  console.log('[audit:characters-restart] ok: sparse slots through slot 7, crash recoveries, lower/raise limit, authoritative deletion and fresh serials after an empty account');
} catch (error) {
  report.error = String(error?.stack ?? error);
  report.serverOutputTail = running?.output?.slice(-6000);
  process.exitCode = 1;
  console.error('[audit:characters-restart] failed:', error);
} finally {
  try { await stop(); }
  catch { running?.child.kill('SIGKILL'); }
  report.finishedAt = new Date().toISOString();
  mkdirSync(resolve('artifacts'), { recursive: true });
  writeFileSync(resolve('artifacts/characters-restart-e2e.json'), `${JSON.stringify(report, null, 2)}\n`);
  const temporaryRoot = resolve(tmpdir());
  const target = resolve(saveDir);
  if (!target.startsWith(`${temporaryRoot}${sep}`) || !basename(target).startsWith('nodeuo-characters-e2e-')) {
    console.error('Refusing cleanup outside the generated character-audit directory');
    process.exitCode = 1;
  } else {
    rmSync(target, { recursive: true, force: true });
  }
}
