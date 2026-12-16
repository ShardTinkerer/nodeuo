// Run from the repository root. Supply the path to another client source
// tree to alternate both versions on the same host without switching branches.
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { mkdirSync, writeFileSync } from 'node:fs';

const root = process.argv[2] || 'apps/client/src';
const { actorStream } = await import(pathToFileURL(resolve(root, 'renderer/diorama-mesh.js')).href);
const stats = [];
for (const [n, still] of [
  [1, true],
  [1, false],
  [36, false],
  [84, false],
]) {
  const crowd = Array.from({ length: n }, (_, i) => ({
    x: (i % 7) - 3,
    z: Math.floor(i / 7),
    y: 0,
    body: i % 3 === 1 ? 401 : 400,
    humanoid: true,
    gear: {
      3: { name: 'boots' },
      4: { name: 'pants' },
      13: { id: 5068, name: 'leather tunic' },
      11: { id: i % 2 ? 0x203b : 0x203c, color: 0x67341c },
      16: i % 3 === 1 ? undefined : { id: 0x204c, color: 0x693327 },
    },
    detailTier: i < 4 ? 3 : i < 12 ? 2 : 1,
    refine: true,
    self: i === 0,
    serial: 123 + i,
    dir: 4,
  }));
  const stream = actorStream(),
    times = [];
  let mesh;
  for (let frame = 0; frame < 64; frame++) {
    if (!still) {
      crowd[0].stride = Math.sin(0.14 * frame);
      crowd[0].lift = 0.033 * Math.sin(0.28 * frame);
      for (let i = 1; i < n; i++)
        if ((frame + i) % 6 === 0) crowd[i].idle = 0.25 * Math.sin(0.04 * frame + i);
    }
    const a = performance.now();
    mesh = stream(crowd, false, undefined, true);
    if (frame >= 12) times.push(performance.now() - a);
  }
  times.sort((a, b) => a - b);
  stats.push({
    n,
    still,
    p50: times[26],
    p95: times[49],
    triangles: mesh.count,
    limit: mesh.limited,
    actors: mesh.ends.filter((e, i) => e.end > (mesh.ends[i - 1]?.end ?? 0)).length,
  });
}
// Preserve every pick span even when the actor budget drops to crowd LOD.
for (const sample of stats) {
  assert.equal(sample.actors, sample.n);
  assert.equal(sample.limit, false);
  assert.ok(sample.triangles < (sample.n === 1 ? 25000 : 60000));
}
const dir = 'artifacts/diorama/refinement';
mkdirSync(dir, { recursive: true });
writeFileSync(
  dir + (process.argv[2] ? '/baseline-cost.json' : '/current-cost.json'),
  JSON.stringify(stats, null, 2),
);
console.table(stats);
