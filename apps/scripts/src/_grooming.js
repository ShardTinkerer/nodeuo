// Hair and facial hair belong to actual worn items. The same equipment
// layers drive both legacy clients and the 3D renderer.
import { equipped, hasChildren } from './_inventory.js';
import { createItem, destroyItemBySerial } from './_items.js';
import { inRange, nearbyClients } from './_spatial.js';

const human = [
  [0x203b, 'Short'],
  [0x203c, 'Long'],
  [0x203d, 'Ponytail'],
  [0x2044, 'Mohawk'],
  [0x2045, 'Pageboy'],
  [0x204a, 'Topknot'],
  [0x2048, 'Receding'],
  [0x2049, 'Pigtails'],
  [0x2047, 'Afro'],
  [0x2046, 'Buns'],
];
const beard = [
  [0x203e, 'Long'],
  [0x203f, 'Short'],
  [0x2040, 'Goatee'],
  [0x2041, 'Mustache'],
  [0x204b, 'Trimmed'],
  [0x204c, 'Full'],
  [0x204d, 'Vandyke'],
];
const elf = [
  [0x2fbf, 'Mid-long'],
  [0x2fc0, 'Feather'],
  [0x2fc1, 'Short'],
  [0x2fc2, 'Mullet'],
  [0x2fcc, 'Flower'],
  [0x2fcd, 'Long'],
  [0x2fce, 'Knot'],
  [0x2fcf, 'Braid'],
  [0x2fd0, 'Bun'],
  [0x2fd1, 'Spiked'],
];
const horns = [
  [0x4258, 'Plain'],
  [0x4259, 'Swept'],
  [0x425a, 'Long'],
  [0x425b, 'Medium'],
  [0x425c, 'Bun'],
  [0x425d, 'Topknot'],
  [0x425e, 'Crown'],
  [0x425f, 'Ridge'],
];
const femaleHorns = [
  [0x4261, 'Short'],
  [0x4262, 'Long'],
  [0x4273, 'Curved'],
  [0x4274, 'Twisted'],
  [0x4275, 'Tall'],
  [0x42b0, 'Crown'],
  [0x42b1, 'Swept'],
  [0x42aa, 'Frill'],
  [0x42ab, 'Tall frill'],
];
const jaw = [
  [0x42ad, 'Plain'],
  [0x42ae, 'Hooked'],
  [0x42af, 'Long'],
  [0x42b0, 'Crest'],
];

export function groomingStyles(body, layer) {
  if (layer === 16) return body === 0x190 ? beard : body === 0x29a ? jaw : [];
  if (layer !== 11) return [];
  if (body === 0x190 || body === 0x191)
    return human.filter(([id]) => id !== (body === 0x191 ? 0x2048 : 0x2046));
  if (body === 0x25d || body === 0x25e) {
    const omit = body === 0x25e ? [0x2fbf, 0x2fcd] : [0x2fcc, 0x2fd0];
    return elf.filter(([id]) => !omit.includes(id));
  }
  if (body === 0x29a) return horns;
  if (body === 0x29b) return femaleHorns;
  return [];
}

export function styleItem(api, mob, layer) {
  for (const piece of equipped(api, mob)) if (piece.layer === layer) return piece;
}

export function canRestyle(api, mob, layer, piece) {
  const styles = groomingStyles(mob.body, layer);
  if (!styles.length) return false;
  return (
    !piece ||
    (piece.parent === mob.serial &&
      piece.layer === layer &&
      !piece.container &&
      !piece._multiAnchor &&
      !hasChildren(api, piece) &&
      (piece.amount ?? 1) === 1 &&
      styles.some(([id]) => id === piece.itemId))
  );
}

// Restyling uses the item lifecycle, dyeing only changes the existing hue.
// Preserve the previous item if creation fails.
export function wearStyle(api, mob, layer, id, onCreated) {
  if (!groomingStyles(mob.body, layer).some(([candidate]) => candidate === id)) return null;
  const old = styleItem(api, mob, layer);
  if (!canRestyle(api, mob, layer, old)) return null;
  const piece = createItem(api, api.world, {
    itemId: id,
    hue: old?.hue ?? 1117,
    movable: false,
    x: mob.x,
    y: mob.y,
    z: mob.z,
    map: mob.map,
    parent: mob.serial,
    layer,
  });
  if (!piece) return null;
  onCreated?.();
  if (old) destroyItemBySerial(api, old);
  return piece;
}

// Never remove items by a submitted serial. Only bare appearance items
// from the live slot can be shaved, never a custom container or equipment.
export function clearStyle(api, mob, layer) {
  const piece = styleItem(api, mob, layer);
  if (!piece || !canRestyle(api, mob, layer, piece)) return false;
  return destroyItemBySerial(api, piece);
}

// An incoming-mobile packet replaces the entire paperdoll. Never refresh
// only one layer or expose a hidden subject to a new viewer.
export function publishAppearance(api, mob, previous) {
  if (!api.protocol?.mobileIncoming) return;
  const slots = new Map();
  for (const item of equipped(api, mob)) if (!slots.has(item.layer)) slots.set(item.layer, item);
  const packet = api.protocol.mobileIncoming({ ...mob, equipment: [...slots.values()] });
  // An empty 0x78 tail can also mean a flag refresh. Explicitly remove
  // discarded items, including when a shave removes the last worn layer.
  const remove =
    previous && slots.get(previous.layer)?.serial !== previous.serial
      ? api.protocol.removeEntity?.(previous.serial)
      : null;
  const send = (client) => {
    if (remove) client?.send?.(remove);
    client?.send?.(packet);
  };
  send(mob.client);
  // mounted flags the stowed pet. Riders retain mountedFrom and layer 25.
  if (mob.hidden || (mob.mounted && !mob.mountedFrom) || mob.visible === false) return;
  for (const observer of nearbyClients(api, mob, mob, 24)) {
    if (!inRange(observer, mob, Math.max(18, Math.min(24, observer.client.updateRange | 0)))) continue;
    const here = observer.nodeUOWorldLayer || 'base',
      there = mob.nodeUOWorldLayer || 'base';
    if (here !== there && here !== '*' && there !== '*') continue;
    if (mob._lodgeOrder != null && observer._annals?.order?.id !== mob._lodgeOrder) continue;
    if (observer.client._visibleMobiles && !observer.client._visibleMobiles.has(mob.serial)) continue;
    send(observer.client);
  }
}
