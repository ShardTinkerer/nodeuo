// A portable, bounded public history for exceptional objects. It contains
// character names and deeds, never account IDs, prices or private locations.
import { childrenOf, createItem, destroyItem, isStackableItemId, setItemParent } from '../world/items.js';
import { canCarry, pileWeight } from '../world/weight.js';
import { notifyInventory, resolveBackpack } from './economy/market-delivery.js';

const clean = (s, max = 36) => Array.from(String(s ?? '').replace(/[\p{C}<>{}]/gu, '')
  .replace(/\s+/gu, ' ').trim()).slice(0, max).join('');
const label = i => clean(i.name || i.definitionId || 'Item ' + i.itemId.toString(16));
const name = m => clean(m.name, 24) || 'A traveller';
const live = (w, m) => !!m && m.client?.mobile === m && !m.client._closed
  && w.mobiles.get(m.serial) === m && !m.dead && !m.ghost && m.hp > 0;
const worn = (m, i) => i.parent === m.serial && i.layer >= 1 && i.layer < 25 && ![11, 16, 21].includes(i.layer);
const eligible = i => i.amount === 1 && !i.stackable && !isStackableItemId(i.itemId)
  && !i.gumpId && !i.isContainer && !i.lockedDown && i.movable !== false && !i.pages
  && ![0x2006, 0x0eed, 0x0eee, 0x0eef].includes(i.itemId);

function archival(world, actor, serial) {
  const item = world.items.get(serial);
  if (!item || !eligible(item)) return null;
  if (worn(actor, item)) return item;
  const pack = resolveBackpack(world, actor);
  return pack && item.parent === pack.serial ? item : null;
}

function note(world, item, kind, text, now) {
  const ledger = item._legend;
  ledger.entries.push({ kind, at: now, text: clean(text, 80) });
  if (ledger.entries.length > 12) ledger.entries.splice(1, 1); // retain origin
  ledger.revision++;
  world.markEntityProperties?.(item, 'item');
}
function start(world, item, actor, now) {
  if (item._legend || !eligible(item)) return;
  item._legend = { version: 1, revision: 0, bearer: actor.serial, entries: [], triumphs: 0 };
  const maker = item.makerMark || item.craftByName || item.crafter;
  if (maker && item.craftedAt > 0) {
    item._legend.signature = clean(maker, 24);
    note(world, item, 'made', 'Made by ' + item._legend.signature, item.craftedAt);
  } else note(world, item, 'bound', 'First recorded by ' + name(actor), now);
}
function title(item) {
  const history = item._legend;
  if (history?.triumphs >= 3) return label(item) + ' of the Third Watch';
  if (history?.recovered) return label(item) + ' of the Returned';
  if (history?.triumphs) return label(item) + ' of the Defiant';
  return label(item);
}
function portrait(item) {
  return {
    serial: item.serial, title: title(item), art: item.itemId, hue: item.hue,
    generation: item._legend?.generation ?? 0, signature: item._legend?.signature,
    revision: item._legend?.revision ?? 0, entries: structuredClone(item._legend?.entries ?? []),
  };
}
export function remember(world, actor, text, now) {
  const profile = actor._annals ??= {};
  const rows = profile.rows ??= [];
  rows.unshift({ text: clean(text, 80), at: now });
  rows.length = Math.min(20, rows.length);
  world.markEntityProperties?.(actor, 'mobile');
}
export function honour(world, actor, title, now) {
  const honours = (actor._annals ??= {}).honours ??= [];
  if (honours.includes(title)) return;
  honours.push(title);
  remember(world, actor, 'Earned the title ' + title, now);
}

export function museum(world) {
  return world._museum ??= { version: 1, exhibits: [], guild: [], memorials: [] };
}

function paragraphs(text) {
  // UO books use eight short lines per page. Split overlong words too.
  const lines = [];
  let line = '';
  for (const word of text.split(' ')) {
    if (line && line.length + 1 + word.length > 20) {
      lines.push(line);
      line = '';
    }
    if (word.length > 20) {
      const points = Array.from(word);
      while (points.length > 20) lines.push(points.splice(0, 20).join(''));
      line = points.join('');
    } else line = line ? line + ' ' + word : word;
  }
  if (line) lines.push(line);
  return lines;
}

function newsPages(world, actor, title, story, now) {
  const lines = [new Date(now).toISOString().slice(0, 10), ...paragraphs(title), '', ...paragraphs(story)];
  const recent = world._livingWorld?.news?.slice(0, 3) ?? [];
  if (recent.length) {
    lines.push('', 'From the ports');
    for (const entry of recent) lines.push(...paragraphs(entry.town + ' | ' + entry.text), '');
  }
  lines.push('Printed by', name(actor));
  const pages = [];
  while (lines.length > 0) pages.push(lines.splice(0, 8));
  return pages;
}

export function createLegends({ world, galleries, publicEvent }) {
  let busy = false;
  function craft({ crafter, result, player }) {
    const actor = crafter ?? player;
    const item = result?.item;
    if (!result?.ok || !actor?.isPlayer || !item || world.items.get(item.serial) !== item
        || !eligible(item) || item._legend) return;
    const now = Date.now();
    item._legend = { version: 1, revision: 0, bearer: actor.serial, entries: [], triumphs: 0,
      signature: name(actor) };
    note(world, item, 'made', (result.exceptional ? 'Masterwork by ' : 'Made by ') + name(actor), now);
    if (result.exceptional) {
      remember(world, actor, 'Completed a masterwork, ' + label(item), now);
      honour(world, actor, 'Master of the Forge', now);
    }
  }
  function reforge({ item, actor }) {
    if (!actor || !item || !eligible(item) || world.items.get(item.serial) !== item) return;
    const now = Date.now();
    start(world, item, actor, now);
    note(world, item, 'reforged', 'Reforged by ' + name(actor), now);
  }
  function transfer({ item, parent }) {
    const ledger = item._legend;
    if (!ledger || parent == null) return;
    const now = Date.now();
    let container = world.items.get(parent);
    if (container?.itemId === 0x2006) {
      if (!ledger.lost) {
        ledger.lost = true;
        note(world, item, 'lost', 'Lost at the fall of its keeper', now);
      }
      return;
    }
    // Holding an item on the cursor or moving it into a trade escrow does
    // not make the mover the new owner. Wait for a backpack placement.
    for (let depth = 0; container && depth < 32; depth++) {
      if (container.layer === 21) {
        const owner = world.mobiles.get(container.parent);
        if (!owner?.isPlayer || (!ledger.lost && ledger.bearer === owner.serial)) return;
        if (ledger.lost) {
          ledger.lost = false;
          ledger.recovered = true;
          note(world, item, 'returned', 'Recovered by ' + name(owner), now);
          remember(world, owner, 'Recovered ' + label(item), now);
        } else note(world, item, 'keeper', 'Entrusted to ' + name(owner), now);
        ledger.bearer = owner.serial;
        return;
      }
      container = world.items.get(container.parent);
    }
  }
  function killed({ victim, killer }) {
    if (!victim) return;
    const now = Date.now();
    if (victim.isPlayer) {
      remember(world, victim, 'Passed into the spirit world.', now);
      return;
    }
    if (!killer?.isPlayer || victim.controlMaster || victim.vendorKind || victim.summoned
      || victim.isSummoned || victim._summonExpiresAt || victim === killer
      || !(victim.hpMax >= 300 || victim._worldBoss || victim._champion || victim._doomBoss)) return;
    const deed = 'Defeated ' + name(victim) + ' with ' + name(killer);
    remember(world, killer, 'Triumphed over ' + name(victim), now);
    honour(world, killer, 'Keeper of the Watch', now);
    if (!(killer._annals.lastTriumph > now - 60_000)) {
      killer._annals.lastTriumph = now;
      publicEvent(killer, name(killer) + ' defeated ' + name(victim) + '.', now);
    }
    for (const item of childrenOf(world, killer.serial)) {
      if (!item._legend || !worn(killer, item)) continue;
      item._legend.triumphs++;
      note(world, item, 'triumph', deed, now);
    }
  }
  function inventory(actor) {
    const result = [];
    for (const item of childrenOf(world, actor.serial)) {
      if (worn(actor, item) && eligible(item)) result.push(portrait(item));
    }
    const pack = resolveBackpack(world, actor);
    if (pack) {
      for (const item of childrenOf(world, pack.serial)) {
        if (eligible(item)) result.push(portrait(item));
      }
    }
    return result.sort((a, b) => b.revision - a.revision || a.serial - b.serial);
  }
  function archives(actor, section) {
    const gallery = world._museum;
    if (section === 'personal') return structuredClone(actor._annals?.rows ?? []);
    if (section === 'guild') {
      const guild = actor._guild;
      if (!guild?.members?.has(actor.serial)) return [];
      return (gallery?.guild ?? []).filter(e => e.guild === guild.name && e.members.includes(actor.serial))
        .map(({ at, text }) => ({ at, text }));
    }
    if (section === 'memorials') return (gallery?.memorials ?? []).map(({ at, text }) => ({ at, text }));
    // Museum entries are frozen historical copies. Exposing a serial or
    // looking up the current owner here would turn this into a tracker.
    return (gallery?.exhibits ?? []).map(({ title, art, hue, entries, author, at, signature, generation }) =>
      ({ title, art, hue, entries: structuredClone(entries), author, at, signature, generation }));
  }
  function heirs(actor) {
    const account = String(actor?.accountName ?? '').toLowerCase();
    if (!account || !live(world, actor)) return [];
    return (actor.client.account?.characters ?? []).slice(0, 7)
      .map(row => world.mobiles.get(row?.mobileSerial))
      .filter(m => m?.isPlayer && m !== actor && !m.client && !m.dead && !m.ghost && m.hp > 0 &&
        String(m.accountName ?? '').toLowerCase() === account)
      .map(m => ({ serial: m.serial, name: name(m) }));
  }
  function inherit(actor, item, req, now) {
    if (!item._legend || !heirs(actor).some(h => h.serial === req.heir)) return 'The heir is no longer available.';
    const heir = world.mobiles.get(req.heir);
    const original = resolveBackpack(world, actor);
    const destination = resolveBackpack(world, heir);
    if (!original || item.parent !== original.serial || item.layer || item.lockedDown || item.blessed ||
      item.accountBound || item.newbied || item.insured || item.questItem || item.isQuestItem || item.questId ||
      item._artifact || item.boundAccount || item.nontransferable || item.soulbound || item.script ||
      world._childrenByParent?.get(item.serial)?.size) return 'Only a plain, transferable heirloom in your backpack may pass to an heir.';
    if (!destination || !canCarry(world, heir, pileWeight(item)) ||
      (world._childrenByParent?.get(destination.serial)?.size ?? 0) >= 125) return 'The heir needs room in their backpack.';
    setItemParent(world, item, destination.serial);
    item.x = 50;
    item.y = 50;
    item.z = 0;
    item.map = heir.map;
    const history = item._legend;
    history.generation = Math.min(10000, (history.generation ?? 0) + 1);
    note(world, item, 'inheritance', name(actor) + ' passed this heirloom to ' + name(heir), now);
    remember(world, actor, 'Entrusted ' + label(item) + ' to ' + name(heir), now);
    remember(world, heir, 'Inherited ' + label(item) + ' from ' + name(actor), now);
    notifyInventory(actor, item, true);
    return 'The original heirloom is now in the backpack of ' + name(heir) + '.';
  }
  function publish(actor, req, now) {
    if (req.action === 'title') {
      const ledger = actor._annals ??= {};
      if (req.title && !ledger.honours?.includes(req.title)) return 'This title has not been earned.';
      ledger.epithet = req.title || null;
      world.markEntityProperties?.(actor, 'mobile');
      return req.title ? 'You now bear the title ' + req.title + '.' : 'Your title has been put away.';
    }
    if (req.action === 'guild') {
      const guild = actor._guild;
      if (!guild?.members?.has(actor.serial)) return 'Join a guild first.';
      if (guild.members.size > 256) return 'This guild is too large for a private edition.';
      const row = actor._annals?.rows?.find(r => r.at === req.at && r.text === req.text);
      if (!row) return 'This personal record has changed.';
      const board = museum(world).guild;
      if (board.some(r => r.author === actor.serial && r.guild === guild.name && r.source === row.at)) {
        return 'Already written in the guild chronicle.';
      }
      board.unshift({ guild: guild.name, members: [...guild.members], author: actor.serial,
        at: now, source: row.at, text: name(actor) + ' | ' + row.text });
      board.length = Math.min(board.length, 100);
      world.mutationJournal?.markMetaDirty?.();
      return 'Recorded for the current guild members.';
    }
    if (req.action === 'memorial') {
      const entry = actor._annals?.rows?.find(r => r.at === req.at && r.text === 'Passed into the spirit world.');
      if (!entry) return 'No matching death in your journal.';
      const board = museum(world).memorials;
      const old = board.findIndex(r => r.author === actor.serial);
      if (old >= 0) board.splice(old, 1);
      const place = galleries.memorial(actor);
      board.unshift({ author: actor.serial, town: place, at: entry.at, text: name(actor) + ' | Returned from beyond the veil' });
      board.length = Math.min(board.length, 60);
      if (place) publicEvent(actor, 'A memorial was dedicated to ' + name(actor) + '.', now);
      world.mutationJournal?.markMetaDirty?.();
      return 'Your name is inscribed on the public memorial' + (place ? ' in ' + place : '') + '.';
    }
    if (req.action === 'withdraw') {
      const gallery = museum(world);
      gallery.exhibits = gallery.exhibits.filter(e => e.curator !== actor.serial);
      gallery.memorials = gallery.memorials.filter(e => e.author !== actor.serial);
      galleries.refresh();
      world.mutationJournal?.markMetaDirty?.();
      return 'Your public exhibits and memorial have been withdrawn.';
    }
    const item = archival(world, actor, req.serial);
    if (!item || (item._legend?.revision ?? 0) !== req.revision) return 'This item has moved or changed.';
    if (req.action === 'inherit') return inherit(actor, item, req, now);
    if (req.action === 'start' && !item._legend) {
      start(world, item, actor, now);
      remember(world, actor, 'Began the record of ' + label(item), now);
      return 'The first page of its history has been written.';
    }
    if (req.action !== 'exhibit' || !item._legend) return 'Unavailable.';
    const board = museum(world).exhibits;
    const old = board.findIndex(e => e.curator === actor.serial && e.object === item.serial);
    if (old >= 0) board.splice(old, 1);
    if (board.filter(e => e.curator === actor.serial).length >= 3) return 'Three exhibits per curator. Withdraw them first.';
    const copy = portrait(item);
    board.unshift({ curator: actor.serial, object: item.serial, at: now, author: name(actor),
      title: copy.title, art: copy.art, hue: copy.hue, generation: copy.generation, signature: copy.signature, entries: copy.entries });
    board.length = Math.min(board.length, 60);
    world.mutationJournal?.markMetaDirty?.();
    return 'A copy of this history is on public display. Keep the original.';
  }
  function print(actor, req, now) {
    const guild = req.action === 'guildbook' ? actor._guild : null;
    const editions = guild?.members?.has(actor.serial) ? (world._museum?.guild ?? [])
      .filter(r => r.guild === guild.name && r.members.includes(actor.serial)).slice(0, 12) : [];
    if (req.action === 'guildbook' && !editions.length) return 'Share a memory with your guild first.';
    const heading = guild ? clean(guild.name, 16) + ' Chronicle' : clean(req.title, 28);
    const article = clean(req.article, 180);
    if (!guild && (!heading || !article)) return 'A headline and article are required.';
    if (actor._annals?.pressAt > now - 10_000) return 'The press is still cooling.';
    const pack = resolveBackpack(world, actor);
    if (!pack || !canCarry(world, actor, 1)) return 'Make room in your backpack.';
    const scroll = [...childrenOf(world, pack.serial)].find(i =>
      ((i.itemId === 0x0e34 && (!i.definitionId || i.definitionId === 'blank-scroll'))
        || (i.itemId === 0x0ef3 && (i.definitionId === 'scroll-blank' || i.definitionId === 'BlankScroll')))
      && i.parent === pack.serial && i.amount >= 1 && !i.lockedDown && i.movable !== false
      && !i.script && !i.hue && !i.questItem && !i.isQuestItem && !i.questId
      && !i.gumpId && !i.blessed && !i.insured && !i.newbied && !i.accountBound
      && !i._legend && !i._artifact && !i.customSpellId && !i.schemaSpellId
      && !world._childrenByParent?.get(i.serial)?.size);
    if (!scroll) return 'Put a plain blank scroll in your backpack first.';
    const pages = guild ? editions.map(r => [new Date(r.at).toISOString().slice(0, 10), ...paragraphs(r.text)].slice(0, 8))
      : newsPages(world, actor, heading, article, now);
    const paper = createItem(world, {
      name: heading, itemId: 0x0ff1, hue: 0x0489, title: heading,
      author: name(actor), pages,
      ...(guild ? { _guildSeal: { name: guild.name, pages: editions.map(r => [...r.members]) } } : {}),
      writable: false, readOnly: true, script: 'readable-book', weight: 1, stackable: false,
      parent: pack.serial, x: 50, y: 50, z: 0, map: actor.map,
    });
    if (!paper) return 'The press failed. Your scroll is intact.';
    if (scroll.amount === 1) destroyItem(world, scroll.serial);
    else {
      scroll.amount--;
      world.markEntityProperties?.(scroll, 'item');
    }
    remember(world, actor, 'Printed ' + heading, now);
    actor._annals.pressAt = now;
    notifyInventory(actor, scroll, !world.items.has(scroll.serial));
    notifyInventory(actor, paper);
    return guild ? 'A sealed guild volume has been printed.' : 'One signed, tradeable edition has been printed.';
  }

  function record(actor, request, now = Date.now()) {
    if (busy || !live(world, actor) || !request) return 'This record is unavailable.';
    busy = true;
    try {
      const commit = () => ['print','guildbook'].includes(request.action) ? print(actor, request, now) : publish(actor, request, now);
      return world.mutationJournal?.withWorldMeta ? world.mutationJournal.withWorldMeta(commit) : commit();
    } finally { busy = false; }
  }
  return { craft, reforge, transfer, killed, archives, inventory, record, heirs };
}
