import { nearbyMobiles } from '../world/visibility.js';
import { landProvider } from '../world/land-provider.js';
import { marketBook, reportMarket, townOf } from './living-markets.js';
import { HOUSEHOLDS } from './living-routines.js';
import { showTraveller } from './living-courier.js';
import { dressResident, furnishCourt } from '../lab/ember-yard.js';
import { changed, clean, distance, ground, mark, point, showItem, stand } from './frontier-common.js';

// Surveyed on stock Trammel. The first three pads sit north of the charter
// squares or beyond the Yew road. Never claim land in another custom map.
export const YARDS = [
  { ...point(2792, 738), id: 'vesper', name: 'Reed Wharf' },
  { ...point(1786, 2665), id: 'trinsic', name: 'Copper Court' },
  { ...point(661, 796), id: 'yew', name: 'The Old Oaks' },
];
export const EMBER = { ...point(5832, 1112), id: 'moonwell', name: 'Ember Yard' };
export const entry = point(EMBER.x, EMBER.y + 4);
export const wards = {
  hearth: ['Hearthfire', 'Warm lanterns and a pool of amber light.'],
  rain: ['Raincall', 'A local shower puts out the flames.'],
  bloom: ['Wild garden', 'Wake the flower beds with green magic.'],
  arches: ['Moon arches', 'Raise a silver arcade over the yard.'],
  sanctuary: ['Sanctuary', 'Shield the yard against sparks and damage.'],
};
export function places(world) {
  return (marketBook(world).places ??= { yards: {}, homes: {} });
}
export function localPad(actor, lab) {
  if (actor._boardedBoat) return null;
  return (lab ? [EMBER] : YARDS).find((p) => distance(p, actor) <= 6 && Math.abs(actor.z - p.z) <= 6);
}
export function charter(world, pad) {
  const idx = YARDS.indexOf(pad);
  return idx < 0 ? null : world._livingWorld?.frontier?.towns?.find((t) => t.site === idx);
}
export function canManage(world, pad, actor, now) {
  const t = charter(world, pad);
  return pad === EMBER || (t?.mayor === actor.serial && t.activeUntil > now && t.food > 0);
}
export function chronicle(world, site, text, now) {
  site.history.unshift({ text: clean(text, 116), at: now });
  site.history.length = Math.min(20, site.history.length);
  site.revision++;
  changed(world);
}
const layout = [
  // Fire starts at the forge, then reaches the timber and the opposite wing.
  ['forge', -1, -1, 0xfb1],
  ['timber', -2, -1, 0x1bdd],
  ['beam', -2, -2, 0xa9],
  ['anvil', 0, -2, 0xfaf],
  ['beam', 2, -2, 0xa9],
  ['bench', 2, -1, 0x1207],
  ['lantern', 2, 0, 0xb21],
  ['garden', -2, 1, 0xc8f],
];
const loc = (pad, dx, dy) => point(pad.x + dx, pad.y + dy, pad.z);
function clear(ctx, p) {
  const { world, houses } = ctx;
  if (
    houses?.houseAt?.(p.x, p.y, p.map) ||
    world.multiSpatial?.blockersAt?.(1, p.x, p.y)?.length ||
    (ctx.landProvider ?? landProvider).staticsAt(1, p.x, p.y)?.length ||
    stand(p.x, p.y, p.z)?.z !== p.z
  )
    return false;
  for (const id of world.sectors.itemSerialsAt(1, p.x, p.y))
    if (world.items.get(id)?.parent == null) return false;
  return nearbyMobiles(world, p, null, 0).next().done;
}

function recruit(ctx, yard) {
  if (typeof ctx.spawnFactory !== 'function') return;
  const { world } = ctx;
  for (const [i, profile] of HOUSEHOLDS.entries()) {
    if (world.mobiles.has(yard.crew[i])) continue;
    const start = loc(yard, ...profile.work);
    const npc = ctx.spawnFactory(world, profile.role, {
      ...start,
      spawnAs: 'vendor',
      name: profile.name,
      body: i === 0 ? 400 : 401,
      hue: [0x83ef, 0x83ea, 0x83fa][i],
    });
    if (!npc?.serial || npc.isPlayer || npc.vendorKind !== profile.role) continue;
    npc.name = profile.name;
    dressResident(world, npc, i);
    (npc._artisan ??= {}).home = start;
    yard.crew[i] = npc.serial;
    mark(world, npc);
    showTraveller(world, npc);
    changed(world);
  }
}

// A fixed set of artefacts belongs to this project for its entire life.
// Damage updates their appearance in place. Never mutate a moved, traded,
// replaced or repurposed object, including during a restore.
export function partItem({ world, houses }, part) {
  const it = world.items.get(part.serial);
  if (
    !it ||
    it.parent != null ||
    it.movable !== false ||
    it.itemId !== part.art ||
    it.map !== part.map ||
    it.x !== part.x ||
    it.y !== part.y ||
    it.z !== part.z ||
    it.name !== part.label ||
    it.gumpId ||
    it.script ||
    it.hidden ||
    it.visible === false ||
    it.lockedDown ||
    it.secure ||
    it.multiId != null ||
    world._childrenByParent?.get(it.serial)?.size ||
    houses?.houseAt?.(it.x, it.y, it.map)
  )
    return null;
  return it;
}

export function establish(ctx, pad, actor, now) {
  const { world } = ctx;
  let yard = world._livingWorld?.places?.yards[pad.id];
  const founding = !yard;
  if (!yard) {
    if (!layout.every(([, x, y]) => clear(ctx, loc(pad, x, y))))
      throw Error('A workshop tile is occupied. Clear it first.');
    const parts = layout.map(([kind, dx, dy, art]) => {
      const p = loc(pad, dx, dy);
      const label = pad.name + ' / ' + kind;
      const item = ground(world, p, art, label);
      return { ...p, kind, art, label, serial: item.serial, phase: 'whole' };
    });
    yard = places(world).yards[pad.id] = {
      ...pad,
      parts,
      crew: [],
      health: 100,
      phase: 'whole',
      spell: '',
      radius: 5,
      history: [],
      revision: 0,
      stone: false,
      golden: false,
    };
    chronicle(world, yard, clean(actor.name, 16) + ' opened the workshop.', now);
    if (pad === EMBER) {
      // Only the isolated practice shard gets extra scenery and merchants.
      for (let x = -3; x <= 3; x++)
        for (let y = -3; y <= 3; y++) {
          const p = loc(pad, x, y);
          if (clear(ctx, p))
            ground(
              world,
              p,
              (Math.max(Math.abs(x), Math.abs(y)) === 3 ? 0x515 : 0x4fc) + ((x + y * 3) & 3),
              'Ember Yard paving',
            );
        }
      for (const side of [-1, 1]) {
        for (const [dx, dy, id] of [
          [4, -3, 0xb20],
          [4, 3, 0xb20],
          [5, 1, 0xb2c],
          [5, 2, 0xc4a],
          [6, 1, 0xc8f],
          [6, -4, 0xb2c],
          [5, -5, 0xc90],
          [6, -5, 0xdb],
          [6, 4, 0x1224],
        ]) {
          const p = loc(pad, side * dx, dy);
          if (clear(ctx, p)) ground(world, p, id, 'Ember Yard');
        }
      }
    }
  }
  if (pad === EMBER) {
    recruit(ctx, yard);
    if (founding) furnishCourt(ctx, yard, (p) => clear(ctx, p));
  }
  return yard;
}
function appearance(yard, part, i, ablaze) {
  const ruined = ((100 - yard.health) / 100) * layout.length;
  if (yard.phase === 'burning' && i >= Math.floor(ruined) && i < Math.floor(ruined) + ablaze)
    return ['burning', 0xde3, 0, 1];
  if (i < ruined) {
    if (yard.phase === 'rebuilding') return ['rebuilding', i % 2 ? 0x12c8 : 0x12b1, 0, 0];
    if (yard.health > 0 && i === Math.ceil(ruined) - 1) return ['damaged', 0x3bf, 0x455, 0];
    return ['ruined', i % 2 ? 0xc2d : 0x3b7 + (i % 6), 0x455, 0];
  }
  if (part.kind === 'beam') {
    if (yard.spell === 'arches') return ['whole', part.x < yard.x ? 0x6d : 0x6e, 0x482, 0];
    if (yard.stone) return ['whole', 0xdb, 0, 0];
  }
  if (part.kind === 'garden') {
    if (yard.spell === 'bloom') return ['whole', 0x11ca, 0x59d, 0];
    if (yard.golden) return ['whole', 0xc4a, 0x35, 0];
  }
  if (part.kind === 'lantern' && yard.spell === 'hearth') return ['whole', 0xb20, 0, 1];
  return ['whole', layout[i][3], yard.spell === 'sanctuary' && part.kind === 'beam' ? 0x482 : 0, 0];
}
export function repaint(ctx, yard) {
  for (const [i, part] of yard.parts.entries()) {
    const it = partItem(ctx, part);
    if (!it) continue;
    const [phase, art, hue, light] = appearance(yard, part, i, yard.health > 55 ? 1 : 2);
    part.phase = phase;
    if (it.itemId === art && (it.light ?? 0) === light && it.hue === hue) continue;
    Object.assign(it, { artId: art, itemId: art, hue, light });
    part.art = art;
    ctx.world.markEntityProperties(it, 'item');
    showItem(ctx.world, it);
  }
  changed(ctx.world);
}
export function extinguish(world, yard, who, now) {
  yard.phase = 'damaged';
  yard.next = 0;
  chronicle(world, yard, who + ' put out the fire.', now);
}
export function advanceYard(ctx, yard, now, lab) {
  const { world, dayNight } = ctx;
  let redraw = false;
  if (yard.clockUntil && yard.clockUntil <= now) {
    delete yard.clockUntil;
    delete yard.clock;
    changed(world);
  }
  if (yard.spell && yard.spellUntil <= now) {
    yard.spell = '';
    redraw = true;
    chronicle(world, yard, 'The enchantment faded.', now);
  }
  if (yard.phase === 'burning' && [0, 1].includes(dayNight?.weatherKind) && dayNight.weatherIntensity >= 40) {
    extinguish(world, yard, 'Heavy rain', now);
    redraw = true;
  }
  if (yard.next && yard.next <= now && ['burning', 'rebuilding'].includes(yard.phase)) {
    const fire = yard.phase === 'burning';
    const period = lab ? 4000 : 45_000;
    // Catch up after a pause or world load without replaying missed frames.
    const steps = 1 + Math.floor((now - yard.next) / period);
    const helper =
      !fire &&
      yard.crew.some((id) => {
        const m = world.mobiles.get(id);
        return (
          m &&
          distance(m, yard) <= 3 &&
          m.hp > 0 &&
          !m.dead &&
          ['blacksmith', 'carpenter'].includes(m.vendorKind)
        );
      });
    yard.health = Math.min(100, Math.max(0, yard.health + (fire ? -15 : 10) * steps + (helper ? 5 : 0)));
    yard.next += steps * period;
    if (yard.health === 0 || yard.health === 100) {
      yard.phase = fire ? 'ruined' : 'whole';
      yard.next = 0;
      const text = yard.name + (fire ? ' fell to ash.' : ' reopened after repairs.');
      chronicle(world, yard, text, now);
      reportMarket(world, townOf(yard), text, now);
    }
    redraw = true;
  }
  if (redraw) repaint(ctx, yard);
}
