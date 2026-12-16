// Hair Stylist NPC — port of ServUO `HairStylist.cs`.
//
// Vendor NPC who changes the player's hair / beard style and hue for a
// flat 3000 gp fee. A random restyle keeps its existing color. A dye
// changes one layer in place, optionally using a specified natural hue.

import { spawnNPC } from './_spawn.js';
import { findBackpack, packItems } from '../../_inventory.js';
import { destroyItemBySerial } from '../../_items.js';
import { canRestyle, clearStyle, groomingStyles, publishAppearance, styleItem, wearStyle } from '../../_grooming.js';

const HEAR_RANGE = 4;
const COST_GOLD = 3000;
const STYLIST_BODY = 0x0191; // female human (UO stylists are women)

const HAIR_STYLES = [...new Set([0x190, 0x191].flatMap(body => groomingStyles(body, 11).map(([id]) => id)))];
const BEARD_STYLES = groomingStyles(0x190, 16).map(([id]) => id);
const HAIR_HUES = [
  ...Array.from({ length: 48 }, (_, index) => 1102 + index),
  0x044d, 0x0386, 0x0387, 0x0388, 0x0389, 0x048d, 0x0490, 0x0497, 0x04a0,
];

function distance(a, b) {
  return Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
}

function pickRandom(list) {
  return list[Math.floor(Math.random() * list.length)];
}

function packGoldTotal(api, mob) {
  let total = 0;
  for (const it of packItems(api, mob)) {
    if (it.itemId === 0x0EED) total += (it.amount ?? 1);
  }
  return total;
}

function consumeGold(api, mob, amount) {
  let left = amount;
  const piles = [];
  for (const it of packItems(api, mob)) {
    if (it.itemId !== 0x0EED) continue;
    piles.push(it);
  }
  for (const pile of piles) {
    if (left <= 0) break;
    const have = pile.amount ?? 1;
    if (have <= left) {
      left -= have;
      destroyItemBySerial(api, pile.serial);
    } else {
      pile.amount = have - left;
      try { api.broadcast?.itemUpdate?.(api.world, pile); } catch { /* advisory */ }
      left = 0;
    }
  }
  return amount - left;
}

export default function register(api) {
  if (!api.commands || !api.protocol) return () => {};

  api.ai?.registerBehavior?.({
    name: 'hair-stylist',
    initState() { return { lastService: 0 }; },
    tick(ctx, mob, state) {
      const queue = mob._heardSpeech;
      if (!queue || queue.length === 0) return;
      const now = ctx.now;
      while (queue.length > 0) {
        const entry = queue.shift();
        if (!entry?.text || !entry.speaker) continue;
        if (entry.speaker.map !== mob.map) continue;
        if (distance(entry.speaker, mob) > HEAR_RANGE) continue;
        if (now - state.lastService < 1_500) continue;
        // Do not bill casual conversation containing "hair" or "beard".
        const text = String(entry.text).toLowerCase().trim().replace(/\s+/g, ' ');
        const dye = /^(?:dye|colou?r)(?: (hair|beard))?(?: (\d+))?$/.exec(text);
        const shave = text === 'shave';
        const layer = shave || text === 'beard' || dye?.[1] === 'beard' ? 16 : 11;
        if (!dye && layer === 11 && text !== 'haircut' && text !== 'hair style') {
          if (/\b(stylist|hair|beard|dye)\b/.test(text)) {
            ctx.broadcastSpeech?.(mob,
              `Say "haircut", "beard", "shave", "dye hair" or "dye beard" for ${COST_GOLD} gold. Add a hue from 1102 to 1149 to pick a color.`, 0x35);
          }
          continue;
        }
        const speaker = entry.speaker;
        if (speaker.dead || (speaker.nodeUOWorldLayer || 'base') !== (mob.nodeUOWorldLayer || 'base')) continue;
        const old = styleItem(api, speaker, layer);
        if (!canRestyle(api, speaker, layer, old) || (!old && (dye || shave))) {
          ctx.broadcastSpeech?.(mob, 'There is nothing I can style there.', 0x35);
          continue;
        }
        const requested = dye?.[2];
        if (requested && !HAIR_HUES.includes(Number(requested))) {
          ctx.broadcastSpeech?.(mob, 'Choose a natural hair color from 1102 to 1149.', 0x35);
          continue;
        }

        const pack = findBackpack(api, speaker);
        if (!pack) {
          ctx.broadcastSpeech?.(mob, 'You need a backpack first.', 0x35);
          continue;
        }
        if (packGoldTotal(api, speaker) < COST_GOLD) {
          ctx.broadcastSpeech?.(mob,
            `That will cost ${COST_GOLD} gold, which you cannot afford.`, 0x35);
          continue;
        }
        const charge = () => consumeGold(api, speaker, COST_GOLD);
        if (dye) {
          const hue = requested ? Number(requested) : pickRandom(HAIR_HUES.filter(h => h !== (old.hue & 0x3fff)));
          if (hue === (old.hue & 0x3fff)) {
            ctx.broadcastSpeech?.(mob, 'You already wear that color.', 0x35);
            continue;
          }
          old.hue = (old.hue & 0x8000) | hue;
          charge();
        } else if (shave) {
          if (!clearStyle(api, speaker, layer)) continue;
          charge();
        } else {
          const styles = groomingStyles(speaker.body, layer).filter(([id]) => id !== old?.itemId);
          if (!styles.length || !wearStyle(api, speaker, layer, pickRandom(styles)[0], charge)) continue;
        }
        state.lastService = now;
        publishAppearance(api, speaker, old);
        ctx.broadcastSpeech?.(mob, dye ? 'A fresh new color!' : shave ? 'Clean-shaven, as you wish.' : 'A fresh new style!', 0x35);
        speaker.client?.sendSystemMessage?.(`The stylist takes ${COST_GOLD} gold.`);
      }
    },
  });

  api.commands.register({
    name: 'stylist',
    help: '[stylist — admin: spawn a hair stylist NPC at your feet.',
    access: 'Admin',
    run(ctx) {
      const mob = spawnNPC(api, ctx.sender, {
        name: 'Hair Stylist', body: STYLIST_BODY, hue: 0x83EA,
        kind: 'hair-stylist', outfit: 'noble',
        keywords: ['hair', 'stylist', 'haircut', 'beard', 'shave', 'dye', 'color', 'colour'],
        behavior: 'hair-stylist',
      });
      ctx.state.sendSystemMessage(`Hair stylist 0x${mob.serial.toString(16)} spawned at your feet.`);
    },
  });

  return () => {
    api.ai?.unregisterBehavior?.('hair-stylist');
    api.commands.unregister('stylist');
  };
}

export const HAIR_STYLIST_CONST = Object.freeze({
  COST_GOLD, HAIR_STYLES, BEARD_STYLES, HAIR_HUES,
});
