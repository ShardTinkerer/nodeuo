const SMALL_SHIP = 0x00;
const HARBOR_RANGE = 12;
const DECK_HEIGHT = 3;
// In the four small ship multis the centre tile carries the mast. The
// first tile towards the stern is a clear deck tile in every orientation.
const AFT = { N: [0, 1], E: [-1, 0], S: [0, -1], W: [1, 0] };

function findBoat(ctx, mob, pos) {
  const { world } = ctx;
  const boats = ctx.boats ?? ctx.systems?.boatsRuntime;
  const nearby = world.sectors?.itemSerialsNear?.(pos.map, pos.x, pos.y, HARBOR_RANGE)
    ?? world.items.keys();
  let closest = null;
  let best = HARBOR_RANGE + 1;
  for (const serial of nearby) {
    const item = world.items.get(serial);
    if (!item?.boat || item.boat.wrecked || item.map !== pos.map || item.parent != null) continue;
    const distance = Math.max(Math.abs(item.x - pos.x), Math.abs(item.y - pos.y));
    if (distance >= best) continue;
    const canPilot = boats?.hasPilotRights?.(item, mob)
      ?? (!item.boat.ownerSerial || item.boat.ownerSerial === mob.serial);
    if (!canPilot) continue;
    closest = item;
    best = distance;
  }
  return closest;
}

function launch(ctx, mob, pos) {
  const editor = ctx.systems?.multiEditor;
  const ship = editor?.catalog?.()?.find((m) => m.kind === 'boat' && m.id === SMALL_SHIP);
  if (!ship || ship.tileCount === 0)
    throw Error('Sea trials need the small ship (0x0000). Check apps/client/public/assets/multi.json.');
  // An occupied berth must not give a new visitor control of another pilot's ship.
  let error;
  for (const offset of [0, 6, -6]) {
    const built = editor.place(mob, {
      multiId: ship.id, x: pos.x + offset, y: pos.y, z: pos.z - DECK_HEIGHT, map: pos.map,
    });
    if (built.ok) {
      const item = ctx.world.items.get(built.serial);
      if (!item?.boat) throw Error('The small ship was not registered in the world.');
      return item;
    }
    error ??= built.error;
  }
  throw Error(error || 'No free berth for sea trials.');
}

function riders(boat) {
  if (!(boat.riders instanceof Set)) boat.riders = new Set(boat.riders ?? []);
  return boat.riders;
}

export function leaveHarbor(ctx, mob) {
  if (!mob._boardedBoat) return;
  const boat = ctx.world.items.get(mob._boardedBoat)?.boat;
  if (boat) riders(boat).delete(mob.serial >>> 0);
  delete mob._boardedBoat;
}

export function boardHarbor(ctx, mob, pos, teleport) {
  const item = findBoat(ctx, mob, pos) ?? launch(ctx, mob, pos);
  const [dx, dy] = item.boat.hullKind === 'small' ? AFT[item.boat.facing] ?? [0, 0] : [0, 0];
  const deck = { x: item.x + dx, y: item.y + dy, z: item.z + DECK_HEIGHT, map: item.map };
  // Keep the previous passenger registration if teleporting fails.
  if (teleport(ctx, mob, deck) === false) throw Error('Cannot reach the boat.');
  leaveHarbor(ctx, mob);
  riders(item.boat).add(mob.serial >>> 0);
  mob._boardedBoat = item.serial >>> 0;
  return item;
}
