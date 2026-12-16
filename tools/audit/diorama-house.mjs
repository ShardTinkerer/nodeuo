import assert from 'node:assert/strict';
import { zoneFor } from '../../apps/server/src/lab/green-acres.js';

export async function house({ page, visit, frame, lab }) {
  await visit('gate', null);
  const serial = await page.evaluate(() => window.__uo.world.player.serial);
  const { x, y } = zoneFor('build');
  console.log('Foundation', await lab.request('build', { serial, multiId: 0x13ec }));
  const chat = page.locator('.uo-chat-input');
  await chat.fill('[go ' + x + ' ' + (y - 9) + ' 7');
  await chat.press('Enter');
  await page.waitForFunction((x) => window.__uo.world.player.x === x, x);
  await page.waitForTimeout(1250);
  await page.keyboard.press('F8');
  page.setDefaultTimeout(9500);
  const view = page.locator('.uo-diorama[data-ready=true]');
  await view.waitFor();
  await page.keyboard.press('f');
  await view.locator('[data-chat]').click();
  await chat.fill('[house customize');
  await chat.press('Enter');
  const gump = page.locator('[data-window="house-customization"]:visible');
  await gump.waitFor();
  const site = 720 + (await gump.boundingBox()).width / 2;
  await page.mouse.move(site, 395);
  await frame('home-design');
  const state = () =>
    page.evaluate(async () => {
      const { houseCustomization: e } = await import('/src/managers/house-customization-manager.js');
      return [e.state, e.brush, e.currentFloor, e.previewX, e.previewY, e.draftTiles.length];
    });
  const control = (key) =>
    page.evaluate((key) => {
      const g = window.__uo.gc.scene._ui.gumps.find((g) => g.type === 'house-customization');
      const el = key === 'piece' ? g._pieceTiles.find((t) => t.visible) : g._controls.get(key);
      if (!el) throw Error('Missing ' + key);
      const b = el.node.getBounds();
      return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    }, key);
  const click = async (key) => {
    const { x, y } = await control(key);
    await page.mouse.click(x, y);
    await page.waitForTimeout(380);
    console.log(key, await state());
  };
  await click('piece');
  await page.mouse.move(site, 395);
  await page.waitForTimeout(380);
  const initial = await state();
  console.log('Before', initial);
  assert.ok(initial[1] > 0 && initial[3] && initial[4]);
  await page.mouse.click(site, 395);
  await page.waitForTimeout(610);
  console.log('Placed', await state());
  assert.ok((await state())[5] > initial[5]);
  await frame('home-wall');
  await click('floor-2');
  assert.equal((await state())[2], 2);
  await frame('home-floor');
  await click('floor-1');
  await click('eraser');
  await page.mouse.click(site, 395);
  await page.waitForTimeout(610);
  assert.equal((await state())[5], initial[5]);
  console.log('3D edit, floor switch and erasure OK');
}
