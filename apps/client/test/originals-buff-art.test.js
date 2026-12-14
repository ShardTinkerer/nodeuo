import { describe, expect, it } from 'vitest';
import { originalsBuffGumpId } from '../src/ui/gumps/originals-buff-art.js';

describe('Originals status effect art', () => {
  it('maps standard effects, town trade and mastery types to their gump graphics', () => {
    expect([0x3ed, 0x40e, 0x419, 0x45f, 0x466, 0x46a, 0x47a].map(icon => originalsBuffGumpId({ icon })))
      .toEqual([0x755e, 0x7560, 0x758a, 0x7611, 0x761b, 0x9bc6, 0x9bb8]);
  });

  it('uses the effect name or cliloc to distinguish local aliases from standard effects', () => {
    expect(originalsBuffGumpId({ icon: 0x426 })).toBe(0x5011);
    expect(originalsBuffGumpId({ icon: 0x426, titleCliloc: 1153807 })).toBe(0x7611);
    expect(originalsBuffGumpId({ icon: 0x41a, title: 'sleep' })).toBe(0x758a);
    expect(originalsBuffGumpId({ icon: 0x41a, title: 'Stone Form' })).toBe(0x758b);
    expect(originalsBuffGumpId({ icon: 0x42e, title: 'Mana-Shield' })).toBe(0x9bb8);
    expect(originalsBuffGumpId({ icon: 0x8123 })).toBe(0x8123);
  });
});
