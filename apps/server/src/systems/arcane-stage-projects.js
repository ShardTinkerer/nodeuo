import { containerChildrenRecursive, createItem, destroyItem } from '../world/items.js';
import { notifyInventory, resolveBackpack } from './economy/market-delivery.js';
import { canCarry } from '../world/weight.js';
import {
  distance,
  hues,
  paneTiles,
  point,
  ready,
  requireThat,
  sendGlass,
  skyAt,
  spendMana,
  toHouse,
} from './arcane-stage-light.js';

export const triggers = ['Sunbeam', 'Entry', 'Comet', 'Eclipse', 'Nightfall', 'Full moon'];
export const audiences = ['Owner', 'Friends', 'Guild', 'Visitors'];
export const periods = ['All hours', 'Day', 'Night'];
export const effects = ['Light only', 'Blue lantern', 'Sentinel', 'Stag', 'Flowers', 'Crystal'];
export const durations = [5, 15, 30, 60, 120];
export const styles = ['Library', 'Garden', 'Orrery', 'Cloud hall'];
export const furnishings = [
  'Empty',
  'Shelf',
  'Blossom',
  'Rune',
  'Statue',
  'Lantern',
  'Telescope',
  'Harp',
  'Crystal',
  'Gate',
];
const wardForms = [null, 'lantern', 'sentinel', 'stag', 'flowers', 'crystal'];

export function newPattern() {
  return {
    version: 1,
    trigger: 0,
    audience: 0,
    period: 0,
    effect: 0,
    song: 0,
    delay: 2,
    pane: { cells: [3, 0, 3, 0, 1, 0, 3, 0, 3], face: 0, dx: 0, dy: 2, ink: 1 },
  };
}
const within = (n, max, min = 0) => Number.isInteger(n) && n >= min && n <= max;
// Scrolls never carry serials, permissions, executable code, energy or
// references to the original owner's property.
export function readPattern(raw) {
  const p = raw?.pane;
  requireThat(
    raw?.version === 1 &&
      within(raw.trigger, 5) &&
      within(raw.audience, 3) &&
      within(raw.period, 2) &&
      within(raw.effect, 5) &&
      within(raw.song, 3) &&
      within(raw.delay, 4) &&
      p &&
      within(p.face, 3) &&
      within(p.dx, 3, -3) &&
      within(p.dy, 3, -3) &&
      within(p.ink, 4) &&
      Array.isArray(p.cells) &&
      p.cells.length === 9 &&
      Array.from(p.cells).every((n) => within(n, 4)),
    'This pattern is damaged.',
  );
  return {
    version: 1,
    trigger: raw.trigger,
    audience: raw.audience,
    period: raw.period,
    effect: raw.effect,
    song: raw.song,
    delay: raw.delay,
    pane: { cells: [...p.cells], face: p.face, dx: p.dx, dy: p.dy, ink: p.ink },
  };
}
export function newRooms() {
  const make = (style, cells) => ({ style, cells: { ...cells, 48: 9 } });
  return {
    revision: 0,
    access: 0,
    rooms: [
      make(0, { 0: 1, 1: 1, 2: 1, 3: 5, 4: 1, 5: 1, 6: 1, 7: 1, 14: 1, 21: 7, 28: 1, 35: 1, 42: 1, 30: 3 }),
      make(1, { 0: 4, 1: 2, 3: 5, 5: 2, 6: 4, 8: 2, 12: 2, 22: 2, 26: 2, 38: 3, 43: 5, 45: 2 }),
      make(2, { 1: 5, 3: 6, 5: 5, 8: 8, 12: 8, 15: 3, 19: 3, 36: 4, 40: 4 }),
      make(3, { 0: 8, 3: 3, 6: 8, 8: 3, 12: 3, 22: 4, 26: 4, 36: 5, 40: 5 }),
    ],
  };
}

function consume(world, m, item) {
  const gone = item.amount === 1;
  if (gone) destroyItem(world, item.serial);
  else {
    item.amount--;
    world.markEntityProperties(item, 'item');
  }
  notifyInventory(m, item, gone);
}
function inventory(world, m) {
  const pack = resolveBackpack(world, m);
  requireThat(pack, 'Equip a backpack first.');
  return { pack, items: [...containerChildrenRecursive(world, pack.serial)] };
}
export function scribe(world, m, draft) {
  const { pack, items } = inventory(world, m);
  const blank = items.find((i) => i.definitionId === 'blank-scroll' && i.amount > 0);
  requireThat(
    blank && items.length < 125 && canCarry(world, m, 1),
    'Take a blank scroll and make space in your pack.',
  );
  const pattern = readPattern(draft);
  pattern.audience = 0;
  const author = m.name || 'Scribe';
  const title = 'Clockwork · ' + triggers[pattern.trigger];
  const folio = createItem(world, {
    itemId: 0xff2,
    hue: hues[pattern.pane.ink],
    name: title,
    script: 'readable-book',
    parent: pack.serial,
    gridX: 81,
    gridY: 76,
    map: m.map,
    author,
    title,
    writable: false,
    stackable: false,
    pages: [
      [
        title,
        periods[pattern.period],
        effects[pattern.effect],
        durations[pattern.delay] + ' seconds',
        'Use [clockwork',
        'then Learn scroll.',
        'Bind in your home.',
      ],
    ],
    letter: { mode: 'public', writer: m.serial, author, signedAt: Date.now(), glassPattern: pattern },
  });
  consume(world, m, blank);
  notifyInventory(m, folio);
  return folio;
}
export function patterns(world, m) {
  return inventory(world, m).items.filter(
    (i) => i.letter?.glassPattern && i.script === 'readable-book' && i.amount === 1,
  );
}
export function learn(world, m, serial) {
  const it = patterns(world, m).find((i) => i.serial === serial);
  requireThat(it, 'That scroll is no longer in your pack.');
  const draft = readPattern(it.letter.glassPattern);
  draft.audience = 0;
  consume(world, m, it);
  return draft;
}

// The ink is a bound reagent used to power a mechanism or tune a spell.
export function distil(world, m, sky) {
  requireThat(sky.eclipse || sky.comet, 'Distil under the noon eclipse or the midnight comet.');
  const { items } = inventory(world, m);
  const source = items.find((i) => i.itemId === (sky.eclipse ? 0xf8c : 0xf7a) && i.amount > 0);
  requireThat(source, sky.eclipse ? 'Bring sulphurous ash.' : 'Bring black pearl.');
  const state = (m._starChart ??= { ink: 0, lore: 0 });
  requireThat(state.ink < 8, 'Use some ink first. Eight charges fit in the chart.');
  spendMana(world, m, 4);
  consume(world, m, source);
  state.ink++;
  state.lore |= sky.eclipse ? 1 : 2;
  world.markEntityProperties(m, 'mobile');
}
export function createProjects({ world, dayNight, houses, guildRegistry, wards }, melody) {
  const plans = () => (world._arcaneStage ??= { version: 1, homes: {} }).homes;
  const presence = new WeakMap();
  const threshold = new WeakMap();
  const sealsByRule = new WeakMap();
  function sealId(rule) {
    let value = sealsByRule.get(rule);
    if (!value) {
      value = JSON.stringify(rule);
      sealsByRule.set(rule, value);
    }
    return value;
  }
  const cooldown = new WeakMap();
  const home = (m) => toHouse(houses, m);
  function mayEnter(h, m, access) {
    if (!h || home(m) !== h || h.editing || wards?.concealed(h, m)) return false;
    const role = houses.roleOf(h, m.serial);
    if (role === 'owner') return true;
    if (role === 'banned') return false;
    if (access === 1) return ['friend', 'coowner'].includes(role);
    if (access === 2) {
      const guild = guildRegistry?.guildOf(h.ownerSerial);
      return !!guild && guild === guildRegistry.guildOf(m.serial);
    }
    return access === 3 && (h.isPublic || ['friend', 'coowner'].includes(role));
  }
  function plan(h) {
    if (!h) return null;
    const rec = plans()[h.id];
    return rec?.owner === h.ownerSerial ? rec : null;
  }
  function owner(m, h) {
    requireThat(
      h && home(m) === h && h.ownerSerial === m.serial && !h.editing,
      'Stand in your own house outside design mode.',
    );
    return plan(h) ?? (plans()[h.id] = { owner: m.serial, revision: 0 });
  }
  function room(m, h) {
    const r = plan(h)?.dimension;
    requireThat(
      r && mayEnter(h, m, r.access) && distance(m, r.portal) <= 3 && Math.abs(m.z - r.portal.z) <= 9,
      'Approach the portal and check the owner’s guest policy.',
    );
    return r;
  }
  function bindRoom(m, h, draft, revision) {
    const record = owner(m, h);
    requireThat((record.dimension?.revision ?? 0) === revision, 'A newer portal exists. Reopen the gallery.');
    const space = structuredClone(draft);
    space.portal = point(m);
    space.revision = revision + 1;
    record.dimension = space;
    return space;
  }
  function editRoom(m, h, space, revision) {
    if (!h) return;
    const r = room(m, h);
    requireThat(
      h.ownerSerial === m.serial && r === space && r.revision === revision,
      'Only the current owner may edit the current room.',
    );
    r.revision++;
  }
  function fixtures(m, h) {
    if (!h || h.ownerSerial !== m.serial) return [];
    return wards
      .inspect(m, h.id)
      .decorations.filter(
        (i) => Math.max(Math.abs(m.x - i.x), Math.abs(m.y - i.y)) <= 2 && Math.abs(i.z - m.z) < 10,
      );
  }
  function seals(m, h) {
    if (!h || h.ownerSerial !== m.serial) return [];
    const rules = h.wards ?? [];
    const prior = rules.findIndex(
      (rule) => rule.trigger?.type === 'stage' && rule.name === 'Prism mechanism',
    );
    return rules
      .map((rule, i) => ({ rule, slot: i + 1 }))
      .filter(({ rule, slot }) => rule.enabled && rule.trial && (prior === -1 || slot <= prior));
  }
  function bind(m, h, pattern, revision, target, dependency) {
    const r = owner(m, h);
    requireThat(r.revision === revision, 'The installation changed. Reopen Clockwork.');
    const draft = readPattern(pattern);
    const origin = point(m);
    if (dependency)
      requireThat(
        seals(m, h).some((s) => s.slot === dependency.slot && s.rule === dependency.rule),
        'The required trial changed. Choose a current Codex seal.',
      );
    requireThat(
      !(
        (draft.period === 1 && [2, 4].includes(draft.trigger)) ||
        (draft.period === 2 && draft.trigger === 3)
      ),
      'The chosen trigger never occurs in this time window.',
    );
    if (draft.trigger === 0) {
      requireThat(draft.period !== 2, 'Sunlight cannot reach this rune at night.');
      const onRune = [6, 8, 10, 12, 14, 16]
        .flatMap((hour) => paneTiles(origin, draft.pane, hour))
        .find((t) => t[4]);
      requireThat(
        onRune && houses.houseAt(onRune[0], onRune[1], origin.map) === h,
        'The selected colour must cross a rune inside this house.',
      );
    }
    const book = wards.inspect(m, h.id);
    const idx = book.rules.findIndex(
      (rule) => rule.trigger?.type === 'stage' && rule.name === 'Prism mechanism',
    );
    let rule = null;
    if (draft.effect) {
      requireThat(
        fixtures(m, h).some((i) => i.serial === target),
        'Lock a decoration within two tiles using [house lock.',
      );
      const form = wardForms[draft.effect];
      rule = {
        name: 'Prism mechanism',
        enabled: true,
        when: 'always',
        audience: 'everyone',
        list: 'owners',
        guests: [],
        effect: ['sentinel', 'stag'].includes(form) ? 'awaken' : 'change',
        form,
        radius: 8,
        hue: hues[draft.pane.ink],
        greeting: form === 'sentinel' ? 'The glass has awakened.' : '',
        targets: [target],
        after: dependency?.slot ?? 0,
        trigger: { type: 'stage', anchor: target, seconds: durations[draft.delay] },
      };
      requireThat(
        !book.rules.some((v, i) => i !== idx && v.enabled && v.targets.includes(target)),
        'This decoration already belongs to a different active enchantment.',
      );
    }
    requireThat(m.mana >= 12, 'You need 12 mana to install a pattern.');
    // Keep slot numbering stable. Never remove a Codex rule that other
    // rules might reference and never bind to a stale decoration.
    if (idx >= 0 || rule) {
      if (idx >= 0) book.rules[idx] = rule ?? { ...book.rules[idx], enabled: false };
      else book.rules.push(rule);
      wards.edit(m, { houseId: h.id, revision: book.revision, rules: book.rules });
    }
    spendMana(world, m, 12);
    r.revision++;
    r.glass = {
      draft,
      origin,
      target: rule ? target : 0,
      charges: 6,
      active: true,
      after: dependency?.slot ?? 0,
      seal: dependency ? sealId(dependency.rule) : null,
    };
    return r;
  }
  function charge(m, h, revision, ink) {
    const r = owner(m, h);
    requireThat(r.glass && r.revision === revision, 'Reopen the current installation.');
    const add = ink ? 12 : 6;
    requireThat(r.glass.charges + add <= 36, 'A prism holds 36 charges.');
    if (ink) {
      requireThat(m._starChart?.ink > 0, 'Distil stellar ink at the Observatory.');
      m._starChart.ink--;
      world.markEntityProperties(m, 'mobile');
    } else spendMana(world, m, 12);
    r.glass.charges += add;
  }
  function sample(m, h, glass, now, sky) {
    const { origin, draft: p } = glass;
    if (
      !glass.active ||
      !mayEnter(h, m, p.audience) ||
      distance(m, origin) > 7 ||
      Math.abs(m.z - origin.z) > 9
    ) {
      presence.delete(m);
      return;
    }
    if (glass.after) {
      const required = h.wards?.[glass.after - 1];
      if (
        !required?.trial ||
        !required.enabled ||
        sealId(required) !== glass.seal ||
        !((h.wardSeals?.get(m.serial) ?? 0) & (1 << (glass.after - 1)))
      ) {
        presence.delete(m);
        return;
      }
    }
    const tiles = paneTiles(origin, p.pane, sky.hour).filter(([x, y]) => houses.houseAt(x, y, m.map) === h);
    const previous = presence.get(m);
    if (previous?.glass !== glass || previous.next <= now) {
      if (tiles.length) sendGlass(m, tiles);
      presence.set(m, { glass, next: now + 4000 });
    }
    const day = sky.hour >= 6 && sky.hour < 18;
    const night = !day;
    if ((!glass.charges && glass.firedAt !== now) || (p.period === 1 && !day) || (p.period === 2 && !night))
      return;
    const target = [
      tiles.some((t) => t[4]),
      previous?.glass !== glass,
      sky.comet,
      sky.eclipse,
      sky.hour >= 18 && sky.hour < 19,
      sky.moons.trammel === 'Full',
    ][p.trigger];
    if (!target || (cooldown.get(m) ?? 0) > now) return;
    const pulse = p.trigger === 1;
    // The comet crosses midnight and must not fire twice on one passage.
    const cycle = Math.floor(
      (now - dayNight._startedAt) / dayNight.cyclePeriodMs + (p.trigger === 2 ? 0.5 : 0),
    );
    // A house pays once per astronomical crossing. All eligible observers
    // on that tick see the change. Re-entering does not renew the pulse.
    if (!pulse && glass.cycle === cycle && glass.firedAt !== now) return;
    if (glass.target) {
      const rule = h.wards?.find(
        (rule) =>
          rule.trigger?.type === 'stage' &&
          rule.trigger.anchor === glass.target &&
          rule.name === 'Prism mechanism' &&
          rule.form === wardForms[p.effect],
      );
      if (!rule || !wards.signals.eligible(m, h, rule, sky.hour)) return;
      wards.signals.fire(h, rule, m, now);
    }
    if (glass.firedAt !== now) {
      glass.charges--;
      glass.firedAt = now;
      glass.cycle = cycle;
      world.events?.emit?.('arcane:activated', {
        houseId: h.id,
        trigger: triggers[p.trigger],
        at: now,
        serial: m.serial,
      });
    }
    cooldown.set(m, now + durations[p.delay] * 1000);
    sendGlass(m, [[origin.x, origin.y, origin.z, p.pane.ink, 2]], 'pulse');
    melody(m, p.song, now);
  }
  let pruneAt = 0;
  function markEntrance(m, h, space, now) {
    const p = space.portal;
    if (distance(m, p) > 3 || Math.abs(m.z - p.z) > 9 || !mayEnter(h, m, space.access)) return;
    const prior = threshold.get(m);
    if (prior?.space === space && prior.next > now) return;
    const intro = prior?.space !== space || now - prior.next > 60000;
    if (intro) m.client.sendSystemMessage?.('A folded doorway shines here. Enter with [demesne.');
    sendGlass(m, [[p.x, p.y, p.z, 3, 2]], 'threshold');
    threshold.set(m, { space, next: now + 4000 });
  }
  function tick(now) {
    const saved = world._arcaneStage?.homes;
    if (!saved || !Object.keys(saved).length) return;
    if (now >= pruneAt) {
      for (const id of Object.keys(saved)) if (!plan(houses.get(+id))) delete saved[id];
      pruneAt = now + 60000;
    }
    const sky = skyAt(dayNight, now, 1);
    for (const m of world.onlineMobiles()) {
      const h = home(m),
        record = plan(h);
      if (!record || !ready(world, m)) {
        presence.delete(m);
        continue;
      }
      if (record.dimension) markEntrance(m, h, record.dimension, now);
      if (record.glass) sample(m, h, record.glass, now, sky);
      else presence.delete(m);
    }
  }
  return { home, plan, room, bindRoom, editRoom, bind, charge, owner, fixtures, seals, tick };
}
