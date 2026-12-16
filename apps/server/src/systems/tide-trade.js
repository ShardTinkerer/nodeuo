import { alive, changed, consume, distance, receive, release, traveller } from './frontier-common.js';
import { adjustMarket, resourceStack, reportMarket } from './living-markets.js';
import { regionalStorm } from './regional-weather.js';

export const seaGate = { map: 1, x: 3076, y: 800, z: -5 };
const roads = [
  { ...seaGate, name: 'Vesper' },
  { map: 1, x: 4220, y: 1700, z: -5, name: 'Moonglow' },
  { map: 1, x: 3750, y: 1970, z: -5, name: 'Magincia' },
];
const atSea = (lab) => (lab ? [roads[0], { ...roads[1], x: 3076, y: 832 }] : roads);
export function check(ok, msg) {
  if (!ok) throw Error(msg);
}
export const onDeck = (ctx, m, h) =>
  !!h?.boat &&
  !h.boat.wrecked &&
  distance(m, h) < 13 &&
  Math.abs(m.z - h.z) <= 12 &&
  ctx.boats.footprintAt(h).some(([x, y]) => x === m.x && y === m.y);
export function deckOf(ctx, m) {
  const last = ctx.world.items.get(m._boardedBoat);
  if (onDeck(ctx, m, last)) return last;
  for (const id of ctx.world.sectors.itemSerialsNear(m.map, m.x, m.y, 12)) {
    const item = ctx.world.items.get(id);
    if (onDeck(ctx, m, item)) return item;
  }
}
export function localStorm(ctx, h, now) {
  return [1, 3].includes(ctx.dayNight?.weatherKind) || regionalStorm(ctx.world, h, now);
}
export function rotateDeck(h, dx, dy) {
  return { N: [dx, dy], E: [-dy, dx], S: [-dx, -dy], W: [dy, -dx] }[h.boat.facing];
}
function crew(world, h, role, name) {
  const [dx, dy] = rotateDeck(h, role === 'passenger' ? 1 : -1, 1);
  const m = traveller(world, { x: h.x + dx, y: h.y + dy, z: h.z + 3, map: h.map }, name, role, 400, [
    [4, 0x1539, 0x455],
    [5, 0x1517, 0x482],
    [6, 0x1540, 0x4ab],
  ]);
  h.boat.riders.add(m.serial);
  m._boardedBoat = h.serial;
  return m.serial;
}
function land(world, h, k, id) {
  h.boat.riders.delete(id);
  release(world, world.mobiles.get(id), k);
}
export function shipActions(ctx, m, h, lab) {
  const b = h.boat,
    ports = atSea(lab),
    dest = ports.find((p) => p.name === b.freight?.to);
  const port = ports.find((p) => distance(h, p) <= 9);
  const near = dest ?? ports.reduce((a, p) => (distance(h, p) < distance(h, a) ? p : a));
  const actions = [['refresh', 'Read the wind']];
  if (ctx.boats.hasPilotRights(h, m)) {
    if (b.freight) {
      actions.push(['unload', 'Deliver cargo'], ['cancel', 'End contract']);
    } else if (port) actions.push(['load', 'Load & embark']);
    if (b.boatHp < b.boatHpMax) actions.push(['repair', 'Repair · 5 logs']);
    if (b.castaway) actions.push(['rescue', 'Throw line']);
    if (b.survivor && port) actions.push(['land', 'Land survivor']);
  }
  return {
    title: b.name || h.name,
    lines: [
      (localStorm(ctx, h, Date.now()) ? 'Storm · slow passage' : 'Fair passage') +
        '    Hull ' +
        b.boatHp +
        ' / ' +
        b.boatHpMax,
      (dest ? 'Deliver to ' : 'Nearest stop · ') + near.name + '   ' + near.x + ', ' + near.y,
      b.freight
        ? 'Passenger and five logs aboard. Anchor within nine tiles.'
        : 'Anchor at a stop with five logs for a freight contract.',
      b.castaway
        ? 'A survivor is calling. Stop the vessel and throw a line.'
        : b.survivor
          ? 'A survivor is aboard. Reach any stop for a reward.'
          : 'Use [boat to sail. Storms can damage moving ships.',
      'Patch 200 hull points with five ordinary logs.',
    ],
    actions,
  };
}
export function shipAction(ctx, m, h, op, lab, now) {
  const { world } = ctx,
    b = h.boat;
  check(onDeck(ctx, m, h) && ctx.boats.hasPilotRights(h, m) && !b.tideId, 'Only the pilot can do that here.');
  const ports = atSea(lab),
    port = ports.find((p) => distance(h, p) <= 9);
  check(b.anchored, 'Drop anchor first.');
  if (op === 'repair') {
    check(b.boatHp < b.boatHpMax, 'The hull is sound.');
    check(consume(world, m, 1, resourceStack(world, m, 1)?.serial), 'Bring five ordinary logs in one stack.');
    b.boatHp = Math.min(b.boatHpMax, b.boatHp + 200);
  } else if (op === 'load') {
    check(port && !b.freight, 'Use a free ship at a marked stop.');
    const stack = resourceStack(world, m, 1);
    check(stack, 'Bring five ordinary logs in one stack.');
    const to = ports[(ports.indexOf(port) + 1) % ports.length];
    const passenger = crew(world, h, 'passenger', 'Nia the cartographer');
    if (!consume(world, m, 1, stack.serial)) {
      land(world, h, 'passenger', passenger);
      throw Error('The timber has moved.');
    }
    b.freight = { to: to.name, passenger, from: port.name };
  } else if (op === 'cancel' || op === 'unload') {
    const f = b.freight;
    check(f && port, 'Return to a stop. Cancellation forfeits the timber.');
    if (op === 'unload') {
      const npc = world.mobiles.get(f.passenger);
      check(
        port.name === f.to && alive(npc) && onDeck(ctx, npc, h),
        'Deliver both passenger and timber at the marked stop.',
      );
      check(receive(world, m, 65), 'Make room for 65 gold.');
      adjustMarket(world, f.to, 1, 5, now);
      reportMarket(world, f.to, 'A packet boat from ' + f.from + ' delivered timber and a passenger.', now);
    }
    land(world, h, 'passenger', f.passenger);
    delete b.freight;
  } else if (op === 'rescue') {
    const npc = world.mobiles.get(b.castaway);
    check(
      npc?.kind === 'frontier-castaway' && alive(npc) && distance(h, npc) <= 8 && !b.survivor,
      'No one within reach.',
    );
    b.survivor = crew(world, h, 'survivor', 'A rescued deckhand');
    release(world, npc, 'castaway');
    delete b.castaway;
  } else if (op === 'land') {
    const npc = world.mobiles.get(b.survivor);
    check(port && alive(npc) && onDeck(ctx, npc, h), 'Bring a survivor to a stop.');
    check(receive(world, m, 25), 'Make room for 25 gold.');
    land(world, h, 'survivor', b.survivor);
    delete b.survivor;
  } else throw Error('Read the updated manifest.');
  world.markEntityProperties?.(h, 'item');
  changed(world);
  return 'Manifest updated.';
}
// Weather is sampled on a successful step, never by scanning idle hulls.
export function voyageStep(ctx, h, now) {
  const { world } = ctx,
    b = h?.boat;
  if (!b || b.tideId || b.wrecked || !b.riders?.size || !localStorm(ctx, h, now) || b.squallUntil > now)
    return;
  b.squallUntil = now + 30000;
  b.boatHp = Math.max(1, b.boatHp - 35);
  if (!b.castaway && !b.survivor && !(b.nextRescue > now)) {
    const dx = ['N', 'S'].includes(b.facing) ? 6 : 0,
      p = { x: h.x + dx, y: h.y + (dx ? 0 : 6), map: h.map, z: h.z };
    const tile = ctx.landProvider?.landAt?.(p.map, p.x, p.y)?.tileId;
    if (tile >= 0xa8 && tile <= 0xab && !world.multiSpatial?.blockersAt?.(p.map, p.x, p.y)?.length) {
      b.castaway = traveller(world, p, 'Shipwrecked sailor', 'castaway', 400, [[5, 0x1517, 0x59d]]).serial;
      b.nextRescue = now + 600000;
    }
  }
  world.markEntityProperties?.(h, 'item');
  for (const id of b.riders)
    world.mobiles
      .get(id)
      ?.client?.sendSystemMessage?.(
        b.castaway
          ? 'Man overboard! Drop anchor and use [tide to throw a line.'
          : 'A squall catches the sail. Check [tide for damage.',
      );
}
