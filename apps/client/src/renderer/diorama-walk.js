import { bus } from '../core/event-bus.js';
import { walker } from '../managers/walker.js';
import { boatOffset } from '../managers/boat-motion.js';

const OCTANT = Math.PI / 4;
const CONTROLS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft', 'ShiftRight']);
const TAP_LIMIT_MS = 250;

// UO enumerates north through northwest clockwise. Incoming facing may
// also have its high run bit set.
export function playerYaw(mobile) {
  return (mobile.direction & 7) * OCTANT;
}

/**
 * Read the visual UO position without advancing the 2D animation clock.
 * The logical coordinates of a remote mobile may already include every
 * queued 0x77 step. Remove these before interpolating the active segment.
 */
export function mobilePosition(m, now = performance.now()) {
  let { x, y, z = 0 } = m;
  const drift = boatOffset(m, now);
  if (drift) {
    x += drift.x;
    y += drift.y;
    z += drift.z;
  }
  const queued = m.queuedStepCount ?? 0;
  for (let i = 0; i < queued; i++) {
    const step = m.steps[m._stepsHead + i];
    x -= step.dx;
    y -= step.dy;
    z -= step.dz;
  }
  const duration = m.offsetEndAt - m.offsetStartAt;
  if (!(duration > 0 && m.offsetEndAt > now)) return { x, y, z, moving: queued > 0 };

  // Inverse of Mobile.beginMoveStep. The screen Y delta combines the row
  // and elevation; treating it as a row alone moves the camera sideways
  // on stairs. moveSortStartRow/EndRow retain the exact horizontal motion.
  const remaining = Math.min(1, (m.offsetEndAt - now) / duration);
  const row = m.moveSortStartRow - m.moveSortEndRow;
  const diagonal = m.offsetStartX / 22;
  return {
    x: x + ((row + diagonal) * remaining) / 2,
    y: y + ((row - diagonal) * remaining) / 2,
    z: z + ((22 * row - m.offsetStartY) * remaining) / 4,
    moving: true,
  };
}

/** Heading relative to the camera. Opposite keys cancel each other. */
function heading(held) {
  const forward = Number(held.has('KeyW')) - Number(held.has('KeyS'));
  const right = Number(held.has('KeyD')) - Number(held.has('KeyA'));
  return right || forward ? Math.atan2(right, forward) : null;
}

const hasMovementKey = (held) => held.has('KeyW') || held.has('KeyA') || held.has('KeyS') || held.has('KeyD');

export function createEyeWalk(scene, world) {
  const held = new Set();
  let inherited;
  const running = () => held.has('ShiftLeft') || held.has('ShiftRight');
  const doc = globalThis.document;
  let tap = null;
  let blurred = false;
  let disposed = false;
  let player = world.player;
  let map = world.mapId;
  function stop() {
    held.clear();
    inherited = null;
    tap = null;
  }
  function onBlur() {
    blurred = true;
    stop();
  }
  function onFocus() {
    blurred = false;
  }
  function onFocusIn(event) {
    if (!event.target?.closest?.('.uo-diorama')) stop();
  }
  function onPointerLockChange() {
    if (!doc.pointerLockElement?.closest?.('.uo-diorama')) stop();
  }
  function onVisibilityChange() {
    if (doc.hidden) stop();
  }
  function acceptsInput() {
    if (blurred || doc?.hidden) return false;
    if (doc?.pointerLockElement) return !!doc.pointerLockElement.closest?.('.uo-diorama');
    const active = doc?.activeElement;
    return (
      !active || active === doc.body || active === doc.documentElement || !!active.closest?.('.uo-diorama')
    );
  }

  // Entering from the isometric view must retire any existing input pump.
  // Keep the walker's in-flight reservations intact until the shard replies.
  scene._heldDirs?.clear();
  scene._heldDirsRun = false;
  scene._mouseHeld = false;
  scene._mouseShift = false;
  scene._cancelAutowalk?.();
  const unsubscribe = [
    'player:teleported',
    'player:death-status',
    'net:session-reset',
    'macro:stop-movement',
  ].map((topic) => bus.on(topic, stop));
  globalThis.window?.addEventListener('blur', onBlur);
  globalThis.window?.addEventListener('focus', onFocus);
  doc?.addEventListener('visibilitychange', onVisibilityChange);
  doc?.addEventListener('focusin', onFocusIn);
  doc?.addEventListener('pointerlockchange', onPointerLockChange);

  function key(code, down) {
    if (inherited) {
      if (code.startsWith('Shift')) inherited.run = down;
      const direction = {
        KeyW: 0,
        ArrowUp: 0,
        KeyD: 2,
        ArrowRight: 2,
        KeyS: 4,
        ArrowDown: 4,
        KeyA: 6,
        ArrowLeft: 6,
      }[code];
      if (direction != null) {
        if (down && inherited.dirs.has(direction)) return true;
        // Never reinterpret a world-space key as a second camera-space step.
        if (!down) {
          inherited.dirs.delete(direction);
          if (!inherited.dirs.size) inherited = null;
          else inherited.direction = scene._resolveHeldDirection(inherited.dirs);
          return true;
        }
        inherited = null;
      }
    }
    if (disposed || !CONTROLS.has(code)) return false;
    if (!down) held.delete(code);
    else if (!held.has(code) && acceptsInput()) {
      held.add(code);
      // A quick tap can end entirely between two frames. Keep one intent
      // for the next update, including the run modifier at key-down.
      if (code.startsWith('Key')) {
        const angle = heading(held);
        tap = angle == null ? null : { angle, run: running(), at: performance.now() };
      }
    }
    return true;
  }

  function tick(now, yaw, origin) {
    if (world.player !== player || world.mapId !== map) {
      stop();
      player = world.player;
      map = world.mapId;
    }
    if (!player) return { x: 0, y: 1.6, z: 0, moving: false, dead: false, mounted: false };
    if ((tap || held.size || inherited) && !acceptsInput()) stop();
    if (inherited && !disposed && !player.frozen && walker.canStep(now))
      scene._sendMove(inherited.direction, inherited.run, now);
    const liveHeading = heading(held);
    const quick = tap && !hasMovementKey(held) && performance.now() - tap.at <= TAP_LIMIT_MS ? tap : null;
    tap = null;
    const angle = liveHeading ?? quick?.angle;
    if (!disposed && angle != null && Number.isFinite(yaw) && !player.frozen && walker.canStep(now)) {
      // Same entry point as the held-key pump. GameScene owns turns, local
      // collision checks, mounted/run cadence, prediction and the 0x02 packet.
      const direction = Math.round((yaw + angle) / OCTANT) & 7;
      scene._sendMove(direction, liveHeading == null ? quick.run : running(), now);
    }
    const pos = mobilePosition(player, now);
    const dead = !!(world.playerGhost || player.isDead || player.dead || player.ghost);
    const mounted = !dead && !!(player.isMounted || player.equipment?.has?.(25));
    return {
      x: pos.x - origin.ox,
      y: (pos.z - origin.height) / 7 + (mounted ? 2.45 : 1.6),
      z: pos.y - origin.oz,
      moving: pos.moving,
      dead,
      mounted,
    };
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    stop();
    for (const off of unsubscribe) off();
    globalThis.window?.removeEventListener('blur', onBlur);
    globalThis.window?.removeEventListener('focus', onFocus);
    doc?.removeEventListener('visibilitychange', onVisibilityChange);
    doc?.removeEventListener('focusin', onFocusIn);
    doc?.removeEventListener('pointerlockchange', onPointerLockChange);
  }
  return {
    key,
    tick,
    stop,
    dispose,
    inherit(value) {
      inherited = value;
    },
  };
}
