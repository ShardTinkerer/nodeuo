import { Graphics } from 'pixi.js';
import { bus } from '../core/event-bus.js';
import { world } from '../world/world.js';
import { profile } from '../managers/profile-manager.js';
import { depthKey, LAYER_STATIC, worldToScreenX, worldToScreenY } from './iso.js';

const colours = [0x67ece7, 0xffc248, 0xff5d92, 0x8795ff, 0xacff84];
const diamond = [-20, 0, 0, -20, 20, 0, 0, 20];
const panels=new Map([['portal',0xf6c],['lantern',0xb20],['mirror',0x4046],['vista',19552],['memory',19552]]);
export function validProjection(tiles){
  return Array.isArray(tiles)&&tiles.length>0&&tiles.length<=80&&tiles.every(row=>Array.isArray(row)&&row.length===5&&row.every(Number.isSafeInteger)
    &&Math.max(Math.abs(row[0]),Math.abs(row[1]))<=3&&row[2]>0&&row[2]<=65535&&row[3]>=0&&row[3]<=65535&&row[4]>=0&&row[4]<=2);
}

// Keep only projections already received by this client. Object identity
// matters when the server swaps a ward for its original item at the same
// serial. A new actor or prop must never inherit the old one's aura.
function visibleCue(row, p) {
  const { actor, serial, entity, map, x, y, z, kind } = row;
  return p && p.map === map && world.mapId === map && entity === (actor ? world.mobiles : world.items).get(serial)
    && !entity.hidden && !entity.parent && !(entity.flags & 0x80) && (entity.map ?? map) === map
    && (actor || entity.itemId === panels.get(kind))
    && entity.x === x && entity.y === y && entity.z === z;
}

// Each pane belongs to its own world tile. A later wall, actor or door
// naturally occludes it. The negotiated effect expires even if the player
// disconnects or leaves a house before the next refresh.
export class ArcaneStage {
  constructor(layer) {
    this.layer = layer;
    this.surfaces = new Map();
    this.cues = new Map();
    this.unsubs = [
      bus.on('fx:graphic', (fx) => this.receive(fx)),
      bus.on('entity:removed', ({ serial }) => this.cues.delete(serial)),
      bus.on('player:teleported', () => this.clear()),
      bus.on('player:map', () => this.clear()),
      bus.on('net:session-reset', () => this.clear()),
    ];
  }
  get enabled() {
    return profile.get('graphics.localAtmosphere') !== false && profile.get('debug.skipLighting') !== true;
  }
  receive(fx) {
    const pane = fx?.stage;
    const p = world.player;
    const cue = fx?.sceneCue;
    if (cue && p && cue.map === p.map && Number.isSafeInteger(cue.serial) && cue.serial > 0) {
      if (!this.enabled) return;
      const { kind, serial, map } = cue;
      if(kind==='end-preview'){
        const current=this.cues.get(serial);
        if(current?.kind==='portal')delete current.projection;
        return;
      }
      if(kind==='dismiss'){
        if(this.cues.get(serial)?.projection)this.cues.delete(serial);
        return;
      }
      const actor = kind === 'awaken' || kind === 'guide';
      if (!actor && !panels.has(kind)) return;
      if (cue.projection!==undefined && (!validProjection(cue.projection)||actor||kind==='lantern'))return;
      if (!actor&&kind!=='portal'&&kind!=='lantern'&&!cue.projection)return;
      const entity = (actor ? world.mobiles : world.items).get(serial);
      if (!entity || this.cues.size >= 24 && !this.cues.has(serial)) return;
      const { x, y, z } = entity;
      if (fx.sx !== x || fx.sy !== y || fx.sz !== z + (kind === 'lantern' ? 12 : 0)) return;
      const start = performance.now();
      const row = { serial, actor, entity, kind, map, x, y, z, start,
        expires: kind === 'lantern' ? start + 4200 : cue.projection&&kind!=='portal'?start+30000:Infinity };
      if(cue.projection){
        row.projection=cue.projection;
        row.until=start+(kind==='portal'?15000:30000);
      }
      if (visibleCue(row, p)) this.cues.set(serial, row);
      return;
    }
    if (
      !p ||
      pane?.map !== p.map ||
      !Array.isArray(pane.tiles) ||
      pane.tiles.length > 25 ||
      !this.enabled
    )
      return;
    const now = performance.now();
    for (const tile of pane.tiles) {
      if (!Array.isArray(tile) || tile.length !== 5 || !tile.every(Number.isInteger)) continue;
      const [x, y, z, colour, kind] = tile;
      if (
        !colours[colour] ||
        kind < 0 ||
        kind > 2 ||
        Math.abs(z - p.z) > 9 ||
        Math.max(Math.abs(x - p.x), Math.abs(y - p.y)) > 12
      )
        continue;
      const key = [x, y, z, kind].join('/');
      let row = this.surfaces.get(key);
      if (!row) {
        if (this.surfaces.size >= 50) continue;
        const node = this.layer.addChild(new Graphics());
        node.eventMode = 'none';
        node.position.set(worldToScreenX(x, y), worldToScreenY(x, y, z));
        node.zIndex = depthKey(x, y, z, LAYER_STATIC) + 0.5;
        node.blendMode = 'add';
        row = { node, x, y, z, map: p.map, kind };
        this.surfaces.set(key, row);
      }
      if (row.colour !== colour) {
        row.colour = colour;
        const ink = colours[colour];
        const g = row.node.clear();
        g.poly(diamond).fill({ color: ink, alpha: 0.32 });
        for (let i = 0; i < 4; i++) {
          const a = (i * Math.PI) / 2,
            c = Math.round(Math.cos(a)),
            s = Math.round(Math.sin(a));
          g.poly([3 * c, 3 * s, 7 * c - 4 * s, 7 * s + 4 * c, 17 * c, 17 * s, 7 * c + 4 * s, 7 * s - 4 * c])
            .fill({ color: ink, alpha: 0.57 })
            .stroke({ color: 0xffffff, width: 0.9, alpha: 0.5 });
        }
        g.circle(0, 0, 2.4).fill(0xfff4cd);
        if (kind) {
          g.circle(0, 0, 13).stroke({ color: 0xffeaaa, width: 1.6 });
          g.circle(0, 0, 10).stroke({ color: ink, width: 0.8 });
        }
      }
      row.expires = now + 5300;
    }
  }
  tick(now = performance.now()) {
    if (!this.surfaces.size && !this.cues.size) return;
    const p = world.player;
    if (!this.enabled) {
      this.clear();
      return;
    }
    for (const [serial, row] of this.cues) {
      if (now >= row.expires || !visibleCue(row, p)) this.cues.delete(serial);
    }
    const steady = profile.get('graphics.noFlicker');
    for (const [key, row] of this.surfaces) {
      const { x, y, z, map, node, expires } = row;
      if (
        !p ||
        now >= expires ||
        map !== p.map ||
        Math.abs(z - p.z) > 9 ||
        Math.max(Math.abs(x - p.x), Math.abs(y - p.y)) > 12
      ) {
        node.destroy();
        this.surfaces.delete(key);
      } else {
        node.alpha =
          Math.min(1, (expires - now) / 700) * (steady ? 0.9 : 0.9 + 0.09 * Math.sin(now * 0.002 + x - y));
      }
    }
  }
  clear() {
    this.cues.clear();
    for (const { node } of this.surfaces.values()) node.destroy();
    this.surfaces.clear();
  }
  destroy() {
    this.clear();
    for (const off of this.unsubs) off();
  }
}
