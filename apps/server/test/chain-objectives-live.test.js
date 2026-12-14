import { describe, expect, it, vi } from 'vitest';
import * as protocol from '@uo/protocol';
import { World } from '../src/world/world.js';
import { createItem, destroyItem } from '../src/world/items.js';
import { serializeMobile } from '../src/world/persistence.js';
import { CommandRegistry } from '../src/net/commands.js';
import loader, { unavailableObjectives } from '../../scripts/src/quests/chain-loader.js';
import commands, { payStage } from '../../scripts/src/commands/quest/chain.js';
import npcs from '../../scripts/src/npcs/vendors/chain-quest-givers.js';
import animate from '../../scripts/src/spells/necro/animate-dead.js';
import inspire from '../../scripts/src/spells/bard/inspire.js';
import tribulation from '../../scripts/src/spells/bard/tribulation.js';
import despair from '../../scripts/src/spells/bard/despair.js';
import { buildPuzzleChest, buildRaiseSwitch } from '../../scripts/src/items/scripts/world/mechanism-items.js';
import buildSoulforge from '../../scripts/src/items/scripts/functional/soulforge.js';
import * as gardens from '../src/systems/housing/magincia-plants.js';
import * as statusEffects from '../src/status-effects.js';
import * as peerlessBosses from '../src/systems/bosses/peerless-bosses.js';
import { buildArcaneCircle } from '../../scripts/src/items/scripts/functional/decorative-addons.js';
import whispering from '../../scripts/src/spells/bard/whispering.js';
import garden from '../../scripts/src/commands/housing/garden.js';

function setup() {
  const world = new World();
  const pos={x:100,y:100,z:0,map:1};
  const player=world.createMobile({...pos,name:'Faye'});
  const state={mobile:player,send:vi.fn(),sendSystemMessage:vi.fn(),account:{accessLevel:'Player'}};
  player.client=state;player.isPlayer=true;
  const pack=createItem(world,{itemId:0xe75,parent:player.serial,layer:21,container:true});
  const create=data=>createItem(world,{...pos,parent:pack.serial,...data});
  const api={world,protocol,systems:{},events:world.events,commands:new CommandRegistry(),
    lifecycle:{event:(bus,key,fn)=>bus.on(key,fn)},
    game:{inventory:{findBackpack:()=>pack,packItems:()=>[...world.items.values()].filter(i=>i.parent===pack.serial)},
      mobile:{giveItem:vi.fn((_mob,data)=>create(data))},
      item:{destroy:serial=>{destroyItem(world,serial);return true;}}},
    gumps:{send:vi.fn((target,opts,reply)=>{state.reply=buttonId=>reply({buttonId});state.lines=opts.texts;})},
  };
  loader(api);commands(api);npcs(api);
  const sys=api.systems.questChains;
  const run=line=>api.commands.dispatch(line,{state,sender:player,world});
  const start=(id,stage=0)=>{
    expect(sys.start(player,id).ok).toBe(true);
    const progress=sys.status(player,id);
    progress.stage=stage;
    return progress;
  };
  const talk=target=>world.events.emit('mobile:doubleclick',{target,player});
  return {api,player,world,pack,create,state,sys,start,talk,run,pos};
}

describe('chain progress from server actions',()=>{
  it('uses the real journal menu and counts completed dummy exercises only in the current stage',()=>{
    const {state,run,player,sys,world}=setup();
    expect(run('chain list')).toBe(true);
    expect(state.lines[0]).toBe('Quest chains');
    state.reply(100);
    expect(state.lines.some(t=>t==='Accept quest')).toBe(true);
    state.reply(100);
    expect(Object.keys(player._chainQuests)).toHaveLength(1);
    run('chain start discipline');
    for(let i=0;i<9;i++)world.events.emit('combat:practice',{player,dummy:{}});
    expect(sys.advance(player,'discipline').ok).toBe(false);
    world.events.emit('combat:practice',{player,dummy:{}});
    expect(sys.advance(player,'discipline').ok).toBe(true);
    expect(unavailableObjectives({stages:[{objectives:[{kind:'use',target:'unknown'}]}]})).toEqual(['use']);
  });
  it('warns before accepting quests with unregistered targets and previews a readable reward',()=>{
    const {api,state,run,sys}=setup();
    api.monsters={get:()=>null};
    const chain = sys.get('dark-tides');
    api.systems.questChains.list=()=>[chain];
    run('chain list');
    expect(state.lines[2]).toContain('Check with staff');
    state.reply(100);
    expect(state.sendSystemMessage).toHaveBeenCalledWith(expect.stringContaining('restless-corpse'));
    expect(state.sendSystemMessage).toHaveBeenCalledWith(expect.stringMatching(/^Reward: .*gold/));
    api.monsters.get=()=>({definitionId:'registered'});
    run('chain list');
    expect(state.lines[2]).toContain('Available');
  });
  it('requires a successful summon and a real party member, and counts once per cast',()=>{
    const {api,player,world,state,sys,start,pos}=setup();
    const ctx={sender:player,state};
    start('dark-tides',sys.get('dark-tides').stages.findIndex(s=>s.objectives[0].kind==='cast'));
    api.ctx={spawnFactory:()=>null};
    animate.cast(api,ctx);
    expect(sys.advance(player,'dark-tides').ok).toBe(false);
    api.ctx.spawnFactory=()=>world.createMobile(pos);
    animate.cast(api,ctx);
    expect(sys.advance(player,'dark-tides').ok).toBe(true);
    const bard=start('bard-mastery-2-felean');
    const others=[world.createMobile(pos),world.createMobile(pos)];
    for(const m of others)m.client={send:vi.fn()};
    inspire.cast(api,ctx);
    expect(bard.counters).toEqual({});
    api.party={partyOf:()=>({members:others.map(m=>m.serial)})};
    inspire.cast(api,ctx);
    expect(bard.counters['special:inspire-in-party']).toBe(1);
    inspire.cast(api,ctx);inspire.cast(api,ctx);
    expect(sys.advance(player,'bard-mastery-2-felean').ok).toBe(true);
    const enemy=world.createMobile({...pos,notoriety:6});
    tribulation.cast(api,ctx);
    expect(sys.advance(player,'bard-mastery-2-felean').ok).toBe(true);
    enemy._tribulationUntil=0;
    despair.cast(api,ctx);
    expect(sys.advance(player,'bard-mastery-2-felean').ok).toBe(false);
    enemy._tribulationUntil=Date.now()+1000;
    despair.cast(api,ctx);
    expect(sys.advance(player,'bard-mastery-2-felean').completedChain).toBe(true);
  });
  it('tests a sequence on the server and rejects expired, wrong and repeated picks',()=>{
    const {state,sys,talk,start,player,world,pos}=setup();
    const p=start('sacred-quest');
    const kill=victim=>world.events.emit('mobile:killed',{killer:player,victim});
    kill({kind:'stygian-drake',controlMaster:player.serial});
    expect(p.counters).toEqual({});
    for (let i=0;i<5;i++) kill(world.createMobile({...pos,kind:'stygian-drake'}));
    expect(sys.advance(player,'sacred-quest').ok).toBe(true);
    const npc=world.createMobile({...pos,kind:'trinity-keeper'});
    const buttons=()=>state.lines[0].match(/Body|Mind(?= before|\.| last)|Spirit/g)
      .map(label=>100+state.lines.slice(2).indexOf(label));
    talk(npc);
    const wrong=buttons()[1];
    state.reply(wrong);
    expect(p.counters).toEqual({});
    talk(npc);
    npc.x+=3;
    state.reply(buttons()[0]);
    expect(p.counters).toEqual({});
    npc.x=pos.x;talk(npc);
    const order=buttons();
    const reply=state.reply;
    reply(order[0]);reply(order[1]);
    state.reply(order[1]);
    expect(sys.advance(player,'sacred-quest').ok).toBe(false);
    state.reply(order[2]);
    expect(sys.advance(player,'sacred-quest').ok).toBe(true);
    talk(npc);
    expect(sys.advance(player,'sacred-quest').ok).toBe(true);
    kill(world.createMobile({...pos,kind:'stygian-dragon'}));
    expect(sys.advance(player,'sacred-quest').completedChain).toBe(true);
  });
  it('isolates hive allegiances and counts only enemies through a save',()=>{
    const {player,world,sys,start,talk,pos}=setup();
    const other=world.createMobile(pos);
    const id='solen-hive';
    start(id);
    sys.start(other,id);
    talk(world.createMobile({...pos,kind:'black-solen-queen-npc'}));
    talk(world.createMobile({...pos,kind:'red-solen-queen-npc'}));
    sys.recordTalk(other,'solen-matriarch-red');
    expect(sys.advance(player,id).ok).toBe(true);
    expect(sys.advance(other,id).ok).toBe(true);
    const restored=JSON.parse(JSON.stringify(serializeMobile(player)));
    for(let i=0;i<8;i++){
      sys.recordKill(restored,'black-solen-worker');
      sys.recordKill(other,'black-solen-worker');
    }
    expect(sys.advance(restored,id).ok).toBe(false);
    expect(sys.advance(other,id).ok).toBe(true);
    for(let i=0;i<8;i++) sys.recordKill(restored,'red-solen-worker');
    expect(sys.advance(restored,id).ok).toBe(true);
    expect(sys.advance(restored,id,[{tagId:'red-solen-egg',amount:3}]).completedChain).toBe(true);
    expect(sys.collectionCount([{tagId:'gem-emerald',amount:5},{definitionId:'ruby',amount:2},
      {definitionId:'fake',name:'diamond'}],'any-gem')).toBe(7);
  });
  it('keeps focus on the caster and credits only an affected boss',()=>{
    const {api,player,world,pos,start,sys}=setup();
    api.statusEffects=statusEffects;
    api.systems.peerlessBosses=peerlessBosses;
    start('spellweaving-quest');
    const circle=buildArcaneCircle(api);
    circle.onUse(world,pos,player);
    expect(statusEffects.has(player,'arcane-focus')).toBe(true);
    expect(statusEffects.has(world,'arcane-focus')).toBe(false);
    expect(sys.advance(player,'spellweaving-quest').ok).toBe(true);
    player._arcaneFocusLevel=4;
    circle.onUse(world,pos,player);
    expect(player._arcaneFocusLevel).toBe(4);
    start('bard-mastery-3-hareus',2);
    const mob=world.createMobile({...pos,kind:'rat'});
    mob.hidden=true;
    whispering.cast(api,{sender:player});
    expect(mob.hidden).toBe(false);
    expect(sys.advance(player,'bard-mastery-3-hareus').ok).toBe(false);
    const boss=world.createMobile({...pos,kind:'exodus'});
    whispering.cast(api,{sender:player});
    expect(boss._slowedUntil).toBeGreaterThan(Date.now());
    expect(sys.advance(player,'bard-mastery-3-hareus').completedChain).toBe(true);
  });
  it('counts unique levers and rechecks the player position on a real prompt response',()=>{
    const {api,player,sys,world,create,start,pos}=setup();
    const progress=start('underworld-puzzle-room',1);
    const lever=buildRaiseSwitch(api);
    const target=create({parent:0,itemId:10});
    target.raise=()=>true;
    for(let i=0;i<4;i++){
      const it=create({parent:0,itemId:0x108c});
      it._raisableTargetSerial=target.serial;
      lever.onUse(world,it,player);lever.onUse(world,it,player);
      expect(progress.counters['use:puzzle-lever']).toBe(i+1);
    }
    expect(sys.advance(player,'underworld-puzzle-room').ok).toBe(true);
    const puzzle=buildPuzzleChest(api);
    const chest=create({itemId:0xe40,parent:0});
    chest.combination=[2,2,2,2,2];chest.locked=true;
    let reply;
    api.prompts={ask:(_s,_o,fn)=>{reply=fn;}};
    puzzle.onUse(world,chest,player);
    player.x+=9;reply({text:'22222'});
    expect(chest.locked).toBe(true);
    player.x=pos.x;puzzle.onUse(world,chest,player);reply({text:'11111'});
    expect(sys.advance(player,'underworld-puzzle-room').ok).toBe(false);
    chest.guesses[player.serial].lastAt=0;
    puzzle.onUse(world,chest,player);reply({text:'22222'});
    expect(sys.advance(player,'underworld-puzzle-room').completedChain).toBe(true);
  });
  it('requires a real nearby Soulforge and keeps distinct item serials across a save',()=>{
    const {api,player,sys,world,start,pos}=setup();
    start('knowledge-of-the-soulforge',1);
    const forge=buildSoulforge(api);
    forge.onUse(world,{...pos,x:190},player);
    expect(sys.advance(player,'knowledge-of-the-soulforge').ok).toBe(false);
    forge.onUse(world,pos,player);
    expect(sys.advance(player,'knowledge-of-the-soulforge').ok).toBe(true);
    start('mastering-the-soulforge');
    const forgeOne=(mob,serial)=>sys.recordAction(mob,'imbue','any-tier-1',1,serial);
    forgeOne(player,100);
    const restored=JSON.parse(JSON.stringify(serializeMobile(player)));
    forgeOne(restored,100);forgeOne(restored,200);
    expect(sys.advance(restored,'mastering-the-soulforge').ok).toBe(false);
    forgeOne(restored,300);
    expect(sys.advance(restored,'mastering-the-soulforge').ok).toBe(true);
  });
  it('counts only successful plantings on rented patches',()=>{
    const {api,start,player,run,sys}=setup();
    api.systems.maginciaPlants=gardens;
    garden(api);
    const p=start('treefellow-wood');
    run('garden seed sapling');
    expect(p.counters).toEqual({});
    for (let i=0;i<5;i++){
      player.x++;
      run('garden rent');run('garden seed sapling');run('garden seed sapling');
      expect(p.counters['use:sapling']).toBe(i+1);
    }
    expect(sys.advance(player,'treefellow-wood').completedChain).toBe(true);
  });
  it('settles a donation across backpack stacks once with a fresh proximity check',()=>{
    const {player,state,world,talk,sys,create,start,run,pos}=setup();
    start('honest-beggar');
    const beggar=world.createMobile({...pos,kind:'honest-beggar'});
    const gold=create({itemId:0xeed,amount:35});
    const second=create({itemId:0xeed,amount:25});
    talk(beggar);const expired=state.reply;
    player.x+=10;expired(100);
    expect(gold.amount).toBe(35);
    player.x=pos.x;talk(beggar);const accept=state.reply;accept(100);accept(100);
    expect(world.items.has(gold.serial)).toBe(false);
    expect(second.amount).toBe(10);
    run('chain advance honest-beggar');
    talk(beggar);run('chain advance honest-beggar');
    expect(sys.status(player,'honest-beggar').completed).toBe(true);
    expect(player.virtues.compassion).toBe(150);
  });
  it('requires the bucket definition, rejects renamed objects and leaves declined gifts untouched',()=>{
    const {player,state,world,talk,sys,create,start,pos}=setup();
    start('battered-bucket');
    const keeper=world.createMobile({...pos,kind:'well-keeper'});
    const fake=create({itemId:0xe40,name:'Bucket'});
    talk(keeper);state.reply(100);
    expect(world.items.has(fake.serial)).toBe(true);
    expect(sys.advance(player,'battered-bucket').ok).toBe(false);
    const bucket=create({itemId:0x9b5,definitionId:'q-battered-bucket'});
    talk(keeper);state.reply(101);
    expect(world.items.has(bucket.serial)).toBe(true);
    talk(keeper);state.reply(100);
    expect(world.items.has(bucket.serial)).toBe(false);
    expect(sys.advance(player,'battered-bucket').completedChain).toBe(true);
  });
  it('refuses renamed items as substitutes for typed resources',()=>{
    const {sys}=setup();
    expect(sys.collectionCount([{definitionId:'log',name:'scroll blank',amount:10}],'scroll-blank')).toBe(0);
  });
  it('rolls back a partial reward and allows one retry without inflating gold or mastery',()=>{
    const {player,world,api,sys,start,create}=setup();
    const p=start('khaldun-nightmare',sys.get('khaldun-nightmare').stages.length-1);
    const stage=sys.get('khaldun-nightmare').stages[p.stage];
    for(const obj of stage.objectives)for(let i=0;i<obj.count;i++)sys.recordKill(player,obj.target);
    const settle=()=>sys.advance(player,'khaldun-nightmare',[],reward=>payStage(api,player,reward));
    const prior=world.items.size;
    api.game.mobile.giveItem.mockImplementationOnce((m,desc)=>create(desc)).mockReturnValueOnce(null);
    expect(settle().reason).toBe('reward-delivery');
    expect(player.gold).toBe(0);
    expect(world.items.size).toBe(prior);
    expect(settle().completedChain).toBe(true);
    expect(settle().ok).toBe(false);
    const payouts=[...api.game.inventory.packItems(player)].filter(i=>i.itemId===0xeed);
    expect(payouts).toHaveLength(1);
    expect(payouts[0].amount).toBe(stage.reward.gold);
    expect(player.gold).toBe(0);
    payStage(api,player,{mastery:{school:'bard',spell:'despair'},virtue:'humility',virtueAmount:10});
    const saved=JSON.parse(JSON.stringify(serializeMobile(player)));
    expect(saved.masteryUnlocked).toEqual(['bard:despair']);
    expect(saved.virtues.humility).toBe(10);
    expect(saved.fame).toBeGreaterThan(0);
  });
});
