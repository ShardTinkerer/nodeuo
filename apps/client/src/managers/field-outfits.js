// Compatibility layer for classic shards. The planner uses actual serials,
// a character's own backpack and the live equipment table. A rejection,
// timeout, character change or missing item stops the sequence.
import { LAYER_BACKPACK, LAYER_HAIR, LAYER_BEARD, LAYER_FACE, LAYER_MOUNT } from '../shared/layers.js';

export function wearable(layer) {
  return (
    Number.isInteger(layer) &&
    layer > 0 &&
    layer < LAYER_MOUNT &&
    ![LAYER_HAIR, LAYER_BEARD, LAYER_FACE, LAYER_BACKPACK].includes(layer)
  );
}

export function saveOutfit(player, name) {
  const slots = [];
  for (const [layer, piece] of player?.equipment ?? []) {
    if (wearable(layer) && piece?.serial && piece.itemId) {
      slots.push({ layer, serial: piece.serial >>> 0, itemId: piece.itemId, hue: piece.hue | 0 });
    }
  }
  slots.sort((a, b) => a.layer - b.layer);
  return { name: String(name).trim().slice(0, 32), owner: player?.serial >>> 0, slots };
}

export function carriedBy(world, serial, pack) {
  const seen = new Set();
  while (serial && !seen.has(serial)) {
    if (serial === pack) return true;
    seen.add(serial);
    serial = world.items.get(serial)?.parent;
  }
  return false;
}

export function outfitPreview(world, set) {
  const player = world.player;
  const pack = player?.equipment?.get(LAYER_BACKPACK)?.serial;
  if (!pack || !player || set?.owner !== player.serial || !Array.isArray(set.slots) || set.slots.length > 20)
    return [];
  const found = new Set();
  const result = [];
  for (const slot of set.slots) {
    if (!slot || !wearable(slot.layer) || !slot.serial || !slot.itemId || found.has(slot.layer)) return [];
    found.add(slot.layer);
    const current = player.equipment.get(slot.layer);
    const item = world.items.get(slot.serial);
    const worn = current?.serial === slot.serial && current?.itemId === slot.itemId;
    const available = item?.itemId === slot.itemId && carriedBy(world, slot.serial, pack);
    const state = worn ? 'Worn' : !available ? 'Missing' : current ? 'Swap' : 'Ready';
    result.push({ slot, item, current, state });
  }
  return result;
}

export class OutfitQueue {
  constructor(world, drag, notify) {
    this.world = world;
    this.drag = drag;
    this.notify = notify;
  }
  start(set) {
    if (this.active) return false;
    const rows = outfitPreview(this.world, set);
    if (!rows.length || rows.some((r) => r.state === 'Missing')) {
      this.notify('Open the bags containing all the saved pieces first.');
      return false;
    }
    this.active = set;
    this.waiting = null;
    this.pack = this.world.player.equipment.get(LAYER_BACKPACK).serial;
    this.next = 0;
    this.notify('Checking equipped pieces…');
    return true;
  }
  cancel(message = 'Outfit change stopped.') {
    if (!this.active) return;
    this.active = this.waiting = null;
    this.notify(message);
  }
  tick(now, blocked = false) {
    if (!this.active || now < this.next) return;
    const p = this.world.player;
    if (
      blocked ||
      !p ||
      p.isDead ||
      p.serial !== this.active.owner ||
      p.equipment.get(LAYER_BACKPACK)?.serial !== this.pack ||
      this.drag.held
    ) {
      return this.cancel('Outfit interrupted. Check your equipment before retrying.');
    }
    if (this.waiting) {
      const { serial, layer, until, remove } = this.waiting;
      const actual = p.equipment.get(layer);
      const ack = remove
        ? !actual && this.world.items.get(serial)?.parent === this.pack
        : actual?.serial === serial;
      if (!ack) {
        if (now > until) this.cancel('No confirmation from the shard. Check your equipment.');
        return;
      }
      this.waiting = null;
    }
    const rows = outfitPreview(this.world, this.active);
    if (!rows.length || rows.some((r) => r.state === 'Missing'))
      return this.cancel('A saved item is no longer in your pack.');
    // Fill an empty slot before removing another piece. A rejecting shard
    // should never leave the player with an entire outfit in their pack.
    const row = rows.find((r) => r.state === 'Ready') ?? rows.find((r) => r.state === 'Swap');
    if (!row) return this.cancel('All saved pieces equipped.');
    const { layer } = row.slot;
    const remove = row.state === 'Swap';
    const item = remove ? row.current : row.item;
    if (!this.drag.tryLift({ ...item, amount: 1, layer })) return this.cancel();
    this.waiting = { serial: item.serial, layer, remove, until: now + 4000 };
    this.next = now + 650;
    this.notify(
      (remove ? 'Stowing' : 'Equipping') +
        ' · ' +
        rows.filter((r) => r.state === 'Worn').length +
        '/' +
        rows.length +
        ' worn',
    );
    if (remove) this.drag.dropToContainer(this.pack, 0xffff, 0xffff);
    else this.drag.dropToEquip(p.serial, layer);
  }
}

export function packCategory(layer, name) {
  if (wearable(layer)) return layer <= 2 ? 'Hands' : 'Wear';
  if (
    /scroll|rune|spell|reagent|ginseng|mandrake|black pearl|blood moss|garlic|nightshade|silk|sulfurous|sulphurous/i.test(
      name,
    )
  )
    return 'Magic';
  if (/potion|bandage|food|fruit|bread|apple|meat|cheese|fish|drink|water/i.test(name)) return 'Supplies';
  return 'Goods';
}
