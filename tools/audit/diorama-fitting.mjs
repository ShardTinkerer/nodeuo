import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { circlet, orrery } from './diorama-glb-fixtures.mjs';
import { importGlb } from '../../apps/server/src/admin/model-glb.js';
import { normalizeCatalogue } from '../../apps/client/src/shared/model-catalogue.js';

// Only the catalogue response is local to this tab. The disposable shard
// owns item creation, serials, lifting, validation and the worn layers.
export async function fitting({ page, visit, face, frame, originals, setClimate, out }) {
  const prefix = (originals ? 'originals-' : 'classic-') + 'fitting-';
  const shot = (id) => frame(prefix + id);
  const build = (id, mesh, scale, anchorY = 0) => ({
    kind: 'art',
    id,
    variant: 'equipped',
    shape: 'glb',
    material: 'iron',
    color: '#ffffff',
    scale,
    yaw: 0,
    lift: 0,
    anchorY,
    mesh: importGlb(Uint8Array.from(mesh).buffer),
  });
  const hat = circlet(),
    orb = orrery();
  await writeFile(path.join(out, 'admin-library-orrery.glb'), orb);
  const catalogue = normalizeCatalogue({
    schema: 2,
    entries: [build(0x2b6f, hat, 0.31), build(0xdf2, orb, 0.57, 0.17)],
  });
  let published = true,
    requests = 0;
  await page.route('**/client-models.json', (route) => {
    requests++;
    return route.fulfill({ json: published ? catalogue : { schema: 2, entries: [] } });
  });
  await visit('market', '[fps');
  await setClimate('Day');
  await face(0);
  assert.ok(requests);
  for (const [id, layer] of [
    [0x2b6f, 6],
    [0xdf2, 1],
  ]) {
    await page.evaluate(async (id) => {
      const { buildUnicodeSpeech } = await import('/src/net/outgoing.js');
      window.__uo.net.send(buildUnicodeSpeech('[add 0x' + id.toString(16)));
    }, id);
    const serial = await (
      await page.waitForFunction(
        (id) => {
          const { player, items } = window.__uo.world;
          return [...items.values()].find(
            (i) => !i.parent && i.itemId === id && i.x === player.x && i.y === player.y,
          )?.serial;
        },
        id,
        { timeout: 6000 },
      )
    ).jsonValue();
    await page.evaluate(
      async ([serial, layer]) => {
        const { dragDrop } = await import('/src/managers/drag-drop.js');
        const { player, items } = window.__uo.world;
        if (!dragDrop.tryLift(items.get(serial))) throw Error('Cannot lift item');
        dragDrop.dropToEquip(player.serial, layer);
      },
      [serial, layer],
    );
    await page.waitForFunction(
      ([layer, serial]) => window.__uo.world.player.equipment.get(layer)?.serial === serial,
      [layer, serial],
      { timeout: 6000 },
    );
    console.log('Layer', layer, 'confirmed', id);
  }
  await shot('hand');
  await page.keyboard.press('p');
  const box = await page.locator('.d-window-hit[data-window="paperdoll"]:visible').boundingBox();
  const scale = await page.evaluate(() => {
    const ui = window.__uo.gc.scene._ui;
    return ui.scale * (ui.gumps.find((g) => g.type === 'paperdoll').contentScale || 1);
  });
  await page.mouse.click(box.x + 347 * scale, box.y + 27 * scale);
  await page.waitForFunction(
    () =>
      window.__uo.gc.scene._ui.gumps.some((g) => {
        const p = g._portrait;
        if (!p?.model || p.frame) return false;
        const gear = JSON.parse(p.key).gear;
        return gear[1]?.custom && gear[6]?.custom;
      }),
    null,
    { timeout: 6000 },
  );
  await shot('portrait');
  await page.keyboard.press('Escape');
  await page
    .locator('.d-window-hit[data-window="paperdoll"]:visible')
    .waitFor({ state: 'hidden', timeout: 4500 });
  await page.keyboard.press('t');
  await shot('shoulder');
  await page.keyboard.press('t');
  published = false;
  const before = requests;
  await page.locator('.uo-diorama [data-refresh]').evaluate((b) => b.click());
  await page.waitForTimeout(1450);
  assert.ok(requests > before);
  await shot('reverted');
  // The turquoise star is visible in the right hand only while bound.
  // Sampling a small region avoids effects, chat, and other characters.
  async function gemPixels(view) {
    const {
      data,
      info: { width: w, height: h },
    } = await sharp(path.join(out, prefix + view + '.png'))
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    let pixels = 0;
    for (let y = Math.floor(h * 0.33); y < h * 0.59; y++)
      for (let x = Math.floor(w * 0.7); x < w * 0.86; x++) {
        const k = 3 * (y * w + x);
        if (data[k + 1] > data[k] + 55 && data[k + 2] > data[k] + 55) pixels++;
      }
    return pixels;
  }
  const live = await gemPixels('hand'),
    restored = await gemPixels('reverted');
  console.log('Turquoise pixels in the right hand', live, '->', restored);
  assert.ok(live - restored > 800, 'The hand should lose its turquoise star on restoration');
  const worn = await page.evaluate(() =>
    [1, 6].map((layer) => window.__uo.world.player.equipment.get(layer)?.itemId),
  );
  assert.deepEqual(worn, [0xdf2, 0x2b6f]);
  console.log('Fitting complete. No publication or inventory change on refresh.');
}
