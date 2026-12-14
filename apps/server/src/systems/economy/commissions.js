// Shard-wide player-authored routes and guild commissions. Only plain,
// bounded data is persisted. Re-read the live order and both actors on
// every mutation, including replies to an already open gump.
import { childrenOf, setItemParent } from '../../world/items.js';
import { canCarry, pileWeight } from '../../world/weight.js';
import { getRecipe } from '../crafting/registry.js';
import { debitGold } from './auction-house.js';
import { creditGold, notifyInventory, resolveBackpack } from './market-delivery.js';

const DAY = 86400_000;
const LIMIT = 256;
const RECIPES = Object.freeze([36001, 36005, 36007, 36010, 36011, 36013]);
const busy = new WeakSet();

const ok = message => ({ ok: true, message });
const fail = message => ({ ok: false, message });
const account = actor => String(actor?.accountName || '').toLowerCase();
const owner = (world, order) => world.mobiles.get(order.author);
const name = actor => String(actor.name || 'Traveler').slice(0, 30);
const closeTo = (actor, point) => actor.map === point.map &&
  Math.max(Math.abs(actor.x - point.x), Math.abs(actor.y - point.y)) <= 5 && Math.abs(actor.z - point.z) <= 16;
const clean = (value, max) => String(value ?? '').replace(/[\p{C}<>{}]/gu, '').replace(/\s+/gu, ' ').trim().slice(0, max);

function book(actor) {
  return actor.commissionBook ??= {
    credit: 0, wins: 0, reviews: 0, stars: 0, draft: [], discoveries: [], published: 0,
  };
}

function board(world) {
  return world._commissions ??= { version: 1, nextId: 1, orders: [], roll: [] };
}

function visible(world, actor, order) {
  if (!order.guild || actor.serial === order.author) return true;
  const guild = actor._guild;
  return guild && guild.name === order.guild && guild === owner(world, order)?._guild
    && guild.members?.has(actor.serial) && guild.members.has(order.author);
}

function active(world, actor) {
  return actor?.isPlayer && account(actor) && world.mobiles.get(actor.serial) === actor
    && actor.hp > 0 && !actor.dead && !actor.ghost;
}

function returnFunds(world, order) {
  const author = owner(world, order);
  if (!author) return false;
  const records = board(world).orders;
  const pos = records.indexOf(order);
  if (pos < 0) return false;
  records.splice(pos, 1);
  book(author).credit += order.reward;
  world.markEntityProperties?.(author, 'mobile');
  return true;
}

export function expireOrders(world, now = Date.now()) {
  if (!world._commissions?.orders.length || busy.has(world)) return;
  const sweep = () => {
    const rows = world._commissions.orders;
    for (let i = rows.length - 1; i >= 0; i--) {
      if (now >= rows[i].expires) returnFunds(world, rows[i]);
    }
  };
  if (world.mutationJournal?.withWorldMeta) world.mutationJournal.withWorldMeta(sweep);
  else sweep();
}

function lookup(world, actor, id, now) {
  const order = board(world).orders.find(row => row.id === id);
  return order && order.expires > now && visible(world, actor, order) ? order : null;
}

function delivery(world, actor, order) {
  if (!order.recipe) return null;
  const pack = resolveBackpack(world, actor);
  const recipe = getRecipe(order.recipe);
  if (!pack || !recipe) return null;
  for (const item of childrenOf(world, pack.serial)) {
    if (item.parent !== pack.serial || item.crafterSerial !== actor.serial
        || item.craftRecipeId !== recipe.id || item.itemId !== recipe.outputItemId
        || item.amount !== 1 || !(item.craftedAt >= order.created)
        || item.movable === false || item.blessed || item.insured || item.accountBound
        || item.lockedDown || item._artifact || item.gumpId || item.layer
        || world._childrenByParent?.get(item.serial)?.size) continue;
    return item;
  }
  return null;
}

// Returns copies only. Never expose a mutable escrow entry to a gump.
export function readBoard(world, actor, now = Date.now()) {
  expireOrders(world, now);
  const entries = board(world);
  const profile = book(actor);
  const orders = [];
  for (const order of entries.orders) {
    if (order.expires <= now || !visible(world, actor, order)) continue;
    const author = owner(world, order);
    if (!author) continue;
    const run = profile.run?.id === order.id ? profile.run : null;
    const candidate = run?.index === order.points.length - 1 && order.recipe ? delivery(world, actor, order) : null;
    orders.push({
      ...order, points: order.points.map(point => ({ ...point })),
      authorName: name(author), mine: order.author === actor.serial,
      authorScore: author.commissionBook?.reviews
        ? (author.commissionBook.stars / author.commissionBook.reviews).toFixed(1) : '-',
      step: run?.index ?? -1, candidate: candidate?.serial ?? null,
      recipeName: order.recipe ? getRecipe(order.recipe)?.name ?? '#' + order.recipe : '',
    });
  }
  return {
    orders, roll: entries.roll.map(r => ({ ...r })), profile: structuredClone(profile),
    recipes: RECIPES.map(getRecipe).filter(Boolean).map(r => ({ id: r.id, name: r.name })),
  };
}

function addPoint(actor, profile, text) {
  const clue = clean(text, 60);
  if (!clue) return fail('Write a short clue or line of dialogue first.');
  if (profile.draft.length >= 4) return fail('Four points already marked. Remove a point or publish.');
  if (![0, 1, 2, 3, 4, 5].includes(actor.map) || ![actor.x, actor.y, actor.z].every(Number.isInteger)
      || actor.x < 0 || actor.y < 0) return fail('This location is unavailable.');
  if (profile.draft.some(p => p.map === actor.map && Math.max(Math.abs(actor.x - p.x), Math.abs(actor.y - p.y)) <= 10)) {
    return fail('Mark distinct locations at least eleven tiles apart.');
  }
  profile.draft.push({ x: actor.x, y: actor.y, z: actor.z, map: actor.map, clue });
  return ok('Waypoint saved. Travel to the next site or publish the route.');
}

function publish(world, actor, profile, data, now) {
  const rows = board(world);
  const title = clean(data.title, 30);
  const { reward, guildOnly, recipe = 0 } = data;
  if (!title || !profile.draft.length) return fail('Add a title and at least one waypoint.');
  if (!Number.isSafeInteger(reward) || reward < 1 || reward > 60000) return fail('Offer 1 to 60000 whole gold coins.');
  if (recipe !== 0 && (!RECIPES.includes(recipe) || !getRecipe(recipe))) return fail('Choose an available recipe.');
  if (rows.orders.length >= LIMIT) return fail('The commission board is full.');
  if (rows.orders.some(row => account(owner(world, row)) === account(actor))) return fail('Finish your current posting first.');
  if (guildOnly && !actor._guild?.members?.has(actor.serial)) return fail('Join a guild to post a guild order.');
  const order = {
    id: rows.nextId, author: actor.serial, title, created: now, expires: now + DAY,
    points: structuredClone(profile.draft), recipe, reward, taken: false,
    guild: guildOnly ? actor._guild.name : null,
  };
  if (!resolveBackpack(world, actor) || !debitGold(world, actor, reward)) {
    return fail('The whole reward must be in your backpack.');
  }
  rows.nextId++;
  rows.orders.unshift(order);
  profile.published++;
  profile.draft = [];
  return ok('Posted for 24 hours. First finisher earns ' + reward + ' gp.');
}

function checkIn(world, actor, profile, order, data, now) {
  const run = profile.run;
  if (run?.id !== order.id || run.index !== data.step) return fail('The objective has changed. Check the board.');
  const point = order.points[run.index];
  if (!point || !closeTo(actor, point)) return fail('Stand within five paces, on the same facet and floor.');
  if (run.index + 1 < order.points.length) {
    run.index++;
    return ok('Waypoint reached. Follow the next clue.');
  }
  const author = owner(world, order);
  const rows = board(world);
  const index = rows.orders.indexOf(order);
  if (!author || index < 0) return fail('This order is closed.');
  const item = order.recipe ? delivery(world, actor, order) : null;
  if (order.recipe) {
    if (!item || item.serial !== data.itemSerial) return fail('Refresh the order to confirm the exact item being delivered.');
    const pack = resolveBackpack(world, author);
    if (!pack || !canCarry(world, author, pileWeight(item))) return fail('The patron cannot carry the delivery yet.');
    setItemParent(world, item, pack.serial);
    item.map = author.map;
  }
  rows.orders.splice(index, 1);
  profile.run = null;
  profile.wins++;
  profile.credit += order.reward;
  profile.review = { id: order.id, author: author.serial, title: order.title };
  profile.discoveries.unshift({ ...point, title: order.title, at: now });
  profile.discoveries.length = Math.min(32, profile.discoveries.length);
  if (!order.guild) {
    rows.roll.unshift({ title: order.title, winner: name(actor), patron: name(author), at: now });
    rows.roll.length = Math.min(32, rows.roll.length);
  }
  // Notify only after the single-use escrow has irrevocably changed hands.
  if (item) {
    notifyInventory(actor, item, true);
    notifyInventory(author, item);
  }
  return ok('Completed. Collect ' + order.reward + ' gp from the board.');
}

function act(world, actor, data, now) {
  const profile = book(actor);
  switch (data.action) {
    case 'mark': return addPoint(actor, profile, data.clue);
    case 'undo': profile.draft.pop(); return ok('Last draft point removed.');
    case 'publish': return publish(world, actor, profile, data, now);
    case 'claim': {
      const amount = Math.min(60000, profile.credit);
      if (!(amount > 0) || !Number.isSafeInteger(amount) || !resolveBackpack(world, actor)) return fail('Nothing can be collected.');
      profile.credit -= amount;
      if (!creditGold(world, actor, amount)) {
        profile.credit += amount;
        return fail('Cannot deliver the gold. Your credit is safe.');
      }
      return ok('Collected ' + amount + ' gp.');
    }
    case 'rate': {
      if (profile.review?.id !== data.id || !profile.review || !Number.isInteger(data.stars)
          || data.stars < 1 || data.stars > 5) return fail('No eligible review.');
      const author = world.mobiles.get(profile.review.author);
      if (!author) return fail('The patron has left this world.');
      const record = book(author);
      record.stars += data.stars;
      record.reviews++;
      world.markEntityProperties?.(author, 'mobile');
      profile.review = null;
      return ok('Your rating has been recorded.');
    }
  }
  const order = lookup(world, actor, data.id, now);
  if (!order) return fail('The order is no longer available.');
  if (data.action === 'cancel') {
    if (order.author !== actor.serial || order.taken) return fail('Only an unaccepted order can be withdrawn.');
    returnFunds(world, order);
    return ok('The reward was returned to your board credit.');
  }
  if (account(actor) === account(owner(world, order))) return fail('You cannot complete your own posting.');
  if (data.action === 'join') {
    if (profile.run && lookup(world, actor, profile.run.id, now)) return fail('Finish your active commission first.');
    profile.run = { id: order.id, index: 0 };
    order.taken = true;
    return ok('The first finisher wins. Follow the clues on the board.');
  }
  if (data.action === 'leave' && profile.run?.id === order.id) {
    profile.run = null;
    return ok('You have left this commission.');
  }
  if (data.action === 'visit') return checkIn(world, actor, profile, order, data, now);
  return fail('Unknown commission action.');
}

export function commissionAction(world, actor, data, now = Date.now()) {
  if (!active(world, actor) || busy.has(world)) return fail('The board is unavailable.');
  expireOrders(world, now);
  // Inventory hooks and scripted notifications can dispatch synchronously.
  // Never allow another settlement until the original transaction returns.
  busy.add(world);
  const commit = () => {
    const result = act(world, actor, data, now);
    if (result.ok) world.markEntityProperties?.(actor, 'mobile');
    return result;
  };
  try { return world.mutationJournal?.withWorldMeta ? world.mutationJournal.withWorldMeta(commit) : commit(); }
  finally { busy.delete(world); }
}
