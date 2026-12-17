// Combat hints share one short, bounded timeline across both views. The
// packet's coordinates never create a marker for an unknown actor.
const empty = Object.freeze([]);
const limit = 24;
const finiteId = (n) => Number.isInteger(n) && n > 0 && n < 0x40000000;
function visible(w, id) {
  const actor = w.player.serial === id ? w.player : w.mobiles?.get(id);
  return (
    !!actor &&
    !actor.dead &&
    !actor.isDead &&
    !actor.hidden &&
    !actor.ghost &&
    actor.visible !== false &&
    !(actor.flags & 0x80) &&
    actor.hp !== 0 &&
    (actor.map ?? w.mapId) === w.mapId &&
    Math.max(Math.abs(actor.x - w.player.x), Math.abs(actor.y - w.player.y)) <= 24
  );
}
function relevant(w, r) {
  return (
    !!w?.player &&
    !w.playerGhost &&
    r.map === w.mapId &&
    visible(w, r.sourceSerial) &&
    visible(w, r.targetSerial) &&
    (r.shape !== 'focus' || w.player.serial === r.targetSerial)
  );
}
export function activeCombatCues(w, now = Date.now()) {
  const rows = w?.combatTelegraphs;
  if (!rows?.length) return empty;
  let count = 0;
  for (const row of rows) {
    if (row.expiresAt > now && relevant(w, row)) rows[count++] = row;
  }
  rows.length = count;
  return rows;
}
export function acceptCombatCues(w, payload, offset = 0, now = Date.now()) {
  if (!w.player || !Array.isArray(payload?.telegraphs)) return;
  const rows = (w.combatTelegraphs ??= []);
  activeCombatCues(w, now);
  for (const r of payload.telegraphs.slice(-limit)) {
    if (
      !r ||
      !['focus', 'target'].includes(r.shape) ||
      !finiteId(r.sourceSerial) ||
      !finiteId(r.targetSerial) ||
      !Number.isSafeInteger(r.cursor) ||
      r.cursor < 0 ||
      !Number.isFinite(r.startsAt) ||
      !Number.isFinite(r.expiresAt) ||
      !relevant(w, r)
    )
      continue;
    const duration = r.expiresAt - r.startsAt;
    if (duration < 50 || duration > 30000) continue;
    const start = r.startsAt - (Number.isFinite(offset) ? offset : 0);
    if (start > now + 500 || start + duration <= now) continue;
    const startsAt = Math.min(start, now);
    const old = rows.findIndex((o) => o.sourceSerial === r.sourceSerial && o.shape === r.shape);
    if (old >= 0) {
      if (rows[old].cursor >= r.cursor) continue;
      rows.splice(old, 1);
    }
    if (rows.length >= limit) rows.shift();
    const { cursor, sourceSerial, targetSerial, map, shape } = r;
    rows.push({
      cursor,
      sourceSerial,
      targetSerial,
      map,
      shape,
      startsAt,
      expiresAt: startsAt + Math.min(3000, duration),
      radius: 1,
    });
  }
}
