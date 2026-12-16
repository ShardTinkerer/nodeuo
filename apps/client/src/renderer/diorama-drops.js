import {
  FLAG_BRIDGE,
  FLAG_DOOR,
  FLAG_FOLIAGE,
  FLAG_GENERIC,
  FLAG_IMPASSABLE,
  FLAG_INTERNAL,
  FLAG_ROOF,
  FLAG_SURFACE,
  FLAG_WALL,
  FLAG_WEARABLE,
  FLAG_WET,
} from '../shared/tiledata-flags.js';
import { eligible } from './diorama-relief.js';

// Collision, multi alignment, light probes and packets always use the source
// position. Only the renderer and labels need this small display offset.
const structure =
  FLAG_WALL |
  FLAG_IMPASSABLE |
  FLAG_WET |
  FLAG_SURFACE |
  FLAG_BRIDGE |
  FLAG_FOLIAGE |
  FLAG_INTERNAL |
  FLAG_ROOF |
  FLAG_DOOR;
const goods =
  /^(?:(?:clean |bloody )?bandage|book|spellbook|pouch|backpack|bag|sack|scroll|flask|bottle|.* potion|crystal|magical crystal|goblet|jug|mug|key|.* key|map|deed|ring|bracelet|gem|lantern|candle)\b/;
const key = (o) => (o.x * 128 + o.z) * 1024 + Math.round(o.y * 7);
const spots = [
  [-0.245, -0.225],
  [0.245, 0.225],
  [-0.245, 0.225],
  [0.245, -0.225],
  [0, 0],
  [0, -0.337],
  [0, 0.337],
  [-0.337, 0],
  [0.337, 0],
];

export function dropLayout(model, handled) {
  const bases = new Map();
  function onPath(o, y) {
    // Surface graphics painted above a flat tile can completely cover a
    // coin, a key or a flat book. Never lift a drop to another storey.
    if (y - o.y <= 1 / 7 + 0.0001) bases.set(key(o), y);
  }
  function place() {
    const displays = new Map(),
      itemPoses = new Map(),
      piles = new Map();
    for (const o of model.objects) {
      if (handled.has(o) || o.flags & structure || o.height > 4 || o.id === 0x2006 ||
          (o.exhibit && o.exhibit !== 'island') || !eligible(o)) continue;
      const small =
        o.flags & (FLAG_WEARABLE | FLAG_GENERIC) ||
        goods.test(o.name) ||
        (o.serial && o.height <= 1);
      const unknown = o.serial && !o.name;
      if (!small && !unknown) continue;
      const cell = key(o);
      const y = bases.get(cell) ?? o.y;
      if (!o.serial) {
        if (y > o.y) displays.set(o, { ...o, y });
        continue;
      }
      // Never reposition wall panels, effects or multi fixtures. Scatter
      // movable goods sharing a tile in serial order, independent of packet order.
      const pile = piles.get(cell);
      if (pile) pile.push(o);
      else piles.set(cell, [o]);
    }
    for (const [cell, pile] of piles) {
      if (pile.length > 1) pile.sort((a, b) => a.serial - b.serial);
      for (let i = 0; i < pile.length; i++) {
        const o = pile[i];
        const pose = { x: o.x, y: bases.get(cell) ?? o.y, z: o.z };
        if (pile.length > 1) {
          const [dx, dz] = spots[i % spots.length];
          pose.x += dx;
          pose.z += pile.length === 2 ? dz * 0.45 : dz;
          // Bound the apparent height even for hundreds of items on one tile.
          pose.y += Math.min(0.18, Math.floor(i / spots.length) * 0.052);
        }
        itemPoses.set(o.serial, pose);
        if (pile.length > 1 || pose.y !== o.y) displays.set(o, { ...o, ...pose });
      }
    }
    return { displays, itemPoses };
  }
  return { onPath, place };
}
