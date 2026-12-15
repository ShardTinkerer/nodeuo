// One reversible path. Zero is the live isometric map, one is the normal
// WebGL camera. Neither the player nor the 2D camera moves during the flight.
import { TILE_HALF_W } from './iso.js';

const ISO_YAW = -Math.PI / 4;
const ISO_PITCH = -0.81;
const clamp = (t) => Math.max(0, Math.min(1, t));
function smooth(a, b, t) {
  const u = clamp((t - a) / (b - a));
  return u * u * (3 - 2 * u);
}
function turnFromMap(yaw) {
  return Math.atan2(Math.sin(yaw - ISO_YAW), Math.cos(yaw - ISO_YAW));
}

export function approach(t, first, zoom2d = 1, still = false, height = 768) {
  if (still || !first) {
    const fade = smooth(0, 1, t);
    return {
      lift: 0,
      turn: 1,
      scale: still ? 1 : 1 + 0.12 * fade,
      opacity: fade,
      ui: still ? fade : smooth(0.55, 1, t),
      track: 0,
    };
  }
  // At the handoff the two renderers agree on pixels per horizontal tile.
  // cameraFrame uses a vertical focal length of 1.58 * zoom, in half-heights.
  // A diagonal pair of UO axes spans sqrt(2) tiles across one 44px diamond.
  const zoom = Math.max(0.5, zoom2d);
  const gain = Math.min(4, (2.45 * (height / 768) ** 0.35) / Math.sqrt(zoom));
  const scale = 1 + gain * smooth(0, 0.65, t);
  const pixels = TILE_HALF_W * Math.SQRT2 * zoom * scale;
  const depth = (height * 0.79 * 1.18) / pixels;
  // Bound the starting rig inside the streamed neighbourhood. Compensate
  // with the lens on very small screens and at the extremes of map zoom.
  const distance = Math.min(21, Math.max(3.9, depth));
  const lens = Math.min(2.45, Math.max(0.84, (1.18 * distance) / depth));
  return {
    lift: distance * (1 - smooth(0.39, 1, t)) ** 1.35,
    turn: smooth(0.375, 0.97, t),
    look: smooth(0.424, 0.735, t),
    lens,
    scale,
    opacity: smooth(0.22, 0.465, t),
    ui: smooth(0.825, 1, t),
    track: smooth(0, 0.36, t),
  };
}

export function flightCamera({ eye, yaw, pitch, zoom }, flight) {
  if (!flight?.lift) return { eye, yaw, pitch, zoom };
  const { lift, turn, look = turn, lens = 1.18 } = flight;
  // Finish on the caller's unwrapped heading, including after several spins.
  const heading = yaw - turnFromMap(yaw) * (1 - turn);
  // Let the gaze rise ahead of the descending camera. The avatar passes
  // below the lens before the renderer switches to the hands or saddle.
  // Keep the eye above ground even when leaving while looking straight up.
  const slope = -ISO_PITCH + 0.28 * look;
  const radius = lift * Math.cos(slope);
  const aim = ISO_PITCH * (1 - look) + pitch * look * (1 - smooth(0, 0.94, lift));
  return {
    yaw: heading,
    pitch: aim,
    zoom: lens * (1 - turn) + zoom * turn,
    eye: {
      x: eye.x - Math.sin(heading) * radius,
      z: eye.z + Math.cos(heading) * radius,
      y: eye.y + Math.sin(slope) * lift - 0.14 * smooth(0, 4, lift),
    },
  };
}

export function passage(root, stage, camera) {
  const saved = {
    transform: stage.style.transform,
    transformOrigin: stage.style.transformOrigin,
    willChange: stage.style.willChange,
  };
  let reverse = false,
    active = true,
    previous,
    duration,
    t = 0;
  root.classList.add('d-passage');
  root.dataset.passage = 'loading';
  function restore() {
    Object.assign(stage.style, saved);
    root.style.removeProperty('--d-view');
    root.style.removeProperty('--d-ui');
    root.classList.remove('d-passage');
    delete root.dataset.passage;
    active = false;
  }
  function frame(now, first, still, eye, yaw = ISO_YAW) {
    if (!active) return;
    // Start on the first drawable frame, never at the start of asset loading.
    // A cold shader compile or a suspended tab must not skip the whole arc.
    const elapsed = Math.min(64, Math.max(0, now - (previous ?? now)));
    previous = now;
    duration ??= !first ? 340 : (reverse ? 880 : 1080) + (230 * Math.abs(turnFromMap(yaw))) / Math.PI;
    t = clamp(t + ((reverse ? -1 : 1) * elapsed) / (still ? 132 : duration));
    if ((!reverse && t === 1) || (reverse && t === 0)) {
      restore();
      return;
    }
    const p = approach(t, first, camera.zoom, still, window.innerHeight);
    if (still) Object.assign(stage.style, saved);
    else {
      // The rider sits higher in both renderers. Include the 2D camera's
      // manual peek offset so the zoom follows the avatar in a panned view.
      const x = camera.viewX + camera.viewW * 0.5 + (camera._panOffsetX || 0) * camera.zoom;
      const head = eye?.mounted ? 49 : 31;
      const y = camera.viewY + camera.viewH * 0.5 + ((camera._panOffsetY || 0) - head) * camera.zoom;
      const dx = (window.innerWidth * 0.5 - x) * p.track,
        dy = (window.innerHeight * 0.5 - y) * p.track;
      stage.style.transformOrigin = `${x}px ${y}px`;
      stage.style.willChange = 'transform';
      stage.style.transform = `translate3d(${dx}px,${dy}px,0) scale(${p.scale})`;
    }
    root.style.setProperty('--d-view', p.opacity.toFixed(4));
    root.style.setProperty('--d-ui', p.ui.toFixed(4));
    root.dataset.passage = reverse ? 'out' : 'in';
    return p;
  }
  function leave() {
    if (reverse) return;
    // On interruption preserve the exact last-composited frame. Only a
    // completed arrival needs to re-establish a fully opaque starting point.
    if (!active) {
      t = 1;
      root.style.setProperty('--d-view', '1');
      root.style.setProperty('--d-ui', '1');
      root.classList.add('d-passage');
    }
    previous = duration = undefined;
    reverse = active = true;
    root.dataset.passage = 'out';
  }
  return {
    frame,
    leave,
    restore,
    get active() {
      return active;
    },
    get exiting() {
      return reverse;
    },
  };
}
