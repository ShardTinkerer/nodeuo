import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { World } from '../src/world/world.js';
import { restoreWorld, snapshotWorld } from '../src/world/persistence.js';
import { buildHandlers, combat } from '../src/net/handlers.js';
import { resolveStep } from '../src/world/movement.js';
import { encumbrance, canCarry } from '../src/world/weight.js';
import { regenTick, regenTickBudgeted } from '../src/regen.js';
import { apply, setListener, tickAll } from '../src/status-effects.js';
import * as corpse from '../src/corpse.js';

// Keep the real 0x02 handler and wire replies. No local MUL files are needed.
vi.mock('../src/world/movement.js', async (importOriginal) => ({
  ...await importOriginal(),
  resolveStep: vi.fn(() => 0),
}));

function fixture() {
  const world = new World();
  world._corpse = corpse;
  world._combat = combat;
  const mobile = world.createMobile({
    name: 'Runner', x: 100, y: 100, z: 0, map: 1, direction: 2,
    str: 50, dex: 50, hp: 100, hpMax: 100, stam: 50, stamMax: 50,
  });
  mobile.isPlayer = true;
  const packets = [];
  const state = mobile.client = {
    stage: 'inWorld', account: { accessLevel: 'Player' }, mobile,
    ctx: { world, config: {} },
    send: packet => packets.push(Buffer.from(packet)),
    sendSystemMessage: vi.fn(),
  };
  const handler = buildHandlers()[0x02];
  let seq = 0;
  function move(direction, dt = 0) {
    vi.advanceTimersByTime(dt);
    handler(state, Uint8Array.of(0x02, direction, ++seq, 0, 0, 0, 0));
    return packets.findLast(b => b[0] === 0x21 || b[0] === 0x22)?.[0];
  }
  const wear = (layer, weight, parent = mobile.serial) =>
    world.createItem({ itemId: 1, layer, weight, parent, gumpId: layer === 29 ? 0x3c : 0 });
  return { world, mobile, packets, move, wear };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(100_000);
});
afterEach(() => {
  setListener(null);
  vi.useRealTimers();
});

describe('accepted movement and fatigue', () => {
  it.each([[false, 200, 400], [true, 100, 200]])(
    'honours the previous step when changing gait, mounted=%s', (mounted, run, walk) => {
      const { mobile, move } = fixture();
      if (mounted) mobile.mountedFrom = 77;
      expect(move(0x82)).toBe(0x22);
      expect(move(2, run)).toBe(0x22);
      expect(move(0x82, run)).toBe(0x21);
      expect(move(0x82, walk - run)).toBe(0x22);
      expect(mobile.x).toBe(103);
    },
  );

  it('only debits actual steps and publishes the updated stamina on 0xA3', () => {
    const { mobile, packets, move } = fixture();
    expect(move(0x80)).toBe(0x22); // turn north
    resolveStep.mockReturnValueOnce(null);
    expect(move(0x80, 80)).toBe(0x21);
    expect(mobile._lastMoveAt).toBeUndefined();
    expect(mobile._staminaRecoveryAt).toBeUndefined();
    for (let i = 0; i < 10; i++) expect(move(0, 400)).toBe(0x22);
    expect(mobile.stam).toBe(49);
    expect(packets.find(b => b[0] === 0xa3).readUInt16BE(7)).toBe(49);
  });

  it('charges ordinary running by carried load, excludes bank and mount, and applies Pathfinder', () => {
    const run = (weight, pathfinder = false) => {
      const { mobile, world, move, wear } = fixture();
      const bank = wear(29, 1);
      wear(0, 1000, bank.serial);
      wear(25, 1000);
      expect(canCarry(world, mobile, 260)).toBe(true);
      const pack = wear(21, 0);
      wear(0, weight, pack.serial);
      expect(encumbrance(world, mobile).weight).toBe(14 + weight);
      if (pathfinder) mobile.specializations = { earned: 1, allocations: { pathfinder: 1 } };
      for (let i = 0; i < 10; i++) {
        expect(move(0x82, 200)).toBe(0x22);
        if (i % 5 === 4) regenTick(world, 1000);
      }
      const afterRun = mobile.stam;
      vi.advanceTimersByTime(1000);
      regenTick(world, 1000);
      expect(mobile.stam).toBe(afterRun + 1);
      return 50 - afterRun;
    };
    expect(run(0)).toBe(2);
    expect(run(261)).toBe(5);
    expect(run(261, true)).toBe(4);
  });

  it('blocks exhausted characters, allows recovery, and exempts ghosts', () => {
    const { world, mobile, move, wear } = fixture();
    mobile.stam = 1;
    const load = wear(5, 270);
    expect(move(0x82)).toBe(0x21);
    expect(mobile.stam).toBe(0);
    load.weight = 0;
    expect(move(2)).toBe(0x21);
    regenTick(world, 1000);
    expect(move(2)).toBe(0x22);
    mobile.ghost = true;
    mobile.stam = 0;
    expect(move(0x82, 400)).toBe(0x22);
  });

  it('charges only a real swing and preserves ammunition during exhaustion', () => {
    const { world, mobile, packets, wear } = fixture();
    const target = world.createMobile({ x: 104, y: 100, map: 1, hp: 100 });
    const pack = wear(21, 1);
    const arrows = world.createItem({ itemId: 0x0f3f, parent: pack.serial, amount: 5, stackable: true });
    mobile.flags |= 0x40;
    mobile._weapon = { range: 8, ammoId: arrows.itemId, speed: 30, skill: 32 };
    mobile.client.combatant = target.serial;
    mobile.stam = 2;
    for (let i = 0; i < 10; i++) combat.tick(world);
    expect(arrows.amount).toBe(5);
    expect(mobile.client.sendSystemMessage).toHaveBeenCalledTimes(1);
    mobile.stam = 3;
    combat.tick(world);
    expect(arrows.amount).toBe(4);
    expect(mobile.stam).toBe(0);
    expect(packets.find(b => b[0] === 0xa3).readUInt16BE(7)).toBe(0);
  });
});

describe('resource updates and death on a populated shard', () => {
  it('ticks a short NPC injury outside the batch without scanning the world or applying catch-up healing twice', () => {
    const world = new World();
    for (let i = 0; i < 12; i++) world.createMobile({ x: i, y: 1 });
    const npc = world.createMobile({ hp: 100, hpMax: 100 });
    const pulse = () => {
      vi.advanceTimersByTime(1000);
      return regenTickBudgeted(world, 1000, 1);
    };
    // Prime the iterator so the next ordinary visit is 14 seconds away.
    for (let i = 0; i < 14; i++) pulse();
    const scan = vi.spyOn(world.mobiles, 'values');
    npc._burnDmg = 8;
    npc._burnUntil = Date.now() + 3500;
    for (let i = 0; i < 3; i++) expect(pulse().processed).toBe(1);
    expect(npc.hp).toBe(78); // three 8 HP pulses, two 1 HP heals
    expect(scan).not.toHaveBeenCalled();
    pulse();
    expect(npc._burnUntil).toBe(0);
    expect(npc.hp).toBe(79);
    expect(world._regenEffects.size).toBe(0);
    for (let i = 0; i < 9; i++) pulse();
    expect(npc.hp).toBe(88);
    scan.mockRestore();
  });

  it('restores active NPC deadlines, handles overlapping effects and unregisters a destroyed mobile', () => {
    const source = new World();
    for (let i = 0; i < 10; i++) source.createMobile({ x: i, y: 1 });
    const npc = source.createMobile({ hp: 50, hpMax: 50 });
    npc._bleedUntil = Date.now() + 1800;
    npc._despairUntil = Date.now() + 4000;
    const world = new World();
    restoreWorld(world, JSON.parse(JSON.stringify(snapshotWorld(source))));
    const restored = world.mobiles.get(npc.serial);
    vi.advanceTimersByTime(1000);
    regenTickBudgeted(world, 1000, 1);
    expect(restored.hp).toBe(37);
    vi.advanceTimersByTime(2000);
    regenTickBudgeted(world, 2000, 1);
    expect(restored.hp).toBe(28);
    world.destroyMobile(npc.serial);
    expect(world._regenEffects.has(npc.serial)).toBe(false);
  });

  it('applies exactly one pulse when an injured mobile is due in multiple indexes', () => {
    const { world, mobile } = fixture();
    const npc = world.createMobile({ hp: 100, hpMax: 100, _bleedUntil: Date.now() + 5000 });
    mobile._bleedUntil = Date.now() + 5000;
    world.enableOnlineMobileIndex();
    regenTickBudgeted(world, 1000, 10);
    expect([mobile.hp, npc.hp]).toEqual([97, 97]);
    npc._bleedUntil = 0;
    regenTickBudgeted(world, 1000, 10);
    expect([mobile.hp, npc.hp]).toEqual([95, 98]);
    expect(world._regenEffects.has(npc.serial)).toBe(false);
  });

  it('ticks online players once per second across multiple bounded NPC batches', () => {
    const { world, mobile } = fixture();
    for (let i = 0; i < 10; i++) world.createMobile({ x: i, y: 10 });
    world.enableOnlineMobileIndex();
    mobile.stam = 1;
    mobile.mana = 1;
    for (let index = 1; index <= 8; index++) {
      vi.advanceTimersByTime(1000);
      regenTickBudgeted(world, 1000, 2);
      expect(mobile.stam).toBe(1 + index);
      expect(mobile.mana).toBe(1 + index);
    }
  });

  it.each(['_bleedUntil', '_burnUntil', '_despairUntil'])(
    'uses the combat death pipeline for %s and restores the player and pack on resurrection', key => {
      const { world, mobile, packets, wear } = fixture();
      const pack = wear(21, 1);
      mobile.hp = 1;
      mobile[key] = Date.now() + 5000;
      regenTick(world, 1000);
      expect(mobile).toMatchObject({ ghost: true, hp: 0, mana: 0, stam: 0, body: 0x192, bodyId: 0x192 });
      for (const op of [0xa1, 0xa2, 0xa3]) expect(packets.findLast(b => b[0] === op).readUInt16BE(7)).toBe(0);
      expect(packets.some(b => b[0] === 0x2c && b[1] === 0)).toBe(true);
      expect(world._corpses.size).toBe(1);
      expect(combat.damage(world, mobile, 10)).toBe(0);
      regenTick(world, 1000);
      expect(mobile.hp).toBe(0);
      corpse.resurrectMobile(world, mobile);
      expect(mobile).toMatchObject({ ghost: false, hp: 50, mana: 0, stam: mobile.stamMax, body: 0x190, bodyId: 0x190 });
      expect(packets.findLast(b => b[0] === 0xa3).readUInt16BE(7)).toBe(mobile.stamMax);
      expect(packets.findLast(b => b[0] === 0x78).readUInt32BE(19)).toBe(pack.serial);
    },
  );

  it('fires transformation cleanup, removes buff icons and cancels other queued ticks on death', () => {
    const { world, mobile } = fixture();
    const listener = vi.fn();
    const stale = vi.fn();
    setListener(listener);
    mobile.body = 0xc8;
    apply(mobile, { name: 'poison', tickIntervalMs: 1000, tick: () => combat.damage(world, mobile, 100) });
    apply(mobile, { name: 'polymorph', onRemove: m => { m.body = 0x190; } });
    apply(mobile, { name: 'bless', tickIntervalMs: 1000, tick: stale });
    tickAll(world, Date.now() + 1000);
    expect(stale).not.toHaveBeenCalled();
    expect(mobile.effects).toEqual([]);
    expect(listener).toHaveBeenCalledWith(mobile, 'remove', expect.objectContaining({ name: 'polymorph' }));
    expect([...world.items.values()].find(it => it.itemId === 0x2006).sourceBody).toBe(0x190);
  });

  it('shows damage, corpse, resurrection and decay only to viewers inside their negotiated range and map', () => {
    const { world, mobile } = fixture();
    function observer(map, updateRange) {
      const viewer = world.createMobile({ x: 122, y: 100, map });
      const packets = [];
      viewer.client = { updateRange, send: b => packets.push(b[0]) };
      return packets;
    }
    const extended = observer(1, 24), normal = observer(1, 18), otherMap = observer(0, 24);
    combat.damage(world, mobile, 110);
    expect(extended).toEqual(expect.arrayContaining([0x0b, 0xa1, 0xf3, 0xaf, 0x78]));
    extended.length = 0;
    corpse.resurrectMobile(world, mobile);
    expect(extended).toContain(0x78);
    extended.length = 0;
    corpse.decayCorpse(world, [...world._corpses][0]);
    expect(extended).toEqual([0x1d]);
    expect(normal).toEqual([]);
    expect(otherMap).toEqual([]);
  });
});
