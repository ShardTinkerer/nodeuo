import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { World } from '../src/world/world.js';
import { snapshotWorld, restoreWorld } from '../src/world/persistence.js';
import { createItem, containerChildren } from '../src/world/items.js';
import { findStandingZ, resolveStep, tileDataTable } from '../src/world/movement.js';
import { landProvider } from '../src/world/land-provider.js';
import { CommandRegistry } from '../src/net/commands.js';
import { combat } from '../src/net/handlers.js';
import * as corpse from '../src/corpse.js';
import * as items from '../src/content/items/registry.js';
import * as halloween from '../src/systems/events/halloween.js';
import * as vvv from '../src/systems/pvp/vvv.js';
import { viewerNotoriety, NOTO } from '../src/notoriety.js';
import registerItems from '../../scripts/src/items/definitions/functional.js';
import registerPvp from '../../scripts/src/commands/combat/pvp.js';
import registerHalloween from '../../scripts/src/commands/system/halloween.js';

const britain = { x: 1495, y: 1629, z: 10, map: 0 };
beforeAll(() => { registerItems({ catalog: { items } }); });
afterEach(() => {
  halloween.setOverride(null);
  vi.restoreAllMocks();
  vi.useRealTimers();
});

function setup(saved) {
  const world = new World();
  if (saved) restoreWorld(world, JSON.parse(JSON.stringify(snapshotWorld(saved))));
  world._corpse = corpse;
  world._combat = combat;
  const commands = new CommandRegistry();
  let select = null;
  const api = { world, commands, events: world.events, systems: { vvv, halloween },
    targeting: { request(state, cb) { select = cb; } } };
  registerPvp(api);
  registerHalloween(api);
  const connect = (name, rich = true) => {
    let mob = [...world.mobiles.values()].find(m => m.name === name);
    if (!mob) {
      mob = world.createMobile({ ...britain, name });
      mob.isPlayer = true;
      mob.accountName = name;
      createItem(world, { itemId: 0x0e75, gumpId: 0x3c, layer: 21, parent: mob.serial });
    }
    const pack = [...containerChildren(world, mob.serial)].find(it => it.layer === 21);
    const messages = [];
    const state = mob.client = { mobile: mob, accountName: mob.accountName, send: vi.fn(),
      sendSystemMessage: msg => messages.push(msg), supportsNodeUO: () => rich };
    const run = line => {
      messages.length = 0;
      select = null;
      expect(commands.dispatch(line, { state, sender: mob, world })).toBe(true);
      expect(commands.usage.get(line.split(' ')[0]).errors).toBe(0);
      return messages;
    };
    const panel = line => {
      const marker = run(line).find(m => m.startsWith('@@OPEN_'));
      return JSON.parse(marker.slice(marker.indexOf('{')));
    };
    return { mob, pack, run, messages, state, panel, contents: () => [...containerChildren(world, pack.serial)] };
  };
  return { world, connect, pick: npc => select?.({ serial: npc.serial }) };
}

describe('Halloween candy and costume exchange', () => {
  it('uses the real target command, honors cooldowns across saves, and redeems exactly once', () => {
    vi.useFakeTimers();
    vi.setSystemTime(Date.UTC(2026, 9, 20));
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    const a = setup(), player = a.connect('Cora');
    const npc = a.world.createMobile({ ...britain, name: 'Townsperson' });
    for (let i = 0; i < 10; i++) {
      vi.setSystemTime(Date.now() + 60_000);
      player.run('trick-or-treat');
      a.pick(npc);
    }
    expect(player.contents()).toHaveLength(1);
    expect(player.panel('trick-or-treat gump')).toMatchObject({ candyCount: 50, active: true });
    const b = setup(a.world), again = b.connect('Cora');
    again.run('trick-or-treat');
    b.pick(npc);
    expect(again.messages.at(-1)).toMatch(/recently/);
    expect(again.run('trickortreat witch-hat')[0]).toMatch(/exchanged 50/);
    expect(again.panel('trickortreat')).toMatchObject({ candyCount: 0 });
    expect(again.run('trickortreat witch-hat')[0]).toMatch(/need 50/);
    const stored = setup(b.world).connect('Cora').contents();
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatchObject({ definitionId: 'halloween-witch-hat', equipLayer: 6, layer: 0 });
  });

  it('checks ghosts, season, layer, owner, NPC type, distance and stale target replies', () => {
    halloween.setOverride('on');
    const { world, connect, pick } = setup(), player = connect('Anya');
    const npc = world.createMobile({ ...britain });
    const other = connect('Other').mob;
    other.client = null;
    player.run('trick-or-treat');
    pick(other);
    for (const props of [{ nodeUOWorldLayer: 'other' }, { map: 1 }, { y: 1700 },
      { controlMaster: 1 }, { hp: 0 }, { body: 1 }]) {
      player.run('trick-or-treat');
      pick(Object.assign(world.createMobile(britain), props));
    }
    player.run('trick-or-treat');
    halloween.setOverride('off');
    pick(npc);
    expect(player.run('trickortreat witch-hat')[0]).toMatch(/closed/);
    expect(player.panel('trickortreat').active).toBe(false);
    halloween.setOverride('on');
    player.mob.ghost = true;
    expect(player.run('trickortreat witch-hat')[0]).toMatch(/alive/);
    expect(player.contents()).toHaveLength(0);
    expect(player.mob._treatCooldowns).toBeUndefined();
  });

  it('ignores fakes, banked and locked stacks, checks capacity and supports every costume', () => {
    halloween.setOverride('on');
    const { world, connect } = setup(), p = connect('Bora');
    const offers = p.panel('trickortreat').costumes;
    expect(offers).toHaveLength(6);
    const bank = world.createItem({ itemId: 0xe7c, parent: p.mob.serial, layer: 29, gumpId: 0x4a });
    const bag = world.createItem({ itemId: 0xe75, gumpId: 0x3c, parent: p.pack.serial, locked: true });
    const candy = { itemId: 0x469e, definitionId: 'halloween-candy', weight: 0, amount: 1000 };
    world.createItem({ ...candy, parent: bank.serial });
    world.createItem({ ...candy, parent: p.pack.serial, definitionId: 'other-candy' });
    const stack = world.createItem({ ...candy, parent: bag.serial });
    expect(p.panel('trickortreat').candyCount).toBe(0);
    bag.locked = false;
    p.pack.capacity = p.contents().length;
    expect(p.run('trickortreat skull-mask')[0]).toMatch(/room/);
    expect(p.run('trickortreat gold')[0]).toMatch(/unknown/i);
    expect(stack.amount).toBe(1000);
    p.pack.capacity = 125;
    for (const costume of offers) {
      expect(p.run('trickortreat ' + costume.key)[0]).toContain(costume.label);
      const item = p.contents().at(-1);
      expect(item).toMatchObject({ name: costume.label, clothing: true });
      const tiles = tileDataTable().statics;
      if (tiles?.length) expect(tiles[item.itemId].layer).toBe(item.equipLayer);
    }
    expect(stack.amount).toBe(1000 - offers.reduce((n, c) => n + c.cost, 0));
  });

  it('only staff can enable the bazaar, and failed deliveries and pranks award no candy', () => {
    halloween.setOverride('off');
    const { world, connect, pick } = setup(), p = connect('Visitor');
    const town = world.createMobile(britain);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(p.run('halloween on')[0]).toMatch(/lack the access/);
    expect(halloween.isActive()).toBe(false);
    warn.mockRestore();
    p.state.account = { accessLevel: 'GM' };
    p.run('halloween on');
    expect(halloween.isActive()).toBe(true);
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    p.pack.capacity = 0;
    p.run('trick-or-treat');
    pick(town);
    expect(p.mob._treatCooldowns).toBeUndefined();
    Math.random.mockReturnValue(0.1);
    p.run('trick-or-treat');
    pick(town);
    expect(p.mob._treatCooldowns).toHaveLength(1);
    expect(p.panel('trickortreat').candyCount).toBe(0);
    expect(p.state.send).toHaveBeenCalled();
  });
});

describe('VvV command and battlefield', () => {
  it('places each siege on a standing tile and delivers the ten advertised rewards as distinct items', () => {
    const { world, connect } = setup();
    const player = connect('Cara');
    player.run('vvv join virtue');
    for (const city of vvv.VVV_CONST.CITIES) {
      expect(vvv.startSiege(city, null, world)).toBe(true);
      const { x, y, z, map } = vvv.activeSiege(city, world);
      expect(map).toBe(0);
      if (landProvider.landAt(map, x, y)) {
        expect(findStandingZ(map, x, y, z), city).toBe(z);
        expect(resolveStep(map, x, y, z, x, y), city).not.toBeNull();
      }
    }
    const offers = player.panel('vvv rewards').rewards;
    expect(offers).toHaveLength(10);
    const account = Object.values(world._vvv.people)[0];
    account.points = offers.reduce((n, r) => n + r.cost, 0);
    for (const offer of offers) {
      const before = account.points;
      const { points } = player.panel('vvv buy ' + offer.tag);
      expect(points).toBe(before - offer.cost);
      expect(player.contents().at(-1)).toMatchObject({ name: offer.name, definitionId: offer.tag, movable: true });
    }
    expect(player.contents()).toHaveLength(10);
    expect(account.points).toBe(0);
  });
  it('starts in Britain, interrupts a hold, survives a restart and settles a real purchase once', () => {
    vi.useFakeTimers();
    const a = setup(), fighter = a.connect('Tenebris'), enemy = a.connect('Lux');
    expect(fighter.run('vvv claim')[0]).toMatch(/Enlist/);
    expect(fighter.run('vvv join void')[0]).toMatch(/Use/);
    expect(fighter.panel('vvv join vice').status.city).toBe('britain');
    expect(fighter.run('vvv join virtue')[0]).toMatch(/other side/);
    enemy.run('vvv join virtue');
    expect(fighter.panel('pvp gump rewards').rewards).toHaveLength(10);
    expect(fighter.run('vvv mission accept nonexistent')[0]).toMatch(/No such/);
    fighter.run('vvv mission accept capture-britain-stronghold');
    expect(fighter.run('vvv mission accept defend-the-banner')[0]).toMatch(/already/);
    fighter.mob.map = 1;
    expect(fighter.run('vvv capture')[0]).toMatch(/Felucca/);
    fighter.mob.map = 0;
    expect(fighter.run('vvv capture')[0]).toMatch(/Hold/);
    vi.setSystemTime(Date.now() + 150_000);
    expect(enemy.panel('vvv standard').sigil.captureProgress).toBe(50);
    expect(fighter.run('vvv contest')[0]).toMatch(/no opposing/);
    expect(enemy.run('vvv contest')[0]).toMatch(/broken/);
    fighter.run('vvv capture');
    const b = setup(a.world), restored = b.connect('Tenebris');
    vi.setSystemTime(Date.now() + 310_000);
    expect(restored.panel('vvv standard').sigil.captureProgress).toBe(0);
    restored.run('vvv capture');
    vi.setSystemTime(Date.now() + 300_000);
    vvv.tick(Date.now(), b.world);
    expect(restored.panel('vvv').status.pending).toBe(300);
    expect(restored.panel('vvv stats').stats).toMatchObject({ wins: 1, captureSeconds: 300, battles: 1 });
    expect(restored.panel('vvv missions').missions).toEqual([]);
    const c = setup(b.world), winner = c.connect('Tenebris');
    expect(winner.panel('vvv claim')).toMatchObject({ points: 300, cities: ['britain'] });
    expect(winner.run('vvv claim')[0]).toMatch(/No battle/);
    expect(winner.run('vvv buy vvv-banner-virtue 0')[0]).toMatch(/Use/);
    expect(winner.run('vvv buy gold')[0]).toMatch(/not sold/);
    expect(winner.run('vvv buy vvv-battle-standard')[0]).toMatch(/Not enough/);
    expect(vvv.buyArtifact(winner.mob, -1000)).toBe(false);
    winner.pack.capacity = 0;
    expect(winner.run('vvv buy vvv-banner-virtue')[0]).toMatch(/room/);
    expect(vvv.points(winner.mob)).toBe(300);
    winner.pack.capacity = 125;
    expect(winner.panel('vvv buy vvv-banner-virtue').points).toBe(0);
    expect(winner.run('vvv buy vvv-banner-virtue')[0]).toMatch(/Not enough/);
    const d = setup(c.world), bought = d.connect('Tenebris');
    expect(bought.contents()).toHaveLength(1);
    expect(bought.contents()[0]).toMatchObject({ definitionId: 'vvv-banner-virtue', movable: true });
    expect(vvv.points(bought.mob)).toBe(0);
    vi.setSystemTime(Date.now() + vvv.VVV_CONST.SIEGE_INTERVAL_MS);
    expect(bought.panel('vvv').status.city).toBe('minoc');
  });

  it('keeps combat and Young exemptions inside an opted-in siege and scores actual ghost deaths', () => {
    const { world, connect } = setup();
    const one = connect('Wolf'), two = connect('Lion'), ally = connect('Fawn');
    one.run('vvv join vice');
    ally.run('vvv join vice');
    expect(combat.damage(world, two.mob, 3, one.mob)).toBe(0);
    two.run('vvv join virtue');
    expect(combat.damage(world, ally.mob, 3, one.mob)).toBe(0);
    two.mob.nodeUOWorldLayer = 'private';
    expect(combat.damage(world, two.mob, 3, one.mob)).toBe(0);
    two.mob.nodeUOWorldLayer = null;
    two.mob.x += 31;
    expect(combat.damage(world, two.mob, 3, one.mob)).toBe(0);
    two.mob.x -= 31;
    one.run('vvv mission accept slay-3-enemy-guards');
    for (const victim of [two, connect('Bear'), connect('Leopard')]) {
      victim.run('vvv join virtue');
      expect(viewerNotoriety(victim.mob, one.mob, world)).toBe(NOTO.Enemy);
      combat.damage(world, victim.mob, 500, one.mob);
      expect(victim.mob.ghost).toBe(true);
      expect(vvv.recordKill(one.mob, victim.mob)).toBe(0);
    }
    expect(one.mob.kills ?? 0).toBe(0);
    expect(one.mob.criminalUntil ?? 0).toBe(0);
    expect(one.panel('vvv claim').points).toBe(53);
    expect(one.panel('vvv stats').stats.kills).toBe(3);
    expect(one.panel('vvv members').members.map(m => m.name)).toEqual(['Wolf', 'Fawn']);
    expect(one.panel('vvv members').members[0]).not.toHaveProperty('accountName');
  });

  it('interrupts invalid holds, checks timed contests, keeps account cooldown and classic controls', () => {
    vi.useFakeTimers();
    const { world, connect } = setup();
    const hero = connect('Bo'), challenger = connect('Lin');
    hero.run('vvv join virtue');
    challenger.run('vvv join vice');
    const alt = connect('Second');
    alt.mob.accountName = hero.mob.accountName.toUpperCase();
    expect(alt.run('vvv join vice')[0]).toMatch(/other side/);
    expect(vvv.sideOf(alt.mob)).toBeNull();
    challenger.run('vvv mission accept defend-the-banner');
    hero.run('vvv capture');
    hero.mob.x += 6;
    vvv.tick(Date.now(), world);
    hero.mob.x -= 6;
    expect(hero.panel('vvv standard').sigil.contestedBy).toBeUndefined();
    for (const ms of [1_000, 30_000, 30_000]) {
      hero.run('vvv capture');
      vi.setSystemTime(Date.now() + ms);
      challenger.run('vvv contest');
    }
    expect(challenger.panel('vvv claim').points).toBe(100);
    hero.run('pvp leave');
    const copy = setup(world).connect('Bo', false);
    expect(copy.run('vvv join virtue')[0]).toMatch(/rejoin/);
    vi.setSystemTime(Date.now() + vvv.VVV_CONST.REJOIN_COOLDOWN_MS);
    expect(copy.run('vvv join vice')[0]).toMatch(/Joined/);
    expect(copy.run('vvv rewards').join(' ')).toContain('[vvv buy vvv-banner-virtue');
    expect(copy.run('trick-or-treat gump').join(' ')).toContain('[trickortreat skull-mask');
    expect(copy.messages.join(' ')).not.toContain('@@');
  });
});
