import assert from 'node:assert/strict';
import { writeFile, mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { readImagegenLibrary } from '../../../packages/extractor/gfxv2-imagegen-library.mjs';

const root = resolve(import.meta.dirname, '../../..');
const index = await readImagegenLibrary();
const output = resolve(root, '.profiles/gfxv2-imagegen-smoke');
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(process.env.GFXV2_IMAGEGEN_URL || 'http://127.0.0.1:5176/?runtimeAudit=1&graphicsVersion=gfxv2');
  await page.waitForFunction(() => !!globalThis.__uo?.gc);
  const textures = await page.evaluate(async index => {
    const load = path => import(performance.getEntriesByType('resource').findLast(entry => new URL(entry.name).pathname === path)?.name ?? path);
    const { initializeGfxV2, loadGfxV2Texture, disposeGfxV2Texture } = await load('/src/assets/gfxv2.js');
    const { assets } = await load('/src/assets/asset-manager.js');
    await initializeGfxV2(assets);
    const rows = [];
    for (const [source, art] of Object.entries(index.replacements)) {
      const texture = await loadGfxV2Texture(assets, source, { scale: art.scale, width: art.w, height: art.h });
      rows.push({ source, file: texture._uoGfxV2File, width: texture.width, height: texture.height,
        pixelWidth: texture.source.pixelWidth, pixelHeight: texture.source.pixelHeight, resolution: texture.source.resolution });
      disposeGfxV2Texture(assets, texture);
    }
    return rows;
  }, index);
  for (const row of textures) {
    const art = index.replacements[row.source];
    assert.equal(row.file, art.file); assert.equal(row.width, art.w); assert.equal(row.height, art.h);
    assert.equal(row.resolution, 4); assert.equal(row.pixelWidth, art.w*4); assert.equal(row.pixelHeight, art.h*4);
  }
  await page.goto(pathToFileURL(resolve(root, 'artifacts/gfxv2-imagegen-comparison.html')).href);
  await page.locator('img').evaluateAll(async images => { for (const image of images) await image.decode(); });
  assert.equal(await page.locator('section').count(), index.completedSprites);
  assert.equal(await page.locator('img').count(), index.completedSprites*3);
  await page.locator('#kind').selectOption('mobiles');
  assert.equal(await page.locator('section:visible').count(), Object.keys(index.replacements).filter(key=>key.includes('/mobiles/')).length);
  await page.locator('#kind').selectOption('all');
  await page.locator('#zoom').evaluate(element => { element.value='4'; element.dispatchEvent(new Event('input',{bubbles:true})); });
  assert.equal(await page.locator('#value').innerText(), '4×');
  const overflowingPanels = await page.locator('figure .crop').evaluateAll(crops => crops
    .filter(crop => crop.getBoundingClientRect().right > crop.parentElement.getBoundingClientRect().right - 8)
    .map(crop => crop.parentElement.closest('section').querySelector('h2').textContent));
  assert.deepEqual(overflowingPanels, [], 'Large images must fit their own comparison panels');
  await page.screenshot({ path: resolve(root, 'artifacts/gfxv2-imagegen-gallery.png') });
  await page.goto(pathToFileURL(resolve(root, 'artifacts/gfxv2-imagegen-animation.html')).href);
  await page.waitForFunction(() => globalThis.animationReady || globalThis.animationError);
  const animation = await page.evaluate(() => globalThis.animationAudit);
  assert.deepEqual(animation, { decoded: 15, approvedFrames: 5, body: 200, action: 1, direction: 0 });
  await page.locator('#frame').evaluate(element => { element.value='4'; element.dispatchEvent(new Event('input',{bubbles:true})); });
  assert.equal(await page.locator('#frame-value').innerText(), '5 / 5');
  for (const frame of [0,1,2,3,4]) {
    await page.locator('#frame').evaluate((element,value) => { element.value=String(value); element.dispatchEvent(new Event('input',{bubbles:true})); },frame);
    assert.equal(await page.locator('#frame-value').innerText(), `${frame+1} / 5`);
  }
  await page.screenshot({ path: resolve(root, 'artifacts/gfxv2-imagegen-animation.png'),fullPage:true });
  assert.deepEqual(errors, []);
  await writeFile(resolve(output, 'report.json'), JSON.stringify({ completed: index.completedSprites,
    loadedTextures: textures, galleryImages: index.completedSprites*3, animation, consoleErrors: errors }, null, 2));
  console.log(`Imagegen smoke passed: ${textures.length} actual textures, ${index.completedSprites*3} decoded gallery images`);
} finally { await browser.close(); }
