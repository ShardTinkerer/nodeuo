import { mahjongHandAt, mahjongPacket, readMahjongPacket } from '@uo/protocol';
import { inRange } from '../../world/visibility.js';
import { queryTarget } from './query-visibility.js';

export function canUseMahjong(state, item) {
  const mob = state.mobile;
  return !!item && !state._closed && mob?.client === state && !mob.dead && !mob.ghost
    && !item.parent && inRange(mob, item, 5) && queryTarget(state, item.serial) === item;
}

function playersPacket(item, world) {
  const g = item.mahjong;
  return mahjongPacket(item.serial, 2, w => {
    w.writeU16(4);
    for (let seat = 0; seat < 4; seat++) {
      const player = world.mobiles.get(g.seats[seat]);
      w.writeU32(player?.serial ?? 0);
      w.writeU8(g.dealer === seat ? 1 : 2);
      w.writeU8(seat);
      w.writeU32(g.scores[seat]);
      w.writeU16(0); w.writeU8(0);
      w.writeU8(g.publicHands[seat] ? 1 : 0);
      w.writeAsciiFixed(player?.name ?? '', 30);
      w.writeU8(player?.client?._mahjongTable === item ? 0 : 1);
    }
  });
}

function generalPacket(item) {
  return mahjongPacket(item.serial, 5, w => {
    w.writeU32(1); // public scores, no spectator vision
    w.writeU8(item.mahjong.dice[0]); w.writeU8(item.mahjong.dice[1]);
    w.writeU8(0); w.writeU16(300); w.writeU16(300); w.writeU8(0);
    w.writeU16(335); w.writeU16(335);
  });
}

const HONOURS = { north: 28, east: 29, south: 30, west: 31, 'green-dragon': 32, 'red-dragon': 33, 'white-dragon': 34 };
function tileValue(type) {
  if (HONOURS[type]) return HONOURS[type];
  const [suit, rank] = type.split('-');
  return ({ bamboo: 0, circle: 9, character: 18 })[suit] + Number(rank);
}

// Project the existing command game's wall, private hands and discards onto
// the 670x670 table. Never transmit tile.index, which reveals the type.
function tilesPacket(item, viewer) {
  const g = item.mahjong;
  return mahjongPacket(item.serial, 4, w => {
    w.writeU16(g.wall.length + g.hands.concat(g.discards).reduce((sum, group) => sum + group.length, 0));
    function tile(number, value, seat, offset, edge, level = 0, flipped = true) {
      const along = 165 + (offset % 17) * 20;
      const across = edge + Math.floor(offset / 17) * 32;
      const coord = seat === 0 || seat === 3 ? across : 640 - across;
      w.writeU8(number); w.writeU8(value);
      w.writeU16(seat % 2 ? along : coord);
      w.writeU16(seat % 2 ? coord : along);
      w.writeU8(level); w.writeU8(seat); w.writeU8(flipped ? 16 : 0);
    }
    for (let i = 0; i < g.wall.length; i++) {
      const level = Math.floor(i / 17) % 2;
      tile(g.wall[i].tableNumber, 0, Math.floor(i / 34), i % 17, 110 + level * 5, level, false);
    }
    for (let seat = 0; seat < 4; seat++) {
      const visible = viewer === seat || g.publicHands[seat];
      g.hands[seat].forEach((t, i) => tile(t.tableNumber, visible ? tileValue(t.type) : 0, seat, i, 5));
      g.discards[seat].forEach((t, i) => tile(t.tableNumber, tileValue(t.type), seat, i, 170));
    }
  });
}

function removeSeat(item, seat) {
  const g = item.mahjong;
  g.seats[seat] = null;
  // Return a departing hand face-down. Neither the next occupant nor
  // other seats should be shown the departing player's private tiles.
  for (const tile of g.hands[seat].splice(0)) {
    g.wall.splice(Math.floor(Math.random() * (g.wall.length + 1)), 0, tile);
  }
  g.publicHands[seat] = false;
  if (g.dealer === seat) g.dealer = Math.max(0, g.seats.findIndex(Boolean));
}

function publish(item, world, tiles = false) {
  const g = item.mahjong;
  const recipients = [];
  g.seats.forEach((serial, seat) => {
    if (!serial) return;
    const state = world.mobiles.get(serial)?.client;
    if (state?._mahjongTable === item && canUseMahjong(state, item)) {
      recipients.push([state, seat]);
    } else {
      removeSeat(item, seat);
      tiles = true;
      if (state?._mahjongTable === item) {
        state._mahjongTable = null;
        state.send(mahjongPacket(item.serial, 0x1A));
      }
    }
  });
  const players = playersPacket(item, world);
  const general = generalPacket(item);
  for (const [state, seat] of recipients) {
    state.send(players);
    state.send(general);
    if (tiles) state.send(tilesPacket(item, seat));
  }
}

export function leaveMahjong(state) {
  const item = state._mahjongTable;
  if (!item) return;
  state._mahjongTable = null;
  const seat = item.mahjong.seats.indexOf(state.mobile?.serial);
  if (seat >= 0 && state.mobile?.client === state) removeSeat(item, seat);
  if (!state._closed) state.send(mahjongPacket(item.serial, 0x1A));
  publish(item, state.ctx.world, true);
}

// Persisted games may refer to a session that ended before the last save.
export function prepareMahjong(state, item) {
  if (!canUseMahjong(state, item)) return false;
  const world = state.ctx.world;
  const game = item.mahjong;
  if (game) {
    game.seats.forEach((serial, seat) => {
      if (!serial) return;
      const owner = world.mobiles.get(serial)?.client;
      if (owner?._mahjongTable !== item) removeSeat(item, seat);
      else if (!canUseMahjong(owner, item)) leaveMahjong(owner);
    });
  }
  return true;
}

export function syncMahjong(state, item) {
  if (!canUseMahjong(state, item) || !item.mahjong?.seats.includes(state.mobile.serial)) return;
  if (state._mahjongTable && state._mahjongTable !== item) leaveMahjong(state);
  if (state._mahjongTable !== item) {
    state._mahjongTable = item;
    state.send(mahjongPacket(item.serial, 0x19));
  }
  const game = item.mahjong;
  const tiles = game.wall.concat(...game.hands, ...game.discards);
  if (tiles.some(tile => tile.tableNumber == null)) {
    tiles.forEach((tile, index) => { tile.tableNumber = index; });
  }
  publish(item, state.ctx.world, true);
}

// Map only moves that exist in the command game's model. Do not treat
// arbitrary client coordinates as permission to move another hand.
function moveTile(state, item, seat, r) {
  const g = item.mahjong;
  const number = r.readU8();
  r.readU8();
  const direction = r.readU8();
  r.readU8();
  const flipped = r.readU8();
  const oldY = r.readU16(), oldX = r.readU16();
  r.readU8();
  const y = r.readU16(), x = r.readU16();
  if (!flipped || direction > 3 || x > 640 || y > 640) return;
  const target = mahjongHandAt(x, y);
  const index = g.hands[seat].findIndex(t => t.tableNumber === number);
  let action;
  if (target === seat && g.wall.at(-1)?.tableNumber === number && mahjongHandAt(oldX, oldY) < 0) action = 'draw';
  else if (target === -1 && index >= 0 && mahjongHandAt(oldX, oldY) === seat) action = 'discard ' + index;
  else return;
  state.ctx.commands?.dispatch('mahjong ' + item.serial + ' ' + action, {
    state, sender: state.mobile, world: state.ctx.world,
  });
}

export function handleMahjong(state, packet) {
  const frame = readMahjongPacket(packet);
  const item = state._mahjongTable;
  if (!item || frame?.gameSerial !== item.serial || state.mobile?.client !== state) return;
  if (!canUseMahjong(state, item)) return leaveMahjong(state);
  const { sub, r } = frame;
  const g = item.mahjong;
  const seat = g.seats.indexOf(state.mobile.serial);
  if (seat < 0) return;
  if (sub === 0x17 && r.remaining === 15) return moveTile(state, item, seat, r);
  if (sub === 6 && !r.remaining) return leaveMahjong(state);
  if (sub === 0x0B && !r.remaining) {
    g.dice = [1 + Math.floor(Math.random() * 6), 1 + Math.floor(Math.random() * 6)];
  } else if (sub === 0x0D && !r.remaining && seat === g.dealer) {
    g.scores.fill(30000);
  } else if ((sub === 0x0A && r.remaining === 5) || (sub === 0x0F && r.remaining === 1 && seat === g.dealer)) {
    const to = r.readU8();
    const other = state.ctx.world.mobiles.get(g.seats[to])?.client;
    if (to === seat || other?._mahjongTable !== item || !canUseMahjong(other, item)) return;
    if (sub === 0x0F) g.dealer = to;
    else {
      const amount = r.readU32();
      if (!amount || amount > g.scores[seat]) return;
      g.scores[seat] -= amount;
      g.scores[to] += amount;
    }
  } else if (sub === 0x16 && r.remaining === 4) {
    g.publicHands[seat] = !!(r.readU32() & 1);
  } else return;
  publish(item, state.ctx.world, sub === 0x16);
}
