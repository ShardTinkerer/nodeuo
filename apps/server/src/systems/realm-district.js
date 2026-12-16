export function districtState(world, point, now = Date.now()) {
  const districts = world._livingWorld?.districts;
  if (!districts?.length || (point.nodeUOWorldLayer || 'base') !== 'base') return;
  return districts.find(
    (d) =>
      d.until > now &&
      d.map === point.map &&
      Math.abs(d.z - point.z) <= 12 &&
      Math.max(Math.abs(d.x - point.x), Math.abs(d.y - point.y)) <= 22,
  );
}
export function residentResponse(world, npc, plan, now) {
  const area = districtState(world, npc, now);
  if (!area || plan.mode === 'shelter' || area.phase === 'festival') return plan;
  const occupied = area.phase === 'occupied';
  const base = npc._artisan?.home ?? npc;
  const dest = occupied ? base : area;
  // Do not move a worker far enough to reassign the home counter.
  const limit = (d) => Math.min(11, Math.max(-11, d));
  return {
    ...plan,
    duty: undefined,
    activity: occupied ? 'Taking shelter' : 'Repairing the square',
    mode: occupied ? 'shelter' : 'rebuild',
    reason: occupied ? 'The east road is unsafe.' : 'The guild needs oak for the scaffolds.',
    destination: {
      map: area.map,
      x: base.x + limit(dest.x - base.x + (npc.serial % 3) - 1),
      y: base.y + limit(dest.y - base.y + (occupied ? -2 : 1)),
      z: Math.abs(base.z - dest.z) > 5 ? base.z : dest.z,
    },
    goalRadius: 2,
    facing: npc.direction & 7,
    gesture: occupied ? undefined : 9,
    next: occupied ? 'Report to the guild' : 'Resume trade',
  };
}
