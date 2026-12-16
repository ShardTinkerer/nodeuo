import assert from 'node:assert/strict';

// Use the lab's death and resurrection controls to exercise the real packet
// sequence. Reopen the camera after moving as a ghost, away from the corpse.
export async function recovery({ page, visit, face, frame, originals, lab }) {
  await visit('gate', '[fps');
  await face(90, 34);
  const { serial, x, y } = await page.evaluate(() => {
    const { serial, x, y } = window.__uo.world.player;
    return { serial, x, y };
  });
  await lab.request('role', { serial, role: 'Player' });
  const marker = page.locator('.d-return:visible');
  const shot = (name) => frame('recovery-' + (originals ? 'originals-' : 'classic-') + name);
  await lab.request('die', { serial });
  await marker.waitFor({ timeout: 9000 });
  await page.waitForTimeout(1400);
  assert.match(await marker.textContent(), /Seek a healer/);
  await shot('ghost');
  await page.keyboard.down('w');
  try {
    await page.waitForFunction((x) => window.__uo.world.player.x >= x + 3, x, { timeout: 7500 });
  } finally {
    await page.keyboard.up('w');
  }
  await page.waitForTimeout(700);
  await page.keyboard.press('F8');
  await page.locator('.uo-diorama').waitFor({ state: 'detached' });
  await page.keyboard.press('F8');
  await page.locator('.uo-diorama[data-ready=true]').waitFor();
  await marker.waitFor();
  assert.ok((await marker.textContent()).includes(x + ', ' + y));
  await lab.request('resurrect', { serial });
  await marker.getByRole('button').waitFor({ timeout: 9500 });
  assert.ok((await marker.textContent()).includes(x + ', ' + y));
  await face(270, 98);
  await shot('return');
  await marker.getByRole('button').click();
  await marker.waitFor({ state: 'hidden' });
  assert.equal(await page.evaluate(() => window.__uo.world.playerGhost), false);
  console.log('Ghost movement, view switch, resurrection and return point OK.');
}

// Only scene changes and the clock use the laboratory. All window responses
// go through pointer input and real UO packets on the disposable shard.
export async function expedition({ page, visit, setClimate, face, frame, originals }) {
  page.setDefaultTimeout(10500);
  const name = originals ? 'originals' : 'classic';
  const shot = (file) => frame('adventure-' + name + '-' + file);
  const press = (key) => page.keyboard.press(key);
  const view = page.locator('.uo-diorama');
  const zones = page.locator('.d-window-hit:visible');
  const ready = async () => page.locator('.uo-diorama[data-ready=true]').waitFor();
  const command = async (text) => {
    await view.locator('[data-chat]').click();
    const chat = view.locator('.uo-chat-input');
    await chat.fill('[gmland ' + text);
    await chat.press('Enter');
  };
  const button = async (file) => {
    const zone = zones.first();
    await zone.waitFor();
    await ready();
    await shot(file);
    const rect = await zone.boundingBox();
    assert.ok(rect.width >= 400 && rect.height >= 240, JSON.stringify(rect));
    await page.mouse.click(rect.x + (39 * rect.width) / 510, rect.y + (276 * rect.height) / 324);
    await zone.waitFor({ state: 'hidden' });
    assert.equal(await view.count(), 1);
  };
  const packContains = async (id) =>
    page.waitForFunction((itemId) => {
      const { world } = window.__uo;
      const bag = world.player.equipment.get(21)?.serial;
      return bag && [...world.items.values()].some((t) => t.parent === bag && t.itemId === itemId);
    }, id);
  await visit('lamps', null);
  await press('F8');
  await ready();
  await setClimate('Sunset');
  await face(260, 12);
  await press('t');
  await page.locator('[data-shoulder=true]').waitFor();
  await shot('shoulder');
  await press('Tab');
  await page.locator('.d-kit:visible').waitFor();
  await shot('kit');
  await press('Escape');
  await press('b');
  await zones.first().waitFor();
  await shot('pack');
  await press('Escape');
  await zones.first().waitFor({ state: 'hidden' });
  await press('p');
  await zones.first().waitFor();
  await shot('paperdoll');
  await press('Escape');
  await zones.first().waitFor({ state: 'hidden' });
  await press('t');
  await command('lantern');
  await button('quest');
  await command('crypt');
  await page.locator('[data-origin="1,5738,1173"],[data-origin="0,5738,1173"]').waitFor();
  await ready();
  await face(0, 170);
  await command('lantern');
  await button('ember');
  await packContains(0x1f19);
  await setClimate('Night');
  await command('lantern');
  await button('home');
  await packContains(0xa22);
  await page.waitForFunction(() =>
    [...window.__uo.world.items.values()].some(
      (item) => item.x === 5779 && item.y === 1174 && item.itemId === 0xb20,
    ),
  );
  await face(252, -162);
  await shot('light');
  await press('b');
  await zones.first().waitFor();
  await shot('reward');
  await press('Escape');
  console.log('Live counters', await page.evaluate(() => window.__uo.gc.scene.viewOverlay.diagnostics()));
  await press('F8');
  await view.waitFor({ state: 'detached' });
  assert.equal(await page.locator('.d-window-layer,.d-window-host').count(), 0);
  console.log('The Unlit Lantern completed in 3D.');
}
