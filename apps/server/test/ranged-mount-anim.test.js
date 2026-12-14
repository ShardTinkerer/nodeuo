import { describe, expect, it, vi } from 'vitest';
import * as protocol from '@uo/protocol';
import { buildEquipReq, buildLiftReq } from '../../client/src/net/outgoing.js';
import { buildItemStore } from '../../scripts/src/commands/crafting/craft.js';
import registerMount from '../../scripts/src/commands/economy/mount.js';
import registerCarpentry from '../../scripts/src/crafting/carpentry.js';
import registerData from '../../scripts/src/data.js';
import itemDefinitions from '../../scripts/src/data/config/items.json';
import registerWeapons from '../../scripts/src/items/definitions/weapons.js';
import { swingDelayMs } from '../src/combat-formulas.js';
import * as itemCatalog from '../src/content/items/index.js';
import { buildHandlers, combat } from '../src/net/handlers.js';
import { Stage } from '../src/net/net-state.js';
import * as crafting from '../src/systems/crafting/index.js';
import { World } from '../src/world/world.js';
import * as items from '../src/world/items.js';
import { snapshotWorld, restoreWorld } from '../src/world/persistence.js';
import { registerTemplate, spawn, unregisterTemplate } from '../src/world/templates.js';

const weapons = new Map();
registerWeapons({ catalog: { items: { registerItem: item => weapons.set(item.id, item) } } });

const canonicalRanged = [
  { name: 'bow',                     body: 605,  graphic: 0x13B2, layer: 1, ammoId: 0x0F3F, ground: [18, 7], saddle: [27, 5] },
  { name: 'crossbow',                body: 606,  graphic: 0x0F50, layer: 1, ammoId: 0x1BFB, ground: [19, 7], saddle: [28, 7] },
  { name: 'heavy-crossbow',          body: 605,  graphic: 0x13FD, layer: 1, ammoId: 0x1BFB, ground: [19, 7], saddle: [28, 7] },
  { name: 'composite-bow',           body: 606,  graphic: 0x26C2, layer: 2, ammoId: 0x0F3F, ground: [18, 7], saddle: [27, 5] },
  { name: 'magical-shortbow',        body: 605,  graphic: 0x2D2B, layer: 2, ammoId: 0x0F3F, ground: [18, 7], saddle: [27, 5] },
  { name: 'yumi',                    body: 606,  graphic: 0x27A5, layer: 2, ammoId: 0x0F3F, ground: [18, 7], saddle: [27, 5] },
  { name: 'elven-composite-longbow', body: 605,  graphic: 0x2D1E, layer: 2, ammoId: 0x0F3F, ground: [18, 7], saddle: [27, 5] },
  { name: 'repeating-crossbow',      body: 606,  graphic: 0x26C3, layer: 2, ammoId: 0x1BFB, ground: [19, 7], saddle: [28, 7] },
];

function mountedHorse(world, rider) {
  const horse = world.createMobile({ body: 0xC8, name: 'a horse', x: 101, y: 100, z: 0, map: 1 });
  horse.kind = 'horse';
  horse.controlMaster = rider.serial;
  const commands = new Map();
  registerMount({
    world, items, protocol,
    monsters: { get: () => ({ tameable: true }) },
    commands: { register: command => commands.set(command.name, command), unregister: () => {} },
  });
  commands.get('mount').run({ sender: rider, state: rider.client });
  expect(world.items.get(rider._mountItemSerial)).toMatchObject({ parent: rider.serial, layer: 25, itemId: 0x3E9F });
}

describe('combat ranged animation on the ground and on horseback', () => {
  it.each([
    ['human Bow on foot',        400, 0x13B2, 'foot',     32, 18, 7],
    ['human Crossbow on foot',   401, 0x0F50, 'foot',     32, 19, 7],
    ['human Bow on a horse',     400, 0x13B2, 'horse',    32, 27, 5],
    ['human Crossbow on a horse',401, 0x0F50, 'horse',    32, 28, 7],
    ['elf Bow on a horse',       605, 0x13B2, 'horse',    32, 27, 5],
    ['stale mounted flags',     400, 0x13B2, 'stale',    32, 18, 7],
    ['ordinary layer-25 item',   400, 0x13B2, 'talisman', 32, 18, 7],
    ['gargoyle with mount art',  667, 0x0F50, 'forged',   32, 19, 7],
    ['throwing skill on a horse',400, 0x13B2, 'horse',    58, 18, 7],
  ])('emits the correct standard combat packet for %s', (_name, body, graphic, mount, skill, group, frames) => {
    const world = new World();
    const p = world.createMobile({ body, x: 100, y: 100, z: 0, map: 1, hp: 100, stam: 40 });
    const target = world.createMobile({ body: 400, x: 104, y: 100, z: 0, map: 1, hp: 100, stam: 40 });
    const packets = [];
    p.client = { stage: Stage.InWorld, combatant: target.serial, nextSwingAt: 0, send: bytes => packets.push(bytes), sendSystemMessage() {} };
    p.youngOptOut = true;
    p.flags |= 0x40;
    p._weapon = { ...weapons.get(graphic).weapon, skill };
    world.markMobileOnline(p);
    const pack = items.createItem(world, { itemId: 0x0E75, parent: p.serial, layer: 21 });
    const ammo = items.createItem(world, { itemId: p._weapon.ammoId, parent: pack.serial, amount: 5, stackable: true });

    if (mount === 'horse') mountedHorse(world, p);
    if (mount === 'stale') Object.assign(p, { mounted: true, mountedFrom: 42, _mountItemSerial: 0x40000042 });
    if (mount === 'talisman') items.createItem(world, { itemId: 0x2F58, parent: p.serial, layer: 25 });
    if (mount === 'forged') {
      p._mountItemSerial = items.createItem(world, { itemId: 0x3E9F, parent: p.serial, layer: 25 }).serial;
    }

    const random = vi.spyOn(Math, 'random').mockReturnValue(.999);
    try { combat.tick(world); }
    finally { random.mockRestore(); }

    const actual = packets.filter(bytes => bytes[0] === 0x6E);
    expect(actual).toEqual([protocol.playerAnimation({ serial: p.serial, action: group, frameCount: frames })]);
    expect(ammo.amount).toBe(4);
    expect(p.client.nextSwingAt).toBeGreaterThan(Date.now());
  });
});

describe('Leafblade melee animation on the ground and on horseback', () => {
  it.each([
    [605, 'foot', 9, 7],
    [606, 'horse', 26, 5],
    [400, 'horse', 26, 5],
    [605, 'stale', 9, 7],
  ])('wearer %s using the %s stance emits group %s', (body, mount, group, frames) => {
    const world = new World();
    const p = world.createMobile({ body, x: 100, y: 100, z: 0, map: 1, hp: 100, stam: 40, str: 100 });
    const target = world.createMobile({ body: 400, x: 101, y: 100, z: 0, map: 1, hp: 100, stam: 40 });
    const packets = [];
    p.client = { mobile: p, ctx: { world }, stage: Stage.InWorld, combatant: target.serial, nextSwingAt: 0,
      send: bytes => packets.push(bytes), sendSystemMessage() {} };
    p.youngOptOut = true;
    p.flags |= 0x40;
    world.markMobileOnline(p);
    const pack = items.createItem(world, { itemId: 0x0E75, parent: p.serial, layer: 21 });
    const arrow = items.createItem(world, { itemId: 0x0F3F, parent: pack.serial, amount: 5, stackable: true });
    registerTemplate(itemDefinitions.find(item => item.definitionId === 'leafblade'));
    try {
      const weapon = spawn(world, 'leafblade', { parent: 0 });
      p.client.heldItem = weapon;
      buildHandlers()[0x13](p.client, buildEquipReq(weapon.serial, 1, p.serial));
      expect(weapon).toMatchObject({ itemId: 0x2D22, parent: p.serial, layer: 1 });
      if (mount === 'horse') mountedHorse(world, p);
      if (mount === 'stale') Object.assign(p, { mounted: true, mountedFrom: 42, _mountItemSerial: 0x40000042 });

      const random = vi.spyOn(Math, 'random').mockReturnValue(.01);
      try { combat.tick(world); }
      finally { random.mockRestore(); }

      const actual = packets.filter(bytes => bytes[0] === 0x6E);
      expect(actual).toEqual([
        protocol.playerAnimation({ serial: p.serial, action: group, frameCount: frames }),
        protocol.playerAnimation({ serial: target.serial, action: 20, frameCount: 5 }),
      ]);
      expect(target.hp).toBeLessThan(100);
      expect(p.client.nextSwingAt).toBeGreaterThan(Date.now());
      expect(arrow.amount).toBe(5);
    } finally { unregisterTemplate('leafblade'); }
  });
});

describe('canonical ranged weapons equipped by an elf', () => {
  const cases = canonicalRanged.flatMap(({ ground, saddle, ...weapon }) => [
    { ...weapon, mounted: false, action: ground[0], frameCount: ground[1] },
    { ...weapon, mounted: true, action: saddle[0], frameCount: saddle[1] },
  ]);
  it.each(cases)('uses the equipped $name and its ammo on body $body with mounted=$mounted',
    ({ name, body, graphic, layer, ammoId, mounted, action, frameCount }) => {
    const world = new World();
    const player = world.createMobile({ body, x: 100, y: 100, z: 0, map: 1, hp: 100, stam: 40, str: 100 });
    const target = world.createMobile({ body: 400, x: 104, y: 100, z: 0, map: 1, hp: 100, stam: 40 });
    const packets = [];
    player.client = { mobile: player, ctx: { world }, stage: Stage.InWorld, combatant: target.serial, nextSwingAt: 0,
      send: bytes => packets.push(bytes), sendSystemMessage() {} };
    player.youngOptOut = true;
    player.flags |= 0x40;
    world.markMobileOnline(player);
    const pack = items.createItem(world, { itemId: 0x0E75, parent: player.serial, layer: 21 });
    const arrows = items.createItem(world, { itemId: 0x0F3F, parent: pack.serial, amount: 5, stackable: true });
    const bolts = items.createItem(world, { itemId: 0x1BFB, parent: pack.serial, amount: 5, stackable: true });
    const template = itemDefinitions.find(item => item.definitionId === name);
    const stock = weapons.get(graphic);
    const speed = template.speed ?? stock.speed;
    const minDamage = template.dmgMin ?? stock.minDamage;
    const maxDamage = template.dmgMax ?? stock.maxDamage;
    registerTemplate(template);
    let now = Date.now();
    const clock = vi.spyOn(Date, 'now').mockImplementation(() => now);
    const random = vi.spyOn(Math, 'random').mockReturnValue(.999);
    try {
      const weapon = spawn(world, name, { parent: 0 });
      player.client.heldItem = weapon;
      buildHandlers()[0x13](player.client, buildEquipReq(weapon.serial, layer, player.serial));
      expect(weapon).toMatchObject({ itemId: graphic, parent: player.serial, layer });
      expect(weapon.strReq).toBe(template.strReq);
      expect(player._weapon).toMatchObject({ ammoId, skill: 32, range: 8, minDamage, maxDamage,
        speed, swingMs: Math.round(60000 / speed) });
      if (mounted) mountedHorse(world, player);
      now += 1_100;

      combat.tick(world);
      combat.tick(world);

      expect(packets.filter(bytes => bytes[0] === 0x6E)).toEqual([
        protocol.playerAnimation({ serial: player.serial, action, frameCount }),
      ]);
      expect(arrows.amount).toBe(ammoId === 0x0F3F ? 4 : 5);
      expect(bolts.amount).toBe(ammoId === 0x1BFB ? 4 : 5);
      expect(player.client.nextSwingAt).toBe(now + swingDelayMs(player, speed));
    } finally {
      clock.mockRestore();
      random.mockRestore();
      unregisterTemplate(name);
    }
  });

  it('rehydrates previously saved canonical ranged articles by definition without replacing raw-only items', () => {
    const original = new World();
    const source = canonicalRanged.map(({ name, graphic, ammoId }, hue) => ({
      item: items.createItem(original, { definitionId: name, itemId: graphic, hue: hue + 100 }),
      rawOnly: items.createItem(original, { itemId: graphic }),
      ammoId,
    }));
    const saved = new World();
    restoreWorld(saved, JSON.parse(JSON.stringify(snapshotWorld(original))));
    const dispose = registerData({ templates: { registerTemplate, unregisterTemplate }, catalog: { items: itemCatalog }, log() {} });
    try {
      expect(items.rehydrateWorldItemDefinitions(saved).items).toBe(source.length);
      for (const { item, rawOnly, ammoId } of source) {
        expect(saved.items.get(item.serial)).toMatchObject({
          definitionId: item.definitionId, itemId: item.itemId, hue: item.hue, weapon: { ammoId, skill: 32 },
        });
        expect(saved.items.get(rawOnly.serial).weapon).toBeUndefined();
      }
    } finally { dispose(); }
  });

  it('rehydrates both saved weapons by their stable item identities', () => {
    const original = new World();
    const bow = items.createItem(original, { definitionId: 'elven-composite-longbow', itemId: 0x2D1E, hue: 181 });
    const crossbow = items.createItem(original, { definitionId: 'repeating-crossbow', itemId: 0x26C3 });
    const sharedArtItem = items.createItem(original, { definitionId: 'unrelated-item', itemId: 0x26C3 });
    const unlabeledCrossbow = items.createItem(original, { itemId: 0x26C3 });
    const craftedBefore = items.createItem(original, { itemId: 0x26C3, craftRecipeId: 13054, hue: 181 });
    const wrongArtwork = items.createItem(original, { itemId: 0x26C2, craftRecipeId: 13054 });
    const saved = new World();
    restoreWorld(saved, JSON.parse(JSON.stringify(snapshotWorld(original))));
    expect(saved.items.get(bow.serial).weapon).toBeUndefined();
    expect(saved.items.get(crossbow.serial).weapon).toBeUndefined();

    const api = { templates: { registerTemplate, unregisterTemplate }, catalog: { items: itemCatalog },
      systems: { crafting }, log() {} };
    const disposeItems = registerData(api);
    const disposeRecipes = registerCarpentry(api);
    try {
      expect(items.rehydrateWorldItemDefinitions(saved).items).toBe(3);
      expect(saved.items.get(bow.serial)).toMatchObject({ hue: 181, weapon: { ammoId: 0x0F3F, speed: 27 } });
      expect(saved.items.get(crossbow.serial).weapon).toMatchObject({ ammoId: 0x1BFB, speed: 41 });
      expect(saved.items.get(craftedBefore.serial)).toMatchObject({ definitionId: 'repeating-crossbow', hue: 181,
        weapon: { ammoId: 0x1BFB, speed: 41 } });
      expect(saved.items.get(sharedArtItem.serial).weapon).toBeUndefined();
      expect(saved.items.get(unlabeledCrossbow.serial).definitionId).toBeUndefined();
      expect(saved.items.get(wrongArtwork.serial).definitionId).toBeUndefined();
      expect(items.rehydrateWorldItemDefinitions(saved).items).toBe(0);
    } finally {
      disposeRecipes();
      disposeItems();
    }
    expect(itemCatalog.getItemByDefinition(bow.definitionId)).toBeUndefined();
    expect(itemCatalog.getItemByDefinition(crossbow.definitionId)).toBeUndefined();
  });

  it('crafts and equips the canonical Repeating Crossbow via the existing Carpentry recipe', () => {
    const world = new World();
    const player = world.createMobile({ body: 606, x: 100, y: 100, z: 0, map: 1, str: 100 });
    player.skills = { 12: 1150 };
    player.client = { mobile: player, ctx: { world }, stage: Stage.InWorld, openContainers: new Set(),
      send() {}, sendSystemMessage() {} };
    const pack = items.createItem(world, { itemId: 0x0E75, parent: player.serial, layer: 21, container: true });
    const boards = items.createItem(world, { itemId: 0x1BD7, parent: pack.serial, amount: 10, stackable: true });
    const api = { world, items, templates: { registerTemplate, unregisterTemplate },
      catalog: { items: itemCatalog }, systems: { crafting }, log() {} };
    const disposeItems = registerData(api);
    const disposeRecipes = registerCarpentry(api);
    try {
      const { item } = crafting.craft({ recipeId: 13054, crafter: player, world, itemStore: buildItemStore(api) });
      expect(item).toMatchObject({ definitionId: 'repeating-crossbow', itemId: 0x26C3, parent: pack.serial,
        craftRecipeId: 13054, weapon: { ammoId: 0x1BFB, speed: 41 } });
      expect(world.items.has(boards.serial)).toBe(false);
      const handlers = buildHandlers();
      handlers[0x07](player.client, buildLiftReq(item.serial, 1));
      handlers[0x13](player.client, buildEquipReq(item.serial, 2, player.serial));
      expect(item).toMatchObject({ layer: 2, parent: player.serial });
      expect(player._weapon).toMatchObject({ ammoId: 0x1BFB, skill: 32, speed: 41 });
    } finally {
      disposeRecipes();
      disposeItems();
    }
  });
});
