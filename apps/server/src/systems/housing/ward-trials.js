// Only the house stores the answers and seals. A guest receives an ordinary
// UO gump with numbered choices. Never collect free-form text from guests.
import { EffectKind, huedEffect, manaUpdate, playSound } from '@uo/protocol';
import { lineOfSight } from '../../world/los.js';

const WINDOW = 30_000;
const MAX_GUEST_RECORDS = 512;
const clean = (text, length) => typeof text === 'string'
  ? text.replace(/[\u0000-\u001f<>\u202a-\u202e\u2066-\u2069]/g, '').trim().slice(0, length) : '';

export function normalizeTrial(raw) {
  const question = clean(raw?.question, 84);
  const choices = Array.isArray(raw?.choices) && raw.choices.length === 3
    ? raw.choices.map(value => clean(value, 30)) : [];
  if (!question || choices.some(v => !v) || new Set(choices.map(v => v.toLowerCase())).size !== 3
      || ![0, 1, 2].includes(raw?.correct)) throw Error('A trial needs a question and three different answers.');
  if (![1, 2, 3, 4].includes(raw.voices)) throw Error('Choose one to four voices for the ritual.');
  return {
    question, choices, correct:raw.correct, voices:raw.voices,
    success:clean(raw.success, 72) || 'The seal is yours.',
    failure:clean(raw.failure, 72) || 'The guardian remains silent.',
  };
}

export function restoreSeals(rows) {
  return new Map(Array.isArray(rows) ? rows.slice(-MAX_GUEST_RECORDS).filter(row =>
    Array.isArray(row) && row.length === 2 && Number.isInteger(row[0]) && row[0] > 0
    && Number.isInteger(row[1]) && row[1] > 0 && row[1] < 256) : []);
}

function seal(house, serial, index) {
  const rows = house.wardSeals ??= new Map();
  const mask = rows.get(serial) ?? 0;
  rows.delete(serial);
  rows.set(serial, mask | (1 << index));
  if (rows.size > MAX_GUEST_RECORDS) rows.delete(rows.keys().next().value);
}

// Use cropped text, never raw HTML or layout interpolation. The host cannot
// change the server-supplied notice, button ids or mana price.
function challenge(rule, owner, present) {
  const { question, choices, voices } = rule.trial;
  const layout = ['{ resizepic 0 0 2620 474 345 }'];
  const texts = [];
  const label = (x, y, value, hue = 1153) => {
    layout.push(`{ croppedtext ${x} ${y} ${450-x} 23 ${hue} ${texts.length} }`);
    texts.push(value);
  };
  label(25, 16, 'House trial · created by ' + clean(owner, 24), 2313);
  label(25, 44, rule.name);
  // Wrap at a word boundary when possible. Keep a hard cap of three
  // lines for the fixed-size UO gump, even for an unbroken inscription.
  const lines = question.match(/.{1,34}(?:\s|$)|.{1,34}/gu) ?? [];
  if (lines.length > 3) lines.splice(0,lines.length,...question.match(/.{1,28}/gu));
  lines.forEach((value,i) => label(25, 81 + i*23, value));
  choices.forEach((answer,i) => {
    const y = 163 + i * 36;
    layout.push(`{ button 26 ${y} 4005 4006 1 0 ${i+1} }`);
    label(67, y, answer, 2313);
  });
  label(25, 275, voices === 1 ? 'One voice · 5 mana on success'
    : `Circle ${present}/${voices} · 5 mana each on success`, 2419);
  label(25, 300, voices === 1 ? 'Answer to earn a seal in this house.' : 'Join for 30 s. Double-click again to withdraw.');
  return { x:80, y:80,
    layout:layout.join(' '), texts, lifetimeMs:60_000 };
}

function account(mob) {
  return String(mob.client?.account?.username ?? mob.client?.accountName ?? mob.accountName ?? '').trim().toLowerCase();
}

export class WardTrials {
  constructor(wards) {
    this.wards = wards;
    this.circles = new WeakMap();
    this.offers = new WeakMap();
    this.cooldowns = new WeakMap();
  }

  eligible(mob, item, house, rule) {
    const { world, houses } = this.wards;
    return !!mob?.client && !mob.client._closed && mob.client.mobile === mob
      && world.mobiles.get(mob.serial) === mob && world.items.get(item.serial) === item
      && mob.client._visibleItems?.has(item.serial) && mob.hp > 0 && !mob.dead
      && mob.map === item.map && Math.abs(mob.z - item.z) <= 16
      && Math.max(Math.abs(mob.x - item.x), Math.abs(mob.y - item.y)) <= 2
      && houses.get(house.id) === house && houses.roleOf(house, mob.serial) !== 'banned'
      && this.wards.match(item, mob, this.wards.hour())?.rule === rule
      && lineOfSight(mob.map, mob, item);
  }

  // Keep only serials and connection IDs in the transient circle. Every
  // member is independently rechecked at the moment of payment.
  members(item, house, rule, now) {
    const circle = this.circles.get(item);
    if (circle?.rule !== rule) return [];
    return circle.members.filter(entry => {
      const mob = this.wards.world.mobiles.get(entry.serial);
      return entry.until > now && mob?.client?.id === entry.connection && mob?.mana >= 5
        && account(mob) === entry.account && this.eligible(mob, item, house, rule);
    });
  }

  open(state, item, house, rule, gumps) {
    const mob = state.mobile;
    const message = text => state.sendSystemMessage?.(text);
    if (!this.eligible(mob, item, house, rule)) return message('Stand within two tiles of the guardian.');
    const now = Date.now();
    const active = this.members(item, house, rule, now);
    if (active.some(entry=>entry.serial===mob.serial)) {
      this.circles.set(item,{rule,members:active.filter(entry=>entry.serial!==mob.serial)});
      return message('You withdrew from the ritual. No mana was spent.');
    }
    if ((this.cooldowns.get(mob) ?? 0) > now) return message('Wait for the guardian to listen again.');
    const { trial } = rule;
    gumps.send(state, { definitionId:'server:housing:ward-trial', ...challenge(rule, house.ownerName, active.length) }, reply => {
      if (state.mobile !== mob || mob.client !== state || ![1,2,3].includes(reply?.buttonId)) return;
      const at = Date.now();
      if ((this.cooldowns.get(mob) ?? 0) > at) return;
      if (!this.eligible(mob, item, house, rule)) return message('The guardian is no longer available.');
      this.cooldowns.set(mob, at + 1500);
      if (reply.buttonId !== trial.correct + 1) {
        this.cooldowns.set(mob, at + 5000);
        return message('Guardian · ' + trial.failure);
      }
      if (!(mob.mana >= 5)) return message('The seal requires 5 mana.');
      const key = account(mob);
      if (trial.voices > 1 && !key) return message('A circle needs distinct player accounts.');
      const members = this.members(item, house, rule, at).filter(entry => entry.account !== key);
      members.push({ serial:mob.serial, connection:state.id, account:key, until:at+WINDOW });
      if (members.length < trial.voices) {
        this.circles.set(item, { rule, members });
        return message(`Circle ${members.length}/${trial.voices} · stay within two tiles for 30 seconds. Double-click again to withdraw.`);
      }
      this.circles.delete(item);
      const players = members.map(entry => this.wards.world.mobiles.get(entry.serial));
      const index = house.wards.indexOf(rule);
      for (const player of players) {
        player.mana -= 5;
        seal(house, player.serial, index);
        this.wards.world.mutationJournal?.queue(player.serial,undefined,'mobile');
      }
      this.wards.houses.markChanged();
      for (const player of players) {
        const client = player.client;
        client.send(manaUpdate({ serial:player.serial, current:player.mana, max:player.manaMax }));
        client.send(huedEffect({ kind:EffectKind.FromSource, from:player.serial, itemId:0x376a,
          fromX:player.x, fromY:player.y, fromZ:player.z, speed:10, duration:15, hue:rule.hue }));
        client.send(playSound({ soundId:0x207, volume:0xff, x:item.x, y:item.y, z:item.z }));
        client.sendSystemMessage?.('Guardian · ' + trial.success);
      }
    });
  }
}
