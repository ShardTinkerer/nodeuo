import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';

export async function captureEdition({
  page,
  visit,
  face,
  lab,
  originals,
  setClimate,
  out,
  openCamera,
  close,
}) {
  const pack = originals ? 'originals' : 'classic';
  const realm = process.argv.includes('--realm');
  const tide = process.argv.includes('--tide') || process.argv.includes('--sea-only');
  const polar = process.argv.includes('--aurora');
  const lanterns = process.argv.includes('--watch');
  const dir = path.join(
    out,
    '..',
    polar ? 'aurora' : lanterns ? 'watch' : tide ? 'tide/after' : realm ? 'realm/after' : 'edition',
    pack,
  );
  await mkdir(dir, { recursive: true });
  const direct = (op, plan) => lab.request('direction', { op, plan });
  const shot = async (label) => {
    await page.mouse.move(2, 2);
    await page.waitForTimeout(polar && label.endsWith('-3d') ? 65 : 1050);
    if (realm && label.endsWith('2d')) await page.waitForTimeout(1400);
    const info = await page.evaluate(async () => {
      const { world, gc } = window.__uo,
        { assets } = await import('/src/assets/asset-manager.js');
      const { regionalScene } = await import('/src/world/regional-scene.js');
      const { front, scars } = regionalScene(world);
      const scene = gc.scene,
        w = scene._weather,
        { profile } = await import('/src/managers/profile-manager.js');
      return {
        pack: assets.graphicsVersion,
        waterTiles: scene._terrainAtmosphere?.polar?.water,
        crystalLights: scene._terrainAtmosphere?.polar?.posts?.filter(Boolean).length,
        ice: scene._terrainAtmosphere?.landscape?.frost?.pixels,
        caps: [...(scene._terrainAtmosphere?.landscape?.layers?.values() ?? [])].reduce(
          (n, b) => n + (b.snow?.length ?? 0),
          0,
        ),
        season: world.nodeUORegional?.weather?.calendar?.index,
        edges: [...(scene._terrainAtmosphere?.landscape?.layers?.values() ?? [])].reduce(
          (n, b) => n + b.edges,
          0,
        ),
        layers: scene._terrainAtmosphere?.landscape?.layers?.size,
        runtime: (await import('/src/shared/runtime-governor.js')).clientPerformanceGovernor.level,
        tints: [...(scene._terrainAtmosphere?.landscape?.layers?.values() ?? [])].reduce(
          (n, b) => n + b.tints.length,
          0,
        ),
        camera: [world.player.x, world.player.y, world.player.z],
        front: front?.kind,
        marks: scars.length,
        roof: w.field.roofs.size,
        wet: w.field.wet.size,
        inside: world.playerIndoors,
        mode: scene._terrainAtmosphere?.pass?.tier?.id,
        reflections: scene._terrainAtmosphere?.pass?.lampReflections,
        illuminated: scene._terrainAtmosphere?.pass?.signalReflections,
        surfaces: scene._terrainAtmosphere?.pass?.surfaces?.size,
        enabled: profile.get('video.enhanced2D'),
        intensity: w._intensity,
        particles: w._particles.length,
        region: world.lastRegionKind,
        active: w.field.active,
        local: w._front,
      };
    });
    console.log(label, info);
    assert.equal(info.pack, pack);
    if (polar && ['song-2d', 'still-2d'].includes(label))
      assert.ok(
        info.waterTiles > 0 && info.crystalLights === 3,
        'Expected open water and three real crystal lights',
      );
    if (lanterns && label === 'lit-2d')
      assert.ok(info.reflections > 0 && info.illuminated > 0, 'Expected lamps and a signal on open water');
    if (realm && label === 'britain-2d')
      assert.ok(info.edges > 0, 'Expected paved and unpaved land edges at the bank');
    if (tide && label === 'winter-2d')
      assert.ok(info.caps > 0 && info.ice > 0, 'Expected frost on winter foliage');
    if (realm && label === 'autumn-2d')
      assert.ok(info.season === 2 && info.tints > 0, 'Expected autumn woodland');
    if (['moonwell-2d', 'britain-2d', 'shelter-2d'].includes(label)) {
      assert.equal(info.front, 'rain');
      assert.ok(
        info.particles > 0 && info.wet > 0 && info.local,
        'Local rain must be simulated and presented',
      );
      if (label === 'shelter-2d') assert.ok(info.inside && info.roof > 0, 'Bank tiles must cut out the rain');
    }
    await page.screenshot({ path: path.join(dir, label + '.png') });
  };
  const go = async (x, y, z = 0) => {
    const chat = page.locator('.uo-chat-input');
    await chat.fill(`[go ${x} ${y} ${z}`);
    await chat.press('Enter');
    await page.waitForFunction(
      ({ x, y }) => {
        const { world, gc } = window.__uo,
          p = world.player;
        if (world.mapId !== 1 || p?.x !== x || p?.y !== y) return false;
        const tiles = gc.scene._tiles;
        if (!tiles.visuals.get(((y >> 3) << 16) | (x >> 3))?.ready) return false;
        const s = tiles.diagnosticsSnapshot();
        return !s.queuedChunks && !s.activePopulates;
      },
      { x, y },
      { timeout: 32000 },
    );
  };
  const view = async (label, deg, tilt, time) => {
    if (process.argv.includes('--realm-iso')) return;
    await openCamera('[fps');
    await page.locator('.uo-diorama[data-materials]').waitFor();
    if (time) await setClimate(time);
    await face(deg, tilt);
    await page.keyboard.press('KeyH');
    if (lanterns && time === 'Night') {
      const fx = await page.evaluate(() => window.__uo.gc.scene.viewOverlay.diagnostics().graphics);
      console.log('signal', label, fx.signalRange, fx.draws, fx.triangles);
      if (label === 'dark-3d') assert.ok(!fx.signalRange);
      else assert.ok(fx.signalRange > 0);
    }
    if (polar) {
      const fx = await page.evaluate(() => window.__uo.gc.scene.viewOverlay.diagnostics().graphics);
      console.log('sky', label, fx.aurora, fx.meteor);
      assert.ok(fx.aurora > 0);
      if (label === 'song-3d') assert.equal(fx.aurora, 1);
    }
    await shot(label);
    await page.keyboard.press('KeyH');
    await close();
  };
  const errors = [];
  page.on('console', (message) => {
    if (message.text().startsWith('[bus]')) errors.push(message.text());
  });
  await page.evaluate(async () => {
    const { profile } = await import('/src/managers/profile-manager.js');
    profile.set('ui.diorama', { quality: 'high' });
    profile.set('graphics.atmosphereProfile', 'cinematic');
    profile.set('video.enhanced2D', true);
    profile.set('video.fieldWeather', 'full');
  });
  if (polar) {
    const { auroraScenes } = await import('./aurora-scenes.mjs');
    await auroraScenes({ page, visit, lab, shot, go, view, direct, dir });
    assert.deepEqual(errors, []);
    return;
  }
  if (lanterns) {
    await visit('gate', null);
    const command = async (s) => {
      const chat = page.locator('.uo-chat-input');
      await chat.fill(s);
      await chat.press('Enter');
    };
    await lab.request('climate', { hour: 23, weather: 254, intensity: 0 });
    await command('[gmland watch');
    const waitLit = async (n) =>
      page.waitForFunction(
        (n) => {
          const w = window.__uo.world,
            ls = w.signalWatch?.lights;
          return ls && ls.filter((l) => l.lit).length === n && ls.every((l) => w.items.has(l.serial));
        },
        n,
        { timeout: 15000 },
      );
    try {
      await waitLit(0);
      await page.evaluate(() => window.__uo.gc.scene._zoomField(-1));
      await go(1482, 1769, -2);
      await shot('dark-2d');
      await go(1481, 1767, -2);
      await view('dark-3d', 128, -25, 'Night');
      for (const [i, [x, y]] of [
        [1481, 1764],
        [1481, 1769],
        [1483, 1769],
      ].entries()) {
        await go(x, y, -2);
        await command('[watch');
        await page.waitForTimeout(600);
        if (!i) await shot('watch-menu');
        await page.mouse.click(96, 446);
        await waitLit(i + 1);
        await page.waitForTimeout(550);
        if (i === 1) await shot('second-post');
        await page.mouse.click(240, 253, { button: 'right' });
      }
      await go(1482, 1769, -2);
      await page.waitForFunction(
        () =>
          [...window.__uo.world.items.values()].some(
            (it) => it.x === 1492 && it.y === 1774 && it.multiId != null,
          ),
        undefined,
        { timeout: 30000 },
      );
      await page.waitForTimeout(3000);
      await shot('lit-2d');
      await page.evaluate(() => window.__uo.gc.scene._zoomField(1));
      await shot('close-2d');
      await go(1481, 1767, -2);
      await view('lit-3d', 128, -25, 'Night');
      await go(1483, 1766, -2);
      await view('sweep-3d', 140, -22, 'Night');
      await go(1482, 1767, -2);
      await view('deck-3d', 112, -23, 'Sunset');
      await command('[watch');
      await page.waitForTimeout(800);
      await page.mouse.click(96, 446);
      await shot('paid');
      await direct('stop');
      await page.waitForFunction(() => !window.__uo.world.signalWatch);
      assert.deepEqual(errors, []);
    } catch (error) {
      console.log(
        await page.evaluate(() => {
          const w = window.__uo.world;
          return {
            signals: w.signalWatch,
            actors: [...w.items.values()]
              .filter((i) => i.x === 1492 || i.multiId != null)
              .slice(0, 4)
              .map(({ x, y, itemId, multiId }) => ({ x, y, itemId, multiId })),
            x: w.player.x,
            y: w.player.y,
          };
        }),
        errors,
      );
      await page.screenshot({ path: path.join(dir, 'failed.png') });
      throw error;
    }
    return;
  }
  if (tide && !process.argv.includes('--realm-iso')) {
    await visit('gate', null);
    const command = async (s) => {
      const chat = page.locator('.uo-chat-input');
      await chat.fill(s);
      await chat.press('Enter');
    };
    await lab.request('climate', { hour: 19, weather: 254, intensity: 0 });
    await command('[gmland tide');
    await page.waitForFunction(() => window.__uo.world.maritime?.ghostShip?.y === 800, undefined, {
      timeout: 32000,
    });
    await shot('meridian-2d');
    await view('meridian-3d', 84, -57);
    await view('watch-3d', 79, -49, 'Night');
    await command('[tide');
    await shot('manifest');
    const select = async (i) => {
      await page.mouse.click(96 + (i % 2) * 315, 446 + Math.floor(i / 2) * 42);
      await page.waitForTimeout(900);
    };
    await select(0);
    await shot('aboard');
    await page.waitForFunction(() => window.__uo.world.player.x > 3080, undefined, { timeout: 4200 });
    await select(0);
    await select(1);
    await select(2);
    await shot('decision');
    await select(3);
    await shot('ending');
    await select(0);
    await page.waitForFunction(() => window.__uo.world.player.x === 3076, undefined, { timeout: 6000 });
    await direct('stop');
    if (process.argv.includes('--sea-only')) return;
    await page.keyboard.press('Escape');
  }
  await visit('gate', null);
  const event = (x, y, kinds) => ({
    title: 'Passing weather',
    origin: { map: 1, x, y, z: 0 },
    steps: kinds.map(([kind, dx, dy]) => ({ kind, dx, dy, duration: 160, at: 0 })),
  });
  await lab.request('climate', { hour: 19, weather: 254, intensity: 0 });
  console.log(
    'Rehearsal',
    await direct(
      'start',
      event(5760, 1152, [
        ['bell', 0, 0],
        ['rain', 0, 0],
        ['guards', 1, -3],
        ['bloom', 3, 2],
        ['rut', -1, 2],
      ]),
    ),
  );
  await page.waitForFunction(() => window.__uo.world.nodeUORegional?.weather?.fronts?.length > 0, undefined, {
    timeout: 17000,
  });
  await page.waitForTimeout(2500);
  // The atlas-backed multi may arrive later than the separate doors.
  await page.waitForFunction(() => window.__uo.gc.scene._weather.field.roofs.size > 300);
  await shot('moonwell-2d');
  await view('moonwell-3d', 315, -18);
  assert.equal((await direct('stop')).active, false);
  const siege = event(5760, 1152, [
    ['gate', 2, 1],
    ['raid', 9, 0],
  ]);
  siege.steps.push({ at: 2, kind: 'open' });
  const watch = await direct('start', siege);
  assert.equal(watch.index, 2);
  const gate = () =>
    Array.from(window.__uo.world.items.values()).some(
      (i) => i.x === 5762 && i.y === 1153 && i.itemId === 0x821,
    );
  await page.waitForFunction(gate, undefined, { timeout: 3500 });
  await page.waitForTimeout(2200);
  assert.equal(await page.evaluate(gate), false);
  assert.equal((await direct('status')).index, 3);
  assert.equal((await direct('stop')).active, false);
  if (realm) {
    const check = async (minimum, branch) => {
      const s = await direct('start', {
        title: 'Assembly',
        origin: siege.origin,
        steps: [
          { kind: 'decision', at: 0, test: 'crowd', minimum },
          { kind: 'outcome', at: 0 },
          { kind: 'herald', at: 0, when: 'win', text: 'The square holds.' },
          { kind: 'herald', at: 0, when: 'loss', text: 'The square fell.' },
          { kind: 'bell', at: 15 },
        ],
      });
      console.log('Rehearsal branch', s.branch, s.decision);
      assert.equal(s.branch, branch);
      assert.equal(s.skipped, 1);
      await direct('stop');
    };
    await check(1, 'win');
    await check(99, 'loss');
  }
  await go(1444, 1698);
  console.log(
    'Britain',
    await direct(
      'start',
      event(1444, 1698, [
        ['rain', 0, 0],
        ['tracks', 2, 1],
        ['rut', -3, 1],
      ]),
    ),
  );
  await page.waitForFunction(() =>
    window.__uo.world.nodeUORegional?.weather?.fronts?.some((r) => r.x === 1444),
  );
  await page.waitForTimeout(2500);
  await shot('britain-2d');
  await view('britain-3d', 300, -25);
  await go(1439, 1691);
  await shot('shelter-2d');
  await direct('stop');
  await go(1406, 1626, 28);
  await view('castle-3d', 270, -28, 'Sunset');
  await go(664, 859);
  await view('yew-3d', 35, -50, 'Day');
  if (realm) {
    const climate = async (index) => {
      const calendar = { start: index, minutes: 60, regions: [], fauna: true };
      const response = await lab.request('calendar', { op: 'set', calendar });
      assert.equal(response.calendar.start, index);
      await page.waitForFunction(
        (i) => window.__uo.world.nodeUORegional?.weather?.calendar?.index === i,
        index,
        { timeout: 10000 },
      );
      await page.waitForTimeout(1400);
    };
    await lab.request('climate', { hour: 13, weather: 254, intensity: 0 });
    for (const [index, name] of ['spring', 'summer', 'autumn', 'winter'].entries()) {
      await climate(index);
      await shot(name + '-2d');
      await view(name + '-3d', 35, -32, 'Day');
    }
    await go(1488, 1760, -2);
    await climate(2);
    await view('docks-3d', 230, -14, 'Sunset');
    await shot('docks-2d');
    await lab.request('calendar', { op: 'set', calendar: null });
    await page.waitForFunction(() => !window.__uo.world.nodeUORegional?.weather?.calendar);
  }
  assert.deepEqual(errors, []);
}
