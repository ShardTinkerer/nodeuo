import { describe, it, expect } from 'vitest';
import { drawFigures, sampleFigure } from '../src/renderer/diorama-figures.js';
import { createGeometry, STRIDE } from '../src/renderer/diorama-geometry.js';
import { hairStyle, beardStyle } from '../src/renderer/diorama-hair-styles.js';
import { hairstyle, whiskers } from '../src/renderer/diorama-human-hair.js';
import { anatomy } from '../src/renderer/diorama-anatomy.js';

const gear = { 11: { id: 0x203c, color: 0xff0000 }, 16: { id: 0x204c, color: 0x0000ff } };
function render(equipment, lod = 2) {
  const subject = {
    serial: 49,
    body: 400,
    humanoid: true,
    gear: equipment,
    x: 0,
    y: 0,
    z: 0,
    dir: 4,
    self: lod > 1,
    detailTier: 3,
    refine: true,
    portrait: lod === 3,
  };
  const geometry = createGeometry(80000);
  drawFigures(geometry, [subject]);
  const result = geometry.finish();
  expect(result.limited).toBe(false);
  return result;
}

// Decode the blue byte separately from the packed normal. Ignore brows
// when checking whether hair is visible under a helmet.
function layers(equipment, lod = 2) {
  const { data } = render(equipment, lod);
  let beard = 0,
    hair = 0;
  for (let i = 0; i < data.length; i += STRIDE) {
    if (data[i + 8] !== 41) continue;
    const blue = Math.floor((-data[i + 5] - 1) / 65536);
    if (blue > 0) beard++;
    if (data[i + 3] > 0 && (data[i + 1] > 1.665 || data[i + 1] < 1.52)) hair++;
  }
  return { hair, beard };
}

describe('Dyeable hair on the live body and in the paperdoll', () => {
  it('keeps UO hue flags, an undyed beard and a dyed head independent', () => {
    const equipment = new Map([
      [11, { itemId: 0x203c, hue: 0x8001 }],
      [16, { itemId: 0x204c, hue: 2 }],
    ]);
    const player = { serial: 49, body: 400, equipment, x: 0, y: 0, z: 0 };
    const huesMeta = { hues: [{ tableEnd: 0x7c00 }, { tableEnd: 0x1f }] };
    const sample = () => sampleFigure(player, { player }, { huesMeta }, { ox: 0, oz: 0, height: 0 }).gear;
    expect(sample()[11]).toMatchObject({ hue: 0x8001, color: 0xcc0000 });
    expect(sample()[16].color).toBe(0xcc);
    equipment.get(16).hue = 0;
    const a = sample();
    equipment.get(11).hue = 2;
    const b = sample();
    expect(b[16].color).toBeUndefined();
    const hiddenHair = { 6: { id: 0x140a } };
    const first = render({ ...a, ...hiddenHair }).data,
      second = render({ ...b, ...hiddenHair }).data;
    // Brow pigment may change. The jaw below the mouth must stay identical.
    let checked = 0;
    for (let i = 0; i < first.length; i += STRIDE) {
      if (first[i + 8] !== 41 || first[i + 1] > 1.51) continue;
      if (first[i + 3] !== second[i + 3] || first[i + 4] !== second[i + 4] || first[i + 5] !== second[i + 5])
        throw Error('A hair dye changed undyed facial hair');
      checked++;
    }
    expect(checked).toBeGreaterThan(200);
  });

  it.each([1, 2, 3])('fits caps and both kinds of helmet at level %i without deleting a layer', (lod) => {
    const bare = layers(gear, lod);
    expect(bare.hair).toBeGreaterThan(100);
    expect(bare.beard).toBeGreaterThan(100);
    const cap = layers({ ...gear, 6: { id: 0x1db9 } }, lod);
    expect(cap.hair).toBeGreaterThan(0);
    expect(cap.hair).toBeLessThan(bare.hair);
    expect(cap.beard).toBe(bare.beard);
    const open = layers({ ...gear, 6: { id: 0x140a } }, lod);
    expect(open.hair).toBe(0);
    expect(open.beard).toBeGreaterThan(100);
    expect(layers({ ...gear, 6: { id: 0x1412 } }, lod)).toEqual({ hair: 0, beard: 0 });
    expect(layers({ ...gear, 22: { id: 0x204e } }, lod).hair).toBe(0);
    expect(layers(gear, lod)).toEqual(bare);
  });

  it('preserves the existing stream budgets for a fully equipped long-haired character', () => {
    const outfit = {
      ...gear,
      1: { id: 0xf5e, name: 'broadsword' },
      2: { id: 0x1b72, name: 'bronze shield' },
      3: { name: 'boots' },
      4: { name: 'plate legs' },
      7: { name: 'plate gloves' },
      13: { name: 'plate chest' },
      19: { name: 'plate sleeves' },
      20: { name: 'cloak' },
    };
    for (const [lod, limit] of [
      [1, 12400],
      [2, 25000],
      [3, 80000],
    ])
      expect(render(outfit, lod).count).toBeLessThan(limit);
  });

  it('keeps local fibre coordinates finite for all creation choices in motion', () => {
    const cuts = [
      0x203b, 0x203c, 0x203d, 0x2044, 0x2045, 0x2046, 0x2047, 0x2048, 0x2049, 0x204a, 0x2fbf, 0x2fc0, 0x2fc1,
      0x2fc2, 0x2fcc, 0x2fcd, 0x2fce, 0x2fcf, 0x2fd0, 0x2fd1,
    ];
    const beards = [0x203e, 0x203f, 0x2040, 0x2041, 0x204b, 0x204c, 0x204d];
    const pose = { step: 0.86, lockSway: -0.036, drag: 0.4 };
    const g = createGeometry(80000);
    const rig = anatomy(g, 0, 0, 0, 1.3);
    for (const id of cuts)
      hairstyle(
        rig,
        { serial: id, avatarLod: 2, body: id >= 0x2fbf ? 606 : 400 },
        hairStyle({ id }),
        0,
        pose,
        true,
      );
    for (const id of beards) whiskers(rig, { avatarLod: 2, lips: 0.86 }, beardStyle({ id }), 0x52432a, false);
    const result = g.finish();
    expect(result.limited).toBe(false);
    expect(result.data.every(Number.isFinite)).toBe(true);
  });
});
