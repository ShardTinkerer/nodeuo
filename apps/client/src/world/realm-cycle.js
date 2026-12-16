const bare = Object.freeze({ phase: 0, strength: 0, winter: 0, spring: 0, summer: 0, autumn: 0 });

export function decodeCalendar(c) {
  if (
    !c ||
    !Number.isInteger(c.index) ||
    c.index < 0 ||
    c.index > 3 ||
    !Number.isSafeInteger(c.at) ||
    c.at < 0 ||
    !Number.isInteger(c.span) ||
    !((c.span === 0 && c.at === 0) || (c.span >= 60000 && c.span <= 31536000000))
  )
    return;
  return { index: c.index, at: c.at, span: c.span, view: { ...bare } };
}

// One phase for the whole viewer. No allocation between snapshots.
export function cycleAt(w, now = Date.now()) {
  const packet = w?.nodeUORegional?.weather,
    c = packet?.calendar;
  if (!c || now >= packet.until || packet.viewer !== w.player?.serial || packet.map !== w.mapId) return bare;
  const t = c.span ? Math.min(1, Math.max(0, (5 * (now + packet.offset - c.at)) / c.span - 4)) : 0;
  const a = c.view,
    phase = c.index + t * t * (3 - 2 * t);
  a.strength = 1;
  a.phase = phase;
  a.spring = Math.max(0, 1 - Math.min(phase, 4 - phase));
  a.summer = Math.max(0, 1 - Math.abs(phase - 1));
  a.autumn = Math.max(0, 1 - Math.abs(phase - 2));
  a.winter = Math.max(0, 1 - Math.abs(phase - 3));
  return a;
}
