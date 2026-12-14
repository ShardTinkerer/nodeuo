import { mobileBySerial } from '../../_entities.js';
import { destroyItemBySerial } from '../../_items.js';

// Public campaign in the same save transaction as inventory. No timers,
// callbacks or entity references belong in the persisted data.
export const PHASE = Object.freeze({
  idle: 'Dark waters', search: 'The lost crew', forge: 'The prism forge',
  ritual: 'The beacon ritual', restored: 'Light restored',
  blockade: 'Smugglers’ haven', truce: 'Safe passage',
});
export const BEACON = { x: 2895, y: 676 };
export const SITES = [
  { x: 2876, y: 657, name: 'North quay', sailor: 'Ines' },
  { x: 2875, y: 700, name: 'South quay', sailor: 'Tomas' },
];
export const PRISM_RECIPE = 36007;
export const SIGNALS = ['Moon', 'Foam', 'Flame'];
const HOUR = 3600_000;
const STORM = 2 * HOUR;
const BLOCKADE = 6 * HOUR;
const REPRIEVE = 24 * HOUR;

export function inVesper(m) {
  // Include the northern bank, just beyond the guarded city rectangle.
  return m?.map === 1 && m.x >= 2740 && m.x <= 3010 && m.y >= 640 && m.y <= 950;
}

export function atSite(m, point) {
  return m?.map === 1 && Math.max(Math.abs(m.x - point.x), Math.abs(m.y - point.y)) <= 10;
}

export function keepWatch(world) {
  return world._vesper ??= {
    version: 1, season: 0, revision: 0, phase: 'idle', deadline: 0, supply: 100,
    visits: 0, signal: 0, contributors: [], history: [],
  };
}

function archive(watch, at, outcome) {
  watch.history.unshift({
    season: watch.season, at, outcome, maker: watch.maker,
    people: watch.contributors.map(c => c.name),
  });
  watch.history.length = Math.min(24, watch.history.length);
}

function change(watch, phase, deadline, supply) {
  Object.assign(watch, { phase, deadline, supply });
  watch.revision++;
}

// Absolute boundaries survive downtimes. The next state is anchored to the
// old deadline so repeated restarts cannot extend a blockade or a reprieve.
export function passTime(watch, now) {
  if (!watch.deadline || now < watch.deadline) return false;
  if (['search', 'forge', 'ritual'].includes(watch.phase)) {
    archive(watch, watch.deadline, 'blockade');
    watch.visits = 0;
    watch.signal = 0;
    watch.contributors = [];
    watch.maker = null;
    change(watch, 'blockade', watch.deadline + BLOCKADE, 30);
  }
  if (now >= watch.deadline) {
    if (watch.phase === 'blockade') archive(watch, watch.deadline, 'abandoned');
    Object.assign(watch, { visits: 0, signal: 0, maker: null, contributors: [] });
    change(watch, 'idle', 0, 100);
  }
  return true;
}

function credit(watch, actor, role) {
  const personal = actor.vesperRenown ??= { marks: 0, vouchers: 0 };
  personal.season = watch.season;
  personal.role = role;
  if (!watch.contributors.some(c => c.serial === actor.serial)) {
    watch.contributors.push({ serial: actor.serial, name: String(actor.name ?? 'Traveler').slice(0, 30) });
  }
}

function settle(world, watch, now, outcome) {
  for (const { serial } of watch.contributors) {
    const personal = mobileBySerial(world, serial)?.vesperRenown;
    // A reused serial (or deleted avatar) must never inherit these rewards.
    if (personal?.season !== watch.season || personal.lastAward === watch.season) continue;
    personal.lastAward = watch.season;
    personal.lastOutcome = outcome;
    personal.marks++;
    personal.vouchers++;
  }
  archive(watch, now, outcome);
  change(watch, outcome, now + REPRIEVE, 100);
}

export function signalOrder(season) {
  // A different reading each watch. The page carries the complete clue.
  const first = season % 3;
  const step = season % 2 + 1;
  return [first, (first + step) % 3, (first + 2 * step) % 3];
}

function livingActor(world, actor) {
  return actor && mobileBySerial(world, actor.serial) === actor && !actor.dead && !actor.ghost && actor.hp > 0;
}

function findPrism(api, actor) {
  if (!api.game.inventory.findBackpack(actor)) return null;
  for (const item of api.game.inventory.packItems(actor)) {
    if (item.itemId === 0x1F19 && item.craftRecipeId === PRISM_RECIPE && item.amount === 1
        && !item.lockedDown && !item.insured && !item.blessed && item.movable !== false
        && api.game.inventory.isInPack(item, actor)) return item;
  }
  return null;
}

// A gump represents one exact objective. Never reinterpret its acknowledgement
// as consent to a different action, especially after another player acts.
export function contribute(api, actor, action, revision, now) {
  const { world } = api;
  const commit = () => {
    const watch = keepWatch(world);
    const snapshot = watch.revision;
    const creditBefore = actor?.vesperRenown?.vouchers;
    try { return submit(api, actor, action, revision, now); }
    finally {
      if (watch.revision !== snapshot) {
        world.mutationJournal?.markMetaDirty?.();
        for (const { serial } of watch.contributors) {
          const contributor = mobileBySerial(api, serial);
          if (contributor) world.markEntityProperties?.(contributor, 'mobile');
        }
      }
      if (creditBefore !== actor?.vesperRenown?.vouchers) world.markEntityProperties?.(actor, 'mobile');
    }
  };
  return world.mutationJournal?.withWorldMeta ? world.mutationJournal.withWorldMeta(commit) : commit();
}

function submit(api, actor, action, revision, now) {
  const watch = keepWatch(api.world);
  passTime(watch, now);
  if (!livingActor(api.world, actor)) return 'Only the living can serve the harbour.';
  if (revision !== watch.revision) return 'The watch has changed. Read the new order.';
  if (action === 'visit' && (watch.phase === 'search' || watch.phase === 'blockade')) {
    const site = SITES.findIndex(p => atSite(actor, p));
    if (site < 0) return 'Stand within ten paces of one of the marked quays.';
    if (watch.visits & (1 << site)) return 'This quay has already been searched.';
    const recovery = watch.phase === 'blockade';
    watch.visits |= 1 << site;
    watch.supply += 10;
    watch.revision++;
    credit(watch, actor, recovery ? 'courier' : 'rescuer');
    if (!recovery && watch.visits === 3) change(watch, 'forge', watch.deadline, 70);
    return recovery ? 'A page of the contraband manifest lies under the pier.'
      : SITES[site].sailor + ' is safe. The crew sends word to the city.';
  }
  if (!atSite(actor, BEACON)) return 'Stand near the beacon in Vesper, Trammel (2895, 676).';
  if (action === 'start' && watch.phase === 'idle') {
    watch.season++;
    change(watch, 'search', now + STORM, 50);
    return 'Two sailors are missing. Search the quays before the tide turns.';
  }
  if (action === 'deliver' && watch.phase === 'forge') {
    const prism = findPrism(api, actor);
    if (!prism) return 'Bring a crafted, movable beacon prism in your backpack.';
    if (!destroyItemBySerial(api, prism.serial)) return 'The prism could not be installed.';
    watch.maker = String(prism.craftByName || 'Unknown artisan').slice(0, 30);
    credit(watch, actor, 'keeper');
    const maker = mobileBySerial(api, prism.crafterSerial);
    if (maker && maker.isPlayer && maker.name === prism.craftByName && maker !== actor) {
      credit(watch, maker, 'artisan');
    }
    change(watch, 'ritual', watch.deadline, 80);
    if (api.protocol?.removeEntity) actor.client?.send?.(api.protocol.removeEntity(prism.serial));
    return 'The prism splits a single ray into three colours.';
  }
  if (watch.phase === 'ritual' && ['signal0', 'signal1', 'signal2'].includes(action)) {
    if (action !== 'signal' + signalOrder(watch.season)[watch.signal]) {
      // A passer-by cannot sabotage the shared ritual or reset another player's work.
      return 'That light will not catch. Read the verse again.';
    }
    watch.signal++;
    watch.revision++;
    credit(watch, actor, 'lamplighter');
    if (watch.signal === 3) {
      settle(api.world, watch, now, 'restored');
      return 'The fleet is home. Claim your commemorative lantern.';
    }
    return 'A beam pierces the fog. Align the next mirror.';
  }
  if (action === 'truce' && watch.phase === 'blockade' && watch.visits === 3) {
    credit(watch, actor, 'envoy');
    settle(api.world, watch, now, 'truce');
    return 'The smugglers yield the channel. The harbour honours its envoys.';
  }
  if (action === 'claim' && actor.vesperRenown?.vouchers > 0) {
    const p = actor.vesperRenown;
    const lantern = api.game.mobile.giveItem(actor, {
      name: 'Lantern of the Vesper Watch', itemId: 0x0A25, hue: 0x0481,
      stackable: false, amount: 1, script: 'lantern',
    }, { notify: false });
    if (!lantern) return 'Keep your claim until you have a backpack.';
    p.vouchers--;
    if (api.protocol?.containerContentUpdate) {
      actor.client?.send?.(api.protocol.containerContentUpdate(lantern, lantern.parent));
    }
    return 'A lantern of the Vesper Watch has been placed in your backpack.';
  }
  return 'The harbour has no such order at present.';
}

export function surcharge(watch) {
  return watch ? Math.max(0, Math.min(21, Math.round((100 - watch.supply) * 0.30))) : 0;
}

// Leave mutable stock, restock jitter, permanent base prices and sellback
// valuations untouched. Never compound the import duty.
export function quoteImports(watch, vendor, stock) {
  const duty = inVesper(vendor) ? surcharge(watch) : 0;
  if (!duty) return stock;
  return stock.map(row => row.itemId >= 0x0F7A && row.itemId <= 0x0F8F
    ? { ...row, price: row.price + Math.ceil(row.price * duty / 100) } : row);
}

export function harbourGreeting(watch, vendor, player, hour) {
  if (!inVesper(vendor)) return null;
  const p = player?.vesperRenown;
  if (p?.marks) {
    if (p.lastOutcome === 'truce') return 'An envoy of the harbour! Our ships still sail under your truce.';
    return 'The Watch remembers you, ' + player.name + '. My kin sailed home by your light.';
  }
  if (watch?.phase === 'blockade') return 'Contraband on both quays! Ask me about the lighthouse.';
  if (watch?.phase === 'search') return 'Two missing sailors. Ask me about the lighthouse.';
  if (watch?.phase === 'forge') return 'A tinker could save our fleet! Ask me about the lighthouse.';
  if (watch?.phase === 'ritual') return 'The mirrors await your hand. Ask me about the lighthouse.';
  if (hour < 5 || hour >= 21) return 'Night watch. Listen for the bell, or ask about the lighthouse.';
  if (hour < 9) return 'The morning catch is in. Ask me about the lighthouse.';
  return null;
}
