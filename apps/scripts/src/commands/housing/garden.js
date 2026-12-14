import { nearbyMobiles, sendToClientsNear } from '../../_spatial.js';
import { createMobile, destroyMobileBySerial } from '../../_mobiles.js';

const LIVESTOCK = new Set(['horse', 'llama', 'cow', 'sheep', 'goat', 'pig', 'chicken']);
const DIRECTIONS = { north: [0, -1], south: [0, 1], east: [1, 0], west: [-1, 0] };
const DAY = 86400_000;
const creature = pet => String(pet.kind ?? pet.definitionId ?? '').toLowerCase();

function breed(api, actor, species, patch, gardens, now) {
  if (!LIVESTOCK.has(species)) return 'Choose a species. ' + [...LIVESTOCK].join(', ');
  if (!patch || patch._owner !== actor.serial || patch._stage !== 2
      || !['wheat', 'carrot', 'heritage'].includes(patch._plant)) return 'Stand on your ripe wheat or carrot plot.';
  const pair = [...nearbyMobiles(api, actor, actor, 2)].filter(pet =>
    creature(pet) === species && pet.controlMaster === actor.serial && pet.controlled && !pet.isPlayer
    && !pet.summoned && !pet.summonedBy && !pet.summonedUntil && !pet._stabled && !pet.ghost
    && !pet.dead && pet.hp > 0 && pet.map === actor.map && Math.abs(actor.z - pet.z) <= 8);
  if (pair.length !== 2) return 'Bring exactly two of your own ' + species + ' within two paces.';
  if (pair.some(p => (p.nextBreedingAt ?? 0) > now)) return 'Allow a day between litters.';
  if (pair.some(p => (p.hunger ?? 20) < 10)) return 'Feed both animals before breeding.';
  const slots = Math.max(1, ...pair.map(p => p._followerCost || p.controlSlots || 1));
  if ((actor.followers ?? 0) + slots > (actor.followersMax ?? 5)) return 'You need another follower slot.';
  if (!api.ai?.attach) return 'The stable is unavailable.';
  const [a, b] = pair;
  const inherit = key => Math.max(1, Math.min(60, Math.floor(((a[key] ?? 10) + (b[key] ?? 10)) / 2)));
  const parent = Math.random() < 0.5 ? a : b;
  const data = {
    kind: species, name: 'a young ' + species, body: parent.body, hue: parent.hue,
    x: actor.x, y: actor.y, z: actor.z, map: actor.map,
    controlMaster: actor.serial, controlled: true, team: actor.serial, aiBehavior: 'pet',
    _listensToSpeech: true, _speechKeywords: ['all'], petCommand: 'follow',
    tameSince: now, bonded: false, hunger: 20, loyalty: 100,
    nextBreedingAt: now + DAY, controlSlots: slots, _followerCost: 0,
    hp: inherit('hpMax'), hpMax: inherit('hpMax'), str: inherit('str'), dex: inherit('dex'), int: inherit('int'),
    lineage: {
      parents: pair.map(p => ({ name: p.name, serial: p.serial })),
      generation: 1 + Math.max(...pair.map(p => p.lineage?.generation ?? 0)), breeder: actor.name, born: now,
    },
  };
  let child;
  const harvest = gardens.harvestPatch(patch, actor, now, () => {
    try {
      child = createMobile(api, data);
      if (!child) return false;
      if (api.ai.attach(child, 'pet', { command: 'follow', targetSerial: 0 }) === false) throw new Error('No pet AI');
      return true;
    } catch (error) {
      if (child) destroyMobileBySerial(api, child.serial);
      api.log?.('Livestock birth failed: ' + error.message);
      return false;
    }
  });
  if (!harvest) return 'The stable could not accept an animal. Your crop is safe.';
  child._followerCost = slots;
  actor.followers = (actor.followers ?? 0) + slots;
  api.world._pets?.add(child.serial);
  api.world.markEntityProperties?.(actor, 'mobile');
  for (const p of pair) {
    p.nextBreedingAt = now + DAY;
    api.world.markEntityProperties?.(p, 'mobile');
  }
  if (api.protocol?.mobileIncoming) sendToClientsNear(api, child, api.protocol.mobileIncoming(child));
  return 'A young ' + species + ' joins you. Generation ' + data.lineage.generation + '.';
}

export default function register(api) {
  const gardens = api.systems?.maginciaPlants;
  if (!api.commands || !gardens) return () => {};
  const help = '[garden rent|seed|water|cross|harvest|supply|breed|release|status|list';
  api.commands.register({
    name: 'garden', help, access: 'Player',
    run(ctx, args) {
      const journal = api.world.mutationJournal;
      const commit = () => tend(ctx, args);
      return journal?.withWorldMeta ? journal.withWorldMeta(commit) : commit();
    },
  });
  function tend(ctx, args) {
    const actor = ctx.sender;
    if (!actor) return;
    const say = message => ctx.state.sendSystemMessage(message);
    if (actor.dead || actor.ghost || actor.hp <= 0) return say('Only the living may tend the soil.');
    const action = String(args?.[0] ?? 'status').toLowerCase();
    const type = String(args?.[1] ?? '').toLowerCase();
    const now = Date.now();
    const world = api.world;
    const patch = gardens.patchAt(actor.x, actor.y, actor.map, world);
    gardens.grow(patch, now);
    const changed = result => {
      if (result) {
        world.mutationJournal?.markMetaDirty?.();
        world.markEntityProperties?.(actor, 'mobile');
      }
      return result;
    };
    switch (action) {
      case 'rent':
        return say(changed(gardens.rentHere(world, actor, now))
          ? 'Patch rented. Use [garden seed <type> or [garden list.'
          : 'Patch occupied or rent limit reached. You may hold twelve plots.');
      case 'release':
        return say(changed(gardens.releaseHere(world, actor)) ? 'Plot released.' : 'Release only an empty or withered plot you own.');
      case 'seed': {
        const planted = changed(gardens.plantSeed(patch, actor, type, now));
        if (planted && type === 'sapling') api.systems?.questChains?.recordAction?.(actor, 'use', 'sapling');
        return say(planted ? 'Seed planted (' + type + ').' : 'Cannot sow here. Use [garden list for your crops.');
      }
      case 'list':
        say('Crops: ' + gardens.seeds().filter(s => s !== 'heritage' || actor.coastalLegacy?.heritage).join(', '));
        say('Cross at 6h. Harvest at 12h. Water before 24h. All crops wither after 36h.');
        for (const p of gardens.listPatches(world).filter(p => p._owner === actor.serial)) {
          say('Facet ' + p.map + ' (' + p.x + ', ' + p.y + ')  ' + (p._plant ?? 'empty') + '  stage ' + p._stage);
        }
        return;
      case 'water':
        return say(changed(gardens.waterPatch(patch, actor, now)) ? 'Plot watered.' : 'Water a living crop on your plot.');
      case 'cross': {
        if (!Object.hasOwn(DIRECTIONS, type)) return say('Use [garden cross north|south|east|west');
        const [dx, dy] = DIRECTIONS[type];
        const other = gardens.patchAt(actor.x + dx, actor.y + dy, actor.map, world);
        return say(changed(gardens.pollinate(patch, other, actor, now))
          ? 'Cross-pollination succeeded. Yield increases by two.'
          : 'Cross a young crop with a different growing crop you own on the adjacent tile.');
      }
      case 'breed': return say(breed(api, actor, type, patch, gardens, now));
      case 'supply':
        return say(changed(gardens.supplyMarket(world, actor, now))
          ? 'Your crop supplies local merchants. Faster restocking for two hours.'
          : 'Donate a ripe local crop within a trading district that needs supplies.');
      case 'harvest': {
        const result = gardens.harvestPatch(patch, actor, now, crop => api.game.mobile.giveItem(actor, {
          itemId: crop.itemId, hue: crop.hue ?? 0, name: crop.name, amount: crop.count, movable: true,
        }));
        return say(changed(result) ? 'Harvested ' + result.count + ' × ' + result.name + '.'
          : 'You need a ripe crop and a backpack.');
      }
      case 'status': {
        const area = gardens.district(actor);
        if (area) say(area + ' market ' + (gardens.regionalMarket(world, actor, now)
          ? 'has fresh supplies.' : 'accepts crops with [garden supply.'));
        if (!patch) return say('No plot here. Use [garden rent. ' + help);
        return say('Plot ' + patch.x + ', ' + patch.y + ' | ' + (patch._plant ?? 'empty') +
          ' | stage ' + patch._stage + ' | water ' + Math.floor(patch._water * 100) + '%' +
          (patch._pollen ? ' | pollinated by ' + patch._pollen : ''));
      }
      default: return say(help);
    }
  }
  return () => api.commands.unregister('garden');
}
