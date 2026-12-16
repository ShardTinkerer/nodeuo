import { EntityDirty } from '../world/interest-management.js';
import { nearbyClients } from '../world/visibility.js';
import {
  alive,
  beside,
  changed,
  distance,
  ground,
  inform,
  online,
  receive,
  showItem,
  stand,
  where,
} from './frontier-common.js';
import { reportMarket } from './living-markets.js';
import { check } from './tide-trade.js';

export const watchPier = { map: 1, x: 1482, y: 1766, z: -2 };
export const approachStart = { map: 1, x: 1492, y: 1783, z: -5 };
export const approachPath = [{ dx: 0, dy: -9 }];
const posts = [
  [1480, 1764, 'North post'],
  [1480, 1770, 'West head'],
  [1484, 1770, 'East head'],
];
const LIT = 0xb20,
  DARK = 0xb21;
// Nine tiles at up to two seconds per tile, a docking pulse and time to collect pay.
const lastSignal = (t) => t.expires - 30000;

export function createWatch(ctx, t, started) {
  const { world } = ctx;
  const watch = (t.watch = { lights: [], paid: [], complete: false, started });
  for (const [x, y, name] of posts) {
    const p = stand(x, y, watchPier.z, watchPier.map);
    check(
      p && p.z === watchPier.z && !ctx.houses?.houseAt?.(x, y, p.map),
      'The pier at Britain is unavailable.',
    );
    for (const id of world.sectors.itemSerialsAt(p.map, x, y)) {
      const obj = world.items.get(id);
      check(!obj || Math.abs(obj.z - p.z) > 8, 'Clear the ' + name + ' before the watch.');
    }
    const lamp = ground(world, p, DARK, name);
    watch.lights.push({ x, y, z: p.z, name, serial: lamp.serial, lit: false });
  }
}
function lampAt(world, l) {
  const o = world.items.get(l.serial);
  return o &&
    o.parent == null &&
    o.movable === false &&
    o.map === watchPier.map &&
    o.x === l.x &&
    o.y === l.y &&
    o.z === l.z &&
    o.name === l.name &&
    o.itemId === (l.lit ? LIT : DARK)
    ? o
    : null;
}
export function clearWatch(world, t) {
  if (!t.watch) return;
  for (const l of t.watch.lights) {
    const o = lampAt(world, l);
    if (!o) continue;
    showItem(world, o, true);
    world.destroyItem(o.serial);
  }
  delete t.watch;
}
function announce(world, text) {
  for (const m of nearbyClients(world, watchPier, null, 18)) inform(m, text);
}
export function dockWatch(world, now) {
  announce(world, 'The Amber Tern has dropped anchor! Keepers may collect their pay with [watch.');
  reportMarket(world, 'Britain', 'The lantern keepers brought the Amber Tern home through the fog.', now);
}
function active(world, now) {
  const t = world._livingWorld?.tide;
  return t?.kind === 'watch' && t.watch && !t.retiring && now < t.expires ? t : null;
}
export function watchSnapshot(world, actor, range, now) {
  const t = active(world, now);
  if (!t || distance(actor, watchPier) > range + 4 || (!t.watch.complete && now >= lastSignal(t)))
    return null;
  const { lights, complete } = t.watch;
  if (!lights.every((l) => lampAt(world, l))) return null;
  return {
    map: watchPier.map,
    complete,
    lights: lights.map(({ serial, x, y, z, lit }) => ({ serial, x, y, z, lit })),
  };
}
function keeper(w, m) {
  return w.lights.some((l) => l.keeper === m.serial) && !w.paid.includes(m.serial);
}
export function watchMenu(world, m, now = Date.now()) {
  const t = active(world, now);
  const actions = [['refresh', 'Read watch']];
  if (!t)
    return {
      title: 'Britain',
      lines: ['No ship is waiting for a signal.', 'Britain south pier, Trammel  /  1482, 1766'],
      actions,
    };
  const w = t.watch;
  const next = w.lights.findIndex((l) => !l.lit);
  const deadline = w.complete ? t.expires : lastSignal(t);
  const lines = [
    'Britain, Trammel    /    ' +
      (w.complete ? 'Watch ends in ' : 'Signal due in ') +
      Math.max(0, Math.ceil((deadline - now) / 1000)) +
      's',
  ];
  w.lights.forEach((l, i) => {
    const d = distance(m, { ...l, map: watchPier.map });
    lines.push(
      `${i + 1}   ${l.name}    ·    ${where(l)}    /    ${l.lit ? 'Lit' : i === next ? (Number.isFinite(d) ? d + (d === 1 ? ' tile away' : ' tiles away') : 'Next') : 'Waiting'}`,
    );
  });
  if (next >= 0 && now >= deadline) lines.push('Too late to signal. The crew must wait offshore.');
  else if (next >= 0) {
    lines.push('Stand within two tiles and light the next lantern.');
    actions.unshift(['light-' + next, 'Light ' + w.lights[next].name]);
  } else if (!t.arrived) lines.push('Look southeast. The Amber Tern is sailing north.');
  else if (keeper(w, m)) {
    lines.push('The crew is safe. Collect your pay on the pier.');
    actions.unshift(['claim', 'Collect 35 gold']);
  } else
    lines.push(
      w.paid.includes(m.serial) ? 'Paid in full. Thank you, keeper.' : 'The Amber Tern is safely at anchor.',
    );
  return { title: 'The Amber Tern', lines, actions };
}
export function watchAction(world, m, op, now = Date.now()) {
  if (op === 'refresh') return '';
  const t = active(world, now);
  check(t, 'The watch is over.');
  check(
    online(world, m) &&
      alive(m) &&
      !m.hidden &&
      !(m.flags & 0x80) &&
      distance(m, watchPier) <= 8 &&
      Math.abs(m.z - watchPier.z) <= 5,
    'Return to Britain pier alive and visible.',
  );
  const w = t.watch;
  if (op === 'claim') {
    check(t.arrived && keeper(w, m), 'Only unpaid keepers may claim after arrival.');
    check(receive(world, m, 35), 'Make room for 35 gold in your pack.');
    w.paid.push(m.serial);
    changed(world);
    return 'You received 35 gold.';
  }
  check(now < lastSignal(t), 'The crew no longer has time to dock.');
  const i = w.lights.findIndex((l) => !l.lit);
  check(i >= 0 && op === 'light-' + i, 'Check the signal order again.');
  const l = w.lights[i],
    lamp = lampAt(world, l);
  check(lamp && beside(m, lamp, 2), 'Move within two tiles of the ' + l.name + '.');
  lamp.itemId = lamp.artId = LIT;
  lamp.light = 1;
  l.lit = true;
  l.keeper = m.serial;
  w.complete = i === w.lights.length - 1;
  world.markEntityProperties?.(lamp, 'item');
  world.interest?.mark(lamp.serial, EntityDirty.Appearance | EntityDirty.Properties, 'item');
  changed(world);
  showItem(world, lamp);
  if (w.complete) announce(world, 'Three lights through the fog! Look southeast for the Amber Tern.');
  return w.complete
    ? 'Signal complete. Watch the water.'
    : l.name + ' lit. Next up, ' + w.lights[i + 1].name + '.';
}
