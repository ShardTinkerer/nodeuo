import { describe, it, expect, vi } from 'vitest';
import { approach, flightCamera } from '../src/renderer/diorama-passage.js';
import { closeCombatLens } from '../src/renderer/diorama-camera.js';
import {
  aheadLoader,
  aheadStrip,
  idlePoseCache,
  trackedBytes,
  gpuEnvelope,
} from '../src/renderer/diorama-residency.js';
import { fittingDraft, remainingWear } from '../src/managers/fitting-draft.js';
import { creationHairHues, normalizeCreationAppearance } from '../src/scenes/login-character-creation.js';

describe('Wardrobe rehearsal', () => {
  const setup = () => {
    const belt = { serial: 4, itemId: 15, layer: 12, hue: 0x8006, parent: 12 };
    return {
      player: {
        serial: 1,
        equipment: new Map([
          [21, { serial: 10 }],
          [12, { serial: 2, itemId: 16, hue: 3 }],
        ]),
      },
      items: new Map([
        [4, belt],
        [12, { parent: 10 }],
      ]),
    };
  };
  it('honours nested bags, keeps partial hues, leaves worn pieces and equip commands unpainted', () => {
    const world = setup();
    const draft = fittingDraft(world, [[12, 4]], [[12, 88]], (item) => item.layer);
    expect(draft.equipment.get(12).hue).toBe(0x8058);
    expect(world.player.equipment.get(12)).toEqual({ serial: 2, itemId: 16, hue: 3 });
    expect(world.items.get(4).hue).toBe(0x8006);
    expect(draft.set).toEqual({ owner: 1, slots: [{ serial: 4, itemId: 15, layer: 12 }] });
  });
  it('previews hair and beard independently without allowing either in the equip queue', () => {
    const world = setup();
    const worn = world.player.equipment;
    worn.set(11, { serial: 5, itemId: 0x203b, hue: 0x8000 | 1102 });
    worn.set(16, { serial: 6, itemId: 0x204d, hue: 1110 });
    worn.set(6, { serial: 7, itemId: 0x140a, hue: 0 });
    world.items.set(8, { serial: 8, parent: 10, layer: 11, itemId: 0x203c });
    world.items.set(9, { serial: 9, parent: 10, layer: 16, itemId: 0x203f });
    const preview = (dyes) =>
      fittingDraft(
        world,
        [
          [11, 8],
          [16, 9],
        ],
        dyes,
        (item) => item.layer,
      );
    const { equipment, set } = preview([
      [11, 1118],
      [16, 88],
    ]);
    expect(set.slots).toEqual([]);
    expect(equipment.get(11)).toMatchObject({ serial: 5, hue: 0x8000 | 1118 });
    expect(equipment.get(16)).toMatchObject({ serial: 6, hue: 88 });
    expect(equipment.get(6)).toBe(worn.get(6));
    expect(preview([[11, 0]]).equipment.get(16)).toBe(worn.get(16));
    expect(preview([[11, 0x4000]]).equipment.get(11)).toBe(worn.get(11));
    expect(worn.get(11).hue).toBe(0x8000 | 1102);
    expect(worn.get(16).hue).toBe(1110);
  });
  it('keeps different creator hues and resynchronizes an invalid shade after a race change', () => {
    const character = { race: 0, sex: 0, hairId: 0x203c, beardId: 0x204b, hairHue: 1144, beardHue: 1118 };
    expect(creationHairHues(0)).toHaveLength(48);
    expect(normalizeCreationAppearance(character).beardHue).toBe(1118);
    character.hairHue = 1102;
    expect(normalizeCreationAppearance(character).beardHue).toBe(1118);
    character.race = 1;
    normalizeCreationAppearance(character);
    expect(character.beardId).toBe(0);
    expect(character.beardHue).toBe(character.hairHue);
  });
  it('rechecks the pack and slot at commit time, never accepts a stray container cycle', () => {
    const world = setup();
    world.items.get(12).parent = 4;
    expect(fittingDraft(world, [[12, 4]], [], (i) => i.layer).set.slots).toEqual([]);
    expect(
      fittingDraft(
        setup(),
        [
          [21, 4],
          [5, 4],
        ],
        [],
        (i) => i.layer,
      ).set.slots,
    ).toEqual([]);
  });
  it('reads canonical cliloc wear including broken equipment and discards guessed values', () => {
    expect(remainingWear([{ cliloc: 1060639, args: '0\t50' }])).toEqual({ dur: 0, max: 50 });
    expect(remainingWear([{}], () => '<BASEFONT>Durability 11 / 15')).toEqual({ dur: 11, max: 15 });
    expect(remainingWear([{}], () => 'Condition 120/80')).toBeUndefined();
    expect(remainingWear([{}], () => '<b>Condition</b><br/>5&nbsp;/&nbsp;20')).toEqual({ dur: 5, max: 20 });
    expect(remainingWear([{}], () => 'Damage 5/20')).toBeUndefined();
  });
});
describe('Flight and camera', () => {
  it('passes behind the right shoulder before settling exactly at the eye', () => {
    const eye = { x: 0, y: 1.6, z: 0 },
      view = { eye, yaw: 0, pitch: 0, zoom: 1 };
    const phases = [0, 0.35, 0.69, 1].map((t) => approach(t, true));
    expect(phases.map((p) => p.phase)).toEqual(['map', 'isometric', 'shoulder', 'eyes']);
    expect(flightCamera(view, phases[2]).eye.x).toBeCloseTo(0.67);
    expect(flightCamera(view, phases[3])).toEqual(view);
  });
  it('widens only for the aimed visible mobile, never through an obstacle or in reduced motion', () => {
    const near = closeCombatLens(),
      eye = { x: 0, y: 1.6, z: 0 },
      m = { serial: 6, x: 0, y: 0, z: -1 };
    expect(near(0, true, [m], eye, 0, 9)).toBe(1);
    const close = near(100, true, [m], eye, 0, 6);
    expect(close).toBeLessThan(1);
    expect(near(155, true, [{ ...m, hidden: true }], eye, 0, 6)).toBeGreaterThan(close);
    expect(near(200, false, [m], eye, 0, 6)).toBe(1);
    expect(near(260, true, [m], eye, Math.PI, 6)).toBe(1);
  });
});
describe('Bounded renderer work', () => {
  const origin = { map: 1, ox: 80, oz: 80, half: 25 };
  it('approaches only the advancing strip and stops speculating on teleports', () => {
    expect(aheadStrip(origin, { x: 82, y: 80 }).every((p) => p.i === 14)).toBe(true);
    expect(aheadStrip(origin, { x: 80, y: 80 })).toEqual([]);
    expect(aheadStrip(origin, { x: 125, y: 82 })).toEqual([]);
  });
  it('shares reads with the existing atlas cache and limits pending work', async () => {
    const fetchBlock = vi.fn(),
      fetchStatics = vi.fn(),
      stats = { prefetched: 0, prefetchErrors: 0 };
    const tick = aheadLoader({ fetchBlock, fetchStatics, landAt: () => ({ id: 4 }) }, stats);
    tick(origin, { x: 80, y: 82 }, 0);
    tick(origin, { x: 80, y: 82 }, 12);
    await Promise.resolve();
    expect(fetchBlock).not.toHaveBeenCalled();
    expect(fetchStatics).toHaveBeenCalledTimes(3);
    expect(fetchStatics.mock.calls[0][2]).toBe(1);
  });
  it('reuses idle actors behind the camera until a turn, action, equipment edit or origin shift', () => {
    const cached = idlePoseCache(),
      s = { reusedPoses: 0 },
      view = { eye: { x: 0, z: 0 }, yaw: 0 };
    const m = { x: 1, y: 0, z: 12, serial: 3 };
    const sample = (a, b = view, c = origin) => cached([a], 115, c, b, s)[0];
    sample(m);
    expect(sample({ ...m, blink: 1 })).toBe(m);
    expect(sample({ ...m, gear: { 4: { id: 123 } } })).not.toBe(m);
    sample(m);
    expect(sample({ ...m, action: 'walk' })).not.toBe(m);
    sample(m);
    expect(sample({ ...m }, { ...view, yaw: Math.PI })).not.toBe(m);
    sample(m);
    expect(sample({ ...m }, view, { ...origin })).not.toBe(m);
  });
  it('accounts for texture targets and size hysteresis without accumulating uploads', () => {
    const s = { width: 1400, height: 940, vertexCapacity: 60 * 1048576 };
    expect(gpuEnvelope(s, 4)).toBe(true);
    const max = trackedBytes(s);
    s.uploadBytes = 2 ** 32;
    expect(trackedBytes(s)).toBe(max);
    s.vertexCapacity = 37 * 1048576;
    expect(gpuEnvelope(s, 4)).toBe(true);
    s.vertexCapacity = 1048576;
    expect(gpuEnvelope(s, 4)).toBe(false);
    expect(s.peakTrackedBytes).toBe(max);
  });
});
