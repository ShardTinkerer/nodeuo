import { playSound, huedEffect } from '@uo/protocol';
import { nearbyClients, clientUpdateRange, MAX_UPDATE_RANGE } from '../world/visibility.js';
import { marketBook, reportMarket } from './living-markets.js';
import {
  alive,
  beside,
  changed,
  distance,
  ground,
  inform,
  online,
  showItem,
  stand,
  transaction,
} from './frontier-common.js';
import { resolveBackpack, notifyInventory } from './economy/market-delivery.js';
import { canCarry, pileWeight } from '../world/weight.js';

const ART = 0x2fe6;
const SHARD = 0x1f19;
export const voices = ['Tide', 'Star', 'Dawn'];
const hues = [0x48d, 0x48e, 0x489];
const tones = [1181, 1186, 1190];
const offsets = [
  [-2, -1],
  [0, -3],
  [2, -1],
];
export const currentSong = (w) => w._livingWorld?.aurora;
function requireThat(ok, text) {
  if (!ok) throw Error(text);
}

// The same five-note motif gains one note at each cadence. The first
// phrase visits all three stones. There are no consecutive repeated notes.
export function motif(seed) {
  const a = seed % 3,
    b = (a + 1 + ((seed >> 2) & 1)) % 3,
    c = 3 - a - b;
  const fourth = seed & 1 ? a : b;
  return [a, b, c, fourth, seed & 8 ? c : 3 - fourth - c];
}
export function crystalSites(ctx, p, terrainOnly = false) {
  const { world } = ctx;
  const sites = [...offsets, [0, 0]].map(([dx, dy]) => {
    const x = p.x + dx,
      y = p.y + dy;
    const q = stand(x, y, p.z, p.map);
    requireThat(
      q && Math.abs(q.z - p.z) <= 2 && (terrainOnly || !ctx.houses?.houseAt?.(x, y, p.map)),
      'Use a clear public site with level ground.',
    );
    if (terrainOnly) return q;
    for (const id of world.sectors.itemSerialsAt(p.map, x, y)) {
      const obj = world.items.get(id);
      requireThat(!obj || Math.abs(obj.z - q.z) > 8, 'Clear the stone sites and centre tile first.');
    }
    return q;
  });
  const centre = sites.pop();
  requireThat(
    sites.every((q) => beside(centre, q, 3)),
    'The centre must face all three crystals.',
  );
  return sites;
}

export function startSong(ctx, p, seed, expires, now = Date.now()) {
  const { world } = ctx;
  return transaction(world, () => {
    requireThat(!currentSong(world), 'Finish the current song first.');
    const sites = crystalSites(ctx, p);
    const book = marketBook(world);
    const id = (book.songSequence = (book.songSequence ?? 0) + 1);
    const song = (book.aurora = {
      id,
      ...p,
      seed,
      started: now,
      expires,
      phase: 0,
      step: 0,
      stones: [],
      players: [],
      paid: [],
      note: -1,
      until: 0,
    });
    try {
      for (const [i, q] of sites.entries()) {
        const item = ground(world, q, ART, voices[i] + ' crystal', hues[i]);
        song.stones.push({ ...q, serial: item.serial });
      }
      changed(world);
      return id;
    } catch (error) {
      endSong(world, id);
      throw error;
    }
  });
}
function owned(world, s, i) {
  const o = world.items.get(s.serial);
  return o &&
    o.parent == null &&
    o.movable === false &&
    o.itemId === ART &&
    o.x === s.x &&
    o.y === s.y &&
    o.z === s.z &&
    o.map === s.map &&
    o.name === voices[i] + ' crystal'
    ? o
    : null;
}
export function endSong(world, id) {
  const song = currentSong(world);
  if (!song || song.id !== id) return;
  transaction(world, () => {
    for (const [i, s] of song.stones.entries()) {
      const item = owned(world, s, i);
      if (item) {
        showItem(world, item, true);
        world.destroyItem(s.serial);
      }
    }
    delete world._livingWorld.aurora;
    changed(world);
  });
}

function chime(world, song, i, now, caption) {
  const p = song.stones[i];
  song.note = i;
  song.until = now + 1200;
  const sound = playSound({ soundId: tones[i], volume: 0xff, ...p });
  const flash = huedEffect({
    kind: 2,
    itemId: 0x375a,
    fromX: p.x,
    fromY: p.y,
    fromZ: p.z + 12,
    speed: 5,
    duration: 12,
    hue: hues[i],
    renderMode: 2,
  });
  for (const m of nearbyClients(world, p, null, MAX_UPDATE_RANGE)) {
    const d = distance(m, p);
    if (d > clientUpdateRange(m.client)) continue;
    try {
      if (d <= 18) m.client.send(sound);
      m.client.send(flash);
    } catch {
      continue;
    }
    if (d <= 18) inform(m, caption);
  }
}
export function tickSong(world, now) {
  const s = currentSong(world);
  if (!s) return;
  if (now >= s.expires || !s.stones.every((p, i) => owned(world, p, i))) return endSong(world, s.id);
  if (!s.replay || s.replay.next > now) return;
  const i = motif(s.seed)[s.replay.index++];
  chime(world, s, i, now, 'Echo ' + s.replay.index + ' / ' + voices[i]);
  if (s.replay.index >= 3 + s.phase) delete s.replay;
  else s.replay.next = now + 850;
  changed(world);
}
export function auroraSnapshot(s, actor, now) {
  if (!s || now >= s.expires || distance(actor, s) > 56) return;
  const { x, y, z, map, phase, seed } = s;
  return {
    x,
    y,
    z,
    map,
    phase,
    seed,
    radius: 52,
    note: s.until > now ? s.note : -1,
    stones: s.stones.map(({ serial, x, y, z }) => ({ serial, x, y, z })),
  };
}

export function playSong(world, m, op, now = Date.now()) {
  const s = currentSong(world);
  requireThat(s && s.expires > now, 'The northern lights have faded.');
  requireThat(
    online(world, m) &&
      alive(m) &&
      !m.hidden &&
      !(m.flags & 0x80) &&
      distance(s, m) <= 6 &&
      Math.abs(m.z - s.z) <= 5,
    'Stand near the circle, alive and visible.',
  );
  if (op === 'claim') {
    requireThat(
      s.phase === 3 && s.players.includes(m.serial) && !s.paid.includes(m.serial),
      'Only performers can collect a keepsake once.',
    );
    const pack = resolveBackpack(world, m);
    requireThat(
      pack &&
        canCarry(world, m, pileWeight({ itemId: SHARD })) &&
        (world._childrenByParent.get(pack.serial)?.size ?? 0) < 125,
      'Make room in your backpack.',
    );
    const item = world.createItem({
      parent: pack.serial,
      itemId: SHARD,
      name: 'Shard of the northern lights',
      hue: hues[s.seed % 3],
      movable: true,
      x: 48,
      y: 58,
      z: 0,
      map: m.map,
      amount: 1,
    });
    requireThat(item, 'Unable to create the keepsake.');
    s.paid.push(m.serial);
    world.markEntityProperties?.(item, 'item');
    changed(world);
    notifyInventory(m, item);
    return 'A shard of the northern lights is in your pack.';
  }
  requireThat(s.phase < 3, 'The song is complete. Look north.');
  requireThat(
    s.stones.every((p, i) => owned(world, p, i)),
    'The circle has been disturbed.',
  );
  if (op === 'listen') {
    requireThat(!s.replay && now >= (s.repeatAfter ?? 0), 'The notes are still ringing. Use Show score.');
    s.replay = { index: 0, next: now };
    s.repeatAfter = now + 12000;
    // Play the first tone on the same world tick as its regional snapshot.
    changed(world);
    return 'Listen or follow the notes in your journal.';
  }
  const i = op;
  requireThat(
    Number.isInteger(i) && i >= 0 && i < 3 && beside(m, s.stones[i], 5),
    'Move closer to the crystal.',
  );
  requireThat(!s.replay, 'Wait for the echo to finish.');
  requireThat(now >= (s.next ?? 0), 'Let the last note ring.');
  requireThat(motif(s.seed)[s.step] === i, 'That note is out of tune. Try again or show the score.');
  if (!s.players.includes(m.serial)) s.players.push(m.serial);
  s.next = now + 230;
  s.step++;
  if (s.step === 3 + s.phase) {
    s.phase++;
    s.step = 0;
    s.repeatAfter = 0;
    if (s.phase === 3) s.expires = Math.max(s.expires, now + 45000);
  }
  const message =
    s.phase === 3
      ? 'The sky opens. Look north and use [aurora for your shard.'
      : s.step === 0
        ? 'Phrase complete. A new light rises.'
        : voices[i] + ' rings true.';
  changed(world);
  chime(world, s, i, now, message);
  if (s.phase === 3)
    reportMarket(world, 'Moonglow', 'The northern lights answered the song of three crystals.', now);
  return message;
}
