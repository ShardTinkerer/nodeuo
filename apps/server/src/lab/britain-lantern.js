// The second watch takes place on the extracted Trammel map inside the
// isolated lab. No map files are edited. The first visit installs the scene.
import { WeatherKind } from '@uo/protocol';
import { childrenOf } from '../world/items.js';
import { inWorldLayer } from '../world/visibility.js';
import { resolveStep } from '../world/movement.js';
import { createLanternQuest } from './unlit-lantern.js';

const point = (x, y, z = 30) => ({ map: 1, x, y, z });
export const bridgeStart = point(1418, 1626, 20);
const gate = point(1417, 1624, 20);
const ida = point(1419, 1625, 20);
const healer = point(1420, 1627, 20);
const door = point(1386, 1625);
const name = 'Britain Bridge Watch';
const reward = "Elian's Bridge Lantern";
const outbound =
  'Buy supplies from Ida. Cross west on the bridge. At X 1392 go north to Y 1619 for the side entry. Chest at 1386, 1621.';
const inbound = 'The gate lens is in your pack. Cross the bridge east to Elian at 1417, 1625.';
const inside = (m) => m.map === 1 && m.x >= 1370 && m.x <= 1430 && m.y >= 1605 && m.y <= 1640;

function dialogue(stage, chest, lens, lit) {
  if (stage === 'complete')
    return {
      lines: [
        'Gold on the wet stones, all the way',
        'to the far bank. Hear the carts again?',
        'The night wagons are coming home.',
      ],
      hint: 'You have already kept this watch.',
    };
  if (stage === 'new')
    return chest
      ? {
          lines: ['A brass plate reads', '"For the keeper of the bridge light."'],
          hint: 'Cross east to Elian beside the bridge.',
        }
      : {
          lines: [
            lit ? 'A light that bright needs spare glass.' : 'Rain split the glass on the bridge lamp.',
            'The dungeon keeper took our last lens.',
            'His chest lies over the bridge, west.',
            'Fight him or slip in by the north wall.',
          ],
          hint: 'Take 30 gold for supplies. Ida trades beside me.',
          action: 1,
          label: 'Accept quest',
        };
  if (!lens && chest)
    return {
      lines: [
        'Beneath a tangle of rusted keys',
        'lies a round lens of pale sea glass.',
        'The rain falls silent as you lift it.',
      ],
      hint: 'Return east across the bridge to Elian.',
      action: 2,
      label: 'Take the lens',
    };
  if (!lens)
    return {
      lines: [
        'Stay on the bridge heading west.',
        'At X 1392 take the north path.',
        'Turn west at Y 1619. The side entry',
        'leads behind the dungeon keeper.',
      ],
      hint: 'Open the brass chest at 1386, 1621.',
    };
  if (chest)
    return {
      lines: ['One dry circle in the dust.', 'You have the lens.'],
      hint: 'Find Elian across the bridge at 1417, 1625.',
    };
  return {
    lines: [
      'Careful. Hold the glass by the rim.',
      'Now look down at the water.',
      'Two lights for the price of one.',
    ],
    hint: 'Reward   /   ' + reward,
    action: 3,
    label: 'Light the lantern',
  };
}

// A sentry watches the southern entry, leaving an actual way around him.
// Use the shard's aggressive AI for all combat and its normal loot rolls.
// Never pull a hidden player, a ghost or someone back across the bridge.
function watched(m, guard) {
  return (
    guard &&
    guard.hp > 0 &&
    !guard.dead &&
    !m.hidden &&
    !(m.flags & 0x80) &&
    m.hp > 0 &&
    !m.ghost &&
    m.map === door.map &&
    Math.abs(m.z - door.z) <= 5 &&
    Math.max(Math.abs(m.x - door.x), Math.abs(m.y - door.y)) <= 3 &&
    inWorldLayer(m, guard)
  );
}
function keepWatch(ctx, guard) {
  const { ai } = ctx;
  if (!guard || guard.isPlayer || guard.kind !== 'skeleton' || !ai?.behaviors.has('aggressive')) return;
  const behavior = 'bridge-watch';
  ai.registerBehavior({
    name: behavior,
    tick(tick, mob, state) {
      let target = tick.world.mobiles.get(state.targetSerial);
      if (!target?.client || !watched(target, mob)) {
        target = null;
        for (const viewer of ctx.connections) {
          if (!viewer._closed && viewer.mobile?.client === viewer && watched(viewer.mobile, mob)) {
            target = viewer.mobile;
            break;
          }
        }
      }
      state.targetSerial = target?.serial ?? 0;
      if (target) return ai.behaviors.get('aggressive')?.tick(tick, mob, state);
      if (tick.now < state.nextStepAt || (mob.x === door.x && mob.y === door.y)) return;
      const x = mob.x + Math.sign(door.x - mob.x),
        y = mob.y + Math.sign(door.y - mob.y);
      if (resolveStep(mob.map, mob.x, mob.y, mob.z, x, y) !== door.z) return;
      state.nextStepAt = tick.now + 600;
      ctx.game.mobile.move(mob, point(x, y));
      tick.broadcastMove(mob);
    },
  });
  const state = ai.behaviors.get('aggressive').initState();
  ai.attach(guard, behavior, { ...state, kind: guard.kind, home: door });
  guard.aiBehavior = behavior;
}

function dungeon() {
  const pieces = [];
  const wall = (x, y, itemId, solid = true) => pieces.push({ ...point(x, y), itemId, solid });
  for (let x = 1383; x <= 1389; x++) {
    wall(x, 1617, 0x241);
    // Keep an open arch in the south wall. The east wall has a side entry.
    if (x !== 1386) wall(x, 1623, 0x241);
  }
  for (let y = 1618; y <= 1622; y++) {
    wall(1383, y, 0x242);
    if (y !== 1619) wall(1389, y, 0x242);
  }
  wall(1386, 1623, 0x245, false);
  wall(1389, 1619, 0x246, false);
  wall(1384, 1618, 0x1224, false);
  wall(1388, 1618, 0x1225, false);
  return pieces;
}

// Preserve the normal vendor speech and healer ticks. Only the vendor's
// optional wander timer is suppressed, including after AI reattachment.
function station(ctx, serial, home, kind, expectedName) {
  const npc = serial
    ? ctx.world.mobiles.get(serial)
    : [...ctx.world.mobiles.values()].find(
        (m) => !m.isPlayer && m.vendorKind === kind && m.name === expectedName && inside(m),
      );
  if (!npc || npc.isPlayer || npc.vendorKind !== kind) return;
  Object.assign(npc, { homeX: home.x, homeY: home.y, homeZ: home.z, homeRange: 0 });
  if (npc.x !== home.x || npc.y !== home.y || npc.map !== home.map || npc.z !== home.z)
    ctx.game.mobile.move(npc, home);
  const ai = ctx.ai?.bindings.get(npc.serial);
  if (ai?.state) {
    ai.state.home = { ...home };
    if (ai.behavior === 'vendor') ai.state.nextStepAt = Infinity;
  }
  return npc.serial;
}

function createWatch(ctx) {
  const { world } = ctx;
  const pieces = dungeon();
  const chestSite = point(1386, 1621);
  const elian = point(1417, 1625, 20);
  if (!ctx.spawnFactory || !ctx.monsters?.get('skeleton') || !ctx.ai?.behaviors.has('aggressive'))
    throw Error('Britain needs the standard NPC and monster scripts.');
  for (const p of [...pieces, gate, chestSite, elian, ida, healer, door, bridgeStart]) {
    if (ctx.houses.houseAt(p.x, p.y, p.map)) throw Error('A house occupies the Britain watch site.');
    for (const id of world.sectors.itemSerialsAt(p.map, p.x, p.y)) {
      const item = world.items.get(id);
      if (item && !item.parent && item.x === p.x && item.y === p.y && Math.abs(item.z - p.z) < 15)
        throw Error('An object occupies the Britain watch site.');
    }
  }
  const cast = [];
  function spawn(kind, site, name, vendor = false) {
    const mob = ctx.spawnFactory(world, kind, { ...site, name, ...(vendor ? { spawnAs: 'vendor' } : {}) });
    if (!mob?.serial || mob.isPlayer) throw Error('Britain needs the ' + kind + ' script.');
    cast.push(mob);
    return mob;
  }
  let merchant, medic, guard;
  try {
    merchant = spawn('provisioner', ida, 'Ida', true);
    medic = spawn('healer', healer, 'Hale', true);
    guard = spawn('skeleton', door, 'The Drowned Keeper');
  } catch (error) {
    // A missing service must not leave a second merchant on every retry.
    for (const npc of cast) {
      ctx.ai.detach(npc);
      ctx.scriptRuntime?.api?.vendors?.unregister?.(npc.serial);
      world.destroyMobile(npc.serial);
    }
    throw error;
  }
  Object.assign(guard, { homeRange: 3, homeZ: 30, tameable: false });
  const keeper = world.createMobile({
    ...elian,
    name: 'Elian the Lamplighter',
    body: 400,
    hue: 0x83ea,
    direction: 3,
    kind: 'britain-lamplighter',
    notoriety: 7,
    invulnerable: true,
  });
  for (const [layer, itemId, hue] of [
    [3, 0x170b, 0x21c],
    [4, 0x1539, 0x3ba],
    [5, 0x1517, 0x47e],
    [6, 0x171b, 0x482],
    [17, 0x1fa1, 0x489],
  ]) {
    world.createItem({ parent: keeper.serial, itemId, layer, hue, movable: false });
  }
  const place = (data) => world.createItem({ ...data, movable: false, _noDecay: true });
  for (const piece of pieces) place(piece);
  const box = place({ ...chestSite, itemId: 0xe42, hue: 2213, name: "The Keeper's Chest" });
  return place({
    ...gate,
    itemId: 0xb21,
    name: 'The Unlit Lantern',
    light: 0,
    data: {
      britainWatch: {
        keeper: keeper.serial,
        chest: box.serial,
        guard: guard.serial,
        merchant: merchant.serial,
        medic: medic.serial,
      },
    },
  });
}

export function installBritain(ctx, restoreOnly = false) {
  if (process.env.UO_LAB_CHILD !== '1' || ctx.laboratory?.layout !== 'town') return null;
  if (ctx.laboratory.britain) return ctx.laboratory.britain;
  const { world } = ctx;
  let lamp;
  for (const serial of world.sectors.itemSerialsAt(gate.map, gate.x, gate.y)) {
    const item = world.items.get(serial);
    if (item?.data?.britainWatch) lamp = item;
  }
  if (!lamp && restoreOnly) return null;
  const fresh = !lamp;
  lamp ??= createWatch(ctx);
  const ids = lamp.data.britainWatch;
  const chest = world.items.get(ids.chest);
  const finn = world.mobiles.get(ids.keeper);
  if (!chest || !finn || finn.isPlayer || finn.kind !== 'britain-lamplighter') return null;
  ids.merchant = station(ctx, ids.merchant, ida, 'provisioner', 'Ida');
  ids.medic = station(ctx, ids.medic, healer, 'healer', 'Hale');
  keepWatch(ctx, world.mobiles.get(ids.guard));
  const route = createLanternQuest(
    ctx,
    { lamp, chest, finn },
    {
      key: 'britainWatch',
      direct: true,
      dialogue,
      reward,
      lit: name,
      inbound,
      outbound,
      find: { definitionId: 'gm-land-gate-lens', itemId: 0xe2d, name: 'Bridge Lantern Lens' },
      healer: 'Hale the healer waits east across the bridge at 1420, 1627.',
      approach: 'Stand near Elian on the east bank of the castle bridge.',
      voice: 'See the light in the water? The bridge is safe again.',
      canSearch(m) {
        if (!watched(m, world.mobiles.get(ids.guard))) return true;
        m.client.sendSystemMessage('The keeper sees you. Defeat him or slip in from the north side.');
        return false;
      },
      accept(m) {
        // Ordinary currency, issued once and spendable at the regular shop.
        const pack = [...childrenOf(world, m.serial)].find((it) => it.layer === 21);
        if (!pack || [...childrenOf(world, pack.serial)].length >= 125) {
          m.client.sendSystemMessage('Make room in your backpack for the travel money.');
          return false;
        }
        return !!ctx.game.mobile.giveItem(m, { itemId: 0xeed, amount: 30 }, { randomGrid: true });
      },
    },
  );
  if (fresh) ctx.dayNight.setConditions({ hour: 23, weather: WeatherKind.Rain, intensity: 48 });
  ctx.laboratory.britain = { ...route, inside };
  return ctx.laboratory.britain;
}
