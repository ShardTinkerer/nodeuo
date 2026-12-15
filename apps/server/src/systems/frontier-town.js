// Fixed survey areas protect player houses, historic towns and the open
// building pad in GM Land. Each market stall owns its three actual tiles.
import { landProvider } from '../world/land-provider.js';
import { nearbyMobiles } from '../world/visibility.js';
import { staminaUpdate } from '@uo/protocol';
import { creditGold } from './economy/market-delivery.js';
import { adjustMarket, reportMarket, townOf } from './living-markets.js';
import { honour, remember } from './living-legends.js';
import {
  action,
  alive,
  beside,
  cancel,
  changed,
  citizen,
  clean,
  distance,
  ground,
  inform,
  ledger,
  link,
  online,
  pay,
  point,
  screen,
  stand,
  where,
} from './frontier-common.js';

const sites = [point(2792, 750), point(1786, 2677), point(655, 783)];
const plains = [point(5789, 1238)];
const projects = [
  ['Sawmill', 'carpenter', 25, -6, -6, 0x1bdd, 0x1034, 'Timber for the district'],
  ['Mine', 'blacksmith', 30, 0, -6, 0x1a82, 0xfaf, 'Iron for the district'],
  ['Market', 'provisioner', 35, 6, -6, 0x993, 0x1ebd, 'Supplies and grain'],
  ['Inn', 'innkeeper', 40, 6, 0, 0xb2c, 0x9a1, 'Hospitality and recovery'],
  ['Bank', 'banker', 55, 6, 6, 0xe40, 0x14ee, 'Banking services'],
  ['Stables', 'stable_master', 40, 0, 6, 0xb41, 0x14e7, 'Animal boarding'],
  ['Port office', 'shipwright', 60, -6, 6, 0x1ead, 0x14f3, 'Shipyard and imports'],
  ['Town hall', 'scribe', 50, -6, 0, 0x1e5e, 0xb20, 'Elections and decrees'],
];
const targets = (env) => (env.lab ? plains : sites);
const towns = (w) => w._livingWorld?.frontier?.towns ?? [];
const interval = (env) => (env.lab ? 30_000 : 3_600_000);
const listed = (w, serial) => towns(w).some((t) => t.members.includes(serial));
const deadTown = (t, now) => !t.food || t.activeUntil <= now;
const renew = (env, t, now) => {
  t.activeUntil = now + (env.lab ? 1_800_000 : 7 * 86_400_000);
};
const name = (w, id) => clean(w.mobiles.get(id)?.name ?? 'Unknown', 16);
const browse = (page, label, args) => link(label, 'settlement', { page, ...args });
function nearest(env, actor) {
  const places = targets(env);
  const p = places.reduce((a, b) => (distance(actor, b) < distance(actor, a) ? b : a));
  const id = places.indexOf(p);
  return { p, id, t: towns(env.world).find((t) => t.site === id) };
}
function local(actor, p) {
  return distance(actor, p) <= 10 && Math.abs(actor.z - p.z) <= 6 && !actor._boardedBoat;
}
function invitees(w, t, actor, now) {
  return [...nearbyMobiles(w, actor, actor, 4)]
    .filter(
      (m) =>
        online(w, m) && alive(m) && beside(actor, m) && !listed(w, m.serial) && !(t.invites[m.serial] > now),
    )
    .slice(0, 6);
}
function leaders(w, t) {
  return t.members
    .filter((id) => w.mobiles.get(id)?.isPlayer)
    .map((id) => ({ id, votes: t.members.filter((v) => t.votes[v] === id).length }))
    .sort((a, b) => b.votes - a.votes);
}
function election(w, t) {
  const scores = leaders(w, t);
  if (scores[0]?.votes > t.members.length / 2) t.mayor = scores[0].id;
}
function people(w, t, actor, req, now) {
  if (req.page === 'invite') {
    const list = invitees(w, t, actor, now);
    return screen(
      'Offer citizenship',
      t.name,
      [
        list.length ? 'Select a player standing next to you.' : 'No eligible neighbours within four tiles.',
        'An invitation lasts five minutes. They can accept',
        'or decline in [settlement near the charter.',
      ],
      [
        ...list.map((m) => action('Invite ' + name(w, m.serial), 'invite', { id: t.id, target: m.serial })),
        cancel('settlement'),
      ],
    );
  }
  const vote = !!t.built[7],
    index = req.index ?? 0;
  const list = leaders(w, t).slice(index * 5, index * 5 + 5);
  const buttons = vote
    ? list.map((m) => action('Vote ' + name(w, m.id), 'vote', { id: t.id, target: m.id }))
    : [];
  if (t.members.length > 5)
    buttons.push(browse('council', index ? 'Previous' : 'More', { index: 1 - index }));
  buttons.push(browse('leave', 'Leave town'), cancel('settlement'));
  return screen(
    'Council of ' + t.name,
    vote ? 'An absolute majority elects the mayor.' : 'Build the town hall to open elections.',
    list.map(
      (m) =>
        name(w, m.id) +
        (m.id === t.mayor ? '    /    mayor' : '') +
        (vote ? '    /    ' + m.votes + ' votes' : ''),
    ),
    buttons,
  );
}
function blueprints(w, t, req) {
  const index = req.index ?? 0;
  const entries = projects.map((p, i) => ({ p, i })).slice(4 * index, 4 * index + 4);
  const buttons = entries
    .filter((row) => !t.built[row.i])
    .map(({ p, i }) => action('Build ' + p[0] + ' ' + p[2] + ' gp', 'build', { id: t.id, i }));
  return screen(
    'Public works',
    t.name + '   /   ' + Object.keys(t.built).length + ' of 8 services',
    entries.map(
      ({ p, i }) => p[0] + '   ·   ' + (t.built[i] ? where(t.built[i]) : p[2] + ' gp') + '   ·   ' + p[7],
    ),
    [
      ...buttons,
      browse('plans', index ? 'Workshops' : 'Civic services', { index: 1 - index }),
      cancel('settlement'),
    ],
  );
}
export function settlementView(env, actor, req, now) {
  const { world: w } = env,
    { p, id, t } = nearest(env, actor);
  if (!local(actor, p))
    return screen(
      'Survey office',
      'In Trammel, stand within 10 tiles of a charter site.',
      [
        ...targets(env).map(
          (pos, i) =>
            townOf(pos) +
            '    /    ' +
            where(pos) +
            '    /    ' +
            (towns(w).find((v) => v.site === i)?.name ?? 'Open'),
        ),
        env.lab ? 'Use [gmland plains. Walk south 20 tiles.' : 'Surveyed land protects existing homes.',
        'New charter    /    75 gp    /    up to ten members.',
      ],
      [link('Check position', 'settlement')],
    );
  if (!t)
    return screen(
      'A new beginning',
      townOf(p) + '    /    ' + where(p),
      [
        'Found a charter for 75 gold from your backpack.',
        'A town grows through eight public works.',
        'Keep the granary stocked to maintain production.',
        'Invite neighbours, then elect a mayor at the hall.',
        'Enter a town name of 3 to 22 letters.',
      ],
      [action('Found for 75 gp', 'charter', { site: id })],
      'Town name',
    );
  const member = t.members.includes(actor.serial),
    mayor = t.mayor === actor.serial;
  const grant = (label, op, args = {}) => action(label, op, { id: t.id, ...args });
  const options = [];
  if (member) {
    if (req.page === 'council' || req.page === 'invite') return people(w, t, actor, req, now);
    if (req.page === 'plans') return blueprints(w, t, req);
    if (req.page === 'leave')
      return screen(
        'Leave ' + t.name + '?',
        'Public works stay with the town.',
        [
          'If the mayor leaves, a successor takes office.',
          'A vacant charter can be reclaimed by another settler.',
        ],
        [grant('Leave now', 'leave'), cancel('settlement')],
      );
    options.push(
      browse('plans', 'Public works'),
      browse('council', 'Council'),
      grant('Stock up   /   10 gp', 'food'),
    );
    if (mayor) {
      options.push(browse('invite', 'Invite neighbours'));
      if (t.built[7])
        options.push(
          grant('Prioritise iron', 'policy', { good: 0 }),
          grant('Prioritise logs', 'policy', { good: 1 }),
        );
    }
    if (t.built[3]) options.push(grant('Rest at inn   /   2 gp', 'rest'));
  } else if (!t.members.length || t.activeUntil <= now) options.push(grant('Reclaim   /   40 gp', 'reclaim'));
  else if (t.invites[actor.serial] > now) options.push(grant('Join', 'accept'), grant('Decline', 'decline'));
  else options.push(grant('Request invitation', 'request'));
  options.push(link('Refresh', 'settlement'));
  return screen(
    t.name,
    townOf(p) + '   ·   ' + where(p) + '   ·   ' + (deadTown(t, now) ? 'Dormant' : 'Active'),
    [
      'Mayor    ' +
        (t.mayor ? name(w, t.mayor) : 'Vacant') +
        '    /    ' +
        t.members.length +
        ' of 10 citizens',
      'Granary   ' + t.food + ' / 24    ·    ' + Object.keys(t.built).length + ' of 8 services',
      'Use one ration per ' + (env.lab ? '30 seconds' : 'hour') + '. Restock adds 6.',
      'Priority    ' + (t.good === 0 ? 'Iron' : 'Timber') + '   /   ' + t.shipped + ' units supplied',
      'Local traders offer their usual services in person.',
      t.built[6] ? 'Port imports mandrake for the district.' : 'Port office opens a new import route.',
      'Last charter renewal valid until ' +
        new Date(t.activeUntil).toISOString().slice(0, 16).replace('T', ' ') +
        ' UTC',
    ],
    options,
  );
}
function clear(env, p) {
  const { x, y } = p,
    w = env.world;
  if (
    env.houses?.houseAt(x, y, 1) ||
    landProvider.staticsAt(1, x, y)?.length ||
    w.multiSpatial?.blockersAt?.(1, x, y)?.length
  )
    return false;
  for (const id of w.sectors.itemSerialsAt(1, x, y)) if (w.items.get(id)?.parent == null) return false;
  return nearbyMobiles(w, p, null, 0).next().done;
}
// Search only inside the assigned stall. Furniture never replaces a house,
// another market stall, a dropped item or a standing character.
function survey(env, p, dx, dy) {
  for (const i of [0, 1, -1, 2, -2])
    for (const j of [0, 1, -1]) {
      const cells = [0, -1, 1].map((n) => stand(p.x + dx + j + n, p.y + dy + i, p.z));
      if (cells.every((v) => v && clear(env, v))) return cells;
    }
  return null;
}
// Borrow Moonwell's paving palette. Stay inside the surveyed square so that
// extending a boulevard never occupies a future workshop or housing plot.
function decorate(env, p, t, center, index) {
  const w = env.world;
  const plaza = index === -1;
  const spots = [];
  if (plaza) {
    for (let i = -3; i <= 3; i++)
      for (let j = -3; j <= 3; j++) {
        const r = Math.abs(i) + Math.abs(j);
        if (r <= 4) spots.push([i, j, r === 4 ? 0x515 : i === j || i === -j ? 0x500 : 0x4fc]);
      }
  } else {
    const dx = Math.sign(center.x - p.x),
      dy = Math.sign(center.y - p.y);
    for (let n = 1; n < 5; n++)
      spots.push([center.x - p.x - dx * n, center.y - p.y - dy * n, n % 3 === 0 ? 0x500 : 0x4fc]);
    for (let i = -1; i <= 1; i++) spots.push([center.x - p.x + i, center.y - p.y + 1, 0x515]);
  }
  for (const [x, y, base] of spots) {
    const tile = stand(p.x + x, p.y + y, p.z);
    if (!tile || !clear(env, tile)) continue;
    ground(w, tile, base + ((x * 17 + y * 29 + x * y) & 3), t.name + ' paving');
  }
  if (plaza) {
    for (const side of [-1, 1]) {
      const spot = stand(p.x + side * 3, p.y + 3, p.z);
      if (!spot || !clear(env, spot)) continue;
      ground(w, spot, 0xdb, t.name + ' standard');
      ground(w, { ...spot, z: spot.z + 9 }, 0x1591, t.name + ' colours', 0x489);
    }
  }
}
function build(env, t, actor, p, i, now) {
  const { world: w, ctx } = env;
  if (!projects[i] || t.built[i]) return 'Check the latest building list.';
  const [title, role, cost, x, y, left, right] = projects[i];
  const cells = survey(env, p, x, y);
  if (!cells) return 'That stall is blocked. Clear the surveyed area.';
  if (!ctx?.spawnFactory) return 'The guilds are not available.';
  if (!pay(w, actor, cost)) return 'You need ' + cost + ' gp.';
  const [center, a, b] = cells;
  let npc;
  try {
    npc = ctx.spawnFactory(w, role, { ...center, spawnAs: 'vendor' });
  } catch {
    /* a missing local vendor script must not strand the fee */
  }
  if (!npc) {
    if (!creditGold(w, actor, cost)) {
      const profile = citizen(actor);
      profile.funds = (profile.funds ?? 0) + cost;
      w.markEntityProperties?.(actor, 'mobile');
      return 'No worker available. Claim your fee in [caravan.';
    }
    return 'No worker available. Your fee was returned.';
  }
  const objects = [ground(w, a, left, t.name + ' - ' + title), ground(w, b, right, t.name + ' - ' + title)];
  t.built[i] = { ...center, npc: npc.serial, objects: objects.map((item) => item.serial) };
  renew(env, t, now);
  decorate(env, p, t, center, i);
  reportMarket(w, townOf(p), title + ' opened in ' + t.name + '.', now);
  remember(w, actor, 'Built the ' + title + ' in ' + t.name + '.', now);
  return title + ' is open at ' + where(center) + '.';
}
export function settlementAct(env, actor, req, now, input) {
  const { world: w } = env,
    { p, id, t } = nearest(env, actor);
  if (!local(actor, p)) return 'Return to the charter site.';
  const serial = actor.serial,
    town = townOf(p);
  if (req.op === 'charter') {
    if (t || id !== req.site || listed(w, serial)) return 'Check your membership and site.';
    const title = clean(input, 22);
    if (
      !/^[\p{L}][\p{L} '-]{1,20}[\p{L}]$/u.test(title) ||
      towns(w).some((v) => v.name.toLowerCase() === title.toLowerCase())
    )
      return 'Choose a unique town name with 3 to 22 letters.';
    const cells = survey(env, p, 0, 0);
    if (!cells) return 'Clear the central square first.';
    if (!pay(w, actor, 75)) return 'You need 75 gp in your backpack.';
    const f = ledger(w);
    const charter = {
      site: id,
      id: f.next++,
      name: title,
      mayor: serial,
      members: [serial],
      invites: {},
      votes: {},
      good: 1,
      food: 12,
      built: {},
      next: now + interval(env),
      shipped: 0,
    };
    renew(env, charter, now);
    (f.towns ??= []).push(charter);
    ground(w, cells[1], 0xb20, title + ' - town lantern');
    ground(w, cells[2], 0x1e5e, title + ' - charter');
    decorate(env, p, charter, p, -1);
    reportMarket(w, town, clean(actor.name) + ' founded ' + title + '.', now);
    honour(w, actor, 'Charter founder', now);
    return 'Welcome to ' + title + '. Begin with public works.';
  }
  if (!t || t.id !== req.id) return 'The local charter has changed.';
  const member = t.members.includes(serial),
    mayor = t.mayor === serial;
  if (req.op === 'reclaim' && !member && (!t.members.length || t.activeUntil <= now) && !listed(w, serial)) {
    if (!pay(w, actor, 40)) return 'You need 40 gp.';
    Object.assign(t, {
      members: [serial],
      mayor: serial,
      votes: {},
      invites: {},
      food: 12,
      next: now + interval(env),
      id: ledger(w).next++,
    });
    renew(env, t, now);
    reportMarket(w, town, t.name + ' has a new charter.', now);
    return 'Charter restored.';
  }
  if (req.op === 'request' && !member && !listed(w, serial) && !(t.nextRequest > now)) {
    inform(
      w.mobiles.get(t.mayor),
      clean(actor.name) + ' requests citizenship in ' + t.name + '. Meet at the charter.',
    );
    t.nextRequest = now + 60_000;
    changed(w);
    return 'Request registered. The mayor can invite you in person.';
  }
  if (!member && t.invites[serial] > now) {
    if (req.op === 'decline') {
      delete t.invites[serial];
      changed(w);
      return 'Invitation declined.';
    }
    if (req.op === 'accept' && t.members.length < 10 && !listed(w, serial)) {
      delete t.invites[serial];
      t.members.push(serial);
      changed(w);
      remember(w, actor, 'Joined ' + t.name + '.', now);
      return 'Welcome to ' + t.name + '.';
    }
  }
  if (!member) return 'A current invitation or membership is required.';
  if (req.op === 'invite' && mayor) {
    for (const [key, until] of Object.entries(t.invites)) if (until <= now) delete t.invites[key];
    if (Object.keys(t.invites).length + t.members.length >= 10) return 'No open seats.';
    const next = invitees(w, t, actor, now).find((m) => m.serial === req.target);
    if (!next) return 'Stand next to your prospective neighbour.';
    t.invites[next.serial] = now + 300_000;
    inform(next, 'Invited to ' + t.name + '. Open [settlement here within five minutes.');
    changed(w);
    return 'Invitation sent.';
  }
  if (req.op === 'leave') {
    t.members = t.members.filter((v) => v !== serial);
    delete t.votes[serial];
    for (const key of Object.keys(t.votes)) if (t.votes[key] === serial) delete t.votes[key];
    if (mayor) {
      t.mayor = leaders(w, t)[0]?.id ?? 0;
      t.invites = {};
    }
    if (!t.members.length) t.activeUntil = now;
    changed(w);
    return 'Citizenship ended.';
  }
  if (req.op === 'food') {
    if (t.food > 18 && t.activeUntil > now) return 'There is enough food for now.';
    if (!pay(w, actor, 10)) return 'You need 10 gp.';
    if (deadTown(t, now)) t.next = now + interval(env);
    t.food = Math.min(24, t.food + 6);
    renew(env, t, now);
    changed(w);
    return 'Stores replenished.';
  }
  if (deadTown(t, now)) return 'Stock up to restart the settlement.';
  if (req.op === 'build') return build(env, t, actor, p, req.i, now);
  if (req.op === 'vote' && t.built[7] && t.members.includes(req.target)) {
    t.votes[serial] = req.target;
    const old = t.mayor;
    election(w, t);
    if (t.mayor !== old) {
      t.invites = {};
      reportMarket(w, town, name(w, t.mayor) + ' was elected mayor of ' + t.name + '.', now);
    }
    changed(w);
    return 'Ballot recorded.';
  }
  if (req.op === 'policy' && t.built[7] && mayor) {
    t.good = req.good;
    changed(w);
    return 'Priority updated. The chosen workshop now produces twice as much.';
  }
  if (req.op === 'rest' && t.built[3] && actor.stam < actor.stamMax) {
    if (!pay(w, actor, 2)) return 'You need 2 gp.';
    actor.stam = Math.min(actor.stamMax, actor.stam + 10);
    w.markEntityProperties?.(actor, 'mobile');
    actor.client.send(staminaUpdate({ serial: actor.serial, current: actor.stam, max: actor.stamMax }));
    return 'The innkeeper brought you a hot meal.';
  }
  return 'Check your position, stamina and council seat.';
}
export function growTowns(env, now) {
  const w = env.world;
  for (const t of towns(w)) {
    if (deadTown(t, now) || t.next > now) continue;
    const elapsed = Math.min(t.food, 1 + Math.floor((now - t.next) / interval(env)));
    t.next += elapsed * interval(env);
    t.food -= elapsed;
    const town = townOf(targets(env)[t.site]);
    for (const [i, good] of [
      [0, 1],
      [1, 0],
      [2, 4],
      [6, 2],
    ]) {
      const post = t.built[i],
        npc = w.mobiles.get(post?.npc);
      if (!post || !alive(npc) || distance(npc, post) > 16 || npc.vendorKind !== projects[i][1]) continue;
      const stock = w._livingWorld.markets[town + ':' + good]?.stock ?? 65;
      const amount = Math.max(0, Math.min(100 - stock, elapsed * (t.good === good ? 2 : 1)));
      if (amount) {
        adjustMarket(w, town, good, amount, now);
        t.shipped += amount;
      }
    }
    if (!t.food) reportMarket(w, town, 'The granary in ' + t.name + ' is empty.', now);
    changed(w);
  }
}
