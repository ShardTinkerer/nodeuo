import { alive, changed, clean, consume, inform, online, transaction } from './frontier-common.js';
import { createAurora } from './aurora-menu.js';
import { tickSong } from './aurora.js';
import { createTides } from './haunted-tide.js';
import { suspendDirection } from './event-direction.js';
import { createWildlife } from './realm-wildlife.js';
import { recoverDistricts, relief } from './realm-recovery.js';
import { remember } from './living-legends.js';
import { resourceStack } from './living-markets.js';
import { requireThat } from './arcane-stage-light.js';
import {
  advanceYard,
  canManage,
  chronicle,
  EMBER,
  establish,
  extinguish,
  localPad,
  partItem,
  places,
  repaint,
  wards,
} from './living-yards.js';
import { createSceneSender, homeOf, homeRecord, negotiated, observe } from './living-scenes.js';
import { createRegionalScenes } from './regional-scenes.js';
import { displayLivingFolio } from './living-folio.js';

const stale = 'The site changed. Read the new entry first.';
const denied = 'Only the current mayor of an active town may change the yard.';
const label = (m) => clean(m.name, 16) || 'A visitor';

export function createLivingPlaces(ctx, lab = false) {
  const regions = createRegionalScenes(ctx, { auto: process.env.UO_REGIONAL_FRONTS === '1', lab });
  ctx.regionalScenes = regions;
  const { world } = ctx,
    scenes = createSceneSender(ctx);
  const bindings = new WeakMap(),
    cooldown = new WeakMap(),
    menus = new WeakMap();
  let nextButton = 1;
  const valid = (m) => online(world, m) && alive(m) && negotiated(m.client);
  function context(m, now) {
    const house = homeOf(ctx, m);
    const home = house && house.ownerSerial === m.serial ? house : null;
    const pad = ctx.houses?.houseAt?.(m.x, m.y, m.map) ? null : localPad(m, lab);
    const site = home ? homeRecord(ctx, home) : pad && world._livingWorld?.places?.yards[pad.id];
    const canEdit = !!home || (!!pad && canManage(world, pad, m, now));
    const spell = site?.spell && site.spellUntil > now ? site.spell : '';
    const logs = pad && !lab ? resourceStack(world, m, 1)?.serial : null;
    return { home, pad, site, canEdit, spell, logs, revision: site?.revision ?? 0 };
  }
  function check(m, ticket, now) {
    requireThat(valid(m) && m.client === ticket.client && ticket.until > now, 'That page has closed.');
    const current = context(m, now);
    requireThat(
      current.home === ticket.home &&
        current.pad === ticket.pad &&
        current.site === ticket.site &&
        current.revision === ticket.revision,
      stale,
    );
    if (current.site && current.pad)
      requireThat(
        current.site.parts.every((p) => partItem(ctx, p)),
        'A workshop piece has moved. Ask the steward to check the site.',
      );
    return current;
  }
  function magic(m, token, now) {
    const { home, pad, site, canEdit } = check(m, token, now);
    const rune = token.rune;
    requireThat(Object.hasOwn(wards, rune), 'Choose an inscription.');
    requireThat(home || (site && pad && (canEdit || (rune === 'rain' && site.phase === 'burning'))), denied);
    requireThat(site?.phase !== 'burning' || rune === 'rain', 'Quench the flames first.');
    const name = wards[rune][0];
    const record = home
      ? (site ??
        (places(world).homes[home.id] = {
          id: 'home-' + home.id,
          owner: m.serial,
          name: 'House enchantment',
          health: 100,
          phase: 'whole',
          radius: 5,
          history: [],
          revision: 0,
          parts: [],
          spell: '',
        }))
      : site;
    if (home) Object.assign(record, { x: m.x, y: m.y, z: m.z, map: m.map });
    if (record.phase === 'burning') {
      extinguish(world, record, label(m), now);
      if (pad) ctx.regionalScenes?.trace(record, 'ash', now);
    }
    if (pad && rune === 'bloom') ctx.regionalScenes?.trace(record, 'bloom', now);
    record.spell = rune;
    record.spellUntil = now + (lab ? 120_000 : 900_000);
    chronicle(world, record, label(m) + ' cast ' + name + '.', now);
    if (pad) repaint(ctx, record);
    return name + ' is active for ' + (lab ? 'two' : 'fifteen') + ' minutes.';
  }

  // Arming a rune does not spend resources or bypass a spell. The existing
  // engines emit these signals only at resolution. Consume a single binding,
  // even if a composite spell also emits a child event.
  function cast({ player: m }) {
    const token = bindings.get(m);
    if (!token) return;
    bindings.delete(m);
    if (!valid(m) || m.client !== token.client) return;
    try {
      const now = Date.now();
      inform(
        m,
        transaction(world, () => magic(m, token, now)),
      );
    } catch (e) {
      inform(m, e.message);
    }
  }
  const listeners = [world.events.on('spell:resolved', cast), world.events.on('schema:cast', cast)];

  function action(m, ticket, op, value, now) {
    const { home, pad, site, canEdit, spell } = check(m, ticket, now);
    requireThat(!(cooldown.get(m) > now), 'Wait a moment before the next change.');
    const who = label(m);
    if (op === 'enrol') {
      requireThat(pad && !site && canEdit, denied);
      establish(ctx, pad, m, now);
      return 'The yard is open. The first entry is in its chronicle.';
    }
    if (op === 'unbind') {
      bindings.delete(m);
      return 'The next spell will have no local inscription.';
    }
    if (op === 'bind' || op === 'rehearse') {
      requireThat(
        home || (site && pad && (canEdit || (value === 'rain' && site.phase === 'burning'))),
        denied,
      );
      requireThat(Object.hasOwn(wards, value), 'Choose an inscription.');
      const token = { ...ticket, rune: value, until: now + 60_000 };
      if (op === 'rehearse') {
        requireThat(lab && pad === EMBER, 'Rehearsals are only available in Ember Yard.');
        bindings.delete(m);
        return magic(m, token, now);
      }
      bindings.set(m, token);
      return 'Cast a spell here within 60 seconds to release ' + wards[value][0] + '.';
    }
    if (op === 'dispel') {
      requireThat(site && canEdit && site.spell, stale);
      site.spell = '';
      site.spellUntil = 0;
      chronicle(world, site, who + ' lifted the enchantment.', now);
      if (pad) repaint(ctx, site);
      return 'The enchantment fades.';
    }
    requireThat(site && pad, 'Stand within six tiles of the workshop.');
    const running = site.phase === 'burning' || site.phase === 'rebuilding';
    const sound = site.phase === 'whole';
    if (op === 'douse') {
      requireThat(site.phase === 'burning', 'The fire is already out.');
      extinguish(world, site, who, now);
      ctx.regionalScenes?.trace(site, 'ash', now);
      remember(world, m, 'Saved ' + site.name + ' from the flames.', now);
    } else if (op === 'repair') {
      requireThat(!running && !sound, 'Quench the fire or wait for the builders.');
      requireThat(
        lab || consume(world, m, 1, ticket.logs),
        'Bring five ordinary logs in one stack in your pack.',
      );
      site.phase = 'rebuilding';
      site.next = now + (lab ? 4000 : 45_000);
      chronicle(world, site, who + ' supplied timber for repairs.', now);
      remember(world, m, 'Helped rebuild ' + site.name + '.', now);
    } else {
      requireThat(canEdit, denied);
      if (op === 'hour') {
        requireThat(
          lab && pad === EMBER && [0, 7, 10, 12, 19, 23].includes(value),
          'Unknown rehearsal hour.',
        );
        site.clock = value;
        site.clockUntil = value ? now + 120_000 : 0;
        changed(world);
        return value
          ? 'Local shift for two minutes. Watch the workers walk.'
          : 'The town follows the shard clock.';
      }
      if (op === 'damage' || op === 'ignite') {
        requireThat(!running && site.health > 0 && spell !== 'sanctuary', 'The yard cannot take damage now.');
        requireThat(op !== 'ignite' || spell !== 'rain', 'Rain prevents new fires.');
        requireThat(!site.protectedUntil || site.protectedUntil <= now, 'The new beams are still settling.');
        const burning = op === 'ignite';
        site.health = Math.max(burning ? 1 : 0, site.health - (burning ? 5 : 25));
        site.phase = burning ? 'burning' : site.health ? 'damaged' : 'ruined';
        site.next = burning ? now + (lab ? 4000 : 45_000) : 0;
        chronicle(world, site, who + (burning ? ' lit a fire at the forge.' : ' damaged the workshop.'), now);
      } else if (op === 'restore') {
        requireThat(site.saved, 'Save a pattern first.');
        requireThat(lab || sound, 'Repair the workshop before restoring its design.');
        Object.assign(site, {
          stone: site.saved.stone,
          golden: site.saved.golden,
          health: 100,
          phase: 'whole',
          next: 0,
          spell: '',
          spellUntil: 0,
        });
        chronicle(world, site, who + ' restored the saved design.', now);
      } else if (op === 'reset') {
        requireThat(lab && pad === EMBER, 'Only the practice yard can be reset.');
        Object.assign(site, {
          stone: false,
          golden: false,
          health: 100,
          phase: 'whole',
          next: 0,
          spell: '',
          spellUntil: 0,
          clockUntil: 0,
          clock: 0,
        });
        chronicle(world, site, who + ' restored the original yard.', now);
      } else {
        requireThat(sound, 'Restore the workshop first.');
        if (op === 'save') {
          site.saved = { stone: site.stone, golden: site.golden, at: now };
          chronicle(world, site, who + ' saved the workshop design.', now);
        } else if (op === 'walls' || op === 'garden') {
          if (op === 'walls') site.stone = !site.stone;
          else site.golden = !site.golden;
          chronicle(
            world,
            site,
            who +
              ' chose ' +
              (op === 'walls'
                ? site.stone
                  ? 'stone pillars.'
                  : 'oak posts.'
                : site.golden
                  ? 'golden flowers.'
                  : 'a green hedge.'),
            now,
          );
        } else throw Error('Unknown workshop control.');
      }
    }
    repaint(ctx, site);
    return site.history[0].text;
  }

  function open(state, page = 'yard', notice = '') {
    const m = state.mobile;
    if (!valid(m))
      return state.sendSystemMessage?.('Use a living character with the NodeUO world.living feature.');
    const now = Date.now();
    const here = context(m, now);
    const token = { ...here, client: state, until: now + 90_000 };
    menus.set(state, token);
    const binding = bindings.get(m);
    const armed = binding?.client === state && binding.until > now ? wards[binding.rune][0] : '';
    const view = observe(ctx, state, now);
    const next = () => (nextButton = (nextButton % 0x3ffffffe) + 1);
    const g = displayLivingFolio({
      ...here,
      ...view,
      lab,
      page,
      notice,
      armed,
      now,
      next,
      hour: ctx.dayNight?.hourOfDay?.(now) ?? 12,
    });
    ctx.scriptRuntime.api.gumps.send(state, g.spec, (reply) => {
      if (menus.get(state) !== token || state.mobile !== m || !valid(m) || m.client !== state) return;
      menus.delete(state);
      const cmd = g.controls.get(reply?.buttonId);
      if (!cmd || Date.now() >= token.until) return;
      if (cmd.op === 'page') return open(state, cmd.value);
      let result;
      try {
        result = transaction(world, () => action(m, token, cmd.op, cmd.value, Date.now()));
        cooldown.set(m, Date.now() + (lab ? 250 : 800));
      } catch (e) {
        result = e.message;
      }
      open(state, page === 'confirm' ? 'yard' : page, result);
    });
  }
  function enter(m) {
    requireThat(valid(m) && lab, 'Connect with NodeUO world.living enabled in GM Land.');
    return transaction(world, () => establish(ctx, EMBER, m, Date.now()));
  }

  ctx.commands.register({
    name: 'living',
    access: 'Player',
    help: '[living opens the local workshop, residents, chronicle and magic.',
    run({ state }) {
      open(state);
    },
  });
  ctx.commands.register({
    name: 'relief',
    access: 'Player',
    help: '[relief tracks local repairs. Use [relief donate to supply five logs.',
    run({ state, args }) {
      relief(ctx, state.mobile, args?.[0]?.toLowerCase() === 'donate');
    },
  });
  const aurora = ctx.aurora = createAurora(ctx);
  const tides=ctx.tides=createTides(ctx,lab);
  const wildlife = createWildlife(ctx, lab);
  let sweep = 0;
  function tick(now = Date.now()) {
    const ledger = world._livingWorld?.places;
    if (ledger) {
      for (const yard of Object.values(ledger.yards)) {
        const previous = yard.phase;
        transaction(world, () => advanceYard(ctx, yard, now, lab));
        if (previous === 'burning' && yard.phase !== previous) {
          ctx.regionalScenes?.trace(yard, yard.phase === 'ruined' ? 'rubble' : 'ash', now);
        }
        if (!lab && previous === 'rebuilding' && yard.phase === 'whole') {
          yard.protectedUntil = now + 300_000;
          changed(world);
        }
      }
      if (now >= sweep) {
        sweep = now + 5_000;
        for (const [id, scene] of Object.entries(ledger.homes)) {
          const house = ctx.houses?.get?.(+id);
          if (homeRecord(ctx, house) !== scene) {
            delete ledger.homes[id];
            changed(world);
          } else if (scene.spell && scene.spellUntil <= now) {
            scene.spell = '';
            chronicle(world, scene, 'The enchantment faded.', now);
          }
        }
      }
    }
    recoverDistricts(ctx, now);
    wildlife(now);
    tickSong(world, now);
    tides.tick(now);
    scenes.tick(now);
  }
  return {
    open,
    enter,
    tick,
    dispose() {
      for (const cancel of listeners.splice(0)) cancel();
      ctx.commands.unregister('living');
      ctx.commands.unregister('relief');
      // Retire temporary actors and traces before the region registry goes away.
      if (ctx.regionalScenes === regions) suspendDirection(ctx);
      aurora.dispose();
      if (ctx.aurora === aurora) delete ctx.aurora;
      tides.dispose();
      if(ctx.tides===tides)delete ctx.tides;
      regions.dispose();
      if (ctx.regionalScenes === regions) delete ctx.regionalScenes;
    },
  };
}
