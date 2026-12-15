import assert from 'node:assert/strict';
import * as net from '../../apps/server/src/net/handlers/equipment-visibility.js';

const world = { items: new Map(), _childrenByParent: new Map() };
const visible = Array.from({ length: 50 }, (_, i) => ({ serial: 1 + i }));
let serial = 0x40000000;
for (let owner = 1; owner <= 10000; owner++) {
  const keys = new Set();
  for (let layer = 1; layer <= 10; layer++) {
    world.items.set(++serial, { serial, parent: owner, layer, itemId: 0x1515, hue: 32 });
    keys.add(serial);
  }
  world._childrenByParent.set(owner, keys);
}
function legacy() {
  const bucket = net.buildEquipmentByOwner(world);
  return visible.map((m) => net.equipmentFor(world, m, bucket));
}
const current = () => visible.map(net.equipmentWindow(world));
function measure(fn) {
  const values = [];
  for (let i = 0; i < 36; i++) {
    const start = performance.now();
    const rows = fn();
    const elapsed = performance.now() - start;
    if (i > 4) values.push(elapsed);
    assert.equal(rows[49].length, 10);
  }
  values.sort((a, b) => a - b);
  return { median: values[15].toFixed(3), p95: values[29].toFixed(3) };
}
console.log('100k equipped items, 50 visible mobiles. Elapsed ms per equipment lookup batch.');
console.log('World buckets', measure(legacy));
if (net.equipmentWindow) {
  assert.deepEqual(current(), legacy());
  console.log('Visible owners', measure(current));
}
