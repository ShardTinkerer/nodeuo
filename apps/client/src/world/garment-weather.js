// The same mobile object survives an iso / perspective transition. A weak
// key cannot transfer a wet cloak to a newly spawned user of the same serial.
const coats = new WeakMap();
export const garmentState = (m) => coats.get(m);
export function wearWeather(m, now, rain, snow, sheltered) {
  if (!m) return;
  let c = coats.get(m);
  if (sheltered) rain = snow = 0;
  if (!c) {
    if (!(rain > 0 || snow > 0)) return;
    c = { time: now - 120, wet: 0, snow: 0, prints: 0 };
    coats.set(m, c);
  }
  if (now <= c.time) return c;
  const dt = (now - c.time) * 0.001;
  c.time = now;
  // Do not simulate a whole storm for an actor newly entering range.
  const exposed = Math.min(0.35, dt);
  c.snow = Math.min(1, Math.max(0, c.snow + exposed * snow * 0.27 - dt * (rain > 0.05 ? 0.5 : 0.045)));
  c.wet = Math.min(1, Math.max(0, c.wet + exposed * rain * 0.47 - dt * 0.032));
  if (c.wet > 0.18 && rain > 0.12) c.prints = 4;
  if (!c.wet && !c.snow) {
    coats.delete(m);
    return;
  }
  const damp = c.wet,
    ice = c.snow;
  c.fabric =
    ((255 - Math.round(damp * 54 + ice * 28)) << 16) |
    ((255 - Math.round(damp * 48 + ice * 9)) << 8) |
    (255 - Math.round(damp * 38));
  c.metal =
    ((255 - Math.round(damp * 24 + ice * 33)) << 16) | ((255 - Math.round(damp * 13 + ice * 11)) << 8) | 255;
  return c;
}

export function takePrint(c) {
  if (!c || !c.prints || c.wet < 0.08) return 0;
  return (c.wet * c.prints--) / 4;
}

// At most eight clothing samples for the crowded foreground. The roof field
// is already resident in the 3D renderer, including on an upper storey.
export function sampleCoats(buffer, view, field, inside, world) {
  if (!world || view.still) return 0;
  const { rain = 0, snow = 0 } = view.climate ?? {};
  let count = 0;
  for (let i = -1; i < (view.travellers?.length ?? 0) && count < 8; i++) {
    const a = i === -1 ? view.playerFigure : view.travellers[i];
    if (!a?.humanoid || a.ghost) continue;
    const k = 4 * ((Math.round(a.z) + 32) * 64 + Math.round(a.x) + 32);
    const roof = field?.[k + 2] ?? 0;
    const covered = inside || (roof > 0 && (roof - 128) / 7 > a.y + 0.6) || (a.self && world.playerIndoors);
    const m = world.mobiles.get(a.serial);
    const c = wearWeather(m, view.time, rain, snow, covered);
    if (!c) continue;
    const o = count++ * 4;
    buffer[o] = a.x;
    buffer[o + 1] = a.z;
    buffer[o + 2] = c.wet;
    buffer[o + 3] = c.snow;
  }
  return count;
}
