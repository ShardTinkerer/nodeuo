// ServUO `BaseEscortable` context entries:
// `AcceptEscortEntry`, `AbandonEscortEntry`, `AskDestinationEntry`,
// plus its `DeleteTimer` timeout, adapted to chat commands for the web client.

import { resolveMobileArg } from '../commands/_targeting-helpers.js';
import { allMobiles } from '../_spatial.js';
import { mobileBySerial } from '../_entities.js';
import { approach, distance } from './ai/_pursuit.js';

const BEHAVIOR = 'ml-escort';
const alive = (mob) => mob && !mob.ghost && !mob.dead && mob.hp > 0;
const sameLayer = (a, b) =>
  a.map === b.map && (a.nodeUOWorldLayer || 'base') === (b.nodeUOWorldLayer || 'base');
const regionId = (name) => String(name).trim().toLowerCase().replace(/\s+/g, '-');

function inside(api, mob, region) {
  const regions = api.regions.at(mob.map, mob.x, mob.y);
  return regions.some((r) => regionId(r.name) === regionId(region));
}

function escortQuestFor(api, npc) {
  const quests = api.mlQuests.listQuests();
  return quests.find(
    (q) => q.giverKind && [npc.kind, npc.npcKind, npc.vendorKind].includes(q.giverKind) && escortObjective(q),
  );
}

function escortObjective(def) {
  return def?.objectives?.find?.((o) => o.type === 'escort') ?? null;
}

function progress(player, npc) {
  return player?.mlQuests?.find((q) => q.id === npc.escortQuestId);
}

function attachEscortAI(api, npc, q) {
  // Older saves bound escortables to the pet AI. They should never count as
  // followers or respond to the owner's combat and release orders.
  if (npc.controlMaster === npc.escortMasterSerial) {
    npc.controlMaster = 0;
    npc.petCommand = null;
    npc._listensToSpeech = false;
    npc._speechKeywords = [];
    api.world._pets?.delete(npc.serial);
  }
  const previous = api.ai.bindings.get(npc.serial)?.behavior ?? npc.aiBehavior;
  if (q && previous && previous !== BEHAVIOR && previous !== 'pet') q.escortPreviousBehavior ??= previous;
  npc.aiBehavior = BEHAVIOR;
  api.ai.attach(npc, BEHAVIOR);
}

function release(api, npc, q) {
  npc.escortMasterSerial = 0;
  npc.escortQuestId = null;
  npc.escortDestination = null;
  npc.escortAcceptedAt = 0;
  npc.escortExpiresAt = 0;
  const previous = q?.escortPreviousBehavior;
  npc.aiBehavior = api.ai.behaviors.has(previous) ? previous : 'wander';
  if (api.ai.behaviors.has(npc.aiBehavior)) api.ai.attach(npc, npc.aiBehavior);
  else api.ai.detach(npc);
}

function follow(api, ctx, npc, state) {
  const player = mobileBySerial(api, npc.escortMasterSerial);
  const q = progress(player, npc);
  if (!q || q.completed || q.turnedIn || (q.escortSerial && q.escortSerial !== npc.serial)) {
    release(api, npc, q);
    return;
  }
  if (npc.escortExpiresAt <= ctx.now) {
    api.mlQuests.abandon(player, q.id);
    release(api, npc, q);
    player.client?.sendSystemMessage?.('Your escort has timed out.');
    return;
  }
  if (
    !alive(npc) ||
    !alive(player) ||
    !player.client ||
    !sameLayer(player, npc) ||
    distance(npc, player) > 18
  )
    return;
  const dest = npc.escortDestination;
  if (
    distance(npc, player) <= 3 &&
    Math.abs(player.z - npc.z) <= 8 &&
    inside(api, player, dest) &&
    inside(api, npc, dest)
  ) {
    const advanced = api.mlQuests.trackEscortArrive(player, dest, q.id);
    if (advanced.length) {
      release(api, npc, q);
      player.client.sendSystemMessage?.(
        q.completed
          ? `Escort complete. Claim your reward with [mlquest turn ${q.id}`
          : 'Your escort has arrived.',
      );
    }
    return;
  }
  approach(api, ctx, npc, state, player);
}

function acceptEscort(api, player, npc, say) {
  if (
    !alive(npc) ||
    !alive(player) ||
    npc.client ||
    npc.isPlayer ||
    npc.hidden ||
    npc.controlMaster ||
    npc.escortMasterSerial ||
    !sameLayer(player, npc) ||
    distance(player, npc) > 3 ||
    Math.abs(player.z - npc.z) > 8
  ) {
    say('Choose an available escort nearby.');
    return;
  }
  const def = escortQuestFor(api, npc);
  const obj = escortObjective(def);
  if (!def || !obj) {
    say('That NPC has no escort destination.');
    return;
  }
  if (obj.fromRegion && !inside(api, npc, obj.fromRegion)) {
    say(`This escort starts in ${obj.fromRegion}.`);
    return;
  }
  const offered = api.mlQuests.offer(player, def.id);
  if (!offered.ok) {
    say(`Cannot accept escort: ${offered.reason}.`);
    return;
  }
  npc.escortMasterSerial = player.serial;
  npc.escortQuestId = def.id;
  npc.escortDestination = obj.toRegion;
  npc.escortAcceptedAt = Date.now();
  npc.escortExpiresAt = Date.now() + 30 * 60 * 1000;
  npc.servuoClasses ??= [
    'BaseEscortable',
    'AcceptEscortEntry',
    'AbandonEscortEntry',
    'AskDestinationEntry',
    'DeleteTimer',
  ];
  const q = progress(player, npc);
  q.escortSerial = npc.serial;
  attachEscortAI(api, npc, q);
  say(`${npc.name ?? 'The escort'} will follow you to ${obj.toRegion}.`);
}

function abandonEscort(api, player, npc, say) {
  if (npc.aiBehavior !== BEHAVIOR || npc.escortMasterSerial !== player.serial) {
    say('That escort is not following you.');
    return;
  }
  const q = progress(player, npc);
  if (q && (!q.escortSerial || q.escortSerial === npc.serial)) api.mlQuests.abandon(player, q.id);
  release(api, npc, q);
  say(`${npc.name ?? 'The escort'} stops following you.`);
}

function destinationEscort(_api, _player, npc, say) {
  const dest = npc.escortDestination;
  say(
    dest ? `${npc.name ?? 'The escort'} wants to go to ${dest}.` : 'That escort has no active destination.',
  );
}

export default function register(api) {
  if (!api.commands || !api.mlQuests || !api.ai || !api.regions) return () => {};

  api.ai.registerBehavior({
    name: BEHAVIOR,
    tick: (ctx, mob, state) => follow(api, ctx, mob, state),
  });
  for (const mob of allMobiles(api)) {
    if (!mob.escortMasterSerial || !mob.escortQuestId) continue;
    // Quest chains such as Haochi's Trials own their own escort behaviors.
    const q = progress(mobileBySerial(api, mob.escortMasterSerial), mob);
    if (q || mob.aiBehavior === BEHAVIOR) attachEscortAI(api, mob, q);
  }

  api.commands.register({
    name: 'escort',
    help: '[escort accept|abandon|destination [npcSerial]',
    access: 'Player',
    run(ctx, args) {
      const action = String(args?.[0] ?? 'destination').toLowerCase();
      resolveMobileArg(
        api,
        ctx,
        1,
        (npc) => {
          if (!npc) return;
          const say = (msg) => ctx.state?.sendSystemMessage?.(msg);
          if (action === 'accept') acceptEscort(api, ctx.sender, npc, say);
          else if (action === 'abandon') abandonEscort(api, ctx.sender, npc, say);
          else destinationEscort(api, ctx.sender, npc, say);
        },
        { promptText: 'Target the escort NPC.' },
      );
    },
  });

  return () => {
    api.commands.unregister('escort');
    api.ai.unregisterBehavior(BEHAVIOR, { detach: false });
  };
}
