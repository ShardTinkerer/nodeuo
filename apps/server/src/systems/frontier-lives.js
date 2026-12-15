// Personal bonds use the existing workshop, kinship and customer records.
// Dividends are limited to actual sales made after funding, less reserves.
import { nearbyMobiles } from '../world/visibility.js';
import { adjustMarket, marketTrade, reportMarket, resourceStack, townOf } from './living-markets.js';
import { honour, remember } from './living-legends.js';
import {
  action,
  alive,
  beside,
  cancel,
  clean,
  consume,
  freeNpc,
  link,
  mark,
  pay,
  receive,
  screen,
  where,
} from './frontier-common.js';

const origins = [
  ['Minoc', 'My first tools were forged in my aunt’s workshop.', 'Help the next guild apprentice.'],
  ['Vesper', 'We lost the family barge in the spring floods.', 'Establish a trading post.'],
  ['Yew', 'We fed the caravans in the hard winter.', 'Open a granary for the hungry.'],
  ['Trinsic', 'I watched the city gates from the market roof.', 'Restore the old trade route.'],
  ['Moonglow', 'I copied manifests by lantern light.', 'Teach young merchants to read.'],
];
const supplies = ['iron', 'logs', 'mandrake', 'cloth', 'wheat'];
// Only these merchants post actual trading revenue to their workshop.
const needs = (m) => marketTrade(m.vendorKind);
const resident = (a, m) =>
  freeNpc(m) &&
  alive(m) &&
  needs(m) != null &&
  !m.playerVendor &&
  !m.hidden &&
  !(m.flags & 0x80) &&
  townOf(m) &&
  townOf(a) === townOf(m) &&
  beside(a, m);
const story = (m) => origins[(m.serial + needs(m)) % origins.length];
const personal = (m, a) => m._artisan?.bonds?.find((r) => r.id === a.serial);
const history = (m, a) => m._customerHistory?.get?.(a.serial) ?? {};
const offended = (m, a, r) =>
  Math.max(history(m, a).lastCrime ?? 0, history(m, a).lastAssault ?? 0) > (r?.pardon ?? 0);
function trust(m, a, r) {
  if (offended(m, a, r)) return 0;
  const record = history(m, a);
  const goodwill = (record.supplies ?? 0) + (record.buys >= 2 ? 1 : 0);
  return Math.min(5, (r?.trust ?? 0) + Math.min(2, goodwill));
}
const dividends = (m) => {
  const l = m._artisan;
  return Math.max(
    0,
    Math.min(
      40 - (l.contract?.paid ?? 0),
      Math.floor(((l.sold ?? 0) - l.contract.start) / 2) - l.contract.paid,
      (l.coins ?? 0) - 20,
    ),
  );
};
const inspect = (serial, page = 'profile') => ({ serial, page });
const relation = (w, id) => clean(w.mobiles.get(id)?.name ?? 'Unknown', 16);
function portfolio(w, a) {
  const list = a._annals?.frontier?.ventures ?? [];
  return screen(
    'Letters of partnership',
    'A share is half a gold per unit sold, rounded down.',
    list.length
      ? list.map((id) => {
          const m = w.mobiles.get(id);
          return m
            ? clean(m.name, 18) +
                '    /    ' +
                where(m) +
                '    /    ' +
                (m._artisan?.contract?.id === a.serial ? dividends(m) + ' gp' : 'closed')
            : 'Workshop closed.';
        })
      : ['No partnerships yet. Earn trust with a nearby resident.'],
    [cancel('lives')],
  );
}
export function livesView({ world: w, lab }, a, req, now) {
  if (req.page === 'portfolio') return portfolio(w, a);
  const m = w.mobiles.get(req.serial);
  if (!resident(a, m)) {
    const neighbours = [...nearbyMobiles(w, a, a, 4)].filter((m) => resident(a, m));
    const offset = Math.min(req.offset ?? 0, Math.max(0, neighbours.length - 1));
    const list = neighbours.slice(offset, offset + 5);
    const buttons = list.map((m) => link(clean(m.name, 21), 'lives', inspect(m.serial)));
    if (offset) buttons.push(link('Previous', 'lives', { offset: Math.max(0, offset - 5) }));
    if (offset + 5 < neighbours.length) buttons.push(link('Next', 'lives', { offset: offset + 5 }));
    buttons.push(link('My partnerships', 'lives', { page: 'portfolio' }));
    return screen(
      'Lives of the coast',
      'In conversation    /    within four tiles',
      list.length
        ? list.map(
            (m) =>
              clean(m.name, 18) +
              '   ·   ' +
              clean(m.vendorKind) +
              '    /    trust ' +
              trust(m, a, personal(m, a)) +
              ' of 5',
          )
        : [
            'Approach a merchant in town to ask about their life.',
            lab ? 'Try [gmland market.' : 'Find the markets in Vesper, Yew or Trinsic.',
          ],
      buttons,
    );
  }
  const l = m._artisan ?? {},
    r = personal(m, a),
    level = trust(m, a, r);
  const [origin, scene, goal] = story(m);
  const title = clean(m.name, 24) + (l.household ? '   /   ' + clean(l.household) : '');
  const serial = m.serial,
    good = needs(m),
    own = l.contract?.id === a.serial;
  const buttons = [
    link('Memories', 'lives', inspect(serial, 'history')),
    link('Partnership terms', 'lives', inspect(serial, 'terms')),
  ];
  const choice = (label, op, args = {}) => action(label, op, { serial, back: inspect(serial), ...args });
  if (req.page === 'history')
    return screen(
      title,
      'Shared memories    /    newest first',
      [...(r?.notes ?? []), ...(l.memories ?? []).map((v) => clean(v.text, 55))]
        .slice(0, 7)
        .concat(!r?.notes?.length && !l.memories?.length ? ['Our story is just beginning.'] : []),
      [link('Back', 'lives', inspect(serial))],
    );
  if (req.page === 'terms')
    return screen(
      title,
      'Workshop charter    /    ' + (own ? 'our business' : 'one investor per shop'),
      [
        'Reach trust 3 by helping, trading or delivering goods.',
        'Offer 25 gold to fund this resident’s ambition.',
        'The workshop adds five units to the local market.',
        'Each two goods sold afterwards earn you one gold.',
        'Dividends stop at 40 gp. The shop keeps 20 gp.',
        'Collect in person. Crimes freeze your privileges.',
        'A finished contract can be closed by its owner.',
      ],
      [link('Back', 'lives', inspect(serial))],
    );
  if (offended(m, a, r)) buttons.unshift(choice('Make amends   /   15 gp', 'pardon'));
  else {
    if (!r?.heard) buttons.unshift(choice('Hear the story', 'listen'));
    if (level < 5 && !(r?.next > now)) {
      const stack = resourceStack(w, a, good);
      buttons.unshift(choice('Buy a meal   /   5 gp', 'meal'));
      if (stack) buttons.unshift(choice('Deliver 5 ' + supplies[good], 'materials', { stack: stack.serial }));
    }
    if (level >= 3 && !l.contract) buttons.unshift(choice('Invest   /   25 gp', 'invest'));
    if (own && dividends(m)) buttons.unshift(choice('Collect ' + dividends(m) + ' gp', 'collect'));
    if (own && l.contract.paid >= 40) buttons.unshift(choice('Close our charter', 'close'));
  }
  buttons.push(link('Refresh', 'lives', inspect(serial)), cancel('lives'));
  return screen(
    title,
    origin + '    /    ' + m.vendorKind + '   ·   trust ' + level + ' of 5',
    [
      r?.heard ? scene : 'Ask how I came to this town.',
      'Family    ' + relation(w, l.kin) + '    /    Friend    ' + relation(w, l.friend),
      'Ambition    ' + goal,
      'Supplies    ' + supplies[good] + '    /    Donations in stacks of 5.',
      offended(m, a, r)
        ? 'I still remember what you did.'
        : r?.next > now
          ? 'Next favour in ' + Math.ceil((r.next - now) / 1000) + ' s.'
          : 'I could use a hand.',
      own
        ? 'Partner    /    ' + l.contract.paid + ' of 40 gp paid.'
        : l.contract
          ? 'My workshop already has backing.'
          : 'I need a partner I can trust.',
    ],
    buttons,
  );
}
export function livesAct(env, a, req, now) {
  const w = env.world,
    m = w.mobiles.get(req.serial);
  if (!resident(a, m)) return 'Meet that resident in person.';
  const l = (m._artisan ??= {}),
    serial = a.serial;
  const r = personal(m, a) ?? { id: serial, notes: [], trust: 0 };
  const level = trust(m, a, r),
    angry = offended(m, a, r),
    good = needs(m),
    town = townOf(m);
  const profile = ((a._annals ??= {}).frontier ??= {});
  const current = (profile.ventures ?? []).filter(
    (id) => w.mobiles.get(id)?._artisan?.contract?.id === serial,
  );
  let note;
  if (angry) {
    if (req.op !== 'pardon' || !pay(w, a, 15)) return 'An apology and 15 gp are needed.';
    r.pardon = now;
    r.trust = 0;
    note = 'Accepted your apology.';
  } else if (req.op === 'listen' && !r.heard) {
    r.heard = true;
    r.trust++;
    note = 'Told you about my childhood in ' + story(m)[0] + '.';
  } else if (['meal', 'materials'].includes(req.op) && level < 5 && !(r.next > now)) {
    if (req.op === 'meal') {
      if (!pay(w, a, 5)) return 'A meal costs 5 gp.';
      l.hunger = Math.max(0, (l.hunger ?? 25) - 25);
      note = 'You shared a meal with me.';
      r.trust++;
    } else {
      if (!consume(w, a, good, req.stack)) return 'That stack is no longer available.';
      adjustMarket(w, town, good, 5, now);
      r.trust += 2;
      note = 'You brought me five ' + supplies[good] + '.';
    }
    r.next = now + (env.lab ? 5000 : 300_000);
  } else if (req.op === 'invest' && level >= 3 && !l.contract) {
    if (current.length >= 6) return 'You already hold six workshop charters.';
    if (!pay(w, a, 25)) return 'You need 25 gp.';
    l.coins = Math.min(1_000_000, (l.coins ?? 30) + 25);
    l.contract = { id: serial, start: l.sold ?? 0, paid: 0 };
    profile.ventures = [...current, m.serial];
    adjustMarket(w, town, good, 5, now);
    reportMarket(w, town, clean(m.name, 18) + ' fulfilled a dream. ' + story(m)[2], now);
    honour(w, a, 'Patron of the trades', now);
    note = 'We opened a workshop together.';
  } else if (req.op === 'collect' && l.contract?.id === serial) {
    const amount = dividends(m);
    if (!amount || !receive(w, a, amount)) return 'Check sales and backpack space.';
    l.coins -= amount;
    l.contract.paid += amount;
    note = 'Paid your share of ' + amount + ' gp.';
  } else if (req.op === 'close' && l.contract?.id === serial && l.contract.paid >= 40) {
    delete l.contract;
    profile.ventures = current.filter((id) => id !== m.serial);
    note = 'Our charter ran its course.';
  } else return 'The offer has changed.';
  r.notes.unshift(note);
  r.notes.length = Math.min(4, r.notes.length);
  l.bonds = [r, ...(l.bonds ?? []).filter((b) => b.id !== serial)].slice(0, 64);
  mark(w, m);
  remember(w, a, clean(m.name, 18) + '   /   ' + note, now);
  return note;
}
