import { EffectKind, huedEffect, playSound, manaUpdate } from '@uo/protocol';
import { NodeUOChannel, NodeUOChannelFlag, NodeUOChannelMessage } from '@uo/nodeuo-protocol';
import { sendNodeUOChannel } from '../net/handlers/nodeuo-modern.js';
import { moonPhases, visibleConstellation } from './astronomy.js';
import { inWorldLayer } from '../world/visibility.js';

export const inks = ['Sea glass', 'Amber', 'Rose', 'Indigo', 'Jade'];
export const hues = [0x489, 0x35, 0x21, 0x482, 0x59d];
export const songs = ['Dawn', 'Storm', 'Hearth', 'Silence'];
const notes = [[1181, 1190, 1196], [746, 749, 748], [1028, 1038, 1044], []];
export const distance = (a, b) =>
  a && b && a.map === b.map && inWorldLayer(a, b)
    ? Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y))
    : Infinity;
export const point = (m) => ({ x: m.x, y: m.y, z: m.z, map: m.map, nodeUOWorldLayer: m.nodeUOWorldLayer });
export const toHouse = (houses, p) => houses.houseAt(p.x, p.y, p.map);
export const ready = (world, m) =>
  !!m?.client &&
  !m.client._closed &&
  m.client.mobile === m &&
  m.hp > 0 &&
  !m.ghost &&
  !m.dead &&
  world.mobiles.get(m.serial) === m;
export function requireThat(ok, text) {
  if (!ok) throw Error(text);
}

export function skyAt(clock, now, map) {
  const hour = clock.hourOfDay(now);
  const eclipse = hour >= 12 && hour < 13;
  const comet = hour >= 23 || hour < 1;
  return {
    hour,
    eclipse,
    comet,
    moons: moonPhases(now),
    name: visibleConstellation(now, map),
    sign: eclipse
      ? 'Solar eclipse'
      : comet
        ? 'Comet of Glass'
        : hour >= 6 && hour < 18
          ? 'High sun'
          : 'Star tide',
  };
}

// Each two-hour interval moves the footprint one tile across the sill.
// The server computes contacts before any projection is sent. Moving the
// client clock, replaying an effect or previewing a draft cannot fire a latch.
export function paneTiles(origin, pane, hour) {
  if (hour < 6 || hour >= 18) return [];
  const start = Math.floor((hour - 6) / 2) - 3;
  const tiles = [];
  for (let i = 0; i < 9; i++) {
    const u = (i % 3) - 1 + start,
      v = Math.floor(i / 3) + 1;
    const [dx, dy] = [
      [u, v],
      [-v, u],
      [-u, -v],
      [v, -u],
    ][pane.face];
    const x = origin.x + dx,
      y = origin.y + dy,
      colour = pane.cells[i];
    const onRune = dx === pane.dx && dy === pane.dy && colour === pane.ink;
    tiles.push([x, y, origin.z, colour, onRune ? 1 : 0]);
  }
  return tiles;
}

export function sendGlass(mob, tiles, kind = 'glass') {
  if (!tiles.length || !mob.client) return;
  const [x, y, z, colour] = tiles.find((t) => t[4]) ?? tiles[Math.floor(tiles.length / 2)];
  const hue = hues[colour],
    itemId = kind === 'glass' ? 0x375a : 0x376a;
  const sent = sendNodeUOChannel(mob.client, {
    channel: NodeUOChannel.Combat,
    namespace: 'nodeuo.effects',
    kind: NodeUOChannelMessage.Event,
    flags: NodeUOChannelFlag.LossTolerant,
    payload: {
      kind: 'graphic',
      type: EffectKind.Stationary,
      graphic: itemId,
      sx: x,
      sy: y,
      sz: z,
      tx: x,
      ty: y,
      tz: z,
      duration: 8,
      speed: 5,
      hue,
      renderMode: 0,
      stage: { map: mob.map, tiles },
    },
  });
  if (!sent)
    mob.client.send(
      huedEffect({
        kind: EffectKind.Stationary,
        fromX: x,
        fromY: y,
        fromZ: z,
        toX: x,
        toY: y,
        toZ: z,
        itemId,
        speed: 5,
        duration: 12,
        hue,
      }),
    );
}

// Called only after the viewer has received the projected item or actor.
// The serial of an awakened decoration is private. Only its virtual actor
// crosses the wire. Neither rule text nor a passage destination belongs here.
export function sendSceneCue(state, item, kind, actorSerial, projection) {
  const viewer = state.mobile;
  if (!state.nodeUOJsonTransport || state._closed || !viewer || viewer.client !== state ||
      !state._visibleItems?.has(item.serial) || !Number.isFinite(distance(viewer, item))) return false;
  const actor = kind === 'awaken' || kind === 'guide';
  if (actor && (!actorSerial || actorSerial === item.serial)) return false;
  const lamp = kind === 'lantern';
  const { x, y, map } = item;
  const z = item.z + (lamp ? 12 : 0);
  return sendNodeUOChannel(state, {
    channel: NodeUOChannel.Combat,
    namespace: 'nodeuo.effects',
    kind: NodeUOChannelMessage.Event,
    flags: NodeUOChannelFlag.LossTolerant,
    payload: {
      kind: 'graphic', type: EffectKind.Stationary, graphic: lamp ? 0x376a : 0x375a,
      sx: x, sy: y, sz: z, tx: x, ty: y, tz: z,
      speed: 8, duration: 12, hue: lamp ? 2213 : actor ? hues[1] : hues[0], renderMode: 0,
      sceneCue: { kind, map, serial: actor ? actorSerial : item.serial, ...(projection?{projection}:{}) },
    },
  });
}

export function tone(mob, song, beat) {
  const soundId = notes[song]?.[beat];
  if (soundId) mob.client.send(playSound({ soundId, x: mob.x, y: mob.y, z: mob.z, volume: 0xff }));
}
export function spendMana(world, mob, cost) {
  requireThat(mob.mana >= cost, 'You need ' + cost + ' mana.');
  mob.mana -= cost;
  world.markMobileVitals?.(mob);
  mob.client.send(manaUpdate({ serial: mob.serial, current: mob.mana, max: mob.manaMax }));
}
