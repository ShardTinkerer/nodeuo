// This small reserve has no independent timer per animal. Sectors without
// visitors sleep. Only the listed, unowned animals of this herd are steered.
import { nearbyClients, nearbyMobiles } from '../world/visibility.js';
import { resourceStack } from './living-markets.js';
import { honour, remember } from './living-legends.js';
import {
  action,
  alive,
  approach,
  cancel,
  changed,
  consume,
  distance,
  freeNpc,
  ledger,
  link,
  pay,
  point,
  release,
  screen,
  stand,
  traveller,
  where,
} from './frontier-common.js';

const species = {
  stag: ['Heartwood stag', 0xea],
  hind: ['Heartwood hind', 0xed],
  hare: ['Marsh hare', 0xcd],
  wolf: ['Ashen wolf', 0xe1],
};
const tracks = [
  [-5, -4],
  [4, -5],
  [5, 4],
  [-5, 5],
];
const climate = ['Spring', 'Summer', 'Autumn', 'Winter', 'Desolation'];
const phase = (env) => env.dayNight?.season ?? 1;
const glade = (env) => (env.lab ? point(5699, 1113) : point(2772, 753));
const meadow = (env, h) => {
  const [dx, dy] = tracks[h.patch],
    p = glade(env);
  return point(p.x + dx, p.y + dy, p.z);
};
function local(env, a) {
  const p = glade(env);
  return distance(p, a) <= 16 && Math.abs(p.z - a.z) <= 8 && !a._boardedBoat;
}
function log(h, text) {
  h.news.unshift(text);
  h.news.length = Math.min(6, h.news.length);
}
function wild(w, h) {
  return h.animals.filter((v) => {
    const m = w.mobiles.get(v.id);
    return freeNpc(m) && m.kind === 'frontier-' + v.kind && alive(m);
  });
}
function blocked(env, x, y) {
  const w = env.world;
  if (env.houses?.houseAt(x, y, 1) || w.multiSpatial?.blockersAt?.(1, x, y)?.length) return true;
  for (const id of w.sectors.itemSerialsAt(1, x, y)) {
    const it = w.items.get(id);
    if (it?.solid || (it?.door && !it.door.isOpen)) return true;
  }
  return !nearbyMobiles(w, point(x, y), null, 0).next().done;
}
function spawn(env, h, kind, p) {
  if (h.animals.length >= 10) return false;
  for (const [x, y] of [
    [0, 0],
    [-1, 0],
    [1, 1],
    [0, 1],
    [1, 0],
    [-1, -1],
    [0, -1],
    [1, -1],
    [-1, 1],
  ]) {
    const spot = stand(p.x + x, p.y + y, p.z);
    if (!spot || blocked(env, spot.x, spot.y)) continue;
    const [name, body] = species[kind];
    const m = traveller(env.world, spot, name, kind, body, [], false);
    h.animals.push({ id: m.serial, kind });
    return true;
  }
  return false;
}
export function wildlifeView(env, a, req, now) {
  const { world: w } = env,
    p = glade(env),
    h = w._livingWorld?.frontier?.herd;
  const subtitle =
    climate[phase(env)] + '   /   ' + (env.lab ? 'West pasture' : 'Vesper woods') + '   /   ' + where(p);
  if (!h)
    return screen(
      'Heartwood reserve',
      subtitle,
      [
        'Reach the glade in Trammel and follow the tracks.',
        env.lab ? 'Use [gmland stables. Walk west 13 tiles.' : 'The glade is west of the Vesper charter.',
        'Deer and hares migrate between four pastures.',
        'Wolves hunt. The young need food and shelter.',
        'Bring 5 wheat or gold to support the reserve.',
      ],
      [local(env, a) ? action('Track herd', 'track') : link('Check position', 'wildlife')],
    );
  if (req.page === 'news') return screen('Ranger’s diary', subtitle, h.news, [cancel('wildlife')]);
  const animals = wild(w, h);
  const count = (kind) => animals.filter((v) => v.kind === kind).length;
  const buttons = [link('Refresh', 'wildlife'), link('Ranger’s diary', 'wildlife', { page: 'news' })];
  if (local(env, a)) {
    const wheat = resourceStack(w, a, 4);
    if (wheat) buttons.push(action('Feed   /   5 wheat', 'feed', { stack: wheat.serial }));
    buttons.push(action('Buy fodder   /   8 gp', 'fodder'), action('Guard   /   10 gp', 'guard'));
  }
  return screen(
    'Heartwood reserve',
    subtitle,
    [
      'Deer    ' +
        (count('stag') + count('hind')) +
        '    /    Hares    ' +
        count('hare') +
        '    /    Wolves    ' +
        count('wolf'),
      'Pasture    ' + where(meadow(env, h)) + '    /    Grass    ' + h.food + ' of 100',
      'Births    ' + h.births + '    /    Hunts    ' + h.hunts + '    /    Migrations    ' + h.moves,
      h.safe > now
        ? 'Protected for ' + Math.ceil((h.safe - now) / 1000) + ' s.'
        : 'A guard keeps wolves off the herd for 60 s.',
      'Growth peaks in spring. Cold and storms slow it.',
      'When grass runs low, the herd seeks new pasture.',
      local(env, a) ? 'Your visit keeps the reserve active.' : 'Approach within 16 tiles to tend this herd.',
    ],
    buttons,
  );
}
export function wildlifeAct(env, a, req, now) {
  if (!local(env, a)) return 'Return to the glade.';
  const w = env.world,
    f = ledger(w),
    p = glade(env);
  if (req.op === 'track' && !f.herd) {
    const h = {
      animals: [],
      births: 0,
      hunts: 0,
      moves: 0,
      patch: 0,
      food: 70,
      news: [],
      step: 0,
      next: now + 2000,
    };
    for (const kind of ['stag', 'hind', 'hind', 'hare', 'hare']) spawn(env, h, kind, p);
    if (!h.animals.length) return 'The glade is blocked.';
    spawn(env, h, 'wolf', point(p.x + 6, p.y - 4));
    log(h, 'Fresh tracks lead into Heartwood.');
    f.herd = h;
    changed(w);
    remember(w, a, 'Surveyed the Heartwood reserve.', now);
    return 'Follow the herd. Visit the diary for field notes.';
  }
  const h = f.herd;
  if (!h) return 'Track the herd first.';
  if (req.op === 'guard') {
    if (h.safe > now || !pay(w, a, 10)) return 'Check the ward and your purse.';
    h.safe = now + 60_000;
    log(h, 'A ranger is watching the herd.');
  } else if (req.op === 'feed' || req.op === 'fodder') {
    if (h.food >= 90) return 'The meadow is full.';
    if (req.op === 'feed' ? !consume(w, a, 4, req.stack) : !pay(w, a, 8)) return 'Check your wheat and gold.';
    h.food = Math.min(100, h.food + 30);
    log(h, 'The herd found fresh fodder.');
  } else return 'The herd is already registered.';
  changed(w);
  honour(w, a, 'Warden of Heartwood', now);
  return h.news[0];
}
function graze(env, h, season) {
  const growth = [9, 7, 5, 2, 1][season] + (env.dayNight?.weatherKind === 0 ? 2 : 0);
  const demand =
    h.animals.filter((v) => v.kind !== 'wolf').length + ([1, 3].includes(env.dayNight?.weatherKind) ? 2 : 0);
  h.food = Math.max(0, Math.min(100, h.food + growth - demand));
  if (h.food < 25 || h.step % 20 === 0) {
    h.patch = (h.patch + 1) % 4;
    h.moves++;
    h.food = Math.min(100, h.food + 10);
    log(h, 'The herd moved towards ' + where(meadow(env, h)) + '.');
  }
  const has = (kind) => h.animals.some((v) => v.kind === kind);
  // Migration restores depleted species gradually after hunting or taming.
  const next = Object.keys(species).find((kind) => !has(kind));
  if (next && h.step % 20 === 0) {
    if (spawn(env, h, next, meadow(env, h))) log(h, 'A wandering ' + next + ' joined the reserve.');
    return;
  }
  if (h.food < 48 || season >= 3) return;
  const pair = has('stag') && has('hind');
  const kind =
    pair && h.births % 2 === 0
      ? 'hind'
      : h.animals.filter((v) => v.kind === 'hare').length >= 2
        ? 'hare'
        : pair
          ? 'hind'
          : null;
  if (kind && spawn(env, h, kind, meadow(env, h))) {
    h.births++;
    h.food -= 10;
    log(h, 'A young ' + kind + ' was born near ' + where(meadow(env, h)) + '.');
  }
}
function hunt(env, h, predator, now) {
  const w = env.world,
    wolf = w.mobiles.get(predator.id);
  const prey = h.animals
    .filter((v) => v.kind !== 'wolf' && v.kind !== 'stag')
    .map((v) => w.mobiles.get(v.id))
    .sort((a, b) => distance(wolf, a) - distance(wolf, b))[0];
  if (!prey || h.safe > now || h.step < h.fed || h.animals.length < 5) {
    const p = glade(env);
    approach(w, wolf, point(p.x + 7, p.y + 5), (x, y) => blocked(env, x, y));
    return;
  }
  if (distance(wolf, prey) > 1) {
    approach(w, wolf, prey, (x, y) => blocked(env, x, y));
    return;
  }
  const victim = h.animals.find((v) => v.id === prey.serial);
  release(w, prey, victim.kind);
  if (w.mobiles.has(victim.id)) return;
  h.animals.splice(h.animals.indexOf(victim), 1);
  h.hunts++;
  h.fed = h.step + 15;
  log(h, 'A wolf caught a ' + victim.kind + ' near ' + where(wolf) + '.');
}
export function tendReserve(env, now) {
  const w = env.world,
    h = w._livingWorld?.frontier?.herd;
  if (!h || h.next > now || nearbyClients(w, glade(env), null, 26).next().done) return;
  h.next = now + (env.lab ? 2000 : 5000);
  h.step++;
  h.animals = wild(w, h);
  if (h.step % 5 === 0) graze(env, h, phase(env));
  const target = meadow(env, h);
  for (const [i, v] of h.animals.entries()) {
    if (v.kind === 'wolf') continue;
    const m = w.mobiles.get(v.id);
    const x = target.x + (i % 3) - 1,
      y = target.y + Math.floor(i / 3) - 1;
    approach(w, m, point(x, y), (tx, ty) => blocked(env, tx, ty));
  }
  const wolf = h.animals.find((v) => v.kind === 'wolf');
  if (wolf) hunt(env, h, wolf, now);
  changed(w);
}
