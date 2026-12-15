import { describe, expect, it, vi } from 'vitest';
import * as protocol from '@uo/protocol';
import register from '../../scripts/src/commands/housing/university.js';
import { World } from '../src/world/world.js';
import { createScriptGameApi } from '../src/script-game-api.js';
import { HouseRegistry } from '../src/systems/housing/houses.js';

function setup() {
  const world = new World();
  const game = createScriptGameApi({ world, protocol });
  const houses = new HouseRegistry().attachWorld(world);
  const api = {
    game, world, houses, protocol, events:world.events,
    commands:{register:vi.fn(),unregister:vi.fn()},gumps:{send:vi.fn()},
    systems:{crafting:{getRecipe:id => id === 1001 ? {id,name:'Dagger'} : null}},
    spellComposer:{getPublished:spellId => spellId === 19021 ? {spellId,studyAllowed:true,ownerAccount:'master',name:'Flash'} : null},
  };
  const dispose = register(api);
  const cmd = api.commands.register.mock.calls[0][0];
  const player = name => {
    const mob = world.createMobile({name,map:1,x:102,y:102,z:0});
    mob.hp = 80;
    mob.client = {mobile:mob,account:{username:name},send:vi.fn(),sendSystemMessage:vi.fn()};
    const bag = world.createItem({itemId:0xe75,parent:mob.serial,layer:21});
    const give = data => game.mobile.giveItem(mob,data);
    const run = text => cmd.run({sender:mob,state:mob.client,args:text ? text.split(' ') : []});
    const play = notes => world.events.emit('instrument:played',{player:mob,notes});
    return {mob,run,play,bag,give};
  };
  const master = player('Master'), pupil = player('Student');
  const h = houses.place(master.mob,{map:1,x1:100,x2:110,y1:100,y2:110,z:0});
  const coins = pupil.give({itemId:0xeed,amount:37});
  const paper = pupil.give({itemId:0x0ef3,amount:1,definitionId:'blank-scroll'});
  const lesson = () => {
    master.run('teach CEG 25 Britain University');
    master.play('CEG');
    pupil.run('enroll');
    pupil.play('CEG');
  };
  return {api,world,houses,h,master,pupil,coins,paper,dispose,lesson};
}

describe('player universities on the classic protocol',() => {
  it('requires live instruction and a matching practical, then pays once for a readable diploma across restart',() => {
    const {master,pupil,h,houses,coins,paper,world} = setup();
    master.run('teach CEG 25 Britain University');
    pupil.run('enroll');
    expect(h.university.pupils).toHaveLength(0);
    master.play('CEG');
    pupil.run('enroll');
    pupil.play('CGA');
    pupil.run('graduate 25');
    expect(coins.amount).toBe(37);
    pupil.play('CEG');
    const snap = JSON.parse(JSON.stringify(houses.snapshot()));
    houses.restoreSnapshot(snap);
    pupil.run('graduate 50');
    expect(coins.amount).toBe(37);
    pupil.run('graduate 25');
    pupil.run('graduate 25');
    expect(coins.amount).toBe(12);
    expect(world.items.has(paper.serial)).toBe(false);
    const id = houses.get(h.id).university.pupils[0].diploma;
    expect(world.items.get(id)).toMatchObject({parent:pupil.bag.serial,script:'readable-book',author:'Master',writable:false});
    expect(world.items.get(id).pages[0]).toContain('Student');
    expect([...world.items.values()].filter(i=>i.parent===master.bag.serial)).toMatchObject([{itemId:0xeed,amount:25}]);
  });

  it('does not debit a class changed after opening the payment gump or transfer a class to a new owner',() => {
    const {api,lesson,master,pupil,h,houses,coins} = setup();
    lesson();
    pupil.run();
    const [,gump,reply] = api.gumps.send.mock.calls.at(-1);
    expect(gump.texts).toContain('Pay 25 gp and receive diploma');
    master.run('teach CEG 500 Castle');
    reply({buttonId:1});
    expect(coins.amount).toBe(37);
    expect(h.university.fee).toBe(500);
    houses.transferOwnership(h,pupil.mob);
    expect(h.university).toBeNull();
  });

  it('prevents account alts, banned or absent pupils and failed delivery from obtaining an award',() => {
    const {h,master,pupil,world,coins,paper,lesson} = setup();
    pupil.mob.client.account.username='MASTER';
    lesson();
    expect(h.university.pupils).toEqual([]);
    pupil.mob.client.account.username='Student';
    lesson();
    master.mob.z=20;
    pupil.run('graduate 25');
    master.mob.z=0;
    h.bans.add(pupil.mob.serial);
    pupil.run('graduate 25');
    h.bans.clear();
    master.bag.layer=0;
    const before = world.items.size;
    pupil.run('graduate 25');
    expect(world.items.size).toBe(before);
    expect(coins.amount).toBe(37);
    expect(paper.amount).toBe(1);
    expect(h.university.pupils[0].diploma).toBeUndefined();
  });

  it('accepts a learned edition and requires success from the crafting system',() => {
    const {world,h,master,pupil,dispose} = setup();
    master.run('teach #19021 0 Lyceum');
    const cast = player => world.events.emit('schema:cast',{player,spellId:19021});
    cast(master.mob);
    pupil.run('enroll');
    cast(pupil.mob);
    expect(h.university.pupils[0].passed).toBe(false);
    const book=pupil.give({itemId:0xff0,script:'spell-schema-codex'});
    book.schemaSpells=[19021];
    cast(pupil.mob);
    expect(h.university.pupils[0].passed).toBe(true);
    master.run('teach +1001 0 Artisans');
    const craft = (player,ok) => world.events.emit('craft:completed',{player,recipe:{id:1001},result:{ok}});
    craft(master.mob,true);
    pupil.run('enroll');
    craft(pupil.mob,false);
    expect(h.university.pupils[0].passed).toBe(false);
    craft(pupil.mob,true);
    expect(h.university.pupils[0].passed).toBe(true);
    master.run('teach CEG 0 Minstrels');
    dispose();
    master.play('CEG');
    expect(h.university.open).toBe(false);
  });
});
