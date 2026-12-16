import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import { sectorKeyForPosition } from '../../apps/server/src/world/sectors.js';
import { Participant } from './mixed-shard-clients.mjs';

export function verifySector(clients) {
  const keys = new Set(clients.map(({ spawn }) => sectorKeyForPosition(0, spawn.x, spawn.y)));
  assert.equal(keys.size, 1, 'participants must spawn in the same sector');
  assert.equal(new Set(clients.map((c) => c.identity.serial)).size, clients.length);
  return { x: clients[0].spawn.x >> 3, y: clients[0].spawn.y >> 3 };
}

export async function siegeEncounters(clients, spellTrace, deferred = false) {
  const sector = verifySector(clients);
  const staff = clients[2];
  const buyers = clients.filter((c) => c.identity.transport === 'tcp');
  const fighters = clients.filter((c) => c.identity.transport === 'ws');
  staff.speak('[vendor provisioner');
  await sleep(220);
  const purchases = await Promise.all(
    buyers.map(async (buyer) => ({
      ...(await buyer.buy()),
      owner: buyer.identity.serial,
    })),
  );
  assert.equal(new Set(purchases.map((p) => p.serial)).size, buyers.length, 'purchase serial reused');
  const pvpSwingsMs = await Promise.all(
    fighters.map((fighter, i) => fighter.swing(buyers[i].identity.serial)),
  );
  const opening = { sector, purchases, pvpSwingsMs };
  if (!deferred) Object.assign(opening, await dragonEncounter(staff, spellTrace));
  return opening;
}

export async function dragonEncounter(staff, spellTrace) {
  // Start adjacent, then step out of melee range before casting. A dragon
  // hit can legitimately interrupt the cast before the target cursor.
  const teleportMs = await staff.teleport({ x: 1630, y: 1680, z: 10 });
  staff.received.delete(0x78);
  staff.speak('[mobs crimson-dragon');
  const boss = new DataView((await staff.take(0x78)).packet.buffer).getUint32(3);
  const bossSwingMs = await staff.swing(boss);
  const retreatMs = await staff.teleport({ x: 1624, y: 1680, z: 10 });
  const spell = await staff.magicArrow(boss, spellTrace);
  const returnMs = await staff.teleport(staff.spawn);
  return { teleportMs, retreatMs, spell, bossSwingMs, returnMs };
}

// Rotate whole trios so every wave exercises native relay, plain WS and
// NodeUO negotiation. The other groups keep playing during each wave.
export async function relogWave(clients, server, metrics, accountFor, wave, round) {
  const groups = clients.length / 3;
  const selected = new Set();
  for (let i = 0; i < Math.max(1, Math.floor(groups / 3)); i++) {
    const first = ((wave + i) % groups) * 3;
    selected.add(first);
    selected.add(first + 1);
    selected.add(first + 2);
  }
  const start = performance.now();
  await Promise.all(
    clients.map(async (client, index) => {
      if (!selected.has(index)) return client.step(round);
      accountFor(client);
      await client.close();
      const next = (clients[index] = new Participant(client.identity, metrics[client.identity.transport]));
      await next.enter(server, true);
      assert.deepEqual(
        [next.spawn.x, next.spawn.y],
        [client.x, client.spawn.y],
        'relogin changed player location',
      );
      await next.ping();
    }),
  );
  return { count: selected.size, durationMs: performance.now() - start };
}

export function inspectPossessions(snapshot, identities, purchases) {
  const byId = new Map();
  for (const item of snapshot.items) {
    assert.ok(!byId.has(item.serial), 'duplicate item serial');
    byId.set(item.serial, item);
  }
  for (const purchase of purchases) {
    const item = byId.get(purchase.serial);
    assert.equal(item?.itemId, purchase.itemId, 'purchased art changed or item missing');
    assert.equal(byId.get(item.parent)?.parent, purchase.owner, 'purchase left its buyer backpack');
  }
  // Compare all possessions, including nested containers and stack sizes.
  const owners = new Set(identities.map(({ serial }) => serial));
  const actors = snapshot.mobiles.filter((m) => owners.has(m.serial));
  assert.equal(actors.length, identities.length, 'missing or duplicated player');
  assert.equal(new Set(actors.map((m) => m.map)).size, 1, 'players ended on different facets');
  assert.equal(
    new Set(actors.map((m) => sectorKeyForPosition(m.map, m.x, m.y))).size,
    1,
    'players left the test sector',
  );
  const inventory = [];
  for (const item of byId.values()) {
    let parent = item.parent;
    const visited = new Set();
    while (byId.has(parent)) {
      assert.ok(!visited.has(parent), 'containment cycle');
      visited.add(parent);
      parent = byId.get(parent).parent;
    }
    if (owners.has(parent))
      inventory.push([item.serial, item.itemId, item.hue, item.amount, item.parent, item.layer]);
  }
  inventory.sort((a, b) => a[0] - b[0]);
  return inventory;
}
