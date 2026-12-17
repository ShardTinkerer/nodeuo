// A bank is an equipped layer, including the box created along with a new
// character. The session map is a compatibility hint, never a source of funds.
import { childrenOf, descendantsOf, findBackpack } from './_inventory.js';
import { itemBySerial } from './_entities.js';
import { createItem, destroyItemBySerial } from './_items.js';

import { nearbyMobiles } from './_spatial.js';

const GOLD = 0x0eed;
const BANK = 0x1d;
const PILE = 60_000;

export function canBank(api, state) {
  const mob = state.mobile;
  const level = (state.account ?? mob.client?.account)?.accessLevel;
  if (level === 'GM' || level === 'Admin') return true;
  if ((mob.criminalUntil ?? 0) > Date.now()) {
    state.sendSystemMessage?.('Thou art a criminal and cannot bank.');
    return false;
  }
  for (const other of nearbyMobiles(api, mob, mob, 10)) {
    if (
      [other.kind, other.role, other.npcRole, other.vendorKind, other.behavior, other.aiBehavior].some(
        (value) => String(value ?? '').toLowerCase() === 'banker',
      )
    )
      return true;
  }
  state.sendSystemMessage?.('You must be near a banker to use the bank.');
  return false;
}

function settle(api, action) {
  const journal = api.world.mutationJournal;
  return journal?.withEntities ? journal.withEntities(action) : action();
}

export function bankBox(api, owner, create = true) {
  return settle(api, () => resolveBox(api, owner, create));
}

function resolveBox(api, owner, create) {
  const boxes = [...childrenOf(api, owner)].filter((it) => it.layer === BANK && it.parent === owner.serial);
  let box = boxes[0];
  if (!box && create) {
    box = createItem(api, {
      itemId: 0x09ab,
      hue: 0x32,
      parent: owner.serial,
      layer: BANK,
      gumpId: 0x004a,
      name: `${owner.name}'s bank box`,
      x: 0,
      y: 0,
      z: 0,
      map: owner.map,
    });
  }
  if (!box) return null;
  if (!box.gumpId || box.gumpId === 0x003c) box.gumpId = 0x004a;
  // Old scripts created another standard box on every restart. Preserve
  // item serials, nested bags and their contents, even on overfull accounts.
  for (const other of boxes.slice(1)) {
    if (other.itemId !== 0x09ab || other.script || !api.game?.item?.setParent) continue;
    for (const item of [...childrenOf(api, other)]) api.game.item.setParent(item, box);
    if (!childrenOf(api, other).next().value) destroyItemBySerial(api, other);
  }
  if (api.ctx) (api.ctx.bankBoxes ??= new Map()).set(owner.serial, box.serial);
  return box;
}

export function bankGold(api, box) {
  let total = 0;
  for (const item of childrenOf(api, box)) {
    if (item.itemId === GOLD) total += Math.max(0, item.amount ?? 1);
  }
  return total;
}

export function showBank(api, state, box) {
  const entries = Array.from(childrenOf(api, box), (item) => ({
    serial: item.serial,
    itemId: item.itemId,
    amount: item.amount ?? 1,
    gridX: item.gridX ?? 0,
    gridY: item.gridY ?? 0,
    gridLocation: item.gridLocation ?? 0,
    hue: item.hue ?? 0,
  }));
  state.send(api.protocol.displayContainer(box.serial, box.gumpId));
  state.send(api.protocol.containerContents(box.serial, entries));
  state.openContainers?.add?.(box.serial);
}

function notify(api, owner, item, removed = false) {
  if (!owner.client?.send) return;
  try {
    const packet = removed
      ? api.protocol.removeEntity(item.serial)
      : api.protocol.containerContentUpdate(item, item.parent);
    if (packet) owner.client.send(packet);
  } catch {
    /* A disconnect after delivery does not undo the transfer. */
  }
}

function reserve(api, box, amount) {
  const plan = [];
  for (const item of childrenOf(api, box)) {
    if (item.itemId !== GOLD || !(item.amount > 0)) continue;
    const take = Math.min(item.amount, amount);
    plan.push({ item, remaining: item.amount - take });
    amount -= take;
    if (!amount) return plan;
  }
  return null;
}

// Reserve all inputs, then allocate every output before consuming anything.
// A 1,000,000 gp check cannot fit into a single UO container amount field.
function transfer(api, owner, plan, dest, value, check) {
  return settle(api, () => commitTransfer(api, owner, plan, dest, value, check));
}

function commitTransfer(api, owner, plan, dest, value, check) {
  if (!dest || !plan || !Number.isSafeInteger(value) || value <= 0) return false;
  const bank = dest.layer === BANK;
  const count = check ? 1 : Math.ceil(value / PILE);
  const max = bank ? 125 : (dest.capacity ?? 125);
  if (Number.isFinite(max)) {
    let used = 0;
    for (const entry of bank ? descendantsOf(api, dest) : childrenOf(api, dest)) if (entry) used++;
    const freed = plan.filter(
      ({ item, remaining }) => !remaining && (bank || item.parent === dest.serial),
    ).length;
    if (used + count - freed > max) return false;
  }
  const created = [];
  try {
    for (let i = 0; i < count; i++) {
      const data = check
        ? {
            itemId: 0x14f0,
            script: 'bank-check',
            stackable: false,
            value,
            bankCheckAmount: value,
            name: `A bank check for ${value} gold`,
          }
        : { itemId: GOLD, amount: Math.min(PILE, value - i * PILE), name: 'gold', stackable: true };
      const item = bank
        ? createItem(api, {
            ...data,
            parent: dest.serial,
            map: owner.map,
            gridX: 50 + (i % 6) * 16,
            gridY: 50 + Math.floor(i / 6) * 16,
          })
        : api.game?.mobile?.giveItem?.(owner, data, { randomGrid: true, notify: false });
      if (!item) throw Error('Delivery failed');
      created.push(item);
    }
  } catch {
    for (const item of created) destroyItemBySerial(api, item);
    return false;
  }
  for (const { item, remaining } of plan) {
    if (remaining) {
      item.amount = remaining;
      api.world.markEntityProperties?.(item, 'item');
    } else destroyItemBySerial(api, item);
  }
  for (const { item, remaining } of plan) notify(api, owner, item, !remaining);
  for (const item of created) notify(api, owner, item);
  return true;
}

export function issueCheck(api, owner, box, amount, fee = 0) {
  if (!Number.isSafeInteger(amount) || amount < 5000 || amount > 1_000_000) return false;
  return transfer(api, owner, reserve(api, box, amount + fee), box, amount, true);
}

export function withdraw(api, owner, box, amount) {
  if (!Number.isSafeInteger(amount) || amount <= 0) return false;
  return transfer(api, owner, reserve(api, box, amount), findBackpack(api, owner), amount, false);
}

export function deliverGold(api, owner, amount) {
  return transfer(api, owner, [], findBackpack(api, owner), amount, false);
}

export function cashCheck(api, owner, item) {
  const value = item.bankCheckAmount ?? item.value;
  if (
    !Number.isSafeInteger(value) ||
    value <= 0 ||
    value > 1_000_000 ||
    itemBySerial(api, item.serial) !== item
  )
    return null;
  const pack = findBackpack(api, owner);
  let parent = itemBySerial(api, item.parent);
  for (let n = 0; parent && n < 64; n++) {
    if (parent.parent === owner.serial && (parent.layer === BANK || parent.serial === pack?.serial)) {
      const ok = transfer(api, owner, [{ item, remaining: 0 }], parent, value, false);
      return ok ? parent : null;
    }
    parent = itemBySerial(api, parent.parent);
  }
  return null;
}
