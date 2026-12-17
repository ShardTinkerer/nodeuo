// Run from the repository root, no live shard required. Compare the same
// pure visibility predicate in the old filter order and the scheduler's
// current order. The results count calls, not elapsed network time.
import assert from 'node:assert/strict';
import { World } from '../../apps/server/src/world/world.js';
import { AIScheduler } from '../../apps/server/src/world/ai.js';
const w = new World();
const ai = new AIScheduler(w, {});
const radius = 8,
  queries = 256;
function spawn(x, y) {
  return w.createMobile({ x, y, map: 1, z: 0, hp: 50 });
}
for (let n = 0; n < 128; n++) {
  const p = spawn(5712 + ((n * 37) % 29), 1140 + ((n * 17) % 27));
  p.isPlayer = true;
  p.client = {};
  p.hidden = n % 11 === 1;
}
w.enableOnlineMobileIndex();
const actors = Array.from({ length: queries }, (_, i) =>
  spawn(5712 + ((i * 7) % 29), 1140 + ((i * 19) % 27)),
);
const count = { players: 128, queries, reference: 0, scheduler: 0, matched: 0 };
for (const m of actors) {
  const candidate = ai.nearestOnline(m, radius, (other) => {
    count.scheduler++;
    return ai.canSee(m, other);
  });
  // Reconstruct the same sector cache window and first-wins tie break.
  const cx = Math.floor(m.x / radius) * radius + radius / 2;
  const cy = Math.floor(m.y / radius) * radius + radius / 2;
  let expected = null,
    d = radius + 1;
  for (const id of w.sectors.onlineMobileSerialsNear(m.map, cx, cy, radius * 2)) {
    const other = w.mobiles.get(id);
    if (!ai.canTarget(m, other)) continue;
    count.reference++;
    if (!ai.canSee(m, other)) continue;
    const distance = Math.max(Math.abs(m.x - other.x), Math.abs(m.y - other.y));
    if (distance < d) {
      expected = id;
      d = distance;
    }
  }
  assert.equal(candidate?.target.serial ?? null, expected);
  if (expected != null) count.matched++;
}
assert.ok(count.matched > queries * 0.85);
assert.ok(count.scheduler < count.reference);
console.log({ ...count, perceptionCacheHits: ai.schedulerDiagnostics.perceptionHits });
