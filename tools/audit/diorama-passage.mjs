import assert from 'node:assert/strict';
import path from 'node:path';
import { writeFile } from 'node:fs/promises';

export async function checkPassage({ page, visit, openCamera, out }) {
  const dir = path.join(out, 'passage');
  const view = page.locator('.uo-diorama');
  await visit('gate', null);
  const inspect = () =>
    page.evaluate(() => {
      const { gc, world } = window.__uo,
        stage = gc.app.canvas;
      return {
        transform: stage.style.transform,
        origin: stage.style.transformOrigin,
        opaque: !!gc.scene.opaqueView,
        x: world.player.x,
        y: world.player.y,
      };
    });
  const base = await inspect();
  await openCamera('[fps');
  await page.keyboard.press('Escape');
  await view.waitFor({ state: 'detached' });
  assert.deepEqual(await inspect(), base);
  await page.evaluate(() => {
    window.frames3d = [];
    const frame = () => {
      const el = document.querySelector('.uo-diorama');
      if (el?.dataset.passage) {
        window.frames3d.push({
          t: performance.now(),
          p: el.dataset.passage,
          scale: window.__uo.gc.app.canvas.style.transform,
          opacity: el.style.getPropertyValue('--d-view'),
        });
      }
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  });
  const video = page.video();
  await page.mouse.move(819, 387);
  await page.keyboard.down('Control');
  for (let i = 0; i < 6; i++) {
    await page.mouse.wheel(0, -120);
    await page.waitForTimeout(140);
  }
  await page.keyboard.up('Control');
  await page.locator('.uo-diorama[data-mode=eyes][data-ready=true]').waitFor({ timeout: 9500 });
  assert.equal((await inspect()).opaque, true);
  await page.waitForTimeout(900);
  await page.keyboard.down('Control');
  for (let i = 0; i < 4; i++) {
    await page.mouse.wheel(0, 120);
    await page.waitForTimeout(170);
  }
  await page.keyboard.up('Control');
  await view.waitFor({ state: 'detached', timeout: 5000 });
  assert.deepEqual(await inspect(), base);
  const frames = await page.evaluate(() => window.frames3d);
  await writeFile(path.join(dir, 'path.json'), JSON.stringify(frames));
  for (const phase of ['in', 'out']) {
    const leg = frames.filter((f) => f.p === phase);
    console.log(phase, leg.length, 'frames');
    assert.ok(leg.some((f) => f.scale.includes('scale') && Number(f.opacity) > 0 && Number(f.opacity) < 1));
  }
  await page.waitForTimeout(975);
  await writeFile(
    path.join(dir, 'timing.json'),
    JSON.stringify(await page.evaluate(() => ({ start: window.frames3d[0].t, end: performance.now() }))),
  );
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.evaluate(() => {
    window.frames3d.length = 0;
  });
  await openCamera('[fps');
  await page.keyboard.press('Escape');
  await view.waitFor({ state: 'detached' });
  assert.equal(await page.evaluate(() => window.frames3d.some((it) => it.scale.includes('scale'))), false);
  assert.deepEqual(await inspect(), base);
  await page.close();
  await video.saveAs(path.join(dir, 'take.webm'));
  await video.delete();
}
