// One cycle is a left and a right footfall. A segment is measured in live
// tile coordinates, independent of RAF and the renderer's moving origin.
// A planted foot compresses the body rapidly, then the weight transfers
// slowly to the other hip. Never rotate the aim or mutate the walker.
export function createGait() {
  let phase = 0,
    strength = 0,
    running = 0,
    last;
  return function sample(eye, origin, now, yaw, player, amount = 1) {
    const x = origin.ox + eye.x,
      z = origin.oz + eye.z;
    const prev = last;
    last = { x, z, time: now, map: origin.map, mounted: eye.mounted, moving: eye.moving };
    const dt = now - prev?.time;
    const invalid =
      !amount ||
      eye.dead ||
      player.isFlying ||
      !prev ||
      dt > 225 ||
      prev.map !== origin.map ||
      prev.mounted !== eye.mounted;
    const distance = invalid ? 0 : Math.max(Math.abs(prev.x - x), Math.abs(prev.z - z));
    if (invalid || distance > 1.22 || dt < 0) {
      phase = strength = running = 0;
      return null;
    }
    const progress = (eye.moving || prev.moving) && distance > 0.00001;
    const run = !!player.moveRunning;
    running += (+run - running) * (1 - Math.exp(-dt / 90));
    if (progress) {
      // The shard permits exactly one tile per walk step. A running stride
      // is longer and the horse's canter has a separate, slower lead.
      const stride = eye.mounted ? 1.65 + 0.95 * running : 1 + 0.34 * running;
      phase = (phase + (Math.PI * distance) / stride) % (2 * Math.PI);
    }
    strength += (+progress - strength) * (1 - Math.exp(-dt / (progress ? 58 : 78)));
    if (strength < 0.009) {
      strength = 0;
      return null;
    }
    const tilt = Math.sin(phase),
      heel = Math.cos(phase * 2);
    const vertical = eye.mounted
      ? 0.046 * Math.sin(phase * 2) - 0.013 * heel * heel
      : -(0.032 + running * 0.021) * (heel + 0.25 * Math.sin(phase * 4) + 0.14 * heel * heel);
    const gain = strength * Math.min(1.5, amount);
    const lateral = tilt * gain * (eye.mounted ? 0.017 : 0.031 - 0.008 * running);
    const forward = eye.mounted ? 0 : gain * (0.014 + running * 0.007) * Math.sin(phase * 2);
    const c = Math.cos(yaw),
      s = Math.sin(yaw);
    return {
      x: c * lateral + s * forward,
      y: vertical * gain,
      z: s * lateral - c * forward,
      sway: gain * Math.sin(phase - 0.55) * (0.021 + running * 0.013),
      lift: gain * (heel * 0.016 + running * 0.011 * tilt),
    };
  };
}

export function gaitEye(pos, step, shoulder) {
  if (!step) return pos;
  const scale = shoulder ? 0.29 : 1;
  return { ...pos, x: pos.x + step.x * scale, y: pos.y + step.y * scale, z: pos.z + step.z * scale };
}
