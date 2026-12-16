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

export async function surveyTrammel({ page, openCamera, face, close, setClimate, out, originals }) {
  const horizon = process.argv.includes('--horizon');
  const series = horizon ? 'horizon' : 'trammel';
  const dir = path.join(out, originals ? series + '-originals' : series);
  if (horizon)
    await page.evaluate(async () => {
      const { profile } = await import('/src/managers/profile-manager.js');
      profile.set('ui.diorama', { quality: 'high' });
    });
  await mkdir(dir, { recursive: true });
  const report = [];
  const view = page.locator('.uo-diorama');
  const route = horizon
    ? [
        ['bank-window', 1434, 1694, 0, 0, -12],
        ['old-roofs', 1479, 1696, 0, 26, -97],
        ...sites.filter(([name]) =>
          ['britain-docks', 'britain-bank', 'bank-interior', 'castle-bridge', 'yew', 'falls'].includes(name),
        ),
      ]
    : sites;
  for (const [name, x, y, z, yaw, tilt] of route) {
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
    await setClimate('Day');
    await page.waitForTimeout(400);
    const status = await view.locator('output').textContent();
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
    if (horizon) {
      await page.waitForFunction(
        () => window.__uo.gc.scene.viewOverlay.diagnostics()?.graphics.vistaRadius > 0,
        null,
        { timeout: 25000 },
      );
      const stats = await page.evaluate(() => window.__uo.gc.scene.viewOverlay.diagnostics().graphics);
      report.at(-1).horizon = Object.fromEntries(
        Object.entries(stats).filter(([k]) => k.startsWith('vista')),
      );
      console.log(name, JSON.stringify(report.at(-1).horizon));
      assert.equal(stats.vistaRadius, 64);
      assert.ok(stats.vistaTriangles > 0 && stats.vistaBytes <= 1950000);
    }
    await page.waitForTimeout(350);
    await shot('day');
    const climate = {
      'britain-bank': 'Storm',
      'old-roofs': 'Sunset',
      'bank-window': 'Rain',
      ...(horizon ? { 'bank-interior': 'Rain' } : {}),
      'britain-docks': 'Sunset',
      'castle-bridge': 'Rain',
      'castle-court': 'Snow',
      yew: 'Gathering storm',
      despise: 'Sunset',
    }[name];
    if (climate) {
      await setClimate(climate);
      await page.waitForTimeout(450);
      report.at(-1).climate = climate;
      await shot('sky');
    }
    await setClimate('Night');
    await page.waitForTimeout(350);
    await shot('night');
    await setClimate('Day');
    if (name === 'castle-bridge' && !horizon) {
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
    if (!horizon) await castleEncounter({ page, openCamera, face, close, setClimate, dir });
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
async function castleEncounter({ page, openCamera, face, close, setClimate, dir }) {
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
  await setClimate('Day');
  await page.keyboard.press('KeyH');
  await page.waitForFunction(
    () => /\b[2-9] figures/.test(document.querySelector('.uo-diorama output').textContent),
    null,
    { timeout: 7000 },
  );
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(dir, 'dragon-day.png') });
  console.log('Trammel dragon', await root.locator('output').textContent());
  await page.keyboard.press('KeyH');
  await close();
}
