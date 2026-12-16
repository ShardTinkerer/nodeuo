import assert from 'node:assert/strict';
import path from 'node:path';
import { mkdir, readFile, stat } from 'node:fs/promises';

export async function evolution({ page, visit, face, originals, setClimate, out, close }) {
  const dir = path.join(out, 'evolution', originals ? 'originals' : 'classic');
  await mkdir(dir, { recursive: true });
  page.setDefaultTimeout(16000);
  const errors = [];
  page.on('console', (msg) => {
    if (/GL_INVALID|WebGL: INVALID|feedback loop/i.test(msg.text())) errors.push(msg.text());
  });
  page.on('pageerror', (err) => errors.push(err.message));
  const shot = (name) => page.screenshot({ path: path.join(dir, name + '.png') });
  await visit('gate', '[fps');
  await setClimate('Sunset');
  await face(47, 12);
  const view = page.locator('.uo-diorama');
  await view.locator('[data-kit]').click();
  await view.locator('[data-tab="Display"]').click();
  for (const name of ['Classic', 'Performance', 'Enhanced', 'High', 'Ultra', 'Cinematic', 'Balanced'])
    await view.locator('[data-preset]').selectOption(name);
  await view.locator('[data-record]').click();
  await view.locator('[data-benchmark]').click();
  await view.locator('[data-metrics]').filter({ hasText: 'p95' }).waitFor();
  await shot('benchmark');
  console.log(await view.locator('[data-metrics]').textContent());
  await view.locator('[data-record]').click();
  const report = page.waitForEvent('download');
  await view.locator('[data-report]').click();
  const file = path.join(dir, 'report.json');
  await (await report).saveAs(file);
  const data = JSON.parse(await readFile(file));
  assert(data.graphics.benchmark.p95 > 0);
  assert.equal(data.graphics.quality, 'medium');
  console.log('Replay', await view.locator('[data-duration]').textContent());
  await view.locator('[data-replay]').click();
  const modal = page.locator('.nodeuo-reel');
  await modal.locator('output').filter({ hasText: ' / ' }).waitFor();
  await modal.locator('[data-mark]').click();
  const scrub = modal.locator('[data-scrub]');
  // The range uses millisecond steps. Clip off the fractional frame tail.
  await scrub.fill(String(Math.floor(Number(await scrub.getAttribute('max')) * 1000) / 1000));
  await modal.locator('[data-view]').selectOption('free');
  // Crane up and slide left while panning back towards the square.
  const canvas = modal.locator('canvas');
  await canvas.focus();
  await page.keyboard.down('KeyA');
  await page.keyboard.down('KeyE');
  await page.waitForTimeout(675);
  await page.keyboard.up('KeyA');
  await page.keyboard.up('KeyE');
  const { x, y } = await canvas.boundingBox();
  await page.mouse.move(x + 170, y + 100);
  await page.mouse.down();
  await page.mouse.move(x + 213, y + 135, { steps: 6 });
  await page.mouse.up();
  await modal.locator('[data-mark]').click();
  assert.match(await modal.locator('[data-clear]').textContent(), /2/);
  await modal.locator('[data-view]').selectOption('path');
  await modal.locator('[data-scrub]').fill('0.4');
  await page.waitForTimeout(375);
  await shot('director');
  await modal.locator('[data-speed]').selectOption('1');
  if (await modal.locator('[data-export]').isEnabled()) {
    const download = page.waitForEvent('download', { timeout: 30000 });
    await modal.locator('[data-export]').click();
    const movie = path.join(dir, 'replay.webm');
    await (await download).saveAs(movie);
    assert((await stat(movie)).size > 5000);
    await verifyTake(page, movie);
  }
  await modal.locator('[data-close]').click();
  await modal.waitFor({ state: 'detached' });
  await page.waitForTimeout(490);
  await close();
  assert.deepEqual(errors.slice(0, 3), []);
}

// Read the downloaded bytes in a fresh document. A nonempty container alone
// cannot tell us whether the GPU produced a moving image.
async function verifyTake(page, movie) {
  const probe = await page.context().browser().newPage();
  try {
    const result = await probe.evaluate(
      async (data) => {
        const video = document.createElement('video');
        video.muted = true;
        const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
        const url = URL.createObjectURL(new Blob([bytes], { type: 'video/webm' }));
        const wait = (event, start) =>
          new Promise((resolve, reject) => {
            const timer = setTimeout(() => reject(Error('Video stalled on ' + event)), 8000);
            video.addEventListener(
              event,
              () => {
                clearTimeout(timer);
                resolve();
              },
              { once: true },
            );
            video.onerror = () => reject(Error('WebM decode failed'));
            start();
          });
        await wait('loadeddata', () => {
          video.src = url;
        });
        const canvas = document.createElement('canvas');
        canvas.width = 96;
        canvas.height = 48;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        async function sample(at) {
          await wait('seeked', () => {
            video.currentTime = at;
          });
          ctx.drawImage(video, 0, 0, 96, 48);
          return ctx.getImageData(0, 0, 96, 48).data.filter((_, i) => i % 4 === 1);
        }
        const start = await sample(0.25);
        const end = await sample(Number.isFinite(video.duration) ? video.duration * 0.85 : 3);
        const range = (a) => Math.max(...a) - Math.min(...a);
        const motion = start.reduce((sum, p, i) => sum + Math.abs(p - end[i]), 0) / start.length;
        URL.revokeObjectURL(url);
        return { range: Math.min(range(start), range(end)), motion };
      },
      await readFile(movie, 'base64'),
    );
    console.log('WebM export', result);
    assert(result.range > 45 && result.motion > 4, 'Empty or frozen camera take');
  } finally {
    await probe.close();
  }
}
