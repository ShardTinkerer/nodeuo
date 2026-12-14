import { afterEach, expect, it, vi } from 'vitest';
import * as protocol from '@uo/protocol';
import { World } from '../src/world/world.js';
import { MonsterRegistry } from '../src/world/monsters.js';
import { AIScheduler } from '../src/world/ai.js';
import { findPath } from '../src/world/pathfind.js';
import { serializeMobile } from '../src/world/persistence.js';
import { CommandRegistry } from '../src/net/commands.js';
import { createScriptGameApi } from '../src/script-game-api.js';
import * as statusEffects from '../src/status-effects.js';
import * as crafting from '../src/systems/crafting/index.js';
import * as templates from '../src/world/templates.js';
import { killMobile } from '../src/corpse.js';
import monsters from '../../scripts/src/data/config/monsters.json';
import aggressive from '../../scripts/src/npcs/ai/aggressive.js';
import quests from '../../scripts/src/quests/chain-loader.js';
import commands from '../../scripts/src/commands/quest/chain.js';
import npcs from '../../scripts/src/npcs/vendors/chain-quest-givers.js';
import rewards from '../../scripts/src/items/loaders/quest-rewards.js';
import skills from '../../scripts/src/commands/debug/skills-utility.js';
import inscription from '../../scripts/src/crafting/inscription.js';
import craft from '../../scripts/src/commands/crafting/craft.js';
import haochi from '../../scripts/src/quests/haochi.js';
import buildGate, { registerMoongateCommand } from '../../scripts/src/items/scripts/world/public-moongate.js';

const id = 'haochis-trials';
const dispose = [];
afterEach(() => {
  while (dispose.length) dispose.pop()();
  vi.useRealTimers();
});

function setup() {
  vi.useFakeTimers();
  const world = new World();
  const api = {
    world, game: createScriptGameApi({ world, protocol }), protocol, statusEffects,
    events: world.events, lifecycle: { event: (bus, name, fn) => fn ? bus.on(name, fn) : world.events.on(bus, name) },
    systems: { crafting }, ctx: {}, ai: new AIScheduler(world, {}), combat: {}, spawner: {},
    commands: new CommandRegistry(), monsters: new MonsterRegistry(), templates,
    gumps: { send: (state, opts, reply) => { state.gump = { opts, reply }; } },
  };
  for (const mob of monsters.filter(m => ['oni','yamandon'].includes(m.definitionId))) api.monsters.register(mob);
  for (const register of [aggressive, quests, commands, npcs, rewards, skills, inscription, craft, registerMoongateCommand, haochi]) {
    dispose.push(register(api));
  }
  const seed = api.systems.worldContentSeeds.get(id);
  expect(seed.apply({facets:[1]}).added).toBe(0);
  expect(seed.apply().added).toBe(3);
  expect(seed.apply().added).toBe(0);
  const player = world.createMobile({ map:4, x:718, y:1162, z:25, body:400, name:'Aiko', hp:100 });
  player.skills = { 24:100 };
  const state = { mobile:player, send:vi.fn(), sendSystemMessage:vi.fn(), account:{accessLevel:'Player'} };
  player.client=state;
  const pack = api.game.item.create({ itemId:0xe75, layer:21, parent:player.serial });
  const inventory = () => [...api.game.inventory.packItems(player)];
  const run = text => api.commands.dispatch(text, {state, world, sender:player});
  const chain=api.systems.questChains;
  run('chain start '+id);
  const p=chain.status(player,id);
  const claim = () => run('chain advance '+id);
  const npc = kind => api.game.findMobile(m => m.kind===kind);
  const talk = kind => api.events.emit('mobile:doubleclick',{ player, target:npc(kind) });
  const move = dest => api.game.mobile.move(player,dest);
  const gate = api.game.item.create({ itemId:0x1fd4, script:'public-moongate', x:802,y:1204,z:25,map:4 });
  const open = () => buildGate(api).onUse(world,gate,player);
  return {api,world,seed,player,state,pack,inventory,run,claim,p,talk,npc,move,gate,open};
}

it('runs all seven trials through commands, NPCs, timed concentration, escorted travel and killMobile',()=>{
  const {api,world,seed,player,state,pack,inventory,run,claim,p,talk,npc,move,gate,open}=setup();
  expect(p.stage).toBe(0);
  const duel = () => talk('haochi-trial-master');
  for(let i=0;i<3;i++){
    duel();
    const opponent = api.game.mobileBySerial(p.duelSerial);
    expect(opponent?.kind).toBe('duel-opponent');
    expect(api.ai.bindings.has(opponent.serial)).toBe(true);
    duel();
    expect(p.duelSerial).toBe(opponent.serial);
    killMobile(world,opponent,player);
    expect(p.counters['slay:duel-opponent']).toBe(i+1);
  }
  claim();
  expect(p.stage).toBe(1);
  const blank=api.game.item.create({itemId:0xe34,amount:2,parent:pack.serial});
  run('craft 22250');
  vi.advanceTimersByTime(6000);
  expect(p.counters).toEqual({});
  expect(blank.amount).toBe(2);
  api.game.item.create({itemId:0xfbf, parent:pack.serial,tool:{charges:4}});
  run('craft 22250');
  vi.advanceTimersByTime(6000);
  expect(blank.amount).toBe(1);
  expect(inventory().some(i=>i.definitionId==='tokuno-calligraphy-scroll')).toBe(true);
  claim();
  expect(p.stage).toBe(2);
  run('meditate');
  const start = Date.now();
  for(let i=1;i<=7199;i++) statusEffects.tickAll(world,start+1000*i);
  claim();
  expect(p.stage).toBe(2);
  expect(p.meditatedMs).toBe(7_199_000);
  statusEffects.tickAll(world,start+7_200_000);
  vi.setSystemTime(start+7_200_000);
  claim();
  expect(p.stage).toBe(3);
  move({map:4,x:738,y:1255,z:30});
  talk('daimyo-tao');
  const pilgrim=npc('haochi-pilgrim');
  expect(pilgrim.escortMasterSerial).toBe(player.serial);
  // Walk the route on the local Tokuno land/statics, using the same movement
  // checks as actual AI. When art is absent the default test terrain is flat.
  const path = findPath({facet:4,sx:player.x,sy:player.y,sz:player.z,gx:gate.x,gy:gate.y,goalRadius:0,maxNodes:16000});
  expect(path?.length).toBeGreaterThan(60);
  const escortStep = () => {
    vi.advanceTimersByTime(500);
    api.ai.pathfinding.beginPulse();
    api.ai.behaviors.get('haochi-pilgrim').tick({ now: Date.now(),broadcastMove(){} }, pilgrim, api.ai.bindings.get(pilgrim.serial).state);
  };
  for(const direction of path) {
    player.direction=direction;
    expect(api.ai.stepMobile(player,direction)).toBe(true);
    escortStep();
    escortStep();
  }
  for(let i=0;i<8;i++) escortStep();
  expect(Math.max(Math.abs(pilgrim.x-gate.x),Math.abs(pilgrim.y-gate.y))).toBeLessThanOrEqual(3);
  open();
  state.gump.reply({buttonId:100+gate.gateNetwork.findIndex(g=>g.name==='Isamu-Jima')});
  expect(player).toMatchObject({map:4,x:1169,y:998});
  expect(pilgrim.x).toBeGreaterThan(1100);
  expect(npc('haochi-pilgrim')).toBeNull();
  claim();
  expect(p.stage).toBe(4);
  for (const kind of ['oni','yamandon']) {
    const target=api.ctx.spawnFactory(world,kind,{map:4,x:player.x+1,y:player.y,z:player.z});
    killMobile(world,target,player);
    claim();
  }
  expect(p.stage).toBe(6);
  talk('emperor-of-tokuno');
  expect(p.counters).toEqual({});
  move({map:4,x:734,y:1255,z:30});
  talk('emperor-of-tokuno');
  claim();claim();
  expect(p.completed).toBe(true);
  expect(inventory().filter(it=>it.definitionId==='mask-of-haochi')).toHaveLength(1);
  expect(inventory().filter(it=>it.itemId===0xeed).reduce((n,it)=>n+it.amount,0)).toBe(4300);
  expect(seed.remove().removed).toBe(3);
});

it('pauses meditation on movement, combat and logout and never counts a suspended clock',()=>{
  const {world,p,run,player,state}=setup();
  p.stage=2;
  const tick = ms => {
    vi.advanceTimersByTime(ms);
    statusEffects.tickAll(world,Date.now());
  };
  player.flags |= 0x40;
  run('meditate');
  tick(1000);
  expect(p.meditatedMs).toBeUndefined();
  player.flags &= ~0x40;
  run('meditate');
  tick(1000);
  run('meditate');
  tick(1000);
  expect(p.meditatedMs).toBe(2000);
  player.x++;
  tick(1000);
  expect(statusEffects.has(player,'haochi-meditation')).toBe(false);
  run('meditate');
  tick(3600000);
  expect(p.meditatedMs).toBe(2000);
  tick(1000);
  state.combatant=123;
  tick(1000);
  expect(statusEffects.has(player,'haochi-meditation')).toBe(false);
  state.combatant=0;
  run('meditate');
  tick(1000);
  world.events.emit('player:logout',{mobile:player});
  tick(7200000);
  expect(p.meditatedMs).toBe(4000);
  expect(p.counters).toEqual({});
  const saved=JSON.parse(JSON.stringify(serializeMobile(player)));
  expect(saved._chainQuests[id].meditatedMs).toBe(4000);
});

it('does not count another challenger, duplicate death reports or distant teacher interactions',()=>{
  const {api,player,world,p,talk,move}=setup();
  const near={map:4,x:718,y:1162,z:25};
  move({...near,x:721});
  talk('haochi-trial-master');
  expect(p.duelSerial).toBeUndefined();
  move(near);
  talk('haochi-trial-master');
  const actual=api.game.mobileBySerial(p.duelSerial);
  const decoy=api.ctx.spawnFactory(world,'duel-opponent',near);
  killMobile(world,decoy,player);
  expect(p.counters).toEqual({});
  killMobile(world,actual,player);
  world.events.emit('mobile:killed',{killer:player,victim:actual});
  expect(p.counters['slay:duel-opponent']).toBe(1);
});

it('rejects a stale gate response, a missing escort and an expired pilgrim',()=>{
  const {p,player,talk,npc,move,gate,open,run,state}=setup();
  p.stage=3;
  const start = () => {
    move({map:4,x:738,y:1255,z:30});
    talk('daimyo-tao');
  };
  const atGate=()=>{
    move({map:4,x:802,y:1204,z:25});
    open();
    return gate.gateNetwork.findIndex(g=>g.name==='Isamu-Jima');
  };
  start();
  const index=atGate();
  move({map:4,x:796,y:1204,z:25});
  state.gump.reply({buttonId:100+index});
  expect(player.x).toBe(796);
  atGate();
  run('moongate '+(index+1));
  expect(player.x).toBe(1169);
  expect(p.counters).toEqual({});
  start();
  const pilgrim=npc('haochi-pilgrim');
  Object.assign(pilgrim,{map:4,x:802,y:1204,z:25});
  vi.advanceTimersByTime(1800001);
  atGate();
  state.gump.reply({buttonId:100+index});
  expect(player.x).toBe(1169);
  expect(p.counters).toEqual({});
});
