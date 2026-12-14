import { expect, it } from 'vitest';
import buildLanternScript from '../../scripts/src/items/scripts/lights/lantern.js';

it('consumes ten minutes of lantern fuel from second-based script ticks', () => {
  const script = buildLanternScript({});
  const item = { serial: 1, itemId: 0x0A25, _lit: true };
  script.onCreate({}, item);
  // ServUO Lantern.LitItemID / UnlitItemID.
  expect(item.itemId).toBe(0x0A22);
  script.onTick({}, item, 1);
  expect(item._burnRemainingMs).toBe(599_000);
  script.onTick({}, item, 598);
  expect(item._burnRemainingMs).toBe(1_000);
  script.onTick({}, item, 1);
  expect(item._lit).toBe(false);
  expect(item.itemId).toBe(0x0A25);
  expect(item._burnRemainingMs).toBe(0);
});

it('clamps a delayed tick to zero remaining fuel and restores the alternate base art', () => {
  const script = buildLanternScript({});
  const item = { serial: 2, itemId: 0x0A18, _lit: true };
  script.onCreate({}, item);
  expect(item.itemId).toBe(0x0A15);
  script.onTick({}, item, 600.5);
  expect(item).toMatchObject({ _lit: false, itemId: 0x0A18, _burnRemainingMs: 0 });
});
