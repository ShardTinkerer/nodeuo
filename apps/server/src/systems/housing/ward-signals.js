// One bounded, temporary latch per (published rule, connection). Nothing
// here grants movement, changes ACLs or runs user code. No speech is stored.
import { activateDoor } from './ward-scenes.js';
import { EffectKind, huedEffect, playSound } from '@uo/protocol';
import { lineOfSight } from '../../world/los.js';

const TYPES = new Set(['entry', 'step', 'phrase', 'melody', 'circle', 'stage']);
const DISTANCE = 2;
const ageChoices = [5, 15, 30, 60, 120];
const key = s => String(s ?? '').normalize('NFC').trim().replace(/\s+/gu, ' ').toLowerCase();
const account = client => key(client.account?.username ?? client.accountName ?? client.mobile?.accountName);

export function normalizeTrigger(raw) {
  const { type, seconds, anchor } = raw;
  if (!TYPES.has(type) || !ageChoices.includes(seconds) || !Number.isInteger(anchor) || anchor < 1 || anchor > 0x7fffffff) {
    throw Error('Choose a signal, a locked sensor and a valid duration.');
  }
  const trigger = { type, seconds, anchor };
  if (type === 'phrase') {
    if (typeof raw.value !== 'string' || !/^[\p{L}\p{M}\p{N} ,.!?'-]{2,36}$/u.test(raw.value.trim())) {
      throw Error('Enter a public incantation of 2–36 characters.');
    }
    trigger.value = key(raw.value);
  } else if (type === 'melody') {
    if (typeof raw.value !== 'string' || !/^[a-g]{2,8}$/i.test(raw.value)) throw Error('Enter 2–8 notes from A to G.');
    trigger.value = raw.value.toUpperCase();
  } else if (type === 'circle') {
    if (![2, 3, 4].includes(raw.voices)) throw Error('Choose 2–4 people for the circle.');
    trigger.voices = raw.voices;
  }
  return trigger;
}

export class WardSignals {
  constructor(wards, decoration) {
    this.wards = wards;
    this.decoration = decoration;
    this.latches = new WeakMap();
    this.observed = new WeakMap();
    this.audit = new WeakMap();
    wards.world.events?.on?.('speech', ({ speaker, type, text }) => {
      if ((type & 0x3f) === 0) this.signal(speaker, 'phrase', text);
    });
    wards.world.events?.on?.('instrument:played', ({ player, notes }) => this.signal(player, 'melody', notes));
  }

  ready(h, rule, mob, now = Date.now()) {
    if (!rule.trigger) return true;
    const state = mob.client, latch = this.latches.get(rule)?.get(state);
    return !!state && state.mobile === mob && mob.hp > 0 && !mob.dead && !state._closed
      && latch?.serial === mob.serial && latch.until > now
      && this.wards.houses.houseAt(mob.x,mob.y,mob.map) === h
      && this.wards.houses.roleOf(h,mob.serial) !== 'banned'
      && !!this.decoration(h,rule.trigger.anchor);
  }

  // Capture events at their source. A keyword heard in a different
  // building or while the book is paused must not arm a future visitor.
  signal(mob, type, value, now = Date.now()) {
    const { sensors, houses } = this.wards;
    if (!sensors.size || !mob?.client || !value) return;
    const h = houses.houseAt(mob.x, mob.y, mob.map);
    if (!sensors.has(h?.id)) return;
    const hour = this.wards.hour();
    for (const rule of h.wards) {
      if (rule.trigger?.type !== type || !rule.enabled || !this.eligible(mob,h,rule,hour)) continue;
      if (key(value) === key(rule.trigger.value)) this.fire(h,rule,mob,now);
    }
  }

  eligible(mob, h, rule, hour) {
    const { world, houses } = this.wards;
    const state = mob.client;
    if (state?.mobile !== mob || state._closed || mob.dead || !(mob.hp > 0) || world.mobiles.get(mob.serial) !== mob
      || houses.roleOf(h,mob.serial) === 'banned' || !this.wards.criteria(h,mob,rule,hour)
      || this.wards.concealed(h,mob,hour)) return false;
    const anchor = this.decoration(h,rule.trigger.anchor);
    if (!anchor || !state._visibleItems?.has(anchor.serial) || Math.abs(anchor.z - mob.z) > 15) return false;
    const d = Math.max(Math.abs(anchor.x-mob.x), Math.abs(anchor.y-mob.y));
    if (rule.trigger.type === 'step' ? d !== 0 : d > DISTANCE) return false;
    return !d || lineOfSight(mob.map,mob,anchor);
  }

  fire(h, rule, mob, now) {
    const state = mob.client;
    let rows = this.latches.get(rule);
    if (!rows) this.latches.set(rule, rows = new WeakMap());
    if (rows.get(state)?.until > now) return;
    rows.set(state, { serial:mob.serial, until: now + rule.trigger.seconds * 1000 });
    let trace = this.audit.get(h.wards);
    if (!trace) this.audit.set(h.wards, trace = []);
    trace.unshift({ rule: h.wards.indexOf(rule) + 1, signal: rule.trigger.type, at: now });
    trace.length = Math.min(trace.length, 12);
    state.send(huedEffect({kind: EffectKind.FromSource, from:mob.serial, itemId:0x376a,
      fromX:mob.x, fromY:mob.y, fromZ:mob.z, speed:8, duration:12, hue:rule.hue}));
    state.send(playSound({ soundId:rule.trigger.type === 'step' ? 0x1f3 : 0x207, volume:0xff, x:mob.x, y:mob.y, z:mob.z }));
    state.sendSystemMessage?.('Enchantment · ' + rule.name + ' · ' + rule.trigger.seconds + ' s');
    activateDoor(this.wards,h,rule,mob);
  }

  // Sample presence once for the shard, independent of the number of items
  // sent to each connection. A continuing presence is a single rising edge.
  sample(online, hour, now) {
    const circles = new Map(), current = new WeakMap();
    const { houses, sensors } = this.wards;
    for (const mob of online) {
      if (!mob?.client) continue;
      const h = houses.houseAt(mob.x,mob.y,mob.map);
      if (!sensors.has(h?.id)) continue;
      for (const rule of h.wards) {
        const type = rule.trigger?.type;
        if (!['entry','step','circle'].includes(type) || !this.eligible(mob,h,rule,hour)) continue;
        if (type === 'circle') {
          const name = account(mob.client);
          if (!name) continue;
          if (!circles.has(rule)) circles.set(rule, { h, players:new Map() });
          circles.get(rule).players.set(name, mob);
        } else this.enter(current,h,rule,mob,now);
      }
    }
    for (const [rule, {h,players}] of circles) {
      if (players.size < rule.trigger.voices) continue;
      for (const mob of players.values()) this.enter(current,h,rule,mob,now);
    }
    this.observed = current;
  }

  enter(current,h,rule,mob,now) {
    if (!current.has(rule)) current.set(rule,new WeakSet());
    current.get(rule).add(mob.client);
    if (!this.observed.get(rule)?.has(mob.client)) this.fire(h,rule,mob,now);
  }
}
