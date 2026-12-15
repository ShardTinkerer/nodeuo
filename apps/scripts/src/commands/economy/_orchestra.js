// Sound IDs refer to the instrument samples in the standard game files.
// The server sends ordinary 0x54 packets. Each beat shares one shard timer
// across all musicians, with the next deadline relative to the first beat.
import { nearbyClients, inRange } from '../../_spatial.js';
import { mobileBySerial } from '../../_entities.js';

const LUTE=[1028,1033,1038,1040,1044,1022,1026];
const VOICES=new Map([
  [0x0eb3,['Lute',LUTE]],[0x0eb4,['Lute',LUTE]],
  [0x0eb1,['Standing harp',[1181,1186,1190,1192,1196,1176,1180]]],
  [0x0eb2,['Lap harp',[976,981,985,987,991,971,975]]],
  [0x0e9c,['Drums',[746,748,749,746,748,749,746]]],
  [0x0e9d,['Tambourine',[82,82,82,82,82,82,82]]],
  [0x0e9e,['Tambourine',[82,82,82,82,82,82,82]]],
]);
const validScore=s=>/^[A-G.]{2,16}$/.test(s) && /[A-G]/.test(s);
const MAX_PLAYERS=5, MAX_ROOMS=64, LOBBY_MS=120000;
const allowed=mob=>!!mob?.client && mob.client.mobile===mob && !mob.client._closed && mob.hp>0 && !mob.dead && !mob.hidden;
const account=mob=>String(mob.client?.account?.username??mob.client?.accountName??mob.accountName??'').trim().toLowerCase();
const voice=inst=>VOICES.get(inst?.itemId)??['Strings',LUTE];
const say=(mob,text)=>mob?.client?.sendSystemMessage?.(text);
export const isBardInstrument=it=>!!it&&(it.kind==='instrument'||VOICES.has(it.itemId));

export function installOrchestra(api,find,consume) {
  const rooms=new Set(), seats=new Map(), cooldown=new WeakMap();
  let disposed=false;
  const lookup=seat=>{
    const mob=mobileBySerial(api,seat.serial);
    return allowed(mob)&&mob.client===seat.client&&account(mob)===seat.account?mob:null;
  };
  const tell=(room,text)=>{
    for (const seat of room.seats.values()) say(lookup(seat),text);
  };
  function finish(room,text) {
    clearTimeout(room.timer);
    if (!rooms.delete(room)) return;
    for (const seat of room.seats.values()) seats.delete(seat.serial);
    if (text) tell(room,text);
  }
  function drop(room,serial,text) {
    if (room.leader===serial) { finish(room,'The conductor ended the session.'); return; }
    const seat=room.seats.get(serial);
    seats.delete(serial);room.seats.delete(serial);
    if (text&&seat) say(lookup(seat),text);
  }
  function occupy(room,mob,score,inst) {
    const [instrument,sounds]=voice(inst);
    room.seats.set(mob.serial,{serial:mob.serial,client:mob.client,account:account(mob),score,instrument,
      sounds,item:inst.serial,canPlay:false});
    seats.set(mob.serial,room);
  }
  function lead(mob,score,bpm,solo=false) {
    if (seats.has(mob.serial)) return say(mob,'Leave your current ensemble first.');
    if (rooms.size>=MAX_ROOMS) return say(mob,'All orchestra stages are in use.');
    if (!validScore(score)||!Number.isInteger(bpm)||bpm<60||bpm>160) return say(mob,'Use 2–16 notes A–G or rests (.) and 60–160 beats per minute.');
    const inst=find(mob);
    if (!inst) return say(mob,'Carry a playable instrument in your pack.');
    const room={leader:mob.serial,seats:new Map(),bpm,playing:false,solo};
    occupy(room,mob,score,inst);rooms.add(room);
    if (solo) return start(room,mob);
    room.timer=setTimeout(()=>finish(room,'Rehearsal expired.'),LOBBY_MS);
    room.timer.unref?.();
    say(mob,'Rehearsal opened for two minutes. Other bards can join with [orchestra.');
  }
  function nearby(mob) {
    return [...rooms].filter(room=>{
      const leader=lookup(room.seats.get(room.leader));
      return !room.playing&&leader&&inRange(leader,mob,5)&&Math.abs(leader.z-mob.z)<=15;
    }).sort((a,b)=>a.leader-b.leader);
  }
  function join(room,mob,score) {
    if (seats.has(mob.serial)) return say(mob,'Leave your current ensemble first.');
    if (!validScore(score)) return say(mob,'Choose 2–16 notes A–G or rests (.).');
    if (!room || !nearby(mob).includes(room)) return say(mob,'No rehearsal nearby. Stand within five tiles of a conductor.');
    if (room.seats.size>=MAX_PLAYERS) return say(mob,'This ensemble is full.');
    if (!account(mob)||[...room.seats.values()].some(s=>s.account===account(mob))) return say(mob,'One musician per account.');
    const inst=find(mob);
    if (!inst) return say(mob,'Carry a playable instrument in your pack.');
    occupy(room,mob,score,inst);
    tell(room,mob.name+' joined the ensemble. '+room.seats.size+' of '+MAX_PLAYERS+' parts are ready.');
  }
  function perform(room) {
    if (!rooms.has(room)||disposed) return;
    const leader=lookup(room.seats.get(room.leader));
    if (!leader||!inRange(room.stage,leader,5)||Math.abs(room.stage.z-leader.z)>15) return finish(room,'The conductor left the stage.');
    const beat=room.beat++;
    // Stage positions and listeners are checked on each beat. An actor
    // who travels, disconnects, hides or dies drops out of this score.
    for (const seat of room.seats.values()) {
      if (!seat.canPlay) continue;
      const mob=lookup(seat);
      if (!mob||!inRange(room.stage,mob,5)||Math.abs(room.stage.z-mob.z)>15) {
        drop(room,seat.serial,'You stepped away from the stage.');
        continue;
      }
      if (beat===seat.score.length) {
        const notes=seat.score.replaceAll('.','');
        api.events?.emit?.('instrument:played',{player:mob,notes});
      }
      const index='CDEFGAB'.indexOf(seat.score[beat]??'.');
      if (index===-1) continue;
      const packet=api.protocol.playSound({soundId:seat.sounds[index],volume:0xff,x:mob.x,y:mob.y,z:mob.z});
      for (const other of nearbyClients(api,mob,null,12)) {
        if (other.client?._closed) continue;
        try {other.client?.send(packet);} catch { /* listener disconnected */ }
      }
    }
    if (beat>=room.length) {
      const participants=[...room.seats.values()].filter(s=>s.canPlay).map(s=>s.serial);
      if (participants.length>=2) api.events?.emit?.('orchestra:performed',{leader,participants,bpm:room.bpm,beats:room.length});
      return finish(room,'The final chord fades.');
    }
    const target=room.start+room.beat*(60000/room.bpm);
    room.timer=setTimeout(()=>{
      try { perform(room); }
      catch { finish(room,'The performance was interrupted.'); }
    },Math.max(80,target-Date.now()));
    room.timer.unref?.();
  }
  function start(room,mob) {
    if (!room||room.leader!==mob.serial||room.playing) return say(mob,'Only the conductor can start a rehearsal.');
    const parts=[];
    for (const s of room.seats.values()) {
      const player=lookup(s), inst=player&&find(player);
      if (!inst||inst.serial!==s.item||!inRange(player,mob,5)||Math.abs(player.z-mob.z)>15||(cooldown.get(player)??0)>Date.now()) {
        return finish(room,'A player moved, changed instruments or is resting. No charges spent.');
      }
      parts.push([s,player,inst]);
    }
    if (!room.solo&&parts.length<2) return say(mob,'Wait for another bard, or use [playinstrument CEG for a solo.');
    room.playing=true;clearTimeout(room.timer);
    room.stage={x:mob.x,y:mob.y,z:mob.z,map:mob.map};
    room.length=Math.max(...parts.map(([s])=>s.score.length));room.start=Date.now();room.beat=0;
    try {
      for (const [seat,player,inst] of parts) {
        cooldown.set(player,Date.now()+4000);
        seat.canPlay=!!api.systems.bardSkills.musicCheck(player,inst);
        consume(inst);api.skillGain?.tryGain?.(player,30,50);
        say(player,seat.canPlay?'Playing '+seat.instrument+' · '+seat.score:'You miss the opening cue.');
      }
      if (!parts.some(([s])=>s.canPlay)) return finish(room);
      perform(room);
    } catch (error) {
      finish(room,'The performance was interrupted.');throw error;
    }
  }
  function panel(state,mob) {
    const room=seats.get(mob.serial), seat=room?.seats.get(mob.serial);
    const layout=['{ resizepic 0 0 2620 520 405 }'], texts=[];
    const label=(x,y,text,hue=1153,w=465)=>{
      layout.push('{ croppedtext '+[x,y,w,24,hue,texts.length].join(' ')+' }');
      texts.push(String(text));
    };
    const links=new Map();
    const button=(x,y,text,fn)=>{
      const id=links.size+1;
      links.set(id,fn);
      layout.push('{ button '+x+' '+y+' 4005 4006 1 0 '+id+' }');
      label(x+39,y,text,2313,445-x);
    };
    label(26,18,'Minstrels’ Hall · '+(room?room.bpm+' BPM':'orchestra rehearsal'),2313);
    if (!room) {
      label(26,51,'A–G for notes, a dot for silence. Up to 16 beats per part.');
      label(26,86,'Score',2419,74);label(337,86,'BPM',2419,60);
      for (const [x,w,id,value] of [[100,220,1,'CEG.CBA.'],[397,76,2,'110']]) {
        layout.push('{ resizepic '+x+' 78 3000 '+w+' 38 }','{ textentry '+(x+8)+' 86 '+(w-16)+' 23 0 '+id+' '+texts.length+' }');
        texts.push(value);
      }
      button(26,130,'Conduct a new ensemble',(score,bpm)=>lead(mob,score,bpm));
      label(26,171,'Join a conductor within five tiles',2419);
      const options=nearby(mob).slice(0,4);
      if (!options.length) label(26,203,'No open rehearsals here.');
      options.forEach((session,i)=>button(26,202+i*31,lookup(session.seats.get(session.leader)).name+
        ' · '+session.bpm+' BPM · '+session.seats.size+'/5',score=>join(session,mob,score)));
    } else {
      label(26,54,room.playing?'Now playing':'Ready · one part per musician',2419);
      Array.from(room.seats.values()).forEach((part,i)=>{
        label(26,94+31*i,lookup(part)?.name??'Away',1153,150);
        label(184,94+31*i,part.instrument,2313,134);
        label(320,94+31*i,part.score,1153,178);
      });
      if (room.leader===mob.serial&&!room.playing) button(26,270,'Begin performance',()=>start(room,mob));
      button(26,305,room.leader===mob.serial?'End session':'Leave ensemble',()=>drop(room,mob.serial,'You left the ensemble.'));
    }
    label(26,343,'One instrument charge and one skill check at the start.',2419);
    button(26,369,'Refresh',()=>{});
    api.gumps.send(state,{definitionId:'server:bards:orchestra',x:70,y:50,
      layout:layout.join(' '),texts,lifetimeMs:60000},reply=>{
      if (disposed||!allowed(mob)||mob.client!==state||!links.has(reply?.buttonId)) return;
      if ((seats.get(mob.serial)?.seats.get(mob.serial))!==seat) return;
      const read=id=>String(reply.textEntries?.find(it=>it.entryId===id)?.text??'').trim();
      links.get(reply.buttonId)(read(1).toUpperCase(),Number(read(2)));
      if (!seats.get(mob.serial)?.playing) panel(state,mob);
    });
  }
  api.commands.register({name:'orchestra',access:'Player',help:'[orchestra — join a nearby ensemble or conduct a score.',
    run({state,sender:mob},args=[]) {
      if (disposed||mob?.client!==state||!allowed(mob)) return state.sendSystemMessage('Perform while alive and visible.');
      const room=seats.get(mob.serial);
      if (room&&room.seats.get(mob.serial).client!==state) drop(room,mob.serial);
      const score=String(args[1]??'').toUpperCase();
      switch (String(args[0]??'').toLowerCase()) {
        case 'lead': return lead(mob,score,Number(args[2]??110));
        case 'join': return join(nearby(mob)[0],mob,score);
        case 'play': return start(seats.get(mob.serial),mob);
        case 'leave': if (seats.has(mob.serial)) drop(seats.get(mob.serial),mob.serial,'You left the ensemble.');return;
        default: panel(state,mob);
      }
    }});
  return {
    solo({sender:mob,state},score) {
      if (!disposed&&allowed(mob)&&mob.client===state) lead(mob,score,140,true);
      else state.sendSystemMessage('Perform while alive and visible.');
    },
    dispose() {
      disposed=true;api.commands.unregister('orchestra');
      for (const room of rooms) finish(room);
    },
  };
}
