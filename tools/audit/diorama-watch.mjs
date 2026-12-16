import assert from 'node:assert/strict';
import path from 'node:path';

// F8, real reticle rays, gump clicks, ordinary movement. No injected
// rewards, waypoint teleports, mobility modifiers or direct quest APIs.
export async function watch({ page, visit, face, frame, originals, lab, witness, out }) {
  const view = page.locator('.uo-diorama');
  const zone = page.locator('.d-window-hit:visible').first();
  const press = (key) => page.keyboard.press(key);
  const shot = (name) => frame('watch-' + (originals ? 'originals-' : 'classic-') + name);
  const point = () =>
    page.evaluate(() => {
      const { x, y, z } = window.__uo.world.player;
      return { x, y, z };
    });
  async function move(key, axis, n) {
    const before = await point();
    const sign = Math.sign(n - before[axis]);
    if (!sign) return;
    await page.keyboard.down('Shift');
    await page.keyboard.down(key);
    try {
      await page.waitForFunction(
        ([axis, n, sign]) => (window.__uo.world.player[axis] - n) * sign >= 0,
        [axis, n, sign],
        { timeout: 12000 },
      );
    } finally {
      await page.keyboard.up(key);
      await page.keyboard.up('Shift');
      await page.waitForTimeout(540);
      const after = await point();
      console.log(key, after);
      assert.equal(after[axis], n);
    }
  }
  async function use(file) {
    await press('u');
    await zone.waitFor();
    await shot(file);
    const rect = await zone.boundingBox();
    assert.ok(rect.width >= 400 && rect.height >= 240);
    await page.mouse.click(rect.x + (39 * rect.width) / 510, rect.y + (276 * rect.height) / 324);
    await zone.waitFor({ state: 'hidden' });
    assert.equal(await view.count(), 1);
  }
  const inBag = (id) =>
    page.waitForFunction((id) => {
      const { world } = window.__uo;
      const bag = world.player.equipment.get(21)?.serial;
      return [...world.items.values()].some((t) => t.itemId === id && t.parent === bag);
    }, id);
  await visit('gate', null);
  const chat = page.locator('.uo-chat-input');
  await chat.fill('[gmland britain');
  await chat.press('Enter');
  await page.waitForFunction(() => window.__uo.world.player.x === 1418);
  const serial = await page.evaluate(() => window.__uo.world.player.serial);
  await lab.request('role', { serial, role: 'Player' });
  const lamp = (itemId) =>
    witness.waitForFunction((id) => {
      const { world } = window.__uo;
      return [...world.items.values()].find((i) => i.x === 1417 && i.y === 1624 && i.itemId === id)?.serial;
    }, itemId);
  let dark;
  if (witness) {
    const speech = witness.locator('.uo-chat-input');
    await speech.fill('[go 1420 1626 20');
    await speech.press('Enter');
    dark = await (await lamp(0xb21)).jsonValue();
    const observer = await witness.evaluate(() => window.__uo.world.player.serial);
    assert.notEqual(observer, serial);
    await lab.request('role', { serial: observer, role: 'Player' });
    await page.bringToFront();
  }
  await page.waitForTimeout(1350);
  await press('F8');
  page.setDefaultTimeout(10500);
  await page.locator('.uo-diorama[data-mode=eyes][data-ready=true]').waitFor();
  await face(315, 57);
  await page.waitForTimeout(450);
  await use('elian');
  await press('b');
  await page.locator('[data-window="container"]:visible').waitFor();
  await inBag(0xeed);
  await press('Escape');
  const trader = await page.evaluate(() => {
    const { mobiles, player } = window.__uo.world;
    const m = [...mobiles.values()].find((m) => m.name?.startsWith('Ida'));
    if (!m) return null;
    return {
      serial: m.serial,
      yaw: (360 + (Math.atan2(m.x - player.x, player.y - m.y) * 180) / Math.PI) % 360,
    };
  });
  assert.ok(trader, 'Missing the provisioner on the bridge');
  await face(trader.yaw);
  await page.locator('[data-aim="' + trader.serial + '"]').waitFor();
  await page.mouse.click(720, 470, { button: 'right' });
  const popup = page.locator('[data-window="popup-menu"]:visible');
  await popup.waitFor();
  const row = await page.evaluate(() => {
    const menu = window.__uo.gc.scene._ui.gumps.find((g) => g.type === 'popup-menu');
    const buy = menu._rows[menu.entries.findIndex((e) => e.responseId === 10)];
    return {
      y: buy.y + buy.height / 2,
      scale: window.__uo.gc.scene._ui.scale * (menu.contentScale || 1),
      serial: menu.serial,
    };
  });
  assert.equal(row.serial, trader.serial);
  await shot('ida');
  const menu = await popup.boundingBox();
  console.log('Vendor', row, menu);
  await page.mouse.click(menu.x + 44 * row.scale, menu.y + row.y * row.scale);
  const shop = page.locator('[data-window="buy-shop"]:visible');
  await shop.waitFor();
  const stock = await shop.boundingBox();
  const money = () =>
    page.evaluate(() => {
      const { items, player } = window.__uo.world;
      return [...items.values()]
        .filter((i) => i.parent === player.equipment.get(21).serial && i.itemId === 0xeed)
        .reduce((n, i) => n + i.amount, 0);
    });
  const before = await money();
  const item = await page.evaluate(() => {
    const ui = window.__uo.gc.scene._ui;
    const g = ui.gumps.find((g) => g.type === 'buy-shop');
    const row = g._stockRows.slice(0, 4).find((r) => r.line.price > 0 && r.line.price <= 30);
    return { price: row.line.price, id: row.line.itemId, dy: row.y, scale: ui.scale * (g.contentScale || 1) };
  });
  await page.mouse.click(stock.x + 122 * item.scale, stock.y + (114 + item.dy) * item.scale);
  await shot('supplies');
  await page.mouse.click(stock.x + 365 * item.scale, stock.y + 248 * item.scale);
  await inBag(item.id);
  await page.waitForTimeout(300);
  if (await shop.count()) await press('Escape');
  const paid = before - (await money());
  console.log('Player payment', paid, 'listed', item.price);
  assert.equal(paid, item.price);
  await face(270, -57);
  await move('w', 'x', 1405);
  await press('t');
  await shot('bridge');
  await move('w', 'x', 1392);
  await move('d', 'y', 1619);
  await move('w', 'x', 1386);
  await move('a', 'y', 1620);
  await press('t');
  await face(180, 202);
  await page.waitForTimeout(450);
  await shot('crypt');
  await use('lens');
  await inBag(0xe2d);
  await face(90, -202);
  await move('a', 'y', 1619);
  await move('w', 'x', 1392);
  await move('d', 'y', 1626);
  await move('w', 'x', 1418);
  await face(315, 57);
  await page.waitForTimeout(450);
  await use('return');
  await inBag(0xa22);
  await page.waitForFunction(() =>
    [...window.__uo.world.items.values()].some((t) => t.itemId === 0xb20 && t.x === 1417 && t.y === 1624),
  );
  await face(333, -98);
  await shot('light');
  if (witness) {
    assert.equal(await (await lamp(0xb20)).jsonValue(), dark);
    assert.equal(await witness.locator('.uo-diorama').count(), 0);
    await witness.bringToFront();
    await witness.waitForTimeout(500);
    await witness.screenshot({
      path: path.join(out, originals ? 'watch-originals-witness.png' : 'watch-classic-witness.png'),
    });
    console.log('The 2D observer received the same lamp serial, now lit.');
    await page.bringToFront();
  }
  await press('F8');
  await view.waitFor({ state: 'detached' });
  console.log('Britain watch completed via the northern entrance.');
}
