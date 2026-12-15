import { Graphics } from 'pixi.js';
import { depthKey, LAYER_STATIC, worldToScreenX, worldToScreenY } from './iso.js';
import { assets } from '../assets/asset-manager.js';
import { world } from '../world/world.js';
import { acousticBarrier } from '../managers/world-acoustics.js';
import { OPEN_OFFSETS_BY_PIECE } from './door-tile-index.js';

// Art orientation order comes from housedata. Reverse the open swing so
// light starts at the doorway, not at the relocated door leaf.
export function openThreshold(door,data) {
  if (!door || door.sprite?.visible===false || door.sprite?.destroyed || data?.doorPiece?.(door.id)) return null;
  const piece=data?.doorPiece?.(door.id-1)?.pieceIdx;
  if (!Number.isInteger(piece)) return null;
  const {dx,dy}=OPEN_OFFSETS_BY_PIECE[piece&7];
  return {x:door.x-dx,y:door.y-dy,z:door.z,alongX:(piece&7)>=4};
}

function sealed(t,point) {
  if (!t || t.sprite?.destroyed || t.isTransparent || t.isCeilingSurface || t.isOpenDoor) return false;
  return (t.isRoof && t.sprite?.visible && t.z>point.z+4)
    || (!t.isRoof && (t.isWall || assets.doorPiece?.(t.id)) && t.z<=point.z+6 && t.z+(t.height||15)>point.z+6);
}
function blocked(tiles,x,y,point) {
  const statics=tiles.visuals?.get(((y>>3)<<16)|(x>>3))?.tallStaticsAt?.(x,y);
  for (const t of statics??[]) if (sealed(t,point)) return true;
  for (const t of tiles.dynamicTallsAt?.(x,y)??[]) if(sealed(t,point)) return true;
  return false;
}

export function throughLight(door,p,lights,daylight,indoors,tiles,data) {
  const axis=door.alongX ? 'x' : 'y';
  let sign=0, strength=.025, color;
  for (const l of lights??[]) {
    const diff=(door.alongX?l.tileX:l.tileY)-door[axis];
    if (!diff || Math.abs(l.tileZ-door.z)>8) continue;
    const dx=l.tileX-door.x,dy=l.tileY-door.y;
    if (dx*dx+dy*dy>25) continue;
    const intensity=l.strength/(1+.08*(dx*dx+dy*dy));
    if (intensity<=strength || acousticBarrier(door,{x:l.tileX,y:l.tileY,z:l.tileZ},tiles,data)) continue;
    sign=-Math.sign(diff);
    strength=intensity;
    color=l.color;
  }
  if (!sign && daylight && indoors && !acousticBarrier(p,door,tiles,data)) {
    sign=Math.sign(p[axis]-door[axis]);
    strength=.72;
    color=0xffe6a8;
  }
  return sign ? {sign,strength,color} : null;
}

// Scenery is sorted alongside the world. Floors catch the light; figures
// crossing it and tree trunks in front of mist retain their original depth.
export class Fixtures {
  constructor(tiles) {
    this.tiles=tiles;
    this.beams=[];
    this.mist=[];
    this.nextDoor=0;
    this.nextMist=0;
  }
  stamp(pool,index,depth) {
    const g=pool[index]??(pool[index]=this.tiles.parent.addChild(new Graphics()));
    g.eventMode='none';
    g.zIndex=depth;
    g.visible=true;
    return g.clear();
  }
  tick(p,tier,lights,now,indoor,rain) {
    if (!tier.surfaces || !p) return this.clear();
    const rev=this.tiles._dynamicTallsRevision;
    if (this.revision!==rev || this.nextDoor<=now) {
      this.revision=rev;
      this.nextDoor=now+180;
      let used=0;
      const r=Math.min(9,tier.radius);
      const near=this.tiles._dynamicTallsInBox?.(p.x-r,p.y-r,p.x+r,p.y+r)??[];
      for (const t of near) {
        if(Math.abs(t.z-p.z)>8 || !t.id) continue;
        const door=openThreshold(t,assets);
        if (!door || blocked(this.tiles,door.x,door.y,door)) continue;
        const light=throughLight(door,p,lights,world.lightLevel<9,indoor,this.tiles,assets);
        if(!light) continue;
        const {sign,color}=light;
        const strength=Math.sqrt(Math.min(1,light.strength));
        const dx=door.alongX?sign:0, dy=door.alongX?0:sign;
        for(let i=0;i<3;i++) {
          const x=door.x+i*dx,y=door.y+i*dy;
          if(i && blocked(this.tiles,x,y,door)) break;
          const g=this.stamp(this.beams,used++,depthKey(x,y,door.z,LAYER_STATIC)+.5);
          g.position.set(worldToScreenX(x,y),worldToScreenY(x,y,door.z));
          g.rotation=door.alongX ? Math.PI/4 : Math.PI*.75;
          const s=sign*15.56, width=11+i*2;
          g.poly([-s,-width,s,-width-2,s,width+2,-s,width],true)
            .fill({color,alpha:strength*(.29-i*.085)});
          g.poly([-s,-width*.4,s,-width*.5,s,width*.22,-s,width*.18],true)
            .fill({color,alpha:strength*(.14-i*.045)});
        }
        if(used>=18) break;
      }
      this.litSegments=used;
      for(let i=used;i<this.beams.length;i++) this.beams[i].visible=false;
    }
    if (this.nextMist>now) return;
    this.nextMist=now+90;
    let used=0;
    if (!indoor && (rain || world.lightLevel>7 || world.localWeather?.kind===2)) {
      const max=tier.id==='cinematic'?28:12;
      outer: for(const vis of this.tiles.visuals.values()){
        if(!vis._active || !vis._foliage?.length) continue;
        for(const leaf of vis._foliage) {
          if(!leaf.sprite.visible || Math.abs(leaf.x-p.x)>tier.radius || Math.abs(leaf.y-p.y)>tier.radius
            || Math.abs(leaf.z-p.z)>8 || ((leaf.x+leaf.y*3)&3)) continue;
          const phase=leaf.x*3.41+leaf.y*.35+now*.00037;
          const g=this.stamp(this.mist,used++,depthKey(leaf.x,leaf.y,leaf.z,LAYER_STATIC)-.1);
          g.position.set(worldToScreenX(leaf.x,leaf.y)+13*Math.sin(phase),worldToScreenY(leaf.x,leaf.y,leaf.z)-7);
          for(let j=0;j<4;j++) g.ellipse(6*j,Math.cos(j*2+phase)*3,29+6*j,6+j*2)
            .fill({color:0xbad8d9,alpha:.034});
          if(used>=max) break outer;
        }
      }
    }
    for(let i=used;i<this.mist.length;i++) this.mist[i].visible=false;
  }
  clear() {
    this.nextMist=this.nextDoor=this.litSegments=0;
    for(const g of this.beams) g.visible=false;
    for(const g of this.mist) g.visible=false;
  }
  destroy() {
    for(const g of [...this.beams,...this.mist]) g.destroy();
    this.beams.length=this.mist.length=0;
  }
}
