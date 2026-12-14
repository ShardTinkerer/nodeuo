import { chatMessagePacket, readChatAction } from '@uo/protocol';
import * as channels from '../../chat-channels.js';

function announce(state, packet) {
  for (const other of state.ctx.connections ?? [state]) {
    if (other._conferenceOpen && !other._closed) other.send(packet);
  }
}

function chatName(mobile) {
  return `<${mobile.serial}>${mobile.name ?? ''}`;
}

export function handleChatOpen(state) {
  if (!state.mobile || state.mobile.client !== state || state._conferenceOpen) return;
  state._conferenceOpen = true;
  // ServUO uses the logged-in name. The optional alias in B5 never
  // replaces the authenticated identity.
  state.send(chatMessagePacket(0x03ED, state.mobile.name ?? ''));
  for (const channel of channels.conferences()) {
    state.send(chatMessagePacket(0x03E8, channel.name, channel.protected ? '1' : '0'));
  }
}

export function leaveConference(state) {
  const name = state._conferenceName;
  if (!name) return;
  state._conferenceName = null;
  const removed = chatMessagePacket(0x03EF, chatName(state.mobile));
  channels.broadcast(name, state.mobile, () => removed);
  channels.leave(name, state.mobile);
  if (!state._closed) {
    state.send(chatMessagePacket(0x03F0, `{${name}}`));
    state.send(chatMessagePacket(0x03F4, name));
  }
  if (!channels.conferences().some(c => c.name === name)) announce(state, chatMessagePacket(0x03E9, name));
}

function enterConference(state, command, parameter) {
  const parts = command === 0x63
    ? /^([^{}]+?)(?:\{([^{}]*)\})?$/.exec(parameter.trim())
    : /^"([^"]+)"\s*(.*)$/.exec(parameter.trim()) ?? /^(\S+)\s*(.*)$/.exec(parameter.trim());
  if (!parts) return;
  const name = parts[1].trim();
  const password = parts[2] ?? '';
  if (!/^[\p{L}\p{N} _.-]{1,32}$/u.test(name) || password.length > 64) return;
  const available = channels.conferences();
  const existing = available.find(c => c.name.toLowerCase() === name.toLowerCase());
  const channel = existing?.name ?? name;
  const mob = state.mobile;
  if (!existing) {
    if (available.length >= 128 || !channels.createChannel(name, mob, { password, temporary: true })) {
      state.sendSystemMessage('Cannot create a conference right now.');
      return;
    }
    announce(state, chatMessagePacket(0x03E8, name, password ? '1' : '0'));
  } else if (!channels.isMember(channel, mob) && !channels.join(channel, mob, password)) {
    state.sendSystemMessage('Cannot join that conference.');
    return;
  }
  if (state._conferenceName !== channel) leaveConference(state);
  state._conferenceName = channel;
  state.send(chatMessagePacket(0x03F1, channel));
  const joined = chatMessagePacket(0x03EE, '0' + chatName(mob));
  channels.broadcast(channel, mob, () => joined);
  state.send(joined);
}

export function handleChatAction(state, packet) {
  const mob = state.mobile;
  if (!state._conferenceOpen || !mob || mob.client !== state) return;
  const action = readChatAction(packet);
  if (!action) return;
  const { command, parameter, language } = action;
  if (command === 0x43) return leaveConference(state);
  if (command === 0x62 || command === 0x63) return enterConference(state, command, parameter);
  if (command !== 0x61) return;
  const channel = state._conferenceName;
  if (!channel || !channels.isMember(channel, mob)) {
    state.sendSystemMessage('Join a conference before speaking.');
    return;
  }
  if (channels.isMuted(channel, mob)) return;
  const text = parameter.trim().slice(0, 256);
  if (!text) return;
  const reply = chatMessagePacket(0x25, '0' + chatName(mob), `{${channel}} ${text}`,
    /^[a-z]{3}$/i.test(language) ? language : 'ENU');
  channels.broadcast(channel, mob, () => reply);
  state.send(reply);
}
