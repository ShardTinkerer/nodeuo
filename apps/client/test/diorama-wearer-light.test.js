import { describe, expect, it, vi } from 'vitest';
import { anatomy } from '../src/renderer/diorama-anatomy.js';
import { createGeometry } from '../src/renderer/diorama-geometry.js';
import { cachedLocks } from '../src/renderer/diorama-locks.js';
import { wearerLight } from '../src/renderer/diorama-wearer-light.js';
import { whiskers } from '../src/renderer/diorama-beard.js';

describe('local occlusion', () => {
  it('shades the hairline, beard and shoulders only where covered', () => {
    const bare = wearerLight({}, 'none');
    const cut = wearerLight({ gear: { 11: { id: 0x203c }, 16: { id: 0x204b }, 19: {} } }, 'none');
    const helm = wearerLight({}, 'helm');
    expect(bare(0.07, 1.63, 0.02)).toBe(1);
    expect(cut(0.07, 1.63, 0.02)).toBeLessThan(1);
    expect(helm(0, 1.59, 0.08)).toBeLessThan(bare(0, 1.59, 0.08));
    expect(cut(0, 1.36, 0.1)).toBeLessThan(bare(0, 1.36, 0.1));
    expect(cut(0.207, 1.22, 0)).toBeLessThan(1);
    expect(cut(-0.207, 1.22, 0)).toBe(cut(0.207, 1.22, 0));
    expect(bare(0.207, 1.22, 0)).toBe(1);
  });

  it('preserves indexed skin hues and attached normals as the key light turns', () => {
    const points = [
      [0, 1.63, 0.09, 0, 0, 1, 0xa78475],
      [0.04, 1.62, 0.08, 0.2, 0.1, 0.9, 0xcfa474],
      [0.02, 1.53, 0.1, 0, 0, 1, 0xdfc678],
    ];
    const snapshot = structuredClone(points);
    function emit(yaw, cover) {
      const g = createGeometry(1);
      const r = anatomy(g, 9, -1.27, 21, yaw);
      r.shadeWearer({}, cover);
      r.skinPatch(points, [0, 1, 2], [17], 1);
      return g.finish().data;
    }
    const a = emit(0, 'none'),
      b = emit(0, 'helm'),
      c = emit(1.7, 'helm');
    expect(b.slice(0, 6)).toEqual(a.slice(0, 6));
    expect(b[6]).toBeLessThan(a[6]);
    expect(c[6]).toBe(b[6]);
    expect(c[7]).not.toBe(b[7]);
    expect(points).toEqual(snapshot);
  });
});

describe('hair geometry reuse', () => {
  it('replays head-local surfaces without retaining the previous drawing rig', () => {
    const first = { surface: vi.fn() },
      next = { surface: vi.fn() };
    const build = vi.fn((r) => r.surface([[[1, 2, 3]]], 0x246893, 41));
    cachedLocks(first, 2, 'test-cut', build);
    cachedLocks(next, 2, 'test-cut', build);
    expect(build).toHaveBeenCalledOnce();
    expect(first.surface.mock.calls).toEqual(next.surface.mock.calls);
    cachedLocks(next, 3, 'test-cut', build);
    expect(build).toHaveBeenCalledTimes(2);
  });
  it('keeps beard dyes, helmet trimming and speech independent of a cached idle pose', () => {
    function mesh(tone = 0x775533, helmet = false, lips = 0) {
      const g = createGeometry(8000);
      whiskers(anatomy(g, 0, 0, 0, 0), { avatarLod: 2, lips }, 'full', tone, helmet);
      return Buffer.from(g.finish().data.slice().buffer);
    }
    const idle = mesh();
    expect(idle.length).toBeGreaterThan(0);
    expect(idle.equals(mesh(0x235699))).toBe(false);
    expect(idle.equals(mesh(undefined, true))).toBe(false);
    expect(idle.equals(mesh(undefined, false, 0.6))).toBe(false);
    expect(idle.equals(mesh())).toBe(true);
  });
});
