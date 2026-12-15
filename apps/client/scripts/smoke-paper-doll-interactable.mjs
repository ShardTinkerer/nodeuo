import assert from 'node:assert/strict';

globalThis.requestAnimationFrame = globalThis.requestAnimationFrame
  ?? ((fn) => setTimeout(() => fn(Date.now()), 16));
globalThis.cancelAnimationFrame = globalThis.cancelAnimationFrame
  ?? ((id) => clearTimeout(id));

const { PaperDollInteractable } = await import('../src/ui/controls/paper-doll-interactable.js');
const { resolveEquipGumpId } = await import('../src/ui/gumps/paperdoll-gump.js');
const { assets } = await import('../src/assets/asset-manager.js');

const customWearable = {
  itemId: 0x0ff1, paperdollGumpId: 0xc351,
  paperdollMaleGumpId: 0xc352, paperdollFemaleGumpId: 0xea62,
};
assert.equal(resolveEquipGumpId(0x190, customWearable), 0xc352,
  'male paperdoll override is independent of ground item art');
assert.equal(resolveEquipGumpId(0x191, customWearable), 0xea62,
  'female paperdoll override is independent of ground item art');
assert.equal(resolveEquipGumpId(0x190, { itemId: 0x0ff1, paperdollGumpId: 0xc351 }), 0xc351,
  'unisex paperdoll override remains available for arbitrary custom clothing');

const priorAssetState = { graphicsVersion: assets.graphicsVersion, tiledata: assets.tiledata, gumpAtlas: assets.gumpAtlas };
try {
  assets.graphicsVersion = 'originals';
  assets.tiledata = { statics: { 0x48b0: { animId: 1028 }, 0x48ae: { animId: 1032 } } };
  assets.gumpAtlas = { tiles: { 0xc754: {}, 0xee64: {}, 0xc758: {}, 0xee68: {} } };
  assert.equal(resolveEquipGumpId(0x29a, 0x48b0), 0xc754, 'male Gargish axe keeps its native hand position');
  assert.equal(resolveEquipGumpId(0x29b, 0x48b0), 0xee64, 'female Gargish axe uses its authored hand position');
  assert.equal(resolveEquipGumpId(0x29a, 0x48ae), 0xc758, 'male Gargish regional equipment uses its registered graphic');
  assert.equal(resolveEquipGumpId(0x29b, 0x48ae), 0xee68, 'female Gargish regional equipment uses its authored graphic');
  delete assets.gumpAtlas.tiles[0xee68];
  assert.equal(resolveEquipGumpId(0x29b, 0x48ae), 0xc758, 'Gargish regional equipment falls back when the alternate graphic is absent');
  assets.graphicsVersion = 'classic';
  assert.equal(resolveEquipGumpId(0x29b, 0x48b0), 0xee64, 'Classic uses the female Gargoyle plate when present');
  assert.equal(resolveEquipGumpId(0x29a, 0x48b0), 0xc754, 'Classic keeps the male Gargoyle plate');
  delete assets.gumpAtlas.tiles[0xee64];
  assert.equal(resolveEquipGumpId(0x29b, 0x48b0), 0xc754, 'Classic falls back to the available plate');
} finally {
  Object.assign(assets, priorAssetState);
}

const calls = [];
const ctrl = new PaperDollInteractable({
  gumpId: 0x1234,
  layer: 5,
  equipment: { serial: 0x40000001, itemId: 0x1517, hue: 0 },
  onTarget: () => false,
  onDropHeld: (c) => calls.push(`drop:${c.layer}`),
  onLift: (c) => calls.push(`lift:${c.equipment.itemId}`),
  onUse: (c) => calls.push(`use:${c.equipment.serial}`),
  onPreviewEnter: () => calls.push('enter'),
  onPreviewLeave: () => calls.push('leave'),
});

assert.equal(ctrl.layer, 5);
assert.equal(ctrl.isBackpackSlot, false);
assert.equal(ctrl._shimmer, null, 'paperdoll equipment never paints a 32x32 loading artifact');
assert.equal(ctrl._showFallback, false, 'missing wearable art stays invisible instead of becoming a tiny square');
ctrl.onClick();
ctrl.onDragStart();
ctrl.onDoubleClick();
ctrl.onMouseEnter();
ctrl.onMouseLeave();
assert.deepEqual(calls, ['drop:5', 'lift:5399', 'use:1073741825', 'enter', 'leave']);

const backpack = new PaperDollInteractable({ gumpId: 0x0E75, layer: 21, isBackpackSlot: true, onLift: () => calls.push('bad') });
backpack.onDragStart();
assert.equal(calls.includes('bad'), false);

ctrl.dispose();
backpack.dispose();

console.log('[smoke:paper-doll-interactable] ok');
