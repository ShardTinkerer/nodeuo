import { alive, changed, distance, inform, online, release, transaction } from './frontier-common.js';
import { resolveBackpack, notifyInventory } from './economy/market-delivery.js';
import { watchMenu, watchAction } from './harbour-watch.js';
import { reportMarket } from './living-markets.js';
import { advance, bell, disembark, join, launch, moorings, tideLedger, vessel } from './tide-route.js';
import { check, deckOf, onDeck, rotateDeck, shipAction, shipActions, voyageStep } from './tide-trade.js';
import { canCarry } from '../world/weight.js';

const deck = { cabin: [-1, 2], hold: [1, 1], secret: [0, -2], helm: [0, 2] };
const title = 'The Pale Meridian';
export function hauntedPlan() {
  return {
    title,
    origin: { map: 1, x: 3076, y: 800, z: -5 },
    steps: [
      { kind: 'bell', at: 0 },
      { kind: 'fog', at: 0, dx: 5, dy: 0, duration: 300, drift: 0 },
      { kind: 'herald', at: 1, text: 'A bell beneath the sea. Anchor nearby and open [tide to board.' },
      { kind: 'haunt', at: 2, dx: 9, dy: 7, duration: 296, path: [{ dx: 0, dy: -7 }] },
      { kind: 'decision', at: 271, test: 'freed' },
      { kind: 'herald', at: 272, when: 'win', text: 'The harbour answers. Edda and her crew sail home.' },
      {
        kind: 'herald',
        at: 272,
        when: 'loss',
        text: 'The fog swallows the last lantern. No names reach the shore.',
      },
    ],
  };
}
function pages(t) {
  if (t.ending)
    return {
      title,
      lines:
        t.ending === 'freed'
          ? [
              'The Last Watch',
              'The green flame warms to gold. Edda smiles.',
              'Three names will be read at dawn in Vesper.',
              'The crew can finally take the western passage.',
            ]
          : [
              'The Empty Watch',
              'You took the ship’s silver. The bell goes quiet.',
              'At dusk, another three names will fade from the rolls.',
            ],
      actions: [],
    };
  const lines = [
    'Captain Edda   /   The night the breakwater fell',
    'I entered two names in the book and let the boy drown.',
    'Now I hear a bell under the boards. Find the missing name.',
    'Search the chart cabin, then the sealed hold.',
  ];
  const actions = [['cabin', 'Chart cabin']];
  if (t.clues >= 1) actions.push(['hold', 'Open hold']);
  if (t.clues >= 2) actions.push(['secret', 'Hidden scuttle']);
  if (t.clues >= 3) actions.push(['freed', 'Ring for Tam'], ['taken', 'Take the silver']);
  if (t.clues === 1)
    lines.splice(
      0,
      4,
      'Logbook   /   Fourth watch',
      'Orin and Edda lived. The cabin boy gave up his place.',
      'The cargo ledger weighs one soul more than our log.',
      'The brass key fits the hold.',
    );
  if (t.clues === 2)
    lines.splice(
      0,
      4,
      'Hold   /   A false bottom',
      'There is salt in the seam of a locked chest.',
      'A rope disappears through a scuttle below it.',
      'Above the rope, three letters have been cut into the oak.',
    );
  if (t.clues >= 3)
    lines.splice(
      0,
      4,
      'Beneath the bell   /   TAM',
      'The tide will carry three names if you ring for him.',
      'Or pocket the silver and leave the crew to another night.',
      'The first choice is final for everyone aboard.',
    );
  return { title, lines, actions };
}
function finish(ctx, m, t, h, op, now) {
  const w = ctx.world,
    bag = resolveBackpack(w, m);
  check(t.clues === 3 && !t.ending, 'The book is closed.');
  check(
    bag && canCarry(w, m, 2) && (w._childrenByParent?.get(bag.serial)?.size ?? 0) < 125,
    'Make room in your pack.',
  );
  const free = op === 'freed';
  const gift = w.createItem({
    parent: bag.serial,
    itemId: free ? 0xa25 : 0x9ab,
    name: free ? 'Tam’s vigil · lantern of the Meridian' : 'Silver of the silent watch',
    hue: free ? 0x47e : 0x481,
    movable: true,
    x: 48,
    y: 58,
    z: 0,
    map: m.map,
    amount: 1,
  });
  check(gift, 'The gift is not available.');
  t.ending = op;
  if (free) w._livingWorld.lastReleased = t.id;
  t.expires = Math.min(t.expires, now + 60000);
  w.markEntityProperties?.(gift, 'item');
  changed(w);
  notifyInventory(m, gift);
  reportMarket(
    w,
    'Vesper',
    free
      ? 'The missing name returned. Three sailors were remembered.'
      : 'The Pale Meridian sailed on, one name short.',
    now,
  );
  if (free) bell(ctx, h);
  return free ? 'A memorial lantern is in your pack.' : 'The captain’s silver is yours.';
}
function passage(w, own) {
  return (own?.boat?.tideId && moorings(w).find((t) => vessel(w, t) === own)) || tideLedger(w);
}
function recovery(w, m, own) {
  if (!own || own.boat.tideId) return;
  return moorings(w).find((t) => t.visitors?.[m.serial] === own.serial && distance(m, vessel(w, t)) <= 14);
}
export function tideAction(ctx, m, op, now, lab) {
  const w = ctx.world,
    own = deckOf(ctx, m);
  const recover = op.startsWith('recover-');
  const t = recover ? recovery(w, m, own) : passage(w, own);
  const h = vessel(w, t);
  check(
    online(w, m) && alive(m) && !m.hidden && !(m.flags & 0x80) && (m.nodeUOWorldLayer || 'base') === 'base',
    'Use a living, visible character.',
  );
  if (op === 'refresh') return '';
  if (own && !own.boat.tideId && op !== 'board' && !recover) return shipAction(ctx, m, own, op, lab, now);
  check(h && distance(h, m) <= 14, 'No vessel within boarding distance.');
  if (op === 'leave') {
    disembark(ctx, m, t);
    return 'You leave the deck.';
  }
  check(
    recover
      ? t.retiring && op === 'recover-' + t.id
      : t.kind !== 'watch' && (t.arrived || t.kind === 'ferry') && !t.retiring && now < t.expires,
    'Wait for the ship to drop anchor.',
  );
  if (op === 'board' || recover) {
    check(
      own && !own.boat.tideId && own.boat.anchored && own.boat.riders.has(m.serial),
      'Board from your anchored vessel.',
    );
    check(Object.keys(t.returns).length < 16, 'The deck is full.');
    join(ctx, m, h, ...rotateDeck(h, ...deck.helm));
    // After a restart a passenger can be found by footprint alone.
    if (own.boat.riders.delete(m.serial)) w.markEntityProperties?.(own, 'item');
    t.returns[m.serial] = own.serial;
    if (recover) t.next = now + 90000;
    else (t.visitors ??= {})[m.serial] = own.serial;
    changed(w);
    return 'The planks creak. Use [tide again at any time.';
  }
  check(onDeck(ctx, m, h) && t.kind === 'haunt' && !t.ending, 'Board the Meridian first.');
  const index = ['cabin', 'hold', 'secret'].indexOf(op);
  if (index >= 0) {
    check(t.clues >= index, 'Look for a clue first.');
    join(ctx, m, h, ...rotateDeck(h, ...deck[op]));
    t.clues = Math.max(index + 1, t.clues);
    changed(w);
    return '';
  }
  check(op === 'freed' || op === 'taken', 'Unknown action.');
  return finish(ctx, m, t, h, op, now);
}
function view(ctx, m, lab) {
  const own = deckOf(ctx, m),
    t = passage(ctx.world, own),
    h = vessel(ctx.world, t);
  if (h && own === h) {
    const v =
      t.kind === 'haunt' && !t.retiring
        ? pages(t)
        : {
            title: h.name,
            lines: [t.retiring ? 'Last crossing. Please leave the deck.' : 'The pilot welcomes you aboard.'],
            actions: [],
          };
    v.actions.push(['leave', 'Return']);
    return v;
  }
  const v = own
    ? shipActions(ctx, m, own, lab)
    : {
        title: 'The harbour master',
        lines: [
          'Board a ship to register passengers and freight.',
          'Vesper Roads · Trammel 3076, 800  /  Sea level',
          'Use [boat to sail and [tide to check your manifest.',
          lab ? 'GM Land · use [gmland tide for the ghost ship.' : 'Watch for a green light in the fog.',
        ],
        actions: [['refresh', 'Look again']],
      };
  const old = recovery(ctx.world, m, own);
  if (old) v.actions.unshift(['recover-' + old.id, 'Retrieve cargo']);
  if (h && distance(h, m) <= 14 && !t.retiring && t.kind !== 'watch') {
    v.lines[4] =
      t.arrived || t.kind === 'ferry'
        ? h.name + ' · Drop anchor to board.'
        : 'A vessel approaches. Read the wind again in a moment.';
    if ((t.arrived || t.kind === 'ferry') && own) v.actions.unshift(['board', 'Board vessel']);
  }
  if (v.actions.length > 6) v.actions = v.actions.filter(([key]) => key !== 'refresh');
  return v;
}
export function createTides(ctx, lab) {
  const { world } = ctx,
    menus = new WeakMap();
  let sequence = 1;
  function open(state, notice = '', signal = false) {
    const m = state.mobile;
    if (!online(world, m) || !alive(m)) return inform(m, 'A living sailor must sign the manifest.');
    const v = signal ? watchMenu(world, m) : view(ctx, m, lab),
      t = tideLedger(world),
      ship = signal ? null : deckOf(ctx, m);
    const layout = [
        '{ page 0 }{ resizepic 0 0 5054 558 390 }{ checkertrans 10 10 538 370 }{ gumppic 22 17 10460 }',
      ],
      texts = [],
      buttons = new Map();
    const text = (x, y, w, s, hue = 1153) =>
      layout.push(`{ croppedtext ${x} ${y} ${w} 24 ${hue} ${texts.push(s) - 1} }`);
    text(65, 21, 465, (signal ? 'THE LANTERN WATCH    /    ' : 'THE HAUNTED TIDE    /    ') + v.title, 53);
    v.lines.forEach((s, i) => text(29, 68 + i * 29, 503, s));
    text(
      29,
      221,
      510,
      notice ||
        (signal ? 'Harbour master    ·    [watch to reopen' : 'Ship’s papers    ·    [tide to reopen'),
      70,
    );
    v.actions.slice(0, 6).forEach(([op, s], i) => {
      const x = 27 + (i % 2) * 254,
        y = 262 + Math.floor(i / 2) * 34,
        id = (sequence = (sequence % 0x3ffffffe) + 1);
      layout.push(`{ button ${x} ${y} 4005 4007 1 0 ${id} }`);
      text(x + 35, y, 213, s, 53);
      buttons.set(id, op);
    });
    menus.set(state, buttons);
    ctx.scriptRuntime.api.gumps.send(
      state,
      {
        definitionId: signal?'server:world:lantern-watch':'server:world:haunted-tide',
        gumpId: signal?0x57415443:0x54494445,
        x: 36,
        y: 84,
        layout: layout.join(' '),
        texts,
        lifetimeMs: 90000,
      },
      (reply) => {
        if (menus.get(state) !== buttons || state.mobile !== m || !online(world, m)) return;
        menus.delete(state);
        const op = buttons.get(reply?.buttonId);
        if (!op) return;
        let msg;
        try {
          check(
            tideLedger(world) === t && (signal || deckOf(ctx, m) === ship),
            'The passage changed. Read the new manifest.',
          );
          msg = transaction(world, () =>
            signal ? watchAction(world, m, op) : tideAction(ctx, m, op, Date.now(), lab),
          );
        } catch (e) {
          msg = e.message;
        }
        open(state, msg, signal);
      },
    );
  }
  ctx.commands.register({
    name: 'tide',
    access: 'Player',
    help: '[tide opens freight, repairs, rescue and the haunted ship.',
    run: ({ state }) => open(state),
  });
  ctx.commands.register({
    name: 'watch',
    access: 'Player',
    help: '[watch opens the lantern watch on Britain south pier.',
    run: ({ state }) => open(state, '', true),
  });
  const off = world.events.on('boat:moved', ({ boat }) => voyageStep(ctx, boat, Date.now()));
  let sweep = 0;
  return {
    open,
    use(state, serial) {
      const t = tideLedger(world),
        m = state.mobile;
      if (!t || t.retiring || t.kind === 'caravan' || !m) return false;
      if (t.watch) {
        const i = t.watch.lights.findIndex((l) => l.serial === serial);
        if (i < 0) return false;
        let msg = '';
        try {
          if (!t.watch.lights[i].lit) msg = transaction(world, () => watchAction(world, m, 'light-' + i));
        } catch (e) {
          msg = e.message;
        }
        open(state, msg, true);
        return true;
      }
      const index = t.assets.findIndex(([id]) => id === serial);
      const item = index < 0 ? null : world.items.get(serial);
      const sailor = t.people.some(([id]) => id === serial) && world.mobiles.get(serial);
      if (!item && !sailor) return false;
      if (distance(m, item || sailor) > 4 || Math.abs(m.z - (item || sailor).z) > 8) return false;
      const op = ['cabin', null, 'hold', 'secret'][index];
      let msg = '';
      if (op && !t.ending && t.kind === 'haunt') {
        try {
          msg = transaction(world, () => tideAction(ctx, m, op, Date.now(), lab));
        } catch (e) {
          msg = e.message;
        }
      }
      open(state, msg);
      return true;
    },
    encounter(boat, now) {
      if (tideLedger(world)) return false;
      for (const offset of [9, -9]) {
        try {
          launch(
            ctx,
            { x: boat.x + offset, y: boat.y, map: boat.map, z: -5 },
            'haunt',
            [{ dx: 0, dy: 0 }],
            now + 300000,
            now,
          );
          for (const id of boat.boat.riders)
            inform(world.mobiles.get(id), 'The Pale Meridian calls. Drop anchor and open [tide.');
          return true;
        } catch {
          /* Try the other berth, then use the pirate encounter. */
        }
      }
      return false;
    },
    tick(now) {
      advance(ctx, now);
      if (now < sweep) return;
      sweep = now + 10000;
      for (const serial of world._boats ?? []) {
        const h = world.items.get(serial),
          b = h?.boat;
        if (!b?.castaway) continue;
        const npc = world.mobiles.get(b.castaway);
        if (!npc || distance(h, npc) > 12 || now > b.nextRescue - 480000) {
          transaction(world, () => {
            release(world, npc, 'castaway');
            delete b.castaway;
            world.markEntityProperties?.(h, 'item');
          });
        }
      }
    },
    dispose() {
      off?.();
      ctx.commands.unregister('tide');
      ctx.commands.unregister('watch');
    },
  };
}
