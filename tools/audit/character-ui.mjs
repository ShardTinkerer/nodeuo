import assert from 'node:assert/strict';

// Browser scenarios shared with paperdoll-chrome.mjs --check-character.
// Use real renderer pixels and real UIManager mouse/keyboard dispatch.
export async function checkCharacter(page, profile, capture, { paperdollOnly = false } = {}) {
  const drain = () => page.evaluate(() => globalThis.chromeAudit.signals.splice(0));
  const result = {};
  await page.evaluate(async () => {
    const { ui, player, samples, bus } = globalThis.chromeAudit;
    const { PaperdollGump } = await import('/src/ui/gumps/paperdoll-gump.js');
    const { SkillGumpAdvanced } = await import('/src/ui/gumps/skill-gump-advanced.js');
    const { uiManagerInstance } = await import('/src/ui/ui-manager-singleton.js');
    uiManagerInstance.set(ui);
    for (const window of [...ui.gumps]) ui.removeGump(window);
    player.name = 'Alden Marek';
    const doll = ui.addGump(new PaperdollGump(player.serial, { renderer: globalThis.__uo.gc.app.renderer }));
    doll.setPosition(20, 20);
    samples.set('paperdoll-live', doll);
    globalThis.chromeAudit.openSkills = () => {
      const panel = ui.addGump(new SkillGumpAdvanced());
      samples.set('skills-advanced', panel);
      bus.emit('skills:list', { skills: Array.from({ length: 58 }, (_, id) => ({
        id, base: (id * 331) % 1001, value: (id * 331) % 1001, lock: id % 3, cap: id % 4 ? 1000 : 1200,
      })) });
      return panel;
    };
  });
  const point = (key, part) => page.evaluate(({ key, part }) => {
    const g = globalThis.chromeAudit.samples.get(key);
    const ctrl = part === 'gear' ? g._gear.toggle : part === 'gearRow' ? g._gear.entries.get(1)
      : part === 'bag' ? g._gear.bag : typeof part === 'number' ? g._gear.sockets.get(part)
      : part === 'pinned' ? g._filters.get('pinned') : part === 'all' ? g._filters.get('all')
      : part === 'row' ? g._rowPool.find(row => row.visible && row.y >= g._scroll.scrollY)
      : g[part];
    if (!ctrl) throw Error('Missing ' + part);
    let x = ctrl.width / 2, y = ctrl.height / 2;
    for (let c = ctrl; c; c = c.parent) {
      x += c.x;
      y += c.y - (c.parent?.scrollY ?? 0);
    }
    const hit = globalThis.chromeAudit.ui.pickAtScreen(x, y);
    if (hit?.control !== ctrl) throw Error('Wrong control for ' + part + ' at ' + [x, y] + ': ' + hit?.control.constructor.name);
    return [x, y];
  }, { key, part });
  {
    const doll = 'paperdoll-live';
    await page.waitForFunction(() => globalThis.chromeAudit.ready('paperdoll-live'));
    const ids = await page.evaluate(() => [...globalThis.chromeAudit.samples.get('paperdoll-live')._gear.sockets.keys()]);
    assert.equal(ids.length, 20);
    for (const id of ids) await point(doll, id);
    const hand = await point(doll, 1);
    const pack = await point(doll, 'bag');
    await drain();
    await page.mouse.click(...pack);
    assert.ok((await drain()).some(([type, value]) => type === 'item:use' && value.serial === 0x41000015));
    await page.mouse.click(...await point(doll, '_virtues'));
    assert.ok((await drain()).some(([type, value]) => type === 'macro:gump' && value.kind === 'virtues'));
    await page.evaluate(async () => {
      const { targetManager } = await import('/src/managers/target-manager.js');
      targetManager.setFromServer({ cursorType: 0, cursorId: 456, flag: 0 });
    });
    await page.mouse.click(...hand);
    const target = (await drain()).find(([type, bytes]) => type === 'net' && bytes[0] === 0x6C);
    assert.deepEqual(target?.[1].slice(7, 11), [0x41, 0, 0, 1]);
    await page.mouse.move(...hand);
    await page.mouse.down();
    await page.mouse.move(...await point(doll, 6), { steps: 6 });
    assert.equal(await page.evaluate(() => globalThis.chromeAudit.samples.get('paperdoll-live')._gear.highlighted), 1);
    await page.mouse.up();
    const equip = (await drain()).find(([type, bytes]) => type === 'net' && bytes[0] === 0x13);
    assert.equal(equip?.[1][5], 1, 'Drop must respect the item layer, even over an empty helmet slot');
    await page.mouse.click(...await point(doll, 'gear'));
    await page.waitForFunction(() => {
      const { entries } = globalThis.chromeAudit.samples.get('paperdoll-live')._gear;
      return entries.size === 5 && [...entries.values()].every(row => row.icon._sprite);
    });
    result.gear = await capture(page, profile, doll, { suffix: '-gear' });
    const row = await point(doll, 'gearRow');
    await drain();
    await page.mouse.dblclick(...row);
    assert.ok((await drain()).some(([type, value]) => type === 'item:use' && value.serial === 0x41000001));
    await page.mouse.move(...row);
    await page.mouse.down();
    await page.mouse.move(...pack, { steps: 6 });
    await page.mouse.up();
    const packets = (await drain()).filter(([k]) => k === 'net').map(([, p]) => p[0]);
    assert.ok(packets.includes(0x07) && packets.includes(0x08), 'Gear did not drag to backpack');
    await page.mouse.click(...await point(doll, 'gear'));
    const switchView = async (classic) => {
      await page.mouse.click(...await point(doll, '_viewToggle'));
      const state = await page.evaluate(() => {
        const { ui, samples } = globalThis.chromeAudit;
        const live = ui.gumps.filter(g => g.type === 'paperdoll');
        samples.set('paperdoll-live', live[0]);
        return [live.length, Boolean(live[0]._gear), localStorage.getItem('uo.paperdollView')];
      });
      assert.deepEqual(state, [1, !classic, classic ? 'classic' : 'equipment']);
      await page.waitForFunction(() => globalThis.chromeAudit.ready('paperdoll-live'));
    };
    await switchView(true);
    result.compatibility = await capture(page, profile, doll, { suffix: '-native' });
    await switchView(false);
    result.slots = ids;
    result.narrowDoll = await page.evaluate(() => {
      const { samples, bus, ui } = globalThis.chromeAudit;
      const g = samples.get('paperdoll-live');
      bus.emit('ui:viewport-resized', { width: 360, height: 440 });
      const slot = g._gear.sockets.get(6);
      const hit = ui.pickAtScreen(g.x + (slot.x + 10) * g.contentScale, g.y + (slot.y + 10) * g.contentScale);
      return { w: g.x + g.width * g.contentScale, h: g.y + g.height * g.contentScale, hit: hit?.control === slot };
    });
    assert.ok(result.narrowDoll.w <= 360 && result.narrowDoll.h <= 440 && result.narrowDoll.hit);
  }

  if (paperdollOnly) return result;
  await page.evaluate(() => {
    const { ui, samples } = globalThis.chromeAudit;
    ui.removeGump(samples.get('paperdoll-live'));
    globalThis.chromeAudit.openSkills().setPosition(360, 20);
  });
  const layout = await page.evaluate(async () => {
    const { ui, player, samples, bus } = globalThis.chromeAudit;
    const { ContainerGump } = await import('/src/ui/gumps/container-gump.js');
    const { profile } = await import('/src/managers/profile-manager.js');
    const serial = player.equipment.get(21).serial;
    profile.set('ui.containerScale', 1.5);
    const bag = ui.addGump(new ContainerGump(serial));
    bag.setPosition(860, 35);
    samples.set('pack-live', bag);
    const items = Array.from({ length: 60 }, (_, i) => ({
      serial: 0x41100000 + i, itemId: 0x0eed, amount: i + 1, gridX: 20, gridY: 20,
    }));
    let reflows = 0;
    const original = bag._reflowGrid.bind(bag);
    bag._reflowGrid = () => { reflows++; original(); };
    globalThis.chromeAudit.packCheck = {
      push() { bus.emit('container:contents', { containerSerial: serial, items }); },
      reflows: () => reflows,
    };
    const button = bag._layoutButton;
    return button && [bag.x + (button.x + 34) * bag.contentScale, bag.y + (button.y + 11) * bag.contentScale];
  });
  if (profile === 'originals') {
    assert.ok(layout);
    await page.mouse.click(...layout);
    const grid = await page.evaluate(() => {
      const { packCheck, samples, ui, bus } = globalThis.chromeAudit;
      const bag = samples.get('pack-live');
      const before = packCheck.reflows();
      packCheck.push();
      const delta = packCheck.reflows() - before;
      const row = bag._byItem.get(0x41100000 + bag._gridCols - 1);
      const pick = ui.pickAtScreen(bag.x + (row.x + 15) * 1.5, bag.y + (row.y + 15) * 1.5);
      const correct = pick?.control === row;
      bus.emit('container:item-update', { serial: 0x41100000, parent: 0x4000abbb });
      return [bag._gridMode, correct, delta, bag._byItem.size, new Set(bag._gridSlotBySerial.values()).size];
    });
    assert.deepEqual(grid, [true, true, 1, 59, 59]);
    await page.waitForFunction(() => [...globalThis.chromeAudit.samples.get('pack-live')._byItem.values()]
      .every(row => row.tile._sprite));
    result.grid = await capture(page, profile, 'pack-live');
    await page.mouse.click(...layout);
    assert.ok(await page.evaluate(() => {
      const bag = globalThis.chromeAudit.samples.get('pack-live');
      return !bag._gridMode && [...bag._byItem.values()].every(row => row.visible && row.gridX === 20 && row.gridY === 20);
    }));
  } else assert.equal(layout, undefined);
  await page.evaluate(() => {
    const { ui, samples } = globalThis.chromeAudit;
    ui.removeGump(samples.get('pack-live'));
  });

  const key = 'skills-advanced';
  const click = async part => page.mouse.click(...await point(key, part));
  result.skills = await capture(page, profile, key);
  await click('_sortChip');
  await click('_viewChip');
  await click('_search');
  await page.keyboard.type('evaluating');
  const first = await point(key, 'row');
  await drain();
  await page.keyboard.press('Enter');
  const commands = (await drain()).filter(([k,p]) => k === 'net' && p[0] === 0x12);
  assert.equal(commands.length, 1);
  assert.equal(String.fromCharCode(...commands[0][1].slice(4)).replace(/\0$/, ''), '16 0');
  await page.mouse.click(...first, { button: 'right' });
  assert.deepEqual((await drain()).filter(([k,p]) => k === 'net' && p[0] === 0x3a),
    [['net', [0x3a, 0, 6, 0, 16, 2]]]);
  assert.equal(await page.evaluate(() =>
    globalThis.chromeAudit.samples.get('skills-advanced')._rowPool.find(row => row.visible)?.skill.lock), 2);
  assert.ok(await page.evaluate(() => globalThis.chromeAudit.ui.gumps.includes(globalThis.chromeAudit.samples.get('skills-advanced'))));
  await page.mouse.click(385, first[1]);
  await click('pinned');
  await page.evaluate(() => {
    const panel = globalThis.chromeAudit.samples.get('skills-advanced');
    panel._search.setValue('');
    globalThis.chromeAudit.bus.emit('skills:update', { skill: { id: 16, value: 292, base: 292, lock: 0 } });
  });
  await page.waitForFunction(() => globalThis.chromeAudit.samples.get('skills-advanced')._detail._cachedText.includes('Raising'));
  assert.deepEqual(await page.evaluate(() => globalThis.chromeAudit.samples.get('skills-advanced').list.rows.map(r => r.id)), [16]);
  await click('all');
  await page.evaluate(() => globalThis.chromeAudit.samples.get('skills-advanced')._scroll.scrollTo(9999));
  await click('_search');
  await page.keyboard.type('hiding');
  await point(key, 'row');
  await page.setViewportSize({ width: 360, height: 440 });
  const narrow = await page.evaluate(() => {
    const { ui, samples } = globalThis.chromeAudit;
    ui.removeGump(samples.get('skills-advanced'));
    const g = globalThis.chromeAudit.openSkills();
    return { right: g.x + g.width, bottom: g.y + g.height, pin: g.list.pins.has(16) };
  });
  assert.ok(narrow.right <= 360 && narrow.bottom <= 440 && narrow.pin, JSON.stringify(narrow));
  await page.waitForFunction(() => globalThis.chromeAudit.samples.get('skills-advanced').list.rows.length === 58);
  result.narrow = await capture(page, profile, key, { suffix: '-narrow' });
  return result;
}
