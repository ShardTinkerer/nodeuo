// A negotiated berth is only an annotation on a visible UO fixture.
// Ignore a recycled serial, worn lamp or late arrival at an old tile.
export function liveWick(world, watch, lamp) {
  if (!lamp?.serial || world?.mapId !== watch?.map) return;
  const item = world.items?.get(lamp.serial);
  if (
    !item ||
    item.hidden ||
    item.parent ||
    (item.map ?? watch.map) !== watch.map ||
    item.x !== lamp.x ||
    item.y !== lamp.y ||
    item.z !== lamp.z ||
    item.itemId < 0xb20 ||
    item.itemId > 0xb25 ||
    !Number.isInteger(item.itemId) ||
    ((item.itemId & 1) === 0) !== lamp.lit
  )
    return;
  return item;
}

// A static bearing still points through the shipping lane when motion is disabled.
export const sweepAngle = (time, still) => 0.488 + 0.592 * Math.sin(still ? 0 : (time ?? 0) * 0.000419);
