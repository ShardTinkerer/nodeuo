import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const artifacts = resolve(import.meta.dirname, '../../../artifacts');
const output = resolve(import.meta.dirname, '../../../.profiles/gfxv2-comparison-smoke');
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ headless: true, channel: 'chrome' });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(pathToFileURL(resolve(artifacts, 'gfxv2-animation.html')).href);
  await page.waitForFunction(() => globalThis.animationReady || globalThis.animationError, null, { timeout: 30_000 });
  assert.equal(await page.evaluate(() => globalThis.animationError), undefined);
  await page.locator('#play').click();
  const checks = [];
  for (const body of ['400', '401']) {
    await page.selectOption('#body', body);
    const actions = await page.locator('#action option').evaluateAll(options => options.map(option => option.value));
    assert.equal(actions.length, 5);
    for (const action of actions) {
      await page.selectOption('#action', action);
      for (let direction = 0; direction < 8; direction++) {
        await page.selectOption('#direction', String(direction));
        const check = await page.evaluate(() => {
          const canvases = [...document.querySelectorAll('canvas')];
          const pixels = canvases.map(canvas => canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data);
          let intersection = 0, union = 0, different = 0;
          // Exclude the horizontal reference line under the feet.
          for (let y = 0; y < 109 * 4; y++) for (let x = 0; x < canvases[0].width; x++) {
            const p = (y * canvases[0].width + x) * 4;
            const a = pixels[0][p + 3] > 127, b = pixels[1][p + 3] > 127;
            if (a && b) intersection++;
            if (a || b) union++;
            if (pixels[0][p] !== pixels[1][p] || pixels[0][p + 1] !== pixels[1][p + 1] || pixels[0][p + 2] !== pixels[1][p + 2]) different++;
          }
          return { intersection, union, different, maskOverlap: intersection / Math.max(1, union),
            frameCount: Number(document.querySelector('#frame').max) + 1 };
        });
        assert.ok(check.union > 500, `${body}/${action}/${direction}: missing visible actor`);
        assert.ok(check.maskOverlap > .85, `${body}/${action}/${direction}: changed actor alignment or silhouette (${check.maskOverlap})`);
        assert.ok(check.different > 0, `${body}/${action}/${direction}: variants must contain different rendered pixels`);
        checks.push({ body, action, direction, ...check });
      }
    }
  }
  await page.selectOption('#body', '400');
  await page.selectOption('#action', '0');
  await page.selectOption('#direction', '0');
  await page.screenshot({ path: resolve(artifacts, 'gfxv2-animation-final.png') });
  await page.locator('#frame').evaluate(input => { input.value = '2'; input.dispatchEvent(new Event('input')); });
  const pausedFrame = await page.locator('#frameValue').textContent();
  await page.waitForTimeout(250);
  assert.equal(await page.locator('#frameValue').textContent(), pausedFrame);
  await page.locator('#play').click();
  await page.waitForTimeout(180);
  assert.notEqual(await page.locator('#frameValue').textContent(), pausedFrame);

  await page.goto(pathToFileURL(resolve(artifacts, 'gfxv2-comparison.html')).href);
  assert.ok((await page.locator('header').textContent()).includes('gotowe pliki klienta'));
  const loadedImages = await page.locator('img').evaluateAll(async images => {
    await Promise.all(images.map(async image => { image.loading = 'eager'; await image.decode(); }));
    return images.map(image => ({ src: image.getAttribute('src'), width: image.naturalWidth, height: image.naturalHeight }));
  });
  assert.equal(await page.locator('section').count(), 38);
  assert.ok(loadedImages.length >= 100);
  await page.selectOption('#kind', 'mobile');
  assert.equal(await page.locator('section:not([hidden])').count(), 2);
  await page.locator('#zoom').evaluate(input => { input.value = '4'; input.dispatchEvent(new Event('input')); });
  assert.equal(await page.locator('#value').textContent(), '4×');
  await page.screenshot({ path: resolve(artifacts, 'gfxv2-quality-gallery.png'), fullPage: true });
  assert.deepEqual(errors, []);
  await writeFile(resolve(output, 'report.json'), JSON.stringify({ generatedAt: new Date().toISOString(),
    animationChecks: checks, galleryImages: loadedImages, pauseAndPlay: true, consoleErrors: errors }, null, 2));
  console.log(`Comparison smoke passed: ${checks.length} animation combinations, ${loadedImages.length} decoded gallery images, pause/play and filtering`);
} finally { await browser.close(); }
