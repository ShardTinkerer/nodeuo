import { afterEach, describe, expect, it, vi } from 'vitest';
import { approach, flightCamera, passage } from '../src/renderer/diorama-passage.js';
import { cameraFrame } from '../src/renderer/diorama-gl.js';
import { TILE_HALF_W } from '../src/renderer/iso.js';

const view = { eye: { x: 7, y: 1.6, z: -2 }, yaw: -Math.PI / 4, pitch: -0.02, zoom: 1 };

describe('Flight geometry', () => {
  it('matches the horizontal scale of the live map at the handoff', () => {
    for (const [height, zoom] of [[720, 1], [1080, 0.5], [900, 2], [768, 4]]) {
      const flight = approach(0.35, true, zoom, false, height);
      const pose = flightCamera(view, flight);
      const { lens } = cameraFrame({ ...pose, first: true }, 1600, height);
      const pixelsPerTile = (lens[1] * height) / (2 * flight.lift);
      expect(pixelsPerTile).toBeCloseTo(TILE_HALF_W * Math.SQRT2 * zoom * flight.scale);
      expect(pose.yaw).toBeCloseTo(-Math.PI / 4);
    }
  });

  it('turns at most half a circle and arrives at the exact eye even after several full spins', () => {
    for (let i = 0; i < 8; i++) {
      const current = { ...view, yaw: Math.PI * (6 + i / 4), pitch: i % 2 ? 1.42 : -1.47, zoom: 1.9 };
      let previous = flightCamera(current, approach(0, true));
      expect(Math.abs(current.yaw - previous.yaw)).toBeLessThanOrEqual(Math.PI + 1e-10);
      for (let j = 1; j <= 100; j++) {
        const pose = flightCamera(current, approach(j / 100, true));
        expect(Math.abs(pose.yaw - current.yaw)).toBeLessThanOrEqual(Math.abs(previous.yaw - current.yaw));
        expect(pose.eye.y).toBeGreaterThanOrEqual(current.eye.y);
        expect(pose.eye.y).toBeLessThanOrEqual(previous.eye.y);
        previous = pose;
      }
      expect(previous).toEqual(current);
    }
  });

  it('moves the avatar below the frame before switching to first-person geometry', () => {
    for (const mounted of [false, true]) {
      const eye = { ...view.eye, y: mounted ? 2.45 : 1.6, mounted };
      const threshold = mounted ? 1.54 : 0.92;
      const flight = Array.from({ length: 100 }, (_, i) => approach(i / 100, true)).find(p => p.lift < threshold);
      const pose = flightCamera({ ...view, eye }, flight);
      const { basis, lens } = cameraFrame({ ...pose, first: true }, 1280, 720);
      const head = [eye.x - pose.eye.x, eye.y + 0.16 - pose.eye.y, eye.z - pose.eye.z];
      const dot = offset => head.reduce((sum, n, j) => sum + n * basis[offset + j], 0);
      expect((dot(3) * lens[1]) / dot(6)).toBeLessThan(-1);
    }
  });
});

function setup() {
  vi.stubGlobal('window', { innerWidth: 1280, innerHeight: 768 });
  const props = new Map();
  const classes = new Set();
  const root = {
    dataset: {},
    style: { setProperty: props.set.bind(props), removeProperty: props.delete.bind(props) },
    classList: { add: classes.add.bind(classes), remove: classes.delete.bind(classes) },
  };
  const saved = { transform: 'none', transformOrigin: 'center', willChange: 'auto' };
  const stage = { style: { ...saved } };
  const camera = { viewX: 80, viewY: 20, viewW: 900, viewH: 500, zoom: 2, _panOffsetX: 4, _panOffsetY: 7 };
  return { journey: passage(root, stage, camera), props, classes, stage, saved, root };
}
afterEach(() => vi.unstubAllGlobals());

describe('Live canvas handoff', () => {
  it('starts on the first rendered frame and limits a cold shader stall', () => {
    const { journey, root, stage } = setup();
    expect(root.dataset.passage).toBe('loading');
    const start = journey.frame(5000, true, false, { mounted: true });
    expect(start.scale).toBe(1);
    expect(start.opacity).toBe(0);
    expect(stage.style.transformOrigin).toBe('538px 186px');
    const next = journey.frame(12000, true, false, { mounted: true });
    expect(next.scale).toBeGreaterThan(1);
    expect(next.opacity).toBe(0);
    expect(journey.active).toBe(true);
  });

  it('does not replace a partial entry with an opaque image when reversing', () => {
    const { journey, props, stage, saved, classes, root } = setup();
    let last;
    for (let now = 0; now <= 400; now += 40) last = journey.frame(now, true, false);
    const previous = [...props];
    const transform = stage.style.transform;
    expect(last.opacity).toBeGreaterThan(0);
    expect(last.opacity).toBeLessThan(1);
    journey.leave();
    expect([...props]).toEqual(previous);
    expect(journey.frame(415, true, false)).toEqual(last);
    expect(stage.style.transform).toBe(transform);
    expect(journey.frame(455, true, false).opacity).toBeLessThan(last.opacity);
    for (let now = 495; now <= 900; now += 40) journey.frame(now, true, false);
    expect(journey.active).toBe(false);
    expect(stage.style).toEqual(saved);
    expect(classes.size).toBe(0);
    expect(props.size).toBe(0);
    expect(root.dataset.passage).toBeUndefined();
  });

  it('uses only opacity from the first reduced-motion frame to the last and on return', () => {
    const { journey, stage, saved, props } = setup();
    for (const start of [0, 500]) {
      for (let i = 0; i < 5; i++) {
        const p = journey.frame(start + i * 32, true, true);
        expect(stage.style).toEqual(saved);
        expect(flightCamera(view, p)).toEqual(view);
        expect(p.scale).toBe(1);
      }
      journey.frame(start + 160, true, true);
      expect(journey.active).toBe(false);
      if (!start) {
        journey.leave();
        expect(props.get('--d-view')).toBe('1');
      }
    }
    expect(props.size).toBe(0);
  });

  it('restores styles during an aborted load and keeps the separate orbit camera stationary', () => {
    const { journey, stage, saved, props } = setup();
    const p = journey.frame(0, false, false);
    expect(flightCamera(view, p)).toEqual(view);
    journey.restore();
    journey.restore();
    expect(stage.style).toEqual(saved);
    expect(props.size).toBe(0);
    expect(journey.frame(120, false, false)).toBeUndefined();
  });
});
