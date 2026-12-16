import assert from 'node:assert/strict';

// Only the disposable lab creates the items. Rendering and picking have no
// fixture shortcuts, all state comes back in normal world-item packets.
export async function field({ page, visit, face, frame, originals, lab, setClimate }) {
  await visit('arena', '[fps');
  const prefix = originals ? 'originals-' : 'classic-';
  const press = (key) => page.keyboard.press(key);
  const chat = async (text) =>
    page.evaluate(async (text) => {
      const { buildUnicodeSpeech } = await import('/src/net/outgoing.js');
      window.__uo.net.send(buildUnicodeSpeech(text));
    }, text);
  const xy = await page.evaluate(() => {
    const { x, y, z, serial } = window.__uo.world.player;
    return { x, y, z, serial };
  });
  const teleport = async (dx, dy) => {
    const x = xy.x + dx,
      y = xy.y + dy;
    await chat('[go ' + x + ' ' + y + ' ' + xy.z);
    await page.waitForFunction(
      ([x, y]) => window.__uo.world.player.x === x && window.__uo.world.player.y === y,
      [x, y],
    );
  };
  const expected = [];
  for (const [x, y, items] of [
    [0, 0, [0xeed, 0xeed, 0xf0c, 0xf26]],
    [0, -1, [0xe75, 0xf88]],
    [0, 1, [0xf86, 0xefa]],
  ]) {
    await teleport(x, y);
    for (const id of items) {
      await chat('[add 0x' + id.toString(16));
      const serial = await page.waitForFunction(
        ([id, x, y, prior]) => {
          const item = [...window.__uo.world.items.values()].find(
            (i) => !i.parent && i.x === x && i.y === y && i.itemId === id && !prior.includes(i.serial),
          );
          return item?.serial;
        },
        [id, xy.x + x, xy.y + y, expected],
        { timeout: 8000 },
      );
      expected.push(await serial.jsonValue());
    }
  }
  await teleport(-2, 0);
  await setClimate('Day');
  await page.waitForTimeout(900);
  await face(90, 165);
  await page.waitForTimeout(350);
  await frame(prefix + 'drops');
  await press('o');
  await page.waitForTimeout(1500);
  const labels = page.locator('.d-scatter span:visible');
  const ids = await labels.evaluateAll((all) => all.map((el) => Number(el.dataset.serial)));
  console.log('Expected', expected, 'visible', ids, await labels.allTextContents());
  await frame(prefix + 'find');
  for (const id of expected) assert.ok(ids.includes(id), 'Missing live drop ' + id);
  const spot = await page.locator('.d-scatter span[data-serial="' + expected[0] + '"]').evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + parseFloat(el.style.getPropertyValue('--leader')) + 13 };
  });
  await press('o');
  assert.equal(await labels.count(), 0);
  // The shard can merge the coin into an existing stack on drop. Read
  // the backpack before lifting and compare quantities after reopening it.
  const bag = page.locator('.d-window-hit[data-window="container"]:visible');
  await press('b');
  await bag.waitFor({ timeout: 5000 });
  const inventory = () =>
    page.evaluate(() => {
      const { world } = window.__uo;
      const gold = [...world.childrenOf(world.player.equipment.get(21).serial)].filter(
        (i) => i.itemId === 0xeed,
      );
      return gold.reduce((n, item) => n + (item.amount || 1), 0);
    });
  const initial = await inventory();
  await press('Escape');
  await bag.waitFor({ state: 'hidden' });
  await page.keyboard.down('Shift');
  await page.mouse.click(spot.x, spot.y);
  await page.keyboard.up('Shift');
  await page.waitForTimeout(380);
  const held = await page.evaluate(
    async () => (await import('/src/managers/drag-drop.js')).dragDrop.held?.serial,
  );
  assert.equal(held, expected[0], 'Picking one coin in the pile must keep the actual serial');
  await press('Escape');
  await page.waitForTimeout(600);
  await press('b');
  await bag.waitFor({ timeout: 5000 });
  await page.waitForFunction(
    ([initial, id]) => {
      const { world } = window.__uo;
      const pack = world.player.equipment.get(21).serial;
      const gold = [...world.childrenOf(pack)].filter((i) => i.itemId === 0xeed);
      return (
        gold.reduce((n, item) => n + (item.amount || 1), 0) === initial + 1 &&
        (!world.items.has(id) || world.items.get(id).parent === pack)
      );
    },
    [initial, held],
    { timeout: 6000 },
  );
  console.log('Backpack gold', initial, '->', await inventory());
  await press('Escape');
  await bag.waitFor({ state: 'hidden' });
  console.log('Selected exact stack and returned it to the pack.');
  await press('o');
  await labels.first().waitFor({ timeout: 3000 });
  await lab.request('go', { serial: xy.serial, zone: 'gate' });
  await page.waitForFunction((x) => window.__uo.world.player.x !== x, xy.x - 2);
  await page.waitForTimeout(1100);
  assert.equal(await page.locator('.uo-diorama[data-ready=true]').count(), 1);
  const next = await labels.evaluateAll((all) => all.map((el) => Number(el.dataset.serial)));
  assert.ok(next.every((id) => !expected.includes(id)));
  console.log('No stale labels after travel.');
  await press('o');
  async function equipLamp(graphic) {
    await chat('[add 0x' + graphic.toString(16));
    const lantern = await page.waitForFunction(
      (graphic) => {
        const { items, player } = window.__uo.world;
        return [...items.values()].find(
          (i) => i.itemId === graphic && !i.parent && i.x === player.x && i.y === player.y,
        )?.serial;
      },
      graphic,
      { timeout: 5000 },
    );
    const id = await lantern.jsonValue();
    await page.evaluate(async (id) => {
      const { dragDrop } = await import('/src/managers/drag-drop.js');
      const { items, player } = window.__uo.world;
      if (!dragDrop.tryLift(items.get(id))) throw new Error('Cannot lift lantern');
      dragDrop.dropToEquip(player.serial, 2);
    }, id);
    await page.waitForFunction((id) => window.__uo.world.player.equipment.get(2)?.serial === id, id, {
      timeout: 5000,
    });
    await page
      .locator('.d-grips b')
      .filter({ hasText: graphic === 0xa25 ? /lantern · unlit/i : /lantern · lit/i })
      .waitFor({ timeout: 4000 });
  }
  // Sample only the planks ahead, away from the hand, HUD and reticle.
  // This catches a glowing lantern mesh that fails to light the world.
  async function plankLight() {
    const { width, height } = page.viewportSize();
    const shot = await page.screenshot({
      clip: { x: width * 0.43, y: height * 0.71, width: width * 0.14, height: height * 0.08 },
    });
    return page.evaluate(async (data) => {
      const img = new Image();
      img.src = 'data:image/png;base64,' + data;
      await img.decode();
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 1;
      const ctx = canvas.getContext('2d');
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, 1, 1);
      return [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3);
    }, shot.toString('base64'));
  }
  await equipLamp(0xa25);
  await chat('[go 1406 1626 28');
  await page.waitForFunction(() => window.__uo.world.player.x === 1406);
  await page.locator('.uo-diorama[data-origin="1,1406,1626"][data-ready=true]').waitFor({ timeout: 8000 });
  await face(270, -114);
  await setClimate('Night');
  await page.waitForTimeout(1200);
  await frame(prefix + 'lantern-unlit');
  const dark = await plankLight();
  await page.evaluate(async () => {
    const { dragDrop } = await import('/src/managers/drag-drop.js');
    const { player } = window.__uo.world;
    if (!dragDrop.tryLift(player.equipment.get(2))) throw new Error('Cannot remove lantern');
    dragDrop.dropToContainer(player.equipment.get(21).serial, 0xffff, 0xffff);
  });
  await page.waitForFunction(() => !window.__uo.world.player.equipment.has(2), null, { timeout: 5000 });
  await equipLamp(0xa22);
  await page.waitForTimeout(950);
  await frame(prefix + 'lantern');
  const lit = await plankLight();
  console.log('Bridge plank RGB, unlit to lit:', dark, lit);
  assert.ok(lit[0] > dark[0] + 12 && lit[1] > dark[1] + 3);
  await press('t');
  await page.locator('.uo-diorama[data-shoulder=true]').waitFor();
  await frame(prefix + 'lantern-shoulder');
  console.log('Equipped lantern received on the left hand.');
}
