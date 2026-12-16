import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { World } from '../../apps/server/src/world/world.js';
import * as items from '../../apps/server/src/world/items.js';
import {
  loadWorldSync,
  saveWorldSync,
  serializeItem,
  serializeMobile,
  serializeWorldMeta,
} from '../../apps/server/src/world/persistence.js';
import { createWorldMutationJournal } from '../../apps/server/src/world/mutation-journal.js';
import { replaceAccountsSync, verifyWorldDatabaseSync } from '../../apps/server/src/world/sqlite-store.js';
import { createRehearsedBackup } from '../../apps/server/src/admin/backup-rehearsal.js';
import { HouseRegistry } from '../../apps/server/src/systems/housing/houses.js';
import { scanWorldIntegrity } from '../../apps/server/src/systems/operational-diagnostics.js';
import { resolveItemType } from '../../apps/server/src/world/item-types.js';
import { createScriptGameApi } from '../../apps/server/src/script-game-api.js';
import { trade } from '../../apps/server/src/net/handlers.js';
import registerVendor from '../../apps/scripts/src/npcs/vendors/vendor.js';
import buildDeed, {
  mintHouseTransferDeed,
} from '../../apps/scripts/src/items/scripts/tools/house-transfer-deed.js';
import { syncRegistryHouseToMulti } from '../../apps/scripts/src/commands/housing/multi-house-bridge.js';

const location = { x: 1500, y: 1600, z: 0, map: 1 };
const noop = () => {};
const apiFor = (world, houses) => ({ world, houses, items, game: createScriptGameApi({ world }) });

function seed(dir) {
  const world = new World();
  const houses = new HouseRegistry();
  houses.attachWorld(world);
  const player = (name) =>
    Object.assign(world.createMobile({ ...location, name }), {
      isPlayer: true,
      accountName: name.toLowerCase(),
      str: 100,
    });
  const a = player('Alice'),
    b = player('Bob');
  const vendor = world.createMobile({ ...location, name: 'Merchant' });
  vendor.vendorKind = 'provisioner';
  world.createItem({ itemId: 0x1517, parent: vendor.serial, layer: 5 });
  const pack = (mob) => world.createItem({ itemId: 0xe75, gumpId: 0x3c, layer: 21, parent: mob.serial });
  const pa = pack(a),
    pb = pack(b);
  const gold = world.createItem({ itemId: 0xeed, amount: 100, parent: pa.serial });
  const otherGold = world.createItem({ itemId: 0xeed, amount: 7, parent: pb.serial });
  const cloth = world.createItem({ itemId: 0xf95, amount: 1, parent: pb.serial });
  const anchor = world.createItem({
    ...location,
    itemId: 0x80,
    _multiAnchor: true,
    _multi: 100,
    _multiInstance: 91,
  });
  const house = houses.place(a, {
    x1: 1500,
    y1: 1600,
    x2: 1506,
    y2: 1606,
    map: 1,
    multiId: 100,
    multiInstance: 91,
    multiSerial: anchor.serial,
  });
  const api = apiFor(world, houses);
  syncRegistryHouseToMulti(api, house);
  const deed = mintHouseTransferDeed(api, house, a, b);
  assert.ok(deed && deed.houseId === house.id && deed.fromSerial === a.serial);
  // Force the full reconciliation to spill pages before the commit barrier.
  for (let i = 0; i < 512; i++) world.createItem({ ...location, x: i + 1, itemId: 0x81, name: 'Stone wall' });
  saveWorldSync(world, dir);
  replaceAccountsSync(
    dir,
    [a, b].map((mob) => ({
      username: mob.accountName,
      created: new Date().toISOString(),
      accessLevel: 'Player',
      banned: false,
      characters: [{ name: mob.name, mobileSerial: mob.serial }],
    })),
  );
  return Object.fromEntries(
    Object.entries({ a, b, pa, pb, vendor, gold, otherGold, cloth, anchor, deed }).map(([name, entity]) => [
      name,
      entity.serial,
    ]),
  );
}

function readWorld(dir) {
  const world = new World();
  assert.ok(loadWorldSync(world, dir));
  const houses = new HouseRegistry();
  houses.attachWorld(world);
  assert.equal(houses.restoreSnapshot(world._persistedHouses), 1);
  return { world, houses };
}

async function mutate({ dir, scenario, ids }) {
  const { world, houses } = readWorld(dir);
  const makeState = (id) => {
    const mobile = world.mobiles.get(id);
    const state = {
      mobile,
      ctx: { world },
      accountName: mobile.accountName,
      account: { accessLevel: 'Player' },
      openContainers: new Set(),
      send: noop,
      sendSystemMessage: noop,
    };
    mobile.client = state;
    return state;
  };
  const a = makeState(ids.a),
    b = makeState(ids.b);
  const api = apiFor(world, houses);
  let vendor;
  if (scenario === 'purchase') {
    registerVendor({
      ...api,
      itemTypes: { resolve: resolveItemType },
      commands: { register: noop, unregister: noop },
      vendors: {
        register: (binding) => {
          vendor = binding;
        },
      },
      protocol: { mobileIncoming: noop, containerContentUpdate: noop, removeEntity: noop },
      ai: { registerBehavior: noop, unregisterBehavior: noop, attach: noop },
    });
  }
  const journal =
    scenario === 'save'
      ? null
      : createWorldMutationJournal(dir, {
          enabled: true,
          flushIntervalMs: 60000,
          serializeItem,
          serializeMobile,
          serializeMeta: serializeWorldMeta,
        }).attach(world);
  const gold = world.items.get(ids.gold),
    cloth = world.items.get(ids.cloth);
  switch (scenario) {
    case 'purchase': {
      const row = vendor.listStock().find((entry) => entry.description === 'bandage');
      vendor.onBuy(a, [{ serial: row.serial, amount: 3 }], new Map([[row.serial, 2]]));
      assert.equal(gold.amount, 94);
      break;
    }
    case 'trade':
    case 'staged': {
      const session = trade.open(a, b);
      items.setItemParent(world, gold, session.containerA);
      items.setItemParent(world, cloth, session.containerB);
      session.itemsA.add(gold.serial);
      session.itemsB.add(cloth.serial);
      if (scenario === 'trade') assert.ok(trade.commit(session));
      break;
    }
    case 'move': {
      assert.ok(items.splitStack(world, gold, 35));
      items.setItemParent(world, gold, ids.pb);
      assert.equal(items.mergeStacks(world, world.items.get(ids.otherGold), gold).amount, 42);
      break;
    }
    case 'house':
      buildDeed(api).onUse(world, world.items.get(ids.deed), b.mobile);
      assert.equal(houses.get(1).ownerSerial, ids.b);
      assert.ok(!world.items.has(ids.deed));
      break;
    case 'save':
      items.setItemParent(world, gold, ids.pb);
      items.setItemParent(world, cloth, ids.pa);
      break;
    default:
      throw new Error('Unknown drill scenario');
  }
  fs.writeFileSync(path.join(dir, 'armed'), '1', { flag: 'wx' });
  // One ordinary row fits. Any split operation will be visible after a kill
  // immediately following the first actual SQLite commit.
  if (journal) await journal.flushAsync(1);
  else saveWorldSync(world, dir);
  throw new Error('Writer did not reach the SQLite barrier');
}

async function stopChild(options) {
  const probe = new URL('./recovery-stop.mjs', import.meta.url);
  const child = spawn(process.execPath, ['--import', probe.href, fileURLToPath(import.meta.url)], {
    stdio: ['ignore', 'ignore', 'pipe'],
    windowsHide: true,
    env: {
      TEMP: options.dir,
      TMPDIR: options.dir,
      SystemRoot: process.env.SystemRoot,
      NODEUO_RECOVERY_CHILD: JSON.stringify(options),
    },
  });
  let errors = '';
  child.stderr.setEncoding('utf8').on('data', (data) => {
    errors = (errors + data).slice(-1800);
  });
  const marker = path.join(options.dir, 'stopped.json');
  const reason = await new Promise((resolve, reject) => {
    let reached = false;
    const poll = setInterval(() => {
      if (!reached && fs.existsSync(marker) && fs.statSync(marker).size) {
        reached = true;
        child.kill('SIGKILL');
      }
    }, 15);
    const timer = setTimeout(() => child.kill('SIGKILL'), 30000);
    const cleanup = () => {
      clearInterval(poll);
      clearTimeout(timer);
    };
    child.once('error', (error) => {
      cleanup();
      reject(error);
    });
    child.once('close', (code, signal) => {
      cleanup();
      resolve({ code, signal, reached });
    });
  });
  assert.ok(reason.reached && reason.signal === 'SIGKILL', JSON.stringify(reason) + ' ' + errors);
  assert.deepEqual(JSON.parse(fs.readFileSync(marker, 'utf8')), {
    boundary: options.boundary,
    main: options.main,
    inTransaction: options.boundary === 'before',
  });
  if (options.boundary === 'after')
    assert.ok(fs.statSync(path.join(options.dir, 'world.sqlite-wal')).size > 0);
}

function check({ dir, ids, scenario, boundary }) {
  const { world, houses } = readWorld(dir);
  assert.ok(verifyWorldDatabaseSync(dir).ok);
  const integrity = scanWorldIntegrity(world);
  assert.ok(integrity.ok, JSON.stringify(integrity.counts));
  const applied = boundary === 'after' ? scenario : 'none';
  const swap = applied === 'trade' || applied === 'save';
  const packs = [ids.pa, ids.pb];
  const count = (id) =>
    packs.map((pack) =>
      [...items.containerChildren(world, pack)]
        .filter((item) => item.itemId === id)
        .reduce((sum, item) => sum + item.amount, 0),
    );
  const balances = swap
    ? [0, 107]
    : applied === 'purchase'
      ? [94, 7]
      : applied === 'move'
        ? [65, 42]
        : [100, 7];
  assert.deepEqual(count(0xeed), balances);
  assert.deepEqual(count(0xe21), applied === 'purchase' ? [3, 0] : [0, 0]);
  assert.equal(world.items.get(ids.cloth)?.parent, swap ? ids.pa : ids.pb);
  assert.equal(world.items.get(ids.pa)?.parent, ids.a);
  assert.equal(world.items.get(ids.pb)?.parent, ids.b);
  const owner = applied === 'house' ? ids.b : ids.a;
  assert.equal(houses.get(1).ownerSerial, owner);
  assert.equal(world.items.has(ids.deed), applied !== 'house');
  assert.equal(world.items.get(ids.anchor)?._multiAcl?.owner?.serial, owner);
  assert.equal(world.items.get(ids.anchor)?._multiOwner?.serial, owner);
  const total = [...world.items.values()]
    .filter((i) => i.itemId === 0xeed)
    .reduce((sum, i) => sum + i.amount, 0);
  assert.equal(total, balances[0] + balances[1]);
  assert.ok(world.serial.nextItem > Math.max(...world.items.keys()));
}

export async function drillTransactions(root) {
  const seedDir = path.join(root, 'transactions');
  const ids = seed(seedDir);
  const name = 'world.sqlite.backup.1';
  const report = await createRehearsedBackup(seedDir, name);
  assert.ok(report.ok, JSON.stringify(report));
  assert.deepEqual(report.rehearsal.ownership, { accounts: 2, characters: 2, houses: 1, invalid: 0 });
  const results = [];
  for (const scenario of ['purchase', 'trade', 'staged', 'move', 'house', 'save']) {
    for (const boundary of ['before', 'after']) {
      const dir = path.join(root, scenario + '-' + boundary);
      fs.mkdirSync(dir);
      fs.copyFileSync(path.join(seedDir, name), path.join(dir, 'world.sqlite'));
      const options = { dir, ids, scenario, boundary, main: scenario === 'save' };
      await stopChild(options);
      check(options);
      results.push(scenario + '-' + boundary);
    }
    console.log('Recovery OK: ' + scenario + ' before and after SQLite COMMIT');
  }
  return results;
}

if (process.env.NODEUO_RECOVERY_CHILD && process.argv[1] === fileURLToPath(import.meta.url)) {
  await mutate(JSON.parse(process.env.NODEUO_RECOVERY_CHILD));
}
