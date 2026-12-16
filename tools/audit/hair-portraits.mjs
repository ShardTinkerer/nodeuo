// node tools/audit/diorama-browser.mjs --hair-portraits [--originals] [--female] [--refinement]
// Each run creates a fresh character. All appearance changes are acknowledged
// by the disposable GM Land shard before rendering the next set of views.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const refine = process.argv.includes('--refinement');
const female = process.argv.includes('--female');
const hair = female ? 0x2049 : 0x203c;
const beard = female ? 0 : 0x204b;
const chestnut = 1144;
const helm = 0x140a;

export async function styleHair(page) {
  if (female) await page.locator('input[name="cc-sex"][value="1"]').click();
  await page.selectOption('#cc-hair-id', String(hair));
  await page.selectOption('#cc-hair-hue', String(chestnut));
  if (beard) {
    await page.selectOption('#cc-beard-id', String(beard));
    await page.selectOption('#cc-beard-hue', String(chestnut));
  }
}

export async function hairPortraits({ page, visit, face, originals, setClimate, out, openCamera, close }) {
  const pack = originals ? 'originals' : 'classic';
  const dir = path.join(out, refine ? 'refinement/after' : 'hair', pack, female ? 'female' : '');
  await mkdir(dir, { recursive: true });
  const report = { pack, views: [] };
  const errors = [];
  page.on('console', (m) => {
    if (/\[Portrait\]|WebGL: INVALID|\[Wardrobe\]|\[Paperdoll\]/.test(m.text())) errors.push(m.text());
  });

  await visit('gate', null);
  await page.evaluate(async () => {
    const { bus } = await import('/src/core/event-bus.js');
    const { buildUnicodeSpeech } = await import('/src/net/outgoing.js');
    const { targetManager } = await import('/src/managers/target-manager.js');
    window.doll = () => window.__uo.gc.scene._ui.gumps.find((g) => g.type === 'paperdoll');
    window.toggleHero = () => bus.emit('macro:gump', { kind: 'paperdoll' });
    window.command = (s) => window.__uo.net.send(buildUnicodeSpeech(s));
    window.target = targetManager;
    window.command('[go 1444 1698 0');
  });
  await page.waitForFunction(() => {
    const { world, gc } = window.__uo;
    const { x, y } = world.player;
    return (
      world.mapId === 1 &&
      x === 1444 &&
      y === 1698 &&
      gc.scene._tiles.visuals.has(((y >> 3) << 16) | (x >> 3))
    );
  });

  // Keep the starter cap in the backpack until the final look. Use [set
  // with the normal target cursor for both the dyes and the metal helm.
  const cap = await page.evaluate(async () => {
    const { dragDrop } = await import('/src/managers/drag-drop.js');
    const gear = window.__uo.world.player.equipment;
    const cap = gear.get(6);
    if (!cap || !dragDrop.tryLift({ ...cap, layer: 6, amount: 1 })) throw Error('Missing starter cap');
    dragDrop.dropToContainer(gear.get(21).serial, 65535, 65535);
    return cap.serial;
  });
  await page.waitForFunction(
    (id) => {
      const { player, items } = window.__uo.world;
      return !player.equipment.has(6) && items.get(id)?.parent === player.equipment.get(21).serial;
    },
    cap,
    { timeout: 5000 },
  );

  async function set(layer, field, value) {
    await page.evaluate((s) => window.command(s), '[set ' + field + ' ' + value);
    await page.waitForFunction(() => window.target.active, null, { timeout: 5000 });
    await page.evaluate((k) => {
      const { player } = window.__uo.world;
      const { serial, itemId } = k ? player.equipment.get(k) : player;
      window.target.pickEntity({ serial, graphic: itemId });
    }, layer);
    await page.waitForFunction(
      ([k, key, v]) => {
        const { player } = window.__uo.world;
        return (k ? player.equipment.get(k) : player)?.[key] === v;
      },
      [layer, field, value],
      { timeout: 5000 },
    );
  }

  async function shot(name, clip) {
    await page.mouse.move(1190, 803);
    await page.waitForTimeout(375);
    await page.screenshot({ path: path.join(dir, name + '.png'), clip });
  }

  async function capture(name, hairHue, beardHue, helmet = 0) {
    const toggle = () => page.evaluate(() => window.toggleHero());
    await toggle();
    await page.waitForFunction(() => window.doll()?._portraitButtons, null, { timeout: 5000 });
    const { scale, ...clip } = await page.evaluate(() => {
      const g = window.doll();
      const scale = window.__uo.gc.scene._ui.scale * (g.contentScale || 1);
      const { x, y } = g.node.getGlobalPosition();
      return {
        x: Math.round(x),
        y: Math.round(y),
        width: Math.ceil(scale * g.width),
        height: Math.ceil(scale * g.height),
        scale,
      };
    });
    const click = (x, y) => page.mouse.click(clip.x + x * scale, clip.y + y * scale);
    if (!report.views.length) await click(311, 26);
    await page.waitForFunction(
      () => {
        const stage = window.doll()?._portrait?.stage;
        return stage?.engine === 'webgl2' && stage.illustrated && !stage.frame;
      },
      null,
      { timeout: 8000 },
    );
    const stats = await page.evaluate(() => {
      const portrait = window.doll()._portrait;
      const { body, equipment } = window.__uo.world.player;
      return {
        body,
        triangles: portrait.model.data.length / 27,
        gear: Object.fromEntries([...equipment].map(([k, v]) => [k, [v.itemId, v.hue]])),
      };
    });
    console.log(pack, name, JSON.stringify(stats));
    assert.equal(stats.body, female ? 401 : 400);
    assert.deepEqual(stats.gear[11], [hair, hairHue]);
    assert.deepEqual(stats.gear[16], beard ? [beard, beardHue] : undefined);
    assert.equal(stats.gear[6]?.[0] ?? 0, helmet);
    assert(stats.triangles > 0 && stats.triangles < 80000);
    report.views.push({ name, ...stats });
    await click(174, 292);
    await click(174, 292);
    if (refine)
      await page.waitForFunction(
        () => {
          const stage = window.doll()._portrait.stage;
          return stage.focus === 'face' && !stage.travel && stage.framing?.zoom > 3.5;
        },
        null,
        { timeout: 5000 },
      );
    await shot(name + '-paperdoll', clip);
    if (refine && name === 'bare') {
      const portrait = page.locator('.uo-portrait-studio');
      await click(282, 69);
      await portrait.locator('canvas[data-renderer="webgl2"]').waitFor({ timeout: 5000 });
      await portrait.locator('[data-key="hearth"]').click();
      await portrait.locator('[data-art="0"]').click();
      await portrait.locator('[data-centre]').click();
      await shot('studio');
      await portrait.locator('select').selectOption('11');
      await portrait.locator('[data-side]').fill('-90');
      await page.waitForFunction(
        () => {
          const s = window.doll()._portrait.stage.expanded;
          return s.layer === 11 && s.light.side === -0.9 && !s.travel && s.framing.zoom === 3.2;
        },
        null,
        { timeout: 5000 },
      );
      await page.keyboard.press('Escape');
      await portrait.waitFor({ state: 'detached', timeout: 3000 });
    }
    await click(236, 26);
    const modal = page.locator('.uo-fit');
    await modal.locator('canvas[data-renderer="webgl2"]').waitFor({ timeout: 6000 });
    const hairSlot = modal.locator('[data-layer="11"]');
    const beardSlot = modal.locator('[data-layer="16"]');
    const hue = modal.locator('[data-hue]');
    const bare = modal.locator('[data-bare]');
    await hairSlot.click();
    assert.equal(await hue.inputValue(), String(hairHue));
    assert.equal(await bare.isEnabled(), !!helmet);
    if (beard) {
      await beardSlot.click();
      assert.equal(await hue.inputValue(), String(beardHue));
    }
    await shot(name + '-fit');
    if (refine && name === 'bare') {
      await modal.locator('[data-studio]').click();
      const larger = page.locator('.uo-portrait-studio');
      await larger.locator('canvas[data-renderer="webgl2"]').waitFor({ timeout: 5000 });
      await larger.locator('[data-view="face"]').click();
      await larger.locator('[data-key="moon"]').click();
      await shot('moon');
      await larger.locator('[data-close]').click();
      assert(await modal.isVisible());
    }
    if (helmet === helm) {
      // These previews are local. Checking the worn values again after
      // switching back also catches a draft leaking into network equipment.
      await bare.click();
      assert.equal(await bare.getAttribute('aria-pressed'), 'true');
      await hairSlot.click();
      await hue.fill('1118');
      await hue.press('Tab');
      if (beard) {
        await beardSlot.click();
        await hue.fill('88');
        await hue.press('Tab');
      }
      await modal.locator('[data-right]').click();
      await shot('preview-fit');
      await hairSlot.click();
      assert.equal(await hue.inputValue(), '1118');
      if (beard) {
        await beardSlot.click();
        assert.equal(await hue.inputValue(), '88');
      }
      await modal.locator('[data-original]').click();
      assert.equal(await bare.getAttribute('aria-pressed'), 'false');
      assert.equal(await hue.inputValue(), String(chestnut));
    }
    await modal.locator('[data-close]').click();
    await toggle();
    await page.waitForFunction(() => !window.doll());

    await openCamera('[fps');
    const root = page.locator('.uo-diorama[data-materials]');
    await root.waitFor();
    assert.equal(Number(await root.getAttribute('data-originals')) > 0, originals);
    await setClimate('Day');
    async function lens(center) {
      await root.locator('[data-kit]').click();
      await root.locator('[data-tab="Display"]').click();
      await root.locator('select[name="quality"]').selectOption('cinematic');
      await root.locator('input[name="frameHero"]').setChecked(center);
      await root.locator('input[name="fov"]').fill(center ? '65' : '48');
      await root.locator('[data-dismiss]').click();
    }
    await lens(true);
    await page.keyboard.press('t');
    await page.waitForTimeout(470);
    const d = await page.evaluate(() => window.__uo.world.player.direction & 7);
    await face((d * 45 + 203) % 360, -46);
    await page.mouse.move(680, 390);
    await page.mouse.wheel(0, -150);
    await page.mouse.wheel(0, -150);
    await page.keyboard.press('h');
    await shot(name + '-world');
    await page.keyboard.press('h');
    await lens(false);
    await face((d * 45 + 156) % 360, 0);
    const viewport = page.viewportSize();
    await page.setViewportSize({ width: 2380, height: 1550 });
    await page.keyboard.press('h');
    // At 48 degrees the shoulder rig puts the head left of center. Capture
    // this part of the actual high-resolution render at native pixel size.
    await shot(name + '-close', { x: 156, y: 596, width: 790, height: 720 });
    await page.keyboard.press('h');
    await page.setViewportSize(viewport);
    // Finish the last outfit on the move. Keep all comparison frames
    // above at the original position, facing and camera distance.
    if (refine && name === 'restored') {
      await lens(true);
      await face(180, -22);
      await page.keyboard.press('h');
      await page.keyboard.down('w');
      try {
        await page.waitForFunction(
          () => {
            const { x, y } = window.__uo.world.player;
            return Math.max(Math.abs(x - 1444), Math.abs(y - 1698)) >= 2;
          },
          null,
          { timeout: 5000 },
        );
        await shot('stride');
      } finally {
        await page.keyboard.up('w');
      }
      await page.keyboard.press('h');
    }
    await close();
  }

  // Turn into the natural light rather than overriding the world's sun.
  await set(0, 'direction', 7);
  await capture('bare', chestnut, chestnut);
  if (!process.argv.includes('--one-look')) {
    await set(11, 'hue', 1102);
    if (beard) await set(16, 'hue', 1106);
    await capture('silver', 1102, 1106);
    await set(11, 'hue', chestnut);
    if (beard) await set(16, 'hue', chestnut);
    await page.evaluate(async (id) => {
      const { dragDrop } = await import('/src/managers/drag-drop.js');
      const { player, items } = window.__uo.world;
      if (!dragDrop.tryLift(items.get(id))) throw Error('Cannot lift cap from backpack');
      dragDrop.dropToEquip(player.serial, 6);
    }, cap);
    await page.waitForFunction((id) => window.__uo.world.player.equipment.get(6)?.serial === id, cap, {
      timeout: 5000,
    });
    await set(6, 'itemId', helm);
    await capture('helm', chestnut, chestnut, helm);
    if (!female) {
      await set(6, 'itemId', 0x1412);
      await capture('visor', chestnut, chestnut, 0x1412);
      await page.evaluate(async () => {
        const { dragDrop } = await import('/src/managers/drag-drop.js');
        const gear = window.__uo.world.player.equipment;
        if (!dragDrop.tryLift({ ...gear.get(6), layer: 6, amount: 1 })) throw Error('Cannot remove visor');
        dragDrop.dropToContainer(gear.get(21).serial, 65535, 65535);
      });
      await page.waitForFunction(() => !window.__uo.world.player.equipment.has(6));
      await capture('restored', chestnut, chestnut);
      assert.deepEqual(report.views.at(-1).gear, report.views[0].gear);
      assert.equal(report.views.at(-1).triangles, report.views[0].triangles);
    }
  }
  assert.deepEqual(errors, []);
  await writeFile(path.join(dir, 'report.json'), JSON.stringify(report, null, 2));
}
