import assert from 'node:assert/strict';

// Run with node tools/audit/diorama-browser.mjs --windows [--originals].
// The disposable shard owns inventory, prices and transactions throughout.
export async function checkWindows({ page, visit, face, frame, close, originals }) {
  const shot = (file) => frame('windows-' + (originals ? 'originals-' : 'classic-') + file);
  const key = (name) => page.keyboard.press(name);
  const view = page.locator('.uo-diorama');
  const zone = (type) => page.locator(`.d-window-hit[data-window="${type}"]:visible`);
  const wait = (type) => zone(type).waitFor();
  const dismiss = async (type) => {
    await key('Escape');
    await zone(type).waitFor({ state: 'hidden' });
    assert.equal(await view.count(), 1);
  };
  const point = async (type, x, y) => {
    const box = await zone(type).boundingBox();
    assert.ok(box, 'Missing ' + type);
    const scale = await page.evaluate((type) => {
      const { _ui } = window.__uo.gc.scene;
      return _ui.scale * (_ui.gumps.find((g) => g.type === type).contentScale || 1);
    }, type);
    return [box.x + x * scale, box.y + y * scale];
  };
  const click = async (type, x, y) => page.mouse.click(...(await point(type, x, y)));
  const drag = async (from, to) => {
    await page.mouse.move(...from);
    await page.mouse.down();
    await page.mouse.move(...to, { steps: 6 });
    await page.mouse.up();
  };
  const amount = async (itemId) =>
    page.evaluate((itemId) => {
      const { player, items } = window.__uo.world;
      const pack = player.equipment.get(21).serial;
      let total = 0;
      for (const item of items.values())
        if (item.parent === pack && item.itemId === itemId) total += item.amount || 1;
      return total;
    }, itemId);

  await visit('market', '[fps');
  page.setDefaultTimeout(11000);
  await face(0);
  await key('p');
  await wait('paperdoll');
  await click('paperdoll', 347, 27);
  const portrait = () =>
    page.evaluate(() => {
      const g = window.__uo.gc.scene._ui.gumps.find((g) => g.type === 'paperdoll');
      const p = g?._portrait;
      return p && !p.frame ? p.angle : null;
    });
  await page.waitForFunction(() =>
    window.__uo.gc.scene._ui.gumps.some((g) => g._portrait?.model && !g._portrait.frame),
  );
  const front = await portrait();
  await shot('outfit');
  await drag(await point('paperdoll', 166, 179), await point('paperdoll', 249, 179));
  await shot('turn');
  assert.ok(Math.abs((await portrait()) - front) > 1, 'Expected a different angle');
  await click('paperdoll', 347, 27);
  assert.equal(await portrait(), null);
  await dismiss('paperdoll');

  await key('z');
  await wait('actionbar');
  await click('actionbar', 512, 14);
  const barState = (slot = 0) =>
    page.evaluate((index) => {
      const bar = window.__uo.gc.scene._ui.gumps.find((g) => g.type === 'actionbar');
      return { name: bar._pageLabel._cachedText, action: bar._slots[index].action };
    }, slot);
  assert.equal((await barState()).name, 'Set 2 / 5');
  await key('b');
  await wait('container');
  const width = await page.evaluate(
    () => window.__uo.gc.scene._ui.gumps.find((g) => g.type === 'container').width,
  );
  await click('container', width - 29, 15);
  await page.waitForFunction(() => window.__uo.gc.scene._ui.gumps.some((g) => g._listPanel?._rows.length));
  const first = await page.evaluate(
    () => window.__uo.gc.scene._ui.gumps.find((g) => g._listPanel)._listPanel._rows[0].item.serial,
  );
  await page.keyboard.down('Alt');
  try {
    await drag(await point('container', 62, 97), await point('actionbar', 32, 49));
  } finally {
    await page.keyboard.up('Alt');
  }
  const { action } = await barState();
  assert.equal(action?.type, 'item');
  assert.equal(action.id, first);
  await shot('inventory');
  await click('container', 61, 58);
  await page.keyboard.type('zznoitem');
  assert.equal(
    await page.evaluate(
      () => window.__uo.gc.scene._ui.gumps.find((g) => g._listPanel)._listPanel.items.length,
    ),
    0,
  );
  await click('container', 260, 25);
  await page.waitForFunction(() =>
    window.__uo.gc.scene._ui.gumps.some((g) => g.type === 'container' && !g._listPanel),
  );
  await dismiss('container');
  await key('Tab');
  await page.locator('.d-kit [data-window="macros"]').click();
  await wait('macros');
  await drag(await point('macros', 76, 59), await point('actionbar', 84, 49));
  assert.equal((await barState(1)).action?.type, 'macro');
  await dismiss('macros');
  await key('2');
  await wait('paperdoll');
  await dismiss('paperdoll');
  await key('k');
  await wait('skills-advanced');
  await page.waitForFunction(() =>
    window.__uo.gc.scene._ui.gumps
      .find((g) => g.type === 'skills-advanced')
      ?._rowPool.some((r) => r.skill?.usable),
  );
  const skill = await page.evaluate(() => {
    const g = window.__uo.gc.scene._ui.gumps.find((g) => g.type === 'skills-advanced');
    const row = g._rowPool.find((r) => r.skill.usable);
    return { id: row.skill.id + 1, y: g._scroll.y + row.y - g._scroll.scrollY + row.height / 2 };
  });
  await drag(await point('skills-advanced', 115, skill.y), await point('actionbar', 136, 49));
  const assigned = (await barState(2)).action;
  assert.equal(assigned?.type, 'skill');
  assert.equal(assigned.id, skill.id);
  await shot('skills');
  await dismiss('skills-advanced');
  await dismiss('actionbar');
  await key('z');
  await wait('actionbar');
  assert.deepEqual((await barState()).action, action);
  await key('z');
  await zone('actionbar').waitFor({ state: 'hidden' });

  // The reticle starts on the provisioner one square north of this gate.
  const vendor = await page.evaluate(() => {
    const { player, mobiles } = window.__uo.world;
    return [...mobiles.values()].find((m) => m.x === player.x && m.y === player.y - 1)?.serial;
  });
  assert.ok(vendor, 'Provisioner missing');
  const shop = async (sell) => {
    await page.mouse.click(720, 470, { button: 'right' });
    await wait('popup-menu');
    const { row, serial } = await page.evaluate(
      (id) => {
        const menu = window.__uo.gc.scene._ui.gumps.find((g) => g.type === 'popup-menu');
        const row = menu._rows[menu.entries.findIndex((e) => e.responseId === id)];
        return { row: row && row.y + row.height / 2, serial: menu.serial };
      },
      sell ? 11 : 10,
    );
    assert.equal(serial, vendor);
    assert.ok(row, 'Missing merchant choice');
    await click('popup-menu', 44, row);
    await wait(sell ? 'sell-shop' : 'buy-shop');
  };
  await shop(false);
  const id = await page.evaluate(() => {
    const stock = window.__uo.gc.scene._ui.gumps.find((g) => g.type === 'buy-shop')._stockRows;
    return stock[0].line.itemId;
  });
  const before = await amount(id);
  await click('buy-shop', 122, 114);
  await shot('buy');
  await click('buy-shop', 365, 248);
  const waitChange = async (target) =>
    page.waitForFunction(
      ({ id, target }) => {
        const { player, items } = window.__uo.world;
        const pack = player.equipment.get(21).serial;
        let count = 0;
        for (const item of items.values())
          if (item.parent === pack && item.itemId === id) count += item.amount || 1;
        return count === target;
      },
      { id, target },
    );
  await waitChange(before + 1);
  if (await zone('buy-shop').count()) await dismiss('buy-shop');
  await shop(true);
  const label = await page.evaluate((id) => {
    const stock = window.__uo.gc.scene._ui.gumps.find((g) => g.type === 'sell-shop').items;
    const product = stock.find((t) => t.itemId === id);
    return product?.description || product?.name;
  }, id);
  assert.ok(label, 'Merchant did not offer to buy back the item');
  await click('sell-shop', 97, 13);
  await page.keyboard.type(label);
  await click('sell-shop', 122, 114);
  await shot('sell');
  const previous = await amount(0xeed);
  await click('sell-shop', 365, 248);
  await waitChange(before);
  assert.ok((await amount(0xeed)) > previous, 'No payment received');
  if (await zone('sell-shop').count()) await dismiss('sell-shop');

  for (let i = 0; i < 30; i++) {
    await shop(false);
    await dismiss('buy-shop');
    assert.equal(
      await page.locator('.d-window-hit,.d-window-host').count(),
      0,
      'Window leak at cycle ' + (i + 1),
    );
  }
  assert.equal(
    await page.evaluate(
      () =>
        window.__uo.gc.scene._ui
          .recentlyClosedGumps()
          .filter((g) => g.type === 'buy-shop' || g.type === 'sell-shop').length,
    ),
    0,
    'Saved an expired trade',
  );
  await view.locator('[data-chat]').click();
  const chat = view.locator('.uo-chat-input');
  await chat.fill('[gmland');
  await chat.press('Enter');
  await page.waitForFunction(() => window.__uo.gc.scene._ui.gumps.some((g) => g.isServerLayout));
  await shot('gump');
  await click('generic', 37, 143);
  await page.waitForFunction(() =>
    window.__uo.gc.scene._ui.gumps.some((g) => g.isServerLayout && g.children.some((c) => c.entryId != null)),
  );
  await wait('generic');
  await click('generic', 222, 143);
  await page.keyboard.type('dragon');
  const search = await page.evaluate(() => {
    const ui = window.__uo.gc.scene._ui;
    return { text: ui.focused?.value, id: ui.gumps.find((g) => g.isServerLayout).localSerial };
  });
  assert.equal(search.text, 'dragon');
  await key('Tab');
  assert.equal(await page.evaluate(() => window.__uo.gc.scene._ui.focused?.buttonId), 60);
  assert.equal(await page.locator('.d-kit:visible').count(), 0, 'Tab leaked to the camera');
  await key('Enter');
  await page.waitForFunction(
    (id) =>
      window.__uo.gc.scene._ui.gumps.some(
        (g) => g.isServerLayout && g.localSerial !== id && g.children.some((c) => c.value === 'dragon'),
      ),
    search.id,
  );
  await shot('search');
  await key('Escape');
  await page.locator('.d-window-hit').waitFor({ state: 'detached' });
  await close();
  assert.equal(await page.locator('.d-window-layer,.d-window-host').count(), 0);
  console.log(
    'Equipped portrait, quickbar drag and paging, bag list, purchase, sale, 30 shop cycles and server search passed.',
  );
}
