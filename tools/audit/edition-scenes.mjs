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
  const dir = path.join(out, '..', 'edition', pack);
  await mkdir(dir, { recursive: true });
  const direct = (op, plan) => lab.request('direction', { op, plan });
  const shot = async (label) => {
    await page.mouse.move(2, 2);
    await page.waitForTimeout(1050);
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
        front: front?.kind,
        marks: scars.length,
        roof: w.field.roofs.size,
        wet: w.field.wet.size,
        inside: world.playerIndoors,
        mode: scene._terrainAtmosphere?.pass?.tier?.id,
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
    if (label.endsWith('2d')) {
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
    await openCamera('[fps');
    await page.locator('.uo-diorama[data-materials]').waitFor();
    if (time) await setClimate(time);
    await face(deg, tilt);
    await page.keyboard.press('KeyH');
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
  assert.deepEqual(errors, []);
}
