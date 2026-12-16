// A fixed radius keeps the feet planted while the camera turns. Zoom
// controls the focal length. Focus is measured from the soles to the crown.
export function portraitCamera(mesh, width, height, { zoom = 1, focus = 0.81 } = {}, angle = 0) {
  const { low, high, radius } = mesh;
  const span = Math.max(0.001, high - low);
  const gain = Math.max(1, Math.min(5, Number(zoom) || 1));
  const scale = Math.min((width * 0.482) / radius, (height * 0.935) / (span + radius * 0.12)) * gain;
  const limit = Math.max(0, 0.5 - (height * 0.46) / (span * scale));
  // A tall hat or raised staff can be well above the wearer's eyes.
  // Normalized garment anchors refer to the anatomy, not these attachments.
  const level = mesh.humanoid && span > 1.5 ? (Math.min(high, 1.743 * focus) - low) / span : focus;
  const lift = Math.max(-limit, Math.min(limit, level - 0.5));
  const centre = (high + low) * 0.5 + span * lift;
  const weight = Math.min(1, Math.max(0, (gain - 1) / 2.1)) * Math.min(1, Math.max(0, (focus - 0.55) / 0.3));
  const pan = mesh.eyes ? weight * (mesh.eyes.x * Math.cos(angle) + mesh.eyes.z * Math.sin(angle)) : 0;
  return { scale, centre, pan };
}
export function portraitMotion(t, active = true) {
  if (!active) return [0, 0, 0];
  const phase = t % 9.5;
  const blink = Math.max(0, 1 - Math.min(Math.abs(phase - 3.1), Math.abs(phase - 8.3)) / 0.145);
  return [Math.sin(t * 1.72), blink * blink * (3 - 2 * blink), Math.sin(t * 1.29 + 0.6)];
}
