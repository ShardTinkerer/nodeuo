// @vitest-environment happy-dom
import { describe, expect, it, vi, afterEach } from 'vitest';
import { portraitCamera, portraitMotion } from '../src/renderer/portrait-camera.js';
import { actorContact, contactPainter } from '../src/renderer/diorama-ground.js';
import { PortraitStage, portraitFraming, studioLocation, zoomTarget } from '../src/ui/portrait-stage.js';

vi.mock('../src/world/world.js', () => ({ world: {} }));
vi.mock('../src/managers/profile-manager.js', () => ({ profile: { get: () => false } }));

const model = { humanoid: true, high: 1.75, low: 0, radius: 0.65, eyes: { x: 0.032, z: 0.08 } };
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('portrait presentation', () => {
  it('uses the player region, shelter and lighting without needing the private pack', () => {
    const harbour = { mapId: 1, player: { x: 1488, y: 1760 } };
    expect(studioLocation(harbour)).toBe('vesper-dawn');
    expect(studioLocation({ ...harbour, lightLevel: 15 })).toBe('vesper-night');
    expect(studioLocation({ ...harbour, playerIndoors: true })).toBe('gallery-at-dusk');
    expect(studioLocation({ mapId: 0, player: { x: 5800, y: 1100 } })).toBe('green-acres');
    expect(studioLocation({ mapId: 2 })).toBe('valley-at-dawn');
  });
  it('keeps the eye focus on the wearer when a hat extends the bounding box', () => {
    const face = zoomTarget('face');
    const eye = portraitCamera(model, 500, 700, face);
    const hat = portraitCamera({ ...model, high: 2.22 }, 500, 700, face);
    expect(hat.centre).toBeCloseTo(1.743 * face.focus);
    expect(eye.centre).toBeGreaterThan(1.47);
    expect(eye.pan).toBeCloseTo(model.eyes.x);
    expect(portraitCamera(model, 500, 700, face, Math.PI / 2).pan).toBeCloseTo(model.eyes.z);
    const full = portraitCamera(model, 500, 700, zoomTarget('full'));
    expect(full.pan).toBe(0);
    expect(full.scale * model.high).toBeLessThan(700);
    expect(full.centre).toBeCloseTo(model.high / 2);
  });
  it('follows the selected equipment slot from boots to headwear', () => {
    const levels = [3, 4, 7, 13, 6].map(
      (layer) => portraitCamera(model, 500, 700, zoomTarget('detail', layer)).centre,
    );
    expect(levels).toEqual([...levels].sort((a, b) => a - b));
    expect(new Set(levels).size).toBe(levels.length);
  });
  it('eases through slot changes and immediately honours reduced motion', () => {
    const stage = { focus: 'full' };
    const full = portraitFraming(stage, 0, true);
    stage.focus = 'face';
    expect(portraitFraming(stage, 5, true)).toEqual(full);
    const mid = portraitFraming(stage, 115, true);
    expect(mid.zoom).toBeCloseTo((1 + zoomTarget('face').zoom) / 2);
    stage.focus = 'detail';
    stage.layer = 3;
    expect(portraitFraming(stage, 125, true)).toEqual(mid);
    expect(portraitFraming(stage, 345, true)).toEqual(zoomTarget('detail', 3));
    stage.layer = 6;
    expect(portraitFraming(stage, 350, false)).toEqual(zoomTarget('detail', 6));
    expect(stage.travel).toBeNull();
  });
  it('gives motion two short blinks and a stable off state', () => {
    expect(portraitMotion(3.1, false)).toEqual([0, 0, 0]);
    expect(portraitMotion(3.1)[1]).toBe(1);
    expect(portraitMotion(8.3)[1]).toBe(1);
    expect(portraitMotion(8.45)[1]).toBe(0);
  });
  it('coalesces turns, sleeps behind the fitting room and cancels animation on disposal', () => {
    vi.useFakeTimers();
    const fade = { addColorStop: vi.fn() };
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
      new Proxy(
        {},
        {
          get: (_, method) => () => (String(method).endsWith('Gradient') ? fade : undefined),
        },
      ),
    );
    const canvas = document.createElement('canvas');
    const render = vi.fn(() => 'webgl2');
    let active = true;
    const stage = new PortraitStage(canvas, render, null, () => active);
    stage.reduced = { matches: false };
    stage.set(model);
    stage.turn(0.2);
    stage.turn(0.3);
    vi.advanceTimersByTime(35);
    expect(render).toHaveBeenCalledOnce();
    expect(render.mock.calls[0][2]).toBeCloseTo(0.21);
    active = false;
    vi.advanceTimersByTime(250);
    expect(render).toHaveBeenCalledOnce();
    active = true;
    vi.advanceTimersByTime(900);
    expect(render.mock.calls.length).toBeGreaterThan(1);
    stage.dispose();
    const count = render.mock.calls.length;
    vi.advanceTimersByTime(1500);
    expect(render).toHaveBeenCalledTimes(count);
    expect(stage.mesh).toBeNull();
  });
});
describe('contact shadows', () => {
  const actor = { x: 0, y: 0, z: 0, dir: 4, humanoid: true };
  it('plants both soles and blends back into one soft shadow in motion', () => {
    const stamp = vi.fn();
    actorContact(stamp, actor);
    expect(stamp).toHaveBeenCalledTimes(3);
    expect(stamp.mock.calls[1][0]).toBeLessThan(0);
    expect(stamp.mock.calls[2][0]).toBeGreaterThan(0);
    for (const override of [{ stride: 1 }, { mounted: true }, { seat: true }, { humanoid: false }]) {
      stamp.mockClear();
      actorContact(stamp, { ...actor, ...override });
      expect(stamp).toHaveBeenCalledOnce();
    }
  });
  it('leaves other floors and ghosts alone, clipping footprints at the texture boundary', () => {
    const bytes = new Uint8Array(256 * 256);
    const stamp = contactPainter(bytes);
    actorContact(stamp, { ...actor, y: 2 });
    actorContact(stamp, { ...actor, ghost: true });
    expect(bytes.some(Boolean)).toBe(false);
    actorContact(stamp, { ...actor, x: 21 });
    expect(bytes[127 * 256 + 255]).toBeGreaterThan(130);
    expect(bytes[128 * 256]).toBe(0);
  });
});
