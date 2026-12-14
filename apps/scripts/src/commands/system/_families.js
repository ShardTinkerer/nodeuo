// Short, character-specific apprenticeships. The only shared record is a
// capped public rumour roll. No private dialogue or account identifier is
// copied onto NPCs, even when thousands of players meet the same family.
import { itemBySerial, mobileBySerial } from '../../_entities.js';
import { nearbyMobiles } from '../../_spatial.js';
import { readTown, residentOf } from './_council.js';

export const FAMILY = [
  {
    name: 'Owyn', town: 'Yew', x: 643, y: 855, recipe: 36001, product: 'Gears',
    introduction: 'My sister Annette wants our last pearl sold.',
    motive: 'I need it for a signal lamp to guide the fishing fleet.',
    secret: 'I pledged our workshop to buy flour for the crews.',
    reply: 'I took the pledge. Those families were hungry.',
  },
  {
    name: 'Annette', town: 'Vesper', x: 2875, y: 700, recipe: 36007, product: 'Beacon prism',
    introduction: 'My brother Owyn promised a lamp he cannot afford.',
    motive: 'I must protect the savings of our dockworkers.',
    secret: 'I sold a gem to cover the debt on his workshop.',
    reply: 'I paid his debt. I did not tell our workers.',
  },
  {
    name: 'Lavinia', town: 'Magincia', x: 3712, y: 2120,
    introduction: 'My niece and nephew kept two different ledgers.',
    motive: 'I want a fair account before I break the seal.',
  },
];

const empty = () => ({ version: 1, revision: 0, phase: 'open', trust: [0, 0, 0], memory: [] });
const save = (api, actor, record) => {
  record.revision++;
  actor.harbourKin = record;
  api.world.markEntityProperties?.(actor, 'mobile');
};
const remember = (record, line) => {
  record.memory.unshift(line);
  record.memory.length = Math.min(8, record.memory.length);
};
const living = (api, actor) => actor?.isPlayer && actor.client?.mobile === actor && !actor.client._closed
  && !actor.dead && !actor.ghost && actor.hp > 0 && mobileBySerial(api, actor.serial) === actor;

export function contact(api, actor) {
  if (actor?.map !== 1 || actor.dead || actor.ghost) return null;
  for (const npc of nearbyMobiles(api, actor, actor, 4)) {
    if (!npc._regionalId || npc.isPlayer || npc.dead || npc.ghost || npc.hp <= 0
        || npc.map !== actor.map || Math.abs(actor.z - npc.z) > 16) continue;
    const id = FAMILY.findIndex(m => npc._regionalId === m.town + ' ' + m.name);
    if (id !== -1) return { id, channel: 'In person' };
  }
  // Existing saves may predate the regional NPC placements. Each family
  // has a correspondence point reachable without respawning any NPCs.
  const id = FAMILY.findIndex(m => Math.max(Math.abs(m.x - actor.x), Math.abs(m.y - actor.y)) <= 9);
  return id === -1 ? null : { id, channel: 'By letter' };
}

function references(api, actor) {
  if (actor.vesperRenown?.marks > 0) return 'the watch of Vesper';
  if (actor.commissionBook?.wins > 0) return 'the Wayfarers’ Exchange';
  if (actor.coastalLegacy?.found?.length >= 3) return 'the Amber Register';
  for (const { town } of FAMILY) {
    if (residentOf(readTown(api.world, town), actor)?.renown > 0) return town + ' council';
  }
  return null;
}

export function conversation(api, actor) {
  const record = actor.harbourKin ?? empty();
  const here = contact(api, actor);
  const local = FAMILY[here?.id];
  const next = record.phase === 'rival' ? 1 - record.teacher
    : record.phase === 'verdict' ? 2 : record.teacher;
  const lines = [];
  const choices = [];
  const add = (action, label, serial) => choices.push({ action, label, serial });
  if (local) {
    lines.push(local.introduction, local.motive);
  } else {
    lines.push('Find the siblings on Trammel or write at their desks.',
      'Stand by a family member or within nine tiles of a desk.');
  }
  if (record.phase === 'open') {
    lines.push('Choose Owyn or Annette as your first teacher.');
    if (local?.recipe) add('enrol', 'Study ' + local.product);
  } else if (record.phase === 'lesson') {
    const teacher = FAMILY[next];
    lines.push('Master ' + teacher.name + ' needs you to craft ' + teacher.product + '.',
      'Stay near the master or desk. Use [craft ' + teacher.recipe + '.',
      teacher.recipe === 36007 ? 'Tinker tools, two iron ingots and one black pearl.' : 'Bring tinkering tools and two iron ingots.');
    if (here?.id === next) add('leave', 'End apprenticeship');
  } else if (record.phase === 'rival') {
    lines.push(FAMILY[record.teacher].name + ' confided in you.',
      FAMILY[record.teacher].secret, 'Visit ' + FAMILY[next].name + ' in ' + FAMILY[next].town + '.');
    if (here?.id === next) {
      add('share', 'Share the secret');
      add('protect', 'Keep confidence');
    }
  } else if (record.phase === 'verdict') {
    const witness = references(api, actor);
    const reconcile = record.trust[0] > 0 && record.trust[1] > 0 || witness;
    lines.push('Ask Lavinia to hear the case in Magincia.');
    if (witness) lines.push('Your witness is ' + witness + '.');
    else if (!reconcile) lines.push('Win a civic reference with [council or [vesper.');
    lines.push('Peace opens both seals. Testimony opens one civic seal.');
    if (here?.id === 2) {
      if (reconcile) add('peace', 'Reconcile them');
      add('testify', 'Publish accounts');
    }
  } else {
    const peace = record.outcome === 'peace';
    const allowed = local?.recipe && record.trust[here.id] > 0;
    lines.splice(0, 2, peace ? 'The siblings share a workshop once more.'
      : 'The public accounts protect the workers’ savings.',
    peace ? 'Owyn and Annette both recognise your work.'
      : FAMILY[record.teacher].name + ' will no longer certify your work.');
    if (allowed) {
      lines.push('Make your own ' + local.product + ' and put it in your pack.',
        'Certifying changes its name and colour permanently.');
      const item = sealCandidate(api, actor, local.recipe);
      if (item) add('seal', 'Seal 0x' + item.serial.toString(16).toUpperCase(), item.serial);
      else lines.push('No unsigned work found. Use [craft ' + local.recipe + '.');
    } else {
      const host = FAMILY[1 - record.teacher];
      lines.push('Seek ' + host.name + ' in ' + host.town + ' for a maker’s seal.');
    }
  }
  return { here, local, record, lines, choices };
}

function sealCandidate(api, actor, recipe) {
  const pack = api.game?.inventory?.findBackpack?.(actor);
  if (!pack) return null;
  for (const item of api.game.inventory.childrenOf(pack.serial)) {
    if (item.parent === pack.serial && item.craftRecipeId === recipe && item.crafterSerial === actor.serial
        && item.amount === 1 && !item._engravedName && !item._artifact && !item.insured
        && !item.blessed && !item.accountBound && item.movable !== false && !item.lockedDown) return item;
  }
  return null;
}

export function completeLesson(api, event) {
  const actor = event?.player ?? event?.crafter;
  const record = actor?.harbourKin;
  if (record?.phase !== 'lesson' || !event?.result?.ok || !living(api, actor)) return false;
  const teacher = FAMILY[record.teacher];
  const item = event.result.item;
  if (!teacher || !item || item.crafterSerial !== actor.serial || item.craftRecipeId !== teacher.recipe
      || event.recipe?.id !== teacher.recipe || itemBySerial(api, item.serial) !== item
      || !api.game.inventory.isInPack(item, actor) || contact(api, actor)?.id !== record.teacher) return false;
  record.phase = 'rival';
  record.trust[record.teacher] = 2;
  remember(record, teacher.name + ' entrusted you with a family secret.');
  save(api, actor, record);
  actor.client.sendSystemMessage('Apprenticeship complete. Open [mentor to hear your teacher’s secret.');
  return true;
}

function resolveCase(api, actor, record, decision) {
  const peace = decision === 'peace';
  record.phase = 'settled';
  record.outcome = decision;
  record.trust[record.teacher] = peace ? 3 : -2;
  record.trust[1 - record.teacher] = peace ? 3 : 2;
  record.trust[2] = peace ? 2 : 3;
  const tale = peace ? 'A family workshop reopens on the coast.' : 'The harbour ledgers are open to every worker.';
  remember(record, tale);
  const roll = api.world._harbourRumors ??= { version: 1, lines: [] };
  roll.lines.unshift({ at: Date.now(), tale, name: String(actor.name ?? 'Traveler').replace(/[<>{}\p{C}]/gu, '').slice(0, 24) });
  roll.lines.length = Math.min(16, roll.lines.length);
  api.world.mutationJournal?.markMetaDirty?.();
}

export function respond(api, actor, response) {
  if (!living(api, actor)) return 'Return in person to continue your lesson.';
  const { action, revision, id, serial } = response;
  const { here, choices, record, local } = conversation(api, actor);
  if (!here || here.id !== id || record.revision !== revision || !choices.some(c => c.action === action)) {
    return 'This conversation has changed. Check your location and refresh.';
  }
  if (action === 'enrol') {
    record.phase = 'lesson';
    record.teacher = id;
    remember(record, 'You took an apprenticeship with ' + local.name + '.');
  } else if (action === 'leave') {
    delete record.teacher;
    record.phase = 'open';
    remember(record, 'You left the workshop before finishing your lesson.');
  } else if (action === 'share' || action === 'protect') {
    record.phase = 'verdict';
    record.trust[record.teacher] += action === 'share' ? -1 : 1;
    record.trust[id] = action === 'share' ? 2 : -1;
    remember(record, action === 'share' ? local.name + ' | ' + local.reply : 'You kept your master’s confidence.');
  } else if (action === 'seal') {
    const item = sealCandidate(api, actor, local.recipe);
    if (!item || item.serial !== serial) return 'The selected work has moved. Refresh the workshop.';
    const peace = record.outcome === 'peace';
    item._engravedName = (peace ? 'Family seal of ' : 'Civic seal of ') + local.name;
    item.name = local.product + ' | ' + item._engravedName;
    item._engravedBy = actor.serial;
    item.stackable = false;
    item.hue = peace ? 0x0481 : 0x0489;
    api.world.markEntityProperties?.(item, 'item');
    remember(record, local.name + ' certified your ' + local.product + '.');
    if (api.protocol?.containerContentUpdate) actor.client.send?.(api.protocol.containerContentUpdate(item, item.parent));
  } else resolveCase(api, actor, record, action);
  save(api, actor, record);
  return record.memory[0];
}
