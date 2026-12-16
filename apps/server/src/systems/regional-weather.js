const automatic = new WeakMap();
const storms = new WeakMap();
const severe = (p) => (p.kind === 'storm' || p.kind === 'snow') && p.intensity >= 0.45;
const kinds = ['rain', 'fog', 'rain', 'storm', 'snow', 'fog'];
const cycle = 8 * 60_000;
const span = 240_000;

// Recreate a four-minute pass from the absolute clock, including after a
// restart. Anchors are public landmarks, never coordinates of online actors.
// Staff cues on the same facet win. The global weather channel remains intact.
export function automaticFronts(world, now, anchors, records, weatherKind) {
  const current = [];
  if (weatherKind == null || weatherKind === 0xfe)
    for (let i = 0; i < anchors.length; i++) {
      const a = anchors[i];
      const slot = Math.floor((now + i * 90_000) / cycle);
      const startedAt = slot * cycle - i * 90_000;
      const expiresAt = startedAt + span;
      if (
        now >= expiresAt ||
        records.some((r) => r.map === a.map && r.layer === 'base' && kinds.includes(r.kind))
      )
        continue;
      const dx = (slot + i) & 1 ? 0.55 : -0.55;
      const kind = kinds[(slot + i) % kinds.length];
      current.push({
        id: 'weather-' + a.id + '-' + slot,
        kind,
        x: a.x - Math.round(dx * 120),
        y: a.y,
        z: a.z,
        map: a.map,
        layer: 'base',
        radius: 58,
        dx,
        dy: 0,
        intensity: kind === 'storm' ? 0.92 : 0.72,
        startedAt,
        expiresAt,
      });
    }
  automatic.set(world, current);
  return current;
}
export function stopAutomaticFronts(world) {
  automatic.delete(world);
}

// Automatic shelter uses the exact same centre and radius as the client.
// A renderer may feather the edge, but the server never samples client state.
export function regionalStorm(world, m, now) {
  // The regional ledger publishes a fresh array on edits and expiry. Index
  // severe weather once per revision, outside the per-vendor AI loop.
  const events = world._livingWorld?.regional;
  const forecast = automatic.get(world);
  if (!events?.length && !forecast?.length) return false;
  let active = events && storms.get(events);
  if (events && !active) storms.set(events, (active = events.filter(severe)));
  const local = (p) => {
    if (
      p.map !== m.map ||
      p.layer !== (m.nodeUOWorldLayer || 'base') ||
      now < p.startedAt ||
      now >= p.expiresAt
    )
      return false;
    const t = (now - p.startedAt) * 0.001;
    return Math.hypot(m.x - p.x - p.dx * t, m.y - p.y - p.dy * t) < p.radius * 0.67;
  };
  return !!(active?.some(local) || forecast?.some((p) => severe(p) && local(p)));
}
