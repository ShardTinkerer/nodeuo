import { cameraFrame } from './diorama-gl.js';

// The pointer, reticle and housing brush all use the same rendered lens.
export function pointerRay(view, rect, clientX, clientY) {
  const { width, height, left, top } = rect;
  if (!width || !height || !view) return null;
  const u = (clientX - left) / width;
  const v = (clientY - top) / height;
  if (!(u >= 0 && u <= 1 && v >= 0 && v <= 1)) return null;
  const { basis: b, lens, eye } = cameraFrame(view, width, height);
  const x = (2 * u - 1) / lens[0],
    y = (1 - 2 * v - lens[2]) / lens[1];
  const dx = b[6] + x * b[0] + y * b[3];
  const dy = b[7] + x * b[1] + y * b[4];
  const dz = b[8] + x * b[2] + y * b[5];
  return {
    eye: { x: eye[0], y: eye[1], z: eye[2] },
    yaw: Math.atan2(dx, -dz),
    pitch: Math.atan2(dy, Math.hypot(dx, dz)),
  };
}

// Retract immediately against an obstacle. Ease only on the way out.
// Rays start at the player's head, including when mounted on a slope.
export function shoulderRig() {
  let arm = 0,
    last = 0,
    prior;
  return (pos, yaw, pitch, now, distance, still, revision = 0) => {
    const ca = Math.cos(yaw),
      sa = Math.sin(yaw);
    const tilt = Math.max(-1.22, Math.min(1.05, pitch - 0.26));
    const radius = pos.mounted ? 4.65 : 3.65;
    const back = Math.cos(tilt) * radius;
    const dx = -sa * back + ca * 0.72,
      dz = ca * back + sa * 0.72;
    const dy = -Math.sin(tilt) * radius + 0.3;
    const length = Math.hypot(dx, dy, dz);
    // Do not raycast thousands of static triangles again on idle frames.
    // A changed leaf, boat, origin or camera always invalidates this result.
    if (
      !prior ||
      prior.revision !== revision ||
      prior.x !== pos.x ||
      prior.y !== pos.y ||
      prior.z !== pos.z ||
      prior.yaw !== yaw ||
      prior.pitch !== pitch ||
      prior.mounted !== pos.mounted
    ) {
      // The head ray alone can pass between two battlements while the
      // rider disappears. Trace from the torso to the SAME camera point.
      // A parallel ray would pass underneath the bridge's raised parapet.
      const nx = dx / length, ny = dy / length, nz = dz / length;
      let hit = distance(pos, nx, ny, nz, length + 0.25);
      if (hit > 0.95) {
        const drop = pos.mounted ? 1.4 : 0.84;
        const lower = { x: pos.x, y: pos.y - drop, z: pos.z };
        const span = Math.hypot(dx, dy + drop, dz);
        const clearance = distance(lower, dx / span, (dy + drop) / span, dz / span, hit * span / length);
        hit = Math.min(hit, clearance * length / span);
      }
      prior = {
        ...pos,
        yaw,
        pitch,
        revision,
        hit,
      };
    }
    const hit = prior.hit;
    const limit = Math.max(0, Math.min(length, hit - 0.25));
    const dt = now - last;
    arm = still || !last || dt > 250 || arm > limit ? limit : arm + (limit - arm) * (1 - Math.exp(-dt / 90));
    if (limit - arm < 0.001) arm = limit;
    last = now;
    if (arm < 0.7) return { eye: pos, pitch, body: false };
    const f = arm / length;
    return {
      eye: { x: pos.x + dx * f, y: pos.y + dy * f, z: pos.z + dz * f },
      pitch: tilt - 0.055,
      body: true,
    };
  };
}

export function zoomForFov(degrees) {
  return 1 / (1.58 * Math.tan((degrees * Math.PI) / 360));
}

// Only smooth a one-step server rewind if the segment stays unobstructed.
// The walker, input, and movement packets keep their authoritative position.
export function cameraCorrection(from, to, start, distance) {
  if (!from || !to) return null;
  const dx = from.x - to.x,
    dy = from.y - to.y,
    dz = from.z - to.z;
  const len = Math.hypot(dx, dy, dz);
  if (
    len < 0.015 ||
    len > 1.65 ||
    Math.abs(dy) > 0.72 ||
    distance(to, dx / len, dy / len, dz / len, len) < len
  )
    return null;
  return (now) => {
    const t = Math.max(0, 1 - (now - start) / 105);
    if (!t) return null;
    const u = t * t * (3 - 2 * t);
    return { ...to, x: to.x + dx * u, y: to.y + dy * u, z: to.z + dz * u };
  };
}
