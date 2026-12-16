import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';

// Run against a temporary lab only. Counts RAF intervals including slow
// frames, separately from submitted draws and CPU time building meshes.
export async function runEndurance({ page, visit, face, frame, setClimate, out }) {
  const cmd = (text) =>
    page.evaluate(async (text) => {
      const { buildUnicodeSpeech } = await import('/src/net/outgoing.js');
      window.__uo.net.send(buildUnicodeSpeech(text));
    }, text);
  const wait = (selector) => page.locator('.uo-diorama' + selector).waitFor({ timeout: 13500 });
  const press = (key) => page.keyboard.press(key);
  await visit('gate', '[fps');
  await wait('[data-materials]');
  await face(90, 133);
  await cmd('[mounts horse');
  await wait(':not([data-aim="0"])[data-aim]');
  await press('u');
  await wait('[data-mounted=true]');
  await face(270, -133);
  await cmd('[go 1406 1626 28');
  await wait('[data-origin="1,1406,1626"][data-ready=true]');
  await setClimate('Rain');
  await frame('mounted-patrol-eyes');
  await press('t');
  await frame('mounted-patrol');
  await page.waitForTimeout(2100);
  await page.evaluate(() => {
    const probe = (window.patrol = { frames: [], t: performance.now(), running: true });
    const measure = (t) => {
      if (t > probe.t) probe.frames.push(t - probe.t);
      probe.t = t;
      if (probe.running) requestAnimationFrame(measure);
    };
    requestAnimationFrame(measure);
  });
  const start = Date.now(),
    duration = process.argv.includes('--short') ? 15000 : 300000;
  let crossings = 0;
  while (Date.now() - start < duration) {
    const west = !(crossings % 2);
    const key = west ? 'w' : 's';
    await page.keyboard.down('Shift');
    await page.keyboard.down(key);
    try {
      await page.waitForFunction(
        (west) => {
          const { player } = window.__uo.world;
          return west ? player.x <= 1393 : player.x >= 1406;
        },
        west,
        { timeout: 14500 },
      );
    } finally {
      await page.keyboard.up(key);
      await page.keyboard.up('Shift');
    }
    crossings++;
    if (crossings % 10 === 0) console.log('Mounted crossings', crossings);
    if (crossings % 5 === 0) await press('t');
    await page.waitForTimeout(400);
  }
  const metrics = await page.evaluate(() => {
    const p = window.patrol;
    p.running = false;
    const a = p.frames.sort((a, b) => a - b);
    const gl = document.querySelector('.uo-diorama canvas').getContext('webgl2');
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const { world, gc } = window.__uo;
    return {
      renderer: info && gl.getParameter(info.UNMASKED_RENDERER_WEBGL),
      x: world.player.x,
      y: world.player.y,
      z: world.player.z,
      samples: a.length,
      p50: a[Math.floor(a.length * 0.5)],
      p95: a[Math.floor(a.length * 0.95)],
      worst: a.at(-1),
      over150: a.filter((t) => t > 150).length,
      ...gc.scene.viewOverlay.diagnostics(),
    };
  });
  Object.assign(metrics, { crossings, elapsedMs: Date.now() - start });
  console.log('Patrol', JSON.stringify({ ...metrics, coverage: undefined }));
  const report = process.argv.includes('--short') ? 'patrol-short.json' : 'patrol.json';
  await writeFile(path.join(out, report), JSON.stringify(metrics, null, 2) + '\n');
  assert.equal(metrics.y, 1626);
  assert.ok(crossings >= 2 && metrics.samples > 0);
  await press('F8');
  await page.locator('.uo-diorama').waitFor({ state: 'detached' });
}
