import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import { stations, islandSeat } from '../../apps/server/src/lab/bestiary-island.js';

export async function island({ page, visit, face, originals, setClimate, out, openCamera, close }) {
  const dir = path.join(out, 'island', originals ? 'originals' : 'classic');
  await mkdir(dir, { recursive: true });
  page.on('pageerror', (e) => console.error('Script error', e.message));
  const chat = page.locator('.uo-chat-input');
  async function send(line) {
    if (!(await chat.isVisible())) await page.keyboard.press('Enter');
    await chat.fill(line);
    await chat.press('Enter');
  }
  async function shot(name) {
    await page.screenshot({ path: path.join(dir, name + '.png') });
    console.log(name);
  }
  await visit('gate', null);
  const view = page.locator('.uo-diorama');
  const book = page.locator('.uo-glass');
  const points = [];
  if (process.argv.includes('--turntable')) {
    const { recordCanvas } = await import('./diorama-stride.mjs');
    await send('[gmland bestiary arena');
    await page.waitForFunction(() => [...window.__uo.world.mobiles.values()].some((m) => m.body === 1400));
    await send('[bestiary');
    await book.locator('[data-readout]').filter({ hasText: '1,820' }).waitFor({ timeout: 9500 });
    const canvas = book.locator('figure canvas').first();
    const b = await canvas.boundingBox();
    await book.locator('[data-pose]').selectOption('walk');
    await page.waitForTimeout(1000);
    const finish = await recordCanvas(page, path.join(dir, 'turntable.webm'), '.uo-glass figure canvas');
    for (const body of ['Tyrannosaurus', 'Velociraptor', 'Triceratops', 'Daemon']) {
      await book.locator('[data-list]').selectOption({
        label: await book.locator('[data-list] option').filter({ hasText: body }).first().innerText(),
      });
      await book.locator('[data-pose]').selectOption('walk');
      await page.mouse.move(b.x + 50, b.y + 196);
      await page.mouse.down();
      for (let i = 0; i < 100; i++) {
        await page.mouse.move(b.x + 50 + (448 * i) / 100, b.y + 196 + 19 * Math.sin(i / 23));
        if (i === 65) await book.locator('[data-pose]').selectOption('attack');
        await page.waitForTimeout(27);
      }
      await page.mouse.up();
      await page.waitForTimeout(480);
    }
    await finish();
    return;
  }
  if (process.argv.includes('--cycles')) {
    await send('[gmland bestiary crypt');
    await page.waitForFunction(() => [...window.__uo.world.mobiles.values()].some((m) => m.body === 50));
    const session = await page.context().newCDPSession(page);
    const readings = [];
    for (let i = 0; i < 8; i++) {
      await openCamera('[fps');
      await page.locator('.uo-diorama[data-materials]').waitFor();
      await view.locator('[data-kit]').click();
      await view.locator('[data-observe]').click();
      await book.locator('[data-readout]').filter({ hasText: 'triangles' }).waitFor();
      await book.locator('[data-list]').selectOption({
        label: await book.locator('[data-list] option').filter({ hasText: 'Skeleton' }).first().innerText(),
      });
      await book.locator('[data-readout]').filter({ hasText: '5,288' }).waitFor({ timeout: 8000 });
      await book.locator('[data-pose]').selectOption('attack');
      await page.waitForTimeout(360);
      if (!i) await shot('from-adventure');
      await page.keyboard.press('Escape');
      await book.waitFor({ state: 'detached' });
      await close();
      await page.waitForTimeout(320);
      await session.send('HeapProfiler.collectGarbage');
      const heap = await session.send('Runtime.getHeapUsage');
      const stats = await session.send('Memory.getDOMCounters');
      const record = {
        cycle: i + 1,
        heapMiB: +(heap.usedSize / 1048576).toFixed(2),
        arrayMiB: +(heap.backingStorageSize / 1048576).toFixed(2),
        ...stats,
      };
      readings.push(record);
      console.log(JSON.stringify(record));
    }
    await session.detach();
    await writeFile(path.join(dir, 'cycles.json'), JSON.stringify(readings, null, 2));
    return;
  }
  const performanceOnly = process.argv.includes('--crowd');
  const trial = performanceOnly
    ? [10, 30, 60, 100]
    : process.argv.includes('--quick')
      ? process.argv.includes('--dyes')
        ? ['forest', 'armour']
        : ['forest']
      : stations.map((s) => s[0]);
  for (const stage of trial) {
    const key = performanceOnly ? 'crowd' : stage;
    const index = stations.findIndex((s) => s[0] === key);
    const p = islandSeat(index);
    const count = performanceOnly ? stage : key === 'crowd' ? 30 : stations[index][2].length;
    console.log('Ferry', key, count);
    await send('[gmland bestiary ' + key + (performanceOnly ? ' ' + count : ''));
    await page.waitForFunction(
      ({ p, count }) => {
        const { player, mobiles } = window.__uo.world;
        return player.x === p.x && player.y === p.y && mobiles.size >= count + 1;
      },
      { p, count },
      { timeout: 13000 },
    );
    await page.waitForTimeout(1100);
    if (key === 'forest') {
      await send('[frametime');
      await page.locator('.uo-stream-watch output').filter({ hasText: 'Frame p95' }).waitFor();
      await shot('landing');
      await send('[frametime');
    }
    if (['forest', 'crypt', 'armour', 'dragons', 'arena', 'stables'].includes(key)) {
      await send('[bestiary');
      await book.waitFor({ timeout: 5000 });
      await page.waitForTimeout(1300);
      console.log(await book.locator('output').allInnerTexts());
      console.log('2D reference', await book.locator('.glass-native output').getAttribute('title'));
      if (!(await book.locator('.glass-native output').innerText()).includes('Group')) {
        console.log(
          await page.evaluate(async () => {
            const { assets } = await import('/src/assets/asset-manager.js');
            const { resolveRenderableGroup } = await import('/src/renderer/mobile-animation.js');
            const body = window.__uo.world.mobiles.get(
              Number(document.querySelector('.uo-glass [data-list]').value),
            ).body;
            const group = resolveRenderableGroup(body, 'idle', null, 1);
            const row = await assets.mobileFrameTexture(body, group, 1, 0);
            return {
              body,
              group,
              src: row?.texture?.source?.resource?.constructor?.name,
              url: row?.texture?._uoAtlasPageUrl,
              meta: assets._mobileFrameMeta(body, group, 1, 0)?.meta?.page,
            };
          }),
        );
      }
      await shot(key + '-book');
      assert.match(await book.locator('[data-readout]').innerText(), /triangles/);
      assert.match(await book.locator('.glass-native output').innerText(), /Group/);
      if (key === 'armour') {
        await book.locator('[data-looks]').selectOption('Rider');
        await book.locator('[data-pose]').selectOption('walk');
        await page.waitForTimeout(540);
        await shot('fitting-room');
        await book.locator('[data-target]').selectOption('outfit');
        await book.locator('[data-swatches] button[value="33"]').click();
        await page.waitForTimeout(300);
        await shot('fitting-dye');
        await book.locator('[data-swatches] button[value="0"]').click();
        await book.locator('[data-looks]').selectOption('Scholar');
        await book.locator('[data-pose]').selectOption('cast');
        await page.setViewportSize({ width: 390, height: 840 });
        await page.waitForTimeout(500);
        await shot('narrow');
        assert.ok(await book.evaluate((e) => e.scrollWidth <= e.clientWidth));
        await page.setViewportSize({ width: 1440, height: 940 });
      }
      if (key === 'crypt' || key === 'forest') {
        await book.locator('[data-pose]').selectOption('attack');
        await book.locator('[data-step]').click();
        await book.locator('[data-joints]').click();
        await book.locator('[data-light]').selectOption({ index: 1 });
        await page.waitForTimeout(320);
        await shot(key + '-motion');
      }
      await book.locator('[data-close]').click();
    }
    await openCamera('[fps');
    await page.locator('.uo-diorama[data-materials]').waitFor();
    await face(0, key === 'dragons' || key === 'arena' ? -26 : 30);
    await setClimate(
      performanceOnly ? 'Rain' : key === 'crypt' ? 'Night' : key === 'forest' ? 'Day' : 'Sunset',
    );
    await page.keyboard.press('KeyH');
    await page.mouse.move(2, 2);
    if (performanceOnly)
      await view
        .locator('select[name=quality]')
        .first()
        .evaluate((el) => {
          el.value = 'high';
          el.dispatchEvent(new Event('input', { bubbles: true }));
          el.dispatchEvent(new Event('change', { bubbles: true }));
        });
    await page.waitForTimeout(1100);
    const result = await page.evaluate(
      async ({ performanceOnly }) => {
        const { gc, world } = window.__uo,
          gl = document.querySelector('.uo-diorama canvas').getContext('webgl2');
        const stats = () => ({ ...gc.scene.viewOverlay.diagnostics().graphics });
        const before = stats();
        const t0 = performance.now(),
          raf = [],
          intervals = [];
        let last = t0,
          prior = t0,
          n = before.frames;
        while (performance.now() - t0 < (performanceOnly ? 2600 : 200)) {
          await new Promise((resolve) => requestAnimationFrame(resolve));
          const now = performance.now(),
            current = stats().frames;
          raf.push(now - last);
          last = now;
          if (current !== n) {
            intervals.push(now - prior);
            prior = now;
            n = current;
          }
        }
        const end = stats();
        const p95 = (a) => a.sort((a, b) => a - b)[Math.floor(a.length * 0.95)];
        return {
          mobiles: world.mobiles.size,
          seconds: (performance.now() - t0) / 1000,
          p95: p95(intervals),
          raf95: p95(raf),
          submitted: end.frames - before.frames,
          uploads: end.uploadBytes - before.uploadBytes,
          rigs: end.rigActors,
          quality: end.quality,
          error: gl.getError(),
          heap: performance.memory?.usedJSHeapSize,
        };
      },
      { performanceOnly },
    );
    result.hud = (await view.locator('output').first().textContent()).slice(0, 170);
    console.log(JSON.stringify(result));
    assert.equal(result.error, 0);
    points.push({ stage, ...result });
    if (performanceOnly) {
      assert.equal(result.quality, 'high');
      assert.equal(result.mobiles, count + 1);
      assert.ok(result.hud.includes(count + 1 + ' figures'));
    }
    await shot(String(stage));
    if (key === 'forest' && process.argv.includes('--quick')) {
      // The first actor stands directly north of the landing. An Alt-click
      // must resolve the actual ray and leave the shard interaction untouched.
      const canvas = view.locator('canvas').first();
      const box = await canvas.boundingBox();
      await page.keyboard.down('Alt');
      try {
        await page.mouse.click(box.x + box.width / 2, box.y + box.height * 0.58);
      } finally {
        await page.keyboard.up('Alt');
      }
      await book.waitFor({ timeout: 5000 });
      assert.match(await book.locator('[data-list] option:checked').innerText(), /Timber wolf/);
      for (const [source, label] of [
        ['procedural', 'Procedural'],
        ['native', 'Native'],
      ]) {
        await book.locator('[data-source]').selectOption(source, { timeout: 5000 });
        await book.locator('.glass-tag').filter({ hasText: label }).waitFor({ timeout: 7000 });
      }
      assert.match(await book.locator('.glass-tag').innerText(), /[0-9]+ joints/i);
      await book.locator('.glass-native output').filter({ hasText: 'Group' }).waitFor({ timeout: 5000 });
      await shot('wolf-native');
      await book.locator('[data-swatches] button[value="89"]').click();
      await page.waitForTimeout(360);
      assert.equal(await book.locator('[data-hue]').inputValue(), '89');
      await shot('wolf-dye');
      await book.locator('[data-swatches] button[value="0"]').click();
      assert.equal(await book.locator('[data-hue]').inputValue(), '0');
      await book.locator('[data-close]').click();
    }
    await page.keyboard.press('KeyH');
    await close();
  }
  await send('[gmland gate');
  await page.waitForFunction(() => window.__uo.world.player.x === 5760);
  await writeFile(
    path.join(dir, performanceOnly ? 'crowd.json' : 'stages.json'),
    JSON.stringify(points, null, 2),
  );
}
