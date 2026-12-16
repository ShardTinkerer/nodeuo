// A classic 0xA9 contains names, not outfits. Record only the player's last
// confirmed humanoid appearance. No item or mobile serials, no photographs,
// no position and no additional requests to the emulator.
import { isHumanoidBody } from '../shared/bodies.js';

export function portraitSlot(scene, slot) {
  if (scene._labSession || !scene._account || !Number.isInteger(slot) || slot < 0 || slot > 6) return;
  const server = scene._servers?.[scene._serverIndex]?.index ?? scene._serverIndex;
  return 'uo.roster.v1:' + JSON.stringify([scene._host, scene._port, server, scene._account, slot]);
}

function appearanceOf({ body, hue, equipment, serial, visualSeed } = {}) {
  if (!Number.isInteger(body) || !isHumanoidBody(body)) return;
  const worn = new Map();
  const add = (layer, item) => {
    const itemId = item?.itemId ?? item?.artId;
    if (!Number.isInteger(layer) || layer < 1 || layer > 24 || layer === 21) return;
    if (!Number.isInteger(itemId) || itemId < 1 || itemId > 0xffff) return;
    worn.set(layer, { layer, itemId, hue: item.hue & 0xffff });
  };
  if (equipment instanceof Map) equipment.forEach((item, layer) => add(layer, item));
  else if (Array.isArray(equipment)) {
    for (const item of equipment.slice(0, 25)) add(item?.layer, item);
  }
  // Keep the 16-bit variation used to sculpt this face. The preview
  // renderer reads it in isolation, never resolving it as a world target.
  const seed = visualSeed ?? serial;
  return {
    body,
    hue: hue & 0xffff,
    equipment: [...worn.values()],
    visualSeed: Number.isInteger(seed) ? seed & 0xffff : undefined,
  };
}

// A changed or cleared slot invalidates the previous character's portrait.
// Local storage may be unavailable, including for a private window.
export function rosterPortrait(scene, slot) {
  const character = scene._characters[slot];
  const name = character?.name?.trim();
  const appearance = appearanceOf(character);
  if (name && appearance) return { ...appearance, source: 'Shard portrait' };
  const key = portraitSlot(scene, slot);
  if (!key) return;
  try {
    const saved = JSON.parse(localStorage.getItem(key));
    if (!saved) return;
    const previous = appearanceOf(saved);
    if (!name || name !== saved.name || !previous) {
      localStorage.removeItem(key);
      return;
    }
    return { ...previous, source: 'Last seen here' };
  } catch {
    /* a missing portrait must not block login */
  }
}

export function recordPortrait(game, world, key, name) {
  const serial = world.player?.serial;
  if (!key || !name || !serial || !game?._sub) return;
  let previous,
    pending = false;
  const remember = () => {
    pending = false;
    const player = world.player;
    if (!player || player.serial !== serial || player.isDead || game._unloading) return;
    const appearance = appearanceOf(player);
    if (!appearance) return;
    const next = JSON.stringify({ ...appearance, name });
    if (previous === next) return;
    previous = next;
    try {
      localStorage.setItem(key, next);
    } catch {
      /* memory-only browser */
    }
  };
  // Coalesce a full equip packet and its item updates in the same turn.
  const queue = (id) => {
    if (id !== serial || pending) return;
    pending = true;
    queueMicrotask(remember);
  };
  remember();
  game._sub('mobile:equip', (event) => queue(event?.mobile));
  game._sub('mobile:incoming', (mobile) => queue(mobile?.serial));
  game._sub('mobile:update', (mobile) => queue(mobile?.serial));
}
