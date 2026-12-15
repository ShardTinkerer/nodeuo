import { afterEach, describe, expect, it, vi } from 'vitest';
import { playSound } from '@uo/protocol';
import registerBard from '../../scripts/src/commands/economy/bard.js';

function setup() {
  vi.useFakeTimers();
  const commands=new Map(), world={mobiles:new Map(),items:new Map()};
  const api={
    world,commands:{register:cmd=>commands.set(cmd.name,cmd),unregister:key=>commands.delete(key)},
    systems:{bardSkills:{musicCheck:vi.fn(()=>true)}},skillGain:{tryGain:vi.fn()},
    events:{emit:vi.fn()},gumps:{send:vi.fn()},protocol:{playSound},
  };
  const stop=registerBard(api);
  const player=(serial,itemId)=>{
    const mob={serial,map:0,x:100+serial,y:100,z:0,name:'Bard '+serial,hp:50};
    const client={mobile:mob,accountName:mob.name,send:vi.fn(),sendSystemMessage:vi.fn()};
    mob.client=client;
    const item={itemId,serial:50+serial,parent:serial,usesRemaining:8};
    world.items.set(item.serial,item);world.mobiles.set(serial,mob);
    const run=(args,cmd='orchestra')=>commands.get(cmd).run({sender:mob,state:client},args.split(' '));
    const sounds=()=>client.send.mock.calls.map(([packet])=>{
      expect(packet[0]).toBe(0x54);
      return Buffer.from(packet).readUInt16BE(2);
    });
    return {mob,client,item,run,sounds};
  };
  const lute=player(1,0xeb3), harp=player(2,0xeb1), guest=player(3,0x0e9c);
  return {api,commands,lute,harp,guest,player,stop};
}

afterEach(()=>{vi.clearAllTimers();vi.useRealTimers();});

describe('shared classic bard performances',()=>{
  it('plays simultaneous pitched parts and rests using ordinary positional sound packets for each nearby listener',()=>{
    const {api,lute,harp,guest,player}=setup();
    const far=player(40,0xeb1);
    lute.run('lead C.E 120');
    harp.run('join EG');
    harp.run('play');
    expect(api.systems.bardSkills.musicCheck).not.toHaveBeenCalled();
    lute.run('play');
    expect(guest.sounds()).toEqual([1028,1190]);
    vi.advanceTimersByTime(499);
    expect(guest.sounds()).toHaveLength(2);
    vi.advanceTimersByTime(1);
    expect(guest.sounds()).toEqual([1028,1190,1196]);
    vi.advanceTimersByTime(1000);
    expect(lute.sounds()).toEqual([1028,1190,1196,1038]);
    expect(far.sounds()).toHaveLength(0);
    expect(lute.item.usesRemaining).toBe(7);
    expect(harp.item.usesRemaining).toBe(7);
    expect(api.events.emit).toHaveBeenCalledWith('orchestra:performed',{leader:lute.mob,participants:[1,2],bpm:120,beats:3});
    expect(api.events.emit).toHaveBeenCalledWith('instrument:played',{player:harp.mob,notes:'EG'});
    expect(api.skillGain.tryGain).toHaveBeenCalledTimes(2);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('resolves a solo score only after all notes finish, and prevents overlapping scores',()=>{
    const {lute,api}=setup();
    lute.run('CEG','playinstrument');
    lute.run('CEG','playinstrument');
    expect(lute.item.usesRemaining).toBe(7);
    expect(api.events.emit).not.toHaveBeenCalled();
    vi.runAllTimers();
    expect(lute.sounds()).toEqual([1028,1038,1044]);
    expect(api.events.emit).toHaveBeenCalledWith('instrument:played',{player:lute.mob,notes:'CEG'});
    expect(api.events.emit).toHaveBeenCalledTimes(1);
  });

  it.each(['account','distance','invalid','item','different map','dead','wrong conductor'])('does not charge anyone when the readiness check fails for %s',reason=>{
    const {lute,harp,api}=setup();
    lute.run('lead CEG');
    if (reason==='account') harp.client.accountName=lute.client.accountName.toUpperCase();
    harp.run(reason==='invalid'?'join ....':'join EGC');
    if (reason==='distance') harp.mob.x+=6;
    if (reason==='item') harp.item.parent=77;
    if (reason==='different map') harp.mob.map++;
    if (reason==='dead') harp.mob.hp=0;
    if (reason==='wrong conductor') harp.run('play');else lute.run('play');
    vi.runAllTimers();
    expect(vi.getTimerCount()).toBe(0);
    expect(api.systems.bardSkills.musicCheck).not.toHaveBeenCalled();
    expect(lute.sounds()).toHaveLength(0);
    expect(lute.item.usesRemaining).toBe(8);
    expect(harp.item.usesRemaining).toBe(8);
  });

  it('stops cleanly if the conductor disconnects or scripts unload',()=>{
    const {stop,lute,harp,api,commands}=setup();
    lute.run('lead CEG');harp.run('join CAG');lute.run('play');
    lute.client._closed=true;
    vi.advanceTimersByTime(800);
    expect(harp.sounds()).toHaveLength(2);
    expect(api.events.emit).not.toHaveBeenCalled();
    lute.client._closed=false;vi.advanceTimersByTime(4000);
    lute.run('lead CEG');harp.run('join CAG');lute.run('play');
    stop();
    expect(commands.has('orchestra')).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('supports classic gump replies and rejects a stale seat after the rehearsal expires',()=>{
    const {lute,harp,api}=setup();
    const reply=(buttonId,score='GFA')=>api.gumps.send.mock.calls.at(-1)[2]({
      buttonId,textEntries:[{entryId:1,text:score},{entryId:2,text:'120'}],
    });
    lute.run('');
    expect(api.gumps.send.mock.calls[0][1].layout).toContain('textentry');
    reply(1);
    harp.run('');
    expect(api.gumps.send.mock.calls.at(-1)[1].texts.join(' ')).toContain('Bard 1');
    vi.advanceTimersByTime(121000);
    reply(2);
    expect(harp.client.sendSystemMessage).toHaveBeenCalledWith(expect.stringMatching(/No rehearsal/));
    expect(vi.getTimerCount()).toBe(0);
  });
});
