import { lineOfSight } from '../../world/los.js';
import { inWorldLayer, nearbyClients, clientUpdateRange, MAX_UPDATE_RANGE } from '../../world/visibility.js';
import { resolveStep, tileDataTable } from '../../world/movement.js';
import { wardTime } from './wards.js';

const near=(a,b)=>a.map===b.map && Math.max(Math.abs(a.x-b.x),Math.abs(a.y-b.y))<=3 && Math.abs(a.z-b.z)<=12;
const plain=it=>it && !it.parent && !it.multiId && !it._multiAnchor && !it._customHouseId &&
  !it.door && !it.container && !it.gumpId && it.visible!==false;
const reject=message=>{throw Error(message);};

// The standard protocol moves actual furniture. No teleporter, trap,
// secured container or building component can be edited with this tool.
export function arrange(registry,user,item,dx,dy,move) {
  const {world}=registry, house=registry.houseAt(user.x,user.y,user.map);
  if (!house || house.ownerSerial!==user.serial || house.editing || user.dead || user.hp<=0 ||
      !plain(item) || world.items.get(item.serial)!==item || !house.lockdowns.has(item.serial)
      || house.secures.has(item.serial) || item.script || item.fieldSpell || item.areaEffect || item.teleportTo
      || item._multiInstance || item.solid || item.surface || item.bridge || item.spawner || item.xmlSpawner
      || registry.houseAt(item.x,item.y,item.map)!==house || !inWorldLayer(user,item)
      || !user.client?._visibleItems?.has(item.serial) || !near(user,item) || !lineOfSight(user.map,user,item)) {
    reject('Choose a nearby locked decoration inside your house, outside design mode.');
  }
  if (!Number.isInteger(dx) || !Number.isInteger(dy) || Math.abs(dx)+Math.abs(dy)!==1) reject('Move one tile at a time.');
  const {map,z}=item, x=item.x+dx, y=item.y+dy;
  const dest={map,x,y,z};
  if (registry.houseAt(x,y,map)!==house || !near(user,dest) || !lineOfSight(map,user,dest)
    || resolveStep(map,item.x,item.y,z,x,y)!==z) reject('Choose a clear, visible tile on the same floor.');
  for (const id of world.sectors.itemSerialsAt(map,x,y)) {
    const other=world.items.get(id);
    if (other && other.parent==null && other._customHouseKind!=='floor' && !other._multiAnchor
      && Math.abs(z-other.z)<16) reject('That space is occupied.');
  }
  for (const id of world.sectors.mobileSerialsNear(map,x,y,0)) {
    const mob=world.mobiles.get(id);
    if (mob && mob.x===x && mob.y===y && Math.abs(z-mob.z)<16) reject('That space is occupied.');
  }
  if (house.wards?.some(rule=>rule.enabled && (rule.passage===item.serial || rule.passage && rule.targets.includes(item.serial)
      || rule.trigger?.anchor===item.serial || rule.exhibits?.includes(item.serial)))) {
    reject('Pause this fixture’s passage, sensor or picture before moving it.');
  }
  const peers=new Set(nearbyClients(world,item,null,MAX_UPDATE_RANGE));
  if (!move(item,dest)) reject('The item could not be moved.');
  for (const m of nearbyClients(world,item,null,MAX_UPDATE_RANGE)) peers.add(m);
  for (const m of peers) {
    const state=m.client;
    if (!state?._visibleItems?.has(item.serial)) continue;
    if (Math.max(Math.abs(m.x-x),Math.abs(m.y-y))>clientUpdateRange(state)) {
      state.sendRemove(item.serial);
      state._visibleItems.delete(item.serial);
    } else state.sendItem(item);
  }
  world.mutationJournal?.queue?.(item.serial,undefined,'item');
  registry.markChanged();
  return dest;
}

// Furniture is a display overlay on an owner's own board. No serials,
// container labels or coordinates escape to downloaded or traded plans.
export function roomOverlay(registry,h) {
  const out=[];
  if (!registry.world) return out;
  for (const id of h.lockdowns??[]) {
    const item=registry.world.items.get(id);
    if (!plain(item) || h.secures.has(id) || registry.houseAt(item.x,item.y,item.map)!==h) continue;
    const light=!!(tileDataTable().statics?.[item.itemId]?.flags & 0x800000);
    const rules=h.wards?.filter(r=>r.enabled && !r.after && !r.trigger && r.effect==='change'
      && r.audience!=='outsiders' && r.targets.includes(id))??[];
    let hours=light?0xffffff:0;
    if (rules.length) for (let hour=0;hour<24;hour++) {
      const shown=rules.find(rule=>wardTime(rule,hour));
      if (!shown || shown.form==='tint') continue;
      if (shown.form==='lantern'||shown.form==='candles') hours|=1<<hour;
      else hours&=~(1<<hour);
    }
    out.push([item.x-h.x1,item.y-h.y1,item.z-h.z-7,hours]);
    if (out.length===512) break;
  }
  return out;
}
