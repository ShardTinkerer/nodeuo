import { hasAccess } from '../net/commands.js';
import { zoneFor } from './green-acres.js';
import { isTownPaving } from './moonwell-town.js';
import { findStandingZ } from '../world/movement.js';

// Run the real creature factory and scheduler. No forced target, artificial
// combat stats or special faction. Only the GM's own rehearsal is replaced.
const groups = {
  melee: [['orc', 0]],
  archer: [['ratman-archer', 0]],
  mage: [['orcish-mage', 0]],
  pack: [
    ['wolf', -2],
    ['wolf', 0],
    ['wolf', 2],
  ],
  patrol: [
    ['orc', -2],
    ['orcish-mage', 0],
    ['ratman-archer', 2],
  ],
};
export function createHunt(ctx, controlled, players, move) {
  const { world, ai } = ctx;
  const arena = zoneFor('arena');
  const start = { x: arena.x, y: arena.y + 5, z: 0, map: arena.map };
  function release(list) {
    for (const mob of list) {
      if (mob.isPlayer || mob.client || mob.controlMaster || world.mobiles.get(mob.serial) !== mob) continue;
      for (const state of players()) {
        if (state._visibleMobiles?.delete(mob.serial)) state.send(ctx.protocol.removeEntity(mob.serial));
      }
      ai.detach(mob);
      world.destroyMobile(mob.serial);
      controlled.delete(mob.serial);
    }
  }
  return (state, op) => {
    if (!hasAccess(state.account?.accessLevel, 'GM')) throw Error('GM access required.');
    const actor = state.mobile;
    const tag = 'hunt:' + actor.serial;
    const previous = [];
    for (const serial of controlled) {
      const mob = world.mobiles.get(serial);
      if (!mob) controlled.delete(serial);
      else if (mob.labWave === tag && !mob.isPlayer && !mob.controlMaster && !mob.client) previous.push(mob);
    }
    if (op === 'stop') {
      release(previous);
      return state.sendSystemMessage('Hunt ended. Your surviving opponents have left the arena.');
    }
    if (op === 'read') {
      if (!previous.length) return state.sendSystemMessage('No active hunt. Try [gmland hunt');
      for (const mob of previous) {
        const d = ai.inspect(mob.serial);
        const target = d?.target;
        const goal = target?.serial === actor.serial ? 'you' : target ? 'another target' : 'none';
        state.sendSystemMessage(
          mob.kind +
            ' / ' +
            (d?.behavior ?? 'unbound') +
            ' / ' +
            (d?.status ?? 'idle') +
            ' / ticks ' +
            (d?.tickCount ?? 0) +
            ' / target ' +
            goal +
            (target?.distance != null ? ' (' + target.distance + ' tiles)' : '') +
            ' / HP ' +
            mob.hp +
            ' / mana ' +
            mob.mana +
            (d?.lastError ? ' / script error' : ''),
        );
      }
      return;
    }
    if (!Object.hasOwn(groups, op)) throw Error('Use [gmland hunt for the encounter list.');
    if (actor.ghost || actor.hp <= 0 || actor.hidden || actor.flags & 0x80)
      throw Error('Enter the arena alive and visible.');
    if (controlled.size - previous.length + groups[op].length > 128)
      throw Error('Clear the previous waves first.');
    const spots = groups[op].map(([kind, dx]) => {
      const x = arena.x + dx,
        y = arena.y - 1,
        map = arena.map;
      const z = findStandingZ(map, x, y, 0);
      if (!ctx.monsters.get(kind) || z !== 0 || ctx.houses?.houseAt?.(x, y, map))
        throw Error('The arena is unavailable.');
      for (const serial of world.sectors.itemSerialsAt(map, x, y)) {
        const it = world.items.get(serial);
        if (it && (it.solid || it.door) && !isTownPaving(it.itemId)) throw Error('Clear the arena first.');
      }
      for (const serial of world.sectors.mobileSerialsNear(map, x, y, 1)) {
        const m = world.mobiles.get(serial);
        if (m && m !== actor && m.x === x && m.y === y && !previous.includes(m))
          throw Error('The arena is occupied.');
      }
      return { kind, x, y, z, map };
    });
    const active = [];
    try {
      for (const { kind, ...point } of spots) {
        const mob = ctx.spawnFactory(world, kind, point);
        if (!mob) throw Error('No creature template for ' + kind);
        active.push(mob);
        if (!ai.bindings.has(mob.serial)) throw Error('Missing AI on ' + kind);
        mob.labWave = tag;
        controlled.add(mob.serial);
      }
      if (actor.map !== start.map || actor.x !== start.x || actor.y !== start.y || actor.z !== 0)
        move(actor, start);
    } catch (e) {
      release(active);
      throw e;
    }
    release(previous);
    for (const peer of players()) ctx.handlers.refreshSurroundings(peer);
    state.sendSystemMessage('Hunt / ' + op + ' / [gmland hunt read for AI state, [gmland hunt stop to end.');
  };
}
