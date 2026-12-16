// Only attached to the disposable GM Land shard. The lamp belongs to the
// settlement. The errand and its reward belong to each visiting character.
import {
  EffectKind,
  huedEffect,
  mobileMoving,
  playSound,
  removeEntity,
  unicodeMessage,
  worldItemSA,
} from '@uo/protocol';
import { EntityDirty } from '../world/interest-management.js';
import { childrenOf } from '../world/items.js';
import { resolveStep } from '../world/movement.js';
import { inWorldLayer } from '../world/visibility.js';
import { sendSceneCue } from '../systems/arcane-stage-light.js';
import { zoneFor } from './green-acres.js';
import { isTownPaving } from './moonwell-town.js';

const TITLE = 'The Unlit Lantern';
const LIT = "Nessa's Watch";
const BOX = "The Lamplighter's Chest";
const EMBER = 'gm-land-watch-ember';
const gold = 2213;
const near = (a, b, range) =>
  a.map === b.map && Math.abs(a.z - b.z) <= 5 && Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) <= range;

// Standard 0xB0 / 0xDD controls only, including the illustration. The action
// is resolved by the server before displaying the page, never by client text.
function show(ctx, state, { speaker, art, lines, hint, action, label }, reply) {
  const texts = [];
  const layout = ['{ page 0 }{ resizepic 0 0 2620 510 324 }'];
  const put = (x, y, w, text, hue = 1153) =>
    layout.push(`{ croppedtext ${x} ${y} ${w} 24 ${hue} ${texts.push(text) - 1} }`);
  put(26, 19, 455, TITLE, 53);
  put(26, 48, 455, speaker, 70);
  layout.push(`{ tilepic 30 88 ${art} }`);
  lines.forEach((text, i) => put(95, 88 + 26 * i, 395, text));
  put(26, 216, 460, hint, 53);
  if (action) {
    put(59, 265, 256, label);
    layout.push(`{ button 26 264 4005 4006 1 0 ${action} }`);
  }
  put(388, 265, 94, action ? 'Not now' : 'Close');
  layout.push('{ button 355 264 4017 4018 1 0 0 }');
  ctx.scriptRuntime.api.gumps.send(
    state,
    {
      definitionId: 'server:gm-land:unlit-lantern',
      gumpId: 0x4c414e54,
      x: 65,
      y: 64,
      layout: layout.join(''),
      texts,
    },
    ({ buttonId }) => {
      if (action && buttonId === action) reply();
    },
  );
}

export function installLantern(ctx) {
  if (process.env.UO_LAB_CHILD !== '1' || ctx.laboratory?.layout !== 'town') return null;
  const { world } = ctx;
  const finn = world.mobiles.get(ctx.laboratory.lamplighter);
  if (!finn || finn.isPlayer || finn.kind !== 'moonwell-lamplighter') return null;
  const row = zoneFor('lamps');
  const crypt = zoneFor('crypt');
  const post = { map: row.map, z: 0, x: row.x - 3, y: row.y + 1 };
  const slots = [0, -1, 1, -2, 2].map((dx) => ({ map: crypt.map, z: 0, x: crypt.x + dx, y: crypt.y - 1 }));
  const blocked = new Set();
  let lamp,
    chest,
    changed = false;
  for (const item of world.items.values()) {
    if (item.parent || item.map !== row.map) continue;
    if (
      near(post, item, 0) &&
      item.z === 0 &&
      !item.movable &&
      [0xb20, 0xb21].includes(item.itemId) &&
      (item.name === 'Green Acres lantern' || item.data?.unlitLantern === 'post')
    )
      lamp = item;
    if (!near(crypt, item, 2) || item.y !== crypt.y - 1) continue;
    if (item.data?.unlitLantern === 'chest' && !item.movable && item.itemId === 0xe42) chest = item;
    if (!isTownPaving(item.itemId) || item.movable) blocked.add(item.x);
  }
  // An old town may have a player-built structure here. Never replace it.
  if (!lamp) return null;
  if (!chest) {
    const spot = slots.find((p) => !blocked.has(p.x) && !ctx.houses.houseAt(p.x, p.y, p.map));
    if (!spot) return null;
    chest = world.createItem({
      ...spot,
      itemId: 0xe42,
      name: BOX,
      hue: gold,
      movable: false,
      _noDecay: true,
      data: { unlitLantern: 'chest' },
    });
    changed = true;
  }
  if (lamp.data?.unlitLantern !== 'post') {
    // Keep this lamp independent of the lab's bulk lighting switch.
    lamp.data = { ...lamp.data, unlitLantern: 'post' };
    lamp.name = TITLE;
    lamp.itemId = lamp.artId = 0xb21;
    lamp.light = 0;
    changed = true;
  }

  return createLanternQuest(ctx, { finn, lamp, chest, changed });
}

// Both routes use the same inventory exchange and the same replay checks.
// Each has a separate journal key so neither can consume the other's item.
export function createLanternQuest(ctx, { finn, lamp, chest, changed }, route = {}) {
  const { world } = ctx;
  const key = route.key ?? 'unlitLantern';
  const stage = (mob) => mob.gameSystems?.[key]?.stage ?? 'new';
  const find = route.find ?? { definitionId: EMBER, itemId: 0x1f19, name: "Nessa's Ember" };
  const prizeName = route.reward ?? "Finn's Watch Lantern";
  const live = (state, m) =>
    !state._closed && state.mobile === m && m?.client === state && world.mobiles.get(m.serial) === m;
  function canUse(state, m, source) {
    if (!live(state, m)) return false;
    if (m.dead || m.ghost || !(m.hp > 0)) {
      state.sendSystemMessage(
        route.healer ?? 'Seek the healer by the crypt. Your place in the watch is safe.',
      );
      return false;
    }
    if (
      world.items.get(chest.serial) !== chest ||
      world.items.get(lamp.serial) !== lamp ||
      chest.parent ||
      lamp.parent ||
      world.mobiles.get(finn.serial) !== finn ||
      !inWorldLayer(m, source) ||
      !near(m, source, source === chest ? 2 : 3)
    ) {
      state.sendSystemMessage(
        source === chest
          ? 'Stand beside the chest in the crypt.'
          : (route.approach ?? 'Stand near Finn on Lantern Row.'),
      );
      return false;
    }
    if (source === chest && route.canSearch && !route.canSearch(m)) return false;
    return true;
  }
  const packOf = (m) => [...childrenOf(world, m.serial)].find((it) => it.layer === 21);
  function carried(m) {
    const it = world.items.get(m.gameSystems?.[key]?.ember);
    return it?.definitionId === find.definitionId &&
      it.data?.bearer === m.serial &&
      it.parent &&
      it.parent === packOf(m)?.serial
      ? it
      : null;
  }
  function record(m, next, ember) {
    m.gameSystems ??= {};
    m.gameSystems[key] = { stage: next, ...(ember ? { ember } : {}) };
    world.markEntityProperties(m, 'mobile');
  }
  function give(m, data, replacing = false) {
    const pack = packOf(m);
    if (!pack || (!replacing && [...childrenOf(world, pack.serial)].length >= 125)) {
      m.client.sendSystemMessage('Make room in your backpack and try again.');
      return null;
    }
    return ctx.game.mobile.giveItem(
      m,
      { ...data, blessed: true, accountBound: true },
      { notify: false, randomGrid: true },
    );
  }

  function finish(state, m, ember) {
    const prize = give(
      m,
      {
        definitionId: 'gm-land-watch-lantern',
        itemId: 0xa22,
        hue: gold,
        light: 1,
        name: prizeName,
        equipLayer: 2,
      },
      true,
    );
    if (!prize) return;
    // Complete the exchange before emitting any packets. Stale replies from
    // another open window cannot consume an ember or grant a second reward.
    record(m, 'complete');
    world.destroyItem(ember.serial);
    const first = lamp.itemId === 0xb21;
    lamp.name = route.lit ?? LIT;
    lamp.itemId = lamp.artId = 0xb20;
    lamp.light = 1;
    world.interest.mark(lamp.serial, EntityDirty.Appearance | EntityDirty.Properties, 'item');
    state.send(removeEntity(ember.serial));
    state.send(ctx.protocol.containerContentUpdate(prize, prize.parent));
    celebrate(ctx, finn, lamp, first, route.voice);
    state.sendSystemMessage(TITLE + ' complete. ' + prizeName + ' is in your backpack.');
  }

  function talk(state, source = finn) {
    const m = state.mobile;
    if (!canUse(state, m, source)) return;
    const previous = stage(m);
    const atChest = source === chest;
    const ember = carried(m);
    const page = { speaker: atChest ? chest.name : finn.name, art: atChest ? chest.itemId : lamp.itemId };
    if (route.dialogue) {
      Object.assign(page, route.dialogue(previous, atChest, !!ember, !!lamp.light));
    } else if (previous === 'complete') {
      Object.assign(page, {
        lines: [
          'A ribbon of gold runs down the road.',
          'Somewhere by the graves a bell answers.',
          'For tonight, everyone made it home.',
        ],
        hint: 'You have already kept this watch.',
      });
    } else if (atChest && previous === 'new') {
      Object.assign(page, {
        lines: [
          'The lock bears a tiny lamp.',
          'A note is pinned beneath the clasp.',
          '"For the keeper of the west light."',
        ],
        hint: 'Follow the road east to Finn on Lantern Row.',
      });
    } else if (previous === 'new') {
      Object.assign(page, {
        lines: [
          'My sister Nessa kept the night watch.',
          'On foggy nights, she rang a little bell',
          'so the lost could follow her home.',
          lamp.light ? 'Will you tend her flame tonight?' : 'Her last lamp has gone dark.',
        ],
        hint: 'West at the graves, take an ember from her chest.',
        action: 1,
        label: 'Accept quest',
      });
    } else if (atChest && !ember) {
      Object.assign(page, {
        lines: [
          'Under a fold of wool lies a copper bell.',
          'An ember glows inside it, still warm.',
          'The tiny letters on the rim read',
          '"Leave one light for the last walker."',
        ],
        hint: 'Carry the ember east to Finn on Lantern Row.',
        action: 2,
        label: 'Take the ember',
      });
    } else if (!ember) {
      Object.assign(page, {
        lines: [
          'Walk west along the paving.',
          'Look beside the middle headstone.',
          'The brass chest holds a living ember.',
          'You will hear it before you see it.',
        ],
        hint: 'Find the chest at ' + chest.x + ', ' + chest.y + ' in the crypt.',
      });
    } else if (atChest) {
      Object.assign(page, {
        lines: ['The bell is cold now.', 'The ember is safe in your pack.'],
        hint: 'Follow the road east to Finn on Lantern Row.',
      });
    } else {
      Object.assign(page, {
        lines: [
          'You heard her bell, did you?',
          'Here, hold the glass while I trim the wick.',
          'One lamp for the road, and one for you.',
          'Take mine. I know the way by heart.',
        ],
        hint: "Reward   /   Finn's Watch Lantern",
        action: 3,
        label: 'Light the lantern',
      });
    }
    show(ctx, state, page, () => {
      if (!canUse(state, m, source) || stage(m) !== previous || carried(m) !== ember) return;
      if (page.action === 1) {
        if (route.accept && !route.accept(m)) return;
        record(m, 'accepted');
        state.sendSystemMessage(
          route.outbound ??
            'Follow the road west. Open the brass chest beside the graves at ' +
              chest.x +
              ', ' +
              chest.y +
              '.',
        );
      } else if (page.action === 2) {
        const coal = give(m, {
          ...find,
          hue: gold,
          movable: false,
          questItem: true,
          data: { bearer: m.serial },
        });
        if (!coal) return;
        record(m, 'carrying', coal.serial);
        state.send(ctx.protocol.containerContentUpdate(coal, coal.parent));
        state.send(playSound({ soundId: 0x1f2, volume: 0xff, ...chest }));
        state.sendSystemMessage(
          route.inbound ?? "Nessa's Ember is in your backpack. Follow the road east to Finn.",
        );
      } else if (page.action === 3 && ember) finish(state, m, ember);
    });
  }

  function use(state, serial) {
    if (serial === chest.serial) talk(state, chest);
    else if (serial === lamp.serial) talk(state, lamp);
    else if (
      serial === finn.serial &&
      (route.direct || ['accepted', 'carrying'].includes(stage(state.mobile)))
    )
      talk(state);
    else return false;
    return true;
  }
  function command(state, travel) {
    const m = state.mobile;
    if (!live(state, m)) return;
    if (near(m, chest, 2) && !carried(m) && ['accepted', 'carrying'].includes(stage(m)))
      return talk(state, chest);
    if (!near(m, finn, 3)) travel('lamps');
    talk(state);
  }
  function reminder(state) {
    const m = state.mobile;
    if (!['accepted', 'carrying'].includes(stage(m))) return;
    state.sendSystemMessage(
      carried(m)
        ? (route.inbound ?? 'The Unlit Lantern / Take your ember east to Finn on Lantern Row.')
        : (route.outbound ?? 'The Unlit Lantern / Open the brass chest at the graves west of Lantern Row.'),
    );
  }
  return { changed, use, command, reminder };
}

function celebrate(ctx, finn, lamp, first, voice) {
  const { world } = ctx;
  // Step beside the glass once, without walking through a later construction.
  const x = lamp.x + 1,
    y = lamp.y;
  const step =
    first &&
    finn.x === lamp.x &&
    Math.abs(finn.y - y) === 1 &&
    !ctx.houses.houseAt(x, y, lamp.map) &&
    ![...world.mobiles.values()].some((m) => m.x === x && m.y === y && m.map === lamp.map) &&
    resolveStep(lamp.map, finn.x, finn.y, finn.z, x, y) === lamp.z;
  if (step) {
    finn.direction = finn.y < y ? 3 : 1;
    ctx.game.mobile.move(finn, { map: lamp.map, x, y, z: lamp.z });
  }
  const update = worldItemSA({ ...lamp, flags: 0 });
  const bell = playSound({ soundId: 0x1f2, volume: 0xff, ...lamp });
  const spark = huedEffect({
    kind: EffectKind.FixedXYZ,
    itemId: 0x376a,
    hue: gold,
    fromX: lamp.x,
    fromY: lamp.y,
    fromZ: lamp.z + 12,
    speed: 8,
    duration: 12,
  });
  const words = unicodeMessage({
    serial: finn.serial,
    graphic: finn.body,
    name: finn.name,
    language: 'ENU',
    type: 0,
    hue: 0x35,
    font: 3,
    text: first
      ? (voice ?? 'There you are, Nessa. I left a light for you.')
      : 'Another night, another light. Thank you.',
  });
  for (const viewer of ctx.connections) {
    if (
      viewer._closed ||
      viewer.mobile?.client !== viewer ||
      viewer.mobile.map !== lamp.map ||
      !inWorldLayer(viewer.mobile, lamp) ||
      !viewer._visibleItems?.has(lamp.serial)
    )
      continue;
    viewer.send(update);
    viewer.send(bell);
    if (!sendSceneCue(viewer, lamp, 'lantern')) viewer.send(spark);
    if (!viewer._visibleMobiles?.has(finn.serial)) continue;
    if (step) viewer.send(mobileMoving(finn));
    viewer.send(words);
  }
}
