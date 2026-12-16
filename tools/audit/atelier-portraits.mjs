import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';

export async function atelierPortraits({ page, visit, face, originals, setClimate, out, openCamera, close }) {
  const pack = originals ? 'originals' : 'classic',
    dir = path.join(out, 'atelier', pack);
  await mkdir(dir, { recursive: true });
  const report = { pack, views: [] };
  const errors = [];
  page.on('console', (m) => {
    if (/\[Portrait\]|WebGL: INVALID|\[Wardrobe\]|\[Paperdoll\]/.test(m.text())) {
      console.log(m.text());
      errors.push(m.text());
    }
  });
  const shot = async (name, clip) => {
    await page.mouse.move(1190, 803);
    await page.waitForTimeout(375);
    await page.screenshot({ path: path.join(dir, name + '.png'), clip });
  };
  await visit('gate', null);
  await page.evaluate(async () => {
    const { bus } = await import('/src/core/event-bus.js');
    window.doll = () => window.__uo.gc.scene._ui.gumps.find((g) => g.type === 'paperdoll');
    window.toggleHero = () => bus.emit('macro:gump', { kind: 'paperdoll' });
  });
  const toggle = () => page.evaluate(() => window.toggleHero());
  async function paper(name) {
    const [x, y, z] = {
      leather: [1406, 1626, 28],
      chain: [1479, 1696, 0],
      plate: [1444, 1698, 0],
      mage: [1488, 1760, -2],
    }[name];
    await page.evaluate(
      async (coords) => {
        const { buildUnicodeSpeech } = await import('/src/net/outgoing.js');
        window.__uo.net.send(buildUnicodeSpeech('[go ' + coords.join(' ')));
      },
      [x, y, z],
    );
    await page.waitForFunction(
      ([x, y]) => {
        const { world } = window.__uo;
        return world.mapId === 1 && world.player.x === x && world.player.y === y;
      },
      [x, y],
      { timeout: 8000 },
    );
    await page.waitForTimeout(780);
    await toggle();
    await page.waitForFunction(() => window.doll()?._portraitButtons, null, { timeout: 5000 });
    const box = await page.evaluate(() => {
      const ui = window.__uo.gc.scene._ui,
        g = window.doll(),
        s = ui.scale * (g.contentScale || 1);
      const bounds = g.node.getGlobalPosition();
      return {
        x: Math.round(bounds.x),
        y: Math.round(bounds.y),
        width: Math.ceil(s * g.width),
        height: Math.ceil(s * g.height),
        s,
      };
    });
    const { s, ...clip } = box;
    const click = (x, y) => page.mouse.click(clip.x + x * s, clip.y + y * s);
    const waitFor = async (style) => {
      await page.waitForFunction(
        (style) => {
          const stage = window.doll()?._portrait?.stage;
          return stage?.engine && stage.illustrated === style && !stage.frame;
        },
        style,
        { timeout: 8000 },
      );
    };
    if (name === 'leather') {
      await shot('native', clip);
      await click(311, 26);
    }
    await waitFor(true);
    await page.waitForTimeout(400);
    await shot(name + '-paperdoll', clip);
    const stats = await page.evaluate(() => {
      const p = window.doll()._portrait;
      const player = window.__uo.world.player;
      return {
        engine: p.stage.engine,
        triangles: p.model.data.length / 27,
        body: player.body,
        gear: Array.from(player.equipment, ([k, v]) => [k, v.itemId, v.hue]),
      };
    });
    assert.equal(stats.engine, 'webgl2');
    assert(stats.triangles < 80000);
    report.views.push({ name, ...stats });
    console.log(name, JSON.stringify(stats));
    if (name === 'leather') {
      const geometry = await page.evaluateHandle(() => window.doll()._portrait.model);
      await click(348, 26);
      await waitFor(false);
      await shot(name + '-studio', clip);
      await click(311, 26);
      await waitFor(true);
      await click(174, 292);
      await shot('torso', clip);
      await click(174, 292);
      await shot('face', clip);
      await click(174, 292);
      await page.mouse.move(clip.x + 191 * s, clip.y + 186 * s);
      await page.mouse.down();
      await page.mouse.move(clip.x + 237 * s, clip.y + 186 * s, { steps: 6 });
      await page.mouse.up();
      await shot('turn', clip);
      assert(
        await page.evaluate((mesh) => {
          const portrait = window.doll()._portrait;
          return (
            portrait.angle > 0 &&
            portrait.model === mesh &&
            portrait.texture.width <= portrait.stage.canvas.width * 0.51
          );
        }, geometry),
        'Turning and zooming must reuse the model and upload a reduced plate',
      );
      await geometry.dispose();
      await click(275, 28);
      await page.waitForFunction(() => !window.doll()._portrait, null, { timeout: 3000 });
      await click(311, 26);
      await waitFor(true);
    }
    await click(236, 26);
    const modal = page.locator('.uo-fit');
    await modal.locator('canvas[data-renderer="webgl2"]').waitFor({ timeout: 6000 });
    await shot(name + '-fit');
    await modal.locator('[data-zoom]').click();
    await shot(name + '-detail');
    if (name === 'leather') {
      await modal.locator('[data-zoom]').click();
      await shot(name + '-face');
    }
    await modal.locator('[data-close]').click();
    await toggle();
    await page.waitForFunction(() => !window.doll());
  }
  async function view(name) {
    await openCamera('[fps');
    const root = page.locator('.uo-diorama');
    await root.locator('canvas').first().waitFor();
    await page.locator('.uo-diorama[data-materials]').waitFor();
    assert.equal(Number(await root.getAttribute('data-originals')) > 0, originals);
    await setClimate('Day');
    if (name === 'leather') {
      await root.locator('[data-kit]').click();
      await root.locator('[data-tab="Display"]').click();
      await root.locator('input[name="frameHero"]').check();
      await root.locator('[data-dismiss]').click();
    }
    assert(await root.locator('input[name="frameHero"]').isChecked());
    await page.keyboard.press('t');
    await page.waitForTimeout(470);
    const d = await page.evaluate(() => window.__uo.world.player.direction & 7);
    await face((d * 45 + 180 + 23) % 360, -46);
    await page.mouse.move(680, 390);
    await page.mouse.wheel(0, -150);
    await page.mouse.wheel(0, -150);
    await page.keyboard.press('h');
    await shot(name + '-world');
    await page.keyboard.press('h');
    await setClimate('Sunset');
    await face((d * 45 + 180 - 32 + 360) % 360, 9);
    await page.mouse.wheel(0, -150);
    await page.keyboard.press('h');
    await shot(name + '-sunset');
    await page.keyboard.press('h');
    await close();
  }
  await paper('leather');
  await view('leather');
  if (!process.argv.includes('--one-look')) {
    await dress(page, [
      [24, null],
      [13, 0x13bf],
      [6, 0x13bb],
      [4, 0x13be],
      [7, 0x13eb],
    ]);
    await paper('chain');
    await view('chain');
    await dress(page, [
      [13, 0x1415],
      [4, 0x1411],
      [7, 0x1414],
      [19, 0x1410],
      [6, 0x140a],
      [20, 0x1515],
    ]);
    await paper('plate');
    await view('plate');
    await dress(page, [
      [13, null],
      [7, null],
      [19, null],
      [4, null],
      [22, 0x1f03],
      [6, 0x1718],
      [1, 0x0efa],
    ]);
    await paper('mage');
    await view('mage');
  }
  assert.deepEqual(errors, []);
  await writeFile(path.join(dir, 'report.json'), JSON.stringify(report, null, 2));
}

// Stow and equip only through the temporary server's inventory. Wait for
// each reply so a mismatched layer or rejected move fails the route.
async function dress(page, changes) {
  for (const [layer, id] of changes) {
    const removed = await page.evaluate(async (layer) => {
      const { dragDrop } = await import('/src/managers/drag-drop.js');
      const p = window.__uo.world.player,
        gear = p.equipment.get(layer);
      if (!gear) return false;
      if (!dragDrop.tryLift({ ...gear, layer, amount: 1 })) throw Error('Stow failed on ' + layer);
      dragDrop.dropToContainer(p.equipment.get(21).serial, 65535, 65535);
      return true;
    }, layer);
    if (removed) {
      await page.waitForFunction((k) => !window.__uo.world.player.equipment.get(k), layer, { timeout: 5000 });
      await page.waitForTimeout(680);
    }
    if (!id) continue;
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
        { timeout: 6200 },
      )
    ).jsonValue();
    console.log('Fitting', layer, id.toString(16));
    await page.evaluate(
      async ([serial, layer]) => {
        const { dragDrop } = await import('/src/managers/drag-drop.js');
        const { player, items } = window.__uo.world;
        if (!dragDrop.tryLift(items.get(serial))) throw Error('Equip failed on ' + layer);
        dragDrop.dropToEquip(player.serial, layer);
      },
      [serial, layer],
    );
    await page.waitForFunction(
      ([k, s]) => window.__uo.world.player.equipment.get(k)?.serial === s,
      [layer, serial],
      { timeout: 5000 },
    );
    await page.waitForTimeout(680);
  }
}
