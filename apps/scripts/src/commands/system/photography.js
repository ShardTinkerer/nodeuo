import { createItem } from '../../_items.js';
import { childrenOf, findBackpack, isInPack } from '../../_inventory.js';
import { itemBySerial, mobileBySerial } from '../../_entities.js';
import { consumeOne } from '../../items/scripts/_shared/consume.js';
import { develop, EXPOSURE, landscape, nameOf, portrait } from './_silverglass.js';
import { beginExposure, createProjection, recordDeeds } from './_exposure.js';

const HELP = '[photo self | invite | landscape | echo | stop';
const SCRIPT = 'silverglass-photograph';

function present(api, person, state) {
  return !!state && !state._closed && state.mobile===person && person?.client===state
    && person.isPlayer && person.hp>0 && !person.ghost && !person.hidden && person.visible!==false
    && mobileBySerial(api,person.serial)===person;
}

function blank(api, actor) {
  const pack = findBackpack(api,actor);
  if (!pack) return null;
  // Do not debit a scroll offered for trade or hidden in a locked box.
  for (const item of childrenOf(api,pack)) {
    if (item.definitionId==='blank-scroll' && item.amount>0 && item.movable!==false) return item;
  }
  return null;
}

function studio(api, state, choose) {
  const lines = [
    '{ page 0 }','{ resizepic 0 0 5054 484 303 }','{ checkertrans 10 10 464 283 }',
    '{ text 24 20 53 0 }','{ text 24 48 1153 1 }','{ text 24 72 1153 2 }',
  ];
  const choices = [
    ['self','Keep a self-portrait with your name and outfit'],
    ['invite','Ask a nearby player to sit for a portrait'],
    ['landscape','Take a miniature of the land around you'],
    ['echo','Record outfit, location and actions for six seconds'],
    ['stop','Cancel an invitation or recording'],
  ];
  choices.forEach((_,i) => lines.push(`{ button 25 ${104+36*i} 4005 4007 1 0 ${i+1} } { text 62 ${104+36*i} 1153 ${i+3} }`));
  api.gumps.send(state, {
    definitionId:'server:commands-system-photography:studio-2',gumpId:0x53474c54,layout:lines.join(' '),
    texts:['Silverglass studio','One blank scroll from your backpack per picture.',
      'Anyone who owns the picture can view and trade it.', ...choices.map(row=>row[1])],
  }, ({buttonId}) => {
    const mode = choices[buttonId-1]?.[0];
    if (mode) choose(mode);
  });
}

function requestPortrait(api, other, actor, reply) {
  api.gumps.send(other, {
    definitionId:'server:commands-system-photography:consent-3',gumpId:0x53474c55,
    layout:[
      '{ page 0 }','{ resizepic 0 0 5054 490 238 }','{ checkertrans 10 10 470 218 }',
      '{ text 24 22 53 0 }','{ text 24 56 1153 1 }','{ text 24 82 1153 2 }',
      '{ text 24 108 1153 3 }','{ text 24 134 70 4 }','{ button 24 179 4005 4007 1 0 1 }',
      '{ text 62 179 1153 5 }','{ button 286 179 4017 4019 1 0 0 }','{ text 324 179 1153 6 }',
    ].join(' '),
    texts:['Silverglass invitation',nameOf(actor)+' asks for one portrait.',
      'It records your name, body and visible outfit.',
      'Any future owner may view, sell or trade it.',
      'Stay in place. The invitation expires in 25 seconds.','Allow once','Decline'],
  },reply);
}

export default function register(api) {
  let disposed = false;
  const pending = new WeakMap();
  const cooldown = new WeakMap();
  const recordings = new Map();
  const projection = createProjection(api);
  const detach = recordDeeds(api,recordings);

  function show(state,item,frame) {
    const user=state.mobile;
    let active=true;
    api.gumps.send(state,frame,({buttonId})=>{
      if (!active || disposed || !user || user.client!==state || state.mobile!==user) return;
      active=false;
      if (buttonId===1 && item.photograph?.scene) projection.play(user,item);
    });
  }

  function cancel(actor) {
    pending.delete(actor);
    const timer = recordings.get(actor)?.timer;
    if (timer != null && !api.lifecycle?.cancelTimer?.(timer)) clearInterval(timer);
    recordings.delete(actor);
  }

  function run({state,sender:actor,args=[]}) {
    const tell = message => state.sendSystemMessage(message);
    const valid = () => !disposed && present(api,actor,state);
    const take = subject => portrait(subject,childrenOf(api,subject),api.tileData?.table?.()?.statics);

    function finish(photo) {
      if (!valid()) return;
      const frame = develop(photo);
      if (!frame) return tell('No picture formed. Try another landscape or return to your natural shape.');
      const paper = blank(api,actor);
      if (!paper) return tell('Put a blank scroll directly in your backpack.');
      const pack = findBackpack(api,actor);
      if (paper.amount>1 && [...childrenOf(api,pack)].length >= (pack.capacity || 125)) return tell('Make room in your backpack first.');
      const picture = createItem(api,api.world,{
        itemId:photo.tiles ? 0x0ea0 : 0x0ea6, amount:1, weight:1, stackable:false, movable:true,
        kind:'keepsake', script:SCRIPT, name:frame.texts[1]+' · '+frame.texts[2],
        photograph:photo, parent:paper.parent, map:actor.map,
        gridX:paper.amount>1 ? Math.min(115,(paper.gridX || 20)+20) : paper.gridX, gridY:paper.gridY,
      });
      if (!picture) return tell('The exposure failed. Your scroll is intact.');
      consumeOne(api,api.world,paper,actor);
      state.send(api.protocol.containerContentUpdate(picture,picture.parent));
      tell('Your Silverglass picture is in your backpack. Double-click to view or trade it like any other item.');
      show(state,picture,frame);
      return true;
    }

    async function invite() {
      if (!api.targeting?.neutral) return tell('Portrait invitations are unavailable.');
      if ((cooldown.get(actor) || 0)>Date.now()) return tell('Please wait before inviting again.');
      const request = {};
      pending.set(actor,request);
      tell('Choose a visible player within three tiles.');
      let target;
      try { target = await api.targeting.neutral(state,{range:3,requireLOS:true,timeoutMs:25000}); }
      catch { return; } // The targeting service explains cancellation and range failures.
      if (!valid() || pending.get(actor)!==request) return;
      const subject = target.kind==='mobile' && target.entity;
      const other = subject?.client;
      const available = () => valid() && subject!==actor && present(api,subject,other)
        && actor.map===subject.map && Math.max(Math.abs(subject.x-actor.x),Math.abs(subject.y-actor.y))<=3
        && Math.abs(actor.z-subject.z)<=8 && state._visibleMobiles?.has(subject.serial)!==false
        && other._visibleMobiles?.has(actor.serial)!==false;
      if (!available()) return tell('Choose another visible player within three tiles.');
      const now = Date.now();
      if ((cooldown.get(subject) || 0)>now) return tell('That player has just received an invitation.');
      cooldown.set(subject,now+25000);
      cooldown.set(actor,now+10000);
      const positions = () => [actor,subject].map(m => [m.map,m.x,m.y,m.z].join(',')).join('/');
      const here = positions();
      requestPortrait(api,other,actor,({buttonId}) => {
        if (pending.get(actor)!==request || !valid()) return;
        pending.delete(actor);
        if (buttonId!==1) return tell('The invitation was declined.');
        if (Date.now()>=now+25000 || !available() || here!==positions()) return tell('That invitation has expired.');
        if (finish(take(subject))) other.sendSystemMessage('A Silverglass portrait was made with your permission.');
      });
    }

    function record() {
      if (recordings.size>=32) return tell('The studio is busy. Please try again later.');
      const photo = take(actor);
      if (!photo) return tell('Return to your natural shape first.');
      const {x,y,z,map} = actor;
      beginExposure(api,actor,photo);
      tell('Recording your outfit, location and actions for six seconds. Stay within seven tiles. Use [photo stop to cancel.');
      const tick = () => {
        if (!valid()) return cancel(actor);
        const dx = actor.x-x, dy = actor.y-y;
        if (actor.map!==map || Math.max(Math.abs(dx),Math.abs(dy))>7 || Math.abs(actor.z-z)>12) {
          cancel(actor);
          return tell('You left the frame. Your scroll is intact.');
        }
        photo.steps.push([dx,dy]);
        photo.scene.poses.push([actor.z-z,actor.direction&7]);
        if (photo.steps.length===EXPOSURE+1) {
          cancel(actor);
          finish(photo);
        }
      };
      const timer = api.lifecycle?.setInterval?.(tick,250) ?? setInterval(tick,250);
      timer.unref?.();
      recordings.set(actor,{timer,photo});
    }

    function choose(mode) {
      if (mode==='stop' && actor?.client===state) { cancel(actor); return tell('Exposure cancelled.'); }
      if (!valid()) return tell('Step into the light in living form before taking a picture.');
      if (!mode) return studio(api,state,choose);
      if (recordings.has(actor)) return tell('An echo is recording. Use [photo stop to cancel.');
      if (!blank(api,actor)) return tell('Put a blank scroll directly in your backpack.');
      pending.delete(actor);
      switch (mode) {
        case 'self': return finish(take(actor));
        case 'landscape': return finish(landscape(api.landProvider,api.tileData?.table?.()?.land,actor));
        case 'invite': return invite();
        case 'echo': return record();
        default: tell(HELP);
      }
    }
    return choose(String(args[0] ?? '').toLowerCase());
  }

  api.commands.register({name:'photo',access:'Player',help:HELP,run});
  api.commands.register({name:'echoes',access:'Player',help:'[echoes — capture your actions and location for six seconds. Use the picture there to replay.',
    run:ctx => run({...ctx,args:['echo']})});
  api.itemScripts.register({
    name:SCRIPT,
    onUse(world,item,user) {
      const state = user?.client;
      if (!state || disposed) return false;
      if (itemBySerial(api,item.serial)!==item || !isInPack(api,item,user)) {
        state.sendSystemMessage('Carry this picture in your backpack to view it.');
        return true;
      }
      const frame = develop(item.photograph);
      if (frame) show(state,item,frame);
      else state.sendSystemMessage('The silver has faded.');
      return true;
    },
  });
  return () => {
    disposed=true;
    projection.destroy();
    detach();
    for (const actor of recordings.keys()) cancel(actor);
    api.commands.unregister('photo');
    api.commands.unregister('echoes');
    api.itemScripts.unregister(SCRIPT);
  };
}
