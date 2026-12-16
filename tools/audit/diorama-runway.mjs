import assert from 'node:assert/strict';
import path from 'node:path';
import { mkdir, writeFile } from 'node:fs/promises';

export async function runway({ page, visit, face, originals, setClimate, out, close }) {
  const software = process.argv.includes('--software');
  const dir = path.join(out, 'runway', software ? 'software' : originals ? 'originals' : 'classic');
  await mkdir(dir, { recursive: true });
  const shot = (name) => page.screenshot({ path: path.join(dir, name + '.png') });
  page.setDefaultTimeout(software ? 60000 : 22000);
  page.on('console', (m) => {
    if (/Wardrobe|ERROR|WebGL: INVALID/.test(m.text())) console.log(m.text().slice(0, 200));
  });
  await visit('gate', null);
  await page.keyboard.press('Alt+Shift+Digit2');
  const field = page.locator('.uo-field');
  await field.getByRole('button', { name: 'View', exact: true }).click();
  await field.getByRole('button', { name: '3D fitting room', exact: true }).click();
  const dialog = page.locator('.uo-fit');
  await dialog.waitFor();
  await dialog.locator('[data-pack]').click();
  await page.waitForTimeout(630);
  await dialog.locator('[data-save]').click();
  await dialog.getByLabel('Outfit name').fill('Evening at the gate');
  await dialog.locator('[data-savebox] button').click();
  await shot('worn');
  const piece = await page.evaluate(async () => {
    const { dragDrop } = await import('/src/managers/drag-drop.js');
    const { player: p } = window.__uo.world;
    const [layer, item] = [...p.equipment].find(([k]) => [22, 5, 4, 3].includes(k));
    const pack = p.equipment.get(21).serial;
    if (!dragDrop.tryLift({ ...item, layer, amount: 1 })) throw Error('Lift failed');
    dragDrop.dropToContainer(pack, 65535, 65535);
    return { serial: item.serial, layer, pack };
  });
  const available = dialog.locator('[data-item="' + piece.serial + '"]');
  await available.waitFor();
  await available.click();
  await dialog.locator('[data-dye="88"]').click();
  await dialog.locator('[data-right]').click();
  await page.waitForTimeout(340);
  await shot('fitting');
  await dialog.locator('[data-original]').click();
  assert(await dialog.locator('[data-apply]').isDisabled());
  await dialog.locator('[data-original]').click();
  assert(await page.evaluate((p) => !window.__uo.world.player.equipment.get(p.layer), piece));
  await dialog.locator('select').selectOption('0');
  await dialog.locator('[data-apply]').click();
  await dialog.getByText('Confirm equip', { exact: true }).click();
  await page.waitForFunction(({ serial, layer }) => {
    const { world, gc } = window.__uo;
    return world.player.equipment.get(layer)?.serial === serial && !gc.scene._field.kit.queue.active;
  }, piece);
  console.log('Fitting room, dye preview and outfit confirmed by shard');
  await dialog.locator('[data-close]').click();
  if (process.argv.includes('--wardrobe-only')) return;
  const view = page.locator('.uo-diorama');
  await page.evaluate(() => {
    window.arc = [];
    const tick = () => {
      const v = document.querySelector('.uo-diorama');
      const phase = v?.dataset.flightPhase;
      if (phase && window.arc.at(-1) !== phase) window.arc.push(phase);
      if (!v?.dataset.ready) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  if (software) {
    await page.setViewportSize({ width: 960, height: 660 });
    await page.evaluate(async () => {
      const { profile } = await import('/src/managers/profile-manager.js');
      profile.set('ui.diorama', { quality: 'low', motion: false });
    });
  }
  await page.keyboard.press('F8');
  if (!software) {
    // Listen concurrently. PNG encoding may outlast a flight phase.
    await Promise.all(
      ['isometric', 'shoulder'].map(async (phase) => {
        await page.waitForFunction(
          (p) => document.querySelector('.uo-diorama')?.dataset.flightPhase === p,
          phase,
        );
        await shot(phase === 'isometric' ? 'isometric' : 'passage');
      }),
    );
  }
  await page.waitForFunction(() => document.querySelector('.uo-diorama')?.dataset.ready === 'true');
  if (!software)
    assert.deepEqual(await page.evaluate(() => window.arc), ['map', 'isometric', 'shoulder', 'eyes']);
  if (software) {
    await view.locator('[data-kit]').click();
    await view.locator('[data-tab="Display"]').click();
    await view.locator('[data-preset]').selectOption('Performance');
    await view.locator('[data-benchmark]').click();
    await view.locator('[data-metrics]').filter({ hasText: 'p95' }).waitFor();
    const report = await page.evaluate(() => {
      const gl = document.querySelector('.uo-diorama canvas').getContext('webgl2');
      const info = gl.getExtension('WEBGL_debug_renderer_info');
      return {
        ...window.__uo.gc.scene.viewOverlay.diagnostics(),
        renderer: info && gl.getParameter(info.UNMASKED_RENDERER_WEBGL),
      };
    });
    assert.equal(report.graphics.quality, 'low');
    console.log(report.renderer, report.graphics.benchmark);
    await writeFile(path.join(dir, 'software.json'), JSON.stringify(report, null, 2));
    await shot('software');
    await close();
    return;
  }
  assert.equal(Number(await view.getAttribute('data-originals')) > 0, originals);
  await setClimate('Sunset');
  await face(44, 14);
  await shot('gate');
  await page.keyboard.press('t');
  await page.waitForTimeout(650);
  await shot('shoulder');
  const stats = await page.evaluate(() => window.__uo.gc.scene.viewOverlay.diagnostics());
  assert(stats.graphics.trackedBytes > 1000000);
  await writeFile(path.join(dir, 'metrics.json'), JSON.stringify(stats, null, 2));
  assert.equal(await view.getAttribute('data-shoulder'), 'true');
  await page.keyboard.press('F8');
  await view.waitFor({ state: 'detached' });
  console.log('Reversible F8 flight and GPU counters OK');
}
