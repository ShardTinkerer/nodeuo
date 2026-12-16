import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import { waitFor } from './mixed-shard-clients.mjs';

export function matchesPositions(view, rows) {
  return rows.every(([id, x, y, z, map]) => {
    const p = view.positions.get(id);
    return p && p.x === x && p.y === y && p.z === z && p.map === map;
  });
}

function collect(client) {
  const view = { positions: new Map(), removed: new Map(), stale: new Set() };
  client.observeWorld = (row) => {
    if (row.type !== 'item' && !row.removed) return;
    const id = row.serial;
    if (row.removed) {
      view.removed.set(id, (view.removed.get(id) ?? 0) + 1);
      view.positions.delete(id);
    } else if (row.components?.position) {
      if (view.removed.has(id) && !row.components.appearance && !view.positions.has(id)) view.stale.add(id);
      view.positions.set(id, row.components.position);
    }
  };
  return view;
}

export async function slowProbe(server, clients) {
  const [a, b] = clients.filter((c) => c.identity.transport === 'nodeuo');
  const slow = collect(a),
    fast = collect(b);
  const serials = [a.identity.serial, b.identity.serial];
  let reply;
  const receive = (msg) => {
    if (msg.type === 'fixture-result') reply = msg;
  };
  server.child.on('message', receive);
  const ask = async (action) => {
    reply = null;
    server.child.send({ type: 'fixture', action, serials });
    const { value, error } = await waitFor(() => reply, 'fixture ' + action);
    if (error) throw Error(error);
    return value;
  };
  try {
    const initial = await ask('prepare');
    await waitFor(
      () => matchesPositions(fast, initial.rows) && matchesPositions(slow, initial.rows),
      'initial item set',
      6000,
    ).catch((error) => {
      const first = initial.rows.find((row) => !matchesPositions(slow, [row]));
      throw Error(
        error.message +
          ' ' +
          JSON.stringify({
            slow: slow.positions.size,
            fast: fast.positions.size,
            first,
            got: slow.positions.get(first?.[0]),
          }),
      );
    });
    // Let both token buckets refill after publishing the initial scene.
    await sleep(2200);
    const start = performance.now();
    const moved = await ask('hold');
    const [gone, back] = moved.rows.map((row) => row[0]);
    await waitFor(() => matchesPositions(fast, moved.rows), 'unlimited viewer', 4500);
    const fastMs = performance.now() - start;
    assert.ok(!matchesPositions(slow, moved.rows), 'throttle did not produce visible lag');
    const blocked = await ask('change');
    assert.ok(blocked.evictions > 0, 'no position eviction');
    assert.equal(blocked.healthyEvictions, 0);
    await waitFor(
      () => [slow, fast].every((view) => view.removed.has(gone) && view.removed.has(back)),
      'reliable removals',
      4000,
    );
    const latest = await ask('return');
    await waitFor(() => matchesPositions(fast, latest.rows), 'return on healthy viewer');
    const release = performance.now();
    const waiting = await ask('resume');
    assert.ok(waiting.pending > 0, 'viewer drained before release');
    await waitFor(() => matchesPositions(slow, latest.rows), 'position convergence', 5000);
    const catchUpMs = performance.now() - release;
    assert.ok(catchUpMs <= 5000);
    await sleep(200);
    const status = await ask('status');
    assert.ok(status.repaired > 0 && !status.active, 'incomplete recovery');
    assert.equal(status.healthyEvictions, 0);
    for (const view of [fast, slow]) {
      assert.equal(view.stale.size, 0, 'position arrived before re-entry');
      assert.ok(!view.positions.has(gone), 'removed item appeared again');
      assert.ok(matchesPositions(view, latest.rows), 'late stale position');
    }
    await ask('cleanup');
    return {
      ...status,
      records: latest.rows.length,
      fastMs,
      catchUpMs,
      waiting: waiting.pending,
      removed: 1,
      returned: 1,
    };
  } finally {
    server.child.off('message', receive);
    a.observeWorld = b.observeWorld = undefined;
  }
}
