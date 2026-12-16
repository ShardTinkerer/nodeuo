// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { illustratedSession, conversationCrop } from '../src/ui/illustrated-portrait.js';
import { paintPortrait, portraitFigure, portraitMesh } from '../src/ui/gumps/paperdoll-portrait.js';
import { loadDioramaOverrides } from '../src/renderer/diorama-overrides.js';
import { profile } from '../src/managers/profile-manager.js';

vi.mock('../src/ui/gumps/paperdoll-portrait.js', () => ({
  paintPortrait: vi.fn(() => 'webgl2'),
  portraitFigure: vi.fn((mobile) => mobile),
  portraitMesh: vi.fn((actor) => ({
    humanoid: actor.body === 400,
    data: [0.2, 0, 0],
    low: 0,
    high: 1.75,
    radius: 0.3,
  })),
}));
vi.mock('../src/renderer/diorama-hand-model.js', () => ({ bindEquipment: vi.fn() }));
vi.mock('../src/renderer/diorama-overrides.js', () => ({
  loadDioramaOverrides: vi.fn(() => ({ destroy: vi.fn() })),
}));

afterEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
  vi.useRealTimers();
  document.body.replaceChildren();
});

const outfit = { body: 400, hue: 95, visualSeed: 0, equipment: [{ layer: 5, itemId: 0x1517, hue: 1144 }] };
function draw() {
  vi.useFakeTimers();
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({});
  return illustratedSession();
}

describe('illustrated portrait lifetimes', () => {
  it('frames an extended arm at the dialogue angle without reducing a front-facing pose', () => {
    const mesh = { data: [0, 1.3, 0.87], low: 0, high: 1.76, radius: 0.87 };
    expect(conversationCrop(mesh, 0, 864, 1272).zoom).toBe(1.53);
    expect(conversationCrop(mesh, Math.PI / 2, 864, 1272).zoom).toBe(1);
  });
  it('uses the visual seed, coalesces turns, reuses geometry and stops all idle work on dispose', () => {
    const session = draw();
    const hero = session.render('hero', outfit);
    document.body.append(hero.canvas);
    expect(portraitFigure.mock.calls[0][0]).toMatchObject({
      serial: 0,
      equipment: new Map([[5, outfit.equipment[0]]]),
    });
    hero.update(1, true);
    hero.update(2, true);
    vi.advanceTimersByTime(40);
    expect(portraitMesh).toHaveBeenCalledTimes(1);
    expect(paintPortrait).toHaveBeenCalledTimes(2);
    expect(paintPortrait.mock.lastCall[2]).toBe(2);
    expect(paintPortrait.mock.lastCall[3].zoom).toBeGreaterThan(2);
    vi.advanceTimersByTime(280);
    const count = paintPortrait.mock.calls.length;
    expect(count).toBeGreaterThan(2);
    session.dispose();
    vi.advanceTimersByTime(600);
    expect(paintPortrait).toHaveBeenCalledTimes(count);
    expect(loadDioramaOverrides.mock.results[0].value.destroy).toHaveBeenCalledOnce();
  });
  it('keeps canvas fallback and reduced motion still, sharing one catalogue for the two actors', () => {
    const session = draw();
    paintPortrait.mockReturnValueOnce('canvas');
    const speaker = session.render('npc', { ...outfit, npc: true }, { dialogue: true });
    const listener = session.render('player', outfit, { dialogue: true });
    document.body.append(speaker.canvas, listener.canvas);
    vi.advanceTimersByTime(360);
    expect(paintPortrait).toHaveBeenCalledTimes(2);
    expect(loadDioramaOverrides).toHaveBeenCalledOnce();
    vi.spyOn(profile, 'get').mockImplementation((key) => key === 'ui.reducedMotion');
    loadDioramaOverrides.mock.calls[0][0]();
    vi.advanceTimersByTime(360);
    expect(paintPortrait).toHaveBeenCalledTimes(4);
    expect(paintPortrait.mock.calls[2][3].time).toBe(0);
    session.dispose();
  });
});
