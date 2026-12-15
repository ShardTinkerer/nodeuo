import assert from 'node:assert/strict';
import { chromium } from 'playwright';

// Actual GPU composition checks. A soft aperture must reveal the world,
// stay inside the viewport, follow movement and reuse bounded resources.
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1024, height: 768 } });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(process.env.WORLD_AUDIT_URL || 'http://127.0.0.1:5173/?runtimeAudit=1');
  await page.waitForFunction(() => !!globalThis.__uo?.gc, null, { timeout: 60_000 });
  const result = await page.evaluate(async () => {
    const loaded = (path) => import(performance.getEntriesByType('resource')
      .find((entry) => new URL(entry.name).pathname === path)?.name ?? path);
    const { LightOverlay } = await loaded('/src/renderer/light-overlay.js');
    const { lightPoints, staticLightSpec } = await loaded('/src/renderer/light-points.js');
    const { camera } = await loaded('/src/renderer/camera.js');
    const { world } = await loaded('/src/world/world.js');
    const { profile } = await loaded('/src/managers/profile-manager.js');
    const { seasonManager } = await loaded('/src/managers/season-manager.js');
    const renderer = globalThis.__uo.gc.app.renderer;
    globalThis.__uo.gc.app.ticker.stop();
    profile.set('debug.skipLighting', false);
    world.lightLevel = 30; world.player = null;
    seasonManager.season = 99;
    const stage = new globalThis.__uo.gc.world.constructor();
    const overlay = new LightOverlay(stage, renderer);
    const background = new overlay._gfx.constructor(overlay._gfx.texture);
    background.width = 400; background.height = 300;
    stage.addChildAt(background, 0);
    const aperture = { revision: 1, items: [{ x: 180, y: 160, radius: 60, strength: 1 }], count: 1 };
    overlay.tick(100, 80, 200, 180, aperture);
    const sample = (x, y) => {
      const { pixels, width } = renderer.extract.pixels({ target: stage });
      return pixels[(y * width + x) * 4];
    };
    const center = sample(180, 160), dark = sample(105, 85), outside = sample(50, 50);
    const source = overlay._lightMap;
    const firstRedraws = overlay.frameStats.redraws;
    overlay.tick(100, 80, 200, 180, aperture);
    const cached = overlay.frameStats.redraws === firstRedraws;
    aperture.revision++;
    aperture.items[0].x = 230;
    overlay.tick(100, 80, 200, 180, aperture);
    const movedCenter = sample(230, 160), oldCenter = sample(180, 160);
    const resourcesReused = overlay._lightMap === source && overlay._apertureSprites.length === 1;
    const times = [];
    for (let frame = 0; frame < 60; frame++) {
      const lights = Array.from({ length: 64 }, (_, i) => ({ x: 140 + i % 8 * 12, y: 105 + Math.floor(i / 8) * 12,
        radius: 60 + Math.sin(frame + i) * 3, strength: .7 }));
      const start = performance.now();
      overlay.tick(100, 80, 200, 180, { revision: frame + 3, items: lights, count: 64 });
      times.push(performance.now() - start);
    }
    const poolSize = overlay._apertureSprites.length;
    overlay.tick(100, 80, 200, 180, { revision: 100, items: [], count: 0 });
    const cleared = sample(230, 160);
    profile.set('debug.skipLighting', true);
    overlay.tick(100, 80, 200, 180, aperture);
    const skipped = sample(230, 160);
    // Sample a neutral mid-tone sprite in the world at an NPC's position.
    // This exercises both the night mask and additive pass, including the
    // actual equipment scanner and camera projection.
    profile.set('debug.skipLighting', false);
    profile.set('graphics.noFlicker', true);
    profile.set('light.shadows', true);
    Object.assign(camera, { viewX: 100, viewY: 80, viewW: 200, viewH: 180, zoom: 1, cx: 0, cy: 4400 });
    const npcSprite = new background.constructor(background.texture);
    npcSprite.tint = 0x888888;
    npcSprite.position.set(190, 130);
    npcSprite.width = 20; npcSprite.height = 40;
    stage.addChildAt(npcSprite, 1);
    world.player = Object.assign(world.ensureMobile(1), { x: 99, y: 99, map: 1, isPlayer: true });
    const npc = Object.assign(world.ensureMobile(2), { body: 400, x: 100, y: 100, map: 1 });
    lightPoints.install(stage);
    const roof = { x: 101, y: 101, z: 20, isRoof: true, sprite: { visible: true } };
    const wall = { x: 100, y: 100, z: 0, height: 20, isWall: true, sprite: { visible: false } };
    globalThis.__tileRenderer = {
      visuals: new Map([[(12 << 16) | 12, { _tallStatics: [roof] }]]),
      dynamicTallsAt: (x, y) => x === 100 && y === 100 ? [wall] : [],
    };
    const brightness = now => {
      lightPoints.tick(now, 30);
      overlay.tick(100, 80, 200, 180, lightPoints.visibleApertures(), 30);
      return sample(200, 148);
    };
    const npcDark = brightness(0);
    const lamp = lightPoints.add({ x: 101, y: 101, z: 0, ...staticLightSpec(0x0b20) });
    const covered = brightness(20);
    roof.sprite.visible = false;
    const npcLit = brightness(40);
    profile.set('graphics.lightOverlay', 0);
    const minimum = brightness(50);
    profile.set('graphics.lightOverlay', 0.5);
    wall.sprite.visible = true;
    const behindWall = brightness(60);
    lightPoints.remove(lamp);
    world.equipOnMobile(npc, 2, { itemId: 0x0a22, serial: 33 });
    const carrying = brightness(300);
    npc.hidden = true;
    const hidden = brightness(310);
    npc.hidden = false;
    world.removeEntity(npc.serial);
    const removed = brightness(320);
    // At 50% zoom the lamp and its pool reach the edge of a panned
    // viewport despite a saved 14-tile profile and a distant building.
    profile.set('graphics.lightCullTiles', 14);
    Object.assign(world.player, { x: 80, y: 101 });
    Object.assign(wall, { x: 90, y: 101 });
    globalThis.__tileRenderer.dynamicTallsAt = (x, y) => x === wall.x && y === wall.y ? [wall] : [];
    Object.assign(camera, { zoom: 0.5, cx: 188, cy: 4400 });
    const edgeLamp = lightPoints.add({ x: 101, y: 101, z: 0, ...staticLightSpec(0x0b20) });
    brightness(330);
    const pavement = sample(106, 203);
    const edgeOutside = sample(94, 161);
    roof.sprite.visible = true;
    brightness(340);
    const underRoof = sample(106, 203);
    roof.sprite.visible = false;
    lightPoints.tick(350, 0);
    const glass = lightPoints.lightFrameStats.visible;
    const daylightHoles = lightPoints.visibleApertures().count;
    lightPoints.remove(edgeLamp);
    lightPoints.tick(360, 0);
    const off = lightPoints.lightFrameStats.visible;
    lightPoints.destroy();
    delete globalThis.__tileRenderer;
    overlay.destroy(); stage.destroy({ children: true });
    times.sort((a, b) => a - b);
    return { center, dark, outside, movedCenter, oldCenter, cached, resourcesReused, poolSize, cleared, skipped,
      npcDark, covered, npcLit, minimum, behindWall, carrying, hidden, removed,
      pavement, edgeOutside, underRoof, glass, daylightHoles, off,
      p50Ms: times[30], p95Ms: times[57], maxMs: times.at(-1) };
  });
  assert.ok(result.center > result.dark + 100, 'light must reveal the underlying white world');
  assert.equal(result.outside, 255, 'darkness must not escape the viewport');
  assert.ok(result.movedCenter > result.oldCenter, 'aperture must follow its source');
  assert.equal(result.cached, true);
  assert.equal(result.resourcesReused, true);
  assert.equal(result.poolSize, 64);
  assert.ok(result.cleared < 60, 'removed lights must leave no stale aperture');
  assert.equal(result.skipped, 255, 'skipLighting must clear both darkness and season tint');
  assert.equal(result.covered, result.npcDark, 'a visible roof must stop both light passes');
  assert.equal(result.minimum, result.npcDark, 'the intensity slider must control both light passes');
  assert.equal(result.behindWall, result.npcDark, 'a ground-level wall must block the source');
  assert.ok(result.npcLit > result.npcDark + 60, 'a street lamp must illuminate a nearby NPC');
  assert.ok(result.carrying > result.npcDark + 60, 'an NPC carrying a lit lantern must emit light');
  assert.equal(result.hidden, result.npcDark, 'a hidden NPC must not leak its location');
  assert.equal(result.removed, result.npcDark, 'a removed NPC must leave no light behind');
  assert.ok(result.pavement > result.underRoof + 60, 'a distant visible lamp must light the paving below it');
  assert.equal(result.edgeOutside, 255, 'edge lamps must stay inside the world viewport');
  assert.deepEqual([result.glass, result.daylightHoles, result.off], [1, 0, 0]);
  assert.ok(result.maxMs < 100, 'overlapping animated apertures must never triangulate into a long task');
  assert.deepEqual(errors, []);
  console.log('[smoke:light-render] ok', JSON.stringify(result));
} finally { await browser.close(); }
