import { describe, expect, it, vi } from 'vitest';
import { World } from '../src/world/world.js';
import { snapshotWorld, restoreWorld } from '../src/world/persistence.js';
import * as maginciaPlants from '../src/systems/housing/magincia-plants.js';
import { CityLoyaltyRegistry } from '../src/systems/city-loyalty.js';
import { ballot, civicGreeting, closesAt, DAY, patrol, pledge, readTown, restockFactor, serveTown } from '../../scripts/src/commands/system/_council.js';
import register from '../../scripts/src/commands/system/council.js';

const start = Date.UTC(2026,11,14,9);
function setup() {
  const world = new World();
  const api = { world, systems:{maginciaPlants}, cityLoyalty:new CityLoyaltyRegistry(), dayNight:{hourOfDay:()=>22} };
  function make(accountName) {
    const actor = world.createMobile({ map:1,x:1495,y:1629,name:accountName });
    actor.hp = 100;
    actor.isPlayer = true;
    actor.accountName = accountName;
    actor.client = { mobile: actor, accountName, sendSystemMessage:vi.fn() };
    return actor;
  }
  return {api,actor:make('Willow'),make};
}

describe('Seven ports', () => {
  it('rejects a pledge by a ghost or defeated player',()=>{
    const {api,actor} = setup();
    actor.hp=0;
    pledge(api,actor,'Britain',start);
    actor.hp=100;
    actor.ghost=true;
    pledge(api,actor,'Britain',start);
    expect(api.world._councils).toBeUndefined();
  });
  it('requires real town membership, does not allow voting with another character twice',()=>{
    const {api,actor,make} = setup();
    expect(serveTown(api,actor,1,start)).toBe(false);
    pledge(api,actor,'Trinsic',start);
    expect(api.world._councils).toBeUndefined();
    pledge(api,actor,'Britain',start);
    const town = readTown(api.world,'Britain',start);
    ballot(api,actor,'Britain',town.term,2,start);
    expect(town.votes).toEqual([0,0,0]);
    expect(serveTown(api,actor,1,start)).toBe(true);
    const alt = make('WILLOW');
    pledge(api,alt,'Britain',start);
    expect(serveTown(api,alt,1,start)).toBe(false);
    expect(town.members).toHaveLength(1);
    ballot(api,actor,'Britain',town.term,1,start);
    ballot(api,alt,'Britain',town.term,0,start);
    expect(town.votes).toEqual([0,1,0]);
    expect(api.cityLoyalty.pointsOf('Willow','Britain')).toBe(50);
    expect(restockFactor(town,12)).toBeCloseTo(1.01);
  });
  it('resolves weekly votes once, awards double loyalty and archives the roll across saves',()=>{
    const {api,actor} = setup();
    pledge(api,actor,'Britain',start);
    const town = readTown(api.world,'Britain',start);
    serveTown(api,actor,0,start);
    ballot(api,actor,'Britain',town.term,0,start);
    const copy = new World();
    restoreWorld(copy,JSON.parse(JSON.stringify(snapshotWorld(api.world))));
    const cutoff = closesAt(start);
    expect(cutoff).toBe(Date.UTC(2026,11,21));
    expect(readTown(copy,'Britain',cutoff).policy).toBe(0);
    expect(readTown(copy,'Britain',cutoff+500).history).toHaveLength(1);
    expect(copy._councils.towns.Britain.history[0].champions).toEqual(['Willow']);
    expect(serveTown(api,actor,0,cutoff)).toBe(true);
    expect(api.cityLoyalty.pointsOf('Willow','Britain')).toBe(150);
    expect(restockFactor(town,12)).toBeCloseTo(1.11);
    expect(readTown(copy,'Britain',cutoff+DAY*42).members).toEqual([]);
  });
  it('keeps patrols with the same actor within the district and rejects invalid votes',()=>{
    const {api,actor} = setup();
    pledge(api,actor,'Britain',start);
    const town = readTown(api.world,'Britain',start);
    patrol(api,actor,'Britain',start);
    actor.x += 31;
    patrol(api,actor,'Britain',start+5000);
    expect(town.works[2]).toBe(0);
    patrol(api,actor,'Britain',start+18000);
    patrol(api,actor,'Britain',start+45000);
    expect(town.works[2]).toBe(1);
    expect(restockFactor(town,22)).toBeGreaterThan(restockFactor(town,12));
    actor.map = 0;
    ballot(api,actor,'Britain',town.term,1,start);
    actor.map = 1;
    ballot(api,actor,'Britain',town.term,155,start);
    expect(town.votes).toEqual([0,0,0]);
    expect(readTown(api.world,'Britain',closesAt(start)).policy).toBe(-1);
  });
  it('drives the classic gump from real events and rechecks player position',()=>{
    const {api,actor} = setup();
    let command, craft, dialog;
    api.gumps = {send:(state,spec,callback)=>{dialog={state,spec,callback};}};
    api.lifecycle = {event:(events,key,fn)=>{if(key==='craft:completed') craft=fn;}};
    api.commands = {register:cmd=>{command=cmd;},unregister:vi.fn()};
    const unload = register(api);
    command.run({state:actor.client});
    expect(dialog.spec.gumpId).toBe(0x43495649);
    dialog.callback({buttonId:1});
    craft({player:actor,result:{ok:false}});
    craft({player:actor,result:{ok:true}});
    const town = readTown(api.world,'Britain');
    expect(town.works).toEqual([0,1,0]);
    expect(civicGreeting(api,actor,actor)).toContain('vote');
    command.run({state:actor.client});
    actor.x = 0;
    dialog.callback({buttonId:1});
    expect(town.votes).toEqual([0,0,0]);
    unload();
    expect(api.commands.unregister).toHaveBeenCalledWith('council');
  });
});
