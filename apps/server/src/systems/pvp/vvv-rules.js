// Combat, notoriety and scoring must agree about consenting opponents.
// Account keys stay internal. Each character has to opt in separately.
export function accountKey(mob) {
  const identity = mob?.accountName || mob?.client?.accountName || mob?.client?.account?.username || mob?.accountId;
  return identity ? 'a:' + String(identity).toLowerCase() : null;
}

export function participant(mob, world = mob?._world) {
  const row = world?._vvv?.people[accountKey(mob)];
  return row?.side && row.characters.includes(mob.serial) ? row : null;
}

export function onField(m, siege, radius = 30) {
  return !!siege && m?.map === 0 && (!m.nodeUOWorldLayer || m.nodeUOWorldLayer === 'base')
    && Math.max(Math.abs(m.x - siege.x), Math.abs(m.y - siege.y)) <= radius
    && Math.abs(m.z - siege.z) <= 16;
}

export function battleOpponents(a, b, now = Date.now()) {
  if (!a?.client || !b?.client || a === b || a.map !== 0 || b.map !== 0 || a._world !== b._world) return false;
  const siege = a._world?._vvv?.siege;
  if (!siege || siege.endsAt <= now || !onField(a, siege) || !onField(b, siege)) return false;
  if ((a._party && a._party === b._party) || (a._guild && a._guild === b._guild)) return false;
  const left = participant(a), right = participant(b);
  return !!left && !!right && left.side !== right.side;
}
