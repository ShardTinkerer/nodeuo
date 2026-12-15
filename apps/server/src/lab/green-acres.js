import { getTemplate, spawn } from '../world/templates.js';
import { furnishTown, townRevision } from './moonwell-town.js';
import { addGuide } from './field-guide.js';
// Coordinates refer to the unmodified flat meadow on Trammel. The harbour
// is a separate verified patch of sea. Never paint water onto the meadow.
export const center = { x: 5760, y: 1152, z: 0, map: 1 };
export const zones = [
  ['gate', 'Moonwell', 0, 0, 'Return here with [gmland gate'],
  ['academy', 'Academy', -22, -20, 'Spells, reagents and transformations'],
  ['market', 'Market', 22, -20, 'Trade, forging and deliveries'],
  ['arena', 'Arena', -42, 0, 'Group combat and threat'],
  ['build', 'Building plot', 43, 0, 'Open foundations and housing'],
  ['crypt', 'Crypt', -22, 21, 'Death, equipment and resurrection'],
  ['lamps', 'Lantern Row', 22, 21, 'Roofs, shadows and weather'],
  ['stables', 'Stables', -48, -39, 'Taming and pets'],
  ['run', 'Endurance track', 0, -57, 'A 60 tile timed course'],
  ['thieves', 'Thieves guild', -50, 42, 'Locks, hiding and stealth'],
  ['plains', 'Open field', 29, 66, 'Large empty meadow'],
  ['harbor', 'Sea trials', 0, 0, 'Small boat and navigation'],
  ['vault', 'Ember Vault', 110, 105, 'Six rooms, two keepers and the Warden'],
].map(([id, name, dx, dy, hint]) => ({
  id,
  name,
  hint,
  ...center,
  x: center.x + dx,
  y: center.y + dy,
  ...(id === 'harbor' ? { x: 3076, y: 800, z: -2 } : {}),
}));
export const zoneFor = (id) => zones.find((zone) => zone.id === id);
export function prepareTown(ctx, layout, previous) {
  const retry = previous?.revision === townRevision && previous.housingPending;
  if (previous && (layout !== 'town' || (previous.revision >= townRevision && !retry))) return null;
  const initial = previous ?? initializeTown(ctx, layout);
  if (layout !== 'town') return initial;
  const town = furnishTown(ctx, center, zones, initial);
  if (town && !('guide' in town)) {
    town.guide = addGuide(ctx, zoneFor('gate'));
    town.lamplighter = addGuide(ctx, zoneFor('lamps'));
  }
  return town;
}
export function initializeTown(ctx, layout) {
  const { world } = ctx;
  if (layout === 'field') return { created: 0 };
  let created = 0;
  const taken = new Set();
  function put(pos, dx, dy, itemId, name, props = {}) {
    const x = pos.x + dx,
      y = pos.y + dy;
    const k = x + ':' + y + ':' + (props.z ?? 0);
    if (taken.has(k)) return;
    taken.add(k);
    created++;
    return world.createItem({
      itemId,
      x,
      y,
      z: 0,
      map: 1,
      movable: false,
      ...(name ? { name } : {}),
      ...props,
    });
  }
  const lamp = (pos, x, y) => put(pos, x, y, 0xb20, 'Green Acres lantern', { light: 1 });
  const spawn = (kind, pos, x, y, as) =>
    ctx.spawnFactory?.(world, kind, { x: pos.x + x, y: pos.y + y, z: 0, map: 1, spawnAs: as });
  const gate = zoneFor('gate');
  const academy = zoneFor('academy');
  const market = zoneFor('market');
  const arena = zoneFor('arena');
  const crypt = zoneFor('crypt');
  const stables = zoneFor('stables');
  const lamps = zoneFor('lamps');
  const thieves = zoneFor('thieves');
  const track = zoneFor('run');
  for (const p of zones.slice(0, 10)) {
    lamp(p, -5, 4);
    lamp(p, 5, 4);
    put(p, -4, 4, 0xb97, p.name + ' / [gmland ' + p.id);
  }
  if (!spawn('innkeeper', gate, 3, 2, 'vendor')) {
    const keeper = world.createMobile({
      ...center,
      x: center.x + 3,
      y: center.y + 2,
      name: 'Custodian',
      body: 400,
    });
    keeper.kind = 'innkeeper';
  }
  put(gate, 0, -3, 0xf6c, 'Moonwell  /  [gmland');
  for (const s of [-1, 1]) {
    put(gate, s * 2, -4, s === 1 ? 0x1224 : 0x1225, 'Keeper of the well');
    lamp(gate, s * 3, -3);
    put(gate, s * 2, 4, 0x11c8);
    put(gate, s * 3, 5, 0xb2c);
    put(gate, s * 3, 6, 0xc45);
    put(gate, s * 4, 5, 0xc37);
  }
  for (const [x, y] of [
    [-5, -6],
    [-4, -8],
    [-8, -5],
    [-5, 8],
    [-3, 11],
    [9, -4],
    [11, -6],
    [8, 9],
    [10, 7],
  ]) {
    put(gate, x, y, 0xcda);
    put(gate, x, y, 0xcdb, null, { z: 1 });
    put(gate, x + 1, y + 1, 0xcc8);
    put(gate, x, y + 1, 0xc38);
  }
  spawn('provisioner', gate, -5, 2, 'vendor');
  spawn('mage', gate, 5, -4, 'vendor');
  for (const dx of [-3, 3]) {
    put(academy, dx, -2, 0x1224, 'Academy sentinel');
    lamp(academy, dx, 2);
  }
  for (const [i, kind] of ['blacksmith', 'mage', 'provisioner', 'innkeeper', 'banker'].entries()) {
    spawn(kind, market, 3 * i - 6, -1, 'vendor');
  }
  spawn('mage', academy, 1, 1, 'vendor');
  spawn('healer', crypt, 3, 2, 'vendor');
  put(market, -7, 1, 0xfaf);
  put(market, -8, 1, 0xfb1);
  for (const x of [-4, 0, 4]) put(arena, x, -4, 0x1070, 'Sparring dummy', { training: true });
  for (let i = -9; i <= 9; i++) {
    if (Math.abs(i) > 1) for (const d of [-9, 9]) put(arena, i, d, 0xc90);
    if (Math.abs(i) > 1 && Math.abs(i) < 9) for (const d of [-9, 9]) put(arena, d, i, 0xc90);
  }
  for (let i = -3; i <= 3; i++) {
    put(crypt, i * 2, -2, 0xed4 + ((i + 3) % 4));
    if (i !== 0) lamp(lamps, i * 3, 1);
    put(stables, i, -4, 0x821);
    put(stables, i, 4, 0x821);
  }
  for (const [i, kind] of ['horse', 'sheep', 'cow', 'dog'].entries()) {
    spawn(kind, stables, i * 2 - 3, -2);
  }
  for (let i = 0; i < 3; i++) {
    const chest = put(thieves, i * 3 - 3, 1, 0xe40, 'Practice lock ' + (i + 1), { gumpId: 0x42 });
    Object.assign(chest, {
      locked: true,
      lockLevel: 20 + 30 * i,
      requiredSkill: 20 + 30 * i,
      maxLockLevel: 55 + 30 * i,
    });
    world.createItem({ parent: chest.serial, itemId: 0xeed, amount: 10 + i * 20, gridX: 50, gridY: 60 });
  }
  for (let i = 0; i <= 60; i += 5)
    for (const x of [-2, 2]) {
      put(track, i - 30, x, 0x519, 'Distance ' + i);
      if (i % 15 === 0) lamp(track, i - 30, 2 * x);
    }
  for (let i = -1; i <= 1; i++)
    for (let j = -1; j <= 1; j++) {
      put(gate, i, j - 3, 0x51a);
      if (i || j) put(academy, i, j, 0x51a);
    }
  for (let x = -4; x <= 4; x++)
    for (let y = -5; y <= 4; y++) {
      const r = Math.abs(x) + Math.abs(y);
      if (r <= 5) put(gate, x, y, r === 5 ? 0x519 : r < 3 ? 0x51b : 0x51a);
    }
  for (let i = -41; i <= 41; i++) {
    put(gate, i, i <= -6 && i >= -16 ? 6 : 0, 0x51a);
    if (i === -5 || i === -17) for (let y = 1; y <= 6; y++) put(gate, i, y, 0x51a);
  }
  for (let i = -20; i <= 20; i++) for (const x of [-22, 22]) put(gate, x, i, 0x51a);
  for (const x of [-44, -35, -28, -15, -9, 10, 16, 30, 38, 47]) {
    for (const y of [-34, 34]) {
      put(gate, x, y, 0xcca);
      put(gate, x, y, 0xccb, null, { z: 1 });
    }
  }
  return { created, buildings: [] };
}
export function supply(ctx, mob) {
  const { world } = ctx;
  const pack = [...ctx.items.childrenOf(world, mob.serial)].find((it) => it.layer === 21);
  if (!pack) throw Error('Equip a backpack first.');
  const bag = world.createItem({
    parent: pack.serial,
    itemId: 0xe76,
    gumpId: 0x3d,
    gridX: 50,
    gridY: 55,
    name: 'Green Acres field kit',
  });
  const contents = [
    [0xeed, 2000],
    [0xe21, 40],
    [0x14fc, 30],
    [0xf43, 1],
    [0x1eb8, 1],
    [0x1bf2, 50],
    [0xe86, 1],
    [0xe9c, 1],
    [0x1bdd, 50],
    [0x1ebd, 30],
    [0x1766, 20],
    ...[0xf7a, 0xf7b, 0xf84, 0xf85, 0xf86, 0xf88, 0xf8c, 0xf8d].map((id) => [id, 50]),
  ];
  for (const [i, [itemId, amount]] of contents.entries())
    world.createItem({
      itemId,
      amount,
      parent: bag.serial,
      gridX: 38 + (i % 5) * 21,
      gridY: 45 + Math.floor(i / 5) * 17,
    });
  // Photography, teaching and score playback look for real templates at
  // backpack level. An item with the same artwork alone cannot be used.
  const slots = [
    ['blank-scroll', 20],
    ['spell-schema-codex', 1],
    ['lute', 1],
    ['spellbook', 1],
  ];
  const contentsInPack = [...ctx.items.childrenOf(world, pack.serial)];
  for (const [i, [name, amount]] of slots.entries()) {
    if (!getTemplate(name) || (amount === 1 && contentsInPack.some((it) => it.definitionId === name)))
      continue;
    const item = spawn(world, name, {
      x: mob.x,
      y: mob.y,
      z: mob.z,
      map: mob.map,
      parent: pack.serial,
      gridX: 50 + i * 25,
      gridY: 92,
      amount,
    });
    mob.client?.send(ctx.protocol.containerContentUpdate(item, pack.serial));
  }
  return bag;
}
