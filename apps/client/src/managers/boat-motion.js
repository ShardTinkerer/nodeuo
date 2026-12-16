// The manager and the renderer can run on different animation ticks. Keep
// the authoritative 0xF6 segment here, independent of 2D screen offsets or
// the terrain worker. Sampling it must never commit a move to the world.
const motions = new WeakMap();

export function boatOffset(entity, now) {
  const motion = motions.get(entity);
  if (!motion || entity.map !== motion.map) return;
  const { step, logicalMoved } = motion;
  const t = Math.min(1, Math.max(0, (now - step.startedAt) / step.durationMs));
  // Explicit passengers were moved to the destination by the packet handler.
  // Footprint-only riders stay at the source until the manager commits them.
  const f = logicalMoved ? t - 1 : t;
  return {
    x: (step.toX - step.fromX) * f + step.carryX * (1 - t),
    y: (step.toY - step.fromY) * f + step.carryY * (1 - t),
    z: logicalMoved ? (step.toZ - step.fromZ) * f + step.carryZ * (1 - t) : 0,
  };
}

export function endBoatMotion(step) {
  if (!step) return;
  if (motions.get(step.hull)?.step === step) motions.delete(step.hull);
  for (const { ent } of step.riders) {
    if (motions.get(ent)?.step === step) motions.delete(ent);
  }
}

export function beginBoatMotion(step, previous) {
  // A fast second packet may arrive mid-segment. Continue from the visible
  // position when the new source is the previous destination.
  const carry =
    previous?.toX === step.fromX && previous.toY === step.fromY
      ? boatOffset(step.hull, step.startedAt)
      : null;
  endBoatMotion(previous);
  step.carryX = carry?.x ?? 0;
  step.carryY = carry?.y ?? 0;
  step.carryZ = carry?.z ?? 0;
  const map = step.hull.map;
  motions.set(step.hull, { step, map, logicalMoved: true });
  for (const { ent, logicalMoved } of step.riders) motions.set(ent, { step, map, logicalMoved });
}
