import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';

export async function surveyProps({ page, openCamera, face, close, setClimate, out, originals }) {
  const dir = path.join(out, originals ? 'props-originals' : 'props');
  await mkdir(dir, { recursive: true });
  const view = page.locator('.uo-diorama');
  const shot = async (label) => {
    await page.waitForTimeout(540);
    await page.screenshot({ path: path.join(dir, label + '.png') });
  };
  async function visit(name, x, y, z, yaw, pitch) {
    const chat = page.locator('.uo-chat-input');
    await chat.fill(`[go ${x} ${y} ${z}`);
    await chat.press('Enter');
    await page.waitForFunction(
      ([x, y]) => {
        const { world, gc } = window.__uo;
        return (
          world.player.x === x &&
          world.player.y === y &&
          gc.scene._tiles.visuals?.get(((y >> 3) << 16) | (x >> 3))?.ready
        );
      },
      [x, y],
    );
    await page.waitForTimeout(850);
    await openCamera('[fps');
    await page.locator('.uo-diorama[data-materials]').waitFor();
    assert.equal(Number(await view.getAttribute('data-originals')) > 0, originals);
    await setClimate('Day');
    await face(yaw, pitch);
    await page.mouse.move(4, 4);
    await shot(name);
    const status = await view.locator('output').textContent();
    console.log(name, status);
    assert.ok(!status.includes('Budget reached'));
  }
  // The shard sends the pack itself on login but its contents are lazy.
  // Get the server's baseline before the lift can merge a stack of gold.
  await page.evaluate(() => {
    const { world, gc } = window.__uo;
    gc.scene._sendWorldUse(world.player.equipment.get(21).serial);
  });
  await page.waitForFunction(
    () => {
      const { world, gc } = window.__uo;
      const pack = world.player.equipment.get(21).serial;
      const gump = gc.scene._ui.findGump((g) => g.containerSerial === pack);
      if (!gump || ![...world.childrenOf(pack)].some((i) => i.itemId === 0xeed)) return false;
      gc.scene._ui.removeGump(gump);
      return true;
    },
    undefined,
    { timeout: 7000 },
  );
  await visit('guild', 5706, 1194, 0, 270, 131);
  const target = await page.evaluate(
    () =>
      [...window.__uo.world.items.values()].find((i) => i.x === 5704 && i.y === 1194 && i.itemId === 0xe42)
        ?.serial,
  );
  console.log('Chest', target, 'aim', await view.getAttribute('data-item'));
  assert.ok(target);
  assert.equal(Number(await view.getAttribute('data-item')), target);
  await page.keyboard.press('KeyU');
  const drawer = page.locator('.d-loot');
  await page.waitForTimeout(1100);
  await shot('open');
  console.log('Drawer', await drawer.textContent({ timeout: 3000 }));
  await page.waitForFunction(() => document.querySelectorAll('.d-loot-row').length === 5, undefined, {
    timeout: 4000,
  });
  const gold = () =>
    page.evaluate(() => {
      const w = window.__uo.world,
        pack = w.player?.equipment.get(21);
      return [...w.childrenOf(pack?.serial)]
        .filter((i) => i.itemId === 0xeed)
        .reduce((n, i) => n + i.amount, 0);
    });
  const initialGold = await gold();
  await drawer.getByRole('button', { name: /Take Gold coins/i }).click();
  await page.waitForFunction(() => document.querySelectorAll('.d-loot-row').length === 4, undefined, {
    timeout: 5000,
  });
  await shot('taken');
  const finalGold = await gold();
  console.log('Backpack gold', initialGold, '->', finalGold);
  assert.equal(finalGold, initialGold + 37);
  await page.keyboard.press('Escape');
  assert.equal(await drawer.isVisible(), false);
  await shot('closed');
  await page.keyboard.press('KeyU');
  await drawer.waitFor({ timeout: 4000 });
  await drawer.locator('[data-native]').click();
  const native = page.locator('.d-window-hit[data-window="container"]:visible').first();
  await native.waitFor({ timeout: 4500 });
  assert.ok(await view.isVisible());
  await shot('full-bag');
  await page.keyboard.press('Escape');
  await native.waitFor({ state: 'hidden' });
  await page.keyboard.press('KeyU');
  await drawer.waitFor({ timeout: 4000 });
  await drawer.locator('.d-loot-foot [data-iso]').click();
  await view.waitFor({ state: 'detached' });
  assert.ok(
    await page.evaluate((id) => !!window.__uo.gc.scene._ui.findGump((g) => g.containerSerial === id), target),
  );
  console.log('Open / loot / close / classic handoff OK');
  await page.evaluate((id) => {
    const ui = window.__uo.gc.scene._ui,
      g = ui.findGump((g) => g.containerSerial === id);
    if (g) ui.removeGump(g);
  }, target);
  for (const [name, ...site] of [
    ['smithy', 1508, 1467, 0, 0, 97],
    ['kiln', 1505, 1449, 0, 21, 54],
    ['fountain', 1369, 1657, 30, 5, 14],
    ['gangway', 2690, 2116, 0, 87, 20],
    ['wilds', 119, 1362, -1, 35, 17],
    ['conservatory', 1548, 1440, 0, 175, 69],
  ]) {
    await visit(name, ...site);
    await page.keyboard.press('KeyH');
    await shot(name + '-day');
    await setClimate('Night');
    await shot(name + '-night');
    await page.keyboard.press('KeyH');
    await close();
  }
}
