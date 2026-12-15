// The Ember Vault exists only in the child shard. World props, movement,
// death, loot and item use take the usual UO paths. The atlas at the door
// owns the small durable run record, including the serials of its cast.
import { randomInt, randomUUID } from 'node:crypto';
import { EffectKind, huedEffect, playSound, removeEntity, worldItemSA } from '@uo/protocol';
import { hasAccess } from '../net/commands.js';
import { registerItemScript } from '../world/item-scripts.js';
import { childrenOf } from '../world/items.js';
import { center } from './green-acres.js';

const SCRIPT = 'gm-land-ember-vault';
const START_X = center.x + 99,
  START_Y = center.y + 98;
const PITCH = 7,
  WIDTH = 3 * PITCH,
  HEIGHT = 2 * PITCH;
const RUNES = ['Dawn', 'Dusk'];
const GOLD = 2213,
  VIOLET = 16;
const worlds = new WeakMap();
const pos = (x, y) => ({ x: START_X + x, y: START_Y + y, z: 0, map: 1 });
const xOf = (n) => (n % 3) * PITCH;
const yOf = (n) => Math.floor(n / 3) * PITCH;
const roomPoint = (room, x, y) => pos(xOf(room) + x, yOf(room) + y);
const inside = (m) =>
  m.map === 1 && m.x >= START_X && m.x <= START_X + WIDTH && m.y >= START_Y && m.y <= START_Y + HEIGHT;
const distance = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
const key = (x, y) => x * 32 + y;
const isPlayer = (m) => !!m && (m.isPlayer || m.client || m.accountName);
const isFreeMonster = (m) => m && !isPlayer(m) && !m.controlMaster && !m.controlled && !m.summonedBy;
const isLive = (m) => !!m?.client && m.client.mobile === m && !m.client._closed;
const tell = (mob, message) => mob?.client?.sendSystemMessage?.(message);
const isSeed = (n) => Number.isSafeInteger(n) && n >= 0 && n <= 0xffffffff;

function makePlan(seed) {
  // Seed the topology separately from combat rolls and native loot.
  let s = seed >>> 0;
  const pick = (count) => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), s | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return Math.floor((((t ^ (t >>> 14)) >>> 0) / 4294967296) * count);
  };
  const entry = [0, 2, 3, 5][pick(4)];
  // Random spanning tree over a 3×2 room grid. The last room is a leaf,
  // so both switches always remain reachable before opening its seal.
  const visited = [entry],
    links = [];
  while (visited.length < 6) {
    const paths = [];
    for (const from of visited) {
      for (let to = 0; to < 6; to++) {
        if (visited.includes(to)) continue;
        if (Math.abs(xOf(to) - xOf(from)) + Math.abs(yOf(to) - yOf(from)) === PITCH) paths.push([from, to]);
      }
    }
    const [from, to] = paths[pick(paths.length)];
    visited.push(to);
    links.push({ from, to, offset: 2 + pick(3) });
  }
  const boss = visited[5];
  const side = visited.slice(1, 5);
  const rooms = Array(6);
  rooms[entry] = 'Threshold';
  rooms[boss] = 'Crown';
  const switches = RUNES.map((name) => {
    const [index] = side.splice(pick(side.length), 1);
    rooms[index] = name;
    return index;
  });
  rooms[side[0]] = 'Ossuary';
  rooms[side[1]] = 'Cinders';
  const holes = new Map();
  for (const edge of links) {
    const { from, to, offset } = edge;
    for (let k = offset; k <= offset + 1; k++) {
      const x = Math.max(xOf(from), xOf(to)) + (xOf(from) === xOf(to) ? k : 0);
      const y = Math.max(yOf(from), yOf(to)) + (yOf(from) === yOf(to) ? k : 0);
      holes.set(key(x, y), to === boss ? 'seal' : 'gap');
    }
  }
  return {
    entry,
    boss,
    switches,
    side,
    links,
    rooms,
    holes,
    monsters: [
      pick(2) ? 'skeleton' : 'zombie',
      pick(2) ? 'ghoul' : 'skeleton',
      'headless',
      'mongbat',
      pick(2) ? 'ogre' : 'ettin',
    ],
  };
}

function decorate(plan, put) {
  for (let y = 0; y <= HEIGHT; y++)
    for (let x = 0; x <= WIDTH; x++) {
      const door = plan.holes.get(key(x, y));
      const vertical = x % PITCH === 0;
      const horizontal = y % PITCH === 0;
      if ((vertical || horizontal) && !door) {
        // High masonry on the back edges and waist-high parapets in front
        // keep smaller characters visible on an unmodified classic client.
        const high = x === 0 || y === 0;
        const art = high
          ? x === 0 && y === 0
            ? 0x5a
            : x === 0
              ? 0x57
              : 0x58
          : vertical && horizontal
            ? 0x61
            : vertical
              ? 0x60
              : 0x5f;
        put(pos(x, y), art, { solid: true, height: high ? 20 : 11 });
        continue;
      }
      const dx = x % PITCH,
        dy = y % PITCH;
      const rim = dx === 1 || dx === 6 || dy === 1 || dy === 6;
      const inner = (dx === 3 || dx === 4) && (dy === 3 || dy === 4);
      const room = Math.floor(y / PITCH) * 3 + Math.floor(x / PITCH);
      const carpet = room === plan.entry ? 0xad1 : room === plan.boss ? ((x + y) % 2 ? 0xac6 : 0xac7) : 0x520;
      put(pos(x, y), door ? 0x51b : rim ? 0x519 : inner ? carpet : 0x51a);
      if (door === 'seal')
        put(
          pos(x, y),
          0x3946,
          { solid: true, height: 16, name: 'Crown seal', hue: VIOLET, light: 1 },
          'seal',
        );
    }
  for (let r = 0; r < 6; r++) {
    const place = (x, y, id, props, role) => put(roomPoint(r, x, y), id, props, role);
    const hue = r === plan.switches[1] || r === plan.boss ? VIOLET : GOLD;
    place(1, 1, 0xe31, { light: 1, solid: true, height: 6 });
    place(6, 1, 0xe31, { light: 1, solid: true, height: 6 });
    if (r === plan.entry || r === plan.boss) {
      place(2, 2, 0xf6c, { light: 1, name: 'Return to Moonwell' }, 'return');
      if (r === plan.entry) {
        place(5, 2, 0xb4a, { name: 'Expedition desk', solid: true, height: 5 }, 'desk');
      } else {
        place(5, 2, 0xe40, { name: 'The Ember Treasury', solid: true, height: 4 }, 'treasure');
        place(1, 6, 0x1226, { name: 'Watcher of ash', solid: true, height: 10 });
        place(6, 6, 0x1226, { name: 'Watcher of ash', solid: true, height: 10 });
      }
    } else if (plan.switches.includes(r)) {
      const n = plan.switches.indexOf(r);
      const role = 'lever' + n,
        name = RUNES[n] + ' lever';
      place(3, 3, 0x1223, { solid: true, height: 9, hue, name }, role);
      place(3, 3, 0x1093, { z: 9, name, hue }, role);
      place(4, 3, n ? 0x1f1d : 0x1f19, { name, hue, light: 1 }, role);
    } else {
      const ash = r === plan.side[1];
      for (const x of [1, 6])
        place(x, 6, ash ? 0x19bb : 0xed4, { solid: true, height: 4, light: ash ? 1 : 0 });
      place(2, 2, ash ? 0x1227 : 0x1224, { solid: true, height: 10 });
    }
  }
}

function showAtlas(ctx, mob, plan, run) {
  const gumps = ctx.scriptRuntime?.api?.gumps;
  if (!gumps) return;
  const layout = ['{ page 0 }{ resizepic 0 0 2620 494 332 }'];
  const texts = [];
  const label = (x, y, title, hue = 1153, width = 450) => {
    layout.push('{ croppedtext ' + [x, y, width, 23, hue, texts.length].join(' ') + ' }');
    texts.push(title);
  };
  label(25, 18, 'The Ember Vault   /   ' + run.seed, 53);
  label(25, 45, 'North at top   ·   The two levers open the Crown seal.', 2419);
  const left = (r) => 26 + (r % 3) * 157,
    top = (r) => 83 + Math.floor(r / 3) * 84;
  for (const { from, to } of plan.links) {
    const x = Math.min(left(from), left(to)),
      y = Math.min(top(from), top(to));
    const horiz = left(from) !== left(to);
    layout.push(
      '{ resizepic ' +
        [x + (horiz ? 100 : 60), y + (horiz ? 19 : 38), 3000, horiz ? 66 : 15, horiz ? 16 : 60].join(' ') +
        ' }',
    );
  }
  plan.rooms.forEach((name, r) => {
    layout.push('{ resizepic ' + left(r) + ' ' + top(r) + ' 5054 126 55 }');
    const n = plan.switches.indexOf(r);
    const state =
      r === plan.entry
        ? 'You are here'
        : r === plan.boss
          ? run.complete
            ? 'Won'
            : run.open
              ? 'Open'
              : 'Sealed'
          : n < 0
            ? 'Patrol'
            : run.levers[n]
              ? 'Lit'
              : 'Lever';
    label(left(r) + 12, top(r) + 5, name, 53, 107);
    label(left(r) + 12, top(r) + 25, state, 1153, 107);
  });
  label(25, 242, 'Defeat both keepers, then use their coloured pedestals.');
  label(25, 268, 'Slay the Warden and open the chest for your own prize.');
  label(25, 294, 'The blue gates return you to Moonwell.', 70);
  gumps.send(
    mob.client,
    {
      definitionId: 'server:gm-land:ember-atlas',
      gumpId: 0x564c5441,
      x: 80,
      y: 55,
      layout: layout.join(' '),
      texts,
    },
    () => {},
  );
}

// A single registry entry serves the child shard and isolated World tests.
// Superseded worlds can be collected even after a checkpoint load.
export function createVault(ctx) {
  const { world } = ctx;
  if (process.env.UO_LAB_CHILD !== '1') throw Error('The Ember Vault is only available in GM Land.');
  const old = worlds.get(world);
  if (old) return old.api;
  const roots = [...world.items.values()].filter(
    (i) => i.script === SCRIPT && i.vaultRole === 'atlas' && inside(i),
  );
  if (roots.length > 1) throw Error('More than one Ember Vault was found. Restore a checkpoint.');
  let atlas = roots[0] ?? null;
  let plan = atlas ? makePlan(atlas.vaultRun.seed) : null;
  const owned = (book, item) => item?.vaultId === book?.vaultId && !!book?.vaultId;
  const save = () => world.markEntityProperties?.(atlas, 'item');
  const viewers = () => [...ctx.connections].filter((s) => isLive(s.mobile) && s.mobile.client === s);
  const props = (book) =>
    book.vaultRun.props.map((id) => world.items.get(id)).filter((i) => owned(book, i) && i.parent == null);
  const announce = (text, point, hue = GOLD) => {
    const sound = playSound({ soundId: 0x207, volume: 0xff, ...point });
    const effect = huedEffect({
      kind: EffectKind.FixedXYZ,
      itemId: 0x376a,
      hue,
      fromX: point.x,
      fromY: point.y,
      fromZ: point.z,
      speed: 8,
      duration: 14,
    });
    for (const state of viewers())
      if (inside(state.mobile)) {
        state.sendSystemMessage(text);
        state.send(sound);
        state.send(effect);
      }
  };

  function liveGuard(entry) {
    if (!entry || entry.slain) return null;
    const mob = world.mobiles.get(entry.serial);
    return isFreeMonster(mob) && mob.kind === entry.kind && mob.homeX === entry.x && mob.homeY === entry.y
      ? mob
      : null;
  }

  function spawn(run, room, index, layout) {
    const kind = layout.monsters[index];
    const point = roomPoint(room, 4, 4);
    const mob = ctx.spawnFactory(world, kind, point);
    if (!mob?.serial || isPlayer(mob))
      throw Error('Cannot summon the ' + kind + '. Check the monster catalogue.');
    mob.homeX = point.x;
    mob.homeY = point.y;
    mob.homeZ = 0;
    mob.homeRange = 4;
    mob.tameable = false;
    const title = index === 4 ? 'The Ember Warden' : index < 2 ? 'Keeper of ' + RUNES[index] : null;
    if (title) mob.name = title;
    run.guards[index] = { serial: mob.serial, kind: mob.kind, x: point.x, y: point.y, slain: false };
    world.markEntityProperties?.(mob, 'mobile');
    return mob;
  }

  function slain({ victim, corpse }) {
    if (!atlas || !victim || !isFreeMonster(victim)) return;
    const run = atlas.vaultRun;
    const n = run.guards.findIndex((g) => g.serial === victim.serial && g.kind === victim.kind);
    if (n < 0 || run.guards[n].slain) return;
    const guard = run.guards[n];
    guard.slain = true;
    if (corpse?.serial && !corpse.sourceWasPlayer) {
      // Only remove this exact corpse and original contents on reset.
      // Taken loot and later player deposits keep their ordinary lifetime.
      guard.corpse = corpse.serial;
      guard.contents = [...childrenOf(world, corpse.serial)].map((i) => i.serial);
    }
    if (n === 4) run.complete = true;
    save();
    if (n < 2)
      announce(
        'The ' + RUNES[n] + ' keeper falls. Use the ' + RUNES[n] + ' lever.',
        victim,
        n ? VIOLET : GOLD,
      );
    if (n === 4) announce('The Ember Warden falls. Open the golden chest in the Crown chamber.', victim);
  }

  function travel(mob, dest) {
    const moved = ctx.game.mobile.teleport(mob, dest, { state: mob.client, refresh: true });
    if (!moved) throw Error('The gate is unavailable.');
  }

  function checkSite(layout) {
    for (let x = 0; x <= WIDTH; x++)
      for (let y = 0; y <= HEIGHT; y++) {
        const p = pos(x, y);
        const land = ctx.landProvider.landAt(1, p.x, p.y);
        if (
          land?.z !== 0 ||
          ![3, 4, 5, 6].includes(land.tileId) ||
          ctx.landProvider.staticsAt(1, p.x, p.y).length ||
          ctx.houses?.houseAt(p.x, p.y, 1)
        )
          throw Error('The Vault needs clear, level meadow at ' + p.x + ', ' + p.y + '.');
      }
    for (const i of world.items.values()) {
      if (i.parent != null || !inside(i) || owned(atlas, i)) continue;
      if (
        i.solid ||
        i.door ||
        i._multiInstance != null ||
        (i.movable === false && !i.isCorpse && i.itemId !== 0x2006)
      ) {
        throw Error('Move the existing scenery at ' + i.x + ', ' + i.y + ' before building the Vault.');
      }
    }
    for (const kind of layout.monsters) {
      if (!ctx.monsters.get(kind)) throw Error('Missing monster template: ' + kind);
    }
  }

  function removeRun(book) {
    const run = book.vaultRun;
    for (const guard of run.guards) {
      const mob = liveGuard(guard);
      if (mob) {
        ctx.ai?.detach?.(mob.serial);
        world.destroyMobile(mob.serial);
      }
      const corpse = world.items.get(guard.corpse);
      if (!corpse || corpse.sourceWasPlayer || corpse.itemId !== 0x2006 || corpse.parent != null) continue;
      const contents = [...childrenOf(world, corpse.serial)];
      if (
        contents.some((i) => !guard.contents.includes(i.serial) || !childrenOf(world, i.serial).next().done)
      )
        continue;
      for (const child of contents) world.destroyItem(child.serial);
      world.destroyItem(corpse.serial);
    }
    for (const item of props(book)) world.destroyItem(item.serial);
    world.destroyItem(book.serial);
  }

  function clear() {
    if (!atlas) return status();
    for (const state of viewers())
      if (inside(state.mobile)) {
        travel(state.mobile, center);
        state.sendSystemMessage('The vault changes shape. You have returned to Moonwell.');
      }
    removeRun(atlas);
    atlas = null;
    plan = null;
    // Invalidate pending batches for observers near, but outside, the walls.
    for (const state of viewers())
      if (state.mobile.map === 1 && distance(state.mobile, pos(11, 7)) < 42) {
        ctx.handlers.refreshSurroundings(state);
      }
    return status();
  }

  function build(seed) {
    const layout = makePlan(seed);
    checkSite(layout);
    // Construct synchronously and keep the previous run until all new
    // allocations succeed. A bad template must not erase a good dungeon.
    const vaultId = randomUUID();
    const book = world.createItem({
      ...roomPoint(layout.entry, 5, 2),
      z: 5,
      itemId: 0xfbd,
      movable: false,
      name: 'Ember Vault · expedition atlas',
      script: SCRIPT,
      vaultId,
      vaultRole: 'atlas',
      vaultRun: {
        seed,
        props: [],
        guards: [],
        levers: [false, false],
        open: false,
        complete: false,
        entrants: [],
        awarded: [],
      },
    });
    const run = book.vaultRun;
    try {
      decorate(layout, (p, itemId, fields = {}, role) => {
        const item = world.createItem({
          ...p,
          itemId,
          movable: false,
          vaultId,
          ...fields,
          ...(role ? { script: SCRIPT, vaultRole: role } : {}),
        });
        run.props.push(item.serial);
      });
      [...layout.switches, ...layout.side].forEach((room, i) => spawn(run, room, i, layout));
      if (atlas) clear();
    } catch (error) {
      removeRun(book);
      throw error;
    }
    atlas = book;
    plan = layout;
    save();
  }

  function useLever(mob, item, number) {
    const run = atlas.vaultRun;
    if (run.levers[number]) return tell(mob, RUNES[number] + ' is already lit.');
    const guard = run.guards[number];
    if (!guard.slain) {
      if (!liveGuard(guard)) spawn(run, plan.switches[number], number, plan);
      save();
      return tell(mob, 'Defeat the Keeper of ' + RUNES[number] + ' first.');
    }
    const opening = run.levers[1 - number];
    if (opening) spawn(run, plan.boss, 4, plan);
    run.levers[number] = true;
    run.open = opening;
    for (const it of props(atlas)) {
      if (opening && it.vaultRole === 'seal') {
        world.destroyItem(it.serial);
        for (const s of viewers()) if (s._visibleItems?.delete(it.serial)) s.send(removeEntity(it.serial));
      } else if (it.vaultRole === item.vaultRole && it.itemId === 0x1093) {
        it.itemId = it.artId = 0x1095;
        world.markEntityProperties?.(it, 'item');
        const packet = worldItemSA({ ...it, flags: 0 });
        for (const s of viewers()) if (s._visibleItems?.has(it.serial)) s.send(packet);
      }
    }
    save();
    announce(
      opening
        ? 'The Crown seal shatters. Defeat the Ember Warden!'
        : RUNES[number] + ' burns bright. Find the ' + RUNES[1 - number] + ' lever.',
      item,
      number ? VIOLET : GOLD,
    );
  }

  function treasure(mob) {
    const run = atlas.vaultRun;
    if (!run.open) return tell(mob, 'Light both levers first.');
    if (!run.complete) {
      if (!liveGuard(run.guards[4])) {
        spawn(run, plan.boss, 4, plan);
        save();
      }
      return tell(mob, 'Defeat the Ember Warden first.');
    }
    if (run.awarded.includes(mob.serial))
      return tell(mob, 'You already claimed this vault. Use the blue gate to return.');
    if (!run.entrants.includes(mob.serial))
      return tell(mob, 'This expedition has ended. Ask a game master for another vault.');
    const bag = ctx.game.mobile.giveItem(
      mob,
      { itemId: 0xe76, gumpId: 0x3d, hue: VIOLET, name: 'Ember cache · ' + run.seed },
      { notify: false, randomGrid: true },
    );
    if (!bag) return tell(mob, 'Equip a backpack to receive your prize.');
    try {
      for (const [index, [itemId, amount]] of [
        [0xeed, 250 + (run.seed % 251)],
        [0xf13, 3],
        [0xf16, 1],
      ].entries()) {
        world.createItem({
          parent: bag.serial,
          map: mob.map,
          itemId,
          amount,
          stackable: true,
          gridX: 43 + 23 * index,
          gridY: 58,
        });
      }
    } catch (error) {
      for (const i of [...childrenOf(world, bag.serial)]) world.destroyItem(i.serial);
      world.destroyItem(bag.serial);
      throw error;
    }
    run.awarded.push(mob.serial);
    save();
    mob.client.send(ctx.protocol.containerContentUpdate(bag, bag.parent));
    tell(mob, 'An Ember cache is in your backpack. Use the blue gate to return.');
    announce(mob.name + ' claims a share of the treasury.', mob);
  }

  function use(item, mob, walk) {
    if (walk && item.vaultRole !== 'return') return false;
    if (
      !atlas ||
      !owned(atlas, item) ||
      item.parent != null ||
      !inside(item) ||
      !isLive(mob) ||
      world.mobiles.get(mob.serial) !== mob ||
      world.items.get(item.serial) !== item
    )
      return true;
    if (!inside(mob) || distance(mob, item) > 1 || Math.abs(mob.z - item.z) > 10) {
      tell(mob, 'Stand next to it inside the vault.');
      return true;
    }
    try {
      const role = item.vaultRole;
      if (role === 'return') travel(mob, center);
      else if (mob.ghost || mob.dead || !(mob.hp > 0))
        tell(mob, 'Return through a blue gate and seek a healer.');
      else if (role === 'atlas' || role === 'desk') showAtlas(ctx, mob, plan, atlas.vaultRun);
      else if (role === 'seal') tell(mob, 'Light the Dawn and Dusk levers to break this seal.');
      else if (role === 'lever0' || role === 'lever1') useLever(mob, item, role === 'lever0' ? 0 : 1);
      else if (role === 'treasure') treasure(mob);
    } catch (error) {
      tell(mob, error.message);
    }
    return true;
  }

  function enter(mob, seed) {
    if (!isLive(mob) || world.mobiles.get(mob.serial) !== mob || mob.ghost || mob.dead || !(mob.hp > 0)) {
      throw Error('Enter the vault with a living character.');
    }
    if (seed !== undefined) {
      if (!isSeed(seed)) throw Error('Choose an integer seed from 0 to 4294967295.');
      if (!hasAccess(mob.client.account?.accessLevel, 'GM')) {
        throw Error('Only a game master can rebuild the vault.');
      }
    }
    if (!atlas || seed !== undefined) build(seed ?? randomInt(0x100000000));
    const run = atlas.vaultRun;
    const dest = roomPoint(plan.entry, 3, 4);
    travel(mob, dest);
    if (!run.complete && !run.entrants.includes(mob.serial) && run.entrants.length < 128) {
      run.entrants.push(mob.serial);
      save();
    }
    tell(
      mob,
      'Ember Vault ' + run.seed + ' · Open the atlas by the blue gate for a map. [gmland gate to leave.',
    );
    tell(
      mob,
      run.complete
        ? 'The Warden has fallen. Visit the Crown treasury.'
        : run.open
          ? 'The Crown seal is open. Hunt the Warden!'
          : 'Defeat both keepers and use their levers.',
    );
    return status();
  }

  function status() {
    if (!atlas) return { active: false };
    const run = atlas.vaultRun;
    return {
      active: true,
      seed: run.seed,
      rooms: 6,
      entry: roomPoint(plan.entry, 3, 4),
      switches: run.levers.filter(Boolean).length,
      open: run.open,
      complete: run.complete,
      guards: run.guards.filter((g) => !g.slain).length,
      entrants: run.entrants.length,
      claimed: run.awarded.length,
      objects: run.props.length + 1 - (run.open ? 2 : 0),
    };
  }

  const api = { enter, clear, status };
  worlds.set(world, { api, use });
  world.events.on('mobile:killed', slain);
  registerItemScript({
    name: SCRIPT,
    onUse: (w, it, mob) => worlds.get(w)?.use(it, mob, false),
    onWalkOn: (w, it, mob) => worlds.get(w)?.use(it, mob, true),
  });
  return api;
}
