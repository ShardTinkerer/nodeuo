// Cross-process CLI mutation serialization; importing this module does not acquire a lock.
// Local filesystem / one host only. Every contender must use this protocol.
import { mkdir, readdir, readFile, writeFile, rename, unlink, rmdir } from 'node:fs/promises';
import { resolve, join, dirname } from 'node:path';
import { randomUUID, randomInt } from 'node:crypto';
import { hostname } from 'node:os';
import { performance } from 'node:perf_hooks';
import { setTimeout as delay } from 'node:timers/promises';

const SCHEMA = 'nodeuo.gfxv2-imagegen-cli-bakery-claim-v2';
const MUTATIONS = new Set(['inventory', 'shard', 'prepare', 'accept', 'reject']);
const CLAIM = /^([1-9]\d*)-([0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$/;
const HOST = hostname();

function pidState(pid) {
  try { process.kill(pid, 0); return 'alive'; }
  catch (error) { return error.code === 'ESRCH' ? 'dead' : 'unknown'; }
}

function claimIdentity(pool, name) {
  const match = CLAIM.exec(name);
  if (!match) return null;
  const pid = Number(match[1]);
  const directory = resolve(pool, name);
  if (!Number.isSafeInteger(pid) || pid > 0x7fffffff || dirname(directory) !== pool) return null;
  return { name, pid, nonce: match[2], directory };
}

async function readState(identity) {
  // Both files are immutable after publication. Prefer the positive ticket; if it
  // appears after an ENOENT read, the old choosing state merely causes extra waiting.
  for (const [filename, choosing] of [['ticket.json', false], ['owner.json', true]]) {
    let raw;
    try { raw = await readFile(join(identity.directory, filename), 'utf8'); }
    catch (error) {
      if (error.code === 'ENOENT') continue;
      return { identity, raw: null, state: null, reason: 'unreadable-' + filename, cannotPrune: true };
    }
    let state;
    try { state = JSON.parse(raw); }
    catch { return { identity, raw, state: null, reason: 'malformed-' + filename, cannotPrune: true }; }
    const valid = state.schema === SCHEMA && state.pid === identity.pid &&
      state.nonce === identity.nonce && state.uniqueID === identity.name &&
      typeof state.hostname === 'string' && typeof state.command === 'string' &&
      state.choosing === choosing && Number.isSafeInteger(state.ticket) &&
      (choosing ? state.ticket === 0 : state.ticket > 0);
    if (!valid) return { identity, raw, state: null, reason: 'invalid-' + filename, cannotPrune: true };
    if (state.hostname !== HOST)
      return { identity, raw, state: null, reason: 'different-host', cannotPrune: true };
    return { identity, raw: filename + '\n' + raw, state, reason: choosing ? 'choosing' : 'ticket' };
  }
  return { identity, raw: null, state: null, reason: 'announcing' };
}

function knownClaimFiles(identity) {
  return ['owner.json', 'ticket.json', 'owner-' + identity.nonce + '.next', 'ticket-' + identity.nonce + '.next'];
}

// Windows readers can briefly prevent deletion. Retry only the exact known claim
// operation, only EPERM/EBUSY, and never turn a live or old claim into a stale lease.
async function retryClaimIo(operation) {
  const deadline = performance.now() + 5000;
  for (;;) {
    try { return await operation(); }
    catch (error) {
      if (!['EPERM', 'EBUSY'].includes(error.code) || performance.now() >= deadline) throw error;
      await delay(Math.min(25, Math.max(1, deadline - performance.now())));
    }
  }
}

// No fixed-path takeover: this exact PID+UUID directory is never reused.
// Only an ESRCH probe, repeated after rereading the same state, permits pruning.
async function pruneDead(pool, observed) {
  const { identity } = observed;
  if (observed.cannotPrune || pidState(identity.pid) !== 'dead') return false;
  const latest = await readState(identity);
  if (latest.cannotPrune || latest.raw !== observed.raw || pidState(identity.pid) !== 'dead') return false;
  const checked = claimIdentity(pool, identity.name);
  if (!checked || checked.directory !== identity.directory || checked.nonce !== identity.nonce) return false;
  let entries;
  try { entries = await readdir(identity.directory, { withFileTypes: true }); }
  catch (error) { if (error.code === 'ENOENT') return true; throw error; }
  if (entries.some(entry => !entry.isFile() || !knownClaimFiles(identity).includes(entry.name))) return false;
  for (const entry of entries) {
    try { await retryClaimIo(() => unlink(join(identity.directory, entry.name))); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
  try { await retryClaimIo(() => rmdir(identity.directory)); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
  return true;
}

async function scan(pool, ownID) {
  const rows = [];
  for (const entry of await readdir(pool, { withFileTypes: true })) {
    if (entry.name === ownID) continue;
    const identity = entry.isDirectory() && claimIdentity(pool, entry.name);
    if (!identity) {
      rows.push({ reason: 'unrecognized-pool-entry', name: entry.name });
      continue;
    }
    let observed = await readState(identity);
    if (await pruneDead(pool, observed)) continue;
    // A simultaneous dead-claim pruner may have removed the directory.
    try { await readdir(identity.directory); }
    catch (error) { if (error.code === 'ENOENT') continue; throw error; }
    rows.push(observed);
  }
  return rows;
}

async function publishOwn(identity, state) {
  const stem = state.choosing ? 'owner' : 'ticket';
  const next = join(identity.directory, stem + '-' + identity.nonce + '.next');
  const destination = join(identity.directory, stem + '.json');
  // Each destination is published once. Never replace a file another process reads.
  try { await readFile(destination); throw new Error('Imagegen CLI lock: immutable state already exists'); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
  await writeFile(next, JSON.stringify(state) + '\n', { flag: 'wx' });
  await retryClaimIo(() => rename(next, destination));
}

async function releaseOwn(pool, identity) {
  const checked = claimIdentity(pool, identity.name);
  if (!checked || checked.directory !== identity.directory || identity.pid !== process.pid)
    throw new Error('Imagegen CLI lock: refusing mismatched own claim cleanup');
  const observed = await readState(identity);
  if (observed.cannotPrune || (observed.raw !== null && (!observed.state || observed.state.pid !== process.pid ||
      observed.state.nonce !== identity.nonce || observed.state.uniqueID !== identity.name)))
    throw new Error('Imagegen CLI lock: refusing changed owner metadata during cleanup');
  let entries;
  try { entries = await readdir(identity.directory, { withFileTypes: true }); }
  catch (error) { if (error.code === 'ENOENT') return; throw error; }
  if (entries.some(entry => !entry.isFile() || !knownClaimFiles(identity).includes(entry.name)))
    throw new Error('Imagegen CLI lock: refusing unexpected files during own cleanup');
  for (const entry of entries) {
    try { await retryClaimIo(() => unlink(join(identity.directory, entry.name))); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
  try { await retryClaimIo(() => rmdir(identity.directory)); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
}

function blockerSummary(rows) {
  return rows.slice(0, 8).map(row => ({
    claim: row.identity?.name ?? row.name, reason: row.reason,
    pid: row.identity?.pid ?? null, command: row.state?.command ?? null,
    key: row.state?.key ?? null, choosing: row.state?.choosing ?? null,
    ticket: row.state?.ticket ?? null
  }));
}

/**
 * Serialize one entire mutating CLI dispatch. Never wrap exported helpers internally:
 * accept() may call reject() and must retain the same outer lock.
 *
 * Acquisition timeout only; a live holder never expires while its mutation runs.
 * Status/unknown commands bypass the pool. Module import has no filesystem side effect.
 */
export async function withImagegenCliLock(
  { workspace, command, key = null, timeoutMs = 30000, pollIntervalMs = 50 }, run
) {
  if (typeof run !== 'function') throw new TypeError('Imagegen CLI lock: run must be a function');
  if (!MUTATIONS.has(command)) return await run();
  if (typeof workspace !== 'string' || !workspace)
    throw new TypeError('Imagegen CLI lock: workspace must be a path');
  if (!Number.isFinite(timeoutMs) || timeoutMs < 1 || timeoutMs > 3600000 ||
      !Number.isSafeInteger(pollIntervalMs) || pollIntervalMs < 1 || pollIntervalMs > 1000)
    throw new RangeError('Imagegen CLI lock: invalid acquisition timeout or poll interval');

  const pool = resolve(workspace, 'cli-write-lock-claims');
  const started = performance.now();
  const deadline = started + timeoutMs;
  await mkdir(pool, { recursive: true });
  let identity;
  // A collision is never reclaimed or reused, even if it looks stale.
  for (;;) {
    const name = process.pid + '-' + randomUUID();
    identity = claimIdentity(pool, name);
    try { await mkdir(identity.directory); break; }
    catch (error) { if (error.code !== 'EEXIST') throw error; }
    if (performance.now() >= deadline) throw new Error('Imagegen CLI lock: claim creation timed out');
  }
  let failure;
  let result;
  let cleanupFailure;
  let failed = false;
  let lastBlockers = [];
  const timeout = () => {
    const error = new Error('Imagegen CLI lock acquisition timed out for ' + command +
      (key ? ' ' + String(key).slice(0, 240) : '') + '; blockers=' + JSON.stringify(blockerSummary(lastBlockers)));
    error.code = 'ERR_IMAGEGEN_CLI_LOCK_TIMEOUT';
    error.waitedMs = Math.round(performance.now() - started);
    error.blockers = blockerSummary(lastBlockers);
    return error;
  };
  const checkDeadline = () => { if (performance.now() >= deadline) throw timeout(); };
  try {
    const state = {
      schema: SCHEMA, pid: process.pid, nonce: identity.nonce, uniqueID: identity.name,
      hostname: HOST, command, key: key === null ? null : String(key).slice(0, 240),
      startedAt: new Date().toISOString(), choosing: true, ticket: 0
    };
    await publishOwn(identity, state);
    checkDeadline();
    const choosingRows = await scan(pool, identity.name);
    let maxTicket = 0;
    for (const row of choosingRows) if (row.state) maxTicket = Math.max(maxTicket, row.state.ticket);
    if (!Number.isSafeInteger(maxTicket + 1)) throw new Error('Imagegen CLI lock: ticket overflow');
    state.ticket = maxTicket + 1;
    state.choosing = false;
    await publishOwn(identity, state);

    // This scan is AFTER our positive ticket publication. Empty/live choosing claims
    // block entry. Later contenders must observe our positive ticket before choosing.
    for (;;) {
      checkDeadline();
      const rows = await scan(pool, identity.name);
      lastBlockers = rows.filter(row => !row.state || row.state.choosing ||
        row.state.ticket < state.ticket ||
        (row.state.ticket === state.ticket && row.identity.name < identity.name));
      checkDeadline();
      if (lastBlockers.length === 0) { result = await run(); break; }
      const remaining = deadline - performance.now();
      await delay(Math.min(remaining, pollIntervalMs + randomInt(0, Math.min(pollIntervalMs, 51))));
    }
  } catch (error) {
    failed = true;
    failure = error;
    throw error;
  } finally {
    try { await releaseOwn(pool, identity); }
    catch (cleanupError) {
      if (!failed) cleanupFailure = cleanupError;
      // Preserve the original action/acquisition failure, retaining cleanup evidence.
      else if (failure && (typeof failure === 'object' || typeof failure === 'function')) {
        try { Object.defineProperty(failure, 'lockCleanupError', { value: cleanupError, enumerable: true }); }
        catch { process.stderr.write('Imagegen CLI lock cleanup also failed: ' + cleanupError.message + '\n'); }
      } else process.stderr.write('Imagegen CLI lock cleanup also failed: ' + cleanupError.message + '\n');
    }
  }
  if (cleanupFailure) throw cleanupFailure;
  return result;
}
