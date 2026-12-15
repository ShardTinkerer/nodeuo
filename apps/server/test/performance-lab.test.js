import { EventEmitter } from 'node:events';
import { describe, expect, it } from 'vitest';
import { World } from '../src/world/world.js';
import { landProvider } from '../src/world/land-provider.js';
import { nearbyClients, nearbyItems, nearbyMobiles } from '../src/world/visibility.js';
import { PerformanceLab } from '../src/systems/performance-lab.js';
import { registerPerformanceLabRoutes } from '../src/admin/performance-lab-routes.js';

describe('bounded classic movement replays', () => {
  it('replays a private world twice without touching the parent clock, provider, or shard', async () => {
    const lab = new PerformanceLab();
    const world = new World();
    const player = world.createMobile({ name: 'Private name', x: 87, y: 54 });
    const dateNow = Date.now, landAt = landProvider.landAt;
    const run = await lab.start('crossroads').done;
    expect(run.message).toBeUndefined();
    expect(run.phase).toBe('Complete');
    expect(run.result).toMatchObject({
      ok: true, displacements: 1024, stale: 0, windows: 96, pulses: { samples: 64 },
      checks: { acknowledgements: true, steps: true, broadcast: true, visibility: true, integrity: true, restored: true },
    });
    const again = await lab.start('crossroads').done;
    expect(again.result.digest).toBe(run.result.digest);
    expect(again.result.distribution).toEqual(run.result.distribution);
    expect(again.result.bytes).toBe(run.result.bytes);
    expect(again.result.cache).toEqual(run.result.cache);
    expect(again.result.trace).toHaveLength(64);
    expect(Date.now).toBe(dateNow);
    expect(landProvider.landAt).toBe(landAt);
    expect([...world.mobiles.values()]).toEqual([player]);
    expect(JSON.stringify(lab.status())).not.toContain('Private name');
    expect(lab.status().active).toBeNull();
    expect(lab.status().history).toHaveLength(2);
  }, 20_000);

  it('matches only named scenarios, rejects stale cancellation and closes on admin shutdown', async () => {
    const lab = new PerformanceLab();
    const controller = new AbortController();
    const world = new World();
    const routes = [];
    registerPerformanceLabRoutes(routes, { world, lab, signal: controller.signal });
    const snapshot = routes.find(r => r.method === 'GET').run;
    const control = body => routes.find(r => r.method === 'POST').run({ body });
    expect(snapshot().profiles.map(p=>p.id)).toEqual(expect.arrayContaining(['crossroads','market','parade','arena100','arena500','arena1000']));
    expect(control({ action: 'start', profile: '__proto__' }).error).toMatch(/listed/);
    expect(control({ action: 'start', profile: { id: 'parade' } }).error).toMatch(/listed/);
    expect(control({ action: 'invalid' }).error).toMatch(/start/);
    const start = control({ action: 'start', profile: 'parade' });
    const { id } = start.active;
    expect(control({ action: 'start', profile: 'market' }).error).toMatch(/already/);
    expect(control({ action: 'cancel', id: id + 1 }).error).toMatch(/ended/);
    const done = lab.active.done;
    expect(control({ action: 'cancel', id }).active.phase).toBe('Cancelled');
    expect((await done).phase).toBe('Cancelled');
    const next = lab.start('market');
    expect(() => lab.cancel(id)).toThrow(/ended/);
    controller.abort();
    expect((await next.done).phase).toBe('Cancelled');
    expect(() => lab.start('crossroads')).toThrow(/closing/);
  });

  it('releases failed jobs on timeout or worker crash and retains at most ten', async () => {
    const lab = new PerformanceLab({ limitMs: 10, spawnWorker() {
      const stub = new EventEmitter();
      stub.terminate = async () => { queueMicrotask(() => stub.emit('exit', 1)); };
      return stub;
    } });
    expect((await lab.start('market').done).message).toContain('Time limit');
    for (let i = 0; i < 10; i++) {
      const job = lab.start('market');
      job.worker.emit('error', Error('Synthetic failure'));
      expect((await job.done).phase).toBe('Failed');
    }
    expect(lab.status().history).toHaveLength(10);
    expect(lab.status().history.at(-1).id).toBe(2);
  });
});

describe('spatial snapshot reuse', () => {
  it('preserves item candidates on player movement but invalidates after reparenting and sector changes', () => {
    const world = new World();
    const origin = { map: 1, x: 15, y: 15 };
    const mob = world.createMobile(origin);
    const obj = world.createItem({ ...origin, itemId: 0x0eed });
    const seen = () => [...nearbyItems(world, origin, 24)].map(row => row.serial);
    world.enableSpatialIndexes();
    expect(seen()).toEqual([obj.serial]);
    const initial = world.sectors.stats().queries.itemCalls;
    for (let i = 0; i < 20; i++) {
      mob.x++;
      world.sectors.moveMobile(mob);
      expect(seen()).toEqual([obj.serial]);
    }
    expect(world.sectors.stats().queries.itemCalls).toBe(initial);
    obj.x = 40;
    world.sectors.moveItem(obj);
    expect(seen()).toEqual([]);
    obj.x = 39;
    world.sectors.moveItem(obj);
    expect(seen()).toEqual([obj.serial]);
    obj.parent = mob.serial;
    world.sectors.moveItem(obj);
    expect(seen()).toEqual([]);
    obj.parent = null;
    world.sectors.moveItem(obj);
    expect(seen()).toEqual([obj.serial]);
  });

  it('updates online-only snapshots for logins, logouts and sector crossings at the edge of a map', () => {
    const world = new World();
    const origin = { map: 0, x: 7, y: 7 };
    const mob = world.createMobile({ ...origin, x: 31 });
    const other = world.createMobile({ ...origin, x: 0, y: 0 });
    world.enableSpatialIndexes();
    world.enableOnlineMobileIndex();
    const seen = () => [...nearbyClients(world, origin, null, 24)].map(m => m.serial);
    expect(seen()).toEqual([]);
    mob.client = {};
    world.markMobileOnline(mob);
    expect(seen()).toEqual([mob.serial]);
    mob.x++;
    world.sectors.moveMobile(mob);
    expect(seen()).toEqual([]);
    mob.x = 0;
    world.sectors.moveMobile(mob);
    expect(seen()).toEqual([mob.serial]);
    world.markMobileOffline(mob);
    expect(seen()).toEqual([]);
    expect([...nearbyMobiles(world, origin, null, 24)]).toContain(other);
  });

  it('matches live iterators and exact radii for every center offset and both map boundaries', () => {
    const world = new World();
    const origin = { map: 1, x: 0, y: 0 };
    const sector = world.sectors;
    for (const [x0, y0] of [[0, 0], [168, 128], [7160, 4088]]) {
      for (let s = -28; s <= 28; s++) {
        const x = Math.min(7167, Math.max(0, x0 + s));
        const y = Math.min(4095, Math.max(0, y0 + s));
        world.createMobile({ ...origin, x, y });
        world.createItem({ ...origin, x, y, itemId: 0x0eed });
      }
      for (let offset = 0; offset < 8; offset++) {
        const x = x0 + offset, y = y0 + offset, point = { ...origin, x, y };
        for (const range of [0, 1, 8, 12, 18, 24, 25]) {
          const inside = p => Math.max(Math.abs(p.x - x), Math.abs(p.y - y)) <= range;
          expect(sector.candidateSerialsNear('mobile', 1, x, y, range)).toEqual([...sector.mobileSerialsNear(1, x, y, range)]);
          expect(sector.candidateSerialsNear('item', 1, x, y, range)).toEqual([...sector.itemSerialsNear(1, x, y, range)]);
          expect(new Set(nearbyItems(world, point, range))).toEqual(new Set([...world.items.values()].filter(inside)));
          expect(new Set(nearbyMobiles(world, point, null, range))).toEqual(new Set([...world.mobiles.values()].filter(inside)));
        }
      }
    }
  });
});
