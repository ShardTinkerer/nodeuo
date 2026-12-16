// A camera-local envelope. Never put the eased value back on the region
// event: map transitions, replays and reduced motion have separate clocks.
const levels = [0.26, 0.48, 0.74, 1];
export function activeCrystal(world, light) {
  const cue = world.aurora,
    point = cue?.stones?.[cue.note];
  if (
    !light ||
    !point?.serial ||
    cue.map !== world.mapId ||
    !Number.isInteger(cue.note) ||
    cue.note < 0 ||
    cue.note > 2
  )
    return null;
  const item = world.items?.get(point.serial);
  if (
    !item ||
    item.hidden ||
    item.parent ||
    item.itemId !== 0x2fe6 ||
    item.x !== point.x ||
    item.y !== point.y ||
    item.z !== point.z ||
    (item.map ?? cue.map) !== cue.map
  )
    return null;
  return [item.x, item.z / 7 + 0.42, item.y, Math.sqrt(light[0]) * (0.93 + 0.07 * Math.sin(light[3] * 3.7))];
}
const clamp = (x) => Math.min(1, Math.max(0, x));
export function northernSky() {
  let gain = 0,
    last = null,
    facet,
    seed = 0,
    peak = null;
  return (world, model, now, night, weather, still, visible) => {
    const event = world.aurora;
    if (
      !visible ||
      model.underground ||
      model.map !== world.mapId ||
      (event &&
        (event.map !== model.map ||
          !Number.isInteger(event.phase) ||
          !levels[event.phase] ||
          !Number.isFinite(event.intensity))) ||
      night <= 0.2
    ) {
      last = peak = null;
      gain = 0;
      return null;
    }
    if (!event && !gain) return null;
    const dark = clamp((night - 0.2) / 0.64);
    const visibility =
      1 -
      0.86 * clamp(Math.max(weather?.haze || 0, weather?.storm || 0, weather?.snow || 0, weather?.rain || 0));
    const target = event
      ? levels[event.phase] * clamp(event.intensity) * dark * dark * (3 - 2 * dark) * visibility
      : 0;
    if (event) {
      const key = event.seed >>> 0;
      if (key !== seed || facet !== model.map) {
        seed = key;
        facet = model.map;
        last = peak = null;
        gain = 0;
      }
    }
    if (facet !== model.map) {
      gain = 0;
      last = peak = null;
      return null;
    }
    const dt = last == null ? 0 : Math.max(0, now - last);
    if (last == null || still) gain = target;
    else gain += (target - gain) * (1 - Math.exp(-dt / (target > gain ? 650 : 910)));
    last = now;
    if (event?.phase === 3 && target > 0 && !still) peak ??= now;
    else peak = null;
    if (Math.abs(gain - target) < 0.002) gain = target;
    if (gain < 0.002) return null;
    // A single short trail on entering the final phase, then long quiet gaps.
    const age = peak == null ? -1 : (((now - peak) % (14400 + (seed % 6100))) - 630) / 1450;
    return [gain, (seed % 7919) / 7919, age > 0 && age < 1 ? age : -1, still ? 0 : now / 1000];
  };
}
