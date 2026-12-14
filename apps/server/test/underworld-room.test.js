import { afterEach, expect, it, vi } from 'vitest';
import * as protocol from '@uo/protocol';
import { World } from '../src/world/world.js';
import { resolveItemType } from '../src/world/item-types.js';
import { dispatchItemEvent, getItemScript, registerItemScript, unregisterItemScript } from '../src/world/item-scripts.js';
import { setItemParent } from '../src/world/items.js';
import { snapshotWorld, restoreWorld } from '../src/world/persistence.js';
import { createScriptGameApi } from '../src/script-game-api.js';
import { applyXmlSpawners } from '../../scripts/src/commands/admin/xmlload.js';
import { ROOM_BUILDERS, ROOM_ITEMS } from '../../scripts/src/items/scripts/world/underworld-room.js';

const registered = [];
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  for (const id of registered.splice(0)) unregisterItemScript(id);
});

function setup() {
  const world = new World();
  const api = {
    world, game: createScriptGameApi({ world, protocol }), protocol, spawner: {},
    itemTypes: { resolve: resolveItemType }, itemScripts: { get: getItemScript },
    gumps: { send(state, opts, reply) {
      state.lines = opts.texts;
      state.click = (idx = 0) => reply({ buttonId:100 + idx });
    } },
    prompts: { ask(state, opts, fn) {
      state.hint = opts.text;
      state.answer = text => fn({text});
    } },
  };
  for (const build of ROOM_BUILDERS) {
    const script = build(api);
    registered.push(script.name);
    registerItemScript(script);
  }
  const opts = {facets:[5], fileFilter:'magickey'};
  expect(applyXmlSpawners(api, opts).items).toBe(1);
  expect(applyXmlSpawners(api, opts).items).toBe(0);
  for (const row of ROOM_ITEMS) api.game.item.create(row);
  const source = api.game.findItem(i=>i.script==='puzzle-room-source');
  expect(source).toMatchObject({map:5,x:1109,y:1150,movable:false});
  const connect = mob => {
    mob.client = {mobile:mob,send:vi.fn(),sendSystemMessage:vi.fn()};
    return mob;
  };
  const makePlayer = () => {
    const m = world.createMobile({name:'Explorer',body:400,x:source.x,y:source.y,z:source.z,map:source.map,hp:100});
    api.game.item.create({itemId:0xe75,layer:21,parent:m.serial});
    return connect(m);
  };
  const player = makePlayer();
  function use(item, m=player, event='onUse') { return dispatchItemEvent(world,item,event,m); }
  const carry = (id,m=player) => api.game.inventory.findInPack(m,i=>i.definitionId===id);
  function accept(m=player) {
    use(source,m);
    m.client.click();
    return carry('MagicKey',m);
  }
  function visit(station, m=player) {
    const box = api.game.findItem(i=>i.station===station);
    api.game.mobile.move(m,{x:box.x,y:box.y,z:box.z,map:box.map});
    use(box,m,station==='entry'?'onWalkOn':'onUse');
  }
  function solve(station) {
    visit(station);
    for (const direction of ['East','East','East','South','South','South']) {
      const row = player.client.lines.slice(2).findIndex(t=>t.startsWith(direction) && t.endsWith('[open]'));
      expect(row).toBeGreaterThanOrEqual(0);
      player.client.click(row);
    }
  }
  vi.spyOn(Math,'random').mockReturnValue(0);
  return {api,world,source,makePlayer,connect,player,carry,use,accept,visit,solve};
}

it('opens both maze boxes in order, rejects stale guesses and awards one gem',()=>{
  const {player,carry,accept,visit,solve}=setup();
  const key=accept();
  expect(key).toMatchObject({movable:false,roomKey:{owner:player.serial}});
  visit('entry');
  expect(player.y).toBe(1173);
  visit('east');
  expect(player.client.sendSystemMessage).toHaveBeenCalledWith('Start with the west box.');
  visit('north');
  expect(player.client.answer).toBeUndefined();
  visit('west');
  const trap=player.client.lines.slice(2).findIndex(t=>t.endsWith('[trap]'));
  expect(trap).toBeGreaterThanOrEqual(0);
  player.client.click(trap);
  expect(carry('CopperPuzzleKey')).toBeNull();
  solve('west');
  expect(carry('CopperPuzzleKey').puzzleSession).toBe(key.serial);
  solve('east');
  expect(carry('GoldPuzzleKey').puzzleSession).toBe(key.serial);
  visit('north');
  player.client.answer('112');
  expect(player.client.hint).toContain('Correct: 2 | Misplaced: 0');
  player.x+=8;
  player.client.answer('111');
  expect(carry('ExperimentalGem')).toBeNull();
  visit('north');
  const answer=player.client.answer;
  answer('111');
  answer('111');
  expect(player).toMatchObject({map:5,x:1097,y:1176,z:-5});
  const gem=carry('ExperimentalGem');
  expect(gem).toMatchObject({gemOwner:player.serial,blessed:true});
  for (const id of ['MagicKey','CopperPuzzleKey','GoldPuzzleKey']) expect(carry(id)).toBeNull();
  expect(player.client.sendSystemMessage.mock.calls.filter(([msg])=>msg.includes('experimental gem'))).toHaveLength(1);
});

it('binds source replies to a nearby user and passage to the key owner',()=>{
  const {api,world,source,player,carry,use,makePlayer,accept,visit}=setup();
  use(source);
  const reply=player.client.click;
  player.x+=5;
  reply();
  expect(carry('MagicKey')).toBeNull();
  player.x=source.x;
  const key=accept();
  const other=makePlayer();
  setItemParent(world,key,api.game.inventory.findBackpack(other).serial);
  visit('entry',other);
  expect(other.y).toBe(1175);
  visit('entry');
  expect(player.y).toBe(1175);
  setItemParent(world,key,api.game.inventory.findBackpack(player).serial);
  visit('entry');
  expect(player.y).toBe(1173);
});

it.each([false,true])('expires after thirty minutes and clears the session, restored = %s', restart=>{
  vi.useFakeTimers();
  const {api,world,player,carry,accept,visit,solve,connect}=setup();
  const key=accept();
  const deadline=key.roomKey.expires;
  expect(deadline).toBe(Date.now()+30*60_000);
  visit('entry');solve('west');solve('east');
  vi.advanceTimersByTime(29*60_000);
  if (restart) restoreWorld(world,JSON.parse(JSON.stringify(snapshotWorld(world))));
  const owner=restart ? connect(api.game.mobileBySerial(player.serial)) : player;
  const current=carry('MagicKey',owner);
  expect(current.roomKey.expires).toBe(deadline);
  dispatchItemEvent(world,current,'onTick',1000);
  expect(carry('GoldPuzzleKey',owner).puzzleSession).toBe(current.serial);
  visit('north',owner);
  vi.advanceTimersByTime(60_000);
  owner.client.answer('111');
  expect(carry('ExperimentalGem',owner)).toBeNull();
  dispatchItemEvent(world,current,'onTick',1000);
  expect(owner).toMatchObject({map:5,x:1097,y:1176,z:-5});
  for (const id of ['MagicKey','CopperPuzzleKey','GoldPuzzleKey']) expect(carry(id,owner)).toBeNull();
});
