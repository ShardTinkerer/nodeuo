import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomBytes } from 'node:crypto';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { chromium } from '../../apps/client/node_modules/playwright/index.mjs';
import { World } from '../../apps/server/src/world/world.js';
import { startAdminServer } from '../../apps/server/src/admin/admin-server.js';
import { NodeUOSettingsStore } from '../../apps/server/src/systems/nodeuo-settings.js';
import { runtimeProfiler } from '../../apps/server/src/systems/runtime-profiler.js';

const out = path.resolve('artifacts/performance-lab');
await mkdir(out, { recursive: true });
const saveDir = await mkdtemp(path.join(tmpdir(), 'nodeuo-replay-'));
const password = randomBytes(24).toString('hex');
const actors = new Map(['Admin','GM'].map(accessLevel => [accessLevel.toLowerCase(), { username: accessLevel, accessLevel, characters: [] }]));
const accounts = {
  accounts: actors,
  authenticate(user, pass) {
    const account = actors.get(user.toLowerCase());
    return account && pass === password ? { ok: true, account } : { ok: false };
  },
};
const world = new World();
world.enableOnlineMobileIndex();
const sharedCtx = {
  world, connections: new Set(), systems: {},
  nodeUOSettings: new NodeUOSettingsStore(path.join(saveDir, 'settings.json')),
};
const server = startAdminServer({ host: '127.0.0.1', port: 0, saveDir,
  scriptsDir: path.resolve('apps/scripts/src'), sharedCtx, accounts, scriptRuntime: { loaded: [] } });
await once(server, 'listening');
const base = 'http://127.0.0.1:' + server.address().port;
const pathApi = base + '/api/performance-lab/';
const stop = runtimeProfiler.start();
let browser;
try {
  browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'msedge' });
  const errors = [];
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  page.on('pageerror', e => errors.push(e.message));
  page.setDefaultTimeout(12_000);
  const login = async username => assert.equal((await page.request.post(base + '/api/auth/login', {
    data: { username, password }, headers: { Origin: base },
  })).status(), 200);
  assert.equal((await page.request.get(pathApi + 'status')).status(), 401);
  await login('GM');
  assert.equal((await page.request.get(pathApi + 'status')).status(), 403);
  const params = { data: { action: 'start', profile: 'parade' }, headers: { Origin: base } };
  assert.equal((await page.request.post(pathApi + 'control', params)).status(), 403);
  await login('Admin');
  await page.goto(base + '/#performance');
  await page.locator('[data-scenario=parade]').click();
  await page.locator('[data-pl=start]').click();
  await page.locator('[data-pl=cancel]').click();
  await page.waitForFunction(() => document.querySelector('[data-pl=report]')?.textContent.includes('Cancelled'));
  await page.locator('[data-scenario=crossroads]').click();
  await page.locator('[data-pl=start]').click();
  await page.waitForSelector('.pl-checks');
  assert.equal(await page.locator('.pl-checks [data-health=healthy]').count(), 6);
  await page.locator('[data-pl=start]').click();
  await page.waitForFunction(() => document.querySelector('[data-pl=report]')?.textContent.includes('matched'));
  assert.equal(world.mobiles.size, 0);
  assert.equal(world.items.size, 0);
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 990 });
    assert.equal(await page.locator('.pl-shell').evaluate(el => el.scrollWidth <= el.clientWidth + 1), true);
    await page.screenshot({ path: path.join(out, width + '.png'), fullPage: true });
  }
  await page.locator('[data-tab=dashboard]').click();
  await page.waitForSelector('.pl-shell', { state: 'detached' });
  assert.deepEqual(errors, []);
  console.log('Replay access, cancellation, repeat, main world isolation and both viewport sizes passed.');
} finally {
  stop();
  await browser?.close();
  server.close();
  await once(server, 'close');
  if (path.dirname(saveDir) === path.resolve(tmpdir()) && path.basename(saveDir).startsWith('nodeuo-replay-')) {
    await rm(saveDir, { recursive: true, force: true, maxRetries: 3 });
  }
}
