import { randomInt } from 'node:crypto';
import { unicodeMessage } from '@uo/protocol';
import { debitGold } from './economy/auction-house.js';
import { creditGold } from './economy/market-delivery.js';
import { distance, hues, point, ready, requireThat, sendGlass } from './arcane-stage-light.js';

export const sets = ['Harbour', 'Midnight grove', 'Moon court', 'Tower'];
export const roles = ['Navigator', 'Dryad', 'Oracle', 'Jester', 'Keeper'];
export const prices = [0, 5, 25, 100];
export const directions = ['North', 'East', 'South', 'West'];
export const castTime = 7000;
const body = [0x190, 0x191, 0x190, 0x190, 0x190];
const account = (m) =>
  String(m.client?.account?.username ?? m.accountName ?? m.client?.accountName ?? '')
    .trim()
    .toLowerCase();
export const defaultPlay = () => ({
  title: 'The Last Tide',
  price: 0,
  acts: [
    { set: 0, role: 0, line: 'The tide has left a silver key on the shore.', song: 0 },
    { set: 1, role: 1, line: 'Only the moon remembers the lock.', song: 1 },
    { set: 2, role: 2, line: 'Turn it, and the harbour will rise again.', song: 2 },
  ],
});
export function scriptText(raw, max) {
  const text = String(raw ?? '')
    .normalize('NFC')
    .trim()
    .replace(/\s+/gu, ' ');
  requireThat(
    text.length > 0 && text.length <= max && /^[\p{L}\p{M}\p{N} .,!?‘’'"«»\-–—…()]+$/u.test(text),
    'Use letters, numbers and punctuation only. Limit ' + max + ' characters.',
  );
  return text;
}

// All reservations are ephemeral. A play is copied at publication so the
// author cannot change either the content or price after a seat is taken.
export function createCompany({ world }, melody) {
  const sessions = new Set();
  const members = new Map();
  const canStay = (s, m) => ready(world, m) && distance(m, s.at) <= 6 && Math.abs(m.z - s.at.z) <= 8;
  const seated = (s, m) => canStay(s, m) && s.seats.get(m) === m.client;
  function remove(s, m) {
    if (members.get(m) === s) members.delete(m);
    s.seats.delete(m);
    s.revision++;
  }
  function close(s) {
    for (const m of s.seats.keys()) remove(s, m);
    sessions.delete(s);
  }
  function current(m) {
    return members.get(m);
  }
  function check(s, m) {
    requireThat(
      s && sessions.has(s) && seated(s, s.host) && seated(s, m) && s.until > Date.now(),
      'Return to the same stage and reopen the gump.',
    );
  }
  function leave(s, m) {
    if (s && current(m) === s) {
      if (s.host === m || s.kind === 'epochs') close(s);
      else remove(s, m);
    }
  }
  function available(m, s) {
    return (
      !members.has(m) &&
      sessions.has(s) &&
      !s.solo &&
      s.until > Date.now() &&
      seated(s, s.host) &&
      canStay(s, m) &&
      !s.started &&
      (s.kind === 'epochs'
        ? s.seats.size === 1 && account(m) && account(m) !== account(s.host)
        : s.seats.size < 17)
    );
  }
  function nearby(m, kind) {
    return [...sessions].filter((s) => s.kind === kind && available(m, s));
  }
  function create(m, kind, solo = false) {
    requireThat(
      ready(world, m) && !members.has(m) && sessions.size < 128,
      'Leave the previous performance or wait for a stage.',
    );
    const now = Date.now();
    const s = {
      host: m,
      at: point(m),
      kind,
      revision: 1,
      solo,
      until: now + 5 * 60000,
      seats: new Map([[m, m.client]]),
    };
    if (kind === 'epochs') {
      s.angles = [0, 0];
      s.goals = [randomInt(1, 4), randomInt(1, 4)];
      s.side = 0;
    } else {
      s.play = structuredClone(m._stagePlay ?? defaultPlay());
      s.act = 0;
    }
    sessions.add(s);
    members.set(m, s);
    if (solo && kind === 'theatre') start(s, m);
    return s;
  }
  function join(s, m) {
    requireThat(available(m, s), 'This invitation has expired or all seats are taken.');
    s.seats.set(m, m.client);
    members.set(m, s);
    s.revision++;
  }
  function cue(s, now) {
    const a = s.play.acts[s.act];
    for (const m of s.seats.keys()) {
      if (!seated(s, m)) continue;
      m.client.send(
        unicodeMessage({
          serial: s.host.serial,
          graphic: body[a.role],
          type: 0,
          hue: hues[a.role],
          name: roles[a.role],
          text: roles[a.role] + ' — ' + a.line,
        }),
      );
      const { x, y, z } = s.at;
      sendGlass(
        m,
        [
          [x - 1, y, z, a.set, 0],
          [x, y, z, a.role, 2],
          [x + 1, y, z, a.set, 0],
        ],
        'stage',
      );
      melody(m, a.song, now);
    }
    s.revision++;
  }
  function start(s, m) {
    check(s, m);
    requireThat(
      s.host === m && s.kind === 'theatre' && !s.started,
      'Only the director may start a play, once.',
    );
    const price = prices[s.play.price];
    requireThat(price != null, 'Invalid ticket price.');
    for (const spectator of s.seats.keys()) {
      if (spectator === m) continue;
      if (!seated(s, spectator)) {
        remove(s, spectator);
        continue;
      }
      if (!price) continue;
      const paid = debitGold(world, spectator, price);
      if (!paid || !creditGold(world, m, price)) {
        if (paid) creditGold(world, spectator, price);
        remove(s, spectator);
        spectator.client.sendSystemMessage('Ticket payment failed. No gold was taken.');
      } else spectator.client.sendSystemMessage('Admitted for ' + price + ' gold.');
    }
    s.started = Date.now();
    s.until = s.started + castTime * s.play.acts.length + 10000;
    cue(s, s.started);
  }
  const side = (s, m) => (s.solo ? s.side : Number(s.host !== m));
  function change(s, m, choice) {
    check(s, m);
    requireThat(
      s.kind === 'epochs' && !s.solved && (s.solo || s.seats.size === 2),
      'The other era needs a player.',
    );
    for (const member of s.seats.keys()) check(s, member);
    if (choice === 'switch') {
      requireThat(s.solo, 'You can only switch eras in rehearsal.');
      s.side = 1 - s.side;
    } else if (choice === 'hint') {
      requireThat(side(s, m) === 1, 'Only the future knows the inscription.');
      s.hint = s.goals.map((i) => directions[i]).join(' / ');
    } else if (choice === 0 || choice === 1) {
      requireThat(!side(s, m), 'Only the past can turn a mirror.');
      s.angles[choice] = (s.angles[choice] + 1) % 4;
    } else if (choice === 'open') {
      requireThat(
        side(s, m) === 1 && s.angles.every((a, i) => a === s.goals[i]),
        'Point both mirrors at their marked stars first.',
      );
      s.solved = true;
      const now = Date.now();
      s.until = now + 60000;
      for (const member of s.seats.keys()) {
        if (!s.solo) {
          const chart = (member._starChart ??= { ink: 0, lore: 0 });
          if (chart.ink < 8 && !(chart.nextTide > now)) {
            chart.ink++;
            chart.nextTide = now + 86400000;
            world.markEntityProperties(member, 'mobile');
            member.client.sendSystemMessage('The two eras meet. One drop of stellar ink.');
          }
        }
        sendGlass(member, [[member.x, member.y, member.z, 0, 2]], 'tide');
        melody(member, 0, now);
      }
    }
    s.revision++;
  }
  function tick(now) {
    for (const s of sessions) {
      if (now >= s.until || !seated(s, s.host)) {
        close(s);
        continue;
      }
      for (const member of s.seats.keys()) if (!seated(s, member)) leave(s, member);
      if (s.started && now >= s.started + castTime * (s.act + 1)) {
        s.act++;
        if (s.act >= s.play.acts.length) close(s);
        else cue(s, now);
      }
    }
  }
  return { create, current, leave, join, start, nearby, side, change, tick };
}
