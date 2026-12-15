import { landEntry, staticEntry } from '../shared/tiledata.js';
import { FLAG_WET, FLAG_DOOR } from '../shared/tiledata-flags.js';

// Foot pairs from the local sound manifest. ID 0x140, often listed in
// old terrain tables, is hit12.wav. 0x25 and 0x26 are the two splashes.
const FEET = {
  stone: [0x12f,0x130], grass:[0x12d,0x12e], wood:[0x123,0x124],
  snow:[0x125,0x126], cloth:[0x127,0x128], wet:[0x25,0x26],
  metal:[0x131,0x132], earth:[0x121,0x122], generic:[0x12b,0x12c], mount:[0x129,0x12a],
};

export function groundMaterial(info, id = -1) {
  const name=info?.name ?? '';
  if (/lava|acid/i.test(name)) return 'silent';
  if ((info?.flags & FLAG_WET) || /water|marsh|mud|bog|swamp/i.test(name) || (id>=0xa8 && id<=0xab)) return 'wet';
  if (/snow|ice/i.test(name) || (id>=0x11a && id<=0x11d)) return 'snow';
  if (/grass|jungle|leaves|forest|meadow/i.test(name) || (id>=3 && id<=6)) return 'grass';
  if (/wood|plank|boards?|log|deck/i.test(name)) return 'wood';
  if (/stone|cobble|brick|marble|pavement|tile|cave|gravel|dungeon/i.test(name)) return 'stone';
  if (/grate|metal|iron/i.test(name)) return 'metal';
  if (/carpet|rug|cloth|hide/i.test(name)) return 'cloth';
  if (/dirt|earth|soil|sand|path/i.test(name)) return 'earth';
  return 'generic';
}
export function stepSound(material, leg) {
  return material === 'silent' ? null : (FEET[material] ?? FEET.generic)[leg & 1];
}

export function terrainUnder(mob, data, tiles) {
  if (!data) return 'generic';
  const {x,y,z}=mob;
  const chunk=tiles?.visuals?.get(((y>>3)<<16)|(x>>3));
  const surfaces=chunk?.floorTiles?.get((y&7)*8+(x&7));
  let floor;
  let gap=5;
  const consider=t=>{
    const d=Math.min(Math.abs(t.z-z),Math.abs(t.z+(t.height||0)-z));
    if (d>=gap) return;
    gap=d; floor=t.id;
  };
  if(surfaces) for(const t of surfaces) consider(t);
  const added=tiles?.dynamicTallsAt?.(x,y);
  if(added) for(const t of added) if(t.isSurface) consider(t);
  if(floor!=null) return groundMaterial(staticEntry(data.tiledata,floor));
  const land=data.landAt?.(x,y);
  return land && Math.abs(land.z-z)<7 ? groundMaterial(landEntry(data.tiledata, land.id),land.id) : 'generic';
}

// Only inspect wall segments and closed doors already resident in the
// renderer. Ignore furnishings, windows, props and unrelated house floors.
function blocker(t,z,data) {
  if(!t || t.sprite?.destroyed || t.isRoof || t.isCeilingSurface || z<t.z || z>=t.z+(t.height||20)) return 0;
  if (data?.doorPiece?.(t.id)) return 1;
  if (data?.doorPiece?.(t.id-1)) return 0;
  if (t.isTransparent) return 0;
  if (staticEntry(data?.tiledata,t.id)?.flags & FLAG_DOOR) return 1;
  return t.isWall ? 2 : 0;
}

export function acousticBarrier(a,b,tiles,data) {
  if(!a || !b || !tiles) return 0;
  const dx=b.x-a.x,dy=b.y-a.y, dz=(b.z ?? a.z)-a.z;
  const length=Math.max(Math.abs(dx),Math.abs(dy));
  if(!Number.isFinite(length) || length>24) return 0;
  let occlusion=Math.abs(dz)>=17 ? 1 : 0;
  const cell=(x,y,z)=>{
    const chunk=tiles.visuals?.get(((y>>3)<<16)|(x>>3));
    let rank=0;
    for(const entries of [tiles.dynamicTallsAt?.(x,y),chunk?.tallStaticsAt?.(x,y)]) {
      if(entries) for(const t of entries) rank=Math.max(rank,blocker(t,z,data));
    }
    return rank;
  };
  let x=a.x, y=a.y;
  for(let i=1;i<=length;i++) {
    const nextX=Math.round(a.x + dx*i/length);
    const nextY=Math.round(a.y + dy*i/length);
    const z=a.z+8+dz*i/length;
    if(nextX!==x && nextY!==y) occlusion+=Math.min(cell(nextX,y,z), cell(x,nextY,z));
    if(i<length) occlusion+=cell(nextX,nextY,z);
    if(occlusion>=3) return 3;
    x=nextX; y=nextY;
  }
  return occlusion;
}

const OCCLUSION_VOLUME = [1,.61,.36,.19];
export const CUTOFF_HZ = [0,3000,1640,820];

export function acousticMix(listener,source,tiles,data) {
  const dx=source.x-listener.x,dy=source.y-listener.y;
  const d=Math.max(Math.abs(dx),Math.abs(dy));
  const barrier=acousticBarrier(listener,source,tiles,data);
  return { gain:d>18 ? 0 : (1-d/19)**2 * OCCLUSION_VOLUME[barrier],
    pan:Math.min(1,Math.max(-1,(dx-dy)/8)), barrier };
}

// A closed room silences direct weather. An open door introduces an
// attenuated amount of outside ambience that falls off across the room.
export function shelterExposure(p,tiles,data,indoors,kind) {
  if (kind==='cave' || kind==='dungeon' || kind==='underwater') return 0;
  if (!indoors) return 1;
  let amount=.13;
  for(const entry of tiles?._dynamicTallsInBox?.(p.x-5,p.y-5,p.x+5,p.y+5)??[]){
    if(Math.abs(entry.z-p.z)>8 || !data?.doorPiece?.(entry.id-1) || data.doorPiece(entry.id)) continue;
    const d=Math.max(Math.abs(entry.x-p.x),Math.abs(entry.y-p.y));
    if(d>5 || acousticBarrier(p,entry,tiles,data)>=2) continue;
    amount=Math.max(amount,.68-d*.09);
  }
  return amount;
}
