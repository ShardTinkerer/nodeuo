// A guide can shorten a walk along a clear gallery. It cannot grant access,
// choose a different floor or accept any destination from the visiting client.
import { EffectKind, huedEffect, playSound } from '@uo/protocol';
import { sendSceneCue } from '../arcane-stage-light.js';
import { getItemScript } from '../../world/item-scripts.js';
import { landProvider } from '../../world/land-provider.js';
import { lineOfSight } from '../../world/los.js';
import { findStandingZ, resolveStep } from '../../world/movement.js';
import { inWorldLayer, nearbyMobiles } from '../../world/visibility.js';
import { encumbrance } from '../../world/weight.js';

const unavailable = 'The passage is no longer available.';
const blocked = 'The route is blocked. Try the other side of the guide.';

export function alignedAnchors(a,b) {
  if (!a || !b || a.map!==b.map || a.z!==b.z || (a.x!==b.x && a.y!==b.y)) return false;
  const length=Math.abs(a.x-b.x)+Math.abs(a.y-b.y);
  return Number.isInteger(length) && length>=2 && length<=11;
}

function interactiveTile(world, map, x, y, z) {
  // Include invisible triggers. Never jump past a pressure plate, a trap,
  // another teleporter, or a door that could close while the gump is open.
  for (const serial of world.sectors.itemSerialsAt(map,x,y)) {
    const item=world.items.get(serial);
    if (!item || item.parent!=null || item.map!==map || item.x!==x || item.y!==y) continue;
    if (item.script || item.teleportTo || item.fieldSpell || item.kind==='area-effect') return true;
    if (Math.abs(item.z-z)<16 && (item.door || item._customHouseKind==='door' || item._customHouseKind==='wall')) return true;
  }
  return false;
}

function resolvePassage(wards,state,mob,item,house,rule,anchor) {
  const {world,houses,trials}=wards;
  if (state.mobile!==mob || mob.client!==state || house.editing
      || (rule.form!=='moongate' && (!rule.after || !house.wards[rule.after-1]?.trial || !house.wards[rule.after-1].enabled))
      || !trials.eligible(mob,item,house,rule) || !state.ctx.game?.mobile?.teleport
      || !world.sectors?.itemSerialsAt || !['owner','coowner','friend'].includes(houses.roleOf(house,mob.serial))) {
    return unavailable;
  }
  const origin=anchor(world,houses,house,item.serial);
  const end=anchor(world,houses,house,rule.passage);
  if (origin!==item || !alignedAnchors(origin,end) || !inWorldLayer(mob,item) || !inWorldLayer(mob,end)
      || !state._visibleItems.has(end.serial)) return unavailable;
  const {x,y,z,map}=mob;
  const dx=Math.sign(end.x-item.x), dy=Math.sign(end.y-item.y);
  const length=Math.abs(end.x-item.x)+Math.abs(end.y-item.y);
  if (z!==item.z || Math.abs(x-item.x)!==Math.abs(dy) || Math.abs(y-item.y)!==Math.abs(dx)) {
    return dx?'Stand one tile north or south of the guide.':'Stand one tile east or west of the guide.';
  }
  if (mob.frozen || mob._castTimer || mob.effects?.some(e=>e.name==='paralyze')
      || Math.max(mob._dazedUntil??0,mob._paralyzedUntil??0,mob.paralyzedUntil??0)>Date.now()
      || !(mob.stam>0) || state.combatant || (mob.flags & 0xc0) || encumbrance(world,mob).overloaded) {
    return 'You must be visible, at peace and free to move.';
  }
  const steps=Array.from({length:length+1},(_,i)=>({x:x+i*dx,y:y+i*dy,z,map}));
  const codex=getItemScript('spell-schema-codex');
  if (!codex?.checkWardTravel) return unavailable;
  const restriction=codex.checkWardTravel(mob,steps);
  if (restriction!==null) return restriction || unavailable;
  const {regions}=state.ctx;
  const region=regions?.primary?.(map,x,y);
  for (const step of steps) {
    const {x:sx,y:sy}=step;
    if (houses.houseAt(sx,sy,map)!==house || regions?.primary?.(map,sx,sy)!==region
        || !landProvider.landAt(map,sx,sy) || interactiveTile(world,map,sx,sy,z)
        || findStandingZ(map,sx,sy,z)!==z || (step!==steps[0] && resolveStep(map,sx-dx,sy-dy,z,sx,sy)!==z)) {
      return blocked;
    }
  }
  const dest=steps.at(-1);
  if (!lineOfSight(map,mob,dest)) return blocked;
  for (const other of nearbyMobiles(world,{...dest,nodeUOWorldLayer:mob.nodeUOWorldLayer},mob,0)) {
    if (Math.abs(other.z-z)<16) return 'Someone is standing on the landing.';
  }
  return dest;
}

export function offerPassage(wards,state,item,house,rule,gumps,anchor) {
  const mob=state.mobile;
  const now=Date.now();
  const notify=text=>state.sendSystemMessage?.(text);
  if ((wards.trials.cooldowns.get(mob)??0)>now) return notify('Wait for the guide to listen again.');
  wards.trials.cooldowns.set(mob,now+1000);
  const resolve=()=>resolvePassage(wards,state,mob,item,house,rule,anchor);
  const dest=resolve();
  if (typeof dest==='string') return notify(dest);
  let projection;
  if(rule.form==='moongate'&&state.nodeUOJsonTransport){
    // The destination is on the same visible floor, within line of sight.
    // Limit the preview to the committed floor and visible landing anchor.
    const tiles=[];
    for(let dx=-1;dx<=1;dx++)for(let dy=-1;dy<=1;dy++){
      const x=dest.x+dx,y=dest.y+dy;
      if(wards.houses.houseAt(x,y,dest.map)!==house)continue;
      const floor=house.tiles?.find(t=>t.x===x&&t.y===y&&t.kind==='floor'&&t.z===dest.z);
      tiles.push([dx,dy,floor?.g??0x519,0,0]);
    }
    const end=anchor(wards.world,wards.houses,house,rule.passage);
    const visible=end&&state._visibleItems.has(end.serial)&&wards.project?.(end,mob);
    if(visible)tiles.push([end.x-dest.x,end.y-dest.y,visible.itemId,visible.hue??0,2]);
    projection=tiles;
  }
  const revision=house.wardRevision;
  const owner=house.ownerSerial;
  const from={x:mob.x,y:mob.y,z:mob.z,map:mob.map};
  const same=(a,b)=>a.x===b.x && a.y===b.y && a.z===b.z && a.map===b.map;
  const texts=[rule.form==='moongate'?'Trammel · Moon passage':'Passage of the seal','Stay in this house and on the same floor.',
    `Arrive at ${dest.x}, ${dest.y} · Height ${dest.z}`,'Travel','Stay'];
  const layout='{ resizepic 0 0 2620 404 180 } { text 25 20 2313 0 } { text 25 51 1153 1 } '
    +'{ text 25 78 2419 2 } { button 25 123 4005 4006 1 0 1 } { text 66 123 1153 3 } '
    +'{ button 225 123 4017 4018 1 0 0 } { text 265 123 1153 4 }';
  const token={};
  wards.trials.offers.set(mob,token);
  const id=gumps.send(state,{definitionId:'server:housing:ward-passage',x:80,y:80,layout,texts,lifetimeMs:15_000},reply=>{
    if (wards.trials.offers.get(mob)!==token) return;
    wards.trials.offers.delete(mob);
    if(projection&&state.mobile===mob)sendSceneCue(state,item,'end-preview');
    if (reply?.buttonId!==1 || state.mobile!==mob || mob.client!==state) return;
    if (Date.now()>=now+15_000 || house.ownerSerial!==owner || house.wardRevision!==revision
        || !same(from,mob) || !same(dest,resolve())) return notify(unavailable);
    if (!state.ctx.game.mobile.teleport(mob,dest,{state,refresh:true})) return notify(unavailable);
    wards.trials.cooldowns.set(mob,Date.now()+5000);
    state.send(huedEffect({kind:EffectKind.FromSource,from:mob.serial,itemId:0x3728,
      fromX:mob.x,fromY:mob.y,fromZ:mob.z,speed:10,duration:13,hue:rule.hue}));
    state.send(playSound({soundId:0x1fe,volume:0xff,x:mob.x,y:mob.y,z:mob.z}));
  });
  if(id&&projection&&wards.trials.offers.get(mob)===token)sendSceneCue(state,item,'portal',undefined,projection);
}
