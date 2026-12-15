import { Graphics } from 'pixi.js';
import { bus } from '../core/event-bus.js';
import { world } from '../world/world.js';
import { profile } from '../managers/profile-manager.js';
import { depthKey, LAYER_STATIC, worldToScreenX, worldToScreenY } from './iso.js';

const colours = [0x67ece7, 0xffc248, 0xff5d92, 0x8795ff, 0xacff84];
const diamond = [-20, 0, 0, -20, 20, 0, 0, 20];

// Each pane belongs to its own world tile. A later wall, actor or door
// naturally occludes it. The negotiated effect expires even if the player
// disconnects or leaves a house before the next refresh.
export class ArcaneStage {
  constructor(layer) {
    this.layer = layer;
    this.surfaces = new Map();
    this.unsubs = [
      bus.on('fx:graphic', (fx) => this.receive(fx)),
      bus.on('net:session-reset', () => this.clear()),
    ];
  }
  receive(fx) {
    const pane = fx?.stage;
    const p = world.player;
    if (
      !p ||
      pane?.map !== p.map ||
      !Array.isArray(pane.tiles) ||
      pane.tiles.length > 25 ||
      profile.get('graphics.localAtmosphere') === false ||
      profile.get('debug.skipLighting') === true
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
        row = { node, x, y, z, map: p.map };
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
    if (!this.surfaces.size) return;
    const p = world.player;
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
    for (const { node } of this.surfaces.values()) node.destroy();
    this.surfaces.clear();
  }
  destroy() {
    this.clear();
    for (const off of this.unsubs) off();
  }
}
