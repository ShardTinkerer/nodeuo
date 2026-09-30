import { unicodeMessage } from '@uo/protocol';
import * as chatChannels from '../../chat-channels.js';
import * as helpQueue from '../../help-queue.js';
import { handleBulletinPacket } from '../../systems/bulletin-board.js';
import { Stage } from '../net-state.js';

export function handleBulletinBoardReq(state, pkt) {
  if (state.stage !== Stage.InWorld || !state.mobile) return;
  try { handleBulletinPacket(state, pkt); }
  catch (e) { console.error('[bbs]', e.message); }
}

/**
 * `/channel msg`, `/list`, `/join`, `/leave` chat-channel UX. Returns
 * true when the input was consumed (so the caller skips the world
 * speech broadcast), false to fall through.
 */
export function handleChannelCommand(state, mob, text) {
  // Strip leading slash + tokenise. Empty / single-char inputs fall
  // through (caller broadcasts them as speech, e.g. someone literally
  // saying "/").
  const body = text.slice(1).trim();
  if (!body) return false;
  const m = body.match(/^(\S+)\s*(.*)$/);
  if (!m) return false;
  const verb = m[1].toLowerCase();
  const rest = m[2];

  if (verb === 'list' || verb === 'channels') {
    const lines = chatChannels.list().map((c) => `  ${c.name} (${c.members})`);
    state.sendSystemMessage?.(`Channels:\n${lines.join('\n')}`);
    return true;
  }
  if (verb === 'join' && rest) {
    if (chatChannels.join(rest, mob)) state.sendSystemMessage?.(`Joined ${rest}.`);
    else state.sendSystemMessage?.(`Cannot join ${rest}.`);
    return true;
  }
  if (verb === 'leave' && rest) {
    if (chatChannels.leave(rest, mob)) state.sendSystemMessage?.(`Left ${rest}.`);
    else state.sendSystemMessage?.(`You are not in ${rest}.`);
    return true;
  }

  // Otherwise treat the verb as a channel name and `rest` as the
  // message. Auto-join if not yet a member so first-time `/general hi`
  // just works.
  if (rest) {
    if (!chatChannels.isMember(verb, mob)) chatChannels.join(verb, mob);
    const count = chatChannels.broadcast(verb, mob, () => unicodeMessage({
      serial: mob.serial,
      graphic: mob.body,
      type: 0,
      hue: 0x0481,            // chat channel hue (CUO ChatColor.Default)
      name: `[${verb}] ${mob.name}`,
      text: rest,
    }));
    if (count === 0 && !chatChannels.isMember(verb, mob)) {
      state.sendSystemMessage?.(`Channel "${verb}" does not exist.`);
    } else {
      // Echo to self so the sender sees their own line.
      state.send(unicodeMessage({
        serial: mob.serial, graphic: mob.body, type: 0, hue: 0x0481,
        name: `[${verb}] ${mob.name}`, text: rest,
      }));
    }
    return true;
  }
  return false;
}

export function handleHelpRequest(state, pkt) {
  void pkt; // Standard 0x9B is a fixed-size trigger, not a text payload.
  const gumpDispatcher = state.ctx?.systems?.serverGumps;
  const gumps = state.ctx?.gumps;
  if (!gumpDispatcher?.openHelpCategoriesGump || !gumps?.send) {
    state.sendSystemMessage?.('Type [report <category> <details> to contact staff.');
    return;
  }
  try { gumpDispatcher.openHelpCategoriesGump(gumps, state, (submission) => {
    if (!submission) return;
    const category = Math.max(0, Math.min(8, Number(submission.category) | 0));
    const text = String(submission.text ?? '').replace(/[\x00-\x1f\x7f]/g, ' ').trim().slice(0, 500);
    if (text.length < 8) {
      state.sendSystemMessage?.('Please include at least 8 characters describing the problem.');
      return;
    }
    const now = Date.now();
    if (now - (Number(state._classicReportAt) || 0) < 30_000) {
      state.sendSystemMessage?.('Please wait before sending another report.');
      return;
    }
    const id = helpQueue.enqueue({
      sender: state.mobile?.name ?? state.accountName ?? '(anon)',
      senderSerial: state.mobile?.serial ?? 0,
      text, category,
    });
    const caseCategory = ['stuck', 'bug', 'account', 'other', 'item', 'bug', 'harassment', 'suggestion', 'other'][category];
    try {
      state.ctx?.platformOperations?.createModerationCase?.({
        reporter: state.accountName ?? state.mobile?.name,
        mobileSerial: state.mobile?.serial,
        category: caseCategory,
        summary: text,
      });
    } catch (error) { console.error('[help] durable case failed:', error); }
    state._classicReportAt = now;
    state.sendSystemMessage?.(`Your page (#${id}) has been entered into the help queue.`);
    for (const o of state.ctx.world.mobiles.values()) {
      if (!o.client) continue;
      const lvl = o.client.account?.accessLevel;
      if (lvl !== 'GM' && lvl !== 'Admin') continue;
      o.client.sendSystemMessage?.(`[help#${id}] ${state.mobile?.name ?? '(anon)'}: ${text}`, 0x40);
    }
  }); } catch (error) {
    console.error('[help] category gump failed:', error);
    state.sendSystemMessage?.('Type [report <category> <details> to contact staff.');
  }
}
