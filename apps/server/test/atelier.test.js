import { describe, it, expect, vi } from 'vitest';
import { World } from '../src/world/world.js';
import { snapshotWorld, restoreWorld } from '../src/world/persistence.js';
import {
  blueprint,
  packProject,
  unpackProject,
  createAtelier,
  recordRenderProbe,
} from '../src/systems/atelier.js';
import { registerLabRoutes } from '../src/admin/gm-land-routes.js';
import { compareWindows, parade, stopParade } from '../src/lab/exhibitions.js';
import { PerformanceLab } from '../src/systems/performance-lab.js';
const origin = { map: 1, x: 5789, y: 1218, z: 0 };
function draft() {
  return {
    id: 'forest',
    title: 'Forest',
    version: 1,
    origin,
    tiles: [
      { dx: -5, dy: 1, name: 'Light', kind: 'item', art: 0xb20 },
      { dx: 1, dy: 0, name: 'Lyra', kind: 'actor', art: 0x191 },
      { dx: 0, dy: -4, name: 'Tree', kind: 'item', art: 0xd94 },
    ],
    rule: {
      trigger: 'enter',
      condition: 'night',
      radius: 8,
      cues: [
        { at: 0, type: 'speech', text: 'Hi' },
        { at: 1, type: 'light', value: 0 },
        { at: 2, type: 'effect', value: 0x375a },
        { at: 3, type: 'quest', text: 'Find the lantern', value: 0xb20 },
      ],
    },
  };
}
function env(world = new World()) {
  const ctx = {
    world,
    connections: new Set(),
    dayNight: { currentPhase: () => 'night' },
    handlers: { refreshSurroundings: vi.fn() },
  };
  const atelier = (ctx.atelier = createAtelier(ctx));
  const read = (op, rest) => atelier.request({ op, ...rest });
  const save = (body) => {
    const { revision, hash } = read('preview', body);
    return read('apply', { ...body, revision, hash });
  };
  return { ctx, world, atelier, read, save };
}
function join(ctx) {
  const p = ctx.world.createMobile({ ...origin, name: 'Ada', body: 400 });
  p.isPlayer = true;
  const state = (p.client = {
    ctx,
    mobile: p,
    send: vi.fn(),
    sendSystemMessage: vi.fn(),
    _visibleItems: new Set(),
    _visibleMobiles: new Set(),
  });
  ctx.connections.add(state);
  return state;
}
describe('Atelier', () => {
  it('validates imports, references and tile bounds before placement', () => {
    const pkg = packProject(draft());
    expect(unpackProject(pkg)).toEqual(blueprint(draft()));
    pkg.data.tiles[0].art = 72;
    expect(() => unpackProject(pkg)).toThrow(/checksum/);
    const a = draft();
    a.tiles[0].dx = -11;
    expect(() => blueprint(a)).toThrow();
    expect(() => blueprint({ ...draft(), id: '../file' })).toThrow();
    const b = draft();
    b.tiles.push(b.tiles[0]);
    expect(() => blueprint(b)).toThrow(/Duplicate/);
  });
  it('checks preview, revision, dependencies and occupancy again on apply', () => {
    const { read, save, world } = env(),
      data = draft();
    const diff = read('preview', { data });
    const apply = () => read('apply', { data, revision: diff.revision, hash: diff.hash });
    data.title = 'Altered';
    expect(apply).toThrow(/Preview/);
    data.title = 'Forest';
    const player = world.createMobile({ ...origin, x: origin.x + 1, body: 400, name: 'Visitor' });
    expect(apply).toThrow(/occupied/);
    world.destroyMobile(player.serial);
    expect(apply().count).toBe(4);
    expect(apply).toThrow(/Preview/);
    const module = {
      ...data,
      id: 'market',
      origin: { ...origin, x: 700 },
      dependencies: [{ id: 'forest', version: 2 }],
    };
    expect(() => save({ data: module })).toThrow(/forest@2/);
    save({ data: { ...data, version: 2 } });
    save({ data: module });
    expect(() => save({ remove: true, id: 'forest' })).toThrow(/forest@2/);
    expect(read('status').projects).toHaveLength(2);
  });
  it('restores a single revision after snapshot and protects unrelated property', () => {
    const { save, world } = env(),
      data = draft();
    const keep = world.createItem({ ...origin, itemId: 0xe75, name: 'Backpack' });
    save({ data });
    save({ data: { ...data, version: 2, title: 'Cloud' } });
    const snap = snapshotWorld(world),
      copy = new World();
    restoreWorld(copy, snap);
    const b = env(copy);
    expect(b.read('export', { id: 'forest' }).data.title).toBe('Cloud');
    b.save({ history: 2 });
    expect(b.read('export', { id: 'forest' }).data.title).toBe('Forest');
    b.save({ history: 1 });
    expect([...copy.items.keys()]).toEqual([keep.serial]);
    expect(copy.mobiles.size).toBe(0);
    b.save({ history: 4 });
    expect(copy.items.size).toBe(4);
  });
  it('enters, announces, switches a light, resolves a waypoint, then removes only the stage', () => {
    const { ctx, read, save, world, atelier } = env();
    const s = join(ctx),
      data = draft();
    expect(read('simulate', { data }).passes).toBe(true);
    save({ data });
    const t = Date.now();
    const lamp = [...world.items.values()].find((e) => e.itemId === 0xb20);
    s._visibleItems.add(lamp.serial);
    atelier.tick(t);
    expect(s.send).toHaveBeenCalledTimes(1);
    atelier.tick(t + 3050);
    expect(lamp.itemId).toBe(0xb21);
    expect(s.sendSystemMessage).toHaveBeenCalledWith(expect.stringContaining('lantern'));
    s.mobile.x = lamp.x;
    s.mobile.y = lamp.y;
    atelier.tick(t + 4100);
    expect(s.sendSystemMessage).toHaveBeenCalledWith(expect.stringContaining('complete'));
    save({ remove: true, id: data.id });
    expect(world.mobiles.has(s.mobile.serial)).toBe(true);
    expect(s._visibleItems.size).toBe(0);
  });
  it('limits inspect data to the sharing player and compares real windows without renegotiation', () => {
    const { ctx, read, world } = env(),
      s = join(ctx);
    const it = world.createItem({ ...origin, x: origin.x + 32, itemId: 0xb20, movable: false, light: 1 });
    const args = { player: s.mobile.serial, serial: it.serial };
    recordRenderProbe(s, args);
    expect(s.renderProbes).toBeUndefined();
    s.mobile._nodeUOConsent = { categories: { diagnostics: true } };
    s.sceneryWindow = { across: 80, down: 80 };
    s.nodeUOProtocol = { json: true };
    expect(compareWindows(s)).toMatchObject({ standard: 0, wide: 1, missing: 0 });
    expect(s.nodeUOProtocol.json).toBe(true);
    for (let i = 0; i < 20; i++) recordRenderProbe(s, { ...args, zoom: i, extra: 'private' });
    s._visibleItems.add(it.serial);
    const r = read('inspect', args);
    expect(r).toMatchObject({ sent: true, inWindow: true, present: true, enhanced: true });
    expect(r.samples).toHaveLength(16);
    expect(r.samples[0]).not.toHaveProperty('extra');
    s.mobile._nodeUOConsent.categories.diagnostics = false;
    expect(read('inspect', args).samples).toHaveLength(0);
  });
  it('requires an administrator and publishes only the saved lab module after comparing both worlds', async () => {
    const main = env(),
      lab = env(),
      routes = [];
    main.ctx.gmLand = { request: vi.fn((op, input) => lab.atelier.request(input)) };
    registerLabRoutes(routes, main.ctx, { saveDir: 'save', scriptsDir: 'src' });
    const api = routes.find((r) => r.path.endsWith('/atelier')).run;
    const call = (body, accessLevel = 'Admin') =>
      api({ session: { accessLevel }, body: { target: 'publish', id: 'forest', ...body } });
    lab.save({ data: draft() });
    expect((await call({ op: 'preview' }, 'GM')).error).toMatch(/Admin/);
    const { hash, revision } = await call({ op: 'preview' });
    expect(main.world.items.size).toBe(0);
    lab.save({ data: { ...draft(), title: 'Change' } });
    expect((await call({ op: 'apply', hash, revision })).error).toMatch(/Preview/);
    const d = await call({ op: 'preview' });
    await call({ op: 'apply', hash: d.hash, revision: d.revision });
    expect(main.world.items.size).toBe(3);
  });
  it('plays non-destructive studies only for the chosen connection', () => {
    const { ctx } = env(),
      s = join(ctx),
      other = join(ctx),
      effect = vi.fn();
    const spells = [{ name: 'Fire', mana: 10, id: 1, soundId: 35, effect }];
    parade(s, spells);
    stopParade(s);
    expect(effect).not.toHaveBeenCalled();
    expect(s.send).toHaveBeenCalledTimes(3);
    expect(other.send).not.toHaveBeenCalled();
  });
  it('runs all three isolated arena sizes with real visibility packets', async () => {
    const lab = new PerformanceLab();
    try {
      for (const count of [100, 500, 1000]) {
        const r = await lab.start('arena' + count).done;
        expect(r.result).toMatchObject({ ok: true, stale: 0, displacements: 1536 });
      }
    } finally {
      await lab.dispose();
    }
  }, 60000);
});
