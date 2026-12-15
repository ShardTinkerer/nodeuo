// Exercise a real panel, WebGL preview, two catalogue transactions and reset.
// Only its temporary client directory can be published to.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, mkdir, readFile, rm } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import os from 'node:os';
import { chromium } from '../../apps/client/node_modules/playwright/index.mjs';
import { startAdminServer } from '../../apps/server/src/admin/admin-server.js';

const temp = await mkdtemp(path.join(os.tmpdir(), 'nodeuo-model-studio-'));
const repo = path.resolve(import.meta.dirname, '../..');
const out = path.join(repo, 'artifacts', 'diorama');
const password = randomUUID();
function crystal() {
  const points = [
    [-0.36, 0, -0.36],
    [0.36, 0, -0.36],
    [0.36, 0, 0.36],
    [-0.36, 0, 0.36],
    [0, 1, 0],
  ];
  const bytes = Buffer.from(
    new Float32Array([0, 1, 4, 1, 2, 4, 2, 3, 4, 3, 0, 4].flatMap((id) => points[id])).buffer,
  );
  const definition = JSON.stringify({
    asset: { version: '2.0' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    buffers: [{ byteLength: bytes.length }],
    bufferViews: [{ buffer: 0, byteLength: bytes.length }],
    accessors: [{ bufferView: 0, componentType: 5126, type: 'VEC3', count: 12 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
  });
  const json = Buffer.from(definition.padEnd(Math.ceil(definition.length / 4) * 4));
  const binary = (nums) => Buffer.from(new Uint32Array(nums).buffer);
  return Buffer.concat([
    binary([0x46546c67, 2, json.length + bytes.length + 28, json.length, 0x4e4f534a]),
    json,
    binary([bytes.length, 0x004e4942]),
    bytes,
  ]);
}
const server = startAdminServer({
  port: 0,
  user: 'studio',
  pass: password,
  scriptsDir: path.join(repo, 'apps/scripts/src'),
  clientAppDir: path.join(temp, 'client'),
  saveDir: temp,
  sharedCtx: { world: { items: new Map(), mobiles: new Map() } },
});
let browser;
try {
  await once(server, 'listening');
  await mkdir(out, { recursive: true });
  browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'msedge' });
  const page = await browser.newPage({ viewport: { width: 1440, height: 940 } });
  page.setDefaultTimeout(20000);
  const errors = [];
  page.on('pageerror', (err) => errors.push(err.message));
  page.on('response', (resp) => {
    if (resp.status() >= 400) console.warn(resp.status(), resp.url());
  });
  page.on('console', (msg) => {
    if (msg.type() === 'error') console.warn(msg.text());
  });
  const base = 'http://127.0.0.1:' + server.address().port;
  const login = await page.request.post(base + '/api/auth/login', {
    headers: { Origin: base },
    data: { username: 'studio', password },
  });
  assert.equal(login.status(), 200);
  await page.goto(base + '/model-studio');
  const current = async () =>
    JSON.parse(await readFile(path.join(temp, 'client', 'public', 'client-models.json'), 'utf8'));
  const ready = async () => {
    await page.waitForFunction(
      () =>
        document.querySelector('#triangles').textContent || !document.querySelector('#preview-error').hidden,
    );
    assert.equal(
      await page.locator('#preview-error').isVisible(),
      false,
      await page.textContent('#preview-error'),
    );
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  };
  await ready();
  await page.click('#stock');
  await ready();
  await page.click('#custom');
  await page.selectOption('#shape', 'shrine');
  await page.click('[data-material="iron"]');
  await page.locator('#palette button').nth(3).click();
  await page.locator('#yaw-value').fill('26');
  await page.locator('#yaw-value').press('Tab');
  await ready();
  await page.click('#publish');
  await page.click('#accept');
  await page.waitForFunction(() => document.querySelector('#state').textContent === 'Published mapping');
  assert.equal((await current()).entries[0].yaw, 26);
  await page.reload();
  await ready();
  assert.equal(await page.inputValue('#shape'), 'shrine');
  await page.screenshot({ path: path.join(out, 'model-studio.png') });
  await page.click('#restore');
  await page.click('#accept');
  await page.waitForFunction(() =>
    document.querySelector('#feedback').textContent.includes('Default restored'),
  );
  await ready();
  assert.deepEqual((await current()).entries, []);
  for (const name of ['Dragon', 'Small house', 'Moongate']) {
    await page.locator('#examples button').filter({ hasText: name }).click();
    await page.click('#stock');
    await ready();
    await page.click('#custom');
    await ready();
    if (name === 'Dragon') {
      await page.selectOption('#pose', 'attack');
      await page.selectOption('#light', '0');
      await page.focus('canvas');
      for (let i = 0; i < 5; i++) await page.keyboard.press('+');
      await page.locator('canvas').evaluate((canvas) => canvas.blur());
      await ready();
      await page.screenshot({ path: path.join(out, 'model-studio-dragon.png') });
    }
  }
  await page.setInputFiles('#upload', {
    name: 'pyramid.glb',
    mimeType: 'model/gltf-binary',
    buffer: crystal(),
  });
  await page.waitForFunction(() => document.querySelector('#triangles').textContent === '4 triangles');
  await page.click('#publish');
  await page.click('#accept');
  await page.waitForFunction(() => document.querySelector('#state').textContent === 'Published mapping');
  assert.equal((await current()).entries[0].mesh.faces.length, 16);
  await page.click('#restore');
  await page.click('#accept');
  await page.waitForFunction(() =>
    document.querySelector('#feedback').textContent.includes('Default restored'),
  );
  await ready();
  await page.setViewportSize({ width: 390, height: 844 });
  await ready();
  assert.equal(await page.evaluate(() => document.body.scrollWidth <= innerWidth), true);
  assert.deepEqual(errors, []);
  console.log(
    '3D Studio pass · WebGL, examples, GLB import, temporary publish, reload, restore, mobile width',
  );
} finally {
  await browser?.close();
  server.close();
  await rm(temp, { recursive: true, force: true });
}
