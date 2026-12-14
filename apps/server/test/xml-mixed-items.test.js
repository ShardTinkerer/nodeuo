import { expect, it } from 'vitest';
import { World } from '../src/world/world.js';
import { Spawner } from '../src/spawner.js';
import { resolveItemType } from '../src/world/item-types.js';
import { restoreWorld, snapshotWorld } from '../src/world/persistence.js';
import { setItemParent } from '../src/world/items.js';
import { createScriptGameApi } from '../src/script-game-api.js';
import { applyXmlSpawners, deleteXmlSpawners, tickXmlItems } from '../../scripts/src/commands/admin/xmlload.js';
import { buildFarmablePlant } from '../../scripts/src/items/scripts/world/farmable.js';
import magicScroll from '../../scripts/src/items/scripts/tools/magic-scroll.js';

const cotton={ facets:[1], fileFilter:'farmer/farmablecotton' };
const scroll={ facets:[5], fileFilter:'mysticism scrolls 1' };

function setup(previous) {
  const world = new World();
  if (previous) restoreWorld(world, JSON.parse(JSON.stringify(snapshotWorld(previous.world))));
  const api = {
    world, game:createScriptGameApi({ world }), spawner:new Spawner(world, () => null),
    itemTypes:{ resolve:resolveItemType }, vendors:{ hasKind: kind => kind === 'farmer' },
  };
  const handlers = new Map([buildFarmablePlant(api),magicScroll(api)].map(script=>[script.name,script]));
  api.itemScripts={get:key=>handlers.get(key)};
  return api;
}

function packAt(api, item) {
  const { x, y, z, map } = item;
  const mob = api.game.mobile.create({ name:'Scribe',x,y,z,map,body:400 });
  const pack = api.game.item.create({ itemId:0xe75, layer:21, gumpId:0x3c, parent:mob.serial });
  return {mob,pack};
}

it('limits the original farmer group to one and grows forty independent, harvestable cotton plants',()=>{
  const api=setup();
  expect(applyXmlSpawners(api,cotton)).toMatchObject({ added:1, itemGroups:0, auxiliaryGroups:1, items:40 });
  const group=api.spawner.groups.get('xml-1-3744-2699-5982');
  expect(group.maxCount).toBe(1);
  expect(group.kinds.map(entry=>entry.kind)).toEqual(['farmer']);
  const plants=[...api.world.items.values()];
  expect(new Set(plants.map(it=>it.x+','+it.y)).size).toBe(40);
  group.maxCount=42; // old in-memory definition from before mixed item support
  expect(applyXmlSpawners(api,cotton)).toMatchObject({ added:0, items:0 });
  expect(group.maxCount).toBe(1);
  const second=setup(api);
  expect(applyXmlSpawners(second,cotton)).toMatchObject({ added:1, items:0 });
  const plant=second.game.itemBySerial(plants[0].serial);
  expect(plant).toMatchObject({definitionId:'FarmableCotton', itemId:0xc50, farm:{kind:'cotton'}, movable:false});
  const script=second.itemScripts.get(plant.script);
  plant.farm.plantedAt=Date.now()-245000;
  script.onTick(second.world,plant);
  expect(plant.itemId).toBe(0xc51);
  const {mob,pack}=packAt(second,plant);
  script.onUse(second.world,plant,mob);
  expect(plant.farm.mature).toBe(false);
  deleteXmlSpawners(second,{facets:[1]});
  expect(second.world._xmlItemGroups.size).toBe(0);
  expect(second.spawner.groups.size).toBe(0);
  expect(second.game.findItem(i=>i.parent===pack.serial)).toMatchObject({itemId:0xdf8});
});

it('preserves a collected Nether Bolt scroll across a save, then restocks one copy when due',()=>{
  const api=setup();
  expect(applyXmlSpawners(api,scroll)).toMatchObject({added:1, items:1, auxiliaryGroups:1});
  const group=api.spawner.groups.get('xml-5-652-2901-3300');
  expect(group.maxCount).toBe(8);
  expect(group.kinds.map(entry=>entry.kind)).toEqual(['fire-daemon']);
  const [book]=api.world.items.values();
  expect(book).toMatchObject({definitionId:'NetherBoltScroll', itemId:0x2d9e, spellId:677, script:'magic-scroll'});
  const {pack}=packAt(api,book);
  setItemParent(api.world,book,pack.serial);
  const now=Date.now();
  tickXmlItems(api,now);
  const second=setup(api);
  expect(applyXmlSpawners(second,scroll).items).toBe(0);
  expect(tickXmlItems(second,now+299999)).toBe(0);
  expect(tickXmlItems(second,now+600001)).toBe(1);
  expect(tickXmlItems(second,now+600002)).toBe(0);
  deleteXmlSpawners(second,{facets:[5]});
  expect(second.game.itemBySerial(book.serial)).toMatchObject({parent:pack.serial,spellId:677});
  expect([...second.world.items.values()].filter(i=>i.spellId===677)).toHaveLength(1);
});
