// A single path in both directions. Zero is the live isometric map, one
// is the normal WebGL camera. Ease the turn on the shortest arc only after
// the two views share the same centre. World coordinates never change.
const clamp = (t) => Math.max(0, Math.min(1, t));
function smooth(a, b, t) {
  const u = clamp((t - a) / (b - a));
  return u * u * (3 - 2 * u);
}
export function approach(t, first, zoom2d = 1, still = false) {
  const turn = smooth(0.32, 0.926, t),
    h = smooth(0.03, 0.94, t);
  const orbit = still || !first;
  const lift = orbit ? 0 : (1 - h) ** 2 * (16 / Math.sqrt(Math.max(0.5, zoom2d))) + 2 * (1 - h);
  return {
    lift,
    turn: orbit ? 1 : turn,
    scale: still ? 1 : 1 + (first ? Math.min(3.35, 2.4 / Math.sqrt(zoom2d)) : 0.18) * smooth(0.005, 0.64, t),
    opacity: orbit ? smooth(0, 1, t) : smooth(0.235, 0.558, t),
    ui: still ? t : smooth(0.78, 1, t),
    track: orbit ? 0 : smooth(0.019, 0.482, t),
  };
}
export function flightCamera({ eye, yaw, pitch, zoom }, flight) {
  if (!flight?.lift) return { eye, yaw, pitch, zoom };
  const fixed = -Math.PI / 4;
  const delta = Math.atan2(Math.sin(yaw - fixed), Math.cos(yaw - fixed));
  const a = fixed + delta * flight.turn,
    b = -0.81 + (pitch + 0.81) * flight.turn;
  const radius = flight.lift * Math.cos(b);
  return {
    yaw: a,
    pitch: b,
    zoom: (1 - flight.turn) * 1.25 + zoom * flight.turn,
    eye: {
      x: eye.x - Math.sin(a) * radius,
      z: eye.z + Math.cos(a) * radius,
      y: eye.y - Math.sin(b) * flight.lift - (eye.mounted ? 0.94 : 0.67) * smooth(0.25, 2.9, flight.lift),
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
    start,
    from = 0,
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
  function frame(now, first, still) {
    if (!active) return;
    const duration = still ? 132 : !first ? 380 : reverse ? 920 : 1190;
    start ??= now;
    t = clamp(from + ((reverse ? -1 : 1) * Math.max(0, now - start)) / duration);
    if ((!reverse && t === 1) || (reverse && t === 0)) {
      restore();
      return;
    }
    const p = approach(t, first, camera.zoom, still);
    if (still) Object.assign(stage.style, saved);
    else {
      const x = camera.viewX + camera.viewW * 0.5;
      const y = camera.viewY + camera.viewH * 0.5 - 34 * camera.zoom;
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
    if (!active) t = 1;
    from = t;
    start = undefined;
    reverse = active = true;
    root.style.setProperty('--d-view', '1');
    root.style.setProperty('--d-ui', '1');
    root.classList.add('d-passage');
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
