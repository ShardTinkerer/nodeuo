import { describe, it, expect, vi, afterAll } from 'vitest';
import { pointerRay, shoulderRig, zoomForFov, cameraCorrection } from '../src/renderer/diorama-camera.js';
import { floorPick, conflicts } from '../src/renderer/diorama-housing.js';
import { createCoverage } from '../src/renderer/diorama-report.js';
import { createGeometry } from '../src/renderer/diorama-geometry.js';
import { drawHeld } from '../src/renderer/diorama-gesture.js';
import { FLAG_WALL, FLAG_WET } from '../src/shared/tiledata-flags.js';
vi.hoisted(() => {
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} });
  vi.stubGlobal('document', { addEventListener: () => {} });
});
afterAll(() => vi.unstubAllGlobals());

const eye = { x: 0, y: 1.6, z: 0 };
const view = { first: true, eye, pitch: 0, yaw: 0, zoom: zoomForFov(90) };
const bounds = { width: 1200, height: 600, left: 100, top: 40 };
describe('Camera and construction', () => {
  it('keeps graphics-only reports local, anonymous and bounded', () => {
    const probe = createCoverage(),
      o = { id: 4, serial: 321, name: 'private' };
    probe.scene([o, { id: 5 }], [{ o }]);
    probe.actors(
      Array.from({ length: 640 }, (_, body) => ({ ...o, body })),
      null,
    );
    const data = probe.report();
    expect(data.unknownBodies).toHaveLength(512);
    expect(data.reliefArt).toEqual([{ graphic: '0x0004', samples: 1 }]);
    expect(data.unresolvedArt).toEqual([{ graphic: '0x0005', samples: 1 }]);
    expect(JSON.stringify(data)).not.toContain('private');
  });
  it('applies local plot warnings only to the relevant footprint', () => {
    const h = { x: 1, y: 0, z: 1, w: 7, d: 7 },
      model = { objects: [], ground: [], houses: [] };
    expect(conflicts(model, h)).toBe(false);
    model.objects.push({ x: 4, y: 0, z: 2, flags: FLAG_WALL });
    expect(conflicts(model, h)).toBe(true);
    model.objects[0].y = 5;
    expect(conflicts(model, h)).toBe(false);
    model.ground.push({ x: 0, y: 0, z: 0, flags: FLAG_WET });
    expect(conflicts(model, h)).toBe(true);
    expect(conflicts(model, { ...h, boat: true })).toBe(false);
  });
  it('holds a working lantern, tome or staff only for a living humanoid', () => {
    for (const item of [{ id: 0xa22 }, { name: 'spellbook' }, { name: 'staff' }]) {
      const m = { humanoid: true, gear: { 2: item } };
      const mesh = drawHeld(createGeometry(800), m);
      expect(mesh.data.every(Number.isFinite)).toBe(true);
      expect(mesh.limited).toBe(false);
      expect(drawHeld(createGeometry(), { ...m, ghost: true })).toBeNull();
      expect(drawHeld(createGeometry(), { ...m, humanoid: false })).toBeNull();
    }
  });
  it('unprojects CSS coordinates against the same basis as the shader', () => {
    expect(pointerRay(view, bounds, 700, 340).pitch).toBeCloseTo(0);
    expect(pointerRay(view, bounds, 700, 40).pitch).toBeCloseTo(Math.PI / 4);
    expect(pointerRay(view, bounds, 1000, 340).yaw).toBeCloseTo(Math.PI / 4);
    expect(pointerRay(view, bounds, 99, 340)).toBeNull();
    expect(pointerRay({ ...view, yaw: -0.75 }, bounds, 700, 340).yaw).toBeCloseTo(-0.75);
  });
  it('retracts immediately and extends smoothly after passing through doors', () => {
    const next = shoulderRig();
    const far = next(eye, 0, 0, 10, () => 10, false);
    expect(far.body).toBe(true);
    expect(far.eye.z).toBeGreaterThan(3);
    const near = next(eye, 0, 0, 26, () => 0.8, false, 1);
    expect(near.body).toBe(false);
    expect(near.eye).toBe(eye);
    const recover = next(eye, 0, 0, 42, () => 10, false);
    expect(recover.eye.z).toBeLessThan(far.eye.z);
    expect(next(eye, 0, 0, 58, () => 10, true).eye.z).toBe(far.eye.z);
  });
  it('centres the visible torso for photos, rechecking occlusion when H changes the framing', () => {
    const next = shoulderRig();
    const normal = next(eye, 0, 0, 50, () => 10, true);
    const photo = next(eye, 0, 0, 65, () => 10, true, 0, true);
    expect(normal.eye.x).not.toBeCloseTo(eye.x);
    expect(photo.eye.x).toBeCloseTo(eye.x);
    expect(photo.eye.y + (photo.eye.z - eye.z) * Math.tan(photo.pitch)).toBeCloseTo(eye.y - 0.67);
    expect(next(eye, 0, 0, 80, () => 0.6, true).body).toBe(false);
  });
  it('keeps a rider in front of a parapet when the head ray clears a gap', () => {
    const next = shoulderRig();
    const rider = { ...eye, y: 2.45, mounted: true };
    let queries = 0;
    const parapet = (from, _dx, _dy, _dz, limit) => {
      queries++;
      return from.y < 1.1 ? Math.min(3.2, limit) : limit;
    };
    const view = next(rider, 0, 0, 10, parapet, false);
    expect(view.body).toBe(true);
    expect(view.eye.z).toBeLessThan(3.2);
    expect(view.eye.z).toBeGreaterThan(2);
    next(rider, 0, 0, 26, parapet, false);
    expect(queries).toBe(2);
  });
  it('sees the raised parapet at the Trammel bridge even above an open passage', () => {
    const next = shoulderRig();
    const rider = { x: 0, y: 28 / 7 + 2.45, z: 0, mounted: true };
    const wall = (from, dx, dy, _dz, limit) => {
      const t = 3.5 / dx;
      const y = from.y + t * dy;
      return y >= 50 / 7 && y <= 53 / 7 ? Math.min(t, limit) : limit;
    };
    const view = next(rider, -Math.PI / 2, -0.023, 10, wall, false);
    expect(view.body).toBe(true);
    expect(view.eye.x).toBeLessThan(3.5);
  });
  it('only smooths a short clear rewind and never alters the logical position', () => {
    const origin = { ...eye, x: 1 },
      free = () => Infinity;
    for (const ms of [50, 150, 300]) {
      const ease = cameraCorrection(origin, eye, ms, free);
      expect(ease(ms).x).toBe(1);
      expect(ease(ms + 52.5).x).toBeCloseTo(0.5);
      expect(ease(ms + 107)).toBeNull();
    }
    expect(eye.x).toBe(0);
    expect(cameraCorrection(origin, eye, 0, () => 0.3)).toBeNull();
    expect(cameraCorrection({ ...origin, z: 20 }, eye, 0, free)).toBeNull();
  });
  it('finds the selected house floor from eyes and orbit, rejecting sky and off-map cursors', () => {
    const model = { ox: 1406, oz: 1626, height: -15, half: 25 };
    expect(floorPick(model, { ...view, pitch: -Math.PI / 4 }, -15)).toEqual({ x: 1406, y: 1624, z: -15 });
    expect(floorPick(model, view, 10)).toBeNull();
    expect(floorPick(model, { ...view, pitch: -0.01 }, -15)).toBeNull();
    // The orbital optical axis projects to NDC +0.16, above the screen centre.
    const center = pointerRay({ ...view, first: false, pitch: -0.7, yaw: Math.PI / 2 }, bounds, 700, 292);
    expect(floorPick(model, center, -15)).toMatchObject({ x: 1405, y: 1626 });
  });
});
