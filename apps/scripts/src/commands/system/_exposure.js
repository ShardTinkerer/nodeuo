import { childrenOf, isInPack } from '../../_inventory.js';
import { itemBySerial } from '../../_entities.js';
import { DEEDS, EXPOSURE } from './_silverglass.js';

// Record successful, public actions of the photographer only. Never copy a
// target, chat line, damage number, inventory serial, guild or victim name.
const glyphs = {strike:0x3728,injury:0x36bd,craft:0x376a,victory:0x37c4,spell:0x375a,practice:0x373a,music:0x374a};

export function beginExposure(api,actor,photo) {
  const outfit = [];
  for (const it of childrenOf(api,actor)) {
    if (it.layer<1 || it.layer>24 || it.layer===21 || it.hidden || it.visible===false || !it.itemId) continue;
    outfit.push([it.layer,it.itemId,it.hue & 0x3fff]);
    if (outfit.length===23) break;
  }
  photo.steps=[[0,0]];
  photo.scene={origin:[actor.map,actor.x,actor.y,actor.z],body:actor.body,outfit,
    poses:[[0,actor.direction&7]],events:[]};
}

export function recordDeeds(api,recordings) {
  const add = (actor,kind)=>{
    if (!recordings.size) return;
    const photo=recordings.get(actor)?.photo;
    if (!photo || actor.hidden || actor.visible===false || actor.ghost) return;
    const frame=photo.steps.length-1, events=photo.scene.events;
    if (events.length>=12 || events.some(e=>e[0]===frame && e[1]===kind)) return;
    events.push([frame,kind]);
  };
  const handlers={
    'combat:damage':({attacker,victim,amount})=>{
      if (amount>0) { add(attacker,'strike'); add(victim,'injury'); }
    },
    'mobile:killed':({killer})=>add(killer,'victory'),
    'combat:practice':({player})=>add(player,'practice'),
    'craft:completed':({player,result})=>{ if(result?.ok) add(player,'craft'); },
    'schema:cast':({player})=>add(player,'spell'),
    'spell:resolved':({player})=>add(player,'spell'),
    'instrument:played':({player})=>add(player,'music'),
  };
  const events=api.events ?? api.world.events;
  for (const [name,fn] of Object.entries(handlers)) events?.on?.(name,fn);
  return ()=>{ for (const [name,fn] of Object.entries(handlers)) events?.off?.(name,fn); };
}

const nearby = (actor,origin) => actor.map===origin[0] && Math.abs(actor.z-origin[3])<=12 &&
  Math.max(Math.abs(actor.x-origin[1]),Math.abs(actor.y-origin[2]))<=6;

export function createProjection(api) {
  const running=new Map(), readyAt=new WeakMap();
  function stop(actor) {
    const timer=running.get(actor);
    if (timer!=null && !api.lifecycle?.cancelTimer?.(timer)) clearInterval(timer);
    running.delete(actor);
  }
  function play(actor,item) {
    const {scene,steps,plates}=item.photograph ?? {};
    const state=actor.client;
    const valid=()=>state && !state._closed && actor.client===state && state.mobile===actor &&
      itemBySerial(api,item.serial)===item && isInPack(api,item,actor);
    if (!valid() || !scene || !Array.isArray(scene.origin) || !Array.isArray(steps) ||
        steps.length!==EXPOSURE+1 || !Array.isArray(scene.poses) || scene.poses.length!==steps.length ||
        !Array.isArray(scene.events) || scene.events.length>12) return;
    if (!nearby(actor,scene.origin)) return state.sendSystemMessage('Return to within six tiles of the recorded scene.');
    if ((readyAt.get(actor) || 0)>Date.now()) return state.sendSystemMessage('Wait for the current echo to fade.');
    readyAt.set(actor,Date.now()+6500);
    stop(actor);
    if (state.supportsNodeUO?.('mods.channels') && api.nodeUO?.send?.(state,{
      feature:'mods.channels',capability:'mods.channels',namespace:'nodeuo.silverglass',
      payload:{...scene,steps,hue:plates[0][1]},
    })) return;
    // Private positional effects on stock 0x70 clients. No spawned mobile,
    // aggro, targeting, collision, loot or damage in either mode.
    let index=0;
    const [,x,y,z]=scene.origin;
    const tick=()=>{
      if (!valid() || !nearby(actor,scene.origin) || index>EXPOSURE) return stop(actor);
      const step=steps[index], pose=scene.poses[index];
      const event=scene.events.find(e=>e[0]===index);
      const kind=event?.[1];
      if (!step || !pose || !Number.isInteger(pose[0]) || Math.abs(pose[0])>12) return stop(actor);
      if (kind && Object.hasOwn(DEEDS,kind)) state.sendSystemMessage('Echo · '+DEEDS[kind]);
      if (api.protocol.graphicalEffect && (kind || index%2===0)) {
        const position={fromX:x+step[0],fromY:y+step[1],fromZ:z+pose[0]};
        state.send(api.protocol.graphicalEffect({kind:2,itemId:Object.hasOwn(glyphs,kind)?glyphs[kind]:0x376a,
          ...position,toX:position.fromX,toY:position.fromY,toZ:position.fromZ,speed:8,duration:5,fixedDirection:true}));
      }
      if (++index>EXPOSURE) stop(actor);
    };
    const timer=api.lifecycle?.setInterval?.(tick,250) ?? setInterval(tick,250);
    timer.unref?.();
    running.set(actor,timer);
    tick();
  }
  return {play,destroy(){ for(const actor of running.keys()) stop(actor); }};
}
