// The standard 0x5B clock gives a time, never an emulator's time scale.
// Advance it only when a negotiated timeline provides a period.
export function readClock(hour, period, now = Date.now()) {
  if (!Number.isFinite(hour) || hour < 0 || hour >= 24) return null;
  return { hour, period: Number.isFinite(period) && period >= 10000 ? period : 0, at: now };
}
export function gameHour(clock, now) {
  if (!clock) return null;
  if (!clock.period) return clock.hour;
  return (clock.hour + 24 * Math.max(0, now - clock.at) / clock.period) % 24;
}
export function sunProjection(hour, level) {
  if (hour == null) return { skew:.5, height:.5, opacity:.45 };
  const arc = Math.max(0, Math.min(1,(hour - 6) / 16)) * Math.PI;
  const daylight = Math.sin(arc);
  const k = Math.max(0, 1 - level / 14);
  return {
    skew: Math.cos(arc) * (.28 + .36 * k),
    height: .33 + .23 * (1-daylight),
    opacity: .14 + k * (.16 + daylight * .15),
  };
}
export function weatherFromTimeline(p, previous) {
  if (!Number.isFinite(p?.weather)) return null;
  const kind = p.weather & 255;
  const last = previous?.kind === kind ? previous : null;
  const particles = Math.min(70,Math.max(0, (p.intensity ?? p.particles ?? last?.particles ?? 0) | 0));
  const temperature = Math.min(127,Math.max(-128,(p.temperature ?? last?.temperature ?? 0) | 0));
  return {kind, particles:kind >= 254 ? 0 : particles, temperature};
}
