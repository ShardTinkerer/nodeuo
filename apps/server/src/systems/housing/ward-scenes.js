import { inWorldLayer } from '../../world/visibility.js';
import { sendSceneCue } from '../arcane-stage-light.js';
import { moonPhases } from '../astronomy.js';
import { useItem } from '../../world/templates.js';

export const fullMoon = () => moonPhases().trammel==='Full';
export const isScene = form => ['mirror','vista','memory'].includes(form);
export const isDoor = form => form==='shelf'||form==='lock';
export const gardenArt = season => [0xc37,0xc45,0xd0d,0x17bd,0xc3b][season] ?? 0xc37;
const distance = (a,b) => Math.max(Math.abs(a.x-b.x),Math.abs(a.y-b.y));

export function ownedDoor(world,house,id) {
  const door = world.items.get(id);
  if (!door?.door || door.parent!=null || door.map!==house.map || door.visible===false || door.door.portcullis) return null;
  const custom=door._customHouseId===house.id && house.customItemSerials?.includes(id);
  const placed=house.multiInstance && door._multiInstance===house.multiInstance && house.spawnedItems?.includes(id);
  return custom || placed ? door : null;
}

export function prepareScene(raw,rule,restoring,locked,house) {
  if (!isScene(rule.form)) return;
  if (!rule.exhibits?.includes(raw.camera) || ![1,2,3].includes(raw.radiusTiles)) {
    throw Error('Select a scene centre from the exhibits and a radius from 1 to 3.');
  }
  rule.camera=raw.camera;
  rule.radiusTiles=raw.radiusTiles;
  if (rule.form!=='memory' && raw.architecture===true) rule.architecture=true;
  if (restoring) {
    if (rule.form==='memory') {
      if (!Array.isArray(raw.frame) || raw.frame.length>12 || raw.frame.some(r=>!Array.isArray(r)||r.length!==5
        || !r.every(Number.isSafeInteger)||!rule.exhibits.includes(r[0])||Math.max(Math.abs(r[1]),Math.abs(r[2]))>3
        || r[3]<1||r[3]>65535||r[4]<0||r[4]>65535)) throw Error('Damaged memory.');
      rule.frame=raw.frame;
    }
    return;
  }
  const camera = locked(raw.camera);
  const frame=[];
  for (const id of rule.enabled?rule.exhibits:[]) {
    const item=locked(id);
    if (!camera || !item || distance(camera,item)>rule.radiusTiles || Math.abs(camera.z-item.z)>12 || !inWorldLayer(camera,item)) {
      throw Error('Each exhibit must be in the selected square on one floor.');
    }
    frame.push([id,item.x-camera.x,item.y-camera.y,item.itemId,item.hue??0]);
  }
  if (rule.form==='memory') {
    // A normal book edit preserves the negative. Explicit recapture reads
    // fresh server art and positions. Never trust an image sent by a client.
    const previous=house.wards?.find(r=>r.form==='memory' && r.camera===rule.camera && r.radiusTiles===rule.radiusTiles
      && String(r.targets)===String(rule.targets) && String(r.exhibits)===String(rule.exhibits));
    rule.frame=previous?.frame?.length && (!raw.recapture || !rule.enabled) ? previous.frame : frame;
  }
}

// A frame is a projection of a small, explicit allow-list. The gump never
// contains world coordinates, titles, serials, people or container contents.
export function sceneGump(wards,mob,house,rule,locked,capture) {
  const camera=locked(rule.camera);
  if (!camera || !inWorldLayer(mob,camera)) return null;
  const tiles=[];
  const r=rule.radiusTiles;
  const frozen=rule.form==='memory';
  const mirror=rule.form==='mirror';
  let count=0;
  // With the owner's explicit opt-in, use only committed floor and wall
  // graphics intersecting the camera square. Doors, signs, fixtures, hidden
  // passages and the unpublished design buffer are never sampled.
  const floorArt=new Map(),walls=new Map();
  if (rule.architecture && !frozen) for (const t of house.tiles??[]) {
    const x=t.x-camera.x,y=t.y-camera.y;
    if (Math.max(Math.abs(x),Math.abs(y))>r || t.z>camera.z || camera.z-t.z>12) continue;
    if (t.kind==='floor') floorArt.set(x+8*y,t.g);
    if (t.kind==='wall' && (x===-r || y===-r)) walls.set(x+8*y,t.g);
  }
  for(let dx=-r;dx<=r;dx++) for(let dy=-r;dy<=r;dy++) {
    if (wards.houses.houseAt(camera.x+dx,camera.y+dy,camera.map)!==house) continue;
    const index=dx+8*dy;
    tiles.push([dx,dy,floorArt.get(index)??((dx+dy)%2?0x51a:0x519),0,true]);
    if (walls.has(index)) tiles.push([dx,dy,walls.get(index),0,false,61]);
  }
  for(const id of rule.exhibits) {
    const item=locked(id);
    if (!item || distance(item,camera)>r || Math.abs(item.z-camera.z)>12 || !inWorldLayer(item,mob)) continue;
    const projected = wards.project(item,mob);
    if (!projected) continue;
    let dx=item.x-camera.x, dy=item.y-camera.y, art=projected.itemId, hue=projected.hue??0;
    if (frozen) {
      const row=rule.frame.find(v=>v[0]===id);
      if (!row) continue;
      [,dx,dy,art,hue]=row;
    }
    tiles.push([dx,dy,art,hue,false]);
    count++;
  }
  const parts=['{ resizepic 0 0 2620 442 426 }','{ croppedtext 22 17 386 25 2313 0 }'];
  tiles.sort((a,b)=>a[0]+a[1]-b[0]-b[1] || Number(b[4])-Number(a[4]));
  // Only the tiles permitted in this viewer's gump. No world coordinates,
  // record IDs, scripts or inhabitants ever enter the miniature.
  capture?.(tiles.map(([x,y,art,hue,floor,lift])=>[mirror?y:x,mirror?x:y,art,hue,floor?0:lift?1:2]));
  for (const [x,y,art,hue,floor,lift] of tiles) {
    const px=198+(mirror?-1:1)*(x-y)*22;
    const py=Math.max(42,210+(x+y)*22-(floor?0:lift??30));
    parts.push('{ tilepichue '+[px,py,art,hue].join(' ')+' }');
  }
  parts.push('{ croppedtext 22 378 260 24 1153 1 }','{ button 305 378 4005 4006 1 0 1 }','{ text 341 378 2313 2 }');
  return {definitionId:'server:housing:window',x:60,y:70,layout:parts.join(' '),lifetimeMs:30000,
    texts:[rule.name,(frozen?'Memory':mirror?'Reflection':'Live view')+' · '+count+' exhibits · '+wards.hour()+':00','Refresh']};
}

// Retain at most one live frame per connection. The standard gump host
// supplies the interaction token, timeout and reply lifecycle. Repaint only
// when the rendered result actually changes. Closing the gump stops sampling.
const windowId=0x57524d52;
export function openWindow(wards,state,gumps,h,rule,item,locked) {
  const mob=state.mobile;
  let projection;
  const frame=sceneGump(wards,mob,h,rule,locked,tiles=>{projection=tiles;});
  if (!frame) return state.sendSystemMessage?.('The frame is dark.');
  const serial=item.serial;
  const session={rule,item,h,mob,locked,gumps,expires:Date.now()+30000};
  const reply=event=>{
    if (wards.windows.get(state)===session){
      wards.windows.delete(state);
      sendSceneCue(state,item,'dismiss');
    }
    if (event?.buttonId===1 && state.mobile===mob && wards.views.get(state)?.get(serial)?.rule===rule) {
      wards.usePainting(state,serial,gumps);
    }
  };
  session.paint=(next,tiles)=>{
    const id=gumps.send(state,{...next,gumpId:windowId},reply);
    const entry=id && state.activeGumps?.get(id);
    if (!entry) return;
    session.entry=entry;
    session.layout=next.layout;
    session.subtitle=next.texts[1];
    const prior=wards.windows.get(state);
    if(prior&&prior.item!==item)sendSceneCue(state,prior.item,'dismiss');
    wards.windows.set(state,session);
    if(tiles)sendSceneCue(state,item,rule.form,undefined,tiles);
  };
  session.paint(frame,projection);
}

export function refreshWindow(wards,state,now) {
  const session=wards.windows.get(state);
  if (!session) return;
  const {item,h,mob,rule,locked,gumps}=session;
  if (state.activeGumps?.get(windowId)!==session.entry) {
    sendSceneCue(state,item,'dismiss');
    wards.windows.delete(state);return;
  }
  const eligible=now<session.expires && mob===state.mobile && wards.trials.eligible(mob,item,h,rule);
  let projection;
  const next=eligible && sceneGump(wards,mob,h,rule,locked,tiles=>{projection=tiles;});
  if (!next) {
    sendSceneCue(state,item,'dismiss');
    wards.windows.delete(state);
    gumps.close(state,windowId);
  } else if (session.layout!==next.layout || session.subtitle!==next.texts[1]) {
    session.paint(next,projection);
  }
}

export function openReception(wards,state,house,rule,item,gumps) {
  const mob=state.mobile;
  if (!wards.trials.eligible(mob,item,house,rule)) return;
  const registry=wards.guilds;
  const guild=registry?.guildOf(house.ownerSerial);
  const member=!!guild && registry.guildOf(mob.serial)===guild;
  const owner=wards.world.mobiles.get(house.ownerSerial);
  const texts=[rule.name,member?'Welcome back, guildmate.':'Welcome, traveller.',
    rule.greeting||'You may leave a calling card with the house steward.',
    'Announce my arrival','Close'];
  const layout='{ resizepic 0 0 2620 500 188 }{ croppedtext 24 16 450 25 53 0 }'
    +'{ text 24 47 1153 1 }{ croppedtext 24 81 451 26 2419 2 }'
    +'{ button 24 133 4005 4006 1 0 1 }{ text 65 133 1153 3 }{ button 360 133 4017 4019 1 0 0 }{ text 399 133 1153 4 }';
  gumps.send(state,{definitionId:'server:housing:reception',layout,texts,x:40,y:70,lifetimeMs:30000},reply=>{
    if (reply.buttonId!==1 || state.mobile!==mob || !wards.trials.eligible(mob,item,house,rule)
      || owner?.serial!==house.ownerSerial || mob.hidden || (mob.flags&0x80)) return;
    if ((wards.callingCards.get(mob)??0)>Date.now()) return state.sendSystemMessage('Wait a minute before ringing again.');
    wards.callingCards.set(mob,Date.now()+60000);
    if (owner.client && !owner.client._closed) owner.client.sendSystemMessage('House steward · '+mob.name+' requests an audience at '+rule.name+'.');
    state.sendSystemMessage('The steward rings the house bell.');
  });
}

export function activateDoor(wards,h,rule,mob) {
  if (!isDoor(rule.form) || h.editing) return;
  const item=ownedDoor(wards.world,h,rule.targets[0]);
  if (!item || item.door.isOpen || !mob.client._visibleItems?.has(item.serial)
    || !inWorldLayer(mob,item) || distance(item,mob)>2 || Math.abs(item.z-mob.z)>12 || !wards.doorPermitted(item,mob)) return;
  // Delegate key checks, house ACLs, leaf pairing, collision and the close
  // timer to the regular door script. No privilege is granted by a signal.
  useItem(wards.world,item,mob);
}

export function debugRules(wards,houseId,serial,locked,time) {
  const mob=wards.world.mobiles.get(Number(serial));
  if (!mob?.client || mob.client._closed) throw Error('Choose a connected player.');
  const house=houseId ? wards.houses.get(Number(houseId)) : wards.houses.houseAt(mob.x,mob.y,mob.map);
  if (!house) throw Error('Stand in a house or specify a house ID.');
  const hour=wards.hour();
  const rules=(house.wards??[]).map((r,i)=>{
    const rows=[];
    const step=(label,ok)=>rows.push({label,ok:!!ok});
    step('Rule enabled',r.enabled);
    step(r.when==='full'?'Trammel moon is full':'Within time window',time(r,hour));
    step('Audience matches',r.audience==='everyone'||(r.audience==='invited')===wards.invited(house,mob,r));
    if (r.after) step('Seal '+r.after+' earned',(house.wardSeals?.get(mob.serial)??0)&(1<<(r.after-1)));
    if (r.trial) step('Trial still open',!((house.wardSeals?.get(mob.serial)??0)&(1<<i)));
    if (r.passage) step('Permitted traveller',['owner','coowner','friend'].includes(wards.houses.roleOf(house,mob.serial)));
    if (isScene(r.form)) step('Camera still locked',locked(house,r.camera));
    if (r.passage) step('Arrival marker still locked',locked(house,r.passage));
    if (r.effect!=='veil') step('House visible',!wards.concealed(house,mob,hour));
    if (isDoor(r.form)) {
      step('Outside design mode',!house.editing);
      step('House admits visitor',house.isPublic || ['owner','coowner','friend'].includes(wards.houses.roleOf(house,mob.serial)));
    }
    if (r.trigger) {
      const sensor=locked(house,r.trigger.anchor), ready=wards.signals.ready(house,r,mob);
      step('Sensor locked',sensor);
      step('Alive and admitted',mob.hp>0 && !mob.dead && wards.houses.roleOf(house,mob.serial)!=='banned');
      step('Inside house',wards.houses.houseAt(mob.x,mob.y,mob.map)===house);
      if (!ready) {
        step('Sensor in view',sensor && mob.client._visibleItems?.has(sensor.serial));
        step('In sensor range',sensor && Math.abs(sensor.z-mob.z)<=15 && distance(sensor,mob)<=(r.trigger.type==='step'?0:2));
      }
      step(r.trigger.type==='circle'?'Gather '+r.trigger.voices+' accounts':'Signal received · '+r.trigger.type,
        ready);
    }
    const items=r.targets.map(id=>isDoor(r.form)?ownedDoor(wards.world,house,id):locked(house,id)).filter(Boolean);
    const visible=items.filter(it=>mob.client._visibleItems?.has(it.serial));
    if (r.effect!=='veil') {
      step('Valid target',items.length>0);
      step('In view',visible.length>0);
      if (r.effect==='awaken') step('In radius',visible.some(it=>distance(it,mob)<=r.radius));
    }
    const active=rows.every(v=>v.ok) && (r.effect==='veil'?wards.concealed(house,mob,hour)===r:
      isDoor(r.form)?wards.doorPermitted(visible[0],mob):visible.some(it=>wards.match(it,mob,hour)?.rule===r));
    return {slot:i+1,name:r.name,active,reason:rows.find(v=>!v.ok)?.label??(active?'Applied':'Higher priority or concealed'),
      branches:rows,targets:items.length,signal:r.trigger?.type??'always'};
  });
  return {houseId:house.id,serial:mob.serial,hour,season:wards.dayNight.season,fullMoon:fullMoon(),rules,
    activity:structuredClone(wards.signals.audit.get(house.wards)??[])};
}
