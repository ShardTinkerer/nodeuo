import { describe, expect, it } from 'vitest';
import { createGeometry, STRIDE } from '../src/renderer/diorama-geometry.js';
import { drawSundries } from '../src/renderer/diorama-sundries.js';

function item(id, name) {
  return Object.freeze({ id, name, x: -2, y: 1, z: 4 });
}
function draw(id, name, near = true) {
  const g = createGeometry(700);
  expect(drawSundries(g, item(id, name), near)).toBe(true);
  return g.finish();
}
function top(mesh) {
  let high = -Infinity;
  for (let i = 1; i < mesh.data.length; i += STRIDE) high = Math.max(high, mesh.data[i]);
  return high;
}
describe('Sundries on the standard map', () => {
  it('the observatory has one telescope on the central tile, not one per isometric slice', () => {
    let spouts = 0;
    for (const id of [0x1459, 0x145a, 0x147b, 0x148b, 0x148c, 0x149a]) {
      const m = draw(id, 'telescope');
      expect(m.limited).toBe(false);
      if (top(m) > 4) spouts++;
      if (id !== 0x148b) expect(top(m)).toBeLessThan(1.05);
    }
    expect(spouts).toBe(1);
  });
  it('keeps the gold rug border on the correct corner and above floor level', () => {
    const center = draw(0xaa9, 'rug east');
    const side = draw(0xaaa, 'rug east');
    const corner = draw(0xaae, 'rug east');
    expect(center.count).toBeLessThan(side.count);
    expect(side.count).toBeLessThan(corner.count);
    expect(top(corner)).toBeGreaterThan(1);
    expect(top(corner)).toBeLessThan(1.05);
  });
  it('supports inflected tile names and has deterministic geometry with bounded detail', () => {
    for (const [id, name] of [
      [0x10f0, 'garbage'],
      [0x1bae, 'refuse'],
      [0xc2e, 'debris'],
      [0x1038, 'wood curls'],
      [0x11fd, 'cot'],
      [0x1078, 'pil%es/e% of hides'],
      [0x107f, 'stretched hide'],
      [0xe21, 'clean bandage%s%'],
      [0xe20, 'bloody bandage%s%'],
      [0xf95, 'bolt%s% of cloth'],
      [0x1762, 'folded cloth'],
      [0x14eb, 'map'],
      [0x14f6, 'spyglass'],
      [0x1048, 'globe'],
      [0xb45, 'large vase'],
      [0x1ebc, "tinker's tools"],
      [0x104b, 'clock'],
      [0xf9e, 'scissors'],
    ]) {
      const near = draw(id, name),
        far = draw(id, name, false);
      expect(near.data.every(Number.isFinite)).toBe(true);
      expect(near.count).toBeGreaterThan(0);
      expect(near.count).toBeLessThan(245);
      expect(far.count).toBeLessThanOrEqual(near.count);
      const again = draw(id, name);
      expect(near.data.every((x, i) => x === again.data[i])).toBe(true);
    }
  });
  it('leaves other prop renderers and empty map markers alone', () => {
    const g = createGeometry();
    for (const name of [
      '',
      'no draw',
      'forge',
      'cloth frame wall',
      'jar',
      'wood',
      'wooden rail',
      'door',
      'crystal',
      'wall torch',
      'rug',
      'maple tree',
    ]) {
      expect(drawSundries(g, item(0x1000, name), true)).toBe(false);
    }
    expect(g.count).toBe(0);
  });
});
