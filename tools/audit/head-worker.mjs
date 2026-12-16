import { readdirSync, readFileSync } from 'node:fs';
import { chromium } from '../../apps/client/node_modules/playwright/index.mjs';
import { sampleNeighbourhood } from '../../apps/client/src/renderer/diorama-model.js';
import { createSceneryBuilder } from '../../apps/client/src/renderer/diorama-mesh.js';
import { blocks } from '../../apps/client/src/renderer/head-data.js';
import assert from 'node:assert/strict';
const dir = import.meta.dirname + '/../../apps/client/dist/assets/';
const files = readdirSync(dir).filter((p) => p.endsWith('.js'));
const full = files.filter((p) => readFileSync(dir + p, 'utf8').includes(blocks[0].slice(0, 200)));
assert.equal(full.length, 1);
assert(!full[0].includes('worker'));
const worker = files.find((p) => p.startsWith('diorama-worker-'));
const source = readFileSync(dir + worker, 'utf8');
const item = { serial: 2, itemId: 0x1224, amount: 1, x: 80, y: 78, z: -8, map: 1 };
const world = { player: { serial: 1, x: 80, y: 80, z: -8 }, mapId: 1, items: new Map([[2, item]]) };
const assets = {
  landAt: () => ({ id: 3, z: -8 }),
  staticsAt: () => [],
  tiledata: { land: { 3: { name: 'grass' } }, statics: { 0x1224: { name: 'stone statue', height: 14 } } },
};
const m = sampleNeighbourhood({}, world, assets, 6, null, { includePeople: false });
const expected = createSceneryBuilder()(m).data;
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'msedge' });
try {
  const page = await browser.newPage();
  await page.route('http://localhost/study', (r) =>
    r.fulfill({ contentType: 'text/html', body: '<p>Preview</p>' }),
  );
  await page.route('http://localhost/worker.js', (r) =>
    r.fulfill({ contentType: 'text/javascript', body: source }),
  );
  await page.goto('http://localhost/study');
  const data = await page.evaluate(
    (m) =>
      new Promise((resolve, reject) => {
        const w = new Worker('/worker.js', { type: 'module' });
        w.onerror = (e) => reject(new Error(e.message));
        w.onmessage = (e) => {
          resolve(Array.from(e.data.data));
          w.terminate();
        };
        w.postMessage(m);
        setTimeout(() => reject(new Error('worker timeout')), 8000);
      }),
    JSON.parse(JSON.stringify(m)),
  );
  assert.equal(data.length, expected.length);
  assert(expected.every((x, i) => Math.abs(x - data[i]) < 0.00001));
  console.log(
    full,
    worker,
    m.objects.map((o) => o.name),
    data.length / 27,
    'triangles equal in main and built worker',
  );
} finally {
  await browser.close();
}
