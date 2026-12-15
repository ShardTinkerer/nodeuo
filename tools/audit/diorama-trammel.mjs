// Run with node tools/audit/diorama-browser.mjs --trammel.
// Travel on the regular Trammel facet of a disposable shard. A normal
// map block can be entirely static. Never wait for GM Land decorations.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

// Coordinates are standing surfaces. A bridge can be far above the land.
const sites = [
  ['britain-docks', 1488, 1760, -2, 63, 24],
  ['britain-bank', 1444, 1698, 0, 300, -25],
  ['bank-interior', 1439, 1691, 0, 316, 15],
  ['castle-bridge', 1406, 1626, 28, 270, -28],
  ['castle-court', 1385, 1625, 30, 270, -25],
  ['yew', 664, 859, 0, 35, -50],
  ['falls', 1327, 535, 39, 270, 120],
  ['marsh', 1208, 2298, 0, 340, 68],
  ['despise', 1304, 1081, 0, 270, -41],
  ['deceit', 5188, 578, 0, 180, -6],
  ['despise-cave', 5521, 671, 22, 270, 5],
];

export async function surveyTrammel({ page, openCamera, face, close, out, originals }) {
  const dir = path.join(out, originals ? 'trammel-originals' : 'trammel');
  await mkdir(dir, { recursive: true });
  const report = [];
  const view = page.locator('.uo-diorama');
  for (const [name, x, y, z, yaw, tilt] of sites) {
    if (process.argv.includes('--dragon')) break;
    if (process.argv.includes('--water') && !['marsh', 'falls'].includes(name)) continue;
    if (process.argv.includes('--bridge') && name !== 'castle-bridge') continue;
    const chat = page.locator('.uo-chat-input');
    await chat.fill(`[go ${x} ${y} ${z}`);
    await chat.press('Enter');
    await page.waitForFunction(
      ({ x, y }) => {
        const { world } = window.__uo,
          p = world.player;
        return world.mapId === 1 && p?.x === x && p.y === y;
      },
      { x, y },
      { timeout: 12000 },
    );
    await page.mouse.move(2, 2);
    await page.waitForFunction(
      ({ x, y }) => {
        const tiles = window.__uo.gc.scene._tiles;
        if (!tiles?.visuals?.get(((y >> 3) << 16) | (x >> 3))?.ready) return false;
        const status = tiles.diagnosticsSnapshot();
        return !status.queuedChunks && !status.activePopulates && !status.queuedItems;
      },
      { x, y },
      { timeout: 20000 },
    );
    await page.waitForTimeout(380);
    assert.equal(await page.evaluate(() => window.__uo.world.player.z), z, name + ' elevation');
    const shot = async (label) => page.screenshot({ path: path.join(dir, name + '-' + label + '.png') });
    await shot('classic');
    await openCamera('[3d');
    await page.locator('.uo-diorama[data-materials]').waitFor();
    assert.equal(await view.getAttribute('data-origin'), [1, x, y].join(','));
    if (await view.evaluate((el) => el.classList.contains('night'))) await page.keyboard.press('KeyL');
    await page.waitForTimeout(400);
    const status = await view.locator('output').innerText();
    const meta = await page.evaluate(async () => {
      const { world, gc } = window.__uo;
      const { assets } = await import('/src/assets/asset-manager.js');
      const { sampleNeighbourhood } = await import('/src/renderer/diorama-model.js');
      const model = sampleNeighbourhood(gc.scene, world, assets, 25, undefined, { includePeople: false });
      const land = model.ground.filter((t) => t.known).map((t) => Math.round(t.y * 7 + model.height));
      return {
        graphics: assets.graphicsVersion,
        statics: model.objects.filter((o) => !o.serial).length,
        terrain: [Math.min(...land), Math.max(...land)],
        missing: model.ground.length - land.length,
        staticGaps: model.gaps,
      };
    });
    meta.originalLayers = Number(await view.getAttribute('data-originals'));
    console.log(name, JSON.stringify(meta), status);
    assert.equal(meta.graphics, originals ? 'originals' : 'classic');
    assert.equal(meta.originalLayers > 0, originals);
    assert.ok(!status.includes('Budget reached'), name + ' mesh overflow');
    assert.ok(Number(await view.getAttribute('data-materials')) > 0);
    report.push({
      name,
      x,
      y,
      z,
      yaw,
      tilt,
      ...meta,
      status,
      materials: Number(await view.getAttribute('data-materials')),
    });
    await shot('orbit');
    await page.keyboard.press('KeyF');
    await face(yaw, tilt);
    await page.keyboard.press('KeyH');
    await page.mouse.move(2, 2);
    await page.waitForTimeout(350);
    await shot('day');
    if (['britain-bank', 'britain-docks', 'castle-bridge', 'castle-court', 'yew', 'despise'].includes(name)) {
      const preset = {
        'britain-bank': 5,
        'britain-docks': 2,
        'castle-bridge': 4,
        'castle-court': 6,
        yew: 3,
        despise: 2,
      }[name];
      for (let i = 0; i < preset; i++) await page.keyboard.press('KeyB');
      await page.waitForTimeout(450);
      report.at(-1).climate = await view.getAttribute('data-sky');
      await shot('sky');
      for (let i = preset; i < 7; i++) await page.keyboard.press('KeyB');
    }
    await page.keyboard.press('KeyL');
    await page.waitForTimeout(350);
    await shot('night');
    if (name === 'castle-bridge') {
      await page.keyboard.press('KeyL');
      await page.keyboard.down('w');
      try {
        await page.waitForFunction(() => window.__uo.world.player.x <= 1393, null, { timeout: 12300 });
      } finally {
        await page.keyboard.up('w');
        const pos = await page.evaluate(() => {
          const { x, y, z } = window.__uo.world.player;
          return { x, y, z };
        });
        console.log('Bridge crossing', pos);
        report.at(-1).crossing = pos;
      }
      await page.waitForTimeout(720);
      assert.ok(
        await page.evaluate(() => window.__uo.world.player.x <= 1393 && window.__uo.world.player.z >= 28),
        'bridge movement reverted',
      );
      await shot('crossing');
    }
    await page.keyboard.press('KeyH');
    await close();
  }
  if (process.argv.includes('--water'))
    await writeFile(path.join(dir, 'water.json'), JSON.stringify(report, null, 2) + '\n');
  else if (!process.argv.includes('--bridge')) {
    await castleEncounter({ page, openCamera, face, close, dir });
    if (report.length) await writeFile(path.join(dir, 'report.json'), JSON.stringify(report, null, 2) + '\n');
  }
  for (const row of report) {
    assert.equal(row.missing + row.staticGaps, 0, row.name + ' is missing map data');
    assert.ok(row.statics > 0, row.name + ' expected fixed scenery');
  }
}

// Only the disposable lab created by diorama-browser can reach this.
// Exercise the real spawner + replication path rather than inserting
// a local visual proxy into the client.
async function castleEncounter({ page, openCamera, face, close, dir }) {
  const send = async (line) => {
    const chat = page.locator('.uo-chat-input');
    await chat.fill(line);
    await chat.press('Enter');
  };
  await send('[go 1381 1625 30');
  await page.waitForFunction(() => window.__uo.world.player.x === 1381);
  await send('[mobs crimson-dragon');
  await page.waitForFunction(
    () => [...window.__uo.world.mobiles.values()].some((m) => m.body === 197),
    null,
    { timeout: 8500 },
  );
  await send('[go 1387 1625 30');
  await page.waitForFunction(() => window.__uo.world.player.x === 1387);
  await page.waitForTimeout(900);
  await openCamera('[fps');
  const root = page.locator('.uo-diorama');
  await page.locator('.uo-diorama[data-materials]').waitFor();
  await face(270, -17);
  if (await root.evaluate((el) => el.classList.contains('night'))) await page.keyboard.press('KeyL');
  await page.keyboard.press('KeyH');
  await page.waitForFunction(
    () => /\b[2-9] figures/.test(document.querySelector('.uo-diorama output').textContent),
    null,
    { timeout: 7000 },
  );
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(dir, 'dragon-day.png') });
  console.log('Trammel dragon', await root.locator('output').innerText());
  await page.keyboard.press('KeyH');
  await close();
}
