import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const url = new URL(process.env.GFXV2_SMOKE_URL || 'http://127.0.0.1:5173/?runtimeAudit=1');
url.searchParams.delete('graphicsVersion');
const browser = await chromium.launch({ headless: true,
  ...(process.env.WORLD_AUDIT_BROWSER ? { channel: process.env.WORLD_AUDIT_BROWSER } : {}) });
try {
  const page = await browser.newPage();
  await page.goto(url.href);
  await page.waitForFunction(() => document.querySelector('#m-graphics')?.options[1]?.disabled === false);
  assert.equal(await page.locator('#m-graphics').inputValue(), 'classic');
  await page.selectOption('#m-graphics', 'gfxv2');
  assert.equal(await page.evaluate(async () => {
    const moduleUrl = performance.getEntriesByType('resource')
      .findLast((entry) => new URL(entry.name).pathname === '/src/assets/asset-manager.js')?.name;
    const { assets } = await import(moduleUrl ?? '/src/assets/asset-manager.js');
    return assets.graphicsVersion;
  }), 'gfxv2');
  await page.reload();
  await page.waitForFunction(() => document.querySelector('#m-graphics')?.options[1]?.disabled === false);
  assert.equal(await page.locator('#m-graphics').inputValue(), 'gfxv2');
  await page.selectOption('#m-graphics', 'classic');
  await page.reload();
  await page.waitForFunction(() => document.querySelector('#m-graphics')?.options[1]?.disabled === false);
  assert.equal(await page.locator('#m-graphics').inputValue(), 'classic');

  await page.selectOption('#m-graphics', 'gfxv2');
  await page.evaluate(async () => {
    const moduleUrl = performance.getEntriesByType('resource')
      .findLast((entry) => new URL(entry.name).pathname === '/src/assets/asset-manager.js')?.name;
    const { assets } = await import(moduleUrl ?? '/src/assets/asset-manager.js');
    assets._gfxV2Revision = 'outdated-pack';
  });
  await page.locator('#m-account').fill('Graphics audit');
  let connections = 0;
  page.on('websocket', (socket) => {
    const path = new URL(socket.url()).pathname;
    if (path === '/game' || path === '/bridge') connections++;
  });
  await Promise.all([page.waitForEvent('load'), page.locator('#m-login').click()]);
  await page.waitForFunction(() => document.querySelector('#m-graphics')?.options[1]?.disabled === false);
  assert.equal(await page.locator('#m-account').inputValue(), 'Graphics audit');
  assert.equal(connections, 0, 'a newer pack must reload before sending credentials');

  // A remembered experimental choice must safely fall back when the pack
  // is unavailable/incomplete, even before an account attempts to connect.
  await page.evaluate(() => localStorage.setItem('uo.graphicsVersion', 'gfxv2'));
  await page.route('**/assets/gfxv2/index.json', (route) => route.fulfill({ json: { complete: false } }));
  await page.reload();
  await page.waitForFunction(() => document.querySelector('#m-graphics-status')?.textContent.includes('not ready'));
  assert.equal(await page.locator('#m-graphics').inputValue(), 'classic');
  assert.equal(await page.evaluate(() => localStorage.getItem('uo.graphicsVersion')), 'classic');
  assert.equal(await page.evaluate(() => document.querySelector('#m-graphics').options[1].disabled), true);
  console.log('GFX v2 browser smoke: pre-login choice, persistence, Classic restore, revision refresh and incomplete-pack fallback passed');
} finally { await browser.close(); }
