// Per-shard samples are keyed by the connection set. The only persisted
// observations are durations, fixed labels and aggregate outcome counts.
const shards = new WeakMap();
const names = ['tcp', 'ws', 'nodeuo'];
const round = (n) => Math.round(n * 100) / 100;
export class RecentDurations {
  constructor() {
    this.values = new Float64Array(256);
    this.total = 0;
  }
  add(ms) {
    if (Number.isFinite(ms) && ms >= 0) this.values[this.total++ % this.values.length] = ms;
  }
  snapshot() {
    const n = Math.min(this.total, this.values.length);
    return { samples: n, p95: n ? round(this.values.slice(0, n).sort()[Math.ceil(n * 0.95) - 1]) : 0 };
  }
}
function record(group, phase, ms) {
  (group.times[phase] ??= new RecentDurations()).add(ms);
}
function get(connections) {
  if (!connections || typeof connections !== 'object') return;
  let groups = shards.get(connections);
  if (!groups) {
    groups = Object.fromEntries(
      names.map((name) => [
        name,
        { times: {}, ready: 0, relayed: 0, rejected: 0, abandoned: 0, blocked: 0, expired: 0 },
      ]),
    );
    shards.set(connections, groups);
  }
  return groups;
}
const transport = (s) => (s.transportKind === 'tcp' ? 'tcp' : s.nodeUOJsonTransport ? 'nodeuo' : 'ws');
export function startEntry(s, now = performance.now()) {
  const groups = get(s.ctx.connections);
  if (!groups) return;
  const group = groups[transport(s)];
  // Keep the worker counters available between login waves without
  // retaining any queued work or the accounts object.
  const queue = s.ctx.accounts?.loginWork;
  if (queue && typeof queue === 'object' && groups.work?.deref() !== queue) groups.work = new WeakRef(queue);
  if (!s._admissionAcquired) {
    group.blocked++;
    return;
  }
  s._entry = { group, phase: 'request', at: now };
}
function move(s, phase, now) {
  const current = s._entry;
  record(current.group, current.phase, now - current.at);
  current.phase = phase;
  current.at = now;
}
export function entryReceived(s, op, now = performance.now()) {
  const phase = s._entry.phase;
  if ((op === 0x80 || op === 0xcf) && phase === 'request') move(s, 'account', now);
  else if (op === 0xa0 && phase === 'selection') move(s, 'relay', now);
  else if (op === 0x91 && (phase === 'request' || phase === 'gameLogin')) move(s, 'roster', now);
  else if ((op === 0x5d || op === 0x00 || op === 0xf8) && phase === 'choice') move(s, 'character', now);
}
export function entrySent(s, op, now = performance.now()) {
  const { group, phase } = s._entry;
  if (op === 0x82) {
    group.rejected++;
    s._entry = null;
  } else if (op === 0xa8 && phase === 'account') move(s, 'selection', now);
  else if (op === 0x8c && phase === 'relay') move(s, 'gameLogin', now);
  else if (op === 0xa9 && phase === 'roster') move(s, 'choice', now);
  else if (op === 0x1b && phase === 'character') move(s, 'world', now);
  else if (op === 0x55) {
    record(group, phase, now - s._entry.at);
    group.ready++;
    s._entry = null;
  }
}
export function entryClosed(s) {
  if (!s._entry) return;
  const { group, phase } = s._entry;
  if (phase === 'gameLogin' && s.transportKind === 'tcp') group.relayed++;
  else group.abandoned++;
  s._entry = null;
}
export function entryNegotiated(s, offer, success, now = Date.now()) {
  if (offer.phase !== 'world') return;
  const group = get(s.ctx?.connections)?.nodeuo;
  if (!group) return;
  if (success) record(group, 'negotiation', now - offer.sentAt);
  else group.expired++;
}
export function loginSnapshot(connections, now = performance.now(), wall = Date.now()) {
  const groups = get(connections);
  if (!groups) return null;
  const active = {};
  const work = groups.work?.deref();
  const wait = (name, ms) => {
    const row = (active[name] ??= { waiting: 0, oldestMs: 0 });
    row.waiting++;
    row.oldestMs = Math.max(row.oldestMs, round(ms));
  };
  for (const s of connections) {
    if (s._closed) continue;
    if (s._entry) wait(s._entry.phase, now - s._entry.at);
    const offer = s._nodeUOSessionOffer;
    if (offer?.phase === 'world' && !offer.expired && offer.acceptedAt == null)
      wait('negotiation', wall - offer.sentAt);
  }
  const channels = {};
  for (const name of names) {
    const { times, ...counts } = groups[name];
    const timings = Object.fromEntries(Object.entries(times).map(([k, v]) => [k, v.snapshot()]));
    channels[name] = { ...counts, timings };
  }
  return { active, channels, work: work?.snapshot?.() ?? null };
}
