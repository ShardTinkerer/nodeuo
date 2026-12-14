import { afterEach, describe, expect, it } from 'vitest';
import { corpseManager } from '../src/managers/corpse-manager.js';
import { BODY_ELF_FEMALE, BODY_GARGOYLE_FEMALE, BODY_GARGOYLE_MALE, BODY_HUMAN_MALE } from '../src/shared/bodies.js';
import { LAYER_HAIR, LAYER_SHIRT } from '../src/shared/layers.js';
import { world } from '../src/world/world.js';

const serial = 0x4870;
const corpse = 0x40004870;

afterEach(() => {
  corpseManager.remove(corpse, serial);
  world.removeEntity(serial);
});

describe('fitted Gargoyle corpse appearance', () => {
  it.each([
    [BODY_GARGOYLE_MALE, 0x4258, false],
    [BODY_GARGOYLE_FEMALE, 0x4261, true],
  ])('keeps the live appearance and selected fall for body %i', (body, horn, running) => {
    const mobile = world.ensureMobile(serial);
    mobile.body = body;
    world.equipOnMobile(mobile, LAYER_HAIR, { serial: corpse + 1, itemId: horn, hue: 0x70b });
    world.equipOnMobile(mobile, LAYER_SHIRT, { serial: corpse + 2, itemId: 0x1517, hue: 904 });
    corpseManager.add(corpse, serial, 6, running);
    world.unequipFromMobile(mobile, LAYER_SHIRT);
    world.removeEntity(serial);
    expect(corpseManager.getCorpseFacing(corpse)).toEqual({ dir: 6, run: running });
    expect(corpseManager.getCorpseAppearance(corpse)).toEqual({
      body, played: false, equipment: new Map([
        [LAYER_HAIR, { itemId: horn, hue: 0x70b }],
        [LAYER_SHIRT, { itemId: 0x1517, hue: 904 }],
      ]),
    });
  });

  it.each([[BODY_ELF_FEMALE, false], [BODY_HUMAN_MALE, true]])('preserves existing appearance eligibility for body %i', (body, fitted) => {
    world.ensureMobile(serial).body = body;
    corpseManager.add(corpse, serial, 3);
    expect(corpseManager.getCorpseAppearance(corpse)?.body ?? null).toBe(fitted ? body : null);
  });
});
