// Reproducible captures from the real, file-backed WebGL viewer.
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const source = new URL('../../../artifacts/NodeUO-Bestiary/index.html', import.meta.url);
const out = fileURLToPath(
  new URL('../sculpt/' + (process.argv.includes('--before') ? 'before' : 'after') + '/', source),
);
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.NODEUO_BROWSER || 'msedge' });
try {
  const page = await browser.newPage({ viewport: { width: 1366, height: 990 }, reducedMotion: 'reduce' });
  page.setDefaultTimeout(9000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' || m.text().includes('Using CPU poses')) errors.push(m.text());
  });
  page.on('request', (req) => {
    if (!req.url().startsWith('file:')) errors.push(req.url());
  });
  await page.goto(source.href);
  await page.locator('#stats').filter({ hasText: 'joints' }).waitFor();
  await page.locator('#light').selectOption({ index: 1 });
  const canvas = page.locator('canvas');
  for (const [key, zoom, angle] of [
    ['timber-wolf', -270, 0],
    ['crimson-dragon', -170, 0],
    ['adept', -190, 22],
    ['crow', -270, -12],
    ['brown-bear', -190, 0],
    ['lion', -240, 0],
    ['alligator', -220, 0],
    ['great-hart', -100, 0],
    ['dragon-turtle', -195, 0],
    ['orc-mage', -110, 0],
    ['skeleton', -80, 0],
    ['giant-spider', -160, 0],
  ]) {
    await page.fill('#search', key);
    await page.locator('#notice:empty').waitFor({ state: 'attached' });
    assert.ok(await page.locator('#list button[aria-pressed=true]').count(), key);
    if (angle) {
      const box = await canvas.boundingBox();
      const x = box.x + box.width * 0.5,
        y = box.y + box.height * 0.5;
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + angle, y);
      await page.mouse.up();
    }
    await canvas.dispatchEvent('wheel', { deltaY: zoom });
    await page.locator('#seek').evaluate((el) => {
      el.value = '240';
      el.dispatchEvent(new Event('input'));
    });
    await page.evaluate(
      () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
    );
    const original = await canvas.screenshot({ path: out + key + '.png' });
    if (['crimson-dragon', 'timber-wolf', 'great-hart', 'skeleton'].includes(key)) {
      await page.selectOption('#dye', '376bd4');
      await page.waitForTimeout(210);
      const dyed = await canvas.screenshot({ path: out + key + '-cobalt.png' });
      assert.ok(!original.equals(dyed), key);
      await page.selectOption('#dye', '');
    }
    console.log(key, await page.locator('#stats').textContent());
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
