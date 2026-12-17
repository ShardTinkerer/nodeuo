// Keep these in the ordinary depth-tested particle pass. The reticle and
// HUD must never reveal an attacker on the other side of a wall.
const gold = [1, 0.53, 0.125],
  ember = [1, 0.235, 0.043];
const teal = [0.15, 0.95, 0.89],
  frost = [0.25, 0.66, 1];
const ivory = [1, 0.91, 0.66],
  moon = [0.65, 0.48, 1];
const clamp = (t) => Math.max(0, Math.min(1, t));
const tau = 2 * Math.PI;
const big = new Set(['dragon', 'ettin', 'ogre', 'troll', 'demon', 'dinosaur']);
export const cuePoints = 480;

// An open crescent for attention, with two incised tips facing the viewer.
// A cool edge denotes our own confirmed wind-up.
// Neither arc represents damage range or predicts when a hit will land.
function crescent(dot, m, player, incoming, t, still, compact) {
  const age = still ? 0.4 : t;
  const intensity = still ? 0.63 : 0.78 * Math.min(1, 0.28 + age * 10, (1 - age) * 4);
  const a = incoming ? gold : teal,
    b = incoming ? ember : frost;
  const facing = Math.atan2(player.z - m.z, player.x - m.x);
  const radius = (m.mounted || big.has(m.species) ? 0.89 : 0.62) + 0.21 * (1 - clamp(age * 4)) ** 2;
  const extent = Math.PI * (0.53 + 0.34 * clamp(age * 3));
  const y = m.y + 0.091;
  const count = compact ? 17 : 30;
  for (const side of [-1, 1]) {
    for (let i = 0; i < count; i++) {
      const f = i / (count - 1),
        angle = facing + side * (0.21 + f * extent);
      const x = Math.cos(angle),
        z = Math.sin(angle);
      dot(
        m.x + radius * x,
        y,
        m.z + radius * z,
        i === 0 ? ivory : f < 0.55 ? a : b,
        radius * (compact ? 0.44 : 0.293),
        intensity * (1.15 - f * 0.82),
      );
      if (!compact && i % 5 === 0)
        dot(m.x + (radius + 0.115) * x, y, m.z + (radius + 0.115) * z, a, 0.105, intensity * 0.86);
    }
    const cx = Math.cos(facing),
      cz = Math.sin(facing);
    for (let i = 0; i < 8; i++) {
      const u = i / 7,
        forward = radius + 0.24 - 0.25 * u,
        lateral = side * 0.205 * u;
      dot(
        m.x + cx * forward - cz * lateral,
        y + 0.019,
        m.z + cz * forward + cx * lateral,
        i === 0 ? ivory : a,
        0.125,
        intensity,
      );
    }
    if (still || compact) continue;
    for (let i = 0; i < 9; i++) {
      const life = (i * 0.618 + age * 1.17) % 1;
      const h = life * (1.16 + 0.39 * Math.sin(1.319 * i));
      const angle = facing + side * (0.61 + (i % 4) * 0.43 + h * 0.54);
      const r = radius - 0.08 * h;
      dot(
        m.x + Math.cos(angle) * r,
        y + h,
        m.z + Math.sin(angle) * r,
        i % 3 ? a : ivory,
        0.05 + 0.049 * (1 - life),
        intensity * Math.sin(life * Math.PI) * 0.82,
      );
    }
  }
}

// A visible casting gesture gathers light around the hands. No spell,
// target or school is inferred from notoriety or equipment.
function charge(dot, m, pose, still, compact) {
  const t = still ? 0.5 : clamp(pose.t);
  const lift = Math.sin(t * Math.PI) ** 2;
  const tint = pose.tint;
  const ink = tint ? [((tint >> 16) & 255) / 255, ((tint >> 8) & 255) / 255, (tint & 255) / 255] : moon;
  const angle = Math.PI - ((m.dir ?? 0) * Math.PI) / 4 + (m.turn ?? 0);
  const sx = Math.sin(angle),
    sz = Math.cos(angle);
  const forward = (big.has(m.species) ? 0.9 : 0.404) + lift * 0.138;
  const y = m.y + (m.mounted ? 0.63 : 0) + 1.16 + lift * 0.36;
  const value = still ? 0.6 : clamp(Math.sin(t * Math.PI) * 1.44);
  const count = compact ? 9 : 17;
  for (const s of [-1, 1]) {
    const hand = s * (0.166 + 0.082 * lift);
    const x = m.x + sx * forward + sz * hand,
      z = m.z + sz * forward - sx * hand;
    dot(x, y, z, ink, 0.473, value * 0.84);
    dot(x, y, z, ivory, 0.12, value);
    for (let i = 0; i < count; i++) {
      const f = i / count;
      const a = s * (tau * (t - f * 0.6) + 0.5);
      const r = 0.055 + f * 0.23;
      const dx = Math.cos(a) * r;
      dot(x + sz * dx, y + Math.sin(a) * r, z - sx * dx, ink, 0.105, value * (1.1 - 0.73 * f));
    }
  }
}

function valid(world, m) {
  if (!m || m.self || m.fall != null || m.ghost || !Number.isFinite(m.x + m.y + m.z)) return false;
  const actor = world.mobiles?.get(m.serial);
  return (
    !!actor &&
    !actor.dead &&
    !actor.ghost &&
    actor.hp !== 0 &&
    actor.visible !== false &&
    !actor.hidden &&
    !(actor.flags & 0x80) &&
    (actor.map ?? world.mapId) === world.mapId &&
    (actor.body || actor.bodyId || 0) === m.body
  );
}

// Apply only to the sampled pose, never to the mobile or the network
// direction. Leave attack, cast, locomotion and explicit gaze in charge.
export function attend(player, actors, cues) {
  if (!player || player.ghost) return;
  for (const cue of cues) {
    if (cue.shape !== 'focus' || cue.targetSerial !== player.serial) continue;
    const m = actors.find((a) => a.serial === cue.sourceSerial);
    if (!m || m.self || m.ghost || m.action || m.stride || m.lift || m.gazeSerial) continue;
    if (m.humanoid) m.gazeSerial = player.serial;
    else m.attentive = true;
  }
}

export function paintCombat({ world, player, actors, cues, at, now, pose, still, compact, buffer, start }) {
  let offset = start,
    combatCues = 0,
    castCues = 0;
  const end = Math.min(buffer.length, start + cuePoints * 8);
  const dot = (x, y, z, colour, width, alpha) => {
    if (offset + 8 > end || alpha <= 0) return;
    buffer[offset++] = x;
    buffer[offset++] = y;
    buffer[offset++] = z;
    buffer[offset++] = colour[0];
    buffer[offset++] = colour[1];
    buffer[offset++] = colour[2];
    buffer[offset++] = width;
    buffer[offset++] = alpha;
  };
  if (player && !player.ghost && player.serial === world.player?.serial) {
    const marked = cues?.length ? new Set() : null;
    for (const cue of cues ?? []) {
      if (combatCues >= (compact ? 2 : 3)) break;
      if (cue.map !== world.mapId || !(cue.startsAt <= at && at < cue.expiresAt)) continue;
      const incoming = cue.targetSerial === player.serial;
      if (
        cue.shape === 'focus'
          ? !incoming
          : cue.shape !== 'target' || (!incoming && cue.sourceSerial !== player.serial)
      )
        continue;
      const id = incoming ? cue.sourceSerial : cue.targetSerial;
      if (marked.has(id)) continue;
      // Our own reply must not mask a newly acquired enemy.
      if (!incoming && cues.some((r) => r.sourceSerial === id && r.targetSerial === player.serial)) continue;
      const m = actors.find((a) => a.serial === id);
      if (!valid(world, m)) continue;
      marked.add(id);
      crescent(
        dot,
        m,
        player,
        incoming,
        (at - cue.startsAt) / (cue.expiresAt - cue.startsAt),
        still,
        compact,
      );
      combatCues++;
    }
    for (const m of actors) {
      if (castCues >= (compact ? 2 : 4)) break;
      if (m.action !== 'cast' || !valid(world, m)) continue;
      const p = pose(m.serial, now);
      if (p?.kind !== 'cast' || p.release) continue;
      charge(dot, m, p, still, compact);
      castCues++;
    }
  }
  return { offset, combatCues, castCues };
}
